/**
 * The popup paints before it knows anything.
 *
 * Everything this panel needs — stored settings, the cached voice list, the
 * reader's state — costs at least one round trip, and reaching the reader can
 * cost much more: the background worker may have to start, then inject the
 * content scripts, then wait for a page whose main thread is busy. None of
 * that may stand between the user clicking the toolbar icon and seeing a
 * panel, so `popup.html` ships a complete default state that needs no script
 * at all, nothing here is awaited before that state is on screen, and the
 * settings module is pulled in dynamically rather than widening the module
 * graph the browser must finish before the document loads.
 *
 * What the panel shows in the meantime is the last thing anyone was told about
 * this tab, read out of `storage.session` — see `common/panel-cache.js`. It
 * arrives in a millisecond or two where the reader can take a second and a
 * half, so a popup opened on a page already being read shows the read rather
 * than "Checking…" over a dead transport. The live answer replaces it either
 * way, and `#status` says which of the two is on screen.
 *
 * `tools/popup-paint.js` measures all of it, and splits what this code costs
 * from what the browser spends opening a popup window at all.
 */
import { publicError } from "../common/redact.js";

const ext = globalThis.browser ?? globalThis.chrome;

/** The API key, held only so an error string can be scrubbed. Never rendered. */
let heldKeys = [];

/**
 * The settings module, fetched on first use rather than imported at the top.
 * A static import would put it, and everything it imports, in the graph the
 * browser has to finish before the document loads — which is the moment the
 * popup window is put on screen.
 */
let settingsModule = null;
const settingsApi = () => (settingsModule ??= import("../common/settings.js"));

let cacheModule = null;
const cacheApi = () => (cacheModule ??= import("../common/panel-cache.js"));

const el = {
  status: document.getElementById("status"),
  pageTitle: document.getElementById("page-title"),
  sentence: document.getElementById("sentence"),
  progressBar: document.getElementById("progress-bar"),
  chunkLabel: document.getElementById("chunk-label"),
  timeLeft: document.getElementById("time-left"),
  toggle: document.getElementById("toggle"),
  toggleLabel: document.getElementById("toggle-label"),
  previous: document.getElementById("previous"),
  next: document.getElementById("next"),
  stop: document.getElementById("stop"),
  resume: document.getElementById("resume"),
  resumeLabel: document.getElementById("resume-label"),
  startOver: document.getElementById("start-over"),
  rate: document.getElementById("rate"),
  rateValue: document.getElementById("rate-value"),
  voice: document.getElementById("voice"),
  message: document.getElementById("message"),
  auth: document.getElementById("auth"),
  authLabel: document.getElementById("auth-label"),
  signIn: document.getElementById("sign-in"),
  openOptions: document.getElementById("open-options"),
  shortcut: document.getElementById("shortcut"),
  scopeButtons: [...document.querySelectorAll("[data-scope]")],
  presets: [...document.querySelectorAll("[data-rate]")],
};

let scope = "page";
// Set when the user picks Whole page or Selection. The reader answers after
// the panel is open — on a busy page, after that click — and the answer
// carries the scope of whatever is already playing, which is the page when
// nothing is. That answer must not undo the choice Read is about to use.
let scopeChosen = false;
// Matches what the markup already shows, so the first render is a no-op
// rather than a flash of different text.
let current = { status: "pending" };

/**
 * Where what is on screen came from: the markup's own default, the state
 * remembered for this tab, or the reader itself. Once the reader has answered
 * nothing remembered may paint over it, however late the read arrives.
 */
let stateSource = "markup";
let authSource = "markup";

/**
 * The tab this panel was opened on. Reader announcements are broadcast to
 * every extension page, so a popup sitting on the tab that is speaking also
 * hears the tab that was paused to let it speak. Only this tab's state is
 * painted; Resume on the paused tab still belongs to a popup opened there.
 */
let boundTabId = 0;
let queuedState = null;
/**
 * Which document this panel is following, and the newest revision painted for
 * it. A message already in flight when a newer one was announced cannot paint
 * over it — the same ordering the session cache uses.
 *
 * Revision counts from zero in every document. A navigation therefore arrives
 * with a smaller number than the page that just left, and dropping it on that
 * comparison alone leaves the panel on the old page. The document sequence
 * orders the pages; the revision orders messages inside one page.
 */
let shownSeq = -1;
let shownRevision = -1;
/**
 * Bumped when the listener starts or stops a read, steps, or otherwise
 * changes what the panel is following. A state read that left before that
 * click resolves afterwards, often carrying the same revision the click
 * just published — or a higher one copied at the end of the read — and
 * must not paint over the click.
 */
let pullGeneration = 0;

/**
 * Whether `state` is news for the document on screen.
 *
 * A sequence below the one already painted is a page this panel has left,
 * including a message that was in flight across the navigation. The same
 * sequence with an older revision is a stale report from the current page.
 * Either one is dropped. Accepting a state records it as what is showing.
 */
function newerState(state) {
  const hasRevision = Number.isFinite(state?.revision);
  const hasSeq = Number.isFinite(state?.documentSeq);
  if (!hasRevision && !hasSeq) return true;
  const seq = hasSeq ? state.documentSeq : Math.max(shownSeq, 0);
  const revision = hasRevision ? state.revision : shownRevision;
  if (seq < shownSeq) return false;
  if (seq === shownSeq && revision < shownRevision) return false;
  shownSeq = seq;
  if (hasRevision) shownRevision = revision;
  return true;
}

/**
 * Bumped when the speed on screen comes from the reader or from the slider.
 * A settings read that left before that change answers with the old speed,
 * and must not put it back.
 */
let rateGeneration = 0;

const tabReady = ext.tabs
  .query({ active: true, currentWindow: true })
  .then(([tab]) => {
    if (tab?.id) boundTabId = tab.id;
    const queued = queuedState;
    queuedState = null;
    if (queued && queued.tabId === boundTabId) show(queued.state, "live");
    return tab ?? null;
  })
  .catch(() => null);

/**
 * Whether `state` would put a resume point back onto the revision already
 * on screen.
 *
 * Stop publishes an idle snapshot with no position. The state read that was
 * already in flight finishes afterwards, copies that revision, and still
 * carries the position it loaded. Same revision, so the ordering check lets
 * it through, and the panel offers Continue for a place Stop forgot.
 */
function forgottenResume(state) {
  if (stateSource !== "live" || state?.status !== "idle" || !state.resume) return false;
  if (current?.status !== "idle" || current.resume) return false;
  if (!Number.isFinite(state.revision) || state.revision !== shownRevision) return false;
  if (Number.isFinite(state.documentSeq) && state.documentSeq !== shownSeq) return false;
  return true;
}

function show(state, source) {
  if (source === "cache" && stateSource === "live") return;
  if (state && forgottenResume(state)) state = { ...state, resume: null };
  if (state && !newerState(state)) return;
  stateSource = source;
  render(state, { rateFromReader: source === "live" });
}

const LABELS = {
  pending: { status: "Checking…", action: "Read" },
  idle: { status: "Ready", action: "Read" },
  loading: { status: "Loading", action: "Loading…" },
  playing: { status: "Playing", action: "Pause" },
  paused: { status: "Paused", action: "Resume" },
  error: { status: "Error", action: "Try again" },
};

/** Statuses with something to stop, step through or resume. */
const ACTIVE = new Set(["loading", "playing", "paused"]);

/**
 * How long there is left to listen, in the words someone would use.
 *
 * Rounded to the minute, and never to a precision the estimate does not have:
 * the reader knows the chunk in hand exactly and multiplies out the rest, so
 * "about 14 min" is the honest form of 13 minutes and 52 seconds. Under a
 * minute it stops counting down altogether — a number ticking 50, 49, 48 is
 * the part of a progress display nobody wanted.
 */
function timeLeft(seconds) {
  if (!(seconds > 0)) return "";
  if (seconds < 60) return "under a minute left";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `about ${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `about ${hours} h ${rest} min left` : `about ${hours} h left`;
}

function renderTimeLeft() {
  const remaining = timeLeft(current.remainingSeconds);
  el.timeLeft.textContent = remaining;
  el.timeLeft.hidden = !remaining;
}

/**
 * Keep the estimate current in a panel left open.
 *
 * The reader announces its state when something happens to it — a chunk
 * boundary, a pause, a jump, the voice moving into another sentence — not on
 * a timer, because a message a second from every reading tab is exactly the
 * traffic that keeps a background worker from ever being allowed to sleep.
 * So the panel counts the seconds down itself,
 * from the number the reader gave it, and the next announcement puts it right.
 */
let ticking = 0;
let progressClock = 0;
let progressAnchor = null;

function stopProgressClock() {
  if (progressClock) clearTimeout(progressClock);
  progressClock = 0;
}

/**
 * Where the bar was when the reader last spoke, and how fast it moves.
 *
 * Announcements arrive at a pause, a jump, a part boundary, or when the
 * sentence being spoken changes. They do not arrive on a timer, so the bar
 * has to walk the rest of the way itself.
 * It stops at the end of the part in hand: the next announcement is what
 * steps into the part after it.
 */
function anchorProgress(state) {
  const chunkCount = state.chunkCount || 0;
  const perSecond =
    state.status === "playing" && state.spanSeconds > 0 && chunkCount > 0
      ? (Number(state.rate) || 1) / (state.spanSeconds * chunkCount)
      : 0;
  const ceiling = chunkCount > 0 ? Math.min(1, ((state.chunkIndex ?? 0) + 1) / chunkCount) : 1;
  progressAnchor = {
    progress: state.progress ?? 0,
    at: performance.now(),
    perSecond,
    ceiling,
  };
}

function paintProgress() {
  progressClock = 0;
  if (!progressAnchor) return;
  const elapsed = (performance.now() - progressAnchor.at) / 1000;
  const progress = Math.min(
    progressAnchor.ceiling,
    Math.max(0, progressAnchor.progress + progressAnchor.perSecond * elapsed),
  );
  const width = `${Math.round(progress * 100)}%`;
  if (el.progressBar.style.width !== width) el.progressBar.style.width = width;
  el.progressBar.parentElement?.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
  // A timer, not an animation frame. A frame only runs while the panel is
  // being painted, and a panel that the browser has set aside — or a check
  // that opens one in the background — would leave the bar where the last
  // announcement put it. The time-left line already counts this way.
  if (progressAnchor.perSecond > 0 && progress + 1e-4 < progressAnchor.ceiling) {
    progressClock = setTimeout(paintProgress, 100);
  }
}

function countDown() {
  clearInterval(ticking);
  if (current.status !== "playing" || !(current.remainingSeconds > 0)) return;
  ticking = setInterval(() => {
    current.remainingSeconds = Math.max(0, current.remainingSeconds - 1);
    renderTimeLeft();
  }, 1000);
}

/**
 * The sentence under the title, with the spoken word marked.
 *
 * The offsets name a slice of this exact string. Anything else — a missing
 * mark, or one that no longer matches — is the sentence with no mark, which
 * is what the panel showed before it knew the word.
 *
 * The panel keeps two lines. When the marked word sits past those, the
 * sentence scrolls so the word is in them, with a line of the sentence
 * ahead of it when there is room. A short sentence, and a word still in the
 * opening, stay put.
 */
function paintSentence(sentence, mark) {
  if (!el.sentence) return;
  el.sentence.replaceChildren();
  el.sentence.scrollTop = 0;
  const text = String(sentence || "");
  const loading = !text && (current.status === "pending" || current.status === "loading");
  el.sentence.dataset.state = text ? "ready" : loading ? "loading" : "empty";
  if (!text) {
    if (loading) {
      const full = document.createElement("span");
      full.className = "skeleton skeleton--line";
      const short = document.createElement("span");
      short.className = "skeleton skeleton--line skeleton--short";
      el.sentence.append(full, short);
    }
    return;
  }
  const start = mark?.start;
  const end = mark?.end;
  const marked =
    Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start && end <= sentence.length;
  if (!marked) {
    el.sentence.textContent = sentence;
    return;
  }
  const word = document.createElement("mark");
  word.className = "sentence__word";
  word.textContent = sentence.slice(start, end);
  el.sentence.append(sentence.slice(0, start), word, sentence.slice(end));
  revealSpokenWord(word);
}

/**
 * Scroll the two-line sentence so `word` is on screen.
 *
 * Just enough to bring it in, so a word on the second line does not jump,
 * and a word further down sits on the bottom line with the line above it
 * still showing. A word taller than the window is pinned to the top.
 */
function revealSpokenWord(word) {
  const box = el.sentence;
  const view = box.getBoundingClientRect();
  const mark = word.getBoundingClientRect();
  if (view.height <= 0) return;
  const max = Math.max(0, box.scrollHeight - box.clientHeight);
  let delta = 0;
  if (mark.height >= view.height) {
    if (mark.top < view.top - 0.5) delta = mark.top - view.top;
  } else if (mark.bottom > view.bottom + 0.5) {
    delta = mark.bottom - view.bottom + 1;
  } else if (mark.top < view.top - 0.5) {
    delta = mark.top - view.top;
  }
  if (!delta) return;
  box.scrollTop = Math.max(0, Math.min(box.scrollTop + delta, max));
}

function render(state, { rateFromReader = false } = {}) {
  current = state ?? { status: "idle" };
  const label = LABELS[current.status] ?? LABELS.idle;

  el.status.textContent = label.status;
  el.status.dataset.state = current.status;
  el.status.dataset.source = stateSource;

  // Where this page was left off, when the reader found one worth continuing
  // from. Only a whole-page read has one, and only with nothing playing is
  // there a choice to make about it.
  const left = scope === "page" && !ACTIVE.has(current.status) ? current.resume : null;
  el.resume.hidden = !left;
  el.chunkLabel.hidden = Boolean(left);
  if (left) el.resumeLabel.textContent = `Left off ${Math.round(left.percent * 100)}% through`;

  el.toggleLabel.textContent =
    current.status === "idle" || current.status === "error" || current.status === "pending"
      ? left
        ? "Continue page"
        : `${label.action} ${scope === "selection" ? "selection" : "page"}`
      : label.action;

  const active = ACTIVE.has(current.status);
  el.toggle.disabled = current.status === "loading";
  el.previous.disabled = !active;
  el.next.disabled = !active;
  // A failed jump used to leave the previous audio playing with Stop disabled,
  // because error is not a read to step through. Stop still ends it.
  el.stop.disabled = !active && current.status !== "error";
  el.pageTitle.textContent = current.title ?? "";
  paintSentence(ACTIVE.has(current.status) ? String(current.sentence || "").trim() : "", current.sentenceWord);
  anchorProgress(current);
  stopProgressClock();
  paintProgress();
  // The reader is the one that knows the speed in force. A settings read can
  // still be in flight with the speed from before a change, so a number that
  // arrived with the reader wins, and that read is ignored when it lands.
  if (rateFromReader && Number.isFinite(Number(current.rate)) && document.activeElement !== el.rate) {
    rateGeneration += 1;
    setRateUi(current.rate);
  }

  if (current.chunkCount) {
    const scopeWord = current.scope === "selection" ? "selection" : "page";
    el.chunkLabel.textContent = `Part ${(current.chunkIndex ?? 0) + 1} of ${current.chunkCount} · ${scopeWord}`;
  } else {
    el.chunkLabel.textContent = "";
  }

  renderTimeLeft();
  countDown();

  const scrub = (text) => (text ? publicError(text, heldKeys) : "");
  const problem = current.status === "error" ? scrub(current.error) : "";
  const missingCredential =
    current.hasCredential === false ? "Sign in with xAI, or add an API key in Settings, to start." : "";
  const text = problem || scrub(current.notice) || missingCredential;
  el.message.textContent = text;
  el.message.hidden = !text;
  el.message.classList.toggle("message--notice", !problem && Boolean(current.notice));
}

/**
 * The credential row: which of the two the extension would use for the next
 * read, and a way to sign in when there is no sign-in yet.
 *
 * The flow itself belongs to the worker. This panel closes the moment the
 * approval tab takes focus, and the sign-in has to survive that.
 */
function renderAuth({ signedIn, tierDenied, hasApiKey, pending }, source = "live") {
  if (source === "cache" && authSource === "live") return;
  authSource = source;
  el.auth.dataset.source = source;
  if (pending) {
    el.auth.dataset.state = "pending";
    el.authLabel.textContent = "Waiting for xAI approval — see Settings";
    el.signIn.hidden = true;
    return;
  }
  if (signedIn && tierDenied) {
    el.auth.dataset.state = "tierDenied";
    el.authLabel.textContent = hasApiKey
      ? "xAI sign-in gated — using the API key"
      : "xAI sign-in gated — add an API key";
    el.signIn.hidden = true;
    return;
  }
  if (signedIn) {
    el.auth.dataset.state = "signedIn";
    el.authLabel.textContent = "Signed in with xAI";
    el.signIn.hidden = true;
    return;
  }
  el.auth.dataset.state = hasApiKey ? "apiKey" : "none";
  el.authLabel.textContent = hasApiKey ? "Using your xAI API key" : "No xAI credentials";
  el.signIn.hidden = false;
}

async function loadAuth() {
  try {
    const [auth, stored] = await Promise.all([
      ext.runtime.sendMessage({ type: "xaiAuthState" }),
      ext.storage.local.get("apiKey"),
    ]);
    if (!auth?.ok) return;
    heldKeys = typeof stored?.apiKey === "string" && stored.apiKey ? [stored.apiKey] : [];
    renderAuth({
      signedIn: auth.status.signedIn,
      tierDenied: auth.status.tierDenied,
      hasApiKey: Boolean(stored?.apiKey),
      pending: auth.pending,
    });
  } catch {
    // Leave the row hidden rather than claim something about credentials.
  }
}

el.signIn.addEventListener("click", async () => {
  authSource = "live";
  el.signIn.disabled = true;
  el.authLabel.textContent = "Asking xAI for a sign-in code…";
  try {
    const response = await ext.runtime.sendMessage({ type: "xaiSignIn" });
    if (!response?.ok) throw new Error(response?.error || "Could not start the sign-in.");
    el.auth.dataset.state = "pending";
    el.authLabel.textContent = `Approve with code ${response.flow.userCode}`;
    el.signIn.hidden = true;
  } catch (error) {
    el.auth.dataset.state = "none";
    el.authLabel.textContent = publicError(error, heldKeys);
  } finally {
    el.signIn.disabled = false;
  }
});

function setScope(next, { user = false } = {}) {
  if (!user && scopeChosen) return;
  if (user) scopeChosen = true;
  scope = next;
  for (const button of el.scopeButtons) {
    const active = button.dataset.scope === next;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-checked", String(active));
  }
  render(current);
}

function setRateUi(rate) {
  el.rate.value = String(rate);
  el.rateValue.textContent = `${Number(rate).toFixed(2).replace(/0$/, "").replace(/\.$/, ".0")}×`;
  for (const chip of el.presets) {
    chip.classList.toggle("is-active", Number(chip.dataset.rate) === Number(rate));
  }
}

/** Actions whose answer replaces an in-flight state read. A speed or voice change does not. */
const SUPERSEDES_PULL = new Set(["toggle", "start", "stop", "pause", "resume", "skipSentence"]);

async function control(action, args = {}) {
  if (SUPERSEDES_PULL.has(action)) pullGeneration += 1;
  try {
    const response = await ext.runtime.sendMessage({ type: "control", action, args });
    if (!response?.ok) throw new Error(response?.error || "Something went wrong.");
    show(response.state, "live");
  } catch (error) {
    show({ status: "error", error: publicError(error, heldKeys), chunkCount: current.chunkCount ?? 0 }, "live");
  }
}

async function saveSettings(patch) {
  const { setSettings } = await settingsApi();
  await setSettings(patch);
}

async function loadVoices(selected) {
  const [{ FALLBACK_VOICES }, { cachedVoices }] = await Promise.all([
    settingsApi(),
    ext.storage.local.get("cachedVoices"),
  ]);

  let voices = Array.isArray(cachedVoices) && cachedVoices.length ? cachedVoices : FALLBACK_VOICES;
  if (!voices.some((voice) => voice.voice_id === selected)) {
    voices = [{ voice_id: selected, name: selected }, ...voices];
  }
  el.voice.replaceChildren(
    ...voices.map((voice) => {
      const option = document.createElement("option");
      option.value = voice.voice_id;
      option.textContent = voice.name || voice.voice_id;
      option.selected = voice.voice_id === selected;
      return option;
    }),
  );
}

el.toggle.addEventListener("click", () => {
  // Held while a chunk is in flight. A click that still arrives must not be
  // forwarded: toggle on that chunk is what starts the read over.
  if (current.status === "loading") return;
  control("toggle", { scope });
});
// The one way to ask for the top of a page that was left part-read.
el.startOver.addEventListener("click", () => control("start", { scope: "page", from: "start" }));
el.previous.addEventListener("click", () => control("skipSentence", { delta: -1 }));
el.next.addEventListener("click", () => control("skipSentence", { delta: 1 }));
el.stop.addEventListener("click", () => control("stop"));

for (const button of el.scopeButtons) {
  button.addEventListener("click", () => setScope(button.dataset.scope, { user: true }));
}

el.rate.addEventListener("input", () => {
  rateGeneration += 1;
  setRateUi(el.rate.value);
});
el.rate.addEventListener("change", async () => {
  const rate = Number(el.rate.value);
  rateGeneration += 1;
  await saveSettings({ rate });
  await control("setRate", { rate });
});

for (const chip of el.presets) {
  chip.addEventListener("click", async () => {
    const rate = Number(chip.dataset.rate);
    rateGeneration += 1;
    setRateUi(rate);
    await saveSettings({ rate });
    await control("setRate", { rate });
  });
}

el.voice.addEventListener("change", async () => {
  if (!el.voice.value) return;
  await saveSettings({ voiceId: el.voice.value });
  await ext.runtime.sendMessage({ type: "control", action: "settingsChanged" }).catch(() => {});
});

el.openOptions.addEventListener("click", () => {
  ext.runtime.openOptionsPage();
  window.close();
});

ext.runtime.onMessage.addListener((message) => {
  if (message?.type === "tabStateChanged") {
    // Asked before the browser has said which tab this panel belongs to.
    // Held, not painted: the other tab's pause is what used to replace the
    // read that is actually on screen.
    if (!boundTabId) {
      queuedState = message;
      return;
    }
    if (message.tabId !== boundTabId) return;
    show(message.state, "live");
  }
  if (message?.type === "xaiAuthChanged") loadAuth();
});

/**
 * The last thing anyone knew about this tab, painted into the panel if the
 * reader has not answered yet.
 *
 * Two reads, both cheap: which tab the panel is acting on, and what was
 * remembered about it. Neither touches the background worker — `tabs.query`
 * is answered by the browser itself and `storage.session` is held in memory —
 * so this lands in a millisecond or two where the reader can take a second and
 * a half. Nothing is awaited before the panel is on screen either way.
 */
async function loadRemembered() {
  const stamped = pullGeneration;
  try {
    const [{ readAuth, readTabState }, tab] = await Promise.all([cacheApi(), tabReady]);
    const [state, auth] = await Promise.all([readTabState(tab?.id), readAuth()]);
    // A Stop or a Play landed while this was out. The cache is the world
    // from before that click.
    if (stamped !== pullGeneration) return;
    if (state) {
      show(state, "cache");
      if (state.scope) setScope(state.scope);
    }
    if (auth) {
      renderAuth(auth, "cache");
      // Whether there is any way to read at all is the one thing the panel
      // says that is about the credentials rather than about the reader, so
      // the remembered credentials answer it without the reader.
      show(
        {
          ...current,
          hasApiKey: auth.hasApiKey,
          signedIn: auth.signedIn,
          hasCredential: (auth.signedIn && !auth.tierDenied) || auth.hasApiKey,
        },
        "cache",
      );
    }
  } catch {
    // Nothing remembered, or no session storage to remember it in. The markup's
    // own default state is already on screen.
  }
}

/**
 * Reader state and stored settings are fetched side by side, and each is
 * rendered as it lands rather than waiting for the other. The reader is the
 * slow half, since reaching it can mean starting the worker and injecting the
 * content scripts.
 *
 * Nothing here is awaited before the panel exists: the document is already
 * parsed and painted from its own markup, and every call below only replaces
 * text in place when it answers.
 */
function load() {
  // After the markup is on screen, and not awaited: the chord is a trip to
  // the browser, and the footer already has its place.
  loadShortcut();
  // Pure message passing, so starting it now costs the renderer nothing, and
  // it is much the slowest answer to come back.
  const stamped = pullGeneration;
  const reader = ext.runtime
    .sendMessage({ type: "getTabState" })
    .then((response) => {
      if (!response?.ok) throw new Error(response?.error || "Something went wrong.");
      // The listener already Stopped, Played, or stepped. This read left
      // before that and must not paint over it, whatever revision it copied
      // on the way out. Returning the state — rather than null — keeps the
      // credential fallback below from treating a dropped read as a reader
      // it could not reach.
      if (stamped !== pullGeneration) return response.state ?? { status: "idle" };
      // The worker answers for whichever tab was active when it handled the
      // ask. A panel already bound to another tab does not paint that.
      if (response.tabId && boundTabId && response.tabId !== boundTabId) return null;
      show(response.state, "live");
      if (response.state?.scope) setScope(response.state.scope);
      return response.state;
    })
    .catch((error) => {
      show({ status: "error", error: publicError(error, heldKeys) }, "live");
      return null;
    });

  // Started alongside it, and much the quicker of the two.
  loadRemembered();

  // Fetching and compiling the settings module is work for this thread, so it
  // waits until a frame has been handed over. The speed and voice controls
  // show their defaults in the meantime.
  requestAnimationFrame(() =>
    setTimeout(async () => {
      let stored = null;
      const seenRate = rateGeneration;
      try {
        const { getSettings } = await settingsApi();
        stored = await getSettings();
        // The reader, or the slider, may have named a newer speed while this
        // read was out. That one stays.
        if (seenRate === rateGeneration) setRateUi(stored.rate);
        await loadVoices(stored.voiceId);
      } catch {
        // Leave the controls on their defaults.
      }
      // Which credential is in play does not depend on reaching the reader, so
      // it is asked for separately and shown either way.
      const credentials = loadAuth();
      // A reader we could not reach says nothing about credentials, so say it
      // here instead.
      if ((await reader) === null && stored) {
        const auth = await ext.runtime.sendMessage({ type: "xaiAuthState" }).catch(() => null);
        const signedIn = Boolean(auth?.ok && auth.status.signedIn && !auth.status.tierDenied);
        show({ ...current, hasCredential: Boolean(stored.apiKey) || signedIn }, "live");
      }
      await credentials;
    }, 0),
  );
}

/**
 * The chord the browser has for the selection shortcut, including a rebinding.
 *
 * Asked after the panel is already painted. `commands.getAll` is a trip to
 * the browser, and the footer holds its place while that is out.
 */
function loadShortcut() {
  const commands = ext.commands;
  if (!commands?.getAll || !el.shortcut) return;
  commands
    .getAll()
    .then((list) => {
      const command = (list || []).find((item) => item.name === "toggle-read");
      const shortcut = String(command?.shortcut || "");
      if (!shortcut) return;
      const mac = /Mac|iPhone|iPad/.test(navigator.platform || "");
      el.shortcut.textContent = mac ? shortcut.replaceAll("Alt", "Option") : shortcut;
      el.shortcut.title = "Read the selection, or pause and resume";
    })
    .catch(() => {});
}

// Safe to start straight away: the panel is already on screen from its own
// markup, and nothing above occupies this thread long enough to hold a frame.
load();

// The panel tests paint a sentence without going through the reader.
globalThis.__readAloudPanel = { paintSentence };
