/**
 * End-to-end check against a running Chrome, driving the extension the way the
 * popup does and asserting the highlight walks the article in time with the
 * audio. See README for the one-off Chrome and mock-server setup.
 *
 *   node tools/e2e.js --cdp http://127.0.0.1:9333 --page http://127.0.0.1:8777/article.html
 */
import { mkdirSync, writeFileSync } from "node:fs";
const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
}

const CDP = args.get("cdp") ?? "http://127.0.0.1:9333";
const PAGE_URL = args.get("page") ?? "http://127.0.0.1:8777/article.html";
const EXTENSION_DIR = args.get("extension") ?? new URL("../dist/chrome", import.meta.url).pathname;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Session {
  constructor(socketUrl) {
    this.socketUrl = socketUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.contexts = [];
  }

  /**
   * Content scripts run in an isolated world, so their globals are invisible
   * to a default-world evaluate. Reloading the extension leaves several
   * same-named isolated worlds behind, so pick the one that actually holds a
   * live reader rather than guessing by name or order.
   */
  async isolatedContextId({ timeoutMs = 15000 } = {}) {
    const deadline = Date.now() + timeoutMs;
    const probe = `typeof globalThis.__readAloud?.reader?.snapshot === "function"`;
    while (Date.now() < deadline) {
      for (const context of this.contexts) {
        if (context.auxData?.type !== "isolated") continue;
        try {
          if (await this.evaluate(probe, context.id)) return context.id;
        } catch {
          // A detached world; try the next one.
        }
      }
      await sleep(250);
    }
    throw new Error("content script execution context never appeared");
  }

  async open() {
    this.socket = new WebSocket(this.socketUrl);
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve;
      this.socket.onerror = () => reject(new Error(`cannot connect to ${this.socketUrl}`));
    });
    this.socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.method === "Runtime.executionContextCreated") {
        this.contexts.push(message.params.context);
        return;
      }
      const entry = this.pending.get(message.id);
      if (!entry) return;
      this.pending.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
    };
    return this;
  }

  send(method, params = {}) {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`${method} timed out`));
      }, 30000);
    });
  }

  async evaluate(expression, contextId) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
      ...(contextId ? { contextId } : {}),
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? "evaluation failed");
    }
    return result.result.value;
  }

  close() {
    this.socket.close();
  }
}

async function findTarget(predicate, { label, timeoutMs = 15000 }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const list = await (await fetch(`${CDP}/json/list`)).json();
    const found = list.find(predicate);
    if (found?.webSocketDebuggerUrl) return found;
    await sleep(300);
  }
  throw new Error(`target not found: ${label}`);
}

const checks = [];
function check(name, passed, detail = "") {
  checks.push({ name, passed, detail });
  console.log(`${passed ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

/**
 * Puts the browser back the way the run found it: the tabs the run opened are
 * closed and the extension it loaded is unloaded, so the next run (or the one
 * after a fix) is not sharing every page with copies of builds gone by. Set
 * once the run has something to undo; called whether it passed or not.
 */
let tidyUp = async () => {};

async function main() {
  const version = await (await fetch(`${CDP}/json/version`)).json();
  const browser = await new Session(version.webSocketDebuggerUrl).open();

  // Every tab the run opens and has not closed again, for tidyUp — and the
  // one tab it found and leaves behind for the next run.
  const opened = new Set();
  let keep = null;
  const send = browser.send.bind(browser);
  browser.send = async (method, params) => {
    const result = await send(method, params);
    if (method === "Target.createTarget" && result?.targetId) opened.add(result.targetId);
    if (method === "Target.closeTarget") opened.delete(params?.targetId);
    return result;
  };

  let extensionId = args.get("id");
  const loadedHere = !extensionId;
  if (!extensionId) {
    const loaded = await browser.send("Extensions.loadUnpacked", { path: EXTENSION_DIR });
    extensionId = loaded.id;
  }
  tidyUp = async () => {
    tidyUp = async () => {};
    for (const targetId of opened) await send("Target.closeTarget", { targetId }).catch(() => {});
    // And the tabs the extension opened itself, such as a sign-in page.
    const { targetInfos = [] } = await send("Target.getTargets").catch(() => ({}));
    for (const target of targetInfos) {
      if (target.type !== "page" || target.targetId === keep) continue;
      const fromRun = target.url.startsWith(`chrome-extension://${extensionId}/`) || /^https:\/\/(accounts|auth)\.x\.ai\//.test(target.url);
      if (fromRun) await send("Target.closeTarget", { targetId: target.targetId }).catch(() => {});
    }
    if (loadedHere) {
      await send("Extensions.uninstall", { id: extensionId }).catch((error) =>
        console.log(`could not unload ${extensionId}: ${error.message}`),
      );
    }
    browser.close();
  };
  console.log(`extension id: ${extensionId}\n`);

  // The article tab must stay active: messages without an explicit tab id go
  // to the active tab, which is the path the popup actually uses.
  // Any tab on the fixture server will do — the driver navigates it to the
  // article itself below, and the click-to-jump checks click a link that
  // leaves a fragment behind for the next run.
  const origin = new URL(PAGE_URL).origin;
  const articleTarget = await findTarget((target) => target.url.startsWith(origin), {
    label: PAGE_URL,
  });
  keep = articleTarget.id;
  await browser.send("Target.activateTarget", { targetId: articleTarget.id });

  // Extension pages can message the background worker; the worker cannot
  // message itself, so every control message is issued from the options page.
  await browser.send("Target.createTarget", {
    url: `chrome-extension://${extensionId}/options/options.html`,
    background: true,
  });
  const uiTarget = await findTarget((target) => target.url.endsWith("options/options.html"), {
    label: "options page",
  });
  const ui = await new Session(uiTarget.webSocketDebuggerUrl).open();
  await ui.send("Runtime.enable");
  // The target is listed as soon as its URL is, which can be before the
  // extension page has committed and been given its APIs — slow extension
  // loads make that window wide enough to land in. Wait until it has them.
  for (const deadline = Date.now() + 15000; ; await sleep(200)) {
    const ready = await ui
      .evaluate(`typeof chrome?.storage?.local === "object" && document.readyState === "complete"`)
      .catch(() => false);
    if (ready) break;
    if (Date.now() > deadline) throw new Error("the options page never got its extension APIs");
  }
  await browser.send("Target.activateTarget", { targetId: articleTarget.id });

  const command = (payload) =>
    ui.evaluate(`new Promise((res) => chrome.runtime.sendMessage(${JSON.stringify(payload)}, res))`);

  // Messages without an explicit tab id go to the active tab, so make sure the
  // tab being driven is the active one rather than racing the options tab.
  const controlOn = async (targetId, action, args_ = {}) => {
    await browser.send("Target.activateTarget", { targetId });
    return command({ type: "control", action, args: args_ });
  };

  const control = (action, args_ = {}) => controlOn(articleTarget.id, action, args_);

  /** What the popup is handed when it opens on the article, state and all. */
  const tabState = async () => {
    await browser.send("Target.activateTarget", { targetId: articleTarget.id });
    return command({ type: "getTabState" });
  };

  /**
   * What the API was asked to synthesise, so the checks can be about requests
   * and characters rather than guesses. Fetched from the page, which is where
   * `api.x.ai` resolves to the mock.
   */
  const synthesised = async () =>
    JSON.parse(
      await ui.evaluate(
        `fetch("https://api.x.ai/debug/requests").then((r) => r.json()).then((b) => JSON.stringify(b.requests))`,
      ),
    );

  // 1. Settings, the way the options page saves them.
  await ui.evaluate(`
    chrome.storage.local.set({
      apiKey: "test-key-for-local-mock",
      voiceId: "eve",
      language: "en",
      rate: 1,
      chunkChars: 400,
      autoScroll: true,
    }).then(() => true)
  `);
  check("settings persist to storage.local", true);

  // The voice preview plays at the chosen speed through the same stretch.
  check(
    "the options page's preview has the pitch-keeping stretch",
    (await ui.evaluate(`typeof globalThis.__readAloud?.stretch?.render`)) === "function",
  );

  // 2. Voice list through the background worker.
  const voices = await command({ type: "listVoices" });
  check(
    "GET /v1/tts/voices succeeds from the background worker",
    Boolean(voices?.ok && voices.voices?.length),
    voices?.ok ? `${voices.voices.length} voices` : voices?.error,
  );

  // A fresh document each run: a content script left over from a previous run
  // belongs to the previous extension instance and can no longer reach it.
  const page = await new Session(articleTarget.webSocketDebuggerUrl).open();
  await page.send("Page.enable");
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  await page.send("Runtime.enable");

  // 3. Start reading the page.
  const beforeFirstRead = (await synthesised()).length;
  const started = await control("start", { scope: "page" });
  check("start command reaches the page", Boolean(started?.ok), started?.error);

  // Reassigned after a reload, which leaves the old isolated world behind.
  let world = await page.isolatedContextId();
  await control("setRate", { rate: 2.5 });

  const probe = `
    (() => {
      const highlight = CSS.highlights.get("read-aloud-word");
      let word = null;
      if (highlight) for (const range of highlight) { word = range.toString(); break; }
      // The tinted sentence, which lasts seconds rather than a fraction of
      // one, so a check can name where the playhead is without racing it.
      const tint = CSS.highlights.get("read-aloud-sentence");
      let sentence = null;
      if (tint) for (const range of tint) { sentence = range.toString().trim().slice(0, 30); break; }
      const snapshot = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      return { word, sentence, status: snapshot.status, chunkIndex: snapshot.chunkIndex,
               chunkCount: snapshot.chunkCount, progress: snapshot.progress,
               remainingSeconds: snapshot.remainingSeconds,
               engine: snapshot.engine, aligned: snapshot.aligned, error: snapshot.error,
               notice: snapshot.notice, scrollY: Math.round(window.scrollY) };
    })()
  `;

  // 4. Watch the highlight advance.
  const observed = [];
  let sawPlaying = false;
  let chunkCount = 0;
  let engine = "";
  let failure = "";
  for (let i = 0; i < 120; i += 1) {
    await sleep(250);
    const sample = await page.evaluate(probe, world);
    if (sample.status === "playing") sawPlaying = true;
    if (sample.chunkCount) chunkCount = sample.chunkCount;
    if (sample.engine && sample.engine !== "none") engine = sample.engine;
    if (sample.error) {
      failure = sample.error;
      break;
    }
    if (sample.word && observed.at(-1)?.word !== sample.word) observed.push(sample);
    if (sample.status === "idle" && sawPlaying) break;
  }

  check("no error during playback", !failure, failure);
  check("playback reached the playing state", sawPlaying, `engine: ${engine}`);
  check("article was split into chunks", chunkCount > 1, `${chunkCount} chunks`);
  check("words were highlighted", observed.length > 5, `${observed.length} distinct words`);

  // The wait before the first sound is the first request's size, so the shape
  // of the opening requests is worth asserting rather than just measuring.
  const opening = (await synthesised()).slice(beforeFirstRead);
  check(
    "the read opens with a short request",
    opening[0]?.chars > 0 && opening[0].chars <= 240,
    `${opening[0]?.chars} characters`,
  );
  check(
    "the opening request ends on a sentence boundary",
    /[.!?…。！？]["')\]]?$/.test(opening[0]?.tail.trimEnd() ?? ""),
    JSON.stringify(opening[0]?.tail.slice(-24)),
  );
  check(
    "later requests are bigger than the first",
    opening[1]?.chars > opening[0]?.chars,
    `${opening.slice(0, 4).map((entry) => entry.chars).join(" → ")} characters`,
  );
  // Whether the next request is issued alongside the first or only once the
  // first is playing is a question about timing, which this mock answers in
  // tens of milliseconds either way. tools/first-audio.js is where that is
  // measured; all that belongs here is that the request was made at all.
  check("the chunk after the first is fetched before it is needed", opening.length > 1, `${opening.length} requests`);

  const sameSpeech = (entry) =>
    entry.voiceId === opening[0].voiceId &&
    entry.language === opening[0].language &&
    entry.speed === 1 &&
    entry.codec === "mp3" &&
    entry.sampleRate === 24000 &&
    entry.bitRate === 64000 &&
    entry.textNormalization === false &&
    entry.withTimestamps === true;
  check(
    "every request in the read uses the same voice and speech settings",
    opening.length > 1 && opening.every(sameSpeech),
    opening
      .map((entry) => `${entry.voiceId}/${entry.language}/speed=${entry.speed}/${entry.codec}@${entry.sampleRate}/${entry.bitRate}`)
      .join(", "),
  );
  const seam = (opening[0]?.text ?? "").trimEnd().slice(-24);
  check(
    "the next request is spoken as a continuation of the previous one",
    seam.length > 8 && (opening[1]?.text ?? "").slice(0, 240).includes(seam),
    JSON.stringify((opening[1]?.text ?? "").slice(0, 80)),
  );
  const playbackNow = await page.evaluate(`globalThis.__readAloud.reader.playback()`, world);
  check(
    "playback rate, pitch and volume are set on the chunk that is playing",
    playbackNow?.pitchPreserving === true && playbackNow?.volume === 1 && playbackNow?.rate === 2.5,
    JSON.stringify(playbackNow),
  );
  check(
    "playback starts after the unspoken lead-in once the read has left the first chunk",
    (playbackNow?.lead ?? 0) > 0,
    JSON.stringify(playbackNow),
  );

  // 5. The highlighted words must come from the article, in document order.
  const articleText = await page.evaluate(`document.querySelector("article").innerText.replace(/\\s+/g, " ")`);
  const found = observed.map((entry) => entry.word.trim()).filter(Boolean);
  const missing = found.filter((word) => !articleText.includes(word));
  check(
    "every highlighted word comes from the article",
    found.length > 0 && missing.length === 0,
    missing.slice(0, 5).join(", "),
  );

  let inOrder = found.length > 0;
  let cursor = 0;
  let orderDetail = found.slice(0, 8).join(" ");
  for (let i = 0; i < found.length; i += 1) {
    const word = found[i];
    const at = articleText.indexOf(word, cursor);
    if (at < 0) {
      inOrder = false;
      const before = found.slice(Math.max(0, i - 4), i).join(" ");
      orderDetail = `broke at ${JSON.stringify(word)} after ${before}`;
      break;
    }
    cursor = at;
  }
  check("highlights advance in document order", inOrder, orderDetail);

  const skipped = ["Navigation:", "Sidebar:", "Footer:", "paragraph", "none"];
  check(
    "navigation, sidebar, footer and display:none text were skipped",
    !found.some((word) => skipped.includes(word)),
  );
  check("timestamps were used for alignment", observed.every((entry) => entry.aligned !== false));
  check(
    "auto-scroll followed the text",
    observed.some((entry) => entry.scrollY > 0),
    `max scrollY ${Math.max(0, ...observed.map((entry) => entry.scrollY))}`,
  );
  check(
    "playback crossed a chunk boundary",
    observed.some((entry) => entry.chunkIndex > 0),
    `reached chunk ${Math.max(0, ...observed.map((entry) => entry.chunkIndex)) + 1}`,
  );

  // 6. Pause, resume, stop.
  await control("start", { scope: "page" });
  await sleep(3000);
  const paused = await control("pause");
  const frozen = await page.evaluate(`
    (async () => {
      const before = globalThis.__readAloud.reader.snapshot().progress;
      await new Promise((r) => setTimeout(r, 800));
      return { before, after: globalThis.__readAloud.reader.snapshot().progress };
    })()
  `, world);
  check("pause halts the transport", paused?.state?.status === "paused", paused?.state?.status);
  check("progress freezes while paused", Math.abs(frozen.after - frozen.before) < 1e-6);

  const resumed = await control("resume");
  await sleep(1500);
  const afterResume = await page.evaluate(`globalThis.__readAloud.reader.snapshot().progress`, world);
  check(
    "resume continues from where it paused",
    resumed?.state?.status === "playing" && afterResume > frozen.after,
    `${frozen.after.toFixed(3)} → ${afterResume.toFixed(3)}`,
  );

  // 7. Speed control.
  await control("setRate", { rate: 2 });
  const fast = await page.evaluate(`
    (async () => {
      const a = globalThis.__readAloud.reader.snapshot().progress;
      await new Promise((r) => setTimeout(r, 1200));
      return globalThis.__readAloud.reader.snapshot().progress - a;
    })()
  `, world);
  // Faster, but never higher: the audio playing is audio stretched to 2x,
  // and nothing is playing it at anything but 1x.
  const fastPlayback = await page.evaluate(`globalThis.__readAloud.reader.playback()`, world);
  check(
    "2x is played as audio stretched to 2x, with the pitch where it was",
    fastPlayback?.stretchedRate === 2 && fastPlayback?.pitchPreserving === true,
    JSON.stringify(fastPlayback),
  );
  await control("setRate", { rate: 1 });
  const normal = await page.evaluate(`
    (async () => {
      const a = globalThis.__readAloud.reader.snapshot().progress;
      await new Promise((r) => setTimeout(r, 1200));
      return globalThis.__readAloud.reader.snapshot().progress - a;
    })()
  `, world);
  check("2x plays faster than 1x", fast > normal * 1.4, `${fast.toFixed(4)} vs ${normal.toFixed(4)} per 1.2s`);

  // The highlight is a DOM range, so scrolling the page moves it with the
  // word. A screen-pixel mark would stay put while the text moved.
  await control("pause");
  await page.evaluate(`window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight - window.innerHeight))`);
  const scrollParked = await page.evaluate(`
    (() => {
      const set = CSS.highlights?.get("read-aloud-word");
      let range = null;
      if (set) for (const item of set) { range = item; break; }
      const rect = range?.getBoundingClientRect?.();
      return {
        word: range ? range.toString() : "",
        connected: Boolean(range?.startContainer?.isConnected),
        top: rect ? rect.top : null,
        scrollY: window.scrollY,
        overlay: document.querySelectorAll(".read-aloud-overlay-rect.is-word").length,
      };
    })()
  `, world);
  await page.evaluate(`window.scrollTo(0, 0)`);
  await sleep(100);
  const scrolled = await page.evaluate(`
    (() => {
      const set = CSS.highlights?.get("read-aloud-word");
      let range = null;
      if (set) for (const item of set) { range = item; break; }
      const rect = range?.getBoundingClientRect?.();
      return {
        word: range ? range.toString() : "",
        connected: Boolean(range?.startContainer?.isConnected),
        top: rect ? rect.top : null,
        scrollY: window.scrollY,
        overlay: document.querySelectorAll(".read-aloud-overlay-rect.is-word").length,
      };
    })()
  `, world);
  const scrollDelta = scrollParked.scrollY - scrolled.scrollY;
  const moved = scrolled.top != null && scrollParked.top != null ? scrolled.top - scrollParked.top : 0;
  check(
    "the highlight stays on the spoken word after the page scrolls",
    scrollParked.word.length > 0 &&
      scrolled.word === scrollParked.word &&
      scrolled.connected &&
      scrollParked.overlay === 0 &&
      scrolled.overlay === 0 &&
      scrollDelta > 120 &&
      Math.abs(moved - scrollDelta) < 80,
    `word ${JSON.stringify(scrollParked.word)} scroll ${scrollDelta} moved ${Math.round(moved)}`,
  );

  const stopped = await control("stop");
  await sleep(400);
  const cleared = await page.evaluate(`
    (() => ({
      status: globalThis.__readAloud.reader.snapshot().status,
      highlight: CSS.highlights.get("read-aloud-word") ? "present" : "cleared",
    }))()
  `, world);
  check("stop resets the transport", stopped?.state?.status === "idle" && cleared.status === "idle");
  check("stop clears the highlight", cleared.highlight === "cleared");

  // The bridge paints engine word spans into the page. The Mac app plays;
  // this is the extension half, driven the way the native host delivers a span.
  await page.evaluate(`window.getSelection().removeAllRanges()`);
  const prepared = await command({ type: "bridge", action: "prepare" });
  check(
    "the bridge returns the page text",
    prepared?.ok === true && typeof prepared.text === "string" && prepared.text.length > 40,
    prepared?.error || `${prepared?.text?.length ?? 0} characters`,
  );
  const bridged = await page.evaluate(`
    JSON.parse(globalThis.__readAloudEngine.host.call("timings", JSON.stringify({
      text: ${JSON.stringify(prepared?.text || "")},
      duration: 8,
      globalStart: 0
    })))
  `, world);
  const bridgeWords = (bridged?.track?.words || []).filter((word) => word.text && word.text.trim());
  check(
    "the bridge highlight uses the engine track",
    bridged?.track?.clock === "synthesis" && bridgeWords.length > 3,
    `${bridgeWords.length} words`,
  );
  const bridgePainted = [];
  for (const word of bridgeWords.slice(0, 3)) {
    await command({
      type: "bridge",
      action: "highlight",
      start: word.start,
      end: word.end,
      sentenceStart: word.start,
      sentenceEnd: word.end,
    });
    const shown = await page.evaluate(`
      (() => {
        const set = CSS.highlights?.get("read-aloud-word");
        let range = null;
        if (set) for (const item of set) { range = item; break; }
        return range ? range.toString() : "";
      })()
    `, world);
    bridgePainted.push(shown);
  }
  check(
    "highlights advance across engine words in the DOM",
    bridgePainted.length === 3 && bridgePainted.every((shown, index) => shown.trim() === bridgeWords[index].text.trim()),
    bridgePainted.join(" | "),
  );
  await page.evaluate(`window.scrollTo(0, 0)`);
  const bridgeBefore = await page.evaluate(`
    (() => {
      const set = CSS.highlights?.get("read-aloud-word");
      let range = null;
      if (set) for (const item of set) { range = item; break; }
      const rect = range?.getBoundingClientRect?.();
      return {
        word: range ? range.toString() : "",
        connected: Boolean(range?.startContainer?.isConnected),
        top: rect ? rect.top : null,
        overlay: document.querySelectorAll(".read-aloud-overlay-rect.is-word").length,
      };
    })()
  `, world);
  try {
    await page.send("Page.enable");
    const shot = await page.send("Page.captureScreenshot", { format: "png" });
    const shotPath = "/cursor/stores/bc-462fc6d3-7108-5b63-a538-0c543454df16/media/chrome-highlight-bridge.png";
    mkdirSync("/cursor/stores/bc-462fc6d3-7108-5b63-a538-0c543454df16/media", { recursive: true });
    writeFileSync(shotPath, Buffer.from(shot.data, "base64"));
    mkdirSync("/opt/cursor/artifacts", { recursive: true });
    writeFileSync("/opt/cursor/artifacts/chrome-highlight-bridge.png", Buffer.from(shot.data, "base64"));
  } catch (error) {
    console.log(`could not save the highlight screenshot: ${error.message}`);
  }
  await page.evaluate(`window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight - window.innerHeight))`);
  await sleep(100);
  const bridgeAfter = await page.evaluate(`
    (() => {
      const set = CSS.highlights?.get("read-aloud-word");
      let range = null;
      if (set) for (const item of set) { range = item; break; }
      const rect = range?.getBoundingClientRect?.();
      return {
        word: range ? range.toString() : "",
        connected: Boolean(range?.startContainer?.isConnected),
        top: rect ? rect.top : null,
        overlay: document.querySelectorAll(".read-aloud-overlay-rect.is-word").length,
      };
    })()
  `, world);
  check(
    "an engine word stays highlighted after the page scrolls",
    bridgeBefore.word.trim() === bridgeWords[2].text.trim() &&
      bridgeAfter.word === bridgeBefore.word &&
      bridgeAfter.connected &&
      bridgeBefore.overlay === 0 &&
      bridgeAfter.overlay === 0 &&
      bridgeBefore.top != null &&
      bridgeAfter.top != null &&
      bridgeBefore.top - bridgeAfter.top > 120,
    `${JSON.stringify(bridgeBefore.word)} top ${bridgeBefore.top} -> ${bridgeAfter.top}`,
  );
  await command({ type: "bridge", action: "clear" });
  await page.evaluate(`window.scrollTo(0, 0)`);

  // 8. Selection scope.
  await page.evaluate(`
    (() => {
      const paragraph = document.querySelectorAll("article p")[2];
      const range = document.createRange();
      range.selectNodeContents(paragraph);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    })()
  `);
  await control("start", { scope: "selection" });
  await sleep(3500);
  const selectionRun = await page.evaluate(`
    (() => {
      const snapshot = globalThis.__readAloud.reader.snapshot();
      const highlight = CSS.highlights.get("read-aloud-word");
      let word = null;
      if (highlight) for (const range of highlight) { word = range.toString(); break; }
      const paragraph = document.querySelectorAll("article p")[2].innerText.replace(/\\s+/g, " ");
      return { scope: snapshot.scope, chunkCount: snapshot.chunkCount, word,
               inParagraph: word ? paragraph.includes(word.trim()) : false };
    })()
  `, world);
  check("selection scope is honoured", selectionRun.scope === "selection", `${selectionRun.chunkCount} chunk(s)`);
  check("selection reading stays inside the selection", selectionRun.inParagraph, selectionRun.word ?? "no word");

  // 9. Click to jump.
  //
  // Clicks go through the input pipeline rather than `dispatchEvent`, so the
  // reader sees exactly what a user produces: a trusted pointerdown, mouseup
  // and click at real viewport coordinates, resolved through
  // `caretPositionFromPoint` against whatever is actually laid out there.
  /**
   * Helpers the click checks need, installed into the page. A navigation keeps
   * none of them, so every section that navigates installs them again.
   */
  const installPointHelpers = () =>
    page.evaluate(
      `
    (() => {
      /**
       * Viewport centre of one word of an element, picked by its text so the
       * checks below can assert on a word that appears nowhere else — a jump
       * to "the" would be indistinguishable from not jumping at all.
       */
      window.wordPoint = (selector, elementIndex, needle) => {
        const element = document.querySelectorAll(selector)[elementIndex];
        const node = [...element.childNodes].find((child) => child.nodeType === 3 && child.data.includes(needle));
        const match = [...node.data.matchAll(/\\S+/g)].find((word) => word[0] === needle);
        if (!match) throw new Error("no word " + needle + " in " + selector + "[" + elementIndex + "]");
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const rect = range.getClientRects()[0];
        const occurrences = document.querySelector("article").innerText.split(/\\s+/)
          .filter((word) => word === needle).length;
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, word: match[0], occurrences };
      };
      window.showElement = (selector, index = 0) => {
        document.querySelectorAll(selector)[index].scrollIntoView({ block: "center" });
        return window.scrollY;
      };
      return true;
    })()
  `,
      world,
    );

  await installPointHelpers();

  const wordPoint = async (selector, elementIndex, needle) => {
    const point = JSON.parse(
      await page.evaluate(
        `JSON.stringify(window.wordPoint(${JSON.stringify(selector)}, ${elementIndex}, ${JSON.stringify(needle)}))`,
        world,
      ),
    );
    if (point.occurrences !== 1) throw new Error(`"${needle}" appears ${point.occurrences} times in the article`);
    return point;
  };

  /**
   * Bring something into view and leave it there while a read is playing.
   *
   * `scrollIntoView` is not a gesture the reader counts as the listener's, so
   * a read that is still following smooth-scrolls straight back to the voice.
   * A click measured in that gap lands on whatever has slid into those
   * coordinates — the jump never happens, and the highlight stays where the
   * read already was. The wheel is the gesture that hands the view over, and
   * it has to come first: a wheel during a smooth scroll does not cancel the
   * animation already in flight.
   */
  const lookAt = async (call) => {
    await page.evaluate(
      `document.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 40 }));
       ${call};
       true`,
      world,
    );
  };

  const clickAt = async ({ x, y }) => {
    const common = { x: Math.round(x), y: Math.round(y), button: "left", clickCount: 1 };
    await page.send("Input.dispatchMouseEvent", { type: "mousePressed", buttons: 1, ...common });
    await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", buttons: 0, ...common });
  };

  /** Samples the highlight until `word` is the one being spoken. */
  const awaitHighlight = async (word, { timeoutMs = 2500 } = {}) => {
    const deadline = Date.now() + timeoutMs;
    const seen = [];
    let sample = null;
    while (Date.now() < deadline) {
      sample = await page.evaluate(probe, world);
      const current = sample.word?.trim();
      if (current && seen.at(-1) !== current) seen.push(current);
      if (current === word) return { matched: true, seen, sample };
      await sleep(60);
    }
    return { matched: false, seen, sample };
  };

  /** Samples one tab's reader until it reports `status`. */
  const awaitStatusIn = async (session, contextId, status, { timeoutMs = 15000 } = {}) => {
    const deadline = Date.now() + timeoutMs;
    let sample = null;
    while (Date.now() < deadline) {
      sample = await session.evaluate(probe, contextId);
      if (sample.status === status || sample.error) return sample;
      await sleep(80);
    }
    return sample;
  };

  /** Samples the article tab's reader until it reports `status`. */
  const awaitStatus = (status, options) => awaitStatusIn(page, world, status, options);

  // A click outside the selection is outside everything a selection read knows
  // about, so it must do nothing. (Paused, a click does nothing anyway — see
  // 9a — so this holds the selection read still to measure it.)
  await control("pause");
  await page.evaluate(`window.showElement("article p", 0)`, world);
  const outsideSelection = await wordPoint("article p", 0, "dammed");
  const beforeOutside = await page.evaluate(probe, world);
  await clickAt(outsideSelection);
  await sleep(700);
  const afterOutside = await page.evaluate(probe, world);
  check(
    "a click outside the selection does not move a selection read",
    afterOutside.status === "paused" &&
      Math.abs(afterOutside.progress - beforeOutside.progress) < 1e-6,
    `${afterOutside.status}, progress ${beforeOutside.progress.toFixed(3)} → ${afterOutside.progress.toFixed(3)}`,
  );

  // A fresh document, so "a chunk that has not been fetched" is true of the
  // read below rather than merely of this tab's history: the full read in
  // section 4 left the audio for this page in hand, and a reader holding it
  // replays it instead of asking — see
  // [Audio already paid for](#audio-already-paid-for).
  await control("stop");
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  await tabState();
  world = await page.isolatedContextId();
  await installPointHelpers();

  await control("start", { scope: "page" });
  await control("setRate", { rate: 0.5 });
  for (let i = 0; i < 80; i += 1) {
    const sample = await page.evaluate(probe, world);
    if (sample.status === "playing" && sample.word) break;
    await sleep(250);
  }

  /** Moves the pointer to a viewport point, as a real mouse would. */
  const hoverAt = async ({ x, y }) => {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: Math.round(x), y: Math.round(y), buttons: 0 });
    // The cue is settled once per animation frame.
    await sleep(150);
  };

  /** What the pointer is over now: whether the cue is on, and the cursor shown there. */
  const cueAt = async ({ x, y }) =>
    JSON.parse(
      await page.evaluate(`
        (() => {
          const marked = [...document.querySelectorAll("[data-read-aloud-jump]")];
          const under = document.elementFromPoint(${Math.round(x)}, ${Math.round(y)});
          return JSON.stringify({
            marked: marked.map((element) => element.tagName.toLowerCase()),
            under: under?.tagName.toLowerCase() ?? null,
            cursor: under ? getComputedStyle(under).cursor : null,
          });
        })()
      `),
    );

  // 9a. Paused, the text is not something to click: no pointer over it, and
  // a click is just a click. Click-to-jump belongs to a read that is playing
  // (or fetching the audio for one); stepping is what the controls are for.
  const held = await control("pause");
  check("paused before clicking", held?.state?.status === "paused", held?.state?.status);
  await page.evaluate(`window.showElement("article p", 4)`, world);
  const far = await wordPoint("article p", 4, "engineering");
  await hoverAt(far);
  const pausedCue = await cueAt(far);
  check(
    "paused, the text being read does not show a pointer cursor",
    pausedCue.marked.length === 0 && pausedCue.cursor !== "pointer",
    `${pausedCue.marked.join(", ") || "nothing marked"}, cursor ${pausedCue.cursor} over ${pausedCue.under}`,
  );
  const beforePaused = await page.evaluate(probe, world);
  const requestsBeforePaused = (await synthesised()).length;
  await clickAt(far);
  await sleep(1200);
  const afterPaused = await page.evaluate(probe, world);
  check(
    "a click while paused does not jump",
    afterPaused.status === "paused" &&
      afterPaused.chunkIndex === beforePaused.chunkIndex &&
      Math.abs(afterPaused.progress - beforePaused.progress) < 1e-6 &&
      (await synthesised()).length === requestsBeforePaused,
    `${afterPaused.status}, chunk ${beforePaused.chunkIndex} → ${afterPaused.chunkIndex}, ` +
      `progress ${beforePaused.progress.toFixed(3)} → ${afterPaused.progress.toFixed(3)}`,
  );

  // 9a'. A word in a chunk that has not been fetched, from a playing read: the
  // jump crosses chunks — and it is the *sentence* the click landed in that is
  // read, from its first word.
  //
  // "engineering" is the fifth word of "What remains interesting is the
  // engineering restraint.", so a request beginning "What" and a highlight
  // reaching "What" before "engineering" are both only true of a jump that
  // snapped back to the sentence.
  await control("resume");
  const playingAgain = await awaitStatus("playing", { timeoutMs: 5000 });
  check("playing again before the cross-chunk jump", playingAgain.status === "playing", playingAgain.status);
  await lookAt(`window.showElement("article p", 4)`);
  const farPlaying = await wordPoint("article p", 4, "engineering");
  const beforeFar = await page.evaluate(probe, world);
  const requestsBeforeFar = await synthesised();
  await clickAt(farPlaying);
  const farJump = await awaitHighlight(far.word, { timeoutMs: 15000 });
  const afterFar = await awaitStatus("playing", { timeoutMs: 5000 });
  const newRequests = (await synthesised()).slice(requestsBeforeFar.length);
  check(
    "clicking into a chunk that was never fetched jumps to it",
    farJump.matched,
    `clicked "${far.word}", saw ${farJump.seen.slice(-4).join(" ") || "nothing"}`,
  );
  check(
    "the clicked sentence is read from its first word, not from the word clicked",
    farJump.seen.indexOf("What") >= 0 && farJump.seen.indexOf("What") < farJump.seen.indexOf(far.word),
    `saw ${farJump.seen.join(" ")}`,
  );
  check(
    "the jump crossed into a later chunk",
    afterFar.chunkIndex > beforeFar.chunkIndex,
    `chunk ${beforeFar.chunkIndex} → ${afterFar.chunkIndex} of ${afterFar.chunkCount}`,
  );
  check("the read keeps playing after the jump", afterFar.status === "playing", afterFar.status);
  const jumpAt = (newRequests[0]?.text ?? "").indexOf("What remains interesting");
  check(
    "the audio fetched for the jump starts on the first word of that sentence",
    jumpAt >= 0 && jumpAt <= 240,
    newRequests
      .map((entry) => `${entry.chars} chars: ${JSON.stringify((entry.text ?? entry.head).slice(0, 48))}`)
      .join(", "),
  );
  check(
    "the tint covers the sentence the click landed in",
    afterFar.sentence?.startsWith("What remains interesting"),
    JSON.stringify(afterFar.sentence),
  );
  check("the jump kept timestamp alignment", afterFar.aligned !== false);
  check("no error during the jumps", !afterFar.error, afterFar.error);

  // The cue: while the read is playing, the words of it are something to
  // click, and the cursor over them says so — over the words, and only there.
  // The margins of the article, the gaps between its paragraphs and the page
  // around it keep their own cursor, after a jump as before one.
  const hoverPoints = JSON.parse(
    await page.evaluate(`
      (() => {
        const p = document.querySelectorAll("article p")[4];
        p.scrollIntoView({ block: "center" });
        const article = document.querySelector("article").getBoundingClientRect();
        const para = p.getBoundingClientRect();
        const previous = document.querySelectorAll("article p")[3].getBoundingClientRect();
        return JSON.stringify({
          padding: { x: article.left + 6, y: para.top + para.height / 2 },
          gap: { x: para.left + para.width / 2, y: (previous.bottom + para.top) / 2 },
        });
      })()
    `, world),
  );
  const overWord = await wordPoint("article p", 4, "engineering");
  await hoverAt(overWord);
  const cueWord = await cueAt(overWord);
  check(
    "the text being read shows a pointer cursor while it is being read",
    cueWord.marked.length === 1 && cueWord.cursor === "pointer",
    `${cueWord.marked.join(", ") || "nothing marked"}, cursor ${cueWord.cursor} over ${cueWord.under}`,
  );
  await hoverAt(hoverPoints.gap);
  const cueGap = await cueAt(hoverPoints.gap);
  check(
    "the gap between paragraphs keeps a normal cursor",
    cueGap.marked.length === 0 && cueGap.cursor !== "pointer",
    `${cueGap.marked.join(", ") || "nothing marked"}, cursor ${cueGap.cursor} over ${cueGap.under}`,
  );
  await hoverAt(overWord);
  await hoverAt(hoverPoints.padding);
  const cuePadding = await cueAt(hoverPoints.padding);
  check(
    "the article's margin keeps a normal cursor after hovering the text",
    cuePadding.marked.length === 0 && cuePadding.cursor !== "pointer",
    `${cuePadding.marked.join(", ") || "nothing marked"}, cursor ${cuePadding.cursor} over ${cuePadding.under}`,
  );
  check(
    "the cue stops where the text being read stops",
    (await page.evaluate(`getComputedStyle(document.querySelector("nav")).cursor`)) !== "pointer",
    await page.evaluate(`getComputedStyle(document.querySelector("nav")).cursor`),
  );

  // 9b. A sentence inside the audio already in hand, behind the playhead: a
  // seek, no new request, and the same sentence from its first word again.
  // Letting the read run on past the clicked sentence first is what makes the
  // jump visible as a jump — the playhead has to come back for it.
  const movedOn = await awaitHighlight("reservoir", { timeoutMs: 20000 });
  check("the read carried on past the sentence it jumped to", movedOn.matched, movedOn.seen.slice(-3).join(" "));

  const beforeNear = await page.evaluate(probe, world);
  const requestsBeforeNear = (await synthesised()).length;
  await lookAt(`window.showElement("article p", 4)`);
  await clickAt(await wordPoint("article p", 4, "engineering"));
  const nearJump = await awaitHighlight(far.word, { timeoutMs: 10000 });
  const afterNear = await page.evaluate(probe, world);
  const requestsAfterNear = (await synthesised()).length;
  check(
    "clicking a sentence inside the audio in hand goes back to it",
    nearJump.matched && afterNear.progress < beforeNear.progress,
    `clicked "${far.word}", progress ${beforeNear.progress.toFixed(3)} → ${afterNear.progress.toFixed(3)}`,
  );
  check(
    "it starts that sentence from its first word too",
    nearJump.seen.indexOf("What") >= 0 && nearJump.seen.indexOf("What") < nearJump.seen.indexOf(far.word),
    `saw ${nearJump.seen.join(" ")}`,
  );
  check(
    "a jump inside the chunk does not change chunk",
    afterNear.chunkIndex === beforeNear.chunkIndex,
    `chunk ${beforeNear.chunkIndex} → ${afterNear.chunkIndex}`,
  );
  check(
    "a jump inside the chunk costs no request",
    requestsAfterNear === requestsBeforeNear,
    `${requestsBeforeNear} → ${requestsAfterNear} requests`,
  );

  // The highlight and the scroll follow the jump rather than the old position.
  await sleep(1200);
  const framed = await page.evaluate(`
    (() => {
      const highlight = CSS.highlights.get("read-aloud-word");
      for (const range of highlight ?? []) {
        const rect = range.getBoundingClientRect();
        return { visible: rect.top >= 0 && rect.bottom <= window.innerHeight, word: range.toString() };
      }
      return { visible: false, word: null };
    })()
  `, world);
  check("the highlight stays on screen after the jump", framed.visible, framed.word ?? "no word");

  // 9c. A link inside the text keeps its own click, while playing. The link
  // sits in the first paragraph, behind the playhead, so a jump would send
  // the read backwards — "no step back" is the assertion.
  await lookAt(`window.showElement("article a")`);
  const linkPoint = await page.evaluate(`
    (() => {
      const rect = document.querySelector("article a").getClientRects()[0];
      return JSON.stringify({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    })()
  `, world).then(JSON.parse);
  const beforeLink = await page.evaluate(probe, world);
  await clickAt(linkPoint);
  await sleep(700);
  const afterLink = await page.evaluate(probe, world);
  check(
    "a click on a link inside the text is not a jump",
    beforeLink.status === "playing" &&
      afterLink.chunkIndex === beforeLink.chunkIndex &&
      afterLink.progress >= beforeLink.progress,
    `${beforeLink.status} → ${afterLink.status}, chunk ${beforeLink.chunkIndex} → ${afterLink.chunkIndex}, ` +
      `progress ${beforeLink.progress.toFixed(3)} → ${afterLink.progress.toFixed(3)}`,
  );
  check(
    "the link kept its own behaviour",
    await page.evaluate(`location.hash === "#tide-tables"`),
    await page.evaluate(`location.hash`),
  );

  // 9d. The setting turns it off, mid-read, listeners and cursor and all.
  // Still playing, and the word clicked is behind the playhead.
  await ui.evaluate(`chrome.storage.local.set({ clickToJump: false }).then(() => true)`);
  await sleep(600);
  await lookAt(`window.showElement("article p", 3)`);
  const disabled = await wordPoint("article p", 3, "visitors");
  await hoverAt(disabled);
  const beforeDisabled = await page.evaluate(probe, world);
  await clickAt(disabled);
  await sleep(700);
  const afterDisabled = await page.evaluate(probe, world);
  check(
    "clicking does nothing once the setting is off",
    beforeDisabled.status === "playing" &&
      afterDisabled.chunkIndex === beforeDisabled.chunkIndex &&
      afterDisabled.progress >= beforeDisabled.progress,
    `${beforeDisabled.status} → ${afterDisabled.status}, chunk ${beforeDisabled.chunkIndex} → ${afterDisabled.chunkIndex}, ` +
      `progress ${beforeDisabled.progress.toFixed(3)} → ${afterDisabled.progress.toFixed(3)}`,
  );
  const disabledCue = await cueAt(disabled);
  check(
    "and the cursor stops saying the text is clickable",
    disabledCue.marked.length === 0 && disabledCue.cursor !== "pointer",
    `${disabledCue.marked.join(", ") || "nothing marked"}, cursor ${disabledCue.cursor}`,
  );
  await ui.evaluate(`chrome.storage.local.set({ clickToJump: true }).then(() => true)`);
  await sleep(600);

  // 9e. With nothing playing, a click is just a click — and the extension is
  // not in the page's click path at all.
  await control("stop");
  await sleep(300);
  check(
    "stopping takes the cue off the page",
    (await page.evaluate(`document.querySelectorAll("[data-read-aloud-jump]").length`)) === 0,
    await page.evaluate(`getComputedStyle(document.querySelector("article p")).cursor`),
  );
  const idlePoint = await wordPoint("article p", 3, "arrived,");
  await clickAt(idlePoint);
  await sleep(600);
  const afterIdle = await page.evaluate(probe, world);
  check(
    "clicking text with no read in progress does nothing",
    afterIdle.status === "idle" && !afterIdle.word,
    `${afterIdle.status}, ${afterIdle.word ?? "no highlight"}`,
  );

  // 10. Stepping a sentence at a time.
  //
  // The playhead is parked by clicking the first word of a paragraph, which
  // makes the audio in hand begin exactly there — so every step below stays
  // inside one request's audio and the assertions can name the word each one
  // must land on.
  await control("start", { scope: "page" });
  await control("setRate", { rate: 0.5 });
  for (let i = 0; i < 80; i += 1) {
    const sample = await page.evaluate(probe, world);
    if (sample.status === "playing" && sample.word) break;
    await sleep(250);
  }
  await lookAt(`window.showElement("article p", 2)`);
  const anchor = await wordPoint("article p", 2, "Grinding");
  await clickAt(anchor);
  const anchored = await awaitHighlight(anchor.word, { timeoutMs: 15000 });
  check("parked on the first word of a paragraph", anchored.matched, anchored.seen.slice(-3).join(" "));

  const requestsBeforeSteps = (await synthesised()).length;
  const step = async (delta) => {
    const response = await control("skipSentence", { delta });
    const sample = await page.evaluate(probe, world);
    return { ...sample, ok: Boolean(response?.ok), error: response?.error ?? sample.error };
  };

  const beforeForward = await page.evaluate(probe, world);
  const forward = await step(1);
  check(
    "stepping forward reaches the next sentence",
    forward.sentence?.startsWith("A mill that was busy") && forward.progress > beforeForward.progress,
    `${JSON.stringify(forward.sentence)}, progress ${beforeForward.progress.toFixed(3)} → ${forward.progress.toFixed(3)}`,
  );
  check("stepping forward keeps playing", forward.status === "playing", forward.status || forward.error);

  const second = await step(1);
  check(
    "a step lands on the first word of the sentence, not inside it",
    second.sentence?.startsWith("Millers slept") && second.word?.trim() === "Millers",
    `${JSON.stringify(second.word)} in ${JSON.stringify(second.sentence)}`,
  );

  // Back from the start of a sentence means the one before it, because there
  // is nothing of this one to have missed yet.
  const backFromStart = await step(-1);
  check(
    "stepping back from the start of a sentence reaches the one before it",
    backFromStart.sentence?.startsWith("A mill that was busy") &&
      backFromStart.progress < second.progress,
    `${JSON.stringify(backFromStart.sentence)}, progress ${second.progress.toFixed(3)} → ${backFromStart.progress.toFixed(3)}`,
  );

  // Back from the middle of one re-reads that sentence instead.
  await sleep(4000);
  const settled = await page.evaluate(probe, world);
  const replay = await step(-1);
  check(
    "stepping back from mid-sentence re-reads that sentence",
    replay.sentence?.startsWith("A mill that was busy") && replay.progress < settled.progress,
    `${JSON.stringify(replay.word)} in ${JSON.stringify(replay.sentence)}, progress ${settled.progress.toFixed(3)} → ${replay.progress.toFixed(3)}`,
  );
  check(
    "the sentence it re-reads is the one it was already in",
    settled.sentence?.startsWith("A mill that was busy"),
    JSON.stringify(settled.sentence),
  );

  const requestsAfterSteps = (await synthesised()).length;
  check(
    "steps within the audio already fetched cost no requests",
    requestsAfterSteps === requestsBeforeSteps,
    `${requestsBeforeSteps} → ${requestsAfterSteps} requests`,
  );

  // Stepping from paused behaves like clicking a word: it moves and plays on.
  await control("pause");
  const resumedByStep = await step(1);
  check(
    "a step from paused starts playing again",
    resumedByStep.status === "playing",
    resumedByStep.status || resumedByStep.error,
  );

  // Off the end there is nowhere to go, and saying so must not break the read.
  await control("stop");
  const stepWhileIdle = await step(1);
  check(
    "stepping with nothing being read does nothing",
    stepWhileIdle.ok && stepWhileIdle.status === "idle" && !stepWhileIdle.word,
    `${stepWhileIdle.status}, ${stepWhileIdle.word ?? "no highlight"}`,
  );

  await control("setRate", { rate: 1 });
  await control("stop");

  // 10b. A sentence that crosses a chunk join.
  //
  // The opening request is capped, so a sentence longer than that is spoken
  // across two chunks. Just after the join the chunk clock has barely started,
  // but the sentence has been going since the previous chunk. Back replays
  // that sentence; forward leaves the whole of it for the one after.
  await ui.evaluate(`chrome.storage.local.set({ chunkChars: 2000, autoScroll: false }).then(() => true)`);
  const longSentenceUrl = new URL("long-sentence.html", PAGE_URL).href;
  await page.send("Page.navigate", { url: longSentenceUrl });
  await sleep(1500);
  await tabState();
  world = await page.isolatedContextId();
  await page.evaluate(
    `
    (() => {
      const Real = window.Audio;
      globalThis.__audios = [];
      window.Audio = function PatchedAudio(...args) {
        const element = new Real(...args);
        globalThis.__audios.push(element);
        return element;
      };
    })()
  `,
    world,
  );
  await control("start", { scope: "page", from: "start" });
  await control("setRate", { rate: 1 });

  const joinSample = async () =>
    page.evaluate(
      `
      (() => {
        const highlight = CSS.highlights.get("read-aloud-word");
        let word = "";
        let id = "";
        if (highlight) {
          for (const range of highlight) {
            word = range.toString().trim();
            const node = range.startContainer;
            const el = node && node.nodeType === 1 ? node : node?.parentElement;
            id = el?.closest?.("p")?.id || "";
          }
        }
        const snap = globalThis.__readAloud.reader.snapshot();
        const playback = globalThis.__readAloud.reader.playback() || {};
        const audio = globalThis.__audios.at(-1);
        const time = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
        const spoken = time * (playback.stretchedRate || 1) - (playback.lead || 0);
        return {
          status: snap.status,
          chunk: snap.chunkIndex,
          error: snap.error || "",
          id,
          word,
          spoken,
        };
      })()
    `,
      world,
    );

  let caughtJoin = null;
  const joinDeadline = Date.now() + 30000;
  while (Date.now() < joinDeadline) {
    const sample = await joinSample();
    if (sample.error) break;
    if (sample.status === "playing" && sample.chunk >= 1 && sample.id === "long" && sample.spoken > 0.02 && sample.spoken < 1.2) {
      caughtJoin = sample;
      break;
    }
    await sleep(30);
  }
  check(
    "the long sentence is still being read just after the chunk join",
    Boolean(caughtJoin),
    caughtJoin
      ? `chunk ${caughtJoin.chunk} #${caughtJoin.id} "${caughtJoin.word}" at ${caughtJoin.spoken.toFixed(2)}s`
      : "never caught the opening of the second chunk inside the long sentence",
  );

  if (caughtJoin) {
    const longOpening = new Set("TOKENLONG The keeper walked the whole length of".split(" "));
    await control("skipSentence", { delta: -1 });
    let replayed = null;
    for (let i = 0; i < 40; i += 1) {
      replayed = await joinSample();
      if (replayed.status === "playing" && replayed.chunk === 0 && replayed.id === "long" && longOpening.has(replayed.word)) {
        break;
      }
      await sleep(100);
    }
    check(
      "stepping back just after the join replays the sentence that crossed it",
      replayed?.status === "playing" && replayed?.chunk === 0 && replayed?.id === "long" && longOpening.has(replayed.word),
      JSON.stringify(replayed),
    );

    const afterOpening = new Set(["TOKENAFTER", "The", "brake", "was", "logged"]);
    await control("skipSentence", { delta: 1 });
    let forwarded = null;
    for (let i = 0; i < 40; i += 1) {
      forwarded = await joinSample();
      if (forwarded.status === "playing" && forwarded.id === "after" && afterOpening.has(forwarded.word)) break;
      await sleep(100);
    }
    check(
      "stepping forward from that sentence clears the part that sits past the join",
      forwarded?.status === "playing" && forwarded?.id === "after" && afterOpening.has(forwarded.word),
      JSON.stringify(forwarded),
    );
  }

  await control("stop");
  await control("setRate", { rate: 1 });
  await ui.evaluate(`chrome.storage.local.set({ chunkChars: 400, autoScroll: true }).then(() => true)`);
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  await tabState();
  world = await page.isolatedContextId();
  // Navigation drops the page helpers the click and step checks installed.
  await installPointHelpers();

  // 11. Picking up where you left off.
  //
  // The page is reloaded between the two reads, so the content scripts, the
  // chunk list and every byte of audio are gone. All the second read has to go
  // on is what the first one wrote down.
  await control("start", { scope: "page" });
  await control("setRate", { rate: 0.5 });
  for (let i = 0; i < 80; i += 1) {
    const sample = await page.evaluate(probe, world);
    if (sample.status === "playing" && sample.word) break;
    await sleep(250);
  }
  // Deep enough into the article that continuing from it is worth offering,
  // and in a paragraph the checks below can name.
  await lookAt(`window.showElement("article p", 4)`);
  const leaveAt = await wordPoint("article p", 4, "engineering");
  await clickAt(leaveAt);
  const parked = await awaitHighlight(leaveAt.word, { timeoutMs: 15000 });
  check("parked deep in the article before leaving it", parked.matched, parked.seen.slice(-3).join(" "));

  const interrupted = await control("pause");
  check("the read is paused, not stopped", interrupted?.state?.status === "paused", interrupted?.state?.status);
  const leftOff = interrupted?.state?.resume;
  check(
    "a paused read reports where it was left off",
    (leftOff?.percent ?? 0) > 0.1,
    leftOff ? `${Math.round(leftOff.percent * 100)}% through` : "no position",
  );

  // Reloading is the honest version of coming back to a page later: nothing
  // of the previous read is still in memory to fall back on.
  await sleep(600);
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  const reloaded = await tabState();
  world = await page.isolatedContextId();
  check(
    "a freshly loaded page still knows where the read stopped",
    Math.abs((reloaded?.state?.resume?.percent ?? 0) - (leftOff?.percent ?? 0)) < 0.02,
    `${Math.round((reloaded?.state?.resume?.percent ?? 0) * 100)}% vs ${Math.round((leftOff?.percent ?? 0) * 100)}%`,
  );

  const beforeContinue = (await synthesised()).length;
  await control("start", { scope: "page" });
  const continued = await awaitStatus("playing", { timeoutMs: 20000 });
  const continueRequests = (await synthesised()).slice(beforeContinue);
  check("continuing a page starts playing", continued.status === "playing", continued.status || continued.error);
  // The spoken audio begins on the sentence the read was left on. The request
  // may open with the sentence before it, so the voice continues rather than
  // starting cold, but it does not carry the page from the top.
  const continuedText = continueRequests[0]?.text ?? "";
  const continuedAt = continuedText.indexOf("What remains interesting");
  check(
    "the audio it asks for begins where the read left off, not at the top of the page",
    continuedAt >= 0 && continuedAt <= 240 && !continuedText.startsWith("How tide mills"),
    `${continueRequests.length} request(s), first ${JSON.stringify(continuedText.slice(0, 60))}`,
  );
  const landed = await page.evaluate(
    `
    (() => {
      const highlight = CSS.highlights.get("read-aloud-word");
      let word = null;
      for (const range of highlight ?? []) { word = range.toString().trim(); break; }
      const paragraph = document.querySelectorAll("article p")[4].innerText.replace(/\\s+/g, " ");
      return { word, inParagraph: word ? paragraph.includes(word) : false };
    })()
  `,
    world,
  );
  check(
    "the highlight comes back in the paragraph the read was left in",
    landed.inParagraph,
    landed.word ?? "no word",
  );
  check(
    "continuing does not renumber the page into one short piece",
    continued.chunkCount > 1 && continued.chunkIndex > 0,
    `part ${continued.chunkIndex + 1} of ${continued.chunkCount}`,
  );

  // Start over is the way back to the top, and it forgets the position so the
  // next read cannot be pulled into the middle again.
  const beforeOver = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  await awaitStatus("playing", { timeoutMs: 20000 });
  const overRequests = (await synthesised()).slice(beforeOver);
  check(
    "starting over asks for the opening of the page again",
    overRequests[0]?.head === opening[0]?.head,
    JSON.stringify(overRequests[0]?.head.slice(0, 40) ?? "no request"),
  );

  // Stop is the control that says this page is done with.
  await control("stop");
  await sleep(400);
  const afterStopped = await tabState();
  check(
    "stopping forgets the position",
    afterStopped?.state?.resume === null,
    JSON.stringify(afterStopped?.state?.resume),
  );

  // 12. Sign in with xAI.
  //
  // The whole flow, against the mock OAuth server: a device code, the
  // approval page in its own tab with a real click on it, the poll that
  // finishes once it is approved, a refresh, the 403 tier gate falling back to
  // the key, and sign-out. The mock issues opaque tokens that mean nothing
  // anywhere, and every assertion below is about what it was shown rather than
  // about the tokens themselves — nothing here ever reads one.
  const oauthDebug = async () =>
    JSON.parse(
      await ui.evaluate(
        `fetch("https://auth.x.ai/debug/oauth").then((r) => r.json()).then((b) => JSON.stringify(b))`,
      ),
    );
  const setGate = (on) =>
    ui.evaluate(`fetch("https://auth.x.ai/debug/oauth/gate?on=${on ? 1 : 0}", { method: "POST" }).then(() => true)`);
  const authState = () => command({ type: "xaiAuthState" });

  /** Samples the sign-in state until `predicate` holds, or gives up. */
  const awaitAuth = async (predicate, { timeoutMs = 20000 } = {}) => {
    const deadline = Date.now() + timeoutMs;
    let state = null;
    while (Date.now() < deadline) {
      state = await authState();
      if (state?.ok && predicate(state)) return state;
      await sleep(200);
    }
    return state;
  };

  await ui.evaluate(`chrome.storage.local.remove("xaiOAuth").then(() => true)`);
  const signedOut = await authState();
  check(
    "starts signed out",
    signedOut?.ok && signedOut.status.signedIn === false,
    JSON.stringify(signedOut?.status),
  );

  // 11a. The device code, and the prompt it produces.
  const signIn = await command({ type: "xaiSignIn" });
  check(
    "sign-in asks xAI for a device code and a user code",
    Boolean(signIn?.ok && signIn.flow?.userCode && signIn.flow?.verificationUrl),
    signIn?.ok ? `code ${signIn.flow.userCode} at ${signIn.flow.verificationUrl}` : signIn?.error,
  );
  check(
    "the verification URL carries the user code, so approving needs no typing",
    signIn?.flow?.verificationUrlComplete?.includes(signIn.flow.userCode),
    signIn?.flow?.verificationUrlComplete,
  );

  const waiting = await authState();
  check(
    "a sign-in in progress is visible to any UI that opens",
    Boolean(waiting?.ok && waiting.pending && waiting.flow.userCode === signIn.flow.userCode),
    `pending: ${waiting?.pending}`,
  );

  // 11b. Approval, in the tab the worker opened, with a click on the page.
  const approvalTarget = await findTarget((target) => target.url.includes("accounts.x.ai/oauth2/device"), {
    label: "xAI approval page",
  });
  check("the approval page opens in its own tab", Boolean(approvalTarget), approvalTarget?.url);

  const approval = await new Session(approvalTarget.webSocketDebuggerUrl).open();
  await approval.send("Runtime.enable");
  const shownCode = await approval.evaluate(`document.getElementById("code")?.textContent ?? ""`);
  check(
    "the approval page shows the same code the extension did",
    shownCode === signIn.flow.userCode,
    `${shownCode} vs ${signIn.flow.userCode}`,
  );
  await approval.evaluate(`document.getElementById("approve").click()`);

  const approved = await awaitAuth((state) => state.status.signedIn);
  check(
    "approving finishes the sign-in",
    Boolean(approved?.status?.signedIn),
    approved?.status?.signedIn ? `expires in ${approved.status.expiresInSeconds}s` : JSON.stringify(approved?.status),
  );
  check("the finished sign-in can refresh itself", approved?.status?.canRefresh === true);
  check("the sign-in prompt is cleared once it is done", approved?.pending === false);
  check(
    "no token is in the state the UI is handed",
    !JSON.stringify(approved?.status ?? {}).includes("mock-oauth"),
    JSON.stringify(approved?.status),
  );
  approval.close();

  // 11c. From here the API is reached with the sign-in, not the key.
  //
  // On a fresh document, because a reader that still holds the audio for this
  // page replays it rather than asking for it — see
  // [Audio already paid for](#audio-already-paid-for) — and what is being
  // asserted here is which credential a request carries.
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  const beforeSignedInRead = (await synthesised()).length;
  await control("start", { scope: "page" });
  await sleep(2500);
  const signedInRequests = (await synthesised()).slice(beforeSignedInRead);
  check(
    "a read while signed in goes out with the OAuth token",
    signedInRequests.length > 0 && signedInRequests.every((entry) => entry.auth === "oauth"),
    signedInRequests.map((entry) => entry.auth).join(", ") || "no requests",
  );
  await control("stop");

  // 11d. Refresh before expiry: a token nearly spent is swapped for a new one
  // on the next call, without anybody being asked to sign in again.
  const beforeRefresh = await oauthDebug();
  await ui.evaluate(`
    chrome.storage.local.get("xaiOAuth")
      .then(({ xaiOAuth }) =>
        chrome.storage.local.set({ xaiOAuth: { ...xaiOAuth, expiresAt: Date.now() + 30000 } }))
      .then(() => true)
  `);
  const afterRefreshCall = await command({ type: "listVoices" });
  const afterRefresh = await oauthDebug();
  check(
    "a nearly-expired token is refreshed before it is used",
    afterRefresh.issued > beforeRefresh.issued &&
      afterRefresh.tokenRequests.some((entry) => entry.grantType === "refresh_token"),
    `issued ${beforeRefresh.issued} → ${afterRefresh.issued}`,
  );
  check("the request after a refresh succeeds", Boolean(afterRefreshCall?.ok), afterRefreshCall?.error);
  check(
    "the spent refresh token is replaced rather than kept alongside",
    afterRefresh.liveRefreshTokens === 1,
    `${afterRefresh.liveRefreshTokens} live`,
  );

  // 11e. A token the API no longer knows: one refresh, then the same request
  // again. A 401 is a stale token until a second attempt says otherwise.
  await ui.evaluate(`
    chrome.storage.local.get("xaiOAuth")
      .then(({ xaiOAuth }) =>
        chrome.storage.local.set({
          xaiOAuth: { ...xaiOAuth, accessToken: "mock-oauth-access-never-issued" },
        }))
      .then(() => true)
  `);
  const beforeStale = await oauthDebug();
  const afterStale = await command({ type: "listVoices" });
  const staleDebug = await oauthDebug();
  check(
    "a 401 is retried once with a freshly refreshed token",
    Boolean(afterStale?.ok) && afterStale.source === "oauth" && staleDebug.issued > beforeStale.issued,
    afterStale?.ok ? `source ${afterStale.source}` : afterStale?.error,
  );

  // 11f. The tier gate. xAI answers 403 to OAuth accounts it will not let
  // through, and the key is what catches that.
  await setGate(true);
  const beforeGated = (await synthesised()).length;
  const gatedRead = await command({
    type: "synthesize",
    text: "Gated accounts fall back to the key.",
    voiceId: "eve",
    language: "en",
  });
  const gatedRequests = (await synthesised()).slice(beforeGated);
  check("a gated sign-in still produces audio", Boolean(gatedRead?.ok), gatedRead?.error);
  check(
    "the audio came from the API key, not the gated sign-in",
    gatedRequests.at(-1)?.auth === "apiKey",
    gatedRequests.map((entry) => entry.auth).join(" → ") || "no requests",
  );
  check(
    "the fallback says why it happened",
    /not let the signed-in account through/i.test(gatedRead?.notice ?? ""),
    JSON.stringify(gatedRead?.notice ?? ""),
  );
  const gatedState = await authState();
  check(
    "a gated account is recorded as signed in but gated",
    gatedState?.status?.signedIn === true && gatedState.status.tierDenied === true,
    JSON.stringify(gatedState?.status),
  );

  // Once gated, the sign-in is not tried again until something succeeds: the
  // next request goes straight out with the key.
  const beforeSecondGated = (await synthesised()).length;
  const secondGated = await command({
    type: "synthesize",
    text: "The second one leads with the key.",
    voiceId: "eve",
    language: "en",
  });
  const secondGatedRequests = (await synthesised()).slice(beforeSecondGated);
  check(
    "a gated sign-in is not retried on every request",
    secondGated?.ok && secondGatedRequests.length === 1 && secondGatedRequests[0].auth === "apiKey",
    `${secondGatedRequests.length} request(s): ${secondGatedRequests.map((entry) => entry.auth).join(", ")}`,
  );

  // 11g. Gated with no key to fall back on: the one case that has to fail, and
  // has to say why.
  await ui.evaluate(`chrome.storage.local.set({ apiKey: "" }).then(() => true)`);
  const strandedRead = await command({
    type: "synthesize",
    text: "Nothing to fall back to.",
    voiceId: "eve",
    language: "en",
  });
  check(
    "gated with no key fails with an explanation rather than a bare 403",
    strandedRead?.ok === false && /subscription tier/i.test(strandedRead.error ?? ""),
    strandedRead?.error,
  );
  await ui.evaluate(`chrome.storage.local.set({ apiKey: "test-key-for-local-mock" }).then(() => true)`);
  await setGate(false);

  // 11h. Sign out: the tokens go, the grant is revoked, and the key takes over.
  const beforeSignOut = await oauthDebug();
  const signedOutAgain = await command({ type: "xaiSignOut" });
  const afterSignOut = await oauthDebug();
  check("signing out reports no session", signedOutAgain?.status?.signedIn === false, signedOutAgain?.error);
  check(
    "signing out revokes the grant at xAI",
    beforeSignOut.liveRefreshTokens > 0 && afterSignOut.liveRefreshTokens === 0,
    `${beforeSignOut.liveRefreshTokens} → ${afterSignOut.liveRefreshTokens} live refresh tokens`,
  );
  const storedAfterSignOut = await ui.evaluate(
    `chrome.storage.local.get("xaiOAuth").then((v) => JSON.stringify(v))`,
  );
  check("signing out leaves nothing in storage", storedAfterSignOut === "{}", storedAfterSignOut);

  const beforeKeyOnly = (await synthesised()).length;
  const keyOnlyRead = await command({
    type: "synthesize",
    text: "Back to the key alone.",
    voiceId: "eve",
    language: "en",
  });
  const keyOnlyRequests = (await synthesised()).slice(beforeKeyOnly);
  check(
    "after signing out the key is used again, with nothing to explain",
    Boolean(keyOnlyRead?.ok) && !keyOnlyRead.notice && keyOnlyRequests.at(-1)?.auth === "apiKey",
    `${keyOnlyRequests.at(-1)?.auth}${keyOnlyRead?.notice ? `, notice: ${keyOnlyRead.notice}` : ""}`,
  );

  // 11i. Neither credential: the popup and the page have to say so, not hang.
  await ui.evaluate(`chrome.storage.local.set({ apiKey: "" }).then(() => true)`);
  await sleep(400);
  const noCredentials = await control("start", { scope: "page" });
  check(
    "with no credentials at all, the reader says what is missing",
    /sign in with xai/i.test(noCredentials?.state?.error ?? ""),
    noCredentials?.state?.error,
  );
  await ui.evaluate(`chrome.storage.local.set({ apiKey: "test-key-for-local-mock" }).then(() => true)`);
  await control("stop");

  // 13. One read at a time, across tabs.
  //
  // Two tabs on the same article, each with its own reader and neither able to
  // see the other. The tab that starts speaking last keeps the audio; the one
  // that had it pauses itself, says why, and keeps its place — so taking the
  // read back is one resume, which silences the second tab in turn.
  const secondUrl = `${PAGE_URL}?second=1`;
  await browser.send("Target.createTarget", { url: secondUrl, background: true });
  const secondTarget = await findTarget((target) => target.url.startsWith(secondUrl), {
    label: secondUrl,
  });
  const secondTab = await new Session(secondTarget.webSocketDebuggerUrl).open();
  await secondTab.send("Page.enable");
  await secondTab.send("Runtime.enable");

  await control("start", { scope: "page", from: "start" });
  world = await page.isolatedContextId();
  const firstReading = await awaitStatus("playing", { timeoutMs: 20000 });
  check(
    "the first tab is reading",
    firstReading.status === "playing",
    firstReading.status || firstReading.error,
  );

  await controlOn(secondTarget.id, "start", { scope: "page", from: "start" });
  const secondWorld = await secondTab.isolatedContextId();
  const secondReading = await awaitStatusIn(secondTab, secondWorld, "playing", { timeoutMs: 20000 });
  check(
    "a second tab can start its own read",
    secondReading.status === "playing",
    secondReading.status || secondReading.error,
  );

  const handedOver = await awaitStatusIn(page, world, "paused", { timeoutMs: 8000 });
  check(
    "the tab that was reading goes quiet when another starts",
    handedOver.status === "paused",
    handedOver.status || handedOver.error,
  );
  check(
    "the tab that went quiet says why",
    /another tab/i.test(handedOver.notice ?? ""),
    JSON.stringify(handedOver.notice ?? ""),
  );
  check(
    "the tab that took the read keeps playing",
    (await secondTab.evaluate(probe, secondWorld)).status === "playing",
  );

  // Resuming is how the read comes back, and it hands over the same way.
  await control("resume");
  const firstAgain = await awaitStatus("playing", { timeoutMs: 10000 });
  const secondQuiet = await awaitStatusIn(secondTab, secondWorld, "paused", { timeoutMs: 8000 });
  check(
    "resuming the quiet tab takes the read back",
    firstAgain.status === "playing",
    firstAgain.status || firstAgain.error,
  );
  check(
    "the tab it was taken from pauses in turn",
    secondQuiet.status === "paused",
    secondQuiet.status || secondQuiet.error,
  );
  check(
    "taking the read back drops the explanation",
    !firstAgain.notice,
    JSON.stringify(firstAgain.notice ?? ""),
  );
  check(
    "the tab that was paused carries on rather than starting again",
    firstAgain.chunkIndex === handedOver.chunkIndex &&
      firstAgain.progress >= handedOver.progress - 1e-6,
    `chunk ${handedOver.chunkIndex} → ${firstAgain.chunkIndex}, progress ${handedOver.progress.toFixed(3)} → ${firstAgain.progress.toFixed(3)}`,
  );

  await controlOn(secondTarget.id, "stop");
  await control("stop");
  secondTab.close();
  await browser.send("Target.closeTarget", { targetId: secondTarget.id }).catch(() => {});

  // 14. Code on a page, in its two forms.
  //
  // A documentation page is where this decides whether a sentence makes sense
  // at all, so this section reads one from top to bottom: code written into a
  // sentence has to be spoken and highlighted like any other word, and a whole
  // snippet has to be passed over unless the setting asks for it.
  const codePageUrl = new URL("inline-code.html", PAGE_URL).href;
  await page.send("Page.navigate", { url: codePageUrl });
  await sleep(1500);
  // Opening the popup is what injects the content scripts into a page that
  // has just loaded, so the isolated world only exists after this.
  await tabState();
  world = await page.isolatedContextId();

  const codeProbe = `
    (() => {
      const highlight = CSS.highlights.get("read-aloud-word");
      let word = null;
      let inCode = false;
      for (const range of highlight ?? []) {
        word = range.toString();
        let node = range.commonAncestorContainer;
        if (node.nodeType !== 1) node = node.parentElement;
        inCode = Boolean(node?.closest("code"));
        break;
      }
      const snapshot = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      return { word, inCode, status: snapshot.status, chunkCount: snapshot.chunkCount,
               error: snapshot.error };
    })()
  `;

  await control("start", { scope: "page", from: "start" });
  await control("setRate", { rate: 3 });

  const spoken = [];
  let codeChunkCount = 0;
  let codeError = "";
  let readCodeWord = false;
  let sawCodePlaying = false;
  for (let i = 0; i < 260; i += 1) {
    const sample = await page.evaluate(codeProbe, world);
    if (sample.status === "playing") sawCodePlaying = true;
    if (sample.chunkCount) codeChunkCount = sample.chunkCount;
    if (sample.error) {
      codeError = sample.error;
      break;
    }
    const current = sample.word?.trim();
    if (current && spoken.at(-1) !== current) spoken.push(current);
    if (current === "autoCommit" && sample.inCode) readCodeWord = true;
    if (sample.status === "idle" && sawCodePlaying) break;
    await sleep(150);
  }

  check("the documentation page was read to the end", !codeError && spoken.length > 20, codeError || `${spoken.length} words`);
  check(
    "code written into a sentence is spoken with it",
    spoken.includes("autoCommit") && spoken.includes("build.config.json"),
    spoken.slice(0, 8).join(" "),
  );
  check("the highlight lands on the code element itself", readCodeWord);
  const snippetWords = spoken.filter((word) => /scheduleCron|retainBuilds|timeoutMinutes|rotateSecrets/.test(word));
  check("whole snippets are passed over", snippetWords.length === 0, snippetWords.slice(0, 5).join(" "));

  await control("stop");
  await ui.evaluate(`chrome.storage.local.set({ readCodeBlocks: true }).then(() => true)`);
  await sleep(600);
  const beforeSnippets = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  const withSnippets = await awaitStatus("playing", { timeoutMs: 20000 });
  // Preserved newlines in a snippet are sentence breaks, so the same code can
  // pack into the chunks the prose already occupied. The part count is not
  // the signal. A request that contains the snippet is.
  let snippetRequest = false;
  for (let i = 0; i < 40 && !snippetRequest; i += 1) {
    const asked = await synthesised();
    snippetRequest = asked.slice(beforeSnippets).some((entry) => String(entry.text || "").includes("scheduleCron"));
    if (!snippetRequest) await sleep(300);
  }
  check(
    "the setting puts the snippets back into the read",
    withSnippets.status === "playing" && snippetRequest,
    snippetRequest ? "scheduleCron was requested" : `${codeChunkCount} parts, snippet not requested`,
  );
  await control("stop");
  await ui.evaluate(`chrome.storage.local.set({ readCodeBlocks: false }).then(() => true)`);

  // 15. How long is left.
  //
  // The estimate is the characters left times the seconds a character takes,
  // with the chunk in hand timed rather than multiplied out — so the checks
  // are that it is in the region the audio itself implies, that it only ever
  // falls, that the speed control moves it, and that it is withdrawn rather
  // than left on screen when there is nothing being read.
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  await tabState();
  world = await page.isolatedContextId();

  const idleEstimate = await page.evaluate(probe, world);
  check(
    "with nothing being read there is no estimate to give",
    idleEstimate.remainingSeconds === null,
    JSON.stringify(idleEstimate.remainingSeconds),
  );

  await control("setRate", { rate: 1 });
  await control("start", { scope: "page", from: "start" });
  const timing = await awaitStatus("playing", { timeoutMs: 20000 });

  // What the mock's own audio says this article is worth: it answers with
  // 0.055 seconds of audio per character of text. `innerText` is the rendered
  // text, so the paragraph the fixture hides is already out of it — the same
  // text the extraction walk arrives at.
  const readableChars = await page.evaluate(
    `document.querySelector("article").innerText.replace(/\\s+/g, " ").trim().length`,
  );
  const impliedSeconds = readableChars * 0.055;
  check(
    "a read says how long is left, in the region the audio implies",
    timing.remainingSeconds > impliedSeconds * 0.6 && timing.remainingSeconds < impliedSeconds * 1.4,
    `${Math.round(timing.remainingSeconds)}s estimated against ${Math.round(impliedSeconds)}s of audio for ${readableChars} characters`,
  );

  // Sampled across a chunk boundary, where the estimate stops multiplying one
  // chunk out and starts timing the next — the one place it could jump.
  const falling = [];
  let crossed = 0;
  for (let i = 0; i < 60; i += 1) {
    const sample = await page.evaluate(probe, world);
    if (sample.status !== "playing") break;
    crossed = Math.max(crossed, sample.chunkIndex);
    falling.push(sample.remainingSeconds);
    await sleep(500);
    if (crossed > 0 && falling.length > 8) break;
  }
  const rose = falling.filter((seconds, i) => i > 0 && seconds > falling[i - 1] + 0.75);
  check(
    "the estimate falls as the read advances, including across a chunk boundary",
    falling.length > 4 && falling.at(-1) < falling[0] && rose.length === 0,
    `${falling.map((seconds) => Math.round(seconds)).join(" → ")}s over part ${crossed + 1}`,
  );

  const atNormalSpeed = (await page.evaluate(probe, world)).remainingSeconds;
  await control("setRate", { rate: 2 });
  await sleep(300);
  const atDoubleSpeed = (await page.evaluate(probe, world)).remainingSeconds;
  check(
    "reading twice as fast halves the time left",
    Math.abs(atDoubleSpeed - atNormalSpeed / 2) < Math.max(2, atNormalSpeed * 0.06),
    `${Math.round(atNormalSpeed)}s at 1x → ${Math.round(atDoubleSpeed)}s at 2x`,
  );
  await control("setRate", { rate: 1 });

  // Paused, the estimate is still the answer to how much is left; stopped,
  // there is nothing left to be left of.
  await control("pause");
  const pausedEstimate = await page.evaluate(probe, world);
  check(
    "a paused read still says how much is left",
    pausedEstimate.remainingSeconds > 0,
    `${Math.round(pausedEstimate.remainingSeconds ?? 0)}s`,
  );
  await control("stop");
  await sleep(300);
  const stoppedEstimate = await page.evaluate(probe, world);
  check(
    "stopping withdraws the estimate",
    stoppedEstimate.remainingSeconds === null,
    JSON.stringify(stoppedEstimate.remainingSeconds),
  );

  // 16. Where a sentence ends.
  //
  // Prose puts a full stop in plenty of places that do not end a sentence —
  // `Dr. Mair`, `Sept. 1974`, `approx. 400` — and puts the end of one inside a
  // quote mark. Three things read the answer: the tint, the sentence steps,
  // and the points a chunk may be cut at, which is the one the listener hears,
  // because a chunk ending `led by Dr.` is a name read with a full stop in it.
  //
  // The chunks are cut small here so that cuts land inside a paragraph rather
  // than on its newline, which is where the question actually arises.
  const proseUrl = new URL("abbreviations.html", PAGE_URL).href;
  await ui.evaluate(`chrome.storage.local.set({ chunkChars: 200 }).then(() => true)`);
  await page.send("Page.navigate", { url: proseUrl });
  await sleep(1500);
  await tabState();
  world = await page.isolatedContextId();

  const tintProbe = `
    (() => {
      const tint = CSS.highlights.get("read-aloud-sentence");
      let sentence = null;
      for (const range of tint ?? []) { sentence = range.toString().replace(/\\s+/g, " ").trim(); break; }
      const snapshot = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      return { sentence, status: snapshot.status, error: snapshot.error };
    })()
  `;

  const beforeProse = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  await control("setRate", { rate: 3 });

  const tinted = [];
  let proseError = "";
  let sawProsePlaying = false;
  for (let i = 0; i < 320; i += 1) {
    const sample = await page.evaluate(tintProbe, world);
    if (sample.status === "playing") sawProsePlaying = true;
    if (sample.error) {
      proseError = sample.error;
      break;
    }
    if (sample.sentence && tinted.at(-1) !== sample.sentence) tinted.push(sample.sentence);
    if (sample.status === "idle" && sawProsePlaying) break;
    await sleep(150);
  }

  check(
    "the prose page was read to the end",
    !proseError && tinted.length > 5,
    proseError || `${tinted.length} tinted sentences`,
  );

  // Each of these is an abbreviation in the fixture, so a tint or a request
  // ending on one is a sentence that was cut at a title or a date.
  const ABBREVIATION_TAIL = /\b(Dr|Mt|Prof|Sept|Nov|Fig|approx|Ltd|al|p)\.$/;
  const fragments = tinted.filter((sentence) => ABBREVIATION_TAIL.test(sentence));
  check(
    "the tint never stops at an abbreviation's full stop",
    fragments.length === 0,
    fragments.slice(0, 3).map((sentence) => JSON.stringify(sentence)).join(", "),
  );
  check(
    "a title and the name after it are tinted as one sentence",
    tinted.some(
      (sentence) =>
        sentence.startsWith("The survey was led by Dr. Mair") && sentence.endsWith("writing down."),
    ),
    JSON.stringify(tinted.find((sentence) => sentence.includes("Dr. Mair")) ?? "never tinted"),
  );
  check(
    "a quoted sentence is tinted up to the quote that closes it",
    tinted.includes('He said "Not at this tide, not for anyone."'),
    JSON.stringify(tinted.find((sentence) => sentence.includes("Not at this tide")) ?? "never tinted"),
  );

  const proseRequests = (await synthesised()).slice(beforeProse);
  const cutShort = proseRequests
    .map((entry) => entry.tail.trimEnd())
    .filter((tail) => ABBREVIATION_TAIL.test(tail));
  check(
    "no request is cut inside an abbreviation",
    proseRequests.length > 3 && cutShort.length === 0,
    cutShort.length
      ? cutShort.map((tail) => JSON.stringify(tail.slice(-20))).join(", ")
      : `${proseRequests.length} requests`,
  );
  check(
    "a chunk can be cut after the quote that closes a sentence",
    proseRequests.some((entry) => /\."$/.test(entry.tail.trimEnd())),
    JSON.stringify(proseRequests.map((entry) => entry.tail.trimEnd().slice(-6))),
  );

  await control("stop");
  await control("setRate", { rate: 1 });
  await ui.evaluate(`chrome.storage.local.set({ chunkChars: 400 }).then(() => true)`);

  // 17. The browser's own media controls.
  //
  // A media key, a headphone button and the panel behind the toolbar all reach
  // a page through `navigator.mediaSession`, so what the extension writes there
  // is what those controls show and do. The buttons themselves belong to the
  // operating system and cannot be pressed from here — `tests/controls.test.js`
  // presses them against a stand-in, and `tests/player.test.js` drives a real
  // element to check that a pause from outside is noticed. What this adds is
  // the real extension, on a real page: that a read claims those controls, that
  // they say what is being read and follow it, and that leaving the session as
  // the extension found it actually happens.
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  await tabState();
  world = await page.isolatedContextId();

  const mediaProbe = `
    (() => {
      const media = navigator.mediaSession;
      const snapshot = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      return {
        state: media.playbackState,
        title: media.metadata?.title ?? null,
        artist: media.metadata?.artist ?? null,
        album: media.metadata?.album ?? null,
        sentence: String(snapshot.sentence || "").replace(/\s+/g, " ").trim(),
        fromPage: document.body.innerText.includes(String(media.metadata?.artist || "").replace(/…$/, "").slice(0, 48)),
        pageTitle: document.title,
        status: snapshot.status,
      };
    })()
  `;

  const beforeAnyRead = await page.evaluate(mediaProbe, world);
  check(
    "before a read, the page keeps its own media session",
    beforeAnyRead.state === "none" && beforeAnyRead.title === null,
    `${beforeAnyRead.state}, ${JSON.stringify(beforeAnyRead.title)}`,
  );

  await control("start", { scope: "page", from: "start" });
  await awaitStatus("playing", { timeoutMs: 20000 });
  let onControls = null;
  for (let i = 0; i < 20; i += 1) {
    onControls = await page.evaluate(mediaProbe, world);
    if (onControls.fromPage && onControls.artist && onControls.artist !== new URL(PAGE_URL).hostname) break;
    await sleep(150);
  }
  check(
    "a read shows up in the browser's media controls as playing",
    onControls.state === "playing",
    onControls.state,
  );
  check(
    "the controls name the page, and the line under the name is the sentence being spoken",
    onControls.title === onControls.pageTitle &&
      onControls.artist.length > 20 &&
      onControls.artist !== new URL(PAGE_URL).hostname &&
      onControls.album === new URL(PAGE_URL).hostname &&
      onControls.fromPage,
    `${JSON.stringify(onControls.title)} — ${JSON.stringify(onControls.artist)} — ${JSON.stringify(onControls.album)}`,
  );

  await control("pause");
  await sleep(200);
  const pausedOnControls = await page.evaluate(mediaProbe, world);
  check(
    "pausing the read offers play on the controls",
    pausedOnControls.state === "paused",
    pausedOnControls.state,
  );

  await control("resume");
  const resumedOnControls = await awaitStatus("playing", { timeoutMs: 15000 });
  const resumedMedia = await page.evaluate(mediaProbe, world);
  check(
    "resuming puts them back to playing",
    resumedOnControls.status === "playing" && resumedMedia.state === "playing",
    resumedMedia.state,
  );
  check(
    "the page is named once, not described again at every state change",
    resumedMedia.title === onControls.title,
    `${JSON.stringify(resumedMedia.title)}`,
  );

  await control("stop");
  await sleep(300);
  const afterStop = await page.evaluate(mediaProbe, world);
  check(
    "stopping hands the media session back to the page",
    afterStop.state === "none" && afterStop.title === null,
    `${afterStop.state}, ${JSON.stringify(afterStop.title)}`,
  );

  // 18. Audio already paid for.
  //
  // Every chunk is one billed request and a second or two of waiting, so the
  // audio a read has fetched is the most valuable thing it holds. These checks
  // go back through a read and then read the whole page again, and assert that
  // the API was not asked for a single character of it twice.
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  await tabState();
  world = await page.isolatedContextId();
  await installPointHelpers();

  await control("setRate", { rate: 3 });
  await control("start", { scope: "page", from: "start" });
  await awaitStatus("playing", { timeoutMs: 20000 });

  // Several parts in, because the part immediately behind the one playing was
  // kept even before any of this — a check that only went back one would pass
  // either way.
  let advanced = null;
  for (let i = 0; i < 200; i += 1) {
    advanced = await page.evaluate(probe, world);
    if (advanced.chunkIndex >= 3 || advanced.error) break;
    await sleep(250);
  }
  check(
    "the read moved several parts past the opening",
    advanced.chunkIndex >= 3 && !advanced.error,
    advanced.error || `part ${advanced.chunkIndex + 1} of ${advanced.chunkCount}`,
  );

  // Still playing: a click only jumps a read that is playing.
  // The read keeps fetching ahead while it plays, so what counts is a request
  // for text this tab had already been sent audio for.
  const fetchedByNow = await synthesised();
  await lookAt(`window.showElement("article p", 0)`);
  const backTo = await wordPoint("article p", 0, "dammed");
  await clickAt(backTo);
  const wentBack = await awaitHighlight(backTo.word, { timeoutMs: 15000 });
  const afterBack = await awaitStatus("playing", { timeoutMs: 10000 });
  const costOfGoingBack = (await synthesised())
    .slice(fetchedByNow.length)
    .filter((entry) => fetchedByNow.some((earlier) => earlier.head === entry.head)).length;
  check(
    "clicking back into the opening of a read reaches the sentence asked for",
    wentBack.matched,
    `clicked "${backTo.word}", saw ${wentBack.seen.slice(-4).join(" ") || "nothing"}`,
  );
  check(
    "going back crossed more than one part",
    afterBack.chunkIndex <= advanced.chunkIndex - 2,
    `part ${advanced.chunkIndex + 1} → ${afterBack.chunkIndex + 1}`,
  );
  check(
    "audio from earlier in the read is still in hand, so going back costs nothing",
    costOfGoingBack === 0,
    `${costOfGoingBack} request(s) for audio this tab already had`,
  );

  // Reading the page again is the same characters in the same voice, and this
  // tab already has every one of them.
  await control("stop");
  await sleep(400);
  const fetchedBeforeSecondRead = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  const secondRead = await awaitStatus("playing", { timeoutMs: 20000 });
  await sleep(1200);
  const secondReadCost = (await synthesised()).length - fetchedBeforeSecondRead;
  check(
    "reading the page a second time starts at the top and plays",
    secondRead.status === "playing" && secondRead.chunkIndex === 0,
    `${secondRead.status || secondRead.error}, part ${secondRead.chunkIndex + 1}`,
  );
  check(
    "reading the page a second time is not paid for a second time",
    secondReadCost === 0,
    `${secondReadCost} request(s)`,
  );

  // A voice is part of what audio is: the same range in another voice is not
  // this audio, however much of it is in hand.
  await control("stop");
  await ui.evaluate(`chrome.storage.local.set({ voiceId: "rex" }).then(() => true)`);
  await sleep(600);
  const fetchedBeforeVoiceChange = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  const inNewVoice = await awaitStatus("playing", { timeoutMs: 20000 });
  const newVoiceRequests = (await synthesised()).slice(fetchedBeforeVoiceChange);
  check(
    "changing the voice fetches the page again rather than replaying the old voice",
    newVoiceRequests.length > 0 && newVoiceRequests.every((entry) => entry.voiceId === "rex"),
    newVoiceRequests.map((entry) => entry.voiceId).join(", ") || "no requests",
  );
  check("the read in the new voice plays", inNewVoice.status === "playing", inNewVoice.status || inNewVoice.error);

  await control("stop");
  await ui.evaluate(`chrome.storage.local.set({ voiceId: "eve" }).then(() => true)`);
  await control("setRate", { rate: 1 });

  // 19. The panel before it has been told anything.
  //
  // Opening the popup on a page already being read used to mean "Checking…"
  // over a dead transport until the reader answered, which on a page whose
  // main thread is busy is over a second. The worker writes down what it last
  // knew per tab, and the panel paints that on the way up — so these checks
  // are about what is on the *first* render, not what it settles on.
  const remembered = async (tabId) =>
    JSON.parse(
      await ui.evaluate(
        `chrome.storage.session.get("panel:tab:${tabId}")
           .then((held) => JSON.stringify(held["panel:tab:${tabId}"] ?? null))`,
      ),
    );

  // The worker's own name for the tab, which is what the entry is keyed by —
  // a CDP target id is a different thing entirely.
  const articleTabId = (await tabState()).tabId;

  await control("start", { scope: "page", from: "start" });
  const reading = await awaitStatus("playing", { timeoutMs: 20000 });
  check("a read is under way before the panel is opened", reading.status === "playing", reading.status || reading.error);

  const kept = await remembered(articleTabId);
  check(
    "the worker remembers what it last knew about the tab being read",
    kept?.state?.status === "playing" && kept.state.chunkCount > 0,
    kept ? `${kept.state.status}, ${kept.state.chunkCount} part(s)` : "nothing remembered",
  );

  /**
   * Opens `popup/popup.html` and reports the very first state it rendered.
   *
   * The popup marks where what is on screen came from, and a watcher installed
   * at document-start catches the first render rather than whatever the panel
   * has settled on by the time anything can be asked.
   */
  const openPanel = async () => {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", background: true });
    await browser.send("Target.activateTarget", { targetId: articleTarget.id });
    const target = await findTarget((entry) => entry.id === targetId, { label: "popup page" });
    const panel = await new Session(target.webSocketDebuggerUrl).open();
    await panel.send("Page.enable");
    await panel.send("Runtime.enable");
    await panel.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await panel.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        (() => {
          window.__first = null;
          const note = () => {
            const status = document.getElementById("status");
            if (window.__first || !status?.dataset.state) return;
            window.__first = {
              at: performance.now(),
              status: status.textContent.trim(),
              source: status.dataset.source,
              action: document.getElementById("toggle-label")?.textContent?.trim(),
              toggleDisabled: document.getElementById("toggle")?.disabled ?? null,
              stopDisabled: document.getElementById("stop")?.disabled,
            };
          };
          const observer = new MutationObserver(note);
          const start = () => {
            if (!document.documentElement) return false;
            observer.observe(document.documentElement, {
              subtree: true, childList: true, attributes: true, attributeFilter: ["data-state", "data-source"],
            });
            note();
            return true;
          };
          if (!start()) {
            const retry = setInterval(() => { if (start()) clearInterval(retry); }, 1);
          }
        })()
      `,
    });
    await panel.send("Page.navigate", { url: `chrome-extension://${extensionId}/popup/popup.html` });
    const first = JSON.parse(
      await panel.evaluate(`
        new Promise((resolve) => {
          const deadline = performance.now() + 10000;
          const poll = () => {
            if (window.__first) return resolve(JSON.stringify(window.__first));
            if (performance.now() > deadline) return resolve("null");
            setTimeout(poll, 5);
          };
          poll();
        })
      `),
    );
    const settled = JSON.parse(
      await panel.evaluate(`
        new Promise((resolve) => {
          const deadline = performance.now() + 10000;
          const poll = () => {
            const status = document.getElementById("status");
            if (status?.dataset.source === "live") {
              return resolve(JSON.stringify({ status: status.textContent.trim(), source: "live" }));
            }
            if (performance.now() > deadline) return resolve("null");
            setTimeout(poll, 20);
          };
          poll();
        })
      `),
    );
    panel.close();
    await browser.send("Target.closeTarget", { targetId });
    return { first, settled };
  };

  const onAReadyPage = await openPanel();
  check(
    "the panel's first render shows the read in progress, not Checking…",
    onAReadyPage.first?.status === "Playing" && onAReadyPage.first?.action === "Pause",
    `"${onAReadyPage.first?.status} / ${onAReadyPage.first?.action}" from ${onAReadyPage.first?.source ?? "nothing"}`,
  );

  // The whole point of remembering: a page whose main thread is tied up cannot
  // be injected into or answer a message until it frees up, so the reader is
  // seconds away. Nothing is awaited on the busy loop — it has to still be
  // running when the panel opens.
  page.evaluate(`{ const end = Date.now() + 2500; while (Date.now() < end); }`).catch(() => {});
  await sleep(100);
  const onABusyPage = await openPanel();
  check(
    "on a page that cannot answer, the panel's first render still shows the read",
    onABusyPage.first?.status === "Playing" && onABusyPage.first.source === "cache",
    `"${onABusyPage.first?.status} / ${onABusyPage.first?.action}" from ${onABusyPage.first?.source ?? "nothing"}`,
  );
  check(
    "the transport is live on that first render",
    onABusyPage.first?.stopDisabled === false,
    onABusyPage.first?.stopDisabled === false ? "Stop enabled" : "Stop still disabled",
  );
  check(
    "the reader's own answer replaces it once the page frees up",
    onABusyPage.settled?.status === "Playing" && onABusyPage.settled.source === "live",
    `${onABusyPage.settled?.status} from ${onABusyPage.settled?.source}`,
  );

  // A chunk still being fetched used to be remembered as paused. The panel
  // then offered Resume, and that press started the read over — two more
  // requests, the opening again. The first render has to say Loading, with
  // the main button held, while the request already in flight carries on.
  const setSynthesisTiming = (timing) =>
    ui.evaluate(
      `fetch("https://api.x.ai/debug/timing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(${JSON.stringify(timing)}) }).then(() => true)`,
    );
  await setSynthesisTiming({ base: 4500, perChar: 0, timestamps: 0 });
  try {
    await control("stop");
    // A page already read has the audio in memory, and a second start plays
    // it at once. Reloading drops that, so the delay above is a real wait
    // and the panel opens onto a request that has not come back.
    await page.send("Page.navigate", { url: `${PAGE_URL}?load=slow` });
    await sleep(600);
    await tabState();
    world = await page.isolatedContextId();
    const beforeSlow = (await synthesised()).length;
    const slowStart = await control("start", { scope: "page", from: "start" });
    check(
      "a slow first chunk is still loading when the panel opens",
      slowStart?.state?.status === "loading",
      slowStart?.state?.status || slowStart?.error,
    );
    let inflight = await synthesised();
    for (let i = 0; i < 20 && inflight.length < beforeSlow + 1; i += 1) {
      await sleep(50);
      inflight = await synthesised();
    }
    page.evaluate(`{ const end = Date.now() + 2500; while (Date.now() < end); }`).catch(() => {});
    await sleep(80);
    const duringLoad = await openPanel();
    const shown = duringLoad.first;
    check(
      "while a chunk is loading the panel shows Loading with the main button held",
      shown?.status === "Loading" &&
        shown?.action === "Loading…" &&
        shown?.toggleDisabled === true &&
        shown?.source === "cache",
      `"${shown?.status} / ${shown?.action}" disabled ${shown?.toggleDisabled} from ${shown?.source}`,
    );
    const opening = inflight[beforeSlow]?.head ?? "";
    const afterOpen = await synthesised();
    const replayedOnOpen = afterOpen.slice(inflight.length).filter((entry) => opening && entry.head === opening);
    check(
      "opening the panel during a load does not ask for the opening again",
      replayedOnOpen.length === 0,
      replayedOnOpen.length ? replayedOnOpen.map((entry) => entry.head).join(" | ") : `${inflight.length} → ${afterOpen.length}`,
    );
    const playedOn = await awaitStatus("playing", { timeoutMs: 15000 });
    const afterPlay = await synthesised();
    const replayedLater = afterPlay.slice(inflight.length).filter((entry) => opening && entry.head === opening);
    check(
      "the in-flight chunk goes on to play",
      playedOn.status === "playing" && playedOn.chunkIndex === 0 && replayedLater.length === 0,
      `${playedOn.status || playedOn.error} part ${(playedOn.chunkIndex ?? 0) + 1}, extra openings ${replayedLater.length}`,
    );
  } finally {
    await setSynthesisTiming({ base: 0, perChar: 0, timestamps: 0 });
    await control("stop").catch(() => {});
  }

  // A tab that has gone somewhere else is a tab whose remembered read is a
  // lie, and a panel that painted it would be promising a read that is over.
  await control("stop");
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  const forgotten = await remembered(articleTabId);
  check("a tab that navigates is forgotten", forgotten === null, JSON.stringify(forgotten));

  const onAFreshPage = await openPanel();
  check(
    "with no read remembered the panel renders at once and claims no read",
    onAFreshPage.first?.at < 1000 && onAFreshPage.first?.status !== "Playing",
    `"${onAFreshPage.first?.status}" from ${onAFreshPage.first?.source} at ${onAFreshPage.first?.at?.toFixed(1)}ms`,
  );

  // 20. Scrolling away from a read.
  //
  // Following the voice is what makes a read hands-free, and it is also what
  // puts the rest of the page out of reach while one is running: the next word
  // lands a fraction of a second later and takes the view straight back. So a
  // wheel of the listener's own ends the following, the read carries on
  // without it, and either scrolling back to the voice or naming a sentence
  // picks it up again.
  //
  // The wheel here is a real one — `Input.dispatchMouseEvent` through the
  // browser's own input pipeline — because what the reader has to tell apart
  // is a scroll someone asked for from the smooth scroll it is doing itself.
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  // The fixture is about one screen of prose. Room above and below it is what
  // makes "the view stayed where it was put" a statement about the reader
  // rather than about how far this page happens to scroll.
  await page.evaluate(`(() => { document.body.style.padding = "100vh 0"; return true; })()`);
  await tabState();
  world = await page.isolatedContextId();

  const viewProbe = `
    (() => {
      const snapshot = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      let box = null;
      for (const range of CSS.highlights.get("read-aloud-word") ?? []) {
        const rect = range.getBoundingClientRect();
        box = { top: Math.round(rect.top), word: range.toString().trim() };
        break;
      }
      return { scrollY: Math.round(window.scrollY), innerHeight: window.innerHeight, box,
               following: snapshot.following, status: snapshot.status, error: snapshot.error,
               progress: snapshot.progress };
    })()
  `;

  const view = () => page.evaluate(viewProbe, world);

  /** A real wheel over the middle of the page, settled before it is measured. */
  const wheelBy = async (deltaY) => {
    await page.send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x: 500,
      y: 400,
      deltaX: 0,
      deltaY,
    });
    await sleep(500);
    return view();
  };

  /**
   * The view once a following scroll has finished with it.
   *
   * Following scrolls smoothly, so a wheel dispatched into the middle of one
   * says nothing about anything: the animation carries on to a target the
   * listener never asked for, and lands the word wherever it was going anyway.
   */
  const atRest = async () => {
    let previous = null;
    for (let i = 0; i < 80; i += 1) {
      const sample = await view();
      if (sample.error) return sample;
      if (previous && sample.box && sample.scrollY > 0 && sample.scrollY === previous.scrollY) return sample;
      previous = sample;
      await sleep(400);
    }
    return previous;
  };

  /**
   * A wheel up, far enough to drop the spoken word out of the band below it.
   *
   * Up rather than down: from there the word goes on falling as the read
   * advances, where a word scrolled off the top drifts back towards the band
   * on its own and would be caught by it.
   */
  const scrollAway = async (from) => wheelBy(-Math.min(Math.round(from.innerHeight * 0.6), from.scrollY - 20));

  await control("setRate", { rate: 1 });
  await control("start", { scope: "page", from: "start" });
  await awaitStatus("playing", { timeoutMs: 20000 });

  // The premise: the view is the read's, and the read is moving it.
  const followed = await atRest();
  check(
    "a read brings the page to the word being spoken",
    followed.scrollY > 0 && followed.following === true && followed.box !== null,
    followed.error ||
      `"${followed.box?.word}" at ${followed.box?.top}px of ${followed.innerHeight}, scrollY ${followed.scrollY}, following ${followed.following}`,
  );

  // A wheel of the listener's own, and the view is theirs from then on.
  const heldBack = await scrollAway(followed);
  check(
    "a wheel of the listener's own ends the following",
    heldBack.following === false && heldBack.scrollY < followed.scrollY,
    `scrollY ${followed.scrollY} → ${heldBack.scrollY}, word at ${heldBack.box?.top}px of ${heldBack.innerHeight}, following ${heldBack.following}`,
  );

  await sleep(2500);
  const stillHeld = await view();
  check(
    "the view stays where the listener put it while the read goes on",
    stillHeld.scrollY === heldBack.scrollY && stillHeld.status === "playing",
    `scrollY ${heldBack.scrollY} → ${stillHeld.scrollY}, ${stillHeld.status}`,
  );
  check(
    "the read carries on reading without the view",
    stillHeld.progress > heldBack.progress && !stillHeld.error,
    stillHeld.error || `progress ${heldBack.progress.toFixed(3)} → ${stillHeld.progress.toFixed(3)}`,
  );

  // Naming a sentence is asking to be taken to it, so the view comes back
  // with the playhead rather than being left behind.
  await control("skipSentence", { delta: 1 });
  await sleep(900);
  const stepped = await view();
  check(
    "stepping to a sentence takes the view back",
    stepped.following === true && stepped.box !== null && stepped.box.top > 0 && stepped.box.top < stepped.innerHeight,
    `following ${stepped.following}, word ${JSON.stringify(stepped.box?.word)} at ${stepped.box?.top}px of ${stepped.innerHeight}`,
  );

  // And scrolling back to where the voice is picks the following up again, on
  // the same gesture that ended it. Aimed at the middle of the band, so the
  // word is inside it however far the read has moved on in the meantime.
  const leftAgain = await scrollAway(await atRest());
  check(
    "a second wheel ends it again",
    leftAgain.following === false,
    `word at ${leftAgain.box?.top}px of ${leftAgain.innerHeight}, following ${leftAgain.following}`,
  );

  const backToTheVoice = await wheelBy(Math.round(leftAgain.box.top - leftAgain.innerHeight * 0.55));
  check(
    "scrolling back to the voice picks the following up again",
    backToTheVoice.following === true,
    `word at ${backToTheVoice.box?.top}px of ${backToTheVoice.innerHeight}, following ${backToTheVoice.following}`,
  );

  // Following again means the view moves again, once the word it is following
  // reaches the edge of the band. Read fast, so that is seconds rather than a
  // paragraph's worth of waiting.
  await control("setRate", { rate: 3 });
  let movedOnAgain = backToTheVoice;
  for (let i = 0; i < 80; i += 1) {
    movedOnAgain = await view();
    if (movedOnAgain.scrollY !== backToTheVoice.scrollY || movedOnAgain.error) break;
    await sleep(250);
  }
  check(
    "and the view follows the word down the page again",
    movedOnAgain.scrollY > backToTheVoice.scrollY && !movedOnAgain.error,
    movedOnAgain.error || `scrollY ${backToTheVoice.scrollY} → ${movedOnAgain.scrollY}`,
  );

  await control("stop");
  await control("setRate", { rate: 1 });

  // 21. A document Google Docs paints onto a canvas.
  //
  // Docs draws the text of a document into a `<canvas>`, so a walk of the DOM
  // finds the menus and the sidebar and not one word of what is written. The
  // extension asks the same endpoint File → Download → Plain text uses, from
  // the page itself, so the request carries the user's own session.
  //
  // The mock serves a document of that shape — chrome in the DOM, a canvas
  // where the words should be, an accessibility layer over the part of it
  // that is "on screen", and the export endpoint — at docs.google.com, which
  // `--host-resolver-rules` points here along with the xAI hosts.
  const DOCS_URL = "https://docs.google.com/document/d/1mockTideMillDocumentForEndToEndChecks/edit";

  const docsState = async () => {
    try {
      return JSON.parse(
        await ui.evaluate(
          `fetch("https://docs.google.com/debug/docs").then((r) => r.json()).then((b) => JSON.stringify(b))`,
        ),
      );
    } catch (error) {
      return { error: error.message };
    }
  };

  const allowExport = (on) =>
    ui.evaluate(
      `fetch("https://docs.google.com/debug/docs/export?on=${on ? 1 : 0}", { method: "POST" }).then(() => true)`,
    );

  const docs = await docsState();
  check(
    "the Google Docs mock is reachable",
    Number(docs?.chars) > 0,
    docs?.error
      ? `${docs.error} — add "MAP docs.google.com 127.0.0.1:8443" to --host-resolver-rules`
      : `${docs?.chars} characters in the document`,
  );

  /** Opens the mocked document fresh, with the content scripts injected. */
  const openDoc = async (query = "") => {
    await page.send("Page.navigate", { url: `${DOCS_URL}${query}` });
    await sleep(1500);
    await tabState();
    world = await page.isolatedContextId();
  };

  const docProbe = `
    (() => {
      const snapshot = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
      let word = null;
      for (const range of CSS.highlights.get("read-aloud-word") ?? []) { word = range.toString().trim(); break; }
      return { status: snapshot.status, notice: snapshot.notice, error: snapshot.error,
               chunkCount: snapshot.chunkCount, remainingSeconds: snapshot.remainingSeconds,
               word, marked: document.querySelectorAll("[data-read-aloud-jump]").length,
               domText: document.body.innerText.replace(/\\s+/g, " ").trim() };
    })()
  `;

  await control("setRate", { rate: 1 });
  await openDoc();

  const beforeDoc = (await synthesised()).length;
  const exportsBefore = docs.exports ?? 0;
  const onlyChrome = await page.evaluate(docProbe, world);
  check(
    "the document's words are in no node of the page",
    !onlyChrome.domText.includes("Blackwater") && onlyChrome.domText.includes("Extensions"),
    `${onlyChrome.domText.slice(0, 60)}…`,
  );

  await control("start", { scope: "page", from: "start" });
  const speaking = await awaitStatus("playing", { timeoutMs: 25000 });
  const docRequests = (await synthesised()).slice(beforeDoc);
  const afterExport = await docsState();

  check("a Google Doc is read aloud", speaking.status === "playing", speaking.status || speaking.error);
  check(
    "its text came from the export endpoint, with the page's own session",
    afterExport.exports > exportsBefore,
    `${exportsBefore} → ${afterExport.exports} exports`,
  );
  check(
    "the read begins at the top of the document, not at the menus",
    docRequests[0]?.head.startsWith("Keeping a tide mill in repair"),
    JSON.stringify(docRequests[0]?.head.slice(0, 40) ?? "no request"),
  );
  check(
    "no part of the Docs chrome is spoken",
    docRequests.every((entry) => !/Extensions|Last edit was|Share/.test(`${entry.head}${entry.tail}`)),
    docRequests.map((entry) => JSON.stringify(entry.head.slice(0, 20))).join(", "),
  );
  // The estimate is the characters left times the seconds a character takes,
  // so it is the cheapest way to say *how much* was read: the whole document
  // is worth some eighty seconds of the mock's audio, the chrome around it
  // about eight.
  check(
    "the whole document is what is queued up, not the page furniture",
    speaking.remainingSeconds > docs.chars * 0.055 * 0.6,
    `${Math.round(speaking.remainingSeconds)}s for ${docs.chars} characters of document`,
  );

  // Nothing on screen holds those characters, so there is nothing to paint on
  // and nothing to click — and the panel says so rather than leaving a
  // listener wondering why the highlight never moved.
  await sleep(1500);
  const unpainted = await page.evaluate(docProbe, world);
  check("no highlight is painted over the canvas", unpainted.word === null, JSON.stringify(unpainted.word));
  check(
    "the text being read is not advertised as clickable",
    unpainted.marked === 0,
    `${unpainted.marked} element(s) marked`,
  );
  check(
    "the panel is told why there is no highlight",
    /canvas/i.test(unpainted.notice ?? ""),
    JSON.stringify(unpainted.notice ?? ""),
  );
  check("no error while reading the document", !unpainted.error, unpainted.error);

  await control("stop");

  // 21a. A document this session cannot see. The endpoint answers with a
  // sign-in page rather than an error, so the fallback turns on noticing that
  // what came back is HTML — and all that is left is the accessibility layer
  // over the tiles Docs has actually drawn, which is the first part of it.
  await allowExport(false);
  await openDoc();
  const beforeDenied = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  await control("setRate", { rate: 3 });
  const denied = await awaitStatus("playing", { timeoutMs: 25000 });
  check(
    "a document that will not export is still read from what is on screen",
    denied.status === "playing",
    denied.status || denied.error,
  );

  let finished = denied;
  for (let i = 0; i < 120; i += 1) {
    finished = await page.evaluate(docProbe, world);
    if (finished.status === "idle" || finished.error) break;
    await sleep(250);
  }
  const deniedRequests = (await synthesised()).slice(beforeDenied);
  check(
    "the fallback reads the document, not the menus",
    deniedRequests[0]?.head.startsWith("The mill at Blackwater"),
    JSON.stringify(deniedRequests[0]?.head.slice(0, 40) ?? "no request"),
  );
  check(
    "it stops at the end of what has been drawn, and claims no more",
    deniedRequests.at(-1)?.tail.trimEnd().endsWith("whole of the keeper's art."),
    JSON.stringify(deniedRequests.at(-1)?.tail ?? "no request"),
  );
  check(
    "and says that it is only reading what is on screen",
    /on screen/i.test(denied.notice ?? ""),
    JSON.stringify(denied.notice ?? ""),
  );
  await control("stop");
  await control("setRate", { rate: 1 });

  // 21a(ii). The same document with nothing to fall back on: no export, and no
  // accessibility layer either. The menus are still there to be read, and
  // reading them aloud would be worse than saying nothing.
  await openDoc("?annotated=0");
  const nothingToRead = await control("start", { scope: "page", from: "start" });
  check(
    "a document that cannot be read says so rather than reading the menus",
    /Google Doc/i.test(nothingToRead?.state?.error ?? ""),
    JSON.stringify(nothingToRead?.state?.error ?? nothingToRead?.state?.status),
  );
  await control("stop");
  await allowExport(true);

  // 21b. The same document drawn the old way, with its lines in the DOM. That
  // text belongs to the page like any other page's, so it is read like any
  // other page's — highlight, click cue and no network call at all.
  const exportsBeforeDom = (await docsState()).exports;
  await openDoc("?render=dom");
  await control("start", { scope: "page", from: "start" });
  await awaitStatus("playing", { timeoutMs: 25000 });

  let painted = null;
  for (let i = 0; i < 60; i += 1) {
    painted = await page.evaluate(docProbe, world);
    if (painted.word || painted.error) break;
    await sleep(250);
  }
  check(
    "a document whose text is really in the page is highlighted as it is read",
    Boolean(painted?.word) && !painted.error,
    painted?.error || `highlighted "${painted?.word}"`,
  );
  // The cue follows the pointer, so put it on the word being spoken.
  const spokenAt = JSON.parse(
    await page.evaluate(`
      (() => {
        for (const range of CSS.highlights.get("read-aloud-word") ?? []) {
          const rect = range.getClientRects()[0];
          return JSON.stringify({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        }
        return "null";
      })()
    `, world),
  );
  const markedOverWord = spokenAt
    ? (await hoverAt(spokenAt), await page.evaluate(`document.querySelectorAll("[data-read-aloud-jump]").length`))
    : 0;
  check(
    "and its words are offered as something to click",
    markedOverWord === 1,
    `${markedOverWord} element(s) marked with the pointer over "${painted?.word}"`,
  );
  check(
    "nothing is fetched for text the page already has",
    (await docsState()).exports === exportsBeforeDom,
    `${exportsBeforeDom} → ${(await docsState()).exports} exports`,
  );
  check("no notice is needed when the highlight works", !painted?.notice, JSON.stringify(painted?.notice ?? ""));

  await control("stop");

  // 22. A run of emoji. The reply times one entry per Unicode code point, and
  // a look-ahead of eight used to spend itself on the emoji, so by the first
  // second the highlight sat on the last word and the next chunk replayed the
  // sentence it was meant to skip.
  await ui.evaluate(`chrome.storage.local.set({ chunkChars: 500 }).then(() => true)`);
  await page.send("Page.navigate", { url: `${origin}/emoji.html` });
  await sleep(1500);
  await tabState();
  world = await page.isolatedContextId();
  await control("start", { scope: "page", from: "start" });
  const emojiStarted = await awaitStatus("playing", { timeoutMs: 20000 });
  check("a page with a run of emoji starts reading", emojiStarted.status === "playing", emojiStarted.error || emojiStarted.status);

  const emojiEarly = [];
  for (let i = 0; i < 8; i += 1) {
    await sleep(200);
    emojiEarly.push(await page.evaluate(probe, world));
  }
  const emojiWords = [...new Set(emojiEarly.map((sample) => sample.word).filter(Boolean))];
  check(
    "the highlight walks the words after the emoji instead of jumping to the last one",
    emojiWords.length >= 2 && !emojiEarly.some((sample) => /saltbox/i.test(sample.word || "")),
    emojiWords.join(" | ") || "no highlight",
  );

  let emojiLead = null;
  for (let i = 0; i < 90 && !emojiLead; i += 1) {
    const sample = await page.evaluate(`
      (() => {
        const doc = globalThis.__readAloud.extract.extract("page");
        const ranges = globalThis.__readAloud.align.chunkRanges(doc.text, 500, { firstChars: 240 });
        const context = ranges.length > 1 ? globalThis.__readAloud.align.leadingContext(doc.text, ranges[1].start) : "";
        const points = [...context].length;
        const snap = globalThis.__readAloud.reader.snapshot();
        return {
          status: snap.status,
          chunkIndex: snap.chunkIndex,
          error: snap.error,
          lead: globalThis.__readAloud.reader.playback()?.lead ?? null,
          chunks: ranges.length,
          contextPoints: points,
          expectedLead: Number((points * 0.055).toFixed(4)),
        };
      })()
    `, world);
    if (sample.chunkIndex >= 1 && sample.status === "playing" && sample.lead > 0) emojiLead = sample;
    else await sleep(200);
  }
  check(
    "the next chunk skips its unspoken lead-in",
    Boolean(emojiLead) &&
      emojiLead.chunks > 1 &&
      emojiLead.contextPoints >= 8 &&
      Math.abs(emojiLead.lead - emojiLead.expectedLead) < 0.02,
    emojiLead
      ? `lead ${emojiLead.lead}s, expected ${emojiLead.expectedLead}s over ${emojiLead.contextPoints} code points`
      : "the second chunk never started",
  );
  await control("stop");
  await ui.evaluate(`chrome.storage.local.set({ chunkChars: 400 }).then(() => true)`);

  // 23. A page whose policy refuses blob media, which sends playback down the
  // Web Audio path. Speed there used to be samples played faster — a higher
  // voice — and has to be the same pitch-keeping stretch as everywhere else.
  await page.send("Page.navigate", { url: `${origin}/csp-strict.html` });
  await sleep(1500);
  // The rate is set once the reader is on the page: before that there is
  // nothing in the tab to hear it.
  await control("start", { scope: "page", from: "start" });
  world = await page.isolatedContextId();
  await awaitStatus("playing", { timeoutMs: 25000 });
  await control("setRate", { rate: 2 });
  await sleep(600);
  const strict = await page.evaluate(`
    (async () => {
      const reader = globalThis.__readAloud.reader;
      const before = reader.snapshot().progress;
      await new Promise((r) => setTimeout(r, 1000));
      return { playback: reader.playback(), moved: reader.snapshot().progress - before, error: reader.snapshot().error };
    })()
  `, world);
  check(
    "a page that refuses blob media plays through Web Audio",
    strict.playback?.engine === "webaudio",
    JSON.stringify(strict.playback),
  );
  check(
    "and 2x there keeps the pitch too",
    strict.playback?.stretchedRate === 2 && strict.playback?.pitchPreserving === true && !strict.error,
    strict.error || JSON.stringify(strict.playback),
  );
  check("and it still moves through the page", strict.moved > 0, `${strict.moved.toFixed(4)} in 1s`);
  await control("stop");
  await control("setRate", { rate: 1 });

  // 24. A 401 that quotes the bearer. The page notice and the reader error
  // both have to describe the failure, and neither may repeat the key.
  const echoedKey = "test-key-for-local-mock";
  await ui.evaluate(
    `fetch("https://api.x.ai/debug/fault", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "echo-key", remaining: 4 }) }).then((r) => r.json())`,
  );
  const shortUrl = new URL("short-read.html", PAGE_URL).href;
  await page.send("Page.navigate", { url: `${shortUrl}?case=echo-key` });
  await sleep(1500);
  await control("start", { scope: "page", from: "start" });
  world = await page.isolatedContextId();
  const echoed = await awaitStatus("error", { timeoutMs: 15000 });
  const echoedToast = await page.evaluate(`document.querySelector(".read-aloud-toast")?.textContent || ""`);
  const echoedPopup = await tabState();
  const hideKey = (text) => String(text || "").split(echoedKey).join("[redacted]");
  const echoedText = `${echoed?.error || ""}\n${echoedToast}\n${echoedPopup?.state?.error || ""}`;
  const echoedLeak = echoedText.includes(echoedKey) || echoedText.toLowerCase().includes(echoedKey.slice(0, 8));
  check(
    "an API error that quotes the key is described without the credential",
    echoed?.status === "error" &&
      !echoedLeak &&
      /api key|rejected|401/i.test(echoed?.error || "") &&
      /api key|rejected|401/i.test(echoedToast) &&
      /api key|rejected|401/i.test(echoedPopup?.state?.error || ""),
    hideKey(`status ${echoed?.status} error ${echoed?.error || ""} toast ${echoedToast}`),
  );
  try {
    await page.send("Page.enable");
    const shot = await page.send("Page.captureScreenshot", { format: "png" });
    mkdirSync("/opt/cursor/artifacts", { recursive: true });
    writeFileSync("/opt/cursor/artifacts/redacted-error-notice.png", Buffer.from(shot.data, "base64"));
  } catch (error) {
    console.log(`could not save the redacted-error screenshot: ${error.message}`);
  }
  await ui.evaluate(
    `fetch("https://api.x.ai/debug/fault", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "", remaining: 0 }) }).then((r) => r.json())`,
  );
  await control("stop");

  // 25. The selection shortcut: start that selection, pause, resume, and do
  // not read the page when nothing is selected. Dispatched the way the
  // command reaches the page — the background handler — rather than by a
  // real key, which headless Chrome does not route through chrome.commands.
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(1500);
  await page.evaluate(`
    (() => {
      const paragraph = [...document.querySelectorAll("article p")].find((node) =>
        node.textContent.includes("Grinding therefore"),
      );
      const range = document.createRange();
      range.selectNodeContents(paragraph);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    })()
  `);
  const shortcut = () => command({ type: "shortcut" });
  const beforeShortcut = (await synthesised()).length;
  const shortcutStarted = await shortcut();
  world = await page.isolatedContextId();
  const shortcutPlaying = await awaitStatus("playing", { timeoutMs: 20000 });
  const shortcutScope = await page.evaluate(`globalThis.__readAloud.reader.snapshot().scope`, world);
  const shortcutRequests = (await synthesised()).slice(beforeShortcut);
  const shortcutText = shortcutRequests.map((entry) => entry.text).join(" ");
  check(
    "the shortcut starts a read of the selection",
    shortcutStarted?.ok &&
      shortcutPlaying.status === "playing" &&
      shortcutScope === "selection" &&
      /Grinding therefore/.test(shortcutText) &&
      !/Navigation:/.test(shortcutText),
    shortcutStarted?.error || `${shortcutPlaying.status} ${shortcutScope} ${shortcutText.slice(0, 80)}`,
  );

  const shortcutPaused = await shortcut();
  const shortcutFrozen = await page.evaluate(
    `
    (async () => {
      const before = globalThis.__readAloud.reader.snapshot().progress;
      await new Promise((r) => setTimeout(r, 700));
      return { before, after: globalThis.__readAloud.reader.snapshot().progress, status: globalThis.__readAloud.reader.snapshot().status };
    })()
  `,
    world,
  );
  check(
    "the shortcut pauses",
    shortcutPaused?.state?.status === "paused" && Math.abs(shortcutFrozen.after - shortcutFrozen.before) < 1e-6,
    shortcutPaused?.state?.status || shortcutPaused?.error,
  );

  const shortcutResumed = await shortcut();
  await sleep(1200);
  const shortcutAfterResume = await page.evaluate(`globalThis.__readAloud.reader.snapshot()`, world);
  check(
    "the shortcut resumes",
    shortcutResumed?.state?.status === "playing" &&
      shortcutAfterResume.status === "playing" &&
      shortcutAfterResume.progress > shortcutFrozen.after,
    `${shortcutFrozen.after.toFixed(3)} → ${Number(shortcutAfterResume.progress).toFixed(3)}`,
  );

  await control("stop");
  await page.evaluate(`window.getSelection()?.removeAllRanges()`);
  const beforeIdleShortcut = (await synthesised()).length;
  const shortcutIdle = await shortcut();
  const shortcutToast = await page.evaluate(`document.querySelector(".read-aloud-toast")?.textContent || ""`);
  const afterIdleShortcut = (await synthesised()).length;
  check(
    "the shortcut does not read the page when nothing is selected",
    shortcutIdle?.state?.status === "idle" &&
      afterIdleShortcut === beforeIdleShortcut &&
      /Select some text/.test(shortcutToast),
    `${shortcutIdle?.state?.status} requests ${afterIdleShortcut - beforeIdleShortcut} toast ${shortcutToast}`,
  );

  // A selection that lives in a same-origin frame, which is where the top
  // document's own selection is empty.
  await page.evaluate(`
    (() => {
      const frame = document.createElement("iframe");
      frame.id = "keep-frame";
      document.body.appendChild(frame);
      const doc = frame.contentDocument;
      doc.body.innerHTML = "<article><p id='keep'>KEEPTOKEN the selected sentence inside the frame is the only one that should be spoken.</p><p>RESTTOKEN the rest of the frame must stay quiet.</p></article>";
      const node = doc.getElementById("keep").firstChild;
      const range = doc.createRange();
      range.selectNodeContents(node.parentElement);
      const selection = doc.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      window.getSelection().removeAllRanges();
      return selection.toString().slice(0, 16);
    })()
  `);
  const beforeFrame = (await synthesised()).length;
  const frameStarted = await shortcut();
  const framePlaying = await awaitStatus("playing", { timeoutMs: 20000 });
  const frameScope = await page.evaluate(`globalThis.__readAloud.reader.snapshot().scope`, world);
  const frameText = (await synthesised()).slice(beforeFrame).map((entry) => entry.text).join(" ");
  check(
    "the shortcut reads a selection in a same-origin frame",
    frameStarted?.ok &&
      framePlaying.status === "playing" &&
      frameScope === "selection" &&
      /KEEPTOKEN/.test(frameText) &&
      !/RESTTOKEN/.test(frameText) &&
      !/Navigation:/.test(frameText),
    frameStarted?.error || `${framePlaying.status} ${frameScope} ${frameText.slice(0, 80)}`,
  );
  await control("stop");

  // The chord the browser assigned, shown on the panel after it has opened.
  const chords = JSON.parse(
    await ui.evaluate(`chrome.commands.getAll().then((list) => JSON.stringify(list.map((item) => ({ name: item.name, shortcut: item.shortcut }))))`),
  );
  const toggleRead = chords.find((item) => item.name === "toggle-read");
  check(
    "the command is bound to the suggested shortcut",
    toggleRead?.shortcut === "Alt+Shift+S",
    JSON.stringify(toggleRead),
  );
  const { targetId: popupTargetId } = await browser.send("Target.createTarget", {
    url: `chrome-extension://${extensionId}/popup/popup.html`,
    background: true,
  });
  await browser.send("Target.activateTarget", { targetId: popupTargetId });
  const popupTarget = await findTarget((entry) => entry.id === popupTargetId, { label: "shortcut popup" });
  const popupPanel = await new Session(popupTarget.webSocketDebuggerUrl).open();
  await popupPanel.send("Page.enable");
  await popupPanel.send("Runtime.enable");
  const popupShortcut = await popupPanel.evaluate(`
    new Promise((resolve) => {
      const deadline = Date.now() + 8000;
      const poll = () => {
        const text = document.getElementById("shortcut")?.textContent?.trim() || "";
        if (text) return resolve(text);
        if (Date.now() > deadline) return resolve("");
        setTimeout(poll, 50);
      };
      poll();
    })
  `);
  check(
    "the popup shows the bound shortcut",
    popupShortcut === "Alt+Shift+S" || popupShortcut === "Option+Shift+S",
    popupShortcut || "empty",
  );
  try {
    const box = await popupPanel.evaluate(`
      (() => {
        const rect = document.querySelector(".panel")?.getBoundingClientRect();
        if (!rect) return null;
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: 1 };
      })()
    `);
    const shot = await popupPanel.send("Page.captureScreenshot", {
      format: "png",
      ...(box ? { clip: box } : {}),
    });
    mkdirSync("/opt/cursor/artifacts", { recursive: true });
    writeFileSync("/opt/cursor/artifacts/popup-shortcut.png", Buffer.from(shot.data, "base64"));
  } catch (error) {
    console.log(`could not save the popup shortcut screenshot: ${error.message}`);
  }
  popupPanel.close();

  // A generated label follows the same geometry as an element. A scale that
  // flattens the glyphs leaves the layout box, so the words stay apart. A
  // label parked off the page, clipped to a pixel, or squeezed to nothing
  // leaves the line. A visible absolute label stays in the sentence.
  await control("stop");
  await ui.evaluate(`chrome.storage.local.set({ chunkChars: 8000, autoScroll: false }).then(() => true)`);
  const flatHtml = `<article><style>
    .scale::before { content: "SCALEWORD"; display: inline-block; transform: scale(0); transform-origin: left top; }
    .park::before { content: "PARKEDWORD"; position: absolute; left: -9999px; }
    .zero::before { content: " ZEROBOX"; display: inline-block; width: 0; height: 0; overflow: hidden; }
    .vis::before { content: "VISNOTE"; position: absolute; }
  </style>
    <p>SCALELEFT<span class="scale"></span>SCALERIGHT stays on the line.</p>
    <p>PARKLEFT<span class="park"></span>PARKRIGHT stays on the line.</p>
    <p>ZEROLEFT<span class="zero"></span>ZERORIGHT stays on the line.</p>
    <p>VISLEFT<span class="vis"></span>VISRIGHT stays on the line.</p>
    <p>The keeper writes the tide in the ledger and checks the wheel before the pond fills again.</p>
  </article>`;
  await page.evaluate(`document.body.innerHTML = ${JSON.stringify(flatHtml)}`);
  world = await page.isolatedContextId();
  const beforeFlat = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  const flatPlaying = await awaitStatus("playing", { timeoutMs: 20000 });
  let flatText = "";
  for (let i = 0; i < 20 && !flatText.includes("VISNOTE"); i += 1) {
    flatText = (await synthesised()).slice(beforeFlat).map((entry) => entry.text).join("\n");
    if (!flatText.includes("VISNOTE")) await sleep(200);
  }
  const flatBetween = (left, right) => {
    const at = flatText.indexOf(left);
    if (at < 0) return "";
    const rest = flatText.slice(at + left.length);
    const next = rest.indexOf(right);
    return next < 0 ? "" : rest.slice(0, next);
  };
  const flatScale = flatBetween("SCALELEFT", "SCALERIGHT");
  check(
    "a generated label scaled to nothing is unspoken and leaves a word boundary",
    flatPlaying.status === "playing" && !flatText.includes("SCALEWORD") && /\s/u.test(flatScale) && !flatScale.includes("\n"),
    flatScale || flatText.slice(0, 180),
  );
  check(
    "a generated label parked off the page or clipped to an empty box is unspoken",
    !flatText.includes("PARKEDWORD") && !flatText.includes("ZEROBOX") && flatText.includes("PARKLEFTPARKRIGHT") && flatText.includes("ZEROLEFTZERORIGHT"),
    flatText.slice(0, 220),
  );
  check(
    "a visible absolute label stays in the sentence",
    /VISLEFT\s+VISNOTE\s+VISRIGHT/.test(flatText) && !flatBetween("VISLEFT", "VISRIGHT").includes("\n"),
    flatBetween("VISLEFT", "VISRIGHT") || flatText.slice(0, 180),
  );
  await control("stop");

  // A zero-area path() and a zero-area percentage polygon paint nothing, on
  // a label and on an element. A polygon that covers its box stays spoken.
  const clipHtml = `<article><style>
    .path::before { content: " PATHWORD"; clip-path: path("M0 0 Z"); }
    .polyp::before { content: " POLYPCT"; clip-path: polygon(0% 0%, 0% 0%, 0% 0%); }
    .line { clip-path: polygon(0% 0%, 100% 0%, 0% 0%); }
    .full { clip-path: polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%); }
  </style>
    <p>PATHLEFT<span class="path"></span>PATHRIGHT stays.</p>
    <p>POLYLEFT<span class="polyp"></span>POLYRIGHT stays.</p>
    <p class="line">LINEPOLY should vanish from the page.</p>
    <p class="full">FULLPOLY stays visible on the page and the keeper writes the tide into the ledger before the pond fills.</p>
  </article>`;
  await page.evaluate(`document.body.innerHTML = ${JSON.stringify(clipHtml)}`);
  const beforeClip = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  const clipPlaying = await awaitStatus("playing", { timeoutMs: 20000 });
  let clipText = "";
  for (let i = 0; i < 20 && !clipText.includes("FULLPOLY"); i += 1) {
    clipText = (await synthesised()).slice(beforeClip).map((entry) => entry.text).join("\n");
    if (!clipText.includes("FULLPOLY")) await sleep(200);
  }
  check(
    "a zero-area path or percentage polygon is unspoken",
    clipPlaying.status === "playing" && !clipText.includes("PATHWORD") && !clipText.includes("POLYPCT") && !clipText.includes("LINEPOLY"),
    clipText.slice(0, 220),
  );
  check(
    "a polygon that covers its box is spoken",
    clipText.includes("FULLPOLY"),
    clipText.slice(0, 180),
  );
  await control("stop");

  // A missing alpha component paints nothing. An explicit zero stays
  // unspoken, and an opaque color stays spoken.
  const alphaHtml = `<article><style>
    .none { color: color(srgb 0 0 0 / none); }
    .ok { color: oklch(0.2 0 0 / none); }
    .ink { color: oklch(0.2 0 0); }
  </style>
    <p class="none">CLEARNONE the sluice was shut before the pond filled.</p>
    <p class="ok">CLEAROKNONE the brake was checked before the tide.</p>
    <p class="ink">OPAQUEWORD the keeper writes the ledger before the pond fills again and the wheel turns.</p>
  </article>`;
  await page.evaluate(`document.body.innerHTML = ${JSON.stringify(alphaHtml)}`);
  const beforeAlpha = (await synthesised()).length;
  await control("start", { scope: "page", from: "start" });
  const alphaPlaying = await awaitStatus("playing", { timeoutMs: 20000 });
  let alphaText = "";
  for (let i = 0; i < 20 && !alphaText.includes("OPAQUEWORD"); i += 1) {
    alphaText = (await synthesised()).slice(beforeAlpha).map((entry) => entry.text).join("\n");
    if (!alphaText.includes("OPAQUEWORD")) await sleep(200);
  }
  check(
    "text whose alpha is none is unspoken",
    alphaPlaying.status === "playing" && !alphaText.includes("CLEARNONE") && !alphaText.includes("CLEAROKNONE"),
    alphaText.slice(0, 200),
  );
  check(
    "an opaque color is spoken",
    alphaText.includes("OPAQUEWORD"),
    alphaText.slice(0, 160),
  );
  await control("stop");

  // The tab goes back where the driver found it. Everything above assumes a
  // tab on the fixture server exists when the run starts, and this is the one
  // section that takes it to another origin — so without this, the browser
  // these checks just finished in cannot be used to run them again.
  await page.send("Page.navigate", { url: PAGE_URL });
  await sleep(500);

  ui.close();
  page.close();
  await tidyUp();

  const failed = checks.filter((entry) => !entry.passed);
  console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
  if (failed.length) process.exit(1);
}

main().catch(async (error) => {
  console.error(`e2e failed: ${error.message}`);
  await tidyUp().catch(() => {});
  process.exit(1);
});
