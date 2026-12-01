/**
 * Playback, popup, and lifecycle scenarios for seed 20261201.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.6 Georgia, serif; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const paragraph = (index) =>
  `<p id="p${index}">PAR${index}TOKEN The keeper checks the sluice and the brake before the pond fills on pass ${index}.</p>`;

export const basePages = new Map();

basePages.set(
  "far-jump.html",
  shell("Far jump", `<article id="story"><h1>A long walk</h1>${Array.from({ length: 18 }, (_, index) => paragraph(index)).join("")}</article>`),
);

basePages.set(
  "tiny.html",
  shell(
    "Tiny mill",
    `<article id="story"><p id="tiny">TINYTOKEN the brake holds for the rest of the morning while the pond fills through the sluice and the keeper walks the dam.</p></article>`,
  ),
);

const AUDIO_PATCH = `
  (() => {
    if (globalThis.__audios) return;
    const Real = window.Audio;
    globalThis.__audios = [];
    window.Audio = function PatchedAudio(...args) {
      const element = new Real(...args);
      globalThis.__audios.push(element);
      return element;
    };
  })()
`;

const RICH_PROBE = `
  (() => {
    const highlight = CSS.highlights?.get?.("read-aloud-word");
    let word = "";
    if (highlight) for (const range of highlight) { word = range.toString(); break; }
    const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
    const audio = globalThis.__audios?.at(-1) ?? null;
    return {
      word,
      status: snap.status ?? null,
      notice: snap.notice ?? "",
      title: snap.title ?? "",
      chunkIndex: snap.chunkIndex ?? null,
      chunkCount: snap.chunkCount ?? null,
      progress: snap.progress ?? null,
      resume: snap.resume ?? null,
      scope: snap.scope ?? null,
      paused: audio ? audio.paused : null,
      ended: audio ? audio.ended : null,
      time: audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      errors: [],
    };
  })()
`;

export function baseScenarios(ctx) {
  const {
    PAGE_PORT,
    applySettings,
    navigate,
    control,
    probe,
    until,
    sleep,
    setTiming,
    article,
    save,
    capture,
    ui,
    activate,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    evaluate,
    refreshWorld,
  } = ctx;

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
    return popup.evaluate(`(() => {
      const bar = document.getElementById("progress-bar");
      const width = bar?.style.width || "";
      const percent = Number(String(width).replace("%", ""));
      const selected = document.querySelector("[data-scope][aria-checked='true']")?.dataset.scope || "";
      return {
        status: document.getElementById("status")?.textContent || "",
        state: document.getElementById("status")?.dataset.state || "",
        source: document.getElementById("status")?.dataset.source || "",
        title: document.getElementById("page-title")?.textContent || "",
        label: document.getElementById("toggle-label")?.textContent || "",
        chunk: document.getElementById("chunk-label")?.textContent || "",
        bar: width,
        percent: Number.isFinite(percent) ? percent : null,
        toggleDisabled: document.getElementById("toggle")?.disabled ?? null,
        stopDisabled: document.getElementById("stop")?.disabled ?? null,
        scope: selected,
      };
    })()`);
  }

  async function rich() {
    return evaluate(RICH_PROBE);
  }

  async function clickParagraph(id) {
    return evaluate(`(() => {
      const target = document.getElementById(${JSON.stringify(id)});
      if (!target) return { ok: false, reason: "missing" };
      target.scrollIntoView({ block: "center" });
      const rect = target.getClientRects()[0];
      if (!rect) return { ok: false, reason: "no box" };
      const point = {
        bubbles: true,
        cancelable: true,
        view: window,
        button: 0,
        detail: 1,
        clientX: rect.left + 18,
        clientY: rect.top + Math.min(rect.height / 2, 12),
      };
      target.dispatchEvent(new PointerEvent("pointerdown", { ...point, pointerType: "mouse" }));
      target.dispatchEvent(new MouseEvent("click", point));
      return { ok: true, top: rect.top, left: rect.left };
    })()`);
  }

  async function tabIds() {
    return ui.evaluate(`chrome.tabs.query({}).then((tabs) => tabs.map((tab) => tab.id))`);
  }

  async function isolatedOn(session) {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const href = await session.evaluate(`location.href`).catch(() => "");
      for (const context of session.contexts) {
        if (context.auxData?.type !== "isolated") continue;
        try {
          const live = await session.evaluate(
            `typeof globalThis.__readAloud?.reader?.snapshot === "function" && location.href`,
            context.id,
          );
          if (typeof live === "string" && live === href) return context.id;
        } catch {
          // Detached world.
        }
      }
      await sleep(150);
    }
    throw new Error("content script never appeared in the new tab");
  }

  return [
    {
      name: "progress-jumps-at-join",
      bug: "The progress bar jumps to the end of the next part when a chunk ends",
      async run() {
        await applySettings({ chunkChars: 240, rate: 1, autoScroll: false, voiceId: "eve" });
        await navigate(`far-jump.html?progress=1`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.15, 8000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        // The prefetched part was asked for in Eve. Switching voice makes the
        // join miss it, and the slow reply leaves the finished clip's clock
        // in the progress figure for the part that has not started.
        await setTiming({ base: 1200, perChar: 0, timestamps: 0 });
        await ui.evaluate(`chrome.storage.local.set({ voiceId: "ara" })`);
        await control("settingsChanged");
        const popup = await openPopup();
        try {
          await sleep(150);
          const armed = await evaluate(`(() => {
            const audio = globalThis.__audios?.at(-1);
            if (!audio || !Number.isFinite(audio.duration) || audio.duration < 0.3) return { ok: false, duration: audio?.duration ?? null };
            globalThis.__progressSamples = [];
            globalThis.__progressTimer = setInterval(() => {
              const now = globalThis.__readAloud.reader.snapshot();
              globalThis.__progressSamples.push({
                status: now.status,
                progress: now.progress,
                chunkIndex: now.chunkIndex,
                chunkCount: now.chunkCount,
                paused: audio.paused,
                time: audio.currentTime,
              });
            }, 15);
            audio.currentTime = Math.max(0, audio.duration - 0.06);
            return { ok: true, duration: audio.duration, at: audio.currentTime };
          })()`);
          if (!armed?.ok) return { ok: false, detail: `could not reach the end of the clip ${JSON.stringify(armed)}` };
          const panels = [];
          for (let i = 0; i < 12; i += 1) {
            panels.push(await popupView(popup.popup).catch(() => null));
            await sleep(80);
          }
          const samples = await evaluate(`(() => {
            clearInterval(globalThis.__progressTimer);
            return globalThis.__progressSamples || [];
          })()`);
          const jumped = samples.find((sample) => {
            if (sample.status !== "loading" || !(sample.chunkIndex > 0) || !(sample.chunkCount > 1)) return false;
            const start = sample.chunkIndex / sample.chunkCount;
            const end = (sample.chunkIndex + 1) / sample.chunkCount;
            return sample.progress > (start + end) / 2;
          });
          const panel = panels.find(
            (view) => view && jumped && Number.isFinite(view.percent) && view.percent > jumped.progress * 100 - 8,
          );
          const path = save("bug-progress-jump.json", { armed, jumped, panel, panels, samples });
          if (jumped) await capture(popup.popup, "bug-progress-jump-popup.png").catch(() => {});
          return {
            ok: Boolean(jumped),
            detail: jumped
              ? `part ${jumped.chunkIndex + 1} of ${jumped.chunkCount} showed ${Math.round(jumped.progress * 100)}% while loading${panel ? `, popup bar ${panel.percent}%` : ""}`
              : `no overshoot in ${samples.map((sample) => `${sample.status}:${sample.chunkIndex}:${Number(sample.progress).toFixed(2)}`).slice(-12).join(" ")}`,
            evidence: path,
          };
        } finally {
          await popup.close();
        }
      },
    },
    {
      name: "jump-keeps-old-audio",
      bug: "Jumping ahead keeps the old audio playing with Pause disabled and the highlight stuck",
      async run() {
        await applySettings({ chunkChars: 260, rate: 1, autoScroll: false, clickToJump: true });
        await navigate("far-jump.html?jump=1");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word && sample.time > 0.12, 8000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.word}` };
        await setTiming({ base: 1600, perChar: 0, timestamps: 0 });
        const popup = await openPopup();
        try {
          await sleep(150);
          const before = await rich();
          const click = await clickParagraph("p15");
          if (!click?.ok) return { ok: false, detail: `click failed ${JSON.stringify(click)}` };
          const samples = [];
          for (let i = 0; i < 12; i += 1) {
            const reader = await rich();
            const panel = await popupView(popup.popup).catch(() => null);
            samples.push({ reader, panel });
            await sleep(90);
          }
          const speaking = samples.filter(
            (sample) =>
              sample.reader.status === "loading" &&
              sample.reader.paused === false &&
              sample.reader.time > before.time + 0.08,
          );
          const stuck = speaking.length > 0 && speaking.every((sample) => sample.reader.word === before.word);
          const pauseLocked = speaking.some((sample) => sample.panel?.toggleDisabled === true && sample.panel?.state === "loading");
          const path = save("bug-jump-old-audio.json", { before, click, stuck, pauseLocked, speaking, samples });
          if (speaking.length) {
            await capture(article, "bug-jump-old-audio-page.png").catch(() => {});
            await capture(popup.popup, "bug-jump-old-audio-popup.png").catch(() => {});
          }
          const reproduced = speaking.length >= 2 && stuck && pauseLocked;
          return {
            ok: reproduced,
            detail: reproduced
              ? `still saying "${before.word}" for ${speaking.length} samples while Loading, Pause disabled`
              : `speaking ${speaking.length}, stuck ${stuck}, pause locked ${pauseLocked}, words ${samples.map((sample) => sample.reader.word).join("|")}`,
            evidence: path,
          };
        } finally {
          await popup.close();
        }
      },
    },
    {
      name: "second-tab-during-jump",
      bug: "Starting a read in another tab does not stop audio left playing by a jump",
      async run() {
        await applySettings({ chunkChars: 260, rate: 1, autoScroll: false, clickToJump: true });
        await navigate("far-jump.html?tabs=1");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.12, 8000);
        if (playing.status !== "playing") return { ok: false, detail: `first tab did not start ${playing.status}` };
        await setTiming({ base: 900, perChar: 6, timestamps: 0 });

        const url = `http://127.0.0.1:${PAGE_PORT}/tiny.html?tabs=1`;
        const beforeIds = await tabIds();
        const created = await browser.send("Target.createTarget", { url });
        const info = await findTarget((target) => target.type === "page" && target.url.startsWith(url), "second tab");
        const session = await new Session(info.webSocketDebuggerUrl).open();
        await session.send("Page.enable");
        await session.send("Runtime.enable");
        await attachConsole(session, "second-tab");
        try {
          const readyDeadline = Date.now() + 8000;
          while (Date.now() < readyDeadline) {
            const ready = await session.evaluate(`document.readyState === "complete"`).catch(() => false);
            if (ready) break;
            await sleep(100);
          }
          const afterIds = await tabIds();
          const tabId = afterIds.find((id) => !beforeIds.includes(id));
          if (!tabId) return { ok: false, detail: `no tab id among ${afterIds.join(",")}` };
          await ui.evaluate(
            `chrome.runtime.sendMessage(${JSON.stringify({ type: "getTabState", tabId })})`,
          );
          const world = await isolatedOn(session);
          await session.evaluate(AUDIO_PATCH, world);
          const atClick = await rich();
          const click = await clickParagraph("p15");
          if (!click?.ok) return { ok: false, detail: `click failed ${JSON.stringify(click)}` };
          await ui.evaluate(
            `chrome.runtime.sendMessage(${JSON.stringify({
              type: "control",
              tabId,
              action: "start",
              args: { scope: "page", from: "start" },
            })})`,
          );
          const samples = [];
          let overlap = null;
          for (let i = 0; i < 28 && !overlap; i += 1) {
            const first = await rich();
            const second = await session.evaluate(RICH_PROBE, world);
            samples.push({ first, second });
            if (
              first.status === "loading" &&
              first.paused === false &&
              first.time > atClick.time + 0.05 &&
              second.status === "playing" &&
              second.paused === false &&
              second.time > 0.05
            ) {
              overlap = samples.at(-1);
            }
            await sleep(120);
          }
          let later = overlap;
          const follow = Date.now() + 4000;
          while (Date.now() < follow) {
            later = {
              first: await rich(),
              second: await session.evaluate(RICH_PROBE, world),
            };
            if (later.first.status === "playing" || later.first.status === "error" || later.first.status === "idle") break;
            await sleep(150);
          }
          const handedBack = later.second.status === "paused" && /another tab/i.test(later.second.notice || "");
          const path = save("bug-second-tab-during-jump.json", { atClick, overlap, handedBack, later, samples });
          return {
            ok: Boolean(overlap),
            detail: overlap
              ? `both audible (first still on "${overlap.first.word}", second "${overlap.second.word}")${handedBack ? "; the new tab was then paused for the other one" : ""}`
              : `no overlap; last first ${samples.at(-1)?.first.status}/${samples.at(-1)?.first.paused} second ${samples.at(-1)?.second.status}/${samples.at(-1)?.second.notice}`,
            evidence: path,
          };
        } finally {
          await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
          session.close();
          await activate();
        }
      },
    },
    {
      name: "popup-scope-overwritten",
      bug: "Choosing Selection in the popup is overwritten before Read runs",
      async run() {
        await applySettings();
        await navigate("article.html?scope=1");
        await evaluate(`(() => {
          const paragraph = document.querySelector("article p");
          const range = document.createRange();
          range.selectNodeContents(paragraph);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          setTimeout(() => {
            const end = performance.now() + 2800;
            while (performance.now() < end) {}
          }, 0);
          return selection.toString().slice(0, 48);
        })()`);
        await sleep(40);
        const popup = await openPopup();
        try {
          const deadline = Date.now() + 2000;
          let ready = false;
          while (Date.now() < deadline && !ready) {
            ready = await popup.popup
              .evaluate(`typeof document.querySelector("[data-scope='selection']")?.click === "function"`)
              .catch(() => false);
            if (!ready) await sleep(30);
          }
          if (!ready) return { ok: false, detail: "popup scope control never appeared" };
          await popup.popup.evaluate(`document.querySelector("[data-scope='selection']").click()`);
          const chosen = await popupView(popup.popup);
          const samples = [chosen];
          const untilLive = Date.now() + 4000;
          let live = chosen;
          while (Date.now() < untilLive) {
            live = await popupView(popup.popup);
            samples.push(live);
            if (live.source === "live") break;
            await sleep(40);
          }
          const path = save("bug-popup-scope.json", { chosen, live, samples });
          await capture(popup.popup, "bug-popup-scope.png").catch(() => {});
          const flipped = chosen.scope === "selection" && live.source === "live" && live.scope === "page";
          return {
            ok: flipped,
            detail: flipped
              ? `Selection stuck until the reader answered, then the control read ${live.scope} and the button said "${live.label}"`
              : `chosen ${chosen.scope}/${chosen.source}, live ${live.scope}/${live.source} "${live.label}"`,
            evidence: path,
          };
        } finally {
          await popup.close();
          const quiet = Date.now() + 4000;
          while (Date.now() < quiet) {
            const state = await article.evaluate(`document.readyState`).catch(() => "");
            if (state === "complete") break;
            await sleep(100);
          }
        }
      },
    },
    {
      name: "stop-during-jump-silences",
      async run() {
        await applySettings({ chunkChars: 260, autoScroll: false, clickToJump: true });
        await navigate("far-jump.html?stop=1");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.1, 8000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await setTiming({ base: 1500, perChar: 0, timestamps: 0 });
        const click = await clickParagraph("p15");
        if (!click?.ok) return { ok: false, detail: `click failed ${JSON.stringify(click)}` };
        await sleep(80);
        await control("stop");
        await sleep(350);
        const stopped = await rich();
        const at = stopped.time;
        await sleep(400);
        const later = await rich();
        const silent =
          stopped.status === "idle" &&
          later.status === "idle" &&
          later.paused !== false &&
          Math.abs(later.time - at) < 0.08;
        return {
          ok: silent,
          detail: silent
            ? "stop during a jump left the page idle and quiet"
            : `status ${stopped.status}->${later.status} paused ${later.paused} time ${at}->${later.time}`,
        };
      },
    },
    {
      name: "reload-mid-read-stops",
      async run() {
        await applySettings({ chunkChars: 2000 });
        await navigate("article.html?reload=1");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.1, 8000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await article.send("Page.reload", { ignoreCache: true });
        await refreshWorld();
        const seen = await probe();
        const quiet = (seen.status === "idle" || seen.status === "pending") && seen.paused !== false;
        return {
          ok: quiet,
          detail: quiet ? `after reload the page was ${seen.status}` : `after reload ${seen.status} paused ${seen.paused} time ${seen.time}`,
        };
      },
    },
  ];
}
