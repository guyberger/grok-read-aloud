(function (ns) {
  "use strict";

  if (ns.bridge) return;

  const { ext, extract, highlight } = ns;

  /** The extraction whose character indexes the engine track uses. */
  let held = null;

  function prepare() {
    const scope = extract.hasDomSelection() ? "selection" : "page";
    let doc = null;
    try {
      doc = extract.extract(scope, { readCodeBlocks: false });
    } catch {
      doc = null;
    }
    held = doc?.text ? doc : null;
    if (!held) return { ok: false };
    return {
      ok: true,
      text: held.text,
      title: document.title || "",
      scope: held.scope || scope,
    };
  }

  /**
   * Paint one engine span. `start` and `end` are indexes into the text
   * `prepare` returned. Scrolling keeps the mark because it is a DOM range.
   */
  function show(message) {
    if (!held) return { ok: false };
    const start = message?.start;
    const end = message?.end;
    if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) return { ok: false };
    const sentenceStart = Number.isInteger(message.sentenceStart) ? message.sentenceStart : start;
    const sentenceEnd = Number.isInteger(message.sentenceEnd) && message.sentenceEnd > sentenceStart
      ? message.sentenceEnd
      : end;
    const wordRanges = extract.rangesFor(held, start, end);
    const sentenceRanges = extract.rangesFor(held, sentenceStart, sentenceEnd);
    highlight.setSentence(sentenceRanges);
    highlight.setWord(wordRanges);
    const word = wordRanges[0]?.toString?.() ?? "";
    return { ok: true, word };
  }

  function clear() {
    held = null;
    highlight.clear();
    return { ok: true };
  }

  function handle(message) {
    switch (message?.action) {
      case "prepare":
        return prepare();
      case "highlight":
        return show(message);
      case "clear":
        return clear();
      default:
        return { ok: false };
    }
  }

  ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "bridge") return false;
    Promise.resolve()
      .then(() => handle(message))
      .then(sendResponse)
      .catch(() => sendResponse({ ok: false }));
    return true;
  });

  ns.bridge = { prepare, show, clear };
})(globalThis.__readAloud);
