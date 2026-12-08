/**
 * The selection shortcut: start, pause, resume, a new selection, or nothing.
 *
 * What belongs here is the decision. The reader applies it — a start goes
 * through the same selection read as the popup's button, and a press with
 * nothing selected never becomes the page.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { loadContentNamespace } from "./load-content.js";

const { decide, selectionDiffers, parse, matchesEvent, defaultShortcut } = loadContentNamespace([
  "util.js",
  "shortcut.js",
]).shortcut;

const base = { hasSelection: false, selectionChanged: false, editing: false };

test("a selection with nothing playing starts that selection", () => {
  assert.equal(decide({ ...base, status: "idle", hasSelection: true }), "start");
  assert.equal(decide({ ...base, status: "error", hasSelection: true }), "start");
  // The read has ended, so the same words selected again are a new read.
  assert.equal(
    decide({ ...base, status: "idle", hasSelection: true, selectionChanged: false }),
    "start",
  );
});

test("a press while it is speaking pauses, and the next one resumes", () => {
  assert.equal(decide({ ...base, status: "playing" }), "pause");
  assert.equal(decide({ ...base, status: "loading" }), "pause");
  assert.equal(decide({ ...base, status: "playing", hasSelection: true, selectionChanged: true }), "pause");
  assert.equal(decide({ ...base, status: "paused" }), "resume");
  assert.equal(decide({ ...base, status: "paused", hasSelection: true, selectionChanged: false }), "resume");
});

test("a new selection while paused is read instead of resuming", () => {
  assert.equal(
    decide({ ...base, status: "paused", hasSelection: true, selectionChanged: true }),
    "start",
  );
});

test("no selection and nothing playing does not read the page", () => {
  assert.equal(decide({ ...base, status: "idle" }), "hint");
  assert.equal(decide({ ...base, status: "error" }), "hint");
});

test("a text field keeps the key unless text is selected in it", () => {
  assert.equal(decide({ ...base, status: "playing", editing: true }), "ignore");
  assert.equal(decide({ ...base, status: "idle", editing: true }), "ignore");
  assert.equal(decide({ ...base, status: "paused", editing: true }), "ignore");
  assert.equal(
    decide({ ...base, status: "idle", editing: true, hasSelection: true }),
    "start",
  );
  assert.equal(
    decide({ ...base, status: "playing", editing: true, hasSelection: true }),
    "pause",
  );
});

test("a cleared highlight is not a new selection, and a different one is", () => {
  assert.equal(selectionDiffers("", "range|old", "selection"), false);
  assert.equal(selectionDiffers("range|old", "range|old", "selection"), false);
  assert.equal(selectionDiffers("range|new", "range|old", "selection"), true);
  assert.equal(selectionDiffers("range|new", "", "page"), true);
});

test("an unknown status is refused", () => {
  assert.throws(() => decide({ ...base, status: "asleep" }), /Unhandled playback status asleep/);
});

test("the suggested chord matches on the physical key, not the glyph it types", () => {
  const chord = parse(defaultShortcut());
  assert.equal(chord.code, "KeyS");
  assert.equal(chord.alt, true);
  assert.equal(chord.shift, true);
  assert.equal(chord.ctrl, false);
  assert.equal(chord.meta, false);
  assert.equal(
    matchesEvent({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code: "KeyS", key: "Í" }, chord),
    true,
  );
  assert.equal(
    matchesEvent({ altKey: true, shiftKey: false, ctrlKey: false, metaKey: false, code: "KeyS", key: "s" }, chord),
    false,
  );
});
