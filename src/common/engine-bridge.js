import "../engine/reading-engine.js";

/** The shared engine, after this module's import has evaluated it. */
export function readingEngine() {
  const engine = globalThis.__readAloudEngine;
  if (!engine) throw new Error("Reading engine is not loaded.");
  return engine;
}
