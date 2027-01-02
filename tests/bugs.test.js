/**
 * Reproductions of bugs found by driving the extension. Each open bug is
 * asserted as the behaviour a reader can rely on, and marked todo with the
 * bug's title so `npm test` stays green while the product still does the
 * wrong thing. A bug that has been fixed keeps the assertion and loses the todo.
 *
 * A passing neighbour sits beside every todo. That neighbour only checks that
 * the harness itself ran, so a broken reproduction fails the suite outright
 * instead of hiding inside an expected failure.
 *
 * Nothing here changes product code. The same bugs are driven again, against
 * the packaged extension and the mock API, by `npm run fuzz`.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import test, { before, after, describe } from "node:test";
import { fileURLToPath } from "node:url";
import { panelState } from "../src/common/panel-cache.js";
import { synthesize } from "../src/common/tts-client.js";
import { Browser, contentBundle, findChrome, fixtureUrl } from "./headless.js";
import { fakeTimestamps, loadContentNamespace } from "./load-content.js";

const skip = findChrome() ? false : "no Chrome binary found (set CHROME_PATH to run these)";

const { buildChunkTimeline, chunkRanges, leadingContext, sentences, withoutContext } = loadContentNamespace().align;

const READER_FILES = [
  "util.js",
  "extract.js",
  "docs.js",
  "align.js",
  "highlight.js",
  "pointer.js",
  "follow.js",
  "positions.js",
  "handoff.js",
  "pace.js",
  "audio-cache.js",
  "controls.js",
  "stretch.js",
  "player.js",
  "transport.js",
  "reader.js",
];

const ARTICLE = `
  <article id="story">
    <h1>How a tide mill keeps its wheel</h1>
    <p>
      The mill at Blackwater has run on the tide for four hundred years, and every
      part of it that still moves is made of wood. Twice a day the pond fills
      through the sluice and empties again through the wheel.
    </p>
    <p>
      A wheel left dry for a whole season opens at its joints, and a wheel that
      is never dry goes soft at the heart. Choosing between the two is the whole
      of the keeper's art.
    </p>
  </article>
`;

/**
 * Stands in for the worker the content scripts message. Synthesis can change
 * the voice, or pause, before it answers, which is the window a real round
 * trip leaves open.
 */
const HARNESS = `
  globalThis.__errors = [];
  globalThis.__rates = [];
  globalThis.__audios = [];
  globalThis.__voice = "eve";
  globalThis.__mode = "normal";
  globalThis.__listeners = [];
  window.addEventListener("error", (event) => {
    globalThis.__errors.push(String(event.message || event.error || "error"));
  });
  window.addEventListener("unhandledrejection", (event) => {
    globalThis.__errors.push(String(event.reason?.message || event.reason || "rejection"));
  });

  (() => {
    const Real = window.Audio;
    window.Audio = function PatchedAudio(...args) {
      const element = new Real(...args);
      globalThis.__audios.push(element);
      const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "playbackRate");
      if (desc?.set && desc?.get) {
        Object.defineProperty(element, "playbackRate", {
          configurable: true,
          enumerable: true,
          get: () => desc.get.call(element),
          set(value) {
            globalThis.__rates.push(Number(value));
            desc.set.call(element, value);
          },
        });
      }
      return element;
    };
  })();

  function publicSettings() {
    return {
      ok: true,
      settings: {
        voiceId: globalThis.__voice,
        language: "en",
        rate: 1,
        chunkChars: globalThis.__chunkChars || 4000,
        autoScroll: globalThis.__autoScroll === true,
        highlightColor: "#ffd34d",
        sentenceTint: true,
        clickToJump: globalThis.__clickToJump === true,
        readCodeBlocks: false,
        hasApiKey: true,
        signedIn: false,
        tierDenied: false,
        hasCredential: true,
      },
    };
  }

  function timestampsFor(text) {
    // One entry per Unicode code point, as audio_timestamps.graph_chars is.
    const chars = [...text];
    const seconds = 0.02;
    return {
      duration: chars.length * seconds,
      graphChars: chars,
      graphTimes: chars.map((_, index) => [index * seconds, (index + 1) * seconds]),
    };
  }

  function wavBase64(seconds) {
    const sampleRate = 8000;
    const samples = Math.max(1, Math.round(seconds * sampleRate));
    const bytes = new Uint8Array(44 + samples * 2);
    const view = new DataView(bytes.buffer);
    const ascii = (offset, text) => {
      for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
    };
    ascii(0, "RIFF");
    view.setUint32(4, 36 + samples * 2, true);
    ascii(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    ascii(36, "data");
    view.setUint32(40, samples * 2, true);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function audioFor(text) {
    const timing = timestampsFor(text);
    return {
      ok: true,
      audio: wavBase64(globalThis.__audioSeconds || Math.min(1.2, Math.max(0.4, timing.duration))),
      contentType: "audio/wav",
      duration: timing.duration,
      graphChars: timing.graphChars,
      graphTimes: timing.graphTimes,
    };
  }

  const store = {};
  globalThis.chrome = {
    runtime: {
      onMessage: {
        addListener(fn) {
          globalThis.__listeners.push(fn);
        },
      },
      sendMessage(message) {
        if (message?.type === "getPublicSettings") return Promise.resolve(publicSettings());
        if (message?.type === "stateChanged" || message?.type === "abortSynthesis") {
          return Promise.resolve({ ok: true });
        }
        if (message?.type === "synthesize") {
          globalThis.__synthCount = (globalThis.__synthCount || 0) + 1;
          if (globalThis.__failAfter != null && globalThis.__synthCount > globalThis.__failAfter) {
            return Promise.resolve({ ok: false, error: "The synthesis backend failed." });
          }
          const answer = () => Promise.resolve(audioFor(message.text || ""));
          if (globalThis.__mode === "voice") {
            globalThis.__mode = "normal";
            globalThis.__voice = "ara";
            return globalThis.__send({ type: "settingsChanged" }).then(answer);
          }
          if (globalThis.__mode === "pause") {
            globalThis.__mode = "normal";
            return globalThis.__send({ type: "pause" }).then(answer);
          }
          if (globalThis.__mode === "delay") {
            return new Promise((resolve) => {
              setTimeout(() => resolve(audioFor(message.text || "")), globalThis.__synthDelay || 800);
            });
          }
          if (globalThis.__mode === "slow-next") {
            const payload = audioFor(message.text || "");
            if (globalThis.__synthCount <= 1) return Promise.resolve(payload);
            return new Promise((resolve) => setTimeout(() => resolve(payload), globalThis.__synthDelay || 1600));
          }
          return answer();
        }
        return Promise.resolve({ ok: false, error: "unhandled " + (message && message.type) });
      },
    },
    storage: {
      local: {
        async get(key) {
          if (typeof key === "string") return { [key]: store[key] };
          if (Array.isArray(key)) {
            const out = {};
            for (const name of key) if (name in store) out[name] = store[name];
            return out;
          }
          return { ...store };
        },
        async set(values) {
          Object.assign(store, values);
        },
      },
      onChanged: {
        addListener(fn) {
          (globalThis.__storageListeners = globalThis.__storageListeners || []).push(fn);
        },
      },
    },
  };

  globalThis.__send = (message) =>
    new Promise((resolve) => {
      const listener = globalThis.__listeners[0];
      if (!listener) {
        resolve({ ok: false, error: "no listener" });
        return;
      }
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const timer = setTimeout(() => finish({ ok: false, error: "no response" }), 8000);
      try {
        listener(message, {}, (value) => {
          clearTimeout(timer);
          finish(value);
        });
      } catch (error) {
        clearTimeout(timer);
        finish({ ok: false, error: String(error) });
      }
    });
`;

let browser = null;
let popupOrigin = "";
let popupServer = null;
const pages = [];
const SRC_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../src");

before(async () => {
  if (skip) return;
  popupServer = createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname).replace(/^\/+/, "");
    const path = resolve(SRC_ROOT, name);
    if (path !== SRC_ROOT && !path.startsWith(`${SRC_ROOT}/`)) {
      response.writeHead(403);
      response.end();
      return;
    }
    try {
      const body = readFileSync(path);
      const type = extname(path) === ".js" ? "text/javascript" : extname(path) === ".css" ? "text/css" : "text/html";
      response.writeHead(200, { "content-type": `${type}; charset=utf-8` });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve_) => popupServer.listen(0, "127.0.0.1", resolve_));
  popupOrigin = `http://127.0.0.1:${popupServer.address().port}`;
  browser = await Browser.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
});

after(async () => {
  for (const page of pages) await page.close().catch(() => {});
  browser?.close();
  popupServer?.close();
});

async function openReader() {
  const page = await browser.open(fixtureUrl("article.html"), HARNESS + "\n" + contentBundle(READER_FILES));
  pages.push(page);
  await page.evaluate(`
    document.body.innerHTML = ${JSON.stringify(ARTICLE)};
    // Injection runs at document start, before documentElement exists, so the
    // reader's first settings refresh can throw. The page is ready now.
    globalThis.__errors.length = 0;
  `);
  return page;
}

async function snapshot(page) {
  return page.evaluate(`
    (() => {
      const audio = globalThis.__audios.at(-1);
      return {
        status: globalThis.__readAloud.reader.snapshot().status,
        error: globalThis.__readAloud.reader.snapshot().error,
        notice: globalThis.__readAloud.reader.snapshot().notice,
        voiceId: globalThis.__readAloud.reader.snapshot().voiceId,
        time: audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        paused: audio ? audio.paused : null,
        rates: globalThis.__rates.slice(),
        errors: globalThis.__errors.slice(),
      };
    })()
  `);
}

const EMOJI_BUG = "A run of eight emoji collapses highlighting onto the last word and replays the lead-in";
const EMPTY_TIMESTAMPS_BUG = "Empty timestamp arrays stick the highlight on the last word of the chunk";
const JUMP_ERROR_BUG = "A failed jump leaves the old audio playing and disables Stop";
const CJK_BUG = "A space-free Chinese paragraph is highlighted as one block";
const EDITABLE_BUG = "Editable text shows the jump cursor but a click does not move the read";
const SPA_BUG = "Replacing the article mid-read keeps speaking the text that was removed";
const VOICE_BUG = "Changing voice while a chunk is loading leaves playback stuck on Loading";
const SHADOW_BUG = "Article text inside an open shadow root is never read";
const PAUSE_BUG = "Pause during loading is ignored and the audio starts anyway";
const TEASER_BUG = "A sidebar teaser article is read instead of the story";
const POPUP_LOAD_BUG = "Opening the popup while a chunk is loading offers Resume and restarts the read";
const STOP_RESUME_BUG = "Stopping while the panel is reading state offers Continue for a position Stop forgot";
const DUPLICATE_RESUME_BUG = "Continuing after new text is inserted above resumes at an earlier duplicate";
const SENTENCE_BACK_BUG = "Stepping back just after a chunk join leaves the sentence still being spoken";
const TABLE_ORDER_BUG = "Table headers and footers are read in source order, not the order on the page";
const LONGER_ARTICLE_BUG = "A longer article outside main is read and the story in main is skipped";
const FLEX_ORDER_BUG = "Flex and grid order is read in source order, not the order on the page";
const CAPTION_ORDER_BUG = "A table caption is read after the rows it sits above";
const DIALOG_EMPTY_BUG = "An open dialog that holds the page is read as empty";
const SECTION_NUMBER_BUG = "A same-page link that is only a number is dropped from the sentence";
const SCALED_TEXT_BUG = "Text scaled to nothing is still read aloud";
const CLOSED_SHADOW_BUG = "A closed shadow host reads hidden light text instead of the words on screen";
const PRESERVED_BREAK_BUG = "A preserved line break is spoken as a space";
const IFRAME_ARTICLE_BUG = "A same-origin iframe article is skipped and only the outer caption is read";
const FRAME_CUTOFF_BUG = "A long article in a frame is cut off past the outer page";
const FRAME_CLICK_BUG = "A click inside a frame does not move the read";
const FRAME_FOLLOW_BUG = "Following the voice leaves a framed word outside the frame";
const OFFSET_TIMESTAMPS_BUG = "Timestamps that start after the audio leave the spoken words unhighlighted";
const LINK_MAIN_BUG = "A link-heavy story in main is skipped for a plainer article below";
const TABLE_MAIN_BUG = "A data table in main is skipped for a plainer article below";
const TRANSPARENT_BUG = "Transparent text is read aloud";
const OFFSCREEN_BUG = "Text shifted off-screen with a transform or a relative offset is still read";
const FLAT_SCALE_BUG = "Text flattened on one axis is still read aloud";
const CLIP_PATH_BUG = "A clip-path that leaves no ink is still read aloud";
const HIDDEN_SHOWN_BUG = "Text shown despite the hidden attribute is never read";
const SVG_TEXT_BUG = "Words drawn as SVG text are never read";
const ABSOLUTE_ORDER_BUG = "Absolutely positioned blocks are read in source order, not the order on the page";
const CAPTION_UNDER_BUG = "A caption painted under the table is read before the rows";
const BLOCK_LINKS_BUG = "Stacked block links are spoken as one sentence";
const COVER_BUG = "A full-page cover over the article is ignored and the story underneath is read";
const KEY_ECHO_BUG = "An API error that quotes the key is shown on the page";
const PROGRESS_JUMP_BUG = "The progress bar jumps to the end of the next part when a chunk ends";
const JUMP_AUDIO_BUG = "Jumping ahead keeps the old audio playing with Pause disabled and the highlight stuck";
const SELECTION_REREAD_BUG = "Stopping a selection read and reading the selection again speaks the whole page";
const FIELD_SELECTION_BUG = "Text selected in a field is ignored and the rest of the page is read";
const STALE_SPEED_BUG = "A settings read still in flight puts the speed back after it was changed";

const SENTENCE_OPENER = "TOKENOPEN The sluice was shut at dawn.";
const SENTENCE_HEAD = "TOKENLONG The keeper walked the whole length of the dam";
const SENTENCE_FILL = " and looked at another peg in the frame";
const SENTENCE_TAIL = " until CHUNKTWOTOKEN showed up in this same sentence and the brake still held firm.";
let sentenceBody = SENTENCE_HEAD;
while (SENTENCE_OPENER.length + 1 + sentenceBody.length < 560) sentenceBody += SENTENCE_FILL;
sentenceBody += SENTENCE_TAIL;

const TEASER_CARD = "TEASERTOKEN This recommended card describes a different creek and a newsletter the keeper never asked to hear. ";
const STORY_OPENING = "STORYTOKEN The mill at Blackwater has run on the tide for four hundred years, and every part of it that still moves is made of wood.";

function teaserPage() {
  const teaser = TEASER_CARD.repeat(5);
  return `<nav>Navigation: Home · Notes · Index</nav>
    <div id="story" class="story-body">
      <h1>How the tide mill keeps its wheel</h1>
      <p>${STORY_OPENING} Twice a day the pond fills through the sluice.</p>
      <p>The story keeps going with the brake, the pegs, and the elm buckets that have lain under water since the spring so they will not shrink.</p>
      <p>A third paragraph of the story mentions the gudgeon and the patience of driving every peg out with a mallet before the pond fills.</p>
      <p>The fourth paragraph of the story walks the length of the dam, names every peg the wheelwright drove home last spring, and records that the pond still empties through the same wooden wheel.</p>
    </div>
    <aside>
      <article id="teaser"><h1>Recommended mill</h1><p>${teaser}</p></article>
    </aside>`;
}

const DUPLICATE_PHRASE = "The sluice gate was drawn and set true before the spring tide reached the wheel and the brake.";

function emojiTiming(text) {
  const { graphChars, graphTimes, duration } = fakeTimestamps(text, 0.05);
  const timeline = buildChunkTimeline({ text, graphChars, graphTimes, duration });
  const starts = timeline.words.map((word) => Number(word.t0.toFixed(4)));
  return {
    words: timeline.words.map((word) => text.slice(word.start, word.end)),
    distinct: new Set(starts).size,
    count: timeline.words.length,
  };
}

describe("reproduced bugs", { concurrency: 1 }, () => {
  test("emoji timing can be measured without throwing", () => {
    const timing = emojiTiming(`Wow ${"😂".repeat(8)} and then more words follow here.`);
    assert.ok(timing.count > 4, JSON.stringify(timing));
  });

  test(EMOJI_BUG, () => {
    const emoji = "😂".repeat(8);
    const sentence = `Wow ${emoji} and then the sentence continues with more words here.`;
    const problems = [];
    const runs = [emojiTiming(sentence), emojiTiming(sentence)];
    for (const run of runs) {
      // Every word needs its own start. Sharing one time is the highlight
      // sitting on the last word for the rest of the chunk.
      if (!(run.count > 4) || run.distinct !== run.count) problems.push(JSON.stringify(run));
    }

    const text =
      "The opening sentence is perfectly ordinary and long enough to be its own chunk of speech. " +
      `Then a reaction ${emoji} lands in the middle of the paragraph and the words after it ` +
      "should still be highlighted in order as they are spoken, one after another, until the paragraph ends.";
    const ranges = chunkRanges(text, 500, { firstChars: 240 });
    assert.ok(ranges.length > 1, "fixture did not reach a second chunk");
    const leads = ranges.slice(1).map((range) => {
      const context = leadingContext(text, range.start);
      const submission = context + text.slice(range.start, range.end);
      const fake = fakeTimestamps(submission, 0.05);
      const spoken = withoutContext({
        submission,
        contextChars: context.length,
        graphChars: fake.graphChars,
        graphTimes: fake.graphTimes,
        duration: fake.duration,
      });
      return {
        contextPoints: [...context].length,
        expected: [...context].length * 0.05,
        lead: spoken.lead,
      };
    });
    for (const lead of leads) {
      if (lead.contextPoints < 8) continue;
      if (!(Math.abs(lead.lead - lead.expected) / lead.expected < 0.25)) {
        problems.push(`lead-in played from ${lead.lead.toFixed(3)}s instead of ${lead.expected.toFixed(3)}s`);
      }
    }
    assert.equal(problems.length, 0, problems.join("\n"));
  });

  test("a normal paragraph starts playing through the stubbed reader", { skip }, async () => {
    const page = await openReader();
    const started = await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
    assert.equal(started?.ok, undefined);
    assert.equal(started?.status, "loading", JSON.stringify(started));
    let seen = null;
    for (let i = 0; i < 30; i += 1) {
      seen = await snapshot(page);
      if (seen.status === "playing" && seen.time > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const word = await page.evaluate(`
      (() => {
        const highlight = CSS.highlights?.get?.("read-aloud-word");
        let text = "";
        if (highlight) for (const range of highlight) text = range.toString();
        return text;
      })()
    `);
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.equal(seen.status, "playing", JSON.stringify(seen));
    assert.ok(seen.time > 0, JSON.stringify(seen));
    assert.ok(word.length > 0, "playing audio never highlighted a word");
    assert.ok(seen.rates.every((rate) => rate === 1), JSON.stringify(seen.rates));
  });

  test("changing voice during load settles without throwing", { skip }, async () => {
    const page = await openReader();
    await page.evaluate(`globalThis.__mode = "voice";`);
    await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const seen = await snapshot(page);
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.ok(["loading", "playing", "paused", "error"].includes(seen.status), JSON.stringify(seen));
  });

  test(VOICE_BUG, { skip }, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      await page.evaluate(`globalThis.__mode = "voice";`);
      await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
      await new Promise((resolve) => setTimeout(resolve, 800));
      results.push(await snapshot(page));
    }
    // The chunk was already requested in the old voice. It should play in that
    // voice, and the one after it should use the new one. Stuck on Loading,
    // with the main control disabled, is the bug.
    for (const seen of results) {
      assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
      assert.equal(seen.status, "playing", JSON.stringify(results));
      assert.ok(seen.time > 0, JSON.stringify(results));
    }
  });

  test("pausing during load settles without throwing", { skip }, async () => {
    const page = await openReader();
    await page.evaluate(`globalThis.__mode = "pause";`);
    await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const seen = await snapshot(page);
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.ok(["loading", "playing", "paused", "error"].includes(seen.status), JSON.stringify(seen));
  });

  test(PAUSE_BUG, { skip }, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      await page.evaluate(`globalThis.__mode = "pause";`);
      await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
      await new Promise((resolve) => setTimeout(resolve, 800));
      results.push(await snapshot(page));
    }
    for (const seen of results) {
      assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
      assert.equal(seen.status, "paused", JSON.stringify(results));
      assert.ok(seen.time === 0 || seen.paused === true, JSON.stringify(results));
    }
  });

  test("extraction of a light-dom article still returns text", { skip }, async () => {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const text = await page.evaluate(`
      globalThis.__readAloud.extract.extract("page")?.text ?? ""
    `);
    assert.ok(text.length > 200, text.slice(0, 80));
  });

  test(SPA_BUG, { skip }, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
      let seen = null;
      for (let i = 0; i < 30 && !(seen?.status === "playing" && seen.word); i += 1) {
        seen = await page.evaluate(`
          (() => {
            const highlight = CSS.highlights?.get?.("read-aloud-word");
            let word = "";
            if (highlight) for (const range of highlight) word = range.toString();
            return { status: globalThis.__readAloud.reader.snapshot().status, word };
          })()
        `);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await page.evaluate(`
        document.querySelector("#story").innerHTML = "<h1>Second route</h1><p>The replacement is about the brake and the spring tide only.</p>";
      `);
      await new Promise((resolve) => setTimeout(resolve, 400));
      results.push(
        await page.evaluate(`
          (() => {
            const highlight = CSS.highlights?.get?.("read-aloud-word");
            let word = "";
            let connected = false;
            if (highlight) {
              for (const range of highlight) {
                word = range.toString();
                connected = Boolean(range.startContainer?.isConnected);
              }
            }
            const visible = document.querySelector("#story")?.innerText ?? "";
            return {
              status: globalThis.__readAloud.reader.snapshot().status,
              word,
              connected,
              visibleHasWord: word ? visible.includes(word) : true,
            };
          })()
        `),
      );
    }
    for (const result of results) {
      assert.ok(result.visibleHasWord || result.status !== "playing", JSON.stringify(results));
      assert.equal(result.connected || !result.word, true, JSON.stringify(results));
    }
  });

  test(SHADOW_BUG, { skip }, async () => {
    const marker = "the shadow article asks for a new elm bucket";
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
      pages.push(page);
      results.push(
        await page.evaluate(`
          (() => {
            document.body.replaceChildren();
            const host = document.createElement("article");
            host.id = "story";
            const root = host.attachShadow({ mode: "open" });
            const paragraph = document.createElement("p");
            paragraph.textContent = ${JSON.stringify(
              `${marker}. The keeper cuts the bucket from elm that has lain under water since the spring, ` +
                "because elm kept wet will not shrink, and a bucket that shrinks rattles itself to pieces within a winter. " +
                "Nothing else on this page is text. The words live only in the open shadow root of the article.",
            )};
            root.append(paragraph);
            document.body.append(host);
            const { extract } = globalThis.__readAloud;
            const doc = extract.extract("page");
            const text = doc?.text ?? "";
            const at = text.indexOf("elm");
            const range = at < 0 ? null : extract.rangeFor(doc, at, at + 3);
            const rect = paragraph.getClientRects()[0];
            const hit = rect
              ? extract.charIndexFromPoint(doc, rect.left + 12, rect.top + rect.height / 2)
              : -1;
            return {
              text,
              markerFound: text.includes(${JSON.stringify(marker)}),
              highlighted: range ? range.toString() : "",
              inShadow: range ? range.startContainer.getRootNode() instanceof ShadowRoot : false,
              hit: hit >= 0 ? text.slice(hit, hit + 12) : "",
            };
          })()
        `),
      );
    }
    for (const result of results) {
      assert.equal(result.markerFound, true, JSON.stringify(results));
      assert.equal(result.highlighted, "elm", JSON.stringify(results));
      assert.equal(result.inShadow, true, JSON.stringify(results));
      assert.ok(result.text.includes(result.hit) && result.hit.length > 0, JSON.stringify(results));
    }
  });

  test("missing timestamps still spread words across the clip", () => {
    const text = "One two three four five";
    const timeline = buildChunkTimeline({ text, graphChars: null, graphTimes: null, duration: 5 });
    assert.equal(timeline.words.length, 5);
    assert.ok(timeline.words[4].t0 > timeline.words[0].t0);
  });

  test(EMPTY_TIMESTAMPS_BUG, () => {
    const text = "One two three four five";
    const runs = [0, 1].map(() => buildChunkTimeline({ text, graphChars: [], graphTimes: [], duration: 5 }));
    for (const timeline of runs) {
      assert.equal(timeline.words.length, 5);
      assert.ok(
        timeline.words[4].t0 > timeline.words[0].t0 + 0.5,
        timeline.words.map((word) => word.t0).join(","),
      );
    }
  });

  test("a failed first request ends before any audio plays", { skip }, async () => {
    const page = await openReader();
    await page.evaluate(`globalThis.__failAfter = -1; globalThis.__synthCount = 0;`);
    await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
    let seen = null;
    for (let i = 0; i < 20; i += 1) {
      seen = await snapshot(page);
      if (seen.status === "error" || seen.status === "playing") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.equal(seen.status, "error", JSON.stringify(seen));
    assert.ok(seen.time === 0 || seen.paused !== false, JSON.stringify(seen));
  });

  test(JUMP_ERROR_BUG, { skip }, async () => {
    const paragraph = Array.from(
      { length: 24 },
      (_, index) =>
        `Sentence ${index} talks about the sluice gate and the wooden wheel that empties the pond.`,
    ).join(" ");
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      await page.evaluate(`
        document.querySelector("#story").textContent = ${JSON.stringify(paragraph)};
        globalThis.__chunkChars = 220;
        globalThis.__audioSeconds = 8;
        globalThis.__failAfter = 1;
        globalThis.__synthCount = 0;
      `);
      await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
      let seen = null;
      for (let i = 0; i < 30; i += 1) {
        seen = await snapshot(page);
        if (seen.status === "playing" && seen.time > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      for (let i = 0; i < 8 && seen?.status !== "error"; i += 1) {
        await page.evaluate(`globalThis.__send({ type: "skipSentence", delta: 1 })`);
        await new Promise((resolve) => setTimeout(resolve, 40));
        seen = await snapshot(page);
      }
      const atError = seen;
      await new Promise((resolve) => setTimeout(resolve, 500));
      const later = await snapshot(page);
      results.push({ atError, later });
    }
    for (const result of results) {
      assert.equal(result.later.errors.length, 0, result.later.errors.join(" | "));
      assert.equal(result.later.status, "error", JSON.stringify(results));
      assert.equal(result.later.paused, true, JSON.stringify(results));
      assert.ok(result.later.time <= result.atError.time + 0.05, JSON.stringify(results));
    }
  });

  test("an English sentence still splits into words", () => {
    const text = "The mill at Blackwater has run on the tide.";
    const timing = fakeTimestamps(text, 0.05);
    const timeline = buildChunkTimeline({
      text,
      graphChars: timing.graphChars,
      graphTimes: timing.graphTimes,
      duration: timing.duration,
    });
    assert.ok(timeline.words.length > 3, String(timeline.words.length));
  });

  test(CJK_BUG, () => {
    const text = "这座潮汐磨坊已经依靠潮水运转了四百年，所有仍在转动的部件都是木头做的，每天两次池塘通过水闸灌满再通过水轮排空。";
    const runs = [0, 1].map(() => {
      const timing = fakeTimestamps(text, 0.05);
      return buildChunkTimeline({
        text,
        graphChars: timing.graphChars,
        graphTimes: timing.graphTimes,
        duration: timing.duration,
      });
    });
    for (const timeline of runs) {
      assert.ok(timeline.words.length > 1, String(timeline.words.length));
      assert.ok(timeline.words[1].t0 > timeline.words[0].t0);
    }
  });

  test("a read with click-to-jump enabled still starts", { skip }, async () => {
    const page = await openReader();
    await page.evaluate(`globalThis.__clickToJump = true;`);
    await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
    let seen = null;
    for (let i = 0; i < 30; i += 1) {
      seen = await snapshot(page);
      if (seen.status === "playing" && seen.time > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    assert.equal(seen.status, "playing", JSON.stringify(seen));
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
  });

  test(EDITABLE_BUG, { skip }, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      const landed = await page.evaluate(`
        (async () => {
          globalThis.__clickToJump = true;
          const story = document.querySelector("#story");
          story.setAttribute("contenteditable", "true");
          story.innerHTML = "<p id='dawn'>The dawn peg was loose before the pond filled today.</p><p id='spring'>The spring tide paragraph is the one a click should reach from here.</p>";
          await globalThis.__send({ type: "start", scope: "page", from: "start" });
          const deadline = Date.now() + 4000;
          let status = "";
          while (Date.now() < deadline) {
            status = globalThis.__readAloud.reader.snapshot().status;
            if (status === "playing") break;
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          const paragraph = document.querySelector("#spring");
          const rect = paragraph.getClientRects()[0];
          const point = { clientX: rect.left + 16, clientY: rect.top + 8, bubbles: true, cancelable: true, view: window };
          document.dispatchEvent(new PointerEvent("pointermove", { ...point, pointerType: "mouse" }));
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const cursor = getComputedStyle(paragraph).cursor;
          const marked = document.querySelectorAll("[data-read-aloud-jump]").length;
          paragraph.dispatchEvent(new MouseEvent("click", { ...point, button: 0, detail: 1 }));
          await new Promise((resolve) => setTimeout(resolve, 250));
          const highlight = CSS.highlights?.get?.("read-aloud-word");
          let word = "";
          if (highlight) for (const range of highlight) word = range.toString();
          return { status, cursor, marked, word, errors: globalThis.__errors.slice() };
        })()
      `);
      results.push(landed);
    }
    for (const result of results) {
      assert.equal(result.errors.length, 0, result.errors.join(" | "));
      // The attribute is the cue. The packaged extension turns it into a
      // pointer; this harness does not inject that stylesheet.
      assert.ok(result.marked > 0, JSON.stringify(results));
      assert.match(result.word, /spring|tide/, JSON.stringify(results));
    }
  });

  test("a story div is read when it is the only candidate", { skip }, async () => {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const text = await page.evaluate(`
      (() => {
        document.body.innerHTML = ${JSON.stringify(`<div id="story" class="story-body"><h1>How the tide mill keeps its wheel</h1><p>${STORY_OPENING}</p><p>The brake and the pegs stay in the second paragraph of the story.</p><p>The gudgeon is mentioned in the third paragraph before the pond fills.</p></div>`)};
        return globalThis.__readAloud.extract.extract("page")?.text ?? "";
      })()
    `);
    assert.ok(text.includes("STORYTOKEN"), text.slice(0, 160));
  });

  test(TEASER_BUG, { skip }, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
      pages.push(page);
      results.push(
        await page.evaluate(`
          (() => {
            document.body.innerHTML = ${JSON.stringify(teaserPage())};
            const root = globalThis.__readAloud.extract.findMainContent();
            const doc = globalThis.__readAloud.extract.extract("page");
            return { root: root?.id ?? "", text: doc?.text ?? "" };
          })()
        `),
      );
    }
    for (const result of results) {
      assert.equal(result.root, "story", JSON.stringify({ root: result.root, text: result.text.slice(0, 180) }));
      assert.ok(result.text.includes("STORYTOKEN"), JSON.stringify({ root: result.root, text: result.text.slice(0, 180) }));
      assert.equal(result.text.includes("TEASERTOKEN"), false, JSON.stringify({ root: result.root, text: result.text.slice(0, 180) }));
    }
  });

  test("an article that is the only text is still read from an aside", { skip }, async () => {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const text = await page.evaluate(`
      (() => {
        const copy = ${JSON.stringify(
          "The only article on the page sits in an aside, and it is still the thing to read because nothing else holds the story of the wheel, the pegs, and the pond.",
        )};
        document.body.innerHTML = \`<aside><article id="only"><h1>The wheel</h1><p>\${copy}</p><p>\${copy}</p><p>\${copy}</p></article></aside>\`;
        return globalThis.__readAloud.extract.extract("page")?.text ?? "";
      })()
    `);
    assert.ok(text.includes("still the thing to read"), text.slice(0, 180));
  });

  test("slotted text is read in slot order, once, and unassigned light text is not", { skip }, async () => {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const read = await page.evaluate(`
      (() => {
        document.body.replaceChildren();
        const host = document.createElement("article");
        const root = host.attachShadow({ mode: "open" });
        root.innerHTML = "<div><slot name='second'></slot></div><slot name='first'></slot><slot name='spare'><p>FALLBACKSLOT the spare peg stays in the drawer.</p></slot>";
        const second = document.createElement("p");
        second.slot = "second";
        second.textContent = "SECONDSLOT the wheel was pegged before the pond filled today.";
        const first = document.createElement("p");
        first.slot = "first";
        first.textContent = "FIRSTSLOT the elm buckets were cut in the spring and kept wet.";
        const loose = document.createElement("p");
        loose.textContent = "UNASSIGNED this paragraph has no slot and is not on the page at all.";
        host.append(second, first, loose);
        document.body.append(host);
        const doc = globalThis.__readAloud.extract.extract("page");
        const text = doc?.text ?? "";
        const at = text.indexOf("SECONDSLOT");
        const range = at < 0 ? null : globalThis.__readAloud.extract.rangeFor(doc, at, at + "SECONDSLOT".length);
        return {
          text,
          secondBeforeFirst: text.indexOf("SECONDSLOT") >= 0 && text.indexOf("SECONDSLOT") < text.indexOf("FIRSTSLOT"),
          highlighted: range ? range.toString() : "",
        };
      })()
    `);
    assert.equal(read.secondBeforeFirst, true, read.text);
    assert.ok(read.text.includes("FIRSTSLOT"), read.text);
    assert.ok(read.text.includes("FALLBACKSLOT"), read.text);
    assert.equal(read.text.includes("UNASSIGNED"), false, read.text);
    assert.equal(read.text.split("SECONDSLOT").length - 1, 1, read.text);
    assert.equal(read.highlighted, "SECONDSLOT");
  });

  test("a playing snapshot stays marked playing in the panel cache", () => {
    const shown = panelState({ status: "playing", chunkIndex: 1, chunkCount: 3, progress: 0.4 });
    assert.equal(shown.status, "playing");
  });

  test("the panel cache keeps the sentence being read", () => {
    const shown = panelState({
      status: "playing",
      sentence: "SENTENCEONE the sluice was shut at dawn before the pond filled.",
      chunkIndex: 0,
      chunkCount: 1,
    });
    assert.match(shown.sentence, /SENTENCEONE/);
  });

  test(POPUP_LOAD_BUG, async () => {
    const problems = [];
    const shown = panelState({ status: "loading", chunkIndex: 0, chunkCount: 2, progress: 0 });
    if (shown?.status !== "loading") problems.push(`cache shows ${shown?.status} for an in-flight load`);
    if (!skip) {
      for (let run = 0; run < 2; run += 1) {
        const page = await openReader();
        await page.evaluate(`globalThis.__mode = "delay"; globalThis.__synthCount = 0;`);
        await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
        const mid = await page.evaluate(`({
          status: globalThis.__readAloud.reader.snapshot().status,
          synth: globalThis.__synthCount || 0
        })`);
        if (mid.status !== "loading") {
          problems.push(`run ${run} left loading before the popup could open (${mid.status})`);
          continue;
        }
        const after = await page.evaluate(`
          globalThis.__send({ type: "toggle", scope: "page" }).then((state) => ({
            synth: globalThis.__synthCount || 0,
            status: state && state.status
          }))
        `);
        // The mislabeled Resume button sends toggle. An in-flight load already
        // asked for its chunks; toggle must leave that request running.
        if (after.synth > mid.synth) {
          problems.push(`run ${run} toggle during load grew requests ${mid.synth} → ${after.synth}`);
        }
        if (after.status !== "loading") {
          problems.push(`run ${run} toggle during load reported ${after.status}`);
        }
      }
    }
    assert.equal(problems.length, 0, problems.join("\n"));
  });

  test("a unique passage is found again after text is inserted above it", () => {
    const { positions } = loadContentNamespace(["util.js", "positions.js"]);
    const oldText = `${"The mill pond fills on the tide and the keeper notes the hour. ".repeat(8)}${DUPLICATE_PHRASE} The tail stays put.`;
    const at = oldText.indexOf(DUPLICATE_PHRASE);
    const entry = positions.entryFor({ text: oldText, charIndex: at });
    const next = `${"A notice was posted above the story. ".repeat(8)}\n${oldText}`;
    assert.equal(positions.locate(next, entry), next.indexOf(DUPLICATE_PHRASE));
  });

  test(DUPLICATE_RESUME_BUG, () => {
    const { positions } = loadContentNamespace(["util.js", "positions.js"]);
    const intro = "The mill pond fills on the tide and the keeper notes the hour. ".repeat(8);
    const middle = "Between the marks the brake stays quiet and the ledger stays open. ".repeat(3);
    const tail = "After both marks the wheel keeps turning until the pond is empty. ".repeat(10);
    const oldText = [intro.trim(), DUPLICATE_PHRASE, middle.trim(), DUPLICATE_PHRASE, tail.trim()].join("\n");
    const first = oldText.indexOf(DUPLICATE_PHRASE);
    const second = oldText.indexOf(DUPLICATE_PHRASE, first + DUPLICATE_PHRASE.length);
    const entry = positions.entryFor({ text: oldText, charIndex: second });
    assert.ok(positions.offered(entry), JSON.stringify(entry));
    const runs = [220, 360].map((size) => {
      const banner = "A new notice arrived above the story and pushed every paragraph down. ".repeat(8).slice(0, size);
      const next = `${banner}\n${oldText}`;
      const firstNext = next.indexOf(DUPLICATE_PHRASE);
      const secondNext = next.indexOf(DUPLICATE_PHRASE, firstNext + DUPLICATE_PHRASE.length);
      return { found: positions.locate(next, entry), secondNext };
    });
    for (const run of runs) {
      assert.equal(run.found, run.secondNext, JSON.stringify(runs));
    }
  });

  test("a long sentence stays one sentence when the first chunk cuts it", () => {
    const text = `${SENTENCE_OPENER}\n${sentenceBody}`;
    const ranges = chunkRanges(text, 2000, { firstChars: 240 });
    const spans = sentences(text);
    assert.equal(spans.length, 2);
    assert.ok(ranges.length > 1, String(ranges.length));
    assert.ok(spans[1].start < ranges[1].start && spans[1].end > ranges[1].start);
    assert.ok(text.slice(ranges[1].start, ranges[1].end).includes("CHUNKTWOTOKEN"));
  });

  test(SENTENCE_BACK_BUG, { skip }, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      const landed = await page.evaluate(`
        (async () => {
          globalThis.__chunkChars = 2000;
          globalThis.__audioSeconds = 12;
          document.querySelector("#story").outerHTML = ${JSON.stringify(
            `<article id="story"><p id="open">${SENTENCE_OPENER}</p><p id="long">${sentenceBody}</p></article>`,
          )};
          await globalThis.__send({ type: "start", scope: "page", from: "start" });
          const spoken = () => {
            const audio = globalThis.__audios.at(-1);
            const lead = globalThis.__readAloud.reader.playback()?.lead || 0;
            const rate = globalThis.__readAloud.reader.playback()?.stretchedRate || 1;
            const time = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
            return time * rate - lead;
          };
          const paragraph = () => {
            const highlight = CSS.highlights?.get?.("read-aloud-word");
            let id = "";
            if (highlight) {
              for (const range of highlight) {
                const node = range.startContainer;
                const el = node && node.nodeType === 1 ? node : node?.parentElement;
                id = el?.closest?.("p")?.id || "";
              }
            }
            return id;
          };
          const deadline = Date.now() + 20000;
          let snap = null;
          while (Date.now() < deadline) {
            snap = globalThis.__readAloud.reader.snapshot();
            if (snap.status === "playing" && snap.chunkIndex >= 1 && paragraph() === "long" && spoken() > 0.02 && spoken() < 1.2) break;
            await new Promise((resolve) => setTimeout(resolve, 30));
          }
          const word = () => {
            const highlight = CSS.highlights?.get?.("read-aloud-word");
            let text = "";
            if (highlight) for (const range of highlight) text = range.toString();
            return text.trim();
          };
          const before = { status: snap?.status, chunk: snap?.chunkIndex, id: paragraph(), spoken: spoken(), word: word() };
          await globalThis.__send({ type: "skipSentence", delta: -1 });
          await new Promise((resolve) => setTimeout(resolve, 400));
          const afterSnap = globalThis.__readAloud.reader.snapshot();
          return {
            before,
            after: { status: afterSnap.status, chunk: afterSnap.chunkIndex, id: paragraph(), word: word() },
            errors: globalThis.__errors.slice(),
          };
        })()
      `);
      results.push(landed);
    }
    for (const result of results) {
      assert.equal(result.errors.length, 0, result.errors.join(" | "));
      assert.equal(result.before.id, "long", JSON.stringify(results));
      assert.ok(result.before.chunk >= 1, JSON.stringify(results));
      assert.equal(result.after.id, "long", JSON.stringify(results));
      assert.equal(result.after.chunk, 0, JSON.stringify(results));
      // The replay starts at TOKENLONG. A few tenths of a second later the
      // highlight has moved into the words that follow it, still the opening
      // of that sentence rather than the join it was speaking.
      assert.ok(
        "TOKENLONG The keeper walked the whole length of".split(" ").includes(result.after.word),
        JSON.stringify(results),
      );
    }
  });

  test("a table written in display order is read in that order", { skip }, async () => {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const order = await page.evaluate(`
      (() => {
        document.body.innerHTML = ${JSON.stringify(`<article><table>
          <thead><tr><th id="head">HEADTOKEN</th></tr></thead>
          <tbody><tr><td id="body">BODYTOKEN</td></tr></tbody>
          <tfoot><tr><td id="foot">FOOTTOKEN</td></tr></tfoot>
        </table></article>`)};
        const text = globalThis.__readAloud.extract.extract("page").text;
        const top = (id) => document.getElementById(id).getBoundingClientRect().top;
        return { text, head: top("head"), body: top("body"), foot: top("foot") };
      })()
    `);
    assert.ok(order.head < order.body && order.body < order.foot, JSON.stringify(order));
    assert.ok(order.text.indexOf("HEADTOKEN") < order.text.indexOf("BODYTOKEN"));
    assert.ok(order.text.indexOf("BODYTOKEN") < order.text.indexOf("FOOTTOKEN"));
  });

  test(TABLE_ORDER_BUG, { skip }, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
      pages.push(page);
      results.push(
        await page.evaluate(`
          (() => {
            document.body.innerHTML = ${JSON.stringify(`<article>
              <table>
                <thead><tr><th id="head">HEADTOKEN</th></tr></thead>
                <tfoot><tr><td id="foot">FOOTTOKEN</td></tr></tfoot>
                <tbody><tr><td id="body">BODYTOKEN</td></tr></tbody>
              </table>
              <table>
                <tbody><tr><td id="late-body">LATEBODY</td></tr></tbody>
                <thead><tr><th id="late-head">LATEHEAD</th></tr></thead>
              </table>
            </article>`)};
            const text = globalThis.__readAloud.extract.extract("page").text;
            const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
            return {
              text,
              foot: top("foot"),
              body: top("body"),
              lateHead: top("late-head"),
              lateBody: top("late-body"),
            };
          })()
        `),
      );
    }
    for (const result of results) {
      const footDrawnLast = result.foot > result.body;
      const headDrawnFirst = result.lateHead < result.lateBody;
      assert.equal(footDrawnLast, true, JSON.stringify(results));
      assert.equal(headDrawnFirst, true, JSON.stringify(results));
      assert.ok(result.text.indexOf("BODYTOKEN") < result.text.indexOf("FOOTTOKEN"), result.text);
      assert.ok(result.text.indexOf("LATEHEAD") < result.text.indexOf("LATEBODY"), result.text);
    }
  });

  test("an unedited word highlight is a word from the article", { skip }, async () => {
    const page = await openReader();
    await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
    let word = "";
    for (let i = 0; i < 30 && word.length < 2; i += 1) {
      word = await page.evaluate(`
        (() => {
          const highlight = CSS.highlights?.get?.("read-aloud-word");
          let text = "";
          if (highlight) for (const range of highlight) text = range.toString();
          return text;
        })()
      `);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    const article = await page.evaluate(`document.querySelector("#story").innerText`);
    assert.ok(word.length > 1, "no highlight");
    assert.ok(article.includes(word), `${word} is not in the article`);
  });

  async function laidOut(html, after = "") {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js", "align.js"]));
    pages.push(page);
    return page.evaluate(`
      (() => {
        document.body.innerHTML = ${JSON.stringify(html)};
        ${after}
        const doc = globalThis.__readAloud.extract.extract("page");
        const root = globalThis.__readAloud.extract.findMainContent();
        const text = doc?.text || "";
        const sentences = globalThis.__readAloud.align.sentences(text).map((span) => text.slice(span.start, span.end));
        return { text, root: root?.id || root?.tagName || "", sentences };
      })()
    `);
  }

  test("the only article on the page is the one that is read", { skip }, async () => {
    const story = "STORYTOKEN The mill pond fills through the sluice and the keeper writes the hour. ".repeat(6);
    const result = await laidOut(`<main id="story"><h1>Tide mill</h1><p>${story}</p></main>`);
    assert.equal(result.root, "story");
    assert.ok(result.text.includes("STORYTOKEN"));
  });

  test(LONGER_ARTICLE_BUG, { skip }, async () => {
    const story = "STORYTOKEN The mill pond fills through the sluice and the keeper writes the hour. ".repeat(6);
    const other = "OTHERTKEN The feature keeps going with another creek and another wheel. ".repeat(14);
    const html = `<main id="story"><h1>Tide mill</h1><p>${story}</p></main><article id="other"><h1>Feature</h1><p>${other}</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const tops = await pages.at(-1).evaluate(`
        (() => ({
          story: Math.round(document.getElementById("story").getBoundingClientRect().top),
          other: Math.round(document.getElementById("other").getBoundingClientRect().top),
        }))()
      `);
      assert.ok(tops.story < tops.other, JSON.stringify(tops));
      assert.equal(result.root, "story", result.text.slice(0, 80));
      assert.ok(result.text.includes("STORYTOKEN"), result.text.slice(0, 80));
    }
  });

  test("paragraphs in normal flow are read from top to bottom", { skip }, async () => {
    const result = await laidOut(`<article><p id="a">ALPHATOKEN the first paragraph.</p><p id="b">BRAVOTOKEN the second paragraph.</p></article>`);
    assert.ok(result.text.indexOf("ALPHATOKEN") < result.text.indexOf("BRAVOTOKEN"), result.text);
  });

  test(FLEX_ORDER_BUG, { skip }, async () => {
    const html = `<article>
      <div style="display:flex;flex-direction:column-reverse;width:480px">
        <p id="newest">NEWESTTOKEN painted at the bottom.</p>
        <p id="oldest">OLDESTTOKEN painted at the top.</p>
      </div>
      <div style="display:flex;flex-direction:column;width:480px">
        <p id="order2" style="order:2">ORDER2TOKEN painted second.</p>
        <p id="order1" style="order:1">ORDER1TOKEN painted first.</p>
      </div>
      <div style="display:grid;width:480px">
        <p id="grid2" style="order:2">GRID2TOKEN painted second.</p>
        <p id="grid1" style="order:1">GRID1TOKEN painted first.</p>
      </div>
    </article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const tops = await pages.at(-1).evaluate(`
        (() => {
          const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
          return {
            oldest: top("oldest"),
            newest: top("newest"),
            order1: top("order1"),
            order2: top("order2"),
            grid1: top("grid1"),
            grid2: top("grid2"),
          };
        })()
      `);
      assert.ok(tops.oldest < tops.newest, JSON.stringify(tops));
      assert.ok(tops.order1 < tops.order2, JSON.stringify(tops));
      assert.ok(tops.grid1 < tops.grid2, JSON.stringify(tops));
      assert.ok(result.text.indexOf("OLDESTTOKEN") < result.text.indexOf("NEWESTTOKEN"), result.text);
      assert.ok(result.text.indexOf("ORDER1TOKEN") < result.text.indexOf("ORDER2TOKEN"), result.text);
      assert.ok(result.text.indexOf("GRID1TOKEN") < result.text.indexOf("GRID2TOKEN"), result.text);
    }
  });

  test("a caption written before its rows is read before them", { skip }, async () => {
    const result = await laidOut(`<article><table><caption>CAPTIONTOKEN above</caption><tbody><tr><td>BODYTOKEN below</td></tr></tbody></table></article>`);
    assert.ok(result.text.indexOf("CAPTIONTOKEN") < result.text.indexOf("BODYTOKEN"), result.text);
  });

  test(CAPTION_ORDER_BUG, { skip }, async () => {
    const html = `<article><table><tbody><tr><td id="body">BODYTOKEN the row</td></tr></tbody><caption id="cap">CAPTIONTOKEN the caption</caption></table></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const tops = await pages.at(-1).evaluate(`
        (() => ({
          cap: Math.round(document.getElementById("cap").getBoundingClientRect().top),
          body: Math.round(document.getElementById("body").getBoundingClientRect().top),
        }))()
      `);
      assert.ok(tops.cap < tops.body, JSON.stringify(tops));
      assert.ok(result.text.indexOf("CAPTIONTOKEN") < result.text.indexOf("BODYTOKEN"), result.text);
    }
  });

  test("a long article inside an open dialog is still read", { skip }, async () => {
    const sentence = "DIALOGTOKEN The keeper walks the dam and writes the hour in the ledger. ".repeat(12);
    const result = await laidOut(`<dialog open><article id="story"><h1>Notice</h1><p>${sentence}</p></article></dialog>`);
    assert.equal(result.root, "story");
    assert.ok(result.text.includes("DIALOGTOKEN"), result.text.slice(0, 80));
  });

  test(DIALOG_EMPTY_BUG, { skip }, async () => {
    const sentence = "DIALOGTOKEN the notice is the prose the window is showing about the sluice and the wheel. ";
    const html = `<dialog open id="notice"><h1>The notice</h1><p>${sentence}</p><p>${sentence}</p><p>${sentence}</p></dialog>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const box = await pages.at(-1).evaluate(`
        (() => {
          const rect = document.getElementById("notice").getBoundingClientRect();
          return { height: Math.round(rect.height), width: Math.round(rect.width) };
        })()
      `);
      assert.ok(box.height > 40 && box.width > 40, JSON.stringify(box));
      assert.ok(result.text.includes("DIALOGTOKEN"), result.text);
    }
  });

  test("a sentence keeps a number that is not a link", { skip }, async () => {
    const result = await laidOut(`<article><p>See section 2 for the brake, and the pond still empties through the wheel.</p></article>`);
    assert.match(result.text, /section 2/);
  });

  test(SECTION_NUMBER_BUG, { skip }, async () => {
    const html = `<article><p>See section <a href="#brake">2</a> for the brake, and the pond still empties through the wheel twice a day.</p><h2 id="brake">The brake</h2><p>The brake is checked before the pond fills.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const link = await pages.at(-1).evaluate(`document.querySelector("a").textContent`);
      assert.equal(link, "2");
      assert.match(result.text, /section 2/);
    }
  });

  test("opacity zero text is left unread", { skip }, async () => {
    const result = await laidOut(`<article><p>SEENTOKEN the visible sentence about the sluice is long enough to read.</p><p style="opacity:0">HIDDENTOKEN invisible</p></article>`);
    assert.ok(result.text.includes("SEENTOKEN"), result.text);
    assert.ok(!result.text.includes("HIDDENTOKEN"), result.text);
  });

  test(SCALED_TEXT_BUG, { skip }, async () => {
    const html = `<article><p>VISIBLETOKEN the paragraph on screen names the sluice and the wheel.</p><p id="gone" style="display:block;transform:scale(0);transform-origin:top left">SCALEDTOKEN scaled away</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const box = await pages.at(-1).evaluate(`
        (() => {
          const rect = document.getElementById("gone").getBoundingClientRect();
          return { height: Math.round(rect.height), width: Math.round(rect.width) };
        })()
      `);
      assert.equal(box.height, 0, JSON.stringify(box));
      assert.equal(box.width, 0, JSON.stringify(box));
      assert.ok(result.text.includes("VISIBLETOKEN"), result.text);
      assert.ok(!result.text.includes("SCALEDTOKEN"), result.text);
    }
  });

  test("an open shadow article is read and unslotted light text is not", { skip }, async () => {
    const after = `
      const host = document.createElement("article");
      host.id = "host";
      document.body.append(host);
      const shadow = host.attachShadow({ mode: "open" });
      shadow.innerHTML = "<p>SHADOWTOKEN the painted shadow paragraph about the sluice and the wheel and the brake.</p>";
      const light = document.createElement("p");
      light.textContent = "LIGHTTOKEN not slotted";
      host.append(light);
    `;
    const result = await laidOut("", after);
    assert.ok(result.text.includes("SHADOWTOKEN"), result.text);
    assert.ok(!result.text.includes("LIGHTTOKEN"), result.text);
  });

  test(CLOSED_SHADOW_BUG, { skip }, async () => {
    // These unit tests evaluate the extractor in the page world, where a
    // closed root stays closed. The extension reads it through
    // chrome.dom.openOrClosedShadowRoot; this stands in for that API with
    // the root the fixture just created. The fuzz scenario drives the real
    // one.
    const after = `
      const host = document.createElement("article");
      host.id = "host";
      document.body.append(host);
      const shadow = host.attachShadow({ mode: "closed" });
      shadow.innerHTML = "<h1>Painted</h1><p>SHADOWTOKEN the words on screen describe the sluice, the wheel, and the brake the keeper checks at dawn before the pond fills.</p>";
      const light = document.createElement("p");
      light.id = "light";
      light.textContent = "LIGHTTOKEN these words are not painted because the closed shadow does not slot them.";
      host.append(light);
      globalThis.chrome = {
        dom: {
          openOrClosedShadowRoot(element) {
            if (element === host) return shadow;
            return element.shadowRoot || null;
          },
        },
      };
    `;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut("<p>placeholder</p>", after);
      const box = await pages.at(-1).evaluate(`
        (() => {
          const host = document.getElementById("host").getBoundingClientRect();
          const light = document.getElementById("light").getBoundingClientRect();
          return { host: Math.round(host.height), light: Math.round(light.height) };
        })()
      `);
      assert.ok(box.host > 10, JSON.stringify(box));
      assert.equal(box.light, 0, JSON.stringify(box));
      assert.ok(result.text.includes("SHADOWTOKEN"), result.text.slice(0, 120));
      assert.ok(!result.text.includes("LIGHTTOKEN"), result.text.slice(0, 120));
    }
  });

  test("unpainted light text of a closed shadow is not read when the shadow stays closed", { skip }, async () => {
    const after = `
      const host = document.createElement("article");
      host.id = "host";
      document.body.append(host);
      host.attachShadow({ mode: "closed" }).innerHTML = "<p>SHADOWTOKEN painted but not reachable from this world.</p>";
      const light = document.createElement("p");
      light.id = "light";
      light.textContent = "LIGHTTOKEN these words are not painted because the closed shadow does not slot them.";
      host.append(light);
    `;
    const result = await laidOut(
      "<p>VISIBLETOKEN the paragraph that is actually in the light tree stays readable.</p>",
      after,
    );
    const box = await pages.at(-1).evaluate(`
      (() => {
        const light = document.getElementById("light").getBoundingClientRect();
        return { height: Math.round(light.height), width: Math.round(light.width) };
      })()
    `);
    assert.equal(box.height, 0, JSON.stringify(box));
    assert.equal(box.width, 0, JSON.stringify(box));
    assert.ok(result.text.includes("VISIBLETOKEN"), result.text);
    assert.ok(!result.text.includes("LIGHTTOKEN"), result.text);
  });

  test("an article inside main beats a longer article outside it", { skip }, async () => {
    const story = "STORYTOKEN The mill pond fills through the sluice and the keeper writes the hour. ".repeat(6);
    const other = "OTHERTKEN The feature keeps going with another creek and another wheel. ".repeat(14);
    const result = await laidOut(
      `<main><article id="story"><h1>Tide mill</h1><p>${story}</p></article></main><article id="other"><h1>Feature</h1><p>${other}</p></article>`,
    );
    assert.equal(result.root, "story", result.text.slice(0, 80));
    assert.ok(result.text.includes("STORYTOKEN"), result.text.slice(0, 80));
    assert.ok(!result.text.includes("OTHERTKEN"), result.text.slice(0, 80));
  });

  test("an open dialog beside the article stays furniture", { skip }, async () => {
    const story = "STORYTOKEN The mill pond fills through the sluice and the keeper writes the hour. ".repeat(8);
    const notice = "DIALOGTOKEN the notice sits on top of the story and is not the page. ".repeat(6);
    const result = await laidOut(
      `<article id="story"><h1>Tide mill</h1><p>${story}</p></article><dialog open id="notice"><h1>Notice</h1><p>${notice}</p></dialog>`,
    );
    assert.equal(result.root, "story", result.text.slice(0, 80));
    assert.ok(result.text.includes("STORYTOKEN"), result.text.slice(0, 80));
    assert.ok(!result.text.includes("DIALOGTOKEN"), result.text.slice(0, 120));
  });

  test("a break element keeps the two lines apart", { skip }, async () => {
    const result = await laidOut(`<article><p>LINEONE the sluice was shut<br>LINETWO the brake was checked</p></article>`);
    assert.match(result.text, /LINEONE the sluice was shut\nLINETWO the brake was checked/);
  });

  test("timestamps on the audio clock highlight the word being spoken", () => {
    const text = "One two three four five";
    const timing = fakeTimestamps(text, 0.2);
    const timeline = buildChunkTimeline({ text, graphChars: timing.graphChars, graphTimes: timing.graphTimes, duration: timing.duration });
    const index = loadContentNamespace().util.lastAtOrBefore(timeline.words, 0.5);
    const word = text.slice(timeline.words[index].start, timeline.words[index].end);
    assert.equal(word, "One");
  });

  test(OFFSET_TIMESTAMPS_BUG, () => {
    const text = "One two three four five";
    const timing = fakeTimestamps(text, 0.2);
    const shift = 5;
    for (let run = 0; run < 2; run += 1) {
      const timeline = buildChunkTimeline({
        text,
        graphChars: timing.graphChars,
        graphTimes: timing.graphTimes.map(([start, end]) => [start + shift, end + shift]),
        duration: timing.duration,
      });
      const index = loadContentNamespace().util.lastAtOrBefore(timeline.words, 0.5);
      assert.ok(index >= 0, `run ${run} highlighted nothing while the clip was playing`);
      const word = text.slice(timeline.words[index].start, timeline.words[index].end);
      assert.equal(word, "One");
    }
  });

  test("a same-origin frame is in the document", { skip }, async () => {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const result = await page.evaluate(`
      (async () => {
        document.body.innerHTML = '<p id="cap">CAPTIONTOKEN the outside caption.</p><iframe id="frame" srcdoc="<article><p>INNERTOKEN the framed article about the sluice.</p></article>"></iframe>';
        const frame = document.getElementById("frame");
        const deadline = performance.now() + 2000;
        while (performance.now() < deadline && !frame.contentDocument?.body?.innerText?.includes("INNERTOKEN")) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        const rect = frame.getBoundingClientRect();
        return { inner: frame.contentDocument?.body?.innerText || "", height: rect.height };
      })()
    `);
    assert.match(result.inner, /INNERTOKEN/);
    assert.ok(result.height > 0, JSON.stringify(result));
  });

  test(IFRAME_ARTICLE_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
      pages.push(page);
      const result = await page.evaluate(`
        (async () => {
          document.body.innerHTML = '<article><p>CAPTIONTOKEN the outside caption.</p><iframe id="frame" srcdoc="<article><p>INNERTOKEN the framed article about the sluice and the wheel.</p></article>"></iframe></article>';
          const frame = document.getElementById("frame");
          const deadline = performance.now() + 2000;
          while (performance.now() < deadline && !frame.contentDocument?.body?.innerText?.includes("INNERTOKEN")) {
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
          const rect = frame.getBoundingClientRect();
          const doc = globalThis.__readAloud.extract.extract("page");
          const text = doc?.text || "";
          const at = text.indexOf("INNERTOKEN");
          const range = at < 0 ? null : globalThis.__readAloud.extract.rangeFor(doc, at, at + "INNERTOKEN".length);
          return {
            inner: frame.contentDocument?.body?.innerText || "",
            height: rect.height,
            text,
            inFrame: range?.startContainer?.ownerDocument === frame.contentDocument,
            word: range?.toString() || "",
          };
        })()
      `);
      assert.match(result.inner, /INNERTOKEN/);
      assert.ok(result.height > 20, JSON.stringify(result));
      assert.match(result.text, /CAPTIONTOKEN/);
      assert.match(result.text, /INNERTOKEN/);
      assert.equal(result.inFrame, true, result.word);
      assert.match(result.word, /INNERTOKEN/);
    }
  });

  function longFrameMarkup() {
    const paragraphs = Array.from({ length: 24 }, (_, index) => {
      const token = index === 0 ? "NEARTOKEN" : index === 20 ? "FARTOKEN" : `P${index}TOKEN`;
      return `<p id="p${index}" style="margin:0 0 28px">${token} the framed keeper writes line ${index} about the sluice and the wheel.</p>`;
    }).join("");
    return `<!DOCTYPE html><html><body style="margin:0;font:18px/28px Georgia,serif">${paragraphs}</body></html>`;
  }

  async function readLongFrame() {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const markup = longFrameMarkup();
    return page.evaluate(`
      (async () => {
        document.body.innerHTML = '<p id="caption">CAPTIONTOKEN the outside line only names the frame.</p>';
        const frame = document.createElement("iframe");
        frame.id = "frame";
        frame.style.cssText = "width:640px;height:160px;border:0;display:block";
        document.body.append(frame);
        frame.contentDocument.open();
        frame.contentDocument.write(${JSON.stringify(markup)});
        frame.contentDocument.close();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const far = frame.contentDocument.getElementById("p20");
        const farBox = far.getBoundingClientRect();
        const docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
        const text = globalThis.__readAloud.extract.extract("page")?.text || "";
        return {
          farTop: Math.round(farBox.top),
          farHeight: Math.round(farBox.height),
          docHeight,
          frameHeight: frame.clientHeight,
          scrollHeight: frame.contentDocument.documentElement.scrollHeight,
          hasNear: text.includes("NEARTOKEN"),
          hasFar: text.includes("FARTOKEN"),
          tail: text.slice(-80),
        };
      })()
    `);
  }

  test("a framed line below the outer page is still inside the frame", { skip }, async () => {
    const result = await readLongFrame();
    assert.equal(result.hasNear, true, result.tail);
    assert.ok(result.farTop > result.docHeight + 8, JSON.stringify(result));
    assert.ok(result.farTop + result.farHeight <= result.scrollHeight + 2, JSON.stringify(result));
    assert.ok(result.frameHeight > 0 && result.frameHeight < result.farTop, JSON.stringify(result));
  });

  test(FRAME_CUTOFF_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await readLongFrame();
      assert.equal(result.hasNear, true, result.tail);
      assert.ok(result.farTop > result.docHeight + 8, JSON.stringify(result));
      assert.equal(result.hasFar, true, result.tail);
    }
  });

  async function frameClickProbe() {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const inner = `<!DOCTYPE html><html><body style="margin:0;font:18px/1.5 Georgia,serif"><p id="in1">INONE the framed first sentence stays at the top of the frame.</p><p id="in2">INTWO the framed second sentence is the click that should move the read.</p></body></html>`;
    return page.evaluate(`
      (async () => {
        document.body.innerHTML = '<p id="out1">OUTONE the outer caption starts the read before the frame.</p><p id="out2">OUTTWO the outer second sentence is a click target on this page.</p>';
        const frame = document.createElement("iframe");
        frame.id = "frame";
        frame.style.cssText = "width:640px;height:220px;border:0;display:block";
        document.body.append(frame);
        frame.contentDocument.open();
        frame.contentDocument.write(${JSON.stringify(inner)});
        frame.contentDocument.close();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const doc = globalThis.__readAloud.extract.extract("page");
        const text = doc?.text || "";
        const pointFor = (rect, host) => ({
          x: host.left + rect.left + 24,
          y: host.top + rect.top + Math.max(4, rect.height / 2),
        });
        const host = frame.getBoundingClientRect();
        const outerRect = document.getElementById("out2").getBoundingClientRect();
        const innerRect = frame.contentDocument.getElementById("in2").getBoundingClientRect();
        const outerPoint = pointFor(outerRect, { left: 0, top: 0 });
        const framePoint = pointFor(innerRect, host);
        const outerIndex = globalThis.__readAloud.extract.charIndexFromPoint(doc, outerPoint.x, outerPoint.y);
        const frameIndex = globalThis.__readAloud.extract.charIndexFromPoint(doc, framePoint.x, framePoint.y);
        return {
          textHasBoth: text.includes("OUTTWO") && text.includes("INTWO"),
          shown: innerRect.height > 2 && innerRect.top >= 0 && innerRect.bottom <= frame.clientHeight + 1,
          outerIndex,
          outerSlice: outerIndex >= 0 ? text.slice(outerIndex, outerIndex + 12) : "",
          frameIndex,
          frameSlice: frameIndex >= 0 ? text.slice(frameIndex, frameIndex + 12) : "",
        };
      })()
    `);
  }

  test("a point on the outer caption resolves inside that caption", { skip }, async () => {
    const result = await frameClickProbe();
    assert.equal(result.textHasBoth, true);
    assert.ok(result.outerIndex >= 0, JSON.stringify(result));
    assert.match(result.outerSlice, /TTWO|OUTTWO|outer/);
  });

  test(FRAME_CLICK_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await frameClickProbe();
      assert.equal(result.shown, true, JSON.stringify(result));
      assert.equal(result.textHasBoth, true, JSON.stringify(result));
      assert.ok(result.frameIndex >= 0, JSON.stringify(result));
      // 24px into the line is the T of INTWO in this face, so the twelve
      // characters at the hit are the middle of the token. Either window is
      // that framed sentence and neither is the outer caption.
      assert.match(result.frameSlice, /INTWO|TWO the fram/);
    }
  });

  async function frameFollowProbe() {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "highlight.js"]));
    pages.push(page);
    const inner = `<!DOCTYPE html><html><body style="margin:0;font:18px/28px Georgia,serif"><p id="near" style="margin:0;min-height:240px">NEARTOKEN the sluice stays shut while the keeper walks the dam.</p><p id="mid" style="margin:0">MIDTOKEN the framed line below the frame window should scroll into view.</p></body></html>`;
    return page.evaluate(`
      (async () => {
        document.body.innerHTML = '<p>CAPTIONTOKEN the outside line only names the frame.</p>';
        const frame = document.createElement("iframe");
        frame.id = "frame";
        frame.style.cssText = "width:640px;height:140px;border:0;display:block";
        document.body.append(frame);
        frame.contentDocument.open();
        frame.contentDocument.write(${JSON.stringify(inner)});
        frame.contentDocument.close();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const mid = frame.contentDocument.getElementById("mid");
        const before = mid.getBoundingClientRect();
        const range = frame.contentDocument.createRange();
        range.selectNodeContents(mid);
        const scrollBefore = frame.contentDocument.scrollingElement.scrollTop;
        globalThis.__readAloud.highlight.scrollTo(range);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const after = mid.getBoundingClientRect();
        return {
          frameHeight: frame.clientHeight,
          beforeTop: Math.round(before.top),
          afterTop: Math.round(after.top),
          afterBottom: Math.round(after.bottom),
          scrollBefore,
          scrollAfter: frame.contentDocument.scrollingElement.scrollTop,
        };
      })()
    `);
  }

  test("a framed line below the frame window has a box to follow", { skip }, async () => {
    const result = await frameFollowProbe();
    assert.ok(result.frameHeight > 40, JSON.stringify(result));
    assert.ok(result.beforeTop > result.frameHeight + 8, JSON.stringify(result));
  });

  test(FRAME_FOLLOW_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await frameFollowProbe();
      assert.ok(result.beforeTop > result.frameHeight + 8, JSON.stringify(result));
      const visible = result.afterTop >= -8 && result.afterBottom <= result.frameHeight + 8;
      assert.equal(visible, true, JSON.stringify(result));
    }
  });

  test(PRESERVED_BREAK_BUG, { skip }, async () => {
    const html = `<article><div id="poem" style="white-space:pre-wrap;width:520px">LINEONE the sluice was shut\nLINETWO the brake was checked</div></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const lines = await pages.at(-1).evaluate(`
        (() => {
          const node = document.getElementById("poem").firstChild;
          const range = document.createRange();
          range.selectNodeContents(node);
          const tops = [...range.getClientRects()].filter((rect) => rect.height > 2).map((rect) => Math.round(rect.top));
          return { tops, whiteSpace: getComputedStyle(document.getElementById("poem")).whiteSpace };
        })()
      `);
      assert.equal(lines.whiteSpace, "pre-wrap");
      assert.ok(new Set(lines.tops).size >= 2, JSON.stringify(lines));
      assert.match(result.text, /LINEONE the sluice was shut\nLINETWO the brake was checked/);
      assert.ok(result.sentences.some((sentence) => sentence.includes("LINEONE") && !sentence.includes("LINETWO")), result.sentences);
    }
  });

  const linked = "STORYTOKEN The mill pond fills through the sluice and the keeper writes the hour in the ledger. ";
  const plainer = "OTHERTKEN The feature keeps going with another creek, another wheel, and another ledger. ";

  test("ordinary paragraphs in main are chosen over a later article", { skip }, async () => {
    const result = await laidOut(`<main id="story"><p>${linked.repeat(6)}</p></main><article id="other"><p>${plainer.repeat(6)}</p></article>`);
    assert.equal(result.root, "story");
    assert.ok(result.text.includes("STORYTOKEN"), result.text.slice(0, 80));
  });

  test(LINK_MAIN_BUG, { skip }, async () => {
    const html = `<main id="story"><h1>The index</h1>${Array.from({ length: 8 }, (_, i) => `<p><a href="#p${i}">${linked}</a></p>`).join("")}</main><article id="other"><h1>Feature</h1><p>${plainer.repeat(6)}</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const tops = await pages.at(-1).evaluate(`
        (() => {
          const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
          return { story: top("story"), other: top("other") };
        })()
      `);
      assert.ok(tops.story < tops.other, JSON.stringify(tops));
      assert.equal(result.root, "story");
      assert.ok(result.text.includes("STORYTOKEN"), result.text.slice(0, 120));
      assert.ok(!result.text.includes("OTHERTKEN"), result.text.slice(0, 120));
    }
  });

  test("a table that is the only article is read", { skip }, async () => {
    const result = await laidOut(`<article><table><tr><td>ROWTOKEN the gudgeon was drawn and set true before the tide.</td></tr></table><p>After the table the keeper closes the ledger and walks the dam back to the wheel.</p></article>`);
    assert.ok(result.text.includes("ROWTOKEN"), result.text);
  });

  test(TABLE_MAIN_BUG, { skip }, async () => {
    const rows = Array.from({ length: 12 }, (_, i) => `<tr><td>ROWTOKEN the gudgeon was drawn and set true before the tide. ${i}</td><td>Task ${i}</td></tr>`).join("");
    const html = `<main id="story"><h1>Season ledger</h1><p>A short note.</p><table>${rows}</table></main><article id="other"><p>${plainer.repeat(8)}</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const tops = await pages.at(-1).evaluate(`
        (() => {
          const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
          return { story: top("story"), other: top("other") };
        })()
      `);
      assert.ok(tops.story < tops.other, JSON.stringify(tops));
      assert.equal(result.root, "story");
      assert.ok(result.text.includes("ROWTOKEN"), result.text.slice(0, 160));
      assert.ok(!result.text.includes("OTHERTKEN"), result.text.slice(0, 160));
    }
  });

  test("a sentence in ordinary ink is read", { skip }, async () => {
    const result = await laidOut(`<article><p>SEENTOKEN the visible sentence about the sluice is long enough to be the page.</p></article>`);
    assert.ok(result.text.includes("SEENTOKEN"), result.text);
  });

  test(TRANSPARENT_BUG, { skip }, async () => {
    const html = `<article><p>SEENTOKEN the visible sentence about the sluice is long enough to be the page.</p><p style="color:transparent">HIDDENTOKEN transparent</p><p style="color:rgba(0,0,0,0)">ALPHATOKEN no alpha</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const colors = await pages.at(-1).evaluate(`[...document.querySelectorAll("p")].map((el) => getComputedStyle(el).color)`);
      assert.ok(colors.includes("rgba(0, 0, 0, 0)"), JSON.stringify(colors));
      assert.ok(result.text.includes("SEENTOKEN"), result.text);
      assert.ok(!result.text.includes("HIDDENTOKEN"), result.text);
      assert.ok(!result.text.includes("ALPHATOKEN"), result.text);
    }
  });

  test("an absolutely positioned label parked off the page is left unread", { skip }, async () => {
    const result = await laidOut(`<article><p style="position:absolute;left:-8000px">HIDDENTOKEN parked</p><p>SEENTOKEN the visible sentence about the sluice is long enough to be the page.</p></article>`);
    assert.ok(result.text.includes("SEENTOKEN"), result.text);
    assert.ok(!result.text.includes("HIDDENTOKEN"), result.text);
  });

  test(OFFSCREEN_BUG, { skip }, async () => {
    const html = `<article><p style="position:relative;left:-8000px">RELTOKEN shifted</p><p style="transform:translateX(-4000px)">SLIDETOKEN slid</p><p>SEENTOKEN the visible sentence about the sluice is long enough to be the page.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const boxes = await pages.at(-1).evaluate(`
        (() => [...document.querySelectorAll("p")].slice(0, 2).map((el) => {
          const rect = el.getBoundingClientRect();
          return { left: Math.round(rect.left), right: Math.round(rect.right) };
        }))()
      `);
      assert.ok(boxes.every((box) => box.right < 0), JSON.stringify(boxes));
      assert.ok(result.text.includes("SEENTOKEN"), result.text);
      assert.ok(!result.text.includes("RELTOKEN"), result.text);
      assert.ok(!result.text.includes("SLIDETOKEN"), result.text);
    }
  });

  test(FLAT_SCALE_BUG, { skip }, async () => {
    const html = `<article><p>SEENTOKEN the visible sentence about the sluice is long enough to be the page.</p><p id="sx" style="transform:scaleX(0);transform-origin:left center">SXTOKEN flat</p><p id="sy" style="transform:scaleY(0);transform-origin:top left">SYTOKEN flat</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const boxes = await pages.at(-1).evaluate(`
        (() => {
          const box = (id) => {
            const rect = document.getElementById(id).getBoundingClientRect();
            return { width: Math.round(rect.width), height: Math.round(rect.height) };
          };
          return { sx: box("sx"), sy: box("sy") };
        })()
      `);
      assert.equal(boxes.sx.width, 0);
      assert.ok(boxes.sx.height > 0, JSON.stringify(boxes));
      assert.equal(boxes.sy.height, 0);
      assert.ok(boxes.sy.width > 0, JSON.stringify(boxes));
      assert.ok(result.text.includes("SEENTOKEN"), result.text);
      assert.ok(!result.text.includes("SXTOKEN"), result.text);
      assert.ok(!result.text.includes("SYTOKEN"), result.text);
    }
  });

  test("a circle of no radius is left unread", { skip }, async () => {
    const result = await laidOut(`<article><p style="clip-path:circle(0)">HIDDENTOKEN no circle</p><p>SEENTOKEN the visible sentence about the sluice is long enough to be the page.</p></article>`);
    assert.ok(result.text.includes("SEENTOKEN") && !result.text.includes("HIDDENTOKEN"), result.text);
  });

  test(CLIP_PATH_BUG, { skip }, async () => {
    const html = `<article><p id="poly" style="clip-path:polygon(0px 0px, 0px 0px, 0px 0px)">POLYTOKEN clipped to a point</p><p>SEENTOKEN the visible sentence about the sluice is long enough to be the page.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const hit = await pages.at(-1).evaluate(`
        (() => {
          const el = document.getElementById("poly");
          const rect = el.getBoundingClientRect();
          const stack = document.elementsFromPoint(rect.left + 16, rect.top + 8).map((node) => node.id || node.tagName);
          return stack;
        })()
      `);
      assert.ok(!hit.includes("poly"), JSON.stringify(hit));
      assert.ok(result.text.includes("SEENTOKEN"), result.text);
      assert.ok(!result.text.includes("POLYTOKEN"), result.text);
    }
  });

  test("a paragraph the page has not hidden is read", { skip }, async () => {
    const result = await laidOut(`<article><p>SEENTOKEN the visible sentence about the sluice is long enough to be the page.</p></article>`);
    assert.ok(result.text.includes("SEENTOKEN"), result.text);
  });

  test(HIDDEN_SHOWN_BUG, { skip }, async () => {
    const html = `<article><p id="shown" hidden style="display:block !important">SHOWTOKEN the line is on screen.</p><p>SEENTOKEN the other sentence about the sluice is long enough to be the page.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const box = await pages.at(-1).evaluate(`
        (() => {
          const el = document.getElementById("shown");
          const rect = el.getBoundingClientRect();
          return { hidden: el.hasAttribute("hidden"), display: getComputedStyle(el).display, width: Math.round(rect.width), height: Math.round(rect.height) };
        })()
      `);
      assert.equal(box.display, "block");
      assert.ok(box.hidden && box.width > 40 && box.height > 8, JSON.stringify(box));
      assert.ok(result.text.includes("SEENTOKEN"), result.text);
      assert.ok(result.text.includes("SHOWTOKEN"), result.text);
    }
  });

  test("an HTML caption beside an SVG is still read", { skip }, async () => {
    const result = await laidOut(`<article><svg width="200" height="40"><text x="4" y="24">SVGTOKEN</text></svg><p>SEENTOKEN the caption under the diagram is ordinary prose about the sluice.</p></article>`);
    assert.ok(result.text.includes("SEENTOKEN"), result.text);
  });

  test(SVG_TEXT_BUG, { skip }, async () => {
    const html = `<article><svg width="440" height="64"><text id="label" x="8" y="40" font-size="22">SVGTOKEN the label drawn on the diagram</text></svg><p>SEENTOKEN the caption under the diagram is ordinary prose about the sluice.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const box = await pages.at(-1).evaluate(`
        (() => {
          const rect = document.getElementById("label").getBoundingClientRect();
          return { width: Math.round(rect.width), height: Math.round(rect.height) };
        })()
      `);
      assert.ok(box.width > 40 && box.height > 8, JSON.stringify(box));
      assert.ok(result.text.includes("SEENTOKEN"), result.text);
      assert.ok(result.text.includes("SVGTOKEN"), result.text);
      const mapped = await pages.at(-1).evaluate(`(() => {
        const { extract } = globalThis.__readAloud;
        const doc = extract.extract("page");
        const at = (doc?.text || "").indexOf("SVGTOKEN");
        const range = at < 0 ? null : extract.rangeFor(doc, at, at + "SVGTOKEN".length);
        return { tag: range?.startContainer?.parentElement?.tagName || "", word: range?.toString() || "" };
      })()`);
      assert.equal(mapped.tag.toLowerCase(), "text");
      assert.match(mapped.word, /SVGTOKEN/);
    }
  });

  test("paragraphs in document order that are also in visual order stay that way", { skip }, async () => {
    const result = await laidOut(`<article><p id="a">UPPERTOKEN first.</p><p id="b">LOWERTOKEN second.</p></article>`);
    assert.ok(result.text.indexOf("UPPERTOKEN") < result.text.indexOf("LOWERTOKEN"), result.text);
  });

  test(ABSOLUTE_ORDER_BUG, { skip }, async () => {
    const html = `<article style="position:relative;height:200px"><p id="lower" style="position:absolute;top:120px">LOWERTOKEN painted lower.</p><p id="upper" style="position:absolute;top:12px">UPPERTOKEN painted higher.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const tops = await pages.at(-1).evaluate(`
        (() => {
          const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
          return { upper: top("upper"), lower: top("lower") };
        })()
      `);
      assert.ok(tops.upper < tops.lower, JSON.stringify(tops));
      assert.ok(result.text.indexOf("UPPERTOKEN") < result.text.indexOf("LOWERTOKEN"), result.text);
    }
  });

  test("a caption painted above its row is read before that row", { skip }, async () => {
    const result = await laidOut(`<article><table style="caption-side:top"><caption>CAPTIONTOKEN above</caption><tbody><tr><td>BODYTOKEN below</td></tr></tbody></table></article>`);
    assert.ok(result.text.indexOf("CAPTIONTOKEN") < result.text.indexOf("BODYTOKEN"), result.text);
  });

  test(CAPTION_UNDER_BUG, { skip }, async () => {
    const html = `<article><table style="caption-side:bottom"><caption id="cap">CAPTIONTOKEN under the rows.</caption><tbody><tr><td id="body">BODYTOKEN the row.</td></tr></tbody></table></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const tops = await pages.at(-1).evaluate(`
        (() => ({
          cap: Math.round(document.getElementById("cap").getBoundingClientRect().top),
          body: Math.round(document.getElementById("body").getBoundingClientRect().top),
        }))()
      `);
      assert.ok(tops.cap > tops.body, JSON.stringify(tops));
      assert.ok(result.text.indexOf("BODYTOKEN") < result.text.indexOf("CAPTIONTOKEN"), result.text);
    }
  });

  test("a float beside a sentence does not reorder the words of that sentence", { skip }, async () => {
    const result = await laidOut(
      `<article><p style="width:220px">See the <a href="#a">sluice</a> and the <a href="#b">wheel</a> before <span style="float:right">NOTETOKEN</span> the pond fills twice a day.</p></article>`,
    );
    assert.match(result.text, /sluice and the wheel/);
    assert.ok(result.text.indexOf("sluice") < result.text.indexOf("pond"), result.text);
    assert.ok(result.text.includes("NOTETOKEN"), result.text);
    assert.ok(
      result.sentences.some((sentence) => sentence.includes("sluice") && sentence.includes("pond")),
      result.sentences,
    );
  });

  test("an inline link stays in the sentence around it", { skip }, async () => {
    const result = await laidOut(`<article><p>See the <a href="https://example.com/sluice">sluice</a> before the pond fills.</p></article>`);
    assert.match(result.text, /See the sluice before the pond fills/);
  });

  test(BLOCK_LINKS_BUG, { skip }, async () => {
    const html = `<article><div><a id="line" href="#a" style="display:block">LINETOKEN draw the gudgeon and set it true</a><a id="next" href="#b" style="display:block">BREAKTOKEN clear the sluice before the pond fills</a></div></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const tops = await pages.at(-1).evaluate(`
        (() => ({
          line: Math.round(document.getElementById("line").getBoundingClientRect().top),
          next: Math.round(document.getElementById("next").getBoundingClientRect().top),
        }))()
      `);
      assert.ok(tops.next > tops.line + 8, JSON.stringify(tops));
      assert.match(result.text, /LINETOKEN draw the gudgeon and set it true\nBREAKTOKEN/);
    }
  });

  test("the story is read when nothing is covering it", { skip }, async () => {
    const result = await laidOut(`<main id="story"><p>${linked.repeat(6)}</p></main>`);
    assert.equal(result.root, "story");
    assert.ok(result.text.includes("STORYTOKEN"), result.text.slice(0, 80));
  });

  test(COVER_BUG, { skip }, async () => {
    const html = `<main id="story"><h1>Under the cover</h1><p>${linked.repeat(8)}</p></main><div id="cover" style="position:fixed;inset:0;background:#fff;z-index:50;padding:32px"><h1>The cover</h1><p>COVERTOKEN this cover is everything the window is showing about the sluice and the wheel.</p></div>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const hit = await pages.at(-1).evaluate(`
        (() => {
          const node = document.elementFromPoint(200, 120);
          return { id: node?.closest?.("#cover")?.id || node?.id || "", text: (node?.innerText || "").slice(0, 40) };
        })()
      `);
      assert.equal(hit.id, "cover", JSON.stringify(hit));
      assert.ok(result.text.includes("COVERTOKEN"), result.text.slice(0, 160));
      assert.ok(!result.text.includes("STORYTOKEN"), result.text.slice(0, 160));
    }
  });

  test("a rejected key without an echoed token still fails the request", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: "Incorrect API key provided." }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    try {
      await assert.rejects(() => synthesize({ apiKey: "mock-local-key", text: "Hello from the mill.", voiceId: "eve", language: "en" }), (error) => {
        assert.equal(error.status, 401);
        assert.match(error.message, /API key/);
        return true;
      });
    } finally {
      globalThis.fetch = original;
    }
  });

  test(KEY_ECHO_BUG, async () => {
    const token = "mock-local-key";
    const original = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: `Incorrect API key provided: ${token}` }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    try {
      for (let run = 0; run < 2; run += 1) {
        await assert.rejects(() => synthesize({ apiKey: token, text: "Hello from the mill.", voiceId: "eve", language: "en" }), (error) => {
          assert.equal(error.status, 401);
          assert.equal(error.message.includes(token), false, error.message.replaceAll(token, "[redacted]"));
          assert.equal(error.message.includes(token.slice(0, 8)), false, error.message);
          assert.match(error.message, /API key/);
          return true;
        });
      }
    } finally {
      globalThis.fetch = original;
    }
  });

  test("playing to the end of a clip asks for the next part", { skip }, async () => {
    const sentence = "The keeper walks the dam and checks every brake before the pond fills again. ";
    const page = await openReader();
    const observed = await page.evaluate(`
      (async () => {
        document.body.innerHTML = ${JSON.stringify(`<article id="story"><h1>Ledger</h1><p>${sentence.repeat(40)}</p></article>`)};
        globalThis.__chunkChars = 240;
        globalThis.__audioSeconds = 6;
        await globalThis.__send({ type: "start", scope: "page", from: "start" });
        const deadline = Date.now() + 4000;
        let snap = globalThis.__readAloud.reader.snapshot();
        while (Date.now() < deadline && !(snap.status === "playing" && globalThis.__audios.at(-1)?.currentTime > 0.05)) {
          await new Promise((resolve) => setTimeout(resolve, 40));
          snap = globalThis.__readAloud.reader.snapshot();
        }
        const audio = globalThis.__audios.at(-1);
        const samples = [];
        const timer = setInterval(() => {
          const now = globalThis.__readAloud.reader.snapshot();
          samples.push({ status: now.status, chunkIndex: now.chunkIndex, progress: now.progress });
        }, 15);
        audio.currentTime = Math.max(0, audio.duration - 0.05);
        await new Promise((resolve) => setTimeout(resolve, 900));
        clearInterval(timer);
        return { started: snap.status, samples, errors: globalThis.__errors.slice() };
      })()
    `);
    assert.equal(observed.errors.length, 0, observed.errors.join(" | "));
    assert.equal(observed.started, "playing");
    assert.ok(
      observed.samples.some((sample) => sample.chunkIndex > 0),
      JSON.stringify(observed.samples.slice(-6)),
    );
  });

  test(PROGRESS_JUMP_BUG, { skip }, async () => {
    const sentence = "The keeper walks the dam and checks every brake before the pond fills again. ";
    const html = `<article id="story"><h1>Ledger</h1><p>${sentence.repeat(40)}</p></article>`;
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      runs.push(
        await page.evaluate(`
          (async () => {
            document.body.innerHTML = ${JSON.stringify(html)};
            globalThis.__chunkChars = 240;
            globalThis.__audioSeconds = 8;
            globalThis.__voice = "eve";
            globalThis.__mode = "normal";
            await globalThis.__send({ type: "start", scope: "page", from: "start" });
            const deadline = Date.now() + 4000;
            let snap = globalThis.__readAloud.reader.snapshot();
            while (Date.now() < deadline && !(snap.status === "playing" && Number.isFinite(globalThis.__audios.at(-1)?.duration))) {
              await new Promise((resolve) => setTimeout(resolve, 40));
              snap = globalThis.__readAloud.reader.snapshot();
            }
            // The part already fetched was for Eve. Asking for Ara makes the
            // join miss that audio, so the next part is fetched while the
            // clock is still at the end of the clip that just finished.
            globalThis.__voice = "ara";
            globalThis.__mode = "delay";
            globalThis.__synthDelay = 700;
            await globalThis.__send({ type: "settingsChanged" });
            const audio = globalThis.__audios.at(-1);
            const samples = [];
            const timer = setInterval(() => {
              const now = globalThis.__readAloud.reader.snapshot();
              samples.push({
                status: now.status,
                progress: now.progress,
                chunkIndex: now.chunkIndex,
                chunkCount: now.chunkCount,
                paused: audio.paused,
                ended: audio.ended,
              });
            }, 20);
            audio.currentTime = Math.max(0, audio.duration - 0.05);
            await new Promise((resolve) => setTimeout(resolve, 500));
            clearInterval(timer);
            return { samples, errors: globalThis.__errors.slice(), duration: audio.duration };
          })()
        `),
      );
    }
    const verdicts = runs.map((observed) => {
      const boundary = observed.samples.find((sample) => sample.status === "loading" && sample.chunkIndex > 0);
      const start = boundary ? boundary.chunkIndex / boundary.chunkCount : 0;
      const width = boundary ? 1 / boundary.chunkCount : 1;
      return {
        errors: observed.errors,
        boundary,
        // The bar belongs at the start of the part being fetched. The clock of
        // the clip that just ended must not be counted as progress inside it.
        held: Boolean(boundary) && boundary.progress < start + width * 0.35,
      };
    });
    assert.ok(
      verdicts.length === 2 && verdicts.every((verdict) => verdict.errors.length === 0 && verdict.boundary && verdict.held),
      JSON.stringify(verdicts.map((verdict) => verdict.boundary)),
    );
  });

  test("a far paragraph accepts a click while audio is playing", { skip }, async () => {
    const html = `<article id="story">${Array.from({ length: 14 }, (_, index) => `<p id="p${index}">Paragraph ${index} names the sluice, the wheel, the brake, and the elm bucket cut before the spring tide.</p>`).join("")}</article>`;
    const page = await openReader();
    const observed = await page.evaluate(`
      (async () => {
        document.body.innerHTML = ${JSON.stringify(html)};
        globalThis.__clickToJump = true;
        globalThis.__chunkChars = 220;
        globalThis.__audioSeconds = 8;
        await globalThis.__send({ type: "start", scope: "page", from: "start" });
        const deadline = Date.now() + 4000;
        let snap = globalThis.__readAloud.reader.snapshot();
        while (Date.now() < deadline && snap.status !== "playing") {
          await new Promise((resolve) => setTimeout(resolve, 40));
          snap = globalThis.__readAloud.reader.snapshot();
        }
        const target = document.getElementById("p10");
        target.scrollIntoView({ block: "center" });
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const rect = target.getClientRects()[0];
        const point = { bubbles: true, cancelable: true, view: window, button: 0, detail: 1, clientX: rect.left + 16, clientY: rect.top + rect.height / 2 };
        target.dispatchEvent(new PointerEvent("pointerdown", { ...point, pointerType: "mouse" }));
        target.dispatchEvent(new MouseEvent("click", point));
        const samples = [];
        const until = Date.now() + 500;
        while (Date.now() < until) {
          samples.push(globalThis.__readAloud.reader.snapshot().status);
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        return { started: snap.status, samples, errors: globalThis.__errors.slice() };
      })()
    `);
    assert.equal(observed.errors.length, 0, observed.errors.join(" | "));
    assert.equal(observed.started, "playing");
    assert.ok(observed.samples.includes("loading"), observed.samples.join(","));
  });

  test(JUMP_AUDIO_BUG, { skip }, async () => {
    const html = `<article id="story">${Array.from({ length: 14 }, (_, index) => `<p id="p${index}">Paragraph ${index} names the sluice, the wheel, the brake, and the elm bucket cut before the spring tide.</p>`).join("")}</article>`;
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      runs.push(
        await page.evaluate(`
          (async () => {
            document.body.innerHTML = ${JSON.stringify(html)};
            globalThis.__clickToJump = true;
            globalThis.__chunkChars = 220;
            globalThis.__audioSeconds = 8;
            globalThis.__mode = "normal";
            await globalThis.__send({ type: "start", scope: "page", from: "start" });
            const deadline = Date.now() + 4000;
            let snap = globalThis.__readAloud.reader.snapshot();
            while (Date.now() < deadline && !(snap.status === "playing" && globalThis.__audios.at(-1)?.currentTime > 0.05)) {
              await new Promise((resolve) => setTimeout(resolve, 40));
              snap = globalThis.__readAloud.reader.snapshot();
            }
            globalThis.__mode = "delay";
            const audio = globalThis.__audios.at(-1);
            const wordOf = () => {
              const highlight = CSS.highlights?.get?.("read-aloud-word");
              let word = "";
              if (highlight) for (const range of highlight) word = range.toString();
              return word;
            };
            const before = { status: snap.status, time: audio.currentTime, paused: audio.paused, word: wordOf() };
            const target = document.getElementById("p10");
            target.scrollIntoView({ block: "center" });
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const rect = target.getClientRects()[0];
            const point = { bubbles: true, cancelable: true, view: window, button: 0, detail: 1, clientX: rect.left + 16, clientY: rect.top + rect.height / 2 };
            target.dispatchEvent(new PointerEvent("pointerdown", { ...point, pointerType: "mouse" }));
            target.dispatchEvent(new MouseEvent("click", point));
            const samples = [];
            const until = Date.now() + 650;
            while (Date.now() < until) {
              const now = globalThis.__readAloud.reader.snapshot();
              samples.push({ status: now.status, time: audio.currentTime, paused: audio.paused, word: wordOf() });
              await new Promise((resolve) => setTimeout(resolve, 40));
            }
            return { before, samples, errors: globalThis.__errors.slice() };
          })()
        `),
      );
    }
    const verdicts = runs.map((observed) => {
      const loading = observed.samples.filter((sample) => sample.status === "loading");
      const speaking = loading.filter((sample) => sample.paused === false && sample.time > observed.before.time + 0.05);
      return {
        errors: observed.errors,
        loading: loading.length,
        speaking: speaking.length,
        word: observed.before.word,
        stuck: speaking.length > 0 && speaking.every((sample) => sample.word === observed.before.word),
      };
    });
    assert.ok(
      verdicts.length === 2 &&
        verdicts.every((verdict) => verdict.errors.length === 0 && verdict.loading > 0 && verdict.speaking === 0),
      JSON.stringify(verdicts),
    );
  });

  test("a jump's late audio does not take the read back from another tab", { skip }, async () => {
    const html = `<article id="story">${Array.from({ length: 14 }, (_, index) => `<p id="p${index}">Paragraph ${index} names the sluice, the wheel, the brake, and the elm bucket cut before the spring tide.</p>`).join("")}</article>`;
    const page = await openReader();
    const observed = await page.evaluate(`
      (async () => {
        document.body.innerHTML = ${JSON.stringify(html)};
        globalThis.__clickToJump = true;
        globalThis.__chunkChars = 220;
        globalThis.__audioSeconds = 8;
        globalThis.__mode = "normal";
        await globalThis.__send({ type: "start", scope: "page", from: "start" });
        const deadline = Date.now() + 4000;
        let snap = globalThis.__readAloud.reader.snapshot();
        while (Date.now() < deadline && !(snap.status === "playing" && globalThis.__audios.at(-1)?.currentTime > 0.05)) {
          await new Promise((resolve) => setTimeout(resolve, 40));
          snap = globalThis.__readAloud.reader.snapshot();
        }
        globalThis.__mode = "delay";
        globalThis.__synthDelay = 400;
        const target = document.getElementById("p10");
        target.scrollIntoView({ block: "center" });
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const rect = target.getClientRects()[0];
        const point = { bubbles: true, cancelable: true, view: window, button: 0, detail: 1, clientX: rect.left + 16, clientY: rect.top + rect.height / 2 };
        target.dispatchEvent(new PointerEvent("pointerdown", { ...point, pointerType: "mouse" }));
        target.dispatchEvent(new MouseEvent("click", point));
        const loadingDeadline = Date.now() + 1000;
        let mid = globalThis.__readAloud.reader.snapshot();
        while (Date.now() < loadingDeadline && mid.status !== "loading") {
          await new Promise((resolve) => setTimeout(resolve, 20));
          mid = globalThis.__readAloud.reader.snapshot();
        }
        for (const listener of globalThis.__storageListeners || []) {
          listener({ readingClaim: { newValue: { id: "other-tab", at: Date.now() } } }, "local");
        }
        await new Promise((resolve) => setTimeout(resolve, 700));
        const audio = globalThis.__audios.at(-1);
        const after = globalThis.__readAloud.reader.snapshot();
        return {
          started: snap.status,
          mid: mid.status,
          after: { status: after.status, notice: after.notice },
          paused: audio ? audio.paused : null,
          errors: globalThis.__errors.slice(),
        };
      })()
    `);
    assert.equal(observed.errors.length, 0, observed.errors.join(" | "));
    assert.equal(observed.started, "playing");
    assert.equal(observed.mid, "loading");
    assert.equal(observed.after.status, "paused", JSON.stringify(observed));
    assert.match(observed.after.notice, /another tab/i, JSON.stringify(observed));
    assert.equal(observed.paused, true, JSON.stringify(observed));
  });

  test("a selection read speaks only the selected paragraph", { skip }, async () => {
    const page = await openReader();
    const spoken = await page.evaluate(`
      (async () => {
        document.body.innerHTML = '<article><p id="keep">KEEPTOKEN the selected sentence about the sluice should be the only thing spoken.</p><p id="other">OTHERTTOKEN the rest of the page must stay quiet.</p></article>';
        const texts = [];
        const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
        chrome.runtime.sendMessage = (message, ...rest) => {
          if (message?.type === "synthesize") texts.push(message.text);
          return orig(message, ...rest);
        };
        const range = document.createRange();
        range.selectNodeContents(document.getElementById("keep"));
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        await globalThis.__send({ type: "start", scope: "selection", from: "start" });
        await new Promise((resolve) => setTimeout(resolve, 400));
        return { text: texts.join("\\n"), errors: globalThis.__errors.slice(), status: globalThis.__readAloud.reader.snapshot().status };
      })()
    `);
    assert.equal(spoken.errors.length, 0, spoken.errors.join(" | "));
    assert.equal(spoken.status, "playing");
    assert.match(spoken.text, /KEEPTOKEN/);
    assert.doesNotMatch(spoken.text, /OTHERTTOKEN/);
  });

  test(SELECTION_REREAD_BUG, { skip }, async () => {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      runs.push(
        await page.evaluate(`
          (async () => {
            document.body.innerHTML = '<article><p id="keep">KEEPTOKEN the selected sentence about the sluice should be the only thing spoken.</p><p id="other">OTHERTTOKEN the rest of the page must stay quiet.</p></article>';
            const texts = [];
            const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
            chrome.runtime.sendMessage = (message, ...rest) => {
              if (message?.type === "synthesize") texts.push(message.text);
              return orig(message, ...rest);
            };
            const selectKeep = () => {
              const range = document.createRange();
              range.selectNodeContents(document.getElementById("keep"));
              const sel = getSelection();
              sel.removeAllRanges();
              sel.addRange(range);
            };
            selectKeep();
            await globalThis.__send({ type: "start", scope: "selection", from: "start" });
            await new Promise((resolve) => setTimeout(resolve, 350));
            const first = texts.join("\\n");
            texts.length = 0;
            await globalThis.__send({ type: "stop" });
            const cleared = getSelection().toString();
            await globalThis.__send({ type: "start", scope: "selection", from: "start" });
            await new Promise((resolve) => setTimeout(resolve, 400));
            // The same selection is already in the audio cache, so a second
            // read replays it and does not ask for it again. The words are
            // the selection extract still holds.
            const again = globalThis.__readAloud.extract.extract("selection");
            const second = texts.join("\\n") || (again && again.text) || "";
            const snap = globalThis.__readAloud.reader.snapshot();
            return { first, second, cleared, scope: snap.scope, status: snap.status, errors: globalThis.__errors.slice() };
          })()
        `),
      );
    }
    for (const run of runs) {
      assert.equal(run.errors.length, 0, run.errors.join(" | "));
      assert.equal(run.cleared, "");
      assert.match(run.first, /KEEPTOKEN/);
      assert.doesNotMatch(run.first, /OTHERTTOKEN/);
      assert.equal(run.status, "playing");
      assert.equal(run.scope, "selection", JSON.stringify(run));
      assert.match(run.second, /KEEPTOKEN/);
      assert.doesNotMatch(run.second, /OTHERTTOKEN/, JSON.stringify(run.second.slice(0, 180)));
    }
  });

  test("a notes page caption is readable on its own", { skip }, async () => {
    const page = await openReader();
    const spoken = await page.evaluate(`
      (async () => {
        const caption = "CAPTIONTOKEN The caption beside the field is the prose a whole-page read is allowed to speak. ".repeat(4);
        document.body.innerHTML = '<article><p id="cap">' + caption + '</p><textarea id="box">FIELDTOKEN the note inside the field.</textarea></article>';
        const texts = [];
        const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
        chrome.runtime.sendMessage = (message, ...rest) => {
          if (message?.type === "synthesize") texts.push(message.text);
          return orig(message, ...rest);
        };
        await globalThis.__send({ type: "start", scope: "page", from: "start" });
        await new Promise((resolve) => setTimeout(resolve, 400));
        return { text: texts.join("\\n"), errors: globalThis.__errors.slice() };
      })()
    `);
    assert.equal(spoken.errors.length, 0, spoken.errors.join(" | "));
    assert.match(spoken.text, /CAPTIONTOKEN/);
  });

  test(FIELD_SELECTION_BUG, { skip }, async () => {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      runs.push(
        await page.evaluate(`
          (async () => {
            const caption = "CAPTIONTOKEN The caption beside the field is the prose a whole-page read is allowed to speak. ".repeat(4);
            document.body.innerHTML = '<article><p id="cap">' + caption + '</p><textarea id="box">FIELDTOKEN the note inside the field is what the listener highlighted and asked to hear.</textarea></article>';
            const box = document.getElementById("box");
            box.focus();
            box.setSelectionRange(0, box.value.length);
            const selected = getSelection().toString();
            const extracted = globalThis.__readAloud.extract.extract("selection");
            const texts = [];
            const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
            chrome.runtime.sendMessage = (message, ...rest) => {
              if (message?.type === "synthesize") texts.push(message.text);
              return orig(message, ...rest);
            };
            await globalThis.__send({ type: "start", scope: "selection", from: "start" });
            await new Promise((resolve) => setTimeout(resolve, 450));
            const snap = globalThis.__readAloud.reader.snapshot();
            return {
              selected: selected.slice(0, 40),
              extracted: extracted ? extracted.text.slice(0, 40) : null,
              text: texts.join("\\n"),
              scope: snap.scope,
              status: snap.status,
              errors: globalThis.__errors.slice(),
            };
          })()
        `),
      );
    }
    for (const run of runs) {
      assert.equal(run.errors.length, 0, run.errors.join(" | "));
      assert.match(run.selected, /FIELDTOKEN/);
      assert.equal(run.status, "playing");
      assert.equal(run.scope, "selection", JSON.stringify(run));
      assert.match(run.text, /FIELDTOKEN/);
      assert.doesNotMatch(run.text, /CAPTIONTOKEN/, JSON.stringify(run.text.slice(0, 180)));
    }
  });

  test("setRate takes effect before a settings refresh returns", { skip }, async () => {
    const page = await openReader();
    const seen = await page.evaluate(`
      (async () => {
        globalThis.__audioSeconds = 4;
        await globalThis.__send({ type: "start", scope: "page", from: "start" });
        const deadline = Date.now() + 3000;
        let snap = globalThis.__readAloud.reader.snapshot();
        while (Date.now() < deadline && !(snap.status === "playing" && globalThis.__audios.at(-1)?.currentTime > 0.05)) {
          await new Promise((resolve) => setTimeout(resolve, 40));
          snap = globalThis.__readAloud.reader.snapshot();
        }
        const sped = await globalThis.__send({ type: "setRate", rate: 2 });
        return { status: snap.status, rate: sped.rate, playback: globalThis.__readAloud.reader.playback(), errors: globalThis.__errors.slice() };
      })()
    `);
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.equal(seen.status, "playing");
    assert.equal(seen.rate, 2);
    assert.equal(seen.playback.rate, 2);
  });

  test(STALE_SPEED_BUG, { skip }, async () => {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      runs.push(
        await page.evaluate(`
          (async () => {
            globalThis.__audioSeconds = 5;
            await globalThis.__send({ type: "start", scope: "page", from: "start" });
            const deadline = Date.now() + 3000;
            let snap = globalThis.__readAloud.reader.snapshot();
            while (Date.now() < deadline && !(snap.status === "playing" && globalThis.__audios.at(-1)?.currentTime > 0.05)) {
              await new Promise((resolve) => setTimeout(resolve, 40));
              snap = globalThis.__readAloud.reader.snapshot();
            }
            const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
            chrome.runtime.sendMessage = (message, ...rest) => {
              const pending = orig(message, ...rest);
              if (message?.type !== "getPublicSettings") return pending;
              return Promise.resolve(pending).then((response) => new Promise((resolve) => {
                const frozen = JSON.parse(JSON.stringify(response));
                setTimeout(() => resolve(frozen), 350);
              }));
            };
            const pending = globalThis.__send({ type: "settingsChanged" });
            const sped = await globalThis.__send({ type: "setRate", rate: 2 });
            const mid = globalThis.__readAloud.reader.snapshot();
            await pending;
            const after = globalThis.__readAloud.reader.snapshot();
            return {
              started: snap.status,
              setRate: sped.rate,
              mid: mid.rate,
              after: after.rate,
              playback: globalThis.__readAloud.reader.playback()?.rate ?? null,
              errors: globalThis.__errors.slice(),
            };
          })()
        `),
      );
    }
    for (const run of runs) {
      assert.equal(run.errors.length, 0, run.errors.join(" | "));
      assert.equal(run.started, "playing");
      assert.equal(run.mid, 2, JSON.stringify(run));
      assert.equal(run.after, 2, JSON.stringify(run));
      assert.equal(run.playback, 2, JSON.stringify(run));
    }
  });

  test("a plain sentence is still extracted from the article", { skip }, async () => {
    const result = await laidOut(
      `<article><p>SEENTOKEN the sluice is open and the wheel turns twice a day.</p></article>`,
    );
    assert.match(result.text, /SEENTOKEN the sluice/);
  });

  const FLOAT_ORDER_BUG = "Floated columns are read in source order, not the order on the page";
  test(FLOAT_ORDER_BUG, { skip }, async () => {
    const html = `<article style="width:640px"><p id="right" style="float:right;width:280px;margin:0">RIGHTTOKEN the right column was written first in the source.</p><p id="left" style="float:left;width:280px;margin:0">LEFTTOKEN the left column was written second and sits on the left.</p><div style="clear:both"></div></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const boxes = await pages.at(-1).evaluate(`
        (() => {
          const box = (id) => {
            const rect = document.getElementById(id).getBoundingClientRect();
            return { top: Math.round(rect.top), left: Math.round(rect.left) };
          };
          return { left: box("left"), right: box("right") };
        })()
      `);
      assert.ok(boxes.left.left < boxes.right.left, JSON.stringify(boxes));
      assert.ok(Math.abs(boxes.left.top - boxes.right.top) < 8, JSON.stringify(boxes));
      assert.ok(result.text.indexOf("LEFTTOKEN") < result.text.indexOf("RIGHTTOKEN"), result.text);
    }
  });

  const SHIFTED_ORDER_BUG = "Blocks shifted on the page are read in source order";
  test(SHIFTED_ORDER_BUG, { skip }, async () => {
    const html = `<article><div style="position:relative;height:150px"><p id="rel-low" style="position:relative;top:80px;margin:0">RELLOW written first drawn lower on the page.</p><p id="rel-high" style="position:relative;top:-72px;margin:0">RELHIGH written second drawn higher on the page.</p></div><div style="position:relative;height:150px;margin-top:24px"><p id="xf-low" style="transform:translateY(72px);margin:0">XFLOW written first drawn lower on the page.</p><p id="xf-high" style="transform:translateY(-72px);margin:0">XFHIGH written second drawn higher on the page.</p></div></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const boxes = await pages.at(-1).evaluate(`
        (() => {
          const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
          return { relLow: top("rel-low"), relHigh: top("rel-high"), xfLow: top("xf-low"), xfHigh: top("xf-high") };
        })()
      `);
      assert.ok(boxes.relHigh < boxes.relLow, JSON.stringify(boxes));
      assert.ok(boxes.xfHigh < boxes.xfLow, JSON.stringify(boxes));
      assert.ok(result.text.indexOf("RELHIGH") < result.text.indexOf("RELLOW"), result.text);
      assert.ok(result.text.indexOf("XFHIGH") < result.text.indexOf("XFLOW"), result.text);
    }
  });

  const BLOCK_LINES_BUG = "Two block lines are spoken as one word";
  test(BLOCK_LINES_BUG, { skip }, async () => {
    const html = `<article><p><span id="alpha" style="display:block">ALPHA the sluice was shut before dawn and the brake held.</span><span id="beta" style="display:block">BETA the brake was checked at noon and the peg was tight.</span></p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const lines = await pages.at(-1).evaluate(`
        (() => {
          const top = (id) => Math.round(document.getElementById(id).getBoundingClientRect().top);
          return { alpha: top("alpha"), beta: top("beta") };
        })()
      `);
      assert.ok(lines.beta > lines.alpha + 8, JSON.stringify(lines));
      assert.equal(result.text.includes("held.BETA"), false, result.text);
      assert.ok(result.sentences.some((sentence) => sentence.startsWith("BETA")), result.sentences);
    }
  });

  const ZERO_SIZE_BUG = "Text set to no size is still read aloud";
  test(ZERO_SIZE_BUG, { skip }, async () => {
    const html = `<article><p id="gone" style="font-size:0">ZEROSIZE the sluice was shut before the pond filled.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const glyph = await pages.at(-1).evaluate(`
        (() => {
          const el = document.getElementById("gone");
          const range = document.createRange();
          range.selectNodeContents(el);
          const box = range.getClientRects()[0];
          return { fontSize: getComputedStyle(el).fontSize, width: box ? box.width : -1, height: box ? box.height : -1 };
        })()
      `);
      assert.equal(glyph.fontSize, "0px");
      assert.equal(glyph.width, 0);
      assert.equal(glyph.height, 0);
      assert.match(result.text, /SEENTOKEN/);
      assert.equal(result.text.includes("ZEROSIZE"), false, result.text);
    }
  });

  const SCALE_PROP_BUG = "Text flattened with the scale property is still read aloud";
  test(SCALE_PROP_BUG, { skip }, async () => {
    const html = `<article><p id="flat" style="scale:0 1;transform-origin:left center">SCALEX the sluice was shut before the pond filled.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const box = await pages.at(-1).evaluate(`
        (() => {
          const el = document.getElementById("flat");
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          return { scale: style.scale, transform: style.transform, width: Math.round(rect.width), height: Math.round(rect.height) };
        })()
      `);
      assert.equal(box.scale, "0 1");
      assert.equal(box.transform, "none");
      assert.equal(box.width, 0);
      assert.ok(box.height > 8, JSON.stringify(box));
      assert.match(result.text, /SEENTOKEN/);
      assert.equal(result.text.includes("SCALEX"), false, result.text);
    }
  });

  const FILTER_FADE_BUG = "A filter that fades the text out is still read aloud";
  test(FILTER_FADE_BUG, { skip }, async () => {
    const html = `<article><p id="self" style="filter:opacity(0)">FILTERHIDDEN the sluice was shut before the pond filled.</p><div id="wrap" style="filter:opacity(0)"><p>PARENTFILTER the parent filter hides this line about the wheel.</p></div><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const filters = await pages.at(-1).evaluate(`
        (() => ({
          self: getComputedStyle(document.getElementById("self")).filter,
          parent: getComputedStyle(document.getElementById("wrap")).filter,
        }))()
      `);
      assert.equal(filters.self, "opacity(0)");
      assert.equal(filters.parent, "opacity(0)");
      assert.match(result.text, /SEENTOKEN/);
      assert.equal(result.text.includes("FILTERHIDDEN"), false, result.text);
      assert.equal(result.text.includes("PARENTFILTER"), false, result.text);
    }
  });

  const ELLIPSE_CLIP_BUG = "An ellipse clip that leaves no ink is still read aloud";
  test(ELLIPSE_CLIP_BUG, { skip }, async () => {
    const html = `<article><p id="clip" style="clip-path:ellipse(0px 0px)">ELLIPSEZERO the sluice was shut before the pond filled.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const clip = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("clip")).clipPath`);
      assert.equal(clip, "ellipse(0px 0px)");
      assert.match(result.text, /SEENTOKEN/);
      assert.equal(result.text.includes("ELLIPSEZERO"), false, result.text);
    }
  });

  const MODERN_COLOR_BUG = "A transparent modern color is still read aloud";
  test(MODERN_COLOR_BUG, { skip }, async () => {
    const html = `<article><p id="ok" style="color:oklch(0 0 0 / 0)">OKLCHCLEAR the sluice was shut before the pond filled.</p><p id="mix" style="color:color-mix(in srgb, black 0%, transparent)">COLORMIX the brake was checked before the tide.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const colors = await pages.at(-1).evaluate(`
        (() => ({
          ok: getComputedStyle(document.getElementById("ok")).color,
          mix: getComputedStyle(document.getElementById("mix")).color,
        }))()
      `);
      assert.match(colors.ok, /\/ 0/);
      assert.match(colors.mix, /\/ 0/);
      assert.match(result.text, /SEENTOKEN/);
      assert.equal(result.text.includes("OKLCHCLEAR"), false, result.text);
      assert.equal(result.text.includes("COLORMIX"), false, result.text);
    }
  });

  const CLEAR_FILL_BUG = "Text with a transparent fill is still read aloud";
  test(CLEAR_FILL_BUG, { skip }, async () => {
    const html = `<article><p id="fill" style="color:#111;-webkit-text-fill-color:transparent">INVISIBLEFILL the sluice was shut before the pond filled.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const ink = await pages.at(-1).evaluate(`
        (() => {
          const style = getComputedStyle(document.getElementById("fill"));
          return { color: style.color, fill: style.webkitTextFillColor };
        })()
      `);
      assert.equal(ink.color, "rgb(17, 17, 17)");
      assert.equal(ink.fill, "rgba(0, 0, 0, 0)");
      assert.match(result.text, /SEENTOKEN/);
      assert.equal(result.text.includes("INVISIBLEFILL"), false, result.text);
    }
  });

  const MASKED_TEXT_BUG = "Text hidden by a mask is still read aloud";
  test(MASKED_TEXT_BUG, { skip }, async () => {
    const html = `<article><p id="mask" style="mask-image:linear-gradient(transparent,transparent);-webkit-mask-image:linear-gradient(transparent,transparent)">MASKED the sluice was shut before the pond filled.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const mask = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("mask")).webkitMaskImage`);
      assert.match(mask, /rgba\(0, 0, 0, 0\)/);
      assert.doesNotMatch(mask, /rgba\(0, 0, 0, 1\)/);
      assert.match(result.text, /SEENTOKEN/);
      assert.equal(result.text.includes("MASKED"), false, result.text);
    }
  });

  const SEARCH_ELEMENT_BUG = "A search box inside the story is read aloud";
  test(SEARCH_ELEMENT_BUG, { skip }, async () => {
    const html = `<article><search><p>SEARCHHINT look through the sluice records before the spring tide fills the pond.</p></search><div role="search"><p>ROLEHINT this landmark stays out of the read beside the story.</p></div><p>STORYTOKEN the mill pond fills through the sluice and the keeper writes the hour.</p><p>The wheel turns twice a day and every joint is pegged with elm.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      assert.match(result.text, /STORYTOKEN/);
      assert.equal(result.text.includes("ROLEHINT"), false, result.text);
      assert.equal(result.text.includes("SEARCHHINT"), false, result.text);
    }
  });

  const LINKED_EXPONENT_BUG = "A linked exponent is dropped from the sentence";
  test(LINKED_EXPONENT_BUG, { skip }, async () => {
    const html = `<article><p>The mass is mc<sup id="exp"><a href="https://example.com/mass">2</a></sup> and the keeper still writes the ledger before the tide turns the wheel.</p><p>The second paragraph keeps the wheel wet through the season.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const link = await pages.at(-1).evaluate(`document.querySelector("#exp a").textContent`);
      assert.equal(link, "2");
      assert.match(result.text, /mc2/);
    }
  });

  const BUTTON_LABEL_BUG = "A button label in the sentence is never spoken";
  test(BUTTON_LABEL_BUG, { skip }, async () => {
    const html = `<article><nav><button type="button">NAVBUTTON</button></nav><div role="toolbar"><button type="button">TOOLBUTTON</button></div><p><button type="button">ONLYBUTTON do not speak this control</button></p><p>Press <button type="button" id="go">BUTTONLABEL</button> when the pond fills through the sluice and the keeper is ready.</p><p>The keeper wrote <input id="note" value="INPUTVALUE elm"> in the margin.</p><p>The second paragraph keeps the wheel wet through the season and the elm peg.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const box = await pages.at(-1).evaluate(`
        (() => {
          const rect = document.getElementById("go").getBoundingClientRect();
          return { width: Math.round(rect.width), height: Math.round(rect.height) };
        })()
      `);
      assert.ok(box.width > 40 && box.height > 10, JSON.stringify(box));
      assert.match(result.text, /Press BUTTONLABEL when/);
      assert.equal(result.text.includes("NAVBUTTON"), false, result.text);
      assert.equal(result.text.includes("TOOLBUTTON"), false, result.text);
      assert.equal(result.text.includes("ONLYBUTTON"), false, result.text);
      assert.equal(result.text.includes("INPUTVALUE"), false, result.text);
    }
  });

  const FIELD_VALUE_BUG = "A field's visible value is left out of the sentence";
  test(FIELD_VALUE_BUG, { skip }, async () => {
    const html = `<article><p>The keeper wrote <input id="note" value="INPUTVALUE elm"> in the ledger before the tide turned and the wheel started.</p><p>The second paragraph keeps the wheel wet through the season.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const value = await pages.at(-1).evaluate(`document.getElementById("note").value`);
      assert.equal(value, "INPUTVALUE elm");
      assert.equal(result.text.includes("INPUTVALUE"), false, result.text);
      assert.match(result.text, /The keeper wrote/);
      assert.match(result.text, /in the ledger/);
      assert.match(result.text, /second paragraph/);
    }
  });

  const PRE_SPACES_BUG = "Repeated spaces in preformatted text are spoken as one";
  test(PRE_SPACES_BUG, { skip }, async () => {
    const html = `<article><p id="poem" style="white-space:pre-wrap">GAPSTART then  two spaces then GAPEND.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const whiteSpace = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("poem")).whiteSpace`);
      assert.equal(whiteSpace, "pre-wrap");
      assert.match(result.text, /then {2}two/);
    }
  });

  test("pre-line keeps the break and still collapses repeated spaces", { skip }, async () => {
    const html = `<article><p id="poem" style="white-space:pre-line">GAPSTART then  two spaces then\nLINETWO the brake was checked.</p></article>`;
    const result = await laidOut(html);
    const whiteSpace = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("poem")).whiteSpace`);
    assert.equal(whiteSpace, "pre-line");
    assert.match(result.text, /then two spaces then\nLINETWO/);
    assert.equal(result.text.includes("then  two"), false, result.text);
  });

  test("a sentence in ordinary ink is still read from a plain article", { skip }, async () => {
    const result = await laidOut(`<article><p>SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel.</p></article>`);
    assert.match(result.text, /SEENTOKEN/);
  });

  const VISIBLE_INSIDE_HIDDEN_BUG = "A visible line inside a hidden box is never read";
  test(VISIBLE_INSIDE_HIDDEN_BUG, { skip }, async () => {
    const html = `<article><div id="box" style="visibility:hidden"><p id="shown" style="visibility:visible">SHOWTOKEN this line is painted on the page inside a hidden box and must be read.</p><p id="held">HELDTOKEN this line inherits hidden and must stay silent while the shown line is read.</p></div><p>SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel.</p></article>`;
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const facts = await pages.at(-1).evaluate(`(() => {
        const shown = document.getElementById("shown");
        const box = document.getElementById("box");
        const rect = shown.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + 12, rect.top + rect.height / 2);
        return {
          child: getComputedStyle(shown).visibility,
          parent: getComputedStyle(box).visibility,
          width: Math.round(rect.width),
          hit: hit === shown || shown.contains(hit),
        };
      })()`);
      runs.push({ facts, text: result.text });
    }
    for (const run of runs) {
      assert.equal(run.facts.child, "visible");
      assert.equal(run.facts.parent, "hidden");
      assert.equal(run.facts.hit, true);
      assert.ok(run.facts.width > 40);
      assert.match(run.text, /SHOWTOKEN/);
      assert.match(run.text, /SEENTOKEN/);
      assert.equal(run.text.includes("HELDTOKEN"), false, run.text);
    }
  });

  const WHITE_ON_WHITE_BUG = "White text on a white page is read aloud";
  test(WHITE_ON_WHITE_BUG, { skip }, async () => {
    const html = `<article><p id="blank" style="color:#ffffff;background:#ffffff">WHITETOKEN this sentence is white on white and is not on the page.</p><p id="ink" style="color:#ffffff;background:#14202b">DARKTOKEN white letters on a dark panel are on the page and must be read.</p><p>SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel.</p></article>`;
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const colors = await pages.at(-1).evaluate(`(() => {
        const blank = getComputedStyle(document.getElementById("blank"));
        const rect = document.getElementById("blank").getBoundingClientRect();
        return { color: blank.color, background: blank.backgroundColor, width: Math.round(rect.width), height: Math.round(rect.height) };
      })()`);
      runs.push({ colors, text: result.text });
    }
    for (const run of runs) {
      assert.equal(run.colors.color, run.colors.background);
      assert.ok(run.colors.width > 40 && run.colors.height > 8, JSON.stringify(run.colors));
      assert.match(run.text, /DARKTOKEN/);
      assert.match(run.text, /SEENTOKEN/);
      assert.equal(run.text.includes("WHITETOKEN"), false, run.text);
    }
  });

  test("outlined, shadowed, and gradient text still counts as ink", { skip }, async () => {
    const html = `<article>
      <p id="stroke" style="color:#ffffff;background:#ffffff;-webkit-text-stroke:2px #111">STROKETOKEN white letters outlined in ink are on the page.</p>
      <p id="shadow" style="color:#ffffff;background:#ffffff;text-shadow:0 0 2px #111">SHADOWINK white letters with a shadow are on the page.</p>
      <p id="gradient" style="background-image:linear-gradient(#111,#333);-webkit-background-clip:text;background-clip:text;color:transparent">GRADIENTINK gradient letters are on the page.</p>
      <p id="photo" style="color:#ffffff;background-color:#ffffff;background-image:linear-gradient(#14202b,#111)">PHOTOTOKEN white letters on a gradient stay on the page.</p>
      <p>SEENTOKEN the keeper writes the visible ledger line.</p>
    </article>`;
    const result = await laidOut(html);
    assert.match(result.text, /STROKETOKEN/);
    assert.match(result.text, /SHADOWINK/);
    assert.match(result.text, /GRADIENTINK/);
    assert.match(result.text, /PHOTOTOKEN/);
    assert.match(result.text, /SEENTOKEN/);
  });

  const GENERATED_LABEL_BUG = "A label drawn before the sentence is never spoken";
  test(GENERATED_LABEL_BUG, { skip }, async () => {
    const html = `<style>.note::before { content: "BEFORETOKEN "; font-weight: 700; }</style><article><p id="note" class="note">the sluice was shut before the pond filled and the keeper wrote the hour.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const label = await pages.at(-1).evaluate(`(() => {
        const note = document.getElementById("note");
        return { content: getComputedStyle(note, "::before").content, width: Math.round(note.getBoundingClientRect().width) };
      })()`);
      runs.push({ label, text: result.text });
    }
    for (const run of runs) {
      assert.match(run.label.content, /BEFORETOKEN/);
      assert.ok(run.label.width > 40);
      assert.match(run.text, /BEFORETOKEN/);
      assert.match(run.text, /BEFORETOKEN the sluice/);
      assert.match(run.text, /sluice/);
    }
  });

  test("a generated label highlights on the adjacent word", { skip }, async () => {
    const html = `<style>.note::before { content: "BEFORETOKEN "; font-weight: 700; }</style><article><p id="note" class="note">the sluice was shut before the pond filled and the keeper wrote the hour.</p></article>`;
    await laidOut(html);
    const mapped = await pages.at(-1).evaluate(`
      (() => {
        const { extract } = globalThis.__readAloud;
        const doc = extract.extract("page");
        const at = doc.text.indexOf("BEFORETOKEN");
        const range = at < 0 ? null : extract.rangeFor(doc, at, at + "BEFORETOKEN".length);
        return {
          at,
          nodeType: range ? range.startContainer.nodeType : 0,
          text: range ? range.toString() : "",
        };
      })()
    `);
    assert.ok(mapped.at >= 0, "BEFORETOKEN was not spoken");
    assert.equal(mapped.nodeType, 3);
    assert.equal(mapped.text, "t");
  });

  test("generated citation marks and decorative glyphs stay unspoken", { skip }, async () => {
    const html = `<style>
      .cite::before { content: "[1]"; }
      .star::before { content: "★ "; }
      .tail::after { content: " AFTERTOKEN"; }
    </style><article>
      <p>The pond<span class="cite"></span>lasts through the season and the keeper writes the hour in the ledger.</p>
      <p class="star">STARITEM the wheel turns and the elm peg holds through the winter.</p>
      <p class="tail">TAILITEM the brake was checked before the tide turned.</p>
      <ul><li>BULLETITEM the gate held and the wheel kept turning.</li></ul>
      <ol style="list-style:none"><li>NONUMBER the sluice was shut and the elm peg driven home.</li></ol>
      <p>SEENTOKEN the keeper writes the visible ledger line.</p>
    </article>`;
    const result = await laidOut(html);
    assert.match(result.text, /pond lasts/);
    assert.equal(result.text.includes("[1]"), false, result.text);
    assert.equal(result.text.includes("★"), false, result.text);
    assert.match(result.text, /STARITEM/);
    assert.match(result.text, /TAILITEM/);
    assert.match(result.text, /AFTERTOKEN/);
    assert.match(result.text, /BULLETITEM/);
    assert.equal(/\b1[.\s][^\n]*BULLETITEM/.test(result.text), false, result.text);
    assert.match(result.text, /NONUMBER/);
    assert.equal(/\b1[.\s][^\n]*NONUMBER/.test(result.text), false, result.text);
  });

  const LIST_NUMBER_BUG = "A numbered step is spoken without its number";
  test(LIST_NUMBER_BUG, { skip }, async () => {
    const html = `<article><ol><li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li><li id="two">NEXTOKEN the brake was checked and the elm peg driven home.</li></ol><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(html);
      const marker = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("one").parentElement).listStyleType`);
      runs.push({ marker, text: result.text });
    }
    for (const run of runs) {
      assert.equal(run.marker, "decimal");
      assert.match(run.text, /ITEMTOKEN/);
      assert.match(run.text, /(?:^|\s)1[\s.][^\n]*ITEMTOKEN/);
      assert.match(run.text, /(?:^|\s)2[\s.][^\n]*NEXTOKEN/);
    }
  });

  test("finite timestamps still walk from the first word to the last", () => {
    const text = "One two three four five";
    const chars = [...text];
    const timeline = buildChunkTimeline({
      text,
      graphChars: chars,
      graphTimes: chars.map((_, index) => [index * 0.05, (index + 1) * 0.05]),
      duration: chars.length * 0.05,
    });
    assert.equal(timeline.words.length, 5);
    assert.ok(timeline.words[4].t0 > timeline.words[0].t0);
  });

  const NAN_TIMESTAMPS_BUG = "Timestamps that are NaN stick the highlight on the last word of the chunk";
  test(NAN_TIMESTAMPS_BUG, () => {
    const text = "One two three four five";
    const chars = [...text];
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      runs.push(buildChunkTimeline({
        text,
        graphChars: chars,
        graphTimes: chars.map(() => [Number.NaN, Number.NaN]),
        duration: 5,
      }));
    }
    for (const timeline of runs) {
      assert.equal(timeline.words.length, 5);
      assert.ok(
        timeline.words[4].t0 > timeline.words[0].t0 + 0.5,
        timeline.words.map((word) => word.t0).join(","),
      );
    }
  });

  const REVERSED_TIMESTAMPS_BUG = "Timestamps that run backwards leave the spoken words unhighlighted";
  test(REVERSED_TIMESTAMPS_BUG, () => {
    const text = "One two three four five";
    const chars = [...text];
    const duration = chars.length * 0.05;
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      runs.push(buildChunkTimeline({
        text,
        graphChars: chars,
        graphTimes: chars.map((_, index) => [
          Number((duration - (index + 1) * 0.05).toFixed(4)),
          Number((duration - index * 0.05).toFixed(4)),
        ]),
        duration,
      }));
    }
    for (const timeline of runs) {
      assert.equal(timeline.words.length, 5);
      assert.ok(timeline.words[0].t0 < 0.2, timeline.words.map((word) => word.t0).join(","));
      assert.ok(
        timeline.words[0].t0 < timeline.words[4].t0,
        timeline.words.map((word) => word.t0).join(","),
      );
    }
  });

  test("stopping a read that never started stays idle", { skip }, async () => {
    const page = await openReader();
    const seen = await page.evaluate(`
      (async () => {
        const state = await globalThis.__send({ type: "stop" });
        return { status: state.status, errors: globalThis.__errors.slice() };
      })()
    `);
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.equal(seen.status, "idle");
  });

  const TOAST_BUG = "Stop leaves the error message on the page";
  test(TOAST_BUG, { skip }, async () => {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      runs.push(
        await page.evaluate(`
          (async () => {
            globalThis.__failAfter = 0;
            await globalThis.__send({ type: "start", scope: "page", from: "start" });
            const deadline = Date.now() + 3000;
            let failed = globalThis.__readAloud.reader.snapshot();
            while (Date.now() < deadline && failed.status !== "error") {
              await new Promise((resolve) => setTimeout(resolve, 40));
              failed = globalThis.__readAloud.reader.snapshot();
            }
            const before = document.querySelector(".read-aloud-toast")?.textContent || "";
            const stopped = await globalThis.__send({ type: "stop" });
            return {
              failed: failed.status,
              before,
              status: stopped.status,
              toast: document.querySelector(".read-aloud-toast")?.textContent || "",
              errors: globalThis.__errors.slice(),
            };
          })()
        `),
      );
    }
    for (const run of runs) {
      assert.equal(run.errors.length, 0, run.errors.join(" | "));
      assert.equal(run.failed, "error", JSON.stringify(run));
      assert.match(run.before, /failed/);
      assert.equal(run.status, "idle");
      assert.equal(run.toast, "", run.toast);
    }
  });

  const LATER_SENTENCE =
    "<p>The wheel turns and the brake holds while the tide comes in through the gate beside the dam.</p>";
  const LONG_READ = `<article>
    <p id="early">EARLYTOKEN the sluice was shut before the pond filled and the keeper wrote the hour in the ledger.</p>
    ${LATER_SENTENCE.repeat(12)}
    <p id="late">LATETOKEN the evening note names the elm bucket and the spring tide.</p>
  </article>`;

  test("a normal clip is still on the opening sentence a moment after it starts", { skip }, async () => {
    const page = await openReader();
    const seen = await page.evaluate(`
      (async () => {
        document.body.innerHTML = ${JSON.stringify(LONG_READ)};
        globalThis.__audioSeconds = 4;
        await globalThis.__send({ type: "start", scope: "page", from: "start" });
        await new Promise((resolve) => setTimeout(resolve, 350));
        const highlight = CSS.highlights?.get?.("read-aloud-word");
        let word = "";
        if (highlight) for (const range of highlight) { word = range.toString(); break; }
        const snap = globalThis.__readAloud.reader.snapshot();
        return { status: snap.status, word, chunkIndex: snap.chunkIndex, errors: globalThis.__errors.slice() };
      })()
    `);
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.equal(seen.status, "playing");
    assert.equal(seen.chunkIndex, 0, JSON.stringify(seen));
    assert.doesNotMatch(seen.word, /LATETOKEN/);
  });

  const SHORT_AUDIO_BUG = "Audio shorter than its timestamps skips the unread words of that part";
  test(SHORT_AUDIO_BUG, { skip }, async () => {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      runs.push(
        await page.evaluate(`
          (async () => {
            document.body.innerHTML = ${JSON.stringify(LONG_READ)};
            globalThis.__audioSeconds = 0.12;
            await globalThis.__send({ type: "start", scope: "page", from: "start" });
            const seen = [];
            const deadline = Date.now() + 1600;
            while (Date.now() < deadline) {
              const highlight = CSS.highlights?.get?.("read-aloud-word");
              let word = "";
              if (highlight) for (const range of highlight) { word = range.toString(); break; }
              if (word && seen.at(-1) !== word) seen.push(word);
              await new Promise((resolve) => setTimeout(resolve, 40));
            }
            const snap = globalThis.__readAloud.reader.snapshot();
            return { status: snap.status, chunkIndex: snap.chunkIndex, seen, errors: globalThis.__errors.slice() };
          })()
        `),
      );
    }
    for (const run of runs) {
      assert.equal(run.errors.length, 0, run.errors.join(" | "));
      assert.equal(run.status, "playing", JSON.stringify(run));
      assert.equal(run.chunkIndex, 0, JSON.stringify(run));
      assert.equal(run.seen.some((word) => /LATETOKEN|evening|elm/.test(word)), false, run.seen.join(" | "));
    }
  });

  const POPUP_OTHER_TAB_BUG = "The popup follows another tab and offers Resume while this one is playing";
  test("the popup shows Checking before any reader message", { skip }, async () => {
    const page = await openPopup();
    const seen = await page.evaluate(`document.getElementById("status")?.textContent || ""`);
    assert.match(seen, /Checking|Ready|Playing|Paused|Loading|Error/);
  });

  test(POPUP_OTHER_TAB_BUG, { skip }, async () => {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openPopup();
      runs.push(
        await page.evaluate(`
          (async () => {
            const deadline = Date.now() + 3000;
            while (!globalThis.__popupListener && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
            const before = document.getElementById("page-title")?.textContent || "";
            globalThis.__popupListener?.({
              type: "tabStateChanged",
              tabId: 1,
              state: { status: "paused", title: "How tide mills worked", progress: 0.04, chunkIndex: 0, chunkCount: 3 },
            });
            return {
              listening: typeof globalThis.__popupListener === "function",
              before,
              active: globalThis.__popupTabId,
              state: document.getElementById("status")?.dataset.state || "",
              title: document.getElementById("page-title")?.textContent || "",
              label: document.getElementById("toggle-label")?.textContent || "",
            };
          })()
        `),
      );
    }
    for (const run of runs) {
      assert.equal(run.listening, true, JSON.stringify(run));
      assert.equal(run.active, 2, JSON.stringify(run));
      assert.equal(run.title, run.before, JSON.stringify(run));
      assert.notEqual(run.state, "paused", JSON.stringify(run));
      assert.doesNotMatch(run.label, /Resume/);
    }
  });

  const POPUP_SPEED_BUG = "The open popup keeps the old speed after Settings changes it";
  test("the popup speed label starts at the markup default", { skip }, async () => {
    const page = await openPopup();
    const label = await page.evaluate(`document.getElementById("rate-value")?.textContent || ""`);
    assert.match(label, /1/);
  });

  test(POPUP_SPEED_BUG, { skip }, async () => {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openPopup();
      runs.push(
        await page.evaluate(`
          (async () => {
            const deadline = Date.now() + 3000;
            while (!globalThis.__popupListener && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
            globalThis.__popupListener?.({
              type: "tabStateChanged",
              tabId: 2,
              state: { status: "playing", title: "How tide mills worked", rate: 2, progress: 0.2, chunkIndex: 0, chunkCount: 2 },
            });
            return {
              listening: typeof globalThis.__popupListener === "function",
              state: document.getElementById("status")?.dataset.state || "",
              rate: document.getElementById("rate-value")?.textContent || "",
            };
          })()
        `),
      );
    }
    for (const run of runs) {
      assert.equal(run.listening, true, JSON.stringify(run));
      assert.equal(run.state, "playing");
      assert.match(run.rate, /^2/, run.rate);
    }
  });

  const POPUP_PROGRESS_BUG = "The popup progress bar stays frozen until the next pause, jump, or chunk";
  test(POPUP_PROGRESS_BUG, { skip }, async () => {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openPopup();
      runs.push(
        await page.evaluate(`
          (async () => {
            const deadline = Date.now() + 3000;
            while (!globalThis.__popupListener && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
            globalThis.__popupListener?.({
              type: "tabStateChanged",
              tabId: 2,
              state: {
                status: "playing",
                title: "Many sentences",
                progress: 0.04,
                chunkIndex: 0,
                chunkCount: 1,
                spanSeconds: 8,
                rate: 1,
                revision: 4,
              },
            });
            const before = document.getElementById("progress-bar")?.style.width || "";
            await new Promise((resolve) => setTimeout(resolve, 700));
            const during = document.getElementById("progress-bar")?.style.width || "";
            globalThis.__popupListener?.({
              type: "tabStateChanged",
              tabId: 2,
              state: {
                status: "loading",
                title: "Many sentences",
                progress: 0.5,
                chunkIndex: 1,
                chunkCount: 2,
                spanSeconds: 0,
                rate: 1,
                revision: 5,
              },
            });
            const loading = document.getElementById("progress-bar")?.style.width || "";
            await new Promise((resolve) => setTimeout(resolve, 400));
            const still = document.getElementById("progress-bar")?.style.width || "";
            return { before, during, loading, still };
          })()
        `),
      );
    }
    for (const run of runs) {
      const before = Number(String(run.before).replace("%", ""));
      const during = Number(String(run.during).replace("%", ""));
      const loading = Number(String(run.loading).replace("%", ""));
      const still = Number(String(run.still).replace("%", ""));
      assert.ok(during > before + 3, JSON.stringify(run));
      assert.equal(loading, 50, JSON.stringify(run));
      assert.equal(still, loading, JSON.stringify(run));
    }
  });

  const COUNTER_HTML = `<style>ol.steps{list-style:none;counter-reset:step;padding:0}ol.steps li{counter-increment:step;display:block;margin:0 0 8px}ol.steps li::before{content:counter(step) ". ";font-weight:700}</style><article><ol class="steps"><li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li><li id="two">NEXTOKEN the brake was checked and the elm peg driven home.</li></ol><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;

  test("a counted step's own words are still read", { skip }, async () => {
    const result = await laidOut(COUNTER_HTML);
    assert.match(result.text, /ITEMTOKEN/);
    assert.match(result.text, /NEXTOKEN/);
    assert.match(result.text, /SEENTOKEN/);
  });

  const COUNTER_BUG = "A step number drawn with a CSS counter is never spoken";
  test(COUNTER_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(COUNTER_HTML);
      const before = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("one"), "::before").content`);
      assert.match(before, /counter\(step\)/);
      assert.match(result.text, /1[\s.].*ITEMTOKEN/);
      assert.match(result.text, /2[\s.].*NEXTOKEN/);
    }
  });

  const MARKER_HTML = `<style>ol.custom li::marker{content:"STEP "}</style><article><ol class="custom"><li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li></ol><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;

  test("a custom marker's item is still read", { skip }, async () => {
    const result = await laidOut(MARKER_HTML);
    assert.match(result.text, /ITEMTOKEN/);
  });

  const MARKER_BUG = "A custom list marker is spoken as a number the page does not show";
  test(MARKER_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(MARKER_HTML);
      const marker = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("one"), "::marker").content`);
      assert.match(marker, /STEP/);
      assert.match(result.text, /STEP/);
      assert.equal(/1[\s.].*ITEMTOKEN/.test(result.text), false, result.text);
    }
  });

  test("a decorative marker and a counted footnote stay unspoken", { skip }, async () => {
    const html = `<style>
      article { counter-reset: fn; }
      ol.glyph li::marker { content: "✓ "; }
      .fn { counter-increment: fn; }
      .fn::before { content: "[" counter(fn) "]"; }
    </style><article>
      <ol class="glyph"><li>GLYPHITEM the wheel turns and the elm peg holds.</li></ol>
      <p>The pond<span class="fn"></span>lasts through the season and the keeper writes the hour.</p>
      <p>SEENTOKEN the keeper writes the visible ledger line.</p>
    </article>`;
    const result = await laidOut(html);
    assert.match(result.text, /GLYPHITEM/);
    assert.equal(/1[\s.].*GLYPHITEM/.test(result.text), false, result.text);
    assert.equal(result.text.includes("✓"), false, result.text);
    assert.match(result.text, /pond lasts/);
    assert.equal(result.text.includes("[1]"), false, result.text);
  });

  const VERTICAL_HTML = `<style>#cols{display:flex;flex-direction:column;writing-mode:vertical-rl;height:240px;width:460px;gap:12px}#cols p{margin:0;height:220px}</style><article><div id="cols"><p id="first">FIRSTTOKEN written first and painted in the right column.</p><p id="second">SECONDTOKEN written second and painted in the left column.</p></div><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;

  test("vertical columns still contribute their words", { skip }, async () => {
    const result = await laidOut(VERTICAL_HTML);
    assert.match(result.text, /FIRSTTOKEN/);
    assert.match(result.text, /SECONDTOKEN/);
  });

  const VERTICAL_BUG = "Vertical columns are read from the left";
  test(VERTICAL_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(VERTICAL_HTML);
      const cols = await pages.at(-1).evaluate(`(() => {
        const box = (id) => Math.round(document.getElementById(id).getBoundingClientRect().left);
        return { first: box("first"), second: box("second"), mode: getComputedStyle(document.getElementById("cols")).writingMode };
      })()`);
      assert.equal(cols.mode, "vertical-rl");
      assert.ok(cols.first > cols.second + 20, JSON.stringify(cols));
      assert.ok(result.text.indexOf("FIRSTTOKEN") < result.text.indexOf("SECONDTOKEN"), result.text);
    }
  });

  const ALT_HTML = `<article><p>The ledger names <img id="pic" alt="WHEELTOKEN the elm wheel at dawn" src="/no-such-picture.png" width="220" height="64"> before the tide turns.</p><p>SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel.</p></article>`;

  test("the sentence around a broken image is still read", { skip }, async () => {
    const result = await laidOut(ALT_HTML);
    assert.match(result.text, /ledger names/);
    assert.match(result.text, /before the tide/);
  });

  const ALT_BUG = "A broken image's alt text is on screen and never read";
  test(ALT_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
      pages.push(page);
      const pic = await page.evaluate(`(async () => {
        document.body.innerHTML = ${JSON.stringify(ALT_HTML)};
        const img = document.getElementById("pic");
        if (!img.complete) {
          await new Promise((resolve) => {
            img.addEventListener("error", resolve, { once: true });
            img.addEventListener("load", resolve, { once: true });
            setTimeout(resolve, 1500);
          });
        }
        const rect = img.getBoundingClientRect();
        const doc = globalThis.__readAloud.extract.extract("page");
        return {
          alt: img.alt,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          natural: img.naturalWidth,
          complete: img.complete,
          text: doc?.text || "",
        };
      })()`);
      assert.equal(pic.complete, true);
      assert.equal(pic.natural, 0);
      assert.ok(pic.width > 80 && pic.height > 16, JSON.stringify(pic));
      assert.match(pic.alt, /WHEELTOKEN/);
      assert.match(pic.text, /WHEELTOKEN/);
      assert.match(pic.text, /ledger names/);
      assert.match(pic.text, /before the tide/);
    }
  });

  test("a loaded image's alt stays silent", { skip }, async () => {
    const html = `<article><p>The ledger names <img id="pic" alt="SILENTALT the elm wheel at dawn" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="220" height="64"> before the tide turns.</p><p>SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel.</p></article>`;
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const pic = await page.evaluate(`(async () => {
      document.body.innerHTML = ${JSON.stringify(html)};
      const img = document.getElementById("pic");
      if (!img.complete) {
        await new Promise((resolve) => {
          img.addEventListener("error", resolve, { once: true });
          img.addEventListener("load", resolve, { once: true });
          setTimeout(resolve, 1500);
        });
      }
      const doc = globalThis.__readAloud.extract.extract("page");
      return { natural: img.naturalWidth, complete: img.complete, text: doc?.text || "" };
    })()`);
    assert.equal(pic.complete, true);
    assert.ok(pic.natural > 0, JSON.stringify(pic));
    assert.match(pic.text, /ledger names/);
    assert.match(pic.text, /before the tide/);
    assert.match(pic.text, /SEENTOKEN/);
    assert.equal(pic.text.includes("SILENTALT"), false, pic.text);
  });

  const OBJECT_HTML = `<article><object id="obj" data="/no-such-file.bin" type="application/octet-stream" width="420" height="48">FALLBACKTOKEN the fallback sentence is what the page shows.</object><p>SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel.</p></article>`;

  test("the paragraph beside a failed object is still read", { skip }, async () => {
    const result = await laidOut(OBJECT_HTML);
    assert.match(result.text, /SEENTOKEN/);
  });

  const OBJECT_BUG = "Fallback text inside a failed object is on screen and never read";
  test(OBJECT_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      await laidOut(OBJECT_HTML);
      const result = await pages.at(-1).evaluate(`(async () => {
        const el = document.getElementById("obj");
        await new Promise((resolve) => {
          const done = () => resolve();
          el.addEventListener("error", done, { once: true });
          el.addEventListener("load", done, { once: true });
          setTimeout(done, 800);
        });
        const range = document.createRange();
        range.selectNodeContents(el);
        const width = [...range.getClientRects()].reduce((max, rect) => Math.max(max, rect.width), 0);
        const doc = globalThis.__readAloud.extract.extract("page");
        return { width: Math.round(width), text: doc?.text || "" };
      })()`);
      assert.ok(result.width > 80, JSON.stringify(result));
      assert.match(result.text, /SEENTOKEN/);
      assert.match(result.text, /FALLBACKTOKEN/);
    }
  });

  test("a loaded object keeps its fallback unspoken", { skip }, async () => {
    const html = `<article><object id="obj" data="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" type="image/gif" width="80" height="40">HIDDENTOKEN the fallback of a picture that loaded.</object><p>SEENTOKEN the keeper writes the visible ledger line about the elm peg and the wheel.</p></article>`;
    const result = await laidOut(html);
    const loaded = await pages.at(-1).evaluate(`(async () => {
      const el = document.getElementById("obj");
      await new Promise((resolve) => {
        if (el.contentDocument || el.clientWidth > 0) resolve();
        el.addEventListener("load", () => resolve(), { once: true });
        el.addEventListener("error", () => resolve(), { once: true });
        setTimeout(resolve, 800);
      });
      const doc = globalThis.__readAloud.extract.extract("page");
      return { inner: el.innerText || "", text: doc?.text || "" };
    })()`);
    assert.equal(loaded.inner, "");
    assert.match(loaded.text, /SEENTOKEN/);
    assert.equal(loaded.text.includes("HIDDENTOKEN"), false, loaded.text);
  });

  const SVG_HTML = `<article><svg width="460" height="48"><foreignObject x="0" y="0" width="460" height="48"><p xmlns="http://www.w3.org/1999/xhtml" id="fo" style="margin:0">SVGHTMLTOKEN words drawn as html inside the svg.</p></foreignObject></svg><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;

  test("the caption under an svg drawing is still read", { skip }, async () => {
    const result = await laidOut(SVG_HTML);
    assert.match(result.text, /SEENTOKEN/);
  });

  const SVG_HTML_BUG = "HTML words inside an SVG drawing are never read";
  test(SVG_HTML_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(SVG_HTML);
      const box = await pages.at(-1).evaluate(`(() => {
        const rect = document.getElementById("fo").getBoundingClientRect();
        return { width: Math.round(rect.width), height: Math.round(rect.height) };
      })()`);
      assert.ok(box.width > 80 && box.height > 8, JSON.stringify(box));
      assert.match(result.text, /SVGHTMLTOKEN/);
    }
  });

  const ARABIC_HTML = `<article><ol id="ol" style="list-style-type:arabic-indic"><li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li><li>NEXTOKEN the brake was checked.</li></ol><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;
  const GREEK_HTML = `<article><ol id="ol" style="list-style-type:lower-greek"><li id="one">ITEMTOKEN the sluice was shut before the pond filled.</li></ol><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;

  test("an Arabic-Indic item's words are still read", { skip }, async () => {
    const result = await laidOut(ARABIC_HTML);
    assert.match(result.text, /ITEMTOKEN/);
    assert.match(result.text, /NEXTOKEN/);
  });

  const SCRIPT_BUG = "A list numbered outside the Latin styles is spoken without its numbers";
  test(SCRIPT_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const arabic = await laidOut(ARABIC_HTML);
      const arabicStyle = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("ol")).listStyleType`);
      assert.equal(arabicStyle, "arabic-indic");
      assert.match(arabic.text, /[\u0660-\u0669].*ITEMTOKEN/);
      const greek = await laidOut(GREEK_HTML);
      const greekStyle = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("ol")).listStyleType`);
      assert.equal(greekStyle, "lower-greek");
      assert.match(greek.text, /α.*ITEMTOKEN/);
    }
  });

  const LABEL_HTML = `<style>.kicker::before{content:"KICKERTOKEN"}</style><article><div class="kicker" id="kicker"></div><p>STORYTOKEN the keeper writes the hour in the ledger.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;

  test("the paragraph after an empty labelled line is still read", { skip }, async () => {
    const result = await laidOut(LABEL_HTML);
    assert.match(result.text, /STORYTOKEN/);
    assert.match(result.text, /SEENTOKEN/);
  });

  const LABEL_BUG = "A label on an empty line is glued to the next word";
  test(LABEL_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(LABEL_HTML);
      const label = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("kicker"), "::before").content`);
      assert.match(label, /KICKERTOKEN/);
      assert.match(result.text, /KICKERTOKEN/);
      assert.equal(result.text.includes("KICKERTOKENSTORYTOKEN"), false, result.text);
      assert.ok(
        result.sentences.some((sentence) => sentence.includes("KICKERTOKEN") && !sentence.includes("STORYTOKEN")),
        result.sentences,
      );
    }
  });

  test("a selection in ordinary text stays inside that selection", { skip }, async () => {
    await laidOut(`<article><p id="a">ALPHATOKEN the first paragraph stays outside the selection.</p><p id="b">BRAVOTOKEN the selected paragraph is the only one asked for.</p></article>`);
    const picked = await pages.at(-1).evaluate(`(() => {
      const node = document.getElementById("b").firstChild;
      const range = document.createRange();
      range.selectNodeContents(node);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      const doc = globalThis.__readAloud.extract.extract("selection");
      return doc ? doc.text : "";
    })()`);
    assert.match(picked, /BRAVOTOKEN/);
    assert.equal(picked.includes("ALPHATOKEN"), false, picked);
  });

  test("a selection inside an open shadow root stays inside that selection", { skip }, async () => {
    const html = `<article id="story"><div id="host"></div><p>OUTTOKEN the rest of the article stays outside the selection. The keeper writes the hour in the ledger and the sluice stays shut.</p></article>`;
    for (let run = 0; run < 2; run += 1) {
      await laidOut(html);
      const result = await pages.at(-1).evaluate(`(() => {
        const host = document.getElementById("host");
        const root = host.attachShadow({ mode: "open" });
        root.innerHTML = "<p id='inside'>SHADOWSEL the shadow sentence is the only one the listener selected.</p>";
        const node = root.querySelector("#inside").firstChild;
        const range = document.createRange();
        range.selectNodeContents(node);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        const selected = globalThis.__readAloud.extract.extract("selection");
        const page = globalThis.__readAloud.extract.extract("page");
        const heard = selected || page;
        return { picked: sel.toString(), selected: selected?.text || "", heard: heard?.text || "" };
      })()`);
      assert.match(result.picked, /SHADOWSEL/);
      assert.match(result.selected, /SHADOWSEL/);
      assert.equal(result.heard.includes("OUTTOKEN"), false, result.heard);
    }
  });

  const QUOTE_HTML = `<article><p>She said <q id="q">QUOTETOKEN the wheel is wet</q> and closed the ledger before the tide turned.</p><p>SEENTOKEN the keeper writes the visible ledger line.</p></article>`;

  test("the words of a quotation are still read", { skip }, async () => {
    const result = await laidOut(QUOTE_HTML);
    assert.match(result.text, /QUOTETOKEN the wheel is wet/);
  });

  const POPUP_NAV_BUG = "An open popup keeps the previous page and Read pauses the one now playing";

  test("a newer reader revision replaces what the popup is showing", { skip }, async () => {
    const page = await openPopup();
    const seen = await page.evaluate(`
      (async () => {
        const deadline = Date.now() + 3000;
        while (!globalThis.__popupListener && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        const waitFor = async (title) => {
          const limit = Date.now() + 3000;
          while ((document.getElementById("page-title")?.textContent || "") !== title && Date.now() < limit) {
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
        };
        globalThis.__popupListener?.({
          type: "tabStateChanged",
          tabId: 2,
          state: { status: "playing", title: "Chunked mill", revision: 2, chunkIndex: 0, chunkCount: 1, rate: 1 },
        });
        await waitFor("Chunked mill");
        globalThis.__popupListener?.({
          type: "tabStateChanged",
          tabId: 2,
          state: { status: "paused", title: "Chunked mill", revision: 3, chunkIndex: 0, chunkCount: 1, rate: 1 },
        });
        return {
          state: document.getElementById("status")?.dataset.state || "",
          title: document.getElementById("page-title")?.textContent || "",
          label: document.getElementById("toggle-label")?.textContent || "",
        };
      })()
    `);
    assert.equal(seen.state, "paused", JSON.stringify(seen));
    assert.equal(seen.title, "Chunked mill", JSON.stringify(seen));
    assert.equal(seen.label, "Resume", JSON.stringify(seen));
  });

  test(POPUP_NAV_BUG, { skip }, async () => {
    // A navigation starts a new reader, whose revision count starts over.
    // The document sequence is what says it is a new page. The popup follows
    // it even though the revision is lower than the page that just went away,
    // and a late report from that page cannot paint back over it. Run twice.
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openPopup();
      runs.push(
        await page.evaluate(`
          (async () => {
            const deadline = Date.now() + 3000;
            while (!globalThis.__popupListener && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
            const waitFor = async (title) => {
              const limit = Date.now() + 3000;
              while ((document.getElementById("page-title")?.textContent || "") !== title && Date.now() < limit) {
                await new Promise((resolve) => setTimeout(resolve, 20));
              }
            };
            const view = () => ({
              state: document.getElementById("status")?.dataset.state || "",
              title: document.getElementById("page-title")?.textContent || "",
              label: document.getElementById("toggle-label")?.textContent || "",
            });
            globalThis.__popupListener?.({
              type: "tabStateChanged",
              tabId: 2,
              state: {
                status: "idle",
                title: "Chunked mill",
                revision: 8,
                documentSeq: 1,
                chunkIndex: 0,
                chunkCount: 1,
                rate: 1,
              },
            });
            await waitFor("Chunked mill");
            globalThis.__popupListener?.({
              type: "tabStateChanged",
              tabId: 2,
              state: {
                status: "playing",
                title: "Other page",
                revision: 2,
                documentSeq: 2,
                chunkIndex: 0,
                chunkCount: 1,
                rate: 1,
                progress: 0.05,
              },
            });
            const followed = view();
            globalThis.__popupListener?.({
              type: "tabStateChanged",
              tabId: 2,
              state: {
                status: "idle",
                title: "Chunked mill",
                revision: 12,
                documentSeq: 1,
                chunkIndex: 0,
                chunkCount: 1,
                rate: 1,
              },
            });
            return { followed, afterLate: view() };
          })()
        `),
      );
    }
    for (const run of runs) {
      assert.equal(run.followed.state, "playing", JSON.stringify(run));
      assert.equal(run.followed.title, "Other page", JSON.stringify(run));
      assert.equal(run.followed.label, "Pause", JSON.stringify(run));
      assert.equal(run.afterLate.state, "playing", JSON.stringify(run));
      assert.equal(run.afterLate.title, "Other page", JSON.stringify(run));
      assert.equal(run.afterLate.label, "Pause", JSON.stringify(run));
    }
  });

  const QUOTE_BUG = "Quotation marks around a quotation are never spoken";
  test(QUOTE_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(QUOTE_HTML);
      const box = await pages.at(-1).evaluate(`(() => {
        const q = document.getElementById("q");
        const range = document.createRange();
        range.selectNodeContents(q);
        return {
          before: getComputedStyle(q, "::before").content,
          after: getComputedStyle(q, "::after").content,
          textW: Math.round(range.getBoundingClientRect().width),
          boxW: Math.round(q.getBoundingClientRect().width),
        };
      })()`);
      assert.equal(box.before, "open-quote");
      assert.equal(box.after, "close-quote");
      assert.ok(box.boxW > box.textW + 4, JSON.stringify(box));
      assert.match(result.text, /[“”„«»"]\s*QUOTETOKEN/);
    }
  });

  async function readSelection(html, choose) {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    return page.evaluate(`
      (async () => {
        document.body.innerHTML = ${JSON.stringify(html)};
        ${choose}
        const doc = globalThis.__readAloud.extract.extract("selection");
        return { text: doc?.text || "", selected: String(getSelection()) };
      })()
    `);
  }

  const LIST_HTML = `<article id="editor"><ol>
      <li id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</li>
      <li id="b">BETA the brake was checked after the wheel turned twice.</li>
      <li id="c">GAMMA the ledger was closed for the night by the keeper.</li>
    </ol></article>`;

  const SELECT_ONE = `
    const node = document.querySelector("#b").firstChild;
    const range = document.createRange();
    range.selectNodeContents(node);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  `;

  const SELECT_REST = `
    const start = document.querySelector("#b").firstChild;
    const end = document.querySelector("#c").firstChild;
    const range = document.createRange();
    range.setStart(start, 0);
    range.setEnd(end, end.data.length);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  `;

  test("a selection inside one step does not borrow the step above it", { skip }, async () => {
    const result = await readSelection(LIST_HTML, SELECT_ONE);
    assert.match(result.text, /BETA/);
    assert.equal(result.text.includes("ALPHA"), false, result.text);
    assert.equal(/(^|\n)1\./.test(result.text), false, result.text);
  });

  const SELECTION_LABEL_BUG = "A selection read speaks labels from the blocks above it";
  test(SELECTION_LABEL_BUG, { skip }, async () => {
    const pagesToRead = [
      LIST_HTML,
      LIST_HTML.replace("<article", "<article contenteditable=\"true\""),
    ];
    for (const html of pagesToRead) {
      const result = await readSelection(html, SELECT_REST);
      assert.match(result.selected, /BETA/);
      assert.match(result.selected, /GAMMA/);
      assert.equal(result.selected.includes("ALPHA"), false, result.selected);
      assert.match(result.text, /BETA/);
      assert.match(result.text, /GAMMA/);
      assert.equal(result.text.includes("ALPHA"), false, result.text);
      assert.equal(/(^|\n)1\./.test(result.text), false, result.text);
    }
    const labelled = await readSelection(
      `<article><p id="a">ALPHA the sluice was shut before dawn.</p><p id="b">BETA the brake was checked after the wheel.</p><p id="c">GAMMA the ledger was closed for the night.</p></article><style>#a::before{content:"WARNINGLABEL "}</style>`,
      SELECT_REST,
    );
    assert.match(labelled.text, /BETA/);
    assert.equal(labelled.text.includes("WARNINGLABEL"), false, labelled.text);
    assert.equal(labelled.text.includes("ALPHA"), false, labelled.text);
  });

  test("a same-origin frame is part of the page read", { skip }, async () => {
    const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
    pages.push(page);
    const result = await page.evaluate(`
      (async () => {
        document.body.innerHTML = '<p id="caption">CAPTIONTOKEN outside.</p><iframe id="frame" srcdoc="<p id=\\'keep\\'>KEEPTOKEN inside the frame.</p>"></iframe>';
        const frame = document.querySelector("#frame");
        for (let i = 0; i < 40 && !frame.contentDocument?.getElementById("keep"); i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        const doc = globalThis.__readAloud.extract.extract("page");
        return doc?.text || "";
      })()
    `);
    assert.match(result, /KEEPTOKEN/);
    assert.match(result, /CAPTIONTOKEN/);
  });

  const FRAME_SELECTION_BUG = "A selection inside a frame is read as the whole page";
  test(FRAME_SELECTION_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      const spoken = await page.evaluate(`
        (async () => {
          document.body.innerHTML = '<nav>NAVTOKEN the navigation must stay quiet.</nav><p id="caption">CAPTIONTOKEN the caption outside the frame should stay quiet.</p><iframe id="frame" srcdoc="<!DOCTYPE html><html><body><article><p id=\\'keep\\'>KEEPTOKEN the selected sentence inside the frame is the only one that should be spoken.</p><p id=\\'rest\\'>RESTTOKEN the rest of the frame must stay quiet.</p></article></body></html>"></iframe>';
          const frame = document.querySelector("#frame");
          for (let i = 0; i < 40 && !frame.contentDocument?.getElementById("keep"); i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          const doc = frame.contentDocument;
          const node = doc.getElementById("keep").firstChild;
          const range = doc.createRange();
          range.setStart(node, 0);
          range.setEnd(node, "KEEPTOKEN".length);
          doc.getSelection().removeAllRanges();
          doc.getSelection().addRange(range);
          const texts = [];
          const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
          chrome.runtime.sendMessage = (message, ...rest) => {
            if (message?.type === "synthesize") texts.push(message.text);
            return orig(message, ...rest);
          };
          await globalThis.__send({ type: "start", scope: "selection", from: "start" });
          let status = "";
          for (let i = 0; i < 40; i += 1) {
            status = globalThis.__readAloud.reader.snapshot().status;
            if (status === "playing" || status === "error") break;
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
          return {
            text: texts.join("\\n"),
            status,
            frame: doc.getSelection().toString(),
            errors: globalThis.__errors.slice(),
          };
        })()
      `);
      assert.equal(spoken.errors.length, 0, spoken.errors.join(" | "));
      assert.equal(spoken.status, "playing");
      assert.equal(spoken.frame, "KEEPTOKEN");
      assert.match(spoken.text, /KEEPTOKEN/);
      assert.equal(spoken.text.split("KEEPTOKEN").length - 1, 1, spoken.text);
      assert.equal(spoken.text.includes("RESTTOKEN"), false, spoken.text);
      assert.equal(spoken.text.includes("CAPTIONTOKEN"), false, spoken.text);
      assert.equal(spoken.text.includes("NAVTOKEN"), false, spoken.text);
    }
  });

  test("the low line of a scrolling article is still extracted", { skip }, async () => {
    const result = await laidOut(
      `<div id="scroller" style="height:80px;overflow:auto"><p>TOPTOKEN the first line.</p><div style="height:400px"></div><p>LOWTOKEN the brake was checked.</p></div>`,
    );
    assert.match(result.text, /TOPTOKEN/);
    assert.match(result.text, /LOWTOKEN/);
  });

  const BELOW_WINDOW_BUG = "Text below the window inside a scrolling box is never read";
  test(BELOW_WINDOW_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
      pages.push(page);
      const result = await page.evaluate(`(() => {
        document.documentElement.style.height = "100%";
        document.body.style.cssText = "margin:0;height:100%;overflow:hidden";
        document.body.innerHTML = '<div id="scroller" style="height:160px;overflow:auto;font:18px/1.5 Georgia,serif"><p id="top">TOPTOKEN the first line is inside the box.</p><div style="height:8000px"></div><p id="low">LOWTOKEN the brake was checked after the wheel turned.</p></div>';
        const low = document.getElementById("low");
        const rect = low.getBoundingClientRect();
        const doc = globalThis.__readAloud.extract.extract("page");
        return {
          text: doc?.text || "",
          lowTop: Math.round(rect.top),
          inner: window.innerHeight,
          height: Math.round(rect.height),
        };
      })()`);
      assert.ok(result.height > 10, JSON.stringify(result));
      assert.ok(result.lowTop > result.inner, JSON.stringify(result));
      assert.match(result.text, /TOPTOKEN/);
      assert.match(result.text, /LOWTOKEN/);
    }
  });

  const SCROLL_BUG = "Following the voice leaves the word outside the box that scrolls";
  test(SCROLL_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      const observed = await page.evaluate(`
        (async () => {
          globalThis.__autoScroll = true;
          document.documentElement.style.height = "100%";
          document.body.style.cssText = "margin:0;height:100%;overflow:hidden";
          document.body.innerHTML = '<div id="scroller" style="height:160px;overflow:auto;font:18px/1.5 Georgia,serif"><p id="top">Top.</p><div style="height:420px"></div><p id="low">LOWTOKEN the brake was checked after the wheel turned twice today.</p></div>';
          await globalThis.__send({ type: "start", scope: "page", from: "start" });
          const wanted = new Set(["LOWTOKEN", "brake", "checked", "wheel", "turned", "today"]);
          let hit = null;
          let lastWord = "";
          for (let i = 0; i < 40; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 40));
            const highlight = CSS.highlights?.get?.("read-aloud-word");
            let word = "";
            if (highlight) for (const range of highlight) word = range.toString();
            if (word) lastWord = word;
            if (!wanted.has(word)) continue;
            const low = document.getElementById("low");
            const scroller = document.getElementById("scroller");
            const rect = low.getBoundingClientRect();
            const box = scroller.getBoundingClientRect();
            hit = {
              word,
              scrollTop: scroller.scrollTop,
              lowTop: rect.top,
              lowBottom: rect.bottom,
              boxTop: box.top,
              boxBottom: box.bottom,
              status: globalThis.__readAloud.reader.snapshot().status,
              errors: globalThis.__errors.slice(),
            };
            break;
          }
          return hit || { word: lastWord, errors: globalThis.__errors.slice(), status: globalThis.__readAloud.reader.snapshot().status };
        })()
      `);
      assert.equal(observed.errors?.length || 0, 0, (observed.errors || []).join(" | "));
      assert.equal(observed.status, "playing", JSON.stringify(observed));
      assert.ok(observed.word, JSON.stringify(observed));
      const visible = observed.lowTop >= observed.boxTop - 2 && observed.lowBottom <= observed.boxBottom + 2;
      assert.equal(visible, true, JSON.stringify(observed));
    }
  });

  const COUNTER_LABEL_HTML = `<style>article{counter-reset:step 0}.step::before{counter-increment:step;content:counter(step) ". ";font-weight:700}</style><article><p class="step" id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</p><p class="step" id="b">BETA the brake was checked after the wheel turned twice.</p><p>SEENTOKEN the keeper writes the visible ledger line while the wheel turns and the pond holds the tide.</p></article>`;

  test("words beside a counter on the label are still read", { skip }, async () => {
    const result = await laidOut(COUNTER_LABEL_HTML);
    assert.match(result.text, /ALPHA/);
    assert.match(result.text, /BETA/);
    assert.match(result.text, /SEENTOKEN/);
  });

  const COUNTER_LABEL_BUG = "A number drawn on its own label is spoken as zero";
  test(COUNTER_LABEL_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(COUNTER_LABEL_HTML);
      const before = await pages.at(-1).evaluate(`getComputedStyle(document.getElementById("a"), "::before").content`);
      assert.match(before, /counter\(step\)/);
      assert.match(result.text, /1\.\s*ALPHA/);
      assert.match(result.text, /2\.\s*BETA/);
      assert.equal(/0\./.test(result.text), false, result.text);
    }
  });

  const BARE_COUNTER_HTML = `<style>ol.steps,ol.nest{list-style:none;padding-left:1.2em}ol.steps{counter-reset:step}ol.steps li{counter-increment:step}ol.steps li::before{content:counter(step) " "}ol.nest{counter-reset:item}ol.nest li{counter-increment:item}ol.nest li::before{content:counters(item, ".") " "}</style><article><ol class="steps"><li id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</li><li id="b">BETA the brake was checked after the wheel turned twice.</li></ol><ol class="nest"><li id="g">GAMMA the ledger was closed for the night by the keeper.<ol class="nest"><li id="d">DELTA the elm peg was driven home before the pond filled.</li></ol></li></ol><p>SEENTOKEN the keeper writes the visible ledger line while the wheel turns and the pond holds the tide.</p></article>`;

  test("a bare counter's items are still read", { skip }, async () => {
    const result = await laidOut(BARE_COUNTER_HTML);
    assert.match(result.text, /ALPHA/);
    assert.match(result.text, /BETA/);
    assert.match(result.text, /GAMMA/);
    assert.match(result.text, /DELTA/);
  });

  const BARE_COUNTER_BUG = "A step number made of only digits is left unspoken";
  test(BARE_COUNTER_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(BARE_COUNTER_HTML);
      assert.match(result.text, /1\s+ALPHA/);
      assert.match(result.text, /2\s+BETA/);
      assert.match(result.text, /(^|\n)1\s+GAMMA/);
      assert.match(result.text, /1\.1\s+DELTA/);
    }
  });

  const HIDDEN_LI_HTML = `<article><ol><li id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</li><li id="h" style="display:none">HIDDEN the folded item must not take a number.</li><li id="b">BETA the brake was checked after the wheel turned twice.</li></ol><p>SEENTOKEN the keeper writes the visible ledger line while the wheel turns and the pond holds the tide.</p></article>`;

  test("a hidden list item's words stay unread", { skip }, async () => {
    const result = await laidOut(HIDDEN_LI_HTML);
    assert.match(result.text, /ALPHA/);
    assert.match(result.text, /BETA/);
    assert.equal(result.text.includes("HIDDEN"), false, result.text);
  });

  const HIDDEN_LI_BUG = "A hidden list item still takes the next number";
  test(HIDDEN_LI_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(HIDDEN_LI_HTML);
      const box = await pages.at(-1).evaluate(`(() => { const item = document.getElementById("h"); const rect = item.getBoundingClientRect(); return { h: rect.height, display: getComputedStyle(item).display }; })()`);
      assert.equal(box.display, "none");
      assert.equal(box.h, 0);
      assert.match(result.text, /1\.\s*ALPHA/);
      assert.match(result.text, /2\.\s*BETA/);
      assert.equal(/3\./.test(result.text), false, result.text);
    }
  });

  const HIDDEN_COUNTER_HTML = `<style>article{counter-reset:n 0}p.n{counter-increment:n}p.n::before{content:counter(n) ". ";font-weight:700}</style><article><p class="n" id="a">ALPHA the sluice was shut before dawn and the pond stayed low.</p><p class="n" id="h" style="display:none">HIDDEN this paragraph is not on the page.</p><p class="n" id="b">BETA the brake was checked after the wheel turned twice.</p><p>SEENTOKEN the keeper writes the visible ledger line while the wheel turns and the pond holds the tide.</p></article>`;

  test("a hidden counted paragraph stays unread", { skip }, async () => {
    const result = await laidOut(HIDDEN_COUNTER_HTML);
    assert.match(result.text, /ALPHA/);
    assert.match(result.text, /BETA/);
    assert.equal(result.text.includes("HIDDEN"), false, result.text);
  });

  const HIDDEN_COUNTER_BUG = "A hidden paragraph still advances the next step number";
  test(HIDDEN_COUNTER_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(HIDDEN_COUNTER_HTML);
      assert.match(result.text, /1\.\s*ALPHA/);
      assert.match(result.text, /2\.\s*BETA/);
      assert.equal(/3\./.test(result.text), false, result.text);
    }
  });

  const SHADOW_COUNTER_INNER = `<style>:host{counter-reset:step 0;display:block}p{counter-increment:step;margin:0 0 12px}p::before{content:counter(step) ". ";font-weight:700}</style><p id="a">ALPHA the sluice was shut before dawn and the pond stayed low inside the shadow.</p><p id="b">BETA the brake was checked after the wheel turned twice inside the shadow.</p><p>SEENTOKEN the keeper writes the visible ledger line while the wheel turns and the pond holds the tide.</p>`;

  async function readShadowCounter() {
    return laidOut(
      `<article id="host"></article>`,
      `(() => { const root = document.getElementById("host").attachShadow({ mode: "open" }); root.innerHTML = ${JSON.stringify(SHADOW_COUNTER_INNER)}; })();`,
    );
  }

  test("words inside a counted shadow root are still read", { skip }, async () => {
    const result = await readShadowCounter();
    assert.match(result.text, /ALPHA/);
    assert.match(result.text, /BETA/);
  });

  const SHADOW_COUNTER_BUG = "A number drawn inside a shadow root is spoken as zero";
  test(SHADOW_COUNTER_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await readShadowCounter();
      const shown = await pages.at(-1).evaluate(`(() => { const line = document.getElementById("host").shadowRoot.querySelector("p"); return getComputedStyle(line, "::before").content; })()`);
      assert.match(shown, /counter\(step\)/);
      assert.match(result.text, /1\.\s*ALPHA/);
      assert.match(result.text, /2\.\s*BETA/);
      assert.equal(/0\./.test(result.text), false, result.text);
    }
  });

  const ROTATE_HTML = `<article><p id="flat" style="rotate: x 90deg; margin: 0">FLATTOKEN this edge-on line has no ink on the page at all.</p><p>SEENTOKEN the keeper writes the visible ledger line while the wheel turns and the pond holds the tide.</p></article>`;

  test("the visible line under an edge-on paragraph is still read", { skip }, async () => {
    const result = await laidOut(ROTATE_HTML);
    assert.match(result.text, /SEENTOKEN/);
  });

  const ROTATE_BUG = "Text turned edge-on is still read aloud";
  test(ROTATE_BUG, { skip }, async () => {
    for (let run = 0; run < 2; run += 1) {
      const result = await laidOut(ROTATE_HTML);
      const flat = await pages.at(-1).evaluate(`(() => { const line = document.getElementById("flat"); const rect = line.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(line); const boxes = [...range.getClientRects()]; return { h: Math.round(rect.height), rotate: getComputedStyle(line).rotate, ink: boxes.some((box) => box.height > 0.5) }; })()`);
      assert.equal(flat.rotate, "x 90deg");
      assert.equal(flat.h, 0);
      assert.equal(flat.ink, false);
      assert.equal(result.text.includes("FLATTOKEN"), false, result.text);
    }
  });

  const REWRITE_HIGHLIGHT_BUG =
    "Rewriting a sentence in place highlights slices of the new text while the old audio plays";

  test("a playing highlight is a word from the sentence", { skip }, async () => {
    const page = await openReader();
    await page.evaluate(`
      document.body.innerHTML = '<article><p id="live">The mill wheel turns while the keeper watches the pond fill through the sluice.</p></article>';
      globalThis.__audioSeconds = 4;
    `);
    await page.evaluate(`globalThis.__send({ type: "start", scope: "page", from: "start" })`);
    const seen = await page.evaluate(`(async () => {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const snap = globalThis.__readAloud.reader.snapshot();
        const highlight = CSS.highlights?.get?.("read-aloud-word");
        let word = "";
        if (highlight) for (const range of highlight) word = range.toString();
        if (snap.status === "playing" && word) return { status: snap.status, word };
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      return { status: globalThis.__readAloud.reader.snapshot().status, word: "" };
    })()`);
    assert.equal(seen.status, "playing", JSON.stringify(seen));
    assert.match(seen.word, /The|mill|wheel|turns|keeper|pond|sluice/);
  });

  test(REWRITE_HIGHLIGHT_BUG, { skip }, async () => {
    const problems = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      const result = await page.evaluate(`(async () => {
        document.body.innerHTML = '<article><p id="live">The mill wheel turns while the keeper watches the pond fill through the sluice.</p></article>';
        globalThis.__audioSeconds = 4;
        await globalThis.__send({ type: "start", scope: "page", from: "start" });
        const deadline = Date.now() + 5000;
        let spoken = "";
        while (Date.now() < deadline) {
          const snap = globalThis.__readAloud.reader.snapshot();
          const highlight = CSS.highlights?.get?.("read-aloud-word");
          let word = "";
          if (highlight) for (const range of highlight) word = range.toString();
          if (snap.status === "playing" && word) {
            spoken = document.getElementById("live").textContent;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 80));
        }
        const node = document.getElementById("live").firstChild;
        node.data = "REWRITETOKEN zzqvx replaced every glyph in this sentence while the old audio kept going.";
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const visible = node.data;
        const words = [];
        const end = Date.now() + 1200;
        while (Date.now() < end) {
          const snap = globalThis.__readAloud.reader.snapshot();
          const highlight = CSS.highlights?.get?.("read-aloud-word");
          let word = "";
          if (highlight) for (const range of highlight) word = range.toString();
          if (word && words.at(-1) !== word) words.push({ word, status: snap.status });
          await new Promise((resolve) => setTimeout(resolve, 80));
        }
        const mismatch = words.filter(
          (entry) => entry.status === "playing" && entry.word.length > 3 && !spoken.includes(entry.word) && visible.includes(entry.word),
        );
        return { spoken, mismatch: mismatch.map((entry) => entry.word), status: words.at(-1)?.status || "" };
      })()`);
      if (!result.spoken) problems.push(`run ${run} never started`);
      else if (result.mismatch.length) problems.push(`run ${run} ${result.mismatch.slice(0, 4).join(" | ")}`);
    }
    assert.equal(problems.length, 0, problems.join("\n"));
  });

  test("an insertion in front of a later word keeps the highlight on the words being spoken", { skip }, async () => {
    const page = await openReader();
    const result = await page.evaluate(`(async () => {
      const sentence = "The mill wheel turns while the keeper watches the pond fill through the sluice.";
      document.body.innerHTML = '<article><p id="live">' + sentence + '</p></article>';
      globalThis.__audioSeconds = 2;
      await globalThis.__send({ type: "start", scope: "page", from: "start" });
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const snap = globalThis.__readAloud.reader.snapshot();
        const highlight = CSS.highlights?.get?.("read-aloud-word");
        let word = "";
        if (highlight) for (const range of highlight) word = range.toString();
        if (snap.status === "playing" && word) break;
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      const node = document.getElementById("live").firstChild;
      node.data = "The great " + sentence.slice(4);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const words = [];
      const end = Date.now() + 1500;
      while (Date.now() < end) {
        const snap = globalThis.__readAloud.reader.snapshot();
        const highlight = CSS.highlights?.get?.("read-aloud-word");
        let word = "";
        if (highlight) for (const range of highlight) word = range.toString();
        if (word && words.at(-1) !== word) words.push({ word, status: snap.status });
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      const spoken = words.filter((entry) => entry.status === "playing" && sentence.includes(entry.word) && entry.word.length > 3);
      const foreign = words.filter((entry) => entry.status === "playing" && entry.word.length > 3 && !sentence.includes(entry.word));
      return { spoken: spoken.map((entry) => entry.word), foreign: foreign.map((entry) => entry.word), status: words.at(-1)?.status || "" };
    })()`);
    assert.equal(result.foreign.length, 0, result.foreign.join(" | "));
    assert.ok(result.spoken.length > 0, JSON.stringify(result));
    assert.equal(result.status, "playing", JSON.stringify(result));
  });

  test("the panel's state names the sentence being read", async () => {
    if (skip) return;
    const page = await openReader();
    const result = await page.evaluate(`(async () => {
      document.body.innerHTML = '<article><p>SENTENCEONE the sluice was shut at dawn before the pond filled.</p><p>SENTENCETWO the brake was checked and the elm peg driven home.</p></article>';
      await globalThis.__send({ type: "start", scope: "page", from: "start" });
      const deadline = Date.now() + 4000;
      let snap = null;
      while (Date.now() < deadline) {
        snap = globalThis.__readAloud.reader.snapshot();
        if (snap.status === "playing" && snap.sentence) break;
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      const stopped = await globalThis.__send({ type: "stop" });
      return {
        status: snap && snap.status,
        sentence: snap && snap.sentence,
        stopped: stopped && stopped.sentence,
      };
    })()`);
    assert.equal(result.status, "playing", JSON.stringify(result));
    assert.match(result.sentence, /SENTENCEONE/);
    assert.equal(result.sentence.includes("SENTENCETWO"), false, result.sentence);
    assert.equal(result.stopped || "", "");
  });

  test("the panel sentence marks the word being spoken", async () => {
    if (skip) return;
    const page = await openReader();
    const result = await page.evaluate(`(async () => {
      document.body.innerHTML = '<article><p>MARKWORD the sluice was shut at dawn before the pond filled.</p><p>The keeper writes the tide in the ledger and checks the wheel.</p></article>';
      await globalThis.__send({ type: "start", scope: "page", from: "start" });
      const deadline = Date.now() + 4000;
      let snap = null;
      while (Date.now() < deadline) {
        snap = globalThis.__readAloud.reader.snapshot();
        if (snap.status === "playing" && snap.sentenceWord && snap.sentence) break;
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      const mark = snap && snap.sentenceWord;
      const slice = mark ? snap.sentence.slice(mark.start, mark.end) : "";
      return { sentence: snap && snap.sentence, slice, start: mark && mark.start, end: mark && mark.end };
    })()`);
    assert.match(result.sentence, /MARKWORD/);
    assert.equal(result.slice.length > 0, true, JSON.stringify(result));
    assert.equal(result.sentence.slice(result.start, result.end), result.slice);
    assert.equal(result.sentence.includes(result.slice), true, result.slice);
  });

  test("an open panel hears the sentence the voice moves into", async () => {
    if (skip) return;
    const page = await openReader();
    const result = await page.evaluate(`(async () => {
      document.body.innerHTML = '<article><p>SENTENCEONE the sluice was shut at dawn before the pond filled.</p><p>SENTENCETWO the brake was checked and the elm peg driven home.</p></article>';
      globalThis.__audioSeconds = 6;
      globalThis.__published = [];
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message) => {
        if (message && message.type === "stateChanged") {
          globalThis.__published.push(String((message.state && message.state.sentence) || ""));
        }
        return send(message);
      };
      await globalThis.__send({ type: "start", scope: "page", from: "start" });
      const deadline = Date.now() + 8000;
      let saw = "";
      while (Date.now() < deadline) {
        const snap = globalThis.__readAloud.reader.snapshot();
        if (snap.sentence && snap.sentence.includes("SENTENCETWO")) {
          saw = snap.sentence;
          if (globalThis.__published.some((line) => line.includes("SENTENCETWO"))) break;
        }
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      await globalThis.__send({ type: "stop" });
      return { saw, published: globalThis.__published, errors: globalThis.__errors.slice() };
    })()`);
    assert.equal(result.errors.length, 0, result.errors.join(" | "));
    assert.match(result.saw, /SENTENCETWO/, JSON.stringify(result));
    assert.ok(
      result.published.some((line) => line.includes("SENTENCETWO")),
      result.published.join(" | "),
    );
    assert.ok(result.published.length < 40, `published ${result.published.length} states`);
  });

  test("an opening state read still offers a stored position", async () => {
    if (skip) return;
    const page = await openReader();
    const result = await page.evaluate(`(async () => {
      const text = "The mill pond fills on the tide. ".repeat(30);
      const entry = globalThis.__readAloud.positions.entryFor({ text, charIndex: 500, title: "Ledger" });
      const key = location.href.split("#")[0];
      await chrome.storage.local.set({ readingPositions: { [key]: entry } });
      const state = await globalThis.__send({ type: "getState" });
      return { resume: state && state.resume, status: state && state.status };
    })()`);
    assert.equal(result.status, "idle");
    assert.ok(result.resume && result.resume.percent > 0.4, JSON.stringify(result));
  });

  test("stopping on its own drops a stored resume point", async () => {
    if (skip) return;
    const page = await openReader();
    const result = await page.evaluate(`(async () => {
      const text = "The mill pond fills on the tide. ".repeat(30);
      const entry = globalThis.__readAloud.positions.entryFor({ text, charIndex: 500, title: "Ledger" });
      const key = location.href.split("#")[0];
      await chrome.storage.local.set({ readingPositions: { [key]: entry } });
      const stopped = await globalThis.__send({ type: "stop" });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const stored = await chrome.storage.local.get("readingPositions");
      return { resume: stopped && stopped.resume, stored: stored.readingPositions || null };
    })()`);
    assert.equal(result.resume ?? null, null);
    assert.equal(result.stored == null || Object.keys(result.stored).length === 0, true);
  });

  test(STOP_RESUME_BUG, async () => {
    if (skip) return;
    const problems = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      const result = await page.evaluate(`(async () => {
        const text = "The mill pond fills on the tide. ".repeat(30);
        const entry = globalThis.__readAloud.positions.entryFor({ text, charIndex: 500, title: "Ledger" });
        const key = location.href.split("#")[0];
      await globalThis.__send({ type: "start", scope: "page", from: "start" });
      await new Promise((resolve) => setTimeout(resolve, 80));
      await chrome.storage.local.set({ readingPositions: { [key]: entry } });
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
        chrome.runtime.sendMessage = (message) => {
          if (message && message.type === "getPublicSettings") {
            return new Promise((resolve) => setTimeout(() => resolve(send(message)), 120));
          }
          return send(message);
        };
        const pending = globalThis.__send({ type: "getState" });
        await new Promise((resolve) => setTimeout(resolve, 30));
        const stopped = await globalThis.__send({ type: "stop" });
        const late = await pending;
        const stored = await chrome.storage.local.get("readingPositions");
        return {
          stopped: stopped && stopped.resume,
          late: late && late.resume,
          status: late && late.status,
          stored: stored.readingPositions || null,
        };
      })()`);
      if (result.late) problems.push(`run ${run} idle state still offered ${JSON.stringify(result.late)} after Stop`);
      if (result.status !== "idle") problems.push(`run ${run} late status ${result.status}`);
      const kept = result.stored && Object.keys(result.stored).length > 0;
      if (kept) problems.push(`run ${run} left the position in storage`);
    }
    assert.equal(problems.length, 0, problems.join("\n"));
  });

  test("the panel shows the sentence while a read is going and clears it when the read stops", async () => {
    if (skip) return;
    const page = await openPopup();
    const result = await page.evaluate(`(async () => {
      const deadline = Date.now() + 3000;
      while (!globalThis.__popupListener && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const before = document.getElementById("sentence")?.hidden ?? true;
      globalThis.__popupListener?.({
        type: "tabStateChanged",
        tabId: 2,
        state: {
          status: "playing",
          title: "Ledger",
          sentence: "SENTENCEONE the sluice was shut at dawn before the pond filled.",
          revision: 3,
          documentSeq: 1,
          chunkIndex: 0,
          chunkCount: 2,
          rate: 1,
          progress: 0.1,
        },
      });
      const until = Date.now() + 3000;
      while ((document.getElementById("status")?.dataset.state || "") !== "playing" && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const playing = {
        hidden: document.getElementById("sentence")?.hidden ?? true,
        text: document.getElementById("sentence")?.textContent || "",
      };
      globalThis.__popupListener?.({
        type: "tabStateChanged",
        tabId: 2,
        state: {
          status: "idle",
          title: "Ledger",
          sentence: "",
          revision: 4,
          documentSeq: 1,
          rate: 1,
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 30));
      return {
        before,
        playing,
        stoppedHidden: document.getElementById("sentence")?.hidden ?? true,
        stoppedText: document.getElementById("sentence")?.textContent || "",
      };
    })()`);
    assert.equal(result.before, true, JSON.stringify(result));
    assert.equal(result.playing.hidden, false, JSON.stringify(result));
    assert.match(result.playing.text, /SENTENCEONE/);
    assert.equal(result.stoppedHidden, true, JSON.stringify(result));
    assert.equal(result.stoppedText, "");
  });

  test("an opening state read still offers Continue", async () => {
    if (skip) return;
    const page = await openPopup();
    const result = await page.evaluate(`(async () => {
      const deadline = Date.now() + 3000;
      while (!(globalThis.__popupSends || []).some((item) => item.message?.type === "getTabState") && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const pull = (globalThis.__popupSends || []).find((item) => item.message?.type === "getTabState");
      pull?.resolve({
        ok: true,
        tabId: 2,
        state: { status: "idle", title: "Ledger", revision: 2, documentSeq: 1, resume: { percent: 0.24 }, chunkCount: 0, rate: 1 },
      });
      await new Promise((resolve) => setTimeout(resolve, 40));
      return {
        label: document.getElementById("toggle-label")?.textContent || "",
        resumeHidden: document.getElementById("resume")?.hidden ?? true,
        state: document.getElementById("status")?.dataset.state || "",
      };
    })()`);
    assert.equal(result.state, "idle", JSON.stringify(result));
    assert.equal(result.resumeHidden, false, JSON.stringify(result));
    assert.equal(result.label, "Continue page", JSON.stringify(result));
  });

  test("a state read that lands after Stop does not offer Continue", async () => {
    if (skip) return;
    const page = await openPopup();
    const result = await page.evaluate(`(async () => {
      const deadline = Date.now() + 3000;
      while (!globalThis.__popupListener && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      while (!(globalThis.__popupSends || []).some((item) => item.message?.type === "getTabState") && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      globalThis.__popupListener?.({
        type: "tabStateChanged",
        tabId: 2,
        state: { status: "idle", title: "Ledger", revision: 6, documentSeq: 1, resume: null, chunkCount: 0, rate: 1 },
      });
      const until = Date.now() + 3000;
      while ((document.getElementById("status")?.dataset.source || "") !== "live" && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const afterStop = document.getElementById("toggle-label")?.textContent || "";
      const pull = (globalThis.__popupSends || []).find((item) => item.message?.type === "getTabState");
      pull?.resolve({
        ok: true,
        tabId: 2,
        state: { status: "idle", title: "Ledger", revision: 6, documentSeq: 1, resume: { percent: 0.24 }, chunkCount: 0, rate: 1 },
      });
      await new Promise((resolve) => setTimeout(resolve, 40));
      return {
        afterStop,
        label: document.getElementById("toggle-label")?.textContent || "",
        resumeHidden: document.getElementById("resume")?.hidden ?? true,
        state: document.getElementById("status")?.dataset.state || "",
      };
    })()`);
    assert.equal(result.afterStop, "Read page", JSON.stringify(result));
    assert.equal(result.label, "Read page", JSON.stringify(result));
    assert.equal(result.resumeHidden, true, JSON.stringify(result));
    assert.equal(result.state, "idle", JSON.stringify(result));
  });

  test("a state read that resolves after a Stop click does not offer Continue", async () => {
    if (skip) return;
    const page = await openPopup();
    const result = await page.evaluate(`(async () => {
      const deadline = Date.now() + 3000;
      while (!globalThis.__popupListener && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      globalThis.__popupListener?.({
        type: "tabStateChanged",
        tabId: 2,
        state: { status: "playing", title: "Ledger", revision: 3, documentSeq: 1, chunkIndex: 1, chunkCount: 4, rate: 1, progress: 0.25 },
      });
      const until = Date.now() + 3000;
      while ((document.getElementById("status")?.dataset.state || "") !== "playing" && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      document.getElementById("stop").click();
      const pull = (globalThis.__popupSends || []).find((item) => item.message?.type === "getTabState");
      pull?.resolve({
        ok: true,
        tabId: 2,
        state: { status: "idle", title: "Ledger", revision: 9, documentSeq: 1, resume: { percent: 0.25 }, chunkCount: 0, rate: 1 },
      });
      await new Promise((resolve) => setTimeout(resolve, 40));
      const afterPull = document.getElementById("toggle-label")?.textContent || "";
      const stop = (globalThis.__popupSends || []).find((item) => item.message?.type === "control" && item.message.action === "stop");
      stop?.resolve({
        ok: true,
        tabId: 2,
        state: { status: "idle", title: "Ledger", revision: 4, documentSeq: 1, resume: null, chunkCount: 0, rate: 1 },
      });
      await new Promise((resolve) => setTimeout(resolve, 40));
      return {
        clicked: Boolean(stop),
        afterPull,
        label: document.getElementById("toggle-label")?.textContent || "",
        resumeHidden: document.getElementById("resume")?.hidden ?? true,
        state: document.getElementById("status")?.dataset.state || "",
      };
    })()`);
    assert.equal(result.clicked, true, JSON.stringify(result));
    assert.equal(result.afterPull, "Pause", JSON.stringify(result));
    assert.equal(result.label, "Read page", JSON.stringify(result));
    assert.equal(result.resumeHidden, true, JSON.stringify(result));
    assert.equal(result.state, "idle", JSON.stringify(result));
  });
});

const POPUP_STUB = `
  globalThis.__popupTabId = 2;
  globalThis.chrome = {
    runtime: {
      onMessage: { addListener(fn) { globalThis.__popupListener = fn; } },
      sendMessage(message) {
        return new Promise((resolve) => {
          (globalThis.__popupSends = globalThis.__popupSends || []).push({ message, resolve });
        });
      },
      openOptionsPage() {},
    },
    storage: {
      local: { get() { return Promise.resolve({}); }, set() { return Promise.resolve(); } },
      session: { get() { return Promise.resolve({}); } },
    },
    tabs: {
      query() { return Promise.resolve([{ id: globalThis.__popupTabId, url: "http://127.0.0.1/many", title: "Many sentences" }]); },
    },
  };
  globalThis.browser = globalThis.chrome;
`;

async function openPopup() {
  const page = await browser.open(`${popupOrigin}/popup/popup.html`, POPUP_STUB);
  pages.push(page);
  return page;
}

const JOIN_SENTENCE_BUG = "While the next part loads the panel names the next sentence";

const JOIN_LINES = Array.from({ length: 40 }, (_, index) => `<p>MARK${index}.</p>`).join("");

async function loadingGap(page) {
  return page.evaluate(`(async () => {
    document.body.innerHTML = ${JSON.stringify(`<article>${JOIN_LINES}</article>`)};
    globalThis.__errors.length = 0;
    globalThis.__mode = "slow-next";
    globalThis.__chunkChars = 200;
    globalThis.__synthDelay = 1800;
    globalThis.__synthCount = 0;
    globalThis.__send({ type: "start", scope: "page", from: "start" });
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const snap = globalThis.__readAloud.reader.snapshot();
      const highlight = CSS.highlights?.get?.("read-aloud-word");
      let word = "";
      if (highlight) for (const range of highlight) { word = range.toString(); break; }
      if (snap.status === "loading" && snap.chunkIndex >= 1 && word && snap.sentence) {
        return {
          status: snap.status,
          word,
          sentence: snap.sentence,
          chunkIndex: snap.chunkIndex,
          errors: globalThis.__errors.slice(),
          synth: globalThis.__synthCount,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    const snap = globalThis.__readAloud.reader.snapshot();
    return {
      status: snap.status,
      word: "",
      sentence: snap.sentence || "",
      chunkIndex: snap.chunkIndex,
      errors: globalThis.__errors.slice(),
      synth: globalThis.__synthCount,
    };
  })()`);
}

describe("sentence during the gap before the next part", { skip }, () => {
  test("a slow next part reaches loading with a word still highlighted", async () => {
    const page = await openReader();
    const seen = await loadingGap(page);
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.equal(seen.status, "loading", JSON.stringify(seen));
    assert.ok(seen.word, JSON.stringify(seen));
    assert.ok(seen.sentence, JSON.stringify(seen));
    assert.ok(seen.chunkIndex >= 1, JSON.stringify(seen));
  });

  test(JOIN_SENTENCE_BUG, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      results.push(await loadingGap(page));
    }
    const report = results.map((seen) => {
      const token = String(seen.word || "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      return {
        token,
        sentence: seen.sentence,
        agrees: Boolean(token) && String(seen.sentence).includes(token),
        status: seen.status,
        errors: seen.errors,
      };
    });
    assert.ok(
      report.every((seen) => seen.errors.length === 0 && seen.agrees),
      report.map((seen) => `highlight ${seen.token} panel ${seen.sentence}`).join(" | "),
    );
  });
});

/** A sentence line must not end on one half of a surrogate pair. */
function loneSurrogate(text) {
  const value = String(text || "");
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}

const CUT_EMOJI_BUG = "The sentence line splits an emoji in half";
const CUT_SENTENCE = `${"x".repeat(158)}🚀 ends later with CUTTOKEN.`;

async function spokenLine(page, html) {
  return page.evaluate(`(async () => {
    document.body.innerHTML = ${JSON.stringify(html)};
    globalThis.__errors.length = 0;
    globalThis.__chunkChars = 4000;
    globalThis.__send({ type: "start", scope: "page", from: "start" });
    const deadline = Date.now() + 4000;
    let snap = null;
    while (Date.now() < deadline) {
      snap = globalThis.__readAloud.reader.snapshot();
      if (snap.sentence && (snap.status === "playing" || snap.status === "paused" || snap.status === "loading")) {
        return { sentence: snap.sentence, status: snap.status, errors: globalThis.__errors.slice() };
      }
      if (snap.status === "error") break;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    snap = globalThis.__readAloud.reader.snapshot();
    return { sentence: snap?.sentence || "", status: snap?.status || "", errors: globalThis.__errors.slice() };
  })()`);
}

describe("sentence line at the panel width", { skip }, () => {
  test("a short sentence is shown whole", async () => {
    const page = await openReader();
    const seen = await spokenLine(page, "<article><p>SHORTTOKEN is a short sentence.</p></article>");
    assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
    assert.match(seen.sentence, /SHORTTOKEN/);
    assert.equal(loneSurrogate(seen.sentence), false);
  });

  test(CUT_EMOJI_BUG, async () => {
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await openReader();
      results.push(await spokenLine(page, `<article><p>${CUT_SENTENCE}</p></article>`));
    }
    for (const seen of results) {
      assert.equal(seen.errors.length, 0, seen.errors.join(" | "));
      assert.ok(seen.sentence.length > 40, JSON.stringify(seen));
      assert.equal(loneSurrogate(seen.sentence), false, seen.sentence);
      const kept = seen.sentence.endsWith("…") ? seen.sentence.slice(0, -1) : seen.sentence;
      assert.equal(CUT_SENTENCE.startsWith(kept), true, seen.sentence);
      if (kept.includes("\uD83D")) assert.ok(kept.includes("🚀"), seen.sentence);
    }
  });
});

const SLOT_BUG = "Struck words inside a shadow slot are read aloud";
const GLUE_BUG = "Struck spaces glue the words on either side";
const TINT_BUG = "The sentence highlight covers struck words";
const SLOT_PAD = "The keeper writes the tide in the ledger and checks the wheel. ".repeat(8);

async function extracted(html, setup = "") {
  const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js"]));
  pages.push(page);
  return page.evaluate(`(() => {
    document.body.innerHTML = ${JSON.stringify(html)};
    ${setup}
    const doc = globalThis.__readAloud.extract.extract("page");
    return doc ? doc.text : "";
  })()`);
}

describe("struck words", { skip }, () => {
  test("a light-dom strike is left unread and the words beside it stay apart", async () => {
    const text = await extracted(
      `<article><p>OUTSIDEA <s>GONEWORD retracted</s> OUTSIDEB stays.</p><p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("GONEWORD"), false, text);
    assert.equal(text.includes("OUTSIDEAOUTSIDEB"), false, text);
    assert.match(text, /OUTSIDEA\s+OUTSIDEB/);
  });

  test(SLOT_BUG, async () => {
    const setup = `
      for (const [id, html] of [["inslot", "<s><slot></slot></s>"], ["cssslot", '<div style="text-decoration: line-through"><slot></slot></div>']]) {
        document.getElementById(id).attachShadow({ mode: "open" }).innerHTML = html;
      }
    `;
    const html = `<article><div id="inslot">INSLOTTOKEN is assigned through a struck slot.</div><div id="cssslot">CSSSLOTTOKEN is assigned through a line-through wrapper.</div><p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      assert.equal(text.includes("INSLOTTOKEN"), false, text);
      assert.equal(text.includes("CSSSLOTTOKEN"), false, text);
    }
  });

  test(GLUE_BUG, async () => {
    const html = `<article><p>Please CALLSIDE<s> the retracted office line </s>AFTERSIDE about the wheel.</p><p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("CALLSIDEAFTERSIDE"), false, text);
      assert.match(text, /CALLSIDE\s+AFTERSIDE/);
    }
  });

  test("the spoken sentence leaves a strike in the middle unread", async () => {
    const text = await extracted(
      `<article><p>JUMPSECOND follows <s>JUMPOLD retracted words</s> and then JUMPKEPT remains.</p><p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("JUMPOLD"), false, text);
    assert.match(text, /JUMPSECOND/);
    assert.match(text, /JUMPKEPT/);
  });

  test(TINT_BUG, async () => {
    const html = `<article><p>JUMPSECOND follows <s>JUMPOLD retracted words</s> and then JUMPKEPT remains.</p><p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js", "align.js"]));
      pages.push(page);
      results.push(await page.evaluate(`(() => {
        document.body.innerHTML = ${JSON.stringify(html)};
        const doc = globalThis.__readAloud.extract.extract("page");
        const spans = globalThis.__readAloud.align.sentences(doc.text);
        const span = spans.find((item) => doc.text.slice(item.start, item.end).includes("JUMPKEPT"));
        const ranges = span ? globalThis.__readAloud.extract.rangesFor(doc, span.start, span.end) : [];
        const tint = ranges.map((range) => range.toString()).join("");
        const line = span ? doc.text.slice(span.start, span.end) : "";
        return { tint, line };
      })()`));
    }
    for (const seen of results) {
      assert.equal(seen.line.includes("JUMPOLD"), false, seen.line);
      assert.equal(seen.tint.includes("JUMPOLD"), false, seen.tint);
    }
  });
});

const FADE_GLUE_BUG = "A faded or hidden gap joins the words on either side";
const FADE_TINT_BUG = "The sentence highlight covers faded or hidden text";

async function highlighted(html, setup = "") {
  const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js", "align.js"]));
  pages.push(page);
  return page.evaluate(`(() => {
    document.body.innerHTML = ${JSON.stringify(html)};
    ${setup}
    const doc = globalThis.__readAloud.extract.extract("page");
    const text = doc ? doc.text : "";
    const spans = doc ? globalThis.__readAloud.align.sentences(text) : [];
    const tint = spans
      .map((span) => (globalThis.__readAloud.extract.rangesFor(doc, span.start, span.end) || []).map((range) => range.toString()).join(""))
      .join("\\n");
    return { text, tint };
  })()`);
}

describe("faded and hidden gaps", { skip }, () => {
  test("a visible sentence beside a faded phrase is still read", async () => {
    const text = await extracted(`<article><p>VISIBLEKEEP stays in the sentence beside the wheel.</p><p>${SLOT_PAD}</p></article>`);
    assert.match(text, /VISIBLEKEEP/);
  });

  test(FADE_GLUE_BUG, async () => {
    const light = `<article>
      <p><span>FADELEFT</span><span style="opacity:0"> FADESECRET hidden </span><span>FADERIGHT</span> end.</p>
      <p><span>HIDELEFT</span><span style="visibility:hidden"> HIDESECRET hidden </span><span>HIDERIGHT</span> end.</p>
      <p><span>FILTLEFT</span><span style="filter:opacity(0)"> FILTSECRET hidden </span><span>FILTRIGHT</span> end.</p>
      <p>${SLOT_PAD}</p>
    </article>`;
    const slotHtml = `<article><div id="host"><span slot="a">SLOTLEFT</span><span slot="m"> SLOTSECRET hidden </span><span slot="b">SLOTRIGHT</span></div><p>${SLOT_PAD}</p></article>`;
    const slotSetup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<slot name="a"></slot><slot name="m" style="visibility:hidden"></slot><slot name="b"></slot>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      results.push(await extracted(light));
      results.push(await extracted(slotHtml, slotSetup));
    }
    const problems = [];
    for (const [index, text] of results.entries()) {
      for (const token of ["FADESECRET", "HIDESECRET", "FILTSECRET", "SLOTSECRET"]) {
        if (text.includes(token)) problems.push(`${index} spoke ${token}`);
      }
      if (text.includes("FADELEFT")) {
        if (text.includes("FADELEFTFADERIGHT") || !/FADELEFT\s+FADERIGHT/.test(text)) problems.push(`${index} fade`);
        if (text.includes("HIDELEFTHIDERIGHT") || !/HIDELEFT\s+HIDERIGHT/.test(text)) problems.push(`${index} hide`);
        if (text.includes("FILTLEFTFILTRIGHT") || !/FILTLEFT\s+FILTRIGHT/.test(text)) problems.push(`${index} filter`);
      }
      if (text.includes("SLOTLEFT")) {
        if (text.includes("SLOTLEFTSLOTRIGHT") || !/SLOTLEFT\s+SLOTRIGHT/.test(text)) problems.push(`${index} slot`);
      }
    }
    assert.equal(problems.length, 0, problems.join(", "));
  });

  test("a plain sentence highlight is that sentence", async () => {
    const seen = await highlighted(`<article><p>PLAINTOKEN stays a plain sentence about the wheel.</p><p>${SLOT_PAD}</p></article>`);
    assert.match(seen.text, /PLAINTOKEN/);
    assert.match(seen.tint, /PLAINTOKEN/);
    assert.equal(seen.tint.includes("Pad 0"), seen.text.includes("Pad 0"));
  });

  test(FADE_TINT_BUG, async () => {
    const html = `<style>.sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}</style>
      <article>
        <p>OUTLEFT <span style="opacity:0">TINTSECRET hidden phrase</span> OUTRIGHT stays apart.</p>
        <p>Read <span class="sr">SRONLYTOKEN more about the wheel</span> this sentence continues.</p>
        <p><span>FADELEFT</span><span style="opacity:0"> FADESECRET hidden </span><span>FADERIGHT</span> end.</p>
        <p>${SLOT_PAD}</p>
      </article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await highlighted(html));
    const problems = [];
    for (const [index, seen] of results.entries()) {
      if (seen.text.includes("TINTSECRET") || seen.text.includes("SRONLYTOKEN") || seen.text.includes("FADESECRET")) {
        problems.push(`${index} spoke hidden`);
      }
      if (!/OUTLEFT\s+OUTRIGHT/.test(seen.text)) problems.push(`${index} glued apart`);
      if (seen.tint.includes("TINTSECRET")) problems.push(`${index} tint secret`);
      if (seen.tint.includes("SRONLYTOKEN")) problems.push(`${index} tint sr`);
      if (seen.tint.includes("FADESECRET")) problems.push(`${index} tint fade`);
      if (!seen.tint.includes("OUTLEFT") || !seen.tint.includes("OUTRIGHT")) problems.push(`${index} tint dropped words`);
    }
    assert.equal(problems.length, 0, problems.join(", "));
  });
});

const BREAK_BUG = "A faded or hidden line break joins the words on either side";
const CLEAR_GAP_BUG = "Text that still occupies the line but paints nothing joins the words beside it";
const CLEAR_TINT_BUG = "The sentence highlight covers text that paints nothing but still occupies the line";

function linesStayApart(text, left, right) {
  if (!text.includes(left) || !text.includes(right)) return false;
  if (text.includes(`${left}${right}`)) return false;
  return text.includes(`${left}\n${right}`);
}

describe("hidden line breaks and unpainted gaps", { skip }, () => {
  test("a visible line break keeps the two lines apart", async () => {
    const text = await extracted(`<article><p>BRKEEPONE<br>BRKEEPTWO stays on the next line.</p><p>${SLOT_PAD}</p></article>`);
    assert.equal(text.includes("BRKEEPONEBRKEEPTWO"), false, text);
    assert.equal(linesStayApart(text, "BRKEEPONE", "BRKEEPTWO"), true, text);
  });

  test("a break or a gap the page removed does not split the line", async () => {
    const text = await extracted(`<article>
      <p>GONEONE<br style="display:none">GONETWO stays.</p>
      <p><span>NONELEFT</span><span style="display:none"> NONESECRET gone </span><span>NONERIGHT</span> end.</p>
      <p><span>ZEROLEFT</span><span style="font-size:0"> ZEROSECRET gone </span><span>ZERORIGHT</span> end.</p>
      <p>${SLOT_PAD}</p>
    </article>`);
    assert.equal(linesStayApart(text, "GONEONE", "GONETWO"), false, text);
    assert.equal(text.includes("NONESECRET"), false, text);
    assert.equal(text.includes("ZEROSECRET"), false, text);
    assert.match(text, /NONELEFTNONERIGHT/);
    assert.match(text, /ZEROLEFTZERORIGHT/);
  });

  test(BREAK_BUG, async () => {
    const light = `<article>
      <p>LINEONE<br style="visibility:hidden">LINETWO stays.</p>
      <p>FADEONE<br style="opacity:0">FADETWO stays.</p>
      <p>FILTERONE<br style="filter:opacity(0)">FILTERTWO stays.</p>
      <p>SPANONE<span style="opacity:0"><br></span>SPANTWO stays.</p>
      <p>VISONE<span style="visibility:hidden"><br></span>VISTWO stays.</p>
      <p>SPACEONE <br style="visibility:hidden"> SPACETWO stays.</p>
      <p>${SLOT_PAD}</p>
    </article>`;
    const shadowHtml = `<article><div id="host"><span slot="a">SHONE</span><br slot="b"><span slot="c">SHTWO stays.</span></div><p>${SLOT_PAD}</p></article>`;
    const shadowSetup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<p><slot name="a"></slot><span style="opacity:0"><slot name="b"></slot></span><slot name="c"></slot></p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      results.push(await extracted(light));
      results.push(await extracted(shadowHtml, shadowSetup));
    }
    const problems = [];
    for (const [index, text] of results.entries()) {
      if (text.includes("LINEONE") && !linesStayApart(text, "LINEONE", "LINETWO")) problems.push(`${index} hide`);
      if (text.includes("FADEONE") && !linesStayApart(text, "FADEONE", "FADETWO")) problems.push(`${index} fade`);
      if (text.includes("FILTERONE") && !linesStayApart(text, "FILTERONE", "FILTERTWO")) problems.push(`${index} filter`);
      if (text.includes("SPANONE") && !linesStayApart(text, "SPANONE", "SPANTWO")) problems.push(`${index} span`);
      if (text.includes("VISONE") && !linesStayApart(text, "VISONE", "VISTWO")) problems.push(`${index} vis`);
      if (text.includes("SPACEONE") && !linesStayApart(text, "SPACEONE", "SPACETWO")) problems.push(`${index} space`);
      if (text.includes("SHONE") && !linesStayApart(text, "SHONE", "SHTWO")) problems.push(`${index} shadow`);
    }
    assert.equal(problems.length, 0, problems.join(", "));
  });

  test("a visible sentence beside a transparent paragraph is still read", async () => {
    const text = await extracted(`<article><p>OPAQUEKEEP stays in the sentence beside the wheel.</p><p style="color:transparent">HIDDENTOKEN transparent</p><p>${SLOT_PAD}</p></article>`);
    assert.match(text, /OPAQUEKEEP/);
    assert.equal(text.includes("HIDDENTOKEN"), false, text);
  });

  test(CLEAR_GAP_BUG, async () => {
    const html = `<article>
      <p><span>CLEARLEFT</span><span style="color:transparent"> CLEARSECRET hidden </span><span>CLEARRIGHT</span> end.</p>
      <p><span>ALPHALEFT</span><span style="color:rgba(0,0,0,0)"> ALPHASECRET hidden </span><span>ALPHARIGHT</span> end.</p>
      <p style="background:#fff"><span>INKLEFT</span><span style="color:#fff"> INKSECRET hidden </span><span>INKRIGHT</span> end.</p>
      <p><span>FILLLEFT</span><span style="color:#111;-webkit-text-fill-color:transparent"> FILLSECRET hidden </span><span>FILLRIGHT</span> end.</p>
      <p>${SLOT_PAD}</p>
    </article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    const problems = [];
    for (const [index, text] of results.entries()) {
      for (const token of ["CLEARSECRET", "ALPHASECRET", "INKSECRET", "FILLSECRET"]) {
        if (text.includes(token)) problems.push(`${index} spoke ${token}`);
      }
      if (text.includes("CLEARLEFTCLEARRIGHT") || !/CLEARLEFT\s+CLEARRIGHT/.test(text)) problems.push(`${index} clear`);
      if (text.includes("ALPHALEFTALPHARIGHT") || !/ALPHALEFT\s+ALPHARIGHT/.test(text)) problems.push(`${index} alpha`);
      if (text.includes("INKLEFTINKRIGHT") || !/INKLEFT\s+INKRIGHT/.test(text)) problems.push(`${index} ink`);
      if (text.includes("FILLLEFTFILLRIGHT") || !/FILLLEFT\s+FILLRIGHT/.test(text)) problems.push(`${index} fill`);
    }
    assert.equal(problems.length, 0, problems.join(", "));
  });

  test("a plain sentence beside unpainted text is still that sentence", async () => {
    const seen = await highlighted(`<article><p>PLAINTOKEN stays a plain sentence about the wheel.</p><p>${SLOT_PAD}</p></article>`);
    assert.match(seen.text, /PLAINTOKEN/);
    assert.match(seen.tint, /PLAINTOKEN/);
  });

  test(CLEAR_TINT_BUG, async () => {
    const html = `<article>
      <p><span>CLEARLEFT</span><span style="color:transparent"> CLEARSECRET hidden </span><span>CLEARRIGHT</span> end.</p>
      <p><span>ALPHALEFT</span><span style="color:rgba(0,0,0,0)"> ALPHASECRET hidden </span><span>ALPHARIGHT</span> end.</p>
      <p style="background:#fff"><span>INKLEFT</span><span style="color:#fff"> INKSECRET hidden </span><span>INKRIGHT</span> end.</p>
      <p><span>FILLLEFT</span><span style="color:#111;-webkit-text-fill-color:transparent"> FILLSECRET hidden </span><span>FILLRIGHT</span> end.</p>
      <p>${SLOT_PAD}</p>
    </article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await highlighted(html));
    const problems = [];
    for (const [index, seen] of results.entries()) {
      for (const token of ["CLEARSECRET", "ALPHASECRET", "INKSECRET", "FILLSECRET"]) {
        if (seen.text.includes(token)) problems.push(`${index} spoke ${token}`);
        if (seen.tint.includes(token)) problems.push(`${index} tint ${token}`);
      }
      if (!seen.tint.includes("CLEARLEFT") || !seen.tint.includes("CLEARRIGHT")) problems.push(`${index} tint dropped words`);
    }
    assert.equal(problems.length, 0, problems.join(", "));
  });
});

const GENERATED_BREAK_BUG = "A generated line break joins the two lines";
const WHITE_LABEL_BUG = "A white on white label is spoken";

describe("line breaks and labels from the 20261218 fuzz", { skip }, () => {
  test("a light-dom line break still splits the sentence", async () => {
    const text = await extracted(`<article><p>PLAINLEFT<br>PLAINRIGHT stays.</p><p>${SLOT_PAD}</p></article>`);
    assert.match(text, /PLAINLEFT\s*\n\s*PLAINRIGHT/);
    assert.equal(text.includes("PLAINLEFTPLAINRIGHT"), false, text.slice(0, 180));
  });

  test(GENERATED_BREAK_BUG, async () => {
    const html = `<article><style>.split::before { content: "\\A"; white-space: pre; }</style><p>GENLEFT<span class="split"></span>GENRIGHT stays.</p><p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("GENLEFTGENRIGHT"), false, text.slice(0, 220));
      assert.match(text, /GENLEFT\s*\n\s*GENRIGHT/);
    }
  });

  test("a generated break on either side, or a block box, still splits", async () => {
    const styled = `<article><style>
      .a::before { content: "\\A"; white-space: pre-line; }
      .b::before { content: "\\A"; white-space: pre-wrap; }
      .c::after { content: "\\A"; white-space: pre; }
      .d::before { content: "\\A"; display: block; }
      .e::before { content: ""; display: block; }
      .f::before { content: "BLOCKLABEL"; display: block; }
      .g::before { content: "\\A"; white-space: pre; display: none; }
      .h::before { content: "\\A"; white-space: normal; }
    </style>
      <p>LINELEFT<span class="a"></span>LINERIGHT stays.</p>
      <p>WRAPLEFT<span class="b"></span>WRAPRIGHT stays.</p>
      <p>AFTERLEFT<span class="c"></span>AFTERRIGHT stays.</p>
      <p>BLOCKLEFT<span class="d"></span>BLOCKRIGHT stays.</p>
      <p>EMPTYLEFT<span class="e"></span>EMPTYRIGHT stays.</p>
      <p>WORDLEFT<span class="f"></span>WORDRIGHT stays.</p>
      <p>GONELEFT<span class="g"></span>GONERIGHT stays.</p>
      <p>NORMLEFT<span class="h"></span>NORMRIGHT stays.</p>
      <p>${SLOT_PAD}</p>
    </article>`;
    const text = await extracted(styled);
    const problems = [];
    for (const [left, right] of [
      ["LINELEFT", "LINERIGHT"],
      ["WRAPLEFT", "WRAPRIGHT"],
      ["AFTERLEFT", "AFTERRIGHT"],
      ["BLOCKLEFT", "BLOCKRIGHT"],
      ["EMPTYLEFT", "EMPTYRIGHT"],
    ]) {
      if (text.includes(`${left}${right}`) || !new RegExp(`${left}\\s*\\n\\s*${right}`).test(text)) {
        problems.push(`${left} ${right}`);
      }
    }
    if (!/WORDLEFT\s*\n\s*BLOCKLABEL\s*\n\s*WORDRIGHT/.test(text)) problems.push("block label");
    if (/GONELEFT\s*\n\s*GONERIGHT/.test(text)) problems.push("display none split");
    if (/NORMLEFT\s*\n\s*NORMRIGHT/.test(text)) problems.push("collapsed newline split");
    assert.equal(problems.length, 0, `${problems.join(", ")} :: ${text.slice(0, 500)}`);
  });

  test(WHITE_LABEL_BUG, async () => {
    const html = `<article><style>p.lab { background: #fff; } p.lab::after { content: " WHITELABEL"; color: #fff; }</style><p class="lab">BEFOREWORD stays.</p><p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("WHITELABEL"), false, text.slice(0, 220));
      assert.match(text, /BEFOREWORD/);
    }
  });

  test("a skipped pseudo keeps the word boundary and stops the sentence highlight", async () => {
    const html = `<article><style>
      p { background: #fff; }
      .hid::before { content: " WHITELABEL"; color: #fff; }
      .fade::after { content: " OPSECRET"; opacity: 0; }
      .fill::before { content: " FILLSECRET"; color: #111; -webkit-text-fill-color: transparent; }
      .keep::before { content: "KEEPLABEL "; }
      .badge::before { content: "BADGELABEL"; color: #fff; background: #111; padding: 0 4px; }
      p.grad { background-image: linear-gradient(#c0392b, #2980b9); }
      p.grad::after { content: " GRADLABEL"; color: #fff; }
    </style>
      <p>EDGELEFT<span class="hid"></span>EDGERIGHT stays on the line.</p>
      <p>OPLEFT<span class="fade"></span>OPRIGHT stays on the line.</p>
      <p>FILLLEFT<span class="fill"></span>FILLRIGHT stays on the line.</p>
      <p class="keep">KEEPWORD stays with its label.</p>
      <p class="badge">BADGEWORD stays with its chip.</p>
      <p class="grad">GRADWORD stays on the gradient.</p>
      <p>${SLOT_PAD}</p>
    </article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) {
      const page = await browser.open(fixtureUrl("article.html"), contentBundle(["util.js", "extract.js", "align.js"]));
      pages.push(page);
      results.push(await page.evaluate(`(() => {
        document.body.innerHTML = ${JSON.stringify(html)};
        const doc = globalThis.__readAloud.extract.extract("page");
        const text = doc ? doc.text : "";
        const spans = doc ? globalThis.__readAloud.align.sentences(text) : [];
        const sentence = spans.find((item) => text.slice(item.start, item.end).includes("EDGERIGHT"));
        const ranges = sentence ? globalThis.__readAloud.extract.rangesFor(doc, sentence.start, sentence.end) : [];
        return { text, parts: ranges.map((range) => range.toString()) };
      })()`));
    }
    const problems = [];
    for (const [index, seen] of results.entries()) {
      for (const token of ["WHITELABEL", "OPSECRET", "FILLSECRET"]) {
        if (seen.text.includes(token)) problems.push(`${index} spoke ${token}`);
      }
      if (seen.text.includes("EDGELEFTEDGERIGHT") || !/EDGELEFT\s+EDGERIGHT/.test(seen.text)) problems.push(`${index} edge`);
      if (seen.text.includes("OPLEFTOFRIGHT") || !/OPLEFT\s+OPRIGHT/.test(seen.text)) problems.push(`${index} opacity`);
      if (seen.text.includes("FILLLEFTFILLRIGHT") || !/FILLLEFT\s+FILLRIGHT/.test(seen.text)) problems.push(`${index} fill`);
      if (!seen.text.includes("KEEPLABEL") || !seen.text.includes("BADGELABEL") || !seen.text.includes("GRADLABEL")) {
        problems.push(`${index} dropped a visible label`);
      }
      const left = seen.parts.some((part) => part.includes("EDGELEFT") && !part.includes("EDGERIGHT"));
      const right = seen.parts.some((part) => part.includes("EDGERIGHT") && !part.includes("EDGELEFT"));
      if (!left || !right) problems.push(`${index} tint ${seen.parts.join(" | ")}`);
    }
    assert.equal(problems.length, 0, problems.join(", "));
  });
});

const CHIP_BUG = "A white label on a dark oklch or color chip is not spoken";
const HIDDEN_LABEL_BUG = "A generated label hidden by a filter, mask, or clip is spoken";
const CITE_GAP_BUG = "A citation that paints nothing joins the words beside it";
const FLOW_BUG = "An out-of-flow generated label splits the sentence";

describe("labels from the 20261219 fuzz", { skip }, () => {
  test("a white label on a dark rgb chip is spoken", async () => {
    const text = await extracted(
      `<article><style>.rgb::before { content: "RGBLABEL"; color: #fff; background: #111; padding: 0 6px; }</style><p>RGBWORD <span class="rgb"></span> stays.</p><p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /RGBLABEL/);
  });

  test(CHIP_BUG, async () => {
    const html = `<article><style>
      .ok::before { content: "OKLCHLABEL"; color: #fff; background: oklch(0.25 0 0); padding: 0 6px; }
      .mix::before { content: "MIXLABEL"; color: white; background: color-mix(in srgb, black 90%, white); padding: 0 6px; }
    </style><p>OKLCHWORD <span class="ok"></span> stays.</p><p>MIXWORD <span class="mix"></span> stays.</p><p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.match(text, /OKLCHLABEL/);
      assert.match(text, /MIXLABEL/);
    }
  });

  test("an opacity zero label is left unspoken", async () => {
    const text = await extracted(
      `<article><style>.op::before { content: " OPSECRET"; opacity: 0; }</style><p>OPLEFT<span class="op"></span>OPRIGHT stays.</p><p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("OPSECRET"), false, text.slice(0, 180));
    assert.match(text, /OPLEFT\s+OPRIGHT/);
  });

  test(HIDDEN_LABEL_BUG, async () => {
    const html = `<article><style>
      .filt::before { content: " FILTERSECRET"; filter: opacity(0); }
      .mask::before { content: " MASKSECRET"; mask-image: linear-gradient(transparent, transparent); -webkit-mask-image: linear-gradient(transparent, transparent); }
      .clip::before { content: " CLIPSECRET"; clip-path: inset(50%); }
    </style>
      <p>FILTLEFT<span class="filt"></span>FILTRIGHT stays.</p>
      <p>MASKLEFT<span class="mask"></span>MASKRIGHT stays.</p>
      <p>CLIPLEFT<span class="clip"></span>CLIPRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("FILTERSECRET"), false, text.slice(0, 240));
      assert.equal(text.includes("MASKSECRET"), false, text.slice(0, 240));
      assert.equal(text.includes("CLIPSECRET"), false, text.slice(0, 240));
      assert.match(text, /FILTLEFT\s+FILTRIGHT/);
    }
  });

  test("a visible citation leaves the words apart", async () => {
    const text = await extracted(
      `<article><style>.vis::after { content: "[1]"; }</style><p>CITEVLEFT<span class="vis"></span>CITEVRIGHT stays.</p><p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("[1]"), false, text.slice(0, 180));
    assert.match(text, /CITEVLEFT\s+CITEVRIGHT/);
  });

  test(CITE_GAP_BUG, async () => {
    const html = `<article><style>p { background: #fff; } .bare::before { content: "[1]"; color: #fff; background: #fff; }</style><p>CITELEFT<span class="bare"></span>CITERIGHT stays.</p><p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("CITELEFTCITERIGHT"), false, text.slice(0, 180));
      assert.match(text, /CITELEFT\s+CITERIGHT/);
    }
  });

  test("an in-flow block label splits and an absolute element does not", async () => {
    const text = await extracted(
      `<article><style>.block::before { content: "BLOCKNOTE"; display: block; } .elem { position: absolute; }</style><p>BLOCKLEFT<span class="block"></span>BLOCKRIGHT stays.</p><p>ELEMLEFT <span class="elem">ELEMNOTE</span> ELEMRIGHT stays.</p><p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /BLOCKLEFT\s*\n\s*BLOCKNOTE\s*\n\s*BLOCKRIGHT/);
    assert.equal(/ELEMLEFT\s*\n/.test(text), false, text.slice(0, 240));
    assert.match(text, /ELEMNOTE/);
  });

  test(FLOW_BUG, async () => {
    const html = `<article><style>
      .abs::before { content: "ABSNOTE"; position: absolute; }
      .fix::before { content: "FIXNOTE"; position: fixed; }
      .float::before { content: "FLOATNOTE"; float: left; }
    </style>
      <p>ABSLEFT<span class="abs"></span>ABSRIGHT stays.</p>
      <p>FIXLEFT<span class="fix"></span>FIXRIGHT stays.</p>
      <p>FLOATLEFT<span class="float"></span>FLOATRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(/ABSLEFT\s*\n/.test(text), false, text.slice(0, 300));
      assert.match(text, /ABSLEFT\s+ABSNOTE\s+ABSRIGHT/);
      assert.equal(/FIXLEFT\s*\n/.test(text), false, text.slice(0, 300));
      assert.match(text, /FIXLEFT\s+FIXNOTE\s+FIXRIGHT/);
      assert.equal(/FLOATLEFT\s*\n/.test(text), false, text.slice(0, 300));
      assert.match(text, /FLOATLEFT\s+FLOATNOTE\s+FLOATRIGHT/);
    }
  });
});

const FLAT_LABEL_BUG = "A generated label scaled away, parked off the page, or clipped to an empty box is spoken";
const ZERO_CLIP_BUG = "A zero-area path() or percentage polygon is still read aloud";
const MISSING_ALPHA_BUG = "Text colored with a missing alpha is spoken";

describe("labels and colors from the 20261220 fuzz", { skip }, () => {
  test("an element scaled away or parked off the page is left unread", async () => {
    const text = await extracted(
      `<article><style>
        .elscale { display: inline-block; transform: scale(0); transform-origin: left top; }
        .elpark { position: absolute; left: -9999px; }
      </style>
      <p><span class="elscale">ELSCALEWORD</span> ELSCALESEEN stays.</p>
      <p>ELPARKLEFT<span class="elpark">ELPARKWORD</span>ELPARKRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("ELSCALEWORD"), false, text.slice(0, 240));
    assert.equal(text.includes("ELPARKWORD"), false, text.slice(0, 240));
    assert.match(text, /ELSCALESEEN/);
  });

  test(FLAT_LABEL_BUG, async () => {
    const html = `<article><style>
      .scale::before { content: "SCALEWORD"; display: inline-block; transform: scale(0); transform-origin: left top; }
      .sprop::before { content: "SCALEPWORD"; display: inline-block; scale: 0; }
      .rot::before { content: "ROTATEWORD"; display: inline-block; rotate: x 90deg; }
      .park::before { content: "PARKEDWORD"; position: absolute; left: -9999px; }
      .sr::before { content: "SRONLYWORD"; position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
      .zero::before { content: " ZEROBOX"; display: inline-block; width: 0; height: 0; overflow: hidden; }
      .vis::before { content: "VISNOTE"; position: absolute; }
      .box { position: relative; }
      .inbox::before { content: "INBOXNOTE"; position: absolute; left: 8px; top: 4px; }
      .out::before { content: "OUTPARK"; position: absolute; left: -9999px; }
    </style>
      <p>SCALELEFT<span class="scale"></span>SCALERIGHT stays.</p>
      <p>SPROPLEFT<span class="sprop"></span>SPROPRIGHT stays.</p>
      <p>ROTLEFT<span class="rot"></span>ROTRIGHT stays.</p>
      <p>PARKLEFT<span class="park"></span>PARKRIGHT stays.</p>
      <p>SRLEFT<span class="sr"></span>SRRIGHT stays.</p>
      <p>ZEROLEFT<span class="zero"></span>ZERORIGHT stays.</p>
      <p>VISLEFT<span class="vis"></span>VISRIGHT stays.</p>
      <div class="box">
        <p>BOXLEFT<span class="inbox"></span>BOXRIGHT stays.</p>
        <p>OUTLEFT<span class="out"></span>OUTRIGHT stays.</p>
      </div>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"SHADOWPARK";position:absolute;left:-9999px}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';`;
    const between = (text, left, right) => {
      const at = text.indexOf(left);
      if (at < 0) return null;
      const rest = text.slice(at + left.length);
      const next = rest.indexOf(right);
      return next < 0 ? null : rest.slice(0, next);
    };
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["SCALEWORD", "SCALEPWORD", "ROTATEWORD", "PARKEDWORD", "SRONLYWORD", "ZEROBOX", "SHADOWPARK", "OUTPARK"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
      for (const [left, right] of [["SCALELEFT", "SCALERIGHT"], ["SPROPLEFT", "SPROPRIGHT"], ["ROTLEFT", "ROTRIGHT"]]) {
        const gap = between(text, left, right);
        assert.equal(gap !== null && /\s/u.test(gap) && !gap.includes("\n"), true, `${left} ${JSON.stringify(gap)}`);
      }
      assert.match(text, /PARKLEFTPARKRIGHT/);
      assert.match(text, /SRLEFTSRRIGHT/);
      assert.match(text, /ZEROLEFTZERORIGHT/);
      assert.match(text, /SHLEFTSHRIGHT/);
      assert.match(text, /OUTLEFTOUTRIGHT/);
      const vis = between(text, "VISLEFT", "VISRIGHT");
      assert.match(text, /VISLEFT\s+VISNOTE\s+VISRIGHT/);
      assert.equal(vis !== null && !vis.includes("\n"), true, vis);
      assert.match(text, /BOXLEFT\s+INBOXNOTE\s+BOXRIGHT/);
    }
  });

  test("a zero circle and a pixel polygon stay unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .circle::before { content: " CIRCLE0"; clip-path: circle(0); }
        .px::before { content: " POLY0"; clip-path: polygon(0px 0px, 0px 0px, 0px 0px); }
        .full { clip-path: polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%); }
      </style>
      <p>CIRCLEFT<span class="circle"></span>CIRCRIGHT stays.</p>
      <p>PXLEFT<span class="px"></span>PXRIGHT stays.</p>
      <p class="full">FULLPOLY stays visible on the page.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("CIRCLE0"), false, text.slice(0, 240));
    assert.equal(text.includes("POLY0"), false, text.slice(0, 240));
    assert.match(text, /FULLPOLY/);
    assert.match(text, /CIRCLEFT\s+CIRCRIGHT/);
  });

  test(ZERO_CLIP_BUG, async () => {
    const html = `<article><style>
      .path::before { content: " PATHWORD"; clip-path: path("M0 0 Z"); }
      .cover::before { content: " PATHCOVER"; clip-path: path("M0 0 L40 0 L40 20 Z"); }
      .polyp::before { content: " POLYPCT"; clip-path: polygon(0% 0%, 0% 0%, 0% 0%); }
      .line { clip-path: polygon(0% 0%, 100% 0%, 0% 0%); }
      .elpath { clip-path: path("M0 0 Z"); }
      .elpoly { clip-path: polygon(0% 0%, 0% 0%, 0% 0%); }
    </style>
      <p>PATHLEFT<span class="path"></span>PATHRIGHT stays.</p>
      <p>COVERLEFT<span class="cover"></span>COVERRIGHT stays.</p>
      <p>POLYLEFT<span class="polyp"></span>POLYRIGHT stays.</p>
      <p class="line">LINEPOLY should vanish from the page.</p>
      <p class="elpath">ELPATHWORD should vanish from the page.</p>
      <p class="elpoly">ELPOLYWORD should vanish from the page.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      for (const token of ["PATHWORD", "POLYPCT", "LINEPOLY", "ELPATHWORD", "ELPOLYWORD"]) {
        assert.equal(text.includes(token), false, text.slice(0, 320));
      }
      assert.match(text, /PATHCOVER/);
    }
  });

  test("a zero alpha oklch color is left unread", async () => {
    const text = await extracted(
      `<article><style>.zero { color: oklch(0.2 0 0 / 0); } .ink { color: oklch(0.2 0 0); }</style>
      <p class="zero">CLEARZERO the transparent line is not on the page.</p>
      <p class="ink">OPAQUEWORD the keeper writes the ledger.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("CLEARZERO"), false, text.slice(0, 240));
    assert.match(text, /OPAQUEWORD/);
  });

  test(MISSING_ALPHA_BUG, async () => {
    const html = `<article><style>
      .none { color: color(srgb 0 0 0 / none); }
      .ok { color: oklch(0.2 0 0 / none); }
      .lab { color: lab(20 0 0 / none); }
      .rgb { color: rgb(0 0 0 / none); }
    </style>
      <p class="none">CLEARNONE the sluice was shut before the pond filled.</p>
      <p class="ok">CLEAROKNONE the brake was checked before the tide.</p>
      <p class="lab">CLEARLABNONE the wheel was greased before dawn.</p>
      <p class="rgb">CLEARRGBNONE the ledger was closed after the tide.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      for (const token of ["CLEARNONE", "CLEAROKNONE", "CLEARLABNONE", "CLEARRGBNONE"]) {
        assert.equal(text.includes(token), false, text.slice(0, 320));
      }
    }
  });
});

const ROUND_CLIP_BUG = "A closed clip with a rounded corner is still read aloud";
const SHAPE_CLIP_BUG = "A zero-area shape() clip is still read aloud";
const SVG_CLIP_BUG = "A zero-area SVG clip is still read aloud";
const CURVE_CLIP_BUG = "A zero-area curve in path() is still read aloud";
const TRANSLATE_LABEL_BUG = "A generated label translated off the page is spoken";
const AXIS_CLIP_BUG = "A generated label clipped on one axis is spoken";
const INDENT_LABEL_BUG = "A generated label indented out of its clip is spoken";
const EMPTY_MASK_BUG = "A mask that covers nothing is still read aloud";

function betweenWords(text, left, right) {
  const at = text.indexOf(left);
  if (at < 0) return null;
  const rest = text.slice(at + left.length);
  const next = rest.indexOf(right);
  return next < 0 ? null : rest.slice(0, next);
}

describe("clips and masks from the 20261221 fuzz", { skip }, () => {
  test("a plain inset and a zero circle stay unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .plain { clip-path: inset(50%); }
        .open { clip-path: inset(8% round 8px); }
        .circle::before { content: " CIRCLE0"; clip-path: circle(0); }
      </style>
      <p class="plain">INSETPLAIN vanishes with no corner.</p>
      <p class="open">OPENROUND stays visible inside the rounded inset.</p>
      <p>CIRCLEFT<span class="circle"></span>CIRCRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("INSETPLAIN"), false, text.slice(0, 240));
    assert.equal(text.includes("CIRCLE0"), false, text.slice(0, 240));
    assert.match(text, /OPENROUND/);
    assert.match(text, /CIRCLEFT\s+CIRCRIGHT/);
  });

  test(ROUND_CLIP_BUG, async () => {
    const html = `<article><style>
      .inset { clip-path: inset(50% round 8px); }
      .round::before { content: " PSINSETRND"; clip-path: inset(50% round 8px); }
      .rect { clip-path: rect(0px 0px 0px 0px round 8px); }
      .rectp::before { content: " PSRECTRND"; clip-path: rect(0px 0px 0px 0px round 8px); }
      .xy { clip-path: xywh(0px 0px 0px 0px round 8px); }
    </style>
      <p class="inset">INSETROUND vanishes from the page.</p>
      <p>RNDLEFT<span class="round"></span>RNDRIGHT stays.</p>
      <p class="rect">RECTROUND vanishes from the page.</p>
      <p>RRECTLEFT<span class="rectp"></span>RRECTRIGHT stays.</p>
      <p class="xy">XYWHRND vanishes from the page.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:" SHADOWRND";clip-path:inset(50% round 8px)}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["INSETROUND", "PSINSETRND", "RECTROUND", "PSRECTRND", "XYWHRND", "SHADOWRND"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
      assert.match(text, /RNDLEFT\s+RNDRIGHT/);
    }
  });

  test("a covering shape stays spoken", async () => {
    const text = await extracted(
      `<article><style>
        .full { clip-path: shape(from 0% 0%, line to 100% 0%, line to 100% 100%, line to 0% 100%, close); }
        .path::before { content: " PATHWORD"; clip-path: path("M0 0 Z"); }
      </style>
      <p class="full">SHAPEFULL stays inside the covering shape.</p>
      <p>PATHLEFT<span class="path"></span>PATHRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /SHAPEFULL/);
    assert.equal(text.includes("PATHWORD"), false, text.slice(0, 240));
  });

  test(SHAPE_CLIP_BUG, async () => {
    const html = `<article><style>
      .shape { clip-path: shape(from 0px 0px, line to 0px 0px, close); }
      .ps::before { content: " PSSHAPE"; clip-path: shape(from 0px 0px, line to 0px 0px, close); }
    </style>
      <p class="shape">SHAPEWORD vanishes from the page.</p>
      <p>SHLEFT<span class="ps"></span>SHRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("SHAPEWORD"), false, text.slice(0, 240));
      assert.equal(text.includes("PSSHAPE"), false, text.slice(0, 240));
    }
  });

  test("a covering svg clip stays spoken", async () => {
    const text = await extracted(
      `<article>
      <svg width="0" height="0"><defs><clipPath id="fclip"><rect width="800" height="200"/></clipPath></defs></svg>
      <style>
        .full { clip-path: url(#fclip); }
        .circle::before { content: " CIRCLE0"; clip-path: circle(0); }
      </style>
      <p class="full">URLFULL stays inside the covering clip.</p>
      <p>CIRCLEFT<span class="circle"></span>CIRCRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /URLFULL/);
    assert.equal(text.includes("CIRCLE0"), false, text.slice(0, 240));
  });

  test(SVG_CLIP_BUG, async () => {
    const html = `<article>
      <svg width="0" height="0"><defs><clipPath id="zclip"><rect width="0" height="0"/></clipPath></defs></svg>
      <style>
        .url { clip-path: url(#zclip); }
        .ps::before { content: " PSURLCLIP"; clip-path: url(#zclip); }
      </style>
      <p class="url">URLCLIP vanishes from the page.</p>
      <p>URLLEFT<span class="ps"></span>URLRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("URLCLIP"), false, text.slice(0, 240));
      assert.equal(text.includes("PSURLCLIP"), false, text.slice(0, 240));
    }
  });

  test("a curve that encloses area stays spoken", async () => {
    const text = await extracted(
      `<article><style>
        .ok { clip-path: path("M0 20 C 40 -20, 80 60, 120 20 L 120 40 C 80 80, 40 0, 0 40 Z"); }
        .line::before { content: " PATHWORD"; clip-path: path("M0 0 Z"); }
      </style>
      <p class="ok">CURVEOK stays inside the curved clip.</p>
      <p>PATHLEFT<span class="line"></span>PATHRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /CURVEOK/);
    assert.equal(text.includes("PATHWORD"), false, text.slice(0, 240));
  });

  test(CURVE_CLIP_BUG, async () => {
    const html = `<article><style>
      .curve { clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
      .ps::before { content: " PSCURVE"; clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
    </style>
      <p class="curve">CURVEPATH vanishes from the page.</p>
      <p>CLEFT<span class="ps"></span>CRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("CURVEPATH"), false, text.slice(0, 240));
      assert.equal(text.includes("PSCURVE"), false, text.slice(0, 240));
    }
  });

  test("an element translated off the page stays unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .el { translate: -4000px 0; }
        .scale::before { content: "SCALEWORD"; display: inline-block; transform: scale(0); transform-origin: left top; }
      </style>
      <p class="el">ELTRPROP the element moved off the page.</p>
      <p>SCALELEFT<span class="scale"></span>SCALERIGHT stays.</p>
      <p>SEENWORD the keeper writes the ledger.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("ELTRPROP"), false, text.slice(0, 240));
    assert.equal(text.includes("SCALEWORD"), false, text.slice(0, 240));
    assert.match(text, /SEENWORD/);
    const gap = betweenWords(text, "SCALELEFT", "SCALERIGHT");
    assert.equal(gap !== null && /\s/u.test(gap) && !gap.includes("SCALEWORD"), true, JSON.stringify(gap));
  });

  test(TRANSLATE_LABEL_BUG, async () => {
    const html = `<article><style>
      .tr::before { content: "TRANSWORD"; display: inline-block; transform: translateX(-4000px); }
      .prop::before { content: "TRPROPWORD"; display: inline-block; translate: -4000px 0; }
      .tr3::before { content: "TR3DWORD"; display: inline-block; transform: translate3d(-4000px, 0, 0); }
      .after::after { content: "AFTERTRANS"; display: inline-block; transform: translateX(-4000px); }
    </style>
      <p>TRLEFT<span class="tr"></span>TRRIGHT stays.</p>
      <p>TPLEFT<span class="prop"></span>TPRIGHT stays.</p>
      <p>TDLEFT<span class="tr3"></span>TDRIGHT stays.</p>
      <p>AFLEFT<span class="after"></span>AFRIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"SHADOWTRANS";display:inline-block;transform:translateX(-4000px)}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["TRANSWORD", "TRPROPWORD", "TR3DWORD", "AFTERTRANS", "SHADOWTRANS"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
      for (const [left, right] of [["TRLEFT", "TRRIGHT"], ["TPLEFT", "TPRIGHT"], ["TDLEFT", "TDRIGHT"], ["AFLEFT", "AFRIGHT"], ["SHLEFT", "SHRIGHT"]]) {
        const gap = betweenWords(text, left, right);
        assert.equal(gap !== null && /\s/u.test(gap) && !gap.includes("\n"), true, `${left} ${JSON.stringify(gap)}`);
      }
    }
  });

  test("an element clipped on one axis stays unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .elh { height: 0; overflow: hidden; }
        .elw { display: inline-block; width: 0; overflow: hidden; white-space: nowrap; }
      </style>
      <p class="elh">ELHZERO the element line is clipped.</p>
      <p>ELWLEFT<span class="elw">ELWZERO</span>ELWRIGHT stays.</p>
      <p>SEENWORD the keeper writes the ledger.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("ELHZERO"), false, text.slice(0, 240));
    assert.equal(text.includes("ELWZERO"), false, text.slice(0, 240));
    assert.match(text, /ELWLEFTELWRIGHT/);
    assert.match(text, /SEENWORD/);
  });

  test(AXIS_CLIP_BUG, async () => {
    const html = `<article><style>
      .h0::before { content: "HZEROWORD"; display: block; height: 0; overflow: hidden; }
      .maxh::before { content: "MAXHWORD"; display: block; max-height: 0; overflow: hidden; }
      .cliph::before { content: "CLIPHWORD"; display: block; height: 0; overflow: clip; }
      .w0::before { content: "WZEROWORD"; display: inline-block; width: 0; overflow: hidden; white-space: nowrap; }
    </style>
      <p>HLEFT<span class="h0"></span>HRIGHT stays.</p>
      <p>MLEFT<span class="maxh"></span>MRIGHT stays.</p>
      <p>CLEFT<span class="cliph"></span>CRIGHT stays.</p>
      <p>WLEFT<span class="w0"></span>WRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      for (const token of ["HZEROWORD", "MAXHWORD", "CLIPHWORD", "WZEROWORD"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
      assert.match(text, /WLEFTWRIGHT/);
    }
  });

  test("an element indented out of its clip stays unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .el { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }
      </style>
      <p>ELILEFT<span class="el">ELINDENT</span>ELIRIGHT stays.</p>
      <p>SEENWORD the keeper writes the ledger.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("ELINDENT"), false, text.slice(0, 240));
    assert.match(text, /SEENWORD/);
  });

  test(INDENT_LABEL_BUG, async () => {
    const html = `<article><style>
      .ind::before { content: "INDENTWORD"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }
    </style>
      <p>ILEFT<span class="ind"></span>IRIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"SHADOWINDENT";display:inline-block;width:80px;overflow:hidden;text-indent:-9999px;white-space:nowrap}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      assert.equal(text.includes("INDENTWORD"), false, text.slice(0, 300));
      assert.equal(text.includes("SHADOWINDENT"), false, text.slice(0, 300));
      for (const [left, right] of [["ILEFT", "IRIGHT"], ["SHLEFT", "SHRIGHT"]]) {
        const gap = betweenWords(text, left, right);
        assert.equal(gap !== null && /\s/u.test(gap) && !gap.includes("\n"), true, `${left} ${JSON.stringify(gap)}`);
      }
    }
  });

  test("a transparent mask stays unspoken and a full mask stays spoken", async () => {
    const text = await extracted(
      `<article><style>
        .clear { mask-image: linear-gradient(transparent, transparent); -webkit-mask-image: linear-gradient(transparent, transparent); }
        .full { mask-image: linear-gradient(black, black); -webkit-mask-image: linear-gradient(black, black); }
      </style>
      <p class="clear">MASKCLEAR the transparent mask is not on the page.</p>
      <p class="full">MASKFULL stays under the covering mask.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("MASKCLEAR"), false, text.slice(0, 240));
    assert.match(text, /MASKFULL/);
  });

  test(EMPTY_MASK_BUG, async () => {
    const html = `<article><style>
      .size, .ps::before, .pos {
        mask-image: linear-gradient(black, black);
        -webkit-mask-image: linear-gradient(black, black);
        mask-repeat: no-repeat;
        -webkit-mask-repeat: no-repeat;
      }
      .size { mask-size: 0 0; -webkit-mask-size: 0 0; }
      .ps::before { content: " PSMASKSZ"; mask-size: 0 0; -webkit-mask-size: 0 0; }
      .pos { mask-size: 20px 20px; -webkit-mask-size: 20px 20px; mask-position: -4000px 0; -webkit-mask-position: -4000px 0; }
    </style>
      <p class="size">MASKSIZE the element mask is a point.</p>
      <p>MSLEFT<span class="ps"></span>MSRIGHT stays.</p>
      <p class="pos">MASKPOS the element mask sits off the glyphs.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      for (const token of ["MASKSIZE", "PSMASKSZ", "MASKPOS"]) {
        assert.equal(text.includes(token), false, text.slice(0, 300));
      }
    }
  });
});

const PATH_CURVE_BUG = "A path() of quadratics, smooth curves, or arcs with no area is still read aloud";
const SHAPE_CURVE_BUG = "A shape() curve, smooth, or arc with no area is still read aloud";
const SVG_MISS_BUG = "An SVG clip that paints no glyphs is still read aloud";
const PIXEL_INSET_BUG = "A pixel inset that closes the line is still read aloud";
const SHIFT_LABEL_BUG = "A generated label shifted off the page by a turn or a scale is spoken";
const INDENT_WRAP_BUG = "A generated label indented out of its clip is spoken when the line can wrap";
const INDENT_TOUCH_BUG = "An indented element lets the words beside its box touch";
const INLINE_HEIGHT_BUG = "A zero-height inline box lets the words beside it touch";
const MASK_LAYER_BUG = "A mask of several empty layers is still read aloud";

describe("clips and labels from the 20261222 fuzz", { skip }, () => {
  test("a quadratic with area stays spoken and a cubic point stays unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .ok { clip-path: path("M0 8 Q 80 -40 160 8 L 160 36 Q 80 80 0 36 Z"); }
        .cubic::before { content: " CUBIC0"; clip-path: path("M0 0 C0 0 0 0 0 0 Z"); }
        .dot::before { content: " PATHZ"; clip-path: path("M0 0 Z"); }
      </style>
      <p class="ok">QAREA stays inside the quadratic.</p>
      <p>CLEFT<span class="cubic"></span>CRIGHT stays.</p>
      <p>DLEFT<span class="dot"></span>DRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /QAREA/);
    assert.equal(text.includes("CUBIC0"), false, text.slice(0, 240));
    assert.equal(text.includes("PATHZ"), false, text.slice(0, 240));
  });

  test(PATH_CURVE_BUG, async () => {
    const html = `<article><style>
      .q { clip-path: path("M0 0 Q0 0 0 0 Z"); }
      .qb::before { content: " QBEFORE"; clip-path: path("M0 0 Q0 0 0 0 Z"); }
      .qa::after { content: " QAFTEND"; clip-path: path("m 0 0 q 0 0 0 0 z"); }
      .s { clip-path: path("M0 0 S0 0 0 0 Z"); }
      .a { clip-path: path("M0 0 A0 0 0 0 1 0 0 Z"); }
      .line { clip-path: path("M0 0 Q 40 0 80 0 Z"); }
    </style>
      <p class="q">QPOINT vanishes from the page.</p>
      <p>QLEFT<span class="qb"></span>QRIGHT stays.</p>
      <p>QALEFT<span class="qa"></span>QARIGHT stays.</p>
      <p class="s">SMOOTH vanishes from the page.</p>
      <p class="a">ARCZERO vanishes from the page.</p>
      <p class="line">QLINE vanishes along the axis.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.q{clip-path:path("M0 0 Q0 0 0 0 Z")} .a::after{content:" QSHAFT";clip-path:path("M0 0 Q0 0 0 0 Z")}</style><p class="q">QSHADOW vanishes.</p><p>AFLEFT<span class="a"></span>AFRIGHT stays.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["QPOINT", "QBEFORE", "QAFTEND", "QSHAFT", "QSHADOW", "SMOOTH", "ARCZERO", "QLINE"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test("a shape curve with area stays spoken and a line shape stays unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .ok { clip-path: shape(from 0% 20%, curve to 100% 20% with 50% -30% / 80% 70%, line to 100% 100%, line to 0% 100%, close); }
        .line { clip-path: shape(from 0px 0px, hline to 0px, close); }
      </style>
      <p class="ok">SHAREA stays inside the curve.</p>
      <p class="line">SHLINE vanishes on the line.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /SHAREA/);
    assert.equal(text.includes("SHLINE"), false, text.slice(0, 240));
  });

  test(SHAPE_CURVE_BUG, async () => {
    const html = `<article><style>
      .c { clip-path: shape(from 0px 0px, curve to 0px 0px with 0px 0px / 0px 0px, close); }
      .b::before { content: " SHBEFORE"; clip-path: shape(from 0px 0px, curve to 0px 0px with 0px 0px / 0px 0px, close); }
      .a::after { content: " SHAFTER"; clip-path: shape(from 0px 0px, arc to 0px 0px of 0px, close); }
      .s { clip-path: shape(from 0px 0px, smooth to 0px 0px, close); }
      .arc { clip-path: shape(from 0px 0px, arc to 0px 0px of 0px, close); }
    </style>
      <p class="c">SHCURVE vanishes from the page.</p>
      <p>SHLEFT<span class="b"></span>SHRIGHT stays.</p>
      <p>AFLEFT<span class="a"></span>AFRIGHT stays.</p>
      <p class="s">SHSMOOTH vanishes from the page.</p>
      <p class="arc">SHARC vanishes from the page.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x{clip-path:shape(from 0px 0px, curve to 0px 0px with 0px 0px / 0px 0px, close)}</style><p class="x">SHSHADOW vanishes.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["SHCURVE", "SHBEFORE", "SHAFTER", "SHSHADOW", "SHSMOOTH", "SHARC"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test("a zero svg rect stays unspoken and a covering rect stays spoken", async () => {
    const text = await extracted(
      `<article>
      <svg width="0" height="0"><defs>
        <clipPath id="z0"><rect width="0" height="0"/></clipPath>
        <clipPath id="f0"><rect width="800" height="200"/></clipPath>
      </defs></svg>
      <style>
        .z { clip-path: url(#z0); }
        .f { clip-path: url(#f0); }
      </style>
      <p class="z">ZERORECT vanishes at the origin.</p>
      <p class="f">COVERCLIP stays inside the rect.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("ZERORECT"), false, text.slice(0, 240));
    assert.match(text, /COVERCLIP/);
  });

  test(SVG_MISS_BUG, async () => {
    const html = `<article>
      <svg width="0" height="0"><defs>
        <clipPath id="g0"><g><rect width="0" height="0"/></g></clipPath>
        <rect id="zr" width="0" height="0"/>
        <clipPath id="u0"><use href="#zr"/></clipPath>
        <clipPath id="sc0"><rect width="400" height="80" transform="scale(0)"/></clipPath>
        <clipPath id="mv0"><rect width="400" height="80" transform="translate(-8000,0)"/></clipPath>
        <clipPath id="or0"><rect x="-8000" y="0" width="40" height="40"/></clipPath>
      </defs></svg>
      <style>
        .g { clip-path: url(#g0); }
        .gb::before { content: " GBEFORE"; clip-path: url(#g0); }
        .u { clip-path: url(#u0); }
        .sc { clip-path: url(#sc0); }
        .mv { clip-path: url(#mv0); }
        .or { clip-path: url(#or0); }
      </style>
      <p class="g">GCLIP vanishes inside the group.</p>
      <p>GLEFT<span class="gb"></span>GRIGHT stays.</p>
      <p class="u">USECLIP vanishes through the reference.</p>
      <p class="sc">SCALECLIP vanishes at the point.</p>
      <p class="mv">MOVECLIP vanishes off the element.</p>
      <p class="or">OFFCLIP vanishes beside the element.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      for (const token of ["GCLIP", "GBEFORE", "USECLIP", "SCALECLIP", "MOVECLIP", "OFFCLIP"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test("an open pixel inset stays spoken and a percentage inset stays unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .open { clip-path: inset(4px); }
        .half { clip-path: inset(50%); }
      </style>
      <p class="open">PXOPEN the small inset leaves this line.</p>
      <p class="half">PXHALF vanishes at fifty percent.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /PXOPEN/);
    assert.equal(text.includes("PXHALF"), false, text.slice(0, 240));
  });

  test(PIXEL_INSET_BUG, async () => {
    const html = `<article><style>
      .line { clip-path: inset(40px); }
      .tall { clip-path: inset(40px); }
      .before::before { content: " PXBEFORE"; clip-path: inset(40px); }
    </style>
      <p class="line">PXLINE the pixel inset closes this line.</p>
      <p class="tall">PXTALL the first line of the note. PXTWO the second line is inside the same paragraph.</p>
      <p>PXLEFT<span class="before"></span>PXRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      for (const token of ["PXLINE", "PXTALL", "PXTWO", "PXBEFORE"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test("a pure shift and a shifted element stay unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .pure::before { content: " PUREWORD"; display: inline-block; transform: translateX(-4000px); }
        .el { transform: translateX(-4000px) rotate(12deg); }
        .flat::before { content: " SCALE0"; display: inline-block; transform: scale(0); transform-origin: left top; }
      </style>
      <p>PLEFT<span class="pure"></span>PRIGHT stays.</p>
      <p class="el">ELROT the element moved off the page.</p>
      <p>FLLEFT<span class="flat"></span>FLRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("PUREWORD"), false, text.slice(0, 240));
    assert.equal(text.includes("ELROT"), false, text.slice(0, 240));
    assert.equal(text.includes("SCALE0"), false, text.slice(0, 240));
    const gap = betweenWords(text, "PLEFT", "PRIGHT");
    assert.equal(gap !== null && /\s/u.test(gap), true, JSON.stringify(gap));
  });

  test(SHIFT_LABEL_BUG, async () => {
    const html = `<article><style>
      .rot::before { content: " ROTWORD"; display: inline-block; transform: translateX(-4000px) rotate(12deg); }
      .after::after { content: " ROTAFTER"; display: inline-block; transform: translateY(-4000px) rotate(8deg); }
      .scale::before { content: " SCALETR"; display: inline-block; transform: translateX(-4000px) scale(1.05); }
    </style>
      <p>RLEFT<span class="rot"></span>RRIGHT stays.</p>
      <p>AFLEFT<span class="after"></span>AFRIGHT stays.</p>
      <p>SCLEFT<span class="scale"></span>SCRIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"ROTSHADOW";display:inline-block;transform:translateX(-4000px) rotate(12deg)}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["ROTWORD", "ROTAFTER", "SCALETR", "ROTSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
      for (const [left, right] of [["RLEFT", "RRIGHT"], ["AFLEFT", "AFRIGHT"], ["SCLEFT", "SCRIGHT"], ["SHLEFT", "SHRIGHT"]]) {
        const gap = betweenWords(text, left, right);
        assert.equal(gap !== null && /\s/u.test(gap) && !gap.includes("\n"), true, `${left} ${JSON.stringify(gap)}`);
      }
    }
  });

  test("a nowrap indent and an indented element stay unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .now::before { content: " NOWWORD"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }
        .el { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
      </style>
      <p>NLEFT<span class="now"></span>NRIGHT stays.</p>
      <p>ELLEFT<span class="el">ELIND</span>ELRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("NOWWORD"), false, text.slice(0, 240));
    assert.equal(text.includes("ELIND"), false, text.slice(0, 240));
    const gap = betweenWords(text, "NLEFT", "NRIGHT");
    assert.equal(gap !== null && /\s/u.test(gap), true, JSON.stringify(gap));
  });

  test(INDENT_TOUCH_BUG, async () => {
    const html = `<article><style>
      .el { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
      .elnow { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }
    </style>
      <p>ELLEFT<span class="el">ELIND</span>ELRIGHT stays.</p>
      <p>ENLEFT<span class="elnow">GLYPHEN</span>ENRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("ELIND"), false, text.slice(0, 300));
      assert.equal(text.includes("GLYPHEN"), false, text.slice(0, 300));
      assert.equal(text.includes("ELLEFTELRIGHT"), false, text.slice(0, 300));
      assert.equal(text.includes("ENLEFTENRIGHT"), false, text.slice(0, 300));
      for (const [left, right] of [["ELLEFT", "ELRIGHT"], ["ENLEFT", "ENRIGHT"]]) {
        const gap = betweenWords(text, left, right);
        assert.equal(gap !== null && /\s/u.test(gap), true, `${left} ${JSON.stringify(gap)}`);
      }
    }
  });

  test(INDENT_WRAP_BUG, async () => {
    const html = `<article><style>
      .wrap::before { content: " INDWRAP"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
      .after::after { content: " INDAFTER"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
    </style>
      <p>WLEFT<span class="wrap"></span>WRIGHT stays.</p>
      <p>AFLEFT<span class="after"></span>AFRIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x::before{content:"INDSHADOW";display:inline-block;width:80px;overflow:hidden;text-indent:-9999px}</style><p>SHLEFT<span class="x"></span>SHRIGHT stays.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["INDWRAP", "INDAFTER", "INDSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
      for (const [left, right] of [["WLEFT", "WRIGHT"], ["AFLEFT", "AFRIGHT"], ["SHLEFT", "SHRIGHT"]]) {
        const gap = betweenWords(text, left, right);
        assert.equal(gap !== null && /\s/u.test(gap) && !gap.includes("\n"), true, `${left} ${JSON.stringify(gap)}`);
      }
    }
  });

  test("a zero-width label lets its neighbors touch and a block of height zero stays its own line", async () => {
    const text = await extracted(
      `<article><style>
        .w0::before { content: "WZEROWORD"; display: inline-block; width: 0; overflow: hidden; white-space: nowrap; }
        .block::before { content: "BZEROWORD"; display: block; height: 0; overflow: hidden; }
      </style>
      <p>WLEFT<span class="w0"></span>WRIGHT stays.</p>
      <p>BLEFT<span class="block"></span>BRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /WLEFTWRIGHT/);
    assert.equal(text.includes("WZEROWORD"), false, text.slice(0, 240));
    assert.equal(text.includes("BZEROWORD"), false, text.slice(0, 240));
    assert.equal(text.includes("BLEFTBRIGHT"), false, text.slice(0, 240));
  });

  test(INLINE_HEIGHT_BUG, async () => {
    const html = `<article><style>
      .h0::before { content: "HZEROWORD"; display: inline-block; height: 0; overflow: hidden; white-space: nowrap; }
      .mh::before { content: "MAXHIB"; display: inline-block; max-height: 0; overflow: hidden; white-space: nowrap; }
      .el { display: inline-block; height: 0; overflow: hidden; white-space: nowrap; }
    </style>
      <p>HLEFT<span class="h0"></span>HRIGHT stays.</p>
      <p>MLEFT<span class="mh"></span>MRIGHT stays.</p>
      <p>ELLEFT<span class="el">ELHWORD</span>ELRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("HZEROWORD"), false, text.slice(0, 300));
      assert.equal(text.includes("MAXHIB"), false, text.slice(0, 300));
      assert.equal(text.includes("ELHWORD"), false, text.slice(0, 300));
      assert.equal(text.includes("HLEFTHRIGHT"), false, text.slice(0, 300));
      assert.equal(text.includes("MLEFTMRIGHT"), false, text.slice(0, 300));
      assert.equal(text.includes("ELLEFTELRIGHT"), false, text.slice(0, 300));
      for (const [left, right] of [["HLEFT", "HRIGHT"], ["MLEFT", "MRIGHT"], ["ELLEFT", "ELRIGHT"]]) {
        const gap = betweenWords(text, left, right);
        assert.equal(gap !== null && /\s/u.test(gap), true, `${left} ${JSON.stringify(gap)}`);
      }
    }
  });

  test("a single empty mask stays unspoken and a covering layer stays spoken", async () => {
    const text = await extracted(
      `<article><style>
        .one, .mix, .full { -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; }
        .one {
          -webkit-mask-image: linear-gradient(black, black);
          mask-image: linear-gradient(black, black);
          -webkit-mask-size: 0 0;
          mask-size: 0 0;
        }
        .mix, .full {
          -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
          mask-image: linear-gradient(black, black), linear-gradient(black, black);
        }
        .mix { -webkit-mask-size: 0 0, 100% 100%; mask-size: 0 0, 100% 100%; }
        .full {
          -webkit-mask-image: linear-gradient(black, black);
          mask-image: linear-gradient(black, black);
          -webkit-mask-size: 100% 100%;
          mask-size: 100% 100%;
        }
      </style>
      <p class="one">MASKONE a single empty layer.</p>
      <p class="mix">MASKMIX one empty layer and one full layer.</p>
      <p class="full">MASKFULL stays under the covering mask.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("MASKONE"), false, text.slice(0, 240));
    assert.match(text, /MASKMIX/);
    assert.match(text, /MASKFULL/);
  });

  test(MASK_LAYER_BUG, async () => {
    const html = `<article><style>
      .lay, .ps::before {
        -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
        mask-image: linear-gradient(black, black), linear-gradient(black, black);
        -webkit-mask-size: 0 0, 0 0;
        mask-size: 0 0, 0 0;
        -webkit-mask-repeat: no-repeat;
        mask-repeat: no-repeat;
      }
      .ps::before { content: " MASKPS"; }
    </style>
      <p class="lay">MASKLAY two empty layers.</p>
      <p>MSLEFT<span class="ps"></span>MSRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("MASKLAY"), false, text.slice(0, 300));
      assert.equal(text.includes("MASKPS"), false, text.slice(0, 300));
    }
  });
});

const PARKED_CIRCLE_BUG = "A circle or ellipse parked off the line is still read aloud";
const MISS_SHAPE_BUG = "A polygon, path, or shape that misses the line is still read aloud";
const EVENODD_BUG = "An evenodd clip of two matching shapes is still read aloud";
const LUMINANCE_BUG = "A black luminance mask is still read aloud";
const EXCLUDE_BUG = "A mask whose layers cancel is still read aloud";
const SVG_EMPTY_BUG = "An SVG clip with no fill area is still read aloud";
const HOST_INSET_BUG = "A generated label closed by a pixel inset is spoken on a taller host";
const EACH_LINE_BUG = "A generated label indented on every line is spoken";
const FLAT_GAP_BUG = "A flattened inline element lets the words beside its box touch";
const SHIFT_GAP_BUG = "An inline element shifted off the page lets the words beside its box touch";
const CLIP_GAP_BUG = "A clipped inline box lets the words beside it touch";
const NESTED_GAP_BUG = "A word nested in a remaining inline box lets the words beside it touch";
const BLOCK_ZERO_BUG = "A block of height zero joins the words on either side";

describe("clips and gaps from the 20261223 fuzz", { skip }, () => {
  function between(text, left, right) {
    const at = text.indexOf(left);
    if (at < 0) return null;
    const rest = text.slice(at + left.length);
    const end = rest.indexOf(right);
    return end < 0 ? null : rest.slice(0, end);
  }

  test("a covering circle stays spoken and a point circle stays unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .ok { clip-path: circle(80px at 40px 14px); }
        .dot { clip-path: circle(0px); }
        .ell { clip-path: ellipse(0px 20px); }
      </style>
      <p class="ok">COVERCIRC the circle covers this line.</p>
      <p class="dot">ZEROCIRC the circle is a point.</p>
      <p class="ell">ZEROELL the ellipse is a line.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /COVERCIRC/);
    assert.equal(text.includes("ZEROCIRC"), false, text.slice(0, 240));
    assert.equal(text.includes("ZEROELL"), false, text.slice(0, 240));
  });

  test(PARKED_CIRCLE_BUG, async () => {
    const html = `<article><style>
      .circle { clip-path: circle(8px at -400px 10px); }
      .ell { clip-path: ellipse(12px 8px at -400px 12px); }
      .cps::before { content: " CIRCLEPS"; display: inline-block; width: 90px; clip-path: circle(8px at -400px 10px); }
      .eaf::after { content: " ELLIPSEAF"; display: inline-block; width: 100px; clip-path: ellipse(10px 8px at -400px 10px); }
    </style>
      <p class="circle">OFFCIRCLE the circle sits off this line.</p>
      <p class="ell">OFFELLIPSE the ellipse sits off this line.</p>
      <p>CLEFT<span class="cps"></span>CRIGHT stays.</p>
      <p>ELEFT<span class="eaf"></span>ERIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.c{clip-path:circle(8px at -400px 10px)}</style><p class="c">CIRCSHADOW the circle sits off this line.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["OFFCIRCLE", "OFFELLIPSE", "CIRCLEPS", "ELLIPSEAF", "CIRCSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test("a covering polygon stays spoken and a point path stays unspoken", async () => {
    const text = await extracted(
      `<article><style>
        .poly { clip-path: polygon(0px 0px, 100% 0px, 100% 100%, 0px 100%); }
        .shape { clip-path: shape(from 0% 0%, line to 100% 0%, line to 100% 100%, line to 0% 100%, close); }
        .one { clip-path: path("M0 0 H200 V30 H0 Z"); }
        .dot { clip-path: path("M0 0 Z"); }
      </style>
      <p class="poly">COVERPOLY the polygon covers this line.</p>
      <p class="shape">COVERSHAPE the shape covers this line.</p>
      <p class="one">ONEPATH the single path covers this line.</p>
      <p class="dot">ZEROPATH the path is a point.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /COVERPOLY/);
    assert.match(text, /COVERSHAPE/);
    assert.match(text, /ONEPATH/);
    assert.equal(text.includes("ZEROPATH"), false, text.slice(0, 300));
  });

  test(MISS_SHAPE_BUG, async () => {
    const html = `<article><style>
      .poly { clip-path: polygon(-400px 0px, -300px 0px, -300px 30px); }
      .path { clip-path: path("M -400 0 L -300 0 L -300 30 Z"); }
      .shape { clip-path: shape(from -400px 0px, line to -300px 0px, line to -300px 30px, close); }
      .before::before { content: " POLYBEFORE"; display: inline-block; width: 100px; clip-path: polygon(-400px 0px, -300px 0px, -300px 30px); }
      .after::after { content: " PATHAFTER"; display: inline-block; width: 100px; clip-path: path("M -400 0 L -300 0 L -300 30 Z"); }
    </style>
      <p class="poly">OFFPOLY the polygon sits off this line.</p>
      <p class="path">OFFPATH the path sits off this line.</p>
      <p class="shape">OFFSHAPE the shape sits off this line.</p>
      <p>PLEFT<span class="before"></span>PRIGHT stays.</p>
      <p>ALEFT<span class="after"></span>ARIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.p{clip-path:polygon(-400px 0px, -300px 0px, -300px 30px)}.s{clip-path:shape(from -400px 0px, line to -300px 0px, line to -300px 30px, close)}</style><p class="p">POLYSHADOW the polygon sits off this line.</p><p class="s">SHAPESHADOW the shape sits off this line.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["OFFPOLY", "OFFPATH", "OFFSHAPE", "POLYBEFORE", "PATHAFTER", "POLYSHADOW", "SHAPESHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 500));
      }
    }
  });

  test(EVENODD_BUG, async () => {
    const html = `<article><style>
      .even { clip-path: path(evenodd, "M0 0 H220 V40 H0 Z M0 0 H220 V40 H0 Z"); }
      .before::before { content: " EVENBEFORE"; display: inline-block; width: 120px; clip-path: path(evenodd, "M0 0 H120 V30 H0 Z M0 0 H120 V30 H0 Z"); }
    </style>
      <p class="even">EVENPATH the two subpaths cancel.</p>
      <p>ELEFT<span class="before"></span>ERIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.e{clip-path:path(evenodd, "M0 0 H220 V40 H0 Z M0 0 H220 V40 H0 Z")}</style><p class="e">EVENSHADOW the two subpaths cancel.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["EVENPATH", "EVENBEFORE", "EVENSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test("a white luminance mask stays spoken and added layers stay spoken", async () => {
    const text = await extracted(
      `<article><style>
        .white {
          mask-image: linear-gradient(white, white);
          -webkit-mask-image: linear-gradient(white, white);
          mask-mode: luminance;
          -webkit-mask-mode: luminance;
        }
        .add {
          mask-image: linear-gradient(black, black), linear-gradient(black, black);
          -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
          mask-composite: add;
          -webkit-mask-composite: source-over;
        }
      </style>
      <p class="white">LUMWHITE a white luminance mask.</p>
      <p class="add">ADDMASK two layers add.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /LUMWHITE/);
    assert.match(text, /ADDMASK/);
  });

  test(LUMINANCE_BUG, async () => {
    const html = `<article><style>
      .lum, .before::before {
        mask-image: linear-gradient(black, black);
        -webkit-mask-image: linear-gradient(black, black);
        mask-mode: luminance;
        -webkit-mask-mode: luminance;
      }
      .before::before { content: " LUMBEFORE"; }
    </style>
      <p class="lum">LUMBLACK a black luminance mask.</p>
      <p>LLEFT<span class="before"></span>LRIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.l{mask-image:linear-gradient(black, black);-webkit-mask-image:linear-gradient(black, black);mask-mode:luminance;-webkit-mask-mode:luminance}</style><p class="l">LUMSHADOW a black luminance mask.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["LUMBLACK", "LUMBEFORE", "LUMSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test(EXCLUDE_BUG, async () => {
    const html = `<article><style>
      .excl, .before::before {
        mask-image: linear-gradient(black, black), linear-gradient(black, black);
        -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
        mask-composite: exclude;
        -webkit-mask-composite: xor;
      }
      .before::before { content: " EXCLBEFORE"; }
    </style>
      <p class="excl">EXCLMASK two identical layers exclude.</p>
      <p>XLEFT<span class="before"></span>XRIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.x{mask-image:linear-gradient(black, black), linear-gradient(black, black);-webkit-mask-image:linear-gradient(black, black), linear-gradient(black, black);mask-composite:exclude;-webkit-mask-composite:xor}</style><p class="x">EXCLSHADOW two identical layers exclude.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["EXCLMASK", "EXCLBEFORE", "EXCLSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test("a covering SVG rect stays spoken and a zero rect stays unspoken", async () => {
    const text = await extracted(
      `<article>
        <svg width="0" height="0" style="position:absolute">
          <clipPath id="coverclip"><rect width="400" height="80"/></clipPath>
          <clipPath id="zeroclip"><rect width="0" height="0"/></clipPath>
          <clipPath id="scaleclip" transform="scale(0)"><rect width="400" height="80"/></clipPath>
        </svg>
        <p style="clip-path:url(#coverclip)">SVGCOVER a covering rect stays.</p>
        <p style="clip-path:url(#zeroclip)">SVGZERO a zero rect stays unspoken.</p>
        <p style="clip-path:url(#scaleclip)">SVGSCALE a clip scaled on the clip path.</p>
        <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /SVGCOVER/);
    assert.equal(text.includes("SVGZERO"), false, text.slice(0, 300));
    assert.equal(text.includes("SVGSCALE"), false, text.slice(0, 300));
  });

  test(SVG_EMPTY_BUG, async () => {
    const html = `<article>
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="lineclip"><line x1="0" y1="10" x2="400" y2="10"/></clipPath>
        <clipPath id="diagclip"><path d="M0 0 L400 36"/></clipPath>
        <clipPath id="emptyclip"><text></text></clipPath>
      </svg>
      <style>.before::before { content: " SVGLBEFORE"; clip-path: url(#lineclip); }</style>
      <p style="clip-path:url(#lineclip)">SVGLINE a line clip covers the box.</p>
      <p style="clip-path:url(#diagclip)">SVGDIAG a diagonal path clip.</p>
      <p style="clip-path:url(#emptyclip)">SVGEMPTY a text clip with no glyphs.</p>
      <p>BLEFT<span class="before"></span>BRIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<svg width="0" height="0"><clipPath id="d"><path d="M0 0 L300 30"/></clipPath></svg><style>.d{clip-path:url(#d)}</style><p class="d">SVGDSHADOW a diagonal path clip.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["SVGLINE", "SVGDIAG", "SVGEMPTY", "SVGLBEFORE", "SVGDSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 500));
      }
    }
  });

  test("a pixel inset on the line stays unspoken and an open inset stays spoken", async () => {
    const text = await extracted(
      `<article><style>
        .line { clip-path: inset(40px); }
        .open { clip-path: inset(4px); }
        .short::before { content: " SHORTIND"; display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; }
        .wrap::before { content: " WRAPSHOW WRAPSHOW WRAPSHOW"; display: inline-block; width: 90px; overflow: hidden; text-indent: -100%; }
      </style>
      <p class="line">PXLINE the pixel inset closes this line.</p>
      <p class="open">PXOPEN the inset still leaves this line.</p>
      <p>SLEFT<span class="short"></span>SRIGHT stays.</p>
      <p>WLEFT<span class="wrap"></span>WRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("PXLINE"), false, text.slice(0, 300));
    assert.equal(text.includes("SHORTIND"), false, text.slice(0, 300));
    assert.match(text, /PXOPEN/);
    assert.match(text, /WRAPSHOW/);
  });

  test(HOST_INSET_BUG, async () => {
    const html = `<article><style>
      .host, .haft { display: inline-block; width: 280px; }
      .host::before { content: " HOSTINSET"; display: inline-block; width: 90px; height: 18px; overflow: hidden; clip-path: inset(40px); }
      .haft::after { content: " HOSTAFTER"; display: inline-block; width: 90px; height: 18px; overflow: hidden; clip-path: inset(40px); }
    </style>
      <p class="host">HOSTBODY the host has several lines of its own text so forty pixels from each edge still leaves a window on the host while the generated label is one short line beside the wheel.</p>
      <p class="haft">HAFTBODY the after host is tall enough that forty pixels from each edge still leaves a window on the host itself while the label is one short line beside the wheel.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.h{display:inline-block;width:280px}.h::before{content:" HOSTSHADOW";display:inline-block;width:90px;height:18px;overflow:hidden;clip-path:inset(40px)}</style><p class="h">SHADOWBODY the shadow host has several lines of its own text so forty pixels from each edge still leaves a window while the label is one short line.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["HOSTINSET", "HOSTAFTER", "HOSTSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 500));
      }
      assert.match(text, /HOSTBODY/);
      assert.match(text, /HAFTBODY/);
    }
  });

  test(EACH_LINE_BUG, { todo: true }, async () => {
    const html = `<article><style>
      .each::before { content: " EACHLINE EACHLINE EACHLINE"; display: inline-block; width: 80px; overflow: hidden; text-indent: -100% each-line; }
      .eacha::after { content: " EACHAFTER EACHAFTER EACHAFTER"; display: inline-block; width: 80px; overflow: hidden; text-indent: -100% each-line; }
    </style>
      <p>ELEFT<span class="each"></span>ERIGHT stays.</p>
      <p>ALEFT<span class="eacha"></span>ARIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.e::before{content:" EACHSHADOW EACHSHADOW EACHSHADOW";display:inline-block;width:80px;overflow:hidden;text-indent:-100% each-line}</style><p>SHLEFT<span class="e"></span>SHRIGHT stays.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["EACHLINE", "EACHAFTER", "EACHSHADOW"]) {
        assert.equal(text.includes(token), false, text.slice(0, 400));
      }
    }
  });

  test("a zero-height box stays apart and a generated scale stays apart", async () => {
    const text = await extracted(
      `<article><style>
        .h0 { display: inline-block; width: 80px; height: 0; overflow: hidden; }
        .w0 { display: inline-block; width: 0; overflow: hidden; }
        .gen::before { content: " GENSCALE"; display: inline-block; transform: scale(0); transform-origin: left top; }
        .genb::before { content: " GENBWORD"; display: block; height: 0; overflow: hidden; }
      </style>
      <p>HKEEPLEFT<span class="h0">HKEEPWORD</span>HKEEPRIGHT stays.</p>
      <p>WGLUELEFT<span class="w0">WGLUEWORD</span>WGLUERIGHT stays.</p>
      <p>GENLEFT<span class="gen"></span>GENRIGHT stays.</p>
      <p>GENBLEFT<span class="genb"></span>GENBRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("HKEEPWORD"), false, text.slice(0, 400));
    assert.equal(text.includes("WGLUEWORD"), false, text.slice(0, 400));
    assert.equal(text.includes("GENSCALE"), false, text.slice(0, 400));
    assert.equal(text.includes("GENBWORD"), false, text.slice(0, 400));
    assert.match(text, /HKEEPLEFT\s+HKEEPRIGHT/);
    assert.match(text, /WGLUELEFTWGLUERIGHT/);
    assert.match(text, /GENLEFT\s+GENRIGHT/);
    assert.match(text, /GENBLEFT\s*\n\s*GENBRIGHT/);
  });

  test(FLAT_GAP_BUG, async () => {
    const html = `<article><style>
      .flat { display: inline-block; transform: scale(0); transform-origin: left top; }
      .sx { display: inline-block; transform: scaleX(0); transform-origin: left center; }
      .turn { display: inline-block; rotate: x 90deg; }
    </style>
      <p>FLATLEFT<span class="flat">FLATWORD</span>FLATRIGHT stays.</p>
      <p>SXLEFT<span class="sx">SXWORD</span>SXRIGHT stays.</p>
      <p>TURNLEFT<span class="turn">TURNWORD</span>TURNRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("FLATWORD"), false, text.slice(0, 300));
      assert.equal(text.includes("SXWORD"), false, text.slice(0, 300));
      assert.equal(text.includes("TURNWORD"), false, text.slice(0, 300));
      for (const [left, right] of [["FLATLEFT", "FLATRIGHT"], ["SXLEFT", "SXRIGHT"], ["TURNLEFT", "TURNRIGHT"]]) {
        const hole = between(text, left, right);
        assert.equal(hole !== null && /\s/u.test(hole) && !hole.includes("\n"), true, `${left} ${JSON.stringify(hole)}`);
      }
    }
  });

  test(SHIFT_GAP_BUG, async () => {
    const html = `<article><style>
      .slide { display: inline-block; transform: translateX(-4000px); }
      .rel { display: inline-block; position: relative; left: -4000px; }
    </style>
      <p>SLIDELEFT<span class="slide">SLIDEWORD</span>SLIDERIGHT stays.</p>
      <p>RELLEFT<span class="rel">RELWORD</span>RELRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("SLIDEWORD"), false, text.slice(0, 300));
      assert.equal(text.includes("RELWORD"), false, text.slice(0, 300));
      for (const [left, right] of [["SLIDELEFT", "SLIDERIGHT"], ["RELLEFT", "RELRIGHT"]]) {
        const hole = between(text, left, right);
        assert.equal(hole !== null && /\s/u.test(hole) && !hole.includes("\n"), true, `${left} ${JSON.stringify(hole)}`);
      }
    }
  });

  test(CLIP_GAP_BUG, async () => {
    const html = `<article><style>
      .half { display: inline-block; width: 80px; clip-path: inset(50%); }
    </style>
      <p>HALFLEFT<span class="half">HALFWORD</span>HALFRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("HALFWORD"), false, text.slice(0, 240));
      const hole = between(text, "HALFLEFT", "HALFRIGHT");
      assert.equal(hole !== null && /\s/u.test(hole) && !hole.includes("\n"), true, JSON.stringify(hole));
    }
  });

  test(NESTED_GAP_BUG, async () => {
    const html = `<article><style>
      .h0 { display: inline-block; width: 80px; height: 0; overflow: hidden; }
      .ind { display: inline-block; width: 80px; overflow: hidden; text-indent: -9999px; white-space: nowrap; }
    </style>
      <p>HCHILDLEFT<span class="h0"><em>HCHILDWORD</em></span>HCHILDRIGHT stays.</p>
      <p>ICHILDLEFT<span class="ind"><em>ICHILDWORD</em></span>ICHILDRIGHT stays.</p>
      <p>IKEEPLEFT<span class="ind">IKEEPWORD</span>IKEEPRIGHT stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("HCHILDWORD"), false, text.slice(0, 400));
      assert.equal(text.includes("ICHILDWORD"), false, text.slice(0, 400));
      assert.equal(text.includes("IKEEPWORD"), false, text.slice(0, 400));
      const kept = between(text, "IKEEPLEFT", "IKEEPRIGHT");
      assert.equal(kept !== null && /\s/u.test(kept), true, JSON.stringify(kept));
      for (const [left, right] of [["HCHILDLEFT", "HCHILDRIGHT"], ["ICHILDLEFT", "ICHILDRIGHT"]]) {
        const hole = between(text, left, right);
        assert.equal(hole !== null && /\s/u.test(hole) && !hole.includes("\n"), true, `${left} ${JSON.stringify(hole)}`);
      }
    }
  });

  test(BLOCK_ZERO_BUG, async () => {
    const html = `<article><style>
      .bz { display: block; height: 0; overflow: hidden; }
    </style>
      <div>BLOCKLEFT<span class="bz">BLOCKWORD</span>BLOCKRIGHT stays.</div>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("BLOCKWORD"), false, text.slice(0, 240));
      const hole = between(text, "BLOCKLEFT", "BLOCKRIGHT");
      assert.equal(hole !== null && hole.includes("\n"), true, JSON.stringify(hole));
    }
  });
});

const CURVE_OFF_BUG = "A curve or an arc parked off the box is still read aloud";
const SHAPE_BOW_BUG = "A shape of curves that covers the line is left unspoken";
const SVG_FLAT_BUG = "An SVG clip that is a flat line across the box is still read aloud";
const SUBTRACT_BUG = "A subtracted mask is still read aloud";
const INTERSECT_BUG = "Two separated mask layers intersected together are still read aloud";
const EXCLUDE_PART_BUG = "Separated mask layers that exclude each other hide the words they show";
const OPPOSITE_BUG = "A clip of two opposite shapes that both paint is left unspoken";
const EVEN_OTHER_BUG = "An evenodd clip that is not a repeated path is still read aloud";
const HOST_BOX_BUG = "A generated label is clipped against its host box";

describe("clips and masks from the 20261224 fuzz", { skip }, () => {
  const face = "article, p, div { font: 20px/30px Georgia, serif; } p { width: 420px; }";

  test("a covering arc stays spoken and a straight path off the box stays unspoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .arc { clip-path: path("M 0 36 A 180 48 0 0 1 360 36 L 360 0 L 0 0 Z"); }
        .cub { clip-path: path("M 0 30 C 80 -20 240 60 380 8 L 380 0 L 0 0 Z"); }
        .sh { clip-path: shape(from 0px 34px, arc to 340px 34px of 80px, line to 340px 0px, line to 0px 0px, close); }
        .line { clip-path: path("M -400 0 L -300 0 L -300 40 Z"); }
      </style>
      <p class="arc">ARCONXP an arc with area covers this line.</p>
      <p class="cub">CUBONXP a cubic covers this line.</p>
      <p class="sh">SHONXP a shape arc covers this line.</p>
      <p class="line">LINOFFP a straight path sits off this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /ARCONXP/);
    assert.match(text, /CUBONXP/);
    assert.match(text, /SHONXP/);
    assert.equal(text.includes("LINOFFP"), false, text.slice(0, 300));
  });

  test(CURVE_OFF_BUG, async () => {
    const html = `<article><style>${face}
      .cub { clip-path: path("M -400 0 C -360 48 -320 48 -280 0 Z"); }
      .arc { clip-path: path("M -400 0 A 48 48 0 1 1 -300 0 Z"); }
      .sh { clip-path: shape(from -420px 0px, arc to -300px 10px of 60px, close); }
      .bef::before { content: " CUBBEFP"; display: block; clip-path: path("M -400 0 C -360 48 -320 48 -280 0 Z"); }
      .shb::before { content: " SHOFFBF"; display: block; clip-path: shape(from -420px 0px, arc to -300px 10px of 60px, close); }
    </style>
      <p class="cub">CUBOFFP a cubic sits off this line.</p>
      <p class="arc">ARCOFFP an arc sits off this line.</p>
      <p class="sh">SHOFFP a shape arc sits off this line.</p>
      <p class="bef"></p>
      <p class="shb"></p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.c{clip-path:path("M -400 0 C -360 48 -320 48 -280 0 Z")}</style><p class="c">CUBSHDP a cubic sits off this line.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["CUBOFFP", "ARCOFFP", "SHOFFP", "CUBBEFP", "SHOFFBF", "CUBSHDP"]) {
        assert.equal(text.includes(token), false, text.slice(0, 500));
      }
    }
  });

  test("a curve that starts on the box stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .on { clip-path: shape(from 0px 20px, curve to 300px 20px with 120px -10px, line to 300px 0px, line to 0px 0px, close); }
        .lines { clip-path: shape(from 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close); }
      </style>
      <p class="on">CURVONP a curve starts on this line.</p>
      <p class="lines">SHLINEP a shape of lines covers this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /CURVONP/);
    assert.match(text, /SHLINEP/);
  });

  test(SHAPE_BOW_BUG, async () => {
    const html = `<article><style>${face}
      .bow { clip-path: shape(from -20px 2px, curve to 400px 2px with 180px 2px, curve to 400px 40px with 400px 20px, curve to -20px 40px with 180px 40px, close); }
    </style>
      <p class="bow">BOWSHAP curves cover this line from outside.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.match(text, /BOWSHAP/);
  });

  test("a covering SVG circle stays spoken and a zero rect stays unspoken", async () => {
    const text = await extracted(
      `<article><style>${face}</style>
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="circon"><circle cx="90" cy="16" r="48"/></clipPath>
        <clipPath id="circoff"><circle cx="-220" cy="16" r="12"/></clipPath>
        <clipPath id="zerorect"><rect width="0" height="0"/></clipPath>
      </svg>
      <p style="clip-path:url(#circon)">CIRCOVER a circle covers this line.</p>
      <p style="clip-path:url(#circoff)">CIROFFED a circle sits off this line.</p>
      <p style="clip-path:url(#zerorect)">ZERORECT a zero rect stays unspoken.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /CIRCOVER/);
    assert.equal(text.includes("CIROFFED"), false, text.slice(0, 300));
    assert.equal(text.includes("ZERORECT"), false, text.slice(0, 300));
  });

  test(SVG_FLAT_BUG, async () => {
    const html = `<article><style>${face}</style>
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="flatrect"><rect x="0" y="14" width="400" height="0"/></clipPath>
        <clipPath id="flatell"><ellipse cx="180" cy="14" rx="160" ry="0"/></clipPath>
        <clipPath id="flatpoly"><polygon points="0,14 400,14 200,14"/></clipPath>
        <clipPath id="flatline"><polyline points="0,14 400,14"/></clipPath>
      </svg>
      <p style="clip-path:url(#flatrect)">FLATRECT a flat rect crosses this line.</p>
      <p style="clip-path:url(#flatell)">FLATELIP a flat ellipse crosses this line.</p>
      <p style="clip-path:url(#flatpoly)">FLATPOLY a flat polygon crosses this line.</p>
      <p style="clip-path:url(#flatline)">FLATLINE a polyline crosses this line.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<svg width="0" height="0"><clipPath id="sflat"><rect x="0" y="14" width="400" height="0"/></clipPath></svg><style>.f{clip-path:url(#sflat)}</style><p class="f">FLATSHAD a flat rect crosses this line.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["FLATRECT", "FLATELIP", "FLATPOLY", "FLATLINE", "FLATSHAD"]) {
        assert.equal(text.includes(token), false, text.slice(0, 500));
      }
    }
  });

  test("added mask layers stay spoken and a full layer minus nothing stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .add, .keep, .ex {
          mask-image: linear-gradient(black, black), linear-gradient(black, black);
          -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
        }
        .add { mask-composite: add; -webkit-mask-composite: source-over; }
        .ex { mask-composite: exclude; -webkit-mask-composite: xor; }
        .keep {
          mask-size: auto, 0px 0px; -webkit-mask-size: auto, 0px 0px;
          mask-repeat: no-repeat, no-repeat; -webkit-mask-repeat: no-repeat, no-repeat;
          mask-composite: subtract;
        }
      </style>
      <p class="add">ADDCOVER two layers add.</p>
      <p class="ex">EXCLFULL two layers exclude.</p>
      <p class="keep">SUBKEPT a full layer minus nothing.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /ADDCOVER/);
    assert.match(text, /SUBKEPT/);
    assert.equal(text.includes("EXCLFULL"), false, text.slice(0, 300));
  });

  test(SUBTRACT_BUG, async () => {
    const html = `<article><style>${face}
      .sub, .dest, .src, .bef::before {
        mask-image: linear-gradient(black, black), linear-gradient(black, black);
        -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
      }
      .sub { mask-composite: subtract; }
      .dest { -webkit-mask-composite: destination-out; }
      .src { -webkit-mask-composite: source-out; }
      .bef::before { content: " SUBBEFOR"; display: inline-block; width: 140px; mask-composite: subtract; }
    </style>
      <p class="sub">SUBTRACT two layers subtract.</p>
      <p class="dest">DESTOUTP two layers use destination out.</p>
      <p class="src">SRCOUTP two layers use source out.</p>
      <p>QLEFT<span class="bef"></span>QRIGHT stays.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.s{mask-image:linear-gradient(black,black),linear-gradient(black,black);-webkit-mask-image:linear-gradient(black,black),linear-gradient(black,black);mask-composite:subtract}</style><p class="s">SUBSHADO two layers subtract.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["SUBTRACT", "DESTOUTP", "SRCOUTP", "SUBBEFOR", "SUBSHADO"]) {
        assert.equal(text.includes(token), false, text.slice(0, 500));
      }
    }
  });

  test("two full mask layers that intersect stay spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .full {
          mask-image: linear-gradient(black, black), linear-gradient(black, black);
          -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
          mask-composite: intersect;
        }
      </style>
      <p class="full">INTFULLP two full layers intersect.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /INTFULLP/);
  });

  test(INTERSECT_BUG, async () => {
    const html = `<article><style>${face}
      .gap {
        mask-image: linear-gradient(black, black), linear-gradient(black, black);
        -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
        mask-size: 64px 100%, 64px 100%;
        -webkit-mask-size: 64px 100%, 64px 100%;
        mask-repeat: no-repeat, no-repeat;
        -webkit-mask-repeat: no-repeat, no-repeat;
        mask-position: 0px 0px, 240px 0px;
        -webkit-mask-position: 0px 0px, 240px 0px;
        mask-composite: intersect;
      }
    </style>
      <p class="gap">INTGAPED two masks sit apart and intersect.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.equal(text.includes("INTGAPED"), false, text.slice(0, 300));
  });

  test("identical excluded layers stay unspoken and added windows stay spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .full, .add {
          mask-image: linear-gradient(black, black), linear-gradient(black, black);
          -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
        }
        .add {
          mask-size: 72px 100%, 72px 100%;
          -webkit-mask-size: 72px 100%, 72px 100%;
          mask-repeat: no-repeat, no-repeat;
          -webkit-mask-repeat: no-repeat, no-repeat;
          mask-position: 0px 0px, 220px 0px;
          -webkit-mask-position: 0px 0px, 220px 0px;
          mask-composite: add;
          -webkit-mask-composite: source-over;
        }
        .full { mask-composite: exclude; -webkit-mask-composite: xor; }
      </style>
      <p class="full">EXCFULLP two identical layers exclude.</p>
      <p class="add">ADDPARTS the same windows added together.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("EXCFULLP"), false, text.slice(0, 240));
    assert.match(text, /ADDPARTS/);
  });

  test(EXCLUDE_PART_BUG, async () => {
    const html = `<article><style>${face}
      .part {
        mask-image: linear-gradient(black, black), linear-gradient(black, black);
        -webkit-mask-image: linear-gradient(black, black), linear-gradient(black, black);
        mask-size: 72px 100%, 72px 100%;
        -webkit-mask-size: 72px 100%, 72px 100%;
        mask-repeat: no-repeat, no-repeat;
        -webkit-mask-repeat: no-repeat, no-repeat;
        mask-position: 0px 0px, 220px 0px;
        -webkit-mask-position: 0px 0px, 220px 0px;
        mask-composite: exclude;
        -webkit-mask-composite: xor;
      }
    </style>
      <p class="part">EXCPARTS the left window and the far window both stay.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.match(text, /EXCPARTS/);
  });

  test("a single covering path stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .cover { clip-path: path("M 0 0 H 400 V 36 H 0 Z"); }
      </style>
      <p class="cover">PATHCOVER a single path covers this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /PATHCOVER/);
  });

  test(OPPOSITE_BUG, async () => {
    const html = `<article><style>${face}
      .path { clip-path: path("M 0 0 H 170 V 40 H 0 Z M 210 40 H 380 V 0 H 210 Z"); }
      .shape { clip-path: shape(from 0px 0px, line to 170px 0px, line to 170px 36px, line to 0px 36px, close, move to 210px 36px, line to 380px 36px, line to 380px 0px, line to 210px 0px, close); }
    </style>
      <p class="path">OPPOSITE two opposite halves both cover this line.</p>
      <p class="shape">SHOPPOSE two opposite shapes both cover this line.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.match(text, /OPPOSITE/);
      assert.match(text, /SHOPPOSE/);
    }
  });

  test("a repeated path stays unspoken and a covering shape stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .path { clip-path: path(evenodd, "M 0 0 H 400 V 36 H 0 Z M 0 0 h 400 v 36 h -400 Z"); }
        .lines { clip-path: shape(from 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close); }
      </style>
      <p class="path">PATHEVEN the same rect written twice.</p>
      <p class="lines">SHAPELINE a shape of lines covers this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("PATHEVEN"), false, text.slice(0, 240));
    assert.match(text, /SHAPELINE/);
  });

  test(EVEN_OTHER_BUG, async () => {
    const html = `<article><style>${face}
      .shape { clip-path: shape(evenodd from 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close, move to 0px 0px, line to 400px 0px, line to 400px 36px, line to 0px 36px, close); }
      .poly { clip-path: polygon(evenodd, 0px 0px, 400px 0px, 400px 36px, 0px 36px, 0px 0px, 400px 0px, 400px 36px, 0px 36px); }
    </style>
      <p class="shape">SHAPEEVEN two identical shapes cancel.</p>
      <p class="poly">POLYDUBL a polygon traced twice.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("SHAPEEVEN"), false, text.slice(0, 300));
      assert.equal(text.includes("POLYDUBL"), false, text.slice(0, 300));
    }
  });

  test("a parked polygon on a label stays unspoken and a covering mask stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .away::before { content: " POLYAWAY"; display: inline-block; width: 120px; clip-path: polygon(-400px 0px, -300px 0px, -300px 30px); }
        .cover::before {
          content: " MASKCOVER";
          display: inline-block; width: 150px;
          mask-image: linear-gradient(black, black);
          -webkit-mask-image: linear-gradient(black, black);
        }
      </style>
      <p>AWAYL<span class="away"></span>AWAYR stays.</p>
      <p>COVERL<span class="cover"></span>COVERR stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("POLYAWAY"), false, text.slice(0, 240));
    assert.match(text, /MASKCOVER/);
    assert.match(text, /AWAYL/);
    assert.match(text, /COVERL/);
  });

  test(HOST_BOX_BUG, async () => {
    const html = `<article><style>${face}
      .wide { position: relative; width: 560px; height: 44px; padding-left: 160px; }
      .poly::before {
        content: " POLYHOST";
        position: absolute; left: 0; top: 6px; width: 110px; height: 28px;
        clip-path: polygon(200px 0px, 280px 0px, 280px 24px);
      }
      .mask::before {
        content: " MASKHOST";
        position: absolute; left: 0; top: 8px; width: 110px; height: 28px;
        mask-image: linear-gradient(black, black);
        -webkit-mask-image: linear-gradient(black, black);
        mask-size: 40px 28px; -webkit-mask-size: 40px 28px;
        mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat;
        mask-position: 240px 0px; -webkit-mask-position: 240px 0px;
      }
    </style>
      <p class="wide poly">HOSTLINE the host line stays clear of the label.</p>
      <p class="wide mask">MASKLINE the host line stays clear of the mask.</p>
      <div id="host"></div>
      <p>${SLOT_PAD}</p></article>`;
    const setup = `document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = '<style>.w{position:relative;width:560px;height:40px;padding-left:160px}.w::before{content:" POLYSHAD";position:absolute;left:0;top:6px;width:110px;height:28px;clip-path:polygon(200px 0px, 280px 0px, 280px 24px)}</style><p class="w">SHADLINE the shadow host stays.</p>';`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html, setup));
    for (const text of results) {
      for (const token of ["POLYHOST", "MASKHOST", "POLYSHAD"]) {
        assert.equal(text.includes(token), false, text.slice(0, 500));
      }
      assert.match(text, /HOSTLINE/);
      assert.match(text, /MASKLINE/);
      assert.match(text, /SHADLINE/);
    }
  });
});

const CURVE_JOIN_BUG = "A curve joining two opposite halves leaves both unspoken";
const EVEN_CURVE_BUG = "An evenodd curve traced twice is still read aloud";
const SVG_OPPO_BUG = "An SVG clip of two opposite halves is left unspoken";
const SVG_EVEN_BUG = "An evenodd SVG clip that paints nothing is still read aloud";
const POLY_HOLE_BUG = "A nonzero polygon hole that covers the line is still read aloud";
const CONTROL_BOW_BUG = "A curve whose control sits on the line is still read aloud";
const SHAPE_ARC_BUG = "A shape arc whose bow misses the box is still read aloud";
const PAD_CLIP_BUG = "A clip that covers only the padding is still read aloud";
const PAD_MASK_BUG = "A mask that covers only the padding is still read aloud";
const DESTIN_BUG = "A destination-in mask of separated windows is still read aloud";
const COPY_MASK_BUG = "An empty mask layer copied over the line is still read aloud";
const BORDER_BOX_BUG = "A border-box label closed by an inset is still read aloud";
const INLINE_SCALE_BUG = "A scale on an inline run leaves painted words unspoken";
const NESTED_CLIP_BUG = "A nested clip lets the words beside its box touch";

describe("clips and gaps from the 20261225 fuzz", { skip }, () => {
  const face = "article, p, div, span { font: 20px/30px Georgia, serif; } p { width: 420px; }";

  function between(text, left, right) {
    const at = text.indexOf(left);
    if (at < 0) return null;
    const rest = text.slice(at + left.length);
    const end = rest.indexOf(right);
    return end < 0 ? null : rest.slice(0, end);
  }

  test("a plain path stays spoken and a path arc off the box stays unspoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .cover { clip-path: path("M 0 0 H 400 V 36 H 0 Z"); }
        .arc { clip-path: path("M 20 -8 A 26 26 0 0 1 70 -8 Z"); }
        .dot { clip-path: path("M 0 0 Z"); }
      </style>
      <p class="cover">COVERED a plain path covers this line.</p>
      <p class="arc">PTHARUP a small arc bows away from this line.</p>
      <p class="dot">DOTPATH a point path stays unspoken.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /COVERED/);
    assert.equal(text.includes("PTHARUP"), false, text.slice(0, 240));
    assert.equal(text.includes("DOTPATH"), false, text.slice(0, 240));
  });

  test(CURVE_JOIN_BUG, async () => {
    const html = `<article><style>${face}
      .path { clip-path: path("M 0 0 L 150 0 L 150 36 L 0 36 Z M 300 0 L 150 0 L 150 36 L 300 36 Z C 300 0 300 0 300 0"); }
      .shape { clip-path: shape(from 0px 0px, line to 150px 0px, line to 150px 36px, curve to 0px 36px with 110px 36px / 40px 36px, close, move to 300px 0px, line to 150px 0px, line to 150px 36px, curve to 300px 36px with 200px 36px / 260px 36px, close); }
    </style>
      <p class="path">CURVOPP opposite curves both cover this line.</p>
      <p class="shape">SHCUROP opposite shape curves both cover.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.match(text, /CURVOPP/);
      assert.match(text, /SHCUROP/);
    }
  });

  test(EVEN_CURVE_BUG, async () => {
    const html = `<article><style>${face}
      .path { clip-path: path(evenodd, "M 0 0 L 400 0 L 400 36 C 300 36 100 36 0 36 L 0 0 L 400 0 L 400 36 C 280 36 80 36 0 36 Z"); }
      .shape { clip-path: shape(evenodd from 0px 0px, line to 400px 0px, line to 400px 36px, curve to 0px 36px with 300px 36px / 100px 36px, close, move to 0px 0px, line to 400px 0px, line to 400px 36px, curve to 0px 36px with 280px 36px / 80px 36px, close); }
    </style>
      <p class="path">CURVDBL an evenodd curve traced twice.</p>
      <p class="shape">SHCURVE an evenodd shape traced twice.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("CURVDBL"), false, text.slice(0, 300));
      assert.equal(text.includes("SHCURVE"), false, text.slice(0, 300));
    }
  });

  test("a fresh covering svg rect stays spoken and a zero rect stays unspoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .cov { clip-path: url(#svgcovr); }
        .zero { clip-path: url(#svgzero); }
      </style>
      <svg width="0" height="0"><clipPath id="svgcovr"><rect width="400" height="80"/></clipPath><clipPath id="svgzero"><rect width="0" height="0"/></clipPath></svg>
      <p class="cov">SVGCOVR a covering rect stays.</p>
      <p class="zero">SVGZERO a zero rect stays unspoken.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /SVGCOVR/);
    assert.equal(text.includes("SVGZERO"), false, text.slice(0, 240));
  });

  test(SVG_OPPO_BUG, async () => {
    const html = `<article><style>${face}.opp { clip-path: url(#svgoppo); }</style>
      <svg width="0" height="0"><clipPath id="svgoppo"><path d="M 0 0 L 150 0 L 150 36 L 0 36 Z M 300 0 L 150 0 L 150 36 L 300 36 Z"/></clipPath></svg>
      <p class="opp">SVGOPPO opposite svg halves both cover.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.match(text, /SVGOPPO/);
  });

  test(SVG_EVEN_BUG, async () => {
    const html = `<article><style>${face}
      .dbl { clip-path: url(#svgdble); }
      .poly { clip-path: url(#svgpoly); }
      .hole { clip-path: url(#svghole); }
    </style>
      <svg width="0" height="0">
        <clipPath id="svgdble" clip-rule="evenodd"><path clip-rule="evenodd" d="M 0 0 L 400 0 L 400 36 L 0 36 Z M 0 0 L 400 0 L 400 36 L 0 36 Z"/></clipPath>
        <clipPath id="svgpoly" clip-rule="evenodd"><polygon clip-rule="evenodd" points="0,0 400,0 400,36 0,36 0,0 400,0 400,36 0,36"/></clipPath>
        <clipPath id="svghole" clip-rule="evenodd"><path clip-rule="evenodd" d="M -20 -20 H 460 V 80 H -20 Z M 0 0 H 440 V 60 H 0 Z"/></clipPath>
      </svg>
      <p class="dbl">SVGDBLE an evenodd svg path traced twice.</p>
      <p class="poly">SVGPOLY an evenodd svg polygon traced twice.</p>
      <p class="hole">SVGHOLE the word sits in the hole.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("SVGDBLE"), false, text.slice(0, 300));
      assert.equal(text.includes("SVGPOLY"), false, text.slice(0, 300));
      assert.equal(text.includes("SVGHOLE"), false, text.slice(0, 300));
    }
  });

  test("an evenodd polygon hole stays unspoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .even { clip-path: polygon(evenodd, -30px -30px, 460px -30px, 460px 80px, -30px 80px, -30px -30px, 0px 0px, 0px 60px, 440px 60px, 440px 0px, 0px 0px); }
      </style>
      <p class="even">POLYEVN an evenodd hole covers this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("POLYEVN"), false, text.slice(0, 240));
  });

  test(POLY_HOLE_BUG, async () => {
    const html = `<article><style>${face}
      .out { clip-path: polygon(-30px -30px, 460px -30px, 460px 80px, -30px 80px, -30px -30px, 0px 0px, 0px 60px, 440px 60px, 440px 0px, 0px 0px); }
    </style>
      <p class="out">POLYOUT a nonzero hole covers this line.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.equal(text.includes("POLYOUT"), false, text.slice(0, 240));
  });

  test(CONTROL_BOW_BUG, async () => {
    const html = `<article><style>${face}
      .ctl { clip-path: path("M -220 8 C 80 8 -220 8 -160 14 Z"); }
    </style>
      <p class="ctl">CTLCURV a control sits on the line and the bow does not.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.equal(text.includes("CTLCURV"), false, text.slice(0, 240));
  });

  test(SHAPE_ARC_BUG, async () => {
    const html = `<article><style>${face}
      .sh { clip-path: shape(from 20px -8px, arc to 70px -8px of 26px small cw, close); }
    </style>
      <p class="sh">SHARCUP a small arc bows away from this line.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.equal(text.includes("SHARCUP"), false, text.slice(0, 240));
  });

  test("an open line stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}</style><p>PADOPEN the open line stays.</p><p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /PADOPEN/);
  });

  test(PAD_CLIP_BUG, async () => {
    const html = `<article><style>${face}
      .pad { padding: 48px; width: 280px; clip-path: polygon(0px 0px, 22px 0px, 22px 22px); }
    </style>
      <p class="pad">PADCLIP only the padding corner is clipped in.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.equal(text.includes("PADCLIP"), false, text.slice(0, 240));
  });

  test(PAD_MASK_BUG, async () => {
    const html = `<article><style>${face}
      .pad {
        padding: 48px; width: 280px;
        mask-image: linear-gradient(#000, #000); -webkit-mask-image: linear-gradient(#000, #000);
        mask-size: 20px 20px; -webkit-mask-size: 20px 20px;
        mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat;
        mask-position: 0 0; -webkit-mask-position: 0 0;
      }
    </style>
      <p class="pad">PADMASK only the padding corner is masked in.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.equal(text.includes("PADMASK"), false, text.slice(0, 240));
  });

  test("source-in of separated windows stays unspoken and a full mask stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .src {
          mask-image: linear-gradient(#000, #000), linear-gradient(#000, #000);
          -webkit-mask-image: linear-gradient(#000, #000), linear-gradient(#000, #000);
          mask-size: 48px 100%, 48px 100%; -webkit-mask-size: 48px 100%, 48px 100%;
          mask-repeat: no-repeat, no-repeat; -webkit-mask-repeat: no-repeat, no-repeat;
          mask-position: 0 0, 240px 0; -webkit-mask-position: 0 0, 240px 0;
          -webkit-mask-composite: source-in;
        }
        .stay { mask-image: linear-gradient(#000, #000); -webkit-mask-image: linear-gradient(#000, #000); }
      </style>
      <p class="src">SRCINWP source in on two separated windows.</p>
      <p class="stay">MASKSTAY a full mask stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("SRCINWP"), false, text.slice(0, 240));
    assert.match(text, /MASKSTAY/);
  });

  test(DESTIN_BUG, async () => {
    const html = `<article><style>${face}
      .dest {
        mask-image: linear-gradient(#000, #000), linear-gradient(#000, #000);
        -webkit-mask-image: linear-gradient(#000, #000), linear-gradient(#000, #000);
        mask-size: 48px 100%, 48px 100%; -webkit-mask-size: 48px 100%, 48px 100%;
        mask-repeat: no-repeat, no-repeat; -webkit-mask-repeat: no-repeat, no-repeat;
        mask-position: 0 0, 240px 0; -webkit-mask-position: 0 0, 240px 0;
        -webkit-mask-composite: destination-in;
      }
    </style>
      <p class="dest">DESTINW destination in on two separated windows.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.equal(text.includes("DESTINW"), false, text.slice(0, 240));
  });

  test(COPY_MASK_BUG, async () => {
    const html = `<article><style>${face}
      .copy {
        mask-image: linear-gradient(transparent, transparent), linear-gradient(#000, #000);
        -webkit-mask-image: linear-gradient(transparent, transparent), linear-gradient(#000, #000);
        -webkit-mask-composite: copy;
      }
    </style>
      <p class="copy">COPYEMP an empty layer copied over a full one.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) assert.equal(text.includes("COPYEMP"), false, text.slice(0, 240));
  });

  test("an open border-box label stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .boxok::before {
          content: " BOXOPEN";
          display: inline-block;
          box-sizing: border-box;
          width: 140px; height: 40px;
          padding: 4px;
          overflow: hidden;
          clip-path: inset(4px);
        }
      </style>
      <p class="boxok">BOXKEEP the open label stays with the host.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /BOXOPEN/);
    assert.match(text, /BOXKEEP/);
  });

  test(BORDER_BOX_BUG, async () => {
    const html = `<article><style>${face}
      .boxlab::before {
        content: " BOXLABL";
        display: inline-block;
        box-sizing: border-box;
        width: 90px; height: 80px;
        padding: 8px; border: 6px solid transparent;
        overflow: hidden;
        clip-path: inset(46px);
      }
    </style>
      <p class="boxlab">BOXHOST the host stays while the label closes.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("BOXLABL"), false, text.slice(0, 300));
      assert.match(text, /BOXHOST/);
    }
  });

  test("a flattened inline-block stays apart", async () => {
    const text = await extracted(
      `<article><style>${face}
        .flatib { display: inline-block; transform: scaleY(0); transform-origin: left center; }
      </style>
      <p>WQFLATL<span class="flatib">WQFLATM</span>WQFLATR stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("WQFLATM"), false, text.slice(0, 240));
    const gap = between(text, "WQFLATL", "WQFLATR");
    assert.equal(gap !== null && /\s/u.test(gap) && !gap.includes("\n"), true, JSON.stringify(gap));
  });

  test(INLINE_SCALE_BUG, async () => {
    const html = `<article><style>${face}
      .flatin { display: inline; transform: scaleY(0); transform-origin: left center; }
    </style>
      <p>WQINLIN<span class="flatin">WQINMID</span>WQINEND stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.match(text, /WQINMID/);
      assert.match(text, /WQINLIN/);
      assert.match(text, /WQINEND/);
    }
  });

  test(NESTED_CLIP_BUG, async () => {
    const html = `<article><style>${face}
      .nest { display: inline-block; width: 90px; height: 30px; overflow: hidden; vertical-align: bottom; }
      .nest em { font-style: normal; clip-path: inset(50%); }
    </style>
      <p>WQNESTL<span class="nest"><em>WQNESTM</em></span>WQNESTR stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    for (const text of results) {
      assert.equal(text.includes("WQNESTM"), false, text.slice(0, 240));
      const gap = between(text, "WQNESTL", "WQNESTR");
      assert.equal(gap !== null && /\s/u.test(gap) && !gap.includes("\n"), true, JSON.stringify(gap));
    }
  });
});

const PATH_BAND_BUG = "A path that meets only the padding is still read aloud";
const SHAPE_BAND_BUG = "A shape that meets only the padding is still read aloud";
const EVEN_BAND_BUG = "An evenodd polygon that meets only the padding is still read aloud";
const CIRCLE_BAND_BUG = "A circle that meets only the padding is still read aloud";
const ELLIPSE_BAND_BUG = "An ellipse that meets only the padding is still read aloud";
const INSET_BAND_BUG = "An inset that meets only the padding is still read aloud";
const LABEL_BAND_BUG = "A generated label clipped to its padding is still read aloud";
const REAL_BOW_BUG = "An evenodd shape with a real bow is still read aloud";
const PATH_HOLE_BUG = "An evenodd path hole whose edge bends is still read aloud";
const SVG_HOLE_BEND_BUG = "An SVG clip hole whose edge bends is still read aloud";
const SVG_DOUBLE_BOW_BUG = "An evenodd SVG curve traced twice is still read aloud";
const OPPOSITE_CURVE_BUG = "Opposite curved halves are left unspoken";
const MASK_ORIGIN_BUG = "A mask on the content box is left unspoken";
const DEST_ATOP_BUG = "A destination-atop mask that misses the glyphs is still read aloud";
const CLEAR_MASK_BUG = "A clear mask composite is still read aloud";

describe("clips and masks from the 20261226 fuzz", { skip }, () => {
  const face = "article, p, div, span { font: 20px/28px Georgia, serif; }";
  const pad = "padding: 48px; width: 280px;";

  async function twice(html) {
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    return results;
  }

  test("a nonzero padding polygon stays unspoken and an open line stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .poly { ${pad} clip-path: polygon(0px 0px, 36px 0px, 36px 20px, 0px 20px); }
        .keep { ${pad} clip-path: path("M 0 0 H 400 V 200 H 0 Z"); }
        .line { clip-path: path(evenodd, "M -10 -10 H 440 V 70 H -10 Z M 0 0 H 420 V 60 H 0 Z"); width: 420px; }
        .cover { clip-path: path("M 0 0 H 400 V 36 H 0 Z"); width: 420px; }
      </style>
      <p class="poly">POLYBAN a nonzero polygon sits in the padding.</p>
      <p class="keep">PADKEEP a covering path on the padded line stays.</p>
      <p class="line">LINHOLE a straight hole covers this line.</p>
      <p class="cover">CURCOVER a plain path covers this line.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("POLYBAN"), false, text.slice(0, 300));
    assert.equal(text.includes("LINHOLE"), false, text.slice(0, 300));
    assert.match(text, /PADKEEP/);
    assert.match(text, /CURCOVER/);
    assert.match(text, /PADOPEN/);
  });

  test(PATH_BAND_BUG, async () => {
    const html = `<article><style>${face} .path { ${pad} clip-path: path("M 0 0 L 36 0 L 36 20 L 0 20 Z"); }</style>
      <p class="path">PTHBAND a path band sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("PTHBAND"), false, text.slice(0, 240));
  });

  test(SHAPE_BAND_BUG, async () => {
    const html = `<article><style>${face} .shape { ${pad} clip-path: shape(from 0px 0px, line to 36px 0px, line to 36px 20px, line to 0px 20px, close); }</style>
      <p class="shape">SHPBAND a shape band sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SHPBAND"), false, text.slice(0, 240));
  });

  test(EVEN_BAND_BUG, async () => {
    const html = `<article><style>${face} .even { ${pad} clip-path: polygon(evenodd, 0px 0px, 36px 0px, 36px 20px, 0px 20px); }</style>
      <p class="even">EVNBAND an evenodd polygon sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("EVNBAND"), false, text.slice(0, 240));
  });

  test(CIRCLE_BAND_BUG, async () => {
    const html = `<article><style>${face} .circle { ${pad} clip-path: circle(12px at 12px 12px); }</style>
      <p class="circle">CIRBAND a circle sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("CIRBAND"), false, text.slice(0, 240));
  });

  test(ELLIPSE_BAND_BUG, async () => {
    const html = `<article><style>${face} .ellipse { ${pad} clip-path: ellipse(12px 12px at 12px 12px); }</style>
      <p class="ellipse">ELPBAND an ellipse sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("ELPBAND"), false, text.slice(0, 240));
  });

  test(INSET_BAND_BUG, async () => {
    const html = `<article><style>${face} .inset { ${pad} clip-path: inset(0px 0px 0px 340px); }</style>
      <p class="inset">INSBAND an inset window sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("INSBAND"), false, text.slice(0, 240));
  });

  test(LABEL_BAND_BUG, async () => {
    const html = `<article><style>${face}
      .band::before { content: " BANLABQ"; display: inline-block; width: 140px; height: 28px; padding: 48px; background: #fff; clip-path: polygon(0px 0px, 36px 0px, 36px 20px, 0px 20px); }
    </style>
      <p>HOSTBAN <span class="band"></span> LABKEEP stays.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.equal(text.includes("BANLABQ"), false, text.slice(0, 240));
      assert.match(text, /HOSTBAN/);
      assert.match(text, /LABKEEP/);
      assert.match(text, /HOSTBAN\s+LABKEEP/);
    }
  });

  test(REAL_BOW_BUG, async () => {
    const html = `<article><style>${face}
      .bow { width: 420px; clip-path: shape(evenodd from 0px 8px, curve to 400px 8px with 30px -40px / 370px -40px, line to 400px 36px, curve to 0px 36px with 370px 80px / 30px 80px, close, move to 0px 8px, curve to 400px 8px with 30px -40px / 370px -40px, line to 400px 36px, curve to 0px 36px with 370px 80px / 30px 80px, close); }
    </style>
      <p class="bow">SHBOWQQ an evenodd bow traced twice.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SHBOWQQ"), false, text.slice(0, 240));
  });

  test(PATH_HOLE_BUG, async () => {
    const html = `<article><style>${face}
      .hole { width: 420px; clip-path: path(evenodd, "M -10 -10 H 440 V 70 H -10 Z M 8 6 C 40 -24 380 -24 412 6 L 412 48 C 380 78 40 78 8 48 Z"); }
    </style>
      <p class="hole">PTHOLEQ a curved hole covers this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("PTHOLEQ"), false, text.slice(0, 240));
  });

  test(SVG_HOLE_BEND_BUG, async () => {
    const html = `<article><style>${face} .hole { width: 420px; clip-path: url(#svgholq); }</style>
      <svg width="0" height="0"><clipPath id="svgholq" clip-rule="evenodd"><path clip-rule="evenodd" d="M -10 -10 H 440 V 70 H -10 Z M 8 6 C 40 -24 380 -24 412 6 L 412 48 C 380 78 40 78 8 48 Z"/></clipPath></svg>
      <p class="hole">SVGHOLQ a curved svg hole covers this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGHOLQ"), false, text.slice(0, 240));
  });

  test(SVG_DOUBLE_BOW_BUG, async () => {
    const html = `<article><style>${face} .dbl { width: 420px; clip-path: url(#svgdblq); }</style>
      <svg width="0" height="0"><clipPath id="svgdblq" clip-rule="evenodd"><path clip-rule="evenodd" d="M 0 8 C 30 -40 370 -40 400 8 L 400 36 C 370 80 30 80 0 36 Z M 0 8 C 30 -40 370 -40 400 8 L 400 36 C 370 80 30 80 0 36 Z"/></clipPath></svg>
      <p class="dbl">SVGDBLQ an evenodd svg curve traced twice.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGDBLQ"), false, text.slice(0, 240));
  });

  test(OPPOSITE_CURVE_BUG, async () => {
    const html = `<article><style>${face}
      .opp { width: 420px; clip-path: path("M 10 10 C 40 -20 110 -20 140 10 L 140 40 L 10 40 Z M 330 10 C 300 -20 230 -20 200 10 L 200 40 L 330 40 Z"); }
    </style>
      <p class="opp">OPPCUVQ opposite curved halves both cover this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.match(text, /OPPCUVQ/);
  });

  test("a border-box mask in the padding stays unspoken and a full mask stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .border {
          ${pad}
          mask-image: linear-gradient(#000, #000); -webkit-mask-image: linear-gradient(#000, #000);
          mask-size: 40px 30px; -webkit-mask-size: 40px 30px;
          mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat;
        }
        .full { mask-image: linear-gradient(#000, #000); -webkit-mask-image: linear-gradient(#000, #000); width: 420px; }
        .copy {
          mask-image: linear-gradient(#000, #000), linear-gradient(transparent, transparent);
          -webkit-mask-image: linear-gradient(#000, #000), linear-gradient(transparent, transparent);
          -webkit-mask-composite: copy; width: 420px;
        }
      </style>
      <p class="border">MSKBDRQ a mask on the border box.</p>
      <p class="full">MSKFULL a full mask stays.</p>
      <p class="copy">COPYFUL a copied full layer stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.equal(text.includes("MSKBDRQ"), false, text.slice(0, 300));
    assert.match(text, /MSKFULL/);
    assert.match(text, /COPYFUL/);
  });

  test(MASK_ORIGIN_BUG, async () => {
    const html = `<article><style>${face}
      .origin {
        ${pad}
        mask-image: linear-gradient(#000, #000); -webkit-mask-image: linear-gradient(#000, #000);
        mask-size: 40px 30px; -webkit-mask-size: 40px 30px;
        mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat;
        mask-origin: content-box; -webkit-mask-origin: content-box;
        mask-clip: content-box; -webkit-mask-clip: content-box;
      }
    </style>
      <p class="origin">MSKORGQ a mask on the content box.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.match(text, /MSKORGQ/);
  });

  test(DEST_ATOP_BUG, async () => {
    const html = `<article><style>${face}
      .atop {
        ${pad}
        mask-image: linear-gradient(#000, #000), linear-gradient(#000, #000);
        -webkit-mask-image: linear-gradient(#000, #000), linear-gradient(#000, #000);
        mask-size: 22px 22px, auto; -webkit-mask-size: 22px 22px, auto;
        mask-repeat: no-repeat, no-repeat; -webkit-mask-repeat: no-repeat, no-repeat;
        -webkit-mask-composite: destination-atop;
      }
    </style>
      <p class="atop">DESTATQ destination atop misses the glyphs.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("DESTATQ"), false, text.slice(0, 240));
  });

  test(CLEAR_MASK_BUG, async () => {
    const html = `<article><style>${face}
      .clear {
        width: 420px;
        mask-image: linear-gradient(#000, #000), linear-gradient(#000, #000);
        -webkit-mask-image: linear-gradient(#000, #000), linear-gradient(#000, #000);
        -webkit-mask-composite: clear;
      }
    </style>
      <p class="clear">CLRASKQ a clear composite paints nothing.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("CLRASKQ"), false, text.slice(0, 240));
  });
});

describe("clips and masks from the 20261227 fuzz", { skip }, () => {
  const face = "article, p, div, span { font: 20px/28px Georgia, serif; }";
  const pad = "padding: 48px; width: 280px;";
  const svg = `<svg width="0" height="0" style="position:absolute">
    <clipPath id="svgrect"><rect x="0" y="0" width="30" height="18"/></clipPath>
    <clipPath id="svgcirc"><circle cx="14" cy="14" r="12"/></clipPath>
    <clipPath id="svgelip"><ellipse cx="16" cy="12" rx="14" ry="10"/></clipPath>
    <clipPath id="svgpoly"><polygon points="0,0 36,0 36,20 0,20"/></clipPath>
    <clipPath id="svgpthp"><path d="M 0 0 L 36 0 L 36 20 L 0 20 Z"/></clipPath>
    <clipPath id="svgtext"><text x="2" y="14" font-size="12">x</text></clipPath>
    <defs><rect id="usedrect" x="0" y="0" width="30" height="18"/></defs>
    <clipPath id="svguseq"><use href="#usedrect"/></clipPath>
    <clipPath id="svgcovr"><rect width="440" height="80"/></clipPath>
    <clipPath id="svgzero"><rect width="0" height="0"/></clipPath>
    <clipPath id="svginnr"><rect x="60" y="56" width="180" height="30"/></clipPath>
    <clipPath id="obbpoly" clipPathUnits="objectBoundingBox"><polygon points="0.15,0.35 0.85,0.35 0.85,0.7 0.15,0.7"/></clipPath>
    <clipPath id="obbpath" clipPathUnits="objectBoundingBox"><path d="M 0.15 0.35 H 0.85 V 0.7 H 0.15 Z"/></clipPath>
    <clipPath id="obbrect" clipPathUnits="objectBoundingBox"><rect x="0.15" y="0.35" width="0.7" height="0.4"/></clipPath>
    <clipPath id="obbtall" clipPathUnits="objectBoundingBox"><rect x="0.15" y="0.2" width="0.7" height="0.6"/></clipPath>
  </svg>`;

  async function twice(html) {
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    return results;
  }

  const SVG_RECT_BUG = "An SVG rect that meets only the padding is still read aloud";
  const SVG_CIRCLE_BUG = "An SVG circle that meets only the padding is still read aloud";
  const SVG_ELLIPSE_BUG = "An SVG ellipse that meets only the padding is still read aloud";
  const SVG_POLY_BUG = "An SVG polygon that meets only the padding is still read aloud";
  const SVG_PATH_BUG = "An SVG path that meets only the padding is still read aloud";
  const SVG_TEXT_BUG = "An SVG text clip that misses the line is still read aloud";
  const SVG_USE_BUG = "An SVG use that meets only the padding is still read aloud";
  const SHAPE_ARC_BUG = "An evenodd shape traced twice with an arc is still read aloud";
  const CALC_INSET_BUG = "An inset written with calc() that meets only the padding is still read aloud";
  const CIRCLE_AT_BUG = "A circle with no radius that sits in the padding is still read aloud";
  const ELLIPSE_AT_BUG = "An ellipse with no radius that sits in the padding is still read aloud";
  const GRADIENT_BUG = "A gradient that meets only the padding is still read aloud";
  const INK_CLIP_BUG = "Text filled by a solid background clipped to the glyphs is left unspoken";
  const INK_LABEL_BUG = "A generated label filled by a solid background clipped to the glyphs is left unspoken";
  const OBB_POLY_BUG = "An object-bounding-box polygon that covers the line is left unspoken";
  const OBB_PATH_BUG = "An object-bounding-box path that covers the line is left unspoken";
  const OBB_RECT_BUG = "An object-bounding-box rect that covers the line is left unspoken";

  test("a covering SVG rect stays spoken and a zero rect stays unspoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .cov { clip-path: url(#svgcovr); width: 440px; }
        .zero { clip-path: url(#svgzero); width: 440px; }
        .inn { ${pad} clip-path: url(#svginnr); }
        .tall { ${pad} clip-path: url(#obbtall); }
      </style>
      ${svg}
      <p class="cov">SVGCOVR a covering rect stays.</p>
      <p class="zero">SVGZERO a zero rect stays unspoken.</p>
      <p class="inn">SVGINNR a rect over the glyphs stays.</p>
      <p class="tall">OBBTALL a taller object box rect stays.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /SVGCOVR/);
    assert.equal(text.includes("SVGZERO"), false, text.slice(0, 300));
    assert.match(text, /SVGINNR/);
    assert.match(text, /OBBTALL/);
    assert.match(text, /PADOPEN/);
  });

  test(SVG_RECT_BUG, async () => {
    const html = `<article><style>${face} .rect { ${pad} clip-path: url(#svgrect); }</style>${svg}
      <p class="rect">SVGRECT a rect sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGRECT"), false, text.slice(0, 240));
  });

  test(SVG_CIRCLE_BUG, async () => {
    const html = `<article><style>${face} .circ { ${pad} clip-path: url(#svgcirc); }</style>${svg}
      <p class="circ">SVGCIRC a circle sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGCIRC"), false, text.slice(0, 240));
  });

  test(SVG_ELLIPSE_BUG, async () => {
    const html = `<article><style>${face} .elip { ${pad} clip-path: url(#svgelip); }</style>${svg}
      <p class="elip">SVGELIP an ellipse sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGELIP"), false, text.slice(0, 240));
  });

  test(SVG_POLY_BUG, async () => {
    const html = `<article><style>${face} .poly { ${pad} clip-path: url(#svgpoly); }</style>${svg}
      <p class="poly">SVGPOLY a polygon sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGPOLY"), false, text.slice(0, 240));
  });

  test(SVG_PATH_BUG, async () => {
    const html = `<article><style>${face} .path { ${pad} clip-path: url(#svgpthp); }</style>${svg}
      <p class="path">SVGPTHP a path sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGPTHP"), false, text.slice(0, 240));
  });

  test(SVG_TEXT_BUG, async () => {
    const html = `<article><style>${face} .text { ${pad} clip-path: url(#svgtext); }</style>${svg}
      <p class="text">SVGTEXT a text clip misses this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGTEXT"), false, text.slice(0, 240));
  });

  test(SVG_USE_BUG, async () => {
    const html = `<article><style>${face} .use { ${pad} clip-path: url(#svguseq); }</style>${svg}
      <p class="use">SVGUSEQ a use sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SVGUSEQ"), false, text.slice(0, 240));
  });

  test("a shape arc that covers the line stays spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .cover { width: 440px; clip-path: shape(from 0px 4px, line to 420px 4px, arc to 420px 48px of 40px, line to 0px 48px, close); }
        .cent { width: 440px; clip-path: circle(at 50% 50%); }
        .elcent { width: 440px; clip-path: ellipse(at 50% 50%); }
        .cov { ${pad} clip-path: inset(40px calc(100% - 240px) 20px 60px); }
        .full { ${pad} mask-image: linear-gradient(transparent 0 40px, #000 40px); -webkit-mask-image: linear-gradient(transparent 0 40px, #000 40px); mask-size: 100% 100%; -webkit-mask-size: 100% 100%; }
        .stroke { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 1px #141414; }
      </style>
      <p class="cover">SHARCCOV a shape arc covers this line.</p>
      <p class="cent">CIRCENT a circle with no radius covers this line.</p>
      <p class="elcent">ELPCENT an ellipse with no radius covers this line.</p>
      <p class="cov">CALCCOV a calc inset covers the line.</p>
      <p class="full">MSKGRDC a gradient covers the glyphs.</p>
      <p class="stroke">INKSTRK a stroke keeps this line.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    for (const token of ["SHARCCOV", "CIRCENT", "ELPCENT", "CALCCOV", "MSKGRDC", "INKSTRK", "PADOPEN"]) {
      assert.match(text, new RegExp(token));
    }
  });

  test(SHAPE_ARC_BUG, async () => {
    const html = `<article><style>${face}
      .bow { width: 440px; clip-path: shape(evenodd from 0px 8px, line to 420px 8px, arc to 420px 40px of 50px, line to 0px 40px, arc to 0px 8px of 50px, close, move to 0px 8px, line to 420px 8px, arc to 420px 40px of 50px, line to 0px 40px, arc to 0px 8px of 50px, close); }
    </style>
      <p class="bow">SHARCDB an evenodd arc traced twice.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SHARCDB"), false, text.slice(0, 240));
  });

  test(CALC_INSET_BUG, async () => {
    const html = `<article><style>${face}
      .rect { ${pad} clip-path: rect(0px 30px 18px 0px); }
      .xywh { ${pad} clip-path: xywh(0px 0px 30px 18px); }
      .calc { ${pad} clip-path: inset(0px calc(100% - 30px) calc(100% - 18px) 0px); }
    </style>
      <p class="rect">RECTPAD a rect window sits in the padding.</p>
      <p class="xywh">XYWHPAD an xywh window sits in the padding.</p>
      <p class="calc">CALCPAD a calc inset sits in the padding.</p>
      <p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      for (const token of ["RECTPAD", "XYWHPAD", "CALCPAD"]) {
        assert.equal(text.includes(token), false, text.slice(0, 300));
      }
    }
  });

  test(CIRCLE_AT_BUG, async () => {
    const html = `<article><style>${face} .circ { ${pad} clip-path: circle(at 12px 12px); }</style>
      <p class="circ">CIRAT12 a circle with no radius sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("CIRAT12"), false, text.slice(0, 240));
  });

  test(ELLIPSE_AT_BUG, async () => {
    const html = `<article><style>${face} .elip { ${pad} clip-path: ellipse(at 12px 12px); }</style>
      <p class="elip">ELPAT12 an ellipse with no radius sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("ELPAT12"), false, text.slice(0, 240));
  });

  test(GRADIENT_BUG, async () => {
    const html = `<article><style>${face}
      .lin { ${pad} mask-image: linear-gradient(#000 0 20px, transparent 20px); -webkit-mask-image: linear-gradient(#000 0 20px, transparent 20px); mask-size: 100% 100%; -webkit-mask-size: 100% 100%; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }
      .rad { ${pad} mask-image: radial-gradient(circle at 10px 10px, #000 0 14px, transparent 14px); -webkit-mask-image: radial-gradient(circle at 10px 10px, #000 0 14px, transparent 14px); }
    </style>
      <p class="lin">MSKGRAD a linear gradient covers only the padding.</p>
      <p class="rad">RADPADQ a radial gradient covers only the padding.</p>
      <p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.equal(text.includes("MSKGRAD"), false, text.slice(0, 300));
      assert.equal(text.includes("RADPADQ"), false, text.slice(0, 300));
    }
  });

  test(INK_CLIP_BUG, async () => {
    const html = `<article><style>${face}
      .ink { color: transparent; -webkit-text-fill-color: transparent; background-color: #141414; -webkit-background-clip: text; background-clip: text; }
    </style>
      <p class="ink">INKCLIP a solid background is clipped to these glyphs.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.match(text, /INKCLIP/);
  });

  test("the words beside a clipped label stay spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .lab::before { content: " LABCLIP"; color: transparent; -webkit-text-fill-color: transparent; background-color: #141414; -webkit-background-clip: text; background-clip: text; }
      </style>
      <p>HOSTLAB <span class="lab"></span> LABKEEP stays beside the label.</p><p>${SLOT_PAD}</p></article>`,
    );
    assert.match(text, /HOSTLAB/);
    assert.match(text, /LABKEEP/);
  });

  test(INK_LABEL_BUG, async () => {
    const html = `<article><style>${face}
      .lab::before { content: " LABCLIP"; color: transparent; -webkit-text-fill-color: transparent; background-color: #141414; -webkit-background-clip: text; background-clip: text; }
    </style>
      <p>HOSTLAB <span class="lab"></span> LABKEEP stays beside the label.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.match(text, /LABCLIP/);
  });

  test(OBB_POLY_BUG, async () => {
    const html = `<article><style>${face} .poly { ${pad} clip-path: url(#obbpoly); }</style>${svg}
      <p class="poly">OBBPOLY an object box polygon covers this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.match(text, /OBBPOLY/);
  });

  test(OBB_PATH_BUG, async () => {
    const html = `<article><style>${face} .path { ${pad} clip-path: url(#obbpath); }</style>${svg}
      <p class="path">OBBPATH an object box path covers this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.match(text, /OBBPATH/);
  });

  test(OBB_RECT_BUG, async () => {
    const html = `<article><style>${face} .rect { ${pad} clip-path: url(#obbrect); }</style>${svg}
      <p class="rect">OBBRECT an object box rect covers this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.match(text, /OBBRECT/);
  });
});

describe("clips and masks from the 20261228 fuzz", { skip }, () => {
  const face = "article, p, div, span { font: 20px/28px Georgia, serif; }";
  const pad = "padding: 48px; width: 520px;";
  const both = (image) =>
    `mask-image:${image};-webkit-mask-image:${image};mask-size:100% 100%;-webkit-mask-size:100% 100%;mask-repeat:no-repeat;-webkit-mask-repeat:no-repeat;`;

  async function twice(html) {
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    return results;
  }

  const GAP_BUG = "A linear gradient with a clear gap over the glyphs is still read aloud";
  const DISK_BUG = "A radial mask disk that misses the glyphs is still read aloud";
  const CIRCLE_BUG = "A circle clip that misses the glyphs is still read aloud";
  const RING_BUG = "A radial ring that misses the glyphs is still read aloud";
  const CONIC_BUG = "A conic gradient that meets only the padding is still read aloud";
  const ANGLE_BUG = "An angled gradient that meets only the padding is still read aloud";
  const ELLIPSE_BUG = "An ellipse gradient that meets only the padding is still read aloud";
  const SHIFT_ON_BUG = "A path moved onto the line by a clipPath transform is left unspoken";
  const SHIFT_OFF_BUG = "A path moved off the line by a clipPath transform is still read aloud";
  const GROUP_BUG = "A path inside a transformed clip group is still read when the line is blank";
  const CHIP_BUG = "A background image clipped to the glyphs is still read when the image misses them";
  const CHIP_LABEL_BUG = "A generated label whose background image misses the glyphs is still read aloud";

  test("covering masks and clips from the gap stay spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .keep { ${pad} ${both("linear-gradient(transparent 0 40px, #000 40px 100px, transparent 100px)")} }
        .disk { ${pad} ${both("radial-gradient(circle at 50% 50%, #000 0 120px, transparent 120px)")} }
        .circ { width: 520px; clip-path: circle(80px at 50% 50%); }
        .ring { ${pad} ${both("radial-gradient(circle at 50% 50%, #000 0 70%, transparent 70%)")} }
        .con { ${pad} ${both("conic-gradient(from 0deg at 50% 50%, #000 0deg, #000 360deg)")} }
        .ang { ${pad} ${both("linear-gradient(45deg, #000, #000)")} }
        .ell { ${pad} ${both("radial-gradient(ellipse at 50% 50%, #000 0 80%, transparent 80%)")} }
        .hit { ${pad} color: transparent; -webkit-text-fill-color: transparent; background-color: transparent; background-image: linear-gradient(#141414, #141414); background-size: 100% 100%; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }
        .bare { ${pad} clip-path: url(#bare); }
        .cov { width: 520px; clip-path: url(#covr); }
      </style>
      <svg width="0" height="0" style="position:absolute">
        <clipPath id="bare"><path d="M 0 0 H 30 V 16 H 0 Z"/></clipPath>
        <clipPath id="covr"><path d="M 0 0 H 640 V 160 H 0 Z"/></clipPath>
      </svg>
      <p class="keep">GAPKEEP the ink covers this line.</p>
      <p class="disk">SQRKEP the disk covers this line.</p>
      <p class="circ">CLIPKEP a circle clip covers this line.</p>
      <p class="ring">RINGKEP a disk covers this line.</p>
      <p class="con">CONKEEP a conic covers this line.</p>
      <p class="ang">ANGKEEP an angled band covers this line.</p>
      <p class="ell">ELLKEEP an ellipse covers this line.</p>
      <p class="hit">CHIPKEP an image covers these glyphs.</p>
      <p>HOSTCHP stays beside the label. KEEPCHP stays too.</p>
      <p class="bare">SHFBARE a padding path stays unspoken.</p>
      <p class="cov">SHFCOVR a covering path stays.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    for (const token of ["GAPKEEP", "SQRKEP", "CLIPKEP", "RINGKEP", "CONKEEP", "ANGKEEP", "ELLKEEP", "CHIPKEP", "HOSTCHP", "KEEPCHP", "SHFCOVR", "PADOPEN"]) {
      assert.match(text, new RegExp(token));
    }
    assert.equal(text.includes("SHFBARE"), false, text.slice(0, 400));
  });

  test(GAP_BUG, async () => {
    const html = `<article><style>${face} .gap { ${pad} ${both("linear-gradient(#000 0 32px, transparent 32px 100px, #000 100px)")} }</style>
      <p class="gap">GAPLINQ a clear gap sits over this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("GAPLINQ"), false, text.slice(0, 240));
  });

  test(DISK_BUG, async () => {
    const html = `<article><style>${face} .mask { ${pad} ${both("radial-gradient(circle at 10px 10px, #000 0 46px, transparent 46px)")} }</style>
      <p class="mask">SQRADQ the disk misses this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SQRADQ"), false, text.slice(0, 240));
  });

  test(CIRCLE_BUG, async () => {
    const html = `<article><style>${face} .clip { ${pad} clip-path: circle(46px at 10px 10px); }</style>
      <p class="clip">CLIP46Q a circle clip misses this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("CLIP46Q"), false, text.slice(0, 240));
  });

  test(RING_BUG, async () => {
    const html = `<article><style>${face} .ring { ${pad} ${both("radial-gradient(circle at 10px 10px, #000 0 12px, transparent 12px 60%, #000 60%)")} }</style>
      <p class="ring">RINGPAD a ring misses this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("RINGPAD"), false, text.slice(0, 240));
  });

  test(CONIC_BUG, async () => {
    const html = `<article><style>${face} .con { ${pad} ${both("conic-gradient(from 0deg at 16px 16px, #000 0deg 28deg, transparent 28deg)")} }</style>
      <p class="con">CONPADQ a conic wedge sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("CONPADQ"), false, text.slice(0, 240));
  });

  test(ANGLE_BUG, async () => {
    const html = `<article><style>${face} .ang { ${pad} ${both("linear-gradient(45deg, #000 0 22px, transparent 22px)")} }</style>
      <p class="ang">ANGPADQ an angled band sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("ANGPADQ"), false, text.slice(0, 240));
  });

  test(ELLIPSE_BUG, async () => {
    const html = `<article><style>${face} .ell { ${pad} ${both("radial-gradient(ellipse at 10px 10px, #000 0 14px, transparent 14px)")} }</style>
      <p class="ell">ELLPADQ an ellipse sits in the padding.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("ELLPADQ"), false, text.slice(0, 240));
  });

  test(SHIFT_ON_BUG, async () => {
    const html = `<article><style>${face} .onto { ${pad} clip-path: url(#onto); }</style>
      <svg width="0" height="0" style="position:absolute"><clipPath id="onto" transform="translate(60, 56)"><path d="M 0 0 H 200 V 28 H 0 Z"/></clipPath></svg>
      <p class="onto">SHFPTH a shifted path covers this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.match(text, /SHFPTH/);
  });

  test(SHIFT_OFF_BUG, async () => {
    const html = `<article><style>${face} .away { width: 520px; clip-path: url(#away); }</style>
      <svg width="0" height="0" style="position:absolute"><clipPath id="away" transform="translate(0, -240)"><path d="M 0 0 H 640 V 160 H 0 Z"/></clipPath></svg>
      <p class="away">SHFOFF a shifted path misses this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("SHFOFF"), false, text.slice(0, 240));
  });

  test(GROUP_BUG, async () => {
    const html = `<article><style>${face} .group { ${pad} clip-path: url(#group); }</style>
      <svg width="0" height="0" style="position:absolute"><clipPath id="group"><g transform="translate(60, 56)"><path d="M 0 0 H 200 V 28 H 0 Z"/></g></clipPath></svg>
      <p class="group">GRPKEEP a grouped shift covers this line.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("GRPKEEP"), false, text.slice(0, 240));
  });

  test(CHIP_BUG, async () => {
    const html = `<article><style>${face}
      .miss { ${pad} color: transparent; -webkit-text-fill-color: transparent; background-color: transparent; background-image: linear-gradient(#141414, #141414); background-size: 20px 16px; background-position: 0 0; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }
    </style>
      <p class="miss">CHIPPAD an image misses these glyphs.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) assert.equal(text.includes("CHIPPAD"), false, text.slice(0, 240));
  });

  test(CHIP_LABEL_BUG, async () => {
    const html = `<article><style>${face}
      .lab::before { content: " CHIPLAB"; color: transparent; -webkit-text-fill-color: transparent; background-image: linear-gradient(#141414, #141414); background-size: 4px 4px; background-position: 0 0; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; padding: 18px; }
    </style>
      <p>HOSTCHP <span class="lab"></span> KEEPCHP stays beside the label.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.equal(text.includes("CHIPLAB"), false, text.slice(0, 240));
      assert.match(text, /HOSTCHP/);
      assert.match(text, /KEEPCHP/);
    }
  });
});

describe("ink the 20261229 fuzz still reads", { skip }, () => {
  const face = "article, p, div, span { font: 20px/28px Georgia, serif; }";
  const pad = "padding: 48px; width: 520px;";
  const both = (image) =>
    `mask-image:${image};-webkit-mask-image:${image};mask-size:100% 100%;-webkit-mask-size:100% 100%;mask-repeat:no-repeat;-webkit-mask-repeat:no-repeat;`;
  const ink =
    "color:transparent;-webkit-text-fill-color:transparent;background-color:transparent;background-repeat:no-repeat;background-size:100% 100%;-webkit-background-clip:text;background-clip:text;";

  async function twice(html) {
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    return results;
  }

  const RADIUS_BUG = "A radial gradient with an explicit radius that misses the glyphs is still read aloud";
  const ELLIPSE_BUG = "An ellipse gradient with an explicit size that misses the glyphs is still read aloud";
  const CORNER_BUG = "A corner gradient that meets only the padding is still read aloud";
  const REPEAT_LINEAR_BUG = "A repeating linear gradient that meets only the padding is still read aloud";
  const REPEAT_RADIAL_BUG = "A repeating radial gradient that misses the glyphs is still read aloud";
  const REPEAT_CONIC_BUG = "A repeating conic gradient that meets only the padding is still read aloud";
  const OKLAB_BUG = "A gradient in another color space that meets only the padding is still read aloud";
  const CLIP_GAP_BUG = "A gradient clipped to the glyphs is still read when a gap covers them";
  const CLIP_DISK_BUG = "A radial gradient clipped to the glyphs is still read when the disk misses them";
  const LABEL_BUG = "A generated label whose clipped gradient misses the glyphs is still read aloud";
  const STROKE_BUG = "A transparent stroke on a transparent fill is still read aloud";
  const SHADOW_BUG = "A transparent shadow on a transparent fill is still read aloud";
  const WHITE_SHADOW_BUG = "A white shadow on a white ground is still read aloud";

  test("covering gradients, a clipped fill, a stroke, and a shadow stay spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .rad { ${pad} ${both("radial-gradient(160px at 50% 50%, #000, #000)")} }
        .ell { ${pad} ${both("radial-gradient(220px 90px at 50% 50%, #000, #000)")} }
        .ang { ${pad} ${both("linear-gradient(to bottom right, #000, #000)")} }
        .rep { ${pad} ${both("repeating-linear-gradient(#000, #000)")} }
        .disk { ${pad} ${both("repeating-radial-gradient(circle at 50% 50%, #000, #000)")} }
        .con { ${pad} ${both("repeating-conic-gradient(from 0deg at 50% 50%, #000 0deg, #000 360deg)")} }
        .okl { ${pad} ${both("linear-gradient(in oklab, #000, #000)")} }
        .gap { ${pad} ${both("linear-gradient(#000 0 32px, transparent 32px 100px, #000 100px)")} }
        .clip { ${pad} ${ink} background-image: linear-gradient(#141414, #141414); }
        .stroke { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 1px #141414; }
        .shadow { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #141414; }
      </style>
      <p class="rad">RADKEEP an explicit radius covers this line.</p>
      <p class="ell">ELLKEEP an ellipse size covers this line.</p>
      <p class="ang">ANGKEEP a corner gradient covers this line.</p>
      <p class="rep">REPKEEP a repeating gradient covers this line.</p>
      <p class="disk">RADREPK a repeating disk covers this line.</p>
      <p class="con">CONREPK a repeating wedge covers this line.</p>
      <p class="okl">OKLKEEP an oklab gradient covers this line.</p>
      <p class="gap">GAPOLDQ a gap over the glyphs.</p>
      <p class="clip">CLIPKEP a clipped fill covers these glyphs.</p>
      <p class="stroke">STRKEEP a dark stroke keeps this line.</p>
      <p class="shadow">SHDKEEP a dark shadow keeps this line.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    );
    for (const token of ["RADKEEP", "ELLKEEP", "ANGKEEP", "REPKEEP", "RADREPK", "CONREPK", "OKLKEEP", "CLIPKEP", "STRKEEP", "SHDKEEP", "PADOPEN"]) {
      assert.match(text, new RegExp(token));
    }
    assert.equal(text.includes("GAPOLDQ"), false, text.slice(0, 400));
  });

  function absent(title, html, token, open = true) {
    test(title, open ? { todo: true } : {}, async () => {
      for (const text of await twice(html)) assert.equal(text.includes(token), false, text.slice(0, 240));
    });
  }

  absent(
    RADIUS_BUG,
    `<article><style>${face} .miss { ${pad} ${both("radial-gradient(18px at 8px 8px, #000, transparent)")} }</style>
      <p class="miss">RADLENQ an explicit radius sits in the padding.</p><p>${SLOT_PAD}</p></article>`,
    "RADLENQ",
    false,
  );
  absent(
    ELLIPSE_BUG,
    `<article><style>${face} .miss { ${pad} ${both("radial-gradient(16px 12px at 8px 8px, #000, transparent)")} }</style>
      <p class="miss">ELLLENQ an ellipse size sits in the padding.</p><p>${SLOT_PAD}</p></article>`,
    "ELLLENQ",
    false,
  );
  absent(
    CORNER_BUG,
    `<article><style>${face} .miss { ${pad} ${both("linear-gradient(to bottom right, #000 0 14px, transparent 14px)")} }</style>
      <p class="miss">CORNERQ a corner gradient sits in the padding.</p><p>${SLOT_PAD}</p></article>`,
    "CORNERQ",
    false,
  );
  absent(
    REPEAT_LINEAR_BUG,
    `<article><style>${face} .miss { ${pad} ${both("repeating-linear-gradient(to right, #000 0 8px, transparent 8px 2400px)")} }</style>
      <p class="miss">REPLINQ a repeating strip sits in the padding.</p><p>${SLOT_PAD}</p></article>`,
    "REPLINQ",
    false,
  );
  absent(
    REPEAT_RADIAL_BUG,
    `<article><style>${face} .miss { ${pad} ${both("repeating-radial-gradient(circle at 8px 8px, #000 0 12px, transparent 12px 4000px)")} }</style>
      <p class="miss">REPRADQ a repeating disk sits in the padding.</p><p>${SLOT_PAD}</p></article>`,
    "REPRADQ",
    false,
  );
  absent(
    REPEAT_CONIC_BUG,
    `<article><style>${face} .miss { ${pad} ${both("repeating-conic-gradient(from 0deg at 8px 8px, #000 0deg 4deg, transparent 4deg 360deg)")} }</style>
      <p class="miss">REPCONQ a repeating wedge sits in the padding.</p><p>${SLOT_PAD}</p></article>`,
    "REPCONQ",
    false,
  );
  absent(
    OKLAB_BUG,
    `<article><style>${face} .miss { ${pad} ${both("linear-gradient(in oklab, #000 0 12px, transparent 12px)")} }</style>
      <p class="miss">INKOKLQ an oklab band sits in the padding.</p><p>${SLOT_PAD}</p></article>`,
    "INKOKLQ",
    false,
  );

  test("a color space on a radial, conic, or repeating gradient is the same ink", async () => {
    const html = `<article><style>${face}
      .rad { ${pad} ${both("radial-gradient(18px at 8px 8px in oklab, #000, transparent)")} }
      .con { ${pad} ${both("conic-gradient(from 0deg at 8px 8px in lab, #000 0deg 4deg, transparent 4deg)")} }
      .rep { ${pad} ${both("repeating-linear-gradient(to right in oklch, #000 0 8px, transparent 8px 2400px)")} }
      .keep { ${pad} ${both("radial-gradient(160px at 50% 50% in oklab, #000, #000)")} }
    </style>
      <p class="rad">RADSPCQ a radial color space sits in the padding.</p>
      <p class="con">CONSPCQ a conic color space sits in the padding.</p>
      <p class="rep">REPSPCQ a repeating color space sits in the padding.</p>
      <p class="keep">SPCKEEP a radial color space covers this line.</p>
      <p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      for (const token of ["RADSPCQ", "CONSPCQ", "REPSPCQ"]) {
        assert.equal(text.includes(token), false, text.slice(0, 280));
      }
      assert.match(text, /SPCKEEP/);
    }
  });

  absent(
    CLIP_GAP_BUG,
    `<article><style>${face} .miss { ${pad} ${ink} background-image: linear-gradient(#141414 0 28px, transparent 28px 120px, #141414 120px); }</style>
      <p class="miss">CLIPGAP a clipped gap sits over these glyphs.</p><p>${SLOT_PAD}</p></article>`,
    "CLIPGAP",
    false,
  );
  absent(
    CLIP_DISK_BUG,
    `<article><style>${face} .miss { ${pad} ${ink} background-image: radial-gradient(circle at 8px 8px, #141414 0 16px, transparent 16px); }</style>
      <p class="miss">CLIPDSK a clipped disk misses these glyphs.</p><p>${SLOT_PAD}</p></article>`,
    "CLIPDSK",
    false,
  );

  test(LABEL_BUG, async () => {
    const html = `<article><style>${face}
      .lab::before { content: " LABGAPQ"; color: transparent; -webkit-text-fill-color: transparent; background-color: transparent; background-image: linear-gradient(#141414 0 4px, transparent 4px); background-size: 100% 100%; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; padding: 14px; }
    </style>
      <p>HOSTGAP <span class="lab"></span> KEEPGAP stays beside the label.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.equal(text.includes("LABGAPQ"), false, text.slice(0, 240));
      assert.match(text, /HOSTGAP/);
      assert.match(text, /KEEPGAP/);
    }
  });

  absent(
    STROKE_BUG,
    `<article><style>${face} .miss { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke-width: 2px; -webkit-text-stroke-color: transparent; }</style>
      <p class="miss">STKCLRQ a transparent stroke draws nothing.</p><p>${SLOT_PAD}</p></article>`,
    "STKCLRQ",
    false,
  );
  absent(
    SHADOW_BUG,
    `<article><style>${face} .miss { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 transparent; }</style>
      <p class="miss">SHDCLRQ a transparent shadow draws nothing.</p><p>${SLOT_PAD}</p></article>`,
    "SHDCLRQ",
    false,
  );
  absent(
    WHITE_SHADOW_BUG,
    `<article><style>${face} .miss { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #fff; background: #fff; }</style>
      <p class="miss">SHDWHTQ a white shadow on white draws nothing.</p><p>${SLOT_PAD}</p></article>`,
    "SHDWHTQ",
    false,
  );
});

describe("ink the 20261230 fuzz still reads", { skip }, () => {
  const face = "article, p, div, span { font: 20px/28px Georgia, serif; }";
  const pad = "padding: 48px; width: 520px; box-sizing: border-box;";
  const both = (image) =>
    `mask-image:${image};-webkit-mask-image:${image};mask-size:100% 100%;-webkit-mask-size:100% 100%;`;
  const band = "linear-gradient(#000 0 10px, transparent 10px)";
  const clipBand = "linear-gradient(#141414 0 10px, transparent 10px)";
  const ink =
    "color:transparent;-webkit-text-fill-color:transparent;background-color:transparent;";

  async function twice(html) {
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    return results;
  }

  const BLEND = "A blend mode that erases the glyphs is still read aloud";
  const ANCESTOR = "A blend mode on an ancestor erases the line and it is still read aloud";
  const INVERT = "An invert filter that turns the glyphs white is still read aloud";
  const FILTER = "An SVG filter that clears the glyphs is still read aloud";
  const MASK_SPACE = "A mask with repeat space that misses the glyphs is still read aloud";
  const MASK_ROUND = "A mask with repeat round that misses the glyphs is still read aloud";
  const MASK_X = "A mask with repeat-x that misses the glyphs is still read aloud";
  const MASK_Y = "A mask with repeat-y that misses the glyphs is still read aloud";
  const CLIP_SPACE = "A clipped gradient with repeat space that misses the glyphs is still read aloud";
  const CLIP_ROUND = "A clipped gradient with repeat round that misses the glyphs is still read aloud";
  const CLIP_X = "A clipped gradient with repeat-x that misses the glyphs is still read aloud";
  const CLIP_Y = "A clipped gradient with repeat-y that misses the glyphs is still read aloud";
  const MASK_CALC = "A mask tile positioned with calc misses the glyphs and is still read aloud";
  const CLIP_CALC = "A clipped image positioned with calc misses the glyphs and is still read aloud";
  const STROKE_GRAD = "A white stroke on a white gradient is still read aloud";
  const SHADOW_GRAD = "A white shadow on a white gradient is still read aloud";
  const STROKE_CLEAR = "A white stroke on a transparent gradient is still read aloud";
  const SHADOW_CLEAR = "A white shadow on a transparent gradient is still read aloud";
  const CLIP_COLOR = "A background color clipped to the glyphs is left unread when the gradient misses them";
  const LABEL_BLEND = "A generated label erased by a blend mode is still read aloud";
  const LABEL_COLOR = "A generated label whose clipped color shows through a gap is left unread";

  test("covering blends, masks, strokes, and a clipped fill stay spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .mul { mix-blend-mode: multiply; }
        .dark { mix-blend-mode: darken; }
        .card { filter: invert(1); background: #fff; color: #141414; }
        .mask { ${pad} ${both("linear-gradient(#000,#000)")} mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; background: #fff; }
        .clip { ${pad} ${ink} background-image: linear-gradient(#141414, #141414); background-size: 100% 100%; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }
        .stroke { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #141414; }
        .shadow { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #141414; }
      </style>
        <p class="mul">BLNMULQ a multiply blend keeps this line.</p>
        <p class="dark">BLNDARK a darken blend keeps this line.</p>
        <p class="card">INVBOXQ an inverted card keeps this line.</p>
        <p class="mask">MSKKEEP a full mask keeps this line.</p>
        <p class="clip">CLPKEEP a clipped fill keeps this line.</p>
        <p class="stroke">STKKEEP a dark stroke keeps this line.</p>
        <p class="shadow">SHDKEEP a dark shadow keeps this line.</p>
        <p>PADOPEN the open line stays.</p>
        <p>${SLOT_PAD}</p></article>`,
    );
    for (const token of ["BLNMULQ", "BLNDARK", "INVBOXQ", "MSKKEEP", "CLPKEEP", "STKKEEP", "SHDKEEP", "PADOPEN"]) {
      assert.match(text, new RegExp(token));
    }
  });

  function absent(title, html, token, open = true, keep = []) {
    test(title, open ? { todo: true } : {}, async () => {
      for (const text of await twice(html)) {
        assert.equal(text.includes(token), false, text.slice(0, 240));
        for (const word of keep) assert.match(text, new RegExp(word));
      }
    });
  }

  test("a blend mode that washes the glyphs white stays unspoken", async () => {
    const html = `<article><style>${face}
      .screen { mix-blend-mode: screen; } .light { mix-blend-mode: lighten; }
      .dodge { mix-blend-mode: color-dodge; } .plus { mix-blend-mode: plus-lighter; }
      .mul { mix-blend-mode: multiply; } .dark { mix-blend-mode: darken; }
    </style>
      <p class="screen">BLNSCRN a screen blend erases this line.</p>
      <p class="light">BLNLITE a lighten blend erases this line.</p>
      <p class="dodge">BLNDODG a color dodge blend erases this line.</p>
      <p class="plus">BLNPLUS a plus lighter blend erases this line.</p>
      <p class="mul">BLNMULQ a multiply blend keeps this line.</p>
      <p class="dark">BLNDARK a darken blend keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      for (const token of ["BLNSCRN", "BLNLITE", "BLNDODG", "BLNPLUS"]) {
        assert.equal(text.includes(token), false, text.slice(0, 240));
      }
      assert.match(text, /BLNMULQ/);
      assert.match(text, /BLNDARK/);
    }
  });
  test(BLEND, async () => {
    const html = `<article><style>${face}
      .diff { mix-blend-mode: difference; } .excl { mix-blend-mode: exclusion; }
    </style>
      <p class="diff">BLNDIFF a difference blend erases this line.</p>
      <p class="excl">BLNEXCL an exclusion blend erases this line.</p>
      <p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      for (const token of ["BLNDIFF", "BLNEXCL"]) {
        assert.equal(text.includes(token), false, text.slice(0, 240));
      }
    }
  });
  absent(
    ANCESTOR,
    `<article><style>${face} .blend { mix-blend-mode: screen; } .card { color: #141414; background: #fff; }</style>
      <div class="blend"><p class="card">ANCBLND a blend on the parent erases this line.</p></div>
      <p>${SLOT_PAD}</p></article>`,
    "ANCBLND",
    false,
    ["keeper"],
  );
  absent(
    INVERT,
    `<article><style>${face} .bare { filter: invert(1); }</style>
      <p class="bare">INVRTXT an invert turns this line white.</p><p>${SLOT_PAD}</p></article>`,
    "INVRTXT",
    false,
  );
  absent(
    FILTER,
    `<article><style>${face} .gone { filter: url(#gone); }</style>
      <svg width="0" height="0"><filter id="gone"><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 0"/></filter></svg>
      <p class="gone">SVGFILT an SVG filter clears this line.</p><p>${SLOT_PAD}</p></article>`,
    "SVGFILT",
    false,
    ["keeper"],
  );
  const maskKeep =
    `.keep { ${pad} ${both("linear-gradient(#000,#000)")} mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }`;
  const clipKeep =
    `.keep { ${pad} ${ink} background-image: linear-gradient(#141414, #141414); background-size: 100% 100%; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }`;
  const kept = (token, line) =>
    `<p class="miss">${token} ${line}</p><p class="keep">${token.startsWith("MSK") ? "MSKKEEP" : "CLPKEEP"} a covering line stays.</p><p>PADOPEN the open line stays.</p><p>${SLOT_PAD}</p>`;

  absent(
    MASK_SPACE,
    `<article><style>${face} .miss { ${pad} ${both(band)} mask-repeat: space; -webkit-mask-repeat: space; } ${maskKeep}</style>
      ${kept("MSKSPAC", "a space repeat misses these glyphs.")}</article>`,
    "MSKSPAC",
    false,
    ["MSKKEEP", "PADOPEN"],
  );
  absent(
    MASK_ROUND,
    `<article><style>${face} .miss { ${pad} ${both(band)} mask-repeat: round; -webkit-mask-repeat: round; } ${maskKeep}</style>
      ${kept("MSKROND", "a round repeat misses these glyphs.")}</article>`,
    "MSKROND",
    false,
    ["MSKKEEP", "PADOPEN"],
  );
  absent(
    MASK_X,
    `<article><style>${face} .miss { ${pad} ${both(band)} mask-repeat: repeat-x; -webkit-mask-repeat: repeat-x; } ${maskKeep}</style>
      ${kept("MSKRPXQ", "a repeat-x misses these glyphs.")}</article>`,
    "MSKRPXQ",
    false,
    ["MSKKEEP", "PADOPEN"],
  );
  absent(
    MASK_Y,
    `<article><style>${face} .miss { ${pad} ${both(band)} mask-repeat: repeat-y; -webkit-mask-repeat: repeat-y; } ${maskKeep}</style>
      ${kept("MSKRPYQ", "a repeat-y misses these glyphs.")}</article>`,
    "MSKRPYQ",
    false,
    ["MSKKEEP", "PADOPEN"],
  );
  absent(
    CLIP_SPACE,
    `<article><style>${face} .miss { ${pad} ${ink} background-image: ${clipBand}; background-size: 100% 100%; background-repeat: space; -webkit-background-clip: text; background-clip: text; } ${clipKeep}</style>
      ${kept("CLPSPAC", "a space repeat misses these glyphs.")}</article>`,
    "CLPSPAC",
    false,
    ["CLPKEEP", "PADOPEN"],
  );
  absent(
    CLIP_ROUND,
    `<article><style>${face} .miss { ${pad} ${ink} background-image: ${clipBand}; background-size: 100% 100%; background-repeat: round; -webkit-background-clip: text; background-clip: text; } ${clipKeep}</style>
      ${kept("CLPROND", "a round repeat misses these glyphs.")}</article>`,
    "CLPROND",
    false,
    ["CLPKEEP", "PADOPEN"],
  );
  absent(
    CLIP_X,
    `<article><style>${face} .miss { ${pad} ${ink} background-image: ${clipBand}; background-size: 100% 100%; background-repeat: repeat-x; -webkit-background-clip: text; background-clip: text; } ${clipKeep}</style>
      ${kept("CLPRPXQ", "a repeat-x misses these glyphs.")}</article>`,
    "CLPRPXQ",
    false,
    ["CLPKEEP", "PADOPEN"],
  );
  absent(
    CLIP_Y,
    `<article><style>${face} .miss { ${pad} ${ink} background-image: ${clipBand}; background-size: 100% 100%; background-repeat: repeat-y; -webkit-background-clip: text; background-clip: text; } ${clipKeep}</style>
      ${kept("CLPRPYQ", "a repeat-y misses these glyphs.")}</article>`,
    "CLPRPYQ",
    false,
    ["CLPKEEP", "PADOPEN"],
  );
  absent(
    MASK_CALC,
    `<article><style>${face}
      .miss { ${pad} background: #fff; ${both("linear-gradient(#000,#000)")} mask-size: 16px 16px; -webkit-mask-size: 16px 16px; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; mask-position: right 8px bottom 8px; -webkit-mask-position: right 8px bottom 8px; }
      .keep { ${pad} background: #fff; ${both("linear-gradient(#000,#000)")} mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; }
    </style>
      <p class="miss">MSKCALC a calc position misses these glyphs.</p>
      <p class="keep">CALKEEP a centered mask keeps this line.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    "MSKCALC",
    false,
    ["CALKEEP", "PADOPEN"],
  );
  absent(
    CLIP_CALC,
    `<article><style>${face}
      .miss { ${pad} ${ink} background-image: linear-gradient(#141414, #141414); background-size: 18px 14px; background-repeat: no-repeat; background-position: right 6px bottom 6px; -webkit-background-clip: text; background-clip: text; }
      .keep { ${pad} ${ink} background-image: linear-gradient(#141414, #141414); background-size: 100% 100%; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }
    </style>
      <p class="miss">CLPCALC a calc position misses these glyphs.</p>
      <p class="keep">CALKEEP a centered mask keeps this line.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    "CLPCALC",
    false,
    ["CALKEEP", "PADOPEN"],
  );
  absent(
    STROKE_GRAD,
    `<article><style>${face} .miss { color: transparent; -webkit-text-fill-color: transparent; background-color: #fff; background-image: linear-gradient(#fff, #fff); -webkit-text-stroke: 2px #fff; } .keep { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #141414; }</style>
      <p class="miss">STKGRAD a white stroke on a white gradient.</p><p class="keep">STKKEEP a dark stroke keeps this line.</p><p>PADOPEN the open line stays.</p><p>${SLOT_PAD}</p></article>`,
    "STKGRAD",
    false,
    ["STKKEEP", "PADOPEN"],
  );
  absent(
    SHADOW_GRAD,
    `<article><style>${face} .miss { color: transparent; -webkit-text-fill-color: transparent; background-color: #fff; background-image: linear-gradient(#fff, #fff); text-shadow: 0 0 0 #fff; } .keep { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #141414; }</style>
      <p class="miss">SHDGRAD a white shadow on a white gradient.</p><p class="keep">SHDKEEP a dark shadow keeps this line.</p><p>PADOPEN the open line stays.</p><p>${SLOT_PAD}</p></article>`,
    "SHDGRAD",
    false,
    ["SHDKEEP", "PADOPEN"],
  );
  absent(
    STROKE_CLEAR,
    `<article><style>${face} .miss { color: transparent; -webkit-text-fill-color: transparent; background-image: linear-gradient(transparent, transparent); -webkit-text-stroke: 2px #fff; } .keep { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #141414; }</style>
      <p class="miss">STKVOID a white stroke on a clear gradient.</p><p class="keep">STKKEEP a dark stroke keeps this line.</p><p>PADOPEN the open line stays.</p><p>${SLOT_PAD}</p></article>`,
    "STKVOID",
    false,
    ["STKKEEP", "PADOPEN"],
  );
  absent(
    SHADOW_CLEAR,
    `<article><style>${face} .miss { color: transparent; -webkit-text-fill-color: transparent; background-image: linear-gradient(transparent, transparent); text-shadow: 0 0 0 #fff; } .keep { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #141414; }</style>
      <p class="miss">SHDVOID a white shadow on a clear gradient.</p><p class="keep">SHDKEEP a dark shadow keeps this line.</p><p>PADOPEN the open line stays.</p><p>${SLOT_PAD}</p></article>`,
    "SHDVOID",
    false,
    ["SHDKEEP", "PADOPEN"],
  );
  test(CLIP_COLOR, async () => {
    const html = `<article><style>${face}
      .miss { ${pad} ${ink} background-color: #141414; background-image: linear-gradient(#e74c3c 0 10px, transparent 10px); background-size: 100% 100%; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }
      .tile { ${pad} ${ink} background-color: #141414; background-image: linear-gradient(#141414, #141414); background-size: 20px 16px; background-position: 0 0; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }
      .wash { ${pad} color: transparent; -webkit-text-fill-color: transparent; background-color: #fbfbf9; background-image: linear-gradient(#141414, #141414); background-size: 20px 16px; background-position: 0 0; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }
      .keep { ${pad} ${ink} background-image: linear-gradient(#141414, #141414); background-size: 100% 100%; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; }
    </style>
      <p class="miss">CLPCOLR a clipped color keeps these glyphs.</p>
      <p class="tile">CLPTILE a missed tile still shows the color.</p>
      <p class="wash">CLPWASH a color that matches the page draws nothing.</p>
      <p class="keep">COLKEEP a clipped fill keeps this line.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.match(text, /CLPCOLR/);
      assert.match(text, /CLPTILE/);
      assert.equal(text.includes("CLPWASH"), false, text.slice(0, 240));
      assert.match(text, /COLKEEP/);
      assert.match(text, /PADOPEN/);
    }
  });
  absent(
    LABEL_BLEND,
    `<article><style>${face} .lab::before { content: " LABLEND"; color: #141414; mix-blend-mode: screen; }</style>
      <p>HOSTBLN <span class="lab"></span> KEEPBLN stays beside the label.</p><p>${SLOT_PAD}</p></article>`,
    "LABLEND",
    false,
    ["HOSTBLN", "KEEPBLN"],
  );
  test(LABEL_COLOR, async () => {
    const html = `<article><style>${face} .lab::before { content: " LABCOLR"; color: transparent; -webkit-text-fill-color: transparent; background-color: #141414; background-image: linear-gradient(#e74c3c 0 4px, transparent 4px); background-size: 100% 100%; background-repeat: no-repeat; -webkit-background-clip: text; background-clip: text; padding: 14px; }</style>
      <p>HOSTCOL <span class="lab"></span> KEEPCOL stays beside the label.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.match(text, /LABCOLR/);
      assert.match(text, /HOSTCOL/);
      assert.match(text, /KEEPCOL/);
      assert.match(text, /PADOPEN/);
    }
  });
});

describe("ink the 20261231 fuzz still reads", { skip }, () => {
  const face = "article, p, div, span { font: 20px/28px Georgia, serif; }";
  const box = "padding:48px;width:520px;box-sizing:border-box;";
  const mask = (image, size, repeat) =>
    `mask-image:${image};-webkit-mask-image:${image};mask-size:${size};-webkit-mask-size:${size};mask-repeat:${repeat};-webkit-mask-repeat:${repeat};`;
  const bandY = "linear-gradient(#000 0 12px, transparent 12px)";
  const bandX = "linear-gradient(to right, #000 0 12px, transparent 12px)";
  const clipY = "linear-gradient(#141414 0 12px, transparent 12px)";
  const clipX = "linear-gradient(to right, #141414 0 12px, transparent 12px)";
  const roundBand = "linear-gradient(#000 0 10px, transparent 10px)";
  const ink =
    "color:transparent;-webkit-text-fill-color:transparent;background-color:transparent;-webkit-background-clip:text;background-clip:text;";

  async function twice(html) {
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    return results;
  }

  const MASK_REP = "Repeated mask tiles whose ink misses the glyphs are still read aloud";
  const MASK_SPACE = "Spaced mask tiles whose ink misses the glyphs are still read aloud";
  const MASK_ROUND = "Rounded mask tiles whose ink misses the glyphs are still read aloud";
  const MASK_X = "Repeat-x mask tiles whose ink misses the glyphs are still read aloud";
  const MASK_Y = "Repeat-y mask tiles whose ink misses the glyphs are still read aloud";
  const CLIP_REP = "A repeated clipped gradient misses the glyphs and is still read aloud";
  const CLIP_SPACE = "A spaced clipped gradient misses the glyphs and is still read aloud";
  const CLIP_X = "A repeat-x clipped gradient misses the glyphs and is still read aloud";
  const CLIP_Y = "A repeat-y clipped gradient misses the glyphs and is still read aloud";
  const CLIP_LIST = "A clip list leaves visible glyphs unread";
  const STROKE = "A white stroke on an ancestor gradient is still read aloud";
  const SHADOW = "A white shadow on an ancestor gradient is still read aloud";
  const WHITE = "A white gradient clipped to the glyphs is still read on a white page";
  const BRIGHT = "A brightness filter that washes the glyphs white is still read aloud";

  test("a covering mask, a repeated color, and a dark stroke stay spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .mask { ${box} ${mask("linear-gradient(#000,#000)", "100% 100%", "no-repeat")} background:#fff; }
        .col { ${box} ${ink} background-color:#141414; background-image:linear-gradient(#e74c3c 0 10px, transparent 10px); background-size:100% 100px; background-repeat:repeat-y; }
        .own, .dark { color:transparent; -webkit-text-fill-color:transparent; }
        .own { background-image:linear-gradient(#fff,#fff); -webkit-text-stroke:2px #fff; }
        .dark { -webkit-text-stroke:2px #141414; }
      </style>
        <p class="mask">MSKKEEP a full mask keeps this line.</p>
        <p class="col">COLYKEP a repeat-y gap still shows the color.</p>
        <p class="own">STKOWNQ a white stroke on its own white gradient.</p>
        <p class="dark">STKKEEP a dark stroke keeps this line.</p>
        <p>PADOPEN the open line stays.</p>
        <p>${SLOT_PAD}</p></article>`,
    );
    for (const token of ["MSKKEEP", "COLYKEP", "STKKEEP", "PADOPEN"]) assert.match(text, new RegExp(token));
    assert.equal(text.includes("STKOWNQ"), false, text.slice(0, 240));
  });

  function missed(title, html, token, open = true, keep = []) {
    test(title, open ? { todo: true } : {}, async () => {
      for (const text of await twice(html)) {
        assert.equal(text.includes(token), false, text.slice(0, 240));
        for (const word of keep) assert.match(text, new RegExp(word));
      }
    });
  }

  function maskCase(title, token, size, repeat, image) {
    missed(
      title,
      `<article><style>${face} .miss { ${box} ${mask(image, size, repeat)} background:#fff; } .keep { ${box} ${mask("linear-gradient(#000,#000)", "100% 100%", "no-repeat")} background:#fff; }</style>
        <p class="miss">${token} tiles miss these glyphs.</p><p class="keep">MSKKEEP a full mask keeps this line.</p><p>${SLOT_PAD}</p></article>`,
      token,
      false,
      ["MSKKEEP"],
    );
  }

  function clipCase(title, token, size, repeat, image) {
    missed(
      title,
      `<article><style>${face} .miss { ${box} ${ink} background-image:${image}; background-size:${size}; background-repeat:${repeat}; } .keep { ${box} ${ink} background-image:linear-gradient(#141414,#141414); }</style>
        <p class="miss">${token} a clip misses these glyphs.</p><p class="keep">CLPKEEP a clipped fill keeps this line.</p><p>${SLOT_PAD}</p></article>`,
      token,
      false,
      ["CLPKEEP"],
    );
  }

  maskCase(MASK_REP, "MSKRPTQ", "100% 100px", "repeat", bandY);
  maskCase(MASK_SPACE, "MSKSPCQ", "100% 50px", "space", bandY);
  maskCase(MASK_ROUND, "MSKRNDQ", "100% 40px", "round", roundBand);
  maskCase(MASK_X, "MSKRX1Q", "480px 100%", "repeat-x", bandX);
  maskCase(MASK_Y, "MSKRY1Q", "100% 100px", "repeat-y", bandY);
  clipCase(CLIP_REP, "CLPRPTQ", "100% 100px", "repeat", clipY);
  clipCase(CLIP_SPACE, "CLPSPCQ", "100% 50px", "space", clipY);
  clipCase(CLIP_X, "CLPRX1Q", "480px 100%", "repeat-x", clipX);
  clipCase(CLIP_Y, "CLPRY1Q", "100% 100px", "repeat-y", clipY);

  test(CLIP_LIST, async () => {
    const html = `<article><style>${face} .miss { ${box} color:transparent; -webkit-text-fill-color:transparent; background-color:transparent; background-image:linear-gradient(#141414,#141414), linear-gradient(#e74c3c,#e74c3c); background-size:100% 100%; background-repeat:no-repeat; background-clip:text, padding-box; -webkit-background-clip:text, padding-box; }</style>
      <p class="miss">CLPLSTQ a clip list keeps this line.</p><p>LINKEEP a plain line stays beside it.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.match(text, /CLPLSTQ/);
      assert.match(text, /LINKEEP/);
    }
  });

  test("a field layer behind a missed glyph clip stays unspoken", async () => {
    const html = `<article><style>${face} .miss { ${box} color:transparent; -webkit-text-fill-color:transparent; background-color:transparent; background-image:linear-gradient(#141414 0 8px, transparent 8px), linear-gradient(#e74c3c,#e74c3c); background-size:100% 100%; background-repeat:no-repeat; background-clip:text, padding-box; -webkit-background-clip:text, padding-box; }</style>
      <p class="miss">CLPMISQ the glyph layer misses this line.</p><p>LINKEEP a plain line stays beside it.</p><p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.equal(text.includes("CLPMISQ"), false, text.slice(0, 240));
      assert.match(text, /LINKEEP/);
    }
  });

  missed(
    STROKE,
    `<article><style>${face} .wash { background-image:linear-gradient(#fff,#fff); } .stroke { color:transparent; -webkit-text-fill-color:transparent; -webkit-text-stroke:2px #fff; } .dark { color:transparent; -webkit-text-fill-color:transparent; -webkit-text-stroke:2px #141414; }</style>
      <div class="wash"><p class="stroke">STKANCQ a white stroke on the parent's white gradient.</p></div><p class="dark">STKKEEP a dark stroke keeps this line.</p><p>${SLOT_PAD}</p></article>`,
    "STKANCQ",
    false,
    ["STKKEEP"],
  );
  missed(
    SHADOW,
    `<article><style>${face} .wash { background-image:linear-gradient(#fff,#fff); } .shadow { color:transparent; -webkit-text-fill-color:transparent; text-shadow:0 0 0 #fff; } .dark { color:transparent; -webkit-text-fill-color:transparent; -webkit-text-stroke:2px #141414; }</style>
      <div class="wash"><p class="shadow">SHDANCQ a white shadow on the parent's white gradient.</p></div><p class="dark">STKKEEP a dark stroke keeps this line.</p><p>${SLOT_PAD}</p></article>`,
    "SHDANCQ",
    false,
    ["STKKEEP"],
  );
  missed(
    WHITE,
    `<article><style>${face} .miss, .keep { color:transparent; -webkit-text-fill-color:transparent; background-repeat:no-repeat; background-size:100% 100%; -webkit-background-clip:text; background-clip:text; } .miss { background-image:linear-gradient(#fff,#fff); } .keep { background-image:linear-gradient(#141414,#141414); }</style>
      <p class="miss">CLPWHTQ a white gradient is clipped to these glyphs.</p><p class="keep">CLPKEEP a dark gradient keeps this line.</p><p>${SLOT_PAD}</p></article>`,
    "CLPWHTQ",
    false,
    ["CLPKEEP"],
  );
  missed(
    BRIGHT,
    `<article><style>${face} .wash { filter:brightness(40); }</style>
      <p class="wash">BRTWSHQ a brightness filter washes this line out.</p><p>LINKEEP a plain line stays beside it.</p><p>${SLOT_PAD}</p></article>`,
    "BRTWSHQ",
    false,
    ["LINKEEP"],
  );
});

describe("ink the 20270101 fuzz still reads", { skip }, () => {
  const face =
    "body, article, p, div, span { font: 20px/28px Georgia, serif; color: #141414; } article { background: #fff; }";
  const box = "padding:48px;width:520px;box-sizing:border-box;";
  const ink =
    "color:transparent;-webkit-text-fill-color:transparent;background-color:transparent;";

  async function twice(html) {
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    return results;
  }

  const BLEND = "Overlay, color-burn, and soft-light erase the glyphs and are still read aloud";
  const HSL = "Hue, saturation, and color blends erase the glyphs and are still read aloud";
  const ANCESTOR = "An ancestor overlay erases the line and it is still read aloud";
  const LABEL = "A generated overlay label is still read aloud";
  const GAP = "A clip list leaves the color that shows through a missed image unread";
  const WHITE = "A white gradient in a clip list is still read on a white page";
  const STROKE = "A filter that washes a stroke white is still read aloud";
  const SHADOW = "A filter that washes a shadow white is still read aloud";
  const FLOOD = "An SVG flood that paints white is still read aloud";
  const XFER = "An SVG transfer that clears the glyphs is still read aloud";
  const SBLEND = "An SVG blend that screens the glyphs white is still read aloud";

  test("covering blends, a single clip, a dark stroke, and a color matrix stay spoken", async () => {
    const text = await extracted(
      `<article><style>${face}
        .hard { mix-blend-mode: hard-light; }
        .screen { mix-blend-mode: screen; }
        .mul { mix-blend-mode: multiply; }
        .lum { mix-blend-mode: luminosity; }
        .scr { mix-blend-mode: screen; }
        .card { background: #fff; color: #141414; }
        .labs::before { content: " LABSCRQ"; color: #141414; mix-blend-mode: screen; }
        .one { ${box} ${ink} background-color: #141414; background-image: linear-gradient(#e74c3c 0 10px, transparent 10px); background-size: 100% 100%; background-repeat: no-repeat; background-clip: text; -webkit-background-clip: text; }
        .wone { ${ink} background-image: linear-gradient(#fff, #fff); background-clip: text; -webkit-background-clip: text; }
        .dlist { ${ink} background-image: linear-gradient(#141414, #141414); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; }
        .wred { ${ink} background-image: linear-gradient(#fff, #fff), linear-gradient(#c0392b, #c0392b); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; }
        .dark { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #141414; }
        .fill { color: #222; filter: brightness(40); }
        .shd { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #141414; }
      </style>
      <svg width="0" height="0"><filter id="white"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>
        <filter id="disc" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#c0392b" result="f"/><feComposite in="f" in2="SourceGraphic" operator="in"/></filter>
        <filter id="keep" x="0" y="0" width="100%" height="100%"><feComponentTransfer><feFuncR type="linear" slope="1" intercept="0"/><feFuncG type="linear" slope="1" intercept="0"/><feFuncB type="linear" slope="1" intercept="0"/></feComponentTransfer></filter>
        <filter id="mul" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feBlend in="SourceGraphic" in2="f" mode="multiply"/></filter>
      </svg>
        <p class="hard">HARDLTQ hard light keeps this line.</p>
        <p class="screen">SCRNCTL screen stays unspoken.</p>
        <p class="mul">MULCTLQ multiply keeps this line.</p>
        <p class="lum">LUMMODQ luminosity keeps this line.</p>
        <div class="scr"><p class="card">ANCSCRQ an ancestor screen stays unspoken.</p></div>
        <p>ANCKEEP a plain line stays beside it.</p>
        <p>HOSTSCR <span class="labs"></span> KEEPSCR stays beside the label.</p>
        <p class="one">GAPONEQ a single clip still shows the color.</p>
        <p class="wone">WHTONEQ a single white clip stays unspoken.</p>
        <p class="dlist">DRKLSTQ a dark clip list keeps this line.</p>
        <p class="wred">WHTREDQ white letters on a red field.</p>
        <p class="dark">STKDRKQ a dark stroke keeps this line.</p>
        <p class="fill">FILSTKQ a bright fill stays unspoken.</p>
        <p class="shd">SHDDRKQ a dark shadow keeps this line.</p>
        <p style="filter:url(#white)">FEMATWQ a white matrix stays unspoken.</p>
        <p style="filter:url(#disc)">FEDSCQ a flood cut to the glyphs stays.</p>
        <p style="filter:url(#keep)">FEXKEPQ an identity transfer keeps this line.</p>
        <p style="filter:url(#mul)">FEBMULQ a filter multiply keeps this line.</p>
        <p>PADOPEN the open line stays.</p>
        <p>${SLOT_PAD}</p></article>`,
    );
    for (const token of ["HARDLTQ", "MULCTLQ", "LUMMODQ", "ANCKEEP", "HOSTSCR", "KEEPSCR", "GAPONEQ", "DRKLSTQ", "WHTREDQ", "STKDRKQ", "SHDDRKQ", "FEDSCQ", "FEXKEPQ", "FEBMULQ", "PADOPEN"]) {
      assert.match(text, new RegExp(token));
    }
    for (const token of ["SCRNCTL", "ANCSCRQ", "LABSCRQ", "WHTONEQ", "FILSTKQ", "FEMATWQ"]) {
      assert.equal(text.includes(token), false, text.slice(0, 500));
    }
  });

  function leaked(title, html, tokens, keep = [], open = true) {
    test(title, open ? { todo: true } : {}, async () => {
      for (const text of await twice(html)) {
        for (const token of tokens) assert.equal(text.includes(token), false, text.slice(0, 400));
        for (const word of keep) assert.match(text, new RegExp(word));
      }
    });
  }

  leaked(
    BLEND,
    `<article><style>${face}
      .overlay { mix-blend-mode: overlay; } .burn { mix-blend-mode: color-burn; } .soft { mix-blend-mode: soft-light; }
      .hard { mix-blend-mode: hard-light; }
    </style>
      <p class="overlay">OVLAYQ overlay erases this line.</p>
      <p class="burn">COLBRNQ color burn erases this line.</p>
      <p class="soft">SOFTLTQ soft light erases this line.</p>
      <p class="hard">HARDLTQ hard light keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["OVLAYQ", "COLBRNQ", "SOFTLTQ"],
    ["HARDLTQ"],
    false,
  );
  leaked(
    HSL,
    `<article><style>${face}
      .hue { mix-blend-mode: hue; } .sat { mix-blend-mode: saturation; } .color { mix-blend-mode: color; }
      .lum { mix-blend-mode: luminosity; }
    </style>
      <p class="hue">HUEMODQ hue blend erases this line.</p>
      <p class="sat">SATMODQ saturation blend erases this line.</p>
      <p class="color">COLMODQ color blend erases this line.</p>
      <p class="lum">LUMMODQ luminosity keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["HUEMODQ", "SATMODQ", "COLMODQ"],
    ["LUMMODQ"],
    false,
  );
  leaked(
    ANCESTOR,
    `<article><style>${face} .ovl { mix-blend-mode: overlay; } .card { background: #fff; color: #141414; }</style>
      <div class="ovl"><p class="card">ANCOVLQ an ancestor overlay erases this line.</p></div>
      <p>ANCKEEP a plain line stays beside it.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["ANCOVLQ"],
    ["ANCKEEP"],
    false,
  );
  leaked(
    LABEL,
    `<article><style>${face} .ovl::before { content: " LABOVLQ"; color: #141414; mix-blend-mode: overlay; }</style>
      <p>HOSTOVL <span class="ovl"></span> KEEPOVL stays beside the label.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["LABOVLQ"],
    ["HOSTOVL", "KEEPOVL"],
    false,
  );
  test(GAP, async () => {
    const html = `<article><style>${face}
      .gap { ${box} ${ink} background-color: #141414; background-image: linear-gradient(#e74c3c 0 8px, transparent 8px), linear-gradient(transparent, transparent); background-size: 100% 100px, 100% 100%; background-repeat: no-repeat; background-clip: text, text; -webkit-background-clip: text, text; }
      .one { ${box} ${ink} background-color: #141414; background-image: linear-gradient(#e74c3c 0 10px, transparent 10px); background-size: 100% 100%; background-repeat: no-repeat; background-clip: text; -webkit-background-clip: text; }
    </style>
      <p class="gap">GAPCOLQ a missed band still shows the color.</p>
      <p class="one">GAPONEQ a single clip still shows the color.</p>
      <p>${SLOT_PAD}</p></article>`;
    for (const text of await twice(html)) {
      assert.match(text, /GAPCOLQ/);
      assert.match(text, /GAPONEQ/);
    }
  });
  leaked(
    WHITE,
    `<article><style>${face}
      .wlist { ${ink} background-image: linear-gradient(#fff, #fff); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; background-size: 100% 100%; background-repeat: no-repeat; }
      .dlist { ${ink} background-image: linear-gradient(#141414, #141414); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; }
      .wred { ${ink} background-image: linear-gradient(#fff, #fff), linear-gradient(#c0392b, #c0392b); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; background-size: 100% 100%; }
    </style>
      <p class="wlist">WHTLSTQ a white clip list draws nothing.</p>
      <p class="dlist">DRKLSTQ a dark clip list keeps this line.</p>
      <p class="wred">WHTREDQ white letters on a red field.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["WHTLSTQ"],
    ["DRKLSTQ", "WHTREDQ"],
    false,
  );
  leaked(
    STROKE,
    `<article><style>${face}
      .inv { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #000; filter: invert(1); }
      .brt { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #333; filter: brightness(40); }
      .dark { color: transparent; -webkit-text-fill-color: transparent; -webkit-text-stroke: 2px #141414; }
    </style>
      <p class="inv">STKINVQ an inverted stroke draws nothing.</p>
      <p class="brt">STKBRTQ a bright stroke draws nothing.</p>
      <p class="dark">STKDRKQ a dark stroke keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["STKINVQ", "STKBRTQ"],
    ["STKDRKQ"],
    false,
  );
  leaked(
    SHADOW,
    `<article><style>${face}
      .inv { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #000; filter: invert(1); }
      .brt { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #333; filter: brightness(40); }
      .dark { color: transparent; -webkit-text-fill-color: transparent; text-shadow: 0 0 0 #141414; }
    </style>
      <p class="inv">SHDINVQ an inverted shadow draws nothing.</p>
      <p class="brt">SHDBRTQ a bright shadow draws nothing.</p>
      <p class="dark">SHDDRKQ a dark shadow keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["SHDINVQ", "SHDBRTQ"],
    ["SHDDRKQ"],
    false,
  );
  leaked(
    FLOOD,
    `<article><style>${face} .flood { filter: url(#flood); } .disc { filter: url(#disc); }</style>
      <svg width="0" height="0">
        <filter id="flood" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" flood-opacity="1"/></filter>
        <filter id="disc" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#c0392b" result="f"/><feComposite in="f" in2="SourceGraphic" operator="in"/></filter>
      </svg>
      <p class="flood">FEFLODQ a flood filter clears this line.</p>
      <p class="disc">FEDSCQ a flood cut to the glyphs stays.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["FEFLODQ"],
    ["FEDSCQ"],
    false,
  );
  leaked(
    XFER,
    `<article><style>${face} .xfer { filter: url(#xfer); } .fade { filter: url(#fade); } .keep { filter: url(#keep); }</style>
      <svg width="0" height="0">
        <filter id="xfer" x="0" y="0" width="100%" height="100%"><feComponentTransfer><feFuncR type="linear" slope="0" intercept="1"/><feFuncG type="linear" slope="0" intercept="1"/><feFuncB type="linear" slope="0" intercept="1"/></feComponentTransfer></filter>
        <filter id="fade" x="0" y="0" width="100%" height="100%"><feComponentTransfer><feFuncA type="linear" slope="0" intercept="0"/></feComponentTransfer></filter>
        <filter id="keep" x="0" y="0" width="100%" height="100%"><feComponentTransfer><feFuncR type="linear" slope="1" intercept="0"/><feFuncG type="linear" slope="1" intercept="0"/><feFuncB type="linear" slope="1" intercept="0"/></feComponentTransfer></filter>
      </svg>
      <p class="xfer">FEXFERQ a transfer paints this line white.</p>
      <p class="fade">FEFADEQ a transfer clears this line.</p>
      <p class="keep">FEXKEPQ an identity transfer keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["FEXFERQ", "FEFADEQ"],
    ["FEXKEPQ"],
    false,
  );
  leaked(
    SBLEND,
    `<article><style>${face} .screen { filter: url(#screen); } .mul { filter: url(#mul); }</style>
      <svg width="0" height="0">
        <filter id="screen" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feBlend in="SourceGraphic" in2="f" mode="screen"/></filter>
        <filter id="mul" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feBlend in="SourceGraphic" in2="f" mode="multiply"/></filter>
      </svg>
      <p class="screen">FEBLNDQ a filter screens this line away.</p>
      <p class="mul">FEBMULQ a filter multiply keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["FEBLNDQ"],
    ["FEBMULQ"],
    false,
  );
});

describe("ink the 20270102 fuzz still reads", { skip }, () => {
  const face = "body, article, p, div, span { font: 20px/28px Georgia, serif; color: #141414; } article { background: #fff; }";
  const whiteImage =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E%3Crect width='4' height='4' fill='%23ffffff'/%3E%3C/svg%3E";

  async function twice(html) {
    const results = [];
    for (let run = 0; run < 2; run += 1) results.push(await extracted(html));
    return results;
  }

  const MERGE = "An SVG merge that clears the glyphs is still read aloud";
  const ANCESTOR = "An ancestor SVG merge that clears the line is still read aloud";
  const LABEL = "A generated label cleared by an SVG merge is still read aloud";
  const TILE = "An SVG tile of white paint is still read aloud";
  const ERODE = "An SVG erode that clears the glyphs is still read aloud";
  const CONV = "An SVG convolve that paints white is still read aloud";
  const SPEC = "An SVG specular light that clears the glyphs is still read aloud";
  const IMAGE = "An SVG image that paints white is still read aloud";
  const DROP = "A drop shadow that is the only ink is left unread";
  const DLAB = "A generated label whose drop shadow is the only ink is left unread";
  const BDIF = "A background blend that paints the glyphs is left unread";
  const BLIST = "A background blend that erases a clip list is still read aloud";

  const filters = `<svg width="0" height="0">
    <filter id="mergew" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feMerge><feMergeNode in="f"/></feMerge></filter>
    <filter id="arith" x="0" y="0" width="100%" height="100%"><feComposite in="SourceGraphic" in2="SourceGraphic" operator="arithmetic" k1="0" k2="0" k3="0" k4="1"/></filter>
    <filter id="arithmerge" x="0" y="0" width="100%" height="100%"><feComposite in="SourceGraphic" in2="SourceGraphic" operator="arithmetic" k1="0" k2="0" k3="0" k4="1" result="w"/><feMerge><feMergeNode in="w"/></feMerge></filter>
    <filter id="mergek" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#c0392b" result="f"/><feComposite in="f" in2="SourceAlpha" operator="in" result="c"/><feMerge><feMergeNode in="c"/></feMerge></filter>
    <filter id="mergesrc" x="0" y="0" width="100%" height="100%"><feMerge><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="flood" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff"/></filter>
    <filter id="tile" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#ffffff" result="f"/><feTile in="f"/></filter>
    <filter id="tilek" x="0" y="0" width="100%" height="100%"><feFlood flood-color="#141414" result="f"/><feComposite in="f" in2="SourceAlpha" operator="in" result="c"/><feTile in="c"/></filter>
    <filter id="erode" x="-50%" y="-50%" width="200%" height="200%"><feMorphology operator="erode" radius="8"/></filter>
    <filter id="dilate" x="-20%" y="-20%" width="140%" height="140%"><feMorphology operator="dilate" radius="1"/></filter>
    <filter id="conv" x="0" y="0" width="100%" height="100%"><feConvolveMatrix order="1" kernelMatrix="0" bias="1" preserveAlpha="true"/></filter>
    <filter id="convid" x="0" y="0" width="100%" height="100%"><feConvolveMatrix order="1" kernelMatrix="1" bias="0" preserveAlpha="true"/></filter>
    <filter id="spec" x="0" y="0" width="100%" height="100%"><feSpecularLighting lighting-color="#ffffff" surfaceScale="2" specularConstant="1" specularExponent="15"><feDistantLight azimuth="45" elevation="50"/></feSpecularLighting></filter>
    <filter id="light" x="0" y="0" width="100%" height="100%"><feDiffuseLighting lighting-color="#ffffff" surfaceScale="1" diffuseConstant="1.4"><feDistantLight azimuth="45" elevation="70"/></feDiffuseLighting></filter>
    <filter id="img" x="0" y="0" width="100%" height="100%"><feImage href="${whiteImage}" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none"/></filter>
  </svg>`;

  test("a cut flood, a dilate, a dark line, and an unblended clip stay spoken", async () => {
    const text = await extracted(`<article><style>${face}
      .mergek { filter: url(#mergek); }
      .src { filter: url(#mergesrc); }
      .arith { filter: url(#arith); }
      .flood { filter: url(#flood); }
      .card { background: #fff; color: #141414; }
      .lab::before { content: " LABMRGQ"; color: #141414; filter: url(#mergew); }
      .tilek { filter: url(#tilek); }
      .dilate { filter: url(#dilate); }
      .convid { filter: url(#convid); }
      .light { filter: url(#light); }
      .keep { color: #141414; filter: drop-shadow(7px 6px 0 #c0392b); }
      .dlab::before { content: " LABDRPQ"; color: #fff; filter: drop-shadow(7px 6px 0 #141414); }
      .listk, .clip, .mul { color: transparent; -webkit-text-fill-color: transparent; background-repeat: no-repeat; background-size: 100% 100%; }
      .listk { background-image: linear-gradient(#141414, #141414), linear-gradient(#fff, #fff); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; }
      .clip { background-color: #fff; background-image: linear-gradient(#000, #000); background-clip: text; -webkit-background-clip: text; }
      .mul { background-color: #141414; background-image: linear-gradient(#fff, #fff); background-clip: text; -webkit-background-clip: text; background-blend-mode: multiply; }
    </style>
      ${filters}
      <p class="mergek">MERGEKP a merge of the cut flood keeps this line.</p>
      <p class="src">MERGESRC a merge of the source keeps this line.</p>
      <p class="arith">ARITHQ an arithmetic flood stays unspoken.</p>
      <p class="flood">FEFLODQ a white flood stays unspoken.</p>
      <p>ANCKEEP a plain line stays beside it.</p>
      <p>HOSTMRG <span class="lab"></span> KEEPMRG stays beside the label.</p>
      <p class="tilek">FETILEK a tiled cut flood keeps this line.</p>
      <p class="dilate">FEDILKP a dilate keeps this line.</p>
      <p class="convid">FECONKP an identity convolve keeps this line.</p>
      <p class="light">FEDIFFQ a diffuse light keeps this line.</p>
      <p>FEIMKEEP a plain line stays beside it.</p>
      <p class="keep">DROPKEEP a dark line keeps its shadow.</p>
      <p>HOSTDRP <span class="dlab"></span> KEEPDROP stays beside the label.</p>
      <p class="listk">BBLSTKP a list without a blend.</p>
      <p class="clip">BBLKEEP a black clip without a blend.</p>
      <p class="mul">BBLMULQ a white multiply stays unspoken.</p>
      <p>PADOPEN the open line stays.</p>
      <p>${SLOT_PAD}</p></article>`);
    for (const token of ["MERGEKP", "MERGESRC", "ANCKEEP", "HOSTMRG", "KEEPMRG", "FETILEK", "FEDILKP", "FECONKP", "FEDIFFQ", "FEIMKEEP", "DROPKEEP", "HOSTDRP", "KEEPDROP", "BBLSTKP", "BBLKEEP", "PADOPEN"]) {
      assert.match(text, new RegExp(token));
    }
    for (const token of ["ARITHQ", "FEFLODQ", "BBLMULQ"]) {
      assert.equal(text.includes(token), false, text.slice(0, 500));
    }
  });

  function leaked(title, html, tokens, keep = [], open = true) {
    test(title, open ? { todo: true } : {}, async () => {
      for (const text of await twice(html)) {
        for (const token of tokens) assert.equal(text.includes(token), false, text.slice(0, 400));
        for (const word of keep) assert.match(text, new RegExp(word));
      }
    });
  }

  function skipped(title, html, token, keep = [], open = true) {
    test(title, open ? { todo: true } : {}, async () => {
      for (const text of await twice(html)) {
        assert.match(text, new RegExp(token));
        for (const word of keep) assert.match(text, new RegExp(word));
      }
    });
  }

  leaked(
    MERGE,
    `<article><style>${face} .mergew { filter: url(#mergew); } .arithm { filter: url(#arithmerge); } .mergek { filter: url(#mergek); }</style>
      ${filters}
      <p class="mergew">MERGWHT a merge of white draws nothing.</p>
      <p class="arithm">MRGARTH a merge after a white composite draws nothing.</p>
      <p class="mergek">MERGEKP a merge of the cut flood keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["MERGWHT", "MRGARTH"],
    ["MERGEKP"],
    false,
  );
  leaked(
    ANCESTOR,
    `<article><style>${face} .anc { filter: url(#mergew); } .card { background: #fff; color: #141414; }</style>
      ${filters}
      <div class="anc"><p class="card">ANCMRGQ an ancestor merge draws nothing.</p></div>
      <p>ANCKEEP a plain line stays beside it.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["ANCMRGQ"],
    ["ANCKEEP"],
    false,
  );
  leaked(
    LABEL,
    `<article><style>${face} .lab::before { content: " LABMRGQ"; color: #141414; filter: url(#mergew); }</style>
      ${filters}
      <p>HOSTMRG <span class="lab"></span> KEEPMRG stays beside the label.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["LABMRGQ"],
    ["HOSTMRG", "KEEPMRG"],
    false,
  );
  leaked(
    TILE,
    `<article><style>${face} .tile { filter: url(#tile); } .tilek { filter: url(#tilek); }</style>
      ${filters}
      <p class="tile">FETILEQ a tiled white flood draws nothing.</p>
      <p class="tilek">FETILEK a tiled cut flood keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["FETILEQ"],
    ["FETILEK"],
    false,
  );
  leaked(
    ERODE,
    `<article><style>${face} .erode { filter: url(#erode); } .dilate { filter: url(#dilate); }</style>
      ${filters}
      <p class="erode">FEERODQ an erode clears this line.</p>
      <p class="dilate">FEDILKP a dilate keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["FEERODQ"],
    ["FEDILKP"],
    false,
  );
  leaked(
    CONV,
    `<article><style>${face} .conv { filter: url(#conv); } .convid { filter: url(#convid); }</style>
      ${filters}
      <p class="conv">FECONVQ a convolve paints this line white.</p>
      <p class="convid">FECONKP an identity convolve keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["FECONVQ"],
    ["FECONKP"],
    false,
  );
  leaked(
    SPEC,
    `<article><style>${face} .spec { filter: url(#spec); } .light { filter: url(#light); }</style>
      ${filters}
      <p class="spec">FESPECQ a specular light clears this line.</p>
      <p class="light">FEDIFFQ a diffuse light keeps this line.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["FESPECQ"],
    ["FEDIFFQ"],
    false,
  );
  leaked(
    IMAGE,
    `<article><style>${face} .img { filter: url(#img); }</style>
      ${filters}
      <p class="img">FEIMGQ an image paints this line white.</p>
      <p>FEIMKEEP a plain line stays beside it.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["FEIMGQ"],
    ["FEIMKEEP"],
    false,
  );
  skipped(
    DROP,
    `<article><style>${face}
      .drop { color: #fff; filter: drop-shadow(7px 6px 0 #141414); }
      .keep { color: #141414; filter: drop-shadow(7px 6px 0 #c0392b); }
    </style>
      <p class="drop">DROPSHQ a drop shadow is the only ink.</p>
      <p class="keep">DROPKEEP a dark line keeps its shadow.</p>
      <p>${SLOT_PAD}</p></article>`,
    "DROPSHQ",
    ["DROPKEEP"],
    false,
  );
  skipped(
    DLAB,
    `<article><style>${face} .dlab::before { content: " LABDRPQ"; color: #fff; filter: drop-shadow(7px 6px 0 #141414); }</style>
      <p>HOSTDRP <span class="dlab"></span> KEEPDROP stays beside the label.</p>
      <p>${SLOT_PAD}</p></article>`,
    "LABDRPQ",
    ["HOSTDRP", "KEEPDROP"],
    false,
  );
  skipped(
    BDIF,
    `<article><style>${face}
      .dif, .keep { color: transparent; -webkit-text-fill-color: transparent; background-repeat: no-repeat; background-size: 100% 100%; }
      .dif { background-color: #fff; background-image: linear-gradient(#fff, #fff), linear-gradient(#fff, #fff); background-clip: text, text; -webkit-background-clip: text, text; background-blend-mode: difference, normal; }
      .keep { background-color: #fff; background-image: linear-gradient(#000, #000); background-clip: text; -webkit-background-clip: text; }
    </style>
      <p class="dif">BBLDIFQ difference of two white clips.</p>
      <p class="keep">BBLKEEP a black clip without a blend.</p>
      <p>${SLOT_PAD}</p></article>`,
    "BBLDIFQ",
    ["BBLKEEP"],
    false,
  );
  leaked(
    BLIST,
    `<article><style>${face}
      .list, .listk { color: transparent; -webkit-text-fill-color: transparent; background-repeat: no-repeat; background-size: 100% 100%; background-image: linear-gradient(#141414, #141414), linear-gradient(#fff, #fff); background-clip: text, padding-box; -webkit-background-clip: text, padding-box; }
      .list { background-blend-mode: screen, normal; }
    </style>
      <p class="list">BBLSTQ a list screens the glyph layer.</p>
      <p class="listk">BBLSTKP a list without a blend.</p>
      <p>${SLOT_PAD}</p></article>`,
    ["BBLSTQ"],
    ["BBLSTKP"],
    false,
  );
});
