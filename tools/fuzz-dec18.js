/**
 * Adversarial scenarios for seed 20261218.
 * Product code is not involved: these only drive the packaged extension.
 *
 * A line break the page still draws is a sentence break, including one made
 * with generated content and one inside a closed shadow. A label painted in
 * the same color as the page is not read. The sentence under the title marks
 * the word being spoken.
 */
const shell = (title, body, extra = "") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 20px/1.5 Georgia, serif; background: #fff; color: #141414; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 720px; margin: 24px auto; padding: 0 16px 80px; }
    p { margin: 0 0 18px; }
    ${extra}
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const pad = (n) =>
  `<p id="pad${n}">Pad ${n}. The wheel turns, the pond empties, and the keeper writes grease and pegs into the ledger.</p>`;

const pads = (from, count) => Array.from({ length: count }, (_, n) => pad(from + n)).join("\n");

const longSentence = `The launch 🚀🚀🚀 kept the wheel turning while ${"the keeper wrote another line about grease and pegs ".repeat(6)}before the pond filled.`;

export const dec18Pages = new Map();

dec18Pages.set(
  "dec18-generated.html",
  shell(
    "Generated break",
    `<article id="story">
      <p id="css">GENLEFT<span class="split"></span>GENRIGHT stays on the next line.</p>
      <p>AFTERGEN the keeper closes the ledger.</p>
      ${pads(0, 3)}
    </article>`,
    `.split::before { content: "\\A"; white-space: pre; }`,
  ),
);

dec18Pages.set(
  "dec18-label.html",
  shell(
    "White label",
    `<article id="story">
      <p class="lab" id="lab">BEFOREWORD stays on the page.</p>
      <p>AFTERLABEL the brake was checked before noon.</p>
      ${pads(0, 3)}
    </article>`,
    `p.lab { background: #fff; } p.lab::after { content: " WHITELABEL"; color: #fff; }`,
  ),
);

dec18Pages.set(
  "dec18-words.html",
  shell(
    "Word marks",
    `<article id="story">
      <p id="dup">The mill and the mill stand by the pond while the keeper watches.</p>
      <p id="punct">The keeper's tide-mill, still, turns tonight before the pond fills.</p>
      <p id="emoji">The launch was great 🚀🚀🚀 and then the crew walked back across the dam.</p>
      <p id="rtl" dir="rtl" lang="ar">تعمل الطاحونة على المد مرتين في اليوم ويحافظ الحارس على العجلة الخشبية.</p>
      <p id="long">${longSentence}</p>
      <p id="gap">GAPLEFT <span style="color:transparent"> GAPSECRET hidden </span> GAPRIGHT stays apart on the page.</p>
      ${pads(0, 2)}
    </article>`,
  ),
);

dec18Pages.set(
  "dec18-closed.html",
  shell(
    "Closed break",
    `<article id="story"></article>
    <script>
      document.getElementById("story").attachShadow({ mode: "closed" }).innerHTML =
        "<h1>Closed mill</h1><p>CLOSEDLEFT<br>CLOSEDRIGHT stays on the next line.</p><p>The keeper writes the closed ledger after the wheel is pegged and the pond has filled.</p>";
    </script>`,
  ),
);

export function dec18Scenarios(ctx) {
  const {
    KEY,
    SEED,
    applySettings,
    navigate,
    control,
    until,
    sleep,
    setTiming,
    setFault,
    releaseHold,
    requests,
    save,
    screenshot,
    evaluate,
    browser,
    findTarget,
    Session,
    attachConsole,
    extensionId,
    mulberry32,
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

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  async function tops(selector) {
    return evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(selector)});
      if (!root) return [];
      const rows = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.data.trim();
        if (!text) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rect = range.getClientRects()[0];
        rows.push({ text: text.slice(0, 32), top: rect ? Math.round(rect.top) : null, left: rect ? Math.round(rect.left) : null });
      }
      return rows;
    })()`);
  }

  async function play(name, settings) {
    await setTiming({ base: 0, perChar: 0, timestamps: 0, charSeconds: 0.03 });
    await applySettings({ rate: 1, chunkChars: 8000, autoScroll: false, clickToJump: true, voiceId: "eve", language: "en", ...settings });
    await navigate(name);
  }

  function differentLines(rows, left, right) {
    const a = rows.find((row) => row.text.startsWith(left));
    const b = rows.find((row) => row.text.startsWith(right));
    if (!a || !b || a.top == null || b.top == null) return false;
    return Math.abs(a.top - b.top) > 8;
  }

  return [
    {
      name: "dec18-generated-break",
      bug: "A generated line break joins the two lines",
      repeats: 2,
      async run(repeat) {
        await play("dec18-generated.html");
        const lines = await tops("#css");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(250);
        const text = await spoken();
        await control("stop");
        const shot = await screenshot(`dec18-generated-break-${repeat}.png`).catch(() => "");
        const apart = differentLines(lines, "GENLEFT", "GENRIGHT");
        const glued = text.includes("GENLEFTGENRIGHT");
        const split = /GENLEFT\s*\n\s*GENRIGHT/.test(text);
        const path = save(`dec18-generated-break-${repeat}.json`, {
          seed: SEED, lines, apart, glued, split, status: playing.status, spoken: text.slice(0, 400), shot,
        });
        const reproduced = playing.status === "playing" && apart && glued && !split && !text.includes(KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "a generated break still took a line and the two lines were spoken as one word"
            : `apart ${apart} glued ${glued} split ${split} status ${playing.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec18-white-label",
      bug: "A white on white label is spoken",
      repeats: 2,
      async run(repeat) {
        await play("dec18-label.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        await sleep(300);
        const text = await spoken();
        const view = await evaluate(`(() => {
          const word = CSS.highlights?.get?.("read-aloud-word");
          let highlighted = "";
          if (word) for (const range of word) highlighted += range.toString();
          const lab = document.querySelector("p.lab");
          const after = lab ? getComputedStyle(lab, "::after") : null;
          const bg = lab ? getComputedStyle(lab).backgroundColor : "";
          return {
            highlighted,
            content: after ? after.content : "",
            color: after ? after.color : "",
            bg,
          };
        })()`);
        await control("stop");
        const shot = await screenshot(`dec18-white-label-${repeat}.png`).catch(() => "");
        const spokenLabel = text.includes("WHITELABEL");
        const kept = text.includes("BEFOREWORD");
        const path = save(`dec18-white-label-${repeat}.json`, {
          seed: SEED, status: playing.status, spokenLabel, kept, view, spoken: text.slice(0, 400), shot,
        });
        const reproduced = playing.status === "playing" && spokenLabel && kept && !text.includes(KEY);
        return {
          ok: reproduced,
          detail: reproduced
            ? "a white label on a white page was spoken with the sentence"
            : `spoken ${spokenLabel} kept ${kept} status ${playing.status} color ${view.color}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec18-word-mark",
      repeats: 2,
      async run(repeat) {
        await play("dec18-words.html", { chunkChars: 8000 });
        const opened = await openPopup();
        try {
          await control("start", { scope: "page", from: "start" });
          const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
          const marks = [];
          const deadline = Date.now() + 2500;
          while (Date.now() < deadline && marks.length < 6) {
            const panel = await opened.popup.evaluate(`(() => {
              const word = document.querySelector(".sentence__word");
              return {
                sentence: document.getElementById("sentence")?.textContent || "",
                mark: word ? word.textContent : "",
                state: document.getElementById("status")?.dataset.state || "",
              };
            })()`);
            const page = await evaluate(`(() => {
              const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
              const mark = snap.sentenceWord;
              const slice = mark && snap.sentence ? snap.sentence.slice(mark.start, mark.end) : "";
              const highlight = CSS.highlights?.get?.("read-aloud-word");
              let word = "";
              if (highlight) for (const range of highlight) word += range.toString();
              return { status: snap.status, sentence: snap.sentence || "", slice, word, start: mark ? mark.start : -1 };
            })()`);
            if (panel.mark && marks.at(-1)?.panel !== panel.mark) {
              marks.push({ panel: panel.mark, slice: page.slice, word: page.word, state: panel.state, sentence: panel.sentence.slice(0, 80) });
            }
            await sleep(120);
          }
          await control("pause");
          await sleep(200);
          const paused = await opened.popup.evaluate(`(() => ({
            mark: document.querySelector(".sentence__word")?.textContent || "",
            state: document.getElementById("status")?.dataset.state || "",
            sentence: document.getElementById("sentence")?.textContent || "",
          }))()`);
          await control("setRate", { rate: 1.5 });
          await sleep(200);
          const rates = await evaluate(`globalThis.__rates ? globalThis.__rates.slice() : []`);
          const pitch = await evaluate(`globalThis.__readAloud?.reader?.playback?.() ?? null`);
          await control("stop");
          await sleep(200);
          const stopped = await evaluate(`(() => {
            const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
            const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
            return { live, status: snap.status, sentence: snap.sentence || "" };
          })()`);
          const text = await spoken();
          const speeds = (await requests()).map((entry) => entry.speed);
          const split = marks.some((entry) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(entry.panel));
          const ellipsisMarked = marks.some((entry) => entry.panel.includes("…"));
          const moved = new Set(marks.map((entry) => entry.panel)).size >= 3;
          const agreed = marks.every((entry, index) => {
            if (!entry.panel || !entry.slice) return entry.panel === entry.slice;
            if (entry.panel === entry.slice) return true;
            const previous = marks[index - 1];
            return Boolean(previous) && (entry.panel === previous.slice || entry.panel === previous.panel);
          });
          const pauseHeld = paused.state === "paused" && paused.sentence.length > 0 && (!paused.mark || paused.sentence.includes(paused.mark));
          const quiet = stopped.live === 0 && stopped.status !== "playing" && stopped.sentence === "";
          const path = save(`dec18-word-mark-${repeat}.json`, {
            seed: SEED, status: playing.status, marks, paused, rates, pitch, stopped, speeds, text: text.includes("GAPSECRET"),
          });
          const pitchOk = pitch?.pitchPreserving !== false && !(rates || []).some((rate) => rate !== 1) && speeds.every((value) => value == null || value === 1);
          const ok = playing.status === "playing" && moved && agreed && !split && !ellipsisMarked && pauseHeld && quiet && pitchOk && !text.includes("GAPSECRET") && !text.includes(KEY);
          if (!ok) await screenshot(`dec18-word-mark-${repeat}.png`).catch(() => {});
          return {
            ok,
            detail: ok
              ? `the panel marked ${marks.map((entry) => entry.panel).join(" ")}`
              : `moved ${moved} agreed ${agreed} split ${split} ellipsis ${ellipsisMarked} pause ${pauseHeld} quiet ${quiet} pitch ${pitchOk} secret ${text.includes("GAPSECRET")}`,
            evidence: path,
          };
        } finally {
          await opened.close();
        }
      },
    },
    {
      name: "dec18-closed-break",
      repeats: 2,
      async run(repeat) {
        await play("dec18-closed.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => (sample.status === "playing" && sample.word) || sample.status === "error", 12000);
        await sleep(250);
        const text = await spoken();
        await control("stop");
        const path = save(`dec18-closed-break-${repeat}.json`, {
          seed: SEED, status: playing.status, error: playing.error, spoken: text.slice(0, 300),
        });
        const split = /CLOSEDLEFT\s*\n\s*CLOSEDRIGHT/.test(text);
        const ok = playing.status === "playing" && split && !text.includes("CLOSEDLEFTCLOSEDRIGHT") && !text.includes(KEY);
        if (!ok) await screenshot(`dec18-closed-break-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? "a break inside a closed shadow stayed two lines"
            : `status ${playing.status} split ${split} glued ${text.includes("CLOSEDLEFTCLOSEDRIGHT")} error ${playing.error || "none"}`,
          evidence: path,
        };
      },
    },
    {
      name: "dec18-sweep",
      async run(repeat) {
        const random = mulberry32(SEED + repeat * 23);
        await setTiming({ charSeconds: 0.02, perChar: 0, base: 0 });
        await applySettings({ rate: 1, chunkChars: 400, autoScroll: false, clickToJump: true, voiceId: "eve" });
        await navigate("dec18-words.html");
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.word, 12000);
        const log = [];
        for (let i = 0; i < 5; i += 1) {
          const roll = random();
          if (roll < 0.34) {
            const sample = await evaluate(`globalThis.__readAloud?.reader?.snapshot?.().status`);
            await control(sample === "playing" ? "pause" : "resume");
            log.push(sample === "playing" ? "pause" : "resume");
          } else if (roll < 0.67) {
            await control("skipSentence", { delta: random() < 0.5 ? -1 : 1 });
            log.push("skip");
          } else {
            const rate = [0.75, 1, 1.5, 2][Math.floor(random() * 4)];
            await control("setRate", { rate });
            log.push(`rate ${rate}`);
          }
          await sleep(120);
        }
        const mid = await evaluate(`(() => {
          const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
          return {
            status: snap.status,
            error: snap.error || "",
            pitch: globalThis.__readAloud?.reader?.playback?.() ?? null,
            rates: globalThis.__rates ? globalThis.__rates.slice() : [],
          };
        })()`);
        await control("stop");
        await sleep(200);
        const done = await evaluate(`(() => {
          const live = (globalThis.__audios || []).filter((item) => item && !item.paused && !item.ended).length;
          const snap = globalThis.__readAloud?.reader?.snapshot?.() ?? {};
          return { live, status: snap.status };
        })()`);
        await setFault("not-json", 1);
        await navigate("article.html");
        await control("start", { scope: "page", from: "start" });
        const broken = await until((sample) => sample.status === "error" || sample.status === "playing", 12000);
        await control("stop");
        await setFault("", 0);
        const speeds = (await requests()).map((entry) => entry.speed);
        const count = (await requests()).length;
        const path = save(`dec18-sweep-${repeat}.json`, {
          seed: SEED, log, mid, done, broken: { status: broken.status, error: broken.error }, speeds, count,
        });
        const ok = playing.status === "playing"
          && done.live === 0
          && done.status !== "playing"
          && mid.pitch?.pitchPreserving !== false
          && !(mid.rates || []).some((rate) => rate !== 1)
          && speeds.every((value) => value == null || value === 1)
          && count < 40
          && !String(mid.error || "").includes(KEY)
          && !String(broken.error || "").includes(KEY);
        if (!ok) await screenshot(`dec18-sweep-${repeat}.png`).catch(() => {});
        return {
          ok,
          detail: ok
            ? `random ${log.join(", ")} left the pitch alone and a bad response did not leak`
            : `log ${log.join(", ")} done ${done.status}/${done.live} broken ${broken.status} requests ${count}`,
          evidence: path,
        };
      },
    },
  ];
}
