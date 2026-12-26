/**
 * Adversarial scenarios for seed 20261226.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A path, a shape, an evenodd polygon, a circle, an ellipse, or an inset
 * that meets only the padding is still read. A generated label clipped to
 * that padding is still read. A real bow skips the fill rule, so an evenodd
 * shape traced twice, a bent hole, and a doubled SVG curve stay spoken, and
 * opposite curved halves stay unspoken. A mask on the content box is left
 * unspoken. destination-atop and clear leave a blank line spoken.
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

export const dec26Pages = new Map();

dec26Pages.set(
  "dec26-padding.html",
  shell(
    "Padding clips",
    `<article id="story">
      <div class="show"><p class="pad path">PTHBAND a path band sits in the padding.</p></div>
      <div class="show"><p class="pad shape">SHPBAND a shape band sits in the padding.</p></div>
      <div class="show"><p class="pad even">EVNBAND an evenodd polygon sits in the padding.</p></div>
      <div class="show"><p class="pad circle">CIRBAND a circle sits in the padding.</p></div>
      <div class="show"><p class="pad ellipse">ELPBAND an ellipse sits in the padding.</p></div>
      <div class="show"><p class="pad inset">INSBAND an inset window sits in the padding.</p></div>
      <div class="show"><p class="pad poly">POLYBAN a nonzero polygon sits in the padding.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.path { clip-path: path("M 0 0 L 36 0 L 36 20 L 0 20 Z"); }
     .shape { clip-path: shape(from 0px 0px, line to 36px 0px, line to 36px 20px, line to 0px 20px, close); }
     .even { clip-path: polygon(evenodd, 0px 0px, 36px 0px, 36px 20px, 0px 20px); }
     .circle { clip-path: circle(12px at 12px 12px); }
     .ellipse { clip-path: ellipse(12px 12px at 12px 12px); }
     .inset { clip-path: inset(0px 0px 0px 340px); }
     .poly { clip-path: polygon(0px 0px, 36px 0px, 36px 20px, 0px 20px); }`,
  ),
);

dec26Pages.set(
  "dec26-label.html",
  shell(
    "Label padding",
    `<article id="story">
      <div class="show"><p>HOSTBAN <span class="band"></span> LABKEEP stays.</p></div>
      <p>LABOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.band::before {
       content: " BANLABQ";
       display: inline-block;
       width: 140px; height: 28px;
       padding: 48px;
       background: #fff; color: #000;
       clip-path: polygon(0px 0px, 36px 0px, 36px 20px, 0px 20px);
     }`,
  ),
);

dec26Pages.set(
  "dec26-curve.html",
  shell(
    "Curved fills",
    `<article id="story">
      <div class="show"><p class="bow">SHBOWQQ an evenodd bow traced twice.</p></div>
      <div class="show"><p class="hole">PTHOLEQ a curved hole covers this line.</p></div>
      <div class="show"><p class="line">LINHOLE a straight hole covers this line.</p></div>
      <div class="show"><p class="opp">OPPCUVQ opposite curved halves both cover this line.</p></div>
      <p class="cover">CURCOVER a plain path covers this line.</p>
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="svgholq" clip-rule="evenodd"><path clip-rule="evenodd" d="M -10 -10 H 440 V 70 H -10 Z M 8 6 C 40 -24 380 -24 412 6 L 412 48 C 380 78 40 78 8 48 Z"/></clipPath>
        <clipPath id="svgdblq" clip-rule="evenodd"><path clip-rule="evenodd" d="M 0 8 C 30 -40 370 -40 400 8 L 400 36 C 370 80 30 80 0 36 Z M 0 8 C 30 -40 370 -40 400 8 L 400 36 C 370 80 30 80 0 36 Z"/></clipPath>
        <clipPath id="svgcovr"><rect width="400" height="80"/></clipPath>
        <clipPath id="svgzero"><rect width="0" height="0"/></clipPath>
      </svg>
      <div class="show"><p class="svghole">SVGHOLQ a curved svg hole covers this line.</p></div>
      <div class="show"><p class="svgdbl">SVGDBLQ an evenodd svg curve traced twice.</p></div>
      <p class="svgcov">SVGCOVR a covering rect stays.</p>
      <p class="svgzero">SVGZERO a zero rect stays unspoken.</p>
      ${pads(0, 2)}
    </article>`,
    `p.bow, p.hole, p.line, p.opp, p.cover, p.svghole, p.svgdbl, p.svgcov, p.svgzero { width: 420px; }
     .bow { clip-path: shape(evenodd from 0px 8px, curve to 400px 8px with 30px -40px / 370px -40px, line to 400px 36px, curve to 0px 36px with 370px 80px / 30px 80px, close, move to 0px 8px, curve to 400px 8px with 30px -40px / 370px -40px, line to 400px 36px, curve to 0px 36px with 370px 80px / 30px 80px, close); }
     .hole { clip-path: path(evenodd, "M -10 -10 H 440 V 70 H -10 Z M 8 6 C 40 -24 380 -24 412 6 L 412 48 C 380 78 40 78 8 48 Z"); }
     .line { clip-path: path(evenodd, "M -10 -10 H 440 V 70 H -10 Z M 0 0 H 420 V 60 H 0 Z"); }
     .opp { clip-path: path("M 10 10 C 40 -20 110 -20 140 10 L 140 40 L 10 40 Z M 330 10 C 300 -20 230 -20 200 10 L 200 40 L 330 40 Z"); }
     .cover { clip-path: path("M 0 0 H 400 V 36 H 0 Z"); }
     .svghole { clip-path: url(#svgholq); }
     .svgdbl { clip-path: url(#svgdblq); }
     .svgcov { clip-path: url(#svgcovr); }
     .svgzero { clip-path: url(#svgzero); }`,
  ),
);

dec26Pages.set(
  "dec26-mask.html",
  shell(
    "Mask edges",
    `<article id="story">
      <div class="show"><p class="pad origin">MSKORGQ a mask on the content box.</p></div>
      <div class="show"><p class="pad border">MSKBDRQ a mask on the border box.</p></div>
      <div class="show"><p class="pad atop">DESTATQ destination atop misses the glyphs.</p></div>
      <div class="show"><p class="clear">CLRASKQ a clear composite paints nothing.</p></div>
      <p class="copy">COPYFUL a copied full layer stays.</p>
      <p class="full">MSKFULL a full mask stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.origin, .border {
       ${bothMask("linear-gradient(#000, #000)")}
       mask-size: 40px 30px; -webkit-mask-size: 40px 30px;
       mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat;
       mask-position: 0 0; -webkit-mask-position: 0 0;
     }
     .origin { mask-origin: content-box; -webkit-mask-origin: content-box; mask-clip: content-box; -webkit-mask-clip: content-box; }
     .border { mask-origin: border-box; -webkit-mask-origin: border-box; }
     .atop {
       ${bothMask("linear-gradient(#000, #000), linear-gradient(#000, #000)")}
       mask-size: 22px 22px, auto; -webkit-mask-size: 22px 22px, auto;
       mask-repeat: no-repeat, no-repeat; -webkit-mask-repeat: no-repeat, no-repeat;
       -webkit-mask-composite: destination-atop;
     }
     .clear {
       ${bothMask("linear-gradient(#000, #000), linear-gradient(#000, #000)")}
       -webkit-mask-composite: clear;
     }
     .copy {
       ${bothMask("linear-gradient(#000, #000), linear-gradient(transparent, transparent)")}
       -webkit-mask-composite: copy;
       width: 420px;
     }
     .full { ${bothMask("linear-gradient(#000, #000)")} width: 420px; }`,
  ),
);

export function dec26Scenarios(ctx) {
  const { KEY, SEED, applySettings, navigate, control, probe, until, sleep, setTiming, resetMock, requests, save, screenshot } = ctx;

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

  const kept = (text) => !has(text, "POLYBAN") && has(text, "PADOPEN");

  return [
    caseScenario("dec26-path-band", "A path that meets only the padding is still read aloud", "dec26-padding.html", (text) => ({
      ok: has(text, "PTHBAND") && kept(text),
      pass: "read the path band and left the polygon unspoken",
      fail: `path ${has(text, "PTHBAND")} poly ${has(text, "POLYBAN")} open ${has(text, "PADOPEN")}`,
      dump: {},
    })),
    caseScenario("dec26-shape-band", "A shape that meets only the padding is still read aloud", "dec26-padding.html", (text) => ({
      ok: has(text, "SHPBAND") && kept(text),
      pass: "read the shape band and left the polygon unspoken",
      fail: `shape ${has(text, "SHPBAND")} poly ${has(text, "POLYBAN")} open ${has(text, "PADOPEN")}`,
      dump: {},
    })),
    caseScenario("dec26-even-band", "An evenodd polygon that meets only the padding is still read aloud", "dec26-padding.html", (text) => ({
      ok: has(text, "EVNBAND") && kept(text),
      pass: "read the evenodd band and left the nonzero polygon unspoken",
      fail: `even ${has(text, "EVNBAND")} poly ${has(text, "POLYBAN")} open ${has(text, "PADOPEN")}`,
      dump: {},
    })),
    caseScenario("dec26-circle", "A circle that meets only the padding is still read aloud", "dec26-padding.html", (text) => ({
      ok: has(text, "CIRBAND") && kept(text),
      pass: "read the circle and left the polygon unspoken",
      fail: `circle ${has(text, "CIRBAND")} poly ${has(text, "POLYBAN")} open ${has(text, "PADOPEN")}`,
      dump: {},
    })),
    caseScenario("dec26-ellipse", "An ellipse that meets only the padding is still read aloud", "dec26-padding.html", (text) => ({
      ok: has(text, "ELPBAND") && kept(text),
      pass: "read the ellipse and left the polygon unspoken",
      fail: `ellipse ${has(text, "ELPBAND")} poly ${has(text, "POLYBAN")} open ${has(text, "PADOPEN")}`,
      dump: {},
    })),
    caseScenario("dec26-inset", "An inset that meets only the padding is still read aloud", "dec26-padding.html", (text) => ({
      ok: has(text, "INSBAND") && kept(text),
      pass: "read the inset and left the polygon unspoken",
      fail: `inset ${has(text, "INSBAND")} poly ${has(text, "POLYBAN")} open ${has(text, "PADOPEN")}`,
      dump: {},
    })),
    caseScenario("dec26-label", "A generated label clipped to its padding is still read aloud", "dec26-label.html", (text) => ({
      ok: has(text, "BANLABQ") && has(text, "HOSTBAN") && has(text, "LABKEEP") && has(text, "LABOPEN"),
      pass: "read the clipped label and kept the host",
      fail: `label ${has(text, "BANLABQ")} host ${has(text, "HOSTBAN")} keep ${has(text, "LABKEEP")} open ${has(text, "LABOPEN")}`,
      dump: {},
    })),
    caseScenario("dec26-shape-bow", "An evenodd shape with a real bow is still read aloud", "dec26-curve.html", (text) => ({
      ok: has(text, "SHBOWQQ") && !has(text, "LINHOLE") && has(text, "CURCOVER"),
      pass: "read the doubled bow and left the straight hole unspoken",
      fail: `bow ${has(text, "SHBOWQQ")} line ${has(text, "LINHOLE")} cover ${has(text, "CURCOVER")}`,
      dump: {},
    })),
    caseScenario("dec26-path-hole", "An evenodd path hole whose edge bends is still read aloud", "dec26-curve.html", (text) => ({
      ok: has(text, "PTHOLEQ") && !has(text, "LINHOLE") && has(text, "CURCOVER"),
      pass: "read the bent hole and left the straight hole unspoken",
      fail: `hole ${has(text, "PTHOLEQ")} line ${has(text, "LINHOLE")} cover ${has(text, "CURCOVER")}`,
      dump: {},
    })),
    caseScenario("dec26-svg-hole", "An SVG clip hole whose edge bends is still read aloud", "dec26-curve.html", (text) => ({
      ok: has(text, "SVGHOLQ") && has(text, "SVGCOVR") && !has(text, "SVGZERO"),
      pass: "read the bent svg hole and kept the covering rect",
      fail: `hole ${has(text, "SVGHOLQ")} cover ${has(text, "SVGCOVR")} zero ${has(text, "SVGZERO")}`,
      dump: {},
    })),
    caseScenario("dec26-svg-double", "An evenodd SVG curve traced twice is still read aloud", "dec26-curve.html", (text) => ({
      ok: has(text, "SVGDBLQ") && has(text, "SVGCOVR") && !has(text, "SVGZERO"),
      pass: "read the doubled svg curve and kept the covering rect",
      fail: `double ${has(text, "SVGDBLQ")} cover ${has(text, "SVGCOVR")} zero ${has(text, "SVGZERO")}`,
      dump: {},
    })),
    caseScenario("dec26-opposite", "Opposite curved halves are left unspoken", "dec26-curve.html", (text) => ({
      ok: !has(text, "OPPCUVQ") && has(text, "CURCOVER") && !has(text, "LINHOLE"),
      pass: "left the opposite halves unspoken and kept the plain path",
      fail: `opp ${has(text, "OPPCUVQ")} cover ${has(text, "CURCOVER")} line ${has(text, "LINHOLE")}`,
      dump: {},
    })),
    caseScenario("dec26-mask-origin", "A mask on the content box is left unspoken", "dec26-mask.html", (text) => ({
      ok: !has(text, "MSKORGQ") && !has(text, "MSKBDRQ") && has(text, "MSKFULL") && has(text, "COPYFUL"),
      pass: "left the content-box mask unspoken and kept the full mask",
      fail: `origin ${has(text, "MSKORGQ")} border ${has(text, "MSKBDRQ")} full ${has(text, "MSKFULL")} copy ${has(text, "COPYFUL")}`,
      dump: {},
    })),
    caseScenario("dec26-dest-atop", "A destination-atop mask that misses the glyphs is still read aloud", "dec26-mask.html", (text) => ({
      ok: has(text, "DESTATQ") && !has(text, "MSKBDRQ") && has(text, "COPYFUL"),
      pass: "read the destination-atop line and left the border mask unspoken",
      fail: `atop ${has(text, "DESTATQ")} border ${has(text, "MSKBDRQ")} copy ${has(text, "COPYFUL")}`,
      dump: {},
    })),
    caseScenario("dec26-clear", "A clear mask composite is still read aloud", "dec26-mask.html", (text) => ({
      ok: has(text, "CLRASKQ") && has(text, "COPYFUL") && has(text, "MSKFULL"),
      pass: "read the clear composite and kept the full mask",
      fail: `clear ${has(text, "CLRASKQ")} copy ${has(text, "COPYFUL")} full ${has(text, "MSKFULL")}`,
      dump: {},
    })),
    caseScenario("dec26-controls", "", "dec26-padding.html", (text) => ({
      ok: kept(text) && !has(text, "POLYBAN"),
      pass: "left the nonzero padding polygon unspoken and kept the open line",
      fail: `poly ${has(text, "POLYBAN")} open ${has(text, "PADOPEN")}`,
      dump: {},
    })),
    caseScenario("dec26-curve-controls", "", "dec26-curve.html", (text) => ({
      ok: !has(text, "LINHOLE") && has(text, "CURCOVER") && has(text, "SVGCOVR") && !has(text, "SVGZERO"),
      pass: "left the straight hole and the zero rect unspoken and kept the covers",
      fail: `line ${has(text, "LINHOLE")} cover ${has(text, "CURCOVER")} svg ${has(text, "SVGCOVR")} zero ${has(text, "SVGZERO")}`,
      dump: {},
    })),
    {
      name: "dec26-public",
      async run() {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.02 });
        await applySettings({ rate: 1, chunkChars: 4000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        const readUrl = async (url, needle) => {
          await resetMock();
          await navigate(url);
          await control("start", { scope: "page", from: "start" });
          let text = "";
          let state = null;
          for (let i = 0; i < 40; i += 1) {
            state = await probe();
            text = await spoken();
            if (state?.status === "error") break;
            if (text.toLowerCase().includes(needle) && (state?.status === "playing" || state?.status === "idle")) break;
            await sleep(250);
          }
          await control("stop");
          return { text, state };
        };
        const example = await readUrl("https://example.com/", "documentation");
        const path = save("dec26-public-1.json", {
          seed: SEED,
          example: example.text.slice(0, 500),
          exampleStatus: example.state?.status,
        });
        const ok = example.text.toLowerCase().includes("documentation")
          && (example.state?.status === "playing" || example.state?.status === "idle")
          && !example.text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "read Example Domain"
            : `example ${example.state?.status} ${example.text.slice(0, 120)}`,
          evidence: path,
        };
      },
    },
  ];
}
