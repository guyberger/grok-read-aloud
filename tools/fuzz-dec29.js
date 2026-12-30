/**
 * Adversarial scenarios for seed 20261229.
 * Product code is not involved: these only drive the packaged extension.
 *
 * An explicit radial size, a corner keyword, a repeating gradient, and a
 * gradient in another color space stay unspoken when the ink misses the
 * glyphs. A gradient clipped to the glyphs stays unspoken when that ink
 * misses, on the line and on a label. A transparent stroke and a shadow
 * that paints nothing stay unspoken. A covering control beside each case
 * still has to pass, and so do the gap, the disk, the circle clip, and the
 * shifted path. The small clipped image stays spoken: the card paints white
 * behind the missed tile, and that white is the glyph color on the red card.
 */
const shell = (title, body, extra = "", paint = "mask") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 860px; margin: 16px auto; padding: 0 16px 40px; }
    p { margin: 0 0 12px; }
    .show { background-color: rgb(255, 0, 0); width: max-content; margin: 0 0 12px; }
    ${paint === "mask" ? ".show p { background-color: #fff; margin: 0; }" : ".show p { margin: 0; }"}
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

const pads = () => `${pad(0)}\n${pad(1)}`;

const both = (image) =>
  `mask-image:${image};-webkit-mask-image:${image};mask-size:100% 100%;-webkit-mask-size:100% 100%;mask-repeat:no-repeat;-webkit-mask-repeat:no-repeat;`;

const ink = `color:transparent;-webkit-text-fill-color:transparent;background-color:transparent;background-repeat:no-repeat;background-size:100% 100%;-webkit-background-clip:text;background-clip:text;`;

const show = (cls, text) => `<div class="show"><p class="${cls}">${text}</p></div>`;

export const dec29Pages = new Map();

dec29Pages.set(
  "dec29-rad.html",
  shell(
    "Explicit radius",
    `<article id="story">
      ${show("pad miss", "RADLENQ an explicit radius sits in the padding.")}
      ${show("pad keep", "RADKEEP an explicit radius covers this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss { ${both("radial-gradient(18px at 8px 8px, #000, transparent)")} }
     .keep { ${both("radial-gradient(160px at 50% 50%, #000, #000)")} }`,
  ),
);

dec29Pages.set(
  "dec29-ell.html",
  shell(
    "Explicit ellipse",
    `<article id="story">
      ${show("pad miss", "ELLLENQ an ellipse size sits in the padding.")}
      ${show("pad keep", "ELLKEEP an ellipse size covers this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss { ${both("radial-gradient(16px 12px at 8px 8px, #000, transparent)")} }
     .keep { ${both("radial-gradient(220px 90px at 50% 50%, #000, #000)")} }`,
  ),
);

dec29Pages.set(
  "dec29-corner.html",
  shell(
    "Corner keyword",
    `<article id="story">
      ${show("pad miss", "CORNERQ a corner gradient sits in the padding.")}
      ${show("pad keep", "ANGKEEP a corner gradient covers this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss { ${both("linear-gradient(to bottom right, #000 0 14px, transparent 14px)")} }
     .keep { ${both("linear-gradient(to bottom right, #000, #000)")} }`,
  ),
);

dec29Pages.set(
  "dec29-repeat.html",
  shell(
    "Repeating gradients",
    `<article id="story">
      ${show("pad lin", "REPLINQ a repeating strip sits in the padding.")}
      ${show("pad rad", "REPRADQ a repeating disk sits in the padding.")}
      ${show("pad con", "REPCONQ a repeating wedge sits in the padding.")}
      ${show("pad link", "REPKEEP a repeating gradient covers this line.")}
      ${show("pad radk", "RADREPK a repeating disk covers this line.")}
      ${show("pad conk", "CONREPK a repeating wedge covers this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.lin { ${both("repeating-linear-gradient(to right, #000 0 8px, transparent 8px 2400px)")} }
     .rad { ${both("repeating-radial-gradient(circle at 8px 8px, #000 0 12px, transparent 12px 4000px)")} }
     .con { ${both("repeating-conic-gradient(from 0deg at 8px 8px, #000 0deg 4deg, transparent 4deg 360deg)")} }
     .link { ${both("repeating-linear-gradient(#000, #000)")} }
     .radk { ${both("repeating-radial-gradient(circle at 50% 50%, #000, #000)")} }
     .conk { ${both("repeating-conic-gradient(from 0deg at 50% 50%, #000 0deg, #000 360deg)")} }`,
  ),
);

dec29Pages.set(
  "dec29-oklab.html",
  shell(
    "Color space",
    `<article id="story">
      ${show("pad miss", "INKOKLQ an oklab band sits in the padding.")}
      ${show("pad keep", "OKLKEEP an oklab gradient covers this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss { ${both("linear-gradient(in oklab, #000 0 12px, transparent 12px)")} }
     .keep { ${both("linear-gradient(in oklab, #000, #000)")} }`,
  ),
);

dec29Pages.set(
  "dec29-clip.html",
  shell(
    "Clipped gradient",
    `<article id="story">
      ${show("pad ink gap", "CLIPGAP a clipped gap sits over these glyphs.")}
      ${show("pad ink disk", "CLIPDSK a clipped disk misses these glyphs.")}
      ${show("pad ink keep", "CLIPKEP a clipped fill covers these glyphs.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.ink { ${ink} }
     .gap { background-image: linear-gradient(#141414 0 28px, transparent 28px 120px, #141414 120px); }
     .disk { background-image: radial-gradient(circle at 8px 8px, #141414 0 16px, transparent 16px); }
     .keep { background-image: linear-gradient(#141414, #141414); }`,
    "ink",
  ),
);

dec29Pages.set(
  "dec29-label.html",
  shell(
    "Clipped label",
    `<article id="story">
      <div class="show"><p>HOSTGAP <span class="lab"></span> KEEPGAP stays beside the label.</p></div>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.lab::before {
       content: " LABGAPQ";
       color: transparent;
       -webkit-text-fill-color: transparent;
       background-color: transparent;
       background-image: linear-gradient(#141414 0 4px, transparent 4px);
       background-size: 100% 100%;
       background-repeat: no-repeat;
       -webkit-background-clip: text;
       background-clip: text;
       padding: 14px;
     }`,
    "ink",
  ),
);

dec29Pages.set(
  "dec29-stroke.html",
  shell(
    "Transparent stroke",
    `<article id="story">
      ${show("wide miss", "STKCLRQ a transparent stroke draws nothing.")}
      ${show("wide keep", "STRKEEP a dark stroke keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss, .keep { color: transparent; -webkit-text-fill-color: transparent; }
     .miss { -webkit-text-stroke-width: 2px; -webkit-text-stroke-color: transparent; }
     .keep { -webkit-text-stroke: 1px #141414; }`,
    "ink",
  ),
);

dec29Pages.set(
  "dec29-shadow.html",
  shell(
    "Shadows that paint nothing",
    `<article id="story">
      ${show("wide clear", "SHDCLRQ a transparent shadow draws nothing.")}
      ${show("wide white", "SHDWHTQ a white shadow on white draws nothing.")}
      ${show("wide keep", "SHDKEEP a dark shadow keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.clear, .white, .keep { color: transparent; -webkit-text-fill-color: transparent; }
     .clear { text-shadow: 0 0 0 transparent; }
     .white { text-shadow: 0 0 0 #fff; background-color: #fff; }
     .keep { text-shadow: 0 0 0 #141414; }`,
    "ink",
  ),
);

dec29Pages.set(
  "dec29-hold.html",
  shell(
    "Earlier ink",
    `<article id="story">
      ${show("pad gap", "GAPOLDQ a gap over the glyphs.")}
      ${show("pad disk", "DSKOLDQ a stop disk misses the glyphs.")}
      ${show("pad clip", "CLIPOLD a circle clip misses this line.")}
      ${show("pad turn", "TURNGRQ a turn band sits in the padding.")}
      ${show("pad side", "CLOSIDQ closest-side sits in the padding.")}
      ${show("pad chip", "CHIPOLD an image misses these glyphs.")}
      ${show("pad onto", "PTHONTQ a shifted path covers this line.")}
      ${show("wide away", "PTHOFFQ a shifted path misses this line.")}
      ${show("wide cov", "PTHKEEP a covering path stays.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.gap { ${both("linear-gradient(#000 0 32px, transparent 32px 100px, #000 100px)")} }
     .disk { ${both("radial-gradient(circle at 8px 8px, #000 0 14px, transparent 14px)")} }
     .clip { clip-path: circle(46px at 10px 10px); }
     .turn { ${both("linear-gradient(0.25turn, #000 0 14px, transparent 14px)")} }
     .side { ${both("radial-gradient(closest-side at 8px 8px, #000, transparent)")} }
     .chip { ${ink} background-image: linear-gradient(#141414, #141414); background-size: 20px 16px; background-position: 0 0; }
     .onto { clip-path: url(#onto); }
     .away { clip-path: url(#away); }
     .cov { clip-path: url(#covr); }`,
  ).replace(
    "<article id=\"story\">",
    `<svg width="0" height="0" style="position:absolute">
      <clipPath id="onto" transform="translate(70, 58)"><path d="M 0 0 H 240 V 32 H 0 Z"/></clipPath>
      <clipPath id="away" transform="translate(0, -260)"><path d="M 0 0 H 700 V 180 H 0 Z"/></clipPath>
      <clipPath id="covr"><path d="M 0 0 H 700 V 180 H 0 Z"/></clipPath>
    </svg><article id="story">`,
  ),
);

dec29Pages.set(
  "dec29-walk.html",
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

export function dec29Scenarios(ctx) {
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

  const kept = (name, page, cover) =>
    caseScenario(name, "", page, (text) => ({
      ok: has(text, cover) && open(text),
      pass: `kept ${cover} and the open line`,
      fail: `cover ${has(text, cover)} open ${open(text)}`,
      dump: {},
    }));

  return [
    caseScenario("dec29-radius", "", "dec29-rad.html", (text) => ({
      ok: !has(text, "RADLENQ") && has(text, "RADKEEP") && open(text),
      pass: "left the explicit radius unspoken and kept the covering disk",
      fail: `rad ${has(text, "RADLENQ")} keep ${has(text, "RADKEEP")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-radius-keep", "dec29-rad.html", "RADKEEP"),
    caseScenario("dec29-ellipse", "", "dec29-ell.html", (text) => ({
      ok: !has(text, "ELLLENQ") && has(text, "ELLKEEP") && open(text),
      pass: "left the explicit ellipse unspoken and kept the covering ellipse",
      fail: `ell ${has(text, "ELLLENQ")} keep ${has(text, "ELLKEEP")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-ellipse-keep", "dec29-ell.html", "ELLKEEP"),
    caseScenario("dec29-corner", "", "dec29-corner.html", (text) => ({
      ok: !has(text, "CORNERQ") && has(text, "ANGKEEP") && open(text),
      pass: "left the corner band unspoken and kept the covering corner",
      fail: `corner ${has(text, "CORNERQ")} keep ${has(text, "ANGKEEP")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-corner-keep", "dec29-corner.html", "ANGKEEP"),
    caseScenario("dec29-repeat-linear", "", "dec29-repeat.html", (text) => ({
      ok: !has(text, "REPLINQ") && has(text, "REPKEEP") && open(text),
      pass: "left the repeating strip unspoken and kept the covering gradient",
      fail: `lin ${has(text, "REPLINQ")} keep ${has(text, "REPKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec29-repeat-radial", "", "dec29-repeat.html", (text) => ({
      ok: !has(text, "REPRADQ") && has(text, "RADREPK") && open(text),
      pass: "left the repeating disk unspoken and kept the covering disk",
      fail: `rad ${has(text, "REPRADQ")} keep ${has(text, "RADREPK")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec29-repeat-conic", "", "dec29-repeat.html", (text) => ({
      ok: !has(text, "REPCONQ") && has(text, "CONREPK") && open(text),
      pass: "left the repeating wedge unspoken and kept the covering wedge",
      fail: `con ${has(text, "REPCONQ")} keep ${has(text, "CONREPK")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-repeat-keep", "dec29-repeat.html", "REPKEEP"),
    caseScenario("dec29-oklab", "", "dec29-oklab.html", (text) => ({
      ok: !has(text, "INKOKLQ") && has(text, "OKLKEEP") && open(text),
      pass: "left the oklab band unspoken and kept the covering gradient",
      fail: `okl ${has(text, "INKOKLQ")} keep ${has(text, "OKLKEEP")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-oklab-keep", "dec29-oklab.html", "OKLKEEP"),
    caseScenario("dec29-clip-gap", "", "dec29-clip.html", (text) => ({
      ok: !has(text, "CLIPGAP") && has(text, "CLIPKEP") && open(text),
      pass: "left the clipped gap unspoken and kept the covering fill",
      fail: `gap ${has(text, "CLIPGAP")} keep ${has(text, "CLIPKEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec29-clip-disk", "", "dec29-clip.html", (text) => ({
      ok: !has(text, "CLIPDSK") && has(text, "CLIPKEP") && open(text),
      pass: "left the clipped disk unspoken and kept the covering fill",
      fail: `disk ${has(text, "CLIPDSK")} keep ${has(text, "CLIPKEP")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-clip-keep", "dec29-clip.html", "CLIPKEP"),
    caseScenario("dec29-label", "", "dec29-label.html", (text) => ({
      ok: !has(text, "LABGAPQ") && has(text, "HOSTGAP") && has(text, "KEEPGAP") && open(text),
      pass: "left the label unspoken and kept the host words",
      fail: `label ${has(text, "LABGAPQ")} host ${has(text, "HOSTGAP")} keep ${has(text, "KEEPGAP")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-label-keep", "dec29-label.html", "HOSTGAP"),
    caseScenario("dec29-stroke", "", "dec29-stroke.html", (text) => ({
      ok: !has(text, "STKCLRQ") && has(text, "STRKEEP") && open(text),
      pass: "left the transparent stroke unspoken and kept the dark stroke",
      fail: `stroke ${has(text, "STKCLRQ")} keep ${has(text, "STRKEEP")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-stroke-keep", "dec29-stroke.html", "STRKEEP"),
    caseScenario("dec29-shadow", "", "dec29-shadow.html", (text) => ({
      ok: !has(text, "SHDCLRQ") && has(text, "SHDKEEP") && open(text),
      pass: "left the transparent shadow unspoken and kept the dark shadow",
      fail: `shadow ${has(text, "SHDCLRQ")} keep ${has(text, "SHDKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec29-shadow-white", "", "dec29-shadow.html", (text) => ({
      ok: !has(text, "SHDWHTQ") && has(text, "SHDKEEP") && open(text),
      pass: "left the white shadow unspoken and kept the dark shadow",
      fail: `white ${has(text, "SHDWHTQ")} keep ${has(text, "SHDKEEP")} open ${open(text)}`,
      dump: {},
    })),
    kept("dec29-shadow-keep", "dec29-shadow.html", "SHDKEEP"),
    caseScenario("dec29-hold", "", "dec29-hold.html", (text) => {
      const quiet = ["GAPOLDQ", "DSKOLDQ", "CLIPOLD", "TURNGRQ", "CLOSIDQ", "PTHOFFQ"];
      const leaked = quiet.filter((token) => has(text, token));
      const covers = ["CHIPOLD", "PTHONTQ", "PTHKEEP", "PADOPEN"];
      const missing = covers.filter((token) => !has(text, token));
      return {
        ok: leaked.length === 0 && missing.length === 0,
        pass: "left the earlier blanks unspoken and kept the shifted path",
        fail: `leaked ${leaked.join(",") || "none"} missing ${missing.join(",") || "none"}`,
        dump: { leaked, missing },
      };
    }),
    {
      name: "dec29-walk",
      async run(repeat) {
        await setTiming({ base: 40, perChar: 8, timestamps: 4, charSeconds: 0.05 });
        await applySettings({ rate: 1, chunkChars: 280, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("dec29-walk.html");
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
        const shot = await screenshot(`dec29-walk-${repeat}.png`).catch(() => "");
        const pitch = resumed.playback?.pitchPreserving !== false && (resumed.rates || []).every((rate) => rate === 1);
        const quiet = stopped.paused !== false;
        const path = save(`dec29-walk-${repeat}.json`, {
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
        const beforeStop = text;
        await sleep(300);
        const later = await requests();
        const grew = later.length > after.length;
        const ok =
          playing.status === "playing" &&
          paused.status === "paused" &&
          resumed.status === "playing" &&
          (stopped.status === "idle" || stopped.status === "stopped") &&
          pitch &&
          quiet &&
          !grew &&
          has(beforeStop, "WALKONE") &&
          has(beforeStop, "WALKTWO") &&
          has(beforeStop, "WALKTHR") &&
          !has(beforeStop, KEY);
        return {
          ok,
          detail: ok
            ? "paused, resumed, skipped, and stopped with the pitch held and no later audio"
            : `play ${playing.status} pause ${paused.status} resume ${resumed.status} stop ${stopped.status} pitch ${pitch} quiet ${quiet} grew ${grew}`,
          evidence: path,
        };
      },
    },
  ];
}
