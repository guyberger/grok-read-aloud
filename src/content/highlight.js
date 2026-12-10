(function (ns) {
  "use strict";

  const WORD_KEY = "read-aloud-word";
  const SENTENCE_KEY = "read-aloud-sentence";

  const supportsHighlightApi =
    typeof CSS !== "undefined" &&
    CSS.highlights &&
    typeof globalThis.Highlight === "function" &&
    CSS.supports?.("selector(::highlight(x))");

  let overlayRoot = null;
  let toast = null;
  let toastTimer = 0;

  function ensureOverlayRoot() {
    if (overlayRoot?.isConnected) return overlayRoot;
    overlayRoot = document.createElement("div");
    overlayRoot.className = "read-aloud-overlay-root";
    document.body.appendChild(overlayRoot);
    return overlayRoot;
  }

  /**
   * A rect from a range inside a same-origin frame, shifted into this page's
   * viewport. A range in this document is already there.
   */
  function frameOffset(range) {
    const view = range?.startContainer?.ownerDocument?.defaultView;
    if (!view || view === window) return { x: 0, y: 0 };
    let frame = null;
    try {
      frame = view.frameElement;
    } catch {
      return null;
    }
    if (!frame) return null;
    const host = frame.getBoundingClientRect();
    return { x: host.left, y: host.top };
  }

  function paintOverlay(key, ranges) {
    const root = ensureOverlayRoot();
    for (const node of root.querySelectorAll(`[data-key="${key}"]`)) node.remove();
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    for (const range of ranges) {
      const offset = frameOffset(range);
      if (!offset) continue;
      for (const rect of range.getClientRects()) {
        if (rect.width < 0.5 || rect.height < 0.5) continue;
        const box = document.createElement("div");
        box.className = `read-aloud-overlay-rect ${key === WORD_KEY ? "is-word" : "is-sentence"}`;
        box.dataset.key = key;
        box.style.left = `${rect.left + offset.x + scrollX}px`;
        box.style.top = `${rect.top + offset.y + scrollY}px`;
        box.style.width = `${rect.width}px`;
        box.style.height = `${rect.height}px`;
        root.appendChild(box);
      }
    }
  }

  // Custom properties set on the document inherit into open shadow roots.
  // `::highlight` does not, so a shadow root that holds a range needs the
  // same two rules adopted into it or the spoken word never lights up.
  const SHADOW_HIGHLIGHT_CSS = `
    ::highlight(${SENTENCE_KEY}) { background-color: var(--read-aloud-sentence-bg, rgba(255, 211, 77, 0.22)); }
    ::highlight(${WORD_KEY}) { background-color: var(--read-aloud-word-bg, #ffd34d); color: var(--read-aloud-word-fg, #141414); }
    [data-read-aloud-jump] { cursor: pointer; }
  `;
  let shadowSheet = null;
  const shadowRegistries = new Set();
  const frameRegistries = new Set();

  function highlightRules() {
    if (shadowSheet) return shadowSheet;
    try {
      shadowSheet = new CSSStyleSheet();
      shadowSheet.replaceSync(SHADOW_HIGHLIGHT_CSS);
    } catch {
      shadowSheet = null;
    }
    return shadowSheet;
  }

  function ensureShadowStyle(root) {
    const sheet = highlightRules();
    if (sheet && root.adoptedStyleSheets && !root.adoptedStyleSheets.includes(sheet)) {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      return;
    }
    if (root.querySelector?.("style[data-read-aloud-highlight]")) return;
    const style = document.createElement("style");
    style.dataset.readAloudHighlight = "";
    style.textContent = SHADOW_HIGHLIGHT_CSS;
    root.append(style);
  }

  function rangesOf(range) {
    if (!range) return [];
    return (Array.isArray(range) ? range : [range]).filter(Boolean);
  }

  /**
   * Copy the highlight rules and the current colours into a same-origin frame.
   * The frame does not inherit this page's custom properties.
   */
  function ensureFrameStyle(view) {
    const doc = view.document;
    const root = doc.documentElement;
    if (!root) return;
    const host = getComputedStyle(document.documentElement);
    for (const name of ["--read-aloud-word-bg", "--read-aloud-word-fg", "--read-aloud-sentence-bg"]) {
      const value = host.getPropertyValue(name);
      if (value) root.style.setProperty(name, value.trim());
    }
    const sheet = highlightRules();
    try {
      if (sheet && doc.adoptedStyleSheets && !doc.adoptedStyleSheets.includes(sheet)) {
        doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
        return;
      }
    } catch {
      // A frame can refuse a sheet built in the parent. A style element is
      // the same rules.
    }
    if (doc.querySelector?.("style[data-read-aloud-highlight]")) return;
    const style = doc.createElement("style");
    style.dataset.readAloudHighlight = "";
    style.textContent = SHADOW_HIGHLIGHT_CSS;
    (doc.head || root).append(style);
  }

  function setRange(key, range) {
    const ranges = rangesOf(range);
    if (supportsHighlightApi) {
      CSS.highlights.delete(key);
      for (const registry of shadowRegistries) registry.delete(key);
      for (const registry of frameRegistries) {
        try {
          registry.delete(key);
        } catch {
          // The frame has gone.
        }
      }
      if (!ranges.length) return;
      // A range in a frame belongs to that frame's registry. Putting it in
      // this page's registry does not paint it, and can reject the whole set.
      const local = [];
      const byView = new Map();
      for (const item of ranges) {
        const view = item.startContainer?.ownerDocument?.defaultView;
        if (!view || view === window) {
          local.push(item);
          continue;
        }
        const group = byView.get(view) ?? [];
        group.push(item);
        byView.set(view, group);
      }
      if (local.length) CSS.highlights.set(key, new globalThis.Highlight(...local));
      const byRoot = new Map();
      for (const item of local) {
        const root = item.startContainer?.getRootNode?.();
        if (!(root instanceof ShadowRoot) || !root.highlights) continue;
        const group = byRoot.get(root) ?? [];
        group.push(item);
        byRoot.set(root, group);
      }
      for (const [root, group] of byRoot) {
        ensureShadowStyle(root);
        shadowRegistries.add(root.highlights);
        root.highlights.set(key, new globalThis.Highlight(...group));
      }
      for (const [view, group] of byView) {
        try {
          const HighlightCtor = view.Highlight;
          const registry = view.CSS?.highlights;
          if (!HighlightCtor || !registry) continue;
          ensureFrameStyle(view);
          frameRegistries.add(registry);
          registry.set(key, new HighlightCtor(...group));
        } catch {
          // The frame can be read and still refuse a highlight.
        }
      }
      return;
    }
    paintOverlay(key, ranges);
  }

  function configure({ highlightColor, sentenceTint }) {
    const root = document.documentElement;
    if (highlightColor) {
      root.style.setProperty("--read-aloud-word-bg", highlightColor);
      root.style.setProperty("--read-aloud-sentence-bg", tint(highlightColor, 0.22));
      root.style.setProperty("--read-aloud-word-fg", readableOn(highlightColor));
    }
    if (sentenceTint === false) root.style.setProperty("--read-aloud-sentence-bg", "transparent");
  }

  function parseHex(hex) {
    const value = String(hex).replace("#", "");
    const full = value.length === 3 ? value.replace(/./g, (c) => c + c) : value;
    const int = Number.parseInt(full, 16);
    if (!Number.isFinite(int) || full.length !== 6) return null;
    return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
  }

  function tint(hex, alpha) {
    const rgb = parseHex(hex);
    return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})` : "rgba(255, 211, 77, 0.22)";
  }

  function readableOn(hex) {
    const rgb = parseHex(hex);
    if (!rgb) return "#141414";
    const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    return luminance > 0.55 ? "#141414" : "#ffffff";
  }

  function dismissToast() {
    clearTimeout(toastTimer);
    toastTimer = 0;
    toast?.remove();
    toast = null;
  }

  function clear() {
    setRange(WORD_KEY, null);
    setRange(SENTENCE_KEY, null);
    overlayRoot?.remove();
    overlayRoot = null;
    // The error toast is part of the read on the page. Stop takes the read
    // off, and the explanation of a request that has been abandoned with it.
    dismissToast();
  }

  /**
   * The band a following read keeps the spoken word in: clear of the top
   * quarter of the viewport and of its bottom quarter or so, which is where
   * text sits while it is being read rather than where it has to be dragged
   * back from. It is also what says whether a listener who scrolled away has
   * come back to the read — see `follow.js`.
   */
  const BAND_TOP = 0.25;
  const BAND_BOTTOM = 0.72;

  /** The range's box, or null when it has none worth measuring. */
  function boxOf(range) {
    const rect = range?.getBoundingClientRect?.();
    if (!rect || (rect.width === 0 && rect.height === 0)) return null;
    const offset = frameOffset(range);
    if (!offset) return null;
    if (offset.x === 0 && offset.y === 0) return rect;
    return {
      top: rect.top + offset.y,
      bottom: rect.bottom + offset.y,
      left: rect.left + offset.x,
      right: rect.right + offset.x,
      width: rect.width,
      height: rect.height,
    };
  }

  function withinBand(rect) {
    return rect.top >= window.innerHeight * BAND_TOP && rect.bottom <= window.innerHeight * BAND_BOTTOM;
  }

  function elementOf(range) {
    const node = range?.startContainer;
    if (!node) return null;
    if (node.nodeType === Node.ELEMENT_NODE) return node;
    return node.parentElement ?? null;
  }

  function nextBox(element) {
    if (!element) return null;
    if (element.parentElement) return element.parentElement;
    const root = element.getRootNode?.();
    if (root?.host) return root.host;
    return null;
  }

  function scrollsOverflow(value) {
    return value === "auto" || value === "scroll" || value === "overlay";
  }

  /** Scrollports between `element` and the document, innermost first. */
  function scrollingPorts(element) {
    const ports = [];
    for (let current = nextBox(element); current; current = nextBox(current)) {
      const style = getComputedStyle(current);
      const y = scrollsOverflow(style.overflowY);
      const x = scrollsOverflow(style.overflowX);
      if (x || y) ports.push({ port: current, x, y });
    }
    return ports;
  }

  /**
   * Whether a nested scrolling box is clipping the word.
   *
   * The window's band is the wrong question for a word inside a short
   * scroller: the box can sit in the band while the word is scrolled out of
   * the box. That word is not where a following read keeps it.
   */
  function clippedByScrollport(range) {
    const element = elementOf(range);
    const rect = range?.getBoundingClientRect?.();
    if (!element || !rect || (rect.width === 0 && rect.height === 0)) return false;
    const slop = 1;
    for (const { port } of scrollingPorts(element)) {
      const box = port.getBoundingClientRect();
      if (
        rect.top < box.top - slop ||
        rect.bottom > box.bottom + slop ||
        rect.left < box.left - slop ||
        rect.right > box.right + slop
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Scroll each nested scrolling box until the spoken line is inside it.
   *
   * The window is scrolled afterwards, from the position this leaves the
   * word in. Setting `scrollTop` is immediate: a smooth scroll would still
   * be on its way when the next word asked, and the line would stay clipped.
   */
  function revealInScrollports(range) {
    const element = elementOf(range);
    if (!element) return;
    for (const { port, x, y } of scrollingPorts(element)) {
      const box = port.getBoundingClientRect();
      const target = element.getBoundingClientRect();
      if (y && target.height > 0) {
        if (target.top < box.top) port.scrollTop += target.top - box.top;
        else if (target.bottom > box.bottom) {
          if (target.height <= box.height + 1) port.scrollTop += target.bottom - box.bottom;
          else {
            const word = range.getBoundingClientRect();
            if (word.bottom > box.bottom) port.scrollTop += word.bottom - box.bottom;
            else if (word.top < box.top) port.scrollTop += word.top - box.top;
          }
        }
      }
      if (x && target.width > 0) {
        if (target.left < box.left) port.scrollLeft += target.left - box.left;
        else if (target.right > box.right) {
          if (target.width <= box.width + 1) port.scrollLeft += target.right - box.right;
          else {
            const word = range.getBoundingClientRect();
            if (word.right > box.right) port.scrollLeft += word.right - box.right;
            else if (word.left < box.left) port.scrollLeft += word.left - box.left;
          }
        }
      }
    }
  }

  /** Whether `range` is already where a following read would keep it. */
  /** The frame window a range is laid out in, or null when it is this page. */
  function frameView(range) {
    const view = range?.startContainer?.ownerDocument?.defaultView;
    if (!view || view === window) return null;
    return view;
  }

  /**
   * Scroll `view` until `rect` sits inside it.
   *
   * A frame's viewport is the scrollport for the document it shows. It is
   * not an element with `overflow: auto`, so the walk that finds those
   * boxes never sees it, and the spoken line stays below the frame.
   */
  function scrollViewport(view, rect, word) {
    const scrolling = view.document.scrollingElement || view.document.documentElement;
    if (!scrolling || !rect || (rect.width === 0 && rect.height === 0)) return;
    const height = view.innerHeight;
    const width = view.innerWidth;
    if (rect.height > 0) {
      if (rect.top < 0) scrolling.scrollTop += rect.top;
      else if (rect.bottom > height) {
        if (rect.height <= height + 1) scrolling.scrollTop += rect.bottom - height;
        else {
          const line = word || rect;
          if (line.bottom > height) scrolling.scrollTop += line.bottom - height;
          else if (line.top < 0) scrolling.scrollTop += line.top;
        }
      }
    }
    if (rect.width > 0) {
      if (rect.left < 0) scrolling.scrollLeft += rect.left;
      else if (rect.right > width) {
        if (rect.width <= width + 1) scrolling.scrollLeft += rect.right - width;
        else {
          const line = word || rect;
          if (line.right > width) scrolling.scrollLeft += line.right - width;
          else if (line.left < 0) scrolling.scrollLeft += line.left;
        }
      }
    }
  }

  /** Scroll each same-origin frame between the word and this page. */
  function revealInFrame(range) {
    const view = frameView(range);
    if (!view) return;
    const element = elementOf(range);
    const target = element?.getBoundingClientRect?.() || range.getBoundingClientRect?.();
    const word = range.getBoundingClientRect?.();
    scrollViewport(view, target, word);
    let current = view;
    for (let depth = 0; depth < 2 && current && current !== window; depth += 1) {
      let frame = null;
      try {
        frame = current.frameElement;
      } catch {
        break;
      }
      if (!frame) break;
      let parent = null;
      try {
        parent = current.parent;
      } catch {
        break;
      }
      if (!parent || parent === window) break;
      const box = frame.getBoundingClientRect();
      scrollViewport(parent, box, box);
      current = parent;
    }
  }

  /** Whether the frame window itself is clipping the word. */
  function clippedByFrame(range) {
    const view = frameView(range);
    if (!view) return false;
    const rect = range.getBoundingClientRect?.();
    if (!rect || (rect.width === 0 && rect.height === 0)) return false;
    const slop = 1;
    return (
      rect.top < -slop ||
      rect.bottom > view.innerHeight + slop ||
      rect.left < -slop ||
      rect.right > view.innerWidth + slop
    );
  }

  function inBand(range) {
    const rect = boxOf(range);
    return Boolean(rect) && withinBand(rect) && !clippedByScrollport(range) && !clippedByFrame(range);
  }

  /** Keep the spoken word inside a comfortable band, including in a nested scroller and a frame. */
  function scrollTo(range) {
    revealInScrollports(range);
    revealInFrame(range);
    const rect = boxOf(range);
    if (!rect || withinBand(rect)) return;
    window.scrollBy({
      top: rect.top - window.innerHeight * 0.38,
      behavior: "smooth",
    });
  }

  function notify(message, ms) {
    if (!toast?.isConnected) {
      toast = document.createElement("div");
      toast.className = "read-aloud-toast";
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    clearTimeout(toastTimer);
    const hold = Number.isFinite(ms) && ms > 0 ? ms : 5200;
    toastTimer = setTimeout(dismissToast, hold);
  }

  ns.highlight = {
    supportsHighlightApi,
    configure,
    setWord: (range) => setRange(WORD_KEY, range),
    setSentence: (range) => setRange(SENTENCE_KEY, range),
    repaint(wordRange, sentenceRange) {
      if (supportsHighlightApi) return;
      paintOverlay(SENTENCE_KEY, rangesOf(sentenceRange));
      paintOverlay(WORD_KEY, rangesOf(wordRange));
    },
    clear,
    inBand,
    scrollTo,
    armFrame(view) {
      if (!view || view === window) return;
      try {
        ensureFrameStyle(view);
      } catch {
        // The frame can be read and still refuse a style.
      }
    },
    notify,
  };
})(globalThis.__readAloud);
