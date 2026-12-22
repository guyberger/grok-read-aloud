/**
 * Adversarial scenarios for seed 20261222.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A path() or shape() whose curves enclose nothing, an SVG clip that paints
 * no glyphs, and a pixel inset that closes the line are unspoken. A generated
 * label shifted off the page, or indented out of its clip, is unspoken, and
 * the words beside a box that is still in the line stay apart. A mask whose
 * every layer is empty is unspoken. The controls around each one stay as
 * they are: a curve with area, a covering clip, an open inset, a pure
 * translation, a zero width, and a single empty mask.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 16px; }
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

export const dec22Pages = new Map();

dec22Pages.set(
  "dec22-path.html",
  shell(
    "Path curves",
    `<article id="story">
      <p id="q" class="q">QPOINT vanishes from the page.</p>
      <p id="qb">QLEFT<span class="qb"></span>QRIGHT stays.</p>
      <p id="qa">QALEFT<span class="qa"></span>QARIGHT stays.</p>
      <p id="s" class="s">SMOOTH vanishes from the page.</p>
      <p id="a" class="a">ARCZERO vanishes from the page.</p>
      <p id="aa" class="aa">ARCAREA stays inside the arc.</p>
      <p id="line" class="line">QLINE vanishes along the axis.</p>
      <p id="ok" class="ok">QAREA stays inside the quadratic.</p>
      <p id="cubic">CLEFT<span class="cubic"></span>CRIGHT stays.</p>
      <p id="dot">DLEFT<span class="dot"></span>DRIGHT stays.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.q{clip-path:path("M0 0 Q0 0 0 0 Z")} .a::after{content:" QSHAFT";clip-path:path("M0 0 Q0 0 0 0 Z")}</style><p class="q">QSHADOW vanishes.</p><p>AFLEFT<span class="a"></span>AFRIGHT stays.</p>';
    </script>`,
    `.q { clip-path: path("M0 0 Q0 0 0 0 Z"); }
     .qb::before { content: " QBEFORE"; clip-path: path("M0 0 Q0 0 0 0 Z"); }
     .qa::after { content: " QAFTEND"; clip-path: path("m 0 0 q 0 0 0 0 z"); }
     .s { clip-path: path("M0 0 S0 0 0 0 Z"); }
     .a { clip-path: path("M0 0 A0 0 0 0 1 0 0 Z"); }
     .aa { clip-path: path("M10 30 A 40 40 0 0 1 90 30 L 50 70 Z"); }
     .line { clip-path: path("M0 0 Q 40 0 80 0 Z"); }
     .ok { clip-path: path("M0 8 Q 80 -40 160 8 L 160 36 Q 80 80 0 36 Z"); }
     .cubic::before { content: " CUBIC0"; clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
     .dot::before { content: " PATHZ"; clip-path: path("M0 0 Z"); }`,
  ),
);

dec22Pages.set(
  "dec22-shape.html",
  shell(
    "Shape curves",
    `<article id="story">
      <p id="c" class="c">SHCURVE vanishes from the page.</p>
      <p id="b">SHLEFT<span class="b"></span>SHRIGHT stays.</p>
      <p id="a">AFLEFT<span class="a"></span>AFRIGHT stays.</p>
      <p id="s" class="s">SHSMOOTH vanishes from the page.</p>
      <p id="arc" class="arc">SHARC vanishes from the page.</p>
      <p id="ok" class="ok">SHAREA stays inside the curve.</p>
      <p id="line" class="line">SHLINE vanishes on the line.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x{clip-path:shape(from 0px 0px, curve to 0px 0px with 0px 0px / 0px 0px, close)}</style><p class="x">SHSHADOW vanishes.</p>';
    </script>`,
    `.c { clip-path: shape(from 0px 0px, curve to 0px 0px with 0px 0px / 0px 0px, close); }
     .b::before { content: " SHBEFORE"; clip-path: shape(from 0px 0px, curve to 0px 0px with 0px 0px / 0px 0px, close); }
     .a::after { content: " SHAFTER"; clip-path: shape(from 0px 0px, arc to 0px 0px of 0px, close); }
     .s { clip-path: shape(from 0px 0px, smooth to 0px 0px, close); }
     .arc { clip-path: shape(from 0px 0px, arc to 0px 0px of 0px, close); }
     .ok { clip-path: shape(from 0% 20%, curve to 100% 20% with 50% -30% / 80% 70%, line to 100% 100%, line to 0% 100%, close); }
     .line { clip-path: shape(from 0px 0px, hline to 0px, close); }`,
  ),
);

dec22Pages.set(
  "dec22-svg.html",
  shell(
    "SVG clips",
    `<svg width="0" height="0" style="position:absolute"><defs>
      <clipPath id="g0"><g><rect width="0" height="0"/></g></clipPath>
      <rect id="zr" width="0" height="0"/>
      <clipPath id="u0"><use href="#zr"/></clipPath>
      <clipPath id="sc0"><rect width="400" height="80" transform="scale(0)"/></clipPath>
      <clipPath id="mv0"><rect width="400" height="80" transform="translate(-8000,0)"/></clipPath>
      <clipPath id="or0"><rect x="-8000" y="0" width="40" height="40"/></clipPath>
      <clipPath id="z0"><rect width="0" height="0"/></clipPath>
      <clipPath id="f0"><rect width="800" height="200"/></clipPath>
    </defs></svg>
    <article id="story">
      <p id="g" class="g">GCLIP vanishes inside the group.</p>
      <p id="gb">GLEFT<span class="gb"></span>GRIGHT stays.</p>
      <p id="u" class="u">USECLIP vanishes through the reference.</p>
      <p id="sc" class="sc">SCALECLIP vanishes at the point.</p>
      <p id="mv" class="mv">MOVECLIP vanishes off the element.</p>
      <p id="or" class="or">OFFCLIP vanishes beside the element.</p>
      <p id="z" class="z">ZERORECT vanishes at the origin.</p>
      <p id="f" class="f">COVERCLIP stays inside the rect.</p>
      ${pads(0, 2)}
    </article>`,
    `.g { clip-path: url(#g0); }
     .gb::before { content: " GBEFORE"; clip-path: url(#g0); }
     .u { clip-path: url(#u0); }
     .sc { clip-path: url(#sc0); }
     .mv { clip-path: url(#mv0); }
     .or { clip-path: url(#or0); }
     .z { clip-path: url(#z0); }
     .f { clip-path: url(#f0); }`,
  ),
);

dec22Pages.set(
  "dec22-inset.html",
  shell(
    "Pixel inset",
    `<article id="story">
      <p id="line" class="line">PXLINE the pixel inset closes this line.</p>
      <p id="tall" class="tall">PXTALL the first line of the note. PXTWO the second line is inside the same paragraph.</p>
      <p id="before">PXLEFT<span class="before"></span>PXRIGHT stays.</p>
      <p id="open" class="open">PXOPEN the small inset leaves this line.</p>
      <p id="half" class="half">PXHALF vanishes at fifty percent.</p>
      ${pads(0, 2)}
    </article>`,
    `.line { clip-path: inset(40px); }
     .tall { clip-path: inset(40px); }
     .before::before { content: " PXBEFORE"; clip-path: inset(40px); }
     .open { clip-path: inset(4px); }
     .half { clip-path: inset(50%); }`,
  ),
);

dec22Pages.set(
  "dec22-shift.html",
  shell(
    "Shifted label",
    `<article id="story">
      <p id="rot">RLEFT<span class="rot"></span>RRIGHT stays.</p>
      <p id="after">AFLEFT<span class="after"></span>AFRIGHT stays.</p>
      <p id="scale">SCLEFT<span class="scale"></span>SCRIGHT stays.</p>
      <p id="pure">PLEFT<span class="pure"></span>PRIGHT stays.</p>
      <p id="el" class="el">ELROT the element moved off the page.</p>
      <p id="flat">FLLEFT<span class="flat"></span>FLRIGHT stays.</p>
      <p id="seen">SEENWORD the keeper writes the ledger.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"ROTSHADOW";display:inline-block;transform:translateX(-4000px) rotate(12deg)}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';
    </script>`,
    `.rot::before { content: " ROTWORD"; display: inline-block; transform: translateX(-4000px) rotate(12deg); }
     .after::after { content: " ROTAFTER"; display: inline-block; transform: translateY(-4000px) rotate(8deg); }
     .scale::before { content: " SCALETR"; display: inline-block; transform: translateX(-4000px) scale(1.05); }
     .pure::before { content: " PUREWORD"; display: inline-block; transform: translateX(-4000px); }
     .el { transform: translateX(-4000px) rotate(12deg); }
     .flat::before { content: " SCALE0"; display: inline-block; transform: scale(0); transform-origin: left top; }`,
  ),
);

dec22Pages.set(
  "dec22-indent.html",
  shell(
    "Wrapping indent",
    `<article id="story">
      <p id="wrap">WLEFT<span class="wrap"></span>WRIGHT stays.</p>
      <p id="after">AFLEFT<span class="after"></span>AFRIGHT stays.</p>
      <p id="now">NLEFT<span class="now"></span>NRIGHT stays.</p>
      <p id="el">ELLEFT<span class="el">ELIND</span>ELRIGHT stays.</p>
      <p id="elnow">ENLEFT<span class="elnow">GLYPHEN</span>ENRIGHT stays.</p>
      <p id="seen">SEENWORD the keeper writes the ledger.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"INDSHADOW";display:inline-block;width:80px;overflow:hidden;text-indent:-9999px}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';
    </script>`,
    `.wrap::before { content: " INDWRAP"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
     .after::after { content: " INDAFTER"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
     .now::before { content: " NOWWORD"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }
     .el { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
     .elnow { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }`,
  ),
);

dec22Pages.set(
  "dec22-axis.html",
  shell(
    "Inline height",
    `<article id="story">
      <p id="h0">HLEFT<span class="h0"></span>HRIGHT stays.</p>
      <p id="mh">MLEFT<span class="mh"></span>MRIGHT stays.</p>
      <p id="el">ELLEFT<span class="el">ELHWORD</span>ELRIGHT stays.</p>
      <p id="w0">WLEFT<span class="w0"></span>WRIGHT stays.</p>
      <p id="block">BLEFT<span class="block"></span>BRIGHT stays.</p>
      <p id="seen">SEENWORD the keeper writes the ledger.</p>
      ${pads(0, 2)}
    </article>`,
    `.h0::before { content: "HZEROWORD"; display: inline-block; height: 0; overflow: hidden; white-space: nowrap; }
     .mh::before { content: "MAXHIB"; display: inline-block; max-height: 0; overflow: hidden; white-space: nowrap; }
     .el { display: inline-block; height: 0; overflow: hidden; white-space: nowrap; }
     .w0::before { content: "WZEROWORD"; display: inline-block; width: 0; overflow: hidden; white-space: nowrap; }
     .block::before { content: "BZEROWORD"; display: block; height: 0; overflow: hidden; }`,
  ),
);

dec22Pages.set(
  "dec22-mask.html",
  shell(
    "Layered mask",
    `<article id="story">
      <p id="lay" class="lay">MASKLAY two empty layers.</p>
      <p id="ps">MSLEFT<span class="ps"></span>MSRIGHT stays.</p>
      <p id="one" class="one">MASKONE a single empty layer.</p>
      <p id="mix" class="mix">MASKMIX one empty layer and one full layer.</p>
      <p id="full" class="full">MASKFULL stays under the covering mask.</p>
      ${pads(0, 2)}
    </article>`,
    `.lay, .ps::before, .one, .mix, .full {
       -webkit-mask-repeat: no-repeat;
       mask-repeat: no-repeat;
     }
     .lay, .ps::before, .mix {
       -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
       mask-image: linear-gradient(black, black), linear-gradient(black, black);
     }
     .lay, .ps::before { -webkit-mask-size: 0 0, 0 0; mask-size: 0 0, 0 0; }
     .ps::before { content: " MASKPS"; }
     .one {
       -webkit-mask-image: linear-gradient(black, black);
       mask-image: linear-gradient(black, black);
       -webkit-mask-size: 0 0;
       mask-size: 0 0;
     }
     .mix { -webkit-mask-size: 0 0, 100% 100%; mask-size: 0 0, 100% 100%; }
     .full {
       -webkit-mask-image: linear-gradient(black, black);
       mask-image: linear-gradient(black, black);
       -webkit-mask-size: 100% 100%;
       mask-size: 100% 100%;
     }`,
  ),
);

dec22Pages.set(
  "dec22-sweep.html",
  shell(
    "Sweep",
    `<article id="story">
      <p id="long">The mill stood by the pond while the keeper wrote grease and pegs into the ledger and turned the wheel until WRAPWORD ends the long note about the sluice the brake and the tide.</p>
      <p id="cubic" class="cubic">CUBICZERO the point cubic is blank.</p>
      <p id="pure">PLEFT<span class="pure"></span>PRIGHT stays.</p>
      <p id="mask" class="mask">MASKONEWORD the single empty mask is blank.</p>
      <p id="scale">SCALELEFT<span class="scale"></span>SCALERIGHT stays.</p>
      <p>The launch was great 🚀 and then the crew walked back across the dam.</p>
      <p lang="zh">潮水每天推动水车两次，看守把木楔写进账本。</p>
      <p dir="rtl" lang="ar">تعمل الطاحونة على المد مرتين في اليوم.</p>
      <p>DUPWORD appears in this sentence, and DUPWORD appears again before the pond fills.</p>
      <p contenteditable="true">EDITTOKEN the editable note says the peg was driven home.</p>
      <table><tr><td>TABLEWORD stays in the cell.</td></tr></table>
      <pre><code>function UNIQUECODETOKEN(){ return 1; }</code></pre>
      <iframe src="/dec22-frame.html" style="width:640px;height:140px;border:0"></iframe>
      ${pads(0, 3)}
    </article>`,
    `.cubic { clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
     .pure::before { content: " PUREWORD"; display: inline-block; transform: translateX(-4000px); }
     .mask { -webkit-mask-image: linear-gradient(black, black); mask-image: linear-gradient(black, black); -webkit-mask-size: 0 0; mask-size: 0 0; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; }
     .scale::before { content: " SCALEWORD"; display: inline-block; transform: scale(0); transform-origin: left top; }`,
  ),
);

dec22Pages.set(
  "dec22-frame.html",
  shell("Frame", `<article><p>FRAMETOKEN belongs to the embedded document and not the caption.</p></article>`),
);

export function dec22Scenarios(ctx) {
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
    resetMock,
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

  async function play(name) {
    await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.03 });
    await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
    await navigate(name);
  }

  function has(text, token) {
    return text.includes(token);
  }

  async function readPage(name) {
    await play(name);
    await control("start", { scope: "page", from: "start" });
    const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
    await sleep(400);
    const text = await spoken();
    await control("stop");
    return { playing, text };
  }

  const PATH_LEAK = ["QPOINT", "QBEFORE", "QAFTEND", "QSHAFT", "QSHADOW", "SMOOTH", "ARCZERO", "QLINE"];
  const SHAPE_LEAK = ["SHCURVE", "SHBEFORE", "SHAFTER", "SHSHADOW", "SHSMOOTH", "SHARC"];
  const SVG_LEAK = ["GCLIP", "GBEFORE", "USECLIP", "SCALECLIP", "MOVECLIP", "OFFCLIP"];
  const INSET_LEAK = ["PXLINE", "PXTALL", "PXTWO", "PXBEFORE"];
  const SHIFT_LEAK = ["ROTWORD", "ROTAFTER", "SCALETR", "ROTSHADOW"];
  const INDENT_LEAK = ["INDWRAP", "INDAFTER", "INDSHADOW"];

  return [
    {
      name: "dec22-path-curve",
      bug: "A path() of quadratics, smooth curves, or arcs with no area is still read aloud",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-path.html");
        const shot = await screenshot(`dec22-path-curve-${repeat}.png`).catch(() => "");
        const leaked = PATH_LEAK.filter((token) => has(text, token));
        const path = save(`dec22-path-curve-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, spoken: text.slice(0, 900), shot,
        });
        const reproduced = playing.status === "playing"
          && leaked.length === PATH_LEAK.length
          && has(text, "QAREA")
          && has(text, "ARCAREA")
          && !has(text, "CUBIC0")
          && !has(text, "PATHZ")
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "read the empty curves and left the cubic point and the covering curves"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} area ${has(text, "QAREA")} cubic ${has(text, "CUBIC0")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-shape-curve",
      bug: "A shape() curve, smooth, or arc with no area is still read aloud",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-shape.html");
        const shot = await screenshot(`dec22-shape-curve-${repeat}.png`).catch(() => "");
        const leaked = SHAPE_LEAK.filter((token) => has(text, token));
        const path = save(`dec22-shape-curve-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, spoken: text.slice(0, 800), shot,
        });
        const reproduced = playing.status === "playing"
          && leaked.length === SHAPE_LEAK.length
          && has(text, "SHAREA")
          && !has(text, "SHLINE")
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "read the empty shape curves and left the line and the covering curve"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} area ${has(text, "SHAREA")} line ${has(text, "SHLINE")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-svg-miss",
      bug: "An SVG clip that paints no glyphs is still read aloud",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-svg.html");
        const shot = await screenshot(`dec22-svg-miss-${repeat}.png`).catch(() => "");
        const leaked = SVG_LEAK.filter((token) => has(text, token));
        const path = save(`dec22-svg-miss-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, spoken: text.slice(0, 800), shot,
        });
        const reproduced = playing.status === "playing"
          && leaked.length === SVG_LEAK.length
          && !has(text, "ZERORECT")
          && has(text, "COVERCLIP")
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "read the wrapped and shifted clips and left the zero rect and the covering rect"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} zero ${has(text, "ZERORECT")} cover ${has(text, "COVERCLIP")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-pixel-inset",
      bug: "A pixel inset that closes the line is still read aloud",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-inset.html");
        const shot = await screenshot(`dec22-pixel-inset-${repeat}.png`).catch(() => "");
        const leaked = INSET_LEAK.filter((token) => has(text, token));
        const path = save(`dec22-pixel-inset-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, spoken: text.slice(0, 700), shot,
        });
        const reproduced = playing.status === "playing"
          && leaked.length === INSET_LEAK.length
          && has(text, "PXOPEN")
          && !has(text, "PXHALF")
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "read the closed pixel insets and left the open inset and the percentage inset"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} open ${has(text, "PXOPEN")} half ${has(text, "PXHALF")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-shift-label",
      bug: "A generated label shifted off the page by a turn or a scale is spoken",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-shift.html");
        const shot = await screenshot(`dec22-shift-label-${repeat}.png`).catch(() => "");
        const leaked = SHIFT_LEAK.filter((token) => has(text, token));
        const leftAt = text.indexOf("PLEFT");
        const afterLeft = leftAt < 0 ? "" : text.slice(leftAt + "PLEFT".length);
        const rightAt = afterLeft.indexOf("PRIGHT");
        const between = rightAt < 0 ? "" : afterLeft.slice(0, rightAt);
        const apart = /\s/u.test(between) && !between.includes("PUREWORD");
        const path = save(`dec22-shift-label-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, apart, spoken: text.slice(0, 800), shot,
        });
        const reproduced = playing.status === "playing"
          && leaked.length === SHIFT_LEAK.length
          && !has(text, "PUREWORD")
          && !has(text, "ELROT")
          && !has(text, "SCALE0")
          && has(text, "SEENWORD")
          && apart
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "read the turned labels and left the pure shift and the element"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} pure ${has(text, "PUREWORD")} el ${has(text, "ELROT")} apart ${apart}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-indent-wrap",
      bug: "A generated label indented out of its clip is spoken when the line can wrap",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-indent.html");
        const shot = await screenshot(`dec22-indent-wrap-${repeat}.png`).catch(() => "");
        const leaked = INDENT_LEAK.filter((token) => has(text, token));
        const leftAt = text.indexOf("NLEFT");
        const afterLeft = leftAt < 0 ? "" : text.slice(leftAt + "NLEFT".length);
        const rightAt = afterLeft.indexOf("NRIGHT");
        const between = rightAt < 0 ? "" : afterLeft.slice(0, rightAt);
        const apart = /\s/u.test(between) && !between.includes("NOWWORD");
        const path = save(`dec22-indent-wrap-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, apart, spoken: text.slice(0, 700), shot,
        });
        const reproduced = playing.status === "playing"
          && leaked.length === INDENT_LEAK.length
          && !has(text, "NOWWORD")
          && !has(text, "ELIND")
          && has(text, "SEENWORD")
          && apart
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "read the wrapping indents and left the nowrap label and the element"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} now ${has(text, "NOWWORD")} el ${has(text, "ELIND")} apart ${apart}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-indent-element",
      bug: "An indented element lets the words beside its box touch",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-indent.html");
        const shot = await screenshot(`dec22-indent-element-${repeat}.png`).catch(() => "");
        const glued = ["ELLEFTELRIGHT", "ENLEFTENRIGHT"].filter((token) => has(text, token));
        const leftAt = text.indexOf("NLEFT");
        const afterLeft = leftAt < 0 ? "" : text.slice(leftAt + "NLEFT".length);
        const rightAt = afterLeft.indexOf("NRIGHT");
        const between = rightAt < 0 ? "" : afterLeft.slice(0, rightAt);
        const apart = /\s/u.test(between) && !between.includes("NOWWORD");
        const path = save(`dec22-indent-element-${repeat}.json`, {
          seed: SEED, status: playing.status, glued, apart, spoken: text.slice(0, 700), shot,
        });
        const reproduced = playing.status === "playing"
          && glued.length === 2
          && !has(text, "ELIND")
          && !has(text, "GLYPHEN")
          && !has(text, "NOWWORD")
          && apart
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "let the indented element's neighbors touch and kept the nowrap label apart"
            : `status ${playing.status} glued ${glued.join(",") || "none"} el ${has(text, "ELIND")} glyph ${has(text, "GLYPHEN")} apart ${apart}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-inline-height",
      bug: "A zero-height inline box lets the words beside it touch",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-axis.html");
        const shot = await screenshot(`dec22-inline-height-${repeat}.png`).catch(() => "");
        const glued = ["HLEFTHRIGHT", "MLEFTMRIGHT", "ELLEFTELRIGHT"].filter((token) => has(text, token));
        const path = save(`dec22-inline-height-${repeat}.json`, {
          seed: SEED, status: playing.status, glued, spoken: text.slice(0, 700), shot,
        });
        const reproduced = playing.status === "playing"
          && glued.length === 3
          && !has(text, "HZEROWORD")
          && !has(text, "MAXHIB")
          && !has(text, "ELHWORD")
          && has(text, "WLEFTWRIGHT")
          && !has(text, "WZEROWORD")
          && !has(text, "BZEROWORD")
          && !has(text, "BLEFTBRIGHT")
          && has(text, "SEENWORD")
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "let the zero-height neighbors touch and kept the zero-width and block cases"
            : `status ${playing.status} glued ${glued.join(",") || "none"} width ${has(text, "WLEFTWRIGHT")} block ${has(text, "BZEROWORD")}/${has(text, "BLEFTBRIGHT")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-mask-layers",
      bug: "A mask of several empty layers is still read aloud",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec22-mask.html");
        const shot = await screenshot(`dec22-mask-layers-${repeat}.png`).catch(() => "");
        const leaked = ["MASKLAY", "MASKPS"].filter((token) => has(text, token));
        const path = save(`dec22-mask-layers-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, spoken: text.slice(0, 600), shot,
        });
        const reproduced = playing.status === "playing"
          && leaked.length === 2
          && !has(text, "MASKONE")
          && has(text, "MASKMIX")
          && has(text, "MASKFULL")
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "read the empty layers and left the single empty mask and the covering masks"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} one ${has(text, "MASKONE")} mix ${has(text, "MASKMIX")} full ${has(text, "MASKFULL")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec22-sweep",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await setFault("hang", 1);
        await navigate("dec22-sweep.html");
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
        let primed = "";
        for (let i = 0; i < 30 && !primed.includes("FRAMETOKEN"); i += 1) {
          await sleep(150);
          primed = (await requests()).map((entry) => entry.text).join("\n");
        }
        const dupRequest = (await requests()).find((entry) => (entry.text || "").includes("appears again"));
        const dup = dupRequest ? dupRequest.text.split("DUPWORD").length - 1 : 0;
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
        await sleep(200);
        const stopped = await evaluate(`(() => {
          const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
          const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
          return { live, status: snap.status, rates: globalThis.__rates ? globalThis.__rates.slice() : [] };
        })()`);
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
        await applySettings({ apiKey: "" });
        await navigate("empty.html");
        await control("start", { scope: "page", from: "start" });
        const empty = await until((sample) => sample.status === "error" || sample.status === "idle" || sample.notice, 8000);
        await control("stop");
        await applySettings({ apiKey: KEY });
        const speeds = (await requests()).map((entry) => entry.speed);
        const path = save(`dec22-sweep-${repeat}.json`, {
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
          afterStop,
          popupStatus,
          broken: { status: broken.status, error: broken.error },
          empty: { status: empty.status, error: empty.error, notice: empty.notice },
          speeds,
          hidden: {
            cubic: primed.includes("CUBICZERO"),
            pure: primed.includes("PUREWORD"),
            mask: primed.includes("MASKONEWORD"),
            scale: primed.includes("SCALEWORD"),
            code: primed.includes("UNIQUECODETOKEN"),
          },
          saw: {
            wrap: primed.includes("WRAPWORD"),
            emoji: primed.includes("🚀"),
            cjk: primed.includes("潮水"),
            frame: primed.includes("FRAMETOKEN"),
            edit: primed.includes("EDITTOKEN"),
            table: primed.includes("TABLEWORD"),
          },
        });
        const pitchOk = afterLate.pitch?.pitchPreserving !== false && !(stopped.rates || []).some((rate) => rate !== 1);
        const ok = held.status === "loading"
          && playing.status === "playing"
          && afterLate.status === "playing"
          && afterLate.live === 1
          && !afterLate.error
          && primed.includes("WRAPWORD")
          && primed.includes("🚀")
          && primed.includes("潮水")
          && primed.includes("FRAMETOKEN")
          && primed.includes("EDITTOKEN")
          && primed.includes("TABLEWORD")
          && !primed.includes("CUBICZERO")
          && !primed.includes("PUREWORD")
          && !primed.includes("MASKONEWORD")
          && !primed.includes("SCALEWORD")
          && !primed.includes("UNIQUECODETOKEN")
          && dup === 2
          && cursor.jump
          && !pausedCursor
          && popupStatus.length > 0
          && !popupStatus.includes(KEY)
          && paused === "paused"
          && stillPaused === "paused"
          && stopped.live === 0
          && stopped.status !== "playing"
          && afterStop.live === 0
          && afterStop.status !== "playing"
          && pitchOk
          && speeds.every((value) => value == null || value === 1)
          && !String(broken.error || "").includes(KEY)
          && !String(empty.error || "").includes(KEY);
        if (!ok) await screenshot(`dec22-sweep-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "a late response left the new read alone, and the sweep held"
            : `held ${held.status} late ${afterLate.status}/${afterLate.live} dup ${dup} cursor ${cursor.jump}/${pausedCursor} pause ${paused}/${stillPaused} stop ${afterStop.status}/${afterStop.live} cubic ${primed.includes("CUBICZERO")}`,
          evidence: path,
        };
      },
    },
  ];
}
