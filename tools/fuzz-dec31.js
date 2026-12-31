/**
 * Adversarial scenarios for seed 20261231.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A repeated tile is still read when the ink inside each copy misses the
 * glyphs. The box of those copies covers the line, and the stops do not.
 * A clip list speaks the layer that is clipped to the glyphs. A white
 * stroke or shadow on an ancestor's white gradient stays unspoken, and so
 * does a white gradient clipped to the glyphs on a white page.
 * A brightness filter that washes the line out is still read. A covering
 * control beside each case still has to pass.
 */
const shell = (title, body, extra = "", paint = "plain") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/28px Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px/1.4 system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 860px; margin: 16px auto; padding: 0 16px 40px; }
    p { margin: 0 0 12px; }
    .show { background-color: rgb(255, 0, 0); width: max-content; margin: 0 0 12px; }
    .show p { margin: 0; }
    ${paint === "mask" ? ".show p { background-color: #fff; margin: 0; }" : ""}
    .box { padding: 48px; width: 520px; box-sizing: border-box; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = () => `${pad(0)}\n${pad(1)}`;

const show = (cls, text) => `<div class="show"><p class="${cls}">${text}</p></div>`;

const maskOf = (image) =>
  `mask-image:${image};-webkit-mask-image:${image};`;

const bandY = "linear-gradient(#000 0 12px, transparent 12px)";
const bandX = "linear-gradient(to right, #000 0 12px, transparent 12px)";
const clipY = "linear-gradient(#141414 0 12px, transparent 12px)";
const clipX = "linear-gradient(to right, #141414 0 12px, transparent 12px)";
const roundBand = "linear-gradient(#000 0 10px, transparent 10px)";

const ink =
  "color:transparent;-webkit-text-fill-color:transparent;background-color:transparent;-webkit-background-clip:text;background-clip:text;";

const maskPage = (title, token, sentence, size, repeat, image) =>
  shell(
    title,
    `<article id="story">
      ${show(`box miss`, `${token} ${sentence}`)}
      ${show("box keep", "MSKKEEP a full mask keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss { ${maskOf(image)} mask-size:${size};-webkit-mask-size:${size};mask-repeat:${repeat};-webkit-mask-repeat:${repeat}; }
     .keep { ${maskOf("linear-gradient(#000,#000)")} mask-size:100% 100%;-webkit-mask-size:100% 100%;mask-repeat:no-repeat;-webkit-mask-repeat:no-repeat; }`,
    "mask",
  );

const clipPage = (title, token, sentence, size, repeat, image) =>
  shell(
    title,
    `<article id="story">
      ${show(`box miss`, `${token} ${sentence}`)}
      ${show("box keep", "CLPKEEP a clipped fill keeps this line.")}
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss { ${ink} background-image:${image}; background-size:${size}; background-repeat:${repeat}; }
     .keep { ${ink} background-image:linear-gradient(#141414,#141414); background-size:100% 100%; background-repeat:no-repeat; }`,
    "clip",
  );

export const dec31Pages = new Map();

dec31Pages.set(
  "dec31-mask-rep.html",
  maskPage("Repeated mask tiles", "MSKRPTQ", "repeated tiles miss these glyphs.", "100% 100px", "repeat", bandY),
);
dec31Pages.set(
  "dec31-mask-space.html",
  maskPage("Spaced mask tiles", "MSKSPCQ", "spaced tiles miss these glyphs.", "100% 50px", "space", bandY),
);
dec31Pages.set(
  "dec31-mask-round.html",
  maskPage("Rounded mask tiles", "MSKRNDQ", "rounded tiles miss these glyphs.", "100% 40px", "round", roundBand),
);
dec31Pages.set(
  "dec31-mask-x.html",
  maskPage("Repeat-x mask tiles", "MSKRX1Q", "repeat-x tiles miss these glyphs.", "480px 100%", "repeat-x", bandX),
);
dec31Pages.set(
  "dec31-mask-y.html",
  maskPage("Repeat-y mask tiles", "MSKRY1Q", "repeat-y tiles miss these glyphs.", "100% 100px", "repeat-y", bandY),
);
dec31Pages.set(
  "dec31-clip-rep.html",
  clipPage("Repeated clip", "CLPRPTQ", "a repeated clip misses these glyphs.", "100% 100px", "repeat", clipY),
);
dec31Pages.set(
  "dec31-clip-space.html",
  clipPage("Spaced clip", "CLPSPCQ", "a spaced clip misses these glyphs.", "100% 50px", "space", clipY),
);
dec31Pages.set(
  "dec31-clip-x.html",
  clipPage("Repeat-x clip", "CLPRX1Q", "a repeat-x clip misses these glyphs.", "480px 100%", "repeat-x", clipX),
);
dec31Pages.set(
  "dec31-clip-y.html",
  clipPage("Repeat-y clip", "CLPRY1Q", "a repeat-y clip misses these glyphs.", "100% 100px", "repeat-y", clipY),
);

dec31Pages.set(
  "dec31-list.html",
  shell(
    "Clip list",
    `<article id="story">
      ${show("box miss", "CLPLSTQ a clip list keeps this line.")}
      <p>LINKEEP a plain line stays beside it.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss {
       color: transparent;
       -webkit-text-fill-color: transparent;
       background-color: transparent;
       background-image: linear-gradient(#141414, #141414), linear-gradient(#e74c3c, #e74c3c);
       background-size: 100% 100%;
       background-repeat: no-repeat;
       background-clip: text, padding-box;
       -webkit-background-clip: text, padding-box;
     }`,
    "clip",
  ),
);

dec31Pages.set(
  "dec31-ancestor.html",
  shell(
    "Ancestor gradient",
    `<article id="story">
      <div class="wash">
        <p class="ghost stroke">STKANCQ a white stroke on the parent's white gradient.</p>
        <p class="ghost shadow">SHDANCQ a white shadow on the parent's white gradient.</p>
      </div>
      <p class="dark">STKKEEP a dark stroke keeps this line.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.wash { background-image: linear-gradient(#fff, #fff); padding: 8px 0; }
     .ghost { color: transparent; -webkit-text-fill-color: transparent; }
     .stroke { -webkit-text-stroke: 2px #fff; }
     .shadow { text-shadow: 0 0 0 #fff; }
     .dark { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #141414; }`,
  ),
);

dec31Pages.set(
  "dec31-white.html",
  shell(
    "White clip",
    `<article id="story">
      <p class="miss">CLPWHTQ a white gradient is clipped to these glyphs.</p>
      <p class="keep">CLPKEEP a dark gradient keeps this line.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.miss, .keep { color: transparent; -webkit-text-fill-color: transparent; background-repeat: no-repeat; background-size: 100% 100%; -webkit-background-clip: text; background-clip: text; }
     .miss { background-image: linear-gradient(#fff, #fff); }
     .keep { background-image: linear-gradient(#141414, #141414); }`,
  ),
);

dec31Pages.set(
  "dec31-bright.html",
  shell(
    "Brightness",
    `<article id="story">
      <p class="wash">BRTWSHQ a brightness filter washes this line out.</p>
      <p>LINKEEP a plain line stays beside it.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.wash { filter: brightness(40); }`,
  ),
);

dec31Pages.set(
  "dec31-keep.html",
  shell(
    "Controls",
    `<article id="story">
      ${show("box col", "COLYKEP a repeat-y gap still shows the color.")}
      <p class="own">STKOWNQ a white stroke on its own white gradient.</p>
      <p class="dark">STKKEEP a dark stroke keeps this line.</p>
      <p>PADOPEN the open line stays.</p>
      ${pads()}
    </article>`,
    `.col { ${ink} background-color: #141414; background-image: linear-gradient(#e74c3c 0 10px, transparent 10px); background-size: 100% 100px; background-repeat: repeat-y; }
     .own, .dark { color: transparent; -webkit-text-fill-color: transparent; }
     .own { background-image: linear-gradient(#fff, #fff); -webkit-text-stroke: 2px #fff; }
     .dark { -webkit-text-stroke: 2px #141414; }`,
    "clip",
  ),
);

dec31Pages.set(
  "dec31-walk.html",
  shell(
    "Impatient walk",
    `<article id="story">
      <h1>How the keeper walks the sluice</h1>
      <p>D31ONE the first beat names the sluice, the pond, and the wheel that empties it.</p>
      <p>D31TWO the second beat names the pegs, the grease, and the ledger on the desk.</p>
      <p>D31THR the third beat names the brake, the gudgeon, and the elm bucket.</p>
      ${pads()}
    </article>`,
  ),
);

export function dec31Scenarios(ctx) {
  const { KEY, SEED, applySettings, navigate, control, until, sleep, setTiming, resetMock, requests, save, screenshot, evaluate } = ctx;

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  function has(text, token) {
    return text.includes(token);
  }

  async function paintOf() {
    return evaluate(`(() => {
      const el = document.querySelector(".miss, .wash, .ghost.stroke");
      if (!el) return null;
      const s = getComputedStyle(el);
      return {
        maskRepeat: s.webkitMaskRepeat,
        maskSize: s.webkitMaskSize,
        backgroundRepeat: s.backgroundRepeat,
        backgroundSize: s.backgroundSize,
        backgroundClip: s.backgroundClip,
        filter: s.filter,
        stroke: s.webkitTextStrokeColor,
        shadow: s.textShadow,
      };
    })()`);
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
          paint: await paintOf().catch(() => null),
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

  const still = (name, bug, page, token, cover) =>
    caseScenario(name, bug, page, (text) => ({
      ok: has(text, token) && has(text, cover) && open(text),
      pass: `read ${token} and kept ${cover}`,
      fail: `token ${has(text, token)} cover ${has(text, cover)} open ${open(text)}`,
      dump: {},
    }));

  const MASK_REP = "Repeated mask tiles whose ink misses the glyphs are still read aloud";
  const MASK_SPACE = "Spaced mask tiles whose ink misses the glyphs are still read aloud";
  const MASK_ROUND = "Rounded mask tiles whose ink misses the glyphs are still read aloud";
  const MASK_X = "Repeat-x mask tiles whose ink misses the glyphs are still read aloud";
  const MASK_Y = "Repeat-y mask tiles whose ink misses the glyphs are still read aloud";
  const CLIP_REP = "A repeated clipped gradient misses the glyphs and is still read aloud";
  const CLIP_SPACE = "A spaced clipped gradient misses the glyphs and is still read aloud";
  const CLIP_X = "A repeat-x clipped gradient misses the glyphs and is still read aloud";
  const CLIP_Y = "A repeat-y clipped gradient misses the glyphs and is still read aloud";
  const BRIGHT = "A brightness filter that washes the glyphs white is still read aloud";

  return [
    still("dec31-mask-rep", MASK_REP, "dec31-mask-rep.html", "MSKRPTQ", "MSKKEEP"),
    still("dec31-mask-space", MASK_SPACE, "dec31-mask-space.html", "MSKSPCQ", "MSKKEEP"),
    still("dec31-mask-round", MASK_ROUND, "dec31-mask-round.html", "MSKRNDQ", "MSKKEEP"),
    still("dec31-mask-x", MASK_X, "dec31-mask-x.html", "MSKRX1Q", "MSKKEEP"),
    still("dec31-mask-y", MASK_Y, "dec31-mask-y.html", "MSKRY1Q", "MSKKEEP"),
    still("dec31-clip-rep", CLIP_REP, "dec31-clip-rep.html", "CLPRPTQ", "CLPKEEP"),
    still("dec31-clip-space", CLIP_SPACE, "dec31-clip-space.html", "CLPSPCQ", "CLPKEEP"),
    still("dec31-clip-x", CLIP_X, "dec31-clip-x.html", "CLPRX1Q", "CLPKEEP"),
    still("dec31-clip-y", CLIP_Y, "dec31-clip-y.html", "CLPRY1Q", "CLPKEEP"),
    caseScenario("dec31-list", "", "dec31-list.html", (text) => ({
      ok: has(text, "CLPLSTQ") && has(text, "LINKEEP") && open(text),
      pass: "read the clip list and kept the plain line",
      fail: `list ${has(text, "CLPLSTQ")} plain ${has(text, "LINKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec31-stroke", "", "dec31-ancestor.html", (text) => ({
      ok: !has(text, "STKANCQ") && has(text, "STKKEEP") && open(text),
      pass: "left the white stroke unspoken and kept the dark stroke",
      fail: `stroke ${has(text, "STKANCQ")} dark ${has(text, "STKKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec31-shadow", "", "dec31-ancestor.html", (text) => ({
      ok: !has(text, "SHDANCQ") && has(text, "STKKEEP") && open(text),
      pass: "left the white shadow unspoken and kept the dark stroke",
      fail: `shadow ${has(text, "SHDANCQ")} dark ${has(text, "STKKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec31-white", "", "dec31-white.html", (text) => ({
      ok: !has(text, "CLPWHTQ") && has(text, "CLPKEEP") && open(text),
      pass: "left the white gradient unspoken and kept the dark gradient",
      fail: `white ${has(text, "CLPWHTQ")} dark ${has(text, "CLPKEEP")} open ${open(text)}`,
      dump: {},
    })),
    still("dec31-bright", BRIGHT, "dec31-bright.html", "BRTWSHQ", "LINKEEP"),
    caseScenario("dec31-color", "", "dec31-keep.html", (text) => ({
      ok: has(text, "COLYKEP") && has(text, "STKKEEP") && !has(text, "STKOWNQ") && open(text),
      pass: "read the repeated color, kept the dark stroke, and left the white stroke unspoken",
      fail: `color ${has(text, "COLYKEP")} own ${has(text, "STKOWNQ")} dark ${has(text, "STKKEEP")} open ${open(text)}`,
      dump: {},
    })),
    caseScenario("dec31-mask-keep", "", "dec31-mask-y.html", (text) => ({
      ok: has(text, "MSKKEEP") && open(text),
      pass: "kept the full mask",
      fail: `keep ${has(text, "MSKKEEP")} open ${open(text)}`,
      dump: {},
    })),
    {
      name: "dec31-walk",
      async run(repeat) {
        await setTiming({ base: 40, perChar: 8, timestamps: 4, charSeconds: 0.05 });
        await applySettings({ rate: 1, chunkChars: 280, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate("dec31-walk.html");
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
        const shot = await screenshot(`dec31-walk-${repeat}.png`).catch(() => "");
        const pitch = resumed.playback?.pitchPreserving !== false && (resumed.rates || []).every((rate) => rate === 1);
        const quietStop = stopped.paused !== false;
        const path = save(`dec31-walk-${repeat}.json`, {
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
          has(text, "D31ONE") &&
          has(text, "D31TWO") &&
          has(text, "D31THR") &&
          !has(text, KEY);
        return {
          ok,
          detail: ok
            ? "paused, resumed, skipped, and stopped with the pitch held and no later audio"
            : `play ${playing.status} pause ${paused.status} resume ${resumed.status} stop ${stopped.status} pitch ${pitch} quiet ${quietStop} grew ${grew}`,
          evidence: path,
        };
      },
    },
  ];
}
