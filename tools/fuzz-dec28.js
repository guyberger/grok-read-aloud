/**
 * Adversarial scenarios for seed 20261228.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A clear gap between two opaque bands is still spoken, and so is a disk
 * whose square meets the glyphs, a circle clip with that same square, and
 * a ring judged by its outer radius. A conic, an angled band, and an
 * ellipse that meet only the padding are still spoken. A clipPath transform
 * is ignored, so a path moved onto the line is skipped and a path moved off
 * it is still spoken. A transformed group is trusted while the line is
 * blank. A background image that misses the glyphs is still spoken, on the
 * line and on a label. A closed disclosure and a closed popover stay
 * unspoken. A covering control beside each case still has to pass.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 860px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 16px; }
    .show { background: rgb(255, 0, 0); width: max-content; margin: 0 0 12px; }
    .show p { background: #fff; margin: 0; }
    .pad { padding: 48px; width: 520px; }
    .wide { width: 520px; }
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

export const dec28Pages = new Map();

dec28Pages.set(
  "dec28-gap.html",
  shell(
    "Gradient gaps",
    `<article id="story">
      <div class="show"><p class="pad gap">GAPLINQ a clear gap sits over this line.</p></div>
      <div class="show"><p class="pad keep">GAPKEEP the ink covers this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.gap { ${bothMask("linear-gradient(#000 0 32px, transparent 32px 100px, #000 100px)")} mask-size: 100% 100%; -webkit-mask-size: 100% 100%; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }
     .keep { ${bothMask("linear-gradient(transparent 0 40px, #000 40px 100px, transparent 100px)")} mask-size: 100% 100%; -webkit-mask-size: 100% 100%; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }`,
  ),
);

dec28Pages.set(
  "dec28-disk.html",
  shell(
    "Disk versus square",
    `<article id="story">
      <div class="show"><p class="pad mask">SQRADQ the disk misses this line.</p></div>
      <div class="show"><p class="pad cover">SQRKEP the disk covers this line.</p></div>
      <div class="show"><p class="pad clip">CLIP46Q a circle clip misses this line.</p></div>
      <div class="show"><p class="wide kept">CLIPKEP a circle clip covers this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.mask { ${bothMask("radial-gradient(circle at 10px 10px, #000 0 46px, transparent 46px)")} }
     .cover { ${bothMask("radial-gradient(circle at 50% 50%, #000 0 120px, transparent 120px)")} }
     .clip { clip-path: circle(46px at 10px 10px); }
     .kept { clip-path: circle(80px at 50% 50%); }`,
  ),
);

dec28Pages.set(
  "dec28-ring.html",
  shell(
    "Radial rings",
    `<article id="story">
      <div class="show"><p class="pad ring">RINGPAD a ring misses this line.</p></div>
      <div class="show"><p class="pad full">RINGKEP a disk covers this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.ring { ${bothMask("radial-gradient(circle at 10px 10px, #000 0 12px, transparent 12px 60%, #000 60%)")} }
     .full { ${bothMask("radial-gradient(circle at 50% 50%, #000 0 70%, transparent 70%)")} }`,
  ),
);

dec28Pages.set(
  "dec28-chip.html",
  shell(
    "Clipped images",
    `<article id="story">
      <div class="show"><p class="pad miss">CHIPPAD an image misses these glyphs.</p></div>
      <div class="show"><p class="pad hit">CHIPKEP an image covers these glyphs.</p></div>
      <div class="show"><p>HOSTCHP <span class="lab"></span> KEEPCHP stays beside the label.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.show p.miss, .show p.hit, .lab::before {
       color: transparent;
       -webkit-text-fill-color: transparent;
       background-color: transparent;
       background-image: linear-gradient(#141414, #141414);
       background-repeat: no-repeat;
       -webkit-background-clip: text;
       background-clip: text;
     }
     .show p.miss { background-size: 20px 16px; background-position: 0 0; }
     .show p.hit { background-size: 100% 100%; background-position: 0 0; }
     .lab::before {
       content: " CHIPLAB";
       background-size: 4px 4px;
       background-position: 0 0;
       padding: 18px;
     }`,
  ),
);

dec28Pages.set(
  "dec28-shift.html",
  shell(
    "Clip path transforms",
    `<article id="story">
      ${clipSvg(`
        <clipPath id="onto" transform="translate(60, 56)"><path d="M 0 0 H 200 V 28 H 0 Z"/></clipPath>
        <clipPath id="away" transform="translate(0, -240)"><path d="M 0 0 H 640 V 160 H 0 Z"/></clipPath>
        <clipPath id="bare"><path d="M 0 0 H 30 V 16 H 0 Z"/></clipPath>
        <clipPath id="covr"><path d="M 0 0 H 640 V 160 H 0 Z"/></clipPath>
        <clipPath id="group"><g transform="translate(60, 56)"><path d="M 0 0 H 200 V 28 H 0 Z"/></g></clipPath>
      `)}
      <div class="show"><p class="pad onto">SHFPTH a shifted path covers this line.</p></div>
      <div class="show"><p class="pad group">GRPKEEP a grouped shift covers this line.</p></div>
      <div class="show"><p class="wide away">SHFOFF a shifted path misses this line.</p></div>
      <div class="show"><p class="pad bare">SHFBARE a padding path stays unspoken.</p></div>
      <div class="show"><p class="wide cov">SHFCOVR a covering path stays.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.onto { clip-path: url(#onto); }
     .group { clip-path: url(#group); }
     .away { clip-path: url(#away); }
     .bare { clip-path: url(#bare); }
     .cov { clip-path: url(#covr); }`,
  ),
);

dec28Pages.set(
  "dec28-conic.html",
  shell(
    "Conic masks",
    `<article id="story">
      <div class="show"><p class="pad con">CONPADQ a conic wedge sits in the padding.</p></div>
      <div class="show"><p class="pad conk">CONKEEP a conic covers this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.con { ${bothMask("conic-gradient(from 0deg at 16px 16px, #000 0deg 28deg, transparent 28deg)")} }
     .conk { ${bothMask("conic-gradient(from 0deg at 50% 50%, #000 0deg, #000 360deg)")} }`,
  ),
);

dec28Pages.set(
  "dec28-angle.html",
  shell(
    "Angled masks",
    `<article id="story">
      <div class="show"><p class="pad ang">ANGPADQ an angled band sits in the padding.</p></div>
      <div class="show"><p class="pad angk">ANGKEEP an angled band covers this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.ang { ${bothMask("linear-gradient(45deg, #000 0 22px, transparent 22px)")} mask-size: 100% 100%; -webkit-mask-size: 100% 100%; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }
     .angk { ${bothMask("linear-gradient(45deg, #000, #000)")} }`,
  ),
);

dec28Pages.set(
  "dec28-ell.html",
  shell(
    "Ellipse masks",
    `<article id="story">
      <div class="show"><p class="pad ell">ELLPADQ an ellipse sits in the padding.</p></div>
      <div class="show"><p class="pad ellk">ELLKEEP an ellipse covers this line.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
    `.ell { ${bothMask("radial-gradient(ellipse at 10px 10px, #000 0 14px, transparent 14px)")} }
     .ellk { ${bothMask("radial-gradient(ellipse at 50% 50%, #000 0 80%, transparent 80%)")} }`,
  ),
);

dec28Pages.set(
  "dec28-fold.html",
  shell(
    "Folded text",
    `<article id="story">
      <details><summary>SUMOPEN the summary stays.</summary><p>DETSHUT the closed body stays unspoken.</p></details>
      <details open><p>DETPUBL the open body stays.</p></details>
      <div popover id="pop">POPSHUT a closed popover stays unspoken.</div>
      <p hidden="until-found">UNFOUND this hidden line stays unspoken.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads(0, 2)}
    </article>`,
  ),
);

dec28Pages.set(
  "dec28-walk.html",
  shell(
    "Impatient walk",
    `<article id="story">
      <h1>How the keeper walks the sluice</h1>
      <p>WALKONE the first beat names the sluice, the pond, and the wheel that empties it.</p>
      <p>WALKTWO the second beat names the pegs, the grease, and the ledger on the desk.</p>
      <p>WALKTHR the third beat names the brake, the gudgeon, and the elm bucket.</p>
      ${pads(0, 6)}
    </article>`,
  ),
);

export function dec28Scenarios(ctx) {
  const { KEY, SEED, applySettings, navigate, control, until, sleep, setTiming, resetMock, requests, save, screenshot, probe, evaluate } = ctx;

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

  async function paintDump() {
    if (!evaluate) return {};
    return evaluate(`(() => {
      const rows = [];
      for (const el of document.querySelectorAll("article p")) {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        rows.push({
          text: (el.textContent || "").slice(0, 48),
          w: Math.round(box.width),
          h: Math.round(box.height),
          mask: style.webkitMaskImage,
          clip: style.clipPath,
          image: style.backgroundImage,
          size: style.backgroundSize,
        });
      }
      return rows;
    })()`);
  }

  function caseScenario(name, bug, page, check) {
    return {
      name,
      bug,
      async run(repeat) {
        const { playing, text } = await readPage(page);
        const shot = await screenshot(`${name}-${repeat}.png`).catch(() => "");
        const extra = await check(text);
        const paint = await paintDump().catch((error) => ({ error: String(error) }));
        const path = save(`${name}-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 2400),
          shot,
          paint,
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

  const GAP_BUG = "A linear gradient with a clear gap over the glyphs is still read aloud";
  const DISK_BUG = "A radial mask disk that misses the glyphs is still read aloud";
  const CIRCLE_BUG = "A circle clip that misses the glyphs is still read aloud";
  const RING_BUG = "A radial ring that misses the glyphs is still read aloud";
  const CONIC_BUG = "A conic gradient that meets only the padding is still read aloud";
  const ANGLE_BUG = "An angled gradient that meets only the padding is still read aloud";
  const ELLIPSE_BUG = "An ellipse gradient that meets only the padding is still read aloud";
  const SHIFT_ON_BUG = "A path moved onto the line by a clipPath transform is left unspoken";
  const SHIFT_OFF_BUG = "A path moved off the line by a clipPath transform is still read aloud";
  const GROUP_BUG = "A path inside a transformed clip group is still read when the line is blank";
  const CHIP_BUG = "A background image clipped to the glyphs is still read when the image misses them";
  const CHIP_LABEL_BUG = "A generated label whose background image misses the glyphs is still read aloud";

  return [
    caseScenario("dec28-gap", GAP_BUG, "dec28-gap.html", (text) => ({
      ok: has(text, "GAPLINQ") && has(text, "GAPKEEP") && open(text),
      pass: "read the gapped gradient and kept the covering band",
      fail: `gap ${has(text, "GAPLINQ")} keep ${has(text, "GAPKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-gap-keep", "", "dec28-gap.html", (text) => ({
      ok: has(text, "GAPKEEP") && open(text),
      pass: "kept the covering band and the open line",
      fail: `keep ${has(text, "GAPKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-disk-mask", DISK_BUG, "dec28-disk.html", (text) => ({
      ok: has(text, "SQRADQ") && has(text, "SQRKEP") && open(text),
      pass: "read the disk that misses the glyphs and kept the covering disk",
      fail: `mask ${has(text, "SQRADQ")} keep ${has(text, "SQRKEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-disk-clip", CIRCLE_BUG, "dec28-disk.html", (text) => ({
      ok: has(text, "CLIP46Q") && has(text, "CLIPKEP") && open(text),
      pass: "read the circle clip that misses the glyphs and kept the covering circle",
      fail: `clip ${has(text, "CLIP46Q")} keep ${has(text, "CLIPKEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-disk-keep", "", "dec28-disk.html", (text) => ({
      ok: has(text, "SQRKEP") && has(text, "CLIPKEP") && open(text),
      pass: "kept the covering disk and the covering circle",
      fail: `mask ${has(text, "SQRKEP")} clip ${has(text, "CLIPKEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-ring", RING_BUG, "dec28-ring.html", (text) => ({
      ok: has(text, "RINGPAD") && has(text, "RINGKEP") && open(text),
      pass: "read the ring that misses the glyphs and kept the covering disk",
      fail: `ring ${has(text, "RINGPAD")} keep ${has(text, "RINGKEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-ring-keep", "", "dec28-ring.html", (text) => ({
      ok: has(text, "RINGKEP") && open(text),
      pass: "kept the covering disk and the open line",
      fail: `keep ${has(text, "RINGKEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-conic", CONIC_BUG, "dec28-conic.html", (text) => ({
      ok: has(text, "CONPADQ") && has(text, "CONKEEP") && open(text),
      pass: "read the conic wedge in the padding and kept the covering conic",
      fail: `con ${has(text, "CONPADQ")} keep ${has(text, "CONKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-conic-keep", "", "dec28-conic.html", (text) => ({
      ok: has(text, "CONKEEP") && open(text),
      pass: "kept the covering conic and the open line",
      fail: `keep ${has(text, "CONKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-angle", ANGLE_BUG, "dec28-angle.html", (text) => ({
      ok: has(text, "ANGPADQ") && has(text, "ANGKEEP") && open(text),
      pass: "read the angled band in the padding and kept the covering band",
      fail: `ang ${has(text, "ANGPADQ")} keep ${has(text, "ANGKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-angle-keep", "", "dec28-angle.html", (text) => ({
      ok: has(text, "ANGKEEP") && open(text),
      pass: "kept the covering angled band and the open line",
      fail: `keep ${has(text, "ANGKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-ellipse", ELLIPSE_BUG, "dec28-ell.html", (text) => ({
      ok: has(text, "ELLPADQ") && has(text, "ELLKEEP") && open(text),
      pass: "read the ellipse in the padding and kept the covering ellipse",
      fail: `ell ${has(text, "ELLPADQ")} keep ${has(text, "ELLKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-ellipse-keep", "", "dec28-ell.html", (text) => ({
      ok: has(text, "ELLKEEP") && open(text),
      pass: "kept the covering ellipse and the open line",
      fail: `keep ${has(text, "ELLKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-shift-on", SHIFT_ON_BUG, "dec28-shift.html", (text) => ({
      ok: !has(text, "SHFPTH") && has(text, "SHFCOVR") && !has(text, "SHFBARE") && open(text),
      pass: "left the path that the clipPath transform moved onto the line unspoken",
      fail: `onto ${has(text, "SHFPTH")} cover ${has(text, "SHFCOVR")} bare ${has(text, "SHFBARE")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-shift-off", SHIFT_OFF_BUG, "dec28-shift.html", (text) => ({
      ok: has(text, "SHFOFF") && has(text, "SHFCOVR") && open(text),
      pass: "read the path that the clipPath transform moved off the line",
      fail: `away ${has(text, "SHFOFF")} cover ${has(text, "SHFCOVR")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-group", GROUP_BUG, "dec28-shift.html", (text) => ({
      ok: has(text, "GRPKEEP") && !has(text, "SHFBARE") && has(text, "SHFCOVR") && open(text),
      pass: "read the grouped path while the line stayed blank",
      fail: `group ${has(text, "GRPKEEP")} bare ${has(text, "SHFBARE")} cover ${has(text, "SHFCOVR")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-shift-keep", "", "dec28-shift.html", (text) => ({
      ok: has(text, "SHFCOVR") && !has(text, "SHFBARE") && open(text),
      pass: "kept the covering path and left the padding path unspoken",
      fail: `cover ${has(text, "SHFCOVR")} bare ${has(text, "SHFBARE")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-chip", CHIP_BUG, "dec28-chip.html", (text) => ({
      ok: has(text, "CHIPPAD") && has(text, "CHIPKEP") && has(text, "HOSTCHP") && has(text, "KEEPCHP") && open(text),
      pass: "read the image that misses the glyphs and kept the covering image",
      fail: `miss ${has(text, "CHIPPAD")} hit ${has(text, "CHIPKEP")} host ${has(text, "HOSTCHP")} keep ${has(text, "KEEPCHP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-chip-label", CHIP_LABEL_BUG, "dec28-chip.html", (text) => ({
      ok: has(text, "CHIPLAB") && has(text, "HOSTCHP") && has(text, "KEEPCHP") && has(text, "CHIPKEP") && open(text),
      pass: "read the label whose image misses the glyphs and kept the host words",
      fail: `label ${has(text, "CHIPLAB")} host ${has(text, "HOSTCHP")} keep ${has(text, "KEEPCHP")} hit ${has(text, "CHIPKEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-chip-keep", "", "dec28-chip.html", (text) => ({
      ok: has(text, "CHIPKEP") && has(text, "HOSTCHP") && has(text, "KEEPCHP") && open(text),
      pass: "kept the covering image and the host words",
      fail: `hit ${has(text, "CHIPKEP")} host ${has(text, "HOSTCHP")} keep ${has(text, "KEEPCHP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec28-fold", "", "dec28-fold.html", (text) => ({
      ok: has(text, "SUMOPEN") && !has(text, "DETSHUT") && has(text, "DETPUBL") && !has(text, "POPSHUT") && !has(text, "UNFOUND") && open(text),
      pass: "left the closed disclosure, the popover, and the hidden line unspoken",
      fail: `sum ${has(text, "SUMOPEN")} shut ${has(text, "DETSHUT")} openBody ${has(text, "DETPUBL")} pop ${has(text, "POPSHUT")} hidden ${has(text, "UNFOUND")} open ${open(text)}`,
      dump: {},
    })),
    {
      name: "dec28-walk",
      async run(repeat) {
        await setTiming({ base: 40, perChar: 8, timestamps: 4, charSeconds: 0.05 });
        await applySettings({ rate: 1, chunkChars: 280, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("dec28-walk.html");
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
        const shot = await screenshot(`dec28-walk-${repeat}.png`).catch(() => "");
        const pitch = resumed.playback?.pitchPreserving !== false && (resumed.rates || []).every((rate) => rate === 1);
        const quiet = stopped.paused !== false;
        const path = save(`dec28-walk-${repeat}.json`, {
          seed: SEED,
          playing: playing.status,
          paused: paused.status,
          resumed: { status: resumed.status, rate: resumed.rate, voiceId: resumed.voiceId, rates: resumed.rates, playback: resumed.playback },
          skipped: { status: skipped.status, word: skipped.word, rates: skipped.rates, playback: skipped.playback },
          stopped: { status: stopped.status, paused: stopped.paused, time: stopped.time },
          spoken: text.slice(0, 1600),
          shot,
        });
        const ok =
          playing.status === "playing" &&
          paused.status === "paused" &&
          resumed.status === "playing" &&
          (stopped.status === "idle" || stopped.status === "stopped") &&
          pitch &&
          quiet &&
          has(text, "WALKONE") &&
          has(text, "WALKTWO") &&
          has(text, "WALKTHR") &&
          !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "paused, resumed, skipped, and stopped with the pitch held"
            : `play ${playing.status} pause ${paused.status} resume ${resumed.status} stop ${stopped.status} pitch ${pitch} quiet ${quiet} one ${has(text, "WALKONE")}`,
          evidence: path,
        };
      },
    },
  ];
}
