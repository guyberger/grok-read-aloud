/**
 * Adversarial scenarios for seed 20261221.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A closed clip that also sets a corner radius, a zero-area shape(), a
 * zero-area SVG clip, and a path() of curves that enclose nothing are
 * unspoken. A generated label translated off the page, clipped on one
 * axis, or indented out of its own clip is unspoken. A mask that covers
 * none of the glyphs is unspoken. The controls around each one — an open
 * rounded inset, a covering shape, a covering clip, a curve with area, an
 * element moved the same way, a full mask — stay as they are.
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

export const dec21Pages = new Map();

dec21Pages.set(
  "dec21-round.html",
  shell(
    "Rounded clip",
    `<article id="story">
      <p id="inset" class="inset">INSETROUND vanishes from the page.</p>
      <p id="pseudo">RNDLEFT<span class="round"></span>RNDRIGHT stays.</p>
      <p id="rect" class="rect">RECTROUND vanishes from the page.</p>
      <p id="rectp">RRECTLEFT<span class="rectp"></span>RRECTRIGHT stays.</p>
      <p id="xy" class="xy">XYWHRND vanishes from the page.</p>
      <p id="plain" class="plain">INSETPLAIN vanishes with no corner.</p>
      <p id="open" class="open">OPENROUND stays visible inside the rounded inset.</p>
      <p id="circle">CIRCLEFT<span class="circle"></span>CIRCRIGHT stays.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:" SHADOWRND";clip-path:inset(50% round 8px)}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';
    </script>`,
    `.inset { clip-path: inset(50% round 8px); }
     .round::before { content: " PSINSETRND"; clip-path: inset(50% round 8px); }
     .rect { clip-path: rect(0px 0px 0px 0px round 8px); }
     .rectp::before { content: " PSRECTRND"; clip-path: rect(0px 0px 0px 0px round 8px); }
     .xy { clip-path: xywh(0px 0px 0px 0px round 8px); }
     .plain { clip-path: inset(50%); }
     .open { clip-path: inset(8% round 8px); }
     .circle::before { content: " CIRCLE0"; clip-path: circle(0); }`,
  ),
);

dec21Pages.set(
  "dec21-shape.html",
  shell(
    "Shape clip",
    `<article id="story">
      <p id="shape" class="shape">SHAPEWORD vanishes from the page.</p>
      <p id="pseudo">SHLEFT<span class="ps"></span>SHRIGHT stays.</p>
      <p id="full" class="full">SHAPEFULL stays inside the covering shape.</p>
      <p id="path">PATHLEFT<span class="path"></span>PATHRIGHT stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.shape { clip-path: shape(from 0px 0px, line to 0px 0px, close); }
     .ps::before { content: " PSSHAPE"; clip-path: shape(from 0px 0px, line to 0px 0px, close); }
     .full { clip-path: shape(from 0% 0%, line to 100% 0%, line to 100% 100%, line to 0% 100%, close); }
     .path::before { content: " PATHWORD"; clip-path: path("M0 0 Z"); }`,
  ),
);

dec21Pages.set(
  "dec21-svg.html",
  shell(
    "SVG clip",
    `<svg width="0" height="0" style="position:absolute"><defs>
      <clipPath id="zclip"><rect width="0" height="0"/></clipPath>
      <clipPath id="fclip"><rect width="800" height="200"/></clipPath>
    </defs></svg>
    <article id="story">
      <p id="url" class="url">URLCLIP vanishes from the page.</p>
      <p id="pseudo">URLLEFT<span class="ps"></span>URLRIGHT stays.</p>
      <p id="full" class="full">URLFULL stays inside the covering clip.</p>
      <p id="circle">CIRCLEFT<span class="circle"></span>CIRCRIGHT stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.url { clip-path: url(#zclip); }
     .ps::before { content: " PSURLCLIP"; clip-path: url(#zclip); }
     .full { clip-path: url(#fclip); }
     .circle::before { content: " CIRCLE0"; clip-path: circle(0); }`,
  ),
);

dec21Pages.set(
  "dec21-curve.html",
  shell(
    "Curve clip",
    `<article id="story">
      <p id="curve" class="curve">CURVEPATH vanishes from the page.</p>
      <p id="pseudo">CLEFT<span class="ps"></span>CRIGHT stays.</p>
      <p id="ok" class="ok">CURVEOK stays inside the curved clip.</p>
      <p id="line">PATHLEFT<span class="line"></span>PATHRIGHT stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.curve { clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
     .ps::before { content: " PSCURVE"; clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
     .ok { clip-path: path("M0 20 C 40 -20, 80 60, 120 20 L 120 40 C 80 80, 40 0, 0 40 Z"); }
     .line::before { content: " PATHWORD"; clip-path: path("M0 0 Z"); }`,
  ),
);

dec21Pages.set(
  "dec21-translate.html",
  shell(
    "Translated label",
    `<article id="story">
      <p id="tr">TRLEFT<span class="tr"></span>TRRIGHT stays.</p>
      <p id="prop">TPLEFT<span class="prop"></span>TPRIGHT stays.</p>
      <p id="tr3">TDLEFT<span class="tr3"></span>TDRIGHT stays.</p>
      <p id="after">AFLEFT<span class="after"></span>AFRIGHT stays.</p>
      <p id="el" class="el">ELTRPROP the element moved off the page.</p>
      <p id="scale">SCALELEFT<span class="scale"></span>SCALERIGHT stays.</p>
      <p id="seen">SEENWORD the keeper writes the ledger.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"SHADOWTRANS";display:inline-block;transform:translateX(-4000px)}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';
    </script>`,
    `.tr::before { content: "TRANSWORD"; display: inline-block; transform: translateX(-4000px); }
     .prop::before { content: "TRPROPWORD"; display: inline-block; translate: -4000px 0; }
     .tr3::before { content: "TR3DWORD"; display: inline-block; transform: translate3d(-4000px, 0, 0); }
     .after::after { content: "AFTERTRANS"; display: inline-block; transform: translateX(-4000px); }
     .el { translate: -4000px 0; }
     .scale::before { content: "SCALEWORD"; display: inline-block; transform: scale(0); transform-origin: left top; }`,
  ),
);

dec21Pages.set(
  "dec21-axis.html",
  shell(
    "One axis clip",
    `<article id="story">
      <p id="h0">HLEFT<span class="h0"></span>HRIGHT stays.</p>
      <p id="max">MLEFT<span class="maxh"></span>MRIGHT stays.</p>
      <p id="clip">CLEFT<span class="cliph"></span>CRIGHT stays.</p>
      <p id="w0">WLEFT<span class="w0"></span>WRIGHT stays.</p>
      <p id="elh" class="elh">ELHZERO the element line is clipped.</p>
      <p id="elw">ELWLEFT<span class="elw">ELWZERO</span>ELWRIGHT stays.</p>
      <p id="seen">SEENWORD the keeper writes the ledger.</p>
      ${pads(0, 2)}
    </article>`,
    `.h0::before { content: "HZEROWORD"; display: block; height: 0; overflow: hidden; }
     .maxh::before { content: "MAXHWORD"; display: block; max-height: 0; overflow: hidden; }
     .cliph::before { content: "CLIPHWORD"; display: block; height: 0; overflow: clip; }
     .w0::before { content: "WZEROWORD"; display: inline-block; width: 0; overflow: hidden; white-space: nowrap; }
     .elh { height: 0; overflow: hidden; }
     .elw { display: inline-block; width: 0; overflow: hidden; white-space: nowrap; }`,
  ),
);

dec21Pages.set(
  "dec21-indent.html",
  shell(
    "Indented label",
    `<article id="story">
      <p id="ind">ILEFT<span class="ind"></span>IRIGHT stays.</p>
      <p id="el">ELILEFT<span class="el">ELINDENT</span>ELIRIGHT stays.</p>
      <p id="seen">SEENWORD the keeper writes the ledger.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"SHADOWINDENT";display:inline-block;width:80px;overflow:hidden;text-indent:-9999px;white-space:nowrap}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';
    </script>`,
    `.ind::before { content: "INDENTWORD"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }
     .el { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }`,
  ),
);

dec21Pages.set(
  "dec21-mask.html",
  shell(
    "Empty mask",
    `<article id="story">
      <p id="size" class="size">MASKSIZE the element mask is a point.</p>
      <p id="pseudo">MSLEFT<span class="ps"></span>MSRIGHT stays.</p>
      <p id="pos" class="pos">MASKPOS the element mask sits off the glyphs.</p>
      <p id="clear" class="clear">MASKCLEAR the transparent mask is not on the page.</p>
      <p id="full" class="full">MASKFULL stays under the covering mask.</p>
      ${pads(0, 2)}
    </article>`,
    `.size, .ps::before, .pos, .clear, .full {
       -webkit-mask-image: linear-gradient(black, black);
       mask-image: linear-gradient(black, black);
       -webkit-mask-repeat: no-repeat;
       mask-repeat: no-repeat;
     }
     .size { -webkit-mask-size: 0 0; mask-size: 0 0; }
     .ps::before { content: " PSMASKSZ"; -webkit-mask-size: 0 0; mask-size: 0 0; }
     .pos { -webkit-mask-size: 20px 20px; mask-size: 20px 20px; -webkit-mask-position: -4000px 0; mask-position: -4000px 0; }
     .clear { -webkit-mask-image: linear-gradient(transparent, transparent); mask-image: linear-gradient(transparent, transparent); }
     .full { -webkit-mask-size: 100% 100%; mask-size: 100% 100%; }`,
  ),
);

dec21Pages.set(
  "dec21-sweep.html",
  shell(
    "Sweep",
    `<article id="story">
      <p id="swap">OLDTOKEN the first copy of the note.</p>
      <p id="long">The mill stood by the pond while the keeper wrote grease and pegs into the ledger and turned the wheel until WRAPWORD ends the long note about the sluice the brake and the tide.</p>
      <p id="scale">SCALELEFT<span class="scale"></span>SCALERIGHT stays.</p>
      <p id="path">PATHLEFT<span class="path"></span>PATHRIGHT stays.</p>
      <p id="none" class="none">CLEARNONE the missing alpha is blank.</p>
      <p id="ink" class="ink">OPAQUEWORD the keeper writes the ledger.</p>
      <p id="full" class="full">FULLPOLY stays visible on the page.</p>
      <iframe src="/dec21-frame.html" style="width:640px;height:160px;border:0"></iframe>
      <p>The launch was great 🚀 and then the crew walked back across the dam.</p>
      <p lang="zh">潮水每天推动水车两次，看守把木楔写进账本。</p>
      <p dir="rtl" lang="ar">تعمل الطاحونة على المد مرتين في اليوم.</p>
      <p>DUPWORD appears in this sentence, and DUPWORD appears again before the pond fills.</p>
      <p contenteditable="true">EDITTOKEN the editable note says the peg was driven home.</p>
      <table><tr><td>TABLEWORD <span class="chip"></span> stays in the cell.</td></tr></table>
      ${pads(0, 4)}
    </article>`,
    `.scale::before { content: "SCALEWORD"; display: inline-block; transform: scale(0); transform-origin: left top; }
     .path::before { content: " PATHWORD"; clip-path: path("M0 0 Z"); }
     .none { color: oklch(0.2 0 0 / none); }
     .ink { color: oklch(0.2 0 0); }
     .full { clip-path: polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%); }
     .chip::before { content: "CHIPLABEL"; color: #fff; background: oklch(0.25 0 0); padding: 0 4px; }`,
  ),
);

dec21Pages.set(
  "dec21-frame.html",
  shell("Frame", `<article><p>FRAMETOKEN belongs to the embedded document and not the caption.</p></article>`),
);

export function dec21Scenarios(ctx) {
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
    requests,
    save,
    screenshot,
    evaluate,
    mulberry32,
    article,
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
    const view = await evaluate(`(() => {
      const clip = (sel, pseudo) => {
        const el = document.querySelector(sel);
        if (!el) return "";
        return getComputedStyle(el, pseudo || null).clipPath || "";
      };
      return {
        inset: clip("#inset"),
        round: clip("#pseudo .round", "::before"),
        rect: clip("#rect"),
        shape: clip("#shape"),
        url: clip("#url"),
        curve: clip("#curve"),
        mask: document.querySelector("#size") ? getComputedStyle(document.querySelector("#size")).webkitMaskSize : "",
      };
    })()`);
    await control("start", { scope: "page", from: "start" });
    const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
    await sleep(500);
    const text = await spoken();
    await control("stop");
    return { view, playing, text };
  }

  return [
    {
      name: "dec21-round-clip",
      repeats: 2,
      async run(repeat) {
        const { view, playing, text } = await readPage("dec21-round.html");
        const shot = await screenshot(`dec21-round-clip-${repeat}.png`).catch(() => "");
        const leaked = ["INSETROUND", "PSINSETRND", "RECTROUND", "PSRECTRND", "XYWHRND", "SHADOWRND"].filter((token) => has(text, token));
        const path = save(`dec21-round-clip-${repeat}.json`, {
          seed: SEED, status: playing.status, view, leaked, spoken: text.slice(0, 900), shot,
        });
        const ok = playing.status === "playing"
          && leaked.length === 0
          && !has(text, "INSETPLAIN")
          && !has(text, "CIRCLE0")
          && has(text, "OPENROUND")
          && has(text, "RNDLEFT")
          && !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "left the closed rounded clips unspoken and read the open inset"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} plain ${has(text, "INSETPLAIN")} circle ${has(text, "CIRCLE0")} open ${has(text, "OPENROUND")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec21-shape-clip",
      repeats: 2,
      async run(repeat) {
        const { view, playing, text } = await readPage("dec21-shape.html");
        const shot = await screenshot(`dec21-shape-clip-${repeat}.png`).catch(() => "");
        const leaked = ["SHAPEWORD", "PSSHAPE"].filter((token) => has(text, token));
        const path = save(`dec21-shape-clip-${repeat}.json`, {
          seed: SEED, status: playing.status, view, leaked, spoken: text.slice(0, 700), shot,
        });
        const ok = playing.status === "playing"
          && leaked.length === 0
          && !has(text, "PATHWORD")
          && has(text, "SHAPEFULL")
          && !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "left the zero shape unspoken and read the covering shape"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} path ${has(text, "PATHWORD")} full ${has(text, "SHAPEFULL")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec21-svg-clip",
      repeats: 2,
      async run(repeat) {
        const { view, playing, text } = await readPage("dec21-svg.html");
        const shot = await screenshot(`dec21-svg-clip-${repeat}.png`).catch(() => "");
        const leaked = ["URLCLIP", "PSURLCLIP"].filter((token) => has(text, token));
        const path = save(`dec21-svg-clip-${repeat}.json`, {
          seed: SEED, status: playing.status, view, leaked, spoken: text.slice(0, 700), shot,
        });
        const ok = playing.status === "playing"
          && leaked.length === 0
          && !has(text, "CIRCLE0")
          && has(text, "URLFULL")
          && !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "left the zero svg clip unspoken and read the covering clip"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} circle ${has(text, "CIRCLE0")} full ${has(text, "URLFULL")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec21-curve-clip",
      repeats: 2,
      async run(repeat) {
        const { view, playing, text } = await readPage("dec21-curve.html");
        const shot = await screenshot(`dec21-curve-clip-${repeat}.png`).catch(() => "");
        const leaked = ["CURVEPATH", "PSCURVE"].filter((token) => has(text, token));
        const path = save(`dec21-curve-clip-${repeat}.json`, {
          seed: SEED, status: playing.status, view, leaked, spoken: text.slice(0, 700), shot,
        });
        const ok = playing.status === "playing"
          && leaked.length === 0
          && !has(text, "PATHWORD")
          && has(text, "CURVEOK")
          && !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "left the zero curve unspoken and read the enclosing curve"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} line ${has(text, "PATHWORD")} ok ${has(text, "CURVEOK")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec21-translate-label",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec21-translate.html");
        const shot = await screenshot(`dec21-translate-label-${repeat}.png`).catch(() => "");
        const leaked = ["TRANSWORD", "TRPROPWORD", "TR3DWORD", "AFTERTRANS", "SHADOWTRANS"].filter((token) => has(text, token));
        const path = save(`dec21-translate-label-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, spoken: text.slice(0, 900), shot,
        });
        const leftAt = text.indexOf("TRLEFT");
        const afterLeft = leftAt < 0 ? "" : text.slice(leftAt + "TRLEFT".length);
        const rightAt = afterLeft.indexOf("TRRIGHT");
        const between = rightAt < 0 ? "" : afterLeft.slice(0, rightAt);
        const apart = /\s/u.test(between) && !between.includes("\n");
        const ok = playing.status === "playing"
          && leaked.length === 0
          && !has(text, "ELTRPROP")
          && !has(text, "SCALEWORD")
          && has(text, "SEENWORD")
          && has(text, "TRLEFT")
          && has(text, "TRRIGHT")
          && apart
          && !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "left the translated labels unspoken and kept the neighboring words apart"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} el ${has(text, "ELTRPROP")} scale ${has(text, "SCALEWORD")} seen ${has(text, "SEENWORD")} apart ${apart}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec21-axis-clip",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec21-axis.html");
        const shot = await screenshot(`dec21-axis-clip-${repeat}.png`).catch(() => "");
        const leaked = ["HZEROWORD", "MAXHWORD", "CLIPHWORD", "WZEROWORD"].filter((token) => has(text, token));
        const path = save(`dec21-axis-clip-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, spoken: text.slice(0, 800), shot,
        });
        const ok = playing.status === "playing"
          && leaked.length === 0
          && !has(text, "ELHZERO")
          && !has(text, "ELWZERO")
          && has(text, "SEENWORD")
          && has(text, "WLEFTWRIGHT")
          && !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "left the one-axis labels unspoken and let the zero-width neighbors touch"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} elh ${has(text, "ELHZERO")} elw ${has(text, "ELWZERO")} seen ${has(text, "SEENWORD")} touch ${has(text, "WLEFTWRIGHT")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec21-indent-label",
      repeats: 2,
      async run(repeat) {
        const { playing, text } = await readPage("dec21-indent.html");
        const shot = await screenshot(`dec21-indent-label-${repeat}.png`).catch(() => "");
        const leaked = ["INDENTWORD", "SHADOWINDENT"].filter((token) => has(text, token));
        const leftAt = text.indexOf("ILEFT");
        const afterLeft = leftAt < 0 ? "" : text.slice(leftAt + "ILEFT".length);
        const rightAt = afterLeft.indexOf("IRIGHT");
        const between = rightAt < 0 ? "" : afterLeft.slice(0, rightAt);
        const apart = /\s/u.test(between) && !between.includes("\n");
        const path = save(`dec21-indent-label-${repeat}.json`, {
          seed: SEED, status: playing.status, leaked, spoken: text.slice(0, 700), shot,
        });
        const ok = playing.status === "playing"
          && leaked.length === 0
          && !has(text, "ELINDENT")
          && has(text, "SEENWORD")
          && apart
          && !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "left the indented labels unspoken and kept the neighboring words apart"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} el ${has(text, "ELINDENT")} seen ${has(text, "SEENWORD")} apart ${apart}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec21-empty-mask",
      bug: "A mask that covers nothing is still read aloud",
      repeats: 2,
      async run(repeat) {
        const { view, playing, text } = await readPage("dec21-mask.html");
        const shot = await screenshot(`dec21-empty-mask-${repeat}.png`).catch(() => "");
        const leaked = ["MASKSIZE", "PSMASKSZ", "MASKPOS"].filter((token) => has(text, token));
        const path = save(`dec21-empty-mask-${repeat}.json`, {
          seed: SEED, status: playing.status, view, leaked, spoken: text.slice(0, 700), shot,
        });
        const reproduced = playing.status === "playing"
          && leaked.length === 3
          && !has(text, "MASKCLEAR")
          && has(text, "MASKFULL")
          && !has(text, KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "read the empty masks and left the transparent mask unspoken"
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} clear ${has(text, "MASKCLEAR")} full ${has(text, "MASKFULL")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec21-sweep",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 17);
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate("dec21-sweep.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        let primed = "";
        let primedBodies = [];
        for (let i = 0; i < 30 && !primed.includes("CHIPLABEL"); i += 1) {
          await sleep(150);
          primedBodies = await requests();
          primed = primedBodies.map((entry) => entry.text).join("\n");
        }
        const log = [];
        for (let i = 0; i < 8; i += 1) {
          const roll = random();
          if (roll < 0.25) {
            const sample = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().status`);
            await control(sample === "playing" ? "pause" : "resume");
            log.push(sample === "playing" ? "pause" : "resume");
          } else if (roll < 0.55) {
            await control("skipSentence", { delta: random() < 0.5 ? -1 : 1 });
            log.push("skip");
          } else if (roll < 0.8) {
            const rate = [0.75, 1, 1.5, 2][Math.floor(random() * 4)];
            await control("setRate", { rate });
            log.push(`rate ${rate}`);
          } else {
            await control("settingsChanged");
            log.push("settings");
          }
          await sleep(60);
        }
        const first = primed;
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
        await control("pause");
        await sleep(120);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
        await sleep(80);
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
        await resetMock();
        await evaluate(`document.getElementById("swap").textContent = "NEWTOKEN the replacement note about the sluice."`);
        await control("start", { scope: "page", from: "start" });
        const again = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(250);
        const second = await spoken();
        await control("stop");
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
        const sent = await requests();
        const speeds = sent.map((entry) => entry.speed);
        const dupRequest = primedBodies.find((entry) => (entry.text || "").includes("appears again"));
        const dup = dupRequest ? dupRequest.text.split("DUPWORD").length - 1 : 0;
        const path = save(`dec21-sweep-${repeat}.json`, {
          seed: SEED, log, cursor, pausedCursor, mid, done, again: again.status, second: second.slice(0, 240),
          dup, broken: { status: broken.status, error: broken.error }, empty: { status: empty.status, error: empty.error, notice: empty.notice },
          speeds,
          hidden: {
            scale: first.includes("SCALEWORD"),
            path: first.includes("PATHWORD"),
            none: first.includes("CLEARNONE"),
          },
        });
        const ok = playing.status === "playing"
          && first.includes("WRAPWORD")
          && first.includes("🚀")
          && first.includes("潮水")
          && first.includes("FRAMETOKEN")
          && first.includes("EDITTOKEN")
          && first.includes("CHIPLABEL")
          && first.includes("OPAQUEWORD")
          && first.includes("FULLPOLY")
          && !first.includes("SCALEWORD")
          && !first.includes("PATHWORD")
          && !first.includes("CLEARNONE")
          && dup === 2
          && done.live === 0
          && done.status !== "playing"
          && again.status === "playing"
          && second.includes("NEWTOKEN")
          && !second.includes("OLDTOKEN")
          && cursor.jump
          && !pausedCursor
          && mid.pitch?.pitchPreserving !== false
          && !(mid.rates || []).some((rate) => rate !== 1)
          && speeds.every((value) => value == null || value === 1)
          && !String(mid.error || "").includes(KEY)
          && !String(broken.error || "").includes(KEY)
          && !String(empty.error || "").includes(KEY);
        if (!ok) await screenshot(`dec21-sweep-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? `random ${log.join(", ")} kept the recent hides, then the replacement`
            : `cursor ${cursor.jump}/${pausedCursor} dup ${dup} scale ${first.includes("SCALEWORD")} path ${first.includes("PATHWORD")} none ${first.includes("CLEARNONE")} chip ${first.includes("CHIPLABEL")} new ${second.includes("NEWTOKEN")}`,
          evidence: path,
        };
      },
    },
  ];
}
