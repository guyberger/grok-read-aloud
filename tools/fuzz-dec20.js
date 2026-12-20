/**
 * Adversarial scenarios for seed 20261220.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A generated label uses the same hide rules as an element. Scale, rotate,
 * a box parked off the page, a one-pixel clip, and a zero-size clip leave
 * the label unspoken. A scaled or rotated label that still occupies the
 * line stays a word boundary. A zero-area path() or percentage polygon is
 * unspoken. A color whose alpha is the missing component `none` is unspoken.
 * A white label on a dark modern chip, a filter that leaves a gap, and an
 * in-flow float stay as they are.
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

export const dec20Pages = new Map();

dec20Pages.set(
  "dec20-flat.html",
  shell(
    "Flattened label",
    `<article id="story">
      <p id="scale">SCALELEFT<span class="scale"></span>SCALERIGHT stays.</p>
      <p id="sprop">SPROPLEFT<span class="sprop"></span>SPROPRIGHT stays.</p>
      <p id="rot">ROTLEFT<span class="rot"></span>ROTRIGHT stays.</p>
      <p id="park">PARKLEFT<span class="park"></span>PARKRIGHT stays.</p>
      <p id="after">AFTERLEFT<span class="after"></span>AFTERRIGHT stays.</p>
      <p id="sr">SRLEFT<span class="sr"></span>SRRIGHT stays.</p>
      <p id="zero">ZEROLEFT<span class="zero"></span>ZERORIGHT stays.</p>
      <p id="elscale"><span class="elscale">ELSCALEWORD</span> ELSCALESEEN stays.</p>
      <p id="elpark">ELPARKLEFT<span class="elpark">ELPARKWORD</span>ELPARKRIGHT stays.</p>
      <p id="elsr">ELSRLEFT<span class="elsr">ELSRWORD</span>ELSRRIGHT stays.</p>
      <p id="elzero">ELZEROLEFT<span class="elzero">ELZEROWORD</span>ELZERORIGHT stays.</p>
      <p id="vis">VISLEFT<span class="vis"></span>VISRIGHT stays on the line.</p>
      <div id="host"></div>
      ${pads(0, 2)}
    </article>
    <script>
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"SHADOWPARK";position:absolute;left:-9999px}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';
    </script>`,
    `.scale::before { content: "SCALEWORD"; display: inline-block; transform: scale(0); transform-origin: left top; }
     .sprop::before { content: "SCALEPWORD"; display: inline-block; scale: 0; }
     .rot::before { content: "ROTATEWORD"; display: inline-block; rotate: x 90deg; }
     .park::before { content: "PARKEDWORD"; position: absolute; left: -9999px; }
     .after::after { content: "PARKEDAFTER"; position: absolute; left: -9999px; }
     .sr::before { content: "SRONLYWORD"; position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
     .zero::before { content: " ZEROBOX"; display: inline-block; width: 0; height: 0; overflow: hidden; }
     .elscale { display: inline-block; transform: scale(0); transform-origin: left top; }
     .elpark { position: absolute; left: -9999px; }
     .elsr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
     .elzero { display: inline-block; width: 0; height: 0; overflow: hidden; }
     .vis::before { content: "VISNOTE"; position: absolute; }`,
  ),
);

dec20Pages.set(
  "dec20-clip.html",
  shell(
    "Zero area clip",
    `<article id="story">
      <p id="path">PATHLEFT<span class="path"></span>PATHRIGHT stays.</p>
      <p id="poly">POLYLEFT<span class="polyp"></span>POLYRIGHT stays.</p>
      <p id="line" class="line">LINEPOLY should vanish from the page.</p>
      <p id="elpath" class="elpath">ELPATHWORD should vanish from the page.</p>
      <p id="elpoly" class="elpoly">ELPOLYWORD should vanish from the page.</p>
      <p id="circle">CIRCLEFT<span class="circle"></span>CIRCRIGHT stays.</p>
      <p id="px">PXLEFT<span class="px"></span>PXRIGHT stays.</p>
      <p id="full" class="full">FULLPOLY stays visible on the page.</p>
      ${pads(0, 2)}
    </article>`,
    `.path::before { content: " PATHWORD"; clip-path: path("M0 0 Z"); }
     .polyp::before { content: " POLYPCT"; clip-path: polygon(0% 0%, 0% 0%, 0% 0%); }
     .line { clip-path: polygon(0% 0%, 100% 0%, 0% 0%); }
     .elpath { clip-path: path("M0 0 Z"); }
     .elpoly { clip-path: polygon(0% 0%, 0% 0%, 0% 0%); }
     .circle::before { content: " CIRCLE0"; clip-path: circle(0); }
     .px::before { content: " POLY0"; clip-path: polygon(0px 0px, 0px 0px, 0px 0px); }
     .full { clip-path: polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%); }`,
  ),
);

dec20Pages.set(
  "dec20-alpha.html",
  shell(
    "Missing alpha",
    `<article id="story">
      <p class="none">CLEARNONE the sluice was shut before the pond filled.</p>
      <p class="ok">CLEAROKNONE the brake was checked before the tide.</p>
      <p class="lab">CLEARLABNONE the wheel was greased before dawn.</p>
      <p class="rgb">CLEARRGBNONE the ledger was closed after the tide.</p>
      <p class="zero">CLEARZERO the transparent line is not on the page.</p>
      <p class="ink">OPAQUEWORD the keeper writes the ledger.</p>
      ${pads(0, 2)}
    </article>`,
    `.none { color: color(srgb 0 0 0 / none); }
     .ok { color: oklch(0.2 0 0 / none); }
     .lab { color: lab(20 0 0 / none); }
     .rgb { color: rgb(0 0 0 / none); }
     .zero { color: oklch(0.2 0 0 / 0); }
     .ink { color: oklch(0.2 0 0); }`,
  ),
);

dec20Pages.set(
  "dec20-kept.html",
  shell(
    "Kept chips",
    `<article id="story">
      <p>OKLABWORD <span class="oklab"></span> stays.</p>
      <p>LABWORD <span class="lab"></span> stays.</p>
      <p>LCHWORD <span class="lch"></span> stays.</p>
      <p>P3WORD <span class="p3"></span> stays.</p>
      <p>MIXOKWORD <span class="mix"></span> stays.</p>
      <p>RGBWORD <span class="rgb"></span> stays.</p>
      <p class="same">SAMEWORD <span class="samechip"></span> stays.</p>
      <p id="filt">FILTLEFT<span class="filt"></span>FILTRIGHT stays.</p>
      <p id="float">FLOATLEFT<span class="float"></span>FLOATRIGHT stays.</p>
      <p class="grad">GRADWORD stays on the gradient.</p>
      <table><tr><td>TDWORD <span class="oklab"></span> stays in the cell.</td></tr></table>
      ${pads(0, 2)}
    </article>`,
    `.oklab::before { content: "OKLABLABEL"; color: #fff; background: oklab(0.3 0 0); padding: 0 4px; }
     .lab::before { content: "LABLABEL"; color: #fff; background: lab(20% 0 0); padding: 0 4px; }
     .lch::before { content: "LCHLABEL"; color: #fff; background: lch(20% 0 0); padding: 0 4px; }
     .p3::before { content: "P3LABEL"; color: #fff; background: color(display-p3 0.12 0.1 0.1); padding: 0 4px; }
     .mix::before { content: "MIXOKLABEL"; color: #fff; background: color-mix(in oklch, black 85%, white); padding: 0 4px; }
     .rgb::before { content: "RGBLABEL"; color: #fff; background: #111; padding: 0 4px; }
     .samechip::before { content: "SAMESILENT"; color: oklch(0.6 0.12 40); background: oklch(0.6 0.12 40); padding: 0 4px; }
     .filt::before { content: " FILTERSECRET"; filter: opacity(0); }
     .float::before { content: "FLOATNOTE"; float: left; }
     p.grad { color: #fff; background-image: linear-gradient(oklch(0.3 0.1 30), oklch(0.5 0.1 200)); }`,
  ),
);

dec20Pages.set(
  "dec20-sweep.html",
  shell(
    "Sweep",
    `<article id="story">
      <p id="swap">OLDTOKEN the first copy of the note.</p>
      <p id="long">The mill stood by the pond while the keeper wrote grease and pegs into the ledger and turned the wheel until WRAPWORD ends the long note about the sluice the brake and the tide.</p>
      <iframe src="/dec20-frame.html" style="width:640px;height:160px;border:0"></iframe>
      <p>The launch was great 🚀 and then the crew walked back across the dam.</p>
      <p lang="zh">潮水每天推动水车两次，看守把木楔写进账本。</p>
      <p dir="rtl" lang="ar">تعمل الطاحونة على المد مرتين في اليوم.</p>
      <p>DUPWORD appears in this sentence, and DUPWORD appears again before the pond fills.</p>
      <p contenteditable="true">EDITTOKEN the editable note says the peg was driven home.</p>
      <table><tr><td>TABLEWORD <span class="chip"></span> stays in the cell.</td></tr></table>
      ${pads(0, 6)}
    </article>`,
    `.chip::before { content: "CHIPLABEL"; color: #fff; background: oklch(0.25 0 0); padding: 0 4px; }`,
  ),
);

dec20Pages.set(
  "dec20-frame.html",
  shell(
    "Frame",
    `<article><p>FRAMETOKEN belongs to the embedded document and not the caption.</p></article>`,
  ),
);

export function dec20Scenarios(ctx) {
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

  function pair(text, left, right) {
    const at = text.indexOf(left);
    if (at < 0) return { window: "", glued: false, gapped: false, split: false };
    const rest = text.slice(at + left.length);
    const next = rest.indexOf(right);
    const between = next < 0 ? "" : rest.slice(0, next);
    return {
      window: text.slice(at, at + left.length + Math.max(next, 0) + right.length).replace(/\n/g, "\\n"),
      glued: next >= 0 && between === "",
      gapped: next >= 0 && !between.includes("\n") && /\s/u.test(between),
      split: next >= 0 && between.includes("\n"),
    };
  }

  const hidden = ["SCALEWORD", "SCALEPWORD", "ROTATEWORD", "PARKEDWORD", "PARKEDAFTER", "SRONLYWORD", "ZEROBOX", "SHADOWPARK"];

  return [
    {
      name: "dec20-flat-label",
      repeats: 2,
      async run(repeat) {
        await play("dec20-flat.html");
        const view = await evaluate(`(() => {
          const read = (selector, pseudo) => {
            const el = document.querySelector(selector);
            const style = el ? getComputedStyle(el, pseudo) : null;
            const rect = el ? el.getBoundingClientRect() : null;
            return style ? {
              content: style.content, transform: style.transform, scale: style.scale, rotate: style.rotate,
              position: style.position, left: style.left, width: style.width, height: style.height, overflow: style.overflow,
              box: rect ? { w: Math.round(rect.width), h: Math.round(rect.height), left: Math.round(rect.left) } : null,
            } : null;
          };
          return {
            scale: read(".scale", "::before"),
            park: read(".park", "::before"),
            sr: read(".sr", "::before"),
            zero: read(".zero", "::before"),
            rot: read(".rot", "::before"),
          };
        })()`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        await control("stop");
        const shot = await screenshot(`dec20-flat-label-${repeat}.png`).catch(() => "");
        const vis = pair(text, "VISLEFT", "VISRIGHT");
        const scale = pair(text, "SCALELEFT", "SCALERIGHT");
        const park = pair(text, "PARKLEFT", "PARKRIGHT");
        const path = save(`dec20-flat-label-${repeat}.json`, {
          seed: SEED, status: playing.status, view, vis, scale, park, spoken: text.slice(0, 900), shot,
        });
        const spokeHidden = hidden.filter((token) => text.includes(token));
        const spokeElements = ["ELSCALEWORD", "ELPARKWORD", "ELSRWORD", "ELZEROWORD"].filter((token) => text.includes(token));
        const ok = playing.status === "playing"
          && spokeHidden.length === 0
          && spokeElements.length === 0
          && text.includes("ELSCALESEEN")
          && text.includes("VISNOTE")
          && vis.gapped
          && !vis.split
          && scale.gapped
          && !scale.split
          && park.glued
          && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "flattened, parked, and clipped labels stayed unspoken and the visible label stayed in the sentence"
            : `status ${playing.status} hidden ${spokeHidden.join(",") || "none"} elements ${spokeElements.join(",") || "none"} vis ${vis.window} scale ${scale.window} park ${park.window}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec20-zero-clip",
      bug: "A zero-area path() or percentage polygon is still read aloud",
      repeats: 2,
      async run(repeat) {
        await play("dec20-clip.html");
        const view = await evaluate(`(() => {
          const clipOf = (selector, pseudo) => {
            const el = document.querySelector(selector);
            const style = el ? getComputedStyle(el, pseudo || null) : null;
            return style ? style.clipPath : "";
          };
          return {
            path: clipOf(".path", "::before"),
            poly: clipOf(".polyp", "::before"),
            line: clipOf(".line"),
            elpath: clipOf(".elpath"),
            full: clipOf(".full"),
          };
        })()`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        await control("stop");
        const shot = await screenshot(`dec20-zero-clip-${repeat}.png`).catch(() => "");
        const path = save(`dec20-zero-clip-${repeat}.json`, {
          seed: SEED, status: playing.status, view, spoken: text.slice(0, 900), shot,
        });
        const leaked = ["PATHWORD", "POLYPCT", "LINEPOLY", "ELPATHWORD", "ELPOLYWORD"].filter((token) => text.includes(token));
        const reproduced = playing.status === "playing"
          && leaked.length === 5
          && !text.includes("CIRCLE0")
          && !text.includes("POLY0")
          && text.includes("FULLPOLY")
          && !text.includes(KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? `read ${leaked.join(", ")} and left the zero circle and pixel polygon unspoken`
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} circle ${text.includes("CIRCLE0")} px ${text.includes("POLY0")} full ${text.includes("FULLPOLY")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec20-missing-alpha",
      bug: "Text colored with a missing alpha is spoken",
      repeats: 2,
      async run(repeat) {
        await play("dec20-alpha.html");
        const view = await evaluate(`(() => {
          const colorOf = (selector) => getComputedStyle(document.querySelector(selector)).color;
          return { none: colorOf(".none"), ok: colorOf(".ok"), lab: colorOf(".lab"), rgb: colorOf(".rgb"), zero: colorOf(".zero") };
        })()`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        await control("stop");
        const shot = await screenshot(`dec20-missing-alpha-${repeat}.png`).catch(() => "");
        const path = save(`dec20-missing-alpha-${repeat}.json`, {
          seed: SEED, status: playing.status, view, spoken: text.slice(0, 700), shot,
        });
        const leaked = ["CLEARNONE", "CLEAROKNONE", "CLEARLABNONE", "CLEARRGBNONE"].filter((token) => text.includes(token));
        const reproduced = playing.status === "playing"
          && leaked.length === 4
          && !text.includes("CLEARZERO")
          && text.includes("OPAQUEWORD")
          && !text.includes(KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? `spoke ${leaked.join(", ")} and left the zero alpha unspoken`
            : `status ${playing.status} leaked ${leaked.join(",") || "none"} zero ${text.includes("CLEARZERO")} ink ${text.includes("OPAQUEWORD")}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec20-kept",
      async run() {
        await play("dec20-kept.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(400);
        const text = await spoken();
        await control("stop");
        const floated = pair(text, "FLOATLEFT", "FLOATRIGHT");
        const filtered = pair(text, "FILTLEFT", "FILTRIGHT");
        const labels = ["OKLABLABEL", "LABLABEL", "LCHLABEL", "P3LABEL", "MIXOKLABEL", "RGBLABEL", "GRADWORD", "FLOATNOTE"];
        const missing = labels.filter((token) => !text.includes(token));
        const path = save("dec20-kept.json", {
          seed: SEED, status: playing.status, missing, floated, filtered, spoken: text.slice(0, 700),
        });
        const ok = playing.status === "playing"
          && missing.length === 0
          && !text.includes("SAMESILENT")
          && !text.includes("FILTERSECRET")
          && filtered.gapped
          && !filtered.glued
          && floated.gapped
          && !floated.split
          && text.includes("FLOATNOTE")
          && !text.includes(KEY);
        return {
          ok,
          detail: ok
            ? "dark modern chips, a filtered gap, and a float in the sentence held"
            : `missing ${missing.join(",") || "none"} same ${text.includes("SAMESILENT")} filter ${text.includes("FILTERSECRET")} ${filtered.window} float ${floated.window}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec20-sweep",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 29);
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate("dec20-sweep.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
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
        const first = await spoken();
        // The random walk may have paused. The hand is only present while
        // playing or loading, so the check resumes first, then pauses.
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
        const speeds = (await requests()).map((entry) => entry.speed);
        const dup = first.split("DUPWORD").length - 1;
        const path = save(`dec20-sweep-${repeat}.json`, {
          seed: SEED, log, cursor, pausedCursor, mid, done, again: again.status, second: second.slice(0, 240),
          dup, broken: { status: broken.status, error: broken.error }, empty: { status: empty.status, error: empty.error, notice: empty.notice },
          speeds,
        });
        const ok = playing.status === "playing"
          && first.includes("WRAPWORD")
          && first.includes("🚀")
          && first.includes("潮水")
          && first.includes("FRAMETOKEN")
          && first.includes("EDITTOKEN")
          && first.includes("CHIPLABEL")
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
        if (!ok) await screenshot(`dec20-sweep-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? `random ${log.join(", ")} kept one read, then the replacement`
            : `cursor ${cursor.jump}/${pausedCursor} dup ${dup} frame ${first.includes("FRAMETOKEN")} chip ${first.includes("CHIPLABEL")} new ${second.includes("NEWTOKEN")} old ${second.includes("OLDTOKEN")} done ${done.status}/${done.live}`,
          evidence: path,
        };
      },
    },
  ];
}
