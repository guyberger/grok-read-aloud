/**
 * Playback, popup, highlight, and failure scenarios for seed 20261129.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.6 Georgia, serif; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const SHORT =
  "The mill wheel turns while the pond empties through the sluice. The keeper writes the hour, checks the brake, and walks the length of the dam before the tide comes back in.";

export const playPages = new Map();

playPages.set(
  "short-read.html",
  shell("Short mill", `<article id="story"><h1>The wheel</h1><p id="body">${SHORT}</p></article>`),
);

playPages.set(
  "two-beats.html",
  shell(
    "Two beats",
    `<article id="story">
      <p id="one">FIRSTTOKEN The morning note names the sluice and the brake.</p>
      <p id="two" style="margin-top:72px">SECONDTOKEN The evening note names the elm bucket and the spring tide.</p>
    </article>`,
  ),
);

export function playScenarios(ctx) {
  const {
    SEED,
    applySettings,
    navigate,
    control,
    probe,
    until,
    sleep,
    setFault,
    resetMock,
    requests,
    article,
    save,
    screenshot,
    capture,
    activate,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    evaluate,
  } = ctx;

  const SECONDS_PER_CHAR = 0.055;

  async function openPopup() {
    const created = await browser.send("Target.createTarget", {
      url: `chrome-extension://${extensionId()}/popup/popup.html`,
      background: true,
    });
    const info = await findTarget((target) => target.id === created.targetId, "popup");
    const popup = await new Session(info.webSocketDebuggerUrl).open();
    await popup.send("Runtime.enable");
    await attachConsole(popup, "popup");
    await popup.send("Page.enable").catch(() => {});
    await popup.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await popup
      .send("Emulation.setDeviceMetricsOverride", {
        width: 380,
        height: 640,
        deviceScaleFactor: 1,
        mobile: false,
      })
      .catch(() => {});
    return {
      popup,
      async close() {
        await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
        popup.close();
      },
    };
  }

  async function popupView(popup) {
    return popup.evaluate(`(() => {
      const bar = document.getElementById("progress-bar");
      const width = bar?.style.width || "";
      const percent = Number(width.replace("%", ""));
      return {
        status: document.getElementById("status")?.textContent || "",
        state: document.getElementById("status")?.dataset.state || "",
        source: document.getElementById("status")?.dataset.source || "",
        label: document.getElementById("toggle-label")?.textContent || "",
        bar: width,
        percent: Number.isFinite(percent) ? percent : null,
        timeLeft: document.getElementById("time-left")?.textContent || "",
        rate: document.getElementById("rate-value")?.textContent || "",
        stopDisabled: document.getElementById("stop")?.disabled ?? null,
      };
    })()`);
  }

  async function spokenText() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  function norm(text) {
    return String(text || "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  }

  return [
    {
      name: "playback-sweep",
      async run() {
        const problems = [];
        const notes = [];
        const evidence = {};

        await applySettings({
          chunkChars: 4000,
          rate: 1,
          autoScroll: false,
          clickToJump: true,
          readCodeBlocks: false,
          voiceId: "eve",
          language: "en",
        });
        await navigate(`short-read.html?seed=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.2, 10000);
        if (playing.status !== "playing") {
          return { ok: false, detail: `short page did not start ${playing.status} ${playing.error}` };
        }

        const submission = (await requests())[0]?.text || "";
        const samples = [];
        for (let i = 0; i < 8; i += 1) {
          const sample = await probe();
          const judged = await evaluate(`
            (() => {
              const text = ${JSON.stringify(submission)};
              const time = ${Number(sample.time) || 0};
              const words = globalThis.__readAloud.align.words(text);
              const index = Math.max(0, Math.min(text.length - 1, Math.floor(time / ${SECONDS_PER_CHAR})));
              let at = words.findIndex((word) => index >= word.start && index < word.end);
              if (at < 0) {
                for (let i = words.length - 1; i >= 0; i -= 1) {
                  if (words[i].start <= index) { at = i; break; }
                }
              }
              const highlight = ${JSON.stringify(sample.word || "")};
              const sentenceNodes = CSS.highlights?.get?.("read-aloud-sentence");
              let sentence = "";
              if (sentenceNodes) for (const range of sentenceNodes) sentence += range.toString();
              const around = [];
              for (const delta of [-1, 0, 1]) {
                const word = words[at + delta];
                if (word) around.push(text.slice(word.start, word.end));
              }
              return { index, at, expected: at >= 0 ? text.slice(words[at].start, words[at].end) : "", around, highlight, sentence };
            })()
          `);
          const spoken = norm(judged.highlight);
          const near = judged.around.map(norm);
          const aligned = spoken && near.includes(spoken);
          const inSentence = !judged.sentence || !spoken || judged.sentence.includes(judged.highlight);
          samples.push({ time: sample.time, ...judged, aligned, inSentence });
          if (!aligned) problems.push(`highlight "${judged.highlight}" at ${sample.time.toFixed(2)}s, expected ${judged.expected}`);
          if (!inSentence) problems.push(`word "${judged.highlight}" outside sentence "${judged.sentence.slice(0, 80)}"`);
          await sleep(180);
        }
        evidence.samples = samples;
        if (samples.some((sample) => sample.aligned)) notes.push("highlight matched the clock");

        await activate();
        const panel = await openPopup();
        let before;
        let after;
        try {
          const deadline = Date.now() + 2500;
          before = await popupView(panel.popup);
          while (Date.now() < deadline && before.state !== "playing") {
            await sleep(80);
            before = await popupView(panel.popup);
          }
          const readerBefore = await probe();
          await sleep(2500);
          after = await popupView(panel.popup);
          const readerAfter = await probe();
          evidence.popup = { before, after, readerBefore, readerAfter };
          const readerDelta = (readerAfter.time || 0) - (readerBefore.time || 0);
          const barDelta = (after.percent ?? 0) - (before.percent ?? 0);
          if (before.state !== "playing") {
            problems.push(`popup opened as ${before.state || before.status} while the page was playing`);
          } else {
            notes.push(`popup bar ${before.bar} → ${after.bar} over ${readerDelta.toFixed(2)}s (delta ${barDelta})`);
          }
          if (after.state === "playing") {
            await panel.popup.evaluate(`document.getElementById("toggle").click()`);
            await sleep(400);
            const pausedPanel = await popupView(panel.popup);
            const pausedReader = await probe();
            evidence.pause = { pausedPanel, pausedReader };
            if (pausedPanel.state !== "paused" || pausedReader.status !== "paused" || pausedReader.paused === false) {
              problems.push(
                `popup pause left panel ${pausedPanel.state}/${pausedPanel.label} reader ${pausedReader.status} paused ${pausedReader.paused}`,
              );
            } else {
              notes.push("popup pause agreed");
            }
          }
          await capture(panel.popup, "play-popup.png");
        } finally {
          await panel.close();
        }

        await control("stop");
        await sleep(300);
        const stopped = await probe();
        const atStop = stopped.time;
        await sleep(450);
        const later = await probe();
        evidence.stop = { stopped, later };
        if (stopped.status !== "idle" || later.paused === false || Math.abs((later.time || 0) - (atStop || 0)) > 0.08) {
          problems.push(`audio after stop (${later.status} paused ${later.paused} ${atStop} → ${later.time})`);
        } else if (later.word) {
          problems.push(`highlight "${later.word}" remained after stop`);
        } else {
          notes.push("stop silenced");
        }

        await resetMock();
        await navigate(`two-beats.html?seed=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const beats = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (beats.status !== "playing") {
          problems.push(`two-beats did not start ${beats.status} ${beats.error}`);
        } else {
          const gap = await evaluate(`
            (() => {
              const one = document.getElementById("one").getBoundingClientRect();
              const two = document.getElementById("two").getBoundingClientRect();
              return {
                x: Math.round(one.left + 24),
                y: Math.round((one.bottom + two.top) / 2),
                gap: Math.round(two.top - one.bottom),
              };
            })()
          `);
          evidence.gap = gap;
          if (gap.gap > 20) {
            await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: gap.x, y: gap.y, buttons: 0 });
            await sleep(250);
            const cue = await evaluate(`
              (() => {
                const under = document.elementFromPoint(${gap.x}, ${gap.y});
                const doc = globalThis.__readAloud.extract.extract("page");
                return {
                  cursor: under ? getComputedStyle(under).cursor : null,
                  marked: document.querySelectorAll("[data-read-aloud-jump]").length,
                  index: globalThis.__readAloud.extract.charIndexFromPoint(doc, ${gap.x}, ${gap.y}),
                  tag: under?.tagName || "",
                };
              })()
            `);
            evidence.cue = cue;
            const beforeClick = await probe();
            await article.send("Input.dispatchMouseEvent", {
              type: "mousePressed",
              x: gap.x,
              y: gap.y,
              button: "left",
              buttons: 1,
              clickCount: 1,
            });
            await article.send("Input.dispatchMouseEvent", {
              type: "mouseReleased",
              x: gap.x,
              y: gap.y,
              button: "left",
              buttons: 0,
              clickCount: 1,
            });
            await sleep(500);
            const afterClick = await probe();
            evidence.gapClick = { before: beforeClick.word, after: afterClick.word, time: [beforeClick.time, afterClick.time] };
            if (cue.cursor === "pointer" || cue.marked > 0) {
              problems.push(`gap cursor ${cue.cursor} marked ${cue.marked} index ${cue.index} on ${cue.tag}`);
            }
            if (afterClick.word && beforeClick.word && afterClick.word !== beforeClick.word && /SECOND|evening|elm/i.test(afterClick.word)) {
              problems.push(`click in the paragraph gap jumped to "${afterClick.word}"`);
            }
            if (!problems.some((problem) => problem.startsWith("gap") || problem.startsWith("click in the paragraph"))) {
              notes.push(`gap ${gap.gap}px cursor ${cue.cursor}`);
            }
          }
        }

        await control("stop");
        await resetMock();
        const selected = await evaluate(`
          (() => {
            const paragraph = document.getElementById("one");
            const range = document.createRange();
            range.selectNodeContents(paragraph);
            const selection = getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            return selection.toString();
          })()
        `);
        await control("start", { scope: "selection", from: "start" });
        const selectionPlay = await until(
          (sample) => (sample.status === "playing" && sample.word) || sample.status === "error",
          10000,
        );
        const selectionText = await spokenText();
        evidence.selection = { selected, status: selectionPlay.status, text: selectionText.slice(0, 240) };
        if (!selected.includes("FIRSTTOKEN")) {
          problems.push("could not select the first paragraph");
        } else if (selectionPlay.status !== "playing") {
          problems.push(`selection read ${selectionPlay.status} ${selectionPlay.error}`);
        } else if (!selectionText.includes("FIRSTTOKEN") || selectionText.includes("SECONDTOKEN")) {
          problems.push(`selection leaked or skipped: ${selectionText.slice(0, 160)}`);
        } else {
          notes.push("selection stayed inside");
        }

        await control("stop");
        await resetMock();
        await navigate("iframe.html");
        await control("start", { scope: "page", from: "start" });
        const framePlay = await until(
          (sample) => (sample.status === "playing" && sample.word) || sample.status === "error",
          10000,
        );
        const frameText = await spokenText();
        evidence.iframe = { status: framePlay.status, word: framePlay.word, text: frameText.slice(0, 300) };
        const frameVisible = await evaluate(`
          (() => {
            const frame = document.querySelector("iframe");
            const rect = frame?.getBoundingClientRect();
            let inner = "";
            try { inner = frame?.contentDocument?.body?.innerText || ""; } catch (error) { inner = String(error); }
            return { rect: rect ? { width: Math.round(rect.width), height: Math.round(rect.height), top: Math.round(rect.top) } : null, inner: inner.slice(0, 180) };
          })()
        `);
        evidence.iframe.box = frameVisible;
        if (framePlay.status !== "playing") {
          problems.push(`iframe page ${framePlay.status} ${framePlay.error}`);
        } else {
          notes.push(frameText.includes("inner sluice") ? "iframe article read" : "iframe caption only");
        }

        await control("stop");
        await resetMock();
        await setFault("offset-timestamps", 4);
        await navigate(`short-read.html?seed=${SEED}&case=offset`);
        await control("start", { scope: "page", from: "start" });
        const offsetPlay = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const offsetWords = [];
        for (let i = 0; i < 8; i += 1) {
          const sample = await probe();
          offsetWords.push({ status: sample.status, time: sample.time, word: sample.word || "" });
          await sleep(150);
        }
        evidence.offset = { status: offsetPlay.status, error: offsetPlay.error, offsetWords };
        const speaking = offsetWords.filter((sample) => sample.status === "playing" && sample.time > 0.35);
        if (offsetPlay.status === "error") {
          problems.push(`offset timestamps errored ${offsetPlay.error}`);
        } else if (speaking.length) {
          notes.push(`offset highlight "${speaking.find((sample) => sample.word)?.word || "none"}"`);
        }
        await setFault("", 0);

        await control("stop");
        await resetMock();
        await applySettings({ chunkChars: 200, rate: 1, autoScroll: false });
        await navigate("huge.html");
        const beforeHuge = (await requests()).length;
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing", 10000);
        await sleep(700);
        const hugeCount = (await requests()).length - beforeHuge;
        evidence.huge = hugeCount;
        if (hugeCount > 4) problems.push(`huge page issued ${hugeCount} requests immediately`);
        else notes.push(`huge ${hugeCount} requests`);

        await control("stop");
        const path = save("playback-sweep.json", { seed: SEED, problems, notes, evidence });
        if (problems.length) await screenshot("playback-sweep.png");
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.join(" || ") : notes.join("; "),
          evidence: path,
        };
      },
    },
    {
      name: "playback-more",
      async run() {
        const problems = [];
        const notes = [];
        const evidence = {};

        await applySettings({ chunkChars: 4000, rate: 2, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate(`two-beats.html?seed=${SEED}&more=1`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const pitch = playing.playback?.pitchPreserving === true
          && Math.abs((playing.playback?.stretchedRate ?? 0) - 2) < 0.05
          && playing.rates.every((rate) => rate === 1);
        if (!pitch) problems.push(`2× pitch ${JSON.stringify(playing.playback)} rates ${playing.rates}`);
        else notes.push("2× pitch held");

        const point = await evaluate(`
          (() => {
            const paragraph = document.getElementById("two");
            const rect = paragraph.getClientRects()[0];
            return { x: Math.round(rect.left + rect.width * 0.55), y: Math.round(rect.top + rect.height / 2) };
          })()
        `);
        await article.send("Input.dispatchMouseEvent", {
          type: "mousePressed",
          x: point.x,
          y: point.y,
          button: "left",
          buttons: 1,
          clickCount: 1,
        });
        await article.send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: point.x,
          y: point.y,
          button: "left",
          buttons: 0,
          clickCount: 1,
        });
        let jumped = null;
        const jumpDeadline = Date.now() + 6000;
        while (Date.now() < jumpDeadline) {
          jumped = await probe();
          if (jumped.status === "error") break;
          if (jumped.status === "playing" && /SECOND|evening|elm|The/.test(jumped.word || "")) {
            const where = await evaluate(`
              (() => {
                const highlight = CSS.highlights?.get?.("read-aloud-word");
                let node = null;
                if (highlight) for (const range of highlight) { node = range.startContainer; break; }
                const el = node?.parentElement;
                return { id: el?.id || "", text: el?.textContent?.slice(0, 40) || "" };
              })()
            `);
            if (where.id === "two") break;
          }
          await sleep(150);
        }
        evidence.jump = { status: jumped?.status, word: jumped?.word, error: jumped?.error };
        if (jumped?.status === "error") problems.push(`click jump errored ${jumped.error}`);
        else {
          const where = await evaluate(`
            (() => {
              const highlight = CSS.highlights?.get?.("read-aloud-word");
              let node = null;
              if (highlight) for (const range of highlight) { node = range.startContainer; break; }
              return node?.parentElement?.id || "";
            })()
          `);
          evidence.jump.where = where;
          if (where !== "two") problems.push(`click on the second sentence stayed on #${where || "none"} ("${jumped?.word}")`);
          else if (!/^(SECONDTOKEN|The)$/.test(jumped.word || "")) {
            problems.push(`click landed mid-sentence on "${jumped.word}" instead of the sentence start`);
          } else notes.push(`jump → ${jumped.word}`);
        }

        await control("stop");
        await resetMock();
        await applySettings({ chunkChars: 220, rate: 3, autoScroll: false });
        await navigate("article.html?more=boundary");
        await control("start", { scope: "page", from: "start" });
        const boundary = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (boundary.status !== "playing") problems.push(`boundary page ${boundary.status} ${boundary.error}`);
        const seen = [];
        let lead = null;
        const boundaryDeadline = Date.now() + 9000;
        while (Date.now() < boundaryDeadline) {
          const sample = await probe();
          if (sample.status === "error") {
            problems.push(`boundary errored ${sample.error}`);
            break;
          }
          if (sample.word && seen.at(-1)?.word !== sample.word) seen.push({ word: sample.word, chunk: sample.chunkIndex, time: sample.time });
          if (sample.chunkIndex >= 1 && sample.playback?.lead > 0) {
            lead = { lead: sample.playback.lead, time: sample.time, word: sample.word, chunk: sample.chunkIndex };
            if (seen.filter((entry) => entry.chunk >= 1).length >= 3) break;
          }
          await sleep(120);
        }
        evidence.boundary = { count: seen.length, lead, tail: seen.slice(-8) };
        const repeated = seen.filter((entry, index) => index > 2 && seen.slice(0, index - 1).some((earlier) => earlier.word === entry.word && earlier.chunk < entry.chunk));
        if (boundary.status === "playing" && seen.length < 4) problems.push(`highlight barely moved: ${seen.map((entry) => entry.word).join(" ")}`);
        if (repeated.length) problems.push(`words from the previous chunk came back: ${repeated.map((entry) => entry.word).slice(0, 4).join(", ")}`);
        if (lead && lead.time < 0.05 && lead.lead > 0.4) problems.push(`chunk 2 replayed its ${lead.lead.toFixed(2)}s lead under "${lead.word}"`);
        if (!problems.some((problem) => /boundary|previous chunk|lead/.test(problem))) notes.push(`boundary walked ${seen.length} words`);

        await control("stop");
        await resetMock();
        await applySettings({ rate: 2, chunkChars: 4000 });
        await navigate(`short-read.html?seed=${SEED}&rate=2`);
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" && sample.time > 0.15, 10000);
        await activate();
        const panel = await openPopup();
        try {
          const labels = [];
          const deadline = Date.now() + 800;
          while (Date.now() < deadline) {
            labels.push(await popupView(panel.popup));
            if (labels.at(-1).rate.includes("2")) break;
            await sleep(40);
          }
          const reader = await probe();
          evidence.rateLabel = { labels: labels.map((entry) => ({ rate: entry.rate, state: entry.state, source: entry.source })), readerRate: reader.rate };
          const settled = labels.at(-1);
          if (reader.rate === 2 && settled && !settled.rate.includes("2")) {
            problems.push(`popup still showed ${settled.rate} while the read was at ${reader.rate}× (${settled.state}/${settled.source})`);
          } else notes.push(`popup rate ${settled?.rate}`);
        } finally {
          await panel.close();
        }

        const path = save("playback-more.json", { seed: SEED, problems, notes, evidence });
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.join(" || ") : notes.join("; "),
          evidence: path,
        };
      },
    },
    {
      name: "popup-progress-frozen",
      bug: "The popup progress bar stays frozen until the next pause, jump, or chunk",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`short-read.html?seed=${SEED}&bar=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.3, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        await activate();
        const panel = await openPopup();
        try {
          let before = await popupView(panel.popup);
          const deadline = Date.now() + 2500;
          while (Date.now() < deadline && before.state !== "playing") {
            await sleep(60);
            before = await popupView(panel.popup);
          }
          const readerBefore = await probe();
          await sleep(2200);
          const during = await popupView(panel.popup);
          const readerDuring = await probe();
          const shot = await capture(panel.popup, `bug-popup-progress-${repeat}.png`);
          await capture(panel.popup, "bug-popup-progress.png");
          await panel.popup.evaluate(`document.getElementById("toggle").click()`);
          await sleep(350);
          const paused = await popupView(panel.popup);
          const readerDelta = (readerDuring.time || 0) - (readerBefore.time || 0);
          const frozen = before.state === "playing"
            && during.state === "playing"
            && during.percent === before.percent
            && readerDelta > 1.2
            && readerBefore.word
            && readerDuring.word
            && readerBefore.word !== readerDuring.word;
          const snapped = paused.state === "paused" && paused.percent !== before.percent;
          const path = save(`bug-popup-progress-${repeat}.json`, {
            seed: SEED,
            before,
            during,
            paused,
            readerBefore: { time: readerBefore.time, word: readerBefore.word, status: readerBefore.status },
            readerDuring: { time: readerDuring.time, word: readerDuring.word, status: readerDuring.status },
            frozen,
            snapped,
          });
          save("bug-popup-progress.json", {
            seed: SEED,
            before,
            during,
            paused,
            readerDelta,
            frozen,
            snapped,
          });
          const reproduced = frozen && snapped;
          return {
            ok: reproduced,
            detail: reproduced
              ? `bar held at ${before.bar} from "${readerBefore.word}" ${readerBefore.time.toFixed(2)}s to "${readerDuring.word}" ${readerDuring.time.toFixed(2)}s, then jumped to ${paused.bar} on pause`
              : `before ${before.bar}/${before.state} during ${during.bar}/${during.state} pause ${paused.bar}/${paused.state} words ${readerBefore.word}→${readerDuring.word} Δt ${readerDelta.toFixed(2)}`,
            evidence: path || shot,
          };
        } finally {
          await panel.close();
        }
      },
    },
    {
      name: "iframe-article-skipped",
      bug: "A same-origin iframe article is skipped and only the outer caption is read",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`iframe.html?seed=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const text = await spokenText();
        const box = await evaluate(`
          (() => {
            const frame = document.querySelector("iframe");
            const rect = frame?.getBoundingClientRect();
            let inner = "";
            try { inner = frame?.contentDocument?.body?.innerText || ""; } catch (error) { inner = String(error); }
            return {
              width: rect ? Math.round(rect.width) : 0,
              height: rect ? Math.round(rect.height) : 0,
              inner: inner.slice(0, 220),
            };
          })()
        `);
        const skipped = playing.status === "playing"
          && box.height > 100
          && box.inner.includes("inner sluice")
          && !text.includes("inner sluice")
          && text.includes("outside caption");
        const path = save(`bug-iframe-skipped-${repeat}.json`, { seed: SEED, status: playing.status, word: playing.word, text, box, skipped });
        save("bug-iframe-skipped.json", { seed: SEED, status: playing.status, word: playing.word, text, box });
        if (skipped) {
          await screenshot(`bug-iframe-skipped-${repeat}.png`);
          await screenshot("bug-iframe-skipped.png");
        }
        return {
          ok: skipped,
          detail: skipped
            ? `spoke only "${text.trim()}" while the ${box.width}×${box.height} frame showed the article`
            : `status ${playing.status} text ${text.slice(0, 120)} frame ${box.height}`,
          evidence: path,
        };
      },
    },
    {
      name: "offset-timestamps-unhighlighted",
      bug: "Timestamps that start after the audio leave the spoken words unhighlighted",
      async run(repeat) {
        await setFault("offset-timestamps", 4);
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`short-read.html?seed=${SEED}&offset=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const samples = [];
        for (let i = 0; i < 8; i += 1) {
          const sample = await probe();
          samples.push({ status: sample.status, time: Number(sample.time?.toFixed?.(3) ?? sample.time), word: sample.word || "" });
          await sleep(140);
        }
        await setFault("", 0);
        const speaking = samples.filter((sample) => sample.status === "playing" && sample.time > 0.35);
        const blank = playing.status === "playing" && speaking.length >= 5 && speaking.every((sample) => !sample.word);
        const path = save(`bug-offset-highlight-${repeat}.json`, { seed: SEED, status: playing.status, error: playing.error, samples, blank });
        save("bug-offset-highlight.json", { seed: SEED, status: playing.status, samples });
        if (blank) {
          await screenshot(`bug-offset-highlight-${repeat}.png`);
          await screenshot("bug-offset-highlight.png");
        }
        return {
          ok: blank,
          detail: blank
            ? `played ${speaking[0].time}s → ${speaking.at(-1).time}s with no highlight`
            : `status ${playing.status} ${playing.error || ""} words ${samples.map((sample) => sample.word || "·").join(" ")}`,
          evidence: path,
        };
      },
    },
  ];
}
