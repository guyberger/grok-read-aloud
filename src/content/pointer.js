(function (ns) {
  "use strict";

  /**
   * Decides which clicks belong to the reader.
   *
   * The page's own clicks must keep working, so this only ever observes: it
   * listens in the bubble phase, never calls `preventDefault` or
   * `stopPropagation`, and hands back nothing for a click any part of the page
   * might reasonably want. A page that handles a click itself and stops it
   * before it reaches the document never reaches this at all, which is the
   * right answer too.
   */

  const INTERACTIVE = [
    "a[href]",
    "button",
    "input",
    "select",
    "textarea",
    "label",
    "summary",
    "[role='button']",
    "[role='link']",
    "[role='checkbox']",
    "[role='radio']",
    "[role='switch']",
    "[role='menuitem']",
    "[role='menuitemcheckbox']",
    "[role='menuitemradio']",
    "[role='option']",
    "[role='slider']",
    "[role='spinbutton']",
    "[role='tab']",
    "[role='textbox']",
    "[role='combobox']",
  ].join(",");

  // A press that travels further than this was a drag, not a click.
  const DRAG_SLOP_PX = 5;

  const BLOCK_TAGS = new Set([
    "P",
    "DIV",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "UL",
    "OL",
    "LI",
    "BLOCKQUOTE",
    "TABLE",
    "SECTION",
    "ARTICLE",
    "MAIN",
  ]);

  /**
   * Whether this editable region is a field rather than the document.
   *
   * A click in a note, a caption or a single-line editor belongs to the page:
   * that is where a caret goes. An article the page has made editable as a
   * whole is the text being read, and the cursor over it already says a click
   * moves the read. The two are told apart by what is inside the editing
   * host: a field has no block of its own, a document does.
   */
  function isEditableField(element) {
    if (!element?.isContentEditable) return false;
    const host = element.closest("[contenteditable]:not([contenteditable='false'])");
    if (!host) return false;
    for (const child of host.children) {
      if (BLOCK_TAGS.has(child.tagName)) return false;
      const display = getComputedStyle(child).display;
      if (
        display === "block" ||
        display === "list-item" ||
        display === "flex" ||
        display === "grid" ||
        display === "table"
      ) {
        return false;
      }
    }
    return true;
  }

  let pressedAt = null;

  function elementOf(event) {
    // A listener on the document sees the host, not the element inside an
    // open shadow root. The composed path still has that element, which is
    // what a link or a field has to be tested against.
    const path = typeof event?.composedPath === "function" ? event.composedPath() : null;
    if (path) {
      for (const node of path) {
        if (node instanceof Element) return node;
      }
    }
    const target = event?.target ?? event;
    if (target instanceof Element) return target;
    return target?.parentElement ?? null;
  }

  /**
   * Whether `event` is a plain left click on ordinary text: no modifier, no
   * second click of a double, nothing interactive under it, no editing field
   * around it, no selection left behind and no drag before it. An article
   * the page has made editable is ordinary text — see `isEditableField`.
   */
  function isPlainTextClick(event) {
    if (event.button !== 0) return false;
    // A keyboard-activated click reports 0; the second of a double reports 2.
    if (event.detail !== 1) return false;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;
    if (event.defaultPrevented) return false;

    const element = elementOf(event);
    if (!element) return false;
    if (element.closest(INTERACTIVE)) return false;
    if (isEditableField(element)) return false;

    const selection = element.ownerDocument?.defaultView?.getSelection?.();
    if (selection && !selection.isCollapsed && selection.toString().trim()) return false;

    if (pressedAt) {
      const point = clientInTop(event);
      if (!point) return false;
      const dx = point.x - pressedAt.x;
      const dy = point.y - pressedAt.y;
      if (Math.hypot(dx, dy) > DRAG_SLOP_PX) return false;
    }

    return true;
  }

  /**
   * A point from `event`, in this page's viewport.
   *
   * A click inside a same-origin frame reports coordinates in that frame.
   * The reader's hit test is asked in this page's viewport and steps into
   * the frame itself, so a frame event is shifted by each frame border on
   * the way out. An event with no view — a test's synthetic click — is
   * already in this page.
   */
  function clientInTop(event) {
    const view = event?.view;
    if (!view || view === window) return { x: event.clientX, y: event.clientY };
    let x = event.clientX;
    let y = event.clientY;
    let current = view;
    for (let depth = 0; depth < 4 && current && current !== window; depth += 1) {
      let frame = null;
      try {
        frame = current.frameElement;
      } catch {
        return null;
      }
      if (!frame) return null;
      const host = frame.getBoundingClientRect();
      let insetX = 0;
      let insetY = 0;
      try {
        const style = frame.ownerDocument.defaultView.getComputedStyle(frame);
        insetX = Number.parseFloat(style.borderLeftWidth) || 0;
        insetY = Number.parseFloat(style.borderTopWidth) || 0;
      } catch {
        insetX = 0;
      }
      x += host.left + insetX;
      y += host.top + insetY;
      try {
        current = current.parent;
      } catch {
        return null;
      }
    }
    return { x, y };
  }

  function childView(frame) {
    try {
      const child = frame.contentWindow;
      if (!child?.document) return null;
      return child;
    } catch {
      return null;
    }
  }

  /**
   * Calls `handler(event)` for every plain text click on the document, until
   * the function it returns is called.
   *
   * Listening is tied to a read rather than to the page: with nothing being
   * read there is nothing for a click to move, so there is no reason for the
   * extension to be in the page's click path at all.
   *
   * `hover`, when given, is the cursor's half of the same promise:
   * `hover.test(x, y)` says whether a click at that viewport point would be
   * the reader's, and `hover.change(over)` hears each time the answer for the
   * point under the pointer flips. It is asked again when the pointer moves
   * and when the page scrolls under a pointer that is standing still, at most
   * once a frame, and told `false` when the watch ends.
   */
  function watch(handler, { hover = null } = {}) {
    // Capture, so a page that swallows its own pointer events still tells us
    // where the press began and a drag is not mistaken for a click.
    const onPointerDown = (event) => {
      const at = clientInTop(event);
      pressedAt = at ? { x: at.x, y: at.y } : null;
    };
    const onClick = (event) => {
      if (!isPlainTextClick(event)) return;
      const at = clientInTop(event);
      if (!at) return;
      // A frame's event is in that frame's coordinates. The handler hit-tests
      // this page, so it is handed the point in this page's viewport.
      if (event.view && event.view !== window) {
        handler({ clientX: at.x, clientY: at.y, target: event.target, button: event.button, detail: event.detail });
        return;
      }
      handler(event);
    };

    let point = null;
    let over = false;
    let frame = 0;
    const settle = () => {
      frame = 0;
      const now = Boolean(point) && Boolean(hover.test(point.x, point.y));
      // Staying off the text is not news. Staying on it can still be a move
      // from this page into a frame, which is a different cursor root.
      if (now === over && !now) return;
      over = now;
      hover.change(over, point);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(settle);
    };
    const onPointerMove = (event) => {
      // A finger has no cursor to change.
      if (event.pointerType === "touch") return;
      const at = clientInTop(event);
      if (!at) return;
      point = { x: at.x, y: at.y };
      schedule();
    };
    const onScroll = () => {
      if (point) schedule();
    };
    const onPointerOut = (event) => {
      // Leaving the window, rather than one element for another.
      if (event.relatedTarget) return;
      point = null;
      schedule();
    };

    const cleanups = [];
    const bound = new WeakSet();
    const bind = (view) => {
      if (!view || bound.has(view)) return;
      let doc = null;
      try {
        doc = view.document;
      } catch {
        return;
      }
      if (!doc) return;
      bound.add(view);
      view.addEventListener("pointerdown", onPointerDown, true);
      doc.addEventListener("click", onClick);
      const drop = [
        () => view.removeEventListener("pointerdown", onPointerDown, true),
        () => doc.removeEventListener("click", onClick),
      ];
      if (hover) {
        doc.addEventListener("pointermove", onPointerMove, { capture: true, passive: true });
        doc.addEventListener("pointerout", onPointerOut, { capture: true, passive: true });
        // Capture, so a scrolling box inside the page counts as well as the page.
        doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
        drop.push(() => doc.removeEventListener("pointermove", onPointerMove, true));
        drop.push(() => doc.removeEventListener("pointerout", onPointerOut, true));
        drop.push(() => doc.removeEventListener("scroll", onScroll, true));
      }
      cleanups.push(() => {
        for (const undo of drop) undo();
      });
      let frames = [];
      try {
        frames = doc.querySelectorAll("iframe, frame");
      } catch {
        frames = [];
      }
      for (const child of frames) {
        const next = childView(child);
        if (next) bind(next);
      }
    };
    bind(window);
    const onLoad = (event) => {
      const target = event.target;
      if (!target || (target.tagName !== "IFRAME" && target.tagName !== "FRAME")) return;
      const next = childView(target);
      if (next) bind(next);
    };
    document.addEventListener("load", onLoad, true);

    return () => {
      document.removeEventListener("load", onLoad, true);
      for (const undo of cleanups) undo();
      // The next read starts without a press behind it, so a first click must
      // not be measured against where a pointer went down during the last one.
      pressedAt = null;
      if (!hover) return;
      cancelAnimationFrame(frame);
      frame = 0;
      if (over) {
        over = false;
        hover.change(false, null);
      }
    };
  }

  ns.pointer = { isPlainTextClick, watch };
})(globalThis.__readAloud);
