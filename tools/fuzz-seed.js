/**
 * Fuzz pages and scenarios for seed 20261130. Product code is not involved:
 * these only drive the packaged extension. A scenario with `bug` set is an
 * open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.6 Georgia, serif; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article, main { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    td, th, caption { border: 1px solid #ccc; padding: 6px 10px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const LINKED = "STORYTOKEN The mill pond fills through the sluice and the keeper writes the hour in the ledger. ";
const PLAIN = "OTHERTKEN The feature keeps going with another creek, another wheel, and another ledger. ";
const ROW = "ROWTOKEN the gudgeon was drawn and set true before the tide. ";

export const seedPages = new Map();

seedPages.set(
  "link-main.html",
  shell(
    "Linked story",
    `<main id="story"><h1>The index</h1>
      ${Array.from({ length: 8 }, (_, i) => `<p><a href="#p${i}">${LINKED}</a></p>`).join("")}
    </main>
    <article id="other"><h1>A plainer feature</h1><p>${PLAIN.repeat(6)}</p></article>`,
  ),
);

seedPages.set(
  "table-main.html",
  shell(
    "Ledger",
    `<main id="story"><h1>Season ledger</h1><p>A short note.</p>
      <table>
        ${Array.from({ length: 12 }, (_, i) => `<tr><td>${ROW}${i}</td><td>Task ${i}</td></tr>`).join("")}
      </table>
    </main>
    <article id="other"><h1>A plainer feature</h1><p>${PLAIN.repeat(8)}</p></article>`,
  ),
);

seedPages.set(
  "transparent.html",
  shell(
    "Ink",
    `<article>
      <p>SEENTOKEN the visible sentence about the sluice is long enough to be the page and must be read aloud.</p>
      <p style="color:transparent">HIDDENTOKEN this ink is transparent and is not on the page.</p>
      <p style="color:rgba(0,0,0,0)">ALPHATOKEN this ink has no alpha and is not on the page.</p>
    </article>`,
  ),
);

seedPages.set(
  "offscreen.html",
  shell(
    "Off screen",
    `<article>
      <p style="position:relative;left:-8000px">RELTOKEN this line is shifted off the page.</p>
      <p style="transform:translateX(-4000px)">SLIDETOKEN this line is slid off the page.</p>
      <p>SEENTOKEN the visible sentence about the sluice is long enough to be the page and must be read aloud.</p>
    </article>`,
  ),
);

seedPages.set(
  "flat-scale.html",
  shell(
    "Flat",
    `<article>
      <p>SEENTOKEN the visible sentence about the sluice is long enough to be the page and must be read aloud.</p>
      <p id="sx" style="transform:scaleX(0);transform-origin:left center">SXTOKEN flattened across.</p>
      <p id="sy" style="transform:scaleY(0);transform-origin:top left">SYTOKEN flattened down.</p>
    </article>`,
  ),
);

seedPages.set(
  "clip-empty.html",
  shell(
    "Clipped",
    `<article>
      <p id="poly" style="clip-path:polygon(0px 0px, 0px 0px, 0px 0px)">POLYTOKEN clipped to a point and not on the page.</p>
      <p>SEENTOKEN the visible sentence about the sluice is long enough to be the page and must be read aloud.</p>
    </article>`,
  ),
);

seedPages.set(
  "hidden-shown.html",
  shell(
    "Shown",
    `<article>
      <p id="shown" hidden style="display:block !important">SHOWTOKEN the hidden attribute is overridden and this line is on screen.</p>
      <p>SEENTOKEN the other sentence about the sluice is long enough to be the page and must be read aloud.</p>
    </article>`,
  ),
);

seedPages.set(
  "svg-words.html",
  shell(
    "Diagram",
    `<article>
      <h1>The diagram</h1>
      <svg width="440" height="64" viewBox="0 0 440 64"><text id="label" x="8" y="40" font-size="22">SVGTOKEN the label drawn on the diagram</text></svg>
      <p>SEENTOKEN the caption under the diagram is ordinary prose about the sluice and the wheel.</p>
    </article>`,
  ),
);

seedPages.set(
  "absolute-order.html",
  shell(
    "Placed",
    `<article style="position:relative;height:220px">
      <p id="lower" style="position:absolute;top:120px">LOWERTOKEN painted lower on the page.</p>
      <p id="upper" style="position:absolute;top:16px">UPPERTOKEN painted higher on the page.</p>
    </article>`,
    "article p { margin: 0; }",
  ),
);

seedPages.set(
  "caption-bottom.html",
  shell(
    "Caption under",
    `<article>
      <h1>Parts</h1>
      <table style="caption-side:bottom">
        <caption id="cap">CAPTIONTOKEN the caption painted under the rows.</caption>
        <tbody><tr><td id="body">BODYTOKEN the row the caption sits under.</td></tr></tbody>
      </table>
      <p>After the table the keeper closes the ledger and walks the dam.</p>
    </article>`,
  ),
);

seedPages.set(
  "block-links.html",
  shell(
    "Stacked",
    `<article><div>
      <a id="line" href="#a" style="display:block">LINETOKEN draw the gudgeon and set it true</a>
      <a id="next" href="#b" style="display:block">BREAKTOKEN clear the sluice before the pond fills</a>
    </div></article>`,
  ),
);

seedPages.set(
  "cover.html",
  shell(
    "Covered",
    `<main id="story"><h1>Under the cover</h1><p>${LINKED.repeat(8)}</p></main>
     <div id="cover" style="position:fixed;inset:0;background:#fff;z-index:50;padding:32px;max-width:none;margin:0">
       <h1>The cover</h1>
       <p>COVERTOKEN this cover is everything the window is showing, a full account of the sluice, the wheel, and the brake.</p>
     </div>`,
  ),
);

export function seedScenarios(ctx) {
  const { SEED, KEY, applySettings, navigate, control, probe, until, sleep, setFault, requests, save, screenshot, evaluate } = ctx;

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function readUntil(needle, timeoutMs = 8000) {
    let text = "";
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      text = await spoken();
      if (text.includes(needle)) break;
      await sleep(150);
    }
    return text;
  }

  async function tops(ids) {
    return evaluate(`
      (() => {
        const out = {};
        for (const id of ${JSON.stringify(ids)}) {
          const el = document.getElementById(id);
          const rect = el?.getBoundingClientRect();
          out[id] = rect ? { top: Math.round(rect.top), left: Math.round(rect.left), width: Math.round(rect.width), height: Math.round(rect.height) } : null;
        }
        return out;
      })()
    `);
  }

  return [
    {
      name: "seed-playback",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`short-read.html?seed=${SEED}&case=playback`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        await control("setRate", { rate: 2 });
        const sped = await until(
          (sample) => sample.status === "playing" && Math.abs((sample.playback?.stretchedRate ?? 0) - 2) < 0.08,
          8000,
        );
        const pitchOk = sped.playback?.pitchPreserving === true && (sped.rates || []).every((value) => value === 1);
        if (!pitchOk) return { ok: false, detail: `pitch ${JSON.stringify(sped.playback)} rates ${(sped.rates || []).join(",")}` };
        await control("stop");
        await sleep(250);
        const stopped = await probe();
        const timeAtStop = stopped.time;
        await sleep(350);
        const later = await probe();
        const marked = await evaluate(`document.querySelectorAll("[data-read-aloud-jump]").length`);
        const quiet = stopped.status === "idle" && later.paused !== false && Math.abs(later.time - timeAtStop) <= 0.08 && marked === 0;
        return {
          ok: quiet,
          detail: quiet
            ? `2× kept pitch, stop left the audio idle, jump cursor gone`
            : `status ${stopped.status}→${later.status} paused ${later.paused} time ${timeAtStop}→${later.time} cursor ${marked}`,
        };
      },
    },
    {
      name: "link-heavy-main",
      bug: "A link-heavy story in main is skipped for a plainer article below",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`link-main.html?seed=${SEED}&r=${repeat}`);
        const boxes = await tops(["story", "other"]);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("OTHERTKEN");
        const storyFirst = boxes.story && boxes.other && boxes.story.top < boxes.other.top;
        const skipped = storyFirst && text.includes("OTHERTKEN") && !text.includes("STORYTOKEN") && playing.status === "playing";
        const path = save(`bug-link-heavy-main-${repeat}.json`, {
          seed: SEED,
          boxes,
          status: playing.status,
          spoken: text.slice(0, 400),
        });
        if (skipped) await screenshot(`bug-link-heavy-main-${repeat}.png`);
        return {
          ok: skipped,
          detail: skipped
            ? `main at ${boxes.story.top}px was skipped and the article at ${boxes.other.top}px was spoken`
            : `status ${playing.status} storyFirst ${storyFirst} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "table-main-skipped",
      bug: "A data table in main is skipped for a plainer article below",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`table-main.html?seed=${SEED}&r=${repeat}`);
        const boxes = await tops(["story", "other"]);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("OTHERTKEN");
        const storyFirst = boxes.story && boxes.other && boxes.story.top < boxes.other.top;
        const skipped = storyFirst && text.includes("OTHERTKEN") && !text.includes("ROWTOKEN") && playing.status === "playing";
        const path = save(`bug-table-main-${repeat}.json`, {
          seed: SEED,
          boxes,
          status: playing.status,
          spoken: text.slice(0, 400),
        });
        if (skipped) await screenshot(`bug-table-main-${repeat}.png`);
        return {
          ok: skipped,
          detail: skipped
            ? `the ledger at ${boxes.story.top}px was skipped and the article at ${boxes.other.top}px was spoken`
            : `status ${playing.status} storyFirst ${storyFirst} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "transparent-text-read",
      bug: "Transparent text is read aloud",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`transparent.html?seed=${SEED}&r=${repeat}`);
        const ink = await evaluate(`
          (() => {
            const nodes = [...document.querySelectorAll("p")];
            return nodes.map((el) => ({ text: el.textContent.slice(0, 12), color: getComputedStyle(el).color }));
          })()
        `);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("SEENTOKEN");
        const clear = ink.filter((row) => row.color === "rgba(0, 0, 0, 0)");
        const spoken = text.includes("HIDDENTOKEN") && text.includes("ALPHATOKEN") && text.includes("SEENTOKEN");
        const path = save(`bug-transparent-text-${repeat}.json`, { seed: SEED, ink, status: playing.status, spoken: text.slice(0, 400) });
        if (spoken && playing.status === "playing") await screenshot(`bug-transparent-text-${repeat}.png`);
        return {
          ok: playing.status === "playing" && clear.length === 2 && spoken,
          detail:
            playing.status === "playing" && spoken
              ? `two transparent paragraphs were spoken with the visible one`
              : `status ${playing.status} clear ${clear.length} spoken ${text.slice(0, 160)}`,
          evidence: path,
        };
      },
    },
    {
      name: "offscreen-shift-read",
      bug: "Text shifted off-screen with a transform or a relative offset is still read",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`offscreen.html?seed=${SEED}&r=${repeat}`);
        const boxes = await evaluate(`
          (() => {
            const box = (id) => {
              const el = [...document.querySelectorAll("p")].find((node) => node.textContent.startsWith(id));
              const rect = el?.getBoundingClientRect();
              return rect ? { left: Math.round(rect.left), width: Math.round(rect.width) } : null;
            };
            return { rel: box("RELTOKEN"), slide: box("SLIDETOKEN") };
          })()
        `);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("SEENTOKEN");
        const off = boxes.rel && boxes.slide && boxes.rel.left + boxes.rel.width < 0 && boxes.slide.left + boxes.slide.width < 0;
        const spoken = text.includes("RELTOKEN") && text.includes("SLIDETOKEN");
        const path = save(`bug-offscreen-shift-${repeat}.json`, { seed: SEED, boxes, status: playing.status, spoken: text.slice(0, 400) });
        if (off && spoken) await screenshot(`bug-offscreen-shift-${repeat}.png`);
        return {
          ok: playing.status === "playing" && off && spoken,
          detail:
            off && spoken
              ? `glyphs ending at ${boxes.rel.left + boxes.rel.width}px and ${boxes.slide.left + boxes.slide.width}px were spoken`
              : `status ${playing.status} boxes ${JSON.stringify(boxes)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "flat-scale-read",
      bug: "Text flattened on one axis is still read aloud",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`flat-scale.html?seed=${SEED}&r=${repeat}`);
        const boxes = await tops(["sx", "sy"]);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("SEENTOKEN");
        const flat = boxes.sx && boxes.sy && boxes.sx.width === 0 && boxes.sx.height > 0 && boxes.sy.height === 0 && boxes.sy.width > 0;
        const spoken = text.includes("SXTOKEN") && text.includes("SYTOKEN") && text.includes("SEENTOKEN");
        const path = save(`bug-flat-scale-${repeat}.json`, { seed: SEED, boxes, status: playing.status, spoken: text.slice(0, 300) });
        if (flat && spoken) await screenshot(`bug-flat-scale-${repeat}.png`);
        return {
          ok: playing.status === "playing" && flat && spoken,
          detail: flat && spoken
            ? `scaleX is ${boxes.sx.width}×${boxes.sx.height} and scaleY is ${boxes.sy.width}×${boxes.sy.height}, and both were spoken`
            : `status ${playing.status} boxes ${JSON.stringify(boxes)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "clip-path-still-read",
      bug: "A clip-path that leaves no ink is still read aloud",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`clip-empty.html?seed=${SEED}&r=${repeat}`);
        const hit = await evaluate(`
          (() => {
            const el = document.getElementById("poly");
            const rect = el.getBoundingClientRect();
            const x = rect.left + 16;
            const y = rect.top + Math.min(rect.height / 2, 10);
            const stack = document.elementsFromPoint(x, y).map((node) => node.id || node.tagName);
            return { stack, clip: getComputedStyle(el).clipPath, width: Math.round(rect.width), height: Math.round(rect.height) };
          })()
        `);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("SEENTOKEN");
        const invisible = hit.stack[0] !== "poly" && !hit.stack.includes("poly");
        const spoken = text.includes("POLYTOKEN") && text.includes("SEENTOKEN");
        const path = save(`bug-clip-path-${repeat}.json`, { seed: SEED, hit, status: playing.status, spoken: text.slice(0, 300) });
        if (invisible && spoken) await screenshot(`bug-clip-path-${repeat}.png`);
        return {
          ok: playing.status === "playing" && invisible && spoken,
          detail: invisible && spoken
            ? `the point at the clipped line hit ${hit.stack[0]} and POLYTOKEN was spoken`
            : `status ${playing.status} hit ${JSON.stringify(hit)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "hidden-but-shown",
      bug: "Text shown despite the hidden attribute is never read",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`hidden-shown.html?seed=${SEED}&r=${repeat}`);
        const box = await evaluate(`
          (() => {
            const el = document.getElementById("shown");
            const rect = el.getBoundingClientRect();
            return {
              hidden: el.hasAttribute("hidden"),
              display: getComputedStyle(el).display,
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              text: el.textContent.slice(0, 24),
            };
          })()
        `);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("SEENTOKEN");
        const visible = box.hidden && box.display === "block" && box.width > 40 && box.height > 8;
        const skipped = visible && text.includes("SEENTOKEN") && !text.includes("SHOWTOKEN") && playing.status === "playing";
        const path = save(`bug-hidden-shown-${repeat}.json`, { seed: SEED, box, status: playing.status, spoken: text.slice(0, 300) });
        if (skipped) await screenshot(`bug-hidden-shown-${repeat}.png`);
        return {
          ok: skipped,
          detail: skipped
            ? `the line is ${box.width}×${box.height} and display ${box.display}, and SHOWTOKEN was not spoken`
            : `status ${playing.status} box ${JSON.stringify(box)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "svg-text-skipped",
      bug: "Words drawn as SVG text are never read",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`svg-words.html?seed=${SEED}&r=${repeat}`);
        const label = await evaluate(`
          (() => {
            const el = document.getElementById("label");
            const rect = el.getBoundingClientRect();
            return { width: Math.round(rect.width), height: Math.round(rect.height), text: el.textContent };
          })()
        `);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("SEENTOKEN");
        const skipped = label.width > 40 && label.height > 8 && text.includes("SEENTOKEN") && !text.includes("SVGTOKEN") && playing.status === "playing";
        const path = save(`bug-svg-text-${repeat}.json`, { seed: SEED, label, status: playing.status, spoken: text.slice(0, 300) });
        if (skipped) await screenshot(`bug-svg-text-${repeat}.png`);
        return {
          ok: skipped,
          detail: skipped
            ? `the SVG label is ${label.width}×${label.height} and was not spoken`
            : `status ${playing.status} label ${JSON.stringify(label)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "absolute-visual-order",
      bug: "Absolutely positioned blocks are read in source order, not the order on the page",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`absolute-order.html?seed=${SEED}&r=${repeat}`);
        const boxes = await tops(["upper", "lower"]);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("LOWERTOKEN");
        const upperFirst = boxes.upper && boxes.lower && boxes.upper.top < boxes.lower.top;
        const spokenBackwards = text.indexOf("LOWERTOKEN") >= 0 && text.indexOf("LOWERTOKEN") < text.indexOf("UPPERTOKEN");
        const path = save(`bug-absolute-order-${repeat}.json`, { seed: SEED, boxes, status: playing.status, spoken: text.slice(0, 300) });
        if (upperFirst && spokenBackwards) await screenshot(`bug-absolute-order-${repeat}.png`);
        return {
          ok: playing.status === "playing" && upperFirst && spokenBackwards,
          detail:
            upperFirst && spokenBackwards
              ? `upper at ${boxes.upper.top}px was spoken after lower at ${boxes.lower.top}px`
              : `status ${playing.status} boxes ${JSON.stringify(boxes)} spoken ${text.slice(0, 160)}`,
          evidence: path,
        };
      },
    },
    {
      name: "caption-under-rows",
      bug: "A caption painted under the table is read before the rows",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`caption-bottom.html?seed=${SEED}&r=${repeat}`);
        const boxes = await tops(["cap", "body"]);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("BODYTOKEN");
        const captionBelow = boxes.cap && boxes.body && boxes.cap.top > boxes.body.top;
        const spokenBefore = text.indexOf("CAPTIONTOKEN") >= 0 && text.indexOf("CAPTIONTOKEN") < text.indexOf("BODYTOKEN");
        const path = save(`bug-caption-under-${repeat}.json`, { seed: SEED, boxes, status: playing.status, spoken: text.slice(0, 300) });
        if (captionBelow && spokenBefore) await screenshot(`bug-caption-under-${repeat}.png`);
        return {
          ok: playing.status === "playing" && captionBelow && spokenBefore,
          detail:
            captionBelow && spokenBefore
              ? `caption at ${boxes.cap.top}px is under the row at ${boxes.body.top}px and was spoken first`
              : `status ${playing.status} below ${captionBelow} before ${spokenBefore}`,
          evidence: path,
        };
      },
    },
    {
      name: "block-links-one-sentence",
      bug: "Stacked block links are spoken as one sentence",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`block-links.html?seed=${SEED}&r=${repeat}`);
        const lines = await evaluate(`
          (() => {
            const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
            return { line: top("line"), next: top("next"), display: getComputedStyle(document.getElementById("line")).display };
          })()
        `);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("LINETOKEN");
        const stacked = lines.display === "block" && lines.next > lines.line + 8;
        const joined = text.includes("LINETOKEN") && text.includes("BREAKTOKEN") && !text.slice(text.indexOf("LINETOKEN"), text.indexOf("BREAKTOKEN")).includes("\n");
        const path = save(`bug-block-links-${repeat}.json`, { seed: SEED, lines, status: playing.status, spoken: text.slice(0, 300) });
        if (stacked && joined) await screenshot(`bug-block-links-${repeat}.png`);
        return {
          ok: playing.status === "playing" && stacked && joined,
          detail:
            stacked && joined
              ? `the links sit at ${lines.line}px and ${lines.next}px and were spoken as one line`
              : `status ${playing.status} lines ${JSON.stringify(lines)} spoken ${JSON.stringify(text.slice(0, 180))}`,
          evidence: path,
        };
      },
    },
    {
      name: "cover-hides-story",
      bug: "A full-page cover over the article is ignored and the story underneath is read",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`cover.html?seed=${SEED}&r=${repeat}`);
        const hit = await evaluate(`
          (() => {
            const node = document.elementFromPoint(200, 120);
            const cover = node?.closest?.("#cover");
            return { id: cover?.id || node?.id || node?.tagName || "", text: (cover?.innerText || node?.innerText || "").slice(0, 80) };
          })()
        `);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const text = await readUntil("STORYTOKEN");
        const covered = hit.id === "cover" && text.includes("STORYTOKEN") && !text.includes("COVERTOKEN") && playing.status === "playing";
        const path = save(`bug-cover-story-${repeat}.json`, { seed: SEED, hit, status: playing.status, spoken: text.slice(0, 300) });
        if (covered) await screenshot(`bug-cover-story-${repeat}.png`);
        return {
          ok: covered,
          detail: covered
            ? `the point hit #cover and the spoken text was the story underneath`
            : `status ${playing.status} hit ${JSON.stringify(hit)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "api-error-shows-key",
      bug: "An API error that quotes the key is shown on the page",
      async run(repeat) {
        await setFault("echo-key", 2);
        await applySettings({ chunkChars: 4000, autoScroll: false });
        await navigate(`short-read.html?seed=${SEED}&r=${repeat}&case=key`);
        await control("start", { scope: "page", from: "start" });
        const failed = await until((sample) => sample.status === "error" && sample.error, 12000);
        const toast = await evaluate(`document.querySelector(".read-aloud-toast")?.textContent || ""`);
        const shown = [failed.error || "", toast].filter((text) => text.includes(KEY));
        const path = save(`bug-error-shows-key-${repeat}.json`, {
          seed: SEED,
          status: failed.status,
          errorShown: Boolean(failed.error && failed.error.includes(KEY)),
          toastShown: toast.includes(KEY),
          // The credential itself stays out of the artifact.
          error: (failed.error || "").replaceAll(KEY, "[redacted]"),
          toast: toast.replaceAll(KEY, "[redacted]"),
        });
        if (shown.length) await screenshot(`bug-error-shows-key-${repeat}.png`);
        return {
          ok: failed.status === "error" && shown.length > 0,
          detail:
            shown.length > 0
              ? `the rejection was shown with the credential in ${shown.length} place(s)`
              : `status ${failed.status} error ${(failed.error || "").replaceAll(KEY, "[redacted]").slice(0, 140)}`,
          evidence: path,
        };
      },
    },
  ];
}
