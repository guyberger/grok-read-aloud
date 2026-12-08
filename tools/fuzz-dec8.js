/**
 * Settings, selection, frame, scroll, and recovery scenarios for seed
 * 20261208. Product code is not involved: these only drive the packaged
 * extension. A scenario with `bug` set is an open bug, expected to reproduce
 * on every repeat.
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

export const dec8Pages = new Map();

dec8Pages.set(
  "dec8-list.html",
  shell(
    "Editable steps",
    `<article id="editor" contenteditable="true">
      <h1>Steps the keeper follows</h1>
      <ol>
        <li id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</li>
        <li id="b">BETA the brake was checked after the wheel turned twice.</li>
        <li id="c">GAMMA the ledger was closed for the night by the keeper.</li>
      </ol>
    </article>`,
  ),
);

dec8Pages.set(
  "dec8-frame.html",
  shell(
    "Framed note",
    `<p id="caption">CAPTIONTOKEN the caption outside the frame should stay quiet during a selection.</p>
     <iframe id="frame" style="width:640px;height:220px;border:1px solid #ccc" srcdoc="<!DOCTYPE html><html><head><meta charset=utf-8></head><body style='font:18px/1.5 Georgia,serif'><article><p id='keep'>KEEPTOKEN the selected sentence inside the frame is the only one that should be spoken.</p><p id='rest'>RESTTOKEN the rest of the frame must stay quiet when only the first sentence was selected.</p></article></body></html>"></iframe>`,
  ),
);

dec8Pages.set(
  "dec8-scroll.html",
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Inner ledger</title>
    <style>
      html, body { margin: 0; height: 100%; overflow: hidden; background: #fff; color: #141414; }
      #scroller { height: 160px; overflow: auto; font: 18px/1.55 Georgia, serif; }
      #scroller p { margin: 0 0 12px; }
      #gap { height: 360px; }
    </style></head><body>
    <div id="scroller">
      <p id="top">Top.</p>
      <div id="gap"></div>
      <p id="low">LOWTOKEN the brake was checked after the wheel turned twice today and the keeper wrote the hour.</p>
    </div>
  </body></html>`,
);

dec8Pages.set(
  "dec8-below.html",
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Long box</title>
    <style>
      html, body { margin: 0; height: 100%; overflow: hidden; background: #fff; color: #141414; }
      #scroller { height: 160px; overflow: auto; font: 18px/1.55 Georgia, serif; }
      #gap { height: 8000px; }
    </style></head><body>
    <div id="scroller">
      <p id="top">TOPTOKEN the first line is inside the scrolling box.</p>
      <div id="gap"></div>
      <p id="low">LOWTOKEN the brake was checked after the wheel turned twice today.</p>
    </div>
  </body></html>`,
);

dec8Pages.set(
  "dec8-reflow.html",
  shell(
    "Narrow mill",
    `<article id="story" style="width:220px">
      <p id="line">REFLOWTOKEN the mill at Blackwater has run on the tide for four hundred years, and every part of it that still moves is made of wood so the wheel can be lifted out and trued.</p>
    </article>`,
    "article { margin-left: 24px; }",
  ),
);

export function dec8Scenarios(ctx) {
  const {
    SEED,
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
    evaluate,
    article,
    ui,
  } = ctx;

  async function spokenText() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  const LIST_BUG = "A selection read speaks labels from the blocks above it";
  const FRAME_BUG = "A selection inside a frame is read as the whole page";
  const SCROLL_BUG = "Following the voice leaves the word outside the box that scrolls";
  const BELOW_WINDOW_BUG = "Text below the window inside a scrolling box is never read";

  return [
    {
      name: "selection-speaks-earlier-step",
      bug: LIST_BUG,
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`dec8-list.html?seed=${SEED}&r=${repeat}`);
        const picked = await evaluate(`(() => {
          const start = document.querySelector("#b").firstChild;
          const end = document.querySelector("#c").firstChild;
          const range = document.createRange();
          range.setStart(start, 0);
          range.setEnd(end, end.data.length);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          return selection.toString();
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const text = await spokenText();
        const reproduced =
          playing.status === "playing" &&
          picked.includes("BETA") &&
          picked.includes("GAMMA") &&
          !picked.includes("ALPHA") &&
          text.includes("BETA") &&
          text.includes("GAMMA") &&
          !text.includes("ALPHA") &&
          /(^|\n)1\./.test(text);
        const path = save(`dec8-selection-steps-${repeat}.json`, {
          seed: SEED,
          picked,
          status: playing.status,
          text,
          reproduced,
        });
        if (reproduced && repeat === 1) await screenshot("dec8-selection-steps.png").catch(() => {});
        return {
          ok: reproduced,
          detail: reproduced
            ? "spoke step 1, which was not part of the selection"
            : `status ${playing.status} picked ${picked.slice(0, 80)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "frame-selection-reads-page",
      bug: FRAME_BUG,
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec8-frame.html?seed=${SEED}&r=${repeat}`);
        let frameReady = false;
        for (let i = 0; i < 40 && !frameReady; i += 1) {
          frameReady = await evaluate(
            `Boolean(document.querySelector("#frame")?.contentDocument?.getElementById("keep"))`,
          );
          if (!frameReady) await sleep(100);
        }
        if (!frameReady) return { ok: false, detail: "frame never loaded" };
        const picked = await evaluate(`(() => {
          const frame = document.querySelector("#frame");
          const doc = frame.contentDocument;
          const node = doc.getElementById("keep").firstChild;
          const range = doc.createRange();
          range.setStart(node, 0);
          range.setEnd(node, "KEEPTOKEN".length);
          doc.getSelection().removeAllRanges();
          doc.getSelection().addRange(range);
          return { frame: doc.getSelection().toString(), parent: String(window.getSelection()) };
        })()`);
        await control("start", { scope: "selection", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const text = await spokenText();
        const reproduced =
          playing.status === "playing" &&
          picked.frame === "KEEPTOKEN" &&
          picked.parent === "" &&
          text.includes("KEEPTOKEN") &&
          text.includes("RESTTOKEN") &&
          text.includes("CAPTIONTOKEN");
        const path = save(`dec8-frame-selection-${repeat}.json`, {
          seed: SEED,
          picked,
          status: playing.status,
          text,
          reproduced,
        });
        if (reproduced && repeat === 1) await screenshot("dec8-frame-selection.png").catch(() => {});
        return {
          ok: reproduced,
          detail: reproduced
            ? "a one-word selection inside the frame spoke the caption and the rest of the frame"
            : `status ${playing.status} picked ${JSON.stringify(picked)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "inner-scroller-not-followed",
      bug: SCROLL_BUG,
      async run(repeat) {
        await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.012 });
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: true, clickToJump: false });
        await navigate(`dec8-scroll.html?seed=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const lowWords = new Set(["LOWTOKEN", "brake", "checked", "wheel", "turned", "keeper", "hour"]);
        let seen = null;
        for (let i = 0; i < 50; i += 1) {
          const sample = await probe();
          if (sample.status === "error") {
            seen = { sample, layout: null };
            break;
          }
          if (sample.status === "playing" && lowWords.has(sample.word)) {
            const layout = await evaluate(`(() => {
              const low = document.getElementById("low");
              const scroller = document.getElementById("scroller");
              const box = scroller.getBoundingClientRect();
              const rect = low.getBoundingClientRect();
              const word = CSS.highlights?.get?.("read-aloud-word");
              let painted = "";
              if (word) for (const range of word) painted = range.toString();
              return {
                scrollTop: scroller.scrollTop,
                windowScroll: window.scrollY,
                lowTop: Math.round(rect.top),
                lowBottom: Math.round(rect.bottom),
                boxTop: Math.round(box.top),
                boxBottom: Math.round(box.bottom),
                painted,
                following: globalThis.__readAloud.reader.snapshot().following,
              };
            })()`);
            seen = { sample, layout };
            break;
          }
          await sleep(120);
        }
        const layout = seen?.layout;
        const clipped =
          Boolean(layout) &&
          seen.sample.status === "playing" &&
          layout.scrollTop === 0 &&
          layout.windowScroll === 0 &&
          layout.lowTop >= layout.boxBottom - 2 &&
          layout.following === true;
        const path = save(`dec8-inner-scroll-${repeat}.json`, { seed: SEED, seen, clipped });
        if (clipped && repeat === 1) await screenshot("dec8-inner-scroll.png").catch(() => {});
        return {
          ok: clipped,
          detail: clipped
            ? `spoke ${layout.painted || seen.sample.word} while the box stayed at 0 and the line sat at y=${layout.lowTop}`
            : `status ${seen?.sample?.status || "none"} word ${seen?.sample?.word || "none"} layout ${JSON.stringify(layout)}`,
          evidence: path,
        };
      },
    },
    {
      name: "below-window-unread",
      bug: BELOW_WINDOW_BUG,
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec8-below.html?seed=${SEED}&r=${repeat}`);
        const layout = await evaluate(`(() => {
          const low = document.getElementById("low");
          const rect = low.getBoundingClientRect();
          return { lowTop: Math.round(rect.top), height: Math.round(rect.height), inner: window.innerHeight };
        })()`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const text = await spokenText();
        const reproduced =
          playing.status === "playing" &&
          layout.height > 10 &&
          layout.lowTop > layout.inner &&
          text.includes("TOPTOKEN") &&
          !text.includes("LOWTOKEN");
        const path = save(`dec8-below-window-${repeat}.json`, { seed: SEED, layout, status: playing.status, text, reproduced });
        if (reproduced && repeat === 1) await screenshot("dec8-below-window.png").catch(() => {});
        return {
          ok: reproduced,
          detail: reproduced
            ? `the line at y=${layout.lowTop} was left unread below a ${layout.inner}px window`
            : `status ${playing.status} layout ${JSON.stringify(layout)} text ${text.slice(0, 180)}`,
          evidence: path,
        };
      },
    },
    {
      name: "settings-round-trip",
      async run(repeat) {
        await applySettings({
          voiceId: "ara",
          language: "de",
          rate: 1.7,
          clickToJump: false,
          autoScroll: false,
          chunkChars: 900,
          highlightColor: "#336699",
          sentenceTint: false,
          readCodeBlocks: false,
        });
        await navigate(`article.html?settings=${SEED}&r=${repeat}`);
        await navigate(`article.html?settings=${SEED}&r=${repeat}&again=1`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.05, 10000);
        const asked = await requests();
        const point = await evaluate(`(() => {
          const node = document.querySelector("article p");
          const rect = node.getBoundingClientRect();
          return { x: Math.round(rect.left + 24), y: Math.round(rect.top + Math.min(10, rect.height / 2)) };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
        await sleep(280);
        const cue = await evaluate(`(() => {
          const node = document.querySelector("article p");
          const paint = getComputedStyle(document.documentElement);
          return {
            cursor: getComputedStyle(node).cursor,
            marked: node.hasAttribute("data-read-aloud-jump"),
            color: paint.getPropertyValue("--read-aloud-word-bg").trim(),
            tint: paint.getPropertyValue("--read-aloud-sentence-bg").trim(),
          };
        })()`);
        const rates = playing.rates || [];
        const kept = await ui.evaluate(
          `chrome.storage.local.get(["voiceId","language","rate","clickToJump","highlightColor","sentenceTint","chunkChars"])`,
        );
        const ok =
          playing.status === "playing" &&
          kept.voiceId === "ara" &&
          kept.language === "de" &&
          kept.rate === 1.7 &&
          kept.clickToJump === false &&
          kept.highlightColor === "#336699" &&
          kept.sentenceTint === false &&
          kept.chunkChars === 900 &&
          playing.voiceId === "ara" &&
          playing.rate === 1.7 &&
          asked[0]?.voiceId === "ara" &&
          asked[0]?.language === "de" &&
          rates.every((rate) => rate === 1) &&
          playing.playback?.pitchPreserving !== false &&
          cue.marked === false &&
          cue.cursor !== "pointer" &&
          cue.color.toLowerCase() === "#336699" &&
          cue.tint === "transparent";
        const path = save(`dec8-settings-${repeat}.json`, {
          seed: SEED,
          kept,
          status: playing.status,
          voiceId: playing.voiceId,
          rate: playing.rate,
          asked: asked.slice(0, 2).map((entry) => ({ voiceId: entry.voiceId, language: entry.language })),
          rates,
          playback: playing.playback,
          cue,
        });
        return {
          ok,
          detail: ok
            ? `kept ara, de, 1.7×, jump off, and #336699 across a reload`
            : `kept ${JSON.stringify(kept)} playing ${playing.voiceId} ${playing.rate} cue ${JSON.stringify(cue)} rates ${rates.join(",")}`,
          evidence: path,
        };
      },
    },
    {
      name: "reflow-highlight-stays",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`dec8-reflow.html?seed=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        const before = await evaluate(`(() => {
          const article = document.getElementById("story");
          return { width: Math.round(article.getBoundingClientRect().width), height: Math.round(article.getBoundingClientRect().height) };
        })()`);
        await evaluate(`document.getElementById("story").style.width = "860px"`);
        await sleep(350);
        const after = await probe();
        const paint = await evaluate(`(() => {
          const highlight = CSS.highlights?.get?.("read-aloud-word");
          let text = "";
          let rect = null;
          if (highlight) {
            for (const range of highlight) {
              text = range.toString();
              const box = range.getBoundingClientRect();
              if (box.width > 0) rect = box;
            }
          }
          const article = document.getElementById("story");
          const host = rect ? document.elementFromPoint(rect.left + Math.min(4, rect.width / 2), rect.top + rect.height / 2) : null;
          return {
            text,
            width: rect ? Math.round(rect.width) : 0,
            height: rect ? Math.round(rect.height) : 0,
            inArticle: article.innerText.includes(text),
            inside: Boolean(host && article.contains(host)),
            articleWidth: Math.round(article.getBoundingClientRect().width),
            articleHeight: Math.round(article.getBoundingClientRect().height),
          };
        })()`);
        const ok =
          playing.status === "playing" &&
          after.status === "playing" &&
          before.width < 280 &&
          paint.articleWidth > before.width + 200 &&
          paint.articleHeight > 0 &&
          paint.articleHeight < before.height &&
          paint.text.length > 1 &&
          paint.inArticle &&
          paint.inside &&
          paint.width > 2 &&
          paint.height > 2;
        const path = save(`dec8-reflow-${repeat}.json`, { seed: SEED, before, after: { status: after.status, word: after.word }, paint });
        return {
          ok,
          detail: ok
            ? `after widening ${before.width}px to ${paint.articleWidth}px the highlight still sat on "${paint.text}"`
            : `before ${JSON.stringify(before)} paint ${JSON.stringify(paint)} status ${after.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "malformed-response-recovers",
      async run(repeat) {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await setFault("not-json", 8);
        await navigate(`article.html?fault=${SEED}&r=${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const failed = await until((sample) => sample.status === "error" || sample.status === "playing", 15000);
        const during = await evaluate(`(() => {
          const nodes = globalThis.__audios || [];
          return { playing: nodes.filter((node) => !node.paused && !node.ended).length, errors: [] };
        })()`);
        await control("stop");
        await sleep(300);
        const stopped = await probe();
        await setFault("", 0);
        await control("start", { scope: "page", from: "start" });
        const again = await until((sample) => sample.status === "playing" && sample.time > 0.05, 10000);
        const leaked = `${failed.error || ""}`.includes("mock-local-key");
        const ok =
          failed.status === "error" &&
          !leaked &&
          during.playing === 0 &&
          stopped.status === "idle" &&
          !stopped.word &&
          again.status === "playing";
        const path = save(`dec8-recover-${repeat}.json`, {
          seed: SEED,
          failed: { status: failed.status, error: failed.error },
          during,
          stopped: { status: stopped.status, word: stopped.word },
          again: { status: again.status, word: again.word },
        });
        return {
          ok,
          detail: ok
            ? "a non-JSON response ended in an error with no audio, and the next read played"
            : `failed ${failed.status} ${failed.error || ""} playing ${during.playing} stop ${stopped.status} again ${again.status}`,
          evidence: path,
        };
      },
    },
  ];
}
