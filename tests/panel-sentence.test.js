/**
 * The panel keeps two lines of the sentence. A word still in those lines
 * stays where it was. A word past them is scrolled into view.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Browser, findChrome } from "./headless.js";

const skip = findChrome() ? false : "no Chrome binary found (set CHROME_PATH to run these)";
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const TYPES = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
};

const STUB = `globalThis.chrome = {
  runtime: {
    sendMessage: () => Promise.resolve({ ok: false, error: "none" }),
    onMessage: { addListener() {} },
  },
  storage: {
    session: { get: () => Promise.resolve({}), set: () => Promise.resolve() },
    local: { get: () => Promise.resolve({}) },
  },
  commands: { getAll: () => Promise.resolve([]) },
  tabs: { query: () => Promise.resolve([{ id: 1 }]) },
};`;

test("the panel keeps the spoken word on screen", { skip }, async () => {
  const server = createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    const file = resolve(SRC, `.${name}`);
    if (file !== SRC && !file.startsWith(SRC + sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      const body = readFileSync(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] || "text/plain" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("missing");
    }
  });
  await new Promise((resolve_) => server.listen(0, "127.0.0.1", resolve_));
  const { port } = server.address();
  const browser = await Browser.launch();
  try {
    const page = await browser.open(`http://127.0.0.1:${port}/popup/popup.html`, STUB);
    const early = "The mill stood by the pond.";
    const lateWord = "LEDGERWORD";
    const filler = "The keeper writes grease and pegs into the ledger while the wheel turns. ";
    const sentence = `${filler.repeat(8)}${lateWord} ends the sentence.`;
    const start = sentence.indexOf(lateWord);
    const seen = await page.evaluate(`(async () => {
      const deadline = Date.now() + 5000;
      while (!globalThis.__readAloudPanel && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const paint = globalThis.__readAloudPanel?.paintSentence;
      if (!paint) return { error: "panel did not load" };
      const fits = (box, mark) => mark.top >= box.top - 2 && mark.bottom <= box.bottom + 2;
      paint(${JSON.stringify(early)}, { start: 4, end: 8 });
      const sentenceEl = document.getElementById("sentence");
      const earlyWord = sentenceEl.querySelector(".sentence__word");
      const earlyBox = sentenceEl.getBoundingClientRect();
      const earlyMark = earlyWord.getBoundingClientRect();
      const earlyScroll = sentenceEl.scrollTop;
      paint(${JSON.stringify(sentence)}, { start: ${start}, end: ${start + lateWord.length} });
      const word = sentenceEl.querySelector(".sentence__word");
      const box = sentenceEl.getBoundingClientRect();
      const mark = word.getBoundingClientRect();
      return {
        earlyText: earlyWord.textContent,
        earlyInside: fits(earlyBox, earlyMark),
        earlyScroll,
        word: word.textContent,
        scroll: sentenceEl.scrollTop,
        inside: fits(box, mark),
        height: Math.round(box.height),
        scrollHeight: sentenceEl.scrollHeight,
        markTop: Math.round(mark.top),
        markBottom: Math.round(mark.bottom),
        boxTop: Math.round(box.top),
        boxBottom: Math.round(box.bottom),
      };
    })()`);
    assert.equal(seen.error, undefined, JSON.stringify(seen));
    assert.equal(seen.earlyText, "mill");
    assert.equal(seen.earlyInside, true, JSON.stringify(seen));
    assert.equal(seen.earlyScroll, 0, JSON.stringify(seen));
    assert.equal(seen.word, lateWord);
    assert.equal(seen.inside, true, JSON.stringify(seen));
    assert.ok(seen.scroll > 0, JSON.stringify(seen));
    assert.ok(seen.height > 24 && seen.height < 48, JSON.stringify(seen));
  } finally {
    browser.close();
    server.close();
  }
});
