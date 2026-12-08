/**
 * Content scripts are classic scripts sharing one namespace object, so tests
 * evaluate them the same way the browser does rather than importing them.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { graphCharsFor } from "../tools/graph-chars.js";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src/content");
const ENGINE = resolve(dirname(fileURLToPath(import.meta.url)), "../src/engine/reading-engine.js");

/**
 * `globals` stands in for the parts of a browser a module reaches for through
 * `globalThis` — `navigator`, `location` — so a test can hand it a fake one.
 */
export function loadContentContext(files = ["util.js", "align.js"], globals = {}) {
  const context = vm.createContext({ globalThis: null, console, ...globals });
  context.globalThis = context;
  // align.js and stretch.js are adapters over the shared engine, which has
  // to be evaluated first, the same way the background injects it.
  if (files.some((file) => file === "align.js" || file === "stretch.js")) {
    vm.runInContext(readFileSync(ENGINE, "utf8"), context, { filename: "reading-engine.js" });
  }
  for (const file of files) {
    vm.runInContext(readFileSync(resolve(SRC, file), "utf8"), context, { filename: file });
  }
  return context;
}

export function loadContentNamespace(files = ["util.js", "align.js"], globals = {}) {
  return loadContentContext(files, globals).__readAloud;
}

/**
 * Builds the `graph_chars` / `graph_times` pair the API returns, pretending
 * every code point takes the same amount of time. One entry per Unicode code
 * point, which is what `audio_timestamps.graph_chars` is.
 */
export function fakeTimestamps(text, secondsPerChar = 0.05) {
  const graphChars = graphCharsFor(text);
  const graphTimes = graphChars.map((_, index) => [
    Number((index * secondsPerChar).toFixed(6)),
    Number(((index + 1) * secondsPerChar).toFixed(6)),
  ]);
  return { graphChars, graphTimes, duration: graphChars.length * secondsPerChar };
}
