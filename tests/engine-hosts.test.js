/**
 * The extension host and the Mac host run the same fixtures.
 *
 * The extension host is the content-script namespace. The Mac host is the
 * reading engine on its own, called through host.call, which is how
 * JavaScriptCore evaluates the file: no DOM and no extension API.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { fakeTimestamps, loadContentContext } from "./load-content.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURES = resolve(ROOT, "tests/fixtures/engine");

function macHost() {
  const context = vm.createContext({ globalThis: null });
  context.globalThis = context;
  vm.runInContext(readFileSync(resolve(ROOT, "src/engine/reading-engine.js"), "utf8"), context, {
    filename: "reading-engine.js",
  });
  return context.__readAloudEngine;
}

function extensionHost() {
  const context = loadContentContext(["util.js", "align.js", "stretch.js"], { setTimeout, performance });
  return { namespace: context.__readAloud, engine: context.__readAloudEngine };
}

const mac = macHost();
const extension = extensionHost();

function call(engine, op, input) {
  return JSON.parse(engine.host.call(op, JSON.stringify(input)));
}

function planFromAlign(align, text) {
  const ranges = align.chunkRanges(text, 1200, { firstChars: 240 });
  return ranges.map((range, index) => {
    const spoken = text.slice(range.start, range.end);
    const context = align.leadingContext(text, range.start);
    return {
      index,
      start: range.start,
      end: range.end,
      text: spoken,
      context,
      contextChars: context.length,
      submission: context + spoken,
    };
  });
}

/** Copy a value out of a content-script realm so deepEqual can see it. */
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function coveredWords(engine, text, chunks) {
  return engine.align.words(text).map((token) => {
    const word = text.slice(token.start, token.end);
    const holders = chunks.filter((chunk) => token.start >= chunk.start && token.end <= chunk.end);
    return { word, holders: holders.length };
  });
}

const fixtureNames = readdirSync(FIXTURES).filter((name) => name.endsWith(".txt")).sort();
const fixtures = new Map(fixtureNames.map((name) => [name, readFileSync(resolve(FIXTURES, name), "utf8")]));

test("the shared fixtures are run by both hosts", () => {
  assert.ok(fixtureNames.includes("four-bullets.txt"));
  for (const name of fixtureNames) {
    const text = fixtures.get(name);
    const fromExtension = call(extension.engine, "plan", { text });
    const fromMac = call(mac, "plan", { text });
    const fromAlign = plain(planFromAlign(extension.namespace.align, text));
    assert.equal(fromExtension.ok, true, name);
    assert.deepEqual(fromMac, fromExtension, name);
    assert.deepEqual(fromAlign, fromExtension.chunks, name);

    const sentences = call(extension.engine, "sentences", { text });
    assert.deepEqual(call(mac, "sentences", { text }), sentences, name);
    const alignSentences = plain(
      extension.namespace.align
        .sentences(text)
        .map((span) => text.slice(span.start, span.end).trim())
        .filter((sentence) => sentence.length > 0),
    );
    assert.deepEqual(
      sentences.sentences.map((sentence) => sentence.text),
      alignSentences,
      name,
    );
  }
});

test("the four-bullet list keeps meetings whole on both hosts", () => {
  const text = fixtures.get("four-bullets.txt");
  for (const engine of [extension.engine, mac]) {
    const plan = call(engine, "plan", { text });
    const spoken = plan.chunks.map((chunk) => chunk.text).join("");
    assert.equal(spoken.includes("meetings"), true);
    assert.equal(spoken.split("meetings").length - 1, 1);
    const words = coveredWords(engine, text, plan.chunks);
    const meetings = words.filter((entry) => entry.word === "meetings");
    assert.equal(meetings.length, 1);
    assert.equal(meetings[0].holders, 1);
    for (const entry of words) assert.equal(entry.holders, 1, entry.word);

    const sentences = call(engine, "sentences", { text });
    const line = sentences.sentences.filter((sentence) => sentence.text.includes("meetings"));
    assert.equal(line.length, 1);
    assert.equal(line[0].text.includes("afternoon meetings"), true);
    assert.equal(line[0].text.includes("it'll"), true);

    const chunk = plan.chunks.find((entry) => entry.text.includes("meetings"));
    const timestamps = fakeTimestamps(chunk.submission);
    const prepared = call(engine, "prepare", {
      submission: chunk.submission,
      context: chunk.context,
      graphChars: timestamps.graphChars,
      graphTimes: timestamps.graphTimes,
      duration: timestamps.duration,
      globalStart: chunk.start,
    });
    assert.equal(prepared.ok, true);
    assert.equal(prepared.track.aligned, true);
    assert.equal(prepared.track.clock, "synthesis");
    const timed = prepared.track.words.filter((word) => word.text === "meetings");
    assert.equal(timed.length, 1);
    assert.equal(timed[0].start < timed[0].end, true);
    assert.equal(timed[0].t0 < timed[0].t1, true);
    assert.equal(text.slice(timed[0].start, timed[0].end), "meetings");
    assert.equal(prepared.track.lead >= 0, true);
  }
});

test("curly apostrophes do not split the meetings sentence", () => {
  const text = fixtures.get("four-bullets-curly.txt");
  const straight = call(mac, "sentences", { text: fixtures.get("four-bullets.txt") });
  const curly = call(mac, "sentences", { text });
  assert.equal(curly.sentences.length, straight.sentences.length);
  assert.equal(curly.sentences.some((sentence) => sentence.text.includes("meetings")), true);
  assert.equal(curly.sentences.some((sentence) => sentence.text.includes("Dr.")), false);
});

test("plain-text cleanup keeps meetings and agrees across hosts", () => {
  for (const name of ["meetings-soft-hyphen.txt", "meetings-spaced.txt"]) {
    const text = fixtures.get(name);
    const cleaned = call(extension.engine, "prepareText", { text });
    assert.deepEqual(call(mac, "prepareText", { text }), cleaned);
    assert.equal(cleaned.text.includes("meetings"), true);
    assert.equal(cleaned.text.includes("\u00ad"), false);
    const words = mac.align.words(cleaned.text).map((token) => cleaned.text.slice(token.start, token.end));
    assert.equal(words.includes("meetings"), true);
  }
});

test("abbreviations stay inside the sentence on both hosts", () => {
  const text = fixtures.get("abbreviations.txt");
  const sentences = call(mac, "sentences", { text });
  assert.deepEqual(
    sentences.sentences.map((sentence) => sentence.text),
    ["The survey was led by Dr. Mair in Sept. 1974.", "It ended well."],
  );
  assert.deepEqual(call(extension.engine, "sentences", { text }), sentences);
});

test("speech is requested at 1x with normalization off, on both hosts", () => {
  const input = { text: "Hello meetings.", voiceId: "eve", language: "en", speed: 2 };
  const fromMac = call(mac, "speechRequest", input);
  const fromExtension = call(extension.engine, "speechRequest", input);
  assert.deepEqual(fromMac, fromExtension);
  assert.equal(fromMac.body.speed, 1);
  assert.equal(fromMac.body.text_normalization, false);
  assert.equal(fromMac.body.with_timestamps, true);
  assert.deepEqual(fromMac.body.output_format, { codec: "mp3", sample_rate: 24000, bit_rate: 64000 });
  assert.equal(Object.hasOwn(fromMac.body, "pitch"), false);
});

test("both hosts stretch with the pitch flag held and the same samples", () => {
  const samples = [];
  for (let i = 0; i < 240; i += 1) samples.push(Math.sin((i / 24000) * 200 * Math.PI * 2));
  const input = { samples, rate: 2, sampleRate: 24000 };
  const fromMac = call(mac, "stretch", input);
  const fromExtension = call(extension.engine, "stretch", input);
  assert.deepEqual(fromMac, fromExtension);
  assert.equal(fromMac.pitchPreserving, true);
  assert.equal(fromMac.requestSpeed, 1);
  assert.ok(fromMac.samples.length < samples.length);
  const direct = Array.from(extension.namespace.stretch.stretchSync(Float32Array.from(samples), 2, 24000));
  assert.deepEqual(fromMac.samples, direct);

  const playback = call(mac, "playback", {});
  assert.deepEqual(call(extension.engine, "playback", {}), playback);
  assert.equal(playback.pitchPreserving, true);
  assert.equal(playback.requestSpeed, 1);
  assert.equal(playback.interface, 1);
  assert.equal(mac.interface, 1);
});

test("a host failure does not echo the text it was given", () => {
  const marker = "ZEBRABOOK";
  const bad = call(mac, "stretch", { samples: [0, 1], rate: 0, note: marker });
  assert.equal(bad.ok, false);
  assert.equal(JSON.stringify(bad).includes(marker), false);
  const unknown = call(mac, "not-an-operation", { text: marker });
  assert.equal(unknown.ok, false);
  assert.equal(JSON.stringify(unknown).includes(marker), false);
  const broken = JSON.parse(mac.host.call("plan", "{"));
  assert.equal(broken.ok, false);
  assert.equal(broken.error, "The request was not JSON.");
});

test("synthesis time scales by the listener rate and the lead scales back", () => {
  assert.equal(mac.timing.toSynthesisTime(1.5, 2), 3);
  assert.equal(mac.timing.toMediaTime(0.4, 2), 0.2);
  assert.equal(extension.engine.timing.toSynthesisTime(1.5, 2), 3);
});
