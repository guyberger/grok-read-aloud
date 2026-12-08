/**
 * Messages between the menu-bar app and the extension.
 *
 * The app plays the audio. The extension paints the word the shared engine
 * already chose (`wordAt` on the timing track). This module only checks the
 * shape of those messages. It does not time a word.
 */

export const BRIDGE_HOST = "com.grok.read_aloud";
export const BRIDGE_VERSION = 1;

export function bridgeReply(id, fields) {
  return { v: BRIDGE_VERSION, id: id ?? "", ...fields };
}

/**
 * A highlight the engine track already resolved to character indexes.
 * Returns null when the indexes are not a span.
 */
export function highlightSpan(message) {
  const start = message?.start;
  const end = message?.end;
  if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) return null;
  const sentenceStart = Number.isInteger(message.sentenceStart) ? message.sentenceStart : start;
  const sentenceEnd = Number.isInteger(message.sentenceEnd) && message.sentenceEnd > sentenceStart
    ? message.sentenceEnd
    : end;
  return { start, end, sentenceStart, sentenceEnd };
}

/** The page text a prepare answer carries, or null when the extension has none. */
export function preparedText(message) {
  if (!message || message.ok !== true || typeof message.text !== "string" || message.text.length === 0) {
    return null;
  }
  return {
    text: message.text,
    title: typeof message.title === "string" ? message.title : "",
    scope: message.scope === "selection" ? "selection" : "page",
  };
}
