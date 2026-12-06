/**
 * Page-type, selection, and generated-text scenarios for seed 20261206.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 16px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const tail = `<p>SEENTOKEN the keeper writes the visible ledger line about the elm peg, the sluice, and the wheel that empties the pond twice a day.</p>`;

export const dec6Pages = new Map();

dec6Pages.set(
  "counter-steps.html",
  shell(
    "Counted steps",
    `<article><ol class="steps"><li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li><li id="two">NEXTOKEN the brake was checked and the elm peg driven home.</li></ol>${tail}</article>`,
    `ol.steps { list-style: none; counter-reset: step; padding: 0; }
     ol.steps li { counter-increment: step; display: block; margin: 0 0 10px; }
     ol.steps li::before { content: counter(step) ". "; font-weight: 700; }`,
  ),
);

dec6Pages.set(
  "custom-marker.html",
  shell(
    "Custom marker",
    `<article><ol class="custom"><li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li></ol>${tail}</article>`,
    `ol.custom li::marker { content: "STEP "; }`,
  ),
);

dec6Pages.set(
  "vertical-columns.html",
  shell(
    "Vertical columns",
    `<article><div id="cols"><p id="first">FIRSTTOKEN written first and painted in the right column.</p><p id="second">SECONDTOKEN written second and painted in the left column.</p></div>${tail}</article>`,
    `#cols { display: flex; flex-direction: column; writing-mode: vertical-rl; height: 240px; width: 460px; gap: 12px; }
     #cols p { margin: 0; height: 220px; }`,
  ),
);

dec6Pages.set(
  "broken-alt.html",
  shell(
    "Broken picture",
    `<article><p>The ledger names <img id="pic" alt="WHEELTOKEN the elm wheel at dawn" src="/no-such-picture.png" width="220" height="64"> before the tide turns.</p>${tail}</article>`,
  ),
);

dec6Pages.set(
  "object-fallback.html",
  shell(
    "Missing object",
    `<article><object id="obj" data="/no-such-file.bin" type="application/octet-stream" width="420" height="48">FALLBACKTOKEN the fallback sentence is what the page shows.</object>${tail}</article>`,
  ),
);

dec6Pages.set(
  "svg-html.html",
  shell(
    "SVG html",
    `<article><svg width="460" height="48" viewBox="0 0 460 48"><foreignObject x="0" y="0" width="460" height="48"><p xmlns="http://www.w3.org/1999/xhtml" id="fo" style="margin:0">SVGHTMLTOKEN words drawn as html inside the svg.</p></foreignObject></svg>${tail}</article>`,
  ),
);

dec6Pages.set(
  "arabic-indic.html",
  shell(
    "Arabic indic",
    `<article><ol id="ol" style="list-style-type:arabic-indic"><li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li><li>NEXTOKEN the brake was checked and the elm peg driven.</li></ol>${tail}</article>`,
  ),
);

dec6Pages.set(
  "empty-label.html",
  shell(
    "Empty label",
    `<article><div class="kicker" id="kicker"></div><p id="story">STORYTOKEN the keeper writes the hour in the ledger.</p>${tail}</article>`,
    `.kicker::before { content: "KICKERTOKEN"; font-weight: 700; }`,
  ),
);

dec6Pages.set(
  "shadow-selection.html",
  shell(
    "Shadow selection",
    `<article id="story"><div id="host"></div><p id="out">OUTTOKEN the rest of the article stays outside the selection and must not be spoken with it. The keeper still writes the hour, the sluice, and the elm peg.</p></article>
     <script>
       const host = document.getElementById("host");
       const root = host.attachShadow({ mode: "open" });
       root.innerHTML = "<p id='inside'>SHADOWSEL the shadow sentence is the only one the listener selected.</p>";
     </script>`,
  ),
);

dec6Pages.set(
  "quote-marks.html",
  shell(
    "Quotation",
    `<article><p>She said <q id="q">QUOTETOKEN the wheel is wet</q> and closed the ledger before the tide turned.</p>${tail}</article>`,
  ),
);

export function dec6Scenarios(ctx) {
  const { applySettings, navigate, control, until, sleep, requests, evaluate, save, screenshot } = ctx;

  async function spokenText() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function readPage(name, repeat) {
    await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
    await navigate(`${name}?seed=20261206&r=${repeat}`);
    await sleep(250);
    await control("start", { scope: "page", from: "start" });
    const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
    const text = await spokenText();
    return { playing, text };
  }

  return [
    {
      name: "counter-number-unspoken",
      bug: "A step number drawn with a CSS counter is never spoken",
      async run(repeat) {
        const { playing, text } = await readPage("counter-steps.html", repeat);
        const before = await evaluate(`getComputedStyle(document.getElementById("one"), "::before").content`);
        const missing =
          playing.status === "playing" &&
          before.includes("counter") &&
          text.includes("ITEMTOKEN") &&
          text.includes("NEXTOKEN") &&
          !/1[\s.].*ITEMTOKEN/.test(text) &&
          !/2[\s.].*NEXTOKEN/.test(text);
        const path = save(`bug-counter-number-${repeat}.json`, { before, status: playing.status, text, missing });
        if (missing) await screenshot("bug-counter-number.png");
        return {
          ok: missing,
          detail: missing ? "spoke the steps with the painted 1. and 2. left out" : `before ${before} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "custom-marker-replaced",
      bug: "A custom list marker is spoken as a number the page does not show",
      async run(repeat) {
        const { playing, text } = await readPage("custom-marker.html", repeat);
        const marker = await evaluate(`getComputedStyle(document.getElementById("one"), "::marker").content`);
        const replaced =
          playing.status === "playing" &&
          marker.includes("STEP") &&
          /1[\s.].*ITEMTOKEN/.test(text) &&
          !text.includes("STEP");
        const path = save(`bug-custom-marker-${repeat}.json`, { marker, status: playing.status, text, replaced });
        if (replaced) await screenshot("bug-custom-marker.png");
        return {
          ok: replaced,
          detail: replaced ? `spoke a 1. while the marker was ${marker}` : `marker ${marker} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "vertical-columns-reversed",
      bug: "Vertical columns are read from the left",
      async run(repeat) {
        const { playing, text } = await readPage("vertical-columns.html", repeat);
        const cols = await evaluate(`(() => {
          const box = (id) => Math.round(document.getElementById(id).getBoundingClientRect().left);
          return { first: box("first"), second: box("second"), mode: getComputedStyle(document.getElementById("cols")).writingMode };
        })()`);
        const reversed =
          playing.status === "playing" &&
          cols.mode === "vertical-rl" &&
          cols.first > cols.second + 20 &&
          text.indexOf("SECONDTOKEN") !== -1 &&
          text.indexOf("SECONDTOKEN") < text.indexOf("FIRSTTOKEN");
        const path = save(`bug-vertical-columns-${repeat}.json`, { cols, status: playing.status, text, reversed });
        if (reversed) await screenshot("bug-vertical-columns.png");
        return {
          ok: reversed,
          detail: reversed
            ? `read the left column (x=${cols.second}) before the right column (x=${cols.first})`
            : `cols ${JSON.stringify(cols)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "broken-alt-unread",
      bug: "A broken image's alt text is on screen and never read",
      async run(repeat) {
        const { playing, text } = await readPage("broken-alt.html", repeat);
        const pic = await evaluate(`(() => {
          const img = document.getElementById("pic");
          const rect = img.getBoundingClientRect();
          return { alt: img.alt, width: Math.round(rect.width), height: Math.round(rect.height), natural: img.naturalWidth };
        })()`);
        const unread =
          playing.status === "playing" &&
          pic.natural === 0 &&
          pic.width > 80 &&
          pic.height > 16 &&
          pic.alt.includes("WHEELTOKEN") &&
          text.includes("ledger names") &&
          !text.includes("WHEELTOKEN");
        const path = save(`bug-broken-alt-${repeat}.json`, { pic, status: playing.status, text, unread });
        if (unread) await screenshot("bug-broken-alt.png");
        return {
          ok: unread,
          detail: unread ? `skipped the visible alt in a ${pic.width}×${pic.height} broken image` : `pic ${JSON.stringify(pic)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "object-fallback-unread",
      bug: "Fallback text inside a failed object is on screen and never read",
      async run(repeat) {
        const { playing, text } = await readPage("object-fallback.html", repeat);
        const obj = await evaluate(`(() => {
          const el = document.getElementById("obj");
          const range = document.createRange();
          range.selectNodeContents(el);
          const rects = [...range.getClientRects()];
          return {
            width: Math.round(rects.reduce((max, rect) => Math.max(max, rect.width), 0)),
            text: (el.textContent || "").slice(0, 80),
          };
        })()`);
        const unread =
          playing.status === "playing" &&
          obj.width > 80 &&
          obj.text.includes("FALLBACKTOKEN") &&
          text.includes("SEENTOKEN") &&
          !text.includes("FALLBACKTOKEN");
        const path = save(`bug-object-fallback-${repeat}.json`, { obj, status: playing.status, text, unread });
        if (unread) await screenshot("bug-object-fallback.png");
        return {
          ok: unread,
          detail: unread ? `skipped the ${obj.width}px fallback` : `obj ${JSON.stringify(obj)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "svg-html-unread",
      bug: "HTML words inside an SVG drawing are never read",
      async run(repeat) {
        const { playing, text } = await readPage("svg-html.html", repeat);
        const fo = await evaluate(`(() => {
          const el = document.getElementById("fo");
          const rect = el.getBoundingClientRect();
          return { width: Math.round(rect.width), height: Math.round(rect.height), text: el.textContent };
        })()`);
        const unread =
          playing.status === "playing" &&
          fo.width > 80 &&
          fo.height > 8 &&
          text.includes("SEENTOKEN") &&
          !text.includes("SVGHTMLTOKEN");
        const path = save(`bug-svg-html-${repeat}.json`, { fo, status: playing.status, text, unread });
        if (unread) await screenshot("bug-svg-html.png");
        return {
          ok: unread,
          detail: unread ? `skipped the ${fo.width}×${fo.height} html inside the drawing` : `fo ${JSON.stringify(fo)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "arabic-indic-unnumbered",
      bug: "A list numbered outside the Latin styles is spoken without its numbers",
      async run(repeat) {
        const { playing, text } = await readPage("arabic-indic.html", repeat);
        const style = await evaluate(`getComputedStyle(document.getElementById("ol")).listStyleType`);
        const bare =
          playing.status === "playing" &&
          style === "arabic-indic" &&
          text.includes("ITEMTOKEN") &&
          !/[\u0660-\u0669]/.test(text) &&
          !/1[\s.].*ITEMTOKEN/.test(text);
        const path = save(`bug-arabic-indic-${repeat}.json`, { style, status: playing.status, text, bare });
        if (bare) await screenshot("bug-arabic-indic.png");
        return {
          ok: bare,
          detail: bare ? "spoke the items with the Arabic-Indic numerals left out" : `style ${style} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "empty-label-glued",
      bug: "A label on an empty line is glued to the next word",
      async run(repeat) {
        const { playing, text } = await readPage("empty-label.html", repeat);
        const label = await evaluate(`getComputedStyle(document.getElementById("kicker"), "::before").content`);
        const glued =
          playing.status === "playing" &&
          label.includes("KICKERTOKEN") &&
          text.includes("KICKERTOKENSTORYTOKEN");
        const path = save(`bug-empty-label-${repeat}.json`, { label, status: playing.status, text, glued });
        if (glued) await screenshot("bug-empty-label.png");
        return {
          ok: glued,
          detail: glued ? "spoke KICKERTOKENSTORYTOKEN as one word" : `label ${label} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "shadow-selection-honored",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`shadow-selection.html?seed=20261206&r=${repeat}`);
        const picked = await evaluate(`(() => {
          const root = document.getElementById("host").shadowRoot;
          const node = root.querySelector("#inside").firstChild;
          const range = document.createRange();
          range.selectNodeContents(node);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          return sel.toString();
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const text = await spokenText();
        const honored =
          playing.status === "playing" &&
          picked.includes("SHADOWSEL") &&
          text.includes("SHADOWSEL") &&
          !text.includes("OUTTOKEN");
        const path = save(`shadow-selection-${repeat}.json`, { picked, status: playing.status, text, honored });
        return {
          ok: honored,
          detail: honored
            ? "read only the sentence selected inside the shadow root"
            : `picked ${picked.slice(0, 80)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "quote-marks-unspoken",
      bug: "Quotation marks around a quotation are never spoken",
      async run(repeat) {
        const { playing, text } = await readPage("quote-marks.html", repeat);
        const box = await evaluate(`(() => {
          const q = document.getElementById("q");
          const range = document.createRange();
          range.selectNodeContents(q);
          return {
            before: getComputedStyle(q, "::before").content,
            after: getComputedStyle(q, "::after").content,
            textW: Math.round(range.getBoundingClientRect().width),
            boxW: Math.round(q.getBoundingClientRect().width),
          };
        })()`);
        const bare =
          playing.status === "playing" &&
          box.before === "open-quote" &&
          box.after === "close-quote" &&
          box.boxW > box.textW + 4 &&
          text.includes("QUOTETOKEN") &&
          !/[“”„«»"']/.test(text);
        const path = save(`bug-quote-marks-${repeat}.json`, { box, status: playing.status, text, bare });
        if (bare) await screenshot("bug-quote-marks.png");
        return {
          ok: bare,
          detail: bare ? `spoke the quotation with the marks left out (box ${box.boxW}px, words ${box.textW}px)` : `box ${JSON.stringify(box)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
  ];
}
