/**
 * Adversarial scenarios for seed 20261225.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A curve that joins two opposite halves stays spoken. An evenodd curve
 * traced twice stays unspoken. An SVG clip follows the same fill rule.
 * A nonzero hole that covers the line stays unspoken. A bow that misses
 * the box stays unspoken, including when a control point does not. A clip
 * or a mask that meets only the padding stays unspoken. destination-in
 * matches source-in. An empty copied layer stays unspoken. A border-box
 * label is measured on its border box. A scale on an inline run keeps the
 * painted word. A nested clip keeps the words beside its box apart.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 16px; width: 420px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = (from, count) => Array.from({ length: count }, (_, n) => pad(from + n)).join("\n");

const bothMask = (image) =>
  `mask-image:${image};-webkit-mask-image:${image};`;

export const dec25Pages = new Map();

dec25Pages.set(
  "dec25-opposite.html",
  shell(
    "Opposite curves",
    `<article id="story">
      <p class="path">CURVOPP opposite curves both cover this line.</p>
      <p class="shape">SHCUROP opposite shape curves both cover.</p>
      <p class="cover">COVERED a plain path covers this line.</p>
      <p class="dot">DOTPATH a point path stays unspoken.</p>
      ${pads(0, 2)}
    </article>`,
    `.path { clip-path: path("M 0 0 L 150 0 L 150 36 L 0 36 Z M 300 0 L 150 0 L 150 36 L 300 36 Z C 300 0 300 0 300 0"); }
     .shape { clip-path: shape(from 0px 0px, line to 150px 0px, line to 150px 36px, curve to 0px 36px with 110px 36px / 40px 36px, close, move to 300px 0px, line to 150px 0px, line to 150px 36px, curve to 300px 36px with 200px 36px / 260px 36px, close); }
     .cover { clip-path: path("M 0 0 H 400 V 36 H 0 Z"); }
     .dot { clip-path: path("M 0 0 Z"); }`,
  ),
);

dec25Pages.set(
  "dec25-evencurve.html",
  shell(
    "Evenodd curves",
    `<article id="story">
      <p class="path">CURVDBL an evenodd curve traced twice.</p>
      <p class="shape">SHCURVE an evenodd shape traced twice.</p>
      <p class="lines">LINESHAP a shape of lines covers this line.</p>
      <p class="dot">DOTPATH a point path stays unspoken.</p>
      ${pads(0, 2)}
    </article>`,
    `.path { clip-path: path(evenodd, "M 0 0 L 400 0 L 400 36 C 300 36 100 36 0 36 L 0 0 L 400 0 L 400 36 C 280 36 80 36 0 36 Z"); }
     .shape { clip-path: shape(evenodd from 0px 0px, line to 400px 0px, line to 400px 36px, curve to 0px 36px with 300px 36px / 100px 36px, close, move to 0px 0px, line to 400px 0px, line to 400px 36px, curve to 0px 36px with 280px 36px / 80px 36px, close); }
     .lines { clip-path: shape(from 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close); }
     .dot { clip-path: path("M 0 0 Z"); }`,
  ),
);

dec25Pages.set(
  "dec25-svgopp.html",
  shell(
    "SVG opposite halves",
    `<article id="story">
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="svgoppo"><path d="M 0 0 L 150 0 L 150 36 L 0 36 Z M 300 0 L 150 0 L 150 36 L 300 36 Z"/></clipPath>
        <clipPath id="svgcovr"><rect width="400" height="80"/></clipPath>
        <clipPath id="svgzero"><rect width="0" height="0"/></clipPath>
      </svg>
      <p class="opp">SVGOPPO opposite svg halves both cover.</p>
      <p class="cov">SVGCOVR a covering rect stays.</p>
      <p class="zero">SVGZERO a zero rect stays unspoken.</p>
      ${pads(0, 2)}
    </article>`,
    `.opp { clip-path: url(#svgoppo); }
     .cov { clip-path: url(#svgcovr); }
     .zero { clip-path: url(#svgzero); }`,
  ),
);

dec25Pages.set(
  "dec25-svgeven.html",
  shell(
    "SVG evenodd",
    `<article id="story">
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="svgdble" clip-rule="evenodd"><path clip-rule="evenodd" d="M 0 0 L 400 0 L 400 36 L 0 36 Z M 0 0 L 400 0 L 400 36 L 0 36 Z"/></clipPath>
        <clipPath id="svgpoly" clip-rule="evenodd"><polygon clip-rule="evenodd" points="0,0 400,0 400,36 0,36 0,0 400,0 400,36 0,36"/></clipPath>
        <clipPath id="svghole" clip-rule="evenodd"><path clip-rule="evenodd" d="M -20 -20 H 460 V 80 H -20 Z M 0 0 H 440 V 60 H 0 Z"/></clipPath>
        <clipPath id="svgzero"><rect width="0" height="0"/></clipPath>
        <clipPath id="svgcovr"><rect width="400" height="80"/></clipPath>
      </svg>
      <p class="dbl">SVGDBLE an evenodd svg path traced twice.</p>
      <p class="poly">SVGPOLY an evenodd svg polygon traced twice.</p>
      <p class="hole">SVGHOLE the word sits in the hole.</p>
      <p class="zero">SVGZERO a zero rect stays unspoken.</p>
      <p class="cov">SVGCOVR a covering rect stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.dbl { clip-path: url(#svgdble); }
     .poly { clip-path: url(#svgpoly); }
     .hole { clip-path: url(#svghole); }
     .zero { clip-path: url(#svgzero); }
     .cov { clip-path: url(#svgcovr); }`,
  ),
);

dec25Pages.set(
  "dec25-polyhole.html",
  shell(
    "Polygon holes",
    `<article id="story">
      <p class="out">POLYOUT a nonzero hole covers this line.</p>
      <p class="even">POLYEVN an evenodd hole covers this line.</p>
      ${pads(0, 2)}
    </article>`,
    `.out, .even { clip-path: polygon(-30px -30px, 460px -30px, 460px 80px, -30px 80px, -30px -30px, 0px 0px, 0px 60px, 440px 60px, 440px 0px, 0px 0px); }
     .even { clip-path: polygon(evenodd, -30px -30px, 460px -30px, 460px 80px, -30px 80px, -30px -30px, 0px 0px, 0px 60px, 440px 60px, 440px 0px, 0px 0px); }`,
  ),
);

dec25Pages.set(
  "dec25-bow.html",
  shell(
    "Bows off the box",
    `<article id="story">
      <p class="ctl">CTLCURV a control sits on the line and the bow does not.</p>
      <p class="sh">SHARCUP a small arc bows away from this line.</p>
      <p class="path">PTHARUP a small arc bows away from this line.</p>
      <p class="cover">COVERED a plain path covers this line.</p>
      ${pads(0, 2)}
    </article>`,
    `.ctl { clip-path: path("M -220 8 C 80 8 -220 8 -160 14 Z"); }
     .sh { clip-path: shape(from 20px -8px, arc to 70px -8px of 26px small cw, close); }
     .path { clip-path: path("M 20 -8 A 26 26 0 0 1 70 -8 Z"); }
     .cover { clip-path: path("M 0 0 H 400 V 36 H 0 Z"); }`,
  ),
);

dec25Pages.set(
  "dec25-padding.html",
  shell(
    "Padding only",
    `<article id="story">
      <p class="pad clip">PADCLIP only the padding corner is clipped in.</p>
      <p class="pad mask">PADMASK only the padding corner is masked in.</p>
      <p class="open">PADOPEN the open line stays.</p>
      <p class="dot">DOTPATH a point path stays unspoken.</p>
      ${pads(0, 2)}
    </article>`,
    `.pad { padding: 48px; width: 280px; }
     .clip { clip-path: polygon(0px 0px, 22px 0px, 22px 22px); }
     .mask {
       ${bothMask("linear-gradient(#000, #000)")}
       mask-size: 20px 20px; -webkit-mask-size: 20px 20px;
       mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat;
       mask-position: 0 0; -webkit-mask-position: 0 0;
     }
     .dot { clip-path: path("M 0 0 Z"); }`,
  ),
);

dec25Pages.set(
  "dec25-porter.html",
  shell(
    "Porter Duff masks",
    `<article id="story">
      <p class="dest">DESTINW destination in on two separated windows.</p>
      <p class="src">SRCINWP source in on two separated windows.</p>
      <p class="copy">COPYEMP an empty layer copied over a full one.</p>
      <p class="stay">MASKSTAY a full mask stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.dest, .src {
       ${bothMask("linear-gradient(#000, #000), linear-gradient(#000, #000)")}
       mask-size: 48px 100%, 48px 100%; -webkit-mask-size: 48px 100%, 48px 100%;
       mask-repeat: no-repeat, no-repeat; -webkit-mask-repeat: no-repeat, no-repeat;
       mask-position: 0 0, 240px 0; -webkit-mask-position: 0 0, 240px 0;
     }
     .dest { -webkit-mask-composite: destination-in; }
     .src { -webkit-mask-composite: source-in; }
     .copy {
       ${bothMask("linear-gradient(transparent, transparent), linear-gradient(#000, #000)")}
       -webkit-mask-composite: copy;
     }
     .stay { ${bothMask("linear-gradient(#000, #000)")} }`,
  ),
);

dec25Pages.set(
  "dec25-box.html",
  shell(
    "Border box label",
    `<article id="story">
      <p class="boxlab">BOXHOST the host stays while the label closes.</p>
      <p class="boxok">BOXKEEP the open label stays with the host.</p>
      ${pads(0, 2)}
    </article>`,
    `.boxlab::before {
       content: " BOXLABL";
       display: inline-block;
       box-sizing: border-box;
       width: 90px; height: 80px;
       padding: 8px; border: 6px solid transparent;
       overflow: hidden;
       clip-path: inset(46px);
     }
     .boxok::before {
       content: " BOXOPEN";
       display: inline-block;
       box-sizing: border-box;
       width: 140px; height: 40px;
       padding: 4px;
       overflow: hidden;
       clip-path: inset(4px);
     }`,
  ),
);

dec25Pages.set(
  "dec25-inline.html",
  shell(
    "Inline scale",
    `<article id="story">
      <p>WQINLIN<span class="flatin">WQINMID</span>WQINEND stays.</p>
      <p>WQFLATL<span class="flatib">WQFLATM</span>WQFLATR stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.flatin { display: inline; transform: scaleY(0); transform-origin: left center; }
     .flatib { display: inline-block; transform: scaleY(0); transform-origin: left center; }`,
  ),
);

dec25Pages.set(
  "dec25-nested.html",
  shell(
    "Nested clip",
    `<article id="story">
      <p>WQNESTL<span class="nest"><em>WQNESTM</em></span>WQNESTR stays.</p>
      <p>KEEPBOTH the open sentence stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.nest { display: inline-block; width: 90px; height: 30px; overflow: hidden; vertical-align: bottom; }
     .nest em { font-style: normal; clip-path: inset(50%); }`,
  ),
);

dec25Pages.set(
  "dec25-controls.html",
  shell(
    "Controls",
    `<article id="story">
      <p class="cover">COVERED a plain path covers this line.</p>
      <p class="arc">PTHARUP a small arc bows away from this line.</p>
      <p class="even">POLYEVN an evenodd hole covers this line.</p>
      <p class="src">SRCINWP source in on two separated windows.</p>
      <p class="boxok">BOXKEEP the open label stays with the host.</p>
      <p>WQFLATL<span class="flatib">WQFLATM</span>WQFLATR stays.</p>
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="obbcover" clipPathUnits="objectBoundingBox"><rect width="1" height="1"/></clipPath>
        <clipPath id="obbmiss" clipPathUnits="objectBoundingBox"><rect x="2" width="1" height="1"/></clipPath>
      </svg>
      <p class="obbc">OBBCOVR a unit clip covers this line.</p>
      <p class="obbm">OBBMISS a unit clip sits off this line.</p>
      <p class="stay">MASKSTAY a full mask stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.cover { clip-path: path("M 0 0 H 400 V 36 H 0 Z"); }
     .arc { clip-path: path("M 20 -8 A 26 26 0 0 1 70 -8 Z"); }
     .even { clip-path: polygon(evenodd, -30px -30px, 460px -30px, 460px 80px, -30px 80px, -30px -30px, 0px 0px, 0px 60px, 440px 60px, 440px 0px, 0px 0px); }
     .src {
       ${bothMask("linear-gradient(#000, #000), linear-gradient(#000, #000)")}
       mask-size: 48px 100%, 48px 100%; -webkit-mask-size: 48px 100%, 48px 100%;
       mask-repeat: no-repeat, no-repeat; -webkit-mask-repeat: no-repeat, no-repeat;
       mask-position: 0 0, 240px 0; -webkit-mask-position: 0 0, 240px 0;
       -webkit-mask-composite: source-in;
     }
     .boxok::before {
       content: " BOXOPEN";
       display: inline-block;
       box-sizing: border-box;
       width: 140px; height: 40px;
       padding: 4px;
       overflow: hidden;
       clip-path: inset(4px);
     }
     .flatib { display: inline-block; transform: scaleY(0); transform-origin: left center; }
     .obbc { clip-path: url(#obbcover); }
     .obbm { clip-path: url(#obbmiss); }
     .stay { ${bothMask("linear-gradient(#000, #000)")} }`,
  ),
);

export function dec25Scenarios(ctx) {
  const {
    KEY,
    SEED,
    applySettings,
    navigate,
    control,
    until,
    sleep,
    setTiming,
    requests,
    save,
    screenshot,
  } = ctx;

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  function has(text, token) {
    return text.includes(token);
  }

  function hole(text, left, right) {
    const at = text.indexOf(left);
    if (at < 0) return null;
    const rest = text.slice(at + left.length);
    const end = rest.indexOf(right);
    return end < 0 ? null : rest.slice(0, end);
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
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage(page);
        const shot = await screenshot(`${name}-${repeat}.png`).catch(() => "");
        const extra = await check(text);
        const path = save(`${name}-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 2200),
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

  const apart = (text, left, right) => {
    const gap = hole(text, left, right);
    return gap !== null && /\s/u.test(gap) && !gap.includes("\n");
  };

  return [
    caseScenario(
      "dec25-opposite",
      "A curve joining two opposite halves leaves both unspoken",
      "dec25-opposite.html",
      (text) => {
        const ok = !has(text, "CURVOPP") && !has(text, "SHCUROP") && has(text, "COVERED") && !has(text, "DOTPATH");
        return {
          ok,
          pass: "left both opposite curves unspoken and kept the plain path",
          fail: `path ${has(text, "CURVOPP")} shape ${has(text, "SHCUROP")} cover ${has(text, "COVERED")} dot ${has(text, "DOTPATH")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-evencurve",
      "An evenodd curve traced twice is still read aloud",
      "dec25-evencurve.html",
      (text) => {
        const ok = has(text, "CURVDBL") && has(text, "SHCURVE") && has(text, "LINESHAP") && !has(text, "DOTPATH");
        return {
          ok,
          pass: "read both evenodd curves and kept the shape of lines",
          fail: `path ${has(text, "CURVDBL")} shape ${has(text, "SHCURVE")} lines ${has(text, "LINESHAP")} dot ${has(text, "DOTPATH")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-svgopp",
      "An SVG clip of two opposite halves is left unspoken",
      "dec25-svgopp.html",
      (text) => {
        const ok = !has(text, "SVGOPPO") && has(text, "SVGCOVR") && !has(text, "SVGZERO");
        return {
          ok,
          pass: "left the opposite svg halves unspoken and kept the covering rect",
          fail: `opp ${has(text, "SVGOPPO")} cover ${has(text, "SVGCOVR")} zero ${has(text, "SVGZERO")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-svgeven",
      "An evenodd SVG clip that paints nothing is still read aloud",
      "dec25-svgeven.html",
      (text) => {
        const ok = has(text, "SVGDBLE") && has(text, "SVGPOLY") && has(text, "SVGHOLE")
          && has(text, "SVGCOVR") && !has(text, "SVGZERO");
        return {
          ok,
          pass: "read the evenodd svg clips and kept the covering rect",
          fail: `path ${has(text, "SVGDBLE")} poly ${has(text, "SVGPOLY")} hole ${has(text, "SVGHOLE")} cover ${has(text, "SVGCOVR")} zero ${has(text, "SVGZERO")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-polyhole",
      "A nonzero polygon hole that covers the line is still read aloud",
      "dec25-polyhole.html",
      (text) => {
        const ok = has(text, "POLYOUT") && !has(text, "POLYEVN");
        return {
          ok,
          pass: "read the nonzero hole and left the evenodd hole unspoken",
          fail: `out ${has(text, "POLYOUT")} even ${has(text, "POLYEVN")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-control-bow",
      "A curve whose control sits on the line is still read aloud",
      "dec25-bow.html",
      (text) => {
        const ok = has(text, "CTLCURV") && !has(text, "PTHARUP") && has(text, "COVERED");
        return {
          ok,
          pass: "read the curve whose control sits on the line and left the path arc unspoken",
          fail: `ctl ${has(text, "CTLCURV")} arc ${has(text, "PTHARUP")} cover ${has(text, "COVERED")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-shape-arc",
      "A shape arc whose bow misses the box is still read aloud",
      "dec25-bow.html",
      (text) => {
        const ok = has(text, "SHARCUP") && !has(text, "PTHARUP") && has(text, "COVERED");
        return {
          ok,
          pass: "read the shape arc and left the path arc unspoken",
          fail: `shape ${has(text, "SHARCUP")} path ${has(text, "PTHARUP")} cover ${has(text, "COVERED")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-padclip",
      "A clip that covers only the padding is still read aloud",
      "dec25-padding.html",
      (text) => {
        const ok = has(text, "PADCLIP") && has(text, "PADOPEN") && !has(text, "DOTPATH");
        return {
          ok,
          pass: "read the padding clip and kept the open line",
          fail: `clip ${has(text, "PADCLIP")} open ${has(text, "PADOPEN")} dot ${has(text, "DOTPATH")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-padmask",
      "A mask that covers only the padding is still read aloud",
      "dec25-padding.html",
      (text) => {
        const ok = has(text, "PADMASK") && has(text, "PADOPEN") && !has(text, "DOTPATH");
        return {
          ok,
          pass: "read the padding mask and kept the open line",
          fail: `mask ${has(text, "PADMASK")} open ${has(text, "PADOPEN")} dot ${has(text, "DOTPATH")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-destin",
      "A destination-in mask of separated windows is still read aloud",
      "dec25-porter.html",
      (text) => {
        const ok = has(text, "DESTINW") && !has(text, "SRCINWP") && has(text, "MASKSTAY");
        return {
          ok,
          pass: "read the destination-in windows and left source-in unspoken",
          fail: `dest ${has(text, "DESTINW")} src ${has(text, "SRCINWP")} stay ${has(text, "MASKSTAY")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-copy",
      "An empty mask layer copied over the line is still read aloud",
      "dec25-porter.html",
      (text) => {
        const ok = has(text, "COPYEMP") && !has(text, "SRCINWP") && has(text, "MASKSTAY");
        return {
          ok,
          pass: "read the copied empty layer and kept the full mask",
          fail: `copy ${has(text, "COPYEMP")} src ${has(text, "SRCINWP")} stay ${has(text, "MASKSTAY")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-box",
      "A border-box label closed by an inset is still read aloud",
      "dec25-box.html",
      (text) => {
        const ok = has(text, "BOXLABL") && has(text, "BOXHOST") && has(text, "BOXOPEN") && has(text, "BOXKEEP");
        return {
          ok,
          pass: "read the closed border-box label and kept the open label",
          fail: `label ${has(text, "BOXLABL")} host ${has(text, "BOXHOST")} open ${has(text, "BOXOPEN")} keep ${has(text, "BOXKEEP")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec25-inline",
      "A scale on an inline run leaves painted words unspoken",
      "dec25-inline.html",
      (text) => {
        const ok = !has(text, "WQINMID") && has(text, "WQINLIN") && has(text, "WQINEND")
          && !has(text, "WQFLATM") && apart(text, "WQFLATL", "WQFLATR");
        return {
          ok,
          pass: "left the painted inline word unspoken and kept the inline-block apart",
          fail: `mid ${has(text, "WQINMID")} flat ${JSON.stringify(hole(text, "WQFLATL", "WQFLATR"))}`,
          dump: { inline: hole(text, "WQINLIN", "WQINEND") },
        };
      },
    ),
    caseScenario(
      "dec25-nested",
      "A nested clip lets the words beside its box touch",
      "dec25-nested.html",
      (text) => {
        const gap = hole(text, "WQNESTL", "WQNESTR");
        const ok = gap === "" && !has(text, "WQNESTM") && has(text, "KEEPBOTH");
        return {
          ok,
          pass: "joined the words beside the nested clip",
          fail: `gap ${JSON.stringify(gap)} mid ${has(text, "WQNESTM")} keep ${has(text, "KEEPBOTH")}`,
          dump: { gap },
        };
      },
    ),
    caseScenario(
      "dec25-controls",
      "",
      "dec25-controls.html",
      (text) => {
        const ok = has(text, "COVERED")
          && !has(text, "PTHARUP")
          && !has(text, "POLYEVN")
          && !has(text, "SRCINWP")
          && has(text, "BOXOPEN")
          && has(text, "BOXKEEP")
          && !has(text, "WQFLATM")
          && apart(text, "WQFLATL", "WQFLATR")
          && has(text, "OBBCOVR")
          && !has(text, "OBBMISS")
          && has(text, "MASKSTAY");
        return {
          ok,
          pass: "kept the covering clips and masks and left the blank ones unspoken",
          fail: `cover ${has(text, "COVERED")} arc ${has(text, "PTHARUP")} even ${has(text, "POLYEVN")} src ${has(text, "SRCINWP")} box ${has(text, "BOXOPEN")} flat ${JSON.stringify(hole(text, "WQFLATL", "WQFLATR"))} obb ${has(text, "OBBCOVR")}/${has(text, "OBBMISS")} mask ${has(text, "MASKSTAY")}`,
          dump: {},
        };
      },
    ),
  ];
}
