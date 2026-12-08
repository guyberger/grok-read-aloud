(function (ns) {
  "use strict";

  if (ns.shortcut) return;

  /**
   * What the selection shortcut should do.
   *
   * A press while a read is going pauses it, and the next one carries on,
   * unless the listener has highlighted something else — that starts that
   * selection instead of resuming. With nothing playing, a selection is read
   * and the page is not: there is no "read everything" answer on this key.
   * A text field keeps the key while its caret is only a caret.
   *
   * @param {{
   *   status: string,
   *   hasSelection: boolean,
   *   selectionChanged: boolean,
   *   editing: boolean,
   * }} input
   * @returns {"start"|"pause"|"resume"|"hint"|"ignore"}
   */
  function decide({ status, hasSelection, selectionChanged, editing }) {
    // The field is being typed in. The key belongs to it, unless the text
    // selected there is what the listener wants read.
    if (editing && !hasSelection) return "ignore";
    switch (status) {
      case "playing":
      case "loading":
        return "pause";
      case "paused":
        return hasSelection && selectionChanged ? "start" : "resume";
      case "idle":
      case "error":
        return hasSelection ? "start" : "hint";
      default: {
        const unexpected = status;
        throw new Error(`Unhandled playback status ${unexpected}`);
      }
    }
  }

  /**
   * Whether `liveKey` is a different selection from the one this read speaks.
   *
   * No live selection is not a change: a selection read clears the highlight
   * so the spoken word can show, and the next press should carry on. Any
   * live selection during a page read is a new one.
   */
  function selectionDiffers(liveKey, readKey, scope) {
    if (!liveKey) return false;
    if (scope !== "selection") return true;
    return liveKey !== readKey;
  }

  /** The chord suggested on every platform. R and P are already taken. */
  function defaultShortcut() {
    return "Alt+Shift+S";
  }

  /**
   * `Alt+Shift+S` and the string `commands.getAll` reports, as modifiers plus
   * a `KeyboardEvent.code`. The character `event.key` would be is useless
   * here: with Option held, the same physical key types a different glyph.
   */
  function parse(shortcut) {
    const parsed = { alt: false, shift: false, ctrl: false, meta: false, code: "" };
    for (const part of String(shortcut || "").split("+")) {
      const token = part.trim().toLowerCase();
      if (!token) continue;
      if (token === "alt" || token === "option") parsed.alt = true;
      else if (token === "shift") parsed.shift = true;
      else if (token === "ctrl" || token === "control" || token === "macctrl") parsed.ctrl = true;
      else if (token === "command" || token === "cmd" || token === "meta" || token === "search") parsed.meta = true;
      else if (/^[a-z]$/i.test(part.trim())) parsed.code = `Key${part.trim().toUpperCase()}`;
      else if (/^[0-9]$/.test(part.trim())) parsed.code = `Digit${part.trim()}`;
      else parsed.code = part.trim();
    }
    return parsed.code ? parsed : null;
  }

  function matchesEvent(event, parsed) {
    if (!parsed?.code || !event) return false;
    if (Boolean(event.altKey) !== parsed.alt) return false;
    if (Boolean(event.shiftKey) !== parsed.shift) return false;
    if (Boolean(event.ctrlKey) !== parsed.ctrl) return false;
    if (Boolean(event.metaKey) !== parsed.meta) return false;
    return event.code === parsed.code;
  }

  let binding = parse(defaultShortcut());

  function onKey(event) {
    if (event.isComposing || !matchesEvent(event, binding)) return;
    const action = ns.reader?.shortcutAction?.();
    if (!action || action === "ignore") return;
    event.preventDefault();
    event.stopPropagation();
    // A held key repeats. The first press already did the thing.
    if (event.repeat) return;
    ns.reader.shortcut("key");
  }

  const bound = new WeakSet();

  function bindFrame(frame) {
    let child = null;
    try {
      child = frame.contentWindow;
    } catch {
      child = null;
    }
    if (child) bindWindow(child);
  }

  function bindWindow(view) {
    if (!view || bound.has(view)) return;
    let doc = null;
    try {
      doc = view.document;
    } catch {
      return;
    }
    if (!doc) return;
    bound.add(view);
    view.addEventListener("keydown", onKey, true);
    const frames = doc.querySelectorAll?.("iframe, frame") ?? [];
    for (const frame of frames) bindFrame(frame);
  }

  function install() {
    if (typeof document === "undefined" || !ns.ext?.runtime?.sendMessage) return;
    bindWindow(globalThis.window);
    document.addEventListener(
      "load",
      (event) => {
        const target = event.target;
        if (target && (target.tagName === "IFRAME" || target.tagName === "FRAME")) bindFrame(target);
      },
      true,
    );
    // The chord the browser actually assigned, including a rebinding. Until
    // this answers, the suggested key is what a press is matched against.
    ns.ext.runtime
      .sendMessage({ type: "getShortcut" })
      .then((response) => {
        if (!response?.ok) return;
        binding = response.shortcut ? parse(response.shortcut) : null;
      })
      .catch(() => {});
  }

  ns.shortcut = { decide, selectionDiffers, parse, matchesEvent, defaultShortcut };
  install();
})(globalThis.__readAloud);
