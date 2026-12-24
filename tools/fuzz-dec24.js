/**
 * Adversarial scenarios for seed 20261224.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A curve or an arc parked off the box is still read. A shape of curves that
 * covers the line is left unspoken. An SVG clip that is a flat line across
 * the box is still read. A subtracted mask, and mask layers that do not
 * overlap, are still read. Separated layers that exclude each other hide
 * words that still show. Two opposite shapes that both paint are left
 * unspoken. An evenodd clip that is not a repeated path is still read. A
 * generated label is clipped against its host box. The controls around each
 * one stay as they are.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 16px; width: 420px; }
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

const bothMask = (image) =>
  `mask-image:${image};-webkit-mask-image:${image};`;

export const dec24Pages = new Map();

dec24Pages.set(
  "dec24-curve.html",
  shell(
    "Curves off the box",
    `<article id="story">
      <p class="cub">CUBOFFP a cubic sits off this line.</p>
      <p class="arc">ARCOFFP an arc sits off this line.</p>
      <p class="sh">SHOFFP a shape arc sits off this line.</p>
      <p class="bef"></p>
      <p class="shb"></p>
      <p class="arcon">ARCONXP an arc with area covers this line.</p>
      <p class="cubon">CUBONXP a cubic covers this line.</p>
      <p class="shon">SHONXP a shape arc covers this line.</p>
      <p class="line">LINOFFP a straight path sits off this line.</p>
      <div id="shade"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("shade").attachShadow({ mode: "open" }).innerHTML = '<style>.c{clip-path:path("M -400 0 C -360 48 -320 48 -280 0 Z")}</style><p class="c">CUBSHDP a cubic sits off this line.</p>';
    </script>`,
    `.cub { clip-path: path("M -400 0 C -360 48 -320 48 -280 0 Z"); }
     .arc { clip-path: path("M -400 0 A 48 48 0 1 1 -300 0 Z"); }
     .sh { clip-path: shape(from -420px 0px, arc to -300px 10px of 60px, close); }
     .bef::before { content: " CUBBEFP"; display: block; clip-path: path("M -400 0 C -360 48 -320 48 -280 0 Z"); }
     .shb::before { content: " SHOFFBF"; display: block; clip-path: shape(from -420px 0px, arc to -300px 10px of 60px, close); }
     .arcon { clip-path: path("M 0 36 A 180 48 0 0 1 360 36 L 360 0 L 0 0 Z"); }
     .cubon { clip-path: path("M 0 30 C 80 -20 240 60 380 8 L 380 0 L 0 0 Z"); }
     .shon { clip-path: shape(from 0px 34px, arc to 340px 34px of 80px, line to 340px 0px, line to 0px 0px, close); }
     .line { clip-path: path("M -400 0 L -300 0 L -300 40 Z"); }`,
  ),
);

dec24Pages.set(
  "dec24-bow.html",
  shell(
    "Curves that cover",
    `<article id="story">
      <p class="bow">BOWSHAP curves cover this line from outside.</p>
      <p class="on">CURVONP a curve starts on this line.</p>
      <p class="lines">SHLINEP a shape of lines covers this line.</p>
      ${pads(0, 2)}
    </article>`,
    `.bow { clip-path: shape(from -20px 2px, curve to 400px 2px with 180px 2px, curve to 400px 40px with 400px 20px, curve to -20px 40px with 180px 40px, close); }
     .on { clip-path: shape(from 0px 20px, curve to 300px 20px with 120px -10px, line to 300px 0px, line to 0px 0px, close); }
     .lines { clip-path: shape(from 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close); }`,
  ),
);

dec24Pages.set(
  "dec24-svg.html",
  shell(
    "Flat SVG clips",
    `<article id="story">
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="flatrect"><rect x="0" y="14" width="400" height="0"/></clipPath>
        <clipPath id="flatell"><ellipse cx="180" cy="14" rx="160" ry="0"/></clipPath>
        <clipPath id="flatpoly"><polygon points="0,14 400,14 200,14"/></clipPath>
        <clipPath id="flatline"><polyline points="0,14 400,14"/></clipPath>
        <clipPath id="circon"><circle cx="90" cy="16" r="48"/></clipPath>
        <clipPath id="circoff"><circle cx="-220" cy="16" r="12"/></clipPath>
        <clipPath id="zerorect"><rect width="0" height="0"/></clipPath>
      </svg>
      <p class="flatrect">FLATRECT a flat rect crosses this line.</p>
      <p class="flatell">FLATELIP a flat ellipse crosses this line.</p>
      <p class="flatpoly">FLATPOLY a flat polygon crosses this line.</p>
      <p class="flatline">FLATLINE a polyline crosses this line.</p>
      <p class="circon">CIRCOVER a circle covers this line.</p>
      <p class="circoff">CIROFFED a circle sits off this line.</p>
      <p class="zero">ZERORECT a zero rect stays unspoken.</p>
      <div id="shade"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("shade").attachShadow({ mode: "open" }).innerHTML = '<svg width="0" height="0"><clipPath id="sflat"><rect x="0" y="14" width="400" height="0"/></clipPath></svg><style>.f{clip-path:url(#sflat)}</style><p class="f">FLATSHAD a flat rect crosses this line.</p>';
    </script>`,
    `.flatrect { clip-path: url(#flatrect); }
     .flatell { clip-path: url(#flatell); }
     .flatpoly { clip-path: url(#flatpoly); }
     .flatline { clip-path: url(#flatline); }
     .circon { clip-path: url(#circon); }
     .circoff { clip-path: url(#circoff); }
     .zero { clip-path: url(#zerorect); }`,
  ),
);

dec24Pages.set(
  "dec24-subtract.html",
  shell(
    "Subtracted masks",
    `<article id="story">
      <p class="sub">SUBTRACT two layers subtract.</p>
      <p class="dest">DESTOUTP two layers use destination out.</p>
      <p class="src">SRCOUTP two layers use source out.</p>
      <p>QLEFT<span class="bef"></span>QRIGHT stays.</p>
      <p class="add">ADDCOVER two layers add.</p>
      <p class="ex">EXCLFULL two layers exclude.</p>
      <p class="keep">SUBKEPT a full layer minus nothing.</p>
      <div id="shade"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("shade").attachShadow({ mode: "open" }).innerHTML = '<style>.s{mask-image:linear-gradient(black,black),linear-gradient(black,black);-webkit-mask-image:linear-gradient(black,black),linear-gradient(black,black);mask-composite:subtract}</style><p class="s">SUBSHADO two layers subtract.</p>';
    </script>`,
    `.sub, .dest, .src, .bef::before, .add, .ex, .keep {
       ${bothMask("linear-gradient(black, black), linear-gradient(black, black)")}
     }
     .sub { mask-composite: subtract; }
     .dest { -webkit-mask-composite: destination-out; }
     .src { -webkit-mask-composite: source-out; }
     .bef::before { content: " SUBBEFOR"; display: inline-block; width: 140px; mask-composite: subtract; }
     .add { mask-composite: add; -webkit-mask-composite: source-over; }
     .ex { mask-composite: exclude; -webkit-mask-composite: xor; }
     .keep {
       mask-size: auto, 0px 0px;
       -webkit-mask-size: auto, 0px 0px;
       mask-repeat: no-repeat, no-repeat;
       -webkit-mask-repeat: no-repeat, no-repeat;
       mask-composite: subtract;
     }`,
  ),
);

dec24Pages.set(
  "dec24-intersect.html",
  shell(
    "Intersected masks",
    `<article id="story">
      <p class="gap">INTGAPED two masks sit apart and intersect.</p>
      <p class="full">INTFULLP two full layers intersect.</p>
      ${pads(0, 2)}
    </article>`,
    `.gap, .full { ${bothMask("linear-gradient(black, black), linear-gradient(black, black)")} }
     .gap {
       mask-size: 64px 100%, 64px 100%;
       -webkit-mask-size: 64px 100%, 64px 100%;
       mask-repeat: no-repeat, no-repeat;
       -webkit-mask-repeat: no-repeat, no-repeat;
       mask-position: 0px 0px, 240px 0px;
       -webkit-mask-position: 0px 0px, 240px 0px;
       mask-composite: intersect;
     }
     .full { mask-composite: intersect; }`,
  ),
);

dec24Pages.set(
  "dec24-exclude.html",
  shell(
    "Separated exclude",
    `<article id="story">
      <p class="part">EXCPARTS the left window and the far window both stay.</p>
      <p class="full">EXCFULLP two identical layers exclude.</p>
      <p class="add">ADDPARTS the same windows added together.</p>
      ${pads(0, 2)}
    </article>`,
    `.part, .full, .add { ${bothMask("linear-gradient(black, black), linear-gradient(black, black)")} }
     .part, .add {
       mask-size: 72px 100%, 72px 100%;
       -webkit-mask-size: 72px 100%, 72px 100%;
       mask-repeat: no-repeat, no-repeat;
       -webkit-mask-repeat: no-repeat, no-repeat;
       mask-position: 0px 0px, 220px 0px;
       -webkit-mask-position: 0px 0px, 220px 0px;
     }
     .part, .full { mask-composite: exclude; -webkit-mask-composite: xor; }
     .add { mask-composite: add; -webkit-mask-composite: source-over; }`,
  ),
);

dec24Pages.set(
  "dec24-oppose.html",
  shell(
    "Opposite shapes",
    `<article id="story">
      <p class="path">OPPOSITE two opposite halves both cover this line.</p>
      <p class="shape">SHOPPOSE two opposite shapes both cover this line.</p>
      <p class="cover">PATHCOVER a single path covers this line.</p>
      ${pads(0, 2)}
    </article>`,
    `.path { clip-path: path("M 0 0 H 170 V 40 H 0 Z M 210 40 H 380 V 0 H 210 Z"); }
     .shape { clip-path: shape(from 0px 0px, line to 170px 0px, line to 170px 36px, line to 0px 36px, close, move to 210px 36px, line to 380px 36px, line to 380px 0px, line to 210px 0px, close); }
     .cover { clip-path: path("M 0 0 H 400 V 36 H 0 Z"); }`,
  ),
);

dec24Pages.set(
  "dec24-even.html",
  shell(
    "Evenodd leftovers",
    `<article id="story">
      <p class="shape">SHAPEEVEN two identical shapes cancel.</p>
      <p class="poly">POLYDUBL a polygon traced twice.</p>
      <p class="path">PATHEVEN the same rect written twice.</p>
      <p class="lines">SHAPELINE a shape of lines covers this line.</p>
      ${pads(0, 2)}
    </article>`,
    `.shape { clip-path: shape(evenodd from 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close, move to 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close); }
     .poly { clip-path: polygon(evenodd, 0px 0px, 400px 0px, 400px 36px, 0px 36px, 0px 0px, 400px 0px, 400px 36px, 0px 36px); }
     .path { clip-path: path(evenodd, "M 0 0 H 400 V 36 H 0 Z M 0 0 h 400 v 36 h -400 Z"); }
     .lines { clip-path: shape(from 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close); }`,
  ),
);

dec24Pages.set(
  "dec24-host.html",
  shell(
    "Host box",
    `<article id="story">
      <p class="wide poly">HOSTLINE the host line stays clear of the label.</p>
      <p class="wide mask">MASKLINE the host line stays clear of the mask.</p>
      <p>AWAYL<span class="away"></span>AWAYR stays.</p>
      <p>COVERL<span class="cover"></span>COVERR stays.</p>
      <div id="shade"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("shade").attachShadow({ mode: "open" }).innerHTML = '<style>.w{position:relative;width:560px;height:40px;padding-left:160px}.w::before{content:" POLYSHAD";position:absolute;left:0;top:6px;width:110px;height:28px;clip-path:polygon(200px 0px, 280px 0px, 280px 24px)}</style><p class="w">SHADLINE the shadow host stays.</p>';
    </script>`,
    `.wide { position: relative; width: 560px; height: 44px; padding-left: 160px; }
     .poly::before {
       content: " POLYHOST";
       position: absolute; left: 0; top: 6px; width: 110px; height: 28px;
       clip-path: polygon(200px 0px, 280px 0px, 280px 24px);
     }
     .mask::before {
       content: " MASKHOST";
       position: absolute; left: 0; top: 8px; width: 110px; height: 28px;
       ${bothMask("linear-gradient(black, black)")}
       mask-size: 40px 28px; -webkit-mask-size: 40px 28px;
       mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat;
       mask-position: 240px 0px; -webkit-mask-position: 240px 0px;
     }
     .away::before { content: " POLYAWAY"; display: inline-block; width: 120px; clip-path: polygon(-400px 0px, -300px 0px, -300px 30px); }
     .cover::before {
       content: " MASKCOVER";
       display: inline-block; width: 150px;
       ${bothMask("linear-gradient(black, black)")}
     }`,
  ),
);

dec24Pages.set(
  "dec24-sweep.html",
  shell(
    "Sweep",
    `<article id="story">
      <p id="long">The mill stood by the pond while the keeper wrote grease and pegs into the ledger and turned the wheel until SWWRAPWD ends the long note about the sluice the brake and the tide.</p>
      <p class="arc">SWARCSAY an arc with area covers this line.</p>
      <p class="line">SWLINHID a straight path sits off this line.</p>
      <p class="cubic">SWCUBZER the point cubic is blank.</p>
      <p>PLEFT<span class="pure"></span>PRIGHT stays.</p>
      <p class="mask">SWMASKEM the single empty mask is blank.</p>
      <p>SCALELEFT<span class="scale"></span>SCALERIGHT stays.</p>
      <p>The launch was great 🚀 and then the crew walked back across the dam.</p>
      <p lang="zh">潮水每天推动水车两次，看守把木楔写进账本。</p>
      <p dir="rtl" lang="ar">تعمل الطاحونة على المد مرتين في اليوم.</p>
      <p>SWDUPLEX appears in this sentence, and SWDUPLEX appears again before the pond fills.</p>
      <p contenteditable="true">SWEDITOK the editable note says the peg was driven home.</p>
      <table><tr><td>SWTABLEK stays in the cell.</td></tr></table>
      <pre><code>function SWCODEFN(){ return 1; }</code></pre>
      <iframe src="/dec24-frame.html" style="width:640px;height:140px;border:0"></iframe>
      ${pads(0, 2)}
    </article>`,
    `.arc { clip-path: path("M 0 36 A 180 48 0 0 1 360 36 L 360 0 L 0 0 Z"); }
     .line { clip-path: path("M -400 0 L -300 0 L -300 40 Z"); }
     .cubic { clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
     .pure::before { content: " SWPUREWD"; display: inline-block; transform: translateX(-4000px); }
     .mask { -webkit-mask-image: linear-gradient(black, black); mask-image: linear-gradient(black, black); -webkit-mask-size: 0 0; mask-size: 0 0; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; }
     .scale::before { content: " SWSCALED"; display: inline-block; transform: scale(0); transform-origin: left top; }`,
  ),
);

dec24Pages.set(
  "dec24-frame.html",
  shell("Frame", `<article><p>SWFRAMEK belongs to the embedded document and not the caption.</p></article>`),
);

export function dec24Scenarios(ctx) {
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
    extensionId,
    findTarget,
    Session,
    browser,
    activate,
  } = ctx;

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
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage(page);
        const shot = await screenshot(`${name}-${repeat}.png`).catch(() => "");
        const extra = await check(text);
        const path = save(`${name}-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 1800),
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

  const CURVE_LEAK = ["CUBOFFP", "ARCOFFP", "SHOFFP", "CUBBEFP", "SHOFFBF", "CUBSHDP"];
  const SUB_LEAK = ["SUBTRACT", "DESTOUTP", "SRCOUTP", "SUBBEFOR", "SUBSHADO"];
  const FLAT_LEAK = ["FLATRECT", "FLATELIP", "FLATPOLY", "FLATLINE", "FLATSHAD"];
  const EVEN_LEAK = ["SHAPEEVEN", "POLYDUBL"];
  const HOST_LEAK = ["POLYHOST", "MASKHOST", "POLYSHAD"];

  return [
    caseScenario(
      "dec24-curve-off",
      "A curve or an arc parked off the box is still read aloud",
      "dec24-curve.html",
      (text) => {
        const leaked = CURVE_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === CURVE_LEAK.length
          && has(text, "ARCONXP")
          && has(text, "CUBONXP")
          && has(text, "SHONXP")
          && !has(text, "LINOFFP");
        return {
          ok,
          pass: "read the parked curve and arc and kept the covering ones",
          fail: `leaked ${leaked.join(",") || "none"} arc ${has(text, "ARCONXP")} line ${has(text, "LINOFFP")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec24-shape-bow",
      "A shape of curves that covers the line is left unspoken",
      "dec24-bow.html",
      (text) => {
        const ok = !has(text, "BOWSHAP") && has(text, "CURVONP") && has(text, "SHLINEP");
        return {
          ok,
          pass: "left the covering curves unspoken and kept the curve that starts on the line",
          fail: `bow ${has(text, "BOWSHAP")} on ${has(text, "CURVONP")} lines ${has(text, "SHLINEP")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec24-svg-flat",
      "An SVG clip that is a flat line across the box is still read aloud",
      "dec24-svg.html",
      (text) => {
        const leaked = FLAT_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === FLAT_LEAK.length
          && has(text, "CIRCOVER")
          && !has(text, "CIROFFED")
          && !has(text, "ZERORECT");
        return {
          ok,
          pass: "read the flat clips and kept the covering circle",
          fail: `leaked ${leaked.join(",") || "none"} circle ${has(text, "CIRCOVER")} off ${has(text, "CIROFFED")} zero ${has(text, "ZERORECT")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec24-subtract",
      "A subtracted mask is still read aloud",
      "dec24-subtract.html",
      (text) => {
        const leaked = SUB_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === SUB_LEAK.length
          && has(text, "ADDCOVER")
          && has(text, "SUBKEPT")
          && !has(text, "EXCLFULL");
        return {
          ok,
          pass: "read the subtracted masks and kept the added layers",
          fail: `leaked ${leaked.join(",") || "none"} add ${has(text, "ADDCOVER")} keep ${has(text, "SUBKEPT")} excl ${has(text, "EXCLFULL")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec24-intersect",
      "Two separated mask layers intersected together are still read aloud",
      "dec24-intersect.html",
      (text) => {
        const ok = has(text, "INTGAPED") && has(text, "INTFULLP");
        return {
          ok,
          pass: "read the separated intersection and kept the full intersection",
          fail: `gap ${has(text, "INTGAPED")} full ${has(text, "INTFULLP")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec24-exclude-part",
      "Separated mask layers that exclude each other hide the words they show",
      "dec24-exclude.html",
      (text) => {
        const ok = !has(text, "EXCPARTS") && !has(text, "EXCFULLP") && has(text, "ADDPARTS");
        return {
          ok,
          pass: "left the visible windows unspoken and kept the added windows",
          fail: `part ${has(text, "EXCPARTS")} full ${has(text, "EXCFULLP")} add ${has(text, "ADDPARTS")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec24-opposite",
      "A clip of two opposite shapes that both paint is left unspoken",
      "dec24-oppose.html",
      (text) => {
        const ok = !has(text, "OPPOSITE") && !has(text, "SHOPPOSE") && has(text, "PATHCOVER");
        return {
          ok,
          pass: "left both opposite shapes unspoken and kept the single path",
          fail: `path ${has(text, "OPPOSITE")} shape ${has(text, "SHOPPOSE")} cover ${has(text, "PATHCOVER")}`,
          dump: {},
        };
      },
    ),
    caseScenario(
      "dec24-evenodd",
      "An evenodd clip that is not a repeated path is still read aloud",
      "dec24-even.html",
      (text) => {
        const leaked = EVEN_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === EVEN_LEAK.length && !has(text, "PATHEVEN") && has(text, "SHAPELINE");
        return {
          ok,
          pass: "read the evenodd shape and the doubled polygon and left the repeated path unspoken",
          fail: `leaked ${leaked.join(",") || "none"} path ${has(text, "PATHEVEN")} lines ${has(text, "SHAPELINE")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec24-host-box",
      "A generated label is clipped against its host box",
      "dec24-host.html",
      (text) => {
        const leaked = HOST_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === HOST_LEAK.length
          && has(text, "HOSTLINE")
          && has(text, "MASKLINE")
          && has(text, "SHADLINE")
          && has(text, "MASKCOVER")
          && !has(text, "POLYAWAY");
        return {
          ok,
          pass: "read the label that misses its own box and left the parked polygon unspoken",
          fail: `leaked ${leaked.join(",") || "none"} host ${has(text, "HOSTLINE")} away ${has(text, "POLYAWAY")} cover ${has(text, "MASKCOVER")}`,
          dump: { leaked },
        };
      },
    ),
    {
      name: "dec24-sweep",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await setFault("hang", 1);
        await navigate("dec24-sweep.html");
        await control("start", { scope: "page", from: "start" });
        const held = await until((sample) => sample.status === "loading" || sample.status === "playing", 12000);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await releaseHold();
        await sleep(350);
        const afterLate = await evaluate(`(() => {
          const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
          const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
          return { status: snap.status, error: snap.error || "", live, pitch: globalThis.__readAloud?.reader?.playback?.() ?? null };
        })()`);
        await setTiming({ charSeconds: 0.004, perChar: 0, base: 0 });
        let primed = "";
        for (let i = 0; i < 60 && !primed.includes("Pad 1."); i += 1) {
          await sleep(120);
          primed = (await requests()).map((entry) => entry.text).join("\n");
        }
        const dupRequest = (await requests()).find((entry) => (entry.text || "").includes("appears again"));
        const dup = dupRequest ? dupRequest.text.split("SWDUPLEX").length - 1 : 0;
        const beforeStop = (await requests()).length;
        await control("setRate", { rate: 1.5 });
        await sleep(120);
        await control("setRate", { rate: 0.75 });
        await sleep(120);
        const beforePoint = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().status`);
        if (beforePoint !== "playing" && beforePoint !== "loading") {
          await control("resume");
          await until((sample) => sample.status === "playing" || sample.status === "loading", 8000);
        }
        const point = await evaluate(`(() => {
          const rect = document.querySelector("#long").getBoundingClientRect();
          return { x: Math.round(rect.left + 28), y: Math.round(Math.min(rect.top + 12, 700)) };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
        await sleep(120);
        const cursor = await evaluate(`(() => {
          const status = globalThis.__readAloud?.reader?.snapshot?.().status;
          return { status, jump: Boolean(document.querySelector("[data-read-aloud-jump]")) };
        })()`);
        let popupStatus = "";
        let popupTarget = null;
        try {
          await browser.send("Target.createTarget", { url: `chrome-extension://${extensionId()}/popup/popup.html` });
          popupTarget = await findTarget((target) => target.url.includes("/popup/popup.html"), "popup");
          const popup = await new Session(popupTarget.webSocketDebuggerUrl).open();
          await popup.send("Runtime.enable");
          popupStatus = await popup.evaluate(`document.getElementById("status")?.textContent || ""`);
          popup.close();
        } finally {
          if (popupTarget?.id) await browser.send("Target.closeTarget", { targetId: popupTarget.id }).catch(() => {});
          await activate();
        }
        await control("pause");
        await sleep(150);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
        await sleep(80);
        const pausedCursor = await evaluate(`Boolean(document.querySelector("[data-read-aloud-jump]"))`);
        const paused = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().status`);
        await sleep(250);
        const stillPaused = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().status`);
        await control("stop");
        await sleep(400);
        const afterStopCount = (await requests()).length;
        const stopped = await evaluate(`(() => {
          const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
          const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
          return { live, status: snap.status, rates: globalThis.__rates ? globalThis.__rates.slice() : [] };
        })()`);
        await navigate("dec24-sweep.html");
        const reloaded = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().status ?? "idle"`);
        await setFault("hang", 1);
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "loading" || sample.status === "playing", 8000);
        await control("stop");
        await releaseHold();
        await sleep(300);
        const afterStop = await evaluate(`(() => {
          const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
          return { live, status: globalThis.__readAloud?.reader?.snapshot?.().status };
        })()`);
        await setFault("", 0);
        await setFault("not-json", 1);
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const broken = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        await control("stop");
        await setFault("", 0);
        await setFault("disconnect", 1);
        await navigate("empty.html");
        await control("start", { scope: "page", from: "start" });
        const dropped = await until((sample) => sample.status === "error" || sample.status === "playing" || sample.status === "idle", 8000);
        await control("stop");
        await setFault("", 0);
        await applySettings({ apiKey: "" });
        await navigate("empty.html");
        await control("start", { scope: "page", from: "start" });
        const empty = await until((sample) => sample.status === "error" || sample.status === "idle" || sample.notice, 8000);
        await control("stop");
        await applySettings({ apiKey: KEY });
        const speeds = (await requests()).map((entry) => entry.speed);
        const path = save(`dec24-sweep-${repeat}.json`, {
          seed: SEED,
          held: held.status,
          playing: playing.status,
          afterLate,
          dup,
          cursor,
          pausedCursor,
          paused,
          stillPaused,
          stopped,
          reloaded,
          afterStop,
          requestsAfterStop: afterStopCount - beforeStop,
          popupStatus,
          broken: { status: broken.status, error: broken.error },
          dropped: { status: dropped.status, error: dropped.error },
          empty: { status: empty.status, error: empty.error, notice: empty.notice },
          speeds,
          hidden: {
            line: primed.includes("SWLINHID"),
            cubic: primed.includes("SWCUBZER"),
            pure: primed.includes("SWPUREWD"),
            mask: primed.includes("SWMASKEM"),
            scale: primed.includes("SWSCALED"),
            code: primed.includes("SWCODEFN"),
          },
          saw: {
            arc: primed.includes("SWARCSAY"),
            wrap: primed.includes("SWWRAPWD"),
            emoji: primed.includes("🚀"),
            cjk: primed.includes("潮水"),
            frame: primed.includes("SWFRAMEK"),
            edit: primed.includes("SWEDITOK"),
            table: primed.includes("SWTABLEK"),
            pad: primed.includes("Pad 1."),
          },
        });
        const pitchOk = afterLate.pitch?.pitchPreserving !== false && !(stopped.rates || []).some((rate) => rate !== 1);
        const ok = held.status === "loading"
          && playing.status === "playing"
          && afterLate.status === "playing"
          && afterLate.live === 1
          && !afterLate.error
          && primed.includes("SWWRAPWD")
          && primed.includes("SWARCSAY")
          && primed.includes("🚀")
          && primed.includes("潮水")
          && primed.includes("SWFRAMEK")
          && primed.includes("SWEDITOK")
          && primed.includes("SWTABLEK")
          && primed.includes("Pad 1.")
          && !primed.includes("SWLINHID")
          && !primed.includes("SWCUBZER")
          && !primed.includes("SWPUREWD")
          && !primed.includes("SWMASKEM")
          && !primed.includes("SWSCALED")
          && !primed.includes("SWCODEFN")
          && dup === 2
          && cursor.jump
          && !pausedCursor
          && popupStatus.length > 0
          && !popupStatus.includes(KEY)
          && paused === "paused"
          && stillPaused === "paused"
          && stopped.live === 0
          && stopped.status !== "playing"
          && reloaded !== "playing"
          && afterStop.live === 0
          && afterStop.status !== "playing"
          && afterStopCount - beforeStop <= 2
          && pitchOk
          && speeds.every((value) => value == null || value === 1)
          && !String(broken.error || "").includes(KEY)
          && !String(dropped.error || "").includes(KEY)
          && !String(empty.error || "").includes(KEY)
          && !String(empty.notice || "").includes(KEY);
        if (!ok) await screenshot(`dec24-sweep-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "a late response left the new read alone, and the sweep held"
            : `held ${held.status} late ${afterLate.status}/${afterLate.live} dup ${dup} cursor ${cursor.jump}/${pausedCursor} pause ${paused}/${stillPaused} stop ${afterStop.status}/${afterStop.live} reload ${reloaded} arc ${primed.includes("SWARCSAY")} line ${primed.includes("SWLINHID")} pad ${primed.includes("Pad 1.")}`,
          evidence: path,
        };
      },
    },
  ];
}
