/**
 * Adversarial scenarios for seed 20261215.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 *
 * The night looks at grapheme-safe sentence lines and at words the page has
 * struck through: nested marks, frames, shadow slots, a strike toggled after
 * the read has started, and the spaces a strike takes with it.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 14px; }
    td, th { border: 1px solid #ccc; padding: 6px 10px; }
    .old { text-decoration: line-through; }
    .note { text-decoration: underline line-through; }
    a.struck { text-decoration: line-through; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = (from, count) => Array.from({ length: count }, (_, n) => pad(from + n)).join("\n");

const family = "👨‍👩‍👧";
const flag = "🇺🇸";
const skin = "👍🏻";
const england = "🏴󠁧󠁢󠁥󠁮󠁧󠁿";
const accent = "e\u0301";
const zwjHair = "👨‍🦰";

/** A sentence whose grapheme sits at a known UTF-16 index, then keeps going. */
function graphemeSentence(mark, count, cluster, tail) {
  return `${mark} ${"x".repeat(count)}${cluster} ${tail}`;
}

// The label and the space push the cluster. Indexes below are the cluster's
// UTF-16 index in that sentence, which is what the 160-wide line is cut on.
const GRAPHEME_SENTENCES = [
  graphemeSentence("Rocket", 151, "🚀", "ends later with ROCKTAIL and the sluice still turning tonight."),
  graphemeSentence("Family", 145, family, "ends later with FAMTAIL and the elm bucket still waiting."),
  graphemeSentence("Flag", 151, flag, "ends later with FLAGTAIL and the pond still filling."),
  graphemeSentence("Skin", 151, skin, "ends later with SKINTAIL and the brake still holding."),
  graphemeSentence("England", 138, england, "ends later with ENGLANDTAIL and the ledger still open."),
  graphemeSentence("Accent", 151, accent, "ends later with ACCENTTAIL and the peg still seated."),
  graphemeSentence("Hair", 145, zwjHair, "ends later with HAIRTAIL and the wheel still wet."),
  graphemeSentence("Wide", 148, family, "ends later with WIDETAIL and the family left off whole."),
];

export const dec15Pages = new Map();

dec15Pages.set(
  "dec15-struck.html",
  shell(
    "Struck fare",
    `<article id="story"><h1>Struck fare</h1>
    <p id="fare">The fare was <s>OLDTOKEN twenty dollars</s> NEWTOKEN twelve dollars, and the <del>DELETEDTOKEN old boat</del> is gone.</p>
    <table><tr><td>Read <a href="#x">the <s>LINKOLD retracted</s> fare</a> now.</td><td><strike>STRIKETOKEN cancelled</strike> TABLEKEEP stays.</td></tr>
    <tr style="text-decoration: line-through"><td>ROWOLD first cell</td><td>ROWOLD2 second cell</td></tr>
    <tr><td>ROWKEEP third cell</td><td>plain</td></tr></table>
    <p>The <span class="old">CSSTOKEN painted price</span> is not the price. A <span class="note">NOTESTOKEN retracted note</span> stays off too.</p>
    <p>A <a class="struck" href="#z">LINKCSS struck link</a> is not the fare. Inside <span class="old">outer <span style="text-decoration: underline">NESTCSS inner</span> tail</span> stays quiet.</p>
    <p>Keep <s style="text-decoration: none">STAGTOKEN still struck</s> after the tag.</p>
    <p id="emoji">Keep the rocket 🚀 <s>DROPEMOJI 👍🏻 retracted</s> then the flag 🇺🇸 stays.</p>
    <p id="rtl" dir="rtl" lang="ar">اقرأ <s>قديم محذوف</s> الجديد في الطاحونة كل يوم.</p>
    <p id="gap">OUTSIDEA <s>GONEWORD retracted phrase</s> OUTSIDEB stays apart.</p>
    <p id="jump1">JUMPFIRST is the sentence the read starts on.</p>
    <p id="jump2">JUMPSECOND follows <s id="jumpold">JUMPOLD retracted words</s> and then JUMPKEPT remains.</p>
    <div id="hostline" style="text-decoration: line-through">HOSTLINETOKEN is struck on the host.</div>
    ${pads(0, 6)}
    </article>
    <script>
      const host = document.getElementById("hostline");
      host.attachShadow({ mode: "open" }).innerHTML = "<slot></slot>";
    </script>`,
  ),
);

dec15Pages.set(
  "dec15-frame.html",
  shell(
    "Framed strike",
    `<article id="story"><p>The caption outside the frame stays a caption.</p>
    <iframe src="/dec15-frame-body.html" style="width:760px;height:280px;border:0"></iframe>
    ${pads(0, 6)}
    </article>`,
  ),
);

dec15Pages.set(
  "dec15-frame-body.html",
  shell(
    "Inside",
    `<article><p>Frame says <s>FRAMEOLD retracted</s> FRAMEKEEP the inner sluice.</p>
    <p><span class="old">FRAMECSS painted</span> stays quiet. <a href="#a">link <del>FRAMEDEL gone</del> FRAMEANCHOR here</a></p></article>`,
  ),
);

dec15Pages.set(
  "dec15-slot.html",
  shell(
    "Slotted strike",
    `<article id="story">
      <div id="inslot">INSLOTTOKEN is assigned through a struck slot.</div>
      <div id="cssslot">CSSSLOTTOKEN is assigned through a line-through wrapper.</div>
      <div id="wrapslot"><span>WRAPSLOTTOKEN sits in an element.</span></div>
      <p>LIGHTKEEP is the sentence after the slots.</p>
      ${pads(0, 8)}
    </article>
    <script>
      const strike = (id, html) => {
        document.getElementById(id).attachShadow({ mode: "open" }).innerHTML = html;
      };
      strike("inslot", "<s><slot></slot></s>");
      strike("cssslot", '<div style="text-decoration: line-through"><slot></slot></div>');
      strike("wrapslot", "<s><slot></slot></s>");
    </script>`,
  ),
);

dec15Pages.set(
  "dec15-glue.html",
  shell(
    "Glued strike",
    `<article id="story"><p>Please CALLSIDE<s> the retracted office line </s>AFTERSIDE about the wheel.</p>
    ${pads(0, 8)}
    </article>`,
  ),
);

dec15Pages.set(
  "dec15-grapheme.html",
  shell(
    "Grapheme lines",
    `<article id="story">
      ${GRAPHEME_SENTENCES.map((sentence, index) => `<p id="g${index}">${sentence}</p>`).join("\n")}
    </article>`,
  ),
);

dec15Pages.set(
  "dec15-toggle.html",
  shell(
    "A strike arrives late",
    `<article id="story"><h1>A strike arrives late</h1>
    <p id="stay">STAYTOKEN remains the sentence being read while the page changes.</p>
    <p id="late">LATETOKEN was ordinary text when the read began.</p>
    ${pads(0, 8)}
    </article>`,
  ),
);

dec15Pages.set(
  "dec15-grow.html",
  shell(
    "A growing ledger",
    `<article id="story"><h1>A growing ledger</h1>
    <p id="stay">GROWSTAY is the sentence the read started on.</p>
    <p>The pond fills and empties and the keeper stays with the wheel.</p>
    ${pads(0, 4)}
    </article>
    <script>
      let n = 0;
      setInterval(() => {
        if (n > 40) return;
        n += 1;
        const p = document.createElement("p");
        p.textContent = "GROWTOKEN " + n + " arrives after the read has started.";
        document.getElementById("story").append(p);
      }, 100);
    </script>`,
  ),
);

dec15Pages.set(
  "dec15-closed.html",
  shell(
    "Closed shadow",
    `<article id="story"></article>
    <script>
      const article = document.getElementById("story");
      const host = document.createElement("div");
      const root = host.attachShadow({ mode: "closed" });
      root.innerHTML = "<p>Closed <s>CLOSEDOLD retracted</s> CLOSEDKEEP stays on the board.</p>";
      article.append(host);
      const pad = document.createElement("div");
      pad.innerHTML = ${JSON.stringify(pads(0, 8))};
      article.append(pad);
    </script>`,
  ),
);

export function dec15Scenarios(ctx) {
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
    releaseHold,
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
    mulberry32,
  } = ctx;

  function norm(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function core(word) {
    return norm(word).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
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

  function graphemeSplit(source, line) {
    if (loneSurrogate(line)) return "lone surrogate";
    const kept = line.endsWith("…") ? line.slice(0, -1) : line;
    if (!source.startsWith(kept)) return "line is not a prefix of the sentence";
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    for (const part of segmenter.segment(source)) {
      const next = part.index + part.segment.length;
      if (part.index < kept.length && next > kept.length) return `split ${JSON.stringify(part.segment)}`;
    }
    return "";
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
        live,
        rates: globalThis.__rates ? globalThis.__rates.slice() : [],
        playback: globalThis.__readAloud?.reader?.playback?.() ?? null,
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
      sentence: document.getElementById("sentence")?.textContent || "",
      sentenceHidden: document.getElementById("sentence")?.hidden ?? true,
      message: document.getElementById("message")?.textContent || "",
      paint: performance.getEntriesByType("paint").map((entry) => ({ name: entry.name, start: Math.round(entry.startTime) })),
    }))()`);
  }

  async function hover(selector) {
    const point = await evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!node) return null;
      node.scrollIntoView({ block: "center", inline: "nearest" });
      const rect = node.getClientRects()[0];
      if (!rect || rect.width < 1 || rect.height < 1) return null;
      return { x: rect.left + Math.min(12, rect.width / 2), y: rect.top + rect.height / 2 };
    })()`);
    if (!point) return { cursor: "", marked: false, missing: true };
    await article.send("Input.dispatchMouseEvent", {
      type: "mouseMoved", x: point.x, y: point.y, button: "none", buttons: 0,
    });
    await sleep(200);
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
    return { ...cursor, missing: false };
  }

  async function clickSelector(selector) {
    const point = await evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!node) return null;
      node.scrollIntoView({ block: "center", inline: "nearest" });
      const rect = node.getClientRects()[0];
      if (!rect || rect.width < 1 || rect.height < 1) return null;
      return { x: rect.left + Math.min(16, rect.width / 2), y: rect.top + rect.height / 2 };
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

  async function play(name, settings) {
    await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.03 });
    await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en", ...settings });
    await navigate(name);
  }

  const STRUCK = ["OLDTOKEN", "DELETEDTOKEN", "LINKOLD", "STRIKETOKEN", "ROWOLD", "ROWOLD2", "CSSTOKEN", "NOTESTOKEN", "LINKCSS", "NESTCSS", "STAGTOKEN", "DROPEMOJI", "قديم", "GONEWORD", "JUMPOLD", "HOSTLINETOKEN"];
  const KEPT = ["NEWTOKEN", "TABLEKEEP", "ROWKEEP", "OUTSIDEA", "OUTSIDEB", "JUMPFIRST", "JUMPKEPT", "🚀", "🇺🇸", "الجديد"];

  return [
    {
      name: "dec15-struck-light",
      repeats: 2,
      async run(repeat) {
        await play("dec15-struck.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        const handOff = await hover("#jumpold");
        const handOn = await hover("#jump1");
        const before = await rich();
        const missed = await clickSelector("#jumpold");
        await sleep(350);
        const afterStruck = await rich();
        const jumped = await clickSelector("#jump2");
        await sleep(500);
        const afterJump = await rich();
        await control("stop");
        await sleep(250);
        const stopped = await rich();
        const handStopped = await hover("#jump1");
        const speeds = (await requests()).map((entry) => entry.speed);
        const path = save(`dec15-struck-light-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 800),
          handOff,
          handOn,
          before: { word: before.word, sentence: before.sentence },
          afterStruck: { word: afterStruck.word, sentence: afterStruck.sentence, status: afterStruck.status },
          afterJump: { word: afterJump.word, sentence: afterJump.sentence, tint: (afterJump.tint || "").slice(0, 180) },
          stopped: { status: stopped.status, live: stopped.live, word: stopped.word },
          handStopped,
          speeds,
          clicked: { missed: Boolean(missed), jumped: Boolean(jumped) },
        });
        const spokeStruck = STRUCK.filter((token) => text.includes(token));
        const missedKept = KEPT.filter((token) => !text.includes(token));
        const glued = text.includes("OUTSIDEAOUTSIDEB");
        const stayed =
          afterStruck.status === "playing" &&
          afterStruck.sentence === before.sentence &&
          !/JUMPOLD/.test(afterStruck.word || "");
        const moved = /JUMPKEPT|JUMPSECOND/.test(`${afterJump.tint || ""} ${afterJump.sentence}`)
          && !/JUMPOLD/.test(`${afterJump.word || ""}`);
        const quiet = stopped.live === 0 && stopped.status !== "playing" && !core(stopped.word);
        const cursor =
          handOn.marked === true &&
          handOff.marked === false &&
          handStopped.marked === false;
        const pitch = before.playback?.pitchPreserving !== false && speeds.every((value) => value == null || value === 1);
        const ok = playing.status === "playing" && !spokeStruck.length && !missedKept.length && !glued && stayed && moved && quiet && cursor && pitch && !text.includes(KEY);
        if (!ok) await screenshot(`dec15-struck-light-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "nested strikes, the frame of the fare, and a click beside a strike all held"
            : `struck ${spokeStruck.join(",") || "none"} missed ${missedKept.join(",") || "none"} glue ${glued} stayed ${stayed} moved ${moved} quiet ${quiet} cursor on ${handOn.marked} off ${handOff.marked} stop ${handStopped.marked} pitch ${pitch}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec15-sentence-tint",
      repeats: 2,
      async run(repeat) {
        await play("dec15-struck.html", { chunkChars: 8000 });
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" && sample.word, 12000);
        const point = await clickSelector("#jump2");
        let seen = null;
        const deadline = Date.now() + 8000;
        while (Date.now() < deadline) {
          seen = await rich();
          if (/JUMPKEPT/.test(`${seen?.sentence || ""} ${seen?.tint || ""}`)) break;
          await sleep(150);
        }
        const path = save(`dec15-sentence-tint-${repeat}.json`, {
          seed: SEED,
          clicked: Boolean(point),
          sentence: seen?.sentence || "",
          tint: seen?.tint || "",
          word: seen?.word || "",
          status: seen?.status || "",
        });
        await screenshot(`dec15-sentence-tint-${repeat}.png`).catch(() => {});
        const spokenLine = seen?.sentence || "";
        const tint = seen?.tint || "";
        const ok = seen?.status === "playing"
          && spokenLine.includes("JUMPSECOND")
          && spokenLine.includes("JUMPKEPT")
          && !spokenLine.includes("JUMPOLD")
          && tint.includes("JUMPSECOND")
          && tint.includes("JUMPKEPT")
          && !tint.includes("JUMPOLD")
          && !/JUMPOLD/.test(seen?.word || "");
        return {
          ok,
          detail: ok
            ? "the sentence tint covers the spoken words and leaves the strike out"
            : `status ${seen?.status} word "${seen?.word || ""}" line "${spokenLine}" tint "${tint.slice(0, 160)}"`,
          evidence: path,
        };
      },
    },
    {
      name: "dec15-struck-frame-selection",
      repeats: 2,
      async run(repeat) {
        await play("dec15-frame.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        await sleep(600);
        const framed = await spoken();
        await control("stop");
        const beforeWider = (await requests()).length;
        await navigate("dec15-struck.html");
        await evaluate(`(() => {
          const node = document.querySelector("#fare");
          const range = document.createRange();
          range.selectNodeContents(node);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const selected = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        await sleep(400);
        const selectionRows = await requests();
        const selectionText = selectionRows.slice(beforeWider).map((entry) => entry.text).join("\n");
        await control("stop");
        const beforeOnly = selectionRows.length;
        await evaluate(`(() => {
          const node = document.querySelector("s");
          const range = document.createRange();
          range.selectNodeContents(node);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const only = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        await sleep(300);
        const onlyText = (await requests()).slice(beforeOnly).map((entry) => entry.text).join("\n");
        await control("stop");
        const path = save(`dec15-struck-frame-${repeat}.json`, {
          seed: SEED,
          playing: playing.status,
          framed: framed.includes("FRAMEKEEP"),
          frameOld: framed.includes("FRAMEOLD"),
          frameCss: framed.includes("FRAMECSS"),
          frameDel: framed.includes("FRAMEDEL"),
          frameAnchor: framed.includes("FRAMEANCHOR"),
          selected: selected.status,
          widerHasNew: selectionText.includes("NEWTOKEN"),
          widerHasOld: selectionText.includes("OLDTOKEN"),
          only: only.status,
          onlyHasOld: onlyText.includes("OLDTOKEN"),
        });
        const ok = playing.status === "playing"
          && framed.includes("FRAMEKEEP")
          && framed.includes("FRAMEANCHOR")
          && !framed.includes("FRAMEOLD")
          && !framed.includes("FRAMECSS")
          && !framed.includes("FRAMEDEL")
          && selected.status === "playing"
          && selectionText.includes("NEWTOKEN")
          && !selectionText.includes("OLDTOKEN")
          && only.status === "playing"
          && onlyText.includes("OLDTOKEN");
        if (!ok) await screenshot(`dec15-struck-frame-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "a framed strike stayed quiet, and a selection kept only what was asked for"
            : `frame keep ${framed.includes("FRAMEKEEP")} old ${framed.includes("FRAMEOLD")} wider new ${selectionText.includes("NEWTOKEN")} old ${selectionText.includes("OLDTOKEN")} only ${only.status} ${onlyText.includes("OLDTOKEN")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec15-grapheme-line",
      repeats: 2,
      async run(repeat) {
        await setTiming({ charSeconds: 0.04 });
        await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true });
        await navigate("dec15-grapheme.html");
        const opened = await openPopup();
        try {
          await control("start", { scope: "page", from: "start" });
          const samples = [];
          const problems = [];
          let page = null;
          let view = null;
          let previous = "";
          for (let step = 0; step < GRAPHEME_SENTENCES.length; step += 1) {
            const deadline = Date.now() + 8000;
            let line = "";
            while (Date.now() < deadline) {
              page = await rich();
              view = await popupView(opened.popup);
              line = norm(view?.sentence || "");
              const tint = norm(page?.tint || page?.sentence || "");
              if (page?.status === "error") break;
              if (line && tint && tint !== previous && (page.status === "playing" || page.status === "paused" || page.status === "loading")) {
                const source = GRAPHEME_SENTENCES.find((sentence) => tint.startsWith(sentence.slice(0, 24))) || tint;
                const split = graphemeSplit(source, line);
                const readerLine = norm(page?.sentence || "");
                const row = {
                  step,
                  status: page.status,
                  line,
                  readerLine,
                  tint: tint.slice(0, 240),
                  split,
                  hidden: view?.sentenceHidden,
                  word: page?.word || "",
                  pitch: page?.playback?.pitchPreserving,
                };
                samples.push(row);
                if (split) problems.push(`step ${step}: ${split}`);
                if (readerLine !== line) problems.push(`step ${step}: panel "${line.slice(0, 40)}" reader "${readerLine.slice(0, 40)}"`);
                if (view?.sentenceHidden) problems.push(`step ${step}: sentence hidden`);
                if (loneSurrogate(page?.word || "")) problems.push(`step ${step}: highlight split`);
                if (!line.endsWith("…")) problems.push(`step ${step}: line was not cut`);
                previous = tint;
                break;
              }
              await sleep(150);
            }
            if (!line) problems.push(`step ${step}: no sentence (status ${page?.status})`);
            if (step + 1 < GRAPHEME_SENTENCES.length) {
              await control("skipSentence", { delta: 1 });
              await sleep(200);
            }
          }
          const tintBlob = samples.map((row) => row.tint).join("\n");
          const saw = {
            rocket: tintBlob.includes("🚀"),
            family: tintBlob.includes(family),
            flag: tintBlob.includes(flag),
            skin: tintBlob.includes(skin),
            england: tintBlob.includes(england),
            accent: tintBlob.includes(accent),
            hair: tintBlob.includes(zwjHair),
          };
          for (const [name, present] of Object.entries(saw)) {
            if (!present) problems.push(`never reached ${name}`);
          }
          const wide = samples.find((row) => row.tint.includes("WIDETAIL") || row.line.includes("Wide"));
          if (wide && (wide.line.includes(family) || wide.line.includes("\u200D"))) problems.push("wide family was not left off whole");
          const fitted = samples.find((row) => row.tint.startsWith("Family"));
          if (fitted && !fitted.line.includes(family)) problems.push("family that fits was dropped");
          const paints = view?.paint || [];
          if (paints.some((entry) => entry.start > 800)) problems.push(`popup paint ${JSON.stringify(paints)}`);
          const path = save(`dec15-grapheme-${repeat}.json`, { seed: SEED, samples, saw, problems, paint: paints });
          const ok = problems.length === 0 && samples.length >= GRAPHEME_SENTENCES.length;
          if (!ok || repeat === 1) {
            await screenshot(`dec15-grapheme-${repeat}.png`).catch(() => {});
            await capture(opened.popup, `dec15-grapheme-${repeat}-popup.png`).catch(() => {});
          }
          return {
            ok,
            detail: ok
              ? `eight sentence lines kept every grapheme whole`
              : problems.slice(0, 4).join("; "),
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec15-slot-strike",
      repeats: 2,
      async run(repeat) {
        await play("dec15-slot.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        await sleep(500);
        const text = await spoken();
        const page = await rich();
        const path = save(`dec15-slot-strike-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          error: playing.error,
          inslot: text.includes("INSLOTTOKEN"),
          css: text.includes("CSSSLOTTOKEN"),
          wrapped: text.includes("WRAPSLOTTOKEN"),
          light: text.includes("LIGHTKEEP"),
          word: page.word,
          sentence: page.sentence,
        });
        const unread = !text.includes("INSLOTTOKEN") && !text.includes("CSSSLOTTOKEN") && !text.includes("WRAPSLOTTOKEN");
        const ok = playing.status === "playing" && unread && text.includes("LIGHTKEEP");
        if (!ok) await screenshot(`dec15-slot-strike-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "a strike around a slot, including a line-through wrapper, stayed unread"
            : `status ${playing.status} inslot ${text.includes("INSLOTTOKEN")} css ${text.includes("CSSSLOTTOKEN")} wrapped ${text.includes("WRAPSLOTTOKEN")} light ${text.includes("LIGHTKEEP")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec15-struck-spaces",
      repeats: 2,
      async run(repeat) {
        await play("dec15-glue.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        await sleep(400);
        const text = await spoken();
        const apart = /CALLSIDE\s+AFTERSIDE/.test(text);
        const path = save(`dec15-struck-spaces-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          glued: text.includes("CALLSIDEAFTERSIDE"),
          apart,
          excerpt: text.slice(0, 240),
        });
        const ok = playing.status === "playing" && apart && !text.includes("CALLSIDEAFTERSIDE");
        if (!ok) await screenshot(`dec15-struck-spaces-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "a space that lived only inside the strike still separated the words"
            : `status ${playing.status} apart ${apart} glued ${text.includes("CALLSIDEAFTERSIDE")} ${text.slice(0, 120)}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec15-strike-toggle",
      repeats: 2,
      async run(repeat) {
        await play("dec15-toggle.html", { chunkChars: 4000 });
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && /STAYTOKEN/.test(sample.word || ""), 12000);
        await evaluate(`document.getElementById("late").style.textDecoration = "line-through"`);
        await sleep(400);
        const during = await rich();
        await control("stop");
        await sleep(200);
        const stopped = await rich();
        const beforeAgain = (await requests()).length;
        await control("start", { scope: "page", from: "start" });
        const again = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        await sleep(500);
        const requestsAfter = (await requests()).slice(beforeAgain);
        await control("stop");
        const path = save(`dec15-strike-toggle-${repeat}.json`, {
          seed: SEED,
          playing: { status: playing.status, word: playing.word },
          during: { status: during.status, word: during.word, live: during.live },
          stopped: { status: stopped.status, live: stopped.live, word: stopped.word },
          again: { status: again.status, word: again.word, error: again.error },
          fresh: requestsAfter.map((entry) => entry.text).join("\n").slice(0, 400),
        });
        const fresh = requestsAfter.map((entry) => entry.text).join("\n");
        const ok = playing.status === "playing"
          && during.status === "playing"
          && during.live >= 1
          && stopped.live === 0
          && stopped.status !== "playing"
          && again.status === "playing"
          && !fresh.includes("LATETOKEN")
          && fresh.includes("STAYTOKEN");
        if (!ok) await screenshot(`dec15-strike-toggle-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "a strike added after the start left the current audio playing, and the next read left those words out"
            : `during ${during.status}/${during.live} stop ${stopped.status}/${stopped.live} again ${again.status} fresh late ${fresh.includes("LATETOKEN")} stay ${fresh.includes("STAYTOKEN")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec15-impatient",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 13);
        await setTiming({ charSeconds: 0.02, perChar: 1 });
        await applySettings({ rate: 1, chunkChars: 500, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate("dec15-struck.html");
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
            if (page.status === "error") {
              log.push("error");
              break;
            }
            if (roll < 0.18) {
              await control(page.status === "playing" ? "pause" : "resume");
              log.push("toggle");
            } else if (roll < 0.36) {
              await control("skipSentence", { delta: random() < 0.5 ? -1 : 1 });
              log.push("skip");
            } else if (roll < 0.54) {
              const rate = rates[Math.floor(random() * rates.length)];
              await control("setRate", { rate });
              log.push(`rate ${rate}`);
            } else if (roll < 0.68) {
              await ui.evaluate(`chrome.storage.local.set({ voiceId: ${JSON.stringify(random() < 0.5 ? "ara" : "eve")} })`);
              await control("settingsChanged");
              log.push("voice");
            } else if (roll < 0.82) {
              await opened.close();
              const again = await openPopup();
              opened.popup = again.popup;
              opened.close = again.close;
              log.push("reopen");
            } else {
              await clickSelector(random() < 0.5 ? "#jump1" : "#jumpold");
              log.push("click");
            }
            await sleep(100);
          }
          const mid = await rich();
          const view = await popupView(opened.popup);
          await control("stop");
          await sleep(350);
          const done = await rich();
          const after = await popupView(opened.popup);
          const text = await spoken();
          const speeds = (await requests()).map((entry) => entry.speed);
          const path = save(`dec15-impatient-${repeat}.json`, {
            seed: SEED,
            log,
            mid: { status: mid.status, word: mid.word, pitch: mid.playback?.pitchPreserving, rates: mid.rates },
            view,
            done: { status: done.status, live: done.live, word: done.word },
            after,
            speeds,
            struck: STRUCK.filter((token) => text.includes(token)),
          });
          const spokeStruck = STRUCK.filter((token) => text.includes(token));
          const ok = done.live === 0
            && done.status !== "playing"
            && done.status !== "loading"
            && !core(done.word)
            && (after.sentenceHidden || !norm(after.sentence))
            && mid.playback?.pitchPreserving !== false
            && !(mid.rates || []).some((rate) => rate !== 1)
            && !speeds.some((value) => value != null && value !== 1)
            && !spokeStruck.length
            && !text.includes(KEY)
            && !(view.message || "").includes(KEY)
            && !(after.message || "").includes(KEY);
          if (!ok) await screenshot(`dec15-impatient-${repeat}.png`).catch(() => {});
          return {
            ok,
            detail: ok
              ? `random ${log.join(", ")} left the strike unread and the voice quiet`
              : `after ${log.join(", ")} page ${done.status} live ${done.live} struck ${spokeStruck.join(",") || "none"} pitch ${mid.playback?.pitchPreserving}`,
            evidence: path,
          };
        } finally {
          await opened.close();
          await applySettings({ voiceId: "eve", apiKey: KEY });
        }
      },
    },
    {
      name: "dec15-fault-grow-closed",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ chunkChars: 2000, autoScroll: false, clickToJump: true });
        await navigate("dec15-grow.html");
        await control("start", { scope: "page", from: "start" });
        const growing = await until((sample) => sample.status === "playing" && /GROWSTAY/.test(sample.word || sample.sentence || ""), 12000);
        const before = (await requests()).length;
        await sleep(1500);
        const grewText = await spoken();
        const grew = (await requests()).length - before;
        await control("stop");
        await navigate("empty.html");
        await sleep(300);
        const left = await rich();
        await applySettings({ apiKey: "" });
        await navigate("dec15-grapheme.html");
        await control("start", { scope: "page", from: "start" });
        const missing = await until((sample) => sample.status === "error" || sample.status === "idle", 8000);
        await applySettings({ apiKey: KEY });
        await setFault("not-json", 1);
        await navigate("dec15-grapheme.html");
        await control("start", { scope: "page", from: "start" });
        const broken = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        await control("stop");
        await sleep(200);
        await setFault("hang", 2);
        await navigate("dec15-struck.html");
        const hung = await control("start", { scope: "page", from: "start" });
        await control("stop");
        await releaseHold();
        await sleep(600);
        const quiet = await rich();
        await setFault("", 0);
        await navigate("dec15-closed.html");
        await control("start", { scope: "page", from: "start" });
        const closed = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        await sleep(400);
        const closedText = await spoken();
        await control("stop");
        const leaked = JSON.stringify({ missing, broken, quiet, closed }).includes(KEY);
        const path = save(`dec15-fault-grow-${repeat}.json`, {
          seed: SEED,
          growing: growing.status,
          grew,
          growSpoken: grewText.includes("GROWTOKEN"),
          left: { status: left.status, live: left.live },
          missing: { status: missing.status, error: missing.error },
          broken: { status: broken.status, error: broken.error },
          hung: hung?.state?.status,
          quiet: { status: quiet.status, live: quiet.live, word: quiet.word },
          closed: { status: closed.status, keep: closedText.includes("CLOSEDKEEP"), old: closedText.includes("CLOSEDOLD") },
          leaked,
        });
        const ok = growing.status === "playing"
          && !grewText.includes("GROWTOKEN")
          && grew <= 3
          && left.live === 0
          && missing.status === "error"
          && !leaked
          && (broken.status === "error" || broken.status === "playing")
          && quiet.live === 0
          && quiet.status !== "playing"
          && closed.status === "playing"
          && closedText.includes("CLOSEDKEEP")
          && !closedText.includes("CLOSEDOLD");
        if (!ok) await screenshot(`dec15-fault-grow-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "growth, a missing key, a hung response, and a closed shadow all stayed in bounds"
            : `grow ${growing.status}/${grew}/${grewText.includes("GROWTOKEN")} left ${left.live} missing ${missing.status} broken ${broken.status} quiet ${quiet.status}/${quiet.live} closed ${closed.status} keep ${closedText.includes("CLOSEDKEEP")} old ${closedText.includes("CLOSEDOLD")}`,
          evidence: path,
        };
      },
    },
  ];
}
