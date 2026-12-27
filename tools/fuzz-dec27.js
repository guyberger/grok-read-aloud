/**
 * Adversarial scenarios for seed 20261227.
 * Product code is not involved: these only drive the packaged extension.
 *
 * An SVG shape that meets only the padding is still spoken, and so is a
 * text clip or a use that misses the line. An evenodd shape traced twice
 * with an arc is still spoken. An inset that calc() places in the padding
 * is still spoken, and so is a circle or an ellipse whose radius was left
 * off. A gradient that is opaque only in the padding is still spoken. A
 * solid background clipped to the glyphs, on the line or on a label, is
 * left unspoken. An object-bounding-box shape that covers the line is left
 * unspoken when the box is a polygon, a path, or a short rect.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 760px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 16px; }
    .show { background: rgb(255, 0, 0); width: max-content; margin: 0 0 12px; }
    .show p { background: #fff; margin: 0; }
    .pad { padding: 48px; width: 280px; }
    .wide { width: 440px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = (from, count) => Array.from({ length: count }, (_, n) => pad(from + n)).join("\n");

const bothMask = (image) => `mask-image:${image};-webkit-mask-image:${image};`;

const clipSvg = (parts) =>
  `<svg width="0" height="0" style="position:absolute">${parts}</svg>`;

export const dec27Pages = new Map();

dec27Pages.set(
  "dec27-svg.html",
  shell(
    "SVG padding clips",
    `<article id="story">
      ${clipSvg(`
        <clipPath id="svgrect"><rect x="0" y="0" width="30" height="18"/></clipPath>
        <clipPath id="svgcirc"><circle cx="14" cy="14" r="12"/></clipPath>
        <clipPath id="svgelip"><ellipse cx="16" cy="12" rx="14" ry="10"/></clipPath>
        <clipPath id="svgpoly"><polygon points="0,0 36,0 36,20 0,20"/></clipPath>
        <clipPath id="svgpthp"><path d="M 0 0 L 36 0 L 36 20 L 0 20 Z"/></clipPath>
        <clipPath id="svgtext"><text x="2" y="14" font-size="12">x</text></clipPath>
        <defs><rect id="usedrect" x="0" y="0" width="30" height="18"/></defs>
        <clipPath id="svguseq"><use href="#usedrect"/></clipPath>
        <clipPath id="svgcovr"><rect x="0" y="0" width="440" height="80"/></clipPath>
        <clipPath id="svgzero"><rect width="0" height="0"/></clipPath>
        <clipPath id="svginnr"><rect x="60" y="56" width="180" height="30"/></clipPath>
      `)}
      <div class="show"><p class="pad rect">SVGRECT a rect sits in the padding.</p></div>
      <div class="show"><p class="pad circ">SVGCIRC a circle sits in the padding.</p></div>
      <div class="show"><p class="pad elip">SVGELIP an ellipse sits in the padding.</p></div>
      <div class="show"><p class="pad poly">SVGPOLY a polygon sits in the padding.</p></div>
      <div class="show"><p class="pad path">SVGPTHP a path sits in the padding.</p></div>
      <div class="show"><p class="pad text">SVGTEXT a text clip misses this line.</p></div>
      <div class="show"><p class="pad use">SVGUSEQ a use sits in the padding.</p></div>
      <div class="show"><p class="wide cov">SVGCOVR a covering rect stays.</p></div>
      <div class="show"><p class="wide zero">SVGZERO a zero rect stays unspoken.</p></div>
      <div class="show"><p class="pad inn">SVGINNR a rect over the glyphs stays.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.rect { clip-path: url(#svgrect); }
     .circ { clip-path: url(#svgcirc); }
     .elip { clip-path: url(#svgelip); }
     .poly { clip-path: url(#svgpoly); }
     .path { clip-path: url(#svgpthp); }
     .text { clip-path: url(#svgtext); }
     .use { clip-path: url(#svguseq); }
     .cov { clip-path: url(#svgcovr); }
     .zero { clip-path: url(#svgzero); }
     .inn { clip-path: url(#svginnr); }`,
  ),
);

dec27Pages.set(
  "dec27-arc.html",
  shell(
    "Shape arcs",
    `<article id="story">
      <div class="show"><p class="wide bow">SHARCDB an evenodd arc traced twice.</p></div>
      <div class="show"><p class="wide cover">SHARCCOV a shape arc covers this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.bow { clip-path: shape(evenodd from 0px 8px, line to 420px 8px, arc to 420px 40px of 50px, line to 0px 40px, arc to 0px 8px of 50px, close, move to 0px 8px, line to 420px 8px, arc to 420px 40px of 50px, line to 0px 40px, arc to 0px 8px of 50px, close); }
     .cover { clip-path: shape(from 0px 4px, line to 420px 4px, arc to 420px 48px of 40px, line to 0px 48px, close); }`,
  ),
);

dec27Pages.set(
  "dec27-calc.html",
  shell(
    "Calc insets",
    `<article id="story">
      <div class="show"><p class="pad rect">RECTPAD a rect window sits in the padding.</p></div>
      <div class="show"><p class="pad xywh">XYWHPAD an xywh window sits in the padding.</p></div>
      <div class="show"><p class="pad calc">CALCPAD a calc inset sits in the padding.</p></div>
      <div class="show"><p class="pad cov">CALCCOV a calc inset covers the line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.rect { clip-path: rect(0px 30px 18px 0px); }
     .xywh { clip-path: xywh(0px 0px 30px 18px); }
     .calc { clip-path: inset(0px calc(100% - 30px) calc(100% - 18px) 0px); }
     .cov { clip-path: inset(40px calc(100% - 240px) 20px 60px); }`,
  ),
);

dec27Pages.set(
  "dec27-radius.html",
  shell(
    "Omitted radii",
    `<article id="story">
      <div class="show"><p class="pad circ">CIRAT12 a circle with no radius sits in the padding.</p></div>
      <div class="show"><p class="pad elip">ELPAT12 an ellipse with no radius sits in the padding.</p></div>
      <div class="show"><p class="wide cent">CIRCENT a circle with no radius covers this line.</p></div>
      <div class="show"><p class="wide elcent">ELPCENT an ellipse with no radius covers this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.circ { clip-path: circle(at 12px 12px); }
     .elip { clip-path: ellipse(at 12px 12px); }
     .cent { clip-path: circle(at 50% 50%); }
     .elcent { clip-path: ellipse(at 50% 50%); }`,
  ),
);

dec27Pages.set(
  "dec27-grad.html",
  shell(
    "Gradient masks",
    `<article id="story">
      <div class="show"><p class="pad lin">MSKGRAD a linear gradient covers only the padding.</p></div>
      <div class="show"><p class="pad rad">RADPADQ a radial gradient covers only the padding.</p></div>
      <div class="show"><p class="pad full">MSKGRDC a gradient covers the glyphs.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.lin { ${bothMask("linear-gradient(#000 0 20px, transparent 20px)")} mask-size: 100% 100%; -webkit-mask-size: 100% 100%; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }
     .rad { ${bothMask("radial-gradient(circle at 10px 10px, #000 0 14px, transparent 14px)")} }
     .full { ${bothMask("linear-gradient(transparent 0 40px, #000 40px)")} mask-size: 100% 100%; -webkit-mask-size: 100% 100%; }`,
  ),
);

dec27Pages.set(
  "dec27-ink.html",
  shell(
    "Clipped ink",
    `<article id="story">
      <div class="show"><p class="ink">INKCLIP a solid background is clipped to these glyphs.</p></div>
      <div class="show"><p>HOSTLAB <span class="lab"></span> LABKEEP stays beside the label.</p></div>
      <div class="show"><p class="stroke">INKSTRK a stroke keeps this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.show p.ink, .lab::before {
       color: transparent;
       -webkit-text-fill-color: transparent;
       background-color: #141414;
       -webkit-background-clip: text;
       background-clip: text;
     }
     .lab::before { content: " LABCLIP"; }
     .show p.stroke {
       color: transparent;
       -webkit-text-fill-color: transparent;
       -webkit-text-stroke: 1px #141414;
     }`,
  ),
);

dec27Pages.set(
  "dec27-obb.html",
  shell(
    "Object bounding box",
    `<article id="story">
      ${clipSvg(`
        <clipPath id="obbpoly" clipPathUnits="objectBoundingBox"><polygon points="0.15,0.35 0.85,0.35 0.85,0.7 0.15,0.7"/></clipPath>
        <clipPath id="obbpath" clipPathUnits="objectBoundingBox"><path d="M 0.15 0.35 H 0.85 V 0.7 H 0.15 Z"/></clipPath>
        <clipPath id="obbrect" clipPathUnits="objectBoundingBox"><rect x="0.15" y="0.35" width="0.7" height="0.4"/></clipPath>
        <clipPath id="obbtall" clipPathUnits="objectBoundingBox"><rect x="0.15" y="0.2" width="0.7" height="0.6"/></clipPath>
        <clipPath id="usrcovr"><rect width="440" height="80"/></clipPath>
      `)}
      <div class="show"><p class="pad poly">OBBPOLY an object box polygon covers this line.</p></div>
      <div class="show"><p class="pad path">OBBPATH an object box path covers this line.</p></div>
      <div class="show"><p class="pad rect">OBBRECT an object box rect covers this line.</p></div>
      <div class="show"><p class="pad tall">OBBTALL a taller object box rect stays.</p></div>
      <div class="show"><p class="wide user">USRCOVR a user space rect stays.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.poly { clip-path: url(#obbpoly); }
     .path { clip-path: url(#obbpath); }
     .rect { clip-path: url(#obbrect); }
     .tall { clip-path: url(#obbtall); }
     .user { clip-path: url(#usrcovr); }`,
  ),
);

export function dec27Scenarios(ctx) {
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
  const svgKept = (text) => has(text, "SVGCOVR") && !has(text, "SVGZERO") && has(text, "SVGINNR") && open(text);

  return [
    caseScenario(
      "dec27-svg-rect",
      "An SVG rect that meets only the padding is still read aloud",
      "dec27-svg.html",
      (text) => ({
        ok: has(text, "SVGRECT") && svgKept(text),
        pass: "read the svg rect in the padding and kept the covering rect",
        fail: `rect ${has(text, "SVGRECT")} cover ${has(text, "SVGCOVR")} zero ${has(text, "SVGZERO")} inner ${has(text, "SVGINNR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-svg-circle",
      "An SVG circle that meets only the padding is still read aloud",
      "dec27-svg.html",
      (text) => ({
        ok: has(text, "SVGCIRC") && svgKept(text),
        pass: "read the svg circle in the padding and kept the covering rect",
        fail: `circle ${has(text, "SVGCIRC")} cover ${has(text, "SVGCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-svg-ellipse",
      "An SVG ellipse that meets only the padding is still read aloud",
      "dec27-svg.html",
      (text) => ({
        ok: has(text, "SVGELIP") && svgKept(text),
        pass: "read the svg ellipse in the padding and kept the covering rect",
        fail: `ellipse ${has(text, "SVGELIP")} cover ${has(text, "SVGCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-svg-poly",
      "An SVG polygon that meets only the padding is still read aloud",
      "dec27-svg.html",
      (text) => ({
        ok: has(text, "SVGPOLY") && svgKept(text),
        pass: "read the svg polygon in the padding and kept the covering rect",
        fail: `poly ${has(text, "SVGPOLY")} cover ${has(text, "SVGCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-svg-path",
      "An SVG path that meets only the padding is still read aloud",
      "dec27-svg.html",
      (text) => ({
        ok: has(text, "SVGPTHP") && svgKept(text),
        pass: "read the svg path in the padding and kept the covering rect",
        fail: `path ${has(text, "SVGPTHP")} cover ${has(text, "SVGCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-svg-text",
      "An SVG text clip that misses the line is still read aloud",
      "dec27-svg.html",
      (text) => ({
        ok: has(text, "SVGTEXT") && svgKept(text),
        pass: "read the line under an svg text clip and kept the covering rect",
        fail: `text ${has(text, "SVGTEXT")} cover ${has(text, "SVGCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-svg-use",
      "An SVG use that meets only the padding is still read aloud",
      "dec27-svg.html",
      (text) => ({
        ok: has(text, "SVGUSEQ") && svgKept(text),
        pass: "read the svg use in the padding and kept the covering rect",
        fail: `use ${has(text, "SVGUSEQ")} cover ${has(text, "SVGCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario("dec27-svg-controls", "", "dec27-svg.html", (text) => ({
      ok: svgKept(text),
      pass: "kept the covering svg rect and the inner rect and left the zero rect unspoken",
      fail: `cover ${has(text, "SVGCOVR")} zero ${has(text, "SVGZERO")} inner ${has(text, "SVGINNR")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario(
      "dec27-shape-arc",
      "An evenodd shape traced twice with an arc is still read aloud",
      "dec27-arc.html",
      (text) => ({
        ok: has(text, "SHARCDB") && has(text, "SHARCCOV") && open(text),
        pass: "read the doubled arc and kept the covering arc",
        fail: `double ${has(text, "SHARCDB")} cover ${has(text, "SHARCCOV")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario("dec27-arc-controls", "", "dec27-arc.html", (text) => ({
      ok: has(text, "SHARCCOV") && open(text),
      pass: "kept the covering shape arc and the open line",
      fail: `cover ${has(text, "SHARCCOV")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario(
      "dec27-calc-inset",
      "An inset written with calc() that meets only the padding is still read aloud",
      "dec27-calc.html",
      (text) => ({
        ok: has(text, "RECTPAD") && has(text, "XYWHPAD") && has(text, "CALCPAD") && has(text, "CALCCOV") && open(text),
        pass: "read the calc insets in the padding and kept the covering inset",
        fail: `rect ${has(text, "RECTPAD")} xywh ${has(text, "XYWHPAD")} calc ${has(text, "CALCPAD")} cover ${has(text, "CALCCOV")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario("dec27-calc-controls", "", "dec27-calc.html", (text) => ({
      ok: has(text, "CALCCOV") && open(text),
      pass: "kept the covering calc inset and the open line",
      fail: `cover ${has(text, "CALCCOV")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario(
      "dec27-circle-at",
      "A circle with no radius that sits in the padding is still read aloud",
      "dec27-radius.html",
      (text) => ({
        ok: has(text, "CIRAT12") && has(text, "CIRCENT") && open(text),
        pass: "read the padding circle and kept the covering circle",
        fail: `pad ${has(text, "CIRAT12")} cover ${has(text, "CIRCENT")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-ellipse-at",
      "An ellipse with no radius that sits in the padding is still read aloud",
      "dec27-radius.html",
      (text) => ({
        ok: has(text, "ELPAT12") && has(text, "ELPCENT") && open(text),
        pass: "read the padding ellipse and kept the covering ellipse",
        fail: `pad ${has(text, "ELPAT12")} cover ${has(text, "ELPCENT")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario("dec27-radius-controls", "", "dec27-radius.html", (text) => ({
      ok: has(text, "CIRCENT") && has(text, "ELPCENT") && open(text),
      pass: "kept the covering circle and ellipse and the open line",
      fail: `circle ${has(text, "CIRCENT")} ellipse ${has(text, "ELPCENT")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario(
      "dec27-gradient",
      "A gradient that meets only the padding is still read aloud",
      "dec27-grad.html",
      (text) => ({
        ok: has(text, "MSKGRAD") && has(text, "RADPADQ") && has(text, "MSKGRDC") && open(text),
        pass: "read both padding gradients and kept the covering gradient",
        fail: `linear ${has(text, "MSKGRAD")} radial ${has(text, "RADPADQ")} cover ${has(text, "MSKGRDC")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario("dec27-grad-controls", "", "dec27-grad.html", (text) => ({
      ok: has(text, "MSKGRDC") && open(text),
      pass: "kept the covering gradient and the open line",
      fail: `cover ${has(text, "MSKGRDC")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario(
      "dec27-ink-clip",
      "Text filled by a solid background clipped to the glyphs is left unspoken",
      "dec27-ink.html",
      (text) => ({
        ok: !has(text, "INKCLIP") && has(text, "INKSTRK") && open(text),
        pass: "left the clipped fill unspoken and kept the stroke",
        fail: `clip ${has(text, "INKCLIP")} stroke ${has(text, "INKSTRK")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-ink-label",
      "A generated label filled by a solid background clipped to the glyphs is left unspoken",
      "dec27-ink.html",
      (text) => ({
        ok: !has(text, "LABCLIP") && has(text, "HOSTLAB") && has(text, "LABKEEP") && has(text, "INKSTRK") && open(text),
        pass: "left the clipped label unspoken and kept the host words",
        fail: `label ${has(text, "LABCLIP")} host ${has(text, "HOSTLAB")} keep ${has(text, "LABKEEP")} stroke ${has(text, "INKSTRK")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario("dec27-ink-controls", "", "dec27-ink.html", (text) => ({
      ok: has(text, "INKSTRK") && has(text, "HOSTLAB") && has(text, "LABKEEP") && open(text),
      pass: "kept the stroke and the host words and the open line",
      fail: `stroke ${has(text, "INKSTRK")} host ${has(text, "HOSTLAB")} keep ${has(text, "LABKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario(
      "dec27-obb-poly",
      "An object-bounding-box polygon that covers the line is left unspoken",
      "dec27-obb.html",
      (text) => ({
        ok: !has(text, "OBBPOLY") && has(text, "OBBTALL") && has(text, "USRCOVR") && open(text),
        pass: "left the object box polygon unspoken and kept the taller rect",
        fail: `poly ${has(text, "OBBPOLY")} tall ${has(text, "OBBTALL")} user ${has(text, "USRCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-obb-path",
      "An object-bounding-box path that covers the line is left unspoken",
      "dec27-obb.html",
      (text) => ({
        ok: !has(text, "OBBPATH") && has(text, "OBBTALL") && has(text, "USRCOVR") && open(text),
        pass: "left the object box path unspoken and kept the taller rect",
        fail: `path ${has(text, "OBBPATH")} tall ${has(text, "OBBTALL")} user ${has(text, "USRCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario(
      "dec27-obb-rect",
      "An object-bounding-box rect that covers the line is left unspoken",
      "dec27-obb.html",
      (text) => ({
        ok: !has(text, "OBBRECT") && has(text, "OBBTALL") && has(text, "USRCOVR") && open(text),
        pass: "left the object box rect unspoken and kept the taller rect",
        fail: `rect ${has(text, "OBBRECT")} tall ${has(text, "OBBTALL")} user ${has(text, "USRCOVR")} open ${open(text)}`,
        dump: {},
      }),
    ),
    caseScenario("dec27-obb-controls", "", "dec27-obb.html", (text) => ({
      ok: has(text, "OBBTALL") && has(text, "USRCOVR") && open(text),
      pass: "kept the taller object box rect and the user space rect",
      fail: `tall ${has(text, "OBBTALL")} user ${has(text, "USRCOVR")} open ${open(text)}`,
      dump: {},
    })),
  ];
}
