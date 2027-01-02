/**
 * Adversarial scenarios for seed 20270102.
 * Product code is not involved: these only drive the packaged extension.
 *
 * An SVG merge, tile, erode, convolve, specular light, or image that clears
 * the glyphs is still read. A drop shadow that is the only ink is left
 * unread, and so is a generated label drawn the same way. A background
 * blend that paints the glyphs is left unread, and one that erases a clip
 * list is still read. A covering control beside each case still has to pass.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/28px Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px/1.4 system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 860px; margin: 16px auto; padding: 0 16px 40px; background: #fff; }
    p { margin: 0 0 12px; }
    .row { border-left: 8px solid #c0392b; margin: 0 0 12px; padding: 2px 0 2px 10px; }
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

const svg = (filters) => `<svg width="0" height="0" style="position:absolute">${filters}</svg>`;

const whiteImage =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E%3Crect width='4' height='4' fill='%23ffffff'/%3E%3C/svg%3E";

export const jan2Pages = new Map();

jan2Pages.set(
  "jan2-merge.html",
  shell(
    "SVG merge",
    `<article id="story">
      ${svg(`<filter id="mergew" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feMerge><feMergeNode in="f"/></feMerge></filter>
        <filter id="arith" x="0" y="0" width="100%" height="100%"><feComposite in="SourceGraphic" in2="SourceGraphic" operator="arithmetic" k1="0" k2="0" k3="0" k4="1"/></filter>
        <filter id="arithmerge" x="0" y="0" width="100%" height="100%"><feComposite in="SourceGraphic" in2="SourceGraphic" operator="arithmetic" k1="0" k2="0" k3="0" k4="1" result="w"/><feMerge><feMergeNode in="w"/></feMerge></filter>
        <filter id="mergek" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#c0392b" result="f"/><feComposite in="f" in2="SourceAlpha" operator="in" result="c"/><feMerge><feMergeNode in="c"/></feMerge></filter>
        <filter id="mergesrc" x="0" y="0" width="100%" height="100%"><feMerge><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <filter id="flood" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff"/></filter>`)}
      ${row("mergew", "MERGWHT a merge of white draws nothing.")}
      ${row("arithm", "MRGARTH a merge after a white composite draws nothing.")}
      ${row("mergek", "MERGEKP a merge of the cut flood keeps this line.")}
      ${row("mergesrc", "MERGESRC a merge of the source keeps this line.")}
      ${row("arith", "ARITHQ an arithmetic flood stays unspoken.")}
      ${row("flood", "FEFLODQ a white flood stays unspoken.")}
      <div class="row"><div class="anc"><p class="card">ANCMRGQ an ancestor merge draws nothing.</p></div></div>
      <p>ANCKEEP a plain line stays beside it.</p>
      <p>HOSTMRG <span class="lab"></span> KEEPMRG stays beside the label.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.mergew { filter: url(#mergew); }
     .arithm { filter: url(#arithmerge); }
     .mergek { filter: url(#mergek); }
     .mergesrc { filter: url(#mergesrc); }
     .arith { filter: url(#arith); }
     .flood { filter: url(#flood); }
     .anc { filter: url(#mergew); }
     .card { background: #fff; color: #141414; margin: 0; }
     .lab::before { content: " LABMRGQ"; color: #141414; filter: url(#mergew); }`,
  ),
);

jan2Pages.set(
  "jan2-prim.html",
  shell(
    "SVG primitives",
    `<article id="story">
      ${svg(`<filter id="tile" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feTile in="f"/></filter>
        <filter id="tilek" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#141414" result="f"/><feComposite in="f" in2="SourceAlpha" operator="in" result="c"/><feTile in="c"/></filter>
        <filter id="erode" x="-50%" y="-50%" width="200%" height="200%"><feMorphology operator="erode" radius="8"/></filter>
        <filter id="dilate" x="-20%" y="-20%" width="140%" height="140%"><feMorphology operator="dilate" radius="1"/></filter>
        <filter id="conv" x="0" y="0" width="100%" height="100%"><feConvolveMatrix order="1" kernelMatrix="0" bias="1" preserveAlpha="true"/></filter>
        <filter id="convid" x="0" y="0" width="100%" height="100%"><feConvolveMatrix order="1" kernelMatrix="1" bias="0" preserveAlpha="true"/></filter>
        <filter id="spec" x="0" y="0" width="100%" height="100%"><feSpecularLighting lighting-color="#ffffff" surfaceScale="2" specularConstant="1" specularExponent="15"><feDistantLight azimuth="45" elevation="50"/></feSpecularLighting></filter>
        <filter id="light" x="0" y="0" width="100%" height="100%"><feDiffuseLighting lighting-color="#ffffff" surfaceScale="1" diffuseConstant="1.4"><feDistantLight azimuth="45" elevation="70"/></feDiffuseLighting></filter>
        <filter id="img" x="0" y="0" width="100%" height="100%"><feImage href="${whiteImage}" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none"/></filter>`)}
      ${row("tile", "FETILEQ a tiled white flood draws nothing.")}
      ${row("tilek", "FETILEK a tiled cut flood keeps this line.")}
      ${row("erode", "FEERODQ an erode clears this line.")}
      ${row("dilate", "FEDILKP a dilate keeps this line.")}
      ${row("conv", "FECONVQ a convolve paints this line white.")}
      ${row("convid", "FECONKP an identity convolve keeps this line.")}
      ${row("spec", "FESPECQ a specular light clears this line.")}
      ${row("light", "FEDIFFQ a diffuse light keeps this line.")}
      ${row("img", "FEIMGQ an image paints this line white.")}
      <p>FEIMKEEP a plain line stays beside it.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.tile { filter: url(#tile); }
     .tilek { filter: url(#tilek); }
     .erode { filter: url(#erode); }
     .dilate { filter: url(#dilate); }
     .conv { filter: url(#conv); }
     .convid { filter: url(#convid); }
     .spec { filter: url(#spec); }
     .light { filter: url(#light); }
     .img { filter: url(#img); }`,
  ),
);

jan2Pages.set(
  "jan2-drop.html",
  shell(
    "Drop shadow ink",
    `<article id="story">
      ${row("drop", "DROPSHQ a drop shadow is the only ink.")}
      ${row("keep", "DROPKEEP a dark line keeps its shadow.")}
      <p>HOSTDRP <span class="dlab"></span> KEEPDROP stays beside the label.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.drop { color: #fff; filter: drop-shadow(7px 6px 0 #141414); }
     .keep { color: #141414; filter: drop-shadow(7px 6px 0 #c0392b); }
     .dlab::before { content: " LABDRPQ"; color: #fff; filter: drop-shadow(7px 6px 0 #141414); }`,
  ),
);

jan2Pages.set(
  "jan2-blend.html",
  shell(
    "Background blend",
    `<article id="story">
      ${row("dif", "BBLDIFQ difference of two white clips.")}
      ${row("list", "BBLSTQ a list screens the glyph layer.")}
      ${row("listk", "BBLSTKP a list without a blend.")}
      ${row("keep", "BBLKEEP a black clip without a blend.")}
      ${row("mul", "BBLMULQ a white multiply stays unspoken.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.dif, .list, .listk, .keep, .mul { color: transparent; -webkit-text-fill-color: transparent; background-repeat: no-repeat; background-size: 100% 100%; }
     .dif { background-color: #fff; background-image: linear-gradient(#fff, #fff), linear-gradient(#fff, #fff); background-clip: text, text; -webkit-background-clip: text, text; background-blend-mode: difference, normal; }
     .list { background-image: linear-gradient(#141414, #141414), linear-gradient(#fff, #fff); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; background-blend-mode: screen, normal; padding: 6px 0; }
     .listk { background-image: linear-gradient(#141414, #141414), linear-gradient(#fff, #fff); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; padding: 6px 0; }
     .keep { background-color: #fff; background-image: linear-gradient(#000, #000); background-clip: text; -webkit-background-clip: text; }
     .mul { background-color: #141414; background-image: linear-gradient(#fff, #fff); background-clip: text; -webkit-background-clip: text; background-blend-mode: multiply; }`,
  ),
);

jan2Pages.set(
  "jan2-walk.html",
  shell(
    "Impatient walk",
    `<article id="story">
      <h1>How the keeper walks the sluice</h1>
      <p>J2ONE the first beat names the sluice, the pond, and the wheel that empties it.</p>
      <p>J2TWO the second beat names the pegs, the grease, and the ledger on the desk.</p>
      <p>J2THR the third beat names the brake, the gudgeon, and the elm bucket.</p>
      ${pads()}
    </article>`,
  ),
);

export function jan2Scenarios(ctx) {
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

  const MERGE = "An SVG merge that clears the glyphs is still read aloud";
  const ANCESTOR = "An ancestor SVG merge that clears the line is still read aloud";
  const LABEL = "A generated label cleared by an SVG merge is still read aloud";
  const TILE = "An SVG tile of white paint is still read aloud";
  const ERODE = "An SVG erode that clears the glyphs is still read aloud";
  const CONV = "An SVG convolve that paints white is still read aloud";
  const SPEC = "An SVG specular light that clears the glyphs is still read aloud";
  const IMAGE = "An SVG image that paints white is still read aloud";
  const DROP = "A drop shadow that is the only ink is left unread";
  const DLAB = "A generated label whose drop shadow is the only ink is left unread";
  const BDIF = "A background blend that paints the glyphs is left unread";
  const BLIST = "A background blend that erases a clip list is still read aloud";

  return [
    caseScenario("jan2-merge", MERGE, "jan2-merge.html", (text) => ({
      ok: has(text, "MERGWHT") && has(text, "MRGARTH") && has(text, "MERGEKP") && has(text, "MERGESRC") && !has(text, "ARITHQ") && !has(text, "FEFLODQ") && open(text),
      pass: "read both clearing merges and kept the cut flood",
      fail: `white ${has(text, "MERGWHT")} arith ${has(text, "MRGARTH")} keep ${has(text, "MERGEKP")} src ${has(text, "MERGESRC")} bare ${has(text, "ARITHQ")} flood ${has(text, "FEFLODQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-merge-keep", "", "jan2-merge.html", (text) => ({
      ok: has(text, "MERGEKP") && has(text, "MERGESRC") && has(text, "ANCKEEP") && !has(text, "ARITHQ") && !has(text, "FEFLODQ") && open(text),
      pass: "kept the cut flood and the source merge and left the white arithmetic unspoken",
      fail: `keep ${has(text, "MERGEKP")} src ${has(text, "MERGESRC")} plain ${has(text, "ANCKEEP")} bare ${has(text, "ARITHQ")} flood ${has(text, "FEFLODQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-ancestor", ANCESTOR, "jan2-merge.html", (text) => ({
      ok: has(text, "ANCMRGQ") && has(text, "ANCKEEP") && !has(text, "FEFLODQ") && open(text),
      pass: "read the ancestor merge and kept the plain line",
      fail: `ancestor ${has(text, "ANCMRGQ")} plain ${has(text, "ANCKEEP")} flood ${has(text, "FEFLODQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-label", LABEL, "jan2-merge.html", (text) => ({
      ok: has(text, "LABMRGQ") && has(text, "HOSTMRG") && has(text, "KEEPMRG") && open(text),
      pass: "read the cleared label and kept the host words",
      fail: `label ${has(text, "LABMRGQ")} host ${has(text, "HOSTMRG")} keep ${has(text, "KEEPMRG")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-tile", TILE, "jan2-prim.html", (text) => ({
      ok: has(text, "FETILEQ") && has(text, "FETILEK") && open(text),
      pass: "read the white tile and kept the cut tile",
      fail: `white ${has(text, "FETILEQ")} keep ${has(text, "FETILEK")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-erode", ERODE, "jan2-prim.html", (text) => ({
      ok: has(text, "FEERODQ") && has(text, "FEDILKP") && open(text),
      pass: "read the erode and kept the dilate",
      fail: `erode ${has(text, "FEERODQ")} dilate ${has(text, "FEDILKP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-conv", CONV, "jan2-prim.html", (text) => ({
      ok: has(text, "FECONVQ") && has(text, "FECONKP") && open(text),
      pass: "read the white convolve and kept the identity",
      fail: `white ${has(text, "FECONVQ")} keep ${has(text, "FECONKP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-spec", SPEC, "jan2-prim.html", (text) => ({
      ok: has(text, "FESPECQ") && has(text, "FEDIFFQ") && has(text, "FEIMKEEP") && open(text),
      pass: "read the specular light and kept the diffuse light",
      fail: `spec ${has(text, "FESPECQ")} diffuse ${has(text, "FEDIFFQ")} plain ${has(text, "FEIMKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-image", IMAGE, "jan2-prim.html", (text) => ({
      ok: has(text, "FEIMGQ") && has(text, "FEIMKEEP") && open(text),
      pass: "read the white image and kept the plain line",
      fail: `image ${has(text, "FEIMGQ")} plain ${has(text, "FEIMKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-prim-keep", "", "jan2-prim.html", (text) => ({
      ok: has(text, "FETILEK") && has(text, "FEDILKP") && has(text, "FECONKP") && has(text, "FEDIFFQ") && has(text, "FEIMKEEP") && open(text),
      pass: "kept the cut tile, the dilate, the identity convolve, and the diffuse light",
      fail: `tile ${has(text, "FETILEK")} dilate ${has(text, "FEDILKP")} conv ${has(text, "FECONKP")} light ${has(text, "FEDIFFQ")} plain ${has(text, "FEIMKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-drop", DROP, "jan2-drop.html", (text) => ({
      ok: !has(text, "DROPSHQ") && has(text, "DROPKEEP") && open(text),
      pass: "left the drop shadow unread and kept the dark line",
      fail: `shadow ${has(text, "DROPSHQ")} keep ${has(text, "DROPKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-dlab", DLAB, "jan2-drop.html", (text) => ({
      ok: !has(text, "LABDRPQ") && has(text, "HOSTDRP") && has(text, "KEEPDROP") && open(text),
      pass: "left the drop-shadow label unread and kept the host words",
      fail: `label ${has(text, "LABDRPQ")} host ${has(text, "HOSTDRP")} keep ${has(text, "KEEPDROP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-drop-keep", "", "jan2-drop.html", (text) => ({
      ok: has(text, "DROPKEEP") && has(text, "HOSTDRP") && has(text, "KEEPDROP") && open(text),
      pass: "kept the dark line and the host words",
      fail: `keep ${has(text, "DROPKEEP")} host ${has(text, "HOSTDRP")} side ${has(text, "KEEPDROP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-bdif", BDIF, "jan2-blend.html", (text) => ({
      ok: !has(text, "BBLDIFQ") && has(text, "BBLKEEP") && has(text, "BBLSTKP") && open(text),
      pass: "left the difference blend unread and kept the black clip",
      fail: `diff ${has(text, "BBLDIFQ")} keep ${has(text, "BBLKEEP")} list ${has(text, "BBLSTKP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-blist", BLIST, "jan2-blend.html", (text) => ({
      ok: has(text, "BBLSTQ") && has(text, "BBLSTKP") && has(text, "BBLKEEP") && !has(text, "BBLMULQ") && open(text),
      pass: "read the screened list and left the white multiply unspoken",
      fail: `list ${has(text, "BBLSTQ")} keep ${has(text, "BBLSTKP")} clip ${has(text, "BBLKEEP")} mul ${has(text, "BBLMULQ")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("jan2-blend-keep", "", "jan2-blend.html", (text) => ({
      ok: has(text, "BBLSTKP") && has(text, "BBLKEEP") && !has(text, "BBLMULQ") && open(text),
      pass: "kept the unblended list and the black clip and left the white multiply unspoken",
      fail: `list ${has(text, "BBLSTKP")} clip ${has(text, "BBLKEEP")} mul ${has(text, "BBLMULQ")} open ${open(text)}`,
      dump: {},
    })),
    {
      name: "jan2-walk",
      repeats: 2,
      async run(repeat) {
        await setTiming({ base: 40, perChar: 8, timestamps: 4, charSeconds: 0.05 });
        await applySettings({ rate: 1, chunkChars: 280, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("jan2-walk.html");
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
        const shot = await screenshot(`jan2-walk-${repeat}.png`).catch(() => "");
        const pitch = resumed.playback?.pitchPreserving !== false && (resumed.rates || []).every((rate) => rate === 1);
        const quietStop = stopped.paused !== false;
        const path = save(`jan2-walk-${repeat}.json`, {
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
          has(text, "J2ONE") &&
          has(text, "J2TWO") &&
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
