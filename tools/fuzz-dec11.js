/**
 * Settings, popup, network, selection, and page-shape scenarios for seed
 * 20261211. Product code is not involved: these only drive the packaged
 * extension. A scenario with `bug` set is an open bug, expected to reproduce
 * on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 48px; }
    p { margin: 0 0 12px; }
    td, th { border: 1px solid #ccc; padding: 6px 10px; }
    iframe { display: block; width: 640px; margin: 12px auto; border: 0; background: #fafafa; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

export const dec11Pages = new Map();

dec11Pages.set(
  "dec11-cvis.html",
  shell(
    "Far sections",
    `<article>
      <p id="near">NEARTOKEN the opening line stays on screen and names the mill.</p>
      <div style="height:12000px"></div>
      <p id="plain">PLAINTOKEN this far line is ordinary and must be read with the opening.</p>
      <section id="auto" style="content-visibility:auto">
        <p id="auto-p">AUTOTOKEN this far line is held off screen and must still be read.</p>
      </section>
      <section id="sized" style="content-visibility:auto; contain-intrinsic-size: auto 300px">
        <p id="sized-p">SIZEDTOKEN this sized far line must still be read with the others.</p>
      </section>
      <p id="hidden" style="content-visibility:hidden">HIDDENTOKEN this hidden line must stay silent.</p>
    </article>`,
  ),
);

dec11Pages.set(
  "dec11-rewrite.html",
  shell(
    "Rewrite",
    `<article><p id="live">The mill wheel turns while the keeper watches the pond fill through the sluice.</p>
     <p id="next">The second sentence stays put and talks about the brake and the elm peg.</p></article>`,
  ),
);

dec11Pages.set(
  "dec11-langs.html",
  shell(
    "Languages",
    `<article>${Array.from({ length: 8 }, (_, index) => {
      const token = `L${index}TOKEN`;
      return `<p id="p${index}">${token} The keeper checks the sluice and the brake before the pond fills on pass ${index} today.</p>`;
    }).join("")}</article>`,
  ),
);

dec11Pages.set(
  "dec11-srcdoc.html",
  shell(
    "Srcdoc",
    `<article>
      <p id="out">OUTTOKEN the caption sits outside the frame.</p>
      <iframe id="frame" style="height:180px" srcdoc="<!DOCTYPE html><html><body><article><p id=&quot;inner&quot;>SRCDOCTOKEN the note inside the srcdoc frame belongs in the read.</p></article></body></html>"></iframe>
    </article>`,
  ),
);

dec11Pages.set(
  "dec11-pick.html",
  shell(
    "Pick one",
    `<article>
      <p id="a">SELATOKEN the first paragraph is not the selection.</p>
      <p id="b">SELBTOKEN the second paragraph is the selection and the only one that should be spoken.</p>
    </article>
    <p><textarea id="field">FIELDTOKEN the field value is selected on its own.</textarea></p>`,
  ),
);

dec11Pages.set(
  "dec11-code.html",
  shell(
    "Code and a table",
    `<article>
      <p>The setting that matters is INLINETOKEN, which belongs in the sentence.</p>
      <pre><code>BLOCKTOKEN function kept(){ return 1; }</code></pre>
      <table>
        <caption>CAPTOKEN the caption sits above the grid.</caption>
        <tr><th rowspan="2">SPANTOKEN the gudgeon</th><td>CELLATOKEN draw it true</td></tr>
        <tr><td>LATECELL the second row comes after the span.</td></tr>
      </table>
    </article>`,
  ),
);

dec11Pages.set(
  "dec11-mix.html",
  shell(
    "Mixed scripts",
    `<article>
      <p id="mix">تعمل الطاحونة MIXEN on the tide 🚀 twice a day, and 汉字 CJKWORD sit in the same sentence as the Arabic.</p>
      <p id="two">The second line is only English and names the brake, the peg, and the ledger.</p>
    </article>`,
  ),
);

dec11Pages.set(
  "dec11-editor.html",
  shell(
    "Editor",
    `<article id="story" contenteditable="true">
      <p id="one">EDITONE the first editable sentence starts the read.</p>
      <p id="two">EDITTWO the second editable sentence is where a click should land.</p>
    </article>`,
  ),
);

dec11Pages.set(
  "dec11-spa.html",
  shell(
    "Client route",
    `<article id="story"><h1>First route</h1>
     <p id="live">ROUTETOKEN the first route describes the sluice, the pond, and the wheel.</p>
     <p>Readers who stay here hear about pegs and the ledger in the office.</p></article>`,
  ),
);

dec11Pages.set(
  "dec11-empty.html",
  `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Empty</title></head><body><nav>Home</nav><main></main></body></html>`,
);

const DOC_URL = "https://docs.google.com/document/d/1mockTideMillDocumentForEndToEndChecks/edit";

export function dec11Scenarios(ctx) {
  const {
    SEED,
    KEY,
    applySettings,
    navigate,
    control,
    probe,
    until,
    sleep,
    setTiming,
    setFault,
    requests,
    save,
    screenshot,
    mockRequest,
    evaluate,
    article,
    ui,
  } = ctx;

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function play(name, settings = {}, repeat = 1) {
    await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en", ...settings });
    await navigate(`${name}?seed=${SEED}&r=${repeat}`);
    await control("start", { scope: "page", from: "start" });
    return until((sample) => sample.status === "playing" || sample.status === "error", 12000);
  }

  async function pointOf(selector) {
    return evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!node) return null;
      node.scrollIntoView({ block: "center" });
      const rect = node.getClientRects()[0];
      if (!rect) return null;
      return { x: Math.round(rect.left + Math.min(24, rect.width / 3)), y: Math.round(rect.top + Math.min(10, rect.height / 2)) };
    })()`);
  }

  async function click(selector) {
    const point = await pointOf(selector);
    if (!point) return null;
    await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
    await sleep(80);
    await article.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
    await article.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
    return point;
  }

  async function cursorAt(selector) {
    const point = await pointOf(selector);
    if (!point) return { cursor: "", marked: 0 };
    await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
    await sleep(160);
    const cue = await evaluate(`(() => {
      const node = document.elementFromPoint(${point.x}, ${point.y});
      return {
        cursor: node ? getComputedStyle(node).cursor : "",
        marked: document.querySelectorAll("[data-read-aloud-jump]").length,
      };
    })()`);
    return { ...cue, ...point };
  }

  function pitchOk(sample, rate) {
    return (
      sample.playback?.pitchPreserving === true &&
      (sample.rates || []).every((value) => value === 1) &&
      (rate == null || Math.abs((sample.playback?.stretchedRate ?? 0) - rate) < 0.08)
    );
  }

  return [
    {
      name: "dec11-cvis-far",
      async run() {
        await applySettings({ chunkChars: 8000, rate: 1, autoScroll: false });
        await navigate(`dec11-cvis.html?seed=${SEED}`);
        const seen = await evaluate(`(() => {
          const box = (id) => {
            const node = document.getElementById(id);
            const rect = node?.getBoundingClientRect?.() || { height: 0, width: 0, top: 0 };
            return { h: Math.round(rect.height), w: Math.round(rect.width), top: Math.round(rect.top) };
          };
          const text = globalThis.__readAloud.extract.extract("page")?.text || "";
          return {
            plain: box("plain"),
            auto: box("auto"),
            autoP: box("auto-p"),
            sized: box("sized"),
            sizedP: box("sized-p"),
            hidden: box("hidden"),
            text,
          };
        })()`);
        const text = seen.text || "";
        const problems = [];
        if (!text.includes("NEARTOKEN")) problems.push("missed the on-screen line");
        if (!text.includes("PLAINTOKEN")) problems.push("missed an ordinary far line");
        if (!text.includes("AUTOTOKEN")) problems.push(`missed content-visibility:auto (p ${seen.autoP.h}px, section ${seen.auto.h}px)`);
        if (!text.includes("SIZEDTOKEN")) problems.push(`missed sized content-visibility (p ${seen.sizedP.h}px, section ${seen.sized.h}px)`);
        if (text.includes("HIDDENTOKEN")) problems.push("read content-visibility:hidden");
        const path = save("dec11-cvis-far.json", {
          seed: SEED,
          boxes: { plain: seen.plain, auto: seen.auto, autoP: seen.autoP, sized: seen.sized, sizedP: seen.sizedP, hidden: seen.hidden },
          has: {
            near: text.includes("NEARTOKEN"),
            plain: text.includes("PLAINTOKEN"),
            auto: text.includes("AUTOTOKEN"),
            sized: text.includes("SIZEDTOKEN"),
            hidden: text.includes("HIDDENTOKEN"),
          },
        });
        if (problems.length) await screenshot("dec11-cvis-far.png").catch(() => {});
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.join("; ") : "far content-visibility text was read and the hidden line was not",
          evidence: path,
        };
      },
    },
    {
      name: "dec11-rewrite-highlight",
      bug: "Rewriting a sentence in place highlights slices of the new text while the old audio plays",
      async run(repeat) {
        const playing = await play("dec11-rewrite.html", {}, repeat);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        await evaluate(`(() => {
          const node = document.getElementById("live").firstChild;
          node.data = "REWRITETOKEN zzqvx replaced every glyph in this sentence while the old audio kept going.";
        })()`);
        const words = [];
        for (let i = 0; i < 8; i += 1) {
          const sample = await probe();
          if (sample.word && words.at(-1) !== sample.word) words.push(sample.word);
          await sleep(150);
        }
        const after = await probe();
        const text = await spoken();
        const visible = await evaluate(`document.getElementById("live").textContent`);
        const audios = await evaluate(`(globalThis.__audios || []).filter((audio) => !audio.paused && !audio.ended).length`);
        const mismatch = words.filter((word) => word.length > 3 && !text.includes(word) && visible.includes(word));
        const path = save(`dec11-rewrite-highlight-${repeat}.json`, {
          seed: SEED,
          repeat,
          before: playing.word,
          words,
          status: after.status,
          audios,
          mismatch,
          spoken: text.slice(0, 240),
          visible,
        });
        const reproduced = after.status === "playing" && audios === 1 && mismatch.length > 0;
        if (reproduced) await screenshot(`dec11-rewrite-highlight-${repeat}.png`).catch(() => {});
        return {
          ok: reproduced,
          detail: reproduced
            ? `still playing the old sentence while the highlight showed ${mismatch.join(" | ")}`
            : `status ${after.status} audios ${audios} mismatch ${mismatch.join(" | ") || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec11-language-jump",
      async run() {
        await setTiming({ charSeconds: 0.04 });
        const playing = await play("dec11-langs.html", { chunkChars: 280, language: "en", rate: 1.5 });
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        await ui.evaluate(`chrome.storage.local.set({ language: "fr" })`);
        await control("settingsChanged");
        const point = await click("#p7");
        let landed = await probe();
        let asked = [];
        const deadline = Date.now() + 10000;
        while (Date.now() < deadline) {
          asked = await requests();
          landed = await probe();
          const lateNow = asked.some(
            (entry) => /L[5-7]TOKEN/.test(entry.text) && entry.language === "fr",
          );
          if (lateNow && landed.status === "playing" && pitchOk(landed, 1.5)) break;
          await sleep(200);
        }
        const late = asked.filter((entry) => /L[5-7]TOKEN/.test(entry.text));
        const path = save("dec11-language-jump.json", {
          seed: SEED,
          point,
          landed: { status: landed.status, word: landed.word, chunk: landed.chunkIndex, error: landed.error, pitch: landed.playback },
          languages: asked.map((entry) => entry.language),
          late: late.map((entry) => ({ language: entry.language, head: entry.head })),
          speeds: asked.map((entry) => entry.speed),
        });
        const french = late.some((entry) => entry.language === "fr");
        const pitch = pitchOk(landed, 1.5);
        const ok = landed.status === "playing" && french && pitch && asked.every((entry) => entry.speed == null || entry.speed === 1);
        if (!ok) await screenshot("dec11-language-jump.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `the later part was asked in fr (${late.map((entry) => entry.language).join(",")})`
            : `status ${landed.status} word ${landed.word || "none"} langs ${asked.map((entry) => entry.language).join(",") || "none"} pitch ${landed.playback?.pitchPreserving}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec11-srcdoc-and-selection",
      async run() {
        const framed = await play("dec11-srcdoc.html", { chunkChars: 4000 });
        const frameText = await spoken();
        const frameOk = framed.status === "playing" && frameText.includes("SRCDOCTOKEN") && frameText.includes("OUTTOKEN");
        await control("stop");
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec11-pick.html?seed=${SEED}&sel=1`);
        await evaluate(`(() => {
          const range = document.createRange();
          range.selectNodeContents(document.getElementById("b"));
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const selected = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const selectedText = (await requests()).map((entry) => entry.text).join("\n");
        await control("stop");
        await evaluate(`(() => {
          const field = document.getElementById("field");
          field.focus();
          field.setSelectionRange(0, field.value.length);
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const field = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const fieldText = (await requests()).map((entry) => entry.text).join("\n");
        const path = save("dec11-srcdoc-selection.json", {
          seed: SEED,
          frame: { status: framed.status, hasInner: frameText.includes("SRCDOCTOKEN"), hasOuter: frameText.includes("OUTTOKEN") },
          selection: { status: selected.status, error: selected.error, text: selectedText.slice(0, 240) },
          field: { status: field.status, error: field.error, hasField: fieldText.includes("FIELDTOKEN"), hasPage: fieldText.includes("SELATOKEN") },
        });
        const selOk = selected.status === "playing" && selectedText.includes("SELBTOKEN") && !selectedText.includes("SELATOKEN");
        const fieldOk = field.status === "playing" && fieldText.includes("FIELDTOKEN") && !fieldText.includes("SELATOKEN");
        const ok = frameOk && selOk && fieldOk;
        if (!ok) await screenshot("dec11-srcdoc-selection.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? "srcdoc was read, and both selections stayed inside what was selected"
            : `frame ${frameOk} selection ${selOk} (${selected.status}) field ${fieldOk} (${field.status} ${field.error || ""})`,
          evidence: path,
        };
      },
    },
    {
      name: "dec11-code-table-mix",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, readCodeBlocks: false });
        await navigate(`dec11-code.html?seed=${SEED}`);
        const off = await evaluate(`globalThis.__readAloud.extract.extract("page", { readCodeBlocks: false })?.text || ""`);
        const on = await evaluate(`globalThis.__readAloud.extract.extract("page", { readCodeBlocks: true })?.text || ""`);
        const order = ["CAPTOKEN", "SPANTOKEN", "CELLATOKEN", "LATECELL"].every((token, index, list) => {
          if (!off.includes(token)) return false;
          if (index === 0) return true;
          return off.indexOf(list[index - 1]) < off.indexOf(token);
        });
        await navigate(`dec11-mix.html?seed=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        const words = [];
        for (let i = 0; i < 8; i += 1) {
          const sample = await probe();
          if (sample.word && words.at(-1) !== sample.word) words.push(sample.word);
          await sleep(160);
        }
        const mixText = await evaluate(`globalThis.__readAloud.extract.extract("page")?.text || ""`);
        const spokenMix = await spoken();
        const wordsFit = words.filter((word) => word.length > 1).every((word) => mixText.includes(word) || spokenMix.includes(word));
        const path = save("dec11-code-table-mix.json", {
          seed: SEED,
          off: { inline: off.includes("INLINETOKEN"), block: off.includes("BLOCKTOKEN"), order, cap: off.indexOf("CAPTOKEN"), span: off.indexOf("SPANTOKEN"), late: off.indexOf("LATECELL") },
          on: { block: on.includes("BLOCKTOKEN") },
          mix: { status: playing.status, words, hasArabic: mixText.includes("الطاحونة"), hasEn: mixText.includes("MIXEN"), hasCjk: mixText.includes("汉字"), wordsFit },
        });
        const codeOk = off.includes("INLINETOKEN") && !off.includes("BLOCKTOKEN") && on.includes("BLOCKTOKEN") && order;
        const mixOk = playing.status === "playing" && words.length >= 2 && wordsFit && mixText.includes("الطاحونة") && mixText.includes("MIXEN") && mixText.includes("汉字");
        const ok = codeOk && mixOk;
        if (!ok) await screenshot("dec11-code-table-mix.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `code setting, table order, and mixed-script highlight (${words.slice(0, 4).join(" | ")})`
            : `code ${codeOk} mix ${mixOk} words ${words.join(" | ") || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec11-cursor-pitch-editor",
      async run() {
        const playing = await play("dec11-editor.html", { rate: 1, clickToJump: true });
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const on = await cursorAt("#one");
        await ui.evaluate(`chrome.storage.local.set({ clickToJump: false })`);
        await control("settingsChanged");
        await sleep(200);
        const off = await cursorAt("#one");
        const before = await probe();
        await click("#two");
        await sleep(400);
        const ignored = await probe();
        await ui.evaluate(`chrome.storage.local.set({ clickToJump: true, rate: 3 })`);
        await control("settingsChanged");
        await control("setRate", { rate: 3 });
        const sped = await until(
          (sample) => sample.status === "playing" && Math.abs((sample.playback?.stretchedRate ?? 0) - 3) < 0.08,
          8000,
        );
        const asked = await requests();
        const jumped = await click("#two");
        const landed = await until((sample) => /EDITTWO|second editable|click/.test(sample.word || "") || sample.status === "error", 6000);
        await control("stop");
        await sleep(300);
        const stopped = await probe();
        const playingCount = await evaluate(`(globalThis.__audios || []).filter((audio) => !audio.paused && !audio.ended).length`);
        const path = save("dec11-cursor-pitch-editor.json", {
          seed: SEED,
          on,
          off,
          before: before.word,
          ignored: ignored.word,
          sped: { status: sped.status, playback: sped.playback, rates: sped.rates },
          speeds: asked.map((entry) => entry.speed),
          jumped,
          landed: { status: landed.status, word: landed.word },
          stopped: { status: stopped.status, word: stopped.word, paused: stopped.paused },
          playingCount,
        });
        const cursorOk =
          on.cursor === "pointer" &&
          on.marked > 0 &&
          off.marked === 0 &&
          off.cursor !== "pointer" &&
          !/EDITTWO/.test(ignored.word || "");
        const pitch = sped.status === "playing" && pitchOk(sped, 3) && asked.every((entry) => entry.speed == null || entry.speed === 1);
        const jumpOk = landed.status === "playing" && /EDITTWO|second editable/.test(landed.word || "");
        const stopOk = stopped.status === "idle" && playingCount === 0 && !stopped.word;
        const ok = cursorOk && pitch && jumpOk && stopOk;
        if (!ok) await screenshot("dec11-cursor-pitch-editor.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? "cursor hid when jumping was off, 3× kept the pitch, the click landed, stop went quiet"
            : `cursor ${cursorOk} (${on.cursor}/${off.marked}) pitch ${pitch} jump ${jumpOk} (${landed.word}) stop ${stopOk} (${stopped.status} audios ${playingCount})`,
          evidence: path,
        };
      },
    },
    {
      name: "dec11-spa-and-empty",
      async run() {
        const playing = await play("dec11-spa.html");
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        await evaluate(`location.hash = "#kept"`);
        await sleep(500);
        const hashed = await probe();
        await evaluate(`document.getElementById("story").innerHTML = "<p>NEWROUTETOKEN the replacement route is a different article.</p>"`);
        await sleep(700);
        const replaced = await probe();
        const replacedAudios = await evaluate(`(globalThis.__audios || []).filter((audio) => !audio.paused && !audio.ended).length`);
        await navigate(`dec11-empty.html?seed=${SEED}`);
        const started = await control("start", { scope: "page", from: "start" });
        const empty = await until((sample) => sample.status === "error" || sample.status === "playing", 8000);
        await control("stop");
        await sleep(250);
        const cleared = await probe();
        const path = save("dec11-spa-empty.json", {
          seed: SEED,
          hashed: { status: hashed.status, word: hashed.word },
          replaced: { status: replaced.status, word: replaced.word, audios: replacedAudios },
          empty: { status: empty.status, error: empty.error, start: started?.state?.status || null },
          cleared: { status: cleared.status, error: cleared.error },
        });
        const hashOk = hashed.status === "playing";
        const replaceOk = replaced.status !== "playing" && replacedAudios === 0;
        const emptyOk = empty.status === "error" && !String(empty.error || "").includes("mock-local-key");
        const clearOk = cleared.status === "idle" && !cleared.error;
        const ok = hashOk && replaceOk && emptyOk && clearOk;
        if (!ok) await screenshot("dec11-spa-empty.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? "a hash kept the read, replacing the article stopped it, an empty page errored and stop cleared it"
            : `hash ${hashOk} (${hashed.status}) replace ${replaceOk} (${replaced.status} audios ${replacedAudios}) empty ${emptyOk} clear ${clearOk} (${cleared.status} ${cleared.error || ""})`,
          evidence: path,
        };
      },
    },
    {
      name: "dec11-key-and-chunk-error",
      async run() {
        await applySettings({ apiKey: "", chunkChars: 4000, rate: 1 });
        await navigate(`article.html?seed=${SEED}&nokey=1`);
        await control("start", { scope: "page", from: "start" });
        const missing = await until((sample) => sample.status === "error" || sample.status === "playing", 8000);
        const missingBad = String(missing.error || "").includes(KEY);
        await applySettings({ apiKey: KEY, chunkChars: 320, rate: 1, autoScroll: false });
        await setFault("echo-key", 1);
        await navigate(`dec11-langs.html?seed=${SEED}&echo=1`);
        await control("start", { scope: "page", from: "start" });
        const echoed = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        const echoBad = String(echoed.error || "").includes(KEY);
        await control("stop");
        await setFault("", 0);
        await setTiming({ charSeconds: 0.03 });
        await navigate(`dec11-langs.html?seed=${SEED}&fail=1`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") {
          return { ok: false, detail: `recovery did not start ${playing.status} ${playing.error}` };
        }
        await setFault("http-500", 6);
        const after = await until((sample) => sample.status === "error", 25000);
        const failed = after;
        const audios = await evaluate(`(globalThis.__audios || []).filter((audio) => !audio.paused && !audio.ended).length`);
        const made = (await requests()).length;
        await control("stop");
        const path = save("dec11-key-chunk-error.json", {
          seed: SEED,
          missing: { status: missing.status, error: missing.error, leaked: missingBad },
          echoed: { status: echoed.status, error: echoed.error, leaked: echoBad },
          failed: { status: failed.status, chunk: failed.chunkIndex, error: failed.error },
          after: { status: after.status, audios },
          made,
        });
        const keyOk = missing.status === "error" && !missingBad && echoed.status === "error" && !echoBad;
        const failOk = after.status === "error" && audios === 0 && made < 12 && !String(after.error || "").includes(KEY);
        const ok = keyOk && failOk;
        if (!ok) await screenshot("dec11-key-chunk-error.png").catch(() => {});
        return {
          ok,
          detail: ok
            ? `a missing key and a quoted key stayed hidden, and a later 500 stopped the audio after ${made} requests`
            : `key ${keyOk} (missing ${missing.status} echo ${echoed.status} leak ${missingBad || echoBad}) fail ${failOk} (${after.status} audios ${audios} requests ${made})`,
          evidence: path,
        };
      },
    },
    {
      name: "dec11-docs-fallback",
      async run() {
        await mockRequest("/debug/docs/export?on=0", { method: "POST", body: {} });
        try {
          await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
          await navigate(`${DOC_URL}?seed=${SEED}`);
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
          const text = await spoken();
          const notice = playing.notice || "";
          const path = save("dec11-docs-fallback.json", {
            seed: SEED,
            status: playing.status,
            error: playing.error,
            notice,
            hasEarly: text.includes("Blackwater"),
            hasLate: text.includes("gudgeon"),
            hasMenu: /\b(File|Edit|Share|Tools)\b/.test(text),
            head: text.slice(0, 180),
          });
          const ok =
            playing.status === "playing" &&
            text.includes("Blackwater") &&
            !text.includes("gudgeon") &&
            !/\b(File|Edit|Share|Tools)\b/.test(text) &&
            /screen|canvas|highlight/i.test(notice) &&
            !String(playing.error || notice).includes(KEY);
          if (!ok) await screenshot("dec11-docs-fallback.png").catch(() => {});
          return {
            ok,
            detail: ok
              ? "a refused export read the on-screen part and left the menus out"
              : `status ${playing.status} ${playing.error || ""} notice "${notice}" early ${text.includes("Blackwater")} late ${text.includes("gudgeon")}`,
            evidence: path,
          };
        } finally {
          await mockRequest("/debug/docs/export?on=1", { method: "POST", body: {} }).catch(() => {});
        }
      },
    },
    {
      name: "dec11-popup-random",
      async run() {
        await setTiming({ charSeconds: 0.04 });
        const playing = await play("article.html", { rate: 1.25, chunkChars: 500 });
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const created = await ctx.browser.send("Target.createTarget", {
          url: `chrome-extension://${ctx.extensionId()}/popup/popup.html`,
          background: true,
        });
        const info = await ctx.findTarget((target) => target.id === created.targetId, "popup");
        const popup = await new ctx.Session(info.webSocketDebuggerUrl).open();
        await popup.send("Runtime.enable");
        await ctx.attachConsole(popup, "popup");
        const startedAt = Date.now();
        let view = { state: "", rate: "", label: "" };
        try {
          for (let i = 0; i < 25; i += 1) {
            view = await popup.evaluate(`(() => ({
              state: document.getElementById("status")?.dataset.state || "",
              text: document.getElementById("status")?.textContent || "",
              rate: document.getElementById("rate-value")?.textContent || "",
              label: document.getElementById("toggle-label")?.textContent || "",
              title: document.getElementById("page-title")?.textContent || "",
            }))()`);
            if (view.state && view.state !== "pending") break;
            await sleep(80);
          }
          const paint = Date.now() - startedAt;
          const reader = await probe();
          await ctx.browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
          popup.close();
          const random = ctx.mulberry32(SEED);
          const rates = [0.5, 1, 2, 3];
          let last = reader;
          for (let step = 0; step < 8; step += 1) {
            const roll = random();
            if (roll < 0.2) await control("pause");
            else if (roll < 0.4) await control("resume");
            else if (roll < 0.55) await control("skipSentence", { delta: 1 });
            else if (roll < 0.7) await control("skipSentence", { delta: -1 });
            else if (roll < 0.85) {
              const rate = rates[Math.floor(random() * rates.length)];
              await control("setRate", { rate });
            } else await control("start", { scope: "page", from: "start" });
            await sleep(180);
            last = await probe();
            if (last.status === "error") break;
            if (last.status === "playing" && !pitchOk(last, null)) break;
          }
          await control("stop");
          await sleep(250);
          const stopped = await probe();
          const audios = await evaluate(`(globalThis.__audios || []).filter((audio) => !audio.paused && !audio.ended).length`);
          const path = save("dec11-popup-random.json", {
            seed: SEED,
            paint,
            view,
            reader: { status: reader.status, rate: reader.rate },
            last: { status: last.status, error: last.error, playback: last.playback },
            stopped: { status: stopped.status, audios },
          });
          const popupOk = view.state === "playing" && reader.status === "playing" && paint < 1500;
          const randomOk = last.status !== "error" && (last.status !== "playing" || pitchOk(last, null));
          const stopOk = stopped.status === "idle" && audios === 0;
          const ok = popupOk && randomOk && stopOk;
          if (!ok) await screenshot("dec11-popup-random.png").catch(() => {});
          return {
            ok,
            detail: ok
              ? `popup showed playing in ${paint}ms, random actions stayed in pitch, stop went quiet`
              : `popup ${view.state} in ${paint}ms reader ${reader.status} last ${last.status} ${last.error || ""} pitch ${last.playback?.pitchPreserving} stop ${stopped.status} audios ${audios}`,
            evidence: path,
          };
        } finally {
          await ctx.browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
          popup.close();
        }
      },
    },
  ];
}
