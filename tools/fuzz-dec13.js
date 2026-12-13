/**
 * Adversarial scenarios for seed 20261213.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 14px; }
    textarea { display: block; width: 100%; min-height: 48px; }
    [popover] { border: 1px solid #ccc; padding: 12px; background: #fff; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const line = (n) =>
  `<p id="s${n}">Peg ${n} stays seated until TOKEN${n}.</p>`;

export const dec13Pages = new Map();

dec13Pages.set(
  "dec13-join.html",
  shell(
    "A ledger of passes",
    `<article id="story"><h1>A ledger of passes</h1>
    ${Array.from({ length: 16 }, (_, n) => line(n)).join("\n")}
    </article>`,
  ),
);

dec13Pages.set(
  "dec13-surface.html",
  shell(
    "Surfaces",
    `<article id="story">
      <p id="story-p">STORYTOKEN the mill story is what a listener came to hear about the sluice.</p>
      <div id="shut" popover>SHUTTOKEN this popover is shut and must stay silent.</div>
      <div id="shown" popover>SHOWNTOKEN this popover is open and the words are on screen.</div>
      <mill-note id="note">SLOTTOKEN the projected note names the brake and the peg.</mill-note>
      <dl>
        <dt>Gudgeon</dt>
        <dd>GUDGEONDD the pin the wheel turns on, spoken after its name.</dd>
      </dl>
    </article>
    <script>
      class MillNote extends HTMLElement {
        constructor() {
          super();
          const root = this.attachShadow({ mode: "open" });
          root.innerHTML = "<p><slot></slot></p>";
        }
      }
      customElements.define("mill-note", MillNote);
      document.getElementById("shown").showPopover();
    </script>`,
  ),
);

const DOC_URL = "https://docs.google.com/document/d/1mockTideMillDocumentForEndToEndChecks/edit";

export function dec13Scenarios(ctx) {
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
    resetMock,
    releaseHold,
    requests,
    save,
    screenshot,
    capture,
    article,
    ui,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    evaluate,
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

  async function waitSpoken(token, timeoutMs = 20000) {
    const needle = token.toLowerCase();
    const deadline = Date.now() + timeoutMs;
    let text = "";
    while (Date.now() < deadline) {
      text = await spoken();
      if (text.toLowerCase().includes(needle)) return text;
      const sample = await probe();
      if (sample.status === "error" || sample.status === "idle") break;
      await sleep(250);
    }
    return text;
  }

  async function rich() {
    return evaluate(`(() => {
      const highlight = CSS.highlights?.get?.("read-aloud-word");
      let word = "";
      if (highlight) for (const range of highlight) { word = range.toString(); break; }
      const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      const audio = globalThis.__audios?.at(-1) ?? null;
      const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
      return {
        word,
        status: snap.status ?? null,
        sentence: snap.sentence ?? "",
        error: snap.error ?? "",
        notice: snap.notice ?? "",
        chunkIndex: snap.chunkIndex ?? null,
        chunkCount: snap.chunkCount ?? null,
        scope: snap.scope ?? null,
        time: audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        paused: audio ? audio.paused : null,
        live,
        rates: globalThis.__rates ? globalThis.__rates.slice() : [],
        pitch: globalThis.__readAloud?.reader?.playback?.() ?? null,
        toast: document.querySelector(".read-aloud-toast")?.textContent || "",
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
      label: document.getElementById("toggle-label")?.textContent || "",
      sentence: document.getElementById("sentence")?.textContent || "",
      sentenceHidden: document.getElementById("sentence")?.hidden ?? true,
      stopDisabled: document.getElementById("stop")?.disabled ?? null,
      rate: document.getElementById("rate-value")?.textContent || "",
      message: document.getElementById("message")?.textContent || "",
      paint: performance.getEntriesByType("paint").map((entry) => ({ name: entry.name, start: Math.round(entry.startTime) })),
    }))()`);
  }

  async function focusPage() {
    await activate();
    await article.send("Input.dispatchMouseEvent", {
      type: "mousePressed", x: 30, y: 80, button: "left", buttons: 1, clickCount: 1,
    });
    await article.send("Input.dispatchMouseEvent", {
      type: "mouseReleased", x: 30, y: 80, button: "left", buttons: 0, clickCount: 1,
    });
  }

  async function chord({ repeat = false } = {}) {
    const down = {
      type: "keyDown",
      modifiers: 9,
      key: "S",
      code: "KeyS",
      windowsVirtualKeyCode: 83,
      nativeVirtualKeyCode: 83,
      autoRepeat: repeat,
    };
    await article.send("Input.dispatchKeyEvent", down);
    if (!repeat) {
      await article.send("Input.dispatchKeyEvent", { ...down, type: "keyUp", autoRepeat: false });
    }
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

  function leaked(text) {
    return String(text || "").includes(KEY);
  }

  return [
    {
      name: "dec13-join-sentence",
      bug: "While the next part loads the panel names the next sentence",
      async run(repeat) {
        // The second chunk is much longer than the first, so it is still
        // being synthesised when the first clip ends. That is the gap where
        // the panel and the highlight have to keep naming the same words.
        await setTiming({ base: 0, perChar: 22, timestamps: 0, charSeconds: 0.004 });
        await applySettings({ rate: 1, chunkChars: 2000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("dec13-join.html");
        const started = await control("start", { scope: "page", from: "start" });
        if (!started?.state) return { ok: false, detail: "start failed" };
        const playing = await until((sample) => sample.status === "playing" && sample.word, 20000);
        if (playing.status !== "playing") {
          return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        }
        const whilePlaying = [];
        let gap = null;
        for (let i = 0; i < 80 && !gap; i += 1) {
          const sample = await rich();
          if (sample.status === "playing" && sample.chunkIndex === 0 && sample.word) {
            whilePlaying.push({ word: sample.word, sentence: sample.sentence });
          }
          if (sample.status === "loading" && sample.chunkIndex >= 1) gap = sample;
          else if (sample.status === "playing" && sample.chunkIndex >= 1) {
            gap = { ...sample, missed: true };
          } else await sleep(80);
        }
        let popupSentence = "";
        let popupShot = "";
        let pageShot = "";
        const duringGap = gap;
        if (duringGap && !duringGap.missed) {
          pageShot = await screenshot(`dec13-join-sentence-${repeat}.png`);
          const opened = await openPopup();
          try {
            for (let i = 0; i < 25; i += 1) {
              const view = await popupView(opened.popup);
              if (view.sentence || view.state === "loading" || view.state === "playing") {
                popupSentence = view.sentence;
                break;
              }
              await sleep(40);
            }
            popupShot = await capture(opened.popup, `dec13-join-sentence-popup-${repeat}.png`);
          } finally {
            await opened.close();
          }
        }
        const decisive = (sample) => {
          const token = core(sample.word).match(/TOKEN\d+/)?.[0] || "";
          if (!token) return null;
          return {
            token,
            sentence: norm(sample.sentence),
            agrees: norm(sample.sentence).includes(token),
          };
        };
        const playHits = whilePlaying.map(decisive).filter(Boolean);
        const playMiss = playHits.filter((hit) => !hit.agrees);
        const gapHit = duringGap && !duringGap.missed ? decisive(duringGap) : null;
        const popupHit = gapHit && popupSentence
          ? { token: gapHit.token, sentence: norm(popupSentence), agrees: norm(popupSentence).includes(gapHit.token) }
          : null;
        const path = save(`dec13-join-sentence-${repeat}.json`, {
          seed: SEED,
          repeat,
          gap: duringGap,
          popupSentence,
          popupShot,
          pageShot,
          playMiss,
          playHits: playHits.slice(0, 6),
          gapHit,
          popupHit,
        });
        if (!duringGap) return { ok: false, detail: "the read never left the first chunk", evidence: path };
        if (duringGap.missed) {
          return { ok: false, detail: "the next chunk was ready before the first ended", evidence: path };
        }
        if (playMiss.length) {
          return {
            ok: false,
            detail: `while playing, ${playMiss[0].token} was highlighted outside "${playMiss[0].sentence.slice(0, 80)}"`,
            evidence: path,
          };
        }
        if (!gapHit) {
          return {
            ok: false,
            detail: `loading highlight "${duringGap.word}" was not a token; sentence "${norm(duringGap.sentence).slice(0, 80)}"`,
            evidence: path,
          };
        }
        // The reader snapshot is the bug. The panel is that sentence, and it
        // can take a moment to paint; an empty panel does not undo the mismatch.
        const reproduced = !gapHit.agrees && !leaked(duringGap.sentence) && !leaked(popupSentence);
        return {
          ok: reproduced,
          detail: reproduced
            ? `while loading, the highlight stayed on ${gapHit.token} and the sentence was "${popupHit?.sentence || norm(duringGap.sentence)}"`
            : `loading highlighted ${duringGap.word || "nothing"} beside "${norm(duringGap.sentence).slice(0, 70)}" panel "${norm(popupSentence).slice(0, 70)}"`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-shortcut-chord",
      async run() {
        await setTiming({ charSeconds: 0.04 });
        await applySettings({ rate: 1, chunkChars: 2000 });
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        await focusPage();
        await chord();
        const samples = [];
        for (let i = 0; i < 8; i += 1) {
          await sleep(80);
          samples.push(await probe());
        }
        await chord({ repeat: true });
        await sleep(250);
        const held = await probe();
        const path = save("dec13-shortcut-chord.json", {
          seed: SEED,
          samples: samples.map((sample) => sample.status),
          held: held.status,
        });
        const paused = samples.some((sample) => sample.status === "paused");
        const stayed = samples.filter((sample) => sample.status === "paused").length >= 4 && held.status === "paused";
        const ok = paused && stayed && held.status !== "error";
        return {
          ok,
          detail: ok
            ? "one chord paused and a repeat left it paused"
            : `statuses ${samples.map((sample) => sample.status).join(" ")} then ${held.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-shortcut-selection",
      async run() {
        await setTiming({ charSeconds: 0.04 });
        await applySettings({ chunkChars: 4000 });
        await navigate("dec13-join.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        await evaluate(`(() => {
          const node = document.getElementById("s8");
          const range = document.createRange();
          range.selectNodeContents(node);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        })()`);
        await evaluate(`globalThis.__readAloud.reader.shortcut("key")`);
        const paused = await until((sample) => sample.status === "paused" || sample.status === "error", 4000);
        await resetMock();
        await evaluate(`globalThis.__readAloud.reader.shortcut("key")`);
        const next = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await spoken();
        const scope = await evaluate(`globalThis.__readAloud.reader.snapshot().scope`);
        const path = save("dec13-shortcut-selection.json", {
          seed: SEED,
          paused: paused.status,
          next: next.status,
          scope,
          hasPick: text.includes("TOKEN8"),
          hasOpening: text.includes("TOKEN0"),
          head: text.slice(0, 160),
        });
        const ok = paused.status === "paused"
          && next.status === "playing"
          && scope === "selection"
          && text.includes("TOKEN8")
          && !text.includes("TOKEN0");
        return {
          ok,
          detail: ok
            ? "the second chord read the selection and left the rest of the page"
            : `paused ${paused.status} next ${next.status} scope ${scope} pick ${text.includes("TOKEN8")} opening ${text.includes("TOKEN0")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-docs-export",
      async run() {
        await resetMock();
        await setTiming({ charSeconds: 0.004, perChar: 0, base: 0 });
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(DOC_URL);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 15000);
        const text = await waitSpoken("gudgeon");
        const seen = await rich();
        const point = await clickSelector(".kix-page, .kix-appview-editor");
        await sleep(400);
        const afterClick = await rich();
        await control("stop");
        await sleep(300);
        const stopped = await rich();
        const path = save("dec13-docs-export.json", {
          seed: SEED,
          status: playing.status,
          error: playing.error,
          notice: seen.notice,
          word: seen.word,
          hasEarly: text.includes("Blackwater"),
          hasLate: text.includes("gudgeon"),
          hasMenu: /\b(File|Edit|View|Tools)\b/.test(text),
          afterClick: { status: afterClick.status, chunkIndex: afterClick.chunkIndex, word: afterClick.word },
          stopped: stopped.status,
          live: stopped.live,
          head: text.slice(0, 180),
        });
        const ok = playing.status === "playing"
          && text.includes("Blackwater")
          && text.includes("gudgeon")
          && !/\bFile\b/.test(text)
          && !seen.word
          && /canvas|highlight/i.test(seen.notice || "")
          && afterClick.chunkIndex === seen.chunkIndex
          && stopped.status === "idle"
          && stopped.live === 0
          && !leaked(seen.error || seen.notice || text);
        if (!ok) await screenshot("dec13-docs-export.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? "the exported doc was spoken whole, with nothing highlighted and no menu"
            : `status ${playing.status} ${playing.error || ""} notice "${seen.notice}" word "${seen.word}" late ${text.includes("gudgeon")} menu ${/\bFile\b/.test(text)} click ${point ? "sent" : "missed"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-docs-dom",
      async run() {
        await setTiming({ charSeconds: 0.004, perChar: 0, base: 0 });
        await applySettings({ chunkChars: 4000, rate: 1, clickToJump: true });
        await navigate(`${DOC_URL}?render=dom`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 15000);
        const text = await waitSpoken("gudgeon");
        const seen = await rich();
        const path = save("dec13-docs-dom.json", {
          seed: SEED,
          status: playing.status,
          error: playing.error,
          word: seen.word,
          notice: seen.notice,
          hasLate: text.includes("gudgeon"),
          hasMenu: /\bFile\b/.test(text),
          head: text.slice(0, 140),
        });
        const wordOk = Boolean(seen.word) && text.includes(core(seen.word).slice(0, 12));
        const ok = playing.status === "playing" && wordOk && text.includes("gudgeon") && !/\bFile\b/.test(text) && !leaked(text);
        if (!ok) await screenshot("dec13-docs-dom.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `the document in the page was highlighted ("${seen.word}")`
            : `status ${playing.status} word "${seen.word}" late ${text.includes("gudgeon")} menu ${/\bFile\b/.test(text)}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-popover-slot",
      async run() {
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ chunkChars: 4000 });
        await navigate("dec13-surface.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await spoken();
        const counts = (token) => text.split(token).length - 1;
        const path = save("dec13-popover-slot.json", {
          seed: SEED,
          status: playing.status,
          error: playing.error,
          story: counts("STORYTOKEN"),
          shut: counts("SHUTTOKEN"),
          shown: counts("SHOWNTOKEN"),
          slot: counts("SLOTTOKEN"),
          nameBefore: text.indexOf("Gudgeon") >= 0 && text.indexOf("Gudgeon") < text.indexOf("GUDGEONDD"),
          head: text.slice(0, 240),
        });
        const ok = playing.status === "playing"
          && counts("STORYTOKEN") === 1
          && counts("SHUTTOKEN") === 0
          && counts("SHOWNTOKEN") === 1
          && counts("SLOTTOKEN") === 1
          && text.includes("Gudgeon")
          && text.indexOf("Gudgeon") < text.indexOf("GUDGEONDD")
          && !leaked(text);
        if (!ok) await screenshot("dec13-popover-slot.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? "open popover and the slotted note were read once; the shut popover was not"
            : `status ${playing.status} shut ${counts("SHUTTOKEN")} shown ${counts("SHOWNTOKEN")} slot ${counts("SLOTTOKEN")} story ${counts("STORYTOKEN")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-jump-during-load",
      async run() {
        await setTiming({ base: 1600, perChar: 0, timestamps: 0, charSeconds: 0.03 });
        await applySettings({ chunkChars: 4000, clickToJump: true, autoScroll: false });
        await navigate("article.html");
        const started = await control("start", { scope: "page", from: "start" });
        if (started?.state?.status !== "loading") {
          return { ok: false, detail: `wanted loading, got ${started?.state?.status}` };
        }
        const point = await clickSelector("article p:nth-of-type(4)");
        if (!point) return { ok: false, detail: "could not find a later paragraph" };
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        await sleep(400);
        const seen = await rich();
        const text = await spoken();
        const path = save("dec13-jump-during-load.json", {
          seed: SEED,
          status: playing.status,
          error: playing.error,
          word: seen.word,
          live: seen.live,
          hasPeg: text.includes("peg"),
          hasBlackwater: text.includes("Blackwater"),
          requests: (await requests()).length,
        });
        const ok = playing.status === "playing"
          && seen.live === 1
          && /peg|Nothing|glued|mallet/i.test(`${seen.word} ${text}`)
          && !leaked(playing.error || "");
        return {
          ok,
          detail: ok
            ? `a click while loading spoke one clip from "${seen.word}"`
            : `status ${playing.status} ${playing.error || ""} live ${seen.live} word "${seen.word}"`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-faults-and-leave",
      async run() {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.02 });
        await applySettings({ chunkChars: 4000 });
        const notes = [];

        await setFault("http-429", 2);
        await navigate("article.html?case=429");
        await control("start", { scope: "page", from: "start" });
        const limited = await until((sample) => sample.status === "playing" || sample.status === "error", 20000);
        if (limited.status !== "playing" || leaked(limited.error)) {
          return { ok: false, detail: `429 stayed ${limited.status} ${limited.error}` };
        }
        notes.push("429 recovered");
        await control("stop");

        await resetMock();
        await setFault("hang", 4);
        await navigate("article.html?case=hang");
        await control("start", { scope: "page", from: "start" });
        const hung = await until((sample) => sample.status === "loading", 8000);
        if (hung.status !== "loading") return { ok: false, detail: `hang was ${hung.status}` };
        await navigate("empty.html");
        await releaseHold();
        await sleep(700);
        const left = await rich();
        if (left.status === "playing" || left.live > 0 || leaked(left.error)) {
          return { ok: false, detail: `audio after leaving a hung read (${left.status} live ${left.live})` };
        }
        notes.push("navigate dropped the hung read");

        await resetMock();
        await setFault("disconnect", 8);
        await navigate("article.html?case=disconnect");
        await control("start", { scope: "page", from: "start" });
        const dropped = await until((sample) => sample.status === "error", 15000);
        if (dropped.status !== "error" || leaked(dropped.error)) {
          return { ok: false, detail: `disconnect stayed ${dropped.status} ${dropped.error}` };
        }
        await control("stop");
        await sleep(250);
        const cleared = await rich();
        if (cleared.toast || cleared.status !== "idle" || cleared.live > 0) {
          return { ok: false, detail: `stop left ${cleared.status} toast "${cleared.toast}" live ${cleared.live}` };
        }
        notes.push("disconnect then stop was quiet");

        await resetMock();
        await setFault("missing-audio", 6);
        await navigate("article.html?case=missing");
        await control("start", { scope: "page", from: "start" });
        const missing = await until((sample) => sample.status === "error" || sample.status === "playing", 15000);
        const afterMissing = await rich();
        const path = save("dec13-faults-and-leave.json", {
          seed: SEED,
          notes,
          missing: { status: missing.status, error: missing.error, live: afterMissing.live },
        });
        const ok = missing.status === "error" && !leaked(missing.error) && afterMissing.live === 0;
        return {
          ok,
          detail: ok ? `${notes.join("; ")}; missing audio errored` : `missing audio stayed ${missing.status} ${missing.error}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-code-spoken",
      async run() {
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ readCodeBlocks: true, chunkChars: 4000 });
        await navigate("code.html");
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const on = await spoken();
        await control("stop");
        await resetMock();
        await applySettings({ readCodeBlocks: false, chunkChars: 4000 });
        await navigate("code.html?off=1");
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const off = await spoken();
        const path = save("dec13-code-spoken.json", {
          seed: SEED,
          on: on.includes("UNIQUECODETOKEN"),
          proseOn: on.includes("autoCommit"),
          off: off.includes("UNIQUECODETOKEN"),
          proseOff: off.includes("autoCommit"),
        });
        const ok = on.includes("UNIQUECODETOKEN") && on.includes("autoCommit")
          && !off.includes("UNIQUECODETOKEN") && off.includes("autoCommit");
        return {
          ok,
          detail: ok ? "code was spoken only while the setting was on" : `on ${on.includes("UNIQUECODETOKEN")} off ${off.includes("UNIQUECODETOKEN")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-impatient",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 19);
        await setTiming({ charSeconds: 0.03, perChar: 0, base: 0 });
        await applySettings({ rate: 1, chunkChars: 500, clickToJump: true, autoScroll: true });
        await navigate("dec13-join.html");
        const before = (await requests()).length;
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const rates = [];
        let pitchOk = true;
        for (let step = 0; step < 8; step += 1) {
          const roll = random();
          if (roll < 0.2) await control("pause");
          else if (roll < 0.4) await control("resume");
          else if (roll < 0.55) await control("skipSentence", { delta: 1 });
          else if (roll < 0.7) await control("skipSentence", { delta: -1 });
          else if (roll < 0.85) {
            const rate = [0.5, 1, 2, 3][Math.floor(random() * 4)];
            rates.push(rate);
            await control("setRate", { rate });
          } else await clickSelector(`#s${Math.floor(random() * 6)}`);
          await sleep(120);
          const seen = await rich();
          if (seen.status === "error") return { ok: false, detail: `step ${step} errored ${seen.error}` };
          if (seen.pitch && seen.pitch.pitchPreserving === false) pitchOk = false;
          if (seen.rates.some((rate) => rate !== 1)) pitchOk = false;
        }
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        await sleep(350);
        const later = await rich();
        const made = (await requests()).length - before;
        const asked = await requests();
        const speedOk = asked.every((entry) => entry.speed === 1 && entry.sampleRate === 24000);
        const silent = stopped.status === "idle" && later.live === 0 && later.status === "idle";
        const path = save("dec13-impatient.json", {
          seed: SEED,
          rates,
          pitchOk,
          speedOk,
          made,
          silent,
          stopped: stopped.status,
          later: { status: later.status, live: later.live },
        });
        const ok = pitchOk && speedOk && silent && made < 24 && !leaked(stopped.error);
        return {
          ok,
          detail: ok
            ? `random actions stayed in pitch, then stop was silent (${made} requests)`
            : `pitch ${pitchOk} speed ${speedOk} silent ${silent} requests ${made} ${stopped.error || ""}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec13-popup-agrees",
      async run() {
        await setTiming({ charSeconds: 0.05 });
        await applySettings({ rate: 1.5, chunkChars: 2000 });
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const opened = await openPopup();
        try {
          let first = null;
          const startedAt = Date.now();
          for (let i = 0; i < 30; i += 1) {
            const view = await popupView(opened.popup);
            if (!first && (view.status || view.state)) first = { ...view, at: Date.now() - startedAt };
            if (view.state === "playing" || view.state === "paused" || view.state === "loading") {
              const reader = await rich();
              const token = core(reader.word);
              const agrees = !token || !view.sentence || view.sentence.includes(token) || reader.sentence.includes(token);
              const path = save("dec13-popup-agrees.json", {
                seed: SEED,
                first,
                view,
                reader: { status: reader.status, word: reader.word, sentence: reader.sentence, rate: reader.pitch?.rate },
                agrees,
              });
              const painted = first && first.at < 800 && first.status;
              const rateOk = /1\.5/.test(view.rate) || reader.pitch?.rate === 1.5;
              const ok = painted && view.state === "playing" && agrees && rateOk && !leaked(view.message);
              if (ok) await capture(opened.popup, "dec13-popup-agrees.png");
              return {
                ok,
                detail: ok
                  ? `popup painted "${first.status}" in ${first.at}ms and matched "${reader.word}"`
                  : `first ${first?.status || "blank"} at ${first?.at}ms state ${view.state} sentence "${view.sentence.slice(0, 60)}" word "${reader.word}"`,
                evidence: path,
              };
            }
            await sleep(40);
          }
          const path = save("dec13-popup-agrees.json", { seed: SEED, first, timedOut: true });
          return { ok: false, detail: "popup never showed the read", evidence: path };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec13-preview-pitch",
      async run() {
        await resetMock();
        await releaseHold();
        await setTiming({ charSeconds: 0.05, perChar: 0, base: 0, timestamps: 0 });
        await applySettings({ rate: 2, chunkChars: 4000 });
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.2, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const before = await requests();
        await ui.evaluate(`(() => {
          if (window.__previewPatched) return;
          window.__previewPatched = true;
          const Real = window.Audio;
          window.__previewRates = [];
          window.Audio = function PatchedPreviewAudio(...args) {
            const element = new Real(...args);
            window.__previewAudio = element;
            const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "playbackRate");
            if (desc?.get && desc?.set) {
              Object.defineProperty(element, "playbackRate", {
                configurable: true,
                get: () => desc.get.call(element),
                set(value) {
                  window.__previewRates.push(Number(value));
                  desc.set.call(element, value);
                },
              });
            }
            return element;
          };
        })()`);
        const clickPreview = () => ui.evaluate(`(() => {
          const button = document.getElementById("preview");
          const status = document.getElementById("preview-status");
          if (button) button.disabled = false;
          if (status) status.textContent = "";
          window.__previewAudio = null;
          window.__previewRates = [];
          const rate = document.getElementById("rate");
          if (rate) rate.value = "2";
          button?.click();
        })()`);
        await clickPreview();
        await sleep(200);
        const pageDuring = await rich();
        let preview = { status: "", rate: null, hasAudio: false };
        const waitPreview = async () => {
          for (let i = 0; i < 40; i += 1) {
          preview = await ui.evaluate(`(() => {
            const audio = window.__previewAudio || null;
            return {
              status: document.getElementById("preview-status")?.textContent || "",
              rate: audio ? audio.playbackRate : null,
              preserves: audio ? audio.preservesPitch !== false : null,
              paused: audio ? audio.paused : null,
              rates: window.__previewRates || [],
              hasAudio: Boolean(audio),
            };
          })()`);
            if (preview.hasAudio && preview.rate != null) return preview;
            if (/failed|error/i.test(preview.status)) return preview;
            await sleep(200);
          }
          return preview;
        };
        preview = await waitPreview();
        if (!preview.hasAudio) {
          await clickPreview();
          preview = await waitPreview();
        }
        const asked = await requests();
        const path = save("dec13-preview-pitch.json", {
          seed: SEED,
          preview,
          page: { status: pageDuring.status, live: pageDuring.live, pitch: pageDuring.pitch, rates: pageDuring.rates },
          previewRequests: asked.length - before.length,
          speeds: asked.map((entry) => entry.speed),
        });
        const previewOk = preview.rate === 1
          && preview.preserves !== false
          && (preview.rates || []).every((rate) => rate === 1)
          && !leaked(preview.status);
        const pageOk = (pageDuring.status === "playing" || pageDuring.status === "paused")
          && pageDuring.pitch?.pitchPreserving !== false
          && pageDuring.rates.every((rate) => rate === 1);
        const speedOk = asked.every((entry) => entry.speed === 1);
        const ok = previewOk && pageOk && speedOk;
        return {
          ok,
          detail: ok
            ? "a 2× preview kept playback at 1× and the page kept reading"
            : `preview ${preview.status} rate ${preview.rate} page ${pageDuring.status} pitch ${JSON.stringify(pageDuring.pitch)}`,
          evidence: path,
        };
      },
    },
  ];
}
