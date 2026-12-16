/**
 * Adversarial scenarios for seed 20261216.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 * The faded-gap scenarios are closed: a run that stays in the line but is not
 * shown still separates the words beside it, and the sentence tint is only
 * the words that were spoken.
 *
 * The night looks at slots again, now that a strike follows the flat tree and
 * a slotted word is judged from its slot: named and default slots, nested
 * hosts, fallback, manual assignment, a slot moved while a read is going,
 * and the gap a faded or hidden run leaves between the words beside it.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 14px; }
    td, th { border: 1px solid #ccc; padding: 6px 10px; }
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

export const dec16Pages = new Map();

dec16Pages.set(
  "dec16-fade.html",
  shell(
    "Faded gaps",
    `<article id="story">
      <p id="fade"><span id="fade-left">FADELEFT</span><span id="fade-mid" style="opacity:0"> FADESECRET hidden words </span><span id="fade-right">FADERIGHT</span> and the wheel keeps turning.</p>
      <p id="hide"><span id="hide-left">HIDELEFT</span><span id="hide-mid" style="visibility:hidden"> HIDESECRET hidden words </span><span id="hide-right">HIDERIGHT</span> and the pond fills tonight.</p>
      <p id="filt"><span id="filt-left">FILTLEFT</span><span id="filt-mid" style="filter:opacity(0)"> FILTSECRET hidden words </span><span id="filt-right">FILTRIGHT</span> and the brake holds.</p>
      <p id="apart">OUTLEFT <span id="apart-mid" style="opacity:0">TINTSECRET hidden phrase</span> OUTRIGHT stays apart on the page.</p>
      <p id="screen">Read <span class="sr">SRONLYTOKEN more about the wheel</span> this sentence continues with the sluice.</p>
      <div id="host">
        <span id="slot-left" slot="a">SLOTLEFT</span>
        <span id="slot-mid" slot="m"> SLOTSECRET hidden </span>
        <span id="slot-right" slot="b">SLOTRIGHT</span>
      </div>
      ${pads(0, 6)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML =
        '<slot name="a"></slot><slot name="m" style="visibility:hidden"></slot><slot name="b"></slot>';
    </script>`,
  ),
);

dec16Pages.set(
  "dec16-slots.html",
  shell(
    "Slots",
    `<article id="story">
      <div id="named"><span slot="old">NAMEDOLD retracted fare</span><span slot="keep">NAMEDKEEP stays on the board</span></div>
      <div id="nested"><span>NESTOLD retracted through two hosts</span></div>
      <p id="nestkeep">NESTKEEP stays outside the nested host.</p>
      <div id="fallback"></div>
      <div id="manual"><span id="manual-old">MANUALOLD retracted by assignment</span><span id="manual-keep">MANUALKEEP stays assigned</span></div>
      <div id="gap"><span slot="a">LEFTSLOT</span><span slot="g"> </span><span slot="b">RIGHTSLOT</span></div>
      <p id="tint">TINTLEFT follows <span id="struck">STRIKEOLD retracted words</span> and then TINTRIGHT remains.</p>
      <p>CAPTIONKEEP outside the frame.</p>
      <iframe src="/dec16-frame-body.html" style="width:760px;height:240px;border:0"></iframe>
      ${pads(0, 6)}
    </article>
    <script>
      const root = (id) => document.getElementById(id).attachShadow({ mode: "open" });
      root("named").innerHTML = '<s><slot name="old"></slot></s><p><slot name="keep"></slot></p>';
      const nested = root("nested");
      nested.innerHTML = '<div id="inner"><slot></slot></div>';
      nested.getElementById("inner").attachShadow({ mode: "open" }).innerHTML = '<s><slot></slot></s>';
      root("fallback").innerHTML = '<p><slot name="missing">FALLBACKKEEP the spare peg stays</slot></p><s><slot name="also">FALLBACKOLD retracted spare</slot></s>';
      const manual = document.getElementById("manual").attachShadow({ mode: "open", slotAssignment: "manual" });
      manual.innerHTML = '<s><slot id="gone"></slot></s><slot id="keep"></slot>';
      manual.getElementById("gone").assign(document.getElementById("manual-old"));
      manual.getElementById("keep").assign(document.getElementById("manual-keep"));
      root("gap").innerHTML = '<slot name="a"></slot><s><slot name="g"></slot></s><slot name="b"></slot>';
      document.getElementById("struck").attachShadow({ mode: "open" }).innerHTML = '<s><slot></slot></s>';
    </script>`,
  ),
);

dec16Pages.set(
  "dec16-frame-body.html",
  shell(
    "Inside",
    `<article><div id="h"><span slot="old">FRAMEOLD retracted</span><span>FRAMEKEEP the inner sluice</span></div></article>
    <script>
      document.getElementById("h").attachShadow({ mode: "open" }).innerHTML = '<s><slot name="old"></slot></s><slot></slot>';
    </script>`,
  ),
);

dec16Pages.set(
  "dec16-ancestors.html",
  shell(
    "Hidden slots",
    `<article id="story">
      <p style="display:none">LIGHTNONE stays in the light tree.</p>
      <div id="none"><span>NONETOKEN is assigned through a hidden slot.</span></div>
      <div id="vis"><span>VISTOKEN is assigned through a visibility-hidden slot.</span></div>
      <div id="inert"><span>INERTTOKEN is assigned through an inert slot.</span></div>
      <div id="fade"><span>FADETOKEN is assigned through a transparent slot.</span></div>
      <div id="clip"><span>CLIPTOKEN is assigned through a collapsed slot.</span></div>
      <div id="show"><span>SHOWTOKEN is assigned through a slot that is on the page.</span></div>
      ${pads(0, 6)}
    </article>
    <script>
      const shadow = (id, html) => { document.getElementById(id).attachShadow({ mode: "open" }).innerHTML = html; };
      shadow("none", '<div style="display:none"><slot></slot></div>');
      shadow("vis", '<div style="visibility:hidden"><slot></slot></div>');
      shadow("inert", "<div inert><slot></slot></div>");
      shadow("fade", '<div style="opacity:0"><slot></slot></div>');
      shadow("clip", '<div style="max-height:0;overflow:hidden"><slot></slot></div>');
      shadow("show", "<div><slot></slot></div>");
    </script>`,
  ),
);

dec16Pages.set(
  "dec16-reassign.html",
  shell(
    "Reassign",
    `<article id="story">
      <div id="host">
        <span id="one">REASSIGNONE is the sentence the read starts on.</span>
        <span id="two">REASSIGNTWO is the sentence that takes the slot.</span>
      </div>
      ${pads(0, 8)}
    </article>
    <script>
      const root = document.getElementById("host").attachShadow({ mode: "open", slotAssignment: "manual" });
      root.innerHTML = '<p><slot id="only"></slot></p><div style="display:none"><slot id="bin"></slot></div>';
      root.getElementById("only").assign(document.getElementById("one"));
      root.getElementById("bin").assign(document.getElementById("two"));
    </script>`,
  ),
);

dec16Pages.set(
  "dec16-mix.html",
  shell(
    "Mixed mill",
    `<article id="story">
      <h1>Mixed mill</h1>
      <p id="jump1">JUMPFIRST is the sentence the read starts on, with a rocket 🚀 and a flag 🇺🇸 in the same line.</p>
      <p id="jump2">JUMPSECOND follows <s id="jumpold">JUMPOLD retracted words</s> and then JUMPKEPT remains.</p>
      <p dir="rtl" lang="ar">اقرأ <s>قديم محذوف</s> الجديد في الطاحونة كل يوم.</p>
      <table><tr><th>Part</th><th>Task</th></tr><tr><td>Gudgeon</td><td>Draw and set it true</td></tr><tr><td>Sluice</td><td>Clear it before the spring tide</td></tr></table>
      <div id="host"><span slot="keep">MIXKEEP stays in the slot.</span><span slot="old">MIXOLD retracted in the slot.</span></div>
      <pre><code>function UNIQUECODETOKEN(){ return 1; }</code></pre>
      <p>After the snippet the keeper goes back to the sluice and the elm bucket.</p>
      ${pads(0, 8)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML =
        '<slot name="keep"></slot><s><slot name="old"></slot></s>';
    </script>`,
  ),
);

dec16Pages.set(
  "dec16-editor.html",
  shell(
    "Keeper notes",
    `<article id="story" contenteditable="true">
      <h1>Keeper notes</h1>
      <p id="stay">EDITSTAY is the sentence being read while the note changes.</p>
      <p>The editable mill note says the peg was loose at dawn and was driven home before the pond filled.</p>
      ${pads(0, 6)}
    </article>`,
  ),
);

export function dec16Scenarios(ctx) {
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
      sentenceHidden: document.getElementById("sentence")?.hidden ?? true,
      message: document.getElementById("message")?.textContent || "",
      paint: performance.getEntriesByType("paint").map((entry) => ({ name: entry.name, start: Math.round(entry.startTime) })),
    }))()`);
  }

  function norm(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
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
        word,
        tint,
        built: built ? built.text : "",
        builtTint,
        status: snap.status ?? null,
        sentence: snap.sentence ?? "",
        error: snap.error ?? "",
        live,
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

  async function clickSelector(selector) {
    const point = await evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      const rect = node && node.getClientRects()[0];
      if (!rect || rect.width < 1 || rect.height < 1) return null;
      return { x: rect.left + Math.min(12, rect.width / 2), y: rect.top + rect.height / 2 };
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

  return [
    {
      name: "dec16-faded-gap",
      repeats: 2,
      async run(repeat) {
        await play("dec16-fade.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        const view = await rich();
        const shot = await screenshot(`dec16-faded-gap-${repeat}.png`).catch(() => "");
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        const path = save(`dec16-faded-gap-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 900),
          word: view.word,
          tint: (view.tint || "").slice(0, 300),
          stopped: { status: stopped.status, live: stopped.live },
          shot,
        });
        const glued = ["FADELEFTFADERIGHT", "HIDELEFTHIDERIGHT", "FILTLEFTFILTRIGHT", "SLOTLEFTSLOTRIGHT"].filter((token) => text.includes(token));
        const leaked = ["FADESECRET", "HIDESECRET", "FILTSECRET", "SLOTSECRET"].filter((token) => text.includes(token));
        const apart = [/FADELEFT\s+FADERIGHT/, /HIDELEFT\s+HIDERIGHT/, /FILTLEFT\s+FILTRIGHT/, /SLOTLEFT\s+SLOTRIGHT/].every((pattern) => pattern.test(text));
        const quiet = stopped.live === 0 && stopped.status !== "playing";
        const ok = playing.status === "playing" && apart && !glued.length && !leaked.length && quiet && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "the hidden runs stayed unspoken and the words beside them stayed apart"
            : `apart ${apart} glued ${glued.join(",") || "none"} leaked ${leaked.join(",") || "none"} status ${playing.status} quiet ${quiet}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec16-faded-tint",
      repeats: 2,
      async run(repeat) {
        await play("dec16-fade.html");
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" && sample.word, 12000);
        const point = await clickSelector("#apart");
        let seen = null;
        const deadline = Date.now() + 8000;
        while (Date.now() < deadline) {
          seen = await rich();
          if (/OUTRIGHT|TINTSECRET/.test(`${seen?.tint || ""} ${seen?.sentence || ""}`)) break;
          await sleep(150);
        }
        const shot = await screenshot(`dec16-faded-tint-${repeat}.png`).catch(() => "");
        await control("stop");
        const built = seen?.builtTint || "";
        const painted = seen?.tint || "";
        const path = save(`dec16-faded-tint-${repeat}.json`, {
          seed: SEED,
          clicked: Boolean(point),
          status: seen?.status,
          sentence: seen?.sentence,
          tint: painted.slice(0, 400),
          built: (seen?.built || "").slice(0, 400),
          builtTint: built.slice(0, 500),
          word: seen?.word,
          shot,
        });
        const hidden = ["TINTSECRET", "SRONLYTOKEN", "FADESECRET"];
        const covered = hidden.filter((token) => built.includes(token) || painted.includes(token));
        const spokenApart = /OUTLEFT\s+OUTRIGHT/.test(seen?.built || "") && !(seen?.built || "").includes("TINTSECRET");
        const tintKeeps = built.includes("OUTLEFT") && built.includes("OUTRIGHT") && painted.includes("OUTLEFT") && painted.includes("OUTRIGHT");
        const sentenceClean = hidden.every((token) => !(seen?.sentence || "").includes(token));
        const ok = !covered.length && spokenApart && tintKeeps && sentenceClean && !`${painted} ${built} ${seen?.sentence || ""}`.includes(KEY);
        return {
          ok,
          detail: ok
            ? "the sentence tint leaves out the faded phrase, the hidden phrase, and the screen-reader-only phrase"
            : `covered ${covered.join(",") || "none"} apart ${spokenApart} keeps ${tintKeeps} painted ${painted.slice(0, 80)}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec16-slot-tree",
      repeats: 2,
      async run(repeat) {
        await play("dec16-slots.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(300);
        const point = await clickSelector("#tint");
        let seen = null;
        const deadline = Date.now() + 6000;
        while (Date.now() < deadline) {
          seen = await rich();
          if (/TINTRIGHT|TINTLEFT/.test(`${seen?.tint || ""} ${seen?.builtTint || ""} ${seen?.sentence || ""}`)) break;
          await sleep(150);
        }
        const text = `${await spoken()}\n${seen?.built || ""}`;
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        const speeds = (await requests()).map((entry) => entry.speed);
        const path = save(`dec16-slot-tree-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 800),
          tint: `${seen?.tint || ""} ${seen?.builtTint || ""}`.slice(0, 300),
          clicked: Boolean(point),
          stopped: { status: stopped.status, live: stopped.live, word: stopped.word },
          speeds,
        });
        const absent = ["NAMEDOLD", "NESTOLD", "FALLBACKOLD", "MANUALOLD", "FRAMEOLD", "STRIKEOLD"].filter((token) => text.includes(token));
        const present = ["NAMEDKEEP", "NESTKEEP", "FALLBACKKEEP", "MANUALKEEP", "FRAMEKEEP", "CAPTIONKEEP", "TINTLEFT", "TINTRIGHT"].filter((token) => !text.includes(token));
        const glued = text.includes("LEFTSLOTRIGHTSLOT");
        const tint = `${seen?.tint || ""} ${seen?.builtTint || ""}`;
        const tintClean = /TINTRIGHT/.test(tint) && !/STRIKEOLD/.test(tint);
        const quiet = stopped.live === 0 && stopped.status !== "playing";
        const pitch = seen?.playback?.pitchPreserving !== false && speeds.every((value) => value == null || value === 1);
        const ok = playing.status === "playing" && !absent.length && !present.length && !glued && tintClean && quiet && pitch && !text.includes(KEY);
        if (!ok) await screenshot(`dec16-slot-tree-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "named, nested, fallback, manual, and framed slots kept the strike and the space"
            : `struck ${absent.join(",") || "none"} missed ${present.join(",") || "none"} glue ${glued} tint ${tintClean} quiet ${quiet}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec16-hidden-ancestors",
      repeats: 2,
      async run(repeat) {
        await play("dec16-ancestors.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        const path = save(`dec16-hidden-ancestors-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 500),
          stopped: { status: stopped.status, live: stopped.live },
        });
        const hidden = ["LIGHTNONE", "NONETOKEN", "VISTOKEN", "INERTTOKEN", "FADETOKEN", "CLIPTOKEN"].filter((token) => text.includes(token));
        const ok = playing.status === "playing"
          && !hidden.length
          && text.includes("SHOWTOKEN")
          && stopped.live === 0
          && !text.includes(KEY);
        if (!ok) await screenshot(`dec16-hidden-ancestors-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "a hidden, faded, inert, or collapsed slot stayed unread and the visible slot was read"
            : `hidden ${hidden.join(",") || "none"} show ${text.includes("SHOWTOKEN")} status ${playing.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec16-reassign",
      repeats: 2,
      async run(repeat) {
        await play("dec16-reassign.html", { chunkChars: 4000 });
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && /REASSIGNONE/.test(sample.word || sample.sentence || ""), 12000);
        await evaluate(`(() => {
          const root = document.getElementById("host").shadowRoot;
          root.getElementById("only").assign(document.getElementById("two"));
          root.getElementById("bin").assign(document.getElementById("one"));
        })()`);
        await sleep(400);
        const during = await rich();
        await control("stop");
        await sleep(250);
        const stopped = await rich();
        const before = (await requests()).length;
        await control("start", { scope: "page", from: "start" });
        const again = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        await sleep(500);
        const fresh = (await requests()).slice(before).map((entry) => entry.text).join("\n");
        await control("stop");
        const path = save(`dec16-reassign-${repeat}.json`, {
          seed: SEED,
          playing: { status: playing.status, word: playing.word },
          during: { status: during.status, live: during.live, word: during.word, error: during.error },
          stopped: { status: stopped.status, live: stopped.live },
          again: { status: again.status, word: again.word, error: again.error },
          fresh: fresh.slice(0, 300),
        });
        const ok = playing.status === "playing"
          && during.status !== "error"
          && during.live >= 1
          && stopped.live === 0
          && again.status === "playing"
          && fresh.includes("REASSIGNTWO")
          && !fresh.includes("REASSIGNONE")
          && !fresh.includes(KEY);
        if (!ok) await screenshot(`dec16-reassign-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "moving the slot left the current audio playing, and the next read followed the new assignment"
            : `during ${during.status}/${during.live} stop ${stopped.live} again ${again.status} fresh ${fresh.slice(0, 80)}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec16-editor",
      async run(repeat) {
        await play("dec16-editor.html", { chunkChars: 4000 });
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && /EDITSTAY/.test(sample.word || sample.sentence || ""), 12000);
        await evaluate(`(() => {
          const p = document.createElement("p");
          p.textContent = "EDITINSERT arrived above the sentence being read.";
          document.getElementById("stay").before(p);
        })()`);
        await sleep(400);
        const during = await rich();
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        const path = save(`dec16-editor-${repeat}.json`, {
          seed: SEED,
          playing: { status: playing.status, word: playing.word },
          during: { status: during.status, live: during.live, word: during.word, error: during.error },
          stopped: { status: stopped.status, live: stopped.live, word: stopped.word },
        });
        const ok = playing.status === "playing"
          && during.status !== "error"
          && during.live >= 1
          && stopped.live === 0
          && stopped.status !== "playing"
          && !(during.error || "").includes(KEY);
        if (!ok) await screenshot(`dec16-editor-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "an edit in the note left the audio playing, and Stop silenced it"
            : `during ${during.status}/${during.live} ${during.error || ""} stop ${stopped.status}/${stopped.live}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec16-impatient",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 17);
        await setTiming({ charSeconds: 0.02, perChar: 1 });
        await applySettings({ rate: 1, chunkChars: 700, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate("dec16-mix.html");
        const opened = await openPopup();
        try {
          const view = await popupView(opened.popup);
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" && sample.word, 15000);
          if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
          const rates = [0.5, 1, 1.75, 2.5, 3];
          const log = [];
          for (let i = 0; i < 8; i += 1) {
            const roll = random();
            const page = await rich();
            if (page.status === "error") {
              log.push("error");
              break;
            }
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
              await ui.evaluate(`chrome.storage.local.set({ voiceId: ${JSON.stringify(random() < 0.5 ? "ara" : "eve")} })`);
              await control("settingsChanged");
              log.push("voice");
            } else if (roll < 0.88) {
              await clickSelector(random() < 0.5 ? "#jump1" : "#jumpold");
              log.push("click");
            } else {
              await navigate("huge.html");
              log.push("huge");
            }
            await sleep(120);
          }
          const mid = await rich();
          const count = (await requests()).length;
          await control("stop");
          await sleep(350);
          const done = await rich();
          const after = await popupView(opened.popup);
          const text = await spoken();
          const speeds = (await requests()).map((entry) => entry.speed);
          const paint = (view.paint || []).map((entry) => entry.start);
          const path = save(`dec16-impatient-${repeat}.json`, {
            seed: SEED,
            log,
            paint,
            count,
            mid: { status: mid.status, pitch: mid.playback?.pitchPreserving, rates: mid.rates },
            done: { status: done.status, live: done.live, word: done.word },
            after,
            speeds,
            struck: ["JUMPOLD", "MIXOLD", "قديم", "UNIQUECODETOKEN"].filter((token) => text.includes(token)),
          });
          const struck = ["JUMPOLD", "MIXOLD", "قديم", "UNIQUECODETOKEN"].filter((token) => text.includes(token));
          const ok = done.live === 0
            && done.status !== "playing"
            && done.status !== "loading"
            && mid.playback?.pitchPreserving !== false
            && !(mid.rates || []).some((rate) => rate !== 1)
            && !speeds.some((value) => value != null && value !== 1)
            && !struck.length
            && count < 40
            && !text.includes(KEY)
            && !(after.message || "").includes(KEY)
            && paint.every((start) => start < 800);
          if (!ok) await screenshot(`dec16-impatient-${repeat}.png`).catch(() => {});
          return {
            ok,
            detail: ok
              ? `random ${log.join(", ")} left the pitch alone and the voice quiet`
              : `after ${log.join(", ")} page ${done.status} live ${done.live} struck ${struck.join(",") || "none"} requests ${count} paint ${paint.join(",")}`,
            evidence: path,
          };
        } finally {
          await opened.close();
          await applySettings({ voiceId: "eve", apiKey: KEY });
        }
      },
    },
    {
      name: "dec16-faults",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ chunkChars: 2000, autoScroll: false, clickToJump: true });
        await navigate("empty.html");
        await control("start", { scope: "page", from: "start" });
        const empty = await until((sample) => sample.status === "error" || sample.status === "idle", 8000);
        await applySettings({ apiKey: "" });
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const missing = await until((sample) => sample.status === "error" || sample.status === "idle", 8000);
        await applySettings({ apiKey: KEY });
        await setFault("not-json", 1);
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const broken = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        await control("stop");
        await sleep(200);
        await setFault("hang", 2);
        await navigate("dec16-mix.html");
        await control("start", { scope: "page", from: "start" });
        await control("stop");
        await releaseHold();
        await sleep(500);
        const quiet = await rich();
        await setFault("", 0);
        await navigate("rtl.html");
        await control("start", { scope: "page", from: "start" });
        const rtl = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        await control("stop");
        const leaked = JSON.stringify({ empty, missing, broken, quiet }).includes(KEY);
        const path = save(`dec16-faults-${repeat}.json`, {
          seed: SEED,
          empty: { status: empty.status, error: empty.error },
          missing: { status: missing.status, error: missing.error },
          broken: { status: broken.status, error: broken.error },
          quiet: { status: quiet.status, live: quiet.live, word: quiet.word },
          rtl: { status: rtl.status, word: rtl.word },
          leaked,
        });
        const settled = broken.status === "error" || broken.status === "playing";
        const ok = empty.status === "error"
          && missing.status === "error"
          && !String(missing.error || "").includes(KEY)
          && settled
          && !String(broken.error || "").includes(KEY)
          && quiet.live === 0
          && quiet.status !== "playing"
          && rtl.status === "playing"
          && !leaked;
        if (!ok) await screenshot(`dec16-faults-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "an empty page, a missing key, a bad response, and a hung response all went quiet"
            : `empty ${empty.status} missing ${missing.status} broken ${broken.status} quiet ${quiet.status}/${quiet.live} rtl ${rtl.status} leak ${leaked}`,
          evidence: path,
        };
      },
    },
  ];
}
