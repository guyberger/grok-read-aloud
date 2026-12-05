/**
 * Settings, selection, and popup-adjacent scenarios for seed 20261202.
 * Product code is not involved: these only drive the packaged extension.
 * A scenario with `bug` set is an open bug, expected to reproduce on every repeat.
 */
const shell = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { margin: 0; font: 18px/1.6 Georgia, serif; }
    nav, footer { font: 14px system-ui, sans-serif; background: #eee; padding: 12px 16px; }
    article { max-width: 680px; margin: 24px auto; padding: 0 16px 80px; }
    textarea { width: 100%; min-height: 8em; font: 18px/1.5 Georgia, serif; }
  </style></head><body>
  <nav>Navigation: Home · Notes · Index</nav>
  ${body}
  <footer>Footer: sources and corrections.</footer>
  </body></html>`;

const CAPTION = "CAPTIONTOKEN The caption beside the field is the prose a whole-page read is allowed to speak, and it is not the text the listener highlighted. ".repeat(3);

export const lifePages = new Map();

lifePages.set(
  "selection-two.html",
  shell(
    "Two notes",
    `<article id="story">
      <p id="keep">KEEPTOKEN the selected sentence about the sluice should be the only thing spoken.</p>
      <p id="other">OTHERTTOKEN the rest of the page must stay quiet when the listener asked for the selection.</p>
    </article>`,
  ),
);

lifePages.set(
  "field-note.html",
  shell(
    "Field note",
    `<article>
      <p id="cap">${CAPTION}</p>
      <textarea id="box">FIELDTOKEN the note inside the field is what the listener highlighted and asked to hear before the tide turns.</textarea>
    </article>`,
  ),
);

export function lifeScenarios(ctx) {
  const { SEED, applySettings, navigate, control, probe, until, sleep, resetMock, requests, save, screenshot, ui, evaluate } = ctx;

  async function spoken() {
    return (await requests()).map((entry) => entry.text).join("\n");
  }

  return [
    {
      name: "stored-speed-holds",
      async run() {
        await applySettings({ rate: 2, chunkChars: 2000 });
        await navigate(`article.html?speed=${SEED}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.15, 10000);
        const pitchHeld =
          playing.playback?.pitchPreserving === true &&
          playing.rates.every((rate) => rate === 1) &&
          Math.abs((playing.playback?.stretchedRate ?? 0) - 2) < 0.05;
        const ok = playing.status === "playing" && playing.rate === 2 && pitchHeld;
        return {
          ok,
          detail: ok
            ? `stored 2× held, pitch untouched (${playing.playback.stretchedRate})`
            : `status ${playing.status} rate ${playing.rate} playback ${JSON.stringify(playing.playback)} rates ${playing.rates}`,
        };
      },
    },
    {
      name: "selection-reread",
      async run(repeat) {
        await applySettings({ chunkChars: 2000 });
        await navigate("selection-two.html");
        await evaluate(`
          (() => {
            const range = document.createRange();
            range.selectNodeContents(document.getElementById("keep"));
            const sel = getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
          })()
        `);
        await control("start", { scope: "selection", from: "start" });
        const firstPlay = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const first = await spoken();
        await control("stop");
        await resetMock();
        const cleared = await evaluate(`getSelection().toString()`);
        await control("start", { scope: "selection", from: "start" });
        const secondPlay = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const second = await spoken();
        // A replay of the same selection comes from the audio cache, so the
        // mock sees no second request. The selection extract is what is playing.
        const keptText = await evaluate(`globalThis.__readAloud.extract.extract("selection")?.text || ""`);
        const scope = await evaluate(`globalThis.__readAloud.reader.snapshot().scope`);
        const heard = `${second}\n${keptText}`;
        const path = save(`selection-reread-${repeat}.json`, {
          seed: SEED,
          cleared,
          first: first.slice(0, 240),
          second: second.slice(0, 240),
          firstStatus: firstPlay.status,
          secondStatus: secondPlay.status,
          secondScope: secondPlay.scope,
        });
        await screenshot(`selection-reread-${repeat}.png`).catch(() => {});
        const kept =
          first.includes("KEEPTOKEN") &&
          !first.includes("OTHERTTOKEN") &&
          heard.includes("KEEPTOKEN") &&
          !heard.includes("OTHERTTOKEN") &&
          scope === "selection" &&
          secondPlay.status === "playing" &&
          cleared === "";
        return {
          ok: kept,
          detail: kept
            ? "the second Read selection spoke only the paragraph that was selected"
            : `cleared ${JSON.stringify(cleared)} scope ${scope} first ${first.slice(0, 80)} second ${heard.slice(0, 120)} ${secondPlay.status}`,
          evidence: path,
        };
      },
    },
    {
      name: "field-selection",
      async run(repeat) {
        await applySettings({ chunkChars: 2000 });
        await navigate("field-note.html");
        const selected = await evaluate(`
          (() => {
            const box = document.getElementById("box");
            box.focus();
            box.setSelectionRange(0, box.value.length);
            return getSelection().toString().slice(0, 80);
          })()
        `);
        await control("start", { scope: "selection", from: "start" });
        const playing = await until((sample) => sample.status === "playing" || sample.status === "error", 10000);
        const text = await spoken();
        const scope = await evaluate(`globalThis.__readAloud.reader.snapshot().scope`);
        const path = save(`field-selection-${repeat}.json`, {
          seed: SEED,
          selected,
          status: playing.status,
          scope,
          hasField: text.includes("FIELDTOKEN"),
          hasCaption: text.includes("CAPTIONTOKEN"),
          head: text.slice(0, 240),
        });
        await screenshot(`field-selection-${repeat}.png`).catch(() => {});
        const kept = text.includes("FIELDTOKEN") && !text.includes("CAPTIONTOKEN") && scope === "selection";
        return {
          ok: kept,
          detail: kept
            ? "the selected field text was spoken"
            : `status ${playing.status} scope ${scope} selected ${JSON.stringify(selected)} head ${text.slice(0, 80)}`,
          evidence: path,
        };
      },
    },
    {
      name: "stale-speed",
      async run(repeat) {
        await applySettings({ rate: 1, chunkChars: 2000 });
        await navigate(`article.html?stale=${SEED}-${repeat}`);
        await control("start", { scope: "page", from: "start" });
        const playing = await until((sample) => sample.status === "playing" && sample.time > 0.1, 10000);
        if (playing.status !== "playing") {
          return { ok: false, detail: `did not start ${playing.status} ${playing.error}` };
        }
        await evaluate(`
          (() => {
            const runtime = chrome.runtime;
            const orig = runtime.sendMessage.bind(runtime);
            let armed = true;
            globalThis.__staleArmed = true;
            runtime.sendMessage = function(message, ...rest) {
              const pending = orig(message, ...rest);
              if (!armed || message?.type !== "getPublicSettings") return pending;
              armed = false;
              globalThis.__staleArmed = false;
              return Promise.resolve(pending).then((response) => {
                const frozen = JSON.parse(JSON.stringify(response));
                return new Promise((resolve) => setTimeout(() => resolve(frozen), 800));
              });
            };
            globalThis.__restoreSend = () => {
              runtime.sendMessage = orig;
            };
          })()
        `);
        const pending = control("settingsChanged");
        const armedDeadline = Date.now() + 3000;
        let armed = true;
        while (armed && Date.now() < armedDeadline) {
          armed = await evaluate(`globalThis.__staleArmed !== false`);
          if (armed) await sleep(40);
        }
        await ui.evaluate(`chrome.storage.local.set({ rate: 2 })`);
        const sped = await control("setRate", { rate: 2 });
        const mid = await probe();
        await sleep(1100);
        const after = await probe();
        await pending.catch(() => {});
        await evaluate(`globalThis.__restoreSend?.()`).catch(() => {});
        const stored = await ui.evaluate(`new Promise((resolve) => chrome.storage.local.get("rate", (v) => resolve(v.rate)))`);
        const path = save(`stale-speed-${repeat}.json`, {
          seed: SEED,
          armed: !armed,
          setRateReply: sped?.state?.rate ?? null,
          mid: { rate: mid.rate, stretched: mid.playback?.stretchedRate ?? null },
          after: { rate: after.rate, stretched: after.playback?.stretchedRate ?? null, status: after.status },
          stored,
        });
        const held =
          mid.rate === 2 &&
          after.rate === 2 &&
          stored === 2 &&
          after.playback?.stretchedRate === 2 &&
          after.playback?.pitchPreserving !== false;
        return {
          ok: held,
          detail: held
            ? `speed stayed 2× after the in-flight settings read, storage ${stored}, pitch held`
            : `armed ${!armed} mid ${mid.rate} after ${after.rate} stored ${stored} stretched ${after.playback?.stretchedRate}`,
          evidence: path,
        };
      },
    },
  ];
}
