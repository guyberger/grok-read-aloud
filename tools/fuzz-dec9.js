/**
 * Extraction and playback scenarios for seed 20261209. Product code is not
 * involved: these only drive the packaged extension. A scenario with `bug`
 * set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    p, li { margin: 0 0 12px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const PAD =
  "SEENTOKEN the keeper writes the visible ledger line while the wheel turns and the pond holds the tide through the evening watch.";

export const dec9Pages = new Map();

dec9Pages.set(
  "dec9-counter-label.html",
  shell(
    "Counted labels",
    `<article style="counter-reset: step 0">
      <p class="step" id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</p>
      <p class="step" id="b">BETA the brake was checked after the wheel turned twice.</p>
      <p>${PAD}</p>
    </article>`,
    `.step::before { counter-increment: step; content: counter(step) ". "; font-weight: 700; }`,
  ),
);

dec9Pages.set(
  "dec9-bare-counter.html",
  shell(
    "Bare numbers",
    `<article>
      <ol class="steps">
        <li id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</li>
        <li id="b">BETA the brake was checked after the wheel turned twice.</li>
      </ol>
      <ol class="nest">
        <li id="g">GAMMA the ledger was closed for the night by the keeper.
          <ol class="nest"><li id="d">DELTA the elm peg was driven home before the pond filled.</li></ol>
        </li>
      </ol>
      <p>${PAD}</p>
    </article>`,
    `ol.steps, ol.nest { list-style: none; padding-left: 1.2em; }
     ol.steps { counter-reset: step; }
     ol.steps li { counter-increment: step; }
     ol.steps li::before { content: counter(step) " "; }
     ol.nest { counter-reset: item; }
     ol.nest li { counter-increment: item; }
     ol.nest li::before { content: counters(item, ".") " "; }`,
  ),
);

dec9Pages.set(
  "dec9-hidden-li.html",
  shell(
    "Hidden item",
    `<article><ol>
      <li id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</li>
      <li id="h" style="display:none">HIDDEN the folded item must not take a number.</li>
      <li id="b">BETA the brake was checked after the wheel turned twice.</li>
    </ol><p>${PAD}</p></article>`,
  ),
);

dec9Pages.set(
  "dec9-hidden-counter.html",
  shell(
    "Hidden count",
    `<article>
      <p class="n" id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</p>
      <p class="n" id="h" style="display:none">HIDDEN this paragraph is not on the page.</p>
      <p class="n" id="b">BETA the brake was checked after the wheel turned twice.</p>
      <p>${PAD}</p>
    </article>`,
    `article { counter-reset: n 0; }
     p.n { counter-increment: n; }
     p.n::before { content: counter(n) ". "; font-weight: 700; }`,
  ),
);

dec9Pages.set(
  "dec9-shadow-counter.html",
  shell(
    "Shadow count",
    `<article id="host"></article>
     <script>
       const root = document.getElementById("host").attachShadow({ mode: "open" });
       root.innerHTML = '<style>:host{counter-reset:step 0;display:block}p{counter-increment:step;margin:0 0 12px}p::before{content:counter(step) ". ";font-weight:700}</style><p id="a">ALPHA the sluice was shut before dawn and the pond stayed low inside the shadow.</p><p id="b">BETA the brake was checked after the wheel turned twice inside the shadow.</p><p>${PAD}</p>';
     </script>`,
  ),
);

dec9Pages.set(
  "dec9-rotate.html",
  shell(
    "Edge on",
    `<article>
      <p id="flat" style="rotate: x 90deg; margin: 0">FLATTOKEN this edge-on line has no ink on the page at all.</p>
      <p>${PAD}</p>
    </article>`,
  ),
);

dec9Pages.set(
  "dec9-gradient.html",
  shell(
    "Gradient letters",
    `<article>
      <p style="color: transparent; -webkit-text-fill-color: transparent; background-image: linear-gradient(90deg,#c0392b,#2980b9); -webkit-background-clip: text; background-clip: text;">GRADIENTTOKEN the letters are a visible gradient on the page.</p>
      <p>${PAD}</p>
    </article>`,
  ),
);

dec9Pages.set(
  "dec9-popover.html",
  shell(
    "Popover note",
    `<article>
      <p>${PAD}</p>
      <div id="closed" popover="manual">CLOSEDTOKEN the closed popover stays shut.</div>
      <div id="open" popover="manual">OPENTOKEN the open popover is a note on the page.</div>
    </article>
    <script>document.getElementById("open").showPopover();</script>`,
  ),
);

dec9Pages.set(
  "dec9-grid.html",
  shell(
    "Dense grid",
    `<article>
      <div style="display:grid;grid-template-columns:180px 180px;grid-auto-flow:dense;gap:8px">
        <p style="grid-column:1 / -1;margin:0">WIDETOKEN the full row is painted first.</p>
        <p style="grid-column:2;margin:0">RIGHTTOKEN the right cell is second in source.</p>
        <p style="margin:0">LEFTTOKEN the left hole is packed beside the right cell.</p>
      </div>
      <p>${PAD}</p>
    </article>`,
  ),
);

export function dec9Scenarios(ctx) {
  const { SEED, applySettings, navigate, control, probe, until, sleep, requests, save, screenshot, evaluate } = ctx;

  async function spokenText() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function play(name, repeat, rate = 1) {
    await applySettings({ chunkChars: 4000, rate, autoScroll: false, clickToJump: true });
    await navigate(`${name}?seed=${SEED}&r=${repeat}`);
    await control("start", { scope: "page", from: "start" });
    const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
    const text = await spokenText();
    return { playing, text };
  }

  return [
    {
      name: "counter-label-zero",
      bug: "A number drawn on its own label is spoken as zero",
      async run(repeat) {
        const { playing, text } = await play("dec9-counter-label.html", repeat);
        const shown = await evaluate(`(() => {
          const line = document.getElementById("a");
          const rect = line.getBoundingClientRect();
          return { before: getComputedStyle(line, "::before").content, h: Math.round(rect.height) };
        })()`);
        const reproduced =
          playing.status === "playing" &&
          shown.before.includes("counter(step)") &&
          text.includes("0. ALPHA") &&
          text.includes("0. BETA") &&
          !text.includes("1. ALPHA") &&
          !text.includes("2. BETA");
        const path = save(`dec9-counter-label-${repeat}.json`, { seed: SEED, shown, status: playing.status, text });
        if (reproduced && repeat === 1) await screenshot("dec9-counter-label.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? "the page draws 1 and 2, the read says 0 and 0"
            : `status ${playing.status} before ${shown.before} spoken ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "bare-counter-silent",
      bug: "A step number made of only digits is left unspoken",
      async run(repeat) {
        const { playing, text } = await play("dec9-bare-counter.html", repeat);
        const shown = await evaluate(`getComputedStyle(document.getElementById("a"), "::before").content`);
        const reproduced =
          playing.status === "playing" &&
          shown.includes("counter(step)") &&
          text.includes("ALPHA") &&
          text.includes("BETA") &&
          text.includes("GAMMA") &&
          text.includes("DELTA") &&
          text.includes("1.1") &&
          !/1\s+ALPHA/.test(text) &&
          !/2\s+BETA/.test(text) &&
          !/(^|\n)1\s+GAMMA/.test(text);
        const path = save(`dec9-bare-counter-${repeat}.json`, { seed: SEED, shown, status: playing.status, text });
        if (reproduced && repeat === 1) await screenshot("dec9-bare-counter.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? "digits drawn as 1, 2 and 1 are missing, while 1.1 is spoken"
            : `status ${playing.status} spoken ${text.slice(0, 220)}`,
          evidence: path,
        };
      },
    },
    {
      name: "hidden-li-number",
      bug: "A hidden list item still takes the next number",
      async run(repeat) {
        const { playing, text } = await play("dec9-hidden-li.html", repeat);
        const hidden = await evaluate(`(() => {
          const item = document.getElementById("h");
          const rect = item.getBoundingClientRect();
          return { w: rect.width, h: rect.height, display: getComputedStyle(item).display };
        })()`);
        const reproduced =
          playing.status === "playing" &&
          hidden.display === "none" &&
          hidden.h === 0 &&
          text.includes("1. ALPHA") &&
          text.includes("3. BETA") &&
          !text.includes("2. BETA") &&
          !text.includes("HIDDEN");
        const path = save(`dec9-hidden-li-${repeat}.json`, { seed: SEED, hidden, status: playing.status, text });
        if (reproduced && repeat === 1) await screenshot("dec9-hidden-li.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? "the page shows 1 and 2, the read says 1 and 3"
            : `status ${playing.status} hidden ${JSON.stringify(hidden)} spoken ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "hidden-counter-number",
      bug: "A hidden paragraph still advances the next step number",
      async run(repeat) {
        const { playing, text } = await play("dec9-hidden-counter.html", repeat);
        const hidden = await evaluate(`(() => {
          const item = document.getElementById("h");
          const rect = item.getBoundingClientRect();
          return { h: rect.height, display: getComputedStyle(item).display, before: getComputedStyle(item, "::before").content };
        })()`);
        const reproduced =
          playing.status === "playing" &&
          hidden.display === "none" &&
          hidden.h === 0 &&
          text.includes("1. ALPHA") &&
          text.includes("3. BETA") &&
          !text.includes("2. BETA") &&
          !text.includes("HIDDEN");
        const path = save(`dec9-hidden-counter-${repeat}.json`, { seed: SEED, hidden, status: playing.status, text });
        if (reproduced && repeat === 1) await screenshot("dec9-hidden-counter.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? "the hidden paragraph is silent and the next number is 3, not 2"
            : `status ${playing.status} hidden ${JSON.stringify(hidden)} spoken ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "shadow-counter-zero",
      bug: "A number drawn inside a shadow root is spoken as zero",
      async run(repeat) {
        const { playing, text } = await play("dec9-shadow-counter.html", repeat);
        const shown = await evaluate(`(() => {
          const host = document.getElementById("host");
          const line = host.shadowRoot && host.shadowRoot.querySelector("p");
          return {
            attached: Boolean(host.shadowRoot),
            before: line ? getComputedStyle(line, "::before").content : "",
          };
        })()`);
        const reproduced =
          playing.status === "playing" &&
          shown.attached &&
          shown.before.includes("counter(step)") &&
          text.includes("0. ALPHA") &&
          text.includes("0. BETA") &&
          !text.includes("1. ALPHA") &&
          !text.includes("2. BETA");
        const path = save(`dec9-shadow-counter-${repeat}.json`, { seed: SEED, shown, status: playing.status, text });
        if (reproduced && repeat === 1) await screenshot("dec9-shadow-counter.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? "the shadow draws 1 and 2, the read says 0 and 0"
            : `status ${playing.status} shadow ${JSON.stringify(shown)} spoken ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "rotate-edge-read",
      bug: "Text turned edge-on is still read aloud",
      async run(repeat) {
        const { playing, text } = await play("dec9-rotate.html", repeat);
        const flat = await evaluate(`(() => {
          const line = document.getElementById("flat");
          const rect = line.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(line);
          const boxes = [...range.getClientRects()].map((box) => ({ w: Math.round(box.width), h: Math.round(box.height) }));
          return { w: Math.round(rect.width), h: Math.round(rect.height), rotate: getComputedStyle(line).rotate, transform: getComputedStyle(line).transform, boxes };
        })()`);
        const noInk = flat.h === 0 && flat.boxes.every((box) => box.h === 0) && flat.rotate === "x 90deg";
        const reproduced = playing.status === "playing" && noInk && text.includes("FLATTOKEN") && text.includes("SEENTOKEN");
        const path = save(`dec9-rotate-${repeat}.json`, { seed: SEED, flat, status: playing.status, text });
        if (reproduced && repeat === 1) await screenshot("dec9-rotate.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? `the line is ${flat.w} by ${flat.h} at ${flat.rotate} and is still spoken`
            : `status ${playing.status} flat ${JSON.stringify(flat)} spoken ${text.slice(0, 160)}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec9-visible-guards",
      async run(repeat) {
        const gradient = await play("dec9-gradient.html", repeat);
        const popover = await play("dec9-popover.html", repeat);
        const grid = await play("dec9-grid.html", repeat);
        const gradientKept = gradient.playing.status === "playing" && gradient.text.includes("GRADIENTTOKEN");
        const popoverKept =
          popover.playing.status === "playing" &&
          popover.text.includes("OPENTOKEN") &&
          !popover.text.includes("CLOSEDTOKEN");
        const wide = grid.text.indexOf("WIDETOKEN");
        const left = grid.text.indexOf("LEFTTOKEN");
        const right = grid.text.indexOf("RIGHTTOKEN");
        const gridKept = grid.playing.status === "playing" && wide >= 0 && left > wide && right > left;
        const path = save(`dec9-visible-guards-${repeat}.json`, {
          seed: SEED,
          gradient: gradient.text.slice(0, 180),
          popover: popover.text.slice(0, 220),
          grid: grid.text.slice(0, 240),
          gradientKept,
          popoverKept,
          gridKept,
        });
        return {
          ok: gradientKept && popoverKept && gridKept,
          detail: `gradient ${gradientKept} popover ${popoverKept} grid ${gridKept}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec9-pitch-and-stop",
      async run(repeat) {
        const { playing, text } = await play("article.html", repeat, 3);
        await sleep(300);
        const mid = await probe();
        const speeds = (await requests()).map((entry) => entry.speed);
        await control("stop");
        const stopped = await until((sample) => sample.status === "idle", 8000);
        const after = await probe();
        const pitchHeld =
          mid.rate === 3 &&
          speeds.length > 0 &&
          speeds.every((speed) => speed == null || speed === 1) &&
          (mid.rates || []).every((rate) => rate === 1);
        const silent = stopped.status === "idle" && after.paused !== false && !text.includes("mock-local-key");
        const path = save(`dec9-pitch-and-stop-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          rate: mid.rate,
          speeds,
          audioRates: mid.rates,
          stopped: stopped.status,
          paused: after.paused,
        });
        return {
          ok: playing.status === "playing" && pitchHeld && silent,
          detail: pitchHeld && silent
            ? `speed 3 kept request speeds ${JSON.stringify(speeds)} and audio rates ${JSON.stringify(mid.rates)}, then stop went idle`
            : `status ${playing.status} rate ${mid.rate} speeds ${JSON.stringify(speeds)} rates ${JSON.stringify(mid.rates)} stopped ${stopped.status} paused ${after.paused}`,
          evidence: path,
        };
      },
    },
  ];
}
