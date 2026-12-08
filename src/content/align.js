(function (ns) {
  "use strict";

  // Sentence splits, chunks, and word timing live in the shared reading
  // engine. This file is what the content scripts have always called.
  const engine = globalThis.__readAloudEngine;
  if (!engine?.align) throw new Error("Reading engine is not loaded.");
  ns.align = engine.align;
})(globalThis.__readAloud);
