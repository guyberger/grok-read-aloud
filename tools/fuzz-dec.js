/**
 * Fuzz pages and scenarios for seed 20261203. Product code is not involved:
 * these only drive the packaged extension. A scenario with `bug` set is an
 * open bug, expected to reproduce on every repeat.
 */
const shell = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.6 Georgia, serif; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const SEEN = "SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel.";

export const decPages = new Map();

decPages.set(
  "float-columns.html",
  shell(
    "Floated columns",
    `<article style="width:640px">
      <p id="right" style="float:right;width:280px;margin:0">RIGHTTOKEN the right column was written first in the source.</p>
      <p id="left" style="float:left;width:280px;margin:0">LEFTTOKEN the left column was written second and sits on the left.</p>
      <div style="clear:both"></div>
    </article>`,
  ),
);

decPages.set(
  "shifted-blocks.html",
  shell(
    "Shifted blocks",
    `<article>
      <div style="position:relative;height:150px">
        <p id="rel-low" style="position:relative;top:80px;margin:0">RELLOW written first drawn lower on the page.</p>
        <p id="rel-high" style="position:relative;top:-72px;margin:0">RELHIGH written second drawn higher on the page.</p>
      </div>
      <div style="position:relative;height:150px;margin-top:24px">
        <p id="xf-low" style="transform:translateY(72px);margin:0">XFLOW written first drawn lower on the page.</p>
        <p id="xf-high" style="transform:translateY(-72px);margin:0">XFHIGH written second drawn higher on the page.</p>
      </div>
    </article>`,
  ),
);

decPages.set(
  "block-lines.html",
  shell(
    "Block lines",
    `<article><p><span id="alpha" style="display:block">ALPHA the sluice was shut before dawn and the brake held.</span><span id="beta" style="display:block">BETA the brake was checked at noon and the peg was tight.</span></p></article>`,
  ),
);

decPages.set(
  "zero-size.html",
  shell(
    "Zero size",
    `<article><p id="gone" style="font-size:0">ZEROSIZE the sluice was shut before the pond filled.</p><p>${SEEN}</p></article>`,
  ),
);

decPages.set(
  "scale-prop.html",
  shell(
    "Scale property",
    `<article><p id="flat" style="scale:0 1;transform-origin:left center">SCALEX the sluice was shut before the pond filled.</p><p>${SEEN}</p></article>`,
  ),
);

decPages.set(
  "filter-fade.html",
  shell(
    "Filter fade",
    `<article>
      <p id="self" style="filter:opacity(0)">FILTERHIDDEN the sluice was shut before the pond filled.</p>
      <div id="wrap" style="filter:opacity(0)"><p>PARENTFILTER the parent filter hides this line about the wheel.</p></div>
      <p>${SEEN}</p>
    </article>`,
  ),
);

decPages.set(
  "ellipse-clip.html",
  shell(
    "Ellipse clip",
    `<article><p id="clip" style="clip-path:ellipse(0px 0px)">ELLIPSEZERO the sluice was shut before the pond filled.</p><p>${SEEN}</p></article>`,
  ),
);

decPages.set(
  "modern-color.html",
  shell(
    "Modern color",
    `<article>
      <p id="ok" style="color:oklch(0 0 0 / 0)">OKLCHCLEAR the sluice was shut before the pond filled.</p>
      <p id="mix" style="color:color-mix(in srgb, black 0%, transparent)">COLORMIX the brake was checked before the tide.</p>
      <p>${SEEN}</p>
    </article>`,
  ),
);

decPages.set(
  "clear-fill.html",
  shell(
    "Clear fill",
    `<article><p id="fill" style="color:#111;-webkit-text-fill-color:transparent">INVISIBLEFILL the sluice was shut before the pond filled.</p><p>${SEEN}</p></article>`,
  ),
);

decPages.set(
  "masked-text.html",
  shell(
    "Masked text",
    `<article><p id="mask" style="mask-image:linear-gradient(transparent,transparent);-webkit-mask-image:linear-gradient(transparent,transparent)">MASKED the sluice was shut before the pond filled.</p><p>${SEEN}</p></article>`,
  ),
);

decPages.set(
  "search-box.html",
  shell(
    "Search box",
    `<article>
      <search><p>SEARCHHINT look through the sluice records before the spring tide fills the pond.</p></search>
      <div role="search"><p>ROLEHINT this landmark stays out of the read beside the story.</p></div>
      <p>STORYTOKEN the mill pond fills through the sluice and the keeper writes the hour.</p>
      <p>The wheel turns twice a day and every joint is pegged with elm.</p>
    </article>`,
  ),
);

decPages.set(
  "linked-exponent.html",
  shell(
    "Linked exponent",
    `<article><p>The mass is mc<sup id="exp"><a href="https://example.com/mass">2</a></sup> and the keeper still writes the ledger before the tide turns the wheel.</p><p>The second paragraph keeps the wheel wet through the season.</p></article>`,
  ),
);

decPages.set(
  "button-label.html",
  shell(
    "Button label",
    `<article><p>Press <button type="button" id="go">BUTTONLABEL</button> when the pond fills through the sluice and the keeper is ready.</p><p>The second paragraph keeps the wheel wet through the season and the elm peg.</p></article>`,
  ),
);

decPages.set(
  "field-value.html",
  shell(
    "Field value",
    `<article><p>The keeper wrote <input id="note" value="INPUTVALUE elm"> in the ledger before the tide turned and the wheel started.</p><p>The second paragraph keeps the wheel wet through the season.</p></article>`,
  ),
);

decPages.set(
  "pre-spaces.html",
  shell(
    "Pre spaces",
    `<article><p id="poem" style="white-space:pre-wrap">GAPSTART then  two spaces then GAPEND.</p><p>${SEEN}</p></article>`,
  ),
);

export function decScenarios(ctx) {
  const { SEED, applySettings, navigate, control, until, sleep, requests, save, screenshot, evaluate } = ctx;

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

  async function play(page, needle) {
    await applySettings({ chunkChars: 4000, autoScroll: false, clickToJump: true, rate: 1 });
    await navigate(`${page}?seed=${SEED}`);
    await control("start", { scope: "page", from: "start" });
    const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
    const text = await readUntil(needle);
    return { playing, text };
  }

  function hidden(name, bug, page, token, prove, also = []) {
    return {
      name,
      bug,
      async run(repeat) {
        const { playing, text } = await play(page, "SEENTOKEN");
        const proof = await evaluate(prove);
        const leaked = [token, ...also].every((item) => text.includes(item));
        const heard = text.includes("SEENTOKEN");
        const reproduced = playing.status === "playing" && heard && leaked && proof.bad === true;
        const path = save(`${name}-${repeat}.json`, {
          seed: SEED,
          proof,
          status: playing.status,
          error: playing.error,
          spoken: text.slice(0, 400),
        });
        if (reproduced && repeat === 1) await screenshot(`${name}.png`);
        return {
          ok: reproduced,
          detail: reproduced
            ? `${token} was spoken though ${proof.why}`
            : `status ${playing.status} leaked ${leaked} proof ${JSON.stringify(proof)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    };
  }

  return [
    {
      name: "float-source-order",
      bug: "Floated columns are read in source order, not the order on the page",
      async run(repeat) {
        const { playing, text } = await play("float-columns.html", "LEFTTOKEN");
        const boxes = await evaluate(`
          (() => {
            const box = (id) => {
              const rect = document.getElementById(id).getBoundingClientRect();
              return { top: Math.round(rect.top), left: Math.round(rect.left), width: Math.round(rect.width) };
            };
            return { left: box("left"), right: box("right") };
          })()
        `);
        const visual = boxes.left.left < boxes.right.left && Math.abs(boxes.left.top - boxes.right.top) < 8;
        const rightFirst = text.indexOf("RIGHTTOKEN") >= 0 && text.indexOf("RIGHTTOKEN") < text.indexOf("LEFTTOKEN");
        const reproduced = playing.status === "playing" && visual && rightFirst;
        const path = save(`float-source-order-${repeat}.json`, {
          seed: SEED,
          boxes,
          status: playing.status,
          spoken: text.slice(0, 300),
        });
        if (reproduced) await screenshot(`float-source-order-${repeat}.png`);
        return {
          ok: reproduced,
          detail: reproduced
            ? `left edge ${boxes.left.left} was spoken after the right edge ${boxes.right.left}`
            : `status ${playing.status} visual ${visual} boxes ${JSON.stringify(boxes)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "shifted-source-order",
      bug: "Blocks shifted on the page are read in source order",
      async run(repeat) {
        const { playing, text } = await play("shifted-blocks.html", "RELHIGH");
        const boxes = await evaluate(`
          (() => {
            const box = (id) => {
              const rect = document.getElementById(id).getBoundingClientRect();
              return { top: Math.round(rect.top) };
            };
            return { relLow: box("rel-low"), relHigh: box("rel-high"), xfLow: box("xf-low"), xfHigh: box("xf-high") };
          })()
        `);
        const visual = boxes.relHigh.top < boxes.relLow.top && boxes.xfHigh.top < boxes.xfLow.top;
        const source =
          text.indexOf("RELLOW") >= 0 &&
          text.indexOf("RELLOW") < text.indexOf("RELHIGH") &&
          text.indexOf("XFLOW") < text.indexOf("XFHIGH");
        const reproduced = playing.status === "playing" && visual && source;
        const path = save(`shifted-source-order-${repeat}.json`, {
          seed: SEED,
          boxes,
          status: playing.status,
          spoken: text.slice(0, 360),
        });
        if (reproduced && repeat === 1) await screenshot("shifted-source-order.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? `higher lines at ${boxes.relHigh.top}px and ${boxes.xfHigh.top}px were spoken second`
            : `status ${playing.status} visual ${visual} boxes ${JSON.stringify(boxes)}`,
          evidence: path,
        };
      },
    },
    {
      name: "block-lines-fused",
      bug: "Two block lines are spoken as one word",
      async run(repeat) {
        const { playing, text } = await play("block-lines.html", "ALPHA");
        const lines = await evaluate(`
          (() => {
            const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
            return { alpha: top("alpha"), beta: top("beta") };
          })()
        `);
        const split = lines.beta > lines.alpha + 8;
        const fused = text.includes("held.BETA");
        const reproduced = playing.status === "playing" && split && fused;
        const path = save(`block-lines-fused-${repeat}.json`, {
          seed: SEED,
          lines,
          status: playing.status,
          spoken: text.slice(0, 300),
        });
        if (reproduced) await screenshot(`block-lines-fused-${repeat}.png`);
        return {
          ok: reproduced,
          detail: reproduced
            ? `lines at ${lines.alpha}px and ${lines.beta}px were spoken as held.BETA`
            : `status ${playing.status} split ${split} fused ${fused} spoken ${text.slice(0, 160)}`,
          evidence: path,
        };
      },
    },
    hidden(
      "zero-size-read",
      "Text set to no size is still read aloud",
      "zero-size.html",
      "ZEROSIZE",
      `(() => {
        const el = document.getElementById("gone");
        const range = document.createRange();
        range.selectNodeContents(el);
        const glyph = range.getClientRects()[0];
        const bad = getComputedStyle(el).fontSize === "0px" && glyph && glyph.width === 0 && glyph.height === 0;
        return { bad, why: "the glyphs are " + Math.round(glyph?.width || 0) + " by " + Math.round(glyph?.height || 0) };
      })()`,
    ),
    hidden(
      "scale-prop-read",
      "Text flattened with the scale property is still read aloud",
      "scale-prop.html",
      "SCALEX",
      `(() => {
        const el = document.getElementById("flat");
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const bad = style.scale === "0 1" && style.transform === "none" && rect.width < 1 && rect.height > 8;
        return { bad, why: "scale " + style.scale + " leaves a " + Math.round(rect.width) + " by " + Math.round(rect.height) + " box" };
      })()`,
    ),
    hidden(
      "filter-fade-read",
      "A filter that fades the text out is still read aloud",
      "filter-fade.html",
      "FILTERHIDDEN",
      `(() => {
        const self = getComputedStyle(document.getElementById("self")).filter;
        const parent = getComputedStyle(document.getElementById("wrap")).filter;
        const bad = self === "opacity(0)" && parent === "opacity(0)";
        return { bad, why: "filter is " + self + " on the line and " + parent + " on its parent" };
      })()`,
      ["PARENTFILTER"],
    ),
    hidden(
      "ellipse-clip-read",
      "An ellipse clip that leaves no ink is still read aloud",
      "ellipse-clip.html",
      "ELLIPSEZERO",
      `(() => {
        const clip = getComputedStyle(document.getElementById("clip")).clipPath;
        return { bad: clip === "ellipse(0px 0px)", why: "clip-path is " + clip };
      })()`,
    ),
    hidden(
      "modern-color-read",
      "A transparent modern color is still read aloud",
      "modern-color.html",
      "OKLCHCLEAR",
      `(() => {
        const ok = getComputedStyle(document.getElementById("ok")).color;
        const mix = getComputedStyle(document.getElementById("mix")).color;
        const bad = ok.includes("/ 0") && mix.includes("/ 0");
        return { bad, why: "computed colors are " + ok + " and " + mix };
      })()`,
      ["COLORMIX"],
    ),
    hidden(
      "clear-fill-read",
      "Text with a transparent fill is still read aloud",
      "clear-fill.html",
      "INVISIBLEFILL",
      `(() => {
        const style = getComputedStyle(document.getElementById("fill"));
        const bad = style.color === "rgb(17, 17, 17)" && style.webkitTextFillColor === "rgba(0, 0, 0, 0)";
        return { bad, why: "fill is " + style.webkitTextFillColor + " over " + style.color };
      })()`,
    ),
    hidden(
      "masked-text-read",
      "Text hidden by a mask is still read aloud",
      "masked-text.html",
      "MASKED",
      `(() => {
        const mask = getComputedStyle(document.getElementById("mask")).webkitMaskImage || getComputedStyle(document.getElementById("mask")).maskImage;
        const bad = mask.includes("rgba(0, 0, 0, 0)") && !mask.includes("rgba(0, 0, 0, 1)");
        return { bad, why: "mask is " + mask };
      })()`,
    ),
    {
      name: "search-element-read",
      bug: "A search box inside the story is read aloud",
      async run(repeat) {
        const { playing, text } = await play("search-box.html", "STORYTOKEN");
        const reproduced =
          playing.status === "playing" &&
          text.includes("SEARCHHINT") &&
          text.includes("STORYTOKEN") &&
          !text.includes("ROLEHINT");
        const path = save(`search-element-read-${repeat}.json`, {
          seed: SEED,
          status: playing.status,
          spoken: text.slice(0, 400),
        });
        if (reproduced && repeat === 1) await screenshot("search-element-read.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? "the search element was spoken and the search role beside it was not"
            : `status ${playing.status} spoken ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "linked-exponent-dropped",
      bug: "A linked exponent is dropped from the sentence",
      async run(repeat) {
        const { playing, text } = await play("linked-exponent.html", "keeper");
        const link = await evaluate(`document.querySelector("#exp a").textContent`);
        const reproduced = playing.status === "playing" && link === "2" && /mc and the keeper/.test(text) && !text.includes("mc2");
        const path = save(`linked-exponent-dropped-${repeat}.json`, {
          seed: SEED,
          link,
          status: playing.status,
          spoken: text.slice(0, 300),
        });
        if (reproduced && repeat === 1) await screenshot("linked-exponent-dropped.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? `the visible exponent "${link}" was left out of "${text.slice(text.indexOf("mc"), text.indexOf("mc") + 24)}"`
            : `status ${playing.status} link ${link} spoken ${text.slice(0, 160)}`,
          evidence: path,
        };
      },
    },
    {
      name: "button-label-dropped",
      bug: "A button label in the sentence is never spoken",
      async run(repeat) {
        const { playing, text } = await play("button-label.html", "Press");
        const box = await evaluate(`
          (() => {
            const rect = document.getElementById("go").getBoundingClientRect();
            return { width: Math.round(rect.width), height: Math.round(rect.height), text: document.getElementById("go").textContent };
          })()
        `);
        const reproduced =
          playing.status === "playing" &&
          box.text === "BUTTONLABEL" &&
          box.width > 40 &&
          box.height > 10 &&
          text.includes("Press when") &&
          !text.includes("BUTTONLABEL");
        const path = save(`button-label-dropped-${repeat}.json`, {
          seed: SEED,
          box,
          status: playing.status,
          spoken: text.slice(0, 300),
        });
        if (reproduced && repeat === 1) await screenshot("button-label-dropped.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? `the ${box.width} by ${box.height} button was skipped in "${text.slice(0, 48)}"`
            : `status ${playing.status} box ${JSON.stringify(box)} spoken ${text.slice(0, 140)}`,
          evidence: path,
        };
      },
    },
    {
      name: "field-value-dropped",
      bug: "A field's visible value is left out of the sentence",
      async run(repeat) {
        const { playing, text } = await play("field-value.html", "ledger");
        const value = await evaluate(`document.getElementById("note").value`);
        const reproduced =
          playing.status === "playing" &&
          value === "INPUTVALUE elm" &&
          text.includes("wrote in the ledger") &&
          !text.includes("INPUTVALUE");
        const path = save(`field-value-dropped-${repeat}.json`, {
          seed: SEED,
          value,
          status: playing.status,
          spoken: text.slice(0, 300),
        });
        if (reproduced && repeat === 1) await screenshot("field-value-dropped.png");
        return {
          ok: reproduced,
          detail: reproduced
            ? `the field showed "${value}" and the sentence was "${text.slice(text.indexOf("wrote"), text.indexOf("wrote") + 28)}"`
            : `status ${playing.status} value ${value} spoken ${text.slice(0, 160)}`,
          evidence: path,
        };
      },
    },
    {
      name: "pre-spaces-collapsed",
      bug: "Repeated spaces in preformatted text are spoken as one",
      async run(repeat) {
        const { playing, text } = await play("pre-spaces.html", "GAPSTART");
        const whiteSpace = await evaluate(`getComputedStyle(document.getElementById("poem")).whiteSpace`);
        const source = await evaluate(`document.getElementById("poem").textContent`);
        const reproduced =
          playing.status === "playing" &&
          whiteSpace === "pre-wrap" &&
          source.includes("then  two") &&
          text.includes("then two") &&
          !text.includes("then  two");
        const path = save(`pre-spaces-collapsed-${repeat}.json`, {
          seed: SEED,
          whiteSpace,
          source,
          status: playing.status,
          spoken: text.slice(0, 200),
        });
        return {
          ok: reproduced,
          detail: reproduced
            ? `pre-wrap source kept two spaces and the read collapsed them`
            : `status ${playing.status} space ${whiteSpace} spoken ${text.slice(0, 80)}`,
          evidence: path,
        };
      },
    },
  ];
}
