/**
 * Adversarial scenarios for seed 20270101.
 * Product code is not involved: these only drive the packaged extension.
 *
 * Overlay, color-burn, and soft-light erase a line on a white page, and so
 * do hue, saturation, and color. An ancestor overlay and an overlay label
 * do the same. A clip list drops a color that still shows through a missed
 * image, and a white gradient in a list is still read. A filter that washes
 * a stroke or a shadow is ignored. An SVG flood, transfer, or screen blend
 * that clears the glyphs is still read. A covering control beside each case
 * still has to pass.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/28px Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px/1.4 system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 860px; margin: 16px auto; padding: 0 16px 40px; background: #fff; }
    p { margin: 0 0 12px; }
    .row { border-left: 8px solid #c0392b; margin: 0 0 12px; padding: 2px 0 2px 10px; }
    .box { padding: 48px; width: 520px; box-sizing: border-box; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = () => `${pad(0)}\n${pad(1)}`;

const row = (cls, text) => `<div class="row"><p class="${cls}">${text}</p></div>`;

const ink =
  "color:transparent;-webkit-text-fill-color:transparent;background-color:transparent;";

export const jan1Pages = new Map();

jan1Pages.set(
  "jan1-blend.html",
  shell(
    "Blend modes",
    `<article id="story">
      ${row("overlay", "OVLAYQ overlay erases this line.")}
      ${row("burn", "COLBRNQ color burn erases this line.")}
      ${row("soft", "SOFTLTQ soft light erases this line.")}
      ${row("hard", "HARDLTQ hard light keeps this line.")}
      ${row("screen", "SCRNCTL screen stays unspoken.")}
      ${row("mul", "MULCTLQ multiply keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.overlay { mix-blend-mode: overlay; }
     .burn { mix-blend-mode: color-burn; }
     .soft { mix-blend-mode: soft-light; }
     .hard { mix-blend-mode: hard-light; }
     .screen { mix-blend-mode: screen; }
     .mul { mix-blend-mode: multiply; }`,
  ),
);

jan1Pages.set(
  "jan1-hsl.html",
  shell(
    "Non-separable blends",
    `<article id="story">
      ${row("hue", "HUEMODQ hue blend erases this line.")}
      ${row("sat", "SATMODQ saturation blend erases this line.")}
      ${row("color", "COLMODQ color blend erases this line.")}
      ${row("lum", "LUMMODQ luminosity keeps this line.")}
      ${row("screen", "SCRNHSL screen stays unspoken.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.hue { mix-blend-mode: hue; }
     .sat { mix-blend-mode: saturation; }
     .color { mix-blend-mode: color; }
     .lum { mix-blend-mode: luminosity; }
     .screen { mix-blend-mode: screen; }`,
  ),
);

jan1Pages.set(
  "jan1-ancestor.html",
  shell(
    "Ancestor overlay",
    `<article id="story">
      <div class="row"><div class="ovl"><p class="card">ANCOVLQ an ancestor overlay erases this line.</p></div></div>
      <div class="row"><div class="scr"><p class="card">ANCSCRQ an ancestor screen stays unspoken.</p></div></div>
      <p>ANCKEEP a plain line stays beside it.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.ovl { mix-blend-mode: overlay; }
     .scr { mix-blend-mode: screen; }
     .card { background: #fff; color: #141414; margin: 0; }`,
  ),
);

jan1Pages.set(
  "jan1-label.html",
  shell(
    "Overlay label",
    `<article id="story">
      <p>HOSTOVL <span class="ovl"></span> KEEPOVL stays beside the label.</p>
      <p>HOSTSCR <span class="scr"></span> KEEPSCR stays beside the label.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.ovl::before { content: " LABOVLQ"; color: #141414; mix-blend-mode: overlay; }
     .scr::before { content: " LABSCRQ"; color: #141414; mix-blend-mode: screen; }`,
  ),
);

jan1Pages.set(
  "jan1-list.html",
  shell(
    "Clip list",
    `<article id="story">
      <p class="box gap">GAPCOLQ a missed band still shows the color.</p>
      <p class="box one">GAPONEQ a single clip still shows the color.</p>
      <div class="row"><p class="wlist">WHTLSTQ a white clip list draws nothing.</p></div>
      <div class="row"><p class="wone">WHTONEQ a single white clip stays unspoken.</p></div>
      <p class="dlist">DRKLSTQ a dark clip list keeps this line.</p>
      <p class="wred">WHTREDQ white letters on a red field.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.gap { ${ink} background-color: #141414; background-image: linear-gradient(#e74c3c 0 8px, transparent 8px), linear-gradient(transparent, transparent); background-size: 100% 100px, 100% 100%; background-repeat: no-repeat; background-clip: text, text; -webkit-background-clip: text, text; }
     .one { ${ink} background-color: #141414; background-image: linear-gradient(#e74c3c 0 10px, transparent 10px); background-size: 100% 100%; background-repeat: no-repeat; background-clip: text; -webkit-background-clip: text; }
     .wlist, .wone, .dlist, .wred { color: transparent; -webkit-text-fill-color: transparent; background-repeat: no-repeat; background-size: 100% 100%; }
     .wlist { ${ink} background-image: linear-gradient(#fff, #fff); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; }
     .wone { ${ink} background-image: linear-gradient(#fff, #fff); background-clip: text; -webkit-background-clip: text; }
     .dlist { ${ink} background-image: linear-gradient(#141414, #141414); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; }
     .wred { ${ink} background-image: linear-gradient(#fff, #fff), linear-gradient(#c0392b, #c0392b); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; }`,
  ),
);

jan1Pages.set(
  "jan1-stroke.html",
  shell(
    "Washed stroke",
    `<article id="story">
      ${row("inv", "STKINVQ an inverted stroke draws nothing.")}
      ${row("brt", "STKBRTQ a bright stroke draws nothing.")}
      ${row("dark", "STKDRKQ a dark stroke keeps this line.")}
      ${row("fill", "FILSTKQ a bright fill stays unspoken.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.inv { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #000; filter: invert(1); }
     .brt { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #333; filter: brightness(40); }
     .dark { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #141414; }
     .fill { color: #222; filter: brightness(40); }`,
  ),
);

jan1Pages.set(
  "jan1-shadow.html",
  shell(
    "Washed shadow",
    `<article id="story">
      ${row("inv", "SHDINVQ an inverted shadow draws nothing.")}
      ${row("brt", "SHDBRTQ a bright shadow draws nothing.")}
      ${row("dark", "SHDDRKQ a dark shadow keeps this line.")}
      ${row("fill", "FILSHDQ a bright fill stays unspoken.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.inv { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #000; filter: invert(1); }
     .brt { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #333; filter: brightness(40); }
     .dark { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #141414; }
     .fill { color: #222; filter: brightness(40); }`,
  ),
);

const svg = (filters) =>
  `<svg width="0" height="0" style="position:absolute">${filters}</svg>`;

jan1Pages.set(
  "jan1-flood.html",
  shell(
    "SVG flood",
    `<article id="story">
      ${svg(`<filter id="flood" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" flood-opacity="1"/></filter>
        <filter id="white"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>
        <filter id="disc" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#c0392b" result="f"/><feComposite in="f" in2="SourceGraphic" operator="in"/></filter>`)}
      ${row("flood", "FEFLODQ a flood filter clears this line.")}
      ${row("mat", "FEMATWQ a white matrix stays unspoken.")}
      ${row("disc", "FEDSCQ a flood cut to the glyphs stays.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.flood { filter: url(#flood); }
     .mat { filter: url(#white); }
     .disc { filter: url(#disc); }`,
  ),
);

jan1Pages.set(
  "jan1-xfer.html",
  shell(
    "SVG transfer",
    `<article id="story">
      ${svg(`<filter id="xfer" x="0" y="0" width="100%" height="100%"><feComponentTransfer><feFuncR type="linear" slope="0" intercept="1"/><feFuncG type="linear" slope="0" intercept="1"/><feFuncB type="linear" slope="0" intercept="1"/></feComponentTransfer></filter>
        <filter id="fade" x="0" y="0" width="100%" height="100%"><feComponentTransfer><feFuncA type="linear" slope="0" intercept="0"/></feComponentTransfer></filter>
        <filter id="keep" x="0" y="0" width="100%" height="100%"><feComponentTransfer><feFuncR type="linear" slope="1" intercept="0"/><feFuncG type="linear" slope="1" intercept="0"/><feFuncB type="linear" slope="1" intercept="0"/></feComponentTransfer></filter>`)}
      ${row("xfer", "FEXFERQ a transfer paints this line white.")}
      ${row("fade", "FEFADEQ a transfer clears this line.")}
      ${row("keep", "FEXKEPQ an identity transfer keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.xfer { filter: url(#xfer); }
     .fade { filter: url(#fade); }
     .keep { filter: url(#keep); }`,
  ),
);

jan1Pages.set(
  "jan1-sblend.html",
  shell(
    "SVG blend",
    `<article id="story">
      ${svg(`<filter id="screen" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feBlend in="SourceGraphic" in2="f" mode="screen"/></filter>
        <filter id="mul" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feBlend in="SourceGraphic" in2="f" mode="multiply"/></filter>`)}
      ${row("screen", "FEBLNDQ a filter screens this line away.")}
      ${row("mul", "FEBMULQ a filter multiply keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.screen { filter: url(#screen); }
     .mul { filter: url(#mul); }`,
  ),
);

jan1Pages.set(
  "jan1-walk.html",
  shell(
    "Impatient walk",
    `<article id="story">
      <h1>How the keeper walks the sluice</h1>
      <p>J1ONE the first beat names the sluice, the pond, and the wheel that empties it.</p>
      <p>J1TWO the second beat names the pegs, the grease, and the ledger on the desk.</p>
      <p>J1THR the third beat names the brake, the gudgeon, and the elm bucket.</p>
      ${pads()}
    </article>`,
  ),
);

export function jan1Scenarios(ctx) {
  const { KEY, SEED, applySettings, navigate, control, until, sleep, setTiming, resetMock, requests, save, screenshot } = ctx;

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  function has(text, token) {
    return text.includes(token);
  }

  async function readPage(name) {
    await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.004 });
    await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
    await navigate(name);
    await control("start", { scope: "page", from: "start" });
    const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
    let text = "";
    for (let i = 0; i < 50; i += 1) {
      text = await spoken();
      if (text.includes("Pad 1.")) break;
      await sleep(120);
    }
    await control("stop");
    return { playing, text };
  }

  function caseScenario(name, bug, page, check) {
    return {
      name,
      bug,
      async run(repeat) {
        const { playing, text } = await readPage(page);
        const shot = await screenshot(`${name}-${repeat}.png`).catch(() => "");
        const extra = await check(text);
        const path = save(`${name}-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 4000),
          shot,
          ...extra.dump,
        });
        const ok = playing.status === "playing" && extra.ok && !has(text, KEY);
        return {
          ok,
          detail: ok ? extra.pass : `${extra.fail} status ${playing.status}`,
          evidence: path,
        };
      },
    };
  }

  const open = (text) => has(text, "PADOPEN");
  const heard = (text, tokens) => tokens.filter((token) => has(text, token));

  const BLEND = "Overlay, color-burn, and soft-light erase the glyphs and are still read aloud";
  const HSL = "Hue, saturation, and color blends erase the glyphs and are still read aloud";
  const ANCESTOR = "An ancestor overlay erases the line and it is still read aloud";
  const LABEL = "A generated overlay label is still read aloud";
  const GAP = "A clip list leaves the color that shows through a missed image unread";
  const WHITE = "A white gradient in a clip list is still read on a white page";
  const STROKE = "A filter that washes a stroke white is still read aloud";
  const SHADOW = "A filter that washes a shadow white is still read aloud";
  const FLOOD = "An SVG flood that paints white is still read aloud";
  const XFER = "An SVG transfer that clears the glyphs is still read aloud";
  const SBLEND = "An SVG blend that screens the glyphs white is still read aloud";

  return [
    caseScenario("jan1-blend", BLEND, "jan1-blend.html", (text) => {
      const erased = ["OVLAYQ", "COLBRNQ", "SOFTLTQ"];
      const got = heard(text, erased);
      return {
        ok: got.length === erased.length && has(text, "HARDLTQ") && open(text),
        pass: "read the blends that erase the glyphs and kept hard light",
        fail: `heard ${got.join(",") || "none"} hard ${has(text, "HARDLTQ")} open ${open(text)}`,
        dump: { heard: got },
      };
    }),
    caseScenario("jan1-blend-keep", "", "jan1-blend.html", (text) => ({
      ok: !has(text, "SCRNCTL") && has(text, "MULCTLQ") && has(text, "HARDLTQ") && open(text),
      pass: "left screen unspoken and kept multiply and hard light",
      fail: `screen ${has(text, "SCRNCTL")} mul ${has(text, "MULCTLQ")} hard ${has(text, "HARDLTQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-hsl", HSL, "jan1-hsl.html", (text) => {
      const erased = ["HUEMODQ", "SATMODQ", "COLMODQ"];
      const got = heard(text, erased);
      return {
        ok: got.length === erased.length && has(text, "LUMMODQ") && open(text),
        pass: "read the non-separable blends and kept luminosity",
        fail: `heard ${got.join(",") || "none"} lum ${has(text, "LUMMODQ")} open ${open(text)}`,
        dump: { heard: got },
      };
    }),
    caseScenario("jan1-hsl-keep", "", "jan1-hsl.html", (text) => ({
      ok: !has(text, "SCRNHSL") && has(text, "LUMMODQ") && open(text),
      pass: "left screen unspoken and kept luminosity",
      fail: `screen ${has(text, "SCRNHSL")} lum ${has(text, "LUMMODQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-ancestor", ANCESTOR, "jan1-ancestor.html", (text) => ({
      ok: has(text, "ANCOVLQ") && has(text, "ANCKEEP") && open(text),
      pass: "read the ancestor overlay and kept the plain line",
      fail: `overlay ${has(text, "ANCOVLQ")} keep ${has(text, "ANCKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-ancestor-keep", "", "jan1-ancestor.html", (text) => ({
      ok: !has(text, "ANCSCRQ") && has(text, "ANCKEEP") && open(text),
      pass: "left the ancestor screen unspoken and kept the plain line",
      fail: `screen ${has(text, "ANCSCRQ")} keep ${has(text, "ANCKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-label", LABEL, "jan1-label.html", (text) => ({
      ok: has(text, "LABOVLQ") && has(text, "HOSTOVL") && has(text, "KEEPOVL") && open(text),
      pass: "read the overlay label and kept the host words",
      fail: `label ${has(text, "LABOVLQ")} host ${has(text, "HOSTOVL")} keep ${has(text, "KEEPOVL")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-label-keep", "", "jan1-label.html", (text) => ({
      ok: !has(text, "LABSCRQ") && has(text, "HOSTSCR") && has(text, "KEEPSCR") && open(text),
      pass: "left the screen label unspoken and kept the host words",
      fail: `label ${has(text, "LABSCRQ")} host ${has(text, "HOSTSCR")} keep ${has(text, "KEEPSCR")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-gap", GAP, "jan1-list.html", (text) => ({
      ok: !has(text, "GAPCOLQ") && has(text, "GAPONEQ") && has(text, "DRKLSTQ") && open(text),
      pass: "left the clip-list color unread and kept the single clip",
      fail: `gap ${has(text, "GAPCOLQ")} one ${has(text, "GAPONEQ")} dark ${has(text, "DRKLSTQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-wlist", WHITE, "jan1-list.html", (text) => ({
      ok: has(text, "WHTLSTQ") && has(text, "DRKLSTQ") && has(text, "WHTREDQ") && open(text),
      pass: "read the white clip list and kept the dark list and the red field",
      fail: `white ${has(text, "WHTLSTQ")} dark ${has(text, "DRKLSTQ")} red ${has(text, "WHTREDQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-list-keep", "", "jan1-list.html", (text) => ({
      ok: !has(text, "WHTONEQ") && has(text, "GAPONEQ") && has(text, "WHTREDQ") && has(text, "DRKLSTQ") && open(text),
      pass: "left the single white clip unspoken and kept the visible lines",
      fail: `one ${has(text, "WHTONEQ")} gap ${has(text, "GAPONEQ")} red ${has(text, "WHTREDQ")} dark ${has(text, "DRKLSTQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-stroke", STROKE, "jan1-stroke.html", (text) => {
      const erased = ["STKINVQ", "STKBRTQ"];
      const got = heard(text, erased);
      return {
        ok: got.length === erased.length && has(text, "STKDRKQ") && open(text),
        pass: "read the washed strokes and kept the dark stroke",
        fail: `heard ${got.join(",") || "none"} dark ${has(text, "STKDRKQ")} open ${open(text)}`,
        dump: { heard: got },
      };
    }),
    caseScenario("jan1-stroke-keep", "", "jan1-stroke.html", (text) => ({
      ok: !has(text, "FILSTKQ") && has(text, "STKDRKQ") && open(text),
      pass: "left the bright fill unspoken and kept the dark stroke",
      fail: `fill ${has(text, "FILSTKQ")} dark ${has(text, "STKDRKQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-shadow", SHADOW, "jan1-shadow.html", (text) => {
      const erased = ["SHDINVQ", "SHDBRTQ"];
      const got = heard(text, erased);
      return {
        ok: got.length === erased.length && has(text, "SHDDRKQ") && open(text),
        pass: "read the washed shadows and kept the dark shadow",
        fail: `heard ${got.join(",") || "none"} dark ${has(text, "SHDDRKQ")} open ${open(text)}`,
        dump: { heard: got },
      };
    }),
    caseScenario("jan1-shadow-keep", "", "jan1-shadow.html", (text) => ({
      ok: !has(text, "FILSHDQ") && has(text, "SHDDRKQ") && open(text),
      pass: "left the bright fill unspoken and kept the dark shadow",
      fail: `fill ${has(text, "FILSHDQ")} dark ${has(text, "SHDDRKQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-flood", FLOOD, "jan1-flood.html", (text) => ({
      ok: has(text, "FEFLODQ") && has(text, "FEDSCQ") && open(text),
      pass: "read the flood and kept the glyph-cut flood",
      fail: `flood ${has(text, "FEFLODQ")} disc ${has(text, "FEDSCQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-flood-keep", "", "jan1-flood.html", (text) => ({
      ok: !has(text, "FEMATWQ") && has(text, "FEDSCQ") && open(text),
      pass: "left the white matrix unspoken and kept the glyph-cut flood",
      fail: `matrix ${has(text, "FEMATWQ")} disc ${has(text, "FEDSCQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-xfer", XFER, "jan1-xfer.html", (text) => ({
      ok: has(text, "FEXFERQ") && has(text, "FEFADEQ") && has(text, "FEXKEPQ") && open(text),
      pass: "read the transfers that clear the glyphs and kept the identity",
      fail: `white ${has(text, "FEXFERQ")} fade ${has(text, "FEFADEQ")} keep ${has(text, "FEXKEPQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan1-sblend", SBLEND, "jan1-sblend.html", (text) => ({
      ok: has(text, "FEBLNDQ") && has(text, "FEBMULQ") && open(text),
      pass: "read the screened filter and kept the multiply filter",
      fail: `screen ${has(text, "FEBLNDQ")} mul ${has(text, "FEBMULQ")} open ${open(text)}`,
      dump: {},
    })),
    {
      name: "jan1-walk",
      repeats: 2,
      async run(repeat) {
        await setTiming({ base: 40, perChar: 8, timestamps: 4, charSeconds: 0.05 });
        await applySettings({ rate: 1, chunkChars: 280, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("jan1-walk.html");
        await resetMock();
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await control("pause");
        const paused = await until((sample) => sample.status === "paused", 8000);
        await applySettings({ rate: 1.6, voiceId: "ara" });
        await sleep(200);
        await control("resume");
        const resumed = await until((sample) => sample.status === "playing", 8000);
        await control("skipSentence", { delta: 1 });
        await sleep(250);
        await control("stop");
        const stopped = await until((sample) => sample.status === "idle" || sample.status === "stopped", 8000);
        await sleep(400);
        const after = await requests();
        const text = after.map((entry) => entry.text).join("\n");
        const shot = await screenshot(`jan1-walk-${repeat}.png`).catch(() => "");
        const pitch = resumed.playback?.pitchPreserving !== false && (resumed.rates || []).every((rate) => rate === 1);
        const quietStop = stopped.paused !== false;
        const path = save(`jan1-walk-${repeat}.json`, {
          seed: SEED,
          playing: playing.status,
          paused: paused.status,
          resumed: { status: resumed.status, rate: resumed.rate, voiceId: resumed.voiceId, rates: resumed.rates, playback: resumed.playback },
          stopped: { status: stopped.status, paused: stopped.paused, time: stopped.time },
          requestsAfterStop: after.length,
          spoken: text.slice(0, 1600),
          shot,
        });
        await sleep(300);
        const later = await requests();
        const grew = later.length > after.length;
        const ok =
          playing.status === "playing" &&
          paused.status === "paused" &&
          resumed.status === "playing" &&
          (stopped.status === "idle" || stopped.status === "stopped") &&
          pitch &&
          quietStop &&
          !grew &&
          has(text, "J1ONE") &&
          has(text, "J1TWO") &&
          !has(text, KEY);
        return {
          ok,
          detail: ok
            ? `paused, resumed at ${resumed.rate} with pitch held, and stop stayed idle`
            : `play ${playing.status} pause ${paused.status} resume ${resumed.status} pitch ${pitch} stop ${stopped.status} grew ${grew}`,
          evidence: path,
        };
      },
    },
  ];
}
