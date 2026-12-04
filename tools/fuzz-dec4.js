/**
 * Playback, popup, highlight, and lifecycle scenarios for seed 20261204.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.6 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const SEEN = "SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel that turns twice a day.";

export const dec4Pages = new Map();

dec4Pages.set(
  "visibility-shown.html",
  shell(
    "Shown inside hidden",
    `<article>
      <div id="box" style="visibility:hidden">
        <p id="shown" style="visibility:visible">SHOWTOKEN this line is painted on the page inside a hidden box and must be read.</p>
      </div>
      <p>${SEEN}</p>
    </article>`,
  ),
);

dec4Pages.set(
  "white-on-white.html",
  shell(
    "White ink",
    `<article>
      <p id="blank" style="color:#ffffff;background:#ffffff">WHITETOKEN this sentence is white on white and is not on the page.</p>
      <p id="ink" style="color:#ffffff;background:#14202b;padding:8px 12px">DARKTOKEN white letters on a dark panel are on the page and must be read.</p>
      <p>${SEEN}</p>
    </article>`,
  ),
);

dec4Pages.set(
  "generated-label.html",
  shell(
    "Generated label",
    `<article>
      <p id="note" class="note">the sluice was shut before the pond filled and the keeper wrote the hour.</p>
      <p>${SEEN}</p>
    </article>`,
    `.note::before { content: "BEFORETOKEN "; font-weight: 700; }`,
  ),
);

dec4Pages.set(
  "list-number.html",
  shell(
    "Numbered steps",
    `<article>
      <ol>
        <li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li>
        <li id="two">NEXTOKEN the brake was checked and the elm peg driven home.</li>
      </ol>
      <p>${SEEN}</p>
    </article>`,
  ),
);

dec4Pages.set(
  "closed-popover.html",
  shell(
    "Closed popover",
    `<article>
      <p>${SEEN}</p>
      <p>The wheel turns and the keeper walks the length of the dam before the tide returns.</p>
    </article>
    <div id="pop" popover>POPTOKEN this closed popover is not on the page and must stay silent.</div>`,
  ),
);

dec4Pages.set(
  "two-lines.html",
  shell(
    "Two beats",
    `<article>
      <p id="one">FIRSTTOKEN the morning note names the sluice and the brake before the pond fills.</p>
      <p id="two" style="margin-top:48px">SECONDTOKEN the evening note names the elm bucket and the spring tide.</p>
    </article>`,
  ),
);

export function dec4Scenarios(ctx) {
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
    resetMock,
    requests,
    article,
    save,
    screenshot,
    evaluate,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
  } = ctx;

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function readPage(name) {
    await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
    await navigate(`${name}?seed=${SEED}`);
    await control("start", { scope: "page", from: "start" });
    const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
    const text = await spoken();
    return { playing, text };
  }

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

  return [
    {
      name: "visibility-shown",
      bug: "A visible line inside a hidden box is never read",
      async run() {
        const { playing, text } = await readPage("visibility-shown.html");
        const facts = await evaluate(`(() => {
          const shown = document.getElementById("shown");
          const box = document.getElementById("box");
          const rect = shown.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + 12, rect.top + rect.height / 2);
          return {
            child: getComputedStyle(shown).visibility,
            parent: getComputedStyle(box).visibility,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            hit: hit === shown || shown.contains(hit),
          };
        })()`);
        const path = save("visibility-shown.json", { seed: SEED, facts, status: playing.status, head: text.slice(0, 280) });
        await screenshot("visibility-shown.png").catch(() => {});
        const skipped = facts.hit && facts.child === "visible" && facts.parent === "hidden" && !text.includes("SHOWTOKEN") && text.includes("SEENTOKEN");
        return {
          ok: skipped,
          detail: skipped
            ? "the painted line was on screen and was not spoken"
            : `status ${playing.status} hit ${facts.hit} visibility ${facts.child}/${facts.parent} box ${facts.width}x${facts.height} head ${text.slice(0, 120)}`,
          evidence: path,
        };
      },
    },
    {
      name: "white-on-white",
      bug: "White text on a white page is read aloud",
      async run() {
        const { playing, text } = await readPage("white-on-white.html");
        const colors = await evaluate(`(() => {
          const blank = getComputedStyle(document.getElementById("blank"));
          const ink = getComputedStyle(document.getElementById("ink"));
          const rect = document.getElementById("blank").getBoundingClientRect();
          return {
            blank: blank.color,
            blankBg: blank.backgroundColor,
            ink: ink.color,
            inkBg: ink.backgroundColor,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        })()`);
        const path = save("white-on-white.json", { seed: SEED, colors, status: playing.status, hasWhite: text.includes("WHITETOKEN"), hasDark: text.includes("DARKTOKEN"), head: text.slice(0, 320) });
        await screenshot("white-on-white.png").catch(() => {});
        const sameInk = colors.blank === colors.blankBg && colors.width > 40;
        const read = sameInk && text.includes("WHITETOKEN") && text.includes("DARKTOKEN");
        return {
          ok: read,
          detail: read
            ? "white letters on the white page were spoken, and the dark panel was too"
            : `white ${text.includes("WHITETOKEN")} dark ${text.includes("DARKTOKEN")} colors ${JSON.stringify(colors)}`,
          evidence: path,
        };
      },
    },
    {
      name: "generated-label",
      bug: "A label drawn before the sentence is never spoken",
      async run() {
        const { playing, text } = await readPage("generated-label.html");
        const label = await evaluate(`(() => {
          const value = getComputedStyle(document.getElementById("note"), "::before").content;
          const rect = document.getElementById("note").getBoundingClientRect();
          return { content: value, width: Math.round(rect.width) };
        })()`);
        const path = save("generated-label.json", { seed: SEED, label, status: playing.status, head: text.slice(0, 240) });
        await screenshot("generated-label.png").catch(() => {});
        const skipped = label.content.includes("BEFORETOKEN") && label.width > 40 && !text.includes("BEFORETOKEN") && text.includes("sluice");
        return {
          ok: skipped,
          detail: skipped
            ? "BEFORETOKEN was painted at the start of the sentence and was not spoken"
            : `content ${label.content} spoken ${text.includes("BEFORETOKEN")} head ${text.slice(0, 100)}`,
          evidence: path,
        };
      },
    },
    {
      name: "list-number",
      bug: "A numbered step is spoken without its number",
      async run() {
        const { playing, text } = await readPage("list-number.html");
        const marker = await evaluate(`(() => {
          const item = document.getElementById("one");
          const value = getComputedStyle(item, "::marker").content;
          return { marker: value, list: getComputedStyle(item.parentElement).listStyleType };
        })()`);
        const path = save("list-number.json", { seed: SEED, marker, status: playing.status, head: text.slice(0, 240) });
        await screenshot("list-number.png").catch(() => {});
        const itemAt = text.indexOf("ITEMTOKEN");
        const numbered = itemAt >= 0 && /1/.test(text.slice(Math.max(0, itemAt - 8), itemAt));
        const dropped = marker.list === "decimal" && text.includes("ITEMTOKEN") && text.includes("NEXTOKEN") && !numbered;
        return {
          ok: dropped,
          detail: dropped
            ? "the decimal markers were on the page and neither number was spoken"
            : `marker ${JSON.stringify(marker)} numbered ${numbered} head ${text.slice(0, 120)}`,
          evidence: path,
        };
      },
    },
    {
      name: "closed-popover",
      async run() {
        const { playing, text } = await readPage("closed-popover.html");
        const hidden = await evaluate(`(() => {
          const pop = document.getElementById("pop");
          const style = getComputedStyle(pop);
          return { display: style.display, matches: pop.matches(":popover-open"), width: Math.round(pop.getBoundingClientRect().width) };
        })()`);
        const path = save("closed-popover.json", { seed: SEED, hidden, status: playing.status, hasPop: text.includes("POPTOKEN"), hasSeen: text.includes("SEENTOKEN") });
        const ok = text.includes("SEENTOKEN") && !text.includes("POPTOKEN") && hidden.display === "none";
        return {
          ok,
          detail: ok
            ? "the closed popover stayed silent"
            : `display ${hidden.display} pop ${text.includes("POPTOKEN")} seen ${text.includes("SEENTOKEN")}`,
          evidence: path,
        };
      },
    },
    {
      name: "playback-clock",
      async run() {
        const problems = [];
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate(`article.html?clock=${SEED}`);
        const before = (await requests()).length;
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.25, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };

        const agree = async () => {
          const sample = await probe();
          const live = await evaluate(`(() => {
            const text = globalThis.__readAloud.extract.extract("page")?.text || "";
            const wordRange = CSS.highlights?.get?.("read-aloud-word");
            const sentenceRange = CSS.highlights?.get?.("read-aloud-sentence");
            let word = "";
            let sentenceText = "";
            if (wordRange) for (const range of wordRange) { word = range.toString(); break; }
            if (sentenceRange) for (const range of sentenceRange) { sentenceText += range.toString(); }
            const audio = globalThis.__audios?.at(-1);
            const playback = globalThis.__readAloud.reader.playback?.() || {};
            const stretched = playback.stretchedRate || 1;
            const lead = playback.lead || 0;
            const original = audio ? Math.max(0, audio.currentTime * stretched - lead) : 0;
            const charIndex = Math.round(original / 0.055);
            let best = -1;
            if (word) {
              for (let from = 0; from < text.length; ) {
                const at = text.indexOf(word, from);
                if (at < 0) break;
                if (best < 0 || Math.abs(at - charIndex) < Math.abs(best - charIndex)) best = at;
                from = at + Math.max(1, word.length);
              }
            }
            const near = best >= 0 && charIndex + 2 >= best && charIndex <= best + word.length + 14;
            return {
              word,
              sentenceHasWord: !word || sentenceText.includes(word),
              near,
              charIndex,
              best,
              original: Number(original.toFixed(3)),
              stretched,
              rate: playback.rate,
              pitch: playback.pitchPreserving,
              status: globalThis.__readAloud.reader.snapshot().status,
            };
          })()`);
          return { sample, live };
        };

        const atOne = await agree();
        if (!atOne.live.near) problems.push(`1x highlight "${atOne.live.word}" at char ${atOne.live.charIndex} best ${atOne.live.best}`);
        if (!atOne.live.sentenceHasWord) problems.push(`1x word outside sentence "${atOne.live.word}"`);
        if (atOne.live.pitch !== true || atOne.sample.rates.some((rate) => rate !== 1)) problems.push(`1x pitch ${atOne.live.pitch} rates ${atOne.sample.rates}`);

        for (const rate of [2, 0.5, 3]) {
          await control("setRate", { rate });
          const settled = await until((sample) => Math.abs((sample.playback?.stretchedRate ?? 0) - rate) < 0.05 && sample.status === "playing", 8000);
          await sleep(350);
          const seen = await agree();
          if (settled.status !== "playing") problems.push(`${rate}x status ${settled.status}`);
          if (seen.live.pitch !== true) problems.push(`${rate}x pitch moved`);
          if (seen.sample.rates.some((value) => value !== 1)) problems.push(`${rate}x playbackRate ${seen.sample.rates}`);
          if (Math.abs((seen.live.stretched ?? 0) - rate) > 0.05) problems.push(`${rate}x stretched ${seen.live.stretched}`);
          if (!seen.live.near) problems.push(`${rate}x highlight "${seen.live.word}" at char ${seen.live.charIndex} best ${seen.live.best}`);
          if (!seen.live.sentenceHasWord) problems.push(`${rate}x word outside sentence`);
        }

        const asked = await requests();
        if (asked.some((entry) => entry.speed !== 1)) problems.push(`api speed ${asked.map((entry) => entry.speed).join(",")}`);

        await control("pause");
        const held = await probe();
        await sleep(400);
        const still = await probe();
        if (still.status !== "paused" || Math.abs(still.time - held.time) > 0.08) problems.push(`pause did not hold ${held.time} -> ${still.time} ${still.status}`);
        const cue = await evaluate(`document.querySelectorAll("[data-read-aloud-jump]").length`);
        if (cue !== 0) problems.push(`jump cursor while paused (${cue})`);

        await control("resume");
        const again = await until((sample) => sample.status === "playing" && sample.time > held.time + 0.05, 8000);
        if (again.status !== "playing") problems.push(`resume stayed ${again.status}`);

        await control("stop");
        await sleep(500);
        const stopped = await probe();
        const sound = await audios();
        if (stopped.status !== "idle") problems.push(`stop status ${stopped.status}`);
        if (sound.playing !== 0) problems.push(`audio still playing after stop (${sound.playing})`);
        if (stopped.word) problems.push(`highlight remained "${stopped.word}"`);
        if (sound.session === "playing") problems.push(`media session still ${sound.session}`);

        const made = (await requests()).length;
        await control("start", { scope: "page", from: "start" });
        await until((sample) => sample.status === "playing" || sample.status === "error", 8000);
        const second = (await requests()).length - made;
        if (second !== 0) problems.push(`second read issued ${second} requests`);

        const path = save("playback-clock.json", { seed: SEED, problems, atOne: atOne.live, requests: made - before, second });
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.join("; ") : `highlight tracked at 1x, 2x, 0.5x and 3x; second read reused ${made - before} cached requests`,
          evidence: path,
        };
      },
    },
    {
      name: "speed-then-stop",
      async run() {
        await applySettings({ chunkChars: 2500, rate: 1, autoScroll: false });
        await navigate(`huge.html?speedstop=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.2, 12000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        await Promise.all([
          control("setRate", { rate: 2 }),
          control("setRate", { rate: 3 }),
          control("setRate", { rate: 0.5 }),
          control("stop"),
        ]);
        await sleep(900);
        const seen = await probe();
        const sound = await audios();
        const path = save("speed-then-stop.json", { seed: SEED, seen: { status: seen.status, time: seen.time, word: seen.word, rates: seen.rates, playback: seen.playback }, sound });
        await screenshot("speed-then-stop.png").catch(() => {});
        const silent = seen.status === "idle" && sound.playing === 0 && !seen.word;
        return {
          ok: silent,
          detail: silent
            ? "stop during a speed change left the page quiet"
            : `status ${seen.status} playing ${sound.playing} word ${seen.word || "none"} time ${seen.time}`,
          evidence: path,
        };
      },
    },
    {
      name: "nan-timestamps",
      bug: "Timestamps that are NaN stick the highlight on the last word of the chunk",
      async run() {
        await setFault("nan-timestamps", 4);
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`article.html?nan=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 12000);
        const words = [];
        for (let i = 0; i < 8; i += 1) {
          const sample = await probe();
          if (sample.word && words.at(-1) !== sample.word) words.push(sample.word);
          await sleep(200);
        }
        const last = await probe();
        const path = save("nan-timestamps.json", { seed: SEED, status: playing.status, error: playing.error, words, time: last.time });
        await screenshot("nan-timestamps.png").catch(() => {});
        const stuck = playing.status === "playing" && words.length === 1 && last.time > 0.8 && /wood/.test(words[0] || "");
        return {
          ok: stuck,
          detail: stuck
            ? `highlight stayed on "${words[0]}" while the clock reached ${last.time.toFixed(2)}s`
            : `status ${playing.status} ${playing.error || ""} words ${words.join(" | ") || "none"} time ${last.time}`,
          evidence: path,
        };
      },
    },
    {
      name: "edit-while-reading",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`two-lines.html?edit=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        await evaluate(`(() => {
          const node = document.getElementById("one").firstChild;
          node.data = "REPLACEDTOKEN the morning note was rewritten while it was being spoken aloud.";
        })()`);
        await sleep(700);
        const after = await probe();
        const sound = await audios();
        const path = save("edit-while-reading.json", {
          seed: SEED,
          before: playing.word,
          after: { status: after.status, word: after.word, error: after.error, time: after.time },
          sound,
        });
        const ok = after.status === "playing" && sound.playing === 1 && !after.error;
        return {
          ok,
          detail: ok
            ? `kept playing after the live paragraph changed ("${after.word}")`
            : `status ${after.status} playing ${sound.playing} error ${after.error} word ${after.word}`,
          evidence: path,
        };
      },
    },
    {
      name: "popup-transport",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 2, autoScroll: false, clickToJump: true });
        await navigate(`article.html?popup=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.15, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const opened = await openPopup();
        const first = await opened.popup.evaluate(`document.getElementById("status")?.textContent || ""`);
        const frame = await opened.popup.evaluate(`new Promise((resolve) => {
          const timer = setTimeout(() => resolve("timeout"), 1200);
          requestAnimationFrame(() => { clearTimeout(timer); resolve("frame"); });
        })`);
        await sleep(800);
        const view = await opened.popup.evaluate(`(() => ({
          status: document.getElementById("status")?.textContent || "",
          state: document.getElementById("status")?.dataset.state || "",
          rate: document.getElementById("rate-value")?.textContent || "",
          stopDisabled: document.getElementById("stop")?.disabled ?? null,
          toggle: document.getElementById("toggle-label")?.textContent || "",
        }))()`);
        const storedRate = await opened.popup.evaluate(`new Promise((resolve) => chrome.storage.local.get("rate", (values) => resolve(values.rate)))`);
        const readerRate = (await probe()).rate;
        await opened.popup.evaluate(`document.getElementById("toggle").click()`);
        await sleep(300);
        const paused = await probe();
        await opened.popup.evaluate(`document.getElementById("stop").click()`);
        await sleep(400);
        const stopped = await probe();
        const sound = await audios();
        await opened.close();
        const path = save("popup-transport.json", { seed: SEED, first, frame, storedRate, readerRate, view, paused: paused.status, stopped: stopped.status, sound });
        const problems = [];
        if (view.state !== "playing") problems.push(`popup state ${view.state} (${view.status}) while reader was playing`);
        if (frame === "frame" && readerRate === 2 && storedRate === 2 && !String(view.rate).startsWith("2")) {
          problems.push(`popup rate ${view.rate} while storage and the reader were at 2x`);
        }
        if (paused.status !== "paused") problems.push(`popup pause left the reader ${paused.status}`);
        if (stopped.status !== "idle" || sound.playing !== 0) problems.push(`popup stop left ${stopped.status} playing ${sound.playing}`);
        return {
          ok: problems.length === 0 && first.length > 0,
          detail: problems.length ? problems.join("; ") : `popup showed ${view.state}, then pause and stop agreed`,
          evidence: path,
        };
      },
    },
    {
      name: "late-audio-after-stop",
      async run() {
        await setTiming({ base: 1600, perChar: 0, timestamps: 0 });
        await applySettings({ chunkChars: 4000, rate: 1 });
        await navigate(`article.html?late=${SEED}`);
        const started = await control("start", { scope: "page", from: "start" });
        if (started?.state?.status !== "loading") return { ok: false, detail: `wanted loading, got ${started?.state?.status}` };
        await control("stop");
        await sleep(2200);
        const seen = await probe();
        const sound = await audios();
        const path = save("late-audio-after-stop.json", { seed: SEED, status: seen.status, time: seen.time, word: seen.word, sound });
        const quiet = seen.status === "idle" && sound.playing === 0 && !seen.word;
        return {
          ok: quiet,
          detail: quiet
            ? "the chunk that arrived after stop stayed silent"
            : `status ${seen.status} playing ${sound.playing} time ${seen.time} word ${seen.word || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "worker-restart",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false });
        await navigate(`article.html?worker=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.2, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const targets = await browser.send("Target.getTargets");
        const worker = (targets.targetInfos || []).find((target) => target.type === "service_worker" && String(target.url || "").includes(extensionId()));
        if (!worker) return { ok: false, detail: "no extension service worker to restart" };
        await browser.send("Target.closeTarget", { targetId: worker.targetId });
        await sleep(400);
        const during = await probe();
        const sound = await audios();
        const paused = await control("pause");
        await sleep(250);
        const after = await probe();
        const path = save("worker-restart.json", {
          seed: SEED,
          during: { status: during.status, time: during.time, word: during.word },
          sound,
          pause: paused?.state?.status || paused?.error || null,
          after: { status: after.status, time: after.time },
        });
        const problems = [];
        if (during.status !== "playing" || sound.playing !== 1) problems.push(`audio died with the worker (${during.status}, playing ${sound.playing})`);
        if (after.status !== "paused") problems.push(`pause after restart stayed ${after.status} (${paused?.error || "no error"})`);
        return {
          ok: problems.length === 0,
          detail: problems.length ? problems.join("; ") : "audio kept going and pause reached the restarted worker",
          evidence: path,
        };
      },
    },
    {
      name: "jump-by-click",
      async run() {
        await applySettings({ chunkChars: 4000, rate: 1, autoScroll: false, clickToJump: true });
        await navigate(`two-lines.html?jump=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 10000);
        if (playing.status !== "playing") return { ok: false, detail: `did not start ${playing.status}` };
        const point = await evaluate(`(() => {
          const rect = document.getElementById("two").getBoundingClientRect();
          return { x: rect.left + 24, y: rect.top + rect.height / 2 };
        })()`);
        await article.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
        await sleep(120);
        const cursor = await evaluate(`getComputedStyle(document.elementFromPoint(${Math.round(point.x)}, ${Math.round(point.y)})).cursor`);
        const before = (await requests()).length;
        await article.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
        await article.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
        const landed = await until((sample) => sample.word && /evening|elm|spring|SECOND/i.test(sample.word), 6000);
        const made = (await requests()).length - before;
        const path = save("jump-by-click.json", { seed: SEED, cursor, from: playing.word, landed: landed.word, status: landed.status, made });
        const ok = cursor === "pointer" && landed.status === "playing" && /evening|elm|spring|SECOND/i.test(landed.word || "");
        return {
          ok,
          detail: ok
            ? `cursor ${cursor}, jumped from "${playing.word}" to "${landed.word}"`
            : `cursor ${cursor} status ${landed.status} word ${landed.word} requests ${made}`,
          evidence: path,
        };
      },
    },
  ];
}
