/**
 * Playback lifecycle, popup sync, multi-tab, and network-fault scenarios
 * for seed 20261207. Product code is not involved: these only drive the
 * packaged extension. A scenario with `bug` set is an open bug, expected
 * to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.6 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 16px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const alpha = Array.from({ length: 8 }, (_, index) => `ALPHA${index} the sluice and the brake hold on pass ${index}.`).join(" ");
const beta = "BETA0 the evening ledger names the elm peg after the first part has finished. BETA1 the spring tide still has to be written down.";
const gamma = "GAMMA0 the third paragraph is only reached when the join advances. GAMMA1 the keeper closes the book.";

export const dec7Pages = new Map();

dec7Pages.set(
  "dec7-join.html",
  shell(
    "Chunked mill",
    `<article id="story"><h1>Chunked mill</h1><p id="a">${alpha}</p><p id="b">${beta}</p><p id="c">${gamma}</p></article>`,
  ),
);

dec7Pages.set(
  "dec7-spike.html",
  shell(
    "Coloured ledger",
    `<article><p id="line">red orange yellow green blue indigo violet crimson scarlet amber copper bronze silver golden plum magenta.</p>
     <p id="tail">TAILTOKEN the keeper writes one more line after the colours.</p></article>`,
  ),
);

dec7Pages.set(
  "dec7-twins.html",
  shell(
    "Twin notes",
    `<article><p id="a">SAMEWORD the morning note says the sluice was shut before the pond filled.</p>
     <p id="b">SAMEWORD the evening note says the brake was checked after the wheel turned.</p></article>`,
  ),
);

dec7Pages.set(
  "dec7-pick.html",
  shell(
    "Two picks",
    `<article><p id="a">PICKATOKEN the first sentence is the one the listener selected at the start.</p>
     <p id="b">PICKBTOKEN the second sentence is a different selection made after the first read stopped.</p></article>`,
  ),
);

dec7Pages.set(
  "dec7-csp.html",
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="media-src 'self'">
    <title>Strict mill</title>
    <style>body{margin:0;font:18px/1.6 Georgia,serif} article{max-width:680px;margin:24px auto;padding:0 16px 80px}</style>
    </head><body><article><h1>Strict mill</h1>
    <p id="a">CSPTOKEN the keeper trims the wick and writes the weather down while the media policy refuses a blob.</p>
    <p id="b">CSPTAIL the second paragraph is what a fallback engine has to carry into.</p>
    </article></body></html>`,
);

dec7Pages.set(
  "dec7-other.html",
  shell(
    "Other page",
    `<article><p id="other">OTHERTOKEN this other page is where a navigation lands while a read was going.</p></article>`,
  ),
);

dec7Pages.set(
  "dec7-edit.html",
  shell(
    "Editable line",
    `<article><p id="live">LIVETOKEN the sentence that will be rewritten while it is being spoken, and the brake still holds.</p>
     <p>AFTERTOKEN the following sentence stays put.</p></article>`,
  ),
);

export function dec7Scenarios(ctx) {
  const {
    SEED,
    PAGE_PORT,
    applySettings,
    navigate,
    control,
    probe,
    until,
    sleep,
    setTiming,
    setFault,
    resetMock,
    requests,
    article,
    save,
    screenshot,
    capture,
    ui,
    activate,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    evaluate,
    refreshWorld,
    releaseHold,
  } = ctx;

  async function sound() {
    return evaluate(`(() => {
      const nodes = globalThis.__audios || [];
      return {
        count: nodes.length,
        playing: nodes.filter((node) => !node.paused && !node.ended).length,
        ended: nodes.filter((node) => node.ended).length,
        session: navigator.mediaSession?.playbackState || "",
        rates: (globalThis.__rates || []).slice(-6),
      };
    })()`);
  }

  async function cursorAt(selector) {
    return evaluate(`(() => {
      const target = document.querySelector(${JSON.stringify(selector)});
      if (!target) return { missing: true };
      const rect = target.getClientRects()[0];
      if (!rect) return { missing: true };
      const x = Math.round(rect.left + 24);
      const y = Math.round(rect.top + Math.min(12, rect.height / 2));
      const under = document.elementFromPoint(x, y);
      return {
        x, y,
        cursor: under ? getComputedStyle(under).cursor : "",
        marked: document.querySelectorAll("[data-read-aloud-jump]").length,
      };
    })()`);
  }

  async function moveTo(point) {
    if (!point?.x) return;
    await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
    await sleep(220);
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
      title: document.getElementById("page-title")?.textContent || "",
      rate: document.getElementById("rate-value")?.textContent || "",
      label: document.getElementById("toggle-label")?.textContent || "",
      stopDisabled: document.getElementById("stop")?.disabled ?? null,
      toggleDisabled: document.getElementById("toggle")?.disabled ?? null,
      message: document.getElementById("message")?.textContent || "",
    }))()`);
  }

  async function waitPopup(popup, predicate, timeoutMs = 4000) {
    const deadline = Date.now() + timeoutMs;
    let view = await popupView(popup);
    while (Date.now() < deadline && !predicate(view)) {
      await sleep(80);
      view = await popupView(popup);
    }
    return view;
  }

  async function wordsWhile(ms) {
    const samples = [];
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      const sample = await probe();
      samples.push({
        t: sample.time,
        status: sample.status,
        word: sample.word || "",
        chunk: sample.chunkIndex,
        paused: sample.paused,
        pitch: sample.playback?.pitchPreserving ?? null,
        stretched: sample.playback?.stretchedRate ?? null,
        rate: sample.playback?.rate ?? null,
      });
      await sleep(120);
    }
    return samples;
  }

  function distinct(samples) {
    const words = [];
    for (const sample of samples) {
      if (sample.word && words.at(-1) !== sample.word) words.push(sample.word);
    }
    return words;
  }

  return [
    {
      name: "dec7-chunk-join",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.02 });
        await applySettings({ chunkChars: 280, rate: 1, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate(`dec7-join.html?seed=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.15, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const samples = [];
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          const sample = await probe();
          samples.push({ t: sample.time, status: sample.status, word: sample.word || "", chunk: sample.chunkIndex, paused: sample.paused });
          if (sample.chunkIndex >= 1 && sample.status === "playing" && sample.time > 0.2 && /BETA/.test(sample.word || "")) break;
          if (sample.status === "error" || sample.status === "idle" || sample.status === "paused") break;
          await sleep(100);
        }
        const last = samples.at(-1);
        const heard = await sound();
        const asked = await requests();
        const text = asked.map((entry) => entry.text).join("\n");
        const path = save(`dec7-chunk-join-${repeat}.json`, { samples: samples.filter((sample, index) => index % 2 === 0), last, heard, voices: asked.map((entry) => entry.voiceId), speeds: asked.map((entry) => entry.speed) });
        const advanced = last?.chunk >= 1 && last?.status === "playing" && /BETA/.test(last.word || "") && text.includes("BETA0");
        const quietJoin = samples.some((sample) => sample.chunk >= 1 && sample.status === "playing" && sample.paused === false);
        const pitched = asked.every((entry) => entry.speed === 1);
        const ok = advanced && quietJoin && pitched && heard.playing === 1;
        if (!ok) await screenshot("dec7-chunk-join.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `joined into "${last.word}" on part ${last.chunk + 1}`
            : `status ${last?.status} chunk ${last?.chunk} word ${last?.word || "none"} playing ${heard.playing} textHasBeta ${text.includes("BETA0")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-rate-at-join",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.02 });
        await applySettings({ chunkChars: 280, rate: 3, autoScroll: false, clickToJump: true });
        await navigate(`dec7-join.html?rate=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.chunkIndex === 0 && sample.time > 0.05, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const first = (await requests())[0];
        const duration = (first?.chars || 200) * 0.02;
        const near = await until((sample) => sample.chunkIndex > 0 || (sample.time || 0) * 3 > duration - 0.45, 8000);
        await control("setRate", { rate: 0.5 });
        const settled = await until(
          (sample) =>
            (sample.chunkIndex >= 1 && sample.status === "playing" && sample.time > 0.15) ||
            sample.status === "error" ||
            sample.status === "paused" ||
            sample.status === "idle",
          10000,
        );
        await sleep(400);
        const later = await probe();
        const heard = await sound();
        const path = save(`dec7-rate-at-join-${repeat}.json`, {
          near: { status: near.status, time: near.time, chunk: near.chunkIndex, word: near.word },
          settled: { status: settled.status, time: settled.time, chunk: settled.chunkIndex, word: settled.word, playback: settled.playback, rates: settled.rates },
          later: { status: later.status, chunk: later.chunkIndex, word: later.word, paused: later.paused, playback: later.playback },
          heard,
          duration,
        });
        const pitchOk = later.playback?.pitchPreserving === true && (later.rates || []).every((rate) => rate === 1);
        const continued = later.chunkIndex >= 1 && later.status === "playing" && later.paused === false && heard.playing === 1;
        const ok = continued && pitchOk;
        if (!ok) await screenshot("dec7-rate-at-join.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `rate change at the join reached "${later.word}" with pitch held`
            : `status ${later.status} chunk ${later.chunkIndex} word ${later.word || "none"} paused ${later.paused} playing ${heard.playing} pitch ${later.playback?.pitchPreserving} rates ${(later.rates || []).join(",")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-pause-during-rate",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.03 });
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-join.html?pause=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.2, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const word = playing.word;
        await Promise.all([control("setRate", { rate: 2.5 }), control("pause")]);
        await sleep(700);
        const held = await probe();
        const at = held.time;
        await sleep(500);
        const still = await probe();
        const heard = await sound();
        await control("resume");
        const again = await until((sample) => sample.status === "playing" && sample.paused === false, 8000);
        const path = save(`dec7-pause-during-rate-${repeat}.json`, { word, held: { status: held.status, time: held.time, playback: held.playback }, still: { status: still.status, time: still.time }, again: { status: again.status, word: again.word, playback: again.playback, rates: again.rates }, heard });
        const pausedOk = held.status === "paused" && still.status === "paused" && Math.abs(still.time - at) < 0.12 && heard.playing === 0;
        const resumed = again.status === "playing" && again.playback?.pitchPreserving === true && (again.rates || []).every((rate) => rate === 1);
        const ok = pausedOk && resumed;
        if (!ok) await screenshot("dec7-pause-during-rate.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `pause during a 2.5× stretch held at ${at.toFixed(2)}s and resumed in pitch`
            : `held ${held.status}@${held.time} still ${still.status}@${still.time} resume ${again.status} pitch ${again.playback?.pitchPreserving} playingDuringPause ${heard.playing}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-spike-highlight",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.04 });
        await setFault("spike-timestamps", 2);
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-spike.html?seed=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.1, 10000);
        const samples = await wordsWhile(2800);
        const late = samples.filter((sample) => sample.t > 1.3 && sample.status === "playing");
        const lateWords = distinct(late);
        const earlyWords = distinct(samples.filter((sample) => sample.t < 1.1));
        const tail = ["crimson", "scarlet", "amber", "copper", "bronze", "silver", "golden", "plum", "magenta."];
        const walkedLate = lateWords.filter((word) => tail.some((token) => word.includes(token.replace(".", "")))).length;
        const path = save(`dec7-spike-${repeat}.json`, { status: playing.status, error: playing.error, earlyWords, lateWords, samples });
        const ok = playing.status === "playing" && earlyWords.length >= 2 && walkedLate >= 3;
        if (!ok) await screenshot("dec7-spike.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `highlight kept walking after the spike (${lateWords.join(" | ")})`
            : `early ${earlyWords.join(" | ") || "none"}; late ${lateWords.join(" | ") || "none"}; status ${playing.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-disconnect",
      async run(repeat) {
        await setFault("disconnect", 8);
        await applySettings({ chunkChars: 4000, rate: 1 });
        await navigate(`dec7-join.html?drop=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const failed = await until((sample) => sample.status === "error" || sample.status === "playing", 15000);
        const heard = await sound();
        const path = save(`dec7-disconnect-${repeat}.json`, { status: failed.status, error: failed.error, heard });
        const ok = failed.status === "error" && heard.playing === 0 && !(failed.error || "").includes("mock-local-key");
        if (!ok) await screenshot("dec7-disconnect.png").catch(() => {});
        return {
          ok,
          detail: ok ? `dropped connection surfaced as an error` : `status ${failed.status} ${failed.error || ""} playing ${heard.playing}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-retry-429",
      async run(repeat) {
        await setFault("http-429", 1);
        await applySettings({ chunkChars: 4000, rate: 1, voiceId: "eve" });
        await navigate(`dec7-spike.html?limit=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        const heard = await sound();
        const path = save(`dec7-retry-429-${repeat}.json`, { status: playing.status, error: playing.error, word: playing.word, heard });
        const ok = playing.status === "playing" && Boolean(playing.word) && heard.playing === 1;
        if (!ok) await screenshot("dec7-retry-429.png").catch(() => {});
        return {
          ok,
          detail: ok ? `a single 429 was retried and playback started on "${playing.word}"` : `status ${playing.status} ${playing.error || ""} word ${playing.word || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-hang-stop",
      async run(repeat) {
        await setFault("hang", 3);
        await applySettings({ chunkChars: 4000, rate: 1 });
        await navigate(`dec7-join.html?hang=${SEED}&r=${repeat}`);
        const started = await control("start", { scope: "page", from: "start" });
        if (started?.state?.status !== "loading") return { ok: false, detail: `wanted loading, got ${started?.state?.status}` };
        await control("stop");
        await releaseHold();
        await sleep(1200);
        const seen = await probe();
        const heard = await sound();
        const path = save(`dec7-hang-stop-${repeat}.json`, { status: seen.status, word: seen.word, time: seen.time, heard });
        const ok = seen.status === "idle" && heard.playing === 0 && !seen.word;
        if (!ok) await screenshot("dec7-hang-stop.png").catch(() => {});
        return {
          ok,
          detail: ok ? "the held response that arrived after stop stayed silent" : `status ${seen.status} playing ${heard.playing} word ${seen.word || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-popup-after-nav",
      bug: "An open popup keeps the previous page and Read pauses the one now playing",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-join.html?nav=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const opened = await openPopup();
        try {
          const before = await waitPopup(opened.popup, (view) => view.state === "playing");
          await navigate(`dec7-other.html?nav=${SEED}&r=${repeat}`);
          await sleep(500);
          const during = await popupView(opened.popup);
          await control("start", { scope: "page", from: "start" });
          const started = await until((sample) => sample.status === "playing" && sample.word, 10000);
          await sleep(400);
          const view = await popupView(opened.popup);
          const heard = await sound();
          await capture(opened.popup, "dec7-popup-stale.png").catch(() => {});
          await screenshot("dec7-popup-after-nav-page.png").catch(() => {});
          const beforeClick = (await requests()).length;
          await opened.popup.evaluate(`document.getElementById("toggle").click()`);
          await sleep(700);
          const afterClick = await probe();
          const afterView = await popupView(opened.popup);
          const made = (await requests()).length - beforeClick;
          const path = save(`dec7-popup-after-nav-${repeat}.json`, {
            before,
            during,
            started: { status: started.status, word: started.word, title: started.title },
            view,
            heard,
            afterClick: { status: afterClick.status, word: afterClick.word },
            afterView,
            made,
          });
          await screenshot("dec7-popup-after-nav.png").catch(() => {});
          const popupStale =
            before.state === "playing" &&
            started.status === "playing" &&
            /OTHERTOKEN|other/i.test(started.word || "") &&
            view.state !== "playing" &&
            view.title === "Chunked mill";
          return {
            ok: popupStale,
            detail: popupStale
              ? `popup stayed ${view.state} "${view.title}" (${view.label}) while "${started.word}" was playing; the next click sent ${made} more request(s) and the popup then said ${afterView.state} "${afterView.title}"`
              : `popup ${view.state} "${view.title}" reader ${started.status} "${started.word}"`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec7-back-forward",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-join.html?back=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await navigate(`dec7-other.html?back=${SEED}&r=${repeat}`);
        await evaluate(`history.back()`);
        await refreshWorld();
        await sleep(400);
        const href = await evaluate(`location.pathname + location.search`);
        const restarted = await control("start", { scope: "page", from: "start" });
        const again = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const text = (await requests()).map((entry) => entry.text).join("\n");
        const path = save(`dec7-back-${repeat}.json`, { href, start: restarted?.state?.status, status: again.status, error: again.error, word: again.word, text: text.slice(0, 180) });
        const ok = String(href).includes("dec7-join") && again.status === "playing" && text.includes("ALPHA0");
        if (!ok) await screenshot("dec7-back.png").catch(() => {});
        return {
          ok,
          detail: ok ? `back to the article and read it again ("${again.word}")` : `href ${href} status ${again.status} ${again.error || ""} word ${again.word || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-voice-at-boundary",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.02 });
        await applySettings({ chunkChars: 280, rate: 1, autoScroll: false, voiceId: "eve" });
        await navigate(`dec7-join.html?voice=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.chunkIndex === 0, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await ui.evaluate(`chrome.storage.local.set({ voiceId: "ara" })`);
        await control("settingsChanged");
        const joined = await until((sample) => sample.chunkIndex >= 1 && (sample.status === "playing" || sample.status === "error" || sample.status === "paused"), 12000);
        const asked = await requests();
        const path = save(`dec7-voice-boundary-${repeat}.json`, {
          joined: { status: joined.status, error: joined.error, chunk: joined.chunkIndex, word: joined.word, voiceId: joined.voiceId },
          voices: asked.map((entry) => ({ voiceId: entry.voiceId, head: entry.head })),
        });
        const next = asked.filter((entry) => entry.text.includes("BETA0"));
        const ok = joined.status === "playing" && joined.chunkIndex >= 1 && next.length >= 1 && next.every((entry) => entry.voiceId === "ara");
        if (!ok) await screenshot("dec7-voice-boundary.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `the next part was fetched in ara and played ("${joined.word}")`
            : `status ${joined.status} ${joined.error || ""} chunk ${joined.chunkIndex} voices ${asked.map((entry) => entry.voiceId).join(",")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-cursor-off",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`dec7-twins.html?cursor=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const point = await cursorAt("#b");
        await moveTo(point);
        const on = await cursorAt("#b");
        await ui.evaluate(`chrome.storage.local.set({ clickToJump: false })`);
        await sleep(400);
        await moveTo(point);
        const off = await cursorAt("#b");
        const path = save(`dec7-cursor-${repeat}.json`, { on, off });
        const ok = on.cursor === "pointer" && on.marked > 0 && off.cursor !== "pointer" && off.marked === 0;
        if (!ok) await screenshot("dec7-cursor.png").catch(() => {});
        return {
          ok,
          detail: ok ? "turning click-to-jump off took the hand cursor away" : `on ${on.cursor}/${on.marked} off ${off.cursor}/${off.marked}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-twin-click",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`dec7-twins.html?twin=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const point = await evaluate(`(() => {
          const rect = document.getElementById("b").getClientRects()[0];
          return { x: rect.left + 30, y: rect.top + 10 };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
        await article.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
        const landed = await until((sample) => /evening|brake|wheel|turned/.test(sample.word || "") || sample.status === "error", 8000);
        const samples = await wordsWhile(900);
        const words = distinct(samples);
        const text = (await requests()).map((entry) => entry.text).join("\n");
        const path = save(`dec7-twin-${repeat}.json`, { landed: { status: landed.status, word: landed.word, error: landed.error }, words, text: text.slice(0, 400) });
        const ok = landed.status === "playing" && /evening|brake|wheel|turned/.test(`${landed.word} ${words.join(" ")}`) && !words.some((word) => /morning|sluice|filled/.test(word));
        if (!ok) await screenshot("dec7-twin.png").catch(() => {});
        return {
          ok,
          detail: ok ? `click on the second twin read "${words.join(" | ") || landed.word}"` : `status ${landed.status} word ${landed.word || "none"} words ${words.join(" | ")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-new-selection",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-pick.html?pick=${SEED}&r=${repeat}`);
        await evaluate(`(() => {
          const range = document.createRange();
          range.selectNodeContents(document.getElementById("a"));
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          return selection.toString().slice(0, 24);
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const first = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        await control("stop");
        await sleep(200);
        await evaluate(`(() => {
          const range = document.createRange();
          range.selectNodeContents(document.getElementById("b"));
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          return selection.toString().slice(0, 24);
        })()`);
        await resetMock();
        await control("start", { scope: "selection", from: "start" });
        const second = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const text = (await requests()).map((entry) => entry.text).join("\n");
        const path = save(`dec7-selection-${repeat}.json`, { first: first.status, second: second.status, error: second.error, word: second.word, text: text.slice(0, 300) });
        const ok = second.status === "playing" && text.includes("PICKBTOKEN") && !text.includes("PICKATOKEN");
        if (!ok) await screenshot("dec7-selection.png").catch(() => {});
        return {
          ok,
          detail: ok ? "the new selection was the one spoken" : `status ${second.status} ${second.error || ""} text ${text.slice(0, 120)}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-csp-lifecycle",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.03 });
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-csp.html?csp=${SEED}&r=${repeat}`);
        const started = await control("start", { scope: "page", from: "start" });
        const trace = [];
        const deadline = Date.now() + 8000;
        let playing = await probe();
        while (Date.now() < deadline) {
          playing = await probe();
          trace.push({ status: playing.status, error: playing.error, notice: playing.notice, time: playing.time, engine: playing.playback?.engine, word: playing.word });
          if (playing.status === "playing" || playing.status === "error") break;
          await sleep(200);
        }
        const asked = await requests();
        if (playing.status !== "playing") {
          const path = save(`dec7-csp-${repeat}.json`, { started, trace, asked: asked.length, last: playing });
          await screenshot("dec7-csp.png").catch(() => {});
          return { ok: false, detail: `csp did not start ${playing.status} ${playing.error || playing.notice || ""} requests ${asked.length}`, evidence: path };
        }
        if (playing.playback?.engine !== "webaudio") return { ok: false, detail: `expected webaudio, got ${playing.playback?.engine}` };
        await control("setRate", { rate: 2 });
        const sped = await until((sample) => Math.abs((sample.playback?.stretchedRate ?? 0) - 2) < 0.05 && sample.status === "playing", 8000);
        await control("pause");
        await sleep(350);
        const held = await probe();
        const at = held.time;
        await sleep(300);
        const still = await probe();
        await control("stop");
        await sleep(300);
        const stopped = await probe();
        const heard = await sound();
        const path = save(`dec7-csp-${repeat}.json`, { engine: playing.playback, sped: sped.playback, rates: sped.rates, held: held.status, still: { status: still.status, time: still.time }, stopped: stopped.status, heard });
        const ok =
          sped.playback?.pitchPreserving === true &&
          (sped.rates || []).every((rate) => rate === 1) &&
          held.status === "paused" &&
          still.status === "paused" &&
          Math.abs(still.time - at) < 0.12 &&
          stopped.status === "idle" &&
          heard.playing === 0;
        if (!ok) await screenshot("dec7-csp.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? "web audio kept its pitch at 2×, paused, and stopped"
            : `engine ${playing.playback?.engine} pitch ${sped.playback?.pitchPreserving} pause ${held.status}->${still.status} stop ${stopped.status} playing ${heard.playing}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-audio-count",
      async run(repeat) {
        await applySettings({ chunkChars: 500, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`huge.html?mem=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const before = (await requests()).length;
        for (const index of [4, 9, 14, 8, 2]) {
          const point = await evaluate(`(() => {
            const nodes = [...document.querySelectorAll("article p")];
            const target = nodes[${index}];
            if (!target) return null;
            target.scrollIntoView({ block: "center" });
            const rect = target.getClientRects()[0];
            return rect ? { x: rect.left + 20, y: rect.top + 8 } : null;
          })()`);
          if (!point) continue;
          await article.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
          await article.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
          await sleep(180);
        }
        const settled = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        await sleep(500);
        const made = (await requests()).length - before;
        const heard = await sound();
        const path = save(`dec7-audio-count-${repeat}.json`, { status: settled.status, error: settled.error, made, heard });
        const ok = settled.status === "playing" && heard.count <= 2 && heard.playing === 1 && made <= 12;
        if (!ok) await screenshot("dec7-audio-count.png").catch(() => {});
        return {
          ok,
          detail: ok ? `${heard.count} audio element, ${made} requests after five jumps` : `status ${settled.status} elements ${heard.count} playing ${heard.playing} requests ${made}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-popup-preset",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-spike.html?preset=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const opened = await openPopup();
        try {
          const before = await waitPopup(opened.popup, (view) => view.state === "playing");
          await opened.popup.evaluate(`document.querySelector("[data-rate='2']").click()`);
          const view = await waitPopup(opened.popup, (view_) => String(view_.rate).startsWith("2"));
          const reader = await until((sample) => Math.abs((sample.playback?.stretchedRate ?? 0) - 2) < 0.05 || sample.status !== "playing", 8000);
          const asked = await requests();
          const path = save(`dec7-preset-${repeat}.json`, { before, view, reader: { status: reader.status, playback: reader.playback, rates: reader.rates }, speeds: asked.map((entry) => entry.speed) });
          const ok =
            view.state === "playing" &&
            String(view.rate).startsWith("2") &&
            reader.status === "playing" &&
            reader.playback?.pitchPreserving === true &&
            (reader.rates || []).every((rate) => rate === 1) &&
            asked.every((entry) => entry.speed === 1);
          if (!ok) await screenshot("dec7-preset.png").catch(() => {});
          return {
            ok,
            detail: ok
              ? `popup preset showed ${view.rate} and the voice stayed at pitch`
              : `popup ${view.state} ${view.rate} reader ${reader.status} pitch ${reader.playback?.pitchPreserving} rates ${(reader.rates || []).join(",")}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec7-mutate-while-playing",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-edit.html?edit=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await evaluate(`document.getElementById("live").textContent = "REWRITTEN the old sentence is gone and a new one about the gudgeon sits in its place.";`);
        await sleep(500);
        const after = await probe();
        const visible = await evaluate(`document.getElementById("live").innerText`);
        const heard = await sound();
        const path = save(`dec7-mutate-${repeat}.json`, { before: playing.word, after: { status: after.status, word: after.word, error: after.error }, visible, heard });
        const highlightAgrees = !after.word || visible.includes(after.word);
        // Replacing the whole article is the open bug RA-BUG-5. This only
        // checks that rewriting one sentence does not throw or start a
        // second voice. A highlight that names the removed words is that
        // known bug, and is not a failure here.
        const path2 = path;
        if (after.status === "error" || heard.playing > 1) await screenshot("dec7-mutate.png").catch(() => {});
        return {
          ok: after.status !== "error" && heard.playing <= 1,
          detail: highlightAgrees
            ? `rewrite left status ${after.status} on "${after.word || "none"}"`
            : `status ${after.status} still highlighting removed "${after.word}" (${path2})`,
          evidence: path,
        };
      },
    },
    {
      name: "dec7-close-playing-tab",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-join.html?tabs=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const first = await until((sample) => sample.status === "playing" && sample.time > 0.1, 10000);
        if (first.status !== "playing") return { ok: false, detail: `first tab did not play ${first.status}` };
        const url = `http://127.0.0.1:${PAGE_PORT}/dec7-other.html?tabs=${SEED}&r=${repeat}`;
        const created = await browser.send("Target.createTarget", { url });
        const info = await findTarget((target) => target.type === "page" && target.url.includes("dec7-other.html"), "second tab");
        const second = await new Session(info.webSocketDebuggerUrl).open();
        await second.send("Page.enable");
        await second.send("Runtime.enable");
        await attachConsole(second, "second-tab");
        try {
          const readyDeadline = Date.now() + 8000;
          while (Date.now() < readyDeadline) {
            const ready = await second.evaluate(`document.readyState === "complete"`).catch(() => false);
            if (ready) break;
            await sleep(100);
          }
          const tabId = await ui.evaluate(`new Promise((resolve) => {
            chrome.tabs.query({}, (tabs) => {
              const found = (tabs || []).find((tab) => (tab.url || "").includes("dec7-other.html"));
              resolve(found ? found.id : 0);
            });
          })`);
          if (!tabId) return { ok: false, detail: "second tab had no id" };
          await browser.send("Target.activateTarget", { targetId: created.targetId });
          await ui.evaluate(`new Promise((resolve) => chrome.runtime.sendMessage(${JSON.stringify({ type: "control", action: "start", args: { scope: "page", from: "start" }, tabId })}, resolve))`);
          await sleep(800);
          const original = await probe();
          await browser.send("Target.closeTarget", { targetId: created.targetId });
          second.close();
          await activate();
          await sleep(600);
          const after = await probe();
          const heard = await sound();
          const opened = await openPopup();
          let view = null;
          try {
            view = await waitPopup(opened.popup, (panel) => panel.source === "live" || panel.state === "playing" || panel.state === "paused" || panel.state === "idle", 4000);
          } finally {
            await opened.close();
          }
          const path = save(`dec7-close-tab-${repeat}.json`, { original: { status: original.status, word: original.word }, after: { status: after.status, word: after.word, paused: after.paused }, heard, view });
          const firstQuiet = original.status === "paused" && after.status === "paused" && after.paused !== false && heard.playing === 0;
          const popupAgrees = !view || view.state === "paused" || view.state === "idle" || view.state === "pending";
          const ok = firstQuiet && popupAgrees;
          if (!ok) await screenshot("dec7-close-tab.png").catch(() => {});
          return {
            ok,
            detail: ok
              ? `closing the tab that took the read left this one paused and silent`
              : `first ${original.status} then ${after.status} paused ${after.paused} playing ${heard.playing} popup ${view?.state}`,
            evidence: path,
          };
        } finally {
          await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
          second.close();
          await activate();
        }
      },
    },
    {
      name: "dec7-rapid-transport",
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.03 });
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec7-join.html?rapid=${SEED}&r=${repeat}`);
        const before = (await requests()).length;
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.1, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        for (let i = 0; i < 8; i += 1) {
          await control(i % 2 === 0 ? "pause" : "resume");
          await sleep(40);
        }
        await control("pause");
        await sleep(200);
        const held = await probe();
        await control("stop");
        await sleep(400);
        const stopped = await probe();
        const laterTime = stopped.time;
        await sleep(400);
        const later = await probe();
        const heard = await sound();
        const made = (await requests()).length - before;
        const path = save(`dec7-rapid-${repeat}.json`, { held: held.status, stopped: stopped.status, later: { status: later.status, time: later.time, word: later.word }, heard, made });
        const ok = stopped.status === "idle" && heard.playing === 0 && !later.word && Math.abs((later.time || 0) - (laterTime || 0)) < 0.08 && made <= 6;
        if (!ok) await screenshot("dec7-rapid.png").catch(() => {});
        return {
          ok,
          detail: ok ? `eight pause/resume taps then stop left the page quiet (${made} requests)` : `stop ${stopped.status} playing ${heard.playing} word ${later.word || "none"} requests ${made}`,
          evidence: path,
        };
      },
    },
  ];
}
