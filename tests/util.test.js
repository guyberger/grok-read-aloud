import assert from "node:assert/strict";
import test from "node:test";
import { loadContentNamespace } from "./load-content.js";

const { util } = loadContentNamespace(["util.js"]);

test("a no-break space, a thin space and a zero-width space are whitespace", () => {
  assert.equal(util.isWhitespace("\u00A0"), true);
  assert.equal(util.isWhitespace("\u202F"), true);
  assert.equal(util.isWhitespace("\u2009"), true);
  assert.equal(util.isWhitespace("\u3000"), true);
  assert.equal(util.isWhitespace("\u200B"), true);
  assert.equal(util.isWhitespace(" "), true);
  assert.equal(util.isWhitespace("\n"), true);
});

test("a letter is not whitespace, and a soft hyphen is silent rather than a space", () => {
  assert.equal(util.isWhitespace("a"), false);
  assert.equal(util.isWhitespace("\u00AD"), false);
  assert.equal(util.isSilent("\u00AD"), true);
  assert.equal(util.isSilent("\u200E"), true);
  assert.equal(util.isSilent("\uFEFF"), true);
  assert.equal(util.isSilent("\uFFFC"), true);
  assert.equal(util.isSilent("\u200D"), false, "a zero-width joiner holds an emoji together");
  assert.equal(util.isSilent("a"), false);
});

test("a line separator is a break, and a newline is the space HTML already makes of it", () => {
  assert.equal(util.isLineBreak("\u2028"), true);
  assert.equal(util.isLineBreak("\u2029"), true);
  assert.equal(util.isLineBreak("\n"), false);
  assert.equal(util.isWhitespace("\u2028"), false);
});

function loneSurrogate(text) {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}

test("a short line and a line that already fits are left as they are", () => {
  assert.equal(util.cutLine("short", 160), "short");
  assert.equal(util.cutLine("a".repeat(160), 160), "a".repeat(160));
  assert.equal(util.cutLine(null, 160), "");
  assert.equal(util.cutLine(undefined, 160), "");
});

test("an ascii line past the cap ends on an ellipsis at the last unit of the budget", () => {
  assert.equal(util.cutLine("a".repeat(200), 160), `${"a".repeat(159)}…`);
});

test("a cut keeps the emoji that straddles the old utf-16 slice", () => {
  const sentence = `${"x".repeat(158)}🚀 ends later with CUTTOKEN.`;
  const line = util.cutLine(sentence, 160);
  assert.equal(loneSurrogate(line), false, line);
  assert.equal(line.endsWith("…"), true, line);
  assert.equal(line.includes("🚀"), true, line);
  assert.equal(sentence.startsWith(line.slice(0, -1)), true, line);
});

test("a grapheme that would run past the cap is left off whole", () => {
  const family = "👨‍👩‍👧";
  const flag = "🇺🇸";
  const tooWide = `${"x".repeat(156)}${family}${"y".repeat(40)}`;
  const wideLine = util.cutLine(tooWide, 160);
  assert.equal(loneSurrogate(wideLine), false, wideLine);
  assert.equal(wideLine.includes(family), false, wideLine);
  assert.equal(wideLine.includes("\u200D"), false, wideLine);
  assert.equal(tooWide.startsWith(wideLine.slice(0, -1)), true, wideLine);

  const flagLine = util.cutLine(`${"x".repeat(157)}${flag}${"y".repeat(20)}`, 160);
  assert.equal(flagLine.includes(flag), false, flagLine);
  assert.equal(loneSurrogate(flagLine), false, flagLine);
  assert.equal(flagLine.startsWith("x".repeat(157)), true, flagLine);
});

test("a grapheme that fits is kept whole, including a joiner sequence and an accent", () => {
  const family = "👨‍👩‍👧";
  const flag = "🇺🇸";
  const accent = "e\u0301";
  const withFamily = util.cutLine(`${"x".repeat(140)}${family}${"y".repeat(40)}`, 160);
  const withFlag = util.cutLine(`${"x".repeat(156)}${flag}${"y".repeat(20)}`, 160);
  const withAccent = util.cutLine(`${"x".repeat(158)}${accent} and then more words follow.`, 160);
  assert.equal(withFamily.includes(family), true, withFamily);
  assert.equal(withFlag.includes(flag), true, withFlag);
  assert.equal(withAccent.includes(accent), true, withAccent);
  for (const line of [withFamily, withFlag, withAccent]) assert.equal(loneSurrogate(line), false, line);
});

test("trailing spaces are trimmed before the ellipsis", () => {
  const line = util.cutLine(`${"a".repeat(150)}${" ".repeat(30)}tail`, 160);
  assert.equal(line, `${"a".repeat(150)}…`);
});

test("a skin tone, a flag sequence, and a family that will not fit stay whole", () => {
  const skin = "👍🏻";
  const england = "🏴󠁧󠁢󠁥󠁮󠁧󠁿";
  const family = "👨‍👩‍👧";
  const skinLine = util.cutLine(`${"x".repeat(156)}${skin}${"y".repeat(20)}`, 160);
  const flagLine = util.cutLine(`${"x".repeat(146)}${england}${"y".repeat(30)}`, 160);
  const wideLine = util.cutLine(`${"x".repeat(153)}${family}${"y".repeat(20)}`, 160);
  assert.equal(skinLine.includes(skin), true, skinLine);
  assert.equal(flagLine.includes(england), true, flagLine);
  assert.equal(wideLine.includes(family), false, wideLine);
  assert.equal(wideLine.includes("\u200D"), false, wideLine);
  for (const line of [skinLine, flagLine, wideLine]) {
    assert.equal(loneSurrogate(line), false, line);
    assert.equal(line.endsWith("…"), true, line);
  }
});

test("without a segmenter a cut still keeps a surrogate pair together", () => {
  util.graphemeSegmenterCache = null;
  try {
    const sentence = `${"x".repeat(158)}🚀 ends later with CUTTOKEN.`;
    const line = util.cutLine(sentence, 160);
    assert.equal(line.includes("🚀"), true, line);
    assert.equal(loneSurrogate(line), false, line);
  } finally {
    delete util.graphemeSegmenterCache;
  }
});
