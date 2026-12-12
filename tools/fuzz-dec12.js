/**
 * Playback, popup, and settings scenarios for seed 20261212.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.55 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 14px; }
    a { color: #143d6b; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const paragraph = (id, token) =>
  `<p id="${id}">${token} The keeper checks the sluice, the brake, and the elm peg before the pond fills on this pass today.</p>`;

export const dec12Pages = new Map();

dec12Pages.set(
  "dec12-long.html",
  shell(
    "A long ledger",
    `<article id="story">
      <h1>How the ledger grew</h1>
      <p id="p0">STARTTOKEN The keeper checks the sluice and the brake, then <a id="jump-link" href="#p20">see the later peg</a> before the pond fills today.</p>
      ${Array.from({ length: 22 }, (_, index) => paragraph(`p${index + 1}`, `P${index + 1}TOKEN`)).join("\n")}
      ${paragraph("p20", "LATETOKEN")}
    </article>`,
  ),
);

dec12Pages.set(
  "dec12-live.html",
  shell(
    "A live page",
    `<article id="story">
      ${paragraph("p0", "LIVETOKEN")}
      ${paragraph("p1", "NEXTTOKEN")}
    </article>`,
  ),
);

export function dec12Scenarios(ctx) {
  const {
    KEY,
    applySettings,
    navigate,
    control,
    probe,
    until,
    sleep,
    setTiming,
    setFault,
    releaseHold,
    requests,
    save,
    capture,
    article,
    ui,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    evaluate,
    mulberry32,
    SEED,
    activate,
    refreshWorld,
  } = ctx;

  async function readPositions() {
    return ui.evaluate(`chrome.storage.local.get("readingPositions").then((stored) => stored.readingPositions || null)`);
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
      label: document.getElementById("toggle-label")?.textContent || "",
      resumeHidden: document.getElementById("resume")?.hidden ?? true,
      resumeLabel: document.getElementById("resume-label")?.textContent || "",
      stopDisabled: document.getElementById("stop")?.disabled ?? null,
      rate: document.getElementById("rate-value")?.textContent || "",
      width: document.getElementById("progress-bar")?.style.width || "",
      message: document.getElementById("message")?.textContent || "",
    }))()`);
  }

  function offersContinue(view) {
    return Boolean(view) && view.state === "idle" && (!view.resumeHidden || /continue/i.test(view.label || ""));
  }

  async function parkOffered() {
    await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.006 });
    await applySettings({ rate: 1, chunkChars: 800, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en" });
    await navigate("dec12-long.html");
    const started = await control("start", { scope: "page", from: "start" });
    if (!started?.state) return { ok: false, detail: "start failed" };
    const deep = await until(
      (sample) => sample.status === "playing" && sample.chunkIndex >= 1 && sample.time > 3,
      15000,
    );
    if (!(deep.status === "playing" && deep.chunkIndex >= 1)) {
      return { ok: false, detail: `never got past the opening (${deep.status} chunk ${deep.chunkIndex} t ${deep.time})` };
    }
    await control("pause");
    await sleep(300);
    const stored = await readPositions();
    const entry = stored && Object.values(stored).find((item) => item?.charIndex >= 400);
    if (!entry) return { ok: false, detail: `pause did not store an offered position ${JSON.stringify(stored)}` };
    await control("resume");
    const again = await until((sample) => sample.status === "playing" && sample.time > 0.05, 8000);
    if (again.status !== "playing") return { ok: false, detail: `resume stayed ${again.status}` };
    return { ok: true, entry };
  }

  async function stopFromOpeningPopup(repeat) {
    await activate();
    const created = await browser.send("Target.createTarget", { url: "about:blank", background: true });
    const info = await findTarget((target) => target.id === created.targetId, "popup");
    const popup = await new Session(info.webSocketDebuggerUrl).open();
    await popup.send("Page.enable");
    await popup.send("Runtime.enable");
    await attachConsole(popup, "popup");
    await popup.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const runtime = (globalThis.browser || globalThis.chrome).runtime;
        const send = runtime.sendMessage.bind(runtime);
        runtime.sendMessage = (message, ...args) => {
          const pending = send(message, ...args);
          if (message && message.type === "getTabState") send({ type: "control", action: "stop" });
          return pending;
        };
      })();`,
    });
    await popup.send("Page.navigate", { url: `chrome-extension://${extensionId()}/popup/popup.html` });
    const seen = [];
    try {
      for (let i = 0; i < 40; i += 1) {
        const view = await popupView(popup);
        seen.push(view);
        if (offersContinue(view)) break;
        if (view.state === "idle" && i > 8) break;
        await sleep(40);
      }
      const shot = await capture(popup, `dec12-stop-offers-continue-${repeat}.png`);
      return { seen, shot, settled: seen.at(-1) ?? null, sawContinue: seen.some(offersContinue) };
    } finally {
      await browser.send("Target.closeTarget", { targetId: created.targetId }).catch(() => {});
      popup.close();
    }
  }

  async function overlapStop(delayMs) {
    return ui.evaluate(`new Promise((resolve) => {
      let late = null;
      let stopped = null;
      let left = 2;
      const finish = () => { if (--left === 0) resolve({ late, stopped }); };
      chrome.runtime.sendMessage({ type: "getTabState" }, (value) => { late = value; finish(); });
      setTimeout(() => {
        chrome.runtime.sendMessage({ type: "control", action: "stop" }, (value) => { stopped = value; finish(); });
      }, ${delayMs});
    })`);
  }

  return [
    {
      name: "dec12-stop-offers-continue",
      async run(repeat) {
        const parked = await parkOffered();
        if (!parked.ok) return parked;
        const hooked = await stopFromOpeningPopup(repeat);
        const attempts = [];
        let hit = hooked?.sawContinue
          ? { delayMs: 0, lateResume: { percent: 0.25 }, from: "popup" }
          : null;
        if (!hit) {
          await parkOffered();
        }
        for (const delayMs of hit ? [] : [0, 5, 15, 30, 45]) {
          await activate();
          if (hit) break;
          const race = await overlapStop(delayMs);
          const late = race?.late?.state ?? null;
          const stopped = race?.stopped?.state ?? null;
          const row = {
            delayMs,
            lateStatus: late?.status ?? null,
            lateResume: late?.resume ?? null,
            stopStatus: stopped?.status ?? null,
            stopResume: stopped?.resume ?? null,
          };
          attempts.push(row);
          const lied = late?.status === "idle" && late?.resume && !stopped?.resume;
          if (lied) hit = row;
          if (late?.status !== "idle") {
            await control("start", { scope: "page", from: "resume" });
            await until((sample) => sample.status === "playing" || sample.status === "paused", 8000);
            if ((await probe()).status !== "playing") await control("resume");
            await until((sample) => sample.status === "playing", 8000);
          } else if (!hit) {
            await control("start", { scope: "page", from: "start" });
            const restarted = await until(
              (sample) => sample.status === "playing" && sample.chunkIndex >= 1 && sample.time > 3,
              15000,
            );
            if (restarted.status !== "playing") break;
            await control("pause");
            await sleep(200);
            await control("resume");
            await until((sample) => sample.status === "playing", 8000);
          }
        }
        await sleep(200);
        const shown = hooked?.seen?.find(offersContinue) ?? hooked?.settled ?? null;
        const path = save(`dec12-stop-offers-continue-${repeat}.json`, {
          seed: SEED,
          repeat,
          parked: parked.entry,
          hooked: { settled: hooked?.settled ?? null, sawContinue: hooked?.sawContinue ?? false, shot: hooked?.shot ?? "" },
          attempts,
          hit,
        });
        // The overlap loop below pauses again when the popup did not offer
        // Continue, so storage at the end is not the position Stop forgot.
        const reproduced = Boolean(hooked?.sawContinue) || Boolean(hit && hit.lateResume && hit.from !== "popup");
        const percent = shown?.resumeLabel?.match(/(\d+)%/)?.[1]
          ?? (hit?.lateResume ? String(Math.round(hit.lateResume.percent * 100)) : "?");
        return {
          ok: !reproduced,
          detail: reproduced
            ? `after Stop the panel offered Continue (${shown?.label || "state"}, left off ${percent}%)`
            : `after Stop the panel said ${hooked?.settled?.label || "Read"} (${hooked?.settled?.state || "idle"}) and the late read did not offer the forgotten position`,
          evidence: path,
        };
      },
    },
    {
      name: "dec12-rate-pitch-and-stop",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 13);
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ rate: 1, chunkChars: 500 });
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const rates = [0.5, 3, 1.5, 2, 0.75];
        for (const rate of rates) {
          await control("setRate", { rate });
          await sleep(120 + Math.floor(random() * 80));
          const seen = await probe();
          const pitchOk = seen.playback?.pitchPreserving === true
            && Math.abs((seen.playback?.rate ?? 0) - rate) < 0.01
            && seen.rates.every((value) => value === 1);
          if (!pitchOk || seen.status === "error") {
            return { ok: false, detail: `rate ${rate} pitch ${JSON.stringify(seen.playback)} rates ${seen.rates} ${seen.error}` };
          }
          if (seen.word && !/[\w\u0600-\u06FF]/.test(seen.word)) {
            return { ok: false, detail: `highlight left the words at ${rate}x ("${seen.word}")` };
          }
        }
        const asked = await requests();
        const speedOk = asked.every((entry) => entry.speed === 1 && entry.sampleRate === 24000);
        if (!speedOk) return { ok: false, detail: `request speeds ${asked.map((entry) => entry.speed).join(",")}` };
        await control("stop");
        await sleep(250);
        const stopped = await probe();
        await sleep(400);
        const later = await probe();
        const silent = stopped.status === "idle" && later.paused !== false && Math.abs(later.time - stopped.time) < 0.05;
        const session = await evaluate(`navigator.mediaSession?.playbackState || ""`);
        const audible = await evaluate(`(globalThis.__audios || []).filter((audio) => audio && !audio.paused && !audio.ended).length`);
        const ok = silent && session === "none" && audible === 0 && !String(stopped.error || "").includes(KEY);
        return {
          ok,
          detail: ok
            ? `pitch held through ${rates.join(" ")} and Stop went quiet`
            : `status ${later.status} paused ${later.paused} session ${session} audible ${audible}`,
        };
      },
    },
    {
      name: "dec12-pause-rate-resume",
      async run() {
        await setTiming({ charSeconds: 0.03 });
        await applySettings({ rate: 1, chunkChars: 900 });
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word && sample.time > 0.4);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const word = playing.word;
        // The media clock is seconds of the file in the element. Away from 1×
        // that file is pre-stretched, so the original-audio place is the file
        // clock times the stretch.
        const place = (sample) => sample.time * (sample.playback?.stretchedRate || 1);
        const at = place(playing);
        await control("pause");
        await control("setRate", { rate: 2.5 });
        await sleep(700);
        const held = await probe();
        const shifted = Math.abs(place(held) - at);
        if (held.status !== "paused" || shifted > 0.35) {
          return { ok: false, detail: `pause drifted ${at.toFixed(3)} -> ${place(held).toFixed(3)} file ${held.time} (${held.status})` };
        }
        await control("resume");
        const again = await until((sample) => sample.status === "playing" && place(sample) > at + 0.05);
        const pitchOk = again.playback?.pitchPreserving === true && again.rates.every((rate) => rate === 1);
        const ok = again.status === "playing" && pitchOk && Math.abs((again.playback?.rate ?? 0) - 2.5) < 0.01;
        return {
          ok,
          detail: ok
            ? `resumed near "${word}" at ${again.playback?.rate}x with pitch held`
            : `status ${again.status} rate ${again.playback?.rate} pitch ${again.playback?.pitchPreserving} word ${again.word} shift ${shifted.toFixed(3)}`,
        };
      },
    },
    {
      name: "dec12-hang-stop-stays-quiet",
      async run() {
        await setFault("hang", 4);
        await applySettings({ chunkChars: 2000 });
        await navigate("article.html");
        const started = await control("start", { scope: "page", from: "start" });
        if (started?.state?.status !== "loading") {
          return { ok: false, detail: `wanted loading, got ${started?.state?.status}` };
        }
        await control("stop");
        await releaseHold();
        await sleep(800);
        const seen = await probe();
        const audible = await evaluate(`(globalThis.__audios || []).filter((audio) => audio && !audio.paused && !audio.ended).length`);
        const leaked = String(seen.error || "").includes(KEY);
        const ok = seen.status === "idle" && audible === 0 && !leaked;
        return {
          ok,
          detail: ok ? "a late response after Stop stayed silent" : `status ${seen.status} audible ${audible} ${seen.error || ""}`,
        };
      },
    },
    {
      name: "dec12-cache-replays",
      async run() {
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ chunkChars: 400 });
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" && sample.chunkIndex >= 1, 10000);
        await sleep(400);
        const before = (await requests()).length;
        if (before < 1) return { ok: false, detail: "nothing was fetched" };
        await control("stop");
        await sleep(200);
        await control("start", { scope: "page", from: "start" });
        const again = await until((sample) => sample.status === "playing" && sample.word, 8000);
        await sleep(500);
        const made = (await requests()).length - before;
        const ok = again.status === "playing" && made === 0;
        return {
          ok,
          detail: ok ? `second read replayed ${before} cached chunks` : `status ${again.status} new requests ${made}`,
        };
      },
    },
    {
      name: "dec12-reload-popup-idle",
      async run(repeat) {
        await applySettings();
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" && sample.word);
        await article.send("Page.reload", { ignoreCache: true });
        await refreshWorld();
        const seen = await until((sample) => sample.status === "idle" || sample.status === "error" || sample.status === "playing", 8000);
        const opened = await openPopup();
        let view = null;
        try {
          const deadline = Date.now() + 2500;
          while (Date.now() < deadline) {
            view = await popupView(opened.popup);
            if (view.state && view.state !== "pending") break;
            await sleep(50);
          }
          await sleep(400);
          view = await popupView(opened.popup);
          if (view.state === "playing" || view.state === "loading") {
            await capture(opened.popup, `dec12-reload-popup-${repeat}.png`);
          }
        } finally {
          await opened.close();
        }
        const page = await probe();
        const ok = page.status !== "playing" && view?.state !== "playing" && view?.state !== "loading";
        const path = save(`dec12-reload-popup-${repeat}.json`, { seen, view, page });
        return {
          ok,
          detail: ok ? `after reload the panel said ${view?.state}` : `page ${page.status} popup ${view?.state} ${view?.label}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec12-popup-progress",
      async run(repeat) {
        await setTiming({ charSeconds: 0.04 });
        await applySettings({ rate: 2, chunkChars: 900, autoScroll: false });
        await navigate("dec12-long.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.2);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        const opened = await openPopup();
        try {
          let view = null;
          for (let i = 0; i < 30; i += 1) {
            view = await popupView(opened.popup);
            if (view.state === "playing") break;
            await sleep(50);
          }
          const first = Number.parseFloat(view.width) || 0;
          let second = first;
          const moveBy = Date.now() + 2000;
          while (Date.now() < moveBy && !(second > first + 0.5)) {
            await sleep(100);
            const mid = await popupView(opened.popup);
            second = Number.parseFloat(mid.width) || 0;
          }
          await opened.popup.evaluate(`document.getElementById("toggle").click()`);
          await sleep(250);
          const paused = await popupView(opened.popup);
          const frozenAt = Number.parseFloat(paused.width) || 0;
          await sleep(600);
          const still = await popupView(opened.popup);
          const frozen = Number.parseFloat(still.width) || 0;
          const reader = await probe();
          const moved = second > first + 0.5;
          const held = paused.state === "paused" && Math.abs(frozen - frozenAt) < 0.6 && reader.status === "paused";
          const agrees = paused.state === reader.status;
          const path = save(`dec12-popup-progress-${repeat}.json`, { first, second, paused, still, reader });
          if (!(moved && held && agrees)) await capture(opened.popup, `dec12-popup-progress-${repeat}.png`);
          const ok = moved && held && agrees && !paused.message.includes(KEY);
          return {
            ok,
            detail: ok
              ? `bar moved ${first}% to ${second}% and froze at ${frozen}% while paused`
              : `widths ${first} -> ${second}, paused ${paused.state}/${frozenAt} -> ${frozen}, reader ${reader.status}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec12-voice-and-language",
      async run() {
        await setTiming({ charSeconds: 0.02 });
        await applySettings({ voiceId: "eve", language: "en", chunkChars: 180 });
        await navigate("dec12-long.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.chunkIndex === 0);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await ui.evaluate(`chrome.storage.local.set({ voiceId: "ara", language: "ja" })`);
        await control("settingsChanged");
        const next = await until((sample) => sample.chunkIndex >= 1 && sample.status === "playing", 12000);
        const asked = await requests();
        const later = asked.filter((entry) => entry.text.includes("P2TOKEN") || entry.text.includes("P3TOKEN") || entry.text.includes("P4TOKEN"));
        const switched = later.length > 0 && later.every((entry) => entry.voiceId === "ara" && entry.language === "ja");
        const first = asked[0];
        const kept = first?.voiceId === "eve" && first?.language === "en";
        const ok = next.status === "playing" && kept && switched && next.playback?.pitchPreserving === true;
        const path = save("dec12-voice-language.json", {
          status: next.status,
          error: next.error,
          voices: asked.map((entry) => ({ voice: entry.voiceId, language: entry.language, head: entry.head })),
        });
        return {
          ok,
          detail: ok
            ? "the open chunk kept eve/en and the next chunk asked for ara/ja"
            : `status ${next.status} ${next.error || ""} first ${first?.voiceId}/${first?.language} later ${later.map((entry) => entry.voiceId + "/" + entry.language).join(",") || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec12-link-and-double-click",
      async run() {
        await setTiming({ charSeconds: 0.03 });
        await applySettings({ clickToJump: true, autoScroll: false, chunkChars: 2500 });
        await navigate("dec12-long.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const before = (await requests()).length;
        const link = await evaluate(`(() => {
          const node = document.getElementById("jump-link");
          const rect = node.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        })()`);
        await article.send("Input.dispatchMouseEvent", {
          type: "mousePressed", x: link.x, y: link.y, button: "left", buttons: 1, clickCount: 1,
        });
        await article.send("Input.dispatchMouseEvent", {
          type: "mouseReleased", x: link.x, y: link.y, button: "left", buttons: 0, clickCount: 1,
        });
        await sleep(400);
        const afterLink = await probe();
        const hash = await evaluate(`location.hash`);
        const linkMoved = afterLink.chunkIndex !== playing.chunkIndex || (afterLink.word && afterLink.word.includes("LATETOKEN"));
        const point = await evaluate(`(() => {
          const node = document.getElementById("p1");
          const rect = node.getBoundingClientRect();
          return { x: rect.left + 24, y: rect.top + Math.min(10, rect.height / 2) };
        })()`);
        await article.send("Input.dispatchMouseEvent", {
          type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 2,
        });
        await article.send("Input.dispatchMouseEvent", {
          type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 2,
        });
        await sleep(350);
        const afterDouble = await probe();
        const made = (await requests()).length - before;
        const ok = hash === "#p20" && !linkMoved && afterLink.status === "playing"
          && afterDouble.status === "playing"
          && afterDouble.chunkIndex === afterLink.chunkIndex
          && made === 0;
        return {
          ok,
          detail: ok
            ? "the link followed the hash and neither click moved the read"
            : `hash ${hash} link chunk ${playing.chunkIndex}->${afterLink.chunkIndex} word ${afterLink.word} double ${afterDouble.chunkIndex} requests ${made}`,
        };
      },
    },
    {
      name: "dec12-wheel-releases-follow",
      async run(repeat) {
        await setTiming({ charSeconds: 0.012 });
        await applySettings({ autoScroll: true, rate: 1, chunkChars: 220 });
        await navigate("dec12-long.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const deadline = Date.now() + 8000;
        let beforeWheel = await evaluate(`window.scrollY`);
        while (Date.now() < deadline && beforeWheel < 80) {
          await sleep(200);
          beforeWheel = await evaluate(`window.scrollY`);
        }
        if (!(beforeWheel > 40)) {
          return { ok: false, detail: `follow never moved the page (${beforeWheel})` };
        }
        await article.send("Input.dispatchMouseEvent", {
          type: "mouseWheel", x: 200, y: 200, deltaX: 0, deltaY: -600,
        });
        await sleep(200);
        const parked = await evaluate(`window.scrollY`);
        await sleep(900);
        const later = await evaluate(`window.scrollY`);
        const still = await probe();
        const yanked = Math.abs(later - parked) > 80;
        const path = save(`dec12-wheel-follow-${repeat}.json`, { beforeWheel, parked, later, status: still.status, word: still.word });
        const ok = !yanked && still.status === "playing" && still.word;
        return {
          ok,
          detail: ok
            ? `after the wheel the page stayed at ${Math.round(later)} while "${still.word}" kept going`
            : `scroll ${beforeWheel} -> ${parked} -> ${later}, status ${still.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec12-loading-cursor-and-append",
      async run() {
        await setTiming({ base: 900, perChar: 0, timestamps: 0, charSeconds: 0.02 });
        await applySettings({ clickToJump: true, chunkChars: 2000 });
        await navigate("dec12-live.html");
        const started = await control("start", { scope: "page", from: "start" });
        if (started?.state?.status !== "loading") {
          return { ok: false, detail: `wanted loading, got ${started?.state?.status}` };
        }
        const point = await evaluate(`(() => {
          const rect = document.querySelector("article p").getBoundingClientRect();
          return { x: rect.left + 20, y: rect.top + 8 };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
        await sleep(200);
        const cursor = await evaluate(`(() => {
          const under = document.elementFromPoint(${Math.round(point.x)}, ${Math.round(point.y)});
          return { cursor: under ? getComputedStyle(under).cursor : "", marked: document.querySelectorAll("[data-read-aloud-jump]").length };
        })()`);
        const playing = await until((sample) => sample.status === "playing" && sample.word, 8000);
        const before = (await requests()).length;
        await evaluate(`(() => {
          const article = document.getElementById("story");
          for (let i = 0; i < 40; i += 1) {
            const p = document.createElement("p");
            p.textContent = "ADDTOKEN " + i + " extra lines arrive under the story while the voice is already going.";
            article.append(p);
          }
          document.getElementById("p1").remove();
        })()`);
        await sleep(700);
        const after = await probe();
        const made = (await requests()).length - before;
        const text = (await requests()).map((entry) => entry.text).join("\n");
        const ok = cursor.cursor === "pointer" && cursor.marked > 0
          && playing.status === "playing"
          && after.status === "playing"
          && made === 0
          && !text.includes("ADDTOKEN")
          && after.playback?.pitchPreserving === true;
        return {
          ok,
          detail: ok
            ? "loading showed the hand, and appended lines did not start new requests"
            : `cursor ${cursor.cursor}/${cursor.marked} then ${after.status} requests +${made} add ${text.includes("ADDTOKEN")}`,
        };
      },
    },
    {
      name: "dec12-skip-burst-and-navigate",
      async run(repeat) {
        const random = mulberry32(SEED + 90 + repeat);
        await setTiming({ charSeconds: 0.015 });
        await applySettings({ chunkChars: 160, rate: 1.25 });
        await navigate("dec12-long.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const before = (await requests()).length;
        for (let i = 0; i < 8; i += 1) {
          const delta = random() < 0.7 ? 1 : -1;
          await control("skipSentence", { delta });
          await sleep(40);
        }
        await sleep(600);
        const skipped = await probe();
        const made = (await requests()).length - before;
        if (skipped.status === "error" || made > 12) {
          return { ok: false, detail: `skip burst ${skipped.status} ${skipped.error || ""} requests ${made}` };
        }
        const audibleBefore = await evaluate(`(globalThis.__audios || []).filter((audio) => audio && !audio.paused && !audio.ended).length`);
        await navigate("empty.html");
        await sleep(500);
        const landed = await probe();
        const audible = await evaluate(`(globalThis.__audios || []).filter((audio) => audio && !audio.paused && !audio.ended).length`);
        const ok = landed.status !== "playing" && audible === 0 && skipped.playback?.pitchPreserving !== false;
        const path = save(`dec12-skip-navigate-${repeat}.json`, { skipped, made, audibleBefore, landed, audible });
        return {
          ok,
          detail: ok
            ? `eight skips stayed ${skipped.status} (${made} requests) and navigation silenced the audio`
            : `after skip ${skipped.status}, after nav ${landed.status} audible ${audible}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec12-popup-reopen-and-key",
      async run(repeat) {
        await setTiming({ charSeconds: 0.03 });
        await applySettings({ rate: 1.5 });
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" && sample.word);
        const first = await openPopup();
        let during = null;
        try {
          for (let i = 0; i < 20; i += 1) {
            during = await popupView(first.popup);
            if (during.state === "playing") break;
            await sleep(40);
          }
        } finally {
          await first.close();
        }
        const still = await probe();
        const second = await openPopup();
        let again = null;
        try {
          for (let i = 0; i < 20; i += 1) {
            again = await popupView(second.popup);
            if (again.state && again.state !== "pending") break;
            await sleep(40);
          }
          await sleep(200);
          again = await popupView(second.popup);
        } finally {
          await second.close();
        }
        await ui.evaluate(`chrome.storage.local.set({ apiKey: "" })`);
        await navigate("empty.html");
        const missing = await control("start", { scope: "page", from: "start" });
        const leaked = JSON.stringify(missing).includes(KEY) || String(missing?.state?.error || "").includes(KEY);
        const reader = await probe();
        const ok = during?.state === "playing"
          && still.status === "playing"
          && again?.state === "playing"
          && Math.abs((reader.rate ?? 0) - 1.5) < 0.01
          && missing?.state?.status === "error"
          && !leaked;
        const path = save(`dec12-popup-reopen-${repeat}.json`, { during, again, still: still.status, missing: missing?.state, leaked });
        return {
          ok,
          detail: ok
            ? "reopening the popup kept Playing, and a missing key stayed redacted"
            : `popup ${during?.state} then ${again?.state}, reader ${still.status}, missing ${missing?.state?.status} leak ${leaked}`,
          evidence: path,
        };
      },
    },
  ];
}
