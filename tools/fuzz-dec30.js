/**
 * Adversarial scenarios for seed 20261230.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A blend mode, an invert, and an SVG filter that erase the glyphs stay
 * unspoken. A mask or a clipped gradient whose repeat leaves a gap stays
 * unspoken when the ink misses the glyphs. A calc position places the tile,
 * so a tile in the padding stays unspoken too. A white
 * stroke or shadow on a white or transparent gradient stays unspoken,
 * because that paint matches the gradient or the page behind it. A
 * background color clipped to the glyphs stays spoken when the gradient
 * misses them, on the line and on a label, because the color shows through
 * the gap. A covering control beside each case still has to pass.
 */
const shell = (title, body, extra = "", paint = "mask") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 860px; margin: 16px auto; padding: 0 16px 40px; }
    p { margin: 0 0 12px; }
    .show { background-color: rgb(255, 0, 0); width: max-content; margin: 0 0 12px; }
    ${paint === "mask" ? ".show p { background-color: #fff; margin: 0; }" : ".show p { margin: 0; }"}
    .row { border-left: 8px solid #c0392b; margin: 0 0 12px; padding: 2px 0 2px 10px; min-height: 28px; }
    .pad { padding: 48px; width: 520px; box-sizing: border-box; }
    .wide { width: 520px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = () => `${pad(0)}\n${pad(1)}`;

const show = (cls, text) => `<div class="show"><p class="${cls}">${text}</p></div>`;
const row = (cls, text) => `<div class="row"><p class="${cls}">${text}</p></div>`;

const both = (image) =>
  `mask-image:${image};-webkit-mask-image:${image};mask-size:100% 100%;-webkit-mask-size:100% 100%;`;

const ink = "color:transparent;-webkit-text-fill-color:transparent;background-color:transparent;";

const band = "linear-gradient(#000 0 10px, transparent 10px)";
const clipBand = "linear-gradient(#141414 0 10px, transparent 10px)";

export const dec30Pages = new Map();

dec30Pages.set(
  "dec30-blend.html",
  shell(
    "Blend modes",
    `<article id="story">
      ${row("screen", "BLNSCRN a screen blend erases this line.")}
      ${row("light", "BLNLITE a lighten blend erases this line.")}
      ${row("diff", "BLNDIFF a difference blend erases this line.")}
      ${row("excl", "BLNEXCL an exclusion blend erases this line.")}
      ${row("dodge", "BLNDODG a color dodge blend erases this line.")}
      ${row("plus", "BLNPLUS a plus lighter blend erases this line.")}
      ${row("mul", "BLNMULQ a multiply blend keeps this line.")}
      ${row("dark", "BLNDARK a darken blend keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.screen { mix-blend-mode: screen; }
     .light { mix-blend-mode: lighten; }
     .diff { mix-blend-mode: difference; }
     .excl { mix-blend-mode: exclusion; }
     .dodge { mix-blend-mode: color-dodge; }
     .plus { mix-blend-mode: plus-lighter; }
     .mul { mix-blend-mode: multiply; }
     .dark { mix-blend-mode: darken; }`,
    "ink",
  ),
);

dec30Pages.set(
  "dec30-ancestor.html",
  shell(
    "Ancestor blend",
    `<article id="story">
      <div class="blend"><p class="card">ANCBLND a blend on the parent erases this line.</p></div>
      <p>ANCKEEP a plain line stays beside it.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.blend { mix-blend-mode: screen; }
     .card { color: #141414; background: #fff; margin: 0; }`,
    "ink",
  ),
);

dec30Pages.set(
  "dec30-invert.html",
  shell(
    "Invert filter",
    `<article id="story">
      ${row("bare", "INVRTXT an invert turns this line white.")}
      ${row("card", "INVBOXQ an inverted card keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.bare { filter: invert(1); background: transparent; }
     .card { filter: invert(1); background: #fff; color: #141414; }`,
    "ink",
  ),
);

dec30Pages.set(
  "dec30-filter.html",
  shell(
    "SVG filter",
    `<article id="story">
      ${show("gone", "SVGFILT an SVG filter clears this line.")}
      <p>SVGKEEP a plain line stays beside it.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.gone { filter: url(#gone); }`,
    "ink",
  ).replace(
    "<article id=\"story\">",
    `<svg width="0" height="0" style="position:absolute"><filter id="gone" x="-20%" y="-20%" width="140%" height="140%"><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 0"/></filter></svg><article id="story">`,
  ),
);

dec30Pages.set(
  "dec30-mask.html",
  shell(
    "Mask repeat",
    `<article id="story">
      ${show("pad spac", "MSKSPAC a space repeat misses these glyphs.")}
      ${show("pad rond", "MSKROND a round repeat misses these glyphs.")}
      ${show("pad repx", "MSKRPXQ a repeat-x misses these glyphs.")}
      ${show("pad repy", "MSKRPYQ a repeat-y misses these glyphs.")}
      ${show("pad keep", "MSKKEEP a full mask keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.spac { ${both(band)} mask-repeat: space; -webkit-mask-repeat: space; }
     .rond { ${both(band)} mask-repeat: round; -webkit-mask-repeat: round; }
     .repx { ${both(band)} mask-repeat: repeat-x; -webkit-mask-repeat: repeat-x; }
     .repy { ${both(band)} mask-repeat: repeat-y; -webkit-mask-repeat: repeat-y; }
     .keep { ${both("linear-gradient(#000,#000)")} mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }`,
  ),
);

dec30Pages.set(
  "dec30-clip.html",
  shell(
    "Clipped repeat",
    `<article id="story">
      ${show("pad ink spac", "CLPSPAC a space repeat misses these glyphs.")}
      ${show("pad ink rond", "CLPROND a round repeat misses these glyphs.")}
      ${show("pad ink repx", "CLPRPXQ a repeat-x misses these glyphs.")}
      ${show("pad ink repy", "CLPRPYQ a repeat-y misses these glyphs.")}
      ${show("pad ink keep", "CLPKEEP a clipped fill keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.ink { ${ink} -webkit-background-clip: text; background-clip: text; background-size: 100% 100%; }
     .spac { background-image: ${clipBand}; background-repeat: space; }
     .rond { background-image: ${clipBand}; background-repeat: round; }
     .repx { background-image: ${clipBand}; background-repeat: repeat-x; }
     .repy { background-image: ${clipBand}; background-repeat: repeat-y; }
     .keep { background-image: linear-gradient(#141414, #141414); background-repeat: no-repeat; }`,
    "ink",
  ),
);

dec30Pages.set(
  "dec30-calc.html",
  shell(
    "Calc position",
    `<article id="story">
      ${show("pad calc", "MSKCALC a calc position misses these glyphs.")}
      ${show("pad ink spot", "CLPCALC a calc position misses these glyphs.")}
      ${show("pad keep", "CALKEEP a centered mask keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.calc { ${both("linear-gradient(#000,#000)")} background: #fff; mask-size: 16px 16px; -webkit-mask-size: 16px 16px; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; mask-position: right 8px bottom 8px; -webkit-mask-position: right 8px bottom 8px; }
     .spot { ${ink} background-image: linear-gradient(#141414, #141414); background-size: 18px 14px; background-repeat: no-repeat; background-position: right 6px bottom 6px; -webkit-background-clip: text; background-clip: text; }
     .keep { ${both("linear-gradient(#000,#000)")} background: #fff; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }`,
    "ink",
  ),
);

dec30Pages.set(
  "dec30-stroke.html",
  shell(
    "Gradient ground",
    `<article id="story">
      ${row("wide grad", "STKGRAD a white stroke on a white gradient.")}
      ${row("wide shad", "SHDGRAD a white shadow on a white gradient.")}
      ${row("wide void", "STKVOID a white stroke on a clear gradient.")}
      ${row("wide shdv", "SHDVOID a white shadow on a clear gradient.")}
      ${row("wide keep", "STKKEEP a dark stroke keeps this line.")}
      ${row("wide shdk", "SHDKEEP a dark shadow keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.grad, .shad, .void, .shdv, .keep, .shdk { color: transparent; -webkit-text-fill-color: transparent; }
     .grad { background-color: #fff; background-image: linear-gradient(#fff, #fff); -webkit-text-stroke: 2px #fff; }
     .shad { background-color: #fff; background-image: linear-gradient(#fff, #fff); text-shadow: 0 0 0 #fff; }
     .void { background-image: linear-gradient(transparent, transparent); -webkit-text-stroke: 2px #fff; }
     .shdv { background-image: linear-gradient(transparent, transparent); text-shadow: 0 0 0 #fff; }
     .keep { -webkit-text-stroke: 2px #141414; }
     .shdk { text-shadow: 0 0 0 #141414; }`,
    "ink",
  ),
);

dec30Pages.set(
  "dec30-color.html",
  shell(
    "Clipped color",
    `<article id="story">
      ${show("pad ink colr", "CLPCOLR a clipped color keeps these glyphs.")}
      ${show("pad ink keep", "COLKEEP a clipped fill keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.ink { ${ink} -webkit-background-clip: text; background-clip: text; background-size: 100% 100%; background-repeat: no-repeat; }
     .colr { background-color: #141414; background-image: linear-gradient(#e74c3c 0 10px, transparent 10px); }
     .keep { background-image: linear-gradient(#141414, #141414); }`,
    "ink",
  ),
);

dec30Pages.set(
  "dec30-label.html",
  shell(
    "Labels",
    `<article id="story">
      <p>HOSTBLN <span class="blend"></span> KEEPBLN stays beside the label.</p>
      <p>HOSTCOL <span class="color"></span> KEEPCOL stays beside the label.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.blend::before { content: " LABLEND"; color: #141414; mix-blend-mode: screen; }
     .color::before {
       content: " LABCOLR";
       color: transparent;
       -webkit-text-fill-color: transparent;
       background-color: #141414;
       background-image: linear-gradient(#e74c3c 0 4px, transparent 4px);
       background-size: 100% 100%;
       background-repeat: no-repeat;
       -webkit-background-clip: text;
       background-clip: text;
       padding: 14px;
     }`,
    "ink",
  ),
);

dec30Pages.set(
  "dec30-walk.html",
  shell(
    "Impatient walk",
    `<article id="story">
      <h1>How the keeper walks the sluice</h1>
      <p>WALKONE the first beat names the sluice, the pond, and the wheel that empties it.</p>
      <p>WALKTWO the second beat names the pegs, the grease, and the ledger on the desk.</p>
      <p>WALKTHR the third beat names the brake, the gudgeon, and the elm bucket.</p>
      ${pads()}
    </article>`,
  ),
);

export function dec30Scenarios(ctx) {
  const { KEY, SEED, applySettings, navigate, control, until, sleep, setTiming, resetMock, requests, save, screenshot, probe } = ctx;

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
          spoken: text.slice(0, 2400),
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

  const leaked = (name, bug, page, token, cover) =>
    caseScenario(name, bug, page, (text) => ({
      ok: has(text, token) && has(text, cover) && open(text),
      pass: `read ${token} and kept ${cover}`,
      fail: `token ${has(text, token)} cover ${has(text, cover)} open ${open(text)}`,
      dump: {},
    }));

  const BLEND = "A blend mode that erases the glyphs is still read aloud";
  const ANCESTOR = "A blend mode on an ancestor erases the line and it is still read aloud";
  const INVERT = "An invert filter that turns the glyphs white is still read aloud";
  const FILTER = "An SVG filter that clears the glyphs is still read aloud";
  const MASK_SPACE = "A mask with repeat space that misses the glyphs is still read aloud";
  const MASK_ROUND = "A mask with repeat round that misses the glyphs is still read aloud";
  const MASK_X = "A mask with repeat-x that misses the glyphs is still read aloud";
  const MASK_Y = "A mask with repeat-y that misses the glyphs is still read aloud";
  const CLIP_SPACE = "A clipped gradient with repeat space that misses the glyphs is still read aloud";
  const CLIP_ROUND = "A clipped gradient with repeat round that misses the glyphs is still read aloud";
  const CLIP_X = "A clipped gradient with repeat-x that misses the glyphs is still read aloud";
  const CLIP_Y = "A clipped gradient with repeat-y that misses the glyphs is still read aloud";
  const LABEL_BLEND = "A generated label erased by a blend mode is still read aloud";

  return [
    caseScenario("dec30-blend", BLEND, "dec30-blend.html", (text) => {
      const modes = ["BLNSCRN", "BLNLITE", "BLNDIFF", "BLNEXCL", "BLNDODG", "BLNPLUS"];
      const heard = modes.filter((token) => has(text, token));
      return {
        ok: heard.length === modes.length && has(text, "BLNMULQ") && has(text, "BLNDARK") && open(text),
        pass: "read every erasing blend and kept multiply and darken",
        fail: `heard ${heard.join(",") || "none"} mul ${has(text, "BLNMULQ")} dark ${has(text, "BLNDARK")} open ${open(text)}`,
        dump: { heard },
      };
    }),
    leaked("dec30-ancestor", ANCESTOR, "dec30-ancestor.html", "ANCBLND", "ANCKEEP"),
    caseScenario("dec30-invert", INVERT, "dec30-invert.html", (text) => ({
      ok: has(text, "INVRTXT") && has(text, "INVBOXQ") && open(text),
      pass: "read the inverted line and kept the inverted card",
      fail: `bare ${has(text, "INVRTXT")} card ${has(text, "INVBOXQ")} open ${open(text)}`,
      dump: {},
    })),
    leaked("dec30-filter", FILTER, "dec30-filter.html", "SVGFILT", "SVGKEEP"),
    leaked("dec30-mask-space", MASK_SPACE, "dec30-mask.html", "MSKSPAC", "MSKKEEP"),
    leaked("dec30-mask-round", MASK_ROUND, "dec30-mask.html", "MSKROND", "MSKKEEP"),
    leaked("dec30-mask-x", MASK_X, "dec30-mask.html", "MSKRPXQ", "MSKKEEP"),
    leaked("dec30-mask-y", MASK_Y, "dec30-mask.html", "MSKRPYQ", "MSKKEEP"),
    leaked("dec30-clip-space", CLIP_SPACE, "dec30-clip.html", "CLPSPAC", "CLPKEEP"),
    leaked("dec30-clip-round", CLIP_ROUND, "dec30-clip.html", "CLPROND", "CLPKEEP"),
    leaked("dec30-clip-x", CLIP_X, "dec30-clip.html", "CLPRPXQ", "CLPKEEP"),
    leaked("dec30-clip-y", CLIP_Y, "dec30-clip.html", "CLPRPYQ", "CLPKEEP"),
    caseScenario("dec30-mask-calc", "", "dec30-calc.html", (text) => ({
      ok: !has(text, "MSKCALC") && has(text, "CALKEEP") && open(text),
      pass: "left the calc mask unspoken and kept the centered mask",
      fail: `token ${has(text, "MSKCALC")} cover ${has(text, "CALKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-clip-calc", "", "dec30-calc.html", (text) => ({
      ok: !has(text, "CLPCALC") && has(text, "CALKEEP") && open(text),
      pass: "left the calc clip unspoken and kept the centered mask",
      fail: `token ${has(text, "CLPCALC")} cover ${has(text, "CALKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-stroke-grad", "", "dec30-stroke.html", (text) => ({
      ok: !has(text, "STKGRAD") && has(text, "STKKEEP") && open(text),
      pass: "left the white stroke unspoken and kept the dark stroke",
      fail: `token ${has(text, "STKGRAD")} cover ${has(text, "STKKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-shadow-grad", "", "dec30-stroke.html", (text) => ({
      ok: !has(text, "SHDGRAD") && has(text, "SHDKEEP") && open(text),
      pass: "left the white shadow unspoken and kept the dark shadow",
      fail: `token ${has(text, "SHDGRAD")} cover ${has(text, "SHDKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-stroke-clear", "", "dec30-stroke.html", (text) => ({
      ok: !has(text, "STKVOID") && has(text, "STKKEEP") && open(text),
      pass: "left the clear stroke unspoken and kept the dark stroke",
      fail: `token ${has(text, "STKVOID")} cover ${has(text, "STKKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-shadow-clear", "", "dec30-stroke.html", (text) => ({
      ok: !has(text, "SHDVOID") && has(text, "SHDKEEP") && open(text),
      pass: "left the clear shadow unspoken and kept the dark shadow",
      fail: `token ${has(text, "SHDVOID")} cover ${has(text, "SHDKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-clip-color", "", "dec30-color.html", (text) => ({
      ok: has(text, "CLPCOLR") && has(text, "COLKEEP") && open(text),
      pass: "read the clipped color and kept the fill",
      fail: `token ${has(text, "CLPCOLR")} cover ${has(text, "COLKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-label-blend", LABEL_BLEND, "dec30-label.html", (text) => ({
      ok: has(text, "LABLEND") && has(text, "HOSTBLN") && has(text, "KEEPBLN") && open(text),
      pass: "read the erased label and kept the host words",
      fail: `label ${has(text, "LABLEND")} host ${has(text, "HOSTBLN")} keep ${has(text, "KEEPBLN")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-label-color", "", "dec30-label.html", (text) => ({
      ok: has(text, "LABCOLR") && has(text, "HOSTCOL") && has(text, "KEEPCOL") && open(text),
      pass: "read the visible label and kept the host words",
      fail: `label ${has(text, "LABCOLR")} host ${has(text, "HOSTCOL")} keep ${has(text, "KEEPCOL")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-blend-keep", "", "dec30-blend.html", (text) => ({
      ok: has(text, "BLNMULQ") && has(text, "BLNDARK") && open(text),
      pass: "kept multiply and darken",
      fail: `mul ${has(text, "BLNMULQ")} dark ${has(text, "BLNDARK")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-mask-keep", "", "dec30-mask.html", (text) => ({
      ok: has(text, "MSKKEEP") && open(text),
      pass: "kept the full mask",
      fail: `keep ${has(text, "MSKKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-clip-keep", "", "dec30-clip.html", (text) => ({
      ok: has(text, "CLPKEEP") && open(text),
      pass: "kept the clipped fill",
      fail: `keep ${has(text, "CLPKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec30-stroke-keep", "", "dec30-stroke.html", (text) => ({
      ok: has(text, "STKKEEP") && has(text, "SHDKEEP") && open(text),
      pass: "kept the dark stroke and the dark shadow",
      fail: `stroke ${has(text, "STKKEEP")} shadow ${has(text, "SHDKEEP")} open ${open(text)}`,
      dump: {},
    })),
    {
      name: "dec30-walk",
      async run(repeat) {
        await setTiming({ base: 40, perChar: 8, timestamps: 4, charSeconds: 0.05 });
        await applySettings({ rate: 1, chunkChars: 280, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("dec30-walk.html");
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
        const skipped = await probe();
        await control("stop");
        const stopped = await until((sample) => sample.status === "idle" || sample.status === "stopped", 8000);
        await sleep(400);
        const after = await requests();
        const text = after.map((entry) => entry.text).join("\n");
        const shot = await screenshot(`dec30-walk-${repeat}.png`).catch(() => "");
        const pitch = resumed.playback?.pitchPreserving !== false && (resumed.rates || []).every((rate) => rate === 1);
        const quietStop = stopped.paused !== false;
        const path = save(`dec30-walk-${repeat}.json`, {
          seed: SEED,
          playing: playing.status,
          paused: paused.status,
          resumed: { status: resumed.status, rate: resumed.rate, voiceId: resumed.voiceId, rates: resumed.rates, playback: resumed.playback },
          skipped: { status: skipped.status, word: skipped.word, rates: skipped.rates, playback: skipped.playback },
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
          has(text, "WALKONE") &&
          has(text, "WALKTWO") &&
          has(text, "WALKTHR") &&
          !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "paused, resumed, skipped, and stopped with the pitch held and no later audio"
            : `play ${playing.status} pause ${paused.status} resume ${resumed.status} stop ${stopped.status} pitch ${pitch} quiet ${quietStop} grew ${grew}`,
          evidence: path,
        };
      },
    },
  ];
}
