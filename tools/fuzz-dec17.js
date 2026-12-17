/**
 * Adversarial scenarios for seed 20261217.
 * Product code is not involved: these only drive the packaged extension.
 *
 * The night looks at runs that stay in the line but are not spoken, and at the
 * sentence the system media controls show under the page title. A faded break
 * is still a line, and text that occupies its box but paints nothing is a hole.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 18px; }
    .sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = (from, count) => Array.from({ length: count }, (_, n) => pad(from + n)).join("\n");

const longSentence = `The launch 🚀🚀🚀 kept the wheel turning while ${"the keeper wrote another line about grease and pegs ".repeat(8)}before the pond filled.`;

export const dec17Pages = new Map();

dec17Pages.set(
  "dec17-break.html",
  shell(
    "Hidden breaks",
    `<article id="story">
      <p id="hide">LINEONE<br style="visibility:hidden">LINETWO stays on the next line.</p>
      <p id="fade">FADEONE<br style="opacity:0">FADETWO stays on the next line.</p>
      <p id="filt">FILTERONE<br style="filter:opacity(0)">FILTERTWO stays on the next line.</p>
      <p id="span">SPANONE<span style="opacity:0"><br></span>SPANTWO stays on the next line.</p>
      <p id="vis">VISONE<span style="visibility:hidden"><br></span>VISTWO stays on the next line.</p>
      <p id="space">SPACEONE <br style="visibility:hidden"> SPACETWO stays on the next line.</p>
      <div id="host"><span slot="a">SHONE</span><br slot="b"><span slot="c">SHTWO stays.</span></div>
      <p>AFTERBREAK the keeper walks back to the sluice.</p>
      ${pads(0, 4)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML =
        '<p><slot name="a"></slot><span style="opacity:0"><slot name="b"></slot></span><slot name="c"></slot></p>';
    </script>`,
  ),
);

dec17Pages.set(
  "dec17-clear.html",
  shell(
    "Unpainted gaps",
    `<article id="story">
      <p id="clear"><span>CLEARLEFT</span><span id="clear-mid" style="color:transparent"> CLEARSECRET hidden </span><span>CLEARRIGHT</span> end.</p>
      <p id="alpha"><span>ALPHALEFT</span><span style="color:rgba(0,0,0,0)"> ALPHASECRET hidden </span><span>ALPHARIGHT</span> end.</p>
      <p id="ink" style="background:#fff"><span>INKLEFT</span><span style="color:#fff"> INKSECRET hidden </span><span>INKRIGHT</span> end.</p>
      <p id="fill"><span>FILLLEFT</span><span style="color:#111;-webkit-text-fill-color:transparent"> FILLSECRET hidden </span><span>FILLRIGHT</span> end.</p>
      <p>AFTERCLEAR the keeper closes the ledger.</p>
      ${pads(0, 4)}
    </article>`,
  ),
);

dec17Pages.set(
  "dec17-media.html",
  shell(
    "Media mill",
    `<article id="story">
      <p id="long">${longSentence}</p>
      <p id="first">The wheel turns on the morning tide and the pond fills through the sluice before noon.</p>
      <p id="rtl" dir="rtl" lang="ar">تعمل الطاحونة على المد مرتين في اليوم ويحافظ الحارس على العجلة الخشبية قبل أن يجف الخشب.</p>
      <p id="emoji">The launch was great 🚀🚀🚀 and then the crew walked back across the dam.</p>
      <p id="fade">FADELEFT <span id="hid" style="opacity:0">FADESECRET hidden words</span> FADERIGHT stays apart on the page.</p>
      ${pads(0, 4)}
    </article>`,
  ),
);

dec17Pages.set(
  "dec17-nest.html",
  shell(
    "Nested holes",
    `<article id="story">
      <p id="nest">NESTLEFT<span style="opacity:0"><em> NESTSECRET hidden </em></span>NESTRIGHT end.</p>
      <p id="deep">DEEPLEFT<span style="opacity:0"><span><span> DEEPSECRET hidden </span></span></span>DEEPRIGHT end.</p>
      <p id="child">BEFORE <span style="visibility:hidden">HIDDENTOKEN <span style="visibility:visible">VISIBLETOKEN stays</span> HIDDENTOKEN</span> AFTER.</p>
      <p id="sr">Read <span class="sr">SRONLYGAP secret</span> this sentence continues.</p>
      <p>CAPTIONKEEP outside the frame.</p>
      <iframe src="/dec17-frame.html" style="width:760px;height:160px;border:0"></iframe>
      ${pads(0, 4)}
    </article>`,
  ),
);

dec17Pages.set(
  "dec17-frame.html",
  shell(
    "Inside",
    `<article><p><span>FRAMELEFT</span><span style="opacity:0"> FRAMESECRET hidden </span><span>FRAMERIGHT</span> inside the frame.</p></article>`,
  ),
);

export function dec17Scenarios(ctx) {
  const {
    KEY,
    SEED,
    applySettings,
    navigate,
    control,
    until,
    sleep,
    setTiming,
    setFault,
    releaseHold,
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

  function splitByBreak(text, left, right) {
    const at = text.indexOf(left);
    const next = at < 0 ? -1 : text.indexOf(right, at + left.length);
    if (at < 0 || next < 0 || text.includes(`${left}${right}`)) return false;
    return text.slice(at + left.length, next).includes("\n");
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
      sentence: document.getElementById("sentence")?.textContent || "",
      message: document.getElementById("message")?.textContent || "",
      paint: performance.getEntriesByType("paint").map((entry) => ({ name: entry.name, start: Math.round(entry.startTime) })),
    }))()`);
  }

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function rich() {
    return evaluate(`(() => {
      const wordMark = CSS.highlights?.get?.("read-aloud-word");
      const tintMark = CSS.highlights?.get?.("read-aloud-sentence");
      let word = "";
      let tint = "";
      if (wordMark) for (const range of wordMark) word += range.toString();
      if (tintMark) for (const range of tintMark) tint += range.toString();
      const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
      const built = globalThis.__readAloud?.extract?.extract?.("page");
      let builtTint = "";
      if (built && globalThis.__readAloud.align?.sentences) {
        const spans = globalThis.__readAloud.align.sentences(built.text);
        builtTint = spans.map((span) => (globalThis.__readAloud.extract.rangesFor(built, span.start, span.end) || []).map((range) => range.toString()).join("")).join("\\n");
      }
      return {
        word, tint, built: built ? built.text : "", builtTint,
        status: snap.status ?? null, sentence: snap.sentence ?? "", error: snap.error ?? "", live,
        rates: globalThis.__rates ? globalThis.__rates.slice() : [],
        playback: globalThis.__readAloud?.reader?.playback?.() ?? null,
      };
    })()`);
  }

  async function play(name, settings) {
    await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.03 });
    await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en", ...settings });
    await navigate(name);
  }

  async function lineTops() {
    return evaluate(`(() => {
      const rows = [];
      for (const p of document.querySelectorAll("article p, article div")) {
        const range = document.createRange();
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        const parts = [];
        let node;
        while ((node = walker.nextNode())) {
          if (!node.data.trim()) continue;
          range.selectNodeContents(node);
          const rect = range.getClientRects()[0];
          parts.push({ text: node.data.trim().slice(0, 24), top: rect ? Math.round(rect.top) : null, width: rect ? Math.round(rect.width) : 0 });
        }
        if (parts.length) rows.push(parts);
      }
      return rows;
    })()`);
  }

  function splitMark(text) {
    return /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text || "");
  }

  async function armMetadata() {
    await evaluate(`(() => {
      if (globalThis.__metaArmed) return true;
      const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator.mediaSession), "metadata");
      globalThis.__metaWrites = [];
      Object.defineProperty(navigator.mediaSession, "metadata", {
        configurable: true,
        get() { return desc.get.call(navigator.mediaSession); },
        set(value) {
          globalThis.__metaWrites.push({
            title: value ? value.title : null,
            artist: value ? value.artist : null,
            album: value ? value.album : null,
            empty: value == null,
          });
          desc.set.call(navigator.mediaSession, value);
        },
      });
      globalThis.__metaArmed = true;
      return true;
    })()`);
  }

  async function media() {
    return evaluate(`(() => {
      const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      const session = navigator.mediaSession;
      const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
      return {
        status: snap.status ?? null,
        sentence: String(snap.sentence || ""),
        error: snap.error ?? "",
        state: session.playbackState,
        title: session.metadata ? session.metadata.title : null,
        artist: session.metadata ? session.metadata.artist : null,
        album: session.metadata ? session.metadata.album : null,
        writes: (globalThis.__metaWrites || []).length,
        live,
        pitch: globalThis.__readAloud?.reader?.playback?.() ?? null,
        rates: globalThis.__rates ? globalThis.__rates.slice() : [],
      };
    })()`);
  }

  return [
    {
      name: "dec17-hidden-break",
      repeats: 2,
      async run(repeat) {
        await play("dec17-break.html");
        const lines = await lineTops();
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        const shot = await screenshot(`dec17-hidden-break-${repeat}.png`).catch(() => "");
        const glued = ["LINEONELINETWO", "FADEONEFADETWO", "FILTERONEFILTERTWO", "SPANONESPANTWO", "VISONEVISTWO", "SHONESHTWO"].filter((token) => text.includes(token));
        const pairs = [
          ["LINEONE", "LINETWO"],
          ["FADEONE", "FADETWO"],
          ["FILTERONE", "FILTERTWO"],
          ["SPANONE", "SPANTWO"],
          ["VISONE", "VISTWO"],
          ["SPACEONE", "SPACETWO"],
          ["SHONE", "SHTWO"],
        ];
        const apart = pairs.every(([left, right]) => splitByBreak(text, left, right));
        const path = save(`dec17-hidden-break-${repeat}.json`, {
          seed: SEED, lines, spoken: text.slice(0, 700), glued, apart, status: playing.status,
          stopped: { status: stopped.status, live: stopped.live }, shot,
        });
        const quiet = stopped.live === 0 && stopped.status !== "playing";
        const ok = playing.status === "playing" && !glued.length && apart && quiet && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "a hidden break stayed two lines"
            : `apart ${apart} glued ${glued.join(",") || "none"} status ${playing.status} quiet ${quiet}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec17-clear-gap",
      repeats: 2,
      async run(repeat) {
        await play("dec17-clear.html");
        const lines = await lineTops();
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(300);
        const text = await spoken();
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        const shot = await screenshot(`dec17-clear-gap-${repeat}.png`).catch(() => "");
        const glued = ["CLEARLEFTCLEARRIGHT", "ALPHALEFTALPHARIGHT", "INKLEFTINKRIGHT", "FILLLEFTFILLRIGHT"].filter((token) => text.includes(token));
        const leaked = ["CLEARSECRET", "ALPHASECRET", "INKSECRET", "FILLSECRET"].filter((token) => text.includes(token));
        const apart = [/CLEARLEFT\s+CLEARRIGHT/, /ALPHALEFT\s+ALPHARIGHT/, /INKLEFT\s+INKRIGHT/, /FILLLEFT\s+FILLRIGHT/].every((pattern) => pattern.test(text));
        const path = save(`dec17-clear-gap-${repeat}.json`, {
          seed: SEED, lines, spoken: text.slice(0, 500), glued, leaked, apart, status: playing.status,
          stopped: { status: stopped.status, live: stopped.live }, shot,
        });
        const quiet = stopped.live === 0 && stopped.status !== "playing";
        const ok = playing.status === "playing" && apart && !glued.length && !leaked.length && quiet && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "unpainted words stayed unspoken and the words beside them stayed apart"
            : `apart ${apart} glued ${glued.join(",") || "none"} leaked ${leaked.join(",") || "none"} status ${playing.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec17-clear-tint",
      repeats: 2,
      async run(repeat) {
        await play("dec17-clear.html");
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(300);
        const seen = await rich();
        const shot = await screenshot(`dec17-clear-tint-${repeat}.png`).catch(() => "");
        await control("stop");
        const built = seen?.builtTint || "";
        const text = seen?.built || "";
        const covered = ["CLEARSECRET", "ALPHASECRET", "INKSECRET", "FILLSECRET"].filter((token) => built.includes(token));
        const spoken = ["CLEARSECRET", "ALPHASECRET", "INKSECRET", "FILLSECRET"].filter((token) => text.includes(token));
        const path = save(`dec17-clear-tint-${repeat}.json`, {
          seed: SEED, built: text.slice(0, 400), builtTint: built.slice(0, 500), covered, spoken, shot,
        });
        const kept = built.includes("CLEARLEFT") && built.includes("CLEARRIGHT");
        const ok = !covered.length && !spoken.length && kept && !`${built} ${text}`.includes(KEY);
        return {
          ok,
          detail: ok
            ? "the sentence highlight leaves the unpainted gap uncovered"
            : `covered ${covered.join(",") || "none"} spoken ${spoken.join(",") || "none"} kept ${kept}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec17-nested-holes",
      repeats: 2,
      async run(repeat) {
        await play("dec17-nest.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        const view = await rich();
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        const hidden = ["NESTSECRET", "DEEPSECRET", "HIDDENTOKEN", "SRONLYGAP", "FRAMESECRET"].filter((token) => text.includes(token) || (view.builtTint || "").includes(token));
        const apart = [/NESTLEFT\s+NESTRIGHT/, /DEEPLEFT\s+DEEPRIGHT/, /Read\s+this/, /FRAMELEFT\s+FRAMERIGHT/].every((pattern) => pattern.test(text));
        const path = save(`dec17-nested-holes-${repeat}.json`, {
          seed: SEED, status: playing.status, spoken: text.slice(0, 600),
          tint: (view.builtTint || "").slice(0, 300), hidden, apart,
          stopped: { status: stopped.status, live: stopped.live },
        });
        const ok = playing.status === "playing"
          && text.includes("VISIBLETOKEN")
          && text.includes("CAPTIONKEEP")
          && !hidden.length
          && apart
          && stopped.live === 0
          && !text.includes(KEY);
        if (!ok) await screenshot(`dec17-nested-holes-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "nested fades, a visible descendant, a screen-reader clip, and a frame kept their holes"
            : `hidden ${hidden.join(",") || "none"} apart ${apart} visible ${text.includes("VISIBLETOKEN")} frame ${text.includes("FRAMERIGHT")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec17-media",
      async run(repeat) {
        await play("dec17-media.html", { chunkChars: 8000 });
        await armMetadata();
        const host = await evaluate(`location.hostname`);
        const opened = await openPopup();
        try {
          const firstPaint = await popupView(opened.popup);
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" && sample.word, 15000);
          let shown = await media();
          const deadline = Date.now() + 4000;
          while (Date.now() < deadline && !(shown.artist && shown.artist === shown.sentence && shown.sentence.length > 20)) {
            await sleep(100);
            shown = await media();
          }
          const writes = shown.writes;
          const artist = shown.artist;
          await control("pause");
          await sleep(250);
          const paused = await media();
          await control("setRate", { rate: 1.75 });
          await sleep(200);
          const sped = await media();
          await control("resume");
          await until((sample) => sample.status === "playing", 8000);
          await control("skipSentence", { delta: 1 });
          let skipped = await media();
          const skipDeadline = Date.now() + 5000;
          while (Date.now() < skipDeadline && skipped.artist === artist) {
            await sleep(120);
            skipped = await media();
          }
          await control("skipSentence", { delta: 1 });
          let rtl = await media();
          const rtlDeadline = Date.now() + 5000;
          while (Date.now() < rtlDeadline && !/[\u0600-\u06FF]/.test(rtl.artist || "")) {
            await sleep(120);
            rtl = await media();
          }
          await control("skipSentence", { delta: 1 });
          let emoji = await media();
          const emojiDeadline = Date.now() + 5000;
          while (Date.now() < emojiDeadline && !(emoji.artist || "").includes("🚀")) {
            await sleep(120);
            emoji = await media();
          }
          await evaluate(`document.getElementById("hid").style.opacity = "1"; true`);
          await sleep(400);
          const revealed = await rich();
          const text = await spoken();
          const origin = await evaluate(`location.origin`);
          const created = await browser.send("Target.createTarget", { url: `${origin}/empty.html`, background: true });
          const info = await findTarget((target) => target.id === created.targetId, "other tab");
          const other = await new Session(info.webSocketDebuggerUrl).open();
          await other.send("Runtime.enable");
          let otherMedia = { state: "", artist: null, title: null };
          for (let i = 0; i < 20; i += 1) {
            otherMedia = await other.evaluate(`({ state: navigator.mediaSession.playbackState, artist: navigator.mediaSession.metadata ? navigator.mediaSession.metadata.artist : null, title: navigator.mediaSession.metadata ? navigator.mediaSession.metadata.title : null, ready: document.readyState })`);
            if (otherMedia.ready === "complete") break;
            await sleep(100);
          }
          await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
          other.close();
          const panel = await popupView(opened.popup);
          const panelSentence = panel.sentence;
          const panelState = panel.state;
          await navigate("empty.html");
          await sleep(400);
          await armMetadata();
          const left = await media();
          await control("stop");
          await sleep(200);
          const stopped = await media();
          const speeds = (await requests()).map((entry) => entry.speed);
          const paint = (firstPaint.paint || []).map((entry) => entry.start);
          const path = save(`dec17-media-${repeat}.json`, {
            seed: SEED, host, playing: { status: playing.status, word: playing.word },
            shown, paused: { writes: paused.writes, artist: paused.artist, state: paused.state, sentence: paused.sentence },
            sped: { writes: sped.writes, pitch: sped.pitch, rates: sped.rates },
            skipped: { artist: skipped.artist, sentence: skipped.sentence },
            rtl: { artist: rtl.artist, sentence: rtl.sentence },
            emoji: { artist: emoji.artist, sentence: emoji.sentence },
            revealed: { status: revealed.status, error: revealed.error, live: revealed.live },
            otherMedia, panel, left, stopped: { status: stopped.status, state: stopped.state, artist: stopped.artist, live: stopped.live },
            speeds, paint, secret: text.includes("FADESECRET"),
          });
          const pauseHeld = paused.writes === writes && paused.artist === artist && paused.state === "paused" && paused.artist === paused.sentence;
          const speedHeld = sped.writes === writes && sped.pitch?.pitchPreserving !== false && !(sped.rates || []).some((rate) => rate !== 1);
          const longOk = (shown.artist || "").includes("🚀") && (shown.artist || "").endsWith("…") && shown.artist.length <= 160 && shown.artist === shown.sentence && !splitMark(shown.artist);
          const rtlOk = /[\u0600-\u06FF]/.test(rtl.artist || "") && rtl.artist === rtl.sentence;
          const emojiOk = (emoji.artist || "").includes("🚀") && emoji.artist === emoji.sentence && !splitMark(emoji.artist);
          const named = shown.title === "Media mill" && shown.album === host && shown.artist === shown.sentence && shown.state === "playing";
          const quiet = stopped.live === 0 && stopped.state === "none" && stopped.artist == null && left.artist == null && left.state === "none";
          const otherClean = otherMedia.artist == null && otherMedia.state === "none";
          const revealOk = revealed.status !== "error" && !text.includes("FADESECRET") && revealed.live >= 1;
          const pitch = speeds.every((value) => value == null || value === 1);
          const popupFast = paint.every((start) => start < 800);
          const panelAgrees = panelSentence === emoji.sentence && (panelState === "playing" || panelState === "paused");
          const ok = playing.status === "playing" && named && pauseHeld && speedHeld && longOk && rtlOk && emojiOk && quiet && otherClean && revealOk && pitch && popupFast && panelAgrees && !text.includes(KEY);
          if (!ok) await screenshot(`dec17-media-${repeat}.png`).catch(() => {});
          return {
            ok,
            detail: ok
              ? "the controls kept the sentence across a pause, followed a skip, and cleared on Stop"
              : `named ${named} pause ${pauseHeld} speed ${speedHeld} long ${longOk} rtl ${rtlOk} emoji ${emojiOk} quiet ${quiet} other ${JSON.stringify(otherMedia.artist)} reveal ${revealOk} paint ${paint.join(",")}`,
            evidence: path,
          };
        } finally {
          await opened.close();
          await setFault("", 0);
          await releaseHold().catch(() => {});
        }
      },
    },
    {
      name: "dec17-sweep",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 19);
        await setTiming({ charSeconds: 0.02, perChar: 1 });
        await applySettings({ rate: 1, chunkChars: 500, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate("dec17-media.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 15000);
        const log = [];
        for (let i = 0; i < 6; i += 1) {
          const roll = random();
          const page = await rich();
          if (page.status === "error") {
            log.push("error");
            break;
          }
          if (roll < 0.25) {
            await control(page.status === "playing" ? "pause" : "resume");
            log.push("toggle");
          } else if (roll < 0.5) {
            await control("skipSentence", { delta: random() < 0.5 ? -1 : 1 });
            log.push("skip");
          } else if (roll < 0.75) {
            const rate = [0.5, 1, 1.5, 2][Math.floor(random() * 4)];
            await control("setRate", { rate });
            log.push(`rate ${rate}`);
          } else {
            await navigate("huge.html");
            log.push("huge");
          }
          await sleep(150);
        }
        const mid = await rich();
        const count = (await requests()).length;
        await control("stop");
        await sleep(300);
        const done = await rich();
        await setFault("not-json", 1);
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const broken = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        await control("stop");
        await setFault("", 0);
        const speeds = (await requests()).map((entry) => entry.speed);
        const path = save(`dec17-sweep-${repeat}.json`, {
          seed: SEED, log, count, mid: { status: mid.status, pitch: mid.playback?.pitchPreserving, rates: mid.rates },
          done: { status: done.status, live: done.live },
          broken: { status: broken.status, error: broken.error },
          speeds,
        });
        const ok = playing.status === "playing"
          && done.live === 0
          && done.status !== "playing"
          && mid.playback?.pitchPreserving !== false
          && !(mid.rates || []).some((rate) => rate !== 1)
          && speeds.every((value) => value == null || value === 1)
          && count < 40
          && (broken.status === "error" || broken.status === "playing")
          && !String(broken.error || "").includes(KEY);
        if (!ok) await screenshot(`dec17-sweep-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? `random ${log.join(", ")} left the pitch alone and a bad response did not leak`
            : `log ${log.join(", ")} done ${done.status}/${done.live} broken ${broken.status} requests ${count}`,
          evidence: path,
        };
      },
    },
  ];
}
