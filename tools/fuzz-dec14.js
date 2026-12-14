/**
 * Adversarial scenarios for seed 20261214.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 *
 * The night looks at the sentence line, the loading gap, the progress bar,
 * Stop and Continue, and an open panel following the voice.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 14px; }
    td, th { border: 1px solid #ccc; padding: 6px 10px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const peg = (n) => `<p id="p${n}">Peg ${n} stays seated until MARK${n}.</p>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

export const dec14Pages = new Map();

dec14Pages.set(
  "dec14-sentences.html",
  shell(
    "Short sentences",
    `<article id="story"><h1>Short sentences</h1>
    ${Array.from({ length: 10 }, (_, n) => `<p id="s${n}">Sentence ${n} tells TOKEN${n} about the sluice.</p>`).join("\n")}
    </article>`,
  ),
);

dec14Pages.set(
  "dec14-gap.html",
  shell(
    "A slow join",
    `<article id="story"><h1>A slow join</h1>
    ${Array.from({ length: 36 }, (_, n) => peg(n)).join("\n")}
    </article>`,
  ),
);

dec14Pages.set(
  "dec14-continue.html",
  shell(
    "Left off",
    `<article id="story"><h1>Left off</h1>
    <p id="open">OPENINGTOKEN is the first line of the ledger.</p>
    ${Array.from({ length: 6 }, (_, n) => pad(n)).join("\n")}
    <p id="mid">MIDDLETOKEN is where a listener would want to continue.</p>
    ${Array.from({ length: 8 }, (_, n) => pad(n + 6)).join("\n")}
    </article>`,
  ),
);

dec14Pages.set(
  "dec14-long.html",
  shell(
    "A long sentence",
    `<article id="story"><h1>A long sentence</h1>
    <p id="long">LONGTOKEN begins a sentence that keeps going past the width of the panel, naming the sluice, the pond, the wheel, the pegs, the brake, the gudgeon, the elm buckets, and the ledger the keeper writes in before the tide turns and the same sentence is still not finished.</p>
    <p id="after">AFTERTOKEN follows the long sentence and must be its own line.</p>
    <p>${"The keeper walks the frame and counts the pegs one more time. ".repeat(12)}</p>
    </article>`,
  ),
);

dec14Pages.set(
  "dec14-mix.html",
  shell(
    "Mixed scripts",
    `<article id="story">
      <p id="emoji">The launch was quiet 🚀 and then EMOTOKEN was written in the ledger.</p>
      <p id="rtl" dir="rtl" lang="ar">تعمل الطاحونة على المد ويحافظ الحارس على العجلة قبل أن يجف الخشب.</p>
      <p id="mix">The mill عجلة turns before the 水 wheel and MIXTOKEN ends the line.</p>
      <table><tr><th>Part</th><th>Task</th></tr>
      <tr><td>Gudgeon</td><td>TABLETOKEN draw and set it true</td></tr></table>
      <pre><code>function HIDDENCODE(){ return 1; }</code></pre>
      <p id="tail">TAILTOKEN is the sentence after the table.</p>
    </article>`,
  ),
);

dec14Pages.set(
  "dec14-cut.html",
  shell(
    "A cut sentence",
    `<article id="story"><h1>A cut sentence</h1>
    <p id="cut">${"x".repeat(158)}🚀 ends later with CUTTOKEN.</p>
    <p id="next">NEXTOKEN follows the long sentence.</p>
    </article>`,
  ),
);

dec14Pages.set(
  "dec14-editor.html",
  shell(
    "Keeper notes",
    `<article id="story" contenteditable="true"><h1>Keeper notes</h1>
    <p id="pick">PICKTOKEN is the sentence a listener selected in the note.</p>
    <p id="rest">RESTTOKEN is the rest of the note and should stay quiet.</p>
    </article>`,
  ),
);

dec14Pages.set(
  "dec14-live.html",
  shell(
    "A growing page",
    `<article id="story"><h1>A growing page</h1>
    <p id="stay">STAYTOKEN remains the sentence being read.</p>
    <p>The pond fills and empties and the keeper stays with the wheel.</p>
    <p>Nothing about the brake changed while the page grew underneath.</p>
    </article>
    <script>
      let n = 0;
      setInterval(() => {
        if (n > 30) return;
        n += 1;
        const p = document.createElement("p");
        p.textContent = "GROWTOKEN " + n + " arrives after the read has started.";
        document.getElementById("story").append(p);
      }, 200);
    </script>`,
  ),
);

export function dec14Scenarios(ctx) {
  const {
    KEY,
    SEED,
    applySettings,
    navigate,
    control,
    probe,
    until,
    sleep,
    setTiming,
    setFault,
    requests,
    save,
    screenshot,
    capture,
    evaluate,
    article,
    ui,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    activate,
    mulberry32,
  } = ctx;

  function norm(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function core(word) {
    return norm(word).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  }

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function rich() {
    return evaluate(`(() => {
      const highlight = CSS.highlights?.get?.("read-aloud-word");
      let word = "";
      if (highlight) for (const range of highlight) { word = range.toString(); break; }
      const tintMark = CSS.highlights?.get?.("read-aloud-sentence");
      let tint = "";
      if (tintMark) for (const range of tintMark) tint += range.toString();
      const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
      return {
        word,
        tint,
        status: snap.status ?? null,
        sentence: snap.sentence ?? "",
        error: snap.error ?? "",
        notice: snap.notice ?? "",
        chunkIndex: snap.chunkIndex ?? null,
        chunkCount: snap.chunkCount ?? null,
        progress: snap.progress ?? null,
        scope: snap.scope ?? null,
        live,
        rates: globalThis.__rates ? globalThis.__rates.slice() : [],
        pitch: snap.rate ?? null,
        playback: globalThis.__readAloud?.reader?.playback?.() ?? null,
        jumpMarks: document.querySelectorAll("[data-read-aloud-jump]").length,
      };
    })()`);
  }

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
    return {
      popup,
      async close() {
        await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
        popup.close();
      },
    };
  }

  async function popupView(popup) {
    return popup.evaluate(`(() => ({
      status: document.getElementById("status")?.textContent || "",
      state: document.getElementById("status")?.dataset.state || "",
      source: document.getElementById("status")?.dataset.source || "",
      label: document.getElementById("toggle-label")?.textContent || "",
      sentence: document.getElementById("sentence")?.textContent || "",
      sentenceHidden: document.getElementById("sentence")?.hidden ?? true,
      resumeHidden: document.getElementById("resume")?.hidden ?? true,
      resumeLabel: document.getElementById("resume-label")?.textContent || "",
      stopDisabled: document.getElementById("stop")?.disabled ?? null,
      rate: document.getElementById("rate-value")?.textContent || "",
      width: document.getElementById("progress-bar")?.style.width || "",
      message: document.getElementById("message")?.textContent || "",
      paint: performance.getEntriesByType("paint").map((entry) => ({ name: entry.name, start: Math.round(entry.startTime) })),
    }))()`);
  }

  async function liveCount() {
    return evaluate(`(globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length`);
  }

  function loneSurrogate(text) {
    const value = String(text || "");
    for (let i = 0; i < value.length; i += 1) {
      const code = value.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = value.charCodeAt(i + 1);
        if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
        i += 1;
      } else if (code >= 0xdc00 && code <= 0xdfff) return true;
    }
    return false;
  }

  function issuesOf(page, panel) {
    const issues = [];
    const active = page.status === "playing" || page.status === "paused" || page.status === "loading";
    const line = norm(panel?.sentence || "");
    const claimed = norm(page.sentence || "");
    const tint = norm(page.tint || "");
    const word = core(page.word || "");
    if (!active) {
      if (line && panel && !panel.sentenceHidden) issues.push(`panel still says "${line}" while ${page.status}`);
      return issues;
    }
    if (panel && line !== claimed) issues.push(`panel "${line}" reader "${claimed}"`);
    if (tint && claimed) {
      const shown = claimed.replace(/…$/u, "");
      if (shown && !tint.startsWith(shown) && !shown.startsWith(tint.slice(0, Math.min(shown.length, tint.length)))) {
        issues.push(`reader line is not the tint "${tint.slice(0, 90)}"`);
      }
    }
    if (word && tint && !tint.toLowerCase().includes(word.toLowerCase())) {
      issues.push(`word ${word} is outside the tint`);
    }
    if (word && !tint && claimed && claimed.length < 150 && !claimed.toLowerCase().includes(word.toLowerCase())) {
      issues.push(`word ${word} is outside "${claimed}"`);
    }
    if (page.playback && page.playback.pitchPreserving === false) issues.push("pitch changed");
    if ((page.rates || []).some((rate) => rate !== 1)) issues.push(`playbackRate ${(page.rates || []).join(",")}`);
    return issues;
  }

  async function shot(name, popup) {
    const paths = [];
    try {
      paths.push(await screenshot(`${name}.png`));
    } catch {
      // The page may already be gone.
    }
    if (popup) {
      try {
        paths.push(await capture(popup, `${name}-popup.png`));
      } catch {
        // The panel may already be gone.
      }
    }
    return paths;
  }

  async function hover(selector) {
    const point = await evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      const rect = node && node.getClientRects()[0];
      if (!rect) return null;
      return { x: rect.left + Math.min(28, rect.width / 2), y: rect.top + Math.min(10, rect.height / 2) };
    })()`);
    if (!point) return null;
    await article.send("Input.dispatchMouseEvent", {
      type: "mouseMoved", x: point.x, y: point.y, button: "none", buttons: 0,
    });
    await sleep(180);
    const cursor = await evaluate(`(() => {
      const under = document.elementFromPoint(${Math.round(point.x)}, ${Math.round(point.y)});
      let node = under;
      let marked = false;
      while (node) {
        if (node.hasAttribute && node.hasAttribute("data-read-aloud-jump")) marked = true;
        node = node.parentElement;
      }
      return { cursor: under ? getComputedStyle(under).cursor : "", marked };
    })()`);
    return { point, ...cursor };
  }

  async function clickSelector(selector) {
    const point = await evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      const rect = node && node.getClientRects()[0];
      if (!rect) return null;
      return { x: rect.left + Math.min(24, rect.width / 2), y: rect.top + rect.height / 2 };
    })()`);
    if (!point) return null;
    await article.send("Input.dispatchMouseEvent", {
      type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1,
    });
    await article.send("Input.dispatchMouseEvent", {
      type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1,
    });
    return point;
  }

  async function waitGap(timeoutMs = 25000) {
    const deadline = Date.now() + timeoutMs;
    let sample = null;
    let held = null;
    while (Date.now() < deadline) {
      sample = await rich();
      if (sample.status === "error") return sample;
      const gap = sample.status === "loading" && sample.chunkIndex >= 2 && sample.live === 0 && sample.word;
      if (gap && held && core(sample.word) === core(held.word) && sample.chunkIndex === held.chunkIndex) return sample;
      held = gap ? sample : null;
      await sleep(250);
    }
    return sample;
  }

  return [
    {
      name: "dec14-panel-follows",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.045 });
        await applySettings({ rate: 1, chunkChars: 4000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("dec14-sentences.html");
        const opened = await openPopup();
        try {
          const started = await control("start", { scope: "page", from: "start" });
          if (!started?.state) return { ok: false, detail: "start failed" };
          const playing = await until((sample) => sample.status === "playing" && sample.word, 15000);
          if (playing.status !== "playing") {
            return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
          }
          const hand = await hover("#s1");
          const samples = [];
          const seen = [];
          let mismatch = 0;
          let armed = false;
          let worst = null;
          const deadline = Date.now() + 9000;
          while (Date.now() < deadline) {
            const page = await rich();
            const view = await popupView(opened.popup);
            const issues = issuesOf(page, view);
            samples.push({
              word: page.word,
              sentence: page.sentence,
              panel: view.sentence,
              state: view.state,
              status: page.status,
              issues,
            });
            if (view.sentence && seen.at(-1) !== view.sentence) seen.push(view.sentence);
            if (view.state === "playing") armed = true;
            if (armed && issues.length && page.status === "playing") {
              mismatch += 1;
              worst = { issues, page, view };
              if (mismatch >= 3) break;
            } else {
              mismatch = 0;
            }
            if (page.status === "idle" || page.status === "error") break;
            await sleep(220);
          }
          const later = await rich();
          const lines = seen.filter((line) => /TOKEN\d+/.test(line));
          const doubled = lines.some((line, index) => lines.indexOf(line) !== index);
          const pitch = later.playback?.pitchPreserving !== false && !(later.rates || []).some((rate) => rate !== 1);
          const paints = (await popupView(opened.popup)).paint;
          const slowPaint = paints.some((entry) => entry.start > 800);
          const followed = seen.length >= 3;
          const cursor = hand && hand.cursor === "pointer" && hand.marked;
          const ok = mismatch < 3 && followed && !doubled && pitch && cursor && !slowPaint && later.status !== "error";
          const path = save(`dec14-panel-follows-${repeat}.json`, { samples: samples.slice(-12), seen, hand, paints, later });
          if (!ok) await shot(`dec14-panel-follows-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? `panel followed ${seen.length} sentences, hand ${hand?.cursor}`
              : `sentences ${seen.length}, mismatch ${mismatch} ${worst?.issues?.join("; ") || ""}, doubled ${doubled}, cursor ${hand?.cursor}/${hand?.marked}, paint ${JSON.stringify(paints)}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-gap-pause",
      async run(repeat) {
        // The second part is still being synthesised when the first ends.
        // Pausing in that gap has to leave the highlight and the sentence
        // where the voice stopped, until the listener resumes.
        await setTiming({ base: 0, perChar: 12, timestamps: 0, charSeconds: 0.006 });
        await applySettings({ rate: 1, chunkChars: 220, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("dec14-gap.html");
        const opened = await openPopup();
        try {
          const started = await control("start", { scope: "page", from: "start" });
          if (!started?.state) return { ok: false, detail: "start failed" };
          const gap = await waitGap(25000);
          if (!(gap.status === "loading" && gap.word && gap.live === 0)) {
            const path = save(`dec14-gap-pause-${repeat}.json`, { gap });
            return { ok: false, detail: `no loading gap (${gap?.status} chunk ${gap?.chunkIndex} live ${gap?.live})`, evidence: path };
          }
          const view = await popupView(opened.popup);
          const gapIssues = issuesOf(gap, view);
          const width = Number.parseFloat(view.width) || 0;
          const share = gap.chunkCount > 0 ? 100 / gap.chunkCount : 100;
          const startPct = gap.chunkCount > 0 ? (gap.chunkIndex / gap.chunkCount) * 100 : 0;
          // While nothing is playing, the bar belongs at the start of the part
          // being fetched. Sitting at the end of that part is the bar skipping it.
          const barRanAhead = width > startPct + Math.max(12, share * 0.65);
          await control("pause");
          const frozenPage = await rich();
          const frozenView = await popupView(opened.popup);
          const frozenWord = core(frozenPage.word);
          const frozenLine = norm(frozenView.sentence);
          let moved = null;
          const trail = [];
          for (let i = 0; i < 40 && !moved; i += 1) {
            const page = await rich();
            const panel = await popupView(opened.popup);
            trail.push({ word: page.word, sentence: page.sentence, panel: panel.sentence, status: page.status, live: page.live });
            const disagree = issuesOf(page, panel);
            if (page.live > 0) moved = { why: "audio while paused", page, panel };
            else if (page.status !== "paused" && page.status !== "loading") moved = { why: `left paused for ${page.status}`, page, panel };
            else if (disagree.length) moved = { why: disagree.join("; "), page, panel };
            await sleep(160);
          }
          await control("resume");
          const resumed = await until((sample) => sample.status === "playing" && sample.word, 8000);
          const resumedRich = await rich();
          const resumedView = await popupView(opened.popup);
          const after = await rich();
          const panelAfter = await popupView(opened.popup);
          const path = save(`dec14-gap-pause-${repeat}.json`, {
            gap, view, gapIssues, width, share, startPct, frozenWord, frozenLine, trail: trail.slice(-6), moved, after, panelAfter,
            resumed: { status: resumed.status, word: resumed.word },
            resumedRich: { word: resumedRich.word, sentence: resumedRich.sentence, live: resumedRich.live },
            resumedView,
          });
          const resumeAgrees = issuesOf(resumedRich, resumedView).length === 0;
          const resumeHeard = resumed.status === "playing" && resumedRich.live > 0 && core(resumedRich.word);
          const held = trail.at(-1);
          const stayedQuiet = Boolean(held) && held.live === 0 && (held.status === "paused" || held.status === "loading");
          const ok = gapIssues.length === 0 && !barRanAhead && !moved && stayedQuiet && resumeAgrees && resumeHeard;
          if (!ok) await shot(`dec14-gap-pause-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? `gap kept "${frozenLine}" on ${frozenWord} at ${width}%`
              : `${moved?.why || "gap disagreed"} ${gapIssues.join("; ")} width ${width} start ${Math.round(startPct)} ${moved?.panel?.sentence || ""}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-stop-in-gap",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 14, timestamps: 0, charSeconds: 0.006 });
        await applySettings({ rate: 1, chunkChars: 220, autoScroll: false, clickToJump: true });
        await navigate("dec14-gap.html");
        const started = await control("start", { scope: "page", from: "start" });
        if (!started?.state) return { ok: false, detail: "start failed" };
        const gap = await waitGap(25000);
        if (!(gap.status === "loading" && gap.chunkIndex >= 1)) {
          return { ok: false, detail: `no loading gap (${gap?.status} chunk ${gap?.chunkIndex})` };
        }
        await control("stop");
        await sleep(250);
        const stopped = await rich();
        const opened = await openPopup();
        let view = null;
        try {
          const deadline = Date.now() + 4000;
          while (Date.now() < deadline) {
            view = await popupView(opened.popup);
            if (view.state && view.state !== "pending") break;
            await sleep(40);
          }
          await sleep(500);
          view = await popupView(opened.popup);
          // The response that was already in flight has to be allowed to
          // finish. It must not start audio or put Continue back.
          await sleep(3500);
          const later = await rich();
          const again = await popupView(opened.popup);
          const hand = await hover("article p");
          const text = await spoken();
          const leaked = text.includes(KEY) || (again.message || "").includes(KEY);
          const quiet = later.live === 0 && later.status !== "playing" && later.status !== "loading";
          const idlePanel = again.state === "idle" || again.state === "error";
          const noContinue = again.resumeHidden && !/continue/i.test(again.label || "");
          const noSentence = again.sentenceHidden || !norm(again.sentence);
          const noHand = !hand?.marked && hand?.cursor !== "pointer";
          const noWord = !core(later.word);
          const path = save(`dec14-stop-in-gap-${repeat}.json`, { gap, stopped, view, later, again, hand });
          const ok = quiet && idlePanel && noContinue && noSentence && noHand && noWord && !leaked && stopped.live === 0;
          if (!ok) await shot(`dec14-stop-in-gap-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? "stop in the gap stayed quiet and the panel forgot the place"
              : `page ${later.status} live ${later.live} word "${later.word}" panel ${again.state} "${again.label}" sentence "${again.sentence}" hand ${hand?.cursor}/${hand?.marked}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-cache-sentence",
      async run(repeat) {
        await setTiming({ charSeconds: 0.04 });
        await applySettings({ rate: 1, chunkChars: 4000, autoScroll: false, clickToJump: true });
        await navigate("dec14-sentences.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && /TOKEN[3-9]/.test(sample.word || sample.sentence || ""), 15000);
        if (playing.status !== "playing") return { ok: false, detail: `did not reach a later sentence ${playing.status} ${playing.word}` };
        await sleep(400);
        const page = await rich();
        const opened = await openPopup();
        try {
          let firstSentence = "";
          let view = null;
          for (let i = 0; i < 25; i += 1) {
            view = await popupView(opened.popup);
            if (view.sentence) {
              firstSentence = view.sentence;
              break;
            }
            await sleep(40);
          }
          await sleep(300);
          const settled = await popupView(opened.popup);
          const now = await rich();
          const wanted = core(page.word);
          const showedCurrent = wanted && norm(firstSentence).includes(wanted);
          const stayed = !wanted || norm(settled.sentence).includes(wanted) || norm(now.sentence).includes(wanted);
          const notFirst = firstSentence && !/\bTOKEN0\b/.test(firstSentence);
          const instant = !view?.paint?.some((entry) => entry.start > 800);
          const agrees = issuesOf(now, settled).length === 0;
          const path = save(`dec14-cache-sentence-${repeat}.json`, { page, firstSentence, view, settled, now });
          const ok = showedCurrent && stayed && notFirst && instant && agrees && now.playback?.pitchPreserving !== false;
          if (!ok) await shot(`dec14-cache-sentence-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? `reopened panel named ${wanted} from ${view?.source}`
              : `first "${firstSentence}" wanted ${wanted} source ${view?.source} settled "${settled.sentence}"`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-progress-speed",
      async run(repeat) {
        await setTiming({ charSeconds: 0.05 });
        await applySettings({ rate: 1, chunkChars: 280, autoScroll: false, clickToJump: true });
        await navigate("dec14-gap.html");
        const opened = await openPopup();
        try {
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" && sample.word, 15000);
          if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
          let view = null;
          for (let i = 0; i < 30; i += 1) {
            view = await popupView(opened.popup);
            if (view.state === "playing") break;
            await sleep(50);
          }
          const widths = [];
          const moveBy = Date.now() + 2200;
          while (Date.now() < moveBy) {
            const panel = await popupView(opened.popup);
            const page = await rich();
            widths.push({ width: Number.parseFloat(panel.width) || 0, chunk: page.chunkIndex, count: page.chunkCount, status: page.status });
            await sleep(180);
          }
          const playingWidths = widths.filter((item) => item.status === "playing");
          let jump = 0;
          for (let i = 1; i < playingWidths.length; i += 1) {
            const delta = playingWidths[i].width - playingWidths[i - 1].width;
            if (playingWidths[i].chunk === playingWidths[i - 1].chunk) jump = Math.max(jump, delta);
          }
          const moved = playingWidths.length >= 2 && playingWidths.at(-1).width > playingWidths[0].width + 0.5;
          const before = await rich();
          const beforeLine = norm(before.sentence);
          await control("setRate", { rate: 2.5 });
          await sleep(350);
          const sped = await rich();
          const spedView = await popupView(opened.popup);
          const rateIssues = issuesOf(sped, spedView);
          await opened.popup.evaluate(`document.getElementById("toggle").click()`);
          await sleep(400);
          const paused = await popupView(opened.popup);
          const frozen = Number.parseFloat(paused.width) || 0;
          await sleep(700);
          const still = await popupView(opened.popup);
          const held = Math.abs((Number.parseFloat(still.width) || 0) - frozen) < 1;
          const speeds = (await requests()).map((entry) => entry.speed);
          const speedSent = speeds.some((value) => value != null && value !== 1);
          const path = save(`dec14-progress-speed-${repeat}.json`, {
            widths, jump, beforeLine, sped: { word: sped.word, sentence: sped.sentence, playback: sped.playback, rates: sped.rates },
            spedView, paused, still, speeds, rateIssues,
          });
          const ok = moved && jump < 12 && held && paused.state === "paused" && !speedSent
            && sped.playback?.pitchPreserving !== false
            && !(sped.rates || []).some((rate) => rate !== 1)
            && rateIssues.length === 0
            && (!beforeLine || !sped.sentence || norm(sped.sentence) === beforeLine || norm(spedView.sentence).includes(core(sped.word)));
          if (!ok) await shot(`dec14-progress-speed-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? `bar moved by ${Math.round((playingWidths.at(-1).width - playingWidths[0].width) * 10) / 10} and froze, pitch held at 2.5×`
              : `moved ${moved} jump ${jump} held ${held} paused ${paused.state} pitch ${sped.playback?.pitchPreserving} rates ${(sped.rates || []).join(",")} issues ${rateIssues.join(";")}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-skip-click",
      async run(repeat) {
        await setTiming({ charSeconds: 0.03 });
        await applySettings({ rate: 1, chunkChars: 500, autoScroll: false, clickToJump: true });
        await navigate("dec14-sentences.html");
        const opened = await openPopup();
        try {
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" && sample.word, 15000);
          if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
          await control("skipSentence", { delta: 1 });
          await sleep(400);
          const skipped = await rich();
          const skippedView = await popupView(opened.popup);
          const skipIssues = issuesOf(skipped, skippedView);
          const point = await clickSelector("#s6");
          await sleep(700);
          const jumped = await rich();
          const jumpedView = await popupView(opened.popup);
          const jumpIssues = issuesOf(jumped, jumpedView);
          const onSixth = /TOKEN6|Sentence 6/.test(`${jumped.sentence} ${jumped.tint} ${jumpedView.sentence}`);
          await control("pause");
          await sleep(200);
          const pausedHand = await hover("#s6");
          await control("stop");
          await sleep(200);
          const stoppedHand = await hover("#s4");
          const after = await rich();
          const text = await spoken();
          const path = save(`dec14-skip-click-${repeat}.json`, {
            point, skipped, skippedView, skipIssues, jumped, jumpedView, jumpIssues, pausedHand, stoppedHand, after,
          });
          const ok = point && skipIssues.length === 0 && jumpIssues.length === 0 && onSixth
            && pausedHand && pausedHand.cursor !== "pointer" && !pausedHand.marked
            && stoppedHand && stoppedHand.cursor !== "pointer" && !stoppedHand.marked
            && after.live === 0 && after.status !== "playing"
            && !text.includes(KEY);
          if (!ok) await shot(`dec14-skip-click-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? "skip and click moved the sentence, and the hand left with the pause"
              : `skip ${skipIssues.join(";")} jump ${jumpIssues.join(";")} on6 ${onSixth} pauseHand ${pausedHand?.cursor} stopHand ${stoppedHand?.cursor} ${after.status}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-continue-stop",
      async run(repeat) {
        await setTiming({ charSeconds: 0.016 });
        await applySettings({ rate: 1, chunkChars: 700, autoScroll: false, clickToJump: true });
        await navigate("dec14-continue.html");
        await control("start", { scope: "page", from: "start" });
        let deep = null;
        const deepDeadline = Date.now() + 25000;
        while (Date.now() < deepDeadline) {
          deep = await rich();
          if (deep.status === "error" || deep.status === "idle") break;
          if (/MIDDLETOKEN/.test(`${deep.word} ${deep.sentence} ${deep.tint}`)) break;
          await sleep(120);
        }
        if (!deep || !/MIDDLETOKEN/.test(`${deep.word} ${deep.sentence} ${deep.tint}`)) {
          return { ok: false, detail: `never reached the middle (${deep?.status} ${deep?.word} ${deep?.sentence})` };
        }
        await control("pause");
        await sleep(300);
        const paused = await rich();
        if (paused.playback?.pitchPreserving === false) return { ok: false, detail: "pitch changed before pause" };
        await navigate("empty.html");
        await navigate("dec14-continue.html");
        const opened = await openPopup();
        try {
          let offer = null;
          for (let i = 0; i < 30; i += 1) {
            offer = await popupView(opened.popup);
            if (offer.state && offer.state !== "pending" && offer.state !== "loading") break;
            await sleep(50);
          }
          const offers = offer && (!offer.resumeHidden || /continue/i.test(offer.label || ""));
          const before = (await requests()).length;
          const continued = await control("start", { scope: "page", from: "resume" });
          if (!continued?.state) return { ok: false, detail: "continue failed" };
          const again = await until((sample) => sample.status === "playing" && sample.word, 15000);
          await sleep(600);
          const heard = await rich();
          const fresh = (await requests()).slice(before).map((entry) => entry.text).join("\n");
          const reopened = await popupView(opened.popup);
          const restart = fresh.includes("OPENINGTOKEN");
          const nearMiddle = /MIDDLETOKEN/.test(`${heard.sentence} ${heard.tint} ${heard.word} ${fresh}`);
          await control("stop");
          await sleep(200);
          await navigate("empty.html");
          await navigate("dec14-continue.html");
          let afterStop = null;
          for (let i = 0; i < 25; i += 1) {
            afterStop = await popupView(opened.popup);
            if (afterStop.state === "idle") break;
            await sleep(60);
          }
          const stillOffered = afterStop && (!afterStop.resumeHidden || /continue/i.test(afterStop.label || ""));
          const quiet = (await liveCount()) === 0;
          const path = save(`dec14-continue-stop-${repeat}.json`, {
            paused: { word: paused.word, sentence: paused.sentence }, offer, again: { status: again.status, word: again.word },
            heard: { word: heard.word, sentence: heard.sentence, tint: heard.tint }, fresh: fresh.slice(0, 240), reopened, afterStop, quiet,
          });
          const ok = offers && !restart && nearMiddle && !stillOffered && quiet && heard.playback?.pitchPreserving !== false
            && issuesOf(heard, reopened).length === 0;
          if (!ok) await shot(`dec14-continue-stop-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? "continue resumed near the middle and Stop forgot it"
              : `offer ${offers} restart ${restart} near ${nearMiddle} afterStop ${afterStop?.label} quiet ${quiet} "${heard.sentence}"`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-long-and-mix",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ rate: 1, chunkChars: 500, autoScroll: false, clickToJump: true, readCodeBlocks: false });
        await navigate("dec14-long.html");
        const opened = await openPopup();
        try {
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" && sample.word, 15000);
          if (playing.status !== "playing") return { ok: false, detail: `long page did not start ${playing.status}` };
          let long = null;
          for (let i = 0; i < 40; i += 1) {
            const page = await rich();
            const view = await popupView(opened.popup);
            if (/LONGTOKEN/.test(page.sentence || page.tint || "")) {
              long = { page, view, issues: issuesOf(page, view) };
              break;
            }
            await sleep(150);
          }
          let passed = null;
          const afterDeadline = Date.now() + 15000;
          while (Date.now() < afterDeadline) {
            passed = await rich();
            if (/AFTERTOKEN/.test(`${passed.sentence} ${passed.tint} ${passed.word}`)) break;
            if (passed.status === "idle" || passed.status === "error") break;
            await sleep(120);
          }
          const afterView = await popupView(opened.popup);
          const afterIssues = issuesOf(passed, afterView);
          const truncated = long && /\u2026|\.\.\.|…/.test(long.view.sentence || long.page.sentence || "");
          const prefix = long && norm(long.page.tint).startsWith(norm(long.page.sentence).replace(/…$/u, ""));
          await control("stop");
          await navigate("dec14-mix.html");
          await control("start", { scope: "page", from: "start" });
          const mixed = await until((sample) => sample.status === "playing" && sample.word, 15000);
          let emoji = null;
          for (let i = 0; i < 30; i += 1) {
            const page = await rich();
            const view = await popupView(opened.popup);
            if (/EMOTOKEN|🚀/.test(`${page.sentence} ${page.tint} ${view.sentence}`)) {
              emoji = { page, view, issues: issuesOf(page, view) };
              break;
            }
            if (page.status === "error" || page.status === "idle") break;
            await sleep(150);
          }
          const text = await spoken();
          const codeSpoken = text.includes("HIDDENCODE");
          const emojiSpoken = text.includes("EMOTOKEN");
          const tableSpoken = text.includes("TABLETOKEN");
          const tail = await until((sample) => /TAILTOKEN|MIXTOKEN|TABLETOKEN/.test(sample.sentence || sample.word || "") || sample.status === "idle", 12000);
          const path = save(`dec14-long-and-mix-${repeat}.json`, {
            long: long && { sentence: long.page.sentence, tint: long.page.tint.slice(0, 220), panel: long.view.sentence, issues: long.issues },
            passed: { word: passed.word, sentence: passed.sentence, status: passed.status },
            afterIssues, emoji: emoji && { sentence: emoji.page.sentence, panel: emoji.view.sentence, issues: emoji.issues, word: emoji.page.word },
            codeSpoken, emojiSpoken, tableSpoken, tail: { status: tail.status, word: tail.word, sentence: tail.sentence },
          });
          const ok = long && long.issues.length === 0 && prefix && afterIssues.length === 0
            && /AFTERTOKEN/.test(passed.sentence || passed.tint || "")
            && emoji && emoji.issues.length === 0 && emojiSpoken && !codeSpoken && tableSpoken
            && mixed.playback?.pitchPreserving !== false;
          if (!ok) await shot(`dec14-long-and-mix-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? `long line stayed a prefix (${truncated ? "truncated" : "short"}) and the mixed page skipped the snippet`
              : `prefix ${prefix} long ${long?.issues?.join(";")} after ${afterIssues.join(";")} emoji ${Boolean(emoji)} code ${codeSpoken} table ${tableSpoken}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-edges",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ rate: 1, chunkChars: 800, autoScroll: false, clickToJump: true, readCodeBlocks: false });
        await navigate("empty.html");
        const emptyStart = await control("start", { scope: "page", from: "start" });
        const emptyState = await until((sample) => sample.status === "error" || sample.status === "idle", 8000);
        const emptyRequests = await requests();
        await navigate("dec14-editor.html");
        await evaluate(`(() => {
          const node = document.querySelector("#pick");
          const range = document.createRange();
          range.selectNodeContents(node);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const selected = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        await sleep(500);
        const selectionText = await spoken();
        await control("stop");
        await sleep(150);
        const afterSelection = await rich();
        await navigate("dec14-live.html");
        await control("start", { scope: "page", from: "start" });
        const growing = await until((sample) => sample.status === "playing" && /STAYTOKEN/.test(sample.word || sample.sentence || ""), 12000);
        const beforeGrow = (await requests()).length;
        await sleep(1200);
        const grown = await rich();
        const grew = (await requests()).length - beforeGrow;
        const grewText = await spoken();
        await control("stop");
        await applySettings({ apiKey: "" });
        await navigate("dec14-sentences.html");
        const missing = await control("start", { scope: "page", from: "start" });
        const missingState = await until((sample) => sample.status === "error" || sample.status === "idle", 8000);
        await applySettings({ apiKey: KEY });
        await setFault("not-json", 1);
        await navigate("dec14-sentences.html");
        await control("start", { scope: "page", from: "start" });
        const broken = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        await control("stop");
        await sleep(300);
        const quiet = await rich();
        const opened = await openPopup();
        let view = null;
        try {
          view = await popupView(opened.popup);
          const leaked = JSON.stringify({ emptyState, missing, missingState, view, broken }).includes(KEY);
          const path = save(`dec14-edges-${repeat}.json`, {
            emptyState, emptyRequests: emptyRequests.length, selected: { status: selected.status, word: selected.word, scope: selected.scope },
            selectionText: selectionText.includes("PICKTOKEN"), rest: selectionText.includes("RESTTOKEN"),
            afterSelection: { status: afterSelection.status, live: afterSelection.live },
            growing: { status: growing.status, word: growing.word }, grew, growSpoken: grewText.includes("GROWTOKEN"),
            grown: { status: grown.status, word: grown.word },
            missing: { status: missingState.status, error: missingState.error },
            broken: { status: broken.status, error: broken.error },
            quiet: { status: quiet.status, live: quiet.live, word: quiet.word },
            view,
          });
          const ok = emptyState.status === "error"
            && selected.status === "playing"
            && selectionText.includes("PICKTOKEN")
            && !selectionText.includes("RESTTOKEN")
            && afterSelection.live === 0
            && growing.status === "playing"
            && !grewText.includes("GROWTOKEN")
            && grew <= 1
            && grown.status === "playing"
            && missingState.status === "error"
            && !leaked
            && (broken.status === "error" || broken.status === "playing")
            && quiet.live === 0
            && quiet.status !== "playing"
            && !core(quiet.word);
          if (!ok) await shot(`dec14-edges-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? "empty, selection, growth, a missing key, and a bad response all stayed quiet after Stop"
              : `empty ${emptyState.status} selection ${selected.status} pick ${selectionText.includes("PICKTOKEN")} rest ${selectionText.includes("RESTTOKEN")} grow ${grew} missing ${missingState.status} broken ${broken.status} quiet ${quiet.status}/${quiet.live}`,
            evidence: path,
          };
        } finally {
          await opened.close();
          await applySettings({ apiKey: KEY });
          await setFault("", 0);
        }
      },
    },
    {
      // RA-BUG-94. The line used to end on the first half of the emoji. It
      // now keeps that emoji whole, or stops before a grapheme that will not
      // fit. Both repeats stay, as a check rather than an open bug.
      name: "dec14-cut-emoji",
      repeats: 2,
      async run(repeat) {
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ rate: 1, chunkChars: 2000, autoScroll: false, clickToJump: true });
        await navigate("dec14-cut.html");
        const opened = await openPopup();
        try {
          await control("start", { scope: "page", from: "start" });
          let page = null;
          let view = null;
          const deadline = Date.now() + 12000;
          while (Date.now() < deadline) {
            page = await rich();
            view = await popupView(opened.popup);
            if (/CUTTOKEN|🚀|x{20}/.test(`${page.sentence} ${view.sentence}`) && page.status === "playing") break;
            if (page.status === "error") break;
            await sleep(150);
          }
          const line = norm(view?.sentence || "");
          const readerLine = norm(page?.sentence || "");
          const kept = line.replace(/…$/u, "");
          const tint = norm(page?.tint || "");
          const broken = loneSurrogate(line) || loneSurrogate(readerLine) || loneSurrogate(page?.word || "");
          const emojiWhole = line.includes("🚀") || !line.includes("\uD83D");
          const path = save(`dec14-cut-emoji-${repeat}.json`, {
            page: page && { status: page.status, word: page.word, sentence: page.sentence, tint: (page.tint || "").slice(0, 220) },
            view,
            broken,
            emojiWhole,
            codes: [...line].map((char) => char.codePointAt(0)),
          });
          const ok = page?.status === "playing"
            && Boolean(line)
            && !view?.sentenceHidden
            && !broken
            && line.endsWith("…")
            && readerLine === line
            && tint.startsWith(kept)
            && emojiWhole
            && (page?.word || "").includes("🚀");
          if (!ok || repeat === 1) await shot(`dec14-cut-emoji-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? line.includes("🚀")
                ? "the sentence line keeps the emoji whole"
                : "the sentence line stops before the emoji"
              : `sentence "${line}" broken ${broken} status ${page?.status} emoji ${emojiWhole}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec14-impatient",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 17);
        await setTiming({ charSeconds: 0.02, perChar: 1 });
        await applySettings({ rate: 1, chunkChars: 360, autoScroll: true, clickToJump: true, voiceId: "eve" });
        await navigate("dec14-gap.html");
        const opened = await openPopup();
        try {
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" && sample.word, 15000);
          if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
          const rates = [0.5, 1, 1.75, 2.5, 3];
          const log = [];
          for (let i = 0; i < 8; i += 1) {
            const roll = random();
            const page = await rich();
            if (page.status === "error") break;
            if (roll < 0.2) {
              await control(page.status === "playing" ? "pause" : "resume");
              log.push("toggle");
            } else if (roll < 0.4) {
              await control("skipSentence", { delta: random() < 0.5 ? -1 : 1 });
              log.push("skip");
            } else if (roll < 0.6) {
              const rate = rates[Math.floor(random() * rates.length)];
              await control("setRate", { rate });
              log.push(`rate ${rate}`);
            } else if (roll < 0.75) {
              await opened.close();
              const again = await openPopup();
              opened.popup = again.popup;
              opened.close = again.close;
              log.push("reopen");
            } else if (roll < 0.9) {
              await clickSelector(`#p${Math.floor(random() * 8)}`);
              log.push("click");
            } else {
              await control("stop");
              await sleep(80);
              await control("start", { scope: "page", from: "start" });
              log.push("restart");
            }
            await sleep(120);
          }
          const mid = await rich();
          await control("stop");
          await sleep(400);
          const done = await rich();
          const view = await popupView(opened.popup);
          const text = await spoken();
          const speeds = (await requests()).map((entry) => entry.speed);
          const path = save(`dec14-impatient-${repeat}.json`, { log, mid: { status: mid.status, word: mid.word, playback: mid.playback, rates: mid.rates }, done, view, speeds });
          const ok = done.live === 0
            && done.status !== "playing"
            && done.status !== "loading"
            && !core(done.word)
            && (view.state === "idle" || view.state === "error" || view.state === "pending")
            && (view.sentenceHidden || !norm(view.sentence))
            && mid.playback?.pitchPreserving !== false
            && !(mid.rates || []).some((rate) => rate !== 1)
            && !speeds.some((value) => value != null && value !== 1)
            && !text.includes(KEY)
            && !(view.message || "").includes(KEY);
          if (!ok) await shot(`dec14-impatient-${repeat}`, opened.popup);
          return {
            ok,
            detail: ok
              ? `random ${log.join(", ")} ended quiet with pitch held`
              : `after ${log.join(", ")} page ${done.status} live ${done.live} word "${done.word}" panel ${view.state} pitch ${mid.playback?.pitchPreserving}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
  ];
}
