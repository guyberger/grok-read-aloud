/**
 * Adversarial scenarios for seed 20261223.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A circle or ellipse parked off the line, a polygon or path or shape that
 * misses the line, and an evenodd clip of two matching shapes are unspoken.
 * A black luminance mask and a mask whose layers cancel are unspoken. An SVG
 * clip with no fill area is unspoken. A generated label closed by a pixel
 * inset, or indented on every line, is unspoken. An inline box that still
 * takes width keeps the words beside it apart when its glyphs are flattened,
 * shifted, clipped, or nested in a child. A block of height zero stays its
 * own line. The controls around each one stay as they are.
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

export const dec23Pages = new Map();

dec23Pages.set(
  "dec23-miss.html",
  shell(
    "Clips that miss",
    `<article id="story">
      <p id="circle" class="circle">OFFCIRCLE the circle sits off this line.</p>
      <p id="ell" class="ell">OFFELLIPSE the ellipse sits off this line.</p>
      <p id="poly" class="poly">OFFPOLY the polygon sits off this line.</p>
      <p id="path" class="path">OFFPATH the path sits off this line.</p>
      <p id="shape" class="shape">OFFSHAPE the shape sits off this line.</p>
      <p id="even" class="even">EVENPATH the two subpaths cancel.</p>
      <p>CLEFT<span class="cps"></span>CRIGHT stays.</p>
      <p>ELEFT<span class="eaf"></span>ERIGHT stays.</p>
      <p>PLEFT<span class="pbefore"></span>PRIGHT stays.</p>
      <p>ALEFT<span class="pafter"></span>ARIGHT stays.</p>
      <p>SLEFT<span class="ebefore"></span>SRIGHT stays.</p>
      <p id="coverc" class="coverc">COVERCIRC the circle covers this line.</p>
      <p id="zeroc" class="zeroc">ZEROCIRC the circle is a point.</p>
      <p id="zeroe" class="zeroe">ZEROELL the ellipse is a line.</p>
      <p id="coverp" class="coverp">COVERPOLY the polygon covers this line.</p>
      <p id="coversh" class="coversh">COVERSHAPE the shape covers this line.</p>
      <p id="one" class="one">ONEPATH the single path covers this line.</p>
      <p id="zerop" class="zerop">ZEROPATH the path is a point.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.c{clip-path:circle(8px at -400px 10px)}.p{clip-path:polygon(-400px 0px, -300px 0px, -300px 30px)}.s{clip-path:shape(from -400px 0px, line to -300px 0px, line to -300px 30px, close)}.e{clip-path:path(evenodd, "M0 0 H220 V40 H0 Z M0 0 H220 V40 H0 Z")}</style><p class="c">CIRCSHADOW the circle sits off this line.</p><p class="p">POLYSHADOW the polygon sits off this line.</p><p class="s">SHAPESHADOW the shape sits off this line.</p><p class="e">EVENSHADOW the two subpaths cancel.</p>';
    </script>`,
    `.circle { clip-path: circle(8px at -400px 10px); }
     .ell { clip-path: ellipse(12px 8px at -400px 12px); }
     .poly { clip-path: polygon(-400px 0px, -300px 0px, -300px 30px); }
     .path { clip-path: path("M -400 0 L -300 0 L -300 30 Z"); }
     .shape { clip-path: shape(from -400px 0px, line to -300px 0px, line to -300px 30px, close); }
     .even { clip-path: path(evenodd, "M0 0 H220 V40 H0 Z M0 0 H220 V40 H0 Z"); }
     .cps::before { content: " CIRCLEPS"; display: inline-block; width: 90px; clip-path: circle(8px at -400px 10px); }
     .eaf::after { content: " ELLIPSEAF"; display: inline-block; width: 100px; clip-path: ellipse(10px 8px at -400px 10px); }
     .pbefore::before { content: " POLYBEFORE"; display: inline-block; width: 100px; clip-path: polygon(-400px 0px, -300px 0px, -300px 30px); }
     .pafter::after { content: " PATHAFTER"; display: inline-block; width: 100px; clip-path: path("M -400 0 L -300 0 L -300 30 Z"); }
     .ebefore::before { content: " EVENBEFORE"; display: inline-block; width: 120px; clip-path: path(evenodd, "M0 0 H120 V30 H0 Z M0 0 H120 V30 H0 Z"); }
     .coverc { clip-path: circle(80px at 40px 14px); }
     .zeroc { clip-path: circle(0px); }
     .zeroe { clip-path: ellipse(0px 20px); }
     .coverp { clip-path: polygon(0px 0px, 100% 0px, 100% 100%, 0px 100%); }
     .coversh { clip-path: shape(from 0% 0%, line to 100% 0%, line to 100% 100%, line to 0% 100%, close); }
     .one { clip-path: path("M0 0 H200 V30 H0 Z"); }
     .zerop { clip-path: path("M0 0 Z"); }`,
  ),
);

dec23Pages.set(
  "dec23-mask.html",
  shell(
    "Mask mode",
    `<article id="story">
      <p id="lum" class="lum">LUMBLACK a black luminance mask.</p>
      <p id="lumw" class="lumw">LUMWHITE a white luminance mask.</p>
      <p>LLEFT<span class="lumb"></span>LRIGHT stays.</p>
      <p id="excl" class="excl">EXCLMASK two identical layers exclude.</p>
      <p>XLEFT<span class="exb"></span>XRIGHT stays.</p>
      <p id="add" class="add">ADDMASK two layers add.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.l,.x{mask-image:linear-gradient(black, black), linear-gradient(black, black);-webkit-mask-image:linear-gradient(black, black), linear-gradient(black, black)}.l{mask-mode:luminance;-webkit-mask-mode:luminance}.x{mask-composite:exclude;-webkit-mask-composite:xor}</style><p class="l">LUMSHADOW a black luminance mask.</p><p class="x">EXCLSHADOW two identical layers exclude.</p>';
    </script>`,
    `.lum, .lumb::before {
       mask-image: linear-gradient(black, black);
       -webkit-mask-image: linear-gradient(black, black);
       mask-mode: luminance;
       -webkit-mask-mode: luminance;
     }
     .lumb::before { content: " LUMBEFORE"; }
     .lumw {
       mask-image: linear-gradient(white, white);
       -webkit-mask-image: linear-gradient(white, white);
       mask-mode: luminance;
       -webkit-mask-mode: luminance;
     }
     .excl, .exb::before, .add {
       mask-image: linear-gradient(black, black), linear-gradient(black, black);
       -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
     }
     .excl, .exb::before { mask-composite: exclude; -webkit-mask-composite: xor; }
     .exb::before { content: " EXCLBEFORE"; }
     .add { mask-composite: add; -webkit-mask-composite: source-over; }`,
  ),
);

dec23Pages.set(
  "dec23-svg.html",
  shell(
    "SVG clips",
    `<article id="story">
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="lineclip"><line x1="0" y1="10" x2="400" y2="10"/></clipPath>
        <clipPath id="diagclip"><path d="M0 0 L400 36"/></clipPath>
        <clipPath id="emptyclip"><text></text></clipPath>
        <clipPath id="coverclip"><rect width="400" height="80"/></clipPath>
        <clipPath id="zeroclip"><rect width="0" height="0"/></clipPath>
        <clipPath id="scaleclip" transform="scale(0)"><rect width="400" height="80"/></clipPath>
      </svg>
      <p id="line" class="line">SVGLINE a line clip covers the box.</p>
      <p id="diag" class="diag">SVGDIAG a diagonal path clip.</p>
      <p id="empty" class="empty">SVGEMPTY a text clip with no glyphs.</p>
      <p>BLEFT<span class="before"></span>BRIGHT stays.</p>
      <p id="cover" class="cover">SVGCOVER a covering rect stays.</p>
      <p id="zero" class="zero">SVGZERO a zero rect stays unspoken.</p>
      <p id="scale" class="scale">SVGSCALE a clip scaled on the clip path.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<svg width="0" height="0" style="position:absolute"><clipPath id="d"><path d="M0 0 L300 30"/></clipPath></svg><style>.d{clip-path:url(#d)}</style><p class="d">SVGDSHADOW a diagonal path clip.</p>';
    </script>`,
    `.line { clip-path: url(#lineclip); }
     .diag { clip-path: url(#diagclip); }
     .empty { clip-path: url(#emptyclip); }
     .before::before { content: " SVGLBEFORE"; clip-path: url(#lineclip); }
     .cover { clip-path: url(#coverclip); }
     .zero { clip-path: url(#zeroclip); }
     .scale { clip-path: url(#scaleclip); }`,
  ),
);

dec23Pages.set(
  "dec23-label.html",
  shell(
    "Generated labels",
    `<article id="story">
      <p id="line" class="line">PXLINE the pixel inset closes this line.</p>
      <p id="open" class="open">PXOPEN the inset still leaves this line.</p>
      <p id="hostp" class="host">HOSTBODY the host has several lines of its own text so forty pixels from each edge still leaves a window on the host while the generated label is one short line beside the wheel.</p>
      <p class="haft">HAFTBODY the after host is tall enough that forty pixels from each edge still leaves a window on the host itself while the label is one short line beside the wheel.</p>
      <p>ELEFT<span class="each"></span>ERIGHT stays.</p>
      <p>ALEFT<span class="eacha"></span>ARIGHT stays.</p>
      <p>SLEFT<span class="short"></span>SRIGHT stays.</p>
      <p>WLEFT<span class="wrap"></span>WRIGHT stays.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.h{display:inline-block;width:280px}.h::before{content:" HOSTSHADOW";display:inline-block;width:90px;height:18px;overflow:hidden;clip-path:inset(40px)}.e::before{content:" EACHSHADOW EACHSHADOW EACHSHADOW";display:inline-block;width:80px;overflow:hidden;text-indent:-100% each-line}</style><p class="h">SHADOWBODY the shadow host has several lines of its own text so forty pixels from each edge still leaves a window while the label is one short line.</p><p>SHLEFT<span class="e"></span>SHRIGHT stays.</p>';
    </script>`,
    `.line { clip-path: inset(40px); }
     .open { clip-path: inset(4px); }
     .host, .haft { display: inline-block; width: 280px; }
     .host::before { content: " HOSTINSET"; display: inline-block; width: 90px; height: 18px; overflow: hidden; clip-path: inset(40px); }
     .haft::after { content: " HOSTAFTER"; display: inline-block; width: 90px; height: 18px; overflow: hidden; clip-path: inset(40px); }
     .each::before { content: " EACHLINE EACHLINE EACHLINE"; display: inline-block; width: 80px; overflow: hidden; text-indent: -100% each-line; }
     .eacha::after { content: " EACHAFTER EACHAFTER EACHAFTER"; display: inline-block; width: 80px; overflow: hidden; text-indent: -100% each-line; }
     .short::before { content: " SHORTIND"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
     .wrap::before { content: " WRAPSHOW WRAPSHOW WRAPSHOW"; display: inline-block; width: 90px; overflow: hidden; text-indent: -100%; }`,
  ),
);

dec23Pages.set(
  "dec23-gap.html",
  shell(
    "Inline gaps",
    `<article id="story">
      <p><span id="flL">FLATLEFT</span><span class="flat">FLATWORD</span><span id="flR">FLATRIGHT</span> stays.</p>
      <p><span id="sxL">SXLEFT</span><span class="sx">SXWORD</span><span id="sxR">SXRIGHT</span> stays.</p>
      <p><span id="tuL">TURNLEFT</span><span class="turn">TURNWORD</span><span id="tuR">TURNRIGHT</span> stays.</p>
      <p><span id="slL">SLIDELEFT</span><span class="slide">SLIDEWORD</span><span id="slR">SLIDERIGHT</span> stays.</p>
      <p><span id="reL">RELLEFT</span><span class="rel">RELWORD</span><span id="reR">RELRIGHT</span> stays.</p>
      <p><span id="haL">HALFLEFT</span><span class="half">HALFWORD</span><span id="haR">HALFRIGHT</span> stays.</p>
      <p><span id="hkL">HKEEPLEFT</span><span class="h0">HKEEPWORD</span><span id="hkR">HKEEPRIGHT</span> stays.</p>
      <p><span id="hcL">HCHILDLEFT</span><span class="h0"><em>HCHILDWORD</em></span><span id="hcR">HCHILDRIGHT</span> stays.</p>
      <p><span id="ikL">IKEEPLEFT</span><span class="ind">IKEEPWORD</span><span id="ikR">IKEEPRIGHT</span> stays.</p>
      <p><span id="icL">ICHILDLEFT</span><span class="ind"><em>ICHILDWORD</em></span><span id="icR">ICHILDRIGHT</span> stays.</p>
      <p><span id="wL">WGLUELEFT</span><span class="w0">WGLUEWORD</span><span id="wR">WGLUERIGHT</span> stays.</p>
      <p><span id="gL">GENLEFT</span><span class="gen"></span><span id="gR">GENRIGHT</span> stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.flat { display: inline-block; transform: scale(0); transform-origin: left top; }
     .sx { display: inline-block; transform: scaleX(0); transform-origin: left center; }
     .turn { display: inline-block; rotate: x 90deg; }
     .slide { display: inline-block; transform: translateX(-4000px); }
     .rel { display: inline-block; position: relative; left: -4000px; }
     .half { display: inline-block; width: 80px; clip-path: inset(50%); }
     .h0 { display: inline-block; width: 80px; height: 0; overflow: hidden; }
     .ind { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }
     .w0 { display: inline-block; width: 0; overflow: hidden; }
     .gen::before { content: " GENSCALE"; display: inline-block; transform: scale(0); transform-origin: left top; }`,
  ),
);

dec23Pages.set(
  "dec23-block.html",
  shell(
    "Block height",
    `<article id="story">
      <div>BLOCKLEFT<span class="bz">BLOCKWORD</span>BLOCKRIGHT stays.</div>
      <p>GENBLEFT<span class="gen"></span>GENBRIGHT stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.bz { display: block; height: 0; overflow: hidden; }
     .gen::before { content: " GENBWORD"; display: block; height: 0; overflow: hidden; }`,
  ),
);

dec23Pages.set(
  "dec23-sweep.html",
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
      <iframe src="/dec23-frame.html" style="width:640px;height:140px;border:0"></iframe>
      ${pads(0, 3)}
    </article>`,
    `.cubic { clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
     .pure::before { content: " PUREWORD"; display: inline-block; transform: translateX(-4000px); }
     .mask { -webkit-mask-image: linear-gradient(black, black); mask-image: linear-gradient(black, black); -webkit-mask-size: 0 0; mask-size: 0 0; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; }
     .scale::before { content: " SCALEWORD"; display: inline-block; transform: scale(0); transform-origin: left top; }`,
  ),
);

dec23Pages.set(
  "dec23-frame.html",
  shell("Frame", `<article><p>FRAMETOKEN belongs to the embedded document and not the caption.</p></article>`),
);

export function dec23Scenarios(ctx) {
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
    await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.005 });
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
    let text = "";
    for (let i = 0; i < 40; i += 1) {
      text = await spoken();
      if (text.includes("Pad 1.")) break;
      await sleep(150);
    }
    await control("stop");
    return { playing, text };
  }

  function gap(text, left, right) {
    const at = text.indexOf(left);
    if (at < 0) return null;
    const rest = text.slice(at + left.length);
    const end = rest.indexOf(right);
    if (end < 0) return null;
    return rest.slice(0, end);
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
          spoken: text.slice(0, 1600),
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

  const CIRCLE_LEAK = ["OFFCIRCLE", "OFFELLIPSE", "CIRCLEPS", "ELLIPSEAF", "CIRCSHADOW"];
  const MISS_LEAK = ["OFFPOLY", "OFFPATH", "OFFSHAPE", "POLYBEFORE", "PATHAFTER", "POLYSHADOW", "SHAPESHADOW"];
  const EVEN_LEAK = ["EVENPATH", "EVENBEFORE", "EVENSHADOW"];
  const LUM_LEAK = ["LUMBLACK", "LUMBEFORE", "LUMSHADOW"];
  const EXCL_LEAK = ["EXCLMASK", "EXCLBEFORE", "EXCLSHADOW"];
  const SVG_LEAK = ["SVGLINE", "SVGDIAG", "SVGEMPTY", "SVGLBEFORE", "SVGDSHADOW"];
  const HOST_LEAK = ["HOSTINSET", "HOSTAFTER", "HOSTSHADOW"];
  const EACH_LEAK = ["EACHLINE", "EACHAFTER", "EACHSHADOW"];

  return [
    caseScenario(
      "dec23-parked-circle",
      "A circle or ellipse parked off the line is still read aloud",
      "dec23-miss.html",
      (text) => {
        const leaked = CIRCLE_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === CIRCLE_LEAK.length
          && has(text, "COVERCIRC")
          && !has(text, "ZEROCIRC")
          && !has(text, "ZEROELL");
        return {
          ok,
          pass: "read the parked circle and ellipse and left the point and the covering circle",
          fail: `leaked ${leaked.join(",") || "none"} cover ${has(text, "COVERCIRC")} zero ${has(text, "ZEROCIRC")}/${has(text, "ZEROELL")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec23-miss-shape",
      "A polygon, path, or shape that misses the line is still read aloud",
      "dec23-miss.html",
      (text) => {
        const leaked = MISS_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === MISS_LEAK.length
          && has(text, "COVERPOLY")
          && has(text, "COVERSHAPE")
          && has(text, "ONEPATH")
          && !has(text, "ZEROPATH");
        return {
          ok,
          pass: "read the shapes that miss the line and left the point and the covering shapes",
          fail: `leaked ${leaked.join(",") || "none"} cover ${has(text, "COVERPOLY")}/${has(text, "COVERSHAPE")} zero ${has(text, "ZEROPATH")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec23-evenodd",
      "An evenodd clip of two matching shapes is still read aloud",
      "dec23-miss.html",
      (text) => {
        const leaked = EVEN_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === EVEN_LEAK.length && has(text, "ONEPATH") && !has(text, "ZEROPATH");
        return {
          ok,
          pass: "read the cancelled evenodd clip and left the point path",
          fail: `leaked ${leaked.join(",") || "none"} one ${has(text, "ONEPATH")} zero ${has(text, "ZEROPATH")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec23-luminance",
      "A black luminance mask is still read aloud",
      "dec23-mask.html",
      (text) => {
        const leaked = LUM_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === LUM_LEAK.length && has(text, "LUMWHITE") && has(text, "ADDMASK");
        return {
          ok,
          pass: "read the black luminance mask and left the white one spoken",
          fail: `leaked ${leaked.join(",") || "none"} white ${has(text, "LUMWHITE")} add ${has(text, "ADDMASK")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec23-exclude",
      "A mask whose layers cancel is still read aloud",
      "dec23-mask.html",
      (text) => {
        const leaked = EXCL_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === EXCL_LEAK.length && has(text, "ADDMASK") && has(text, "LUMWHITE");
        return {
          ok,
          pass: "read the cancelled mask and left the added layers spoken",
          fail: `leaked ${leaked.join(",") || "none"} add ${has(text, "ADDMASK")} white ${has(text, "LUMWHITE")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec23-svg-empty",
      "An SVG clip with no fill area is still read aloud",
      "dec23-svg.html",
      (text) => {
        const leaked = SVG_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === SVG_LEAK.length
          && has(text, "SVGCOVER")
          && !has(text, "SVGZERO")
          && !has(text, "SVGSCALE");
        return {
          ok,
          pass: "read the empty SVG clips and left the zero rect, the scaled clip, and the covering rect",
          fail: `leaked ${leaked.join(",") || "none"} cover ${has(text, "SVGCOVER")} zero ${has(text, "SVGZERO")} scale ${has(text, "SVGSCALE")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec23-host-inset",
      "A generated label closed by a pixel inset is spoken on a taller host",
      "dec23-label.html",
      (text) => {
        const leaked = HOST_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === HOST_LEAK.length
          && has(text, "HOSTBODY")
          && has(text, "HAFTBODY")
          && has(text, "PXOPEN")
          && !has(text, "PXLINE");
        return {
          ok,
          pass: "read the closed label on the taller host and left the closed line unspoken",
          fail: `leaked ${leaked.join(",") || "none"} body ${has(text, "HOSTBODY")} open ${has(text, "PXOPEN")} line ${has(text, "PXLINE")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec23-each-line",
      "A generated label indented on every line is spoken",
      "dec23-label.html",
      (text) => {
        const leaked = EACH_LEAK.filter((token) => has(text, token));
        const ok = leaked.length === EACH_LEAK.length
          && !has(text, "SHORTIND")
          && has(text, "WRAPSHOW");
        return {
          ok,
          pass: "read the each-line indent and left the short indent unspoken",
          fail: `leaked ${leaked.join(",") || "none"} short ${has(text, "SHORTIND")} wrap ${has(text, "WRAPSHOW")}`,
          dump: { leaked },
        };
      },
    ),
    caseScenario(
      "dec23-flat-gap",
      "A flattened inline element lets the words beside its box touch",
      "dec23-gap.html",
      async (text) => {
        const glued = ["FLATLEFTFLATRIGHT", "SXLEFTSXRIGHT", "TURNLEFTTURNRIGHT"].filter((token) => has(text, token));
        const layout = await evaluate(`(() => {
          const box = (id) => document.getElementById(id).getBoundingClientRect();
          const gap = (left, right) => Math.round(box(right).left - box(left).right);
          return { flat: gap("flL", "flR"), sx: gap("sxL", "sxR"), turn: gap("tuL", "tuR"), gen: gap("gL", "gR") };
        })()`);
        const kept = gap(text, "HKEEPLEFT", "HKEEPRIGHT");
        const generated = gap(text, "GENLEFT", "GENRIGHT");
        const ok = glued.length === 3
          && !has(text, "FLATWORD")
          && !has(text, "SXWORD")
          && !has(text, "TURNWORD")
          && !has(text, "HKEEPWORD")
          && !has(text, "GENSCALE")
          && kept !== null && /\s/u.test(kept)
          && generated !== null && /\s/u.test(generated)
          && has(text, "WGLUELEFTWGLUERIGHT")
          && layout.flat > 40
          && layout.sx > 40
          && layout.turn > 40;
        return {
          ok,
          pass: "joined the words beside the flattened boxes and kept the zero-height box apart",
          fail: `glued ${glued.join(",") || "none"} keep ${JSON.stringify(kept)} gen ${JSON.stringify(generated)} layout ${JSON.stringify(layout)}`,
          dump: { glued, layout },
        };
      },
    ),
    caseScenario(
      "dec23-shift-gap",
      "An inline element shifted off the page lets the words beside its box touch",
      "dec23-gap.html",
      async (text) => {
        const glued = ["SLIDELEFTSLIDERIGHT", "RELLEFTRELRIGHT"].filter((token) => has(text, token));
        const layout = await evaluate(`(() => {
          const box = (id) => document.getElementById(id).getBoundingClientRect();
          const gap = (left, right) => Math.round(box(right).left - box(left).right);
          const mid = (sel) => {
            const el = document.querySelector(sel);
            return { offset: el.offsetWidth, left: Math.round(el.getBoundingClientRect().left) };
          };
          return { slide: gap("slL", "slR"), rel: gap("reL", "reR"), slideBox: mid(".slide"), relBox: mid(".rel") };
        })()`);
        const ok = glued.length === 2
          && !has(text, "SLIDEWORD")
          && !has(text, "RELWORD")
          && layout.slide > 40
          && layout.rel > 40
          && layout.slideBox.left < -500
          && layout.relBox.left < -500;
        return {
          ok,
          pass: "joined the words beside the shifted boxes",
          fail: `glued ${glued.join(",") || "none"} layout ${JSON.stringify(layout)} slide ${has(text, "SLIDEWORD")} rel ${has(text, "RELWORD")}`,
          dump: { glued, layout },
        };
      },
    ),
    caseScenario(
      "dec23-clip-gap",
      "A clipped inline box lets the words beside it touch",
      "dec23-gap.html",
      async (text) => {
        const layout = await evaluate(`(() => {
          const box = (id) => document.getElementById(id).getBoundingClientRect();
          return Math.round(box("haR").left - box("haL").right);
        })()`);
        const kept = gap(text, "HKEEPLEFT", "HKEEPRIGHT");
        const ok = has(text, "HALFLEFTHALFRIGHT")
          && !has(text, "HALFWORD")
          && layout > 40
          && kept !== null && /\s/u.test(kept);
        return {
          ok,
          pass: "joined the words beside the clipped box and kept the zero-height box apart",
          fail: `half ${has(text, "HALFLEFTHALFRIGHT")} word ${has(text, "HALFWORD")} layout ${layout} keep ${JSON.stringify(kept)}`,
          dump: { layout },
        };
      },
    ),
    caseScenario(
      "dec23-nested-gap",
      "A word nested in a remaining inline box lets the words beside it touch",
      "dec23-gap.html",
      async (text) => {
        const glued = ["HCHILDLEFTHCHILDRIGHT", "ICHILDLEFTICHILDRIGHT"].filter((token) => has(text, token));
        const layout = await evaluate(`(() => {
          const box = (id) => document.getElementById(id).getBoundingClientRect();
          const gap = (left, right) => Math.round(box(right).left - box(left).right);
          return { height: gap("hcL", "hcR"), indent: gap("icL", "icR") };
        })()`);
        const heightKept = gap(text, "HKEEPLEFT", "HKEEPRIGHT");
        const indentKept = gap(text, "IKEEPLEFT", "IKEEPRIGHT");
        const ok = glued.length === 2
          && !has(text, "HCHILDWORD")
          && !has(text, "ICHILDWORD")
          && !has(text, "HKEEPWORD")
          && !has(text, "IKEEPWORD")
          && heightKept !== null && /\s/u.test(heightKept)
          && indentKept !== null && /\s/u.test(indentKept)
          && layout.height > 40
          && layout.indent > 40;
        return {
          ok,
          pass: "joined the words beside the nested boxes and kept the direct boxes apart",
          fail: `glued ${glued.join(",") || "none"} height ${JSON.stringify(heightKept)} indent ${JSON.stringify(indentKept)} layout ${JSON.stringify(layout)}`,
          dump: { glued, layout },
        };
      },
    ),
    caseScenario(
      "dec23-block-zero",
      "A block of height zero joins the words on either side",
      "dec23-block.html",
      (text) => {
        const block = gap(text, "BLOCKLEFT", "BLOCKRIGHT");
        const generated = gap(text, "GENBLEFT", "GENBRIGHT");
        const ok = block === ""
          && !has(text, "BLOCKWORD")
          && !has(text, "GENBWORD")
          && generated !== null
          && generated.includes("\n");
        return {
          ok,
          pass: "joined the words around the block and kept the generated block on its own line",
          fail: `block ${JSON.stringify(block)} gen ${JSON.stringify(generated)} word ${has(text, "BLOCKWORD")}`,
          dump: { block, generated },
        };
      },
    ),
    {
      name: "dec23-sweep",
      async run(repeat) {
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await setFault("hang", 1);
        await navigate("dec23-sweep.html");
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
        const path = save(`dec23-sweep-${repeat}.json`, {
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
          && !String(empty.error || "").includes(KEY)
          && !String(empty.notice || "").includes(KEY);
        if (!ok) await screenshot(`dec23-sweep-${repeat}.png`).catch(() => {});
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
