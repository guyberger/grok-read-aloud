/**
 * Playback, popup, settings, and lifecycle scenarios for seed 20261205.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.6 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 640px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 28px; }
    button.inline { font: inherit; background: #f4efe4; border: 1px solid #c8b48a; border-radius: 6px; padding: 0 6px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const scrollParagraph = (index) =>
  `<p id="s${index}">SCROLL${index}TOKEN The keeper walks the length of the dam and writes the hour in the ledger before the pond is allowed to fill on pass ${index}.</p>`;

export const dec5Pages = new Map();

dec5Pages.set(
  "scroll-article.html",
  shell(
    "A long walk down the dam",
    `<article id="story"><h1>Walking the dam</h1>${Array.from({ length: 24 }, (_, index) => scrollParagraph(index)).join("")}</article>`,
  ),
);

dec5Pages.set(
  "button-sentence.html",
  shell(
    "A button in the sentence",
    `<article id="story">
      <p id="line">The keeper <button type="button" id="sluice" class="inline">BUTTONTOKEN shuts the sluice</button> before the pond fills and the wheel is allowed to turn.</p>
      <p id="after">AFTERTOKEN the brake was checked once the button had been pressed and the ledger was closed.</p>
    </article>`,
  ),
);

dec5Pages.set(
  "many-sentences.html",
  shell(
    "Many sentences",
    `<article id="story"><h1>The morning round</h1>
      ${Array.from({ length: 14 }, (_, index) => `<p id="m${index}">MARK${index}TOKEN Sentence ${index} names the sluice, the brake, and the elm peg that holds the wheel on this pass.</p>`).join("")}
    </article>`,
  ),
);

export function dec5Scenarios(ctx) {
  const {
    SEED,
    PAGE_PORT,
    applySettings,
    navigate,
    control,
    probe,
    until,
    sleep,
    setTiming,
    setFault,
    resetMock,
    requests,
    article,
    save,
    screenshot,
    ui,
    activate,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    mulberry32,
    evaluate,
    refreshWorld,
  } = ctx;

  function audios() {
    return evaluate(`(() => {
      const list = globalThis.__audios || [];
      return {
        count: list.length,
        playing: list.filter((audio) => !audio.paused && !audio.ended).length,
        session: navigator.mediaSession?.playbackState || "",
      };
    })()`);
  }

  async function openPopup() {
    const created = await browser.send("Target.createTarget", {
      url: `chrome-extension://${extensionId()}/popup/popup.html`,
      background: true,
    });
    const info = await findTarget((target) => target.id === created.targetId, "popup");
    const popup = await new Session(info.webSocketDebuggerUrl).open();
    await popup.send("Runtime.enable");
    await attachConsole(popup, "popup");
    await popup.send("Page.enable").catch(() => {});
    return {
      popup,
      async close() {
        await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
        popup.close();
      },
    };
  }

  async function popupView(popup) {
    return popup.evaluate(`(() => ({
      status: document.getElementById("status")?.textContent || "",
      state: document.getElementById("status")?.dataset.state || "",
      source: document.getElementById("status")?.dataset.source || "",
      title: document.getElementById("page-title")?.textContent || "",
      rate: document.getElementById("rate-value")?.textContent || "",
      label: document.getElementById("toggle-label")?.textContent || "",
      stopDisabled: document.getElementById("stop")?.disabled ?? null,
      bar: document.getElementById("progress-bar")?.style.width || "",
    }))()`);
  }

  async function tabIdByUrl(part) {
    return ui.evaluate(`new Promise((resolve) => {
      chrome.tabs.query({}, (tabs) => {
        const found = (tabs || []).find((tab) => (tab.url || "").includes(${JSON.stringify(part)}));
        resolve(found ? found.id : 0);
      });
    })`);
  }

  async function tabState(tabId) {
    return ui.evaluate(
      `new Promise((resolve) => chrome.runtime.sendMessage(${JSON.stringify({ type: "getTabState", tabId })}, resolve))`,
    );
  }

  async function controlTab(tabId, action, actionArgs = {}) {
    return ui.evaluate(
      `new Promise((resolve) => chrome.runtime.sendMessage(${JSON.stringify({ type: "control", action, args: actionArgs, tabId })}, resolve))`,
    );
  }

  async function wordBox() {
    return evaluate(`(() => {
      const highlight = CSS.highlights?.get?.("read-aloud-word");
      let word = "";
      let top = null;
      let bottom = null;
      if (highlight) {
        for (const range of highlight) {
          word = range.toString();
          const rect = range.getBoundingClientRect();
          top = rect.top;
          bottom = rect.bottom;
          break;
        }
      }
      const toast = document.querySelector(".read-aloud-toast");
      return {
        word,
        top,
        bottom,
        height: window.innerHeight,
        scroll: window.scrollY,
        inView: top != null && bottom > 0 && top < window.innerHeight,
        inBand: top != null && top >= window.innerHeight * 0.2 && bottom <= window.innerHeight * 0.8,
        toast: toast ? toast.textContent : "",
        cursor: document.querySelectorAll("[data-read-aloud-jump]").length,
        following: globalThis.__readAloud?.reader?.snapshot?.().following ?? null,
        status: globalThis.__readAloud?.reader?.snapshot?.().status ?? null,
      };
    })()`);
  }

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  return [
    {
      name: "popup-cross-talk",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`article.html?cross=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const first = await until((sample) => sample.status === "playing" && sample.time > 0.15, 10000);
        if (first.status !== "playing") return { ok: false, detail: `first tab did not play ${first.status} ${first.error}` };
        const firstTitle = await evaluate(`document.title`);
        const url = `http://127.0.0.1:${PAGE_PORT}/many-sentences.html?cross=${SEED}`;
        const created = await browser.send("Target.createTarget", { url });
        const info = await findTarget((target) => target.type === "page" && target.url.includes("many-sentences.html"), "second tab");
        const second = await new Session(info.webSocketDebuggerUrl).open();
        await second.send("Page.enable");
        await second.send("Runtime.enable");
        await attachConsole(second, "second-tab");
        try {
          const readyDeadline = Date.now() + 8000;
          while (Date.now() < readyDeadline) {
            const ready = await second.evaluate(`document.readyState === "complete"`).catch(() => false);
            if (ready) break;
            await sleep(100);
          }
          const secondId = await tabIdByUrl("many-sentences.html");
          if (!secondId) return { ok: false, detail: "second tab had no id" };
          await browser.send("Target.activateTarget", { targetId: created.targetId });
          await sleep(200);
          const active = await ui.evaluate(`new Promise((resolve) => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
              const tab = (tabs || [])[0];
              resolve(tab ? { id: tab.id, url: tab.url, title: tab.title } : null);
            });
          })`);
          const opened = await openPopup();
          try {
            const deadline = Date.now() + 4000;
            let view = await popupView(opened.popup);
            while (Date.now() < deadline && view.source !== "live") {
              await sleep(80);
              view = await popupView(opened.popup);
            }
            const before = view;
            await controlTab(secondId, "start", { scope: "page", from: "start" });
            const samples = [];
            for (let i = 0; i < 16; i += 1) {
              const panel = await popupView(opened.popup);
              const other = await tabState(secondId);
              const original = await probe();
              samples.push({
                panel,
                other: { status: other?.state?.status, title: other?.state?.title, word: null },
                original: { status: original.status, title: firstTitle, word: original.word },
              });
              await sleep(150);
            }
            const otherNow = await tabState(secondId);
            const originalNow = await probe();
            const sound = await audios();
            const mismatch = samples.filter((sample) => {
              const playingThere = otherNow?.state?.status === "playing" || sample.other.status === "playing";
              if (!playingThere) return false;
              const panelTitle = sample.panel.title || "";
              const showsOriginal = panelTitle && panelTitle === firstTitle;
              const saysPausedWhileOtherPlays = sample.panel.state === "paused" && sample.other.status === "playing";
              return showsOriginal || saysPausedWhileOtherPlays;
            });
            let afterClick = null;
            if (mismatch.length >= 2 && otherNow?.state?.status === "playing") {
              await opened.popup.evaluate(`document.getElementById("toggle").click()`);
              await sleep(500);
              afterClick = await tabState(secondId);
            }
            const path = save("popup-cross-talk.json", {
              seed: SEED,
              active,
              secondId,
              before,
              otherNow: otherNow?.state,
              originalNow: { status: originalNow.status, word: originalNow.word, notice: originalNow.notice },
              sound,
              mismatch: mismatch.length,
              afterClick: afterClick?.state?.status ?? null,
              samples,
            });
            await screenshot("popup-cross-talk.png").catch(() => {});
            const playingHere = otherNow?.state?.status === "playing";
            const followedOther = playingHere && mismatch.length >= 2;
            const last = samples.at(-1)?.panel;
            return {
              ok: playingHere && !followedOther,
              detail: followedOther
                ? `popup showed "${mismatch.at(-1)?.panel.state}" for "${mismatch.at(-1)?.panel.title}" while this tab played`
                : `popup stayed ${last?.state || "unset"} on "${last?.title || ""}" while this tab played (${mismatch.length} mismatches)`,
              evidence: path,
            };
          } finally {
            await opened.close();
          }
        } finally {
          await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
          second.close();
          await activate();
        }
      },
    },
    {
      name: "preview-over-read",
      async run() {
        await setTiming({ base: 900, perChar: 0, timestamps: 0 });
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, voiceId: "eve", language: "en" });
        await navigate(`article.html?preview=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.1, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `page did not play ${playing.status} ${playing.error}` };
        const before = (await requests()).length;
        await ui.evaluate(`document.getElementById("preview").click()`);
        await sleep(1200);
        const during = await probe();
        const asked = (await requests()).length - before;
        await control("stop");
        await sleep(400);
        const stopped = await probe();
        const pageSound = await audios();
        const preview = await ui.evaluate(`(() => {
          const audio = document.querySelector("audio") || null;
          const status = document.getElementById("preview-status")?.textContent || "";
          const nodes = [...document.querySelectorAll("audio")];
          return {
            status,
            count: nodes.length,
            playing: nodes.filter((node) => !node.paused && !node.ended).length,
            paused: audio ? audio.paused : null,
          };
        })()`);
        await sleep(800);
        const previewLater = await ui.evaluate(`(() => {
          const nodes = [...document.querySelectorAll("audio")];
          return { playing: nodes.filter((node) => !node.paused && !node.ended).length, status: document.getElementById("preview-status")?.textContent || "" };
        })()`);
        const path = save("preview-over-read.json", {
          seed: SEED,
          during: { status: during.status, time: during.time },
          asked,
          stopped: { status: stopped.status },
          pageSound,
          preview,
          previewLater,
        });
        await screenshot("preview-over-read.png").catch(() => {});
        const overlaps = asked > 0 && (preview.playing > 0 || previewLater.playing > 0) && stopped.status === "idle";
        return {
          ok: !overlaps && stopped.status === "idle" && pageSound.playing === 0,
          detail: overlaps
            ? `voice preview kept playing after Stop (${previewLater.playing} preview audio, status "${previewLater.status}")`
            : `preview playing ${preview.playing}→${previewLater.playing} page ${stopped.status} requests ${asked}`,
          evidence: path,
          bug: overlaps,
        };
      },
    },
    {
      name: "autoscroll-keeps-word",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: true, clickToJump: true });
        await navigate(`scroll-article.html?scroll=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const samples = [];
        for (let i = 0; i < 10; i += 1) {
          await sleep(500);
          const box = await wordBox();
          const sample = await probe();
          samples.push({ t: i, status: sample.status, word: box.word, inView: box.inView, inBand: box.inBand, top: box.top, scroll: box.scroll, following: box.following });
        }
        await control("setRate", { rate: 3 });
        await sleep(400);
        for (let i = 0; i < 8; i += 1) {
          await sleep(400);
          const box = await wordBox();
          const sample = await probe();
          samples.push({ t: `fast${i}`, status: sample.status, rate: sample.playback?.stretchedRate, word: box.word, inView: box.inView, inBand: box.inBand, top: box.top, scroll: box.scroll, following: box.following, pitch: sample.playback?.pitchPreserving });
        }
        const path = save("autoscroll-keeps-word.json", { seed: SEED, samples });
        await screenshot("autoscroll-keeps-word.png").catch(() => {});
        const late = samples.slice(4);
        const lost = late.filter((sample) => sample.status === "playing" && sample.word && sample.inView === false);
        const pitchMoved = samples.some((sample) => sample.pitch === false);
        const bug = lost.length >= 3;
        return {
          ok: !bug && !pitchMoved,
          detail: bug
            ? `spoken word left the viewport ${lost.length} times (last "${lost.at(-1)?.word}" top ${Math.round(lost.at(-1)?.top ?? 0)})`
            : `word stayed in view across ${samples.length} samples${pitchMoved ? " but pitch moved" : ""}`,
          evidence: path,
          bug,
        };
      },
    },
    {
      name: "error-toast-after-stop",
      bug: "Stop leaves the error message on the page",
      async run() {
        await setFault("http-500", 12);
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`article.html?toast=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const failed = await until((sample) => sample.status === "error", 15000);
        if (failed.status !== "error") return { ok: false, detail: `expected an error, got ${failed.status}` };
        const before = await wordBox();
        await control("stop");
        await sleep(300);
        const after = await probe();
        const toast = await wordBox();
        const sound = await audios();
        const path = save("error-toast-after-stop.json", {
          seed: SEED,
          error: failed.error,
          beforeToast: before.toast,
          after: { status: after.status, word: after.word },
          toast: toast.toast,
          sound,
        });
        await screenshot("error-toast-after-stop.png").catch(() => {});
        const stuck = after.status === "idle" && sound.playing === 0 && toast.toast && /fail|error|api/i.test(toast.toast);
        return {
          ok: stuck,
          detail: stuck
            ? `Stop cleared the read but the page still showed "${toast.toast}"`
            : `status ${after.status} toast "${toast.toast}" playing ${sound.playing}`,
          evidence: path,
        };
      },
    },
    {
      name: "reversed-timestamps",
      bug: "Timestamps that run backwards leave the spoken words unhighlighted",
      async run() {
        await setFault("reversed-timestamps", 4);
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`article.html?rev=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const words = [];
        for (let i = 0; i < 10; i += 1) {
          const sample = await probe();
          if (words.at(-1) !== (sample.word || "")) words.push(sample.word || "");
          await sleep(180);
        }
        const last = await probe();
        const path = save("reversed-timestamps.json", { seed: SEED, status: playing.status, error: playing.error, words, time: last.time });
        await screenshot("reversed-timestamps.png").catch(() => {});
        const distinct = words.filter(Boolean);
        const stuck = playing.status === "playing" && last.time > 0.6 && new Set(distinct).size <= 1;
        return {
          ok: stuck,
          detail: stuck
            ? `highlight stayed on "${distinct[0] || "nothing"}" while the clock reached ${last.time.toFixed(2)}s`
            : `status ${playing.status} ${playing.error || ""} words ${distinct.join(" | ") || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "short-audio-skips",
      bug: "Audio shorter than its timestamps skips the unread words of that part",
      async run() {
        await setFault("short-audio", 2);
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`many-sentences.html?short=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const seen = [];
        for (let i = 0; i < 12; i += 1) {
          const sample = await probe();
          if (sample.word && seen.at(-1) !== sample.word) seen.push(sample.word);
          await sleep(120);
        }
        await sleep(800);
        const after = await probe();
        const path = save("short-audio-skips.json", {
          seed: SEED,
          status: playing.status,
          error: playing.error,
          seen,
          after: { status: after.status, chunkIndex: after.chunkIndex, word: after.word },
        });
        await screenshot("short-audio-skips.png").catch(() => {});
        const reachedLater = seen.some((word) => /MARK[2-9]TOKEN/.test(word));
        const missedEarly = !seen.some((word) => /MARK0TOKEN|MARK1TOKEN|sluice|brake/.test(word));
        const skipped = playing.status === "playing" && reachedLater && missedEarly;
        return {
          ok: skipped,
          detail: skipped
            ? `the short file advanced the read through ${seen.join(" | ")} without the opening sentences`
            : `status ${playing.status} words ${seen.join(" | ") || "none"} chunk ${after.chunkIndex}`,
          evidence: path,
        };
      },
    },
    {
      name: "button-jump-cursor",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`button-sentence.html?button=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const text = await spoken();
        const point = await evaluate(`(() => {
          const button = document.getElementById("sluice");
          const rect = button.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        })()`);
        await activate();
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
        await sleep(250);
        const hover = await evaluate(`(() => {
          const button = document.getElementById("sluice");
          const under = document.elementFromPoint(${Math.round(point.x)}, ${Math.round(point.y)});
          return {
            cursor: getComputedStyle(button).cursor,
            under: under?.id || under?.tagName || "",
            underCursor: under ? getComputedStyle(under).cursor : "",
            marked: document.querySelectorAll("[data-read-aloud-jump]").length,
          };
        })()`);
        const before = await probe();
        await article.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
        await article.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
        await sleep(500);
        const after = await probe();
        const path = save("button-jump-cursor.json", { seed: SEED, heard: text.includes("BUTTONTOKEN"), hover, before: before.word, after: after.word, status: after.status });
        await screenshot("button-jump-cursor.png").catch(() => {});
        const promised = hover.cursor === "pointer" || hover.underCursor === "pointer";
        const ignored = promised && after.status === "playing" && after.word === before.word;
        return {
          ok: text.includes("BUTTONTOKEN") && !ignored,
          detail: ignored
            ? `the button showed the jump cursor (${hover.cursor}/${hover.underCursor}) but the click left the read on "${after.word}"`
            : `heard ${text.includes("BUTTONTOKEN")} cursor ${hover.cursor} under ${hover.under}/${hover.underCursor} "${before.word}" → "${after.word}"`,
          evidence: path,
          bug: ignored,
        };
      },
    },
    {
      name: "reopen-popup-agrees",
      async run() {
        await applySettings({ chunkChars: 2500, rate: 1.5, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate(`many-sentences.html?popup=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.1, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const problems = [];
        const first = await openPopup();
        const openedAt = Date.now();
        let view = await popupView(first.popup);
        const paint = Date.now() - openedAt;
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline && view.state !== "playing") {
          await sleep(60);
          view = await popupView(first.popup);
        }
        const reader = await probe();
        if (view.state !== reader.status) problems.push(`popup ${view.state} reader ${reader.status}`);
        if (reader.playback?.pitchPreserving !== true) problems.push("pitch moved at 1.5×");
        if ((reader.rates || []).some((rate) => rate !== 1)) problems.push(`playbackRate ${reader.rates}`);
        await first.popup.evaluate(`document.getElementById("toggle").click()`);
        await sleep(250);
        const paused = await probe();
        if (paused.status !== "paused") problems.push(`popup pause left ${paused.status}`);
        await first.close();
        const still = await probe();
        if (still.status !== "paused") problems.push(`closing the popup left ${still.status}`);
        const second = await openPopup();
        let again = await popupView(second.popup);
        const againDeadline = Date.now() + 3000;
        // The markup has no data-state until the script paints, so the first
        // sample is an empty string rather than "pending". Wait for either.
        while (Date.now() < againDeadline && (!again.state || again.state === "pending")) {
          await sleep(60);
          again = await popupView(second.popup);
        }
        const readerAgain = await probe();
        if (again.state !== readerAgain.status) problems.push(`reopened popup ${again.state} reader ${readerAgain.status}`);
        await second.popup.evaluate(`document.getElementById("stop").click()`);
        await sleep(300);
        const stopped = await probe();
        const sound = await audios();
        if (stopped.status !== "idle" || sound.playing !== 0) problems.push(`stop left ${stopped.status} playing ${sound.playing}`);
        await second.close();
        const path = save("reopen-popup-agrees.json", { seed: SEED, paint, view, again, problems });
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.join("; ") : `popup painted in ${paint}ms and matched pause, reopen, and stop`,
          evidence: path,
        };
      },
    },
    {
      name: "rapid-transport",
      async run() {
        await applySettings({ chunkChars: 280, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`many-sentences.html?rapid=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const random = mulberry32(SEED);
        const rates = [0.5, 0.8, 1, 1.5, 2, 3];
        const log = [];
        for (let step = 0; step < 18; step += 1) {
          const roll = random();
          let action = "noop";
          if (roll < 0.22) {
            action = "pause";
            await control("pause");
          } else if (roll < 0.4) {
            action = "resume";
            await control("resume");
          } else if (roll < 0.55) {
            action = "skip+";
            await control("skipSentence", { delta: 1 });
          } else if (roll < 0.7) {
            action = "skip-";
            await control("skipSentence", { delta: -1 });
          } else if (roll < 0.88) {
            action = "rate";
            await control("setRate", { rate: rates[Math.floor(random() * rates.length)] });
          } else {
            action = "toggle";
            await control("toggle", { scope: "page" });
          }
          await sleep(90);
          const sample = await probe();
          const sound = await audios();
          log.push({
            step,
            action,
            status: sample.status,
            word: sample.word,
            rate: sample.rate,
            stretched: sample.playback?.stretchedRate ?? null,
            pitch: sample.playback?.pitchPreserving ?? null,
            playing: sound.playing,
            session: sound.session,
            playbackRates: (sample.rates || []).filter((value) => value !== 1),
          });
        }
        await control("stop");
        await sleep(400);
        const stopped = await probe();
        const quiet = await audios();
        const problems = [];
        for (const row of log) {
          if (row.pitch === false) problems.push(`step ${row.step} ${row.action} pitch moved`);
          if (row.playbackRates.length) problems.push(`step ${row.step} playbackRate ${row.playbackRates.join(",")}`);
          if (row.playing > 1) problems.push(`step ${row.step} ${row.playing} audios`);
          if (row.status === "paused" && row.playing > 0) problems.push(`step ${row.step} paused but ${row.playing} playing`);
          if (row.status === "idle" && row.playing > 0) problems.push(`step ${row.step} idle but audio playing`);
          if (row.status === "error") problems.push(`step ${row.step} error`);
        }
        if (stopped.status !== "idle" || quiet.playing !== 0) problems.push(`stop left ${stopped.status} playing ${quiet.playing}`);
        if (stopped.word) problems.push(`highlight remained "${stopped.word}"`);
        const path = save("rapid-transport.json", { seed: SEED, problems, log, stopped: { status: stopped.status, word: stopped.word } });
        if (problems.length) await screenshot("rapid-transport.png").catch(() => {});
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.slice(0, 4).join("; ") : `18 random transport steps stayed consistent`,
          evidence: path,
        };
      },
    },
    {
      name: "options-speed-popup",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`article.html?optspeed=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.15, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const opened = await openPopup();
        try {
          const deadline = Date.now() + 3000;
          let view = await popupView(opened.popup);
          while (Date.now() < deadline && view.state !== "playing") {
            await sleep(70);
            view = await popupView(opened.popup);
          }
          await ui.evaluate(`(() => {
            const input = document.getElementById("rate");
            input.value = "2";
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.dispatchEvent(new Event("change", { bubbles: true }));
          })()`);
          const sped = await until((sample) => Math.abs((sample.playback?.stretchedRate ?? 1) - 2) < 0.05 || sample.rate === 2, 4000);
          await sleep(500);
          const after = await popupView(opened.popup);
          const reader = await probe();
          const path = save("options-speed-popup.json", {
            seed: SEED,
            before: view,
            after,
            reader: { status: reader.status, rate: reader.rate, stretched: reader.playback?.stretchedRate, pitch: reader.playback?.pitchPreserving },
            sped: sped.rate,
          });
          const followed =
            reader.status === "playing" &&
            reader.rate === 2 &&
            reader.playback?.stretchedRate === 2 &&
            reader.playback?.pitchPreserving !== false &&
            String(after.rate).startsWith("2");
          return {
            ok: followed,
            detail: followed
              ? `open popup followed Settings to ${after.rate} with the pitch held`
              : `popup ${after.rate} reader ${reader.rate}× stretched ${reader.playback?.stretchedRate} pitch ${reader.playback?.pitchPreserving}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "life-chain",
      async run() {
        const random = mulberry32(SEED ^ 0x5a17);
        const problems = [];
        const notes = [];
        await applySettings({ chunkChars: 700, rate: 1, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
        await navigate(`scroll-article.html?life=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        let sample = await until((s) => s.status === "playing" || s.status === "error", 12000);
        if (sample.status !== "playing") return { ok: false, detail: `chain did not start ${sample.status} ${sample.error}` };
        const rates = [0.5, 1, 1.5, 2, 3];
        let popup = null;
        const trace = [];
        try {
          for (let step = 0; step < 22; step += 1) {
            const roll = random();
            let action = "wait";
            if (roll < 0.12) {
              action = "pause";
              await control("pause");
            } else if (roll < 0.22) {
              action = "resume";
              await control("resume");
            } else if (roll < 0.34) {
              action = "skip+";
              await control("skipSentence", { delta: 1 });
            } else if (roll < 0.44) {
              action = "skip-";
              await control("skipSentence", { delta: -1 });
            } else if (roll < 0.56) {
              action = "rate";
              await control("setRate", { rate: rates[Math.floor(random() * rates.length)] });
            } else if (roll < 0.64) {
              action = "voice";
              await ui.evaluate(`chrome.storage.local.set({ voiceId: ${JSON.stringify(random() < 0.5 ? "ara" : "rex")} })`);
              await control("settingsChanged");
            } else if (roll < 0.72) {
              action = popup ? "close-popup" : "open-popup";
              if (popup) {
                await popup.close();
                popup = null;
              } else {
                popup = await openPopup();
                await sleep(200);
              }
            } else if (roll < 0.8) {
              action = "click";
              const index = Math.floor(random() * 12);
              const point = await evaluate(`(() => {
                const el = document.getElementById("s${index}");
                if (!el) return null;
                el.scrollIntoView({ block: "center" });
                const rect = el.getClientRects()[0];
                return rect ? { x: rect.left + 24, y: rect.top + 10 } : null;
              })()`);
              if (point) {
                await activate();
                await article.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
                await article.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
              }
            } else if (roll < 0.88) {
              action = "toggle-jump";
              const on = random() < 0.5;
              await ui.evaluate(`chrome.storage.local.set({ clickToJump: ${on} })`);
              await control("settingsChanged");
            } else {
              action = "stop-start";
              await control("stop");
              await control("start", { scope: "page", from: "start" });
            }
            await sleep(120);
            sample = await probe();
            const sound = await audios();
            let panel = null;
            if (popup) panel = await popupView(popup.popup).catch(() => null);
            const row = {
              step,
              action,
              status: sample.status,
              word: sample.word || "",
              rate: sample.rate,
              stretched: sample.playback?.stretchedRate ?? null,
              pitch: sample.playback?.pitchPreserving ?? null,
              playing: sound.playing,
              session: sound.session,
              oddRates: (sample.rates || []).filter((value) => value !== 1),
              panel: panel?.state || "",
            };
            trace.push(row);
            if (row.pitch === false) problems.push(`${step} ${action} pitch`);
            if (row.oddRates.length) problems.push(`${step} playbackRate ${row.oddRates}`);
            if (row.playing > 1) problems.push(`${step} ${row.playing} audios`);
            if ((row.status === "paused" || row.status === "idle") && row.playing > 0) problems.push(`${step} ${row.status} but audio on`);
            if (row.status === "error" && action !== "stop-start") problems.push(`${step} ${action} error ${sample.error}`);
            if (panel && panel.state && panel.state !== "pending" && sample.status && panel.state !== sample.status && panel.source === "live") {
              problems.push(`${step} popup ${panel.state} reader ${sample.status}`);
            }
          }
        } finally {
          if (popup) await popup.close();
        }
        await control("stop");
        await sleep(350);
        const end = await probe();
        const endSound = await audios();
        if (end.status !== "idle" || endSound.playing !== 0) problems.push(`final ${end.status} playing ${endSound.playing}`);
        const made = (await requests()).length;
        if (made > 40) problems.push(`${made} requests in one chain`);
        const path = save("life-chain.json", { seed: SEED, problems, made, trace });
        if (problems.length) await screenshot("life-chain.png").catch(() => {});
        if (!problems.length) notes.push(`${trace.length} steps, ${made} requests`);
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.slice(0, 5).join("; ") : notes.join("; "),
          evidence: path,
        };
      },
    },
    {
      name: "hash-and-reload",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`article.html?hash=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.2, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const word = playing.word;
        await evaluate(`location.hash = "ledger"`);
        await sleep(400);
        const afterHash = await probe();
        const sound = await audios();
        const problems = [];
        if (afterHash.status !== "playing" || sound.playing !== 1) problems.push(`hash change left ${afterHash.status} playing ${sound.playing}`);
        await article.send("Page.reload", { ignoreCache: true });
        await sleep(400);
        if (refreshWorld) await refreshWorld();
        const reloaded = await probe();
        if (reloaded.status === "playing") problems.push("reload left audio playing");
        const restarted = await control("start", { scope: "page", from: "resume" });
        const again = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        if (again.status === "error") problems.push(`resume after reload errored ${again.error}`);
        const path = save("hash-and-reload.json", {
          seed: SEED,
          word,
          afterHash: { status: afterHash.status, word: afterHash.word, time: afterHash.time },
          reloaded: reloaded.status,
          restart: restarted?.state?.status,
          again: { status: again.status, word: again.word },
          problems,
        });
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.join("; ") : `hash kept "${afterHash.word}" playing; reload then read again`,
          evidence: path,
        };
      },
    },
    {
      name: "cursor-lifecycle",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`article.html?cursor=${SEED}`);
        const point = await evaluate(`(() => {
          const rect = document.querySelector("article p").getClientRects()[0];
          return { x: rect.left + 30, y: rect.top + 8 };
        })()`);
        const readCue = async () => {
          await activate();
          await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
          await sleep(180);
          return evaluate(`(() => {
            const under = document.elementFromPoint(${Math.round(point.x)}, ${Math.round(point.y)});
            return { cursor: under ? getComputedStyle(under).cursor : "", marked: document.querySelectorAll("[data-read-aloud-jump]").length };
          })()`);
        };
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing", 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const whilePlaying = await readCue();
        await control("pause");
        const whilePaused = await readCue();
        await control("resume");
        await until((sample) => sample.status === "playing", 4000);
        await control("stop");
        const whileStopped = await readCue();
        const path = save("cursor-lifecycle.json", { seed: SEED, whilePlaying, whilePaused, whileStopped });
        const ok = whilePlaying.cursor === "pointer" && whilePlaying.marked > 0
          && whilePaused.cursor !== "pointer" && whilePaused.marked === 0
          && whileStopped.cursor !== "pointer" && whileStopped.marked === 0;
        return {
          ok,
          detail: ok
            ? "jump cursor tracked playing, pause, and stop"
            : `play ${whilePlaying.cursor}/${whilePlaying.marked} pause ${whilePaused.cursor}/${whilePaused.marked} stop ${whileStopped.cursor}/${whileStopped.marked}`,
          evidence: path,
        };
      },
    },
  ];
}
