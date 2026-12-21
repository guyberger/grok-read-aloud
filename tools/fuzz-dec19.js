/**
 * Adversarial scenarios for seed 20261219.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A newline kept by white-space, and an in-flow block box, is a sentence
 * break. A collapsed newline, display none, and font-size 0 are not.
 * A white badge on a dark chip is read, including inside a shadow, a table,
 * a flex row and a grid. A translucent chip, a photo and a gradient stay
 * read. A skipped pseudo that held whitespace, and a visible citation, leave
 * a gap. The panel keeps two lines and scrolls the spoken word into them.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 18px; }
    td, th { border: 1px solid #ccc; padding: 8px 10px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = (from, count) => Array.from({ length: count }, (_, n) => pad(from + n)).join("\n");

const photo = "data:image/gif;base64,R0lGODlhAQABAIAAAAUEAAD/yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const scrollSentence =
  "The mill stood by the pond while the keeper wrote grease and pegs into the ledger and turned the wheel until SCROLLWORD ends the note.";
const cutSentence =
  `${"the keeper writes grease and pegs into the ledger ".repeat(5)}until CUTWORD ends the long note`;

export const dec19Pages = new Map();

dec19Pages.set(
  "dec19-chip.html",
  shell(
    "Dark chip",
    `<article id="story">
      <p id="ok">OKLCHWORD <span class="ok"></span> stays on the chip.</p>
      <p id="mix">MIXWORD <span class="mix"></span> stays on the chip.</p>
      <p id="rgb">RGBWORD <span class="rgb"></span> stays on the chip.</p>
      ${pads(0, 2)}
    </article>`,
    `.ok::before { content: "OKLCHLABEL"; color: #fff; background: oklch(0.25 0 0); padding: 0 6px; }
     .mix::before { content: "MIXLABEL"; color: white; background: color-mix(in srgb, black 90%, white); padding: 0 6px; }
     .rgb::before { content: "RGBLABEL"; color: #fff; background: #111; padding: 0 6px; }`,
  ),
);

dec19Pages.set(
  "dec19-hidden.html",
  shell(
    "Hidden label",
    `<article id="story">
      <p id="filt">FILTLEFT<span class="filt"></span>FILTRIGHT stays on the line.</p>
      <p id="mask">MASKLEFT<span class="mask"></span>MASKRIGHT stays on the line.</p>
      <p id="clip">CLIPLEFT<span class="clip"></span>CLIPRIGHT stays on the line.</p>
      <p id="op">OPLEFT<span class="op"></span>OPRIGHT stays on the line.</p>
      ${pads(0, 2)}
    </article>`,
    `.filt::before { content: " FILTERSECRET"; filter: opacity(0); }
     .mask::before { content: " MASKSECRET"; mask-image: linear-gradient(transparent, transparent); -webkit-mask-image: linear-gradient(transparent, transparent); }
     .clip::before { content: " CLIPSECRET"; clip-path: inset(50%); }
     .op::before { content: " OPSECRET"; opacity: 0; }`,
  ),
);

dec19Pages.set(
  "dec19-cite.html",
  shell(
    "Citation",
    `<article id="story">
      <p id="bare">CITELEFT<span class="bare"></span>CITERIGHT stays on the line.</p>
      <p id="vis">CITEVLEFT<span class="vis"></span>CITEVRIGHT stays on the line.</p>
      ${pads(0, 2)}
    </article>`,
    `p { background: #fff; }
     .bare::before { content: "[1]"; color: #fff; background: #fff; }
     .vis::after { content: "[1]"; }`,
  ),
);

dec19Pages.set(
  "dec19-flow.html",
  shell(
    "Out of flow",
    `<article id="story">
      <p id="abs">ABSLEFT<span class="abs"></span>ABSRIGHT stays on the line.</p>
      <p id="fix">FIXLEFT<span class="fix"></span>FIXRIGHT stays on the line.</p>
      <p id="float">FLOATLEFT<span class="float"></span>FLOATRIGHT stays on the line.</p>
      <p id="block">BLOCKLEFT<span class="block"></span>BLOCKRIGHT stays on the next line.</p>
      <p id="elem">ELEMLEFT <span class="elem">ELEMNOTE</span> ELEMRIGHT stays on the line.</p>
      ${pads(0, 2)}
    </article>`,
    `.abs::before { content: "ABSNOTE"; position: absolute; }
     .fix::before { content: "FIXNOTE"; position: fixed; top: 8px; left: 8px; }
     .float::before { content: "FLOATNOTE"; float: left; }
     .block::before { content: "BLOCKNOTE"; display: block; }
     .elem { position: absolute; }`,
  ),
);

dec19Pages.set(
  "dec19-keep.html",
  shell(
    "Kept lines",
    `<article id="story">
      <p>PRELEFT<span class="pre"></span>PRERIGHT stays.</p>
      <p>LINELEFT<span class="line"></span>LINERIGHT stays.</p>
      <p>WRAPLEFT<span class="wrap"></span>WRAPRIGHT stays.</p>
      <p>BRKLEFT<span class="brk"></span>BRKRIGHT stays.</p>
      <p>NORMLEFT<span class="norm"></span>NORMRIGHT stays.</p>
      <p>GONELEFT<span class="gone"></span>GONERIGHT stays.</p>
      <p>ZEROLEFT<span class="zero"></span>ZERORIGHT stays.</p>
      <p class="lab">BEFOREWORD stays on the page.</p>
      <p>BADGEWORD <span class="badge"></span> stays.</p>
      <p>FAINTLEFT<span class="faint"></span>FAINTRIGHT stays.</p>
      <p class="grad">GRADWORD stays on the gradient.</p>
      <p class="photo">PHOTOWORD stays on the photo.</p>
      <p>GAPLEFT<span class="gap"></span>GAPRIGHT stays apart.</p>
      <p>CITEVLEFT<span class="cite"></span>CITEVRIGHT stays apart.</p>
      <table><tr><td>TDLEFT<span class="pre"></span>TDRIGHT stays in the cell.</td><td><span class="badge"></span> TDBADGEWORD stays.</td></tr></table>
      <div class="row"><span>FLEXLEFT<span class="pre"></span>FLEXRIGHT stays in the row. <span class="grad"></span></span></div>
      <div class="grid"><span>GRIDLEFT<span class="pre"></span>GRIDRIGHT stays in the cell. <span class="photo"></span></span></div>
      <div id="host"></div>
      <div id="closed"></div>
      ${pads(0, 2)}
    </article>
    <script>
      const style = '.pre::before{content:"\\\\A";white-space:pre}.badge::before{content:" SHADOWBADGE";color:#fff;background:#111;padding:0 4px}.grad::after{content:" SHADGRADLABEL";color:#fff}.photo::after{content:" SHADPHOTOLABEL";color:#fff}';
      const open = document.getElementById("host").attachShadow({ mode: "open" });
      open.innerHTML = '<style>p{background:#fff}.grad{background-image:linear-gradient(#c0392b,#2980b9)}.photo{background-image:url("${photo}")}' + style + '</style><p class="pre">SHADLEFT<span class="pre"></span>SHADRIGHT stays.</p><p class="grad">SHADGRADWORD <span class="grad"></span> stays.</p><p class="photo">SHADPHOTOWORD <span class="photo"></span> stays.</p><p>SHADBADGEWORD <span class="badge"></span> stays.</p>';
      const closed = document.getElementById("closed").attachShadow({ mode: "closed" });
      closed.innerHTML = '<style>.pre::before{content:"\\\\A";white-space:pre}</style><p>CLOSEDLEFT<span class="pre"></span>CLOSEDRIGHT stays.</p>';
    </script>`,
    `.pre::before { content: "\\A"; white-space: pre; }
     .line::before { content: "\\A"; white-space: pre-line; }
     .wrap::before { content: "\\A"; white-space: pre-wrap; }
     .brk::before { content: "\\A"; white-space: break-spaces; }
     .norm::before { content: "\\A"; white-space: normal; }
     .gone::before { content: "\\A GONEWORD"; white-space: pre; display: none; }
     .zero::before { content: "\\A ZEROWORD"; white-space: pre; font-size: 0; }
     p.lab { background: #fff; }
     p.lab::after { content: " WHITELABEL"; color: #fff; }
     .badge::before { content: "BADGELABEL"; color: #fff; background: #111; padding: 0 4px; }
     .faint::before { content: " FAINTLABEL"; color: #fff; background: rgba(255,255,255,.45); padding: 0 4px; }
     p.grad { background-image: linear-gradient(#c0392b, #2980b9); color: #fff; }
     p.grad::after { content: " GRADLABEL"; color: #fff; }
     p.photo { background-image: url("${photo}"); color: #fff; }
     p.photo::after { content: " PHOTOLABEL"; color: #fff; }
     .gap::before { content: "   "; color: #fff; }
     .cite::after { content: "[1]"; }
     .row { display: flex; }
     .grid { display: grid; }
     .row .grad::after, .grid .photo::after { content: " LAYOUTLABEL"; color: #141414; background: #ffe08a; padding: 0 4px; }`,
  ),
);

dec19Pages.set(
  "dec19-panel.html",
  shell(
    "Panel words",
    `<article id="story">
      <p id="scroll">${scrollSentence}</p>
      <p id="dup">The mill and the mill stand by the pond while the keeper watches.</p>
      <p id="emoji">The launch was great 🚀🚀🚀 and then the crew walked back across the dam.</p>
      <p id="rtl" dir="rtl" lang="ar">تعمل الطاحونة على المد مرتين في اليوم ويحافظ الحارس على العجلة.</p>
      <p id="cjk" lang="zh">潮磨每天转两回，看守人在木轮干裂之前把它收好。</p>
      <p id="cut">${cutSentence}</p>
      ${pads(0, 2)}
    </article>`,
  ),
);

export function dec19Scenarios(ctx) {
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
    requests,
    save,
    screenshot,
    evaluate,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    mulberry32,
    article,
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
    await popup.send("Emulation.setDeviceMetricsOverride", {
      width: 360,
      height: 640,
      deviceScaleFactor: 1,
      mobile: false,
    }).catch(() => {});
    return {
      popup,
      async close() {
        await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
        popup.close();
      },
    };
  }

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function play(name, settings) {
    await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.03 });
    await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en", ...settings });
    await navigate(name);
  }

  function pair(text, left, right) {
    const at = text.indexOf(left);
    if (at < 0) return { window: "", glued: false, gapped: false, split: false };
    const rest = text.slice(at + left.length);
    const next = rest.indexOf(right);
    const between = next < 0 ? "" : rest.slice(0, next);
    const window = text.slice(at, at + left.length + Math.max(next, 0) + right.length).replace(/\n/g, "\\n");
    return {
      window,
      glued: next >= 0 && between === "",
      gapped: next >= 0 && !between.includes("\n") && /\s/u.test(between),
      split: next >= 0 && between.includes("\n"),
    };
  }

  async function tops(id, left, right) {
    return evaluate(`(() => {
      const root = document.getElementById(${JSON.stringify(id)});
      if (!root) return null;
      const find = (token) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const at = node.data.indexOf(token);
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + token.length);
          const rect = range.getClientRects()[0];
          return rect ? { top: Math.round(rect.top), left: Math.round(rect.left), right: Math.round(rect.right) } : null;
        }
        return null;
      };
      const a = find(${JSON.stringify(left)});
      const b = find(${JSON.stringify(right)});
      return { a, b, apart: Boolean(a && b && Math.abs(a.top - b.top) > 4), same: Boolean(a && b && Math.abs(a.top - b.top) <= 4) };
    })()`);
  }

  return [
    {
      name: "dec19-oklch-chip",
      repeats: 2,
      async run(repeat) {
        await play("dec19-chip.html");
        const view = await evaluate(`(() => {
          const read = (selector) => {
            const el = document.querySelector(selector);
            const style = el ? getComputedStyle(el, "::before") : null;
            return style ? { content: style.content, color: style.color, bg: style.backgroundColor } : null;
          };
          return { ok: read(".ok"), mix: read(".mix"), rgb: read(".rgb") };
        })()`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(300);
        const text = await spoken();
        await control("stop");
        const shot = await screenshot(`dec19-oklch-chip-${repeat}.png`).catch(() => "");
        const path = save(`dec19-oklch-chip-${repeat}.json`, {
          seed: SEED, status: playing.status, view, spoken: text.slice(0, 500), shot,
        });
        const ok = playing.status === "playing"
          && text.includes("OKLCHWORD")
          && text.includes("OKLCHLABEL")
          && text.includes("MIXLABEL")
          && text.includes("RGBLABEL")
          && String(view.ok?.bg || "").includes("oklch")
          && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "a white label on a dark oklch chip and a color() chip was spoken"
            : `status ${playing.status} oklch ${text.includes("OKLCHLABEL")} mix ${text.includes("MIXLABEL")} rgb ${text.includes("RGBLABEL")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec19-hidden-label",
      repeats: 2,
      async run(repeat) {
        await play("dec19-hidden.html");
        const lines = await tops("filt", "FILTLEFT", "FILTRIGHT");
        const view = await evaluate(`(() => {
          const read = (selector) => {
            const el = document.querySelector(selector);
            const style = el ? getComputedStyle(el, "::before") : null;
            return style ? { content: style.content, filter: style.filter, mask: style.webkitMaskImage || style.maskImage, clip: style.clipPath, opacity: style.opacity } : null;
          };
          return { filt: read(".filt"), mask: read(".mask"), clip: read(".clip"), op: read(".op") };
        })()`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(300);
        const text = await spoken();
        await control("stop");
        const shot = await screenshot(`dec19-hidden-label-${repeat}.png`).catch(() => "");
        const gap = lines?.a && lines?.b ? lines.b.left - lines.a.right : 0;
        const path = save(`dec19-hidden-label-${repeat}.json`, {
          seed: SEED, status: playing.status, lines, gap, view, spoken: text.slice(0, 500), shot,
        });
        const ok = playing.status === "playing"
          && !text.includes("FILTERSECRET")
          && !text.includes("MASKSECRET")
          && !text.includes("CLIPSECRET")
          && !text.includes("OPSECRET")
          && gap > 8
          && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "a filter, a mask and a clip left the label unspoken, and the words stayed apart"
            : `status ${playing.status} filter ${text.includes("FILTERSECRET")} mask ${text.includes("MASKSECRET")} clip ${text.includes("CLIPSECRET")} opacity ${text.includes("OPSECRET")} gap ${gap}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec19-cite-gap",
      repeats: 2,
      async run(repeat) {
        await play("dec19-cite.html");
        const lines = await tops("bare", "CITELEFT", "CITERIGHT");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(300);
        const text = await spoken();
        await control("stop");
        const shot = await screenshot(`dec19-cite-gap-${repeat}.png`).catch(() => "");
        const bare = pair(text, "CITELEFT", "CITERIGHT");
        const vis = pair(text, "CITEVLEFT", "CITEVRIGHT");
        const path = save(`dec19-cite-gap-${repeat}.json`, {
          seed: SEED, status: playing.status, lines, bare, vis, spoken: text.slice(0, 400), shot,
        });
        const ok = playing.status === "playing"
          && bare.gapped
          && !bare.glued
          && vis.gapped
          && !text.includes("[1]")
          && lines?.same
          && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "a white citation and a visible citation both kept the words apart"
            : `glued ${bare.glued} gap ${bare.gapped} visible ${vis.gapped} same ${lines?.same}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec19-out-of-flow",
      repeats: 2,
      async run(repeat) {
        await play("dec19-flow.html");
        const abs = await tops("abs", "ABSLEFT", "ABSRIGHT");
        const fix = await tops("fix", "FIXLEFT", "FIXRIGHT");
        const floated = await tops("float", "FLOATLEFT", "FLOATRIGHT");
        const block = await tops("block", "BLOCKLEFT", "BLOCKRIGHT");
        const elem = await tops("elem", "ELEMLEFT", "ELEMRIGHT");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(300);
        const text = await spoken();
        await control("stop");
        const shot = await screenshot(`dec19-out-of-flow-${repeat}.png`).catch(() => "");
        const absPair = pair(text, "ABSLEFT", "ABSRIGHT");
        const fixPair = pair(text, "FIXLEFT", "FIXRIGHT");
        const floatPair = pair(text, "FLOATLEFT", "FLOATRIGHT");
        const blockPair = pair(text, "BLOCKLEFT", "BLOCKRIGHT");
        const elemPair = pair(text, "ELEMLEFT", "ELEMRIGHT");
        const path = save(`dec19-out-of-flow-${repeat}.json`, {
          seed: SEED, status: playing.status, abs, fix, floated, block, elem,
          absPair, fixPair, floatPair, blockPair, elemPair, spoken: text.slice(0, 700), shot,
        });
        const ok = playing.status === "playing"
          && abs?.same && absPair.gapped && !absPair.split
          && fix?.same && fixPair.gapped && !fixPair.split
          && floated?.same && floatPair.gapped && !floatPair.split
          && block?.apart && blockPair.split
          && elem?.same && !elemPair.split
          && text.includes("ABSNOTE")
          && text.includes("FIXNOTE")
          && text.includes("FLOATNOTE")
          && text.includes("ELEMNOTE")
          && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "a floated and an absolute label stayed in the sentence the words share"
            : `abs ${abs?.same}/${absPair.split} fix ${fix?.same}/${fixPair.split} float ${floated?.same}/${floatPair.split} block ${block?.apart}/${blockPair.split} elem ${elem?.same}/${elemPair.split}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec19-kept-lines",
      async run() {
        await play("dec19-keep.html");
        const pre = await tops("story", "PRELEFT", "PRERIGHT");
        const norm = await tops("story", "NORMLEFT", "NORMRIGHT");
        const td = await tops("story", "TDLEFT", "TDRIGHT");
        const flex = await tops("story", "FLEXLEFT", "FLEXRIGHT");
        const grid = await tops("story", "GRIDLEFT", "GRIDRIGHT");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        const shadow = await evaluate(`(() => {
          const doc = globalThis.__readAloud?.extract?.extract?.("page");
          const body = doc?.text || "";
          const host = document.getElementById("host");
          const badge = host?.shadowRoot?.querySelector(".badge");
          const badgeStyle = badge ? getComputedStyle(badge, "::before") : null;
          return {
            body,
            badge: badgeStyle ? { content: badgeStyle.content, bg: badgeStyle.backgroundColor, color: badgeStyle.color } : null,
          };
        })()`);
        await control("stop");
        const full = shadow.body || text;
        const expectSplit = ["PRELEFT", "PRERIGHT", "LINELEFT", "LINERIGHT", "WRAPLEFT", "WRAPRIGHT", "BRKLEFT", "BRKRIGHT", "TDLEFT", "TDRIGHT", "FLEXLEFT", "FLEXRIGHT", "GRIDLEFT", "GRIDRIGHT", "SHADLEFT", "SHADRIGHT", "CLOSEDLEFT", "CLOSEDRIGHT"];
        const problems = [];
        for (let i = 0; i < expectSplit.length; i += 2) {
          const seen = pair(full, expectSplit[i], expectSplit[i + 1]);
          if (!seen.split || seen.glued) problems.push(`${expectSplit[i]} ${seen.window}`);
        }
        if (!pair(text, "PRELEFT", "PRERIGHT").split) problems.push("request dropped the opening break");
        if (pair(full, "NORMLEFT", "NORMRIGHT").split) problems.push("collapsed newline split");
        if (pair(full, "GONELEFT", "GONERIGHT").split || full.includes("GONEWORD")) problems.push("display none");
        if (pair(full, "ZEROLEFT", "ZERORIGHT").split || full.includes("ZEROWORD")) problems.push("font size zero");
        if (full.includes("WHITELABEL")) problems.push("white label");
        if (!full.includes("BEFOREWORD")) problems.push("dropped the labelled word");
        for (const token of ["BADGELABEL", "FAINTLABEL", "GRADLABEL", "PHOTOLABEL", "SHADOWBADGE", "SHADGRADLABEL", "SHADPHOTOLABEL", "LAYOUTLABEL"]) {
          if (!full.includes(token)) problems.push(`dropped ${token}`);
        }
        if (!pair(full, "GAPLEFT", "GAPRIGHT").gapped || pair(full, "GAPLEFT", "GAPRIGHT").glued) problems.push("whitespace gap");
        if (!pair(full, "CITEVLEFT", "CITEVRIGHT").gapped || full.includes("[1]")) problems.push("visible citation");
        const path = save("dec19-kept-lines.json", {
          seed: SEED, status: playing.status, problems, pre, norm, td, flex, grid, badge: shadow.badge, spoken: text.slice(0, 400), extracted: full.slice(-400),
        });
        const ok = playing.status === "playing" && problems.length === 0 && !text.includes(KEY);
        if (!ok) await screenshot("dec19-kept-lines.png").catch(() => {});
        return {
          ok,
          detail: ok ? "kept breaks, chips, and gaps matched the page" : problems.join("; ") || `status ${playing.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec19-panel-scroll",
      repeats: 2,
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.04 });
        await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("dec19-panel.html");
        await evaluate(`(() => {
          const Real = globalThis.MediaMetadata;
          globalThis.__metaWrites = 0;
          if (typeof Real !== "function") return;
          globalThis.MediaMetadata = function MediaMetadata(data) {
            globalThis.__metaWrites += 1;
            return new Real(data);
          };
        })()`);
        const opened = await openPopup();
        try {
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
          const early = [];
          const deadline = Date.now() + 1500;
          while (Date.now() < deadline && early.length < 3) {
            const panel = await opened.popup.evaluate(`(() => {
              const box = document.getElementById("sentence");
              const word = box && box.querySelector(".sentence__word");
              if (!box || !word) return null;
              const view = box.getBoundingClientRect();
              const mark = word.getBoundingClientRect();
              return {
                mark: word.textContent,
                before: word.previousSibling ? word.previousSibling.textContent : "",
                scroll: box.scrollTop,
                height: Math.round(view.height),
                scrollHeight: box.scrollHeight,
                inside: view.height > 0 && mark.height > 0 && mark.top >= view.top - 2 && mark.bottom <= view.bottom + 2,
                sentence: box.textContent,
              };
            })()`);
            if (panel && early.at(-1)?.mark !== panel.mark) early.push(panel);
            await sleep(80);
          }
          await control("setRate", { rate: 2 });
          let scrolled = null;
          let lastPanel = null;
          for (let i = 0; i < 80 && !scrolled; i += 1) {
            const panel = await opened.popup.evaluate(`(() => {
              const box = document.getElementById("sentence");
              const word = box && box.querySelector(".sentence__word");
              if (!box || !word) return null;
              const view = box.getBoundingClientRect();
              const mark = word.getBoundingClientRect();
              return {
                mark: word.textContent,
                scroll: box.scrollTop,
                height: Math.round(view.height),
                scrollHeight: box.scrollHeight,
                inside: mark.top >= view.top - 2 && mark.bottom <= view.bottom + 2,
                above: Math.round(mark.top - view.top),
                sentence: box.textContent,
              };
            })()`);
            if (panel) lastPanel = panel;
            if (panel && panel.scroll > 0 && panel.inside && panel.above > 2) scrolled = panel;
            else await sleep(80);
          }
          const metaMid = await evaluate(`globalThis.__metaWrites || 0`);
          await opened.close();
          const reopened = await openPopup();
          await sleep(250);
          const again = await reopened.popup.evaluate(`(() => {
            const box = document.getElementById("sentence");
            const word = box && box.querySelector(".sentence__word");
            if (!box || !word) return { mark: "", scroll: box ? box.scrollTop : 0, inside: false, height: box ? Math.round(box.getBoundingClientRect().height) : 0, sentence: box ? box.textContent : "" };
            const view = box.getBoundingClientRect();
            const mark = word.getBoundingClientRect();
            return {
              mark: word.textContent,
              scroll: box.scrollTop,
              height: Math.round(view.height),
              inside: mark.top >= view.top - 2 && mark.bottom <= view.bottom + 2,
              sentence: box.textContent,
            };
          })()`);
          const snap = await evaluate(`(() => {
            const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
            const mark = snap.sentenceWord;
            return { slice: mark && snap.sentence ? snap.sentence.slice(mark.start, mark.end) : "", status: snap.status, sentence: snap.sentence || "" };
          })()`);
          let onCut = false;
          for (let i = 0; i < 8 && !onCut; i += 1) {
            await control("skipSentence", { delta: 1 });
            await sleep(180);
            const sentence = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().sentence || ""`);
            if (sentence.includes("pegs into the ledger the keeper")) onCut = true;
          }
          await control("setRate", { rate: 1.5 });
          let past = null;
          let lastCut = null;
          for (let i = 0; i < 200 && !past; i += 1) {
            const seen = await evaluate(`(() => {
              const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
              const highlight = CSS.highlights?.get?.("read-aloud-word");
              let word = "";
              if (highlight) for (const range of highlight) word += range.toString();
              return { sentence: snap.sentence || "", mark: snap.sentenceWord, status: snap.status, word };
            })()`);
            lastCut = seen;
            if (seen.word === "CUTWORD" && seen.sentence.endsWith("…") && !seen.sentence.includes("CUTWORD") && !seen.mark) past = seen;
            else await sleep(40);
          }
          const rates = await evaluate(`globalThis.__rates ? globalThis.__rates.slice() : []`);
          const pitch = await evaluate(`globalThis.__readAloud?.reader?.playback?.() ?? null`);
          await control("stop");
          await sleep(200);
          const stopped = await evaluate(`(() => {
            const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
            const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
            return { live, status: snap.status, sentence: snap.sentence || "" };
          })()`);
          const speeds = (await requests()).map((entry) => entry.speed);
          const split = [...early, scrolled, again].some((entry) => entry && /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(entry.mark || ""));
          const openingHeld = early.some((entry) => entry.scroll === 0 && entry.inside && entry.sentence.indexOf(entry.mark) < 70);
          const scrolledOk = Boolean(scrolled)
            && scrolled.scroll > 0
            && scrolled.inside
            && scrolled.above > 2
            && scrolled.scrollHeight > scrolled.height + 4
            && !scrolled.sentence.includes("…");
          const quiet = stopped.live === 0 && stopped.status !== "playing" && stopped.sentence === "";
          const pitchOk = pitch?.pitchPreserving !== false && !(rates || []).some((rate) => rate !== 1) && speeds.every((value) => value == null || value === 1);
          const cutOk = Boolean(past) && past.mark == null && past.word !== "…" && !String(past.sentence).includes(past.word);
          const reopenedOk = again.inside && again.mark && (again.mark === snap.slice || again.sentence.includes(again.mark));
          const path = save(`dec19-panel-scroll-${repeat}.json`, {
            seed: SEED, status: playing.status, early, scrolled, lastPanel, onCut, past, lastCut, metaMid, again, snap, stopped,
          });
          const metaOk = metaMid >= 1 && metaMid <= 3;
          const ok = playing.status === "playing" && openingHeld && scrolledOk && quiet && pitchOk && metaOk && cutOk && reopenedOk && !split;
          if (!ok) await screenshot(`dec19-panel-scroll-${repeat}.png`).catch(() => {});
          await reopened.close();
          return {
            ok,
            detail: ok
              ? `the panel scrolled to ${scrolled.mark} and left ${past.word} unmarked`
              : `opening ${openingHeld} scroll ${scrolledOk} cut ${cutOk} meta ${metaMid} reopen ${reopenedOk} quiet ${quiet} pitch ${pitchOk} split ${split}`,
            evidence: path,
          };
        } finally {
          await opened.close().catch(() => {});
        }
      },
    },
    {
      name: "dec19-sweep",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 17);
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ rate: 1, chunkChars: 500, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate("dec19-panel.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        const log = [];
        for (let i = 0; i < 6; i += 1) {
          const roll = random();
          if (roll < 0.25) {
            const sample = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().status`);
            await control(sample === "playing" ? "pause" : "resume");
            log.push(sample === "playing" ? "pause" : "resume");
          } else if (roll < 0.5) {
            await control("skipSentence", { delta: random() < 0.5 ? -1 : 1 });
            log.push("skip");
          } else if (roll < 0.75) {
            const rate = [0.75, 1, 1.5, 2][Math.floor(random() * 4)];
            await control("setRate", { rate });
            log.push(`rate ${rate}`);
          } else {
            await control("settingsChanged");
            log.push("settings");
          }
          await sleep(80);
        }
        const hovered = await evaluate(`(() => {
          const node = document.querySelector("#scroll");
          const rect = node.getBoundingClientRect();
          return { x: Math.round(rect.left + 24), y: Math.round(rect.top + 8), top: rect.top };
        })()`);
        if (hovered.top > 600) await evaluate(`document.querySelector("#scroll").scrollIntoView({ block: "center" })`);
        // The random walk may have paused. The hand is only present while
        // playing or loading, so the check resumes first, then pauses.
        const beforePoint = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().status`);
        if (beforePoint !== "playing" && beforePoint !== "loading") {
          await control("resume");
          await until((sample) => sample.status === "playing" || sample.status === "loading", 8000);
        }
        const point = await evaluate(`(() => {
          const rect = document.querySelector("#scroll").getBoundingClientRect();
          return { x: Math.round(rect.left + 24), y: Math.round(rect.top + 8) };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
        await sleep(150);
        const cursor = await evaluate(`(() => {
          const status = globalThis.__readAloud?.reader?.snapshot?.().status;
          return { status, jump: Boolean(document.querySelector("[data-read-aloud-jump]")) };
        })()`);
        await control("pause");
        await sleep(150);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
        await sleep(100);
        const pausedCursor = await evaluate(`Boolean(document.querySelector("[data-read-aloud-jump]"))`);
        const mid = await evaluate(`(() => {
          const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
          return { status: snap.status, error: snap.error || "", pitch: globalThis.__readAloud?.reader?.playback?.() ?? null, rates: globalThis.__rates ? globalThis.__rates.slice() : [] };
        })()`);
        await control("stop");
        await sleep(150);
        const done = await evaluate(`(() => {
          const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
          return { live, status: globalThis.__readAloud?.reader?.snapshot?.().status };
        })()`);
        await article.send("Page.reload", { ignoreCache: true });
        await sleep(400);
        await setFault("not-json", 1);
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const broken = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        await control("stop");
        await setFault("", 0);
        await applySettings({ apiKey: "" });
        await navigate("empty.html");
        await control("start", { scope: "page", from: "start" });
        const empty = await until((sample) => sample.status === "error" || sample.status === "idle" || sample.notice || sample.status === "playing", 8000);
        await control("stop");
        await applySettings({ apiKey: KEY });
        const speeds = (await requests()).map((entry) => entry.speed);
        const count = (await requests()).length;
        const path = save(`dec19-sweep-${repeat}.json`, {
          seed: SEED, log, cursor, pausedCursor, mid, done, broken: { status: broken.status, error: broken.error }, empty: { status: empty.status, error: empty.error, notice: empty.notice }, speeds, count,
        });
        const ok = playing.status === "playing"
          && done.live === 0
          && done.status !== "playing"
          && cursor.jump
          && !pausedCursor
          && mid.pitch?.pitchPreserving !== false
          && !(mid.rates || []).some((rate) => rate !== 1)
          && speeds.every((value) => value == null || value === 1)
          && count < 40
          && !String(mid.error || "").includes(KEY)
          && !String(broken.error || "").includes(KEY)
          && !String(empty.error || "").includes(KEY);
        if (!ok) await screenshot(`dec19-sweep-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? `random ${log.join(", ")} kept the hand cursor to the playing read`
            : `cursor ${cursor.jump}/${pausedCursor} done ${done.status}/${done.live} broken ${broken.status} empty ${empty.status} requests ${count}`,
          evidence: path,
        };
      },
    },
  ];
}
