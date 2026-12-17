(function (ns) {
  "use strict";

  if (ns.reader) {
    ns.reader.refreshSettings();
    return;
  }

  const {
    ext,
    util,
    extract,
    docs,
    align,
    highlight,
    pointer,
    follow,
    positions,
    handoff,
    pace,
    controls,
    audioCache,
    player: playerFactory,
  } = ns;

  const PREFETCH_AHEAD = 1;

  /**
   * How often the playhead is written down while a page is being read. A
   * position is only ever read when a later read starts, so the cost of
   * being a few seconds behind is a few seconds of text heard twice.
   */
  const REMEMBER_EVERY_MS = 5000;

  /**
   * Cap on the first request of a read, and of a jump. The API charges by the
   * character and synthesises at roughly a fixed rate, so the wait before the
   * first sound is set by this number rather than by anything the extension
   * does locally. Around one or two sentences: short enough to start quickly,
   * long enough to land on a sentence boundary rather than mid-clause.
   */
  const FIRST_CHUNK_CHARS = 240;

  /**
   * How far into a sentence the playhead has to be for stepping back to mean
   * "read that sentence again" rather than "read the one before it". Pressing
   * back is how a listener recovers a few words they missed, and those words
   * are almost always in the sentence still being spoken.
   */
  const REPLAY_AFTER_SECONDS = 1.5;

  const state = {
    status: "idle", // idle | loading | playing | paused | error
    scope: "page",
    chunkIndex: 0,
    chunkCount: 0,
    error: "",
    notice: "",
    engine: "none",
    aligned: true,
  };

  /**
   * Where this page was left off, when that is somewhere worth continuing
   * from. The popup reads it to offer the choice; `start` acts on it.
   */
  let resumePoint = null;
  /**
   * How many times this document has written or cleared where it left off.
   *
   * The popup's state read loads that position from storage so it can offer
   * Continue. Stop forgets the position while the load is in flight, and
   * applying the value the load already saw puts it back onto the snapshot
   * Stop just published — the panel then offers Continue for a place that
   * is gone, and Continue starts from the top.
   */
  let positionEpoch = 0;
  /**
   * The selection the current read was asked to speak, so a later press can
   * tell a new highlight from the one already in progress. Empty when this
   * read is the page, or when nothing has been read yet.
   */
  let readSelectionKey = "";
  /**
   * The key and the command for one press both arrive, a few milliseconds
   * apart. Whichever is second must not undo the first. A later press is a
   * new instruction — pausing straight after a read has started is one.
   */
  let lastShortcutSource = "";
  let lastShortcutAt = 0;
  let rememberedAt = 0;
  let everPlayed = false;
  // Bumped on every announced change, so a slow message cannot paint an
  // older status over a newer one. See `panel-cache.js`.
  let revision = 0;
  /**
   * Which document those revisions belong to. The count above starts over
   * in every document, so an open popup that only compared revisions would
   * keep the previous page: its number is higher. This one only grows, and
   * it survives navigation because the tab's session storage does. A restored
   * back/forward document takes a fresh number — see `pageshow` — so it is
   * newer than the page the popup was just following.
   */
  let documentSeq = 0;
  const DOCUMENT_SEQ_KEY = "read-aloud-document";

  function thisDocumentSeq() {
    if (documentSeq > 0) return documentSeq;
    try {
      const stored = Number(sessionStorage.getItem(DOCUMENT_SEQ_KEY)) || 0;
      documentSeq = stored + 1;
      sessionStorage.setItem(DOCUMENT_SEQ_KEY, String(documentSeq));
    } catch {
      // A page that withholds storage still needs a number newer than the
      // one the popup already painted. The clock is that number.
      documentSeq = Date.now();
    }
    return documentSeq;
  }

  function bumpDocumentSeq() {
    documentSeq = 0;
    return thisDocumentSeq();
  }

  /**
   * Whether the view still belongs to the read. A listener who scrolls away
   * keeps it until the voice catches up with where they went, or until they
   * ask for a place in the text themselves — see `follow.js`.
   */
  const view = follow.createFollow();

  const BLOCKED_NOTICE = "Audio is blocked until you interact with this page — click anywhere to start.";
  const HANDOFF_NOTICE = "Paused — a read started in another tab.";

  let settings = {
    voiceId: "eve",
    language: "en",
    rate: 1,
    chunkChars: 1200,
    autoScroll: true,
    highlightColor: "#ffd34d",
    sentenceTint: true,
    clickToJump: true,
    readCodeBlocks: false,
    hasApiKey: false,
    signedIn: false,
    hasCredential: false,
  };

  let doc = null;
  let chunks = [];
  // Sentence ranges over the whole extracted text, built on first use. A
  // chunk's own timeline only knows the part of a sentence inside that chunk,
  // so a sentence cut at a join has its start in an earlier one. Stepping uses
  // these ranges, and how far into the sentence the voice has got is the
  // audio of every chunk that sentence runs through.
  let sentences = null;
  let timeline = null;
  // Keyed by character range rather than chunk index, because clicking into
  // text nothing has been fetched for re-cuts the chunks and the audio already
  // in hand must survive that. It also outlives a read: a page read twice, or
  // stepped back through, is audio already bought once.
  const cache = audioCache.createAudioCache();
  let inflight = new Map();
  // What the API has said about how long its audio runs per character of this
  // read, which is what turns the characters left into minutes left.
  const pacing = pace.createPace();
  let nextRequestId = 1;
  let player = null;
  let frame = 0;
  /**
   * Chunks whose audio came back shorter than the words, already asked for
   * again once. A second copy of that same short clip must not start another
   * synthesis, and it must not be treated as the part having been spoken.
   */
  const shortRetried = new Set();
  let lastWord = -1;
  let lastSentence = -1;
  let lastPaintKey = "";
  // Whether the span last painted still holds the glyphs it was read from.
  // A rewrite of the text node flips this without moving the playhead, which
  // is the only other reason to touch the highlight.
  let wordHolds = true;
  let sentenceHolds = true;
  // The sentence span last handed to the highlight, and whether one has been
  // handed over at all. The panel names this span. While the next part loads
  // the highlight stays put and the chunk index moves on; a sentence taken
  // from that index is a different sentence from the one still on the page.
  let shownSentence = null;
  let sentenceTied = false;
  let textWatch = null;

  /**
   * Status changes only through the transport. `apply` copies the result back
   * onto `state`, which is what a snapshot and the popup read.
   */
  const transport = ns.transport.createTransport();

  function apply(command) {
    const outcome = transport.dispatch(command);
    state.status = outcome.status;
    return outcome;
  }

  /** Whether work started for `session` is still the read the listener wants. */
  function live(session) {
    return session === transport.generation;
  }

  // The sentence last published, and where the spoken word sat in it. The
  // frame loop learns both without a transport change, and an open panel
  // only hears what is published. The word moves inside one sentence, so
  // the sentence alone is not enough.
  let publishedSentence = null;
  let publishedWord = "";
  let emitting = false;

  function emit() {
    if (emitting) return;
    emitting = true;
    try {
      revision += 1;
      const state = snapshot();
      publishedSentence = state.sentence ?? "";
      publishedWord = wordKey(state.sentenceWord);
      // The browser's media controls are shown the same thing the popup is, on
      // the same transitions, so the two can never disagree about whether this
      // page is talking.
      controls.update(state);
      // And clicks belong to the reader on exactly the transitions where there
      // is a read for one to move.
      syncClicks();
      syncScrollWatch();
      ext.runtime.sendMessage({ type: "stateChanged", state }).catch(() => {});
    } finally {
      emitting = false;
    }
  }

  function wordKey(mark) {
    if (!mark || mark.start < 0 || mark.end <= mark.start) return "";
    return `${mark.start}:${mark.end}`;
  }

  function readingNow() {
    return state.status === "playing" || state.status === "paused" || state.status === "loading";
  }

  /**
   * The sentence span the panel and the highlight are naming, or null.
   *
   * While the next part loads, the highlight stays on the sentence that just
   * finished and the chunk index moves on. A sentence taken from that index
   * is a different sentence from the one still on the page. Before the first
   * word is painted there is nothing on the page to agree with, so the span
   * is the sentence the part being fetched starts on.
   */
  function currentSentenceSpan() {
    if (!doc?.text || !readingNow()) return null;
    if (sentenceTied) return shownSentence && spanHolds(shownSentence) ? shownSentence : null;
    const at = Math.max(0, playheadCharIndex());
    sentences ??= align.sentences(doc.text);
    for (const item of sentences) {
      if (at >= item.start && at < item.end) return item;
    }
    return null;
  }

  /** The word the voice is on, or null when that word is no longer on the page. */
  function currentWordSpan() {
    if (!timeline?.words || !player || !readingNow()) return null;
    const wordIndex = util.lastAtOrBefore(timeline.words, player.getTime());
    if (wordIndex < 0) return null;
    const word = timeline.words[wordIndex];
    return spanHolds(word) ? word : null;
  }

  /**
   * One sentence, as a single line, and where `word` sits in that line.
   *
   * Whitespace the page used for layout collapses the way it is spoken, and
   * the word's place is counted in that collapsed line. A word the 160-unit
   * cut left off is not marked: the panel is not showing it. The offsets are
   * into the string the panel paints, so the mark and the words cannot drift.
   */
  function sentenceView(span, word) {
    const empty = { text: "", wordStart: -1, wordEnd: -1 };
    if (!span || !doc?.text) return empty;
    const raw = doc.text.slice(span.start, span.end);
    const wordFrom = word && word.end > span.start && word.start < span.end ? Math.max(0, word.start - span.start) : -1;
    const wordTo = wordFrom < 0 ? -1 : Math.min(raw.length, word.end - span.start);
    let collapsed = "";
    let pendingSpace = false;
    let wordStart = -1;
    let wordEnd = -1;
    for (let i = 0; i < raw.length; i += 1) {
      if (/\s/.test(raw[i])) {
        pendingSpace = collapsed.length > 0;
        continue;
      }
      if (pendingSpace) {
        collapsed += " ";
        pendingSpace = false;
      }
      const inWord = wordFrom >= 0 && i >= wordFrom && i < wordTo;
      if (inWord && wordStart < 0) wordStart = collapsed.length;
      collapsed += raw[i];
      if (inWord) wordEnd = collapsed.length;
    }
    const line = util.cutLine(collapsed, 160);
    let keep = line.length;
    if (line.length < collapsed.length && line.endsWith("…")) keep = line.length - 1;
    if (wordStart < 0 || wordEnd <= wordStart || wordStart >= keep) {
      return { text: line, wordStart: -1, wordEnd: -1 };
    }
    return { text: line, wordStart, wordEnd: Math.min(wordEnd, keep) };
  }

  function snapshot() {
    const chunkProgress = progressWithinChunk();
    const spoken = sentenceView(currentSentenceSpan(), currentWordSpan());
    return {
      ...state,
      revision,
      documentSeq: thisDocumentSeq(),
      resume: resumePoint ? { percent: resumePoint.percent } : null,
      progress:
        state.chunkCount > 0
          ? util.clamp((state.chunkIndex + chunkProgress) / state.chunkCount, 0, 1)
          : 0,
      // How long the part in the engine is, so an open popup can move its bar
      // with the voice. The reader does not announce on a timer. Zero while
      // the next part is still being fetched: nothing of it has started.
      spanSeconds: state.status === "playing" && timeline?.duration ? timeline.duration : 0,
      remainingSeconds: remainingSeconds(),
      // The sentence the voice is in, so an open panel can show the words
      // and not only how far through the page the bar has got. Empty when
      // nothing is being read: a leftover line would be a place the read
      // has already left. `sentenceWord` is that word's place in `sentence`,
      // so the panel can mark it. Null when the word is not in the line.
      sentence: spoken.text,
      sentenceWord: spoken.wordStart < 0 ? null : { start: spoken.wordStart, end: spoken.wordEnd },
      // Whether the view is still the read's, or the listener has scrolled
      // away and is being left where they put it.
      following: view.following,
      rate: settings.rate,
      voiceId: settings.voiceId,
      hasApiKey: settings.hasApiKey,
      signedIn: settings.signedIn,
      hasCredential: settings.hasCredential,
      title: document.title,
    };
  }

  function progressWithinChunk() {
    // Loading is the start of the part being fetched. The clock still sits at
    // the end of the clip that just finished, and counting that clock as
    // progress inside the new part paints the bar at the end of a part that
    // has not started.
    if (state.status === "loading" || !player || !timeline?.duration) return 0;
    return util.clamp(player.getTime() / timeline.duration, 0, 1);
  }

  /**
   * How long there is left to listen, or null when nothing is being read.
   *
   * While a chunk is loading its timeline still describes the previous one, so
   * nothing is taken as being in hand: the estimate runs from the character
   * the next audio starts at, which is where the listener actually is.
   */
  function remainingSeconds() {
    if (!doc || !chunks.length || !ACTIVE.has(state.status)) return null;
    const inHand = timeline && player && state.status !== "loading";
    const from = inHand ? chunks[state.chunkIndex].end : playheadCharIndex();
    return pace.remainingSeconds({
      playedSeconds: inHand ? player.getTime() : 0,
      chunkDuration: inHand ? timeline.duration : 0,
      charsAfterChunk: doc.text.length - from,
      secondsPerChar: pacing.secondsPerChar,
      rate: settings.rate,
    });
  }

  /**
   * How many times the settings in force have moved on.
   *
   * A read of storage that was already in flight when the speed changed
   * answers with the speed it saw, which is the one no longer wanted. The
   * response is dropped, speed included: applying it used to put playback
   * back while storage already held the new speed. A newer read supersedes
   * an older one the same way.
   */
  let settingsEpoch = 0;

  async function refreshSettings({ announce = true } = {}) {
    const epoch = ++settingsEpoch;
    let incoming = null;
    try {
      const response = await ext.runtime.sendMessage({ type: "getPublicSettings" });
      if (response?.ok) incoming = response.settings;
    } catch {
      // Keep the previous snapshot.
    }
    if (epoch !== settingsEpoch) return false;
    const previousRate = settings.rate;
    if (incoming) settings = { ...settings, ...incoming };
    highlight.configure(settings);
    // A settings change, including the voice, does not retarget a request
    // already in flight. The transport records that; the request object the
    // chunk was asked with is what the lookup uses.
    apply({ type: "voice" });
    player?.setRate(settings.rate);
    // Turning the setting off mid-read takes the reader out of the page's
    // click path, and the cursor back to what the page asked for.
    syncClicks();
    // And turning off following takes it out of the page's scroll path, where
    // it has nothing left to decide.
    syncScrollWatch();
    // The open popup hears about a speed change the same way it hears about
    // a pause. Playback was already at the new speed; the panel was not.
    if (announce && settings.rate !== previousRate) emit();
    return true;
  }

  function ensurePlayer() {
    if (player) return player;
    player = playerFactory.createPlayer({
      onEnded: () => advance(),
      onBlocked: () => {
        state.notice = BLOCKED_NOTICE;
        highlight.notify(BLOCKED_NOTICE);
        emit();
      },
      // Something outside the extension reached the audio: the media controls,
      // or anything in the system that takes audio over. The read follows it,
      // rather than leaving a popup that says Playing above a highlight that
      // has stopped moving — and the place is kept, so taking it back is one
      // press of the same button.
      onPausedOutside: () => pause(),
      onResumedOutside: () => {
        resume().catch(reportError);
      },
    });
    player.setRate(settings.rate);
    // Attached with the player rather than at injection: until a read starts,
    // the media session is the page's own.
    controls.attach({
      play: () => resume(),
      pause: () => pause(),
      stop: () => stop(),
      previous: () => skipSentence(-1),
      next: () => skipSentence(1),
    });
    return player;
  }

  /**
   * What a chunk's audio is asked for and remembered under: the range, the
   * text in it, and the voice and language it is to be spoken in. The settings
   * are read once here rather than when the response arrives, so a voice
   * changed mid-read cannot file audio under the new voice's name. The caller
   * keeps this object and looks the audio up with it. Reading the settings
   * again after the response would look under the new voice, miss, and leave
   * the read sitting on Loading.
   */
  function audioRequest(index) {
    const chunk = chunks[index];
    if (!chunk) return null;
    return {
      voiceId: settings.voiceId,
      language: settings.language,
      start: chunk.start,
      end: chunk.end,
      text: doc.text.slice(chunk.start, chunk.end),
    };
  }

  function requestChunk(index, request = audioRequest(index)) {
    if (!request) return Promise.resolve();
    if (cache.get(request)) return Promise.resolve();

    const key = cache.keyFor(request);
    const pending = inflight.get(key);
    if (pending) return pending.promise;

    const requestId = `${transport.generation}-${nextRequestId++}`;
    const text = request.text;
    // The sentence this chunk follows, submitted with it and not played. A
    // request that holds only the chunk is a new utterance: the model starts
    // its delivery over, which is the voice changing between one paragraph
    // and the next. Hearing the chunk from where its own text starts keeps
    // the highlight and the click targets on the page.
    const context = align.leadingContext(doc.text, request.start);
    const submission = context + text;
    const promise = (async () => {
      const response = await ext.runtime.sendMessage({
        type: "synthesize",
        requestId,
        text: submission,
        voiceId: request.voiceId,
        language: request.language,
      });
      if (!response?.ok) throw new Error(response?.error || "Synthesis failed.");
      // The worker says here when it had to fall back from the xAI sign-in to
      // the API key. The audio is fine; the user still wants to know.
      if (response.notice && state.notice !== response.notice) {
        state.notice = response.notice;
        emit();
      }

      const spoken = align.withoutContext({
        submission,
        contextChars: context.length,
        graphChars: response.graphChars,
        graphTimes: response.graphTimes,
        duration: response.duration,
      });

      // What this chunk cost in audio seconds per character of text, which is
      // what the estimate of the time left is built from. The context is not
      // part of the chunk, so it is not part of the pace either.
      pacing.record(text.length, spoken.duration);

      cache.set(request, {
        bytes: util.base64ToBytes(response.audio),
        contentType: response.contentType,
        lead: spoken.lead,
        timeline: align.buildChunkTimeline({
          text,
          graphChars: spoken.graphChars,
          graphTimes: spoken.graphTimes,
          globalStart: request.start,
          duration: spoken.duration,
        }),
      });
    })().finally(() => {
      if (inflight.get(key)?.requestId === requestId) inflight.delete(key);
    });

    inflight.set(key, { promise, requestId });
    return promise;
  }

  /**
   * Drop every request whose audio is no longer wanted. The worker holds the
   * only fetch, so it is the one that can actually cancel it.
   */
  function abortRequests(keep = new Set()) {
    for (const [key, entry] of [...inflight]) {
      if (keep.has(key)) continue;
      inflight.delete(key);
      ext.runtime.sendMessage({ type: "abortSynthesis", requestId: entry.requestId }).catch(() => {});
    }
  }

  function neighbourKeys(index) {
    const keys = new Set();
    for (let i = index - 1; i <= index + PREFETCH_AHEAD; i += 1) {
      const request = audioRequest(i);
      if (request) keys.add(cache.keyFor(request));
    }
    return keys;
  }

  /**
   * Ask for the chunks after this one. Nothing is thrown away to make room:
   * the audio behind the playhead is audio already bought, and a step back or
   * a second read of the page is exactly when it is wanted again. The cache
   * evicts on its own budget — see `audio-cache.js`.
   */
  function prefetch(index) {
    for (let i = index + 1; i <= index + PREFETCH_AHEAD; i += 1) {
      requestChunk(i).catch(() => {});
    }
  }

  /**
   * Fetch chunk `index` and play it from `startTime`, unless the listener has
   * since asked for something else.
   *
   * `rollback`, when the fetch fails before this chunk's audio is in the
   * engine, puts the chunk list back to the one the audio still in the engine
   * was cut from. A jump re-cuts that list before it knows the request will
   * succeed.
   *
   * @returns {Promise<boolean>} whether this chunk is the one now loaded
   */
  async function playChunk(index, startTime = 0, rollback = null) {
    const session = transport.generation;
    const previousIndex = state.chunkIndex;
    // A pause that landed before this chunk was asked for stays a pause.
    // Load refuses to flip that back to loading.
    apply({ type: "load" });
    state.chunkIndex = index;
    emit();

    // The voice and the language are fixed here, with the request. A change
    // that arrives while the response is outstanding belongs to the next
    // chunk, not to this lookup — looking it up again would use the new voice,
    // miss the audio just stored under the old one, and return with the
    // status still loading.
    const request = audioRequest(index);
    // Both requests go out before either answer is waited on. The one after
    // this chunk is wanted either way, and issuing it now rather than once
    // this chunk is playing gives it the whole of this chunk's synthesis time
    // to arrive in — which is what keeps a small opening chunk from simply
    // moving the wait to the first join.
    const wanted = requestChunk(index, request);
    prefetch(index);

    let installed = false;
    try {
      // A jump made while this was loading cancels the request it was waiting
      // on, and the request fails as cancelled requests do. That failure is the
      // superseded read's, not the one now running: reporting it would put the
      // new read into an error it never had, and take the clicks off with it.
      await wanted;
      if (!live(session)) return false;

      const entry = request && cache.get(request);
      if (!entry) throw new Error("The audio for this part did not arrive.");

      // The frame loop is still following the previous chunk. Its clock sits at
      // the end of that audio, and loading the next source resets the clock to
      // 0 — while this chunk's words are timed from 0 as well. Painting in the
      // gap, with one of those swapped and the other not yet, highlights a word
      // seconds into the new chunk and then jumps back to its start. Stop
      // painting, load, and only then point the highlight at this chunk.
      stopLoop();

      const audio = ensurePlayer();
      await audio.load(entry.bytes, entry.contentType, { lead: entry.lead || 0 });
      if (!live(session)) return false;

      timeline = entry.timeline;
      // The file ended before the timestamps (or the text they stand in for)
      // were covered. Ask once more, and do not keep the short clip where the
      // next attempt would find it and call that a retry.
      if (request && !clipCoversSpeech(audio.getDuration(), entry.timeline.duration)) {
        const key = cache.keyFor(request);
        if (!shortRetried.has(key)) {
          shortRetried.add(key);
          cache.forget(request);
          if (!live(session)) return false;
          return playChunk(index, startTime, rollback);
        }
      }
      installed = true;
      state.aligned = entry.timeline.aligned;
      lastWord = -1;
      lastSentence = -1;
      wordHolds = true;
      sentenceHolds = true;

      audio.setRate(settings.rate);
      if (startTime > 0) audio.seek(startTime);
      state.engine = audio.engineName;

      const outcome = apply({ type: "chunkReady", generation: session });
      if (!outcome.accepted) {
        // Still loading with nobody willing to play this arrival. That is the
        // stuck read: say so, rather than returning and leaving it there.
        if (transport.status === "loading") {
          if (!installed) giveBack(previousIndex, rollback);
          reportError(new Error("The audio for this part did not arrive."), session);
        }
        return false;
      }

      // Paint before publishing. The highlight moves onto this part here, and
      // the sentence in the snapshot is that highlight. Publishing first would
      // send the sentence the previous part finished on, under a status that
      // already says this part is ready.
      update();
      emit();
      if (outcome.engine !== "play") return true;

      // Taking the read silences whichever other tab had it. It happens as this
      // tab starts speaking rather than when the read was asked for, so a read
      // that never gets as far as audio — no credential, a request that failed,
      // a pause during the load — never silences a tab that is working.
      if (transport.status !== "playing") return true;
      handoff.take();
      const started = await audio.play();
      // Stop, pause or a newer read may have landed while this was waiting to
      // start — either on the element, or for a click the page still owes us.
      // That wait is over: it must not start the loop, or clear the notice, for
      // a read that is no longer the one playing.
      if (!live(session) || transport.status !== "playing" || started === false) return false;
      markHeard();
      return true;
    } catch (error) {
      if (!live(session)) return false;
      if (!installed) giveBack(previousIndex, rollback);
      reportError(error, session);
      return false;
    }
  }

  /** Put the chunk list back when a fetch failed before its audio was installed. */
  function giveBack(previousIndex, rollback) {
    if (rollback) rollback();
    else state.chunkIndex = previousIndex;
  }

  /**
   * The chunk is actually speaking. The position is worth keeping even in a
   * tab that is not on screen, where the frame loop — and with it the periodic
   * write — stops but the audio carries on.
   */
  function markHeard() {
    if (state.notice === BLOCKED_NOTICE) {
      state.notice = "";
      emit();
    }
    everPlayed = true;
    rememberPosition({ force: true });
    startLoop();
  }

  /**
   * Whether the file that is loaded actually speaks the part.
   *
   * Timestamps, or the estimate that replaced them, describe the whole part.
   * A file of a fraction of a second against several seconds of words was cut
   * off: playing it out and moving on skips everything it never contained.
   * A file of a second or more is the part, even when a test clip is shorter
   * than the timeline it was stamped with.
   */
  function clipCoversSpeech(heard, needed) {
    if (!(needed > 0)) return heard > 0;
    if (heard + 0.05 >= needed) return true;
    if (heard >= 0.5) return true;
    return heard >= needed * 0.5;
  }

  function advance() {
    if (transport.status !== "playing") return;
    if (timeline && player && !clipCoversSpeech(player.getDuration(), timeline.duration)) return;
    const next = state.chunkIndex + 1;
    if (next >= chunks.length) {
      finish();
      return;
    }
    playChunk(next);
  }

  function finish() {
    const outcome = apply({ type: "finish" });
    if (!outcome.accepted) return;
    stopLoop();
    // The page was heard to the end, so there is nothing left to continue.
    forgetPosition();
    highlight.setWord(null);
    highlight.setSentence(null);
    shownSentence = null;
    sentenceTied = false;
    state.chunkIndex = chunks.length ? chunks.length - 1 : 0;
    emit();
  }

  /**
   * A request failed for `generation`. A failure from a read that has since
   * been replaced is not this read's, and a failure while audio is still
   * going silences it and paints the word it stopped on — otherwise the
   * highlight freezes at the jump and the old audio keeps running under an
   * error the panel will not stop.
   */
  function reportError(error, generation = transport.generation) {
    const outcome = apply({ type: "fail", generation });
    if (!outcome.accepted) return;
    if (outcome.engine === "pause") player?.pause();
    if (outcome.syncHighlight) paintPlayhead();
    stopLoop();
    // A read that broke part-way through is the clearest case for remembering
    // a position: trying again then carries on from the chunk that failed
    // rather than paying to synthesise the page from the top again.
    rememberPosition({ force: true });
    state.error = error?.message || String(error);
    highlight.notify(state.error);
    emit();
  }

  function startLoop() {
    stopLoop();
    const tick = () => {
      frame = requestAnimationFrame(tick);
      update();
    };
    frame = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  /**
   * Whether the word being spoken is still in the document.
   *
   * A client-side navigation replaces the article and leaves the ranges from
   * the extraction pointing at nodes that are no longer on the page. The
   * voice would keep reading those words, and the highlight would sit on a
   * node the listener cannot see. An edit that rewrites a text node in place
   * leaves the node connected, so the read carries on. The highlight for a
   * span whose glyphs changed is dropped separately, in `paintPlayhead`.
   */
  function readStillOnPage() {
    if (!doc?.mapped) return true;
    const words = timeline?.words;
    if (words?.length && player) {
      const index = util.lastAtOrBefore(words, player.getTime());
      const span = words[index >= 0 ? index : 0];
      if (span) {
        const range = rangeOf(span);
        if (range) return Boolean(range.startContainer?.isConnected);
        // A rewrite makes the range unusable, which is not the same as the
        // node leaving the page. The node the offsets name is what decides.
        const node = nodeOfSpan(span);
        if (node) return Boolean(node.isConnected);
      }
    }
    const slices = doc.slices;
    if (!slices) return true;
    for (let i = 0; i < slices.length; i += 1) {
      const node = slices[i]?.node;
      if (node) return Boolean(node.isConnected);
    }
    return true;
  }

  function update() {
    // Loading keeps the previous highlight. The new timeline and the new clock
    // are installed together, and a frame in between would walk the word
    // backwards — see playChunk.
    if ((state.status !== "playing" && state.status !== "paused") || !timeline || !player) return;
    if (!readStillOnPage()) {
      stop();
      return;
    }
    paintPlayhead();
  }

  /**
   * Whether `span` still names the glyphs that were read.
   *
   * Text fetched from outside the page has no nodes to drift, and an empty
   * extraction has nothing to compare. Everything else is an offset into a
   * text node that the page can rewrite without disconnecting it.
   */
  function spanHolds(span) {
    if (!span || !doc?.mapped || !doc.slices?.length) return true;
    if (extract.textHolds(doc, span.start, span.end)) return true;
    // An insertion or deletion in front of the word moves it. The range is
    // rebuilt there when the glyphs are still the ones being spoken.
    return (extract.rangesFor?.(doc, span.start, span.end) ?? []).length > 0;
  }

  /** The text node a span was read from, or null when it has none. */
  function nodeOfSpan(span) {
    const nodes = doc?.charNodes;
    const slices = doc?.slices;
    if (!span || !nodes || !slices) return null;
    const last = Math.min(span.end, nodes.length);
    for (let i = Math.max(0, span.start); i < last; i += 1) {
      const sliceIndex = nodes[i];
      if (sliceIndex < 0) continue;
      const node = slices[sliceIndex]?.node;
      if (node) return node;
    }
    return null;
  }

  /**
   * Paint the word the engine is actually on. Used by the frame loop and by
   * a pause or a failure, which both stop the clock and then need the
   * highlight to agree with where it stopped — including while the status is
   * already `error`, which the frame loop does not paint.
   */
  function paintPlayhead() {
    if (!timeline || !player) return;
    const time = player.getTime();
    const wordIndex = util.lastAtOrBefore(timeline.words, time);
    const sentenceIndex = util.lastAtOrBefore(timeline.sentences, time);
    const wordStill = spanHolds(wordIndex >= 0 ? timeline.words[wordIndex] : null);
    const sentenceStill = spanHolds(sentenceIndex >= 0 ? timeline.sentences[sentenceIndex] : null);

    const paintKey = `${Math.round(window.scrollY)}:${window.innerWidth}`;
    const moved = wordIndex !== lastWord || sentenceIndex !== lastSentence;
    const needsRepaint = !highlight.supportsHighlightApi && paintKey !== lastPaintKey;
    const holdChanged = wordStill !== wordHolds || sentenceStill !== sentenceHolds;
    if (!moved && !needsRepaint && !holdChanged) return;

    lastPaintKey = paintKey;
    if (moved) rememberPosition();
    const wordRanges = wordStill && wordIndex >= 0 ? rangesOf(timeline.words[wordIndex]) : [];
    const sentenceSpan = sentenceStill && sentenceIndex >= 0 ? timeline.sentences[sentenceIndex] : null;
    const sentenceRanges = sentenceSpan ? rangesOf(sentenceSpan) : [];
    const wordRange = wordRanges[0] ?? null;

    if (sentenceIndex !== lastSentence || needsRepaint || sentenceStill !== sentenceHolds) {
      highlight.setSentence(sentenceRanges);
    }
    // The panel reads this span. It is the one just given to the highlight,
    // including when the tint is cleared because the glyphs are gone.
    shownSentence = sentenceSpan;
    sentenceTied = true;
    if (wordIndex !== lastWord || needsRepaint || wordStill !== wordHolds) highlight.setWord(wordRanges);

    if (moved && wordStill && wordIndex !== lastWord && settings.autoScroll && wordRange) {
      // Only while the view is the read's. A listener who has scrolled away
      // keeps it until the word they scrolled to is the word being spoken.
      if (view.wants(highlight.inBand(wordRange))) highlight.scrollTo(wordRange);
    }
    lastWord = wordIndex;
    lastSentence = sentenceIndex;
    wordHolds = wordStill;
    sentenceHolds = sentenceStill;
    // A sentence change, and the word moving inside it, is what an open panel
    // has to hear. The transport does not move when the voice simply goes on,
    // and without this the panel keeps the sentence the part started on. The
    // media controls still rewrite only when the sentence itself changes.
    const spoken = sentenceView(currentSentenceSpan(), currentWordSpan());
    const mark = spoken.wordStart < 0 ? "" : `${spoken.wordStart}:${spoken.wordEnd}`;
    if (spoken.text !== publishedSentence || mark !== publishedWord) emit();
  }

  /**
   * Notice a text node change without waiting for the next frame.
   *
   * The range already painted is live, so the rewrite shows up in it before
   * the playhead moves. Paused playback has no frame loop to notice with,
   * and a same-origin frame is its own document. The check itself is the
   * same one the frame loop runs: only a span whose glyphs changed is cleared.
   */
  function watchText() {
    unwatchText();
    if (!doc?.slices?.length || typeof MutationObserver !== "function") return;
    const roots = new Set();
    for (let i = 0; i < doc.slices.length; i += 1) {
      const node = doc.slices[i]?.node;
      if (!node) continue;
      const root = node.getRootNode?.() || node.ownerDocument;
      if (root) roots.add(root);
    }
    if (!roots.size) return;
    textWatch = new MutationObserver(() => {
      if ((state.status !== "playing" && state.status !== "paused") || !timeline || !player) return;
      paintPlayhead();
    });
    for (const root of roots) {
      try {
        textWatch.observe(root, { characterData: true, subtree: true });
      } catch {
        // The frame has gone.
      }
    }
  }

  function unwatchText() {
    textWatch?.disconnect();
    textWatch = null;
  }

  function rangeOf(span) {
    return span ? extract.rangeFor(doc, span.start, span.end) : null;
  }

  /** Every range a span covers. A span that crosses a shadow root is more than one. */
  function rangesOf(span) {
    if (!span) return [];
    return extract.rangesFor?.(doc, span.start, span.end) ?? [rangeOf(span)].filter(Boolean);
  }

  /**
   * Start reading, from where this page was left off unless asked for the top.
   *
   * `from: "start"` is the popup's Start over: it drops the position before
   * reading, so the read that follows cannot be resumed back into the middle.
   */
  async function start({ scope = "auto", from = "resume", fallback = true } = {}) {
    // Read before the reset, which is what the position would not survive.
    const storedReady = from === "resume" ? positions.load() : Promise.resolve(null);
    if (from !== "resume") forgetPosition();
    reset();
    // `reset` retires the read before this one, so a start that waits on the
    // network can tell a second start from its own.
    const session = transport.generation;

    // Reading the settings is a round trip to the worker and extraction is a
    // walk of the document; neither needs the other, so they overlap.
    const settingsReady = refreshSettings();

    const wanted = scope === "auto" ? (extract.hasDomSelection() ? "selection" : "page") : scope;
    // A selection the shortcut could not read must not become the page. The
    // popup's Read selection still falls back: that button is an explicit
    // request, and silence there is worse than the article.
    const walk = (how) => {
      const extracted = extract.extract(wanted, how);
      if (extracted) return extracted;
      if (wanted === "selection" && fallback) return extract.extract("page", how);
      return null;
    };

    // Whether code blocks are read is the one setting extraction depends on,
    // so it runs on the snapshot in hand and re-walks only if the round trip
    // comes back with a different answer — which costs a few milliseconds on
    // the one read after the setting was changed, rather than putting the
    // round trip in front of every read.
    const readCodeBlocks = settings.readCodeBlocks;
    doc = walk({ readCodeBlocks });
    sentences = null;

    await settingsReady;
    if (!live(session)) return snapshot();
    if (settings.readCodeBlocks !== readCodeBlocks) doc = walk({ readCodeBlocks: settings.readCodeBlocks });
    if (!settings.hasCredential) {
      reportError(
        settings.tierDenied
          ? "xAI will not let the signed-in account through to the API. Add an API key in the extension options."
          : "No xAI credentials. Sign in with xAI or add an API key in the extension options.",
        session,
      );
      return snapshot();
    }

    // Google Docs paints the document onto a canvas, so the walk above found
    // the menus and nothing else. Its text has to be fetched, which is a round
    // trip — the transport says Loading while that happens, and nothing about
    // opening the popup waited for any of it.
    if (docs.isDocument() && doc?.scope !== "selection") {
      // A pause during this fetch is held by the transport, so load does not
      // flip a paused read back to loading.
      apply({ type: "load" });
      emit();
      const body = await docs.read({ readCodeBlocks: settings.readCodeBlocks });
      if (!live(session)) return snapshot();
      // Everything the walk found is the menu bar, the sharing row and the
      // comment sidebar. Reading that aloud would be worse than saying so.
      if (!body) {
        reportError(
          "Could not read this Google Doc. Its text comes from Google, which needs you online and signed in to an account that can open the document.",
          session,
        );
        return snapshot();
      }
      doc = body;
    }

    if (!live(session)) return snapshot();
    if (!doc) {
      reportError("Could not find readable text on this page.", session);
      return snapshot();
    }

    // The browser paints its own selection above custom highlights, so the
    // spoken word would be invisible underneath it. The slices already hold
    // direct node references. Extract keeps the range, so a later Read
    // selection still speaks it after this highlight is gone.
    if (doc.scope === "selection") {
      const live = extract.shortcutSelectionKey?.();
      if (live) readSelectionKey = live;
      window.getSelection()?.removeAllRanges();
    } else {
      readSelectionKey = "";
    }

    chunks = align.chunkRanges(doc.text, settings.chunkChars, { firstChars: FIRST_CHUNK_CHARS });
    if (!chunks.length) {
      reportError("Could not find readable text on this page.", session);
      return snapshot();
    }

    // Where the read begins. A remembered position is a character index like
    // any other, so continuing from one is the same move as clicking a word
    // that has not been fetched: a chunk boundary is forced there, and the
    // first request comes back starting on the word about to be spoken rather
    // than opening with the part of the page that was already heard.
    const stored = doc.scope === "page" ? await storedReady : null;
    if (!live(session)) return snapshot();
    const at = stored && positions.offered(stored) ? positions.locate(doc.text, stored) : -1;
    let first = 0;
    if (at >= 0) {
      const wordStart = align.wordStartAt(doc.text, at);
      chunks = align.chunkRanges(doc.text, settings.chunkChars, {
        boundaries: [wordStart],
        firstChars: FIRST_CHUNK_CHARS,
      });
      first = align.chunkIndexFor(chunks, wordStart);
      positionEpoch += 1;
      resumePoint = stored;
    }

    // Commit after the preparation awaits, keeping a pause that landed during
    // them. The chunk about to be fetched belongs to this generation.
    apply({ type: "commit" });
    abortRequests();
    // The cache survives: a page read again, or started over, is mostly audio
    // this tab has already been billed for, and serving it from memory is both
    // free and instant.
    state.scope = doc.scope;
    state.chunkCount = chunks.length;
    state.error = "";
    // Text fetched from outside the page says so — on Google Docs, that the
    // words being spoken are nowhere in the page to be highlighted.
    state.notice = doc.notice ?? "";
    watchText();
    playChunk(first);
    return snapshot();
  }

  function pause() {
    const was = state.status;
    const outcome = apply({ type: "pause" });
    if (!outcome.accepted) return snapshot();
    if (outcome.engine === "pause") {
      player?.pause();
      stopLoop();
    }
    if (outcome.syncHighlight) paintPlayhead();
    if (was === "playing" || was === "loading") {
      rememberPosition({ force: true });
      // The invitation to click the page belongs to a start that is still
      // waiting. A pause is the listener answering it themselves.
      if (state.notice === BLOCKED_NOTICE) state.notice = "";
    }
    if (outcome.status !== was) emit();
    return snapshot();
  }

  async function resume() {
    if (!readStillOnPage()) return stop();
    const outcome = apply({ type: "resume" });
    if (!outcome.accepted) return snapshot();
    // Resuming is this tab asking for the read back, so the explanation for
    // why it stopped is no longer true — and so is a view left somewhere else
    // while it was quiet.
    if (state.notice === HANDOFF_NOTICE) state.notice = "";
    view.claim();
    emit();
    // Not audible yet: the chunk still in flight starts itself when it arrives.
    if (outcome.engine !== "play") return snapshot();
    if (transport.status !== "playing") return snapshot();
    handoff.take();
    const started = await player?.play();
    // A pause or a stop during the wait to start has already said so. The
    // loop belongs to a read that is actually going.
    if (transport.status !== "playing" || started === false) return snapshot();
    markHeard();
    return snapshot();
  }

  /**
   * Another tab has started speaking, so this one goes quiet.
   *
   * Pausing rather than stopping: the place is kept, the popup offers Resume,
   * and taking the read back is one click — which claims it straight back and
   * silences the other tab in turn.
   *
   * A read still loading its first chunk is left alone. It has made no sound
   * to overlap with yet, and it will claim the read for itself the moment it
   * does, which is the rule either way: the tab that spoke last keeps it.
   */
  function yieldRead() {
    // A jump leaves the transport loading after the previous clip has already
    // been stopped. That read has spoken, so another tab starting has to hold
    // this one: the audio still in flight must not start, and must not take
    // the read back. A first chunk that has never spoken is left alone. It
    // claims the read when it starts, which is how the tab that spoke last
    // keeps it.
    if (state.status !== "playing" && !(state.status === "loading" && everPlayed)) return;
    state.notice = HANDOFF_NOTICE;
    pause();
  }

  /**
   * Everything stopping does except forgetting where the read had got to.
   * Starting a read resets the one before it, and the position it left behind
   * is the thing the new read is about to continue from.
   */
  function halt(command) {
    const was = state.status;
    apply({ type: command });
    stopLoop();
    player?.stop();
    // A read that is starting, or one that is over, both leave the next one
    // following: where the last listener scrolled to says nothing about it.
    view.claim();
    highlight.clear();
    shownSentence = null;
    sentenceTied = false;
    unwatchText();
    timeline = null;
    abortRequests();
    // The pace is measured per read: a voice or a language changed between two
    // reads speaks at its own rate, and carrying the old one over would make
    // the first minutes of the new read confidently wrong.
    pacing.reset();
    shortRetried.clear();
    lastWord = -1;
    lastSentence = -1;
    wordHolds = true;
    sentenceHolds = true;
    everPlayed = false;
    state.notice = "";
    state.error = "";
    if (was !== "idle") {
      state.chunkIndex = 0;
      emit();
    }
    return snapshot();
  }

  function reset() {
    return halt("reset");
  }

  /**
   * Stop, the transport control: the panel goes back to Ready, so this page is
   * finished with and the position it was at goes with it. Pausing, closing
   * the tab and failing all keep theirs — those are reads that were
   * interrupted rather than ended.
   */
  function stop() {
    forgetPosition();
    return halt("stop");
  }

  /**
   * Write down where the playhead is, so a later read can carry on from it.
   *
   * Only a whole-page read has anywhere to carry on from: a selection read is
   * about text the user picked out, which may not be selected — or even be
   * there — next time. Nothing is remembered before the first audio plays
   * either, so a read that failed on its credentials cannot overwrite a
   * position with the top of the page.
   */
  function rememberPosition({ force = false } = {}) {
    if (!everPlayed || !doc || doc.scope !== "page" || !chunks.length) return;
    const now = Date.now();
    if (!force && now - rememberedAt < REMEMBER_EVERY_MS) return;
    rememberedAt = now;

    const entry = positions.entryFor({
      text: doc.text,
      charIndex: playheadCharIndex(),
      title: document.title,
      at: now,
    });
    positionEpoch += 1;
    resumePoint = positions.offered(entry) ? entry : null;
    positions.store(entry);
  }

  function forgetPosition() {
    positionEpoch += 1;
    resumePoint = null;
    rememberedAt = 0;
    positions.clear();
  }

  const ACTIVE = new Set(["loading", "playing", "paused"]);

  /**
   * When a click in the text is the reader's: while the voice is going, or
   * about to — a read starting, or a jump fetching its audio. Paused, the
   * page is the listener's to select and click in like any other page, so
   * the reader keeps out of it; the popup's play button is the way back in.
   */
  const CLICKABLE_STATUSES = new Set(["loading", "playing"]);

  /**
   * Move playback to the word at `charIndex` and keep reading from there.
   *
   * Three ways in, cheapest first. The word is in the chunk already playing:
   * a seek, no request at all. The word is in a chunk whose audio is already
   * in hand — the one just left, or the one prefetched ahead — so that audio
   * plays from the word's own timestamp. Otherwise nothing has been fetched
   * for the target yet, and a chunk boundary is forced at the clicked word
   * before requesting it: the chunk that comes back then *starts* at that word
   * rather than opening with text that would be synthesised only to be
   * skipped. That is both the fastest start and the fewest characters billed,
   * and it costs nothing, because re-cutting only moves boundaries nothing has
   * been spent on yet.
   */
  async function jumpToCharIndex(charIndex) {
    if (!doc || !chunks.length || charIndex < 0) return snapshot();
    if (!ACTIVE.has(state.status)) return snapshot();

    // Naming a sentence — by clicking it, or by stepping to it — is asking to
    // be taken there, so the view comes back to the read with the playhead.
    view.claim();

    const wordStart = align.wordStartAt(doc.text, charIndex);
    // While a chunk is still loading, `timeline` still describes the previous
    // one, so a seek would land in the wrong audio. That falls through to the
    // paths below, which re-join the load already in flight.
    const current = state.status === "loading" ? null : chunks[state.chunkIndex];

    if (current && wordStart >= current.start && wordStart < current.end && timeline) {
      player?.seek(align.timeForCharIndex(timeline, wordStart));
      repaint();
      if (state.status === "paused") await resume();
      return snapshot();
    }

    // Whatever the old position was loading or prefetching is no longer what
    // comes next, so retire that generation before starting the new one.
    // And retire a start that was still waiting for a click: this click is
    // the jump, and it must not also be the click that starts the audio
    // being left behind. The clip being left stops now. Leaving it running
    // while the status says Loading freezes the highlight and takes Pause
    // away, and a read that starts in another tab cannot silence it. A
    // failure of the new request restores the chunk list below so the
    // highlight still names the audio that is actually loaded.
    const superseded = apply({ type: "jump" });
    if (!superseded.accepted) return snapshot();
    stopLoop();
    player?.cancelStart();
    if (superseded.engine === "pause") player?.pause();

    const previousChunks = chunks;
    const previousIndex = state.chunkIndex;
    const previousCount = state.chunkCount;

    let target = align.chunkIndexFor(chunks, wordStart);
    let startTime = 0;
    const ready = cache.get(audioRequest(target));
    if (ready) {
      startTime = align.timeForCharIndex(ready.timeline, wordStart);
    } else {
      chunks = align.chunkRanges(doc.text, settings.chunkChars, {
        boundaries: [wordStart],
        firstChars: FIRST_CHUNK_CHARS,
      });
      target = align.chunkIndexFor(chunks, wordStart);
      state.chunkCount = chunks.length;
    }

    abortRequests(neighbourKeys(target));
    state.error = "";
    await playChunk(target, startTime, () => {
      chunks = previousChunks;
      state.chunkIndex = previousIndex;
      state.chunkCount = previousCount;
    });
    return snapshot();
  }

  /** Character index of the word being spoken, or the top of the chunk. */
  function playheadCharIndex() {
    if (timeline && player && state.status !== "loading") {
      const index = util.lastAtOrBefore(timeline.words, player.getTime());
      if (index >= 0) return timeline.words[index].start;
    }
    return chunks[state.chunkIndex]?.start ?? 0;
  }

  /**
   * Chunks already heard, oldest first, through the one the playhead is in.
   *
   * The chunk being played contributes its live timeline. Each earlier one
   * contributes audio already fetched for it, or the pace of this read when
   * that audio has been dropped, so a sentence that began before the join is
   * not timed as if it began at the join.
   */
  function heardPieces() {
    const rate = pacing.secondsPerChar;
    const playing = state.status !== "loading";
    const through = Math.max(0, state.chunkIndex);
    const pieces = [];
    for (let index = 0; index <= through && index < chunks.length; index += 1) {
      const chunk = chunks[index];
      let line = null;
      if (playing && index === state.chunkIndex) {
        line = timeline;
      } else {
        const request = audioRequest(index);
        line = request ? (cache.get(request)?.timeline ?? null) : null;
      }
      pieces.push({
        start: chunk.start,
        end: chunk.end,
        timeline: line,
        secondsPerChar: line ? 0 : rate,
      });
    }
    return pieces;
  }

  /** Seconds already heard of the sentence that contains `from`. */
  function sentenceElapsed(from) {
    sentences ??= align.sentences(doc.text);
    const pieces = heardPieces();
    const playing = state.status !== "loading" && timeline && player;
    const current = playing ? state.chunkIndex : align.chunkIndexFor(chunks, from);
    return align.spokenIntoSentence({
      spans: sentences,
      charIndex: from,
      pieces,
      current: Math.min(current, pieces.length - 1),
      playhead: playing ? player.getTime() : 0,
    });
  }

  /**
   * Step a sentence back (`delta` < 0) or forward, and keep reading.
   *
   * The destination is a character index in the sentence list of the whole
   * text, so a join that falls inside a sentence is not a place a step can
   * land. From there it is the same move as clicking a word: a seek when the
   * sentence is in the audio already in hand, and a chunk that begins at the
   * sentence when it is not. Stepping forward off the end of the text does
   * nothing; stepping back from the first sentence restarts it.
   */
  async function skipSentence(delta) {
    if (!doc || !chunks.length) return snapshot();
    if (!ACTIVE.has(state.status)) return snapshot();

    sentences ??= align.sentences(doc.text);
    const from = playheadCharIndex();
    const elapsed = delta < 0 ? sentenceElapsed(from) : 0;
    const target = align.sentenceStepTarget(sentences, from, delta, {
      elapsed,
      replayAfter: REPLAY_AFTER_SECONDS,
    });
    if (target < 0) return snapshot();

    return jumpToCharIndex(target);
  }

  /** Repaint the highlight at the playhead without waiting for a frame. */
  function repaint() {
    lastWord = -1;
    lastSentence = -1;
    wordHolds = true;
    sentenceHolds = true;
    update();
  }

  /**
   * A click in the text being read moves the read to the sentence it landed
   * in, and carries on from the start of that sentence.
   *
   * The sentence rather than the word: a click is a rough gesture at a place
   * in the page, and the thing the listener is pointing at is a thought, not
   * the fifth word of one. Starting mid-clause reads back as a fragment —
   * "restraint. There is no reservoir" — where the sentence from its start is
   * what they were asking to hear. It also agrees with everything else here:
   * the tint covers a sentence, stepping lands on sentence starts, and chunks
   * are cut on sentence boundaries, so the audio for a sentence start is
   * usually audio this tab has already been billed for.
   */
  function onTextClick(event) {
    if (!doc || !CLICKABLE_STATUSES.has(state.status)) return;
    const charIndex = extract.charIndexFromPoint(doc, event.clientX, event.clientY);
    // Outside the text being read — page furniture, or anywhere at all in a
    // selection read — and the click was never ours.
    if (charIndex < 0) return;
    sentences ??= align.sentences(doc.text);
    const sentenceStart = align.sentenceStartFrom(sentences, charIndex, 0);
    jumpToCharIndex(sentenceStart < 0 ? charIndex : sentenceStart).catch(reportError);
  }

  /**
   * Whether clicks are the reader's, right now.
   *
   * Only while there is a read to move: a page with nothing being read has no
   * use for a listener in its click path, and the cursor must not suggest
   * otherwise. `emit` is the one place every status change passes through, so
   * this follows the state rather than being switched on by hand at each of
   * the half-dozen places a read starts or ends.
   */
  let unwatchClicks = null;
  let markedRoot = null;

  const CLICKABLE = "data-read-aloud-jump";

  function syncClicks() {
    // Only where the words are in the page. Text fetched from elsewhere has
    // nothing on screen for a click to land on, and a cursor promising
    // otherwise over a canvas would be a lie.
    const wanted = Boolean(settings.clickToJump && doc?.mapped && CLICKABLE_STATUSES.has(state.status));
    if (wanted && !unwatchClicks) {
      unwatchClicks = pointer.watch(onTextClick, {
        hover: { test: overReadText, change: markClickable },
      });
    }
    if (!wanted && unwatchClicks) {
      // Unwatching reports the pointer as off the text, which takes the cue
      // off with it.
      unwatchClicks();
      unwatchClicks = null;
    }
  }

  /** Whether a click at this viewport point would move the read. */
  function overReadText(x, y) {
    return Boolean(doc) && extract.charIndexFromPoint(doc, x, y) >= 0;
  }

  /**
   * Whether the reader is listening for the page being scrolled, right now.
   *
   * On the same terms as the clicks above, and for the same reason: with
   * nothing being read, or with following turned off, there is nothing for a
   * scroll to mean and no reason to be in the page's scroll path at all.
   */
  let unwatchScroll = null;

  function syncScrollWatch() {
    // As above: with nothing in the page to follow, there is nothing for a
    // scroll to mean either.
    const wanted = Boolean(settings.autoScroll && doc?.mapped && ACTIVE.has(state.status));
    if (wanted && !unwatchScroll) unwatchScroll = view.watch();
    if (!wanted && unwatchScroll) {
      unwatchScroll();
      unwatchScroll = null;
    }
  }

  /**
   * The hover cue: one attribute on the element the text came out of, which
   * `highlight.css` turns into a pointer cursor — set only while the pointer
   * is on a character a click would jump to, so the cursor over the margins,
   * the gaps between paragraphs and anything else inside that element stays
   * the page's own. An attribute rather than a node, and gone the moment the
   * pointer leaves the text or the read stops being clickable — but it is
   * still the page's own element, which is the one thing in here that touches
   * the document rather than painting over it.
   *
   * A selection read gets no cue: the clickable text is the selection, not the
   * element it happened to be inside.
   */
  /**
   * The element whose cursor should say the words under the pointer are
   * clickable. On this page that is the element the text came from. Inside
   * a frame it is that frame's body: the page's cursor does not inherit
   * across the frame boundary.
   */
  function jumpRoot(point) {
    if (!point || typeof extract.viewAtPoint !== "function") return doc.root;
    const located = extract.viewAtPoint(point.x, point.y);
    const view = located?.view;
    if (!view || view === window) return doc.root;
    return view.document?.body || doc.root;
  }

  function markClickable(over, point) {
    const wanted = over && unwatchClicks && doc?.scope === "page" ? jumpRoot(point) : null;
    if (markedRoot === wanted) return;
    markedRoot?.removeAttribute?.(CLICKABLE);
    if (wanted?.ownerDocument && wanted.ownerDocument !== document) {
      highlight.armFrame(wanted.ownerDocument.defaultView);
    }
    wanted?.setAttribute?.(CLICKABLE, "");
    markedRoot = wanted;
  }

  async function toggle(args) {
    if (state.status === "playing") return pause();
    if (state.status === "paused") return resume();
    // The popup's main button is held while a chunk is in flight. A press
    // that arrives anyway — the panel painted a stale Resume before the page
    // could answer — must not abandon that request and start the read over.
    if (state.status === "loading") return snapshot();
    return start(args);
  }

  /**
   * The selection shortcut, before it does anything.
   *
   * Synchronous, so a keydown can decide whether to keep the event before
   * the read it starts has awaited anything.
   */
  function shortcutAction() {
    if (!ns.shortcut?.decide) return "ignore";
    const liveKey = extract.shortcutSelectionKey?.() || "";
    return ns.shortcut.decide({
      status: state.status,
      hasSelection: Boolean(liveKey),
      selectionChanged: ns.shortcut.selectionDiffers(liveKey, readSelectionKey, state.scope),
      editing: Boolean(extract.editingFocused?.()),
    });
  }

  const SHORTCUT_PAIR_MS = 80;

  /**
   * Start the selection, or pause, or resume.
   *
   * `origin` is `"key"` when the page saw the chord. The command message
   * passes the message object, which is the other half of the same press.
   */
  function shortcut(origin) {
    const source = origin === "key" ? "key" : "command";
    const now = Date.now();
    if (lastShortcutSource && lastShortcutSource !== source && now - lastShortcutAt < SHORTCUT_PAIR_MS) {
      return Promise.resolve(snapshot());
    }
    const action = shortcutAction();
    if (action === "ignore") return Promise.resolve(snapshot());
    lastShortcutSource = source;
    lastShortcutAt = now;
    switch (action) {
      case "hint":
        highlight.notify("Select some text to read it.", 2400);
        return Promise.resolve(snapshot());
      case "pause":
        return Promise.resolve(pause());
      case "resume":
        return resume();
      case "start":
        return start({ scope: "selection", fallback: false });
      default: {
        const unexpected = action;
        throw new Error(`Unhandled shortcut action ${unexpected}`);
      }
    }
  }

  async function setRate(rate) {
    // Retires a settings read that is still carrying the previous speed.
    settingsEpoch += 1;
    settings.rate = util.clamp(Number(rate) || 1, 0.5, 3);
    apply({ type: "rate" });
    player?.setRate(settings.rate);
    emit();
    return snapshot();
  }

  const handlers = {
    ping: () => ({ ok: true }),
    // Refreshed first so an opening popup never reports a key that has since
    // been saved, or a voice that has since changed.
    getState: async () => {
      // The reply itself is what the opening popup paints, after the resume
      // point below is filled in. Announcing from inside the refresh would
      // send a snapshot that does not have it yet, and a late copy of that
      // snapshot would wipe the point off the panel.
      //
      // The epoch is the other half. Stop, a pause, or a start moves the
      // position while this read is out. The snapshot those leave is the one
      // to answer with; the load must not put the old position back on it.
      const positionAt = positionEpoch;
      const [, stored] = await Promise.all([refreshSettings({ announce: false }), positions.load()]);
      if (positionAt === positionEpoch) {
        resumePoint = stored && positions.offered(stored) ? stored : null;
      }
      return snapshot();
    },
    start,
    toggle,
    shortcut,
    pause,
    resume,
    stop,
    skipSentence: (message) => skipSentence(message.delta),
    setRate: (message) => setRate(message.rate),
    settingsChanged: async () => {
      await refreshSettings();
      return snapshot();
    },
  };

  ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const handler = handlers[message?.type];
    if (!handler) return false;
    Promise.resolve(handler(message))
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  });

  /**
   * What a reader writes into the settings area that is not a setting: where
   * this page has got to, and which tab holds the read. Both are written
   * while a page is being read, and re-reading the settings for either would
   * be a round trip to the worker for a value that has not changed.
   */
  const READER_KEYS = new Set([positions.STORE_KEY, handoff.CLAIM_KEY]);

  ext.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    // A read starting in another tab arrives here, as that tab's claim.
    if (handoff.taken(changes)) yieldRead();
    if (Object.keys(changes).every((key) => READER_KEYS.has(key))) return;
    refreshSettings();
  });

  // Closing the tab or following a link is an interrupted read, not a finished
  // one, so the position is kept rather than stopped away.
  // Coming back from the back/forward cache is this document again, but the
  // popup has since followed a later one. A new sequence makes these
  // revisions count as newer than that page's.
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    bumpDocumentSeq();
    emit();
  });

  window.addEventListener("pagehide", () => {
    rememberPosition({ force: true });
    reset();
    // `reset` only announces a state it changed, and a tab leaving with
    // nothing playing changes none — so the listeners come off here.
    syncClicks();
    syncScrollWatch();
    // Nothing can be read from this document again, so the audio kept for it
    // is so many megabytes with nowhere to go.
    cache.clear();
    controls.detach();
    player?.destroy();
    player = null;
  });

  // `playback` says how the audio is being sped up — the e2e check that a
  // speed change never moves the pitch reads it.
  ns.reader = {
    refreshSettings,
    snapshot,
    playback: () => player?.playback ?? null,
    shortcut,
    shortcutAction,
  };
  refreshSettings();
})(globalThis.__readAloud);
