/**
 * Playback, popup, highlight, settings, and performance scenarios for seed
 * 20261210. Product code is not involved: these only drive the packaged
 * extension. A scenario with `bug` set is an open bug, expected to reproduce
 * on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 48px; }
    p { margin: 0 0 12px; }
    iframe { display: block; width: 640px; margin: 12px auto; border: 0; background: #fafafa; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const frameShell = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    article { padding: 8px 16px 24px; }
    p { margin: 0 0 12px; }
  </style></head><body>${body}</body></html>`;

const line = (token, index) =>
  `${token} the framed keeper writes line ${index} about the sluice, the wheel, the brake, and the elm peg driven home before the pond fills.`;

const longFrame = Array.from({ length: 24 }, (_, index) => {
  const token = index === 0 ? "NEARTOKEN" : index === 3 ? "MIDTOKEN" : index === 20 ? "FARTOKEN" : `P${index}TOKEN`;
  return `<p id="p${index}">${line(token, index)}</p>`;
}).join("");

export const dec10Pages = new Map();

dec10Pages.set(
  "dec10-frame-long.html",
  frameShell("Framed ledger", `<article><h1>Framed ledger</h1>${longFrame}</article>`),
);

dec10Pages.set(
  "dec10-iframe-long.html",
  shell(
    "Outer caption",
    `<p id="caption">CAPTIONTOKEN the outside line only names the frame.</p>
     <iframe id="frame" src="/dec10-frame-long.html" style="height:160px"></iframe>`,
  ),
);

dec10Pages.set(
  "dec10-frame-click.html",
  frameShell(
    "Framed click",
    `<article>
      <p id="in1">INONE the framed first sentence stays at the top of the frame.</p>
      <p id="in2">INTWO the framed second sentence is the click that should move the read.</p>
    </article>`,
  ),
);

dec10Pages.set(
  "dec10-iframe-first.html",
  shell(
    "Frame first",
    `<iframe id="frame" src="/dec10-frame-click.html" style="height:220px"></iframe>
     <p id="caption">CAPTIONTOKEN the caption sits under the frame.</p>`,
  ),
);

dec10Pages.set(
  "dec10-iframe-click.html",
  shell(
    "Click the frame",
    `<article>
      <p id="out1">OUTONE the outer caption starts the read before the frame.</p>
      <p id="out2">OUTTWO the outer second sentence is a click target on this page.</p>
    </article>
    <iframe id="frame" src="/dec10-frame-click.html" style="height:220px"></iframe>`,
  ),
);

dec10Pages.set(
  "dec10-frame-follow.html",
  frameShell(
    "Framed follow",
    `<article>
      <p id="near">NEARTOKEN ${"the sluice stays shut while the keeper walks the length of the dam and counts every peg. ".repeat(8)}</p>
      <p id="mid">MIDTOKEN the framed line below the frame window should scroll into view while it is spoken aloud.</p>
    </article>`,
  ),
);

dec10Pages.set(
  "dec10-iframe-follow.html",
  shell(
    "Follow the frame",
    `<p>CAPTIONTOKEN the outside line only names the frame.</p>
     <iframe id="frame" src="/dec10-frame-follow.html" style="height:140px"></iframe>`,
  ),
);

dec10Pages.set(
  "dec10-rtl.html",
  shell(
    "طاحونة",
    `<article dir="rtl" lang="ar">
      <h1>طاحونة المد</h1>
      <p id="one">تعمل الطاحونة على المد مرتين في اليوم ويحافظ الحارس على العجلة الخشبية.</p>
      <p id="two">لا شيء في الإطار ملصوق وكل وصلة مثبتة بوتد يمكن إخراجه بمطرقة وصبر.</p>
    </article>`,
  ),
);

dec10Pages.set(
  "dec10-shadow.html",
  shell(
    "Shadow read",
    `<article id="host"></article>
     <script>
       const root = document.getElementById("host").attachShadow({ mode: "open" });
       root.innerHTML = "<h1>Shadow mill</h1><p id='one'>SHADOWONE the shadow sentence starts the read inside the root.</p><p id='two'>SHADOWTWO the second shadow sentence is where a click should land.</p>";
     </script>`,
  ),
);

dec10Pages.set(
  "dec10-sentences.html",
  shell(
    "Many sentences",
    `<article id="story">${Array.from({ length: 8 }, (_, index) => `<p id="s${index}">SENT${index} the keeper checks the ${["sluice", "wheel", "brake", "peg", "ledger", "pond", "bucket", "gudgeon"][index]} before the tide turns again.</p>`).join("")}</article>`,
  ),
);

export function dec10Scenarios(ctx) {
  const {
    SEED,
    KEY,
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
    evaluate,
    article,
    ui,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    mulberry32,
  } = ctx;

  async function spokenText() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function waitFrame(name, token) {
    const ready = await evaluate(`new Promise((resolve) => {
      const frame = document.getElementById("frame");
      const has = () => (frame?.contentDocument?.body?.innerText || "").includes(${JSON.stringify(token)});
      if (has()) return resolve(true);
      const done = () => resolve(has());
      frame?.addEventListener("load", done, { once: true });
      setTimeout(done, 4000);
    })`);
    if (!ready) throw new Error(`${name} frame never showed ${token}`);
  }

  async function play(name, repeat, settings = {}, token = "") {
    await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true, ...settings });
    await navigate(`${name}?seed=${SEED}&r=${repeat}`);
    if (token) await waitFrame(name, token);
    await control("start", { scope: "page", from: "start" });
    const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
    return playing;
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
    const started = Date.now();
    let state = "";
    for (let i = 0; i < 20 && (!state || state === "pending"); i += 1) {
      state = await popup.evaluate(`document.getElementById("status")?.dataset.state || ""`);
      if (state && state !== "pending") break;
      await sleep(100);
    }
    return {
      paint: Date.now() - started,
      popup,
      async close() {
        await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
        popup.close();
      },
    };
  }

  return [
    {
      name: "dec10-iframe-tail",
      async run(repeat) {
        await applySettings({ chunkChars: 8000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`dec10-iframe-long.html?seed=${SEED}&r=${repeat}`);
        await waitFrame("dec10-iframe-long", "FARTOKEN");
        const layout = await evaluate(`(() => {
          const frame = document.getElementById("frame");
          const docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
          const rows = [...frame.contentDocument.querySelectorAll("p")].map((paragraph) => {
            const rect = paragraph.getBoundingClientRect();
            return {
              id: paragraph.id,
              token: (paragraph.textContent || "").split(" ")[0],
              top: Math.round(rect.top),
              height: Math.round(rect.height),
            };
          });
          const frameHeight = frame.clientHeight;
          const far = rows.find((row) => row.token === "FARTOKEN");
          const near = rows.find((row) => row.token === "NEARTOKEN");
          const scrollHeight = frame.contentDocument.documentElement.scrollHeight;
          return {
            docHeight,
            frameHeight,
            scrollHeight,
            near,
            far,
            farReachable: Boolean(far) && far.top + far.height <= scrollHeight + 2,
            farPastOuter: Boolean(far) && far.top > docHeight + 8,
            farBelowFrame: Boolean(far) && far.top > frameHeight + 8,
          };
        })()`);
        const playing = await control("start", { scope: "page", from: "start" });
        const started = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const extracted = await evaluate(`globalThis.__readAloud.extract.extract("page")?.text || ""`);
        const text = await spokenText();
        const nearRead = extracted.includes("NEARTOKEN") && extracted.includes("CAPTIONTOKEN");
        const farRead = extracted.includes("FARTOKEN");
        const setup = layout.farReachable && layout.farPastOuter && layout.farBelowFrame && layout.near && layout.near.top < layout.frameHeight;
        const read = setup && started.status === "playing" && nearRead && farRead;
        const path = save(`dec10-iframe-tail-${repeat}.json`, {
          seed: SEED,
          layout,
          status: started.status,
          error: started.error,
          start: playing?.state?.status || null,
          nearRead,
          farRead,
          spokenHasFar: text.includes("FARTOKEN"),
          spokenHasNear: text.includes("NEARTOKEN"),
          extracted: extracted.slice(0, 400),
          extractedTail: extracted.slice(-240),
        });
        if (repeat === 1) await screenshot("dec10-iframe-tail.png").catch(() => {});
        return {
          ok: read,
          detail: read
            ? `read NEARTOKEN and FARTOKEN, which sits at ${layout.far.top}px in a ${layout.frameHeight}px frame on a ${layout.docHeight}px page`
            : `setup ${setup} status ${started.status} near ${nearRead} far ${farRead} layout ${JSON.stringify(layout)}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-iframe-highlight",
      async run(repeat) {
        await setTiming({ charSeconds: 0.04 });
        const playing = await play("dec10-iframe-first.html", repeat, { chunkChars: 4000 }, "INTWO");
        const samples = [];
        for (let i = 0; i < 8; i += 1) {
          samples.push(await evaluate(`(() => {
            const frame = document.getElementById("frame");
            const parent = CSS.highlights?.get?.("read-aloud-word");
            let parentWord = "";
            if (parent) for (const range of parent) parentWord = range.toString();
            const inner = frame.contentDocument?.defaultView?.CSS?.highlights?.get?.("read-aloud-word");
            let frameWord = "";
            if (inner) for (const range of inner) frameWord = range.toString();
            return { parentWord, frameWord };
          })()`));
          await sleep(180);
        }
        const text = await spokenText();
        const framed = samples.map((sample) => sample.frameWord).filter(Boolean);
        const lit = playing.status === "playing" && framed.length >= 2 && framed.every((word) => text.includes(word) || word.length < 2);
        const path = save(`dec10-iframe-highlight-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          samples,
          spokeFrame: text.includes("INONE"),
          lit,
        });
        if (repeat === 1) await screenshot("dec10-iframe-highlight.png").catch(() => {});
        return {
          ok: lit && text.includes("INONE"),
          detail: lit
            ? `frame highlight walked ${[...new Set(framed)].join(" | ")}`
            : `status ${playing.status} frame words ${framed.join(" | ") || "none"} parent ${samples.map((sample) => sample.parentWord).filter(Boolean).join(" | ") || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-iframe-click",
      async run(repeat) {
        await setTiming({ charSeconds: 0.05 });
        const playing = await play("dec10-iframe-click.html", repeat, { chunkChars: 4000, clickToJump: true }, "INTWO");
        if (playing.status !== "playing") {
          const path = save(`dec10-iframe-click-${repeat}.json`, { seed: SEED, status: playing.status, error: playing.error });
          return { ok: false, detail: `did not start ${playing.status} ${playing.error || ""}`, evidence: path };
        }
        const point = await evaluate(`(() => {
          const frame = document.getElementById("frame");
          const host = frame.getBoundingClientRect();
          const target = frame.contentDocument.getElementById("in2");
          const rect = target.getBoundingClientRect();
          const localX = Math.round(rect.left + 24);
          const localY = Math.round(rect.top + rect.height / 2);
          const hit = frame.contentDocument.elementFromPoint(localX, localY);
          return {
            x: Math.round(host.left + rect.left + 24),
            y: Math.round(host.top + rect.top + rect.height / 2),
            localX,
            localY,
            hit: hit ? (hit.textContent || "").slice(0, 40) : "",
            shown: rect.height > 2 && rect.top >= 0 && rect.bottom <= frame.clientHeight + 1,
          };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
        await sleep(200);
        const cursor = await evaluate(`(() => {
          const frame = document.getElementById("frame");
          const hit = frame.contentDocument.elementFromPoint(${point.localX}, ${point.localY});
          return {
            cursor: hit ? getComputedStyle(hit).cursor : "",
            tag: hit?.tagName || "",
            marked: frame.contentDocument.querySelectorAll("[data-read-aloud-jump]").length,
            parentMarked: document.querySelectorAll("[data-read-aloud-jump]").length,
          };
        })()`);
        const before = await probe();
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
        await sleep(700);
        const after = await probe();
        // The spoken word now lives in the frame's own highlight registry.
        // The page's registry no longer has it, which is why `probe` is empty.
        const framed = await evaluate(`(() => {
          const view = document.getElementById("frame")?.contentDocument?.defaultView;
          const wordHL = view?.CSS?.highlights?.get?.("read-aloud-word");
          const sentenceHL = view?.CSS?.highlights?.get?.("read-aloud-sentence");
          let word = "";
          let sentence = "";
          if (wordHL) for (const range of wordHL) word = range.toString();
          if (sentenceHL) for (const range of sentenceHL) sentence = range.toString();
          return { word, sentence };
        })()`);
        const spoken = `${framed.word || ""} ${framed.sentence || ""}`.trim() || after.word || "";
        const wordMoved = /INTWO/.test(spoken);
        const path = save(`dec10-iframe-click-${repeat}.json`, {
          seed: SEED,
          point,
          cursor,
          before: { status: before.status, word: before.word, chunk: before.chunkIndex },
          after: { status: after.status, word: after.word, framed, chunk: after.chunkIndex },
          wordMoved,
        });
        if (repeat === 1) await screenshot("dec10-iframe-click.png").catch(() => {});
        const jumped =
          point.shown &&
          point.hit.includes("INTWO") &&
          cursor.cursor === "pointer" &&
          wordMoved &&
          after.status === "playing" &&
          before.status === "playing";
        return {
          ok: jumped,
          detail: jumped
            ? `hand cursor and the click moved the read to "${spoken}"`
            : `shown ${point.shown} hit ${point.hit} cursor ${cursor.cursor} marked ${cursor.marked} before "${before.word}" after "${spoken}"`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-iframe-follow",
      async run(repeat) {
        await setTiming({ charSeconds: 0.012 });
        await applySettings({ chunkChars: 4000, rate: 2, autoScroll: true, clickToJump: true });
        await navigate(`dec10-iframe-follow.html?seed=${SEED}&r=${repeat}`);
        await waitFrame("dec10-iframe-follow", "MIDTOKEN");
        const before = await evaluate(`(() => {
          const frame = document.getElementById("frame");
          const mid = frame.contentDocument.getElementById("mid");
          const rect = mid.getBoundingClientRect();
          const docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
          return {
            frameHeight: frame.clientHeight,
            top: Math.round(rect.top),
            docHeight,
            scrollTop: frame.contentDocument.scrollingElement.scrollTop,
            extracted: (globalThis.__readAloud.extract.extract("page")?.text || "").includes("MIDTOKEN"),
          };
        })()`);
        await control("start", { scope: "page", from: "start" });
        const started = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        let seen = null;
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          const sample = await evaluate(`(() => {
            const frame = document.getElementById("frame");
            const view = frame.contentDocument.defaultView;
            const highlight = view?.CSS?.highlights?.get?.("read-aloud-word");
            let word = "";
            let range = null;
            if (highlight) for (const item of highlight) { word = item.toString(); range = item; break; }
            const mid = frame.contentDocument.getElementById("mid");
            const rect = mid.getBoundingClientRect();
            const box = range?.getBoundingClientRect?.();
            const onMid = Boolean(range && mid.contains(range.startContainer));
            return {
              word,
              onMid,
              midTop: Math.round(rect.top),
              midBottom: Math.round(rect.bottom),
              frameHeight: frame.clientHeight,
              scrollTop: frame.contentDocument.scrollingElement.scrollTop,
              wordTop: box ? Math.round(box.top) : null,
            };
          })()`);
          if (sample.onMid) {
            seen = sample;
            break;
          }
          await sleep(150);
        }
        const visible = Boolean(
          seen &&
            seen.midTop >= -8 &&
            seen.midBottom <= seen.frameHeight + 8,
        );
        const path = save(`dec10-iframe-follow-${repeat}.json`, { seed: SEED, before, started: started.status, seen, visible });
        if (repeat === 1) await screenshot("dec10-iframe-follow.png").catch(() => {});
        const setup = before.extracted && before.top > before.frameHeight + 12 && before.top < before.docHeight;
        const followed = setup && started.status === "playing" && visible;
        return {
          ok: followed,
          detail: followed
            ? `frame scrolled to ${seen.scrollTop} so "${seen.word}" sat at ${seen.midTop}px in the ${seen.frameHeight}px window`
            : `setup ${setup} status ${started.status} visible ${visible} before ${JSON.stringify(before)} seen ${JSON.stringify(seen)}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-outer-click-still-jumps",
      async run(repeat) {
        await setTiming({ charSeconds: 0.05 });
        const playing = await play("dec10-iframe-click.html", repeat, { chunkChars: 4000, clickToJump: true }, "INTWO");
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const point = await evaluate(`(() => {
          const rect = document.getElementById("out2").getBoundingClientRect();
          return { x: Math.round(rect.left + 28), y: Math.round(rect.top + rect.height / 2), h: Math.round(rect.height) };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
        await sleep(160);
        const cursor = await evaluate(`getComputedStyle(document.elementFromPoint(${point.x}, ${point.y})).cursor`);
        await article.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
        await article.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
        const landed = await until((sample) => /OUTTWO|outer second|click target/i.test(sample.word || ""), 5000);
        const path = save(`dec10-outer-click-${repeat}.json`, { seed: SEED, point, cursor, word: landed.word, status: landed.status });
        const ok = point.h > 8 && cursor === "pointer" && landed.status === "playing" && /OUTTWO|outer second|click target/i.test(landed.word || "");
        return {
          ok,
          detail: ok ? `outer click landed on "${landed.word}"` : `cursor ${cursor} word ${landed.word} status ${landed.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-speed-highlight-pitch",
      async run(repeat) {
        await setTiming({ charSeconds: 0.03 });
        const playing = await play("dec10-sentences.html", repeat, { chunkChars: 500, rate: 1 });
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await control("setRate", { rate: 2.5 });
        const samples = [];
        for (let i = 0; i < 6; i += 1) {
          await sleep(200);
          const sample = await probe();
          samples.push({
            status: sample.status,
            word: sample.word || "",
            rate: sample.rate,
            stretched: sample.playback?.stretchedRate ?? null,
            pitch: sample.playback?.pitchPreserving ?? null,
            audioRate: sample.playback?.rate ?? null,
            rates: sample.rates || [],
            time: sample.time,
          });
        }
        const text = await spokenText();
        const speeds = (await requests()).map((entry) => entry.speed);
        const words = samples.map((sample) => sample.word).filter(Boolean);
        const pitched = samples.every((sample) => sample.pitch === true && (sample.rates || []).every((rate) => rate === 1));
        const sped = samples.some((sample) => sample.rate === 2.5 && sample.stretched === 2.5);
        const agreed = words.length >= 3 && words.every((word) => text.includes(word));
        const path = save(`dec10-speed-highlight-${repeat}.json`, { seed: SEED, samples, speeds, agreed });
        const ok = pitched && sped && agreed && speeds.every((speed) => speed == null || speed === 1);
        return {
          ok,
          detail: ok
            ? `2.5× kept pitch and walked ${[...new Set(words)].slice(0, 6).join(" | ")}`
            : `pitched ${pitched} sped ${sped} agreed ${agreed} speeds ${speeds.join(",")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-stop-during-stretch",
      async run(repeat) {
        await setTiming({ charSeconds: 0.04, base: 400 });
        await applySettings({ chunkChars: 2500, rate: 1, autoScroll: false });
        await navigate(`dec10-sentences.html?stretch=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.05, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await control("setRate", { rate: 3 });
        await control("stop");
        await sleep(900);
        const stopped = await probe();
        const later = await probe();
        const made = (await requests()).length;
        await sleep(600);
        const grew = (await requests()).length - made;
        const silent = stopped.status === "idle" && !stopped.word && stopped.paused !== false && later.time <= stopped.time + 0.05 && grew === 0;
        const path = save(`dec10-stop-stretch-${repeat}.json`, {
          seed: SEED,
          stopped: { status: stopped.status, word: stopped.word, time: stopped.time, paused: stopped.paused, rates: stopped.rates },
          laterTime: later.time,
          grew,
        });
        const ok = silent && (stopped.rates || []).every((rate) => rate === 1);
        return {
          ok,
          detail: ok ? `stop during a 3× stretch left the page idle at ${stopped.time.toFixed(2)}s` : `status ${stopped.status} word ${stopped.word} paused ${stopped.paused} grew ${grew}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-popup-reopen",
      async run(repeat) {
        await setTiming({ charSeconds: 0.04 });
        const playing = await play("article.html", repeat, { chunkChars: 4000, rate: 1.5 });
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const first = await openPopup();
        const paint = first.paint;
        const opened = await first.popup.evaluate(`({
          state: document.getElementById("status")?.dataset.state || "",
          rate: document.getElementById("rate-value")?.textContent || "",
          title: document.getElementById("page-title")?.textContent || "",
          stop: document.getElementById("stop")?.disabled ?? null,
        })`);
        await first.close();
        await ui.evaluate(`chrome.storage.local.set({ rate: 2 })`);
        await control("setRate", { rate: 2 });
        await sleep(400);
        const second = await openPopup();
        try {
          // The cached paint says "playing" before the live speed arrives, and
          // that first paint still shows the markup's 1.0×. The live rate is
          // what this checks, so wait until it lands or the wait runs out.
          const again = await second.popup.evaluate(`new Promise((resolve) => {
            const deadline = performance.now() + 1500;
            const sample = () => ({
              state: document.getElementById("status")?.dataset.state || "",
              rate: document.getElementById("rate-value")?.textContent || "",
              toggle: document.getElementById("toggle-label")?.textContent || "",
            });
            const tick = () => {
              const value = sample();
              if (value.state === "playing" && value.rate.startsWith("2")) return resolve(value);
              if (performance.now() >= deadline) return resolve(value);
              setTimeout(tick, 40);
            };
            tick();
          })`);
          const reader = await probe();
          const path = save(`dec10-popup-reopen-${repeat}.json`, { seed: SEED, opened, paint, again, reader: { status: reader.status, rate: reader.rate, word: reader.word } });
          if (repeat === 1) await screenshot("dec10-popup-reopen.png").catch(() => {});
          const agrees = opened.state === "playing" && again.state === reader.status && again.rate.startsWith("2") && reader.rate === 2 && paint < 2000;
          return {
            ok: agrees,
            detail: agrees
              ? `popup reopened on ${again.state} at ${again.rate} in ${paint}ms`
              : `opened ${opened.state} ${opened.rate} again ${again.state} ${again.rate} reader ${reader.status} ${reader.rate} paint ${paint}ms`,
            evidence: path,
          };
        } finally {
          await second.close();
        }
      },
    },
    {
      name: "dec10-voice-mid-play",
      async run(repeat) {
        await setTiming({ charSeconds: 0.03 });
        const playing = await play("dec10-sentences.html", repeat, { chunkChars: 180, voiceId: "eve", rate: 1.5 });
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await ui.evaluate(`chrome.storage.local.set({ voiceId: "ara" })`);
        await control("settingsChanged");
        await sleep(500);
        const mid = await probe();
        const asked = await requests();
        const voices = [...new Set(asked.map((entry) => entry.voiceId))];
        const speeds = asked.map((entry) => entry.speed);
        const settled = await until(
          (sample) => sample.status === "playing" && sample.chunkIndex >= 1,
          10000,
        );
        const after = await requests();
        const path = save(`dec10-voice-mid-${repeat}.json`, {
          seed: SEED,
          mid: { status: mid.status, voiceId: mid.voiceId, chunk: mid.chunkIndex, pitch: mid.playback?.pitchPreserving, rates: mid.rates },
          settled: { status: settled.status, chunk: settled.chunkIndex, error: settled.error },
          voices,
          laterVoices: [...new Set(after.map((entry) => entry.voiceId))],
          speeds,
        });
        const ok =
          mid.status === "playing" &&
          mid.playback?.pitchPreserving === true &&
          (mid.rates || []).every((rate) => rate === 1) &&
          speeds.every((speed) => speed == null || speed === 1) &&
          settled.status === "playing" &&
          after.some((entry) => entry.voiceId === "ara");
        return {
          ok,
          detail: ok
            ? `kept playing and the later part asked for ${after.map((entry) => entry.voiceId).join(",")}`
            : `mid ${mid.status} settled ${settled.status} ${settled.error || ""} voices ${after.map((entry) => entry.voiceId).join(",")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-random-actions",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02, base: 0 });
        const random = mulberry32(SEED + repeat * 97);
        await applySettings({ chunkChars: 320, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`dec10-sentences.html?rand=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const started = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        if (started.status !== "playing") return { ok: false, detail: `did not start ${started.status}` };
        const actions = ["pause", "resume", "next", "prev", "rate", "stop", "start"];
        const log = [];
        for (let step = 0; step < 14; step += 1) {
          const action = actions[Math.floor(random() * actions.length)];
          if (action === "pause") await control("pause");
          else if (action === "resume") await control("resume");
          else if (action === "next") await control("skipSentence", { delta: 1 });
          else if (action === "prev") await control("skipSentence", { delta: -1 });
          else if (action === "rate") await control("setRate", { rate: [0.5, 1, 1.5, 2, 3][Math.floor(random() * 5)] });
          else if (action === "stop") await control("stop");
          else await control("start", { scope: "page", from: "start" });
          await sleep(120);
          const sample = await probe();
          log.push({
            action,
            status: sample.status,
            word: sample.word || "",
            rate: sample.rate,
            pitch: sample.playback?.pitchPreserving ?? null,
            rates: sample.rates || [],
            paused: sample.paused,
            time: sample.time,
          });
        }
        await control("stop");
        await sleep(400);
        const stopped = await probe();
        const made = (await requests()).length;
        await sleep(500);
        const extra = (await requests()).length - made;
        const speeds = (await requests()).map((entry) => entry.speed);
        const known = new Set(["idle", "loading", "playing", "paused", "error"]);
        const problems = [];
        for (const row of log) {
          if (!known.has(row.status)) problems.push(`unknown status ${row.status} after ${row.action}`);
          if (row.pitch === false) problems.push(`pitch moved after ${row.action}`);
          if ((row.rates || []).some((rate) => rate !== 1)) problems.push(`playbackRate ${row.rates.join(",")} after ${row.action}`);
        }
        if (stopped.status !== "idle") problems.push(`stop ended ${stopped.status}`);
        if (stopped.word) problems.push(`highlight left "${stopped.word}"`);
        if (stopped.paused === false) problems.push("audio still playing after stop");
        if (extra > 0) problems.push(`${extra} requests after stop`);
        if (made > 24) problems.push(`${made} requests for eight sentences`);
        if (speeds.some((speed) => speed != null && speed !== 1)) problems.push(`request speed ${speeds.join(",")}`);
        const path = save(`dec10-random-${repeat}.json`, { seed: SEED, log, made, extra, problems });
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.join("; ") : `${log.length} random actions, ${made} requests, idle after stop`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-malformed-and-missing-key",
      async run(repeat) {
        await applySettings({ chunkChars: 2000, rate: 1 });
        await setFault("not-json", 5);
        await navigate(`article.html?bad=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const failed = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        const leaked = `${failed.error || ""} ${failed.notice || ""}`.includes(KEY);
        await control("stop");
        await sleep(300);
        const stopped = await probe();
        await setFault("", 0);
        await ui.evaluate(`chrome.storage.local.set({ apiKey: "" })`);
        await navigate(`article.html?nokey=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const missing = await until((sample) => sample.status === "error" || sample.status === "idle", 8000);
        const pageText = await evaluate(`document.body.innerText.slice(0, 500)`);
        const path = save(`dec10-faults-${repeat}.json`, {
          seed: SEED,
          failed: { status: failed.status, error: failed.error },
          stopped: { status: stopped.status, word: stopped.word, error: stopped.error },
          missing: { status: missing.status, error: missing.error, notice: missing.notice },
          pageHasKey: pageText.includes(KEY),
        });
        const ok =
          failed.status === "error" &&
          !leaked &&
          stopped.status === "idle" &&
          !stopped.word &&
          !stopped.error &&
          missing.status === "error" &&
          !`${missing.error || ""}`.includes(KEY) &&
          !pageText.includes(KEY);
        return {
          ok,
          detail: ok
            ? "a bad response and a missing key both stopped cleanly"
            : `bad ${failed.status} stop ${stopped.status}/${stopped.error || ""} missing ${missing.status} ${missing.error || ""}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-huge-request-bound",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ chunkChars: 600, rate: 1, autoScroll: false });
        await navigate(`huge.html?bound=${SEED}&r=${repeat}`);
        const before = (await requests()).length;
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing", 12000);
        await sleep(1500);
        const made = (await requests()).length - before;
        const sample = await probe();
        const audios = await evaluate(`globalThis.__audios?.length || 0`);
        await control("setRate", { rate: 2 });
        await control("setRate", { rate: 0.5 });
        await control("setRate", { rate: 3 });
        await sleep(400);
        const afterAudio = await evaluate(`globalThis.__audios?.length || 0`);
        const pitched = await probe();
        const path = save(`dec10-huge-bound-${repeat}.json`, {
          seed: SEED,
          made,
          status: sample.status,
          chunk: sample.chunkIndex,
          count: sample.chunkCount,
          audios,
          afterAudio,
          pitch: pitched.playback?.pitchPreserving,
          rates: pitched.rates,
        });
        const ok =
          playing.status === "playing" &&
          made <= 4 &&
          made >= 1 &&
          afterAudio <= audios + 1 &&
          afterAudio <= 3 &&
          pitched.playback?.pitchPreserving === true &&
          (pitched.rates || []).every((rate) => rate === 1);
        return {
          ok,
          detail: ok
            ? `huge page asked for ${made} parts and kept ${afterAudio} audio elements`
            : `status ${playing.status} requests ${made} audios ${audios}->${afterAudio} pitch ${pitched.playback?.pitchPreserving}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-rtl-and-shadow",
      async run(repeat) {
        await setTiming({ charSeconds: 0.03 });
        const rtl = await play("dec10-rtl.html", repeat, { chunkChars: 4000, rate: 1 });
        const rtlWords = [];
        for (let i = 0; i < 5; i += 1) {
          const sample = await probe();
          if (sample.word && rtlWords.at(-1) !== sample.word) rtlWords.push(sample.word);
          await sleep(180);
        }
        const rtlText = await spokenText();
        await control("stop");
        const shadow = await play("dec10-shadow.html", repeat, { chunkChars: 4000, rate: 1, clickToJump: true });
        const shadowSample = await until((sample) => sample.status === "playing" && sample.word, 8000);
        const where = await evaluate(`(() => {
          const highlight = CSS.highlights?.get?.("read-aloud-word");
          let word = "";
          let inShadow = false;
          if (highlight) {
            for (const range of highlight) {
              word = range.toString();
              inShadow = range.startContainer.getRootNode() instanceof ShadowRoot;
              break;
            }
          }
          const root = document.getElementById("host").shadowRoot;
          const second = root.getElementById("two");
          const rect = second.getBoundingClientRect();
          return { word, inShadow, x: Math.round(rect.left + 16), y: Math.round(rect.top + rect.height / 2), h: Math.round(rect.height) };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: where.x, y: where.y, buttons: 0 });
        await sleep(160);
        const cursor = await evaluate(`(() => {
          const hit = document.elementFromPoint(${where.x}, ${where.y});
          const inner = hit?.shadowRoot ? null : document.getElementById("host").shadowRoot.elementFromPoint(${where.x}, ${where.y});
          const node = inner || hit;
          return { cursor: node ? getComputedStyle(node).cursor : "", text: (node?.textContent || "").slice(0, 24) };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mousePressed", x: where.x, y: where.y, button: "left", buttons: 1, clickCount: 1 });
        await article.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: where.x, y: where.y, button: "left", buttons: 0, clickCount: 1 });
        const landed = await until((sample) => /SHADOWTWO|second shadow|click/.test(sample.word || ""), 4000);
        const rtlOk = rtl.status === "playing" && rtlText.includes("الطاحونة") && rtlWords.length >= 1 && rtlWords.every((word) => rtlText.includes(word));
        const shadowOk =
          shadow.status === "playing" &&
          where.inShadow &&
          cursor.cursor === "pointer" &&
          landed.status === "playing" &&
          /SHADOWTWO|second shadow|click/.test(landed.word || "");
        const path = save(`dec10-rtl-shadow-${repeat}.json`, {
          seed: SEED,
          rtl: { status: rtl.status, words: rtlWords },
          shadow: { status: shadowSample.status, word: shadowSample.word, where, cursor, landed: landed.word },
        });
        if (repeat === 1) await screenshot("dec10-shadow-click.png").catch(() => {});
        return {
          ok: rtlOk && shadowOk,
          detail: rtlOk && shadowOk
            ? `Arabic highlight moved and the shadow click landed on "${landed.word}"`
            : `rtl ${rtlOk} (${rtlWords.join("|")}) shadow ${shadowOk} cursor ${cursor.cursor} landed ${landed.word}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec10-pause-hides-cursor",
      async run(repeat) {
        const playing = await play("article.html", repeat, { chunkChars: 4000, clickToJump: true });
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const point = await evaluate(`(() => {
          const rect = document.querySelector("article p").getBoundingClientRect();
          return { x: Math.round(rect.left + 30), y: Math.round(rect.top + 8) };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
        await sleep(160);
        const whilePlaying = await evaluate(`getComputedStyle(document.elementFromPoint(${point.x}, ${point.y})).cursor`);
        await control("pause");
        await sleep(200);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x + 4, y: point.y, buttons: 0 });
        await sleep(160);
        const whilePaused = await evaluate(`({
          cursor: getComputedStyle(document.elementFromPoint(${point.x}, ${point.y})).cursor,
          marked: document.querySelectorAll("[data-read-aloud-jump]").length,
          status: globalThis.__readAloud.reader.snapshot().status,
        })`);
        const path = save(`dec10-pause-cursor-${repeat}.json`, { seed: SEED, whilePlaying, whilePaused });
        const ok = whilePlaying === "pointer" && whilePaused.cursor !== "pointer" && whilePaused.marked === 0 && whilePaused.status === "paused";
        return {
          ok,
          detail: ok ? "pointer while playing, page cursor while paused" : `playing ${whilePlaying} paused ${whilePaused.cursor} marked ${whilePaused.marked} ${whilePaused.status}`,
          evidence: path,
        };
      },
    },
  ];
}
