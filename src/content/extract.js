(function (ns) {
  "use strict";

  const SKIP_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEMPLATE",
    "IFRAME",
    "SVG",
    "CANVAS",
    "VIDEO",
    "AUDIO",
    "OBJECT",
    "EMBED",
    "SELECT",
    "TEXTAREA",
    "INPUT",
  ]);

  // A `<button>` is not in that set. Its label is spoken when it sits in a
  // sentence that has other words. A button that is the whole paragraph is a
  // control, and a button in a nav, a form, or a toolbar is furniture. A
  // field's value stays skipped.

  // Code is not skipped by tag name, because the same two tags cover two very
  // different things: see `isCodeBlock`.
  const CODE_TAGS = new Set(["PRE", "CODE"]);

  // Page furniture, dropped when reading a whole page without a trustworthy
  // content container. An explicit selection inside a sidebar is still
  // something the user asked to hear, so selections drop nothing.
  const PAGE_CHROME_TAGS = new Set(["NAV", "HEADER", "FOOTER", "ASIDE", "FORM", "DIALOG", "SEARCH"]);

  // Inside a container we already believe is the article, a <header> is the
  // article's own masthead and holds its title, so it is worth reading. A
  // sidebar or a footer in there is still a sidebar or a footer.
  const CONTENT_CHROME_TAGS = new Set(["NAV", "FOOTER", "ASIDE", "FORM", "DIALOG", "SEARCH"]);

  // The same furniture written as a landmark on a div. `<search>` is the
  // element for that landmark; `role=search` is the same thing on a div.
  // `toolbar` is not a landmark, but its buttons are furniture the way a
  // nav's are. The first token of `role` is the one the page gave it.
  const CHROME_ROLES = new Set([
    "banner",
    "navigation",
    "contentinfo",
    "complementary",
    "search",
    "form",
    "dialog",
    "alertdialog",
    "toolbar",
  ]);

  // The reading written above a word, and the parentheses a page shows when
  // ruby is not laid out. The word is the base. Speaking the reading too says
  // the word and then its pronunciation, and a reading on each character
  // interleaves the two so neither can be followed.
  const RUBY_ANNOTATION = new Set(["RT", "RP", "RTC"]);

  // Words the page has taken back. A deletion, a struck sentence, an old
  // price. The line is painted by the element that sets it, and it is not
  // inherited, so a child has to be asked through its ancestors. Those
  // ancestors are the flat tree: a slot's light text is painted inside the
  // slot, and a strike around that slot is not an ancestor of the host.
  const STRUCK_TAGS = new Set(["DEL", "S", "STRIKE"]);

  // Below this, a whole-page read is treated as a failed guess rather than a
  // short page, and the body is read instead.
  const MIN_PAGE_CHARS = 200;

  /** The landmark role on `element`, or "" when it has none. */
  function landmarkRole(element) {
    const raw = element.getAttribute("role");
    if (!raw) return "";
    return raw.trim().toLowerCase().split(/\s+/)[0] || "";
  }

  /**
   * Whether `element` is page furniture for this read.
   *
   * Tags and landmark roles name the same things. A `<header>` inside the
   * article is the exception the tag list already makes: it holds the title,
   * and a template that also called it a banner has not turned the title
   * into a site header. A banner that is not a header is the site header
   * either way. Selections pass no chrome set and drop nothing.
   */
  function marksChrome(element, tag, chromeTags) {
    if (!chromeTags) return false;
    if (chromeTags.has(tag)) return true;
    const role = landmarkRole(element);
    if (!role || !CHROME_ROLES.has(role)) return false;
    if (role === "banner" && tag === "HEADER" && chromeTags === CONTENT_CHROME_TAGS) return false;
    return true;
  }

  function isElementNode(node) {
    return node?.nodeType === Node.ELEMENT_NODE;
  }

  /**
   * Parent in the flat tree.
   *
   * A node assigned to a slot is rendered there. A node whose parent is a
   * shadow root is rendered inside the host. Otherwise the parent is the
   * element parent, which is all a light-DOM page has ever had.
   */
  function flatParent(node) {
    if (!node) return null;
    if (node.assignedSlot) return node.assignedSlot;
    const parent = node.parentNode;
    if (!parent) return null;
    if (parent.nodeType === Node.DOCUMENT_FRAGMENT_NODE && parent.host) return parent.host;
    return isElementNode(parent) ? parent : null;
  }

  /** Whether `node` sits inside `ancestor` once slots and shadow roots are flattened. */
  function flatContains(ancestor, node) {
    if (!ancestor || !node) return false;
    for (let current = node; current; current = flatParent(current)) {
      if (current === ancestor) return true;
    }
    return false;
  }

  /**
   * The element that paints `node`.
   *
   * A slotted node is painted in the slot, so the slot is the parent every
   * rendering question starts from: hidden, inert, faded, collapsed. The
   * light parent is the host, and asking the host misses the shadow ancestor
   * that actually wraps the slot. A light-DOM node has no slot, and this is
   * its element parent.
   */
  function renderedParent(node) {
    if (!node) return null;
    return flatParent(node) || node.parentElement || null;
  }

  // Whether a host's shadow root was already asked. Reset with the clip
  // cache: a component can attach its shadow between one read and the next.
  let shadowCache = new WeakMap();

  /**
   * The shadow root `element` renders, open or closed.
   *
   * An open root is `element.shadowRoot`. A closed one is not: the page that
   * called `attachShadow({ mode: "closed" })` is the only script that was
   * given the reference, and a content script does not share that realm.
   * Chrome exposes the closed root to an extension through
   * `chrome.dom.openOrClosedShadowRoot`, which needs no extra permission.
   * Where that API is absent — a page script, and Firefox — a closed root
   * stays closed.
   *
   * User-agent shadows (the controls inside an input or a video) are left
   * alone. Those hosts are already skipped, and reading their private tree
   * would speak the control labels.
   */
  function hostedShadow(element) {
    if (!isElementNode(element)) return null;
    const known = shadowCache.get(element);
    if (known !== undefined) return known;
    let root = element.shadowRoot || null;
    if (!root && !SKIP_TAGS.has(tagOf(element))) {
      const opener = globalThis.chrome?.dom?.openOrClosedShadowRoot;
      if (typeof opener === "function") {
        try {
          root = opener.call(globalThis.chrome.dom, element) || null;
        } catch {
          root = null;
        }
      }
      // A closed author shadow replaces its light children, so they have no
      // box. A user-agent shadow (a dialog's backdrop, a control) does not:
      // the light tree is what the page shows, and taking the shadow instead
      // would drop it. Keep the author root; leave the user-agent one.
      if (root && lightPaints(element)) root = null;
    }
    shadowCache.set(element, root);
    return root;
  }

  /** Whether any light child of `element` has a box of its own. */
  function lightPaints(element) {
    const kids = element.childNodes;
    if (!kids) return false;
    for (let i = 0; i < kids.length; i += 1) {
      const child = kids[i];
      if (child.nodeType === Node.TEXT_NODE) {
        if (textHasInk(child)) return true;
        continue;
      }
      if (!isElementNode(child)) continue;
      const box = child.getBoundingClientRect();
      if (box.width > COLLAPSED_PX && box.height > COLLAPSED_PX) return true;
    }
    return false;
  }

  /** Whether `shadow` assigns `node` to a slot it actually shows. */
  function shadowShows(shadow, node) {
    if (!shadow?.querySelectorAll) return false;
    for (const slot of shadow.querySelectorAll("slot")) {
      if (typeof slot.assignedNodes !== "function") continue;
      for (const assigned of slot.assignedNodes({ flatten: true })) {
        if (assigned === node) return true;
        if (isElementNode(assigned) && assigned.contains(node)) return true;
      }
    }
    return false;
  }

  /**
   * Rendered children, in the order they are painted.
   *
   * A shadow root replaces the host's light children. A slot contributes the
   * nodes it shows — its assigned nodes, or its fallback when nothing is
   * assigned. Light children of a shadow host are reached only through a
   * slot, so a node the shadow does not show is not visited. A closed root
   * is entered when `hostedShadow` can see it; otherwise its light children
   * are what the walk still has, and a later check drops the ones that
   * paint nothing.
   *
   * Source order is the paint order for ordinary blocks and for inline text.
   * Flex, grid, table sections, floats, and boxes moved by position or a
   * transform are not, so those siblings are reordered by where they are
   * drawn. Inline words stay in their slots. The slices stay in that order,
   * which is what the highlight and a click follow.
   */
  function composedKids(node) {
    if (!node) return [];
    const count = node.childNodes?.length ?? -1;
    const hit = paintOrderCache.get(node);
    if (hit && hit.count === count) return hit.kids;
    const kids = orderByPaint(node, rawComposedKids(node));
    paintOrderCache.set(node, { count, kids });
    return kids;
  }

  function rawComposedKids(node) {
    if (isElementNode(node) && node.tagName === "SLOT") {
      const assigned = node.assignedNodes({ flatten: true });
      if (assigned.length) return [...assigned];
      return expandSlots(node);
    }
    if (isElementNode(node)) {
      const shadow = hostedShadow(node);
      if (shadow) return composedKids(shadow);
    }
    return expandSlots(node);
  }

  // Displays whose items are placed somewhere other than source order:
  // flex and grid `order`, column-reverse, and the table's caption,
  // header, and footer, which the browser draws by role rather than by
  // where they were written.
  const REORDER_DISPLAYS = new Set(["flex", "inline-flex", "grid", "inline-grid", "table", "inline-table"]);

  // A long list is not where two blocks are painted out of source order,
  // and measuring every child of one is the cost this cap avoids.
  const MAX_REORDER = 80;
  const MAX_FLOW_PROBE = 24;

  // Reset with the other per-extract caches. A cached child list from the
  // previous read would keep a panel that has since opened in its old order.
  let paintOrderCache = new WeakMap();

  /** The element that actually lays `node`'s children out, and its style. */
  function layoutBox(node) {
    let current = node?.nodeType === Node.DOCUMENT_FRAGMENT_NODE && node.host ? node.host : node;
    for (let hop = 0; hop < 8 && isElementNode(current); hop += 1) {
      const style = getComputedStyle(current);
      if (style.display !== "contents") return { style };
      const parent = flatParent(current);
      if (!isElementNode(parent)) return { style };
      current = parent;
    }
    return null;
  }

  function columnCount(style) {
    const raw = style.columnCount;
    if (!raw || raw === "auto") return 1;
    const count = Number(raw);
    return Number.isFinite(count) && count > 1 ? count : 1;
  }

  /**
   * Whether a length is far enough from the static position to move a box.
   * `auto` and a zero offset leave the box where normal flow put it.
   */
  function edgeMoves(value) {
    if (!value || value === "auto") return false;
    const n = Number.parseFloat(value);
    return Number.isFinite(n) && Math.abs(n) > 0.5;
  }

  /**
   * Whether `style` paints the box somewhere other than its static position.
   *
   * A float is taken out of the line. Relative and sticky offsets, and a
   * transform or a translate, paint the border box somewhere else while the
   * element still occupies its old place in the flow. `getBoundingClientRect`
   * is that painted place.
   */
  function boxMoved(style) {
    const floated = style.getPropertyValue("float");
    if (floated && floated !== "none") return true;
    if (style.transform && style.transform !== "none") return true;
    if (style.translate && style.translate !== "none") return true;
    if (style.position !== "relative" && style.position !== "sticky") return false;
    return edgeMoves(style.top) || edgeMoves(style.right) || edgeMoves(style.bottom) || edgeMoves(style.left);
  }

  /**
   * Whether `style` is a block box rather than an inline one.
   *
   * A float or an absolute box is blockified, so its used display is `block`.
   * `inline-block` stays in the line and is not reordered with the blocks.
   */
  function isBlockBox(style) {
    const display = style.display;
    if (!display || display === "none" || display === "contents" || display === "inline") return false;
    return !display.startsWith("inline-");
  }

  /**
   * Whether any sibling is painted out of source order, and how to reorder.
   *
   * Only a short list is asked. Absolute and fixed boxes are a few siblings
   * in a positioned container, not every paragraph of a long article. Floats
   * and blocks shifted with a relative offset or a transform are the same
   * kind of list. `blocksOnly` keeps inline words in the slots they were
   * written in: a float beside a sentence must not swap the links in it.
   * An absolute or fixed sibling keeps the wider reorder it already had.
   */
  function shiftedFlow(kids) {
    let elements = 0;
    let absolute = false;
    let moved = false;
    for (let i = 0; i < kids.length; i += 1) {
      if (!isElementNode(kids[i])) continue;
      elements += 1;
      if (elements > MAX_FLOW_PROBE) return null;
      const style = getComputedStyle(kids[i]);
      const position = style.position;
      if (position === "absolute" || position === "fixed") absolute = true;
      else if (boxMoved(style)) moved = true;
    }
    if (elements < 2 || (!absolute && !moved)) return null;
    return { blocksOnly: moved && !absolute };
  }

  /** How far apart two boxes can sit and still be the same row or column. */
  function bandSlop(a, b) {
    const size = Math.min(a, b);
    if (!(size > 0)) return 4;
    return Math.max(4, Math.min(size * 0.5, 28));
  }

  /**
   * Which way the blocks and the lines of `style` run.
   *
   * Horizontal text stacks lines downward and reads across them following
   * `direction`. Vertical writing modes swap the axes: `vertical-rl` and
   * `sideways-rl` stack columns from the right, `vertical-lr` and
   * `sideways-lr` from the left. `direction` still decides the inline
   * direction inside a column.
   */
  function paintAxes(style) {
    const mode = String(style.writingMode || "");
    const vertical = mode.startsWith("vertical") || mode.startsWith("sideways");
    return {
      vertical,
      columnsFromRight: mode === "vertical-rl" || mode === "sideways-rl",
      inlineFromRight: style.direction === "rtl",
    };
  }

  /**
   * Reading order for two painted boxes.
   *
   * The block axis comes first — down the page, or across the columns — and
   * the inline axis breaks a tie inside one line or one column.
   */
  function comparePaint(a, b, axes) {
    if (!axes.vertical) {
      if (Math.abs(a.top - b.top) > bandSlop(a.height, b.height)) return a.top - b.top;
      const delta = a.left - b.left;
      return axes.inlineFromRight ? -delta : delta;
    }
    if (Math.abs(a.left - b.left) > bandSlop(a.width, b.width)) {
      const delta = a.left - b.left;
      return axes.columnsFromRight ? -delta : delta;
    }
    const delta = a.top - b.top;
    return axes.inlineFromRight ? -delta : delta;
  }

  /**
   * Reorder element siblings by where they are drawn.
   *
   * Text nodes stay in their slots, so inline words are not rearranged.
   * A float or a shifted block is reordered only among the block boxes, for
   * the same reason. A box with no area stays where it was written.
   * Multi-column layout is left in source order: that order is the column
   * flow, and sorting by the top of the viewport would read across the
   * columns instead.
   */
  function orderByPaint(node, kids) {
    if (!kids || kids.length < 2) return kids;
    const layout = layoutBox(node);
    if (!layout) return kids;
    const { style } = layout;
    if (columnCount(style) > 1) return kids;
    const flexLike = REORDER_DISPLAYS.has(style.display);
    const shift = flexLike ? null : shiftedFlow(kids);
    if (!flexLike && !shift) return kids;

    const slots = [];
    for (let i = 0; i < kids.length; i += 1) {
      if (!isElementNode(kids[i])) continue;
      if (shift?.blocksOnly && !isBlockBox(getComputedStyle(kids[i]))) continue;
      slots.push(i);
    }
    if (slots.length < 2 || slots.length > MAX_REORDER) return kids;

    const axes = paintAxes(style);
    const placed = [];
    for (const index of slots) {
      const rect = kids[index].getBoundingClientRect();
      if (rect.width < 1 && rect.height < 1) continue;
      placed.push({ index, rect });
    }
    if (placed.length < 2) return kids;

    const ordered = placed
      .slice()
      .sort((a, b) => comparePaint(a.rect, b.rect, axes) || a.index - b.index);
    let changed = false;
    for (let i = 1; i < ordered.length; i += 1) {
      if (ordered[i].index < ordered[i - 1].index) {
        changed = true;
        break;
      }
    }
    if (!changed) return kids;

    const next = kids.slice();
    const targets = placed.map((entry) => entry.index).sort((a, b) => a - b);
    for (let i = 0; i < targets.length; i += 1) next[targets[i]] = kids[ordered[i].index];
    return next;
  }

  function expandSlots(node) {
    const kids = [];
    const list = node.childNodes;
    if (!list) return kids;
    for (let i = 0; i < list.length; i += 1) {
      const child = list[i];
      if (isElementNode(child) && child.tagName === "SLOT") kids.push(...composedKids(child));
      else kids.push(child);
    }
    return kids;
  }

  /**
   * Visit `root`'s rendered descendants, parents before children.
   * Returning false from `visit` skips that node's subtree.
   */
  function walkComposed(root, visit) {
    const stack = [];
    const push = (kids) => {
      for (let i = kids.length - 1; i >= 0; i -= 1) stack.push(kids[i]);
    };
    push(composedKids(root));
    while (stack.length) {
      const node = stack.pop();
      if (visit(node) === false) continue;
      if (node.nodeType === Node.TEXT_NODE) continue;
      push(composedKids(node));
    }
  }

  function composedFirst(node) {
    const kids = composedKids(node);
    return kids.length ? kids[0] : null;
  }

  /** Whether `element` or a descendant hosts a shadow root the walk can enter. */
  function hasShadowTree(element) {
    if (!isElementNode(element)) return false;
    if (hostedShadow(element)) return true;
    for (const host of element.querySelectorAll("*")) {
      if (hostedShadow(host)) return true;
    }
    return false;
  }

  // A box this small, on an axis it clips, shows nothing. The same threshold
  // as a screen-reader-only box: a hairline can be a rule, and a line clamp
  // is many times this.
  const COLLAPSED_PX = 1;

  // Whether a box clips to nothing. Reset on every extract: opening a panel
  // changes the answer, and a cached rect would keep the panel shut.
  let clipCache = new WeakMap();
  // The border box a clip or a mask is resolved against while a generated
  // label is being read. The pseudo has no element, and the host's box is a
  // different rectangle: a 40px inset closes an 18px label and still leaves
  // the tall host. Null asks the element itself. Cleared before the walk
  // returns, including when the label cannot be measured.
  let paintBoxOverride = null;
  // Off-page answers. Reset with the clip cache: scrolling and opening a
  // panel move the boxes, and a cached rect would keep a line unread.
  let parkedCache = new WeakMap();

  // DETAILS and SUMMARY are blocks so a folded question does not run on into
  // the next one, and an open answer does not run on from its summary.
  const BLOCK_TAGS = new Set([
    "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "BR", "DD", "DETAILS", "DIV", "DL",
    "DT", "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3",
    "H4", "H5", "H6", "HEADER", "HR", "LI", "MAIN", "NAV", "OL", "P", "PRE",
    "SECTION", "SUMMARY", "TABLE", "TD", "TH", "TR", "UL",
  ]);

  // Used displays that start a new block even when the tag is an inline one.
  // `inline-block` stays in the line. A float is blockified too, but it is
  // decided separately: the words it sits beside are still one sentence.
  const BLOCK_DISPLAYS = new Set([
    "block",
    "flow-root",
    "flex",
    "grid",
    "list-item",
    "table",
    "table-caption",
    "table-cell",
    "table-row",
    "table-row-group",
    "table-header-group",
    "table-footer-group",
  ]);

  /**
   * Whether `style` is taken out of the line.
   *
   * A float, and an absolute or fixed box, is blockified: the used display
   * is `block`. The box is still not a paragraph. It is painted beside the
   * line it was written into, or off that line, and the words stay one
   * sentence. An element and a generated label ask the same question.
   */
  function outOfFlow(style) {
    if (style.position === "absolute" || style.position === "fixed") return true;
    const floated = style.getPropertyValue("float");
    return Boolean(floated && floated !== "none");
  }

  /** Whether `style` is an in-flow block, the only generated box that splits a line. */
  function inFlowBlock(style) {
    return !outOfFlow(style) && BLOCK_DISPLAYS.has(style.display);
  }

  /** Whether `display` is an atomic inline, the box that keeps a gap in the line. */
  function atomicInlineDisplay(display) {
    return (
      display === "inline-block" ||
      display === "inline-flex" ||
      display === "inline-grid" ||
      display === "inline-table"
    );
  }

  const MAIN_SELECTORS = [
    "article",
    "[role='main']",
    "main",
    "[itemprop='articleBody']",
    ".post-content",
    ".article-content",
    ".entry-content",
    "#content",
  ];

  /**
   * Whether the element renders, ignoring its ancestors.
   *
   * `Element.checkVisibility` is deliberately not used. It reports any element
   * without a layout box as invisible, which includes `display: contents`
   * wrappers — whose children render perfectly well, and which component
   * frameworks emit freely. Treating one as hidden silently drops everything
   * underneath it. A closed disclosure is decided separately, in
   * `disclosureHides`, because the folded answer still has a box. A box
   * collapsed to nothing is decided in `collapsedHides`, because a fixed bar
   * drawn out of that box is still on the page.
   */
  function selfRendered(element, ignoreInLine = false) {
    // `hidden` is `display: none` in the user-agent sheet. An author rule
    // that wins (`display: block !important`) puts the element on the page,
    // so the attribute is not asked on its own. `aria-hidden` is different:
    // it hides a copy from assistive technology while the copy on screen
    // stays, and the formula path is what keeps that copy.
    if (element.getAttribute("aria-hidden") === "true") return false;
    if (disclosureHides(element)) return false;
    if (collapsedHides(element, ignoreInLine)) return false;
    const style = getComputedStyle(element);
    if (style.display === "none") return false;
    // `visibility` is inherited, and a child that sets `visible` is painted
    // inside a hidden parent. The computed value on the element itself is
    // the whole answer, so ancestors are not asked. See `visibilityHides`.
    // `content-visibility: auto` only skips painting what is offscreen; that
    // text is still part of the page. Only `hidden` takes it out.
    if (style.contentVisibility === "hidden") return false;
    // Still in the tree, and none of the checks above notice it, but not on
    // the page. See `takenOutOfSight`.
    if (takenOutOfSight(element, style, ignoreInLine)) return false;
    // A screen-reader clip is a pixel. `paints` would call that nothing, and
    // the run is still sitting in the line.
    if (ignoreInLine && screenReaderClip(style)) return true;
    // A box the layout has flattened to nothing on both axes — scaled away,
    // or a light child a shadow root never slotted — paints no ink. One axis
    // remaining is a line break or a rule, or text spilling out of a zero
    // height, and that stays. A transform, or the `scale` property, that
    // crushes the glyphs to a line is the exception: the border box still
    // has the other axis, and the glyphs do not. See `transformFlattens`.
    // `rotate: x 90deg` is the same kind of flatten, and it leaves
    // `transform` as `none`. See `rotateFlattens`.
    return paints(element, style);
  }

  /**
   * Whether the `scale` property crushes the painted area to nothing.
   *
   * `scale: 0 1` does not show up in `transform` — that stays `none` — and
   * it leaves the block axis of the border box, which is also what a line
   * break looks like. A zero factor on either axis of the plane leaves no
   * glyphs. A flip (`scale: -1 1`) keeps its area.
   */
  function scaleFlattens(scale) {
    if (!scale || scale === "none") return false;
    const parts = scale.trim().split(/\s+/).map(Number);
    if (!parts.length || parts.some((part) => !Number.isFinite(part))) return false;
    const x = parts[0];
    const y = parts.length > 1 ? parts[1] : parts[0];
    return Math.abs(x) < 1e-3 || Math.abs(y) < 1e-3;
  }

  /**
   * Whether `transform` crushes the painted area to nothing.
   *
   * `scaleX(0)` and `scaleY(0)` leave one axis of the border box, which is
   * also what a line break looks like, so the box size cannot tell them
   * apart. The determinant can: a rotation keeps its area, and a zero scale
   * does not. `matrix(a, b, c, d, …)` has determinant `a·d − b·c`.
   */
  function transformFlattens(transform) {
    if (!transform || transform === "none") return false;
    const flat = /^matrix\(\s*([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)/.exec(transform);
    if (flat) {
      const a = Number(flat[1]);
      const b = Number(flat[2]);
      const c = Number(flat[3]);
      const d = Number(flat[4]);
      return Math.abs(a * d - b * c) < 1e-3;
    }
    const flat3 = /^matrix3d\(\s*([-\d.eE+]+(?:[,\s]+[-\d.eE+]+){15})\s*\)/.exec(transform);
    if (!flat3) return false;
    const n = flat3[1].split(/[,\s]+/).map(Number);
    return Math.abs(n[0] * n[5] - n[1] * n[4]) < 1e-3;
  }

  /** Degrees of a CSS angle, or null when `token` is not one. */
  function angleDegrees(token) {
    const match = /^(-?(?:\d+\.?\d*|\.\d+))(deg|rad|grad|turn)?$/i.exec(token || "");
    if (!match) return null;
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return null;
    const unit = (match[2] || "deg").toLowerCase();
    if (unit === "deg") return value;
    if (unit === "rad") return (value * 180) / Math.PI;
    if (unit === "grad") return value * 0.9;
    return value * 360;
  }

  /**
   * Whether the `rotate` property turns the glyphs edge-on.
   *
   * `rotate: x 90deg` does not show up in `transform` — that stays `none` —
   * and it leaves the inline axis of the border box, which is also what a
   * line of text looks like. The glyphs are a line of height zero. A turn
   * in the plane (`90deg`, `z 90deg`) keeps its area, and so does a flip
   * (`x 180deg`).
   */
  function rotateFlattens(rotate) {
    if (!rotate || rotate === "none") return false;
    const parts = rotate.trim().split(/\s+/);
    if (parts.length === 1) return false;
    let x = 0;
    let y = 0;
    let z = 0;
    let angle = null;
    if (parts.length === 2 && /^[xyz]$/i.test(parts[0])) {
      const axis = parts[0].toLowerCase();
      if (axis === "z") return false;
      if (axis === "x") x = 1;
      else y = 1;
      angle = parts[1];
    } else if (parts.length === 4) {
      x = Number(parts[0]);
      y = Number(parts[1]);
      z = Number(parts[2]);
      angle = parts[3];
      if (![x, y, z].every((part) => Number.isFinite(part))) return false;
    } else {
      return false;
    }
    const deg = angleDegrees(angle);
    if (deg === null) return false;
    const rad = (deg * Math.PI) / 180;
    const s = Math.sin(rad);
    const c = Math.cos(rad);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const rxx = c + nx * nx * (1 - c);
    const rxy = nx * ny * (1 - c) - nz * s;
    const ryx = ny * nx * (1 - c) + nz * s;
    const ryy = c + ny * ny * (1 - c);
    return Math.abs(rxx * ryy - rxy * ryx) < 1e-3;
  }

  /**
   * Whether a transform on `style` is actually painted.
   *
   * A non-replaced inline is not a transformable box. Chrome still computes
   * the matrix, so `scaleY(0)` looks flat while the glyphs stay on the line.
   * An atomic inline, a block, and a replaced element are transformable.
   */
  function transformApplies(style, element) {
    const display = style.display || "";
    if (!display || display === "none" || display === "contents") return false;
    if (atomicInlineDisplay(display) || BLOCK_DISPLAYS.has(display)) return true;
    const tag = element && element.tagName;
    return tag === "IMG" || tag === "VIDEO" || tag === "CANVAS" || tag === "SVG" || tag === "IFRAME" || tag === "OBJECT" || tag === "EMBED" || tag === "AUDIO" || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  /**
   * Whether `element` puts ink on the page.
   *
   * `display: contents` has no box and is not hidden: its children are the
   * ink. A border box that still has one axis — a line break, a rule, text
   * spilling out of a zero height — is ink. Both axes gone is nothing,
   * unless the glyphs themselves are drawn outside that empty box. A
   * transform, `scale`, or `rotate` that flattens the glyphs is nothing
   * even when one axis of the border box remains. That only counts when the
   * box is transformable. See `transformApplies`.
   */
  function paints(element, style) {
    if (style.display === "contents") return true;
    if (
      transformApplies(style, element) &&
      (transformFlattens(style.transform) || scaleFlattens(style.scale) || rotateFlattens(style.rotate))
    ) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width > COLLAPSED_PX || rect.height > COLLAPSED_PX) return true;
    const range = document.createRange();
    try {
      range.selectNodeContents(element);
    } catch {
      return false;
    }
    for (const box of range.getClientRects()) {
      if (box.width > COLLAPSED_PX && box.height > COLLAPSED_PX) return true;
    }
    return false;
  }

  /** Whether `node`'s glyphs occupy a box. Whitespace the layout kept does. */
  function textHasInk(node) {
    const doc = node?.ownerDocument;
    if (!doc || typeof doc.createRange !== "function") return false;
    const range = doc.createRange();
    try {
      range.selectNodeContents(node);
    } catch {
      return false;
    }
    for (const box of range.getClientRects()) {
      if (box.width > COLLAPSED_PX && box.height > COLLAPSED_PX) return true;
    }
    return false;
  }

  /**
   * Whether `element` still occupies its place in the line.
   *
   * Opacity zero, visibility hidden, and a filter of opacity(0) leave the
   * box where the layout put it. Display none, a collapsed box, a folded
   * disclosure, a mask, and a box parked off the page do not. The cache is
   * not the one `visible` uses: the two answers are not the same value.
   */
  function stillInLine(element, cache) {
    return isElementNode(element) && visible(element, cache, true);
  }

  /**
   * Whether a screen-reader clip hides `element`.
   *
   * The one-pixel box stays in the line as a hole between words. A break
   * inside it does not split the page: the clip has already thrown the line
   * away.
   */
  function insideReaderClip(element) {
    for (let current = element; isElementNode(current); current = flatParent(current)) {
      if (screenReaderClip(getComputedStyle(current))) return true;
    }
    return false;
  }

  /**
   * Whether `element` is a break the page is still drawing.
   *
   * A `<br>` the reader has faded, hidden, or filtered out still takes its
   * line, and the words on either side are two sentences. One the layout
   * dropped — display none, a collapsed box, a folded disclosure — does not.
   * An out-of-flow break is not between the words. A break inside a
   * screen-reader clip is not a line on the page.
   */
  function breakSplitsLine(element, cache) {
    if (!isElementNode(element) || tagOf(element) !== "BR") return false;
    const style = getComputedStyle(element);
    if (style.position === "absolute" || style.position === "fixed") return false;
    const floated = style.getPropertyValue("float");
    if (floated && floated !== "none") return false;
    if (insideReaderClip(element)) return false;
    return stillInLine(element, cache);
  }

  /**
   * Whether `node` is light text a shadow host does not paint.
   *
   * The rendered tree already skips it when the shadow can be entered. This
   * is the other case: a closed root the walk could not open, so the light
   * child is still in the tree and its box is empty, while the host has the
   * size of the shadow that replaced it. A slotted node is the shadow's
   * text and stays. A normal paragraph has ink of its own and stays.
   */
  function unpaintedLightText(node) {
    if (node.nodeType !== Node.TEXT_NODE) return false;
    const parent = node.parentElement;
    if (!parent || node.parentNode !== parent) return false;
    if (node.assignedSlot || parent.assignedSlot) return false;
    const shadow = hostedShadow(parent);
    if (shadow) return !shadowShows(shadow, node);
    const box = parent.getBoundingClientRect();
    if (box.width <= COLLAPSED_PX || box.height <= COLLAPSED_PX) return false;
    for (const child of parent.children) {
      const childBox = child.getBoundingClientRect();
      if (childBox.width > COLLAPSED_PX && childBox.height > COLLAPSED_PX) return false;
    }
    return !textHasInk(node);
  }

  /**
   * Whether the element is in the tree but not on the page.
   *
   * `display`, `visibility` and the `hidden` attribute are the easy cases, and
   * they are not how a page hides a label while leaving it for assistive
   * technology. Those recipes set none of them:
   *
   * - a one-pixel box, absolutely positioned, with the overflow clipped,
   *   often with `clip: rect(0, 0, 0, 0)` as well
   * - `clip-path: inset(50%)`, `circle(0)`, `ellipse(0px 0px)`, or a polygon
   *   with no area
   * - a box parked entirely off the scrollable page (`left: -9999px`, a
   *   relative offset, or a transform). A paragraph merely scrolled out of
   *   the window is still the page
   * - `opacity: 0`, or `filter: opacity(0)`. A blur or a fade that still
   *   leaves ink is not this
   * - a mask that paints nothing: transparent stops, a layer that misses the
   *   box, a black luminance mask, or layers that cancel each other
   *
   * Reading them speaks "skip to content" and the other labels a page hides
   * from everyone looking at it. A `clip` only counts on a positioned
   * element, because that is the only time the property does anything.
   * `content-visibility: auto` and a line clamp are the opposite — text that
   * is still the page, just not all painted at once — and neither matches
   * anything here. A filter, a mask, or a clip on an ancestor hides the
   * descendants with it, because this is asked on the way up.
   */
  function takenOutOfSight(element, style, ignoreInLine = false) {
    // Opacity and a filter of opacity(0) leave the box in the line. A caller
    // that is only asking whether the run was taken out of the line ignores
    // them, and still honours a mask, a clip-path, or a box parked off the
    // page — those are not the line.
    if (Number.parseFloat(style.opacity) === 0 && !ignoreInLine) return true;
    if (filterHides(style.filter) && !ignoreInLine) return true;
    if (maskHides(style, element)) return true;
    if (clipPathHides(style.clipPath, element)) return true;
    // Where the border box actually landed, whatever moved it: absolute,
    // fixed, a relative offset, or a transform. A paragraph in normal flow
    // sits inside the document and is not parked.
    if (parkedOutside(element, style)) return true;
    if (style.position !== "absolute" && style.position !== "fixed") return false;
    if (ignoreInLine && screenReaderClip(style)) return false;
    if (clipHides(style.clip)) return true;
    if (!overflowClips(style)) return false;
    const width = cssPx(style.width);
    const height = cssPx(style.height);
    // Both axes, so a hairline rule is not mistaken for a hidden paragraph.
    // The screen-reader-only box is one pixel by one pixel.
    return width !== null && height !== null && width <= 1 && height <= 1;
  }

  /**
   * The one-pixel clipped box a page keeps for assistive technology.
   *
   * It is positioned, a pixel on both axes, and either clipped with `clip`
   * or cut off with overflow. The words stay in the line between their
   * neighbours. A one-pixel box whose overflow is visible is the opposite:
   * the glyphs spill out, and this is not that box.
   */
  function screenReaderClip(style) {
    if (style.position !== "absolute" && style.position !== "fixed") return false;
    const width = cssPx(style.width);
    const height = cssPx(style.height);
    if (width === null || height === null || width > 1 || height > 1) return false;
    return clipHides(style.clip) || overflowClips(style);
  }

  /**
   * Whether this node is the folded part of a disclosure.
   *
   * A closed `<details>` keeps its answer in the tree as an ordinary block.
   * `display`, `visibility` and the box size all still say it is there — the
   * summary is a normal line, and the answer is a normal paragraph the
   * browser has simply not rendered. Reading it speaks a paragraph the page
   * is still holding back, and pays for the characters.
   *
   * The first `<summary>` child is the part on the page. A second summary is
   * not: the browser shows one label. Text parented by the `<details>` itself
   * is the answer, not the label, which is why a text node has to be asked
   * and not only its parent — the disclosure element is on the page, because
   * it draws the summary. Opening it renders the rest. A disclosure inside
   * one that is still closed is folded with it, summary included.
   */
  function disclosureHides(node) {
    const element = isElementNode(node) ? node : flatParent(node);
    if (!element) return false;
    for (
      let details = element.tagName === "DETAILS" ? element : flatParent(element);
      details;
      details = flatParent(details)
    ) {
      if (!isElementNode(details) || details.tagName !== "DETAILS" || details.open) continue;
      const summary = disclosureSummary(details);
      // `contains` stops at a shadow boundary, so a summary drawn in a shadow
      // root is asked in the flat tree instead.
      if (summary && flatContains(summary, node)) continue;
      // The disclosure element itself stays. Hiding it would hide its summary,
      // which is the one line actually on the page.
      if (node !== details) return true;
    }
    return false;
  }

  /** The summary the browser shows: the first rendered `<summary>` child, or none. */
  function disclosureSummary(details) {
    for (const child of composedKids(details)) {
      if (isElementNode(child) && child.tagName === "SUMMARY") return child;
    }
    return null;
  }

  function cssPx(value) {
    if (!value || !value.endsWith("px")) return null;
    const n = Number.parseFloat(value);
    return Number.isFinite(n) ? n : null;
  }

  /** A number or a percentage, as an alpha from 0 to 1. */
  function alphaOf(token) {
    if (token == null) return null;
    const raw = String(token).trim();
    const n = Number.parseFloat(raw);
    if (!Number.isFinite(n)) return null;
    return raw.endsWith("%") ? n / 100 : n;
  }

  /**
   * Alpha of a computed color, or null when the string is not a color this
   * can read. `rgb()` with no alpha is opaque. `transparent` is none.
   *
   * Modern colors write the alpha after a slash: `oklch(0 0 0 / 0)`,
   * `color(srgb 0 0 0 / 0)`, `rgb(0 0 0 / 0)`. The missing component `none`
   * is the same as zero: `oklch(0.2 0 0 / none)` paints nothing. A legacy
   * `rgba()` writes the alpha as a fourth comma-separated component. A
   * color this cannot parse is left as null, and the caller treats that as
   * ink rather than guessing it away. An omitted alpha stays opaque.
   */
  function colorAlpha(color) {
    if (!color) return null;
    const value = String(color).trim().toLowerCase();
    if (value === "transparent") return 0;
    if (value === "currentcolor") return null;
    const slash = /\/\s*([+-]?[\d.]+%?|none)\s*\)\s*$/.exec(value);
    if (slash && /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/.test(value)) {
      if (slash[1] === "none") return 0;
      return alphaOf(slash[1]);
    }
    const legacy = /^rgba?\(\s*[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(value);
    if (legacy) return legacy[1] === undefined ? 1 : alphaOf(legacy[1]);
    if (/^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/.test(value)) return 1;
    if (value.startsWith("#")) {
      const hex = value.slice(1);
      if (hex.length === 8) return Number.parseInt(hex.slice(6), 16) / 255;
      if (hex.length === 4) return Number.parseInt(hex[3] + hex[3], 16) / 255;
      if (hex.length === 3 || hex.length === 6) return 1;
      return null;
    }
    if (/^[a-z]+$/.test(value)) return 1;
    return null;
  }

  /**
   * Whether a filter fades the element all the way out.
   *
   * `opacity(0)` composites the element and everything inside it to nothing.
   * A blur, a recolor, or a partial fade still leaves ink, so only a zero
   * opacity does this. The function does not inherit: a parent is asked
   * when the walk reaches it.
   */
  function filterHides(filter) {
    if (!filter || filter === "none") return false;
    for (const match of filter.matchAll(/opacity\(\s*([+-]?[\d.]+)(%?)\s*\)/gi)) {
      const n = Number.parseFloat(match[1]);
      if (!Number.isFinite(n)) continue;
      const alpha = match[2] ? n / 100 : n;
      if (alpha <= 0.001) return true;
    }
    return false;
  }

  /** The mask image that applies, preferring the prefixed computed value. */
  function maskImageOf(style) {
    const prefixed = style.webkitMaskImage;
    if (prefixed && prefixed !== "none") return prefixed;
    const image = style.maskImage;
    if (image && image !== "none") return image;
    return "";
  }

  /**
   * Whether a mask leaves no ink.
   *
   * Each layer is the rectangle it paints. A gradient paints nothing when
   * every stop is transparent, when `mask-mode` is luminance and every stop
   * is black, or when that rectangle misses the box: a size of zero, or one
   * no-repeat copy parked off the glyphs. The bottom layer is the mask.
   * Each layer above is combined with that result by its own operator.
   * `add` keeps either rectangle. `subtract` and `source-out` keep the part
   * of the upper layer outside the result, and `destination-out` keeps the
   * part of the result outside the upper layer, so two full layers leave
   * nothing and a full layer minus nothing stays. `intersect` keeps only
   * the overlap, so two windows that do not meet leave nothing and two full
   * layers stay. `exclude` and `xor` are the same cancel: the overlap goes
   * and the rest stays, so two identical layers leave nothing and two
   * separated windows both stay. `clear` keeps nothing. `destination-atop`
   * keeps the upper layer's coverage, so a small window over a full layer
   * is only that window. The layer is placed on `mask-origin` and cut by
   * `mask-clip`, so a window on the content box can meet the glyphs while
   * the same window on the border box stays in the padding. A gradient that
   * is opaque only along part of its line is that part. The part is the ink
   * itself, not the box around it: a gap between two bands, a disk whose
   * square enters the line, a ring judged by its outer radius, a wedge, an
   * angled band, and an ellipse all paint nothing when that ink misses the
   * glyphs, and one that still reaches the glyphs stays. An explicit radius,
   * a corner keyword, a repeating gradient, and a color space are that same
   * ink: the radius is the circle or the ellipse, the corner is the angle of
   * the box, the repeat is the stops tiled by the distance from the first to
   * the last, and the color space does not move the stops.
   * An image mask is left alone. A mask does not inherit; a parent is asked
   * on the way up.
   */
  function maskHides(style, element) {
    const image = maskImageOf(style);
    if (!image || image === "none") return false;
    if (/url\(|element\(/i.test(image)) return false;
    const images = splitCssList(image);
    if (!images.length || images.some((part) => !/gradient\(/i.test(part))) return false;
    const count = images.length;
    const sizes = repeatCssList(splitCssList(maskValue(style, "webkitMaskSize", "maskSize")), count);
    const repeats = repeatCssList(splitCssList(maskValue(style, "webkitMaskRepeat", "maskRepeat") || "repeat"), count);
    const positions = repeatCssList(splitCssList(maskValue(style, "webkitMaskPosition", "maskPosition")), count);
    const modes = repeatCssList(splitCssList(maskValue(style, "webkitMaskMode", "maskMode") || "match-source"), count);
    const ops = repeatCssList(splitCssList(maskValue(style, "webkitMaskComposite", "maskComposite") || "add"), count);
    const origins = repeatCssList(splitCssList(maskValue(style, "webkitMaskOrigin", "maskOrigin") || "border-box"), count);
    const clips = repeatCssList(splitCssList(maskValue(style, "webkitMaskClip", "maskClip") || "border-box"), count);
    const regions = [];
    for (let i = 0; i < count; i += 1) {
      const region = maskLayerRegion(images[i], modes[i], sizes[i], repeats[i], positions[i], element, origins[i], clips[i]);
      if (!region) return false;
      regions.push(region);
    }
    return maskStackHides(regions, ops, element);
  }

  /** A comma-separated CSS list, keeping commas that sit inside a function. */
  function splitCssList(value) {
    const text = String(value || "").trim();
    if (!text) return [];
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (ch === "(") depth += 1;
      else if (ch === ")" && depth) depth -= 1;
      else if (ch === "," && depth === 0) {
        parts.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    const last = text.slice(start).trim();
    if (last) parts.push(last);
    return parts;
  }

  /** Repeat a mask longhand until it has one value per layer. */
  function repeatCssList(list, count) {
    if (!count) return [];
    if (!list.length) return Array.from({ length: count }, () => "");
    return Array.from({ length: count }, (_, index) => list[index % list.length]);
  }

  /**
   * The rectangle one gradient layer paints, or null when it cannot be read.
   *
   * `empty` paints nothing. `full` covers the border box. `rect` is one
   * no-repeat tile that meets the box. A size of zero is empty even when
   * the stops are opaque. A black luminance stop is transparent ink. A
   * gradient that is opaque only for part of its line paints that part, so
   * a band or a disk in the padding misses the glyphs. A layer this cannot
   * place is left unread, and the mask stays.
   */
  function maskLayerRegion(image, mode, size, repeat, position, element, origin, clip) {
    if (!image || image === "none") return { kind: "empty" };
    const ink = maskInk(image, mode);
    if (ink === null) return null;
    if (ink === 0) return { kind: "empty" };
    const tile = maskTile(size, repeat, position, element, origin, clip);
    if (!tile) {
      if (gradientFunction(image) && gradientImageMissesGlyphs(image, size, repeat, position, element, origin)) {
        return { kind: "empty" };
      }
      return null;
    }
    if (tile.kind === "empty") return tile;
    const imageBox = gradientImageBox(size, repeat, position, element, origin);
    if (!imageBox) {
      // Several copies. The box they cover is not the ink: a band in each
      // copy can miss the glyphs while the copies themselves cover the line.
      if (gradientFunction(image) && gradientImageMissesGlyphs(image, size, repeat, position, element, origin)) {
        return { kind: "empty" };
      }
      return tile;
    }
    const box = paintRect(element);
    const clipName = String(clip || "border-box").trim().toLowerCase();
    const clipBox = !box || clipName === "no-clip" ? null : maskArea(box, clipName);
    if (box && clipName !== "no-clip" && !clipBox) return tile;
    // The rectangle around a gradient is larger than its ink. A gap, a disk,
    // a ring, a wedge, an angled band, or an ellipse can meet the padding or
    // the empty part of the box and still miss every glyph. A gradient this
    // cannot place is left to the tile below.
    if (box && gradientMissesGlyphs(image, imageBox, mode, element, clipBox)) return { kind: "empty" };
    const opaque = gradientOpaqueRect(image, imageBox, mode);
    if (!opaque) return tile;
    if (opaque.empty) return { kind: "empty" };
    if (!box) return tile;
    return maskClipTile({ kind: "rect", x: opaque.x, y: opaque.y, w: opaque.w, h: opaque.h }, clipBox, box);
  }

  /**
   * The two repeat modes, one per axis.
   *
   * `repeat-x` repeats across and does not repeat down. `repeat-y` is the
   * other pair. One other keyword applies to both axes. Null when a keyword
   * is not `repeat`, `no-repeat`, `space`, or `round`.
   */
  function repeatAxes(repeat) {
    const text = String(repeat || "repeat").trim().toLowerCase();
    if (text === "repeat-x") return ["repeat", "no-repeat"];
    if (text === "repeat-y") return ["no-repeat", "repeat"];
    const parts = text.split(/\s+/).filter(Boolean);
    const axis = (token) =>
      token === "repeat" || token === "no-repeat" || token === "space" || token === "round" ? token : null;
    const x = axis(parts[0] || "repeat");
    const y = axis(parts[1] || parts[0] || "repeat");
    if (!x || !y) return null;
    return [x, y];
  }

  /**
   * Whether this axis places its one copy with the position.
   *
   * `repeat` and `round` start at the edge of the positioning area. `space`
   * does too once two copies fit. One `space` copy, and `no-repeat`, sit
   * where the position says.
   */
  function axisUsesPosition(mode, area, size) {
    if (mode === "no-repeat") return true;
    if (mode !== "space") return false;
    return Math.floor(area / size + 1e-6) < 2;
  }

  /**
   * The copies of one image along one axis of the positioning area.
   *
   * `repeat` covers that axis. A copy that already fills it is the only
   * copy, so a gradient's stops still sit in one box. `no-repeat` is the
   * copy at `offset`. `space` fits as many copies as will not be clipped,
   * then spreads them until the first and last touch the edges; one copy
   * uses `offset`. `round` scales the copies so a whole number of them fill
   * the axis, and that number is at least one.
   */
  function axisCopies(mode, area, size, offset) {
    if (!(area > 0) || !(size > 0)) return null;
    if (mode === "repeat") {
      const fills = size >= area - 0.5;
      if (fills) return { size, offset: 0, single: true, covers: true, gap: false };
      const count = Math.max(1, Math.ceil(area / size - 1e-6));
      return { size, offset: 0, single: count === 1, covers: true, gap: false, count, step: size };
    }
    if (mode === "no-repeat") return { size, offset, single: true, covers: false, gap: false };
    if (mode === "space") {
      const count = Math.floor(area / size + 1e-6);
      if (count >= 2) {
        const gap = (area - count * size) / (count - 1);
        const gapped = gap > 0.5;
        return { size, offset: 0, single: false, covers: !gapped, gap: gapped, count, step: size + gap };
      }
      return { size, offset, single: true, covers: false, gap: false };
    }
    if (mode === "round") {
      let count = Math.floor(area / size + 0.5);
      if (count < 1) count = 1;
      const scaled = area / count;
      return { size: scaled, offset: 0, single: count === 1, covers: true, gap: false, count, step: scaled };
    }
    return null;
  }

  /** Offsets of the copies along one axis, in positioning-area pixels. */
  function axisOffsets(axis) {
    if (!(axis.count > 1) || !(axis.step > 0)) return [axis.offset];
    const offsets = [];
    for (let i = 0; i < axis.count; i += 1) offsets.push(i * axis.step);
    return offsets;
  }

  /**
   * Where one image's copies sit in the positioning area.
   *
   * `image` is that one rectangle when both axes have a single copy, so the
   * stops can be read there. `span` is the rectangle the copies cover when
   * they leave no gap. A `space` run with a gap is not one rectangle, and
   * `tiles` lists those copies. Null when an axis cannot be read.
   */
  function tileLayout(repX, repY, areaW, areaH, width, height, offsetX, offsetY) {
    const x = axisCopies(repX, areaW, width, offsetX);
    const y = axisCopies(repY, areaH, height, offsetY);
    if (!x || !y) return null;
    const image = x.single && y.single ? { x: x.offset, y: y.offset, w: x.size, h: y.size } : null;
    let span = null;
    if (!x.gap && !y.gap) {
      if (x.covers && y.covers) span = { x: 0, y: 0, w: areaW, h: areaH };
      else if (x.covers && y.single) span = { x: 0, y: y.offset, w: areaW, h: y.size };
      else if (y.covers && x.single) span = { x: x.offset, y: 0, w: x.size, h: areaH };
      else if (x.single && y.single) span = { x: x.offset, y: y.offset, w: x.size, h: y.size };
    }
    let tiles = null;
    const copies = (x.count || 1) * (y.count || 1);
    if (copies <= 64) {
      tiles = [];
      for (const left of axisOffsets(x)) {
        for (const top of axisOffsets(y)) tiles.push({ x: left, y: top, w: x.size, h: y.size });
      }
    }
    return { image, span, tiles };
  }

  /**
   * The sized image placed in `origin`, or null when it cannot be placed.
   *
   * A size of zero is empty. `auto`, `cover`, and `contain` are the origin
   * box, which is the size a gradient has when none was given. Each axis is
   * `repeat`, `no-repeat`, `space`, or `round`, and `repeat-x` and
   * `repeat-y` are the pairs of those.
   */
  function placedImage(size, repeat, position, element, origin) {
    const box = paintRect(element);
    if (!box) return null;
    const area = maskArea(box, origin || "border-box");
    if (!area || !(area.w > 0) || !(area.h > 0)) return null;
    const parts = String(size || "auto").trim().split(/\s+/).filter(Boolean);
    const fills = (token) => !token || token === "auto" || token === "cover" || token === "contain";
    const width = !parts.length || fills(parts[0]) ? area.w : maskExtent(parts[0], area.w);
    const heightToken = parts[1] || parts[0];
    const height = !parts.length || fills(heightToken) ? area.h : maskExtent(heightToken, area.h);
    if (width === null || height === null) return null;
    if (width <= 0.5 || height <= 0.5) return { box, area, empty: true };
    const axes = repeatAxes(repeat || "repeat");
    if (!axes) return null;
    let offsetX = 0;
    let offsetY = 0;
    if (axisUsesPosition(axes[0], area.w, width) || axisUsesPosition(axes[1], area.h, height)) {
      const pair = maskPositionPair(position || "0% 0%");
      if (!pair) return null;
      if (axisUsesPosition(axes[0], area.w, width)) {
        offsetX = maskOffset(pair[0], area.w, width);
        if (offsetX === null) return null;
      }
      if (axisUsesPosition(axes[1], area.h, height)) {
        offsetY = maskOffset(pair[1], area.h, height);
        if (offsetY === null) return null;
      }
    }
    const layout = tileLayout(axes[0], axes[1], area.w, area.h, width, height, offsetX, offsetY);
    if (!layout) return null;
    return { box, area, empty: false, layout };
  }

  /**
   * The one gradient image, when the stops are not tiled into many copies.
   *
   * `auto` and a size that fills the origin are that box. `no-repeat` is the
   * one copy at the position. `space` is that same copy when only one fits,
   * and `round` is the copy scaled to the origin when one of them fills it.
   * `repeat-x` and `repeat-y` are one repeat axis and one single copy. A
   * smaller image that repeats is many copies, and this leaves that to the
   * tile: the stops are not one rectangle.
   */
  function gradientImageBox(size, repeat, position, element, origin) {
    const placed = placedImage(size, repeat, position, element, origin);
    if (!placed || placed.empty || !placed.layout.image) return null;
    const image = placed.layout.image;
    return { x: placed.area.x + image.x, y: placed.area.y + image.y, w: image.w, h: image.h };
  }

  /**
   * One gradient function, or null when the image is not a gradient.
   *
   * `repeating-` tiles the stops. The color stops themselves are the same
   * function either way. A prefixed name is already resolved in the computed
   * value, so only the standard name is read.
   */
  function gradientFunction(image) {
    const match = /^(repeating-)?(linear|radial|conic)-gradient\(\s*([\s\S]*)\)$/i.exec(String(image).trim());
    if (!match) return null;
    return { repeating: Boolean(match[1]), kind: match[2].toLowerCase(), body: match[3] };
  }

  /**
   * Where an `in <color-space>` clause ends, or null when `index` is not one.
   *
   * The clause may name a hue method (`longer hue` and the rest). It changes
   * how colors blend and nothing about where the ink sits, so the geometry
   * below reads the stops as if it were not there. A color such as `indigo`
   * is not this clause: `in` has to be its own word.
   */
  function interpolationEnd(text, index) {
    const match = /^in\s+[a-z][\w-]*(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?/i.exec(text.slice(index));
    if (!match) return null;
    return index + match[0].length;
  }

  /** The text after a leading color-space clause, or the text unchanged. */
  function stripInterpolation(text) {
    const end = interpolationEnd(text, 0);
    if (end === null) return text;
    return text.slice(end).trim();
  }

  /**
   * Direction and stops of a linear gradient.
   *
   * The default direction is `to bottom`, and a computed value omits it, so
   * a color space may be the whole header. A corner is two sides. The angle
   * of a corner depends on the box, so the caller resolves it. Null when the
   * header is not a direction this can read.
   */
  function parseLinearHeader(body) {
    let rest = stripInterpolation(String(body || "").trim());
    let angle = 180;
    let side = "bottom";
    let corner = null;
    let directed = false;
    const to = /^to\s+(top|bottom|left|right)(?:\s+(top|bottom|left|right))?/i.exec(rest);
    if (to) {
      directed = true;
      const first = to[1].toLowerCase();
      const second = to[2] ? to[2].toLowerCase() : "";
      if (second) {
        corner = [first, second];
        side = null;
        angle = null;
      } else {
        side = first;
        angle = { top: 0, right: 90, bottom: 180, left: 270 }[first];
      }
      rest = rest.slice(to[0].length).trim();
    } else {
      const ang = /^([+-]?[\d.]+)(deg|turn|rad|grad)/i.exec(rest);
      if (ang) {
        directed = true;
        const deg = angleToDeg(Number(ang[1]), ang[2]);
        if (deg === null) return null;
        angle = ((deg % 360) + 360) % 360;
        const named = { 0: "top", 90: "right", 180: "bottom", 270: "left" };
        side = named[angle] || null;
        rest = rest.slice(ang[0].length).trim();
      }
    }
    rest = stripInterpolation(rest);
    if (rest.startsWith(",")) rest = rest.slice(1).trim();
    else if (directed) return null;
    return { angle, side, corner, rest };
  }

  /**
   * CSS angle of a corner keyword, or null when the two sides are not a corner.
   *
   * The line points into that quadrant and sits perpendicular to the line
   * through the two neighboring corners, which is what puts the 50% color
   * across those corners. `to bottom right` and `to right bottom` are the
   * same corner. 0 degrees is up and positive is clockwise.
   */
  function cornerAngle(first, second, width, height) {
    const horizontal = { left: -1, right: 1 };
    const vertical = { top: -1, bottom: 1 };
    if ((horizontal[first] && horizontal[second]) || (vertical[first] && vertical[second])) return null;
    const sx = horizontal[first] ?? horizontal[second];
    const sy = vertical[first] ?? vertical[second];
    if (sx === undefined || sy === undefined) return null;
    if (!(width > 0) || !(height > 0)) return null;
    let deg = (Math.atan2(sx * height, -(sy * width)) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
  }

  /**
   * `at <x> <y>` starting at `index`.
   *
   * A computed position is two tokens. One token sets the other axis to the
   * center. `in` is a color space, not a position. Null when there is no
   * `at`. `error` when the position cannot be read.
   */
  function readAtPosition(text, index) {
    let i = index;
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (!/^at(?:\s|,|$)/i.test(text.slice(i))) return null;
    i += 2;
    while (i < text.length && /\s/.test(text[i])) i += 1;
    const first = /^([^,\s]+)/.exec(text.slice(i));
    if (!first || /^in$/i.test(first[1])) return { error: true };
    i += first[1].length;
    let cx = first[1];
    let cy = "center";
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (i < text.length && text[i] !== "," && !/^in(?:\s|$)/i.test(text.slice(i))) {
      const second = /^([^,\s]+)/.exec(text.slice(i));
      if (!second || /^in$/i.test(second[1])) return { error: true };
      i += second[1].length;
      cy = second[1];
    }
    return { cx, cy, end: i };
  }

  /**
   * The rectangle of a gradient that still has ink, in border-box pixels.
   *
   * A linear gradient on a side of the box is a band. A circle is a disk.
   * The color before the first stop and after the last one is that stop, so
   * a hard stop to transparent ends the ink and a color that runs to the
   * edge covers the image. A corner, an ellipse, and a repeating gradient
   * are not one rectangle; the hit test places those. Null when the ink is
   * the whole image, or when the gradient is not one this can place: the
   * caller keeps the tile.
   */
  function gradientOpaqueRect(image, box, mode) {
    const parsed = gradientFunction(image);
    if (!parsed || parsed.repeating) return null;
    if (parsed.kind === "linear") return linearOpaqueRect(parsed.body, box, mode);
    if (parsed.kind === "radial") return radialOpaqueRect(parsed.body, box, mode);
    return null;
  }

  /** A cardinal linear gradient's ink, or null when it is the whole image. */
  function linearOpaqueRect(body, box, mode) {
    const header = parseLinearHeader(body);
    if (!header || header.corner || !header.side) return null;
    const dir = header.side;
    const stops = gradientStops(header.rest, mode);
    if (!stops) return null;
    const vertical = dir === "top" || dir === "bottom";
    const span = vertical ? box.h : box.w;
    const ink = gradientInkSpan(stops, span);
    if (!ink) return null;
    if (ink.empty) return ink;
    if (ink.min <= 0.5 && span - ink.max <= 0.5) return null;
    if (dir === "bottom") return { x: box.x, y: box.y + ink.min, w: box.w, h: ink.max - ink.min };
    if (dir === "top") return { x: box.x, y: box.y + (span - ink.max), w: box.w, h: ink.max - ink.min };
    if (dir === "right") return { x: box.x + ink.min, y: box.y, w: ink.max - ink.min, h: box.h };
    return { x: box.x + (span - ink.max), y: box.y, w: ink.max - ink.min, h: box.h };
  }

  /**
   * A circle's ink, or null when the disk covers the image.
   *
   * The center and the stops are in the gradient box. An explicit length is
   * that radius. A keyword size is the circle the gradient fills. An ellipse
   * is left to the hit test, because the square around it is not the ink.
   */
  function radialOpaqueRect(body, box, mode) {
    const header = parseRadialHeader(body);
    if (!header || header.shape !== "circle") return null;
    const cx = gradientLengthPx(header.cx, box.w);
    const cy = gradientLengthPx(header.cy, box.h);
    if (cx === null || cy === null) return null;
    const radii = radialRadii(header.shape, header.size, cx, cy, box.w, box.h);
    if (!radii) return null;
    const stops = gradientStops(header.rest, mode);
    if (!stops) return null;
    const ending = radii.rx;
    const ink = gradientInkSpan(stops, ending);
    if (!ink) return null;
    if (ink.empty) return ink;
    if (ink.max >= ending - 0.5) return null;
    return { x: box.x + cx - ink.max, y: box.y + cy - ink.max, w: ink.max * 2, h: ink.max * 2 };
  }

  /** Color stops of one gradient, or null when a stop cannot be read. */
  function gradientStops(text, mode) {
    const stops = [];
    let i = 0;
    const source = String(text);
    while (i < source.length) {
      while (i < source.length && /[\s,]/.test(source[i])) i += 1;
      if (i >= source.length) break;
      const color = readGradientColor(source, i);
      if (!color) return null;
      i = color.end;
      const positions = [];
      while (positions.length < 2) {
        const pos = readGradientLength(source, i);
        if (!pos) break;
        positions.push(pos);
        i = pos.end;
      }
      const ink = gradientStopInk(color.value, mode);
      if (ink === null) return null;
      if (!positions.length) stops.push({ ink, at: null });
      else for (const pos of positions) stops.push({ ink, at: pos });
      while (i < source.length && /\s/.test(source[i])) i += 1;
      if (i < source.length && source[i] !== ",") return null;
    }
    return stops.length ? stops : null;
  }

  /** 1 when the stop has ink, 0 when it is blank, null when it cannot be read. */
  function gradientStopInk(color, mode) {
    const luminance = String(mode || "").trim().toLowerCase() === "luminance";
    const amount = luminance ? colorLuma(color) : colorAlpha(color);
    if (amount === null) return null;
    return amount > 0.001 ? 1 : 0;
  }

  /**
   * Where along `span` the stops still have ink.
   *
   * A missing position is the start, the end, or an even step between the
   * stops that have one. The color runs back to the start and on to the end.
   * A hard stop has no length of its own. A fade counts as ink, because
   * either end still paints. `empty` is a line with no painted stretch.
   */
  function gradientInkSpan(stops, span) {
    if (!(span > 0) || !stops || stops.length < 2) return null;
    const resolved = [];
    for (const stop of stops) {
      if (stop.at && stop.at.unit !== "%" && stop.at.unit !== "px") return null;
      resolved.push({
        ink: stop.ink,
        at: stop.at ? (stop.at.unit === "%" ? (span * stop.at.n) / 100 : stop.at.n) : null,
      });
    }
    if (resolved[0].at === null) resolved[0].at = 0;
    if (resolved[resolved.length - 1].at === null) resolved[resolved.length - 1].at = span;
    for (let i = 0; i < resolved.length; i += 1) {
      if (resolved[i].at !== null) continue;
      let next = i + 1;
      while (next < resolved.length && resolved[next].at === null) next += 1;
      if (next >= resolved.length || resolved[next].at === null) return null;
      const left = resolved[i - 1].at;
      const right = resolved[next].at;
      const steps = next - (i - 1);
      for (let k = i; k < next; k += 1) resolved[k].at = left + ((right - left) * (k - (i - 1))) / steps;
      i = next;
    }
    for (let i = 1; i < resolved.length; i += 1) {
      if (resolved[i].at < resolved[i - 1].at) resolved[i].at = resolved[i - 1].at;
    }
    let min = Infinity;
    let max = -Infinity;
    const add = (from, to, ink) => {
      if (!ink || to - from <= 0.5) return;
      if (from < min) min = from;
      if (to > max) max = to;
    };
    add(0, resolved[0].at, resolved[0].ink);
    for (let i = 0; i < resolved.length - 1; i += 1) {
      const from = resolved[i];
      const to = resolved[i + 1];
      if (to.at - from.at <= 0.5) continue;
      add(from.at, to.at, from.ink || to.ink);
    }
    const last = resolved[resolved.length - 1];
    add(last.at, span, last.ink);
    if (!Number.isFinite(min)) return { empty: true };
    return { min: Math.max(0, min), max: Math.min(span, max) };
  }

  /** A gradient color, including a function that holds its own commas. */
  function readGradientColor(text, index) {
    let i = index;
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (i >= text.length) return null;
    if (text[i] === "#") {
      const hex = /^#[0-9a-f]{3,8}/i.exec(text.slice(i));
      if (!hex) return null;
      return { value: hex[0], end: i + hex[0].length };
    }
    if (/^[a-z-]+\(/i.test(text.slice(i))) {
      let depth = 0;
      let j = i;
      for (; j < text.length; j += 1) {
        if (text[j] === "(") depth += 1;
        else if (text[j] === ")") {
          depth -= 1;
          if (depth === 0) {
            j += 1;
            break;
          }
        }
      }
      return { value: text.slice(i, j), end: j };
    }
    const word = /^[a-z]+/i.exec(text.slice(i));
    if (!word) return null;
    return { value: word[0], end: i + word[0].length };
  }

  /** A px or percentage stop position, or null when the next token is a color. */
  function readGradientLength(text, index) {
    let i = index;
    while (i < text.length && /\s/.test(text[i])) i += 1;
    const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|%|deg|turn|rad|grad)/i.exec(text.slice(i));
    if (!match) return null;
    const n = Number(match[1]);
    if (!Number.isFinite(n)) return null;
    return { n, unit: match[2].toLowerCase(), end: i + match[0].length };
  }

  /** A gradient center: a length, a percentage, or a side. */
  function gradientLengthPx(token, axis) {
    const name = String(token || "").trim().toLowerCase();
    if (!name) return null;
    if (name === "center") return axis / 2;
    if (name === "left" || name === "top") return 0;
    if (name === "right" || name === "bottom") return axis;
    if (/^0([a-z%]+)?$/.test(name)) return 0;
    if (name.endsWith("%")) {
      const n = Number.parseFloat(name);
      return Number.isFinite(n) ? (axis * n) / 100 : null;
    }
    if (name.endsWith("px")) return cssPx(name);
    return null;
  }

  /**
   * Whether the gradient's ink misses every glyph.
   *
   * The mask otherwise keeps a rectangle, and the rectangle around a disk,
   * a ring, a wedge, or an angled band is bigger than the ink. False when
   * the gradient cannot be placed: the caller keeps that rectangle.
   */
  function gradientMissesGlyphs(image, imageBox, mode, element, clipBox) {
    const hits = gradientHitTest(image, imageBox, mode);
    if (!hits) return false;
    const glyphs = maskGlyphRects(element);
    if (!glyphs.length) return false;
    const imageRect = {
      x0: imageBox.x,
      y0: imageBox.y,
      x1: imageBox.x + imageBox.w,
      y1: imageBox.y + imageBox.h,
    };
    const limit = clipBox
      ? { x0: clipBox.x, y0: clipBox.y, x1: clipBox.x + clipBox.w, y1: clipBox.y + clipBox.h }
      : null;
    let saw = false;
    for (const glyph of glyphs) {
      let rect = intersectAxis(glyph, imageRect);
      if (limit) rect = rect && intersectAxis(rect, limit);
      if (!rect) continue;
      saw = true;
      const local = {
        x0: rect.x0 - imageBox.x,
        y0: rect.y0 - imageBox.y,
        x1: rect.x1 - imageBox.x,
        y1: rect.y1 - imageBox.y,
      };
      if (hits(local)) return false;
    }
    return saw;
  }

  /** Glyph boxes in border-box pixels, or the content box when none can be measured. */
  function maskGlyphRects(element) {
    if (paintBoxOverride) {
      const span = glyphSpan(paintBoxOverride);
      if (!span) return [];
      return [{ x0: span.left, y0: span.top, x1: span.right, y1: span.bottom }];
    }
    const box = paintRect(element);
    if (!box) return [];
    const out = [];
    const doc = element.ownerDocument;
    if (doc && typeof doc.createTreeWalker === "function" && typeof NodeFilter !== "undefined") {
      const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        for (const rect of textRects(node)) {
          out.push({
            x0: rect.left - box.left,
            y0: rect.top - box.top,
            x1: rect.right - box.left,
            y1: rect.bottom - box.top,
          });
        }
        node = walker.nextNode();
      }
    }
    if (out.length) return out;
    const span = glyphSpan(box);
    if (!span) return [];
    return [{ x0: span.left, y0: span.top, x1: span.right, y1: span.bottom }];
  }

  /** The overlap of two axis-aligned boxes, or null when they miss. */
  function intersectAxis(a, b) {
    const x0 = Math.max(a.x0, b.x0);
    const y0 = Math.max(a.y0, b.y0);
    const x1 = Math.min(a.x1, b.x1);
    const y1 = Math.min(a.y1, b.y1);
    if (x1 - x0 <= 0.5 || y1 - y0 <= 0.5) return null;
    return { x0, y0, x1, y1 };
  }

  /**
   * A test for one point-box against the gradient, or null when it cannot be read.
   *
   * Linear ink is the bands along the gradient line, including a gap between
   * two of them. Radial ink is the rings of a circle or the similar ellipses
   * of an ellipse, so a disk is not the square around it and a ring is not
   * its outer radius. Conic ink is the wedges. The box is in image pixels.
   */
  function gradientHitTest(image, imageBox, mode) {
    const parsed = gradientFunction(image);
    if (!parsed) return null;
    if (parsed.kind === "linear") return linearHitTest(parsed.body, imageBox, mode, parsed.repeating);
    if (parsed.kind === "radial") return radialHitTest(parsed.body, imageBox, mode, parsed.repeating);
    if (parsed.kind === "conic") return conicHitTest(parsed.body, imageBox, mode, parsed.repeating);
    return null;
  }

  /** Degrees for a CSS angle. 0 is up and the turn runs clockwise. */
  function angleToDeg(n, unit) {
    const name = String(unit || "").toLowerCase();
    if (name === "deg") return n;
    if (name === "turn") return n * 360;
    if (name === "rad") return (n * 180) / Math.PI;
    if (name === "grad") return n * 0.9;
    return null;
  }

  /** Where one stop sits on `span`, or null when the unit does not belong there. */
  function stopPosition(pos, span, kind) {
    if (!pos) return null;
    if (pos.unit === "%") return (span * pos.n) / 100;
    if (kind === "angle") {
      const deg = angleToDeg(pos.n, pos.unit);
      return deg === null ? null : deg;
    }
    if (pos.unit === "px") return pos.n;
    return null;
  }

  /**
   * The opaque stretches of a gradient line.
   *
   * A missing position is the start, the end, or an even step. The first
   * color runs back to the start and the last color runs on without end, so
   * a hard stop to transparent ends the ink and a color that reaches the
   * edge covers everything past it. A fade counts as ink. `empty` is a line
   * with no painted stretch.
   */
  function gradientInkSpans(stops, span, kind, repeating = false) {
    if (!(span > 0) || !stops || stops.length < 2) return null;
    const resolved = [];
    for (const stop of stops) {
      if (!stop.at) {
        resolved.push({ ink: stop.ink, at: null });
        continue;
      }
      const at = stopPosition(stop.at, span, kind);
      if (at === null) return null;
      resolved.push({ ink: stop.ink, at });
    }
    if (resolved[0].at === null) resolved[0].at = 0;
    if (resolved[resolved.length - 1].at === null) resolved[resolved.length - 1].at = span;
    for (let i = 0; i < resolved.length; i += 1) {
      if (resolved[i].at !== null) continue;
      let next = i + 1;
      while (next < resolved.length && resolved[next].at === null) next += 1;
      if (next >= resolved.length || resolved[next].at === null || resolved[i - 1].at === null) return null;
      const left = resolved[i - 1].at;
      const right = resolved[next].at;
      const steps = next - (i - 1);
      for (let k = i; k < next; k += 1) resolved[k].at = left + ((right - left) * (k - (i - 1))) / steps;
      i = next;
    }
    for (let i = 1; i < resolved.length; i += 1) {
      if (resolved[i].at < resolved[i - 1].at) resolved[i].at = resolved[i - 1].at;
    }
    const spans = [];
    const add = (from, to, ink) => {
      if (!ink || to - from <= 0.5) return;
      spans.push({ min: Math.max(0, from), max: to });
    };
    if (!repeating) add(0, resolved[0].at, resolved[0].ink);
    for (let i = 0; i < resolved.length - 1; i += 1) {
      const from = resolved[i];
      const to = resolved[i + 1];
      if (to.at - from.at <= 0.5) continue;
      add(from.at, to.at, from.ink || to.ink);
    }
    const last = resolved[resolved.length - 1];
    if (repeating) {
      // The pattern is the stretch from the first stop to the last. A zero
      // distance is a solid of their average, which still has ink when any
      // stop does. The caller tiles a positive distance in both directions.
      const period = last.at - resolved[0].at;
      if (!(period > 0.5)) {
        if (resolved.some((stop) => stop.ink)) return { empty: false, spans: [{ min: 0, max: Number.POSITIVE_INFINITY }] };
        return { empty: true, spans: [] };
      }
      if (!spans.length) return { empty: true, spans, period };
      return { empty: false, spans, period };
    }
    add(last.at, Number.POSITIVE_INFINITY, last.ink);
    if (!spans.length) return { empty: true, spans };
    return { empty: false, spans };
  }

  /** Whether any opaque stretch meets the interval. */
  function spansMeet(spans, min, max) {
    for (const span of spans) {
      if (span.max > min + 0.5 && span.min < max - 0.5) return true;
    }
    return false;
  }

  /**
   * Whether the ink meets `[min, max]`.
   *
   * A repeating pattern is the stops from the first to the last, shifted by
   * multiples of that distance. A pattern with no period is already the
   * whole line, including a last color that runs on without end.
   */
  function spansMeetInterval(ink, min, max) {
    if (!ink || ink.empty) return false;
    if (!(ink.period > 0.5)) return spansMeet(ink.spans, min, max);
    const period = ink.period;
    for (const span of ink.spans) {
      const k0 = Math.floor((min - span.max) / period) - 1;
      const k1 = Math.ceil((max - span.min) / period) + 1;
      for (let k = k0; k <= k1; k += 1) {
        const from = span.min + k * period;
        const to = span.max + k * period;
        if (to > min + 0.5 && from < max - 0.5) return true;
      }
    }
    return false;
  }

  /** Bands of a linear gradient, or null when the direction cannot be read. */
  function linearHitTest(body, box, mode, repeating = false) {
    const header = parseLinearHeader(body);
    if (!header) return null;
    const angle = header.corner ? cornerAngle(header.corner[0], header.corner[1], box.w, box.h) : header.angle;
    if (angle === null) return null;
    const stops = gradientStops(header.rest, mode);
    if (!stops) return null;
    const rad = (angle * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    const length = Math.abs(dx) * box.w + Math.abs(dy) * box.h;
    const ink = gradientInkSpans(stops, length, "length", repeating);
    if (!ink) return null;
    if (ink.empty) return () => false;
    const offset = (x, y) => (x - box.w / 2) * dx + (y - box.h / 2) * dy + length / 2;
    return (rect) => {
      const corners = [
        [rect.x0, rect.y0],
        [rect.x1, rect.y0],
        [rect.x0, rect.y1],
        [rect.x1, rect.y1],
      ];
      let min = Infinity;
      let max = -Infinity;
      for (const [x, y] of corners) {
        const at = offset(x, y);
        if (at < min) min = at;
        if (at > max) max = at;
      }
      return spansMeetInterval(ink, min, max);
    };
  }

  /**
   * Rings of a radial gradient, or null when the ending shape cannot be read.
   *
   * A circle's radius is the distance to the ending shape. An ellipse keeps
   * the aspect of the matching side and, for a corner size, grows until it
   * passes through that corner. Stops in pixels and percentages sit on the
   * gradient line, which runs from the center toward the right. A length is
   * that far along the line. A percentage is that fraction of the line.
   */
  function radialHitTest(body, box, mode, repeating = false) {
    const header = parseRadialHeader(body);
    if (!header) return null;
    const cx = gradientLengthPx(header.cx, box.w);
    const cy = gradientLengthPx(header.cy, box.h);
    if (cx === null || cy === null) return null;
    const radii = radialRadii(header.shape, header.size, cx, cy, box.w, box.h);
    if (!radii) return null;
    const stops = gradientStops(header.rest, mode);
    if (!stops) return null;
    const ink = gradientInkSpans(stops, radii.rx, "length", repeating);
    if (!ink) return null;
    if (ink.empty) return () => false;
    return (rect) => {
      const range = ellipseRange(cx, cy, radii.rx, radii.ry, rect);
      if (!range) return true;
      return spansMeetInterval(ink, range.min * radii.rx, range.max * radii.rx);
    };
  }

  /** Wedges of a conic gradient, or null when the center cannot be read. */
  function conicHitTest(body, box, mode, repeating = false) {
    const header = parseConicHeader(body);
    if (!header) return null;
    const cx = gradientLengthPx(header.cx, box.w);
    const cy = gradientLengthPx(header.cy, box.h);
    if (cx === null || cy === null) return null;
    const stops = gradientStops(header.rest, mode);
    if (!stops) return null;
    const ink = gradientInkSpans(stops, 360, "angle", repeating);
    if (!ink) return null;
    if (ink.empty) return () => false;
    const spans = [];
    if (ink.period > 0.5) {
      const copies = Math.ceil(360 / ink.period) + 2;
      for (let k = -1; k <= copies; k += 1) {
        for (const span of ink.spans) {
          spans.push({
            min: span.min + header.from + k * ink.period,
            max: span.max + header.from + k * ink.period,
          });
        }
      }
    } else {
      for (const span of ink.spans) spans.push({ min: span.min + header.from, max: span.max + header.from });
    }
    return (rect) => {
      const covered = rectAngleSpan(cx, cy, rect);
      if (!covered) return true;
      return angleSpansMeet(spans, covered.start, covered.len);
    };
  }

  /**
   * The shape, the size, and the center in front of the color stops.
   *
   * A single length is a circle of that radius, and two lengths are an
   * ellipse. `circle 18px` computes to the same `18px` form. The center is
   * omitted when it is the center of the box. A color space sits before the
   * stops and does not change the shape.
   */
  function parseRadialHeader(body) {
    const text = stripInterpolation(String(body || "").trim());
    let i = 0;
    const skip = () => {
      while (i < text.length && /\s/.test(text[i])) i += 1;
    };
    skip();
    let shape = "ellipse";
    let shapeSet = false;
    let size = "farthest-corner";
    let sized = false;
    const radii = [];
    while (i < text.length) {
      skip();
      if (i >= text.length || text[i] === ",") break;
      if (/^in(?:\s|$)/i.test(text.slice(i))) {
        const end = interpolationEnd(text, i);
        if (end === null) return null;
        i = end;
        continue;
      }
      if (/^at(?:\s|,|$)/i.test(text.slice(i))) break;
      const word = /^[a-z-]+/i.exec(text.slice(i));
      if (word) {
        const name = word[0].toLowerCase();
        if (name === "circle" || name === "ellipse") {
          shape = name;
          shapeSet = true;
          i += word[0].length;
          continue;
        }
        if (/^(?:closest|farthest)-(?:side|corner)$/.test(name)) {
          size = name;
          sized = true;
          i += word[0].length;
          continue;
        }
        break;
      }
      const len = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|%)/i.exec(text.slice(i));
      if (!len) return null;
      const n = Number(len[1]);
      if (!Number.isFinite(n)) return null;
      radii.push({ n, unit: len[2].toLowerCase() });
      if (radii.length > 2) return null;
      i += len[0].length;
    }
    if (radii.length && sized) return null;
    if (radii.length === 1) {
      if (shapeSet && shape !== "circle") return null;
      shape = "circle";
      size = { explicit: radii };
    } else if (radii.length === 2) {
      if (shapeSet && shape !== "ellipse") return null;
      shape = "ellipse";
      size = { explicit: radii };
    }
    skip();
    let cx = "center";
    let cy = "center";
    const at = readAtPosition(text, i);
    if (at?.error) return null;
    if (at) {
      cx = at.cx;
      cy = at.cy;
      i = at.end;
    }
    skip();
    if (/^in(?:\s|$)/i.test(text.slice(i))) {
      const end = interpolationEnd(text, i);
      if (end === null) return null;
      i = end;
      skip();
    }
    if (text[i] === ",") i += 1;
    else if (i < text.length && !/^[#a-z]/i.test(text[i])) return null;
    return { shape, size, cx, cy, rest: text.slice(i) };
  }

  /** `from` and `at` in front of a conic gradient's stops. */
  function parseConicHeader(body) {
    const text = stripInterpolation(String(body || "").trim());
    let i = 0;
    const skip = () => {
      while (i < text.length && /\s/.test(text[i])) i += 1;
    };
    skip();
    let from = 0;
    const start = /^from\s+([+-]?[\d.]+)(deg|turn|rad|grad)/i.exec(text.slice(i));
    if (start) {
      const deg = angleToDeg(Number(start[1]), start[2]);
      if (deg === null) return null;
      from = deg;
      i += start[0].length;
      skip();
    } else if (/^from\b/i.test(text.slice(i))) return null;
    let cx = "center";
    let cy = "center";
    const at = readAtPosition(text, i);
    if (at?.error) return null;
    if (at) {
      cx = at.cx;
      cy = at.cy;
      i = at.end;
    }
    skip();
    if (/^in(?:\s|$)/i.test(text.slice(i))) {
      const end = interpolationEnd(text, i);
      if (end === null) return null;
      i = end;
      skip();
    }
    if (text[i] === ",") i += 1;
    return { from, cx, cy, rest: text.slice(i) };
  }

  /** Ending radii of a circle or an ellipse. Null when a radius collapses. */
  function radialRadii(shape, size, cx, cy, w, h) {
    if (size && typeof size === "object" && size.explicit) {
      const horizontal = size.explicit[0];
      const vertical = size.explicit[1] || horizontal;
      const rx = horizontal.unit === "%" ? (w * horizontal.n) / 100 : horizontal.n;
      const ry = size.explicit[1] ? (vertical.unit === "%" ? (h * vertical.n) / 100 : vertical.n) : rx;
      if (!(rx > 0.5) || !(ry > 0.5)) return null;
      return { rx, ry };
    }
    const left = cx;
    const right = w - cx;
    const top = cy;
    const bottom = h - cy;
    if (shape === "circle") {
      let radius = 0;
      if (size === "closest-side") radius = Math.min(left, right, top, bottom);
      else if (size === "farthest-side") radius = Math.max(left, right, top, bottom);
      else {
        const corners = [Math.hypot(left, top), Math.hypot(right, top), Math.hypot(left, bottom), Math.hypot(right, bottom)];
        radius = size === "closest-corner" ? Math.min(...corners) : Math.max(...corners);
      }
      return radius > 0.5 ? { rx: radius, ry: radius } : null;
    }
    const near = size === "closest-side" || size === "closest-corner";
    const sideRx = near ? Math.min(left, right) : Math.max(left, right);
    const sideRy = near ? Math.min(top, bottom) : Math.max(top, bottom);
    if (!(sideRx > 0.5) || !(sideRy > 0.5)) return null;
    if (size === "closest-side" || size === "farthest-side") return { rx: sideRx, ry: sideRy };
    const corners = [
      [left, top],
      [right, top],
      [left, bottom],
      [right, bottom],
    ];
    let best = corners[0];
    let bestD = near ? Infinity : -Infinity;
    for (const corner of corners) {
      const dist = Math.hypot(corner[0], corner[1]);
      if (near ? dist < bestD : dist > bestD) {
        bestD = dist;
        best = corner;
      }
    }
    const rx = Math.hypot(best[0], best[1] * (sideRx / sideRy));
    const ry = (rx * sideRy) / sideRx;
    return rx > 0.5 && ry > 0.5 ? { rx, ry } : null;
  }

  /**
   * The smallest and largest similar-ellipse scale of a box.
   *
   * 0 is the center and 1 is the ending shape. The center inside the box is
   * scale 0. The far corner is the far scale.
   */
  function ellipseRange(cx, cy, rx, ry, rect) {
    if (!(rx > 0) || !(ry > 0)) return null;
    const nx0 = (rect.x0 - cx) / rx;
    const nx1 = (rect.x1 - cx) / rx;
    const ny0 = (rect.y0 - cy) / ry;
    const ny1 = (rect.y1 - cy) / ry;
    const left = Math.min(nx0, nx1);
    const right = Math.max(nx0, nx1);
    const top = Math.min(ny0, ny1);
    const bottom = Math.max(ny0, ny1);
    const dx = left > 0 ? left : right < 0 ? -right : 0;
    const dy = top > 0 ? top : bottom < 0 ? -bottom : 0;
    const min = Math.hypot(dx, dy);
    const max = Math.max(Math.hypot(left, top), Math.hypot(right, top), Math.hypot(left, bottom), Math.hypot(right, bottom));
    return { min, max };
  }

  /** CSS angle of a vector. 0 is up and positive is clockwise. */
  function cssAngle(dx, dy) {
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
  }

  /**
   * The angles a box covers around a center, or null when it cannot be read.
   *
   * A center inside the box covers the whole turn. A center outside covers
   * the arc between the corners, which is everything except the widest gap.
   */
  function rectAngleSpan(cx, cy, rect) {
    if (cx >= rect.x0 - 0.5 && cx <= rect.x1 + 0.5 && cy >= rect.y0 - 0.5 && cy <= rect.y1 + 0.5) {
      return { start: 0, len: 360 };
    }
    const angles = [
      cssAngle(rect.x0 - cx, rect.y0 - cy),
      cssAngle(rect.x1 - cx, rect.y0 - cy),
      cssAngle(rect.x0 - cx, rect.y1 - cy),
      cssAngle(rect.x1 - cx, rect.y1 - cy),
    ].sort((a, b) => a - b);
    let maxGap = angles[0] + 360 - angles[angles.length - 1];
    let gapAt = angles[angles.length - 1];
    for (let i = 0; i < angles.length - 1; i += 1) {
      const gap = angles[i + 1] - angles[i];
      if (gap > maxGap) {
        maxGap = gap;
        gapAt = angles[i];
      }
    }
    return { start: (gapAt + maxGap) % 360, len: 360 - maxGap };
  }

  /** Whether a wedge meets the arc that starts at `start` and runs `len` degrees. */
  function angleSpansMeet(spans, start, len) {
    if (len >= 359.5) return spans.some((span) => span.max - span.min > 0.5);
    const pieces = [];
    for (const span of spans) {
      if (span.max - span.min >= 359.5) return true;
      let from = span.min;
      let to = span.max;
      from = ((from % 360) + 360) % 360;
      to = ((to % 360) + 360) % 360;
      if (Math.abs(span.max - span.min) > 0.5 && to <= from) {
        pieces.push([from, 360], [0, to]);
      } else {
        pieces.push([from, to]);
      }
    }
    const arcs = [
      [start, start + len],
      [start + 360, start + len + 360],
    ];
    for (const [a0, a1] of pieces) {
      for (const [b0, b1] of arcs) {
        if (a1 > b0 + 0.5 && a0 < b1 - 0.5) return true;
        if (a1 + 360 > b0 + 0.5 && a0 + 360 < b1 - 0.5) return true;
      }
    }
    return false;
  }

  /**
   * The box a mask layer is positioned or clipped against, in border-box pixels.
   *
   * `border-box` is the reference rectangle. `padding-box` insets the border.
   * `content-box` insets the border and the padding, which is where the
   * glyphs are. Anything else cannot be placed, and the caller leaves the
   * mask unread.
   */
  function maskArea(box, keyword) {
    const name = String(keyword || "border-box").trim().toLowerCase();
    if (name === "border-box") return { x: 0, y: 0, w: box.width, h: box.height };
    if (name === "padding-box") {
      const x = box.borderLeft || 0;
      const y = box.borderTop || 0;
      const right = box.borderRight || 0;
      const bottom = box.borderBottom || 0;
      return { x, y, w: Math.max(0, box.width - x - right), h: Math.max(0, box.height - y - bottom) };
    }
    if (name === "content-box") {
      const x = box.contentLeft || 0;
      const y = box.contentTop || 0;
      return {
        x,
        y,
        w: Math.max(0, box.width - x - (box.contentRight || 0)),
        h: Math.max(0, box.height - y - (box.contentBottom || 0)),
      };
    }
    return null;
  }

  /** The tile cut to `clipBox`, or the tile itself when the mask is not clipped. */
  function maskClipTile(tile, clipBox, box) {
    if (!tile || tile.kind === "empty") return tile;
    const x0 = tile.kind === "full" ? 0 : tile.x;
    const y0 = tile.kind === "full" ? 0 : tile.y;
    const x1 = tile.kind === "full" ? box.width : tile.x + tile.w;
    const y1 = tile.kind === "full" ? box.height : tile.y + tile.h;
    const left = clipBox ? Math.max(x0, clipBox.x) : x0;
    const top = clipBox ? Math.max(y0, clipBox.y) : y0;
    const right = clipBox ? Math.min(x1, clipBox.x + clipBox.w) : x1;
    const bottom = clipBox ? Math.min(y1, clipBox.y + clipBox.h) : y1;
    if (right - left <= 0.5 || bottom - top <= 0.5) return { kind: "empty" };
    if (left <= 0.5 && top <= 0.5 && box.width - right <= 0.5 && box.height - bottom <= 0.5) return { kind: "full" };
    return { kind: "rect", x: left, y: top, w: right - left, h: bottom - top };
  }

  /**
   * Where a layer's tile sits on the border box.
   *
   * A gradient with `auto` has no intrinsic size, so the tile is the origin
   * box: the border box, or the content box when `mask-origin` says so.
   * `repeat` tiles that box. `no-repeat` is one copy, and a copy that misses
   * the glyphs paints nothing. `space` is that one copy when a second will
   * not fit, and several copies spread out with a gap between them. `round`
   * scales the copies so they fill the box. `repeat-x` and `repeat-y` are
   * one repeating axis and one single copy. `mask-clip` cuts the result to
   * its box. A gap that is not one rectangle stays unread when a copy still
   * meets the glyphs, and paints nothing when none of them do.
   */
  function maskTile(size, repeat, position, element, origin, clip) {
    const box = paintRect(element);
    if (!box) return null;
    const area = maskArea(box, origin || "border-box");
    if (!area || !(area.w > 0) || !(area.h > 0)) return null;
    const clipName = String(clip || "border-box").trim().toLowerCase();
    const clipBox = clipName === "no-clip" ? null : maskArea(box, clipName);
    if (clipName !== "no-clip" && !clipBox) return null;
    const parts = String(size || "auto").trim().split(/\s+/).filter(Boolean);
    const fills = (token) => !token || token === "auto" || token === "cover" || token === "contain";
    if (!parts.length || parts.every(fills)) {
      return maskClipTile({ kind: "rect", x: area.x, y: area.y, w: area.w, h: area.h }, clipBox, box);
    }
    const placed = placedImage(size, repeat, position, element, origin);
    if (!placed) return null;
    if (placed.empty) return { kind: "empty" };
    const span = placed.layout.span;
    if (!span) {
      if (!placed.layout.tiles) return null;
      if (copiesMissGlyphs(placed.layout.tiles, placed.area, box)) return { kind: "empty" };
      return null;
    }
    const x = span.x + placed.area.x;
    const y = span.y + placed.area.y;
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(box.width, x + span.w);
    const y1 = Math.min(box.height, y + span.h);
    if (x1 - x0 <= 0.5 || y1 - y0 <= 0.5) return { kind: "empty" };
    return maskClipTile({ kind: "rect", x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, clipBox, box);
  }

  /** Whether every spaced copy misses the glyphs. */
  function copiesMissGlyphs(tiles, area, box) {
    const glyphs = glyphSpan(box);
    const target = glyphs
      ? { x0: glyphs.left, y0: glyphs.top, x1: glyphs.right, y1: glyphs.bottom }
      : { x0: 0, y0: 0, x1: box.width, y1: box.height };
    for (const tile of tiles) {
      const x0 = tile.x + area.x;
      const y0 = tile.y + area.y;
      const x1 = x0 + tile.w;
      const y1 = y0 + tile.h;
      if (x1 > target.x0 + 0.5 && x0 < target.x1 - 0.5 && y1 > target.y0 + 0.5 && y0 < target.y1 - 0.5) return false;
    }
    return true;
  }

  /**
   * One x and one y.
   *
   * A `calc()` is one value. Splitting it on spaces would turn
   * `calc(100% - 8px)` into three tokens and leave the tile unread.
   * Null when the position is still a four-value offset.
   */
  function maskPositionPair(position) {
    const pos = cssTokens(position);
    if (pos.length === 1) return [pos[0], "center"];
    if (pos.length === 2) return pos;
    return null;
  }

  /** CSS values, keeping a function and its arguments as one token. */
  function cssTokens(value) {
    const text = String(value || "").trim();
    const tokens = [];
    let i = 0;
    while (i < text.length) {
      while (i < text.length && /\s/.test(text[i])) i += 1;
      if (i >= text.length) break;
      if (/^[a-z-]+\(/i.test(text.slice(i))) {
        const start = i;
        let depth = 0;
        for (; i < text.length; i += 1) {
          if (text[i] === "(") depth += 1;
          else if (text[i] === ")") {
            depth -= 1;
            if (depth === 0) {
              i += 1;
              break;
            }
          }
        }
        tokens.push(text.slice(start, i));
        continue;
      }
      const start = i;
      while (i < text.length && !/\s/.test(text[i])) i += 1;
      tokens.push(text.slice(start, i));
    }
    return tokens;
  }

  /** 0 when every stop is blank, 1 when one has ink, null when a stop cannot be read. */
  function maskInk(image, mode) {
    const stops = image.match(
      /rgba?\([^)]*\)|hsla?\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|lch\([^)]*\)|lab\([^)]*\)|hwb\([^)]*\)|color\([^)]*\)|transparent/gi,
    );
    if (!stops || !stops.length) return null;
    const luminance = String(mode || "").trim().toLowerCase() === "luminance";
    let ink = 0;
    for (const stop of stops) {
      const amount = luminance ? colorLuma(stop) : colorAlpha(stop);
      if (amount === null) return null;
      if (amount > 0.001) ink = 1;
    }
    return ink;
  }

  /**
   * Luminance of a computed color times its alpha, or null when it is not an rgb.
   *
   * Black is zero. White is one. A transparent stop is zero in either mode.
   * A color this cannot parse is left unread, and the caller keeps the text.
   */
  function colorLuma(color) {
    if (!color) return null;
    const value = String(color).trim().toLowerCase();
    if (value === "transparent") return 0;
    const legacy = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(value);
    if (!legacy) return null;
    const channel = (token) => {
      const n = Number.parseFloat(token);
      if (!Number.isFinite(n)) return null;
      return token.endsWith("%") ? n / 100 : n / 255;
    };
    const red = channel(legacy[1]);
    const green = channel(legacy[2]);
    const blue = channel(legacy[3]);
    const alpha = legacy[4] === undefined ? 1 : alphaOf(legacy[4]);
    if (red === null || green === null || blue === null || alpha === null) return null;
    return (0.2126 * red + 0.7152 * green + 0.0722 * blue) * alpha;
  }

  /**
   * Whether the stacked layers leave the border box empty.
   *
   * The bottom layer is placed as it is. Each layer above uses its operator
   * on that result. A stack of full and empty layers needs no box. A tile
   * that covers only part of the box is sampled where the tile edges cut
   * the box, which is exact for rectangles: the overlap is either a cell or
   * nothing. An operator this cannot read leaves the mask alone.
   */
  function maskStackHides(regions, ops, element) {
    if (regions.every((region) => region.kind !== "rect")) {
      let acc = regions[regions.length - 1].kind === "full" ? 1 : 0;
      for (let i = regions.length - 2; i >= 0; i -= 1) {
        const src = regions[i].kind === "full" ? 1 : 0;
        const next = maskCombine(src, acc, ops[i]);
        if (next === null) return false;
        acc = next;
      }
      return acc === 0;
    }
    const box = paintRect(element);
    if (!box) return false;
    return !maskGridHasInk(regions, ops, box);
  }

  /**
   * Whether any cell of the content box still has ink.
   *
   * The cells are the rectangles the tile edges cut the box into, so each
   * cell is entirely inside a layer or entirely outside it. Ink that lands
   * only in the padding does not cover a glyph. A cell thinner than a pixel
   * is the same slop a mask that misses the box already uses.
   */
  function maskGridHasInk(regions, ops, box) {
    const width = box.width;
    const height = box.height;
    const glyphs = glyphSpan(box);
    const xs = [0, width];
    const ys = [0, height];
    if (glyphs) {
      xs.push(glyphs.left, glyphs.right);
      ys.push(glyphs.top, glyphs.bottom);
    }
    for (const region of regions) {
      if (region.kind !== "rect") continue;
      xs.push(Math.max(0, Math.min(width, region.x)), Math.max(0, Math.min(width, region.x + region.w)));
      ys.push(Math.max(0, Math.min(height, region.y)), Math.max(0, Math.min(height, region.y + region.h)));
    }
    const xEdges = sortedUnique(xs);
    const yEdges = sortedUnique(ys);
    for (let y = 0; y < yEdges.length - 1; y += 1) {
      if (yEdges[y + 1] - yEdges[y] <= 0.5) continue;
      const y0 = yEdges[y];
      const y1 = yEdges[y + 1];
      if (glyphs && (y1 <= glyphs.top + 0.5 || y0 >= glyphs.bottom - 0.5)) continue;
      const cy = (y0 + y1) / 2;
      for (let x = 0; x < xEdges.length - 1; x += 1) {
        if (xEdges[x + 1] - xEdges[x] <= 0.5) continue;
        const x0 = xEdges[x];
        const x1 = xEdges[x + 1];
        if (glyphs && (x1 <= glyphs.left + 0.5 || x0 >= glyphs.right - 0.5)) continue;
        const cx = (x0 + x1) / 2;
        let acc = maskRegionCovers(regions[regions.length - 1], cx, cy) ? 1 : 0;
        for (let i = regions.length - 2; i >= 0; i -= 1) {
          const src = maskRegionCovers(regions[i], cx, cy) ? 1 : 0;
          const next = maskCombine(src, acc, ops[i]);
          if (next === null) return true;
          acc = next;
        }
        if (acc === 1) return true;
      }
    }
    return false;
  }

  /** Whether the point sits in the layer. A full layer covers the box. */
  function maskRegionCovers(region, x, y) {
    if (region.kind === "full") return true;
    if (region.kind !== "rect") return false;
    return x >= region.x && x < region.x + region.w && y >= region.y && y < region.y + region.h;
  }

  /** Sorted edges, with copies that sit on each other collapsed. */
  function sortedUnique(values) {
    const sorted = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    const out = [];
    for (const n of sorted) {
      if (!out.length || n - out[out.length - 1] > 0.01) out.push(n);
    }
    return out;
  }

  /**
   * Stack one mask layer on what is already beneath it.
   *
   * A cell is either empty or covered, which is all a gradient tile can
   * prove. `subtract` is `source-out`: the upper layer outside the result.
   * `destination-out` is the result outside the upper layer. `intersect`,
   * `source-in`, and `destination-in` keep only the overlap: a covered cell
   * is either in or out, so the two Porter-Duff forms are the same. `copy`
   * keeps the upper layer and throws the rest away. `destination-atop` has
   * the same coverage: the result is as opaque as the upper layer, so a
   * window over a full layer is only the window. `source-atop` keeps the
   * lower layer. `clear` keeps nothing. `exclude` and `xor` are the same
   * cancel. `add` and `source-over` keep either. Anything else is left unread.
   */
  function maskCombine(src, dst, op) {
    if (src === null || dst === null) return null;
    const name = String(op || "add").trim().toLowerCase();
    if (name === "clear") return 0;
    if (name === "add" || name === "source-over" || name === "destination-over") return src || dst ? 1 : 0;
    if (name === "subtract" || name === "source-out") return src && !dst ? 1 : 0;
    if (name === "destination-out") return dst && !src ? 1 : 0;
    if (name === "intersect" || name === "source-in" || name === "destination-in") return src && dst ? 1 : 0;
    if (name === "copy" || name === "destination-atop") return src ? 1 : 0;
    if (name === "destination" || name === "source-atop") return dst ? 1 : 0;
    if (name === "exclude" || name === "xor") return src === dst ? 0 : 1;
    return null;
  }

  /** A computed mask longhand, preferring the prefixed value Chrome fills in. */
  function maskValue(style, prefixed, plain) {
    const first = style[prefixed];
    if (first && first !== "none") return first;
    const second = style[plain];
    return second && second !== "none" ? second : "";
  }

  /** A mask size in pixels, or null when it depends on a box this does not have. */
  function maskExtent(token, area) {
    if (!token) return null;
    if (token.endsWith("%")) {
      const n = Number.parseFloat(token);
      if (!Number.isFinite(n)) return null;
      if (Math.abs(n) <= 0.001) return 0;
      if (area === null) return null;
      return (area * n) / 100;
    }
    if (token.endsWith("px")) return cssPx(token);
    return null;
  }

  /**
   * Where a mask image's edge sits, relative to the border box.
   *
   * A percentage is a fraction of the positioning area minus the image,
   * which is how `100%` parks the image on the far edge. `calc()` adds and
   * subtracts those same lengths, so `calc(100% - 8px)` is 8px in from
   * that edge and `calc(50% + 10px)` is 10px past the center.
   */
  function maskOffset(token, area, image) {
    if (!token) return null;
    const calc = /^calc\(\s*([\s\S]+)\s*\)$/i.exec(String(token).trim());
    if (calc) return positionCalc(calc[1], area, image);
    const name = token.toLowerCase();
    if (name === "left" || name === "top") return 0;
    if (name === "center") {
      if (area === null || image === null) return null;
      return (area - image) / 2;
    }
    if (name === "right" || name === "bottom") {
      if (area === null || image === null) return null;
      return area - image;
    }
    if (token.endsWith("%")) {
      if (area === null || image === null) return null;
      const n = Number.parseFloat(token);
      if (!Number.isFinite(n)) return null;
      return ((area - image) * n) / 100;
    }
    if (token.endsWith("px")) return cssPx(token);
    return null;
  }

  /**
   * A sum of percentages and pixel lengths for a position.
   *
   * The percentage is of `(area - image)`, the same basis a bare percentage
   * uses. Anything else — an em the engine has not resolved, a nested
   * function — is left alone.
   */
  function positionCalc(body, area, image) {
    if (area === null || image === null) return null;
    const basis = area - image;
    const parts = String(body).match(/[+-]?[^+-]+/g);
    if (!parts || !parts.length) return null;
    let total = 0;
    for (const raw of parts) {
      const part = raw.trim();
      if (!part) continue;
      const sign = part.startsWith("-") ? -1 : 1;
      const term = part.replace(/^[+-]\s*/, "").trim();
      let value = null;
      if (/^0([a-z%]+)?$/i.test(term)) value = 0;
      else if (term.endsWith("%")) {
        const pct = Number.parseFloat(term);
        value = Number.isFinite(pct) ? (basis * pct) / 100 : null;
      } else if (term.endsWith("px")) value = cssPx(term);
      if (value === null || !Number.isFinite(value)) return null;
      total += sign * value;
    }
    return total;
  }

  function overflowClips(style) {
    const clips = (value) => value === "hidden" || value === "clip";
    return clips(style.overflowX) && clips(style.overflowY);
  }

  /** `rect()` whose box is at most a pixel in both directions. */
  function clipHides(clip) {
    if (!clip || clip === "auto") return false;
    const match = /^rect\(\s*([-\d.]+)px[\s,]+([-\d.]+)px[\s,]+([-\d.]+)px[\s,]+([-\d.]+)px\s*\)$/.exec(clip);
    if (!match) return false;
    const top = Number(match[1]);
    const right = Number(match[2]);
    const bottom = Number(match[3]);
    const left = Number(match[4]);
    return Math.abs(right - left) <= 1 && Math.abs(bottom - top) <= 1;
  }

  /**
   * A clip-path that leaves nothing painted.
   *
   * `inset(50%)` closes on the percentages. A corner radius does not open it
   * again: `inset(50% round 8px)` is the same blank box, and an empty
   * `rect()` or `xywh()` computes to an inset that has already closed, round
   * corner included. An inset that still leaves a window stays, rounded or
   * not. `circle(0)` and `ellipse(0px 0px)` are points. A circle or an
   * ellipse parked off the box paints nothing, and so does a polygon, a
   * `shape()`, or a `path()` whose filled region misses the glyphs. The fill
   * rule decides that region. Nonzero keeps two opposite halves that do not
   * overlap, even when a curve joins them and their signed areas sum to
   * nothing. Evenodd cancels a shape traced twice, bow included, and a hole
   * that covers the glyphs. Padding and border hold no glyphs, so a path, a
   * shape, a polygon, a circle, an ellipse, or an inset
   * that meets only that rim paints nothing, whichever fill rule it uses. A
   * `url(#id)` clip uses `clip-rule` the same way. It hides when every shape
   * in that SVG clip has no fill on the box: a point, a line, an open path,
   * or text with no glyphs. Anything this cannot read stays.
   */
  function clipPathHides(clipPath, element) {
    if (!clipPath || clipPath === "none") return false;
    const value = clipPath.trim();
    if (/^inset\(/i.test(value)) return insetHides(value, element);
    if (/^circle\(/i.test(value)) return radialHides(value, element, "circle");
    if (/^ellipse\(/i.test(value)) return radialHides(value, element, "ellipse");
    if (/^path\(/i.test(value)) return pathHides(value, element);
    if (/^shape\(/i.test(value)) return shapeHides(value, element);
    if (/^url\(/i.test(value)) return svgClipUrlHides(value, element);
    return polygonHides(value, element);
  }

  /**
   * The border box a clip or a mask is resolved against.
   *
   * A generated label sets `paintBoxOverride` to its own box for the call
   * that reads it. The host is a different rectangle, and a shape that
   * misses the label can still land inside the host.
   */
  function paintRect(element) {
    if (paintBoxOverride && paintBoxOverride.width > 0 && paintBoxOverride.height > 0) return paintBoxOverride;
    const rect = element && typeof element.getBoundingClientRect === "function" ? element.getBoundingClientRect() : null;
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
    const style = typeof getComputedStyle === "function" ? getComputedStyle(element) : null;
    const edge = (value) => cssPx(value) ?? 0;
    return {
      x: rect.x,
      y: rect.y,
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
      borderLeft: style ? edge(style.borderLeftWidth) : 0,
      borderRight: style ? edge(style.borderRightWidth) : 0,
      borderTop: style ? edge(style.borderTopWidth) : 0,
      borderBottom: style ? edge(style.borderBottomWidth) : 0,
      contentLeft: style ? edge(style.borderLeftWidth) + edge(style.paddingLeft) : 0,
      contentRight: style ? edge(style.borderRightWidth) + edge(style.paddingRight) : 0,
      contentTop: style ? edge(style.borderTopWidth) + edge(style.paddingTop) : 0,
      contentBottom: style ? edge(style.borderBottomWidth) + edge(style.paddingBottom) : 0,
    };
  }

  /** The border box, or null when the element has nothing to cover. */
  function elementBox(element) {
    return paintRect(element);
  }

  /** Whether a filled box misses the reference rectangle. */
  function boxMisses(minX, minY, maxX, maxY, width, height) {
    return maxX <= 0.5 || minX >= width - 0.5 || maxY <= 0.5 || minY >= height - 0.5;
  }

  /**
   * The content box inside a border box, where the glyphs sit.
   *
   * Padding and border are empty of text. A clip or a mask that meets only
   * that rim still leaves the line with no ink. No inset means the border
   * box itself.
   */
  function glyphSpan(rect) {
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
    const left = rect.contentLeft || 0;
    const top = rect.contentTop || 0;
    const right = rect.width - (rect.contentRight || 0);
    const bottom = rect.height - (rect.contentBottom || 0);
    if (!(right - left > 0.5) || !(bottom - top > 0.5)) {
      return { left: 0, top: 0, right: rect.width, bottom: rect.height };
    }
    return { left, top, right, bottom };
  }

  /**
   * The content box in a clip's own units.
   *
   * Pixel clips share the border box. Percentage clips use 0–100 on that
   * same box. Null when there is no box to measure, which leaves the caller
   * on the whole reference rectangle.
   */
  function glyphSpanIn(rect, width, height) {
    if (!rect || !(width > 0) || !(height > 0)) return null;
    const glyphs = glyphSpan(rect);
    if (!glyphs) return null;
    if (width === rect.width && height === rect.height) return glyphs;
    if (!(rect.width > 0) || !(rect.height > 0)) return null;
    return {
      left: (glyphs.left / rect.width) * width,
      top: (glyphs.top / rect.height) * height,
      right: (glyphs.right / rect.width) * width,
      bottom: (glyphs.bottom / rect.height) * height,
    };
  }

  /**
   * Whether a painted rectangle misses the glyphs.
   *
   * The border box includes the padding. A circle, an inset window, or the
   * bounds of a curve can sit in that rim and still miss every glyph. No
   * measured box falls back to the reference rectangle.
   */
  function regionMissesGlyphs(minX, minY, maxX, maxY, rect, width, height) {
    const spaceW = width ?? rect.width;
    const spaceH = height ?? rect.height;
    const glyphs = glyphSpanIn(rect, spaceW, spaceH);
    if (!glyphs) return boxMisses(minX, minY, maxX, maxY, spaceW, spaceH);
    return maxX <= glyphs.left + 0.5 || minX >= glyphs.right - 0.5 || maxY <= glyphs.top + 0.5 || minY >= glyphs.bottom - 0.5;
  }

  /** A clip position, in pixels of one axis. */
  function clipAnchor(token, size) {
    if (!token) return null;
    const name = token.toLowerCase();
    if (name === "center") return size / 2;
    if (name === "left" || name === "top") return 0;
    if (name === "right" || name === "bottom") return size;
    if (token.endsWith("%")) {
      const n = Number.parseFloat(token);
      return Number.isFinite(n) ? (size * n) / 100 : null;
    }
    if (token.endsWith("px")) return cssPx(token);
    return null;
  }

  /**
   * A circle or ellipse that leaves nothing painted.
   *
   * A zero radius is a point, or a line when only one axis is zero. A
   * positive radius centered on the box still covers it. One parked off the
   * box, such as `circle(8px at -400px 10px)`, does not. One that sits in the
   * padding, such as `circle(12px at 12px 12px)` on a padded line, misses the
   * glyphs the same way. The disk is what gets asked, so a circle whose
   * square reaches the line and whose curve does not still paints nothing.
   * A radius that was left off is `closest-side`: the
   * distance from the center to the nearest side, so `circle(at 12px 12px)`
   * on a padded line is that same padding dot and `circle(at 50% 50%)` still
   * covers the line. `farthest-side` is the far edge. A radius this cannot
   * place is left alone.
   */
  function radialHides(value, element, kind) {
    const circle = kind === "circle";
    const side = circle
      ? /^circle\(\s*(?:(closest-side|farthest-side)\s+)?(?:at\s+(\S+)(?:\s+(\S+))?)?\s*\)$/i.exec(value.trim())
      : /^ellipse\(\s*(?:(closest-side|farthest-side)\s+)?(?:at\s+(\S+)(?:\s+(\S+))?)?\s*\)$/i.exec(value.trim());
    if (side) return sideRadiusHides(side[1], side[2], side[3], element, circle);
    const match = circle
      ? /^circle\(\s*([+-]?[\d.]+)(px|%)(?:\s+at\s+(\S+)(?:\s+(\S+))?)?\s*\)$/i.exec(value.trim())
      : /^ellipse\(\s*([+-]?[\d.]+)(px|%)\s+([+-]?[\d.]+)(px|%)(?:\s+at\s+(\S+)(?:\s+(\S+))?)?\s*\)$/i.exec(value.trim());
    if (!match) return false;
    const rx = Number.parseFloat(match[1]);
    const ry = circle ? rx : Number.parseFloat(match[3]);
    if (!(rx > 0) || !(ry > 0)) return true;
    const atX = circle ? match[3] : match[5];
    const atY = circle ? match[4] : match[6];
    if (!atX) return false;
    const rect = elementBox(element);
    if (!rect) return false;
    const rxPx = match[2] === "%" ? (rect.width * rx) / 100 : rx;
    const ryUnit = circle ? match[2] : match[4];
    const ryPx = ryUnit === "%" ? (rect.height * ry) / 100 : ry;
    const cx = clipAnchor(atX, rect.width);
    const cy = clipAnchor(atY || "center", rect.height);
    if (cx === null || cy === null || rxPx === null || ryPx === null) return false;
    return radialDiskMisses(cx, cy, rxPx, ryPx, rect);
  }

  /**
   * Whether a circle or an ellipse misses the glyphs.
   *
   * The square around the disk is larger than the disk. A corner of that
   * square can enter the line while every glyph stays outside the curve.
   * The closest point of the glyph box decides: farther than the radius
   * means the curve never arrives.
   */
  function radialDiskMisses(cx, cy, rx, ry, rect) {
    const glyphs = glyphSpan(rect);
    const box = glyphs
      ? { x0: glyphs.left, y0: glyphs.top, x1: glyphs.right, y1: glyphs.bottom }
      : { x0: 0, y0: 0, x1: rect.width, y1: rect.height };
    const range = ellipseRange(cx, cy, rx, ry, box);
    if (!range) return false;
    return range.min > 1 + 0.5 / Math.max(rx, ry);
  }

  /**
   * A circle or ellipse whose radius is a side of the reference box.
   *
   * The omitted radius is `closest-side`. For a circle that is the nearest
   * of the four sides. For an ellipse each axis uses its own nearest side,
   * so `ellipse(at 12px 12px)` is a 12 by 12 dot in the padding. The
   * position that was left off is the center. `farthest-side` uses the far
   * edge instead. A center this cannot place is left alone.
   */
  function sideRadiusHides(keyword, atX, atY, element, circle) {
    const rect = elementBox(element);
    if (!rect) return false;
    const cx = clipAnchor(atX || "center", rect.width);
    const cy = clipAnchor(atY || "center", rect.height);
    if (cx === null || cy === null) return false;
    const far = (keyword || "closest-side").toLowerCase() === "farthest-side";
    const axis = (here, size) => (far ? Math.max(here, size - here) : Math.min(here, size - here));
    const hx = axis(cx, rect.width);
    const hy = axis(cy, rect.height);
    const rx = circle ? (far ? Math.max(hx, hy) : Math.min(hx, hy)) : hx;
    const ry = circle ? rx : hy;
    if (!(rx > 0) || !(ry > 0)) return true;
    return radialDiskMisses(cx, cy, rx, ry, rect);
  }

  /**
   * Whether an `inset()` leaves no window.
   *
   * The round corner is a radius on that window, not a new one. Stripping
   * it leaves the same four offsets. Either axis closing leaves no ink.
   * `inset(50%)` closes both; `inset(50% 0)` closes only the block axis.
   * `inset(8% round 8px)` still has a window. A pixel inset closes when the
   * offsets eat the border box, which is how `inset(40px)` blanks a line
   * and `inset(4px)` does not. A window that remains on the border box but
   * sits only in the padding, such as `inset(0px 0px 0px 340px)` beside a
   * narrow line, leaves the glyphs blank. `calc(100% - 30px)` is that same
   * length once the percentage is the reference box: a rect and an xywh
   * come back from the engine as that inset.
   */
  function insetHides(clipPath, element) {
    const match = /^inset\(\s*([\s\S]*)\)$/i.exec(clipPath.trim());
    if (!match) return false;
    const roundAt = match[1].search(/\sround\b/i);
    const body = (roundAt >= 0 ? match[1].slice(0, roundAt) : match[1]).trim();
    const parts = insetEdges(body);
    if (parts.length < 1 || parts.length > 4) return false;
    // A bare `0` computes to `0px`. Percentages close on their own sum.
    const n = parts.map(insetPercent);
    if (n.every((part) => part !== null)) {
      const top = n[0];
      const right = n.length > 1 ? n[1] : n[0];
      const bottom = n.length > 2 ? n[2] : n[0];
      const left = n.length > 3 ? n[3] : right;
      if (top + bottom >= 100 || left + right >= 100) return true;
      const rect = paintRect(element);
      if (!rect || !(rect.width > 0) || !(rect.height > 0)) return false;
      return insetWindowMisses(
        (rect.height * top) / 100,
        (rect.width * right) / 100,
        (rect.height * bottom) / 100,
        (rect.width * left) / 100,
        rect,
      );
    }
    const rect = paintRect(element);
    const boxW = rect && rect.width > 0 ? rect.width : null;
    const boxH = rect && rect.height > 0 ? rect.height : null;
    if (boxW === null || boxH === null) return false;
    const topT = parts[0];
    const rightT = parts.length > 1 ? parts[1] : parts[0];
    const bottomT = parts.length > 2 ? parts[2] : parts[0];
    const leftT = parts.length > 3 ? parts[3] : rightT;
    const along = (token, axis) => insetLength(token, axis);
    const top = along(topT, boxH);
    const bottom = along(bottomT, boxH);
    const left = along(leftT, boxW);
    const right = along(rightT, boxW);
    if (top === null || bottom === null || left === null || right === null) return false;
    if (top + bottom >= boxH - 0.5 || left + right >= boxW - 0.5) return true;
    return insetWindowMisses(top, right, bottom, left, rect);
  }

  /** Whether the inset window that remains misses the glyphs. */
  function insetWindowMisses(top, right, bottom, left, rect) {
    const winLeft = left;
    const winTop = top;
    const winRight = rect.width - right;
    const winBottom = rect.height - bottom;
    if (winRight - winLeft <= 0.5 || winBottom - winTop <= 0.5) return true;
    return regionMissesGlyphs(winLeft, winTop, winRight, winBottom, rect);
  }

  /**
   * A polygon whose points enclose nothing.
   *
   * `polygon(0px 0px, 0px 0px, 0px 0px)` is a point. The same point written
   * in percentages, and a collinear run such as `polygon(0% 0%, 100% 0%, 0% 0%)`,
   * enclose nothing either. Area is compared in one unit: pixels keep the
   * one-pixel slop, percentages hide only a true zero, so a polygon that
   * covers its box stays. A polygon with area that sits entirely off the box
   * paints nothing. The bounding box is not the fill: a nonzero hole whose
   * frame sits outside the glyphs paints nothing, and evenodd does the same.
   * Either fill rule asks about the glyphs, so a band that meets only the
   * padding still paints nothing. Mixed units that are not all zero are left
   * alone.
   */
  function polygonHides(clipPath, element) {
    const match = /^polygon\(\s*(?:(nonzero|evenodd)\s*,\s*)?(.+)\)$/i.exec(clipPath.trim());
    if (!match) return false;
    const rule = (match[1] || "nonzero").toLowerCase();
    const points = [];
    let unit = null;
    for (const part of match[2].split(",")) {
      const bits = part.trim().split(/\s+/);
      if (bits.length < 2) return false;
      const x = clipCoord(bits[0]);
      const y = clipCoord(bits[1]);
      if (!x || !y) return false;
      for (const coord of [x, y]) {
        if (coord.n === 0) continue;
        if (unit === null) unit = coord.unit;
        else if (unit !== coord.unit) return false;
      }
      points.push([x.n, y.n]);
    }
    if (points.length < 3) return true;
    let area = 0;
    for (let i = 0; i < points.length; i += 1) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      area += x1 * y2 - x2 * y1;
    }
    const span = Math.abs(area);
    if (span <= (unit === "%" ? 1e-6 : 1)) return true;
    // The ring is the fill, not the box around it. A rectangle traced twice
    // has a box and a signed area, and still paints nothing: every crossing
    // is even. A hole does the same when the glyphs sit in the unpainted part.
    const ring = points.slice();
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
    const rect = elementBox(element);
    if (unit === "%") return fillRingsMiss([ring], rule, 100, 100, glyphSpanIn(rect, 100, 100), typeRun(element, 100));
    if (!rect) return false;
    return fillRingsMiss([ring], rule, rect.width, rect.height, glyphSpan(rect), typeRun(element, rect.width));
  }

  /**
   * A `shape()` whose filled region misses the box.
   *
   * `shape(from 0px 0px, line to 0px 0px, close)` is a point. A curve, a
   * smooth, or an arc is the same point when every control sits on it, and
   * a zero radius is a line. The bow of a curve or an arc is part of the
   * shape: one that covers the line stays, and one whose whole bow misses
   * the box paints nothing. A curve whose controls sit on the chord is the
   * chord, so it joins the lines. A bow is part of the outline too, so the
   * fill rule is asked of that outline. Evenodd cancels a repeated outline,
   * bowed or not, and a hole over the glyphs. Nonzero keeps two opposite
   * halves that do not overlap, even when a bow closes each one and their
   * signed areas sum to nothing. A band that meets only the padding paints
   * nothing, for either fill rule.
   */
  function shapeHides(clipPath, element) {
    const match = /^shape\(\s*([\s\S]*)\)$/i.exec(clipPath.trim());
    if (!match) return false;
    const rule = /^(nonzero|evenodd)\b/i.exec(match[1].trim())?.[1].toLowerCase() || "nonzero";
    const body = match[1].trim().replace(/^(?:nonzero|evenodd)\s*,?\s*/i, "");
    const tokens = body.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:px|%)?|[a-zA-Z]+/gi);
    if (!tokens || tokens[0]?.toLowerCase() !== "from") return false;
    const command = new Set(["close", "line", "move", "hline", "vline", "curve", "smooth", "arc"]);
    let i = 1;
    let unit = null;
    const take = () => {
      const token = tokens[i++];
      if (!token) return null;
      const parsed = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(px|%)?$/i.exec(token);
      if (!parsed) return null;
      const n = Number(parsed[1]);
      if (!Number.isFinite(n)) return null;
      const part = { n, unit: parsed[2] === "%" ? "%" : "px" };
      if (part.n !== 0) {
        if (unit === null) unit = part.unit;
        else if (unit !== part.unit) return null;
      }
      return part;
    };
    const originX = take();
    const originY = take();
    if (!originX || !originY) return false;
    let x = originX.n;
    let y = originY.n;
    let sx = x;
    let sy = y;
    let area = 0;
    let open = true;
    // The control a following smooth reflects. A line clears it, so the
    // reflection is the point the pen is on.
    let prevCurve = false;
    let ctrlX = x;
    let ctrlY = y;
    let minX = x;
    let maxX = x;
    let minY = y;
    let maxY = y;
    // A nonzero arc is decided by the bow's bounds. An evenodd arc stays on
    // the outline, so a shape traced twice can cancel.
    let curved = false;
    const rings = [];
    let ring = [[x, y]];
    const markBox = (px, py) => {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    };
    const lineTo = (nx, ny) => {
      area += x * ny - nx * y;
      x = nx;
      y = ny;
      markBox(x, y);
      if (ring) ring.push([x, y]);
    };
    const bendTo = (points) => {
      for (const [px, py] of points) {
        markBox(px, py);
        if (ring) ring.push([px, py]);
      }
      const end = points[points.length - 1];
      x = end[0];
      y = end[1];
    };
    const point = (rel) => {
      const px = take();
      const py = take();
      if (!px || !py) return null;
      return { x: rel ? x + px.n : px.n, y: rel ? y + py.n : py.n };
    };
    const clearCurve = () => {
      prevCurve = false;
    };
    while (i < tokens.length) {
      const cmd = tokens[i++].toLowerCase();
      if (!command.has(cmd)) return false;
      if (cmd === "close") {
        lineTo(sx, sy);
        open = false;
        clearCurve();
        continue;
      }
      const how = tokens[i++]?.toLowerCase();
      if (how !== "to" && how !== "by") return false;
      const rel = how === "by";
      if (cmd === "hline" || cmd === "vline") {
        const part = take();
        if (!part) return false;
        if (cmd === "hline") lineTo(rel ? x + part.n : part.n, y);
        else lineTo(x, rel ? y + part.n : part.n);
        clearCurve();
        continue;
      }
      if (cmd === "line" || cmd === "move") {
        const next = point(rel);
        if (!next) return false;
        if (cmd === "move") {
          if (open) lineTo(sx, sy);
          if (ring && ring.length) rings.push(ring);
          x = next.x;
          y = next.y;
          markBox(x, y);
          sx = x;
          sy = y;
          ring = [[x, y]];
          open = true;
        } else {
          lineTo(next.x, next.y);
        }
        clearCurve();
        continue;
      }
      if (cmd === "curve" || cmd === "smooth") {
        const next = point(rel);
        if (!next) return false;
        let c1 = null;
        let c2 = null;
        const keyword = tokens[i]?.toLowerCase();
        if (keyword === "with" || keyword === "using") {
          i += 1;
          c1 = point(rel);
          if (!c1) return false;
          const follow = tokens[i];
          if (follow && !command.has(follow.toLowerCase())) {
            c2 = point(rel);
            if (!c2) return false;
          }
        }
        if (cmd === "smooth") {
          const rx = prevCurve ? 2 * x - ctrlX : x;
          const ry = prevCurve ? 2 * y - ctrlY : y;
          if (c1 && !c2) {
            c2 = c1;
            c1 = { x: rx, y: ry };
          } else if (!c1) {
            c1 = { x: rx, y: ry };
          }
        }
        const flatControls = [];
        if (c1) flatControls.push(c1);
        if (c2) flatControls.push(c2);
        // A control on the chord adds no bow. The curve is the line, and the
        // fill rule of the outline still applies.
        if (
          flatControls.length > 0 &&
          flatControls.every((control) => pointOnChord(control.x, control.y, x, y, next.x, next.y))
        ) {
          lineTo(next.x, next.y);
          clearCurve();
          continue;
        }
        // The bow joins the outline. The fill rule still decides, so a shape
        // traced twice cancels and two opposite halves both stay.
        const startX = x;
        const startY = y;
        if (c2) {
          ctrlX = c2.x;
          ctrlY = c2.y;
          bendTo(cubicSamples(startX, startY, c1.x, c1.y, c2.x, c2.y, next.x, next.y));
        } else if (c1) {
          ctrlX = c1.x;
          ctrlY = c1.y;
          bendTo(quadSamples(startX, startY, c1.x, c1.y, next.x, next.y));
        } else {
          return false;
        }
        prevCurve = true;
        continue;
      }
      const next = point(rel);
      if (!next) return false;
      if (tokens[i]?.toLowerCase() !== "of") return false;
      i += 1;
      const radius = take();
      if (!radius) return false;
      let radiusY = radius;
      const second = tokens[i];
      if (second && !command.has(second.toLowerCase()) && /^[-+]?(?:\d|\.)/.test(second)) {
        radiusY = take();
        if (!radiusY) return false;
      }
      let large = false;
      let sweep = true;
      let phi = 0;
      while (i < tokens.length && !command.has(tokens[i].toLowerCase())) {
        const word = tokens[i].toLowerCase();
        if (word === "large") {
          large = true;
          i += 1;
          continue;
        }
        if (word === "small") {
          large = false;
          i += 1;
          continue;
        }
        if (word === "cw") {
          sweep = true;
          i += 1;
          continue;
        }
        if (word === "ccw") {
          sweep = false;
          i += 1;
          continue;
        }
        if (word === "rotate") {
          i += 1;
          const angle = take();
          if (!angle) return false;
          phi = angle.n;
          continue;
        }
        if (word === "deg" || word === "rad" || word === "grad" || word === "turn") {
          i += 1;
          continue;
        }
        break;
      }
      // A zero radius is the line between the endpoints. A real arc is the
      // bow of the sweep, and the bow joins the outline. Evenodd can then
      // cancel a shape traced twice, and a single bow that covers the line
      // stays.
      if (Math.abs(radius.n) > 1e-6 || Math.abs(radiusY.n) > 1e-6) {
        markArcExtent(x, y, radius.n, radiusY.n, phi, large, sweep, next.x, next.y, markBox);
        const piece = arcShoelace(x, y, radius.n, radiusY.n, phi, large, sweep, next.x, next.y);
        if (piece === null) lineTo(next.x, next.y);
        else if (rule === "evenodd") {
          area += piece;
          bendTo(arcSamples(x, y, radius.n, radiusY.n, phi, large, sweep, next.x, next.y));
        } else {
          curved = true;
          ring = null;
          area += piece;
          x = next.x;
          y = next.y;
          markBox(x, y);
        }
        clearCurve();
        continue;
      }
      lineTo(next.x, next.y);
      clearCurve();
    }
    if (open) lineTo(sx, sy);
    if (ring && ring.length) rings.push(ring);
    const rect = elementBox(element);
    if (!curved) {
      if (unit === "%") return fillRingsMiss(rings, rule, 100, 100, glyphSpanIn(rect, 100, 100), typeRun(element, 100));
      if (!rect) return false;
      return fillRingsMiss(rings, rule, rect.width, rect.height, glyphSpan(rect), typeRun(element, rect.width));
    }
    const span = Math.abs(area);
    if (unit === "%") {
      if (span <= 1e-6) return true;
      if (!rect) return boxMisses(minX, minY, maxX, maxY, 100, 100);
      return regionMissesGlyphs(minX, minY, maxX, maxY, rect, 100, 100);
    }
    if (span <= 1) return true;
    if (!rect) return false;
    return regionMissesGlyphs(minX, minY, maxX, maxY, rect);
  }

  /**
   * A `path()` whose filled region misses the box.
   *
   * `path("M 0 0 Z")` is a point. A path of lines with no area is the same.
   * A curve encloses ink only when its controls leave the chord, so a cubic,
   * a quadratic, or a smooth curve that sits on one point is blank, and one
   * that bows around the line stays. An arc with a zero radius is that same
   * line. A curve whose controls sit on the chord is that line too. A bow is
   * part of the outline, so the fill rule is asked of the outline and not of
   * the signed area: nonzero keeps two opposite halves that do not overlap,
   * even when each is closed by a cubic that leaves the chord, and evenodd
   * cancels a shape traced twice or a hole over the glyphs. A fill that meets
   * only the padding paints nothing. An arc this cannot measure is left alone.
   */
  function pathHides(clipPath, element) {
    const match = /^path\(\s*(?:(nonzero|evenodd)\s*,\s*)?["']([^"']*)["']\s*\)$/i.exec(clipPath.trim());
    if (!match) return false;
    const rule = (match[1] || "nonzero").toLowerCase();
    const data = match[2];
    const area = svgPathArea(data);
    if (area === null) return false;
    if (lastPathRings) {
      const rect = elementBox(element);
      if (!rect) return Math.abs(area) <= 1e-4;
      return fillRingsMiss(lastPathRings, rule, rect.width, rect.height, glyphSpan(rect), typeRun(element, rect.width));
    }
    if (rule === "evenodd" && evenOddHides(data, element)) return true;
    if (Math.abs(area) <= 1e-4) return true;
    return pathBoundsMiss(data, element);
  }

  /** Whether an evenodd path leaves no filled subpath on the box. */
  function evenOddHides(data, element) {
    const subs = String(data)
      .split(/(?=[Mm])/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (!subs.length || subs.some((part) => !/^[Mm]/.test(part))) return false;
    const counts = new Map();
    for (const sub of subs) {
      const key = sub.replace(/\s+/g, " ").trim().toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const left = [];
    for (const [key, count] of counts) {
      if (count % 2) left.push(key);
    }
    if (!left.length) return true;
    for (const sub of left) {
      const area = svgPathArea(sub);
      if (area === null || (Math.abs(area) > 1e-4 && !pathBoundsMiss(sub, element))) return false;
    }
    return true;
  }

  /**
   * Whether the path just measured sits entirely off `element`.
   *
   * The bounds are the curve that is painted, and the bow of an arc. A
   * control the curve does not reach is not part of it, so a bow that stays
   * off the box paints nothing even when a control sits on the line. A bow
   * that reaches the box stays. A path of lines is decided by its fill
   * instead, before this is asked.
   */
  function pathBoundsMiss(data, element) {
    const bounds = lastPathBounds;
    if (!bounds || !Number.isFinite(bounds.minX)) return false;
    const rect = elementBox(element);
    if (!rect) return false;
    return regionMissesGlyphs(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, rect);
  }

  /**
   * A `url(#id)` clip whose SVG shapes enclose nothing.
   *
   * The reference is the `<clipPath>` in this document, including one the
   * host can see from inside a shadow. A zero-size rect is a point. A rect
   * inside a group, a `<use>` of that rect, a scale that flattens it, or a
   * shape parked off the element paints no glyphs. A rect that still covers
   * the line stays. A shape this cannot measure stays too.
   */
  function svgClipUrlHides(clipPath, element) {
    const match = /^url\(\s*["']?([^"')]+)["']?\s*\)$/i.exec(clipPath.trim());
    if (!match || !element) return false;
    const hash = match[1].lastIndexOf("#");
    if (hash < 0) return false;
    let id = match[1].slice(hash + 1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // The fragment is already the id.
    }
    if (!id) return false;
    const target = svgClipTarget(element, id);
    if (!target) return false;
    return svgClipEmpty(target, element);
  }

  function svgClipTarget(element, id) {
    const doc = element.ownerDocument;
    const inDoc = doc?.getElementById?.(id);
    if (inDoc) return inDoc;
    const root = typeof element.getRootNode === "function" ? element.getRootNode() : null;
    if (root && root !== doc && typeof root.getElementById === "function") return root.getElementById(id);
    return null;
  }

  /**
   * Whether every shape under `node` misses `element`.
   *
   * A `<g>` or an `<a>` paints nothing into a CSS clip. The engine does not
   * draw those children, so the group misses even when a shape inside it
   * would cover the line. An empty `<clipPath>` is left alone: there is
   * nothing to measure, and the clip is not a point.
   */
  function svgClipEmpty(node, element) {
    const tag = (node.localName || "").toLowerCase();
    if (tag === "g" || tag === "a") return true;
    if (tag === "clippath") {
      const kids = [];
      for (const child of node.children) {
        const name = (child.localName || "").toLowerCase();
        if (name === "title" || name === "desc" || name === "metadata") continue;
        kids.push(child);
      }
      if (!kids.length) return false;
      for (const child of kids) {
        if (!svgClipEmpty(child, element)) return false;
      }
      return true;
    }
    return svgShapeMisses(node, element);
  }

  /** The clip's coordinate space: the element's box, or the unit box. */
  function svgClipSpace(node, element) {
    let current = node;
    while (current) {
      if ((current.localName || "").toLowerCase() === "clippath") {
        const units = (current.getAttribute("clipPathUnits") || "userSpaceOnUse").toLowerCase();
        if (units === "objectboundingbox") return { width: 1, height: 1 };
        break;
      }
      current = current.parentElement;
    }
    const rect = paintRect(element);
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
    return { width: rect.width, height: rect.height };
  }

  /**
   * The clip space in pixels of the border box.
   *
   * User space is already that box. An object-bounding-box clip counts the
   * box as 1 by 1, so a half-pixel test there is half the element and a
   * band over the glyphs looks empty. The scale puts those numbers into
   * the same pixels the rest of a clip uses. No box to measure leaves the
   * clip in its own units.
   */
  function svgClipPixels(node, element) {
    const space = svgClipSpace(node, element);
    if (!space) return null;
    const rect = paintRect(element);
    const same =
      rect &&
      Math.abs(space.width - rect.width) <= 0.5 &&
      Math.abs(space.height - rect.height) <= 0.5;
    if (!rect || same || !(space.width > 0) || !(space.height > 0)) {
      return { sx: 1, sy: 1, width: space.width, height: space.height };
    }
    return {
      sx: rect.width / space.width,
      sy: rect.height / space.height,
      width: rect.width,
      height: rect.height,
    };
  }

  /**
   * The clip rule of an SVG shape.
   *
   * `clip-rule` on the shape wins, then one on an ancestor inside the
   * clipPath. A stylesheet sets the same property. The initial value is
   * nonzero, which is what a shape with neither uses.
   */
  function svgClipRule(node) {
    let current = node;
    while (current) {
      const attr = String(current.getAttribute?.("clip-rule") || "").trim().toLowerCase();
      if (attr === "evenodd" || attr === "nonzero") return attr;
      if ((current.localName || "").toLowerCase() === "clippath") break;
      current = current.parentElement;
    }
    if (typeof getComputedStyle === "function") {
      const value = String(getComputedStyle(node).clipRule || "").trim().toLowerCase();
      if (value === "evenodd" || value === "nonzero") return value;
    }
    return "nonzero";
  }

  /**
   * Transform list from `node` out through the clipPath, in user space.
   *
   * The clip paints the shape's own transform and then the transform on the
   * `<clipPath>`. Each matrix is that local transform, not the transform to
   * the screen. An empty list is the identity. Null means a transform this
   * cannot read, and the caller leaves the shape to the box test.
   */
  function svgUserMatrices(node) {
    const matrices = [];
    let current = node;
    while (current) {
      const tag = (current.localName || "").toLowerCase();
      const list = current.transform && current.transform.baseVal;
      if (list && list.numberOfItems > 0) {
        for (let i = 0; i < list.numberOfItems; i += 1) {
          let matrix = null;
          try {
            matrix = list.getItem(i).matrix;
          } catch {
            return null;
          }
          if (!matrix) return null;
          matrices.push(matrix);
        }
      }
      if (tag === "clippath") break;
      current = current.parentElement;
    }
    return matrices;
  }

  /** One point through `matrices`, which are already in user-space order. */
  function svgUserPoint(x, y, matrices) {
    let px = x;
    let py = y;
    for (const matrix of matrices) {
      const nx = matrix.a * px + matrix.c * py + matrix.e;
      const ny = matrix.b * px + matrix.d * py + matrix.f;
      px = nx;
      py = ny;
    }
    return [px, py];
  }

  /**
   * Whether the fill rule leaves `node` with no paint on `element`.
   *
   * Null when a transform or an arc cannot be read, so the box test still
   * decides. A path keeps the rings the walk built, and a bow is flattened
   * into that outline. A polygon uses its point list. Opposite halves whose
   * signed areas cancel still paint, and `clip-rule: evenodd` cancels a
   * shape traced twice or a hole over the glyphs. The fill is asked of the
   * glyphs, so a shape that meets only the padding paints nothing.
   */
  function svgFillMiss(node, element) {
    const tag = (node.localName || "").toLowerCase();
    const matrices = svgUserMatrices(node);
    if (!matrices) return null;
    const pixels = svgClipPixels(node, element);
    if (!pixels) return null;
    let rings = null;
    if (tag === "path") {
      const area = svgPathArea(node.getAttribute("d") || "");
      if (area === null || !lastPathRings) return null;
      rings = lastPathRings;
    } else if (tag === "polygon") {
      const parsed = svgPointRing(node.getAttribute("points") || "");
      if (!parsed) return null;
      if (Math.abs(parsed.area) <= 1e-4) return true;
      rings = [parsed.ring];
    } else {
      return null;
    }
    const moved = matrices.length
      ? rings.map((ring) => ring.map(([x, y]) => svgUserPoint(x, y, matrices)))
      : rings;
    const scaled = moved.map((ring) => ring.map(([x, y]) => [x * pixels.sx, y * pixels.sy]));
    // The rings are in border-box pixels. Padding is not a glyph, so a fill
    // that meets only that rim still misses, the same way a CSS polygon does.
    const rect = paintRect(element);
    const span = rect ? glyphSpanIn(rect, pixels.width, pixels.height) : null;
    return fillRingsMiss(scaled, svgClipRule(node), pixels.width, pixels.height, span, typeRun(element, pixels.width));
  }

  /**
   * Whether `node` paints none of `element`.
   *
   * A path or a polygon is the fill rule in the clip's pixels, `clip-rule`
   * included. `getBBox` ignores the transform. `getCTM` is that transform
   * in the clip's own units, and an object-bounding-box clip is then scaled
   * onto the border box. A point covers nothing. A box that misses the
   * glyphs covers nothing either: the border box includes the padding, and
   * a rect, circle, ellipse, text glyph, or use that meets only that rim
   * paints nothing. An unknown shape is treated as covering, so the text stays.
   */
  function svgShapeMisses(node, element) {
    const tag = (node.localName || "").toLowerCase();
    // A clip paints the fill, not the stroke. A line has no fill. Text with
    // no glyphs has none either. An open path that closes on itself is the
    // same blank. A text glyph that does exist is a shape: its box is asked
    // the same question as a rect.
    if (tag === "line") return true;
    if ((tag === "text" || tag === "tspan") && !(node.textContent || "").trim()) return true;
    if (tag === "path" || tag === "polygon") {
      const ruled = svgFillMiss(node, element);
      if (ruled !== null) return ruled;
    }
    if (tag === "path") {
      const area = svgPathArea(node.getAttribute("d") || "");
      if (area !== null && Math.abs(area) <= 1e-4) return true;
    }
    // A clip paints the fill. A flat rect, a flat ellipse, a collinear
    // polygon, and a polyline with no area are lines, whatever box they span.
    if (tag === "polygon" || tag === "polyline") {
      const area = svgPointListArea(node.getAttribute("points") || "");
      if (area !== null && Math.abs(area) <= 1e-4) return true;
    }
    if (
      tag !== "rect" &&
      tag !== "circle" &&
      tag !== "ellipse" &&
      tag !== "path" &&
      tag !== "polygon" &&
      tag !== "polyline" &&
      tag !== "use" &&
      tag !== "text" &&
      tag !== "tspan"
    ) {
      return false;
    }
    if (typeof node.getBBox !== "function" || typeof node.getCTM !== "function") return false;
    let box;
    let matrix;
    try {
      box = node.getBBox();
      matrix = node.getCTM();
    } catch {
      return false;
    }
    if (!matrix) return false;
    const corners = [
      [box.x, box.y],
      [box.x + box.width, box.y],
      [box.x + box.width, box.y + box.height],
      [box.x, box.y + box.height],
    ].map(([x, y]) => [matrix.a * x + matrix.c * y + matrix.e, matrix.b * x + matrix.d * y + matrix.f]);
    const left = Math.min(...corners.map((point) => point[0]));
    const right = Math.max(...corners.map((point) => point[0]));
    const top = Math.min(...corners.map((point) => point[1]));
    const bottom = Math.max(...corners.map((point) => point[1]));
    const pixels = svgClipPixels(node, element);
    if (!pixels) return false;
    const boxLeft = left * pixels.sx;
    const boxRight = right * pixels.sx;
    const boxTop = top * pixels.sy;
    const boxBottom = bottom * pixels.sy;
    if (boxRight - boxLeft <= 0.5 || boxBottom - boxTop <= 0.5) return true;
    const rect = paintRect(element);
    if (!rect) {
      const slop = 0.5;
      return (
        boxRight <= slop ||
        boxLeft >= pixels.width - slop ||
        boxBottom <= slop ||
        boxTop >= pixels.height - slop
      );
    }
    return regionMissesGlyphs(boxLeft, boxTop, boxRight, boxBottom, rect, pixels.width, pixels.height);
  }

  /**
   * Whether a control sits on the chord between two points.
   *
   * A cubic or a quadratic whose controls sit on that chord is the chord.
   * The bow is what leaves the line. A control half a pixel off it is still
   * the line, which is the slop the rest of a clip already uses.
   */
  function pointOnChord(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len <= 1e-6) return Math.hypot(px - x0, py - y0) <= 0.5;
    return Math.abs((px - x0) * dy - (py - y0) * dx) / len <= 0.5;
  }

  /**
   * Shoelace contribution of one quadratic, in the same units as a straight line.
   *
   * The middle point is the control. A control that sits on the chord
   * contributes the chord. One that leaves it contributes the bow as well.
   */
  function quadraticShoelace(x0, y0, x1, y1, x2, y2) {
    return (2 / 3) * (x0 * y1 - x1 * y0 + x1 * y2 - x2 * y1) + (1 / 3) * (x0 * y2 - x2 * y0);
  }

  /**
   * Shoelace contribution of one cubic, in the same units as a straight line.
   *
   * The controls are the two middle points. A cubic whose controls sit on
   * the chord contributes the chord. One that leaves it contributes the
   * area between the bow and the chord as well.
   */
  function cubicShoelace(x0, y0, x1, y1, x2, y2, x3, y3) {
    return (
      x0 * (6 * y1 + 3 * y2 + y3) +
      x1 * (-6 * y0 + 3 * y2 + 3 * y3) +
      x2 * (-3 * y0 - 3 * y1 + 6 * y3) +
      x3 * (-y0 - 3 * y1 - 6 * y2)
    ) / 10;
  }

  /**
   * Center parameterization of an SVG arc, or null when the radii vanish.
   *
   * The angles are the parametric ones the area integral uses. A sweep of 1
   * runs counterclockwise. Identical endpoints are not an arc.
   */
  function arcCenter(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2) {
    const phi = (phiDeg * Math.PI) / 180;
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (rx <= 1e-9 || ry <= 1e-9) return null;
    const dx = (x1 - x2) / 2;
    const dy = (y1 - y2) / 2;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const x1p = cos * dx + sin * dy;
    const y1p = -sin * dx + cos * dy;
    let rxsq = rx * rx;
    let rysq = ry * ry;
    const lambda = (x1p * x1p) / rxsq + (y1p * y1p) / rysq;
    if (lambda > 1) {
      const scale = Math.sqrt(lambda);
      rx *= scale;
      ry *= scale;
      rxsq = rx * rx;
      rysq = ry * ry;
    }
    const sign = large === sweep ? -1 : 1;
    const numer = rxsq * rysq - rxsq * y1p * y1p - rysq * x1p * x1p;
    const denom = rxsq * y1p * y1p + rysq * x1p * x1p;
    const coef = sign * Math.sqrt(Math.max(0, numer / denom));
    const cxp = coef * ((rx * y1p) / ry);
    const cyp = coef * (-(ry * x1p) / rx);
    const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
    const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
    const between = (ux, uy, vx, vy) => {
      const dot = ux * vx + uy * vy;
      const len = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
      let angle = Math.acos(Math.min(1, Math.max(-1, dot / len)));
      if (ux * vy - uy * vx < 0) angle = -angle;
      return angle;
    };
    let delta = between((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!sweep && delta > 0) delta -= 2 * Math.PI;
    if (sweep && delta < 0) delta += 2 * Math.PI;
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(delta)) return null;
    const theta1 = Math.atan2((y1p - cyp) / ry, (x1p - cxp) / rx);
    return { cx, cy, rx, ry, delta, phi, theta1 };
  }

  /**
   * The points an arc can reach: its ends, and the bow between them.
   *
   * The curve stays inside the ellipse. An extremum the sweep does not pass
   * is not part of the arc, so a bow that stays off the box is not saved by
   * the rest of the ellipse.
   */
  function markArcExtent(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2, mark) {
    mark(x1, y1);
    mark(x2, y2);
    const center = arcCenter(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2);
    if (!center || !Number.isFinite(center.theta1)) return;
    const phi = center.phi;
    const rxA = center.rx;
    const ryA = center.ry;
    const tx = Math.atan2(-ryA * Math.sin(phi), rxA * Math.cos(phi));
    const ty = Math.atan2(ryA * Math.cos(phi), rxA * Math.sin(phi));
    const two = Math.PI * 2;
    const inSweep = (theta) => {
      let turn = theta - center.theta1;
      if (center.delta >= 0) {
        turn = ((turn % two) + two) % two;
        return turn <= center.delta + 1e-4;
      }
      turn = ((turn % two) + two) % two;
      if (turn === 0) return true;
      turn -= two;
      return turn >= center.delta - 1e-4;
    };
    const at = (theta) => {
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      const cos = Math.cos(phi);
      const sin = Math.sin(phi);
      mark(center.cx + rxA * ct * cos - ryA * st * sin, center.cy + rxA * ct * sin + ryA * st * cos);
    };
    for (const base of [tx, ty]) {
      if (inSweep(base)) at(base);
      if (inSweep(base + Math.PI)) at(base + Math.PI);
    }
  }

  /** A cubic Bézier at `t`. */
  function cubicAt(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  }

  /**
   * Points along a cubic, from just after the start through the end.
   *
   * The outline the fill rule sees is this polyline. Sixteen steps keep a
   * bow on the side of the chord it actually bends, which is enough for a
   * hole or a doubled trace to agree with the curve.
   */
  function cubicSamples(x0, y0, x1, y1, x2, y2, x3, y3) {
    const steps = 16;
    const points = [];
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      points.push([cubicAt(x0, x1, x2, x3, t), cubicAt(y0, y1, y2, y3, t)]);
    }
    return points;
  }

  /** Points along a quadratic, from just after the start through the end. */
  function quadSamples(x0, y0, x1, y1, x2, y2) {
    const steps = 16;
    const points = [];
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const u = 1 - t;
      points.push([u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]);
    }
    return points;
  }

  /**
   * Points along an arc, from just after the start through the end.
   *
   * A zero radius, or ends that meet, is only the end point. The sweep is
   * the one `arcCenter` already chose.
   */
  function arcSamples(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2) {
    const center = arcCenter(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2);
    if (!center) return [[x2, y2]];
    const steps = Math.max(8, Math.ceil(Math.abs(center.delta) / (Math.PI / 12)));
    const phi = center.phi;
    const points = [];
    for (let step = 1; step <= steps; step += 1) {
      const theta = center.theta1 + (center.delta * step) / steps;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      const cos = Math.cos(phi);
      const sin = Math.sin(phi);
      points.push([
        center.cx + center.rx * ct * cos - center.ry * st * sin,
        center.cy + center.rx * ct * sin + center.ry * st * cos,
      ]);
    }
    return points;
  }

  /**
   * Parameters in (0, 1) where one axis of a cubic is extreme.
   *
   * The derivative is quadratic. A control is not one of these points: the
   * curve stays inside the hull and need not reach the control.
   */
  function cubicExtrema(p0, p1, p2, p3) {
    const a = -p0 + 3 * p1 - 3 * p2 + p3;
    const b = 3 * p0 - 6 * p1 + 3 * p2;
    const c = -3 * p0 + 3 * p1;
    const A = 3 * a;
    const B = 2 * b;
    const C = c;
    const ts = [];
    if (Math.abs(A) < 1e-9) {
      if (Math.abs(B) > 1e-9) ts.push(-C / B);
    } else {
      const disc = B * B - 4 * A * C;
      if (disc >= 0) {
        const root = Math.sqrt(disc);
        ts.push((-B + root) / (2 * A), (-B - root) / (2 * A));
      }
    }
    return ts.filter((t) => t > 1e-6 && t < 1 - 1e-6);
  }

  /** The points a cubic reaches, apart from its ends. */
  function markCubicExtent(x0, y0, x1, y1, x2, y2, x3, y3, mark) {
    const seen = new Set();
    for (const t of [...cubicExtrema(x0, x1, x2, x3), ...cubicExtrema(y0, y1, y2, y3)]) {
      const key = t.toFixed(6);
      if (seen.has(key)) continue;
      seen.add(key);
      mark(cubicAt(x0, x1, x2, x3, t), cubicAt(y0, y1, y2, y3, t));
    }
  }

  /** The point a quadratic reaches between its ends, when it turns. */
  function markQuadExtent(x0, y0, x1, y1, x2, y2, mark) {
    const turn = (p0, p1, p2) => {
      const denom = p0 - 2 * p1 + p2;
      if (Math.abs(denom) < 1e-9) return null;
      const t = (p0 - p1) / denom;
      return t > 1e-6 && t < 1 - 1e-6 ? t : null;
    };
    const at = (t) => {
      const u = 1 - t;
      return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2];
    };
    const tx = turn(x0, x1, x2);
    const ty = turn(y0, y1, y2);
    if (tx !== null) mark(...at(tx));
    if (ty !== null && (tx === null || Math.abs(ty - tx) > 1e-6)) mark(...at(ty));
  }

  /** A closed SVG point ring, or null when the list is not pairs. */
  function svgPointRing(text) {
    const nums = String(text).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi);
    if (!nums || nums.length < 4 || nums.length % 2) return null;
    const pts = [];
    for (let i = 0; i < nums.length; i += 2) pts.push([Number(nums[i]), Number(nums[i + 1])]);
    let area = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      area += x1 * y2 - x2 * y1;
    }
    const ring = pts.slice();
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
    return { area, ring };
  }

  /** Shoelace of an SVG point list, or null when it is not pairs. */
  function svgPointListArea(text) {
    const parsed = svgPointRing(text);
    if (parsed) return parsed.area;
    const nums = String(text).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi);
    return nums && nums.length < 4 ? 0 : null;
  }

  /**
   * Whether the filled rings miss the reference box.
   *
   * A cell is the rectangle the edges cut the box into, so it is entirely
   * inside the fill or entirely outside it. Nonzero keeps a cell whose
   * winding is not zero, which is why two opposite halves that sit apart
   * both paint. Evenodd keeps a cell crossed an odd number of times, which
   * is why a shape traced twice paints nothing. `span` limits the cells to
   * the glyphs, so paint that meets only the padding still misses. Adjacent
   * covered cells are one run. A run thinner than the type does not show a
   * glyph, so the frame a hole leaves along the edge stays unspoken while a
   * half as wide as the type stays.
   */
  function fillRingsMiss(rings, rule, width, height, span, minRun = 0.5) {
    if (!(width > 0) || !(height > 0)) return false;
    const left = span ? Math.max(0, span.left) : 0;
    const top = span ? Math.max(0, span.top) : 0;
    const right = span ? Math.min(width, span.right) : width;
    const bottom = span ? Math.min(height, span.bottom) : height;
    if (!(right - left > 0.5) || !(bottom - top > 0.5)) return true;
    const edges = [];
    for (const ring of rings) {
      for (let i = 0; i < ring.length - 1; i += 1) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[i + 1];
        if (Math.hypot(x2 - x1, y2 - y1) <= 1e-6) continue;
        edges.push([x1, y1, x2, y2]);
      }
    }
    if (!edges.length) return true;
    const xs = [left, right];
    const ys = [top, bottom];
    for (const [x1, y1, x2, y2] of edges) {
      xs.push(Math.max(left, Math.min(right, x1)), Math.max(left, Math.min(right, x2)));
      ys.push(Math.max(top, Math.min(bottom, y1)), Math.max(top, Math.min(bottom, y2)));
    }
    const xEdges = sortedUnique(xs);
    const yEdges = sortedUnique(ys);
    const even = rule === "evenodd";
    const need = minRun > 0.5 ? minRun : 0.5;
    let widest = 0;
    for (let y = 0; y < yEdges.length - 1; y += 1) {
      if (yEdges[y + 1] - yEdges[y] <= 0.5) continue;
      const y0 = yEdges[y];
      const y1 = yEdges[y + 1];
      if (span && (y1 <= top + 0.5 || y0 >= bottom - 0.5)) continue;
      const cy = (y0 + y1) / 2;
      let run = 0;
      for (let x = 0; x < xEdges.length - 1; x += 1) {
        const x0 = xEdges[x];
        const x1 = xEdges[x + 1];
        if (x1 - x0 <= 0.5) continue;
        if (span && (x1 <= left + 0.5 || x0 >= right - 0.5)) {
          if (run > widest) widest = run;
          run = 0;
          continue;
        }
        const cx = (x0 + x1) / 2;
        if (fillCovers(edges, cx, cy, even)) run += x1 - x0;
        else {
          if (run > widest) widest = run;
          run = 0;
        }
      }
      if (run > widest) widest = run;
      if (widest >= need) return false;
    }
    return true;
  }

  /**
   * How wide a painted run must be before it shows a glyph.
   *
   * The type size is that width, in the clip's own units. A percentage clip
   * and an object-bounding-box clip measure the box as 100 or 1, so the type
   * is scaled into that space. Anything thinner is the edge of a hole, not
   * a word.
   */
  function typeRun(element, spaceWidth) {
    if (!element || typeof getComputedStyle !== "function") return 0.5;
    const size = cssPx(getComputedStyle(element).fontSize);
    if (!(size > 1)) return 0.5;
    const box = paintRect(element);
    if (box && spaceWidth > 0 && box.width > 0 && Math.abs(spaceWidth - box.width) > 0.5) {
      return (size / box.width) * spaceWidth;
    }
    return size;
  }

  /** Whether the fill rule covers one point. The ray runs toward +x. */
  function fillCovers(edges, x, y, even) {
    let winding = 0;
    for (const [x1, y1, x2, y2] of edges) {
      if (y1 > y === y2 > y) continue;
      const xHit = x1 + ((y - y1) / (y2 - y1)) * (x2 - x1);
      if (xHit < x) continue;
      winding += even ? 1 : y2 > y1 ? 1 : -1;
    }
    return even ? winding % 2 === 1 : winding !== 0;
  }

  /**
   * Shoelace contribution of one arc, in the same units as a straight line.
   *
   * A zero radius, or an arc whose ends meet, is the line between those
   * ends. The sector from the center is what a bow adds on top of the chord.
   */
  function arcShoelace(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2) {
    if (Math.hypot(x2 - x1, y2 - y1) <= 1e-9) return 0;
    if (Math.abs(rx) <= 1e-9 || Math.abs(ry) <= 1e-9) return x1 * y2 - x2 * y1;
    const center = arcCenter(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2);
    if (!center) return null;
    return center.cx * (y2 - y1) - center.cy * (x2 - x1) + center.rx * center.ry * center.delta;
  }

  /** Bounds of the path `svgPathArea` just walked, or null when it could not. */
  let lastPathBounds = null;

  /** Closed rings of that path. A bow is flattened into the outline. */
  let lastPathRings = null;

  /** Shoelace area of a path of lines, curves, and arcs, or null when an arc cannot be measured. */
  function svgPathArea(data) {
    lastPathBounds = null;
    lastPathRings = null;
    const tokens = String(data).match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi);
    if (!tokens || !tokens.length) return 0;
    let i = 0;
    let x = 0;
    let y = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const mark = (px, py) => {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    };
    let sx = 0;
    let sy = 0;
    let area = 0;
    let open = false;
    // The control a following smooth command reflects. A line, a move, or an
    // arc clears it, so the reflection is the point the pen is on.
    let prevCubic = false;
    let prevQuad = false;
    let ctrlX = 0;
    let ctrlY = 0;
    const rings = [];
    let ring = null;
    const clearSmooth = () => {
      prevCubic = false;
      prevQuad = false;
    };
    const num = () => {
      if (i >= tokens.length || /^[a-zA-Z]$/.test(tokens[i])) return null;
      return Number(tokens[i++]);
    };
    const line = (nx, ny) => {
      area += x * ny - nx * y;
      x = nx;
      y = ny;
      mark(x, y);
      if (ring) ring.push([x, y]);
    };
    const bend = (points) => {
      for (const [px, py] of points) {
        mark(px, py);
        if (ring) ring.push([px, py]);
      }
      const end = points[points.length - 1];
      x = end[0];
      y = end[1];
    };
    const close = () => {
      line(sx, sy);
      open = false;
    };
    while (i < tokens.length) {
      const cmd = tokens[i];
      if (!/^[a-zA-Z]$/.test(cmd)) return null;
      i += 1;
      const rel = cmd === cmd.toLowerCase();
      const op = cmd.toUpperCase();
      if (op === "Z") {
        close();
        clearSmooth();
        continue;
      }
      if (op === "C") {
        for (;;) {
          const ax = num();
          if (ax === null) break;
          const ay = num();
          const bx = num();
          const by = num();
          const cx = num();
          const cy = num();
          if (ay === null || bx === null || by === null || cx === null || cy === null) return null;
          const x1 = rel ? x + ax : ax;
          const y1 = rel ? y + ay : ay;
          const x2 = rel ? x + bx : bx;
          const y2 = rel ? y + by : by;
          const x3 = rel ? x + cx : cx;
          const y3 = rel ? y + cy : cy;
          if (pointOnChord(x1, y1, x, y, x3, y3) && pointOnChord(x2, y2, x, y, x3, y3)) {
            line(x3, y3);
            clearSmooth();
            continue;
          }
          const samples = cubicSamples(x, y, x1, y1, x2, y2, x3, y3);
          area += cubicShoelace(x, y, x1, y1, x2, y2, x3, y3);
          ctrlX = x2;
          ctrlY = y2;
          markCubicExtent(x, y, x1, y1, x2, y2, x3, y3, mark);
          bend(samples);
          prevCubic = true;
          prevQuad = false;
        }
        continue;
      }
      if (op === "Q") {
        for (;;) {
          const ax = num();
          if (ax === null) break;
          const ay = num();
          const bx = num();
          const by = num();
          if (ay === null || bx === null || by === null) return null;
          const x1 = rel ? x + ax : ax;
          const y1 = rel ? y + ay : ay;
          const x2 = rel ? x + bx : bx;
          const y2 = rel ? y + by : by;
          if (pointOnChord(x1, y1, x, y, x2, y2)) {
            line(x2, y2);
            clearSmooth();
            continue;
          }
          const samples = quadSamples(x, y, x1, y1, x2, y2);
          area += quadraticShoelace(x, y, x1, y1, x2, y2);
          ctrlX = x1;
          ctrlY = y1;
          markQuadExtent(x, y, x1, y1, x2, y2, mark);
          bend(samples);
          prevQuad = true;
          prevCubic = false;
        }
        continue;
      }
      if (op === "T") {
        for (;;) {
          const ax = num();
          if (ax === null) break;
          const ay = num();
          if (ay === null) return null;
          const x2 = rel ? x + ax : ax;
          const y2 = rel ? y + ay : ay;
          const x1 = prevQuad ? 2 * x - ctrlX : x;
          const y1 = prevQuad ? 2 * y - ctrlY : y;
          if (pointOnChord(x1, y1, x, y, x2, y2)) {
            line(x2, y2);
            clearSmooth();
            continue;
          }
          const samples = quadSamples(x, y, x1, y1, x2, y2);
          area += quadraticShoelace(x, y, x1, y1, x2, y2);
          ctrlX = x1;
          ctrlY = y1;
          markQuadExtent(x, y, x1, y1, x2, y2, mark);
          bend(samples);
          prevQuad = true;
          prevCubic = false;
        }
        continue;
      }
      if (op === "S") {
        for (;;) {
          const ax = num();
          if (ax === null) break;
          const ay = num();
          const bx = num();
          const by = num();
          if (ay === null || bx === null || by === null) return null;
          const x2 = rel ? x + ax : ax;
          const y2 = rel ? y + ay : ay;
          const x3 = rel ? x + bx : bx;
          const y3 = rel ? y + by : by;
          const x1 = prevCubic ? 2 * x - ctrlX : x;
          const y1 = prevCubic ? 2 * y - ctrlY : y;
          if (pointOnChord(x1, y1, x, y, x3, y3) && pointOnChord(x2, y2, x, y, x3, y3)) {
            line(x3, y3);
            clearSmooth();
            continue;
          }
          const samples = cubicSamples(x, y, x1, y1, x2, y2, x3, y3);
          area += cubicShoelace(x, y, x1, y1, x2, y2, x3, y3);
          ctrlX = x2;
          ctrlY = y2;
          markCubicExtent(x, y, x1, y1, x2, y2, x3, y3, mark);
          bend(samples);
          prevCubic = true;
          prevQuad = false;
        }
        continue;
      }
      if (op === "A") {
        for (;;) {
          const rx = num();
          if (rx === null) break;
          const ry = num();
          const rot = num();
          const large = num();
          const sweep = num();
          const ax = num();
          const ay = num();
          if (ry === null || rot === null || large === null || sweep === null || ax === null || ay === null) return null;
          const x2 = rel ? x + ax : ax;
          const y2 = rel ? y + ay : ay;
          const piece = arcShoelace(x, y, rx, ry, rot, large !== 0, sweep !== 0, x2, y2);
          if (piece === null) return null;
          const samples = arcSamples(x, y, rx, ry, rot, large !== 0, sweep !== 0, x2, y2);
          area += piece;
          markArcExtent(x, y, rx, ry, rot, large !== 0, sweep !== 0, x2, y2, mark);
          bend(samples);
          clearSmooth();
        }
        continue;
      }
      if (op !== "M" && op !== "L" && op !== "H" && op !== "V") return null;
      if (op === "M") {
        let first = true;
        for (;;) {
          const a = num();
          if (a === null) {
            if (first) return null;
            break;
          }
          const b = num();
          if (b === null) return null;
          const nx = rel && !first ? x + a : a;
          const ny = rel && !first ? y + b : b;
          if (first) {
            if (open) close();
            x = rel ? x + a : a;
            y = rel ? y + b : b;
            mark(x, y);
            sx = x;
            sy = y;
            if (ring && ring.length) rings.push(ring);
            ring = [[x, y]];
            open = true;
            first = false;
          } else {
            line(nx, ny);
          }
        }
        clearSmooth();
        continue;
      }
      if (op === "L") {
        for (;;) {
          const a = num();
          if (a === null) break;
          const b = num();
          if (b === null) return null;
          line(rel ? x + a : a, rel ? y + b : b);
        }
        clearSmooth();
        continue;
      }
      if (op === "H") {
        for (;;) {
          const a = num();
          if (a === null) break;
          line(rel ? x + a : a, y);
        }
        clearSmooth();
        continue;
      }
      for (;;) {
        const a = num();
        if (a === null) break;
        line(x, rel ? y + a : a);
      }
      clearSmooth();
    }
    if (open) close();
    if (ring && ring.length) rings.push(ring);
    lastPathBounds = { minX, maxX, minY, maxY };
    lastPathRings = rings;
    return area;
  }

  /** A clip coordinate: a percentage or a pixel length. Null when it is neither. */
  function clipCoord(token) {
    if (!token) return null;
    const n = Number.parseFloat(token);
    if (!Number.isFinite(n)) return null;
    return { n, unit: token.endsWith("%") ? "%" : "px" };
  }

  /** A percentage, or 0 for a zero length. Null when the value needs a box. */
  function insetPercent(part) {
    if (part.endsWith("%")) {
      const n = Number.parseFloat(part);
      return Number.isFinite(n) ? n : null;
    }
    if (/^0([a-z]+)?$/.test(part)) return 0;
    return null;
  }

  /**
   * The offset arguments of an inset, stopping before `round`.
   *
   * A `calc()` is one edge. Splitting it on spaces would turn
   * `calc(100% - 30px)` into three tokens and leave the window unread.
   */
  function insetEdges(body) {
    const edges = [];
    const text = String(body);
    let i = 0;
    while (i < text.length) {
      while (i < text.length && /\s/.test(text[i])) i += 1;
      if (i >= text.length) break;
      if (/^round\b/i.test(text.slice(i))) break;
      if (/^calc\(/i.test(text.slice(i))) {
        const start = i;
        let depth = 0;
        for (; i < text.length; i += 1) {
          if (text[i] === "(") depth += 1;
          else if (text[i] === ")") {
            depth -= 1;
            if (depth === 0) {
              i += 1;
              break;
            }
          }
        }
        edges.push(text.slice(start, i));
        continue;
      }
      const start = i;
      while (i < text.length && !/\s/.test(text[i])) i += 1;
      edges.push(text.slice(start, i));
    }
    return edges;
  }

  /**
   * An inset edge in pixels of one axis.
   *
   * A percentage is that fraction of the reference box. `calc()` adds and
   * subtracts those same lengths, which is how `calc(100% - 30px)` places
   * an edge 30px in from the far side. Anything else — an em the engine has
   * not resolved, a nested function — is left alone.
   */
  function insetLength(token, axis) {
    if (!token) return null;
    if (/^0([a-z%]+)?$/i.test(token)) return 0;
    const calc = /^calc\(\s*(.+)\s*\)$/i.exec(token);
    if (calc) return insetCalc(calc[1], axis);
    if (token.endsWith("%")) {
      const pct = Number.parseFloat(token);
      return Number.isFinite(pct) ? (axis * pct) / 100 : null;
    }
    if (token.endsWith("px")) return cssPx(token);
    return null;
  }

  /** A sum of percentages and pixel lengths. Null when a term is not one. */
  function insetCalc(body, axis) {
    const parts = String(body).match(/[+-]?[^+-]+/g);
    if (!parts || !parts.length) return null;
    let total = 0;
    for (const raw of parts) {
      const part = raw.trim();
      if (!part) continue;
      const sign = part.startsWith("-") ? -1 : 1;
      const term = part.replace(/^[+-]\s*/, "").trim();
      let value = null;
      if (/^0([a-z%]+)?$/i.test(term)) value = 0;
      else if (term.endsWith("%")) {
        const pct = Number.parseFloat(term);
        value = Number.isFinite(pct) ? (axis * pct) / 100 : null;
      } else if (term.endsWith("px")) value = cssPx(term);
      if (value === null || !Number.isFinite(value)) return null;
      total += sign * value;
    }
    return total;
  }

  /** Whether overflow on an axis is a scrollport the reader can move. */
  function scrollsOverflow(value) {
    return value === "auto" || value === "scroll" || value === "overlay";
  }

  /**
   * The nearest ancestor that scrolls, or null when only the document does.
   *
   * `overflow: hidden` and `clip` are not scrollports. They cut the text
   * off, and a line they have cut away stays out. A scrolling box can bring
   * its own text back, including a line that currently sits below the window.
   */
  function nearestScrollport(element) {
    for (let current = flatParent(element); current; current = flatParent(current)) {
      if (!isElementNode(current)) continue;
      const style = getComputedStyle(current);
      if (scrollsOverflow(style.overflowX) || scrollsOverflow(style.overflowY)) return current;
    }
    return null;
  }

  /**
   * The window `node` is laid out in.
   *
   * A same-origin frame is its own viewport. A rect from inside it is
   * measured against that frame, and a rect from this page against this
   * page. Asking the content script's window about a frame's box compares
   * the frame's scroll height with the outer page and cuts the article off.
   */
  function viewOf(node) {
    return node?.ownerDocument?.defaultView || window;
  }

  function outsideViewport(rect, slop, view) {
    const win = view || window;
    return (
      rect.bottom < -slop ||
      rect.right < -slop ||
      rect.top > win.innerHeight + slop ||
      rect.left > win.innerWidth + slop
    );
  }

  function outsideDocument(rect, slop, view) {
    const win = view || window;
    const doc = win.document;
    const top = rect.top + win.scrollY;
    const left = rect.left + win.scrollX;
    const docWidth = Math.max(
      doc.documentElement?.scrollWidth || 0,
      doc.body?.scrollWidth || 0,
      win.innerWidth,
    );
    const docHeight = Math.max(
      doc.documentElement?.scrollHeight || 0,
      doc.body?.scrollHeight || 0,
      win.innerHeight,
    );
    return (
      top + rect.height < -slop ||
      left + rect.width < -slop ||
      top > docHeight + slop ||
      left > docWidth + slop
    );
  }

  /**
   * Whether `rect` lies outside the scrollable overflow of `port`.
   *
   * Content the port can scroll to is still the page, even when that content
   * is below the window. A transform or a relative offset that parks the box
   * outside the overflow cannot be scrolled back, and that stays out. An
   * axis the port does not scroll is compared with the border box: clipping
   * on that axis is not a scroll.
   */
  function outsideScrollContent(rect, port, slop) {
    const style = getComputedStyle(port);
    const box = port.getBoundingClientRect();
    const scrollY = scrollsOverflow(style.overflowY);
    const scrollX = scrollsOverflow(style.overflowX);
    if (scrollY) {
      const top = rect.top - box.top + port.scrollTop;
      const limit = Math.max(port.scrollHeight, port.clientHeight);
      if (top + rect.height < -slop || top > limit + slop) return true;
    } else if (rect.bottom < box.top - slop || rect.top > box.bottom + slop) {
      return true;
    }
    if (scrollX) {
      const left = rect.left - box.left + port.scrollLeft;
      const limit = Math.max(port.scrollWidth, port.clientWidth);
      if (left + rect.width < -slop || left > limit + slop) return true;
    } else if (rect.right < box.left - slop || rect.left > box.right + slop) {
      return true;
    }
    return false;
  }

  /**
   * Whether a positioned box lies entirely off the page.
   *
   * Fixed boxes are compared with the viewport, which is what they are
   * positioned against. Everything else is compared with the document: a
   * paragraph scrolled out of the window is still the page, and a box that
   * lies entirely where nothing scrolls — negative overflow, or past the
   * end of the scrollable overflow — is not. A line inside a scrolling box
   * is compared with that box's overflow instead, so text the box has
   * scrolled below the window is still read, while a transform that parks
   * it outside the overflow is not. A transform moves the border box the
   * same way a relative offset does, and `getBoundingClientRect` already
   * includes it. A few pixels of overlap is a design hanging off its
   * container and stays. A same-origin frame is a document of its own:
   * its boxes are compared with that frame's scroll height, not with the
   * outer page the frame happens to sit on.
   */
  function parkedOutside(element, style) {
    const known = parkedCache.get(element);
    if (known !== undefined) return known;
    const rect = element.getBoundingClientRect();
    const slop = 8;
    const view = viewOf(element);
    let result;
    if (style.position === "fixed") {
      result = outsideViewport(rect, slop, view);
    } else {
      const port = nearestScrollport(element);
      if (port) {
        // A scrollport that is itself parked off the page does not rescue
        // the text inside it. One on the page does, for text it can scroll to.
        result = parkedOutside(port, getComputedStyle(port)) || outsideScrollContent(rect, port, slop);
      } else {
        result = outsideDocument(rect, slop, view);
      }
    }
    parkedCache.set(element, result);
    return result;
  }

  /**
   * Whether `element`'s text draws no ink.
   *
   * `opacity` is the element. `color: transparent`, `rgba(0,0,0,0)`, and the
   * same alpha written as `oklch(… / 0)` or `color(srgb … / 0)` leave the
   * element in place and take the glyphs away. So does `font-size: 0`: the
   * border box can still be as wide as the line, and the glyphs are a point.
   * The fill is what is actually drawn. `-webkit-text-fill-color` replaces
   * `color` when it is set, so a transparent fill on opaque text is blank.
   * A child that sets its own color or size still draws, which is why this
   * is asked of the element that owns the text node and not of every
   * ancestor. A shadow, a stroke, or a background clipped to the glyphs is
   * ink even when the fill is transparent, and only when that shadow or
   * stroke actually paints. A transparent stroke and a shadow the same
   * color as the ground are the same blank as the fill. The background may
   * be a gradient or a solid chip, and the chip is the glyph color. So is
   * text on a photo or a gradient. Text whose paint is the same color as a
   * solid background behind it is not: white letters on a white page are
   * not on the page.
   */
  /**
   * Channels of a computed color, in sRGB, or null when it is not one.
   *
   * `rgb()` and `rgba()` are read from the string. A modern color stays in
   * its own function — `oklch()`, `oklab()`, `lab()`, `lch()`, `color()`,
   * and a `color-mix()` the engine has already reduced to one of those —
   * so the channels are the pixel the engine paints. An unparsed color is
   * null, and the caller keeps the text rather than guessing it away.
   */
  // One detached pixel, reused. The map is the colors already asked: a page
  // repeats the same chip, and reading it back is the whole cost. The context
  // keeps the canvas alive.
  let channelContext = null;
  const channelCache = new Map();

  function channelContextOf() {
    if (channelContext) return channelContext;
    if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    try {
      channelContext = canvas.getContext("2d", { colorSpace: "srgb", willReadFrequently: true });
    } catch {
      channelContext = canvas.getContext("2d");
    }
    return channelContext;
  }

  /** The sRGB pixel `color` paints, or null when the engine rejects it. */
  function paintedChannels(color) {
    const known = channelCache.get(color);
    if (known !== undefined) return known;
    const ctx = channelContextOf();
    if (!ctx) {
      channelCache.set(color, null);
      return null;
    }
    // An assignment the engine rejects leaves the previous fill. The sentinel
    // is not a color a computed style takes, so a match is a rejection.
    const sentinel = "#010203";
    ctx.fillStyle = sentinel;
    try {
      ctx.fillStyle = color;
    } catch {
      channelCache.set(color, null);
      return null;
    }
    if (String(ctx.fillStyle).toLowerCase() === sentinel) {
      channelCache.set(color, null);
      return null;
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    const pixel = ctx.getImageData(0, 0, 1, 1).data;
    const channels = { r: pixel[0], g: pixel[1], b: pixel[2], a: pixel[3] / 255 };
    channelCache.set(color, channels);
    return channels;
  }

  function rgbParts(color) {
    if (!color) return null;
    const value = String(color).trim().toLowerCase();
    if (value === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    if (value === "currentcolor") return null;
    const match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/.exec(value);
    if (match) {
      const alpha = match[4] === undefined ? 1 : alphaOf(match[4]);
      if (alpha === null) return null;
      return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), a: alpha };
    }
    return paintedChannels(value);
  }

  function compositeOver(fg, bg) {
    const alpha = fg.a;
    return {
      r: fg.r * alpha + bg.r * (1 - alpha),
      g: fg.g * alpha + bg.g * (1 - alpha),
      b: fg.b * alpha + bg.b * (1 - alpha),
    };
  }

  function channelLuminance(channel) {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }

  function contrastRatio(a, b) {
    const lum = (rgb) =>
      0.2126 * channelLuminance(rgb.r) + 0.7152 * channelLuminance(rgb.g) + 0.0722 * channelLuminance(rgb.b);
    const hi = Math.max(lum(a), lum(b));
    const lo = Math.min(lum(a), lum(b));
    return (hi + 0.05) / (lo + 0.05);
  }

  /**
   * The one solid color behind `element`, and the element that paints it.
   *
   * A photo or a gradient is not one color, so this is null and the caller
   * keeps the text. A transparent layer is not the ground, and the walk
   * continues. The element is how a filter tells a color it recolors from
   * one that sits behind the effect.
   */
  function solidGround(element) {
    for (let current = element; isElementNode(current); current = flatParent(current)) {
      const style = getComputedStyle(current);
      if (style.backgroundImage && style.backgroundImage !== "none") return null;
      const bg = rgbParts(style.backgroundColor);
      if (!bg) return null;
      if (bg.a >= 0.92) return { color: bg, at: current };
      if (bg.a > 0.02) return null;
    }
    return null;
  }

  function clampChannel(value) {
    return Math.min(255, Math.max(0, Math.round(value)));
  }

  /** One sRGB color after a linear channel map. `intercept` is in 0–255. */
  function mapChannels(color, slope, intercept) {
    const channel = (value) => clampChannel(slope * value + intercept);
    return { r: channel(color.r), g: channel(color.g), b: channel(color.b), a: color.a ?? 1 };
  }

  /** One sRGB color after a 3×3 matrix on straight channels. */
  function matrixChannels(color, m) {
    const channel = (index) => clampChannel(m[index] * color.r + m[index + 1] * color.g + m[index + 2] * color.b);
    return { r: channel(0), g: channel(3), b: channel(6), a: color.a ?? 1 };
  }

  function grayscaleMatrix(amount) {
    const kept = 1 - amount;
    return [
      0.2126 + 0.7874 * kept,
      0.7152 - 0.7152 * kept,
      0.0722 - 0.0722 * kept,
      0.2126 - 0.2126 * kept,
      0.7152 + 0.2848 * kept,
      0.0722 - 0.0722 * kept,
      0.2126 - 0.2126 * kept,
      0.7152 - 0.7152 * kept,
      0.0722 + 0.9278 * kept,
    ];
  }

  function sepiaMatrix(amount) {
    const kept = 1 - amount;
    return [
      0.393 + 0.607 * kept,
      0.769 - 0.769 * kept,
      0.189 - 0.189 * kept,
      0.349 - 0.349 * kept,
      0.686 + 0.314 * kept,
      0.168 - 0.168 * kept,
      0.272 - 0.272 * kept,
      0.534 - 0.534 * kept,
      0.131 + 0.869 * kept,
    ];
  }

  function saturateMatrix(amount) {
    return [
      0.213 + 0.787 * amount,
      0.715 - 0.715 * amount,
      0.072 - 0.072 * amount,
      0.213 - 0.213 * amount,
      0.715 + 0.285 * amount,
      0.072 - 0.072 * amount,
      0.213 - 0.213 * amount,
      0.715 - 0.715 * amount,
      0.072 + 0.928 * amount,
    ];
  }

  function hueMatrix(degrees) {
    const angle = (degrees * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return [
      0.213 + cos * 0.787 - sin * 0.213,
      0.715 - cos * 0.715 - sin * 0.715,
      0.072 - cos * 0.072 + sin * 0.928,
      0.213 - cos * 0.213 + sin * 0.143,
      0.715 + cos * 0.285 + sin * 0.14,
      0.072 - cos * 0.072 - sin * 0.283,
      0.213 - cos * 0.213 - sin * 0.787,
      0.715 - cos * 0.715 + sin * 0.715,
      0.072 + cos * 0.928 + sin * 0.072,
    ];
  }

  /** A number or a percentage. Null when the argument is not one amount. */
  function filterAmount(args) {
    const match = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*(%)?\s*$/.exec(String(args));
    if (!match) return null;
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return null;
    return match[2] ? value / 100 : value;
  }

  /** Degrees, from `deg`, `rad`, `turn`, `grad`, or a bare number of degrees. */
  function filterAngle(args) {
    const match = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*(deg|rad|turn|grad)?\s*$/i.exec(String(args));
    if (!match) return null;
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return null;
    const unit = (match[2] || "deg").toLowerCase();
    if (unit === "rad") return (value * 180) / Math.PI;
    if (unit === "turn") return value * 360;
    if (unit === "grad") return value * 0.9;
    return value;
  }

  /**
   * The filter functions in `filter`, in paint order.
   *
   * Null when a function cannot be split from the list. `none` is an empty
   * list. Blur and a drop shadow pass the color through: they do not recolor
   * a flat glyph. Anything else is left for the step that knows it.
   */
  function filterSteps(filter) {
    const text = String(filter || "").trim();
    if (!text || text === "none") return [];
    const steps = [];
    let index = 0;
    while (index < text.length) {
      while (index < text.length && /\s/.test(text[index])) index += 1;
      if (index >= text.length) break;
      const nameStart = index;
      while (index < text.length && /[a-z-]/i.test(text[index])) index += 1;
      const name = text.slice(nameStart, index).toLowerCase();
      if (!name || text[index] !== "(") return null;
      index += 1;
      const argStart = index;
      let depth = 1;
      while (index < text.length && depth > 0) {
        const ch = text[index];
        if (ch === "(") depth += 1;
        else if (ch === ")") depth -= 1;
        if (depth > 0) index += 1;
      }
      if (depth !== 0) return null;
      steps.push({ name, args: text.slice(argStart, index) });
      index += 1;
    }
    return steps;
  }

  /** `color` through one SVG `feColorMatrix`, or null when the matrix is not one this reads. */
  function colorMatrix(color, node) {
    const type = String(node.getAttribute("type") || "matrix")
      .trim()
      .toLowerCase();
    const values = String(node.getAttribute("values") || "")
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (values.some((value) => !Number.isFinite(value))) return null;
    if (type === "matrix") {
      if (values.length !== 20) return null;
      const r = color.r / 255;
      const g = color.g / 255;
      const b = color.b / 255;
      const a = color.a ?? 1;
      const channel = (index) =>
        values[index] * r + values[index + 1] * g + values[index + 2] * b + values[index + 3] * a + values[index + 4];
      const alpha = channel(15);
      return {
        r: clampChannel(channel(0) * 255),
        g: clampChannel(channel(5) * 255),
        b: clampChannel(channel(10) * 255),
        a: Math.min(1, Math.max(0, alpha)),
      };
    }
    if (type === "saturate") {
      if (values.length !== 1) return null;
      return matrixChannels(color, saturateMatrix(values[0]));
    }
    if (type === "huerotate") {
      if (values.length !== 1) return null;
      return matrixChannels(color, hueMatrix(values[0]));
    }
    if (type === "luminancetoalpha") {
      const alpha = (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
      return { r: 0, g: 0, b: 0, a: Math.min(1, Math.max(0, alpha)) };
    }
    return null;
  }

  /** A number attribute, or `fallback` when it is absent. Null when it is not a number. */
  function svgNumber(raw, fallback) {
    if (raw === null || raw === undefined || String(raw).trim() === "") return fallback;
    const value = Number(String(raw).trim());
    return Number.isFinite(value) ? value : null;
  }

  function clampUnit(value) {
    return Math.min(1, Math.max(0, value));
  }

  /**
   * The named filter input, or `fallback` when the attribute is omitted.
   *
   * Undefined when the name is not a result this walk has stored.
   * SourceGraphic and SourceAlpha are stored before the first primitive.
   */
  function svgInput(node, attr, results, fallback) {
    const raw = node.getAttribute(attr);
    if (raw === null || String(raw).trim() === "") return fallback;
    const name = String(raw).trim();
    if (!results.has(name)) return undefined;
    return results.get(name);
  }

  /** The solid color an `feFlood` paints, or null when the color cannot be read. */
  function floodPrimitive(node) {
    const raw = String(node.getAttribute("flood-color") || "").trim();
    const parsed = paintedChannels(raw || "#000000");
    if (!parsed) return null;
    const opacity = svgNumber(node.getAttribute("flood-opacity"), 1);
    if (opacity === null) return null;
    return { r: parsed.r, g: parsed.g, b: parsed.b, a: (parsed.a ?? 1) * clampUnit(opacity) };
  }

  /**
   * One channel through an `feFunc*`.
   *
   * `value` is 0–1. Identity leaves it. Linear, gamma, table, and discrete
   * are the transfer types. Anything else is null, and the caller keeps
   * the text.
   */
  function transferFunc(node, value) {
    const type = String(node.getAttribute("type") || "identity")
      .trim()
      .toLowerCase();
    if (type === "identity") return value;
    if (type === "linear") {
      const slope = svgNumber(node.getAttribute("slope"), 1);
      const intercept = svgNumber(node.getAttribute("intercept"), 0);
      if (slope === null || intercept === null) return null;
      return clampUnit(slope * value + intercept);
    }
    if (type === "gamma") {
      const amplitude = svgNumber(node.getAttribute("amplitude"), 1);
      const exponent = svgNumber(node.getAttribute("exponent"), 1);
      const offset = svgNumber(node.getAttribute("offset"), 0);
      if (amplitude === null || exponent === null || offset === null) return null;
      return clampUnit(amplitude * value ** exponent + offset);
    }
    if (type === "table" || type === "discrete") {
      const table = String(node.getAttribute("tableValues") || "")
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number);
      if (!table.length || table.some((item) => !Number.isFinite(item))) return null;
      if (type === "discrete") {
        const index = Math.min(table.length - 1, Math.max(0, Math.floor(value * table.length)));
        return clampUnit(table[index]);
      }
      if (table.length === 1) return clampUnit(table[0]);
      const scaled = value * (table.length - 1);
      const index = Math.min(table.length - 2, Math.floor(scaled));
      const t = scaled - index;
      return clampUnit(table[index] * (1 - t) + table[index + 1] * t);
    }
    return null;
  }

  /** `color` through one `feComponentTransfer`. A missing channel stays as it is. */
  function componentTransfer(color, node) {
    const funcs = { r: null, g: null, b: null, a: null };
    for (const kid of node.children || []) {
      const name = String(kid.localName || "").toLowerCase();
      if (name === "fefuncr") funcs.r = funcs.r || kid;
      else if (name === "fefuncg") funcs.g = funcs.g || kid;
      else if (name === "fefuncb") funcs.b = funcs.b || kid;
      else if (name === "fefunca") funcs.a = funcs.a || kid;
    }
    const channel = (func, value) => (func ? transferFunc(func, value) : value);
    const r = channel(funcs.r, color.r / 255);
    const g = channel(funcs.g, color.g / 255);
    const b = channel(funcs.b, color.b / 255);
    const a = channel(funcs.a, color.a ?? 1);
    if (r === null || g === null || b === null || a === null) return null;
    return { r: clampChannel(r * 255), g: clampChannel(g * 255), b: clampChannel(b * 255), a: clampUnit(a) };
  }

  /** `src` drawn over `dst` with straight-alpha source-over. */
  function sourceOver(src, dst) {
    const sa = src.a ?? 1;
    const da = dst.a ?? 1;
    const alpha = sa + da * (1 - sa);
    if (alpha <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    const mix = (s, d) => (s * sa + d * da * (1 - sa)) / alpha;
    return {
      r: clampChannel(mix(src.r, dst.r)),
      g: clampChannel(mix(src.g, dst.g)),
      b: clampChannel(mix(src.b, dst.b)),
      a: alpha,
    };
  }

  /** `color` with its alpha scaled by `factor`. The straight color stays. */
  function scaleAlpha(color, factor) {
    const alpha = clampUnit((color.a ?? 1) * factor);
    if (alpha <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    return { r: color.r, g: color.g, b: color.b, a: alpha };
  }

  /**
   * One `feComposite`. `src` is `in` and `dst` is `in2`.
   *
   * `in` keeps `src` only where `dst` is opaque, which is a flood cut to
   * the glyphs. An operator this does not read is null.
   */
  function compositePrimitive(node, src, dst) {
    const op = String(node.getAttribute("operator") || "over")
      .trim()
      .toLowerCase();
    const sa = src.a ?? 1;
    const da = dst.a ?? 1;
    if (op === "over") return sourceOver(src, dst);
    if (op === "in") return scaleAlpha(src, da);
    if (op === "out") return scaleAlpha(src, 1 - da);
    if (op === "atop" || op === "xor") {
      const srcWeight = op === "atop" ? da : 1 - da;
      const dstWeight = 1 - sa;
      const alpha = sa * srcWeight + da * dstWeight;
      if (alpha <= 0) return { r: 0, g: 0, b: 0, a: 0 };
      const mix = (s, d) => (s * sa * srcWeight + d * da * dstWeight) / alpha;
      return { r: clampChannel(mix(src.r, dst.r)), g: clampChannel(mix(src.g, dst.g)), b: clampChannel(mix(src.b, dst.b)), a: alpha };
    }
    if (op === "lighter") {
      const alpha = clampUnit(sa + da);
      if (alpha <= 0) return { r: 0, g: 0, b: 0, a: 0 };
      const mix = (s, d) => (s * sa + d * da) / alpha;
      return { r: clampChannel(mix(src.r, dst.r)), g: clampChannel(mix(src.g, dst.g)), b: clampChannel(mix(src.b, dst.b)), a: alpha };
    }
    if (op === "arithmetic") {
      const k1 = svgNumber(node.getAttribute("k1"), 0);
      const k2 = svgNumber(node.getAttribute("k2"), 0);
      const k3 = svgNumber(node.getAttribute("k3"), 0);
      const k4 = svgNumber(node.getAttribute("k4"), 0);
      if (k1 === null || k2 === null || k3 === null || k4 === null) return null;
      const premul = (s, d) => clampUnit(k1 * (s / 255) * sa * (d / 255) * da + k2 * (s / 255) * sa + k3 * (d / 255) * da + k4);
      const alpha = clampUnit(k1 * sa * da + k2 * sa + k3 * da + k4);
      if (alpha <= 0) return { r: 0, g: 0, b: 0, a: 0 };
      return {
        r: clampChannel((premul(src.r, dst.r) / alpha) * 255),
        g: clampChannel((premul(src.g, dst.g) / alpha) * 255),
        b: clampChannel((premul(src.b, dst.b) / alpha) * 255),
        a: alpha,
      };
    }
    return null;
  }

  /**
   * One `feBlend`. `src` is `in` and `dst` is `in2`, the backdrop.
   *
   * Normal is source-over. The other modes are the same blends a CSS
   * `mix-blend-mode` uses. A mode this cannot read, or a partial alpha,
   * is null so the caller keeps the text.
   */
  function blendPrimitive(node, src, dst) {
    const mode = String(node.getAttribute("mode") || "normal")
      .trim()
      .toLowerCase();
    if (!mode || mode === "normal") return sourceOver(src, dst);
    if ((src.a ?? 1) < 0.98 || (dst.a ?? 1) < 0.98) return null;
    return blendColor(src, dst, mode);
  }

  /**
   * `feMerge` composites its nodes bottom to top with source-over.
   *
   * The first node is the back layer. A missing input is null, and the
   * caller keeps the text. No nodes at all paint nothing.
   */
  function mergePrimitive(node, results, previous) {
    const nodes = [];
    for (const child of node.children || []) {
      if (String(child.localName || "").toLowerCase() === "femergenode") nodes.push(child);
    }
    if (!nodes.length) return { r: 0, g: 0, b: 0, a: 0 };
    let acc = null;
    for (const child of nodes) {
      const input = svgInput(child, "in", results, previous);
      if (!input) return null;
      const layer = { r: input.r, g: input.g, b: input.b, a: input.a ?? 1 };
      acc = acc ? sourceOver(layer, acc) : layer;
    }
    return acc;
  }

  /**
   * One `feTile` of a solid pixel.
   *
   * Tiling repeats that pixel across the filter region, so a white flood
   * stays white and a cut flood stays the color of the glyph.
   */
  function tilePrimitive(node, results, previous) {
    const input = svgInput(node, "in", results, previous);
    if (!input) return null;
    return { r: input.r, g: input.g, b: input.b, a: input.a ?? 1 };
  }

  /**
   * One `feConvolveMatrix` of order 1, or null when the kernel is spatial.
   *
   * A single weight is a per-pixel scale plus the bias. A zero kernel with
   * bias 1 paints white and keeps the alpha when `preserveAlpha` is set.
   * The identity kernel leaves the pixel. A larger order reads the neighbors,
   * which this does not, so the caller keeps the text.
   */
  function convolvePrimitive(node, input) {
    const order = String(node.getAttribute("order") || "3")
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    const width = order[0];
    const height = order.length > 1 ? order[1] : width;
    if (width !== 1 || height !== 1) return null;
    const kernel = String(node.getAttribute("kernelMatrix") || "")
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (kernel.length !== 1 || !Number.isFinite(kernel[0])) return null;
    const bias = svgNumber(node.getAttribute("bias"), 0);
    if (bias === null) return null;
    const divisorAttr = node.getAttribute("divisor");
    let divisor;
    if (divisorAttr === null || String(divisorAttr).trim() === "") divisor = kernel[0] === 0 ? 1 : kernel[0];
    else divisor = svgNumber(divisorAttr, null);
    if (!divisor) return null;
    const preserve = String(node.getAttribute("preserveAlpha") || "false")
      .trim()
      .toLowerCase() === "true";
    const alpha = input.a ?? 1;
    const channel = (value) => clampUnit((kernel[0] * (value / 255) * alpha) / divisor + bias);
    const outAlpha = preserve ? alpha : clampUnit((kernel[0] * alpha) / divisor + bias);
    if (outAlpha <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    return {
      r: clampChannel((channel(input.r) / outAlpha) * 255),
      g: clampChannel((channel(input.g) / outAlpha) * 255),
      b: clampChannel((channel(input.b) / outAlpha) * 255),
      a: outAlpha,
    };
  }

  /**
   * One `feMorphology`. Dilate keeps the pixel. A wide erode clears it.
   *
   * Erode eats the alpha from every edge. When the radius takes at least a
   * quarter of the font size off each side, a stem at that size is gone, so
   * the pixel is transparent. A smaller erode only thins the stroke, and the
   * color stays. A radius this cannot read is null.
   */
  function morphologyPrimitive(node, input, element) {
    const op = String(node.getAttribute("operator") || "erode")
      .trim()
      .toLowerCase();
    if (op === "dilate") return { r: input.r, g: input.g, b: input.b, a: input.a ?? 1 };
    if (op !== "erode") return null;
    const radii = String(node.getAttribute("radius") || "0")
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (!radii.length || radii.some((value) => !Number.isFinite(value))) return null;
    const radius = Math.min(...radii);
    const style = element && typeof getComputedStyle === "function" ? getComputedStyle(element) : null;
    const font = style ? cssPx(style.fontSize) : null;
    if (font === null) return null;
    if (radius * 2 >= font * 0.5) return { r: 0, g: 0, b: 0, a: 0 };
    return { r: input.r, g: input.g, b: input.b, a: input.a ?? 1 };
  }

  /** Whether `feImage` is stretched across the whole filter region. */
  function coversFilterRegion(node) {
    const raw = (name, fallback) => String(node.getAttribute(name) ?? fallback).trim().toLowerCase();
    const zero = (value) => value === "0" || value === "0%" || value === "0px";
    const full = (value) => value === "100%";
    return zero(raw("x", "0")) && zero(raw("y", "0")) && full(raw("width", "")) && full(raw("height", ""));
  }

  /**
   * The solid fill of an SVG image URL, or null when it is not one color.
   *
   * A data URL whose markup names one fill is that paint, stretched over the
   * filter region by the caller. A photo or a markup this cannot read stays.
   */
  function solidSvgFill(href) {
    const text = String(href || "");
    const marker = "data:image/svg+xml";
    const at = text.toLowerCase().indexOf(marker);
    if (at < 0) return null;
    let body = text.slice(at + marker.length);
    if (body.startsWith(";")) {
      const comma = body.indexOf(",");
      if (comma < 0) return null;
      if (body.slice(0, comma).toLowerCase().includes("base64")) return null;
      body = body.slice(comma + 1);
    } else if (body.startsWith(",")) body = body.slice(1);
    else return null;
    let xml = body;
    try {
      xml = decodeURIComponent(body);
    } catch {
      return null;
    }
    const fill = /fill=(?:"|')([^"']+)(?:"|')/i.exec(xml);
    if (!fill) return null;
    const color = paintedChannels(fill[1]);
    if (!color) return null;
    return { r: color.r, g: color.g, b: color.b, a: color.a ?? 1 };
  }

  /**
   * `color` through the SVG filter `args` points at.
   *
   * Each primitive recolors one solid pixel: a flood replaces it, a color
   * matrix or a component transfer maps its channels, and a blend or a
   * composite mixes two stored results. A merge stacks those results. A
   * tile repeats a solid pixel. An order-1 convolve scales it. A wide erode
   * clears it, and a dilate leaves it. A specular light replaces the glyph
   * with a highlight that does not cover the flat face, so the page shows
   * through. A blur or an offset leaves a flat pixel as it is. A diffuse
   * light, a displacement, or a filter that is not in the page is not a
   * color this can place, so this is null and the caller keeps the text.
   */
  function svgFilterColor(color, args, element) {
    const id = /#([^)"'\s]+)/.exec(String(args));
    const doc = element?.ownerDocument;
    if (!id || !doc || typeof doc.getElementById !== "function") return null;
    const filter = doc.getElementById(id[1]);
    if (!filter) return null;
    const kids = filter.children;
    if (!kids || !kids.length) return null;
    const source = { r: color.r, g: color.g, b: color.b, a: color.a ?? 1 };
    const results = new Map([
      ["SourceGraphic", source],
      ["SourceAlpha", { r: 0, g: 0, b: 0, a: source.a }],
    ]);
    let previous = source;
    for (const kid of kids) {
      const name = String(kid.localName || "").toLowerCase();
      let output = null;
      if (name === "feflood") {
        output = floodPrimitive(kid);
      } else if (
        name === "fecolormatrix" ||
        name === "fecomponenttransfer" ||
        name === "feblend" ||
        name === "fecomposite" ||
        name === "fegaussianblur" ||
        name === "feoffset"
      ) {
        const input = svgInput(kid, "in", results, previous);
        if (input === undefined) return null;
        if (name === "fecolormatrix") output = colorMatrix(input, kid);
        else if (name === "fecomponenttransfer") output = componentTransfer(input, kid);
        else if (name === "fegaussianblur" || name === "feoffset") output = { r: input.r, g: input.g, b: input.b, a: input.a ?? 1 };
        else {
          const second = svgInput(kid, "in2", results, previous);
          if (second === undefined) return null;
          output = name === "feblend" ? blendPrimitive(kid, input, second) : compositePrimitive(kid, input, second);
        }
      } else if (name === "femerge") {
        output = mergePrimitive(kid, results, previous);
      } else if (name === "fetile") {
        output = tilePrimitive(kid, results, previous);
      } else if (name === "feconvolvematrix") {
        const input = svgInput(kid, "in", results, previous);
        if (input === undefined) return null;
        output = convolvePrimitive(kid, input);
      } else if (name === "femorphology") {
        const input = svgInput(kid, "in", results, previous);
        if (input === undefined) return null;
        output = morphologyPrimitive(kid, input, element);
      } else if (name === "fespecularlighting") {
        output = { r: 0, g: 0, b: 0, a: 0 };
      } else if (name === "feimage") {
        if (!coversFilterRegion(kid)) return null;
        const href = kid.getAttribute("href") || kid.getAttribute("xlink:href") || "";
        output = solidSvgFill(href);
      } else {
        return null;
      }
      if (!output) return null;
      const result = String(kid.getAttribute("result") || "").trim();
      if (result) results.set(result, output);
      previous = output;
    }
    return previous;
  }

  /**
   * `color` after one filter function.
   *
   * Null when the function is not a recolor this can apply. The caller then
   * keeps the text instead of guessing the pixel away. Opacity is not a
   * recolor here: a partial fade still leaves the glyph, and a zero opacity
   * is already hidden before the contrast check.
   */
  function filterStepColor(color, step, element) {
    const amount = () => filterAmount(step.args);
    if (step.name === "blur" || step.name === "drop-shadow" || step.name === "opacity") return color;
    if (step.name === "brightness") {
      const value = amount();
      if (value === null || value < 0) return null;
      return mapChannels(color, value, 0);
    }
    if (step.name === "contrast") {
      const value = amount();
      if (value === null || value < 0) return null;
      return mapChannels(color, value, 127.5 * (1 - value));
    }
    if (step.name === "invert") {
      const value = amount();
      if (value === null) return null;
      return mapChannels(color, 1 - 2 * value, 255 * value);
    }
    if (step.name === "grayscale") {
      const value = amount();
      if (value === null) return null;
      return matrixChannels(color, grayscaleMatrix(value));
    }
    if (step.name === "sepia") {
      const value = amount();
      if (value === null) return null;
      return matrixChannels(color, sepiaMatrix(value));
    }
    if (step.name === "saturate") {
      const value = amount();
      if (value === null || value < 0) return null;
      return matrixChannels(color, saturateMatrix(value));
    }
    if (step.name === "hue-rotate") {
      const value = filterAngle(step.args);
      if (value === null) return null;
      return matrixChannels(color, hueMatrix(value));
    }
    if (step.name === "url") return svgFilterColor(color, step.args, element);
    return null;
  }

  /**
   * `color` through `filter`, left to right, or null when a step is not one
   * this can apply. `none` leaves the color alone.
   */
  function applyFilterList(color, filter, element) {
    const steps = filterSteps(filter);
    if (!steps) return null;
    let current = color;
    for (const step of steps) {
      const next = filterStepColor(current, step, element);
      if (!next) return null;
      current = next;
    }
    return current;
  }

  /**
   * One channel of `source` blended over `backdrop`.
   *
   * Null when `mode` is not a separable blend this can place. Both channels
   * are 0–255. The result is 0–1, before it is scaled back. Overlay, burn,
   * and soft-light of dark type on white come out white. Hard-light keeps
   * the dark channel.
   */
  function blendChannel(source, backdrop, mode) {
    const s = source / 255;
    const b = backdrop / 255;
    if (mode === "multiply") return b * s;
    if (mode === "screen") return 1 - (1 - b) * (1 - s);
    if (mode === "overlay") return b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
    if (mode === "darken") return Math.min(b, s);
    if (mode === "lighten") return Math.max(b, s);
    if (mode === "color-dodge") {
      if (b <= 0) return 0;
      if (s >= 1) return 1;
      return Math.min(1, b / (1 - s));
    }
    if (mode === "color-burn") {
      if (b >= 1) return 1;
      if (s <= 0) return 0;
      return 1 - Math.min(1, (1 - b) / s);
    }
    if (mode === "hard-light") return s <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
    if (mode === "soft-light") {
      if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
      const dodge = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
      return b + (2 * s - 1) * (dodge - b);
    }
    if (mode === "difference") return Math.abs(b - s);
    if (mode === "exclusion") return b + s - 2 * b * s;
    if (mode === "plus-lighter") return Math.min(1, b + s);
    return null;
  }

  /** Luminosity the non-separable blends use. Not the contrast luminance. */
  function blendLum(color) {
    return 0.3 * color.r + 0.59 * color.g + 0.11 * color.b;
  }

  /** Saturation of a 0–1 color: the spread from its darkest channel to its lightest. */
  function blendSat(color) {
    return Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b);
  }

  /**
   * `color` pulled back into 0–1 without moving its luminosity.
   *
   * A channel that lands outside the range is scaled about the luminosity,
   * which is how a hue or a saturation stays the color it was given.
   */
  function clipBlend(color) {
    const lum = blendLum(color);
    const low = Math.min(color.r, color.g, color.b);
    const high = Math.max(color.r, color.g, color.b);
    if (low < 0 && lum !== low) {
      const scale = lum / (lum - low);
      return {
        r: lum + (color.r - lum) * scale,
        g: lum + (color.g - lum) * scale,
        b: lum + (color.b - lum) * scale,
      };
    }
    if (high > 1 && high !== lum) {
      const scale = (1 - lum) / (high - lum);
      return {
        r: lum + (color.r - lum) * scale,
        g: lum + (color.g - lum) * scale,
        b: lum + (color.b - lum) * scale,
      };
    }
    return color;
  }

  /** `color` shifted so its luminosity is `lum`, then clipped. */
  function setBlendLum(color, lum) {
    const delta = lum - blendLum(color);
    return clipBlend({ r: color.r + delta, g: color.g + delta, b: color.b + delta });
  }

  /**
   * `color` with its saturation replaced by `sat`.
   *
   * The darkest channel goes to zero and the lightest goes to `sat`. A gray
   * has no channel to scale, so the result is black and the luminosity step
   * paints it.
   */
  function setBlendSat(color, sat) {
    const order = [
      { key: "r", value: color.r },
      { key: "g", value: color.g },
      { key: "b", value: color.b },
    ].sort((left, right) => left.value - right.value);
    const out = { r: 0, g: 0, b: 0 };
    const span = order[2].value - order[0].value;
    if (span > 0) {
      out[order[1].key] = ((order[1].value - order[0].value) * sat) / span;
      out[order[2].key] = sat;
    }
    return out;
  }

  /**
   * A non-separable blend, or null when `mode` is not one.
   *
   * Hue, saturation, and color take the backdrop's luminosity, so dark type
   * on white becomes white. Luminosity keeps the type's darkness and the
   * backdrop's hue, which on white is a dark gray.
   */
  function nonSeparableBlend(source, backdrop, mode) {
    const cs = { r: source.r / 255, g: source.g / 255, b: source.b / 255 };
    const cb = { r: backdrop.r / 255, g: backdrop.g / 255, b: backdrop.b / 255 };
    let mixed = null;
    if (mode === "hue") mixed = setBlendLum(setBlendSat(cs, blendSat(cb)), blendLum(cb));
    else if (mode === "saturation") mixed = setBlendLum(setBlendSat(cb, blendSat(cs)), blendLum(cb));
    else if (mode === "color") mixed = setBlendLum(cs, blendLum(cb));
    else if (mode === "luminosity") mixed = setBlendLum(cb, blendLum(cs));
    if (!mixed) return null;
    return {
      r: clampChannel(mixed.r * 255),
      g: clampChannel(mixed.g * 255),
      b: clampChannel(mixed.b * 255),
      a: 1,
    };
  }

  /** `color` blended over `backdrop` by `mode`, or null when `mode` is not one this reads. */
  function blendColor(color, backdrop, mode) {
    const nonSeparable = ["hue", "saturation", "color", "luminosity"];
    if (nonSeparable.includes(mode)) return nonSeparableBlend(color, backdrop, mode);
    const r = blendChannel(color.r, backdrop.r, mode);
    const g = blendChannel(color.g, backdrop.g, mode);
    const b = blendChannel(color.b, backdrop.b, mode);
    if (r === null || g === null || b === null) return null;
    return { r: clampChannel(r * 255), g: clampChannel(g * 255), b: clampChannel(b * 255), a: 1 };
  }

  /**
   * The offset copy a CSS `drop-shadow()` paints, or null when the arguments
   * cannot be read.
   *
   * The color may lead or follow the lengths. Two lengths are the offset and
   * the blur is zero; a third length is the blur. A computed filter writes
   * pixels, so a length in `em` is left unread.
   */
  function parseDropShadow(args) {
    const text = String(args || "").trim();
    if (!text) return null;
    let colorText = "";
    let rest = text;
    const fn = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/i.exec(text);
    if (fn) {
      let depth = 0;
      let end = -1;
      for (let i = fn.index; i < text.length; i += 1) {
        if (text[i] === "(") depth += 1;
        else if (text[i] === ")") {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      if (end < 0) return null;
      colorText = text.slice(fn.index, end);
      rest = `${text.slice(0, fn.index)} ${text.slice(end)}`.trim();
    } else {
      const hex = /#[0-9a-f]{3,8}\b/i.exec(text);
      if (hex) {
        colorText = hex[0];
        rest = `${text.slice(0, hex.index)} ${text.slice(hex.index + hex[0].length)}`.trim();
      }
    }
    const numbers = [];
    const words = [];
    for (const token of rest.split(/\s+/).filter(Boolean)) {
      if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:px)?$/i.test(token)) numbers.push(token);
      else if (/^[a-z]+$/i.test(token)) words.push(token);
      else return null;
    }
    if (!colorText) colorText = words[0] || "";
    if (!colorText || numbers.length < 2 || numbers.length > 3) return null;
    const px = numbers.map((token) => lengthPx(token));
    if (px.some((value) => value === null)) return null;
    const color = rgbParts(colorText);
    if (!color) return null;
    return { dx: px[0], dy: px[1], blur: px[2] || 0, color };
  }

  /**
   * Ink a `drop-shadow()` adds beside `source`, or null when it cannot be read.
   *
   * The shadow is the alpha mask drawn in its own color, under the glyph and
   * shifted by the offset. An opaque glyph with no offset and no blur covers
   * that copy, so the shadow adds nothing. A transparent mask has nothing to
   * shift. Anything else is a second paint, and a later filter recolors it
   * with the glyph.
   */
  function dropShadowExtra(step, source) {
    const parsed = parseDropShadow(step.args);
    if (!parsed) return null;
    const alpha = source.a ?? 1;
    if (alpha <= 0.02) return undefined;
    const opaque = alpha >= 0.98;
    const spills = Math.abs(parsed.dx) > 0.5 || Math.abs(parsed.dy) > 0.5 || parsed.blur > 0.5;
    if (opaque && !spills) return undefined;
    const shadowAlpha = Math.min(parsed.color.a ?? 1, alpha);
    if (shadowAlpha <= 0.02) return undefined;
    return { r: parsed.color.r, g: parsed.color.g, b: parsed.color.b, a: shadowAlpha };
  }

  /**
   * Whether `ink` drawn over `field` has no contrast once filters and blend
   * modes have recolored both.
   *
   * `fieldAt` is the element that paints `field`. Null means the chip belongs
   * to the paint itself — the element's own background, or a pseudo's — so
   * every effect from here out recolors the chip along with the glyph. A
   * filter on an element recolors the group it paints. The glyph is always
   * in that group. The chip is in it only when the element painted the chip
   * or contains whoever did. That is the washed word on an unfiltered page:
   * the glyph goes white and the page behind the filter stays white.
   * `leading` is a pseudo's own style, applied before the host's. A blend
   * then mixes the group with the backdrop behind that element. The glyph
   * and the chip share that backdrop when the chip is in the group, and the
   * glyph mixes alone when the chip is the backdrop. A drop shadow is a
   * second paint in that same group: white type with a dark offset copy is
   * ink even when the type itself matches the page. A filter or a blend
   * this cannot read leaves the text.
   */
  function effectsBlanks(ink, field, fieldAt, element, leading) {
    let fg = { r: ink.r, g: ink.g, b: ink.b, a: ink.a ?? 1 };
    let bg = { r: field.r, g: field.g, b: field.b, a: 1 };
    let shadows = [];
    const applyFilter = (filter, host, covers) => {
      const steps = filterSteps(filter);
      if (!steps) return false;
      for (const step of steps) {
        if (step.name === "drop-shadow") {
          const extra = dropShadowExtra(step, fg);
          if (extra === null) return false;
          if (extra) shadows.push(extra);
          continue;
        }
        const next = filterStepColor(fg, step, host);
        if (!next) return false;
        fg = next;
        const painted = [];
        for (const shadow of shadows) {
          const out = filterStepColor(shadow, step, host);
          if (!out) return false;
          painted.push(out);
        }
        shadows = painted;
        if (!covers) continue;
        const nextBg = filterStepColor(bg, step, host);
        if (!nextBg) return false;
        bg = nextBg;
      }
      return true;
    };
    const applyBlend = (mode, backdropStart, covers) => {
      const blended = blendGroup(fg, bg, covers, mode, backdropStart);
      if (blended === null) return false;
      fg = blended.fg;
      bg = blended.bg;
      const blend = String(mode || "normal")
        .trim()
        .toLowerCase();
      if (!blend || blend === "normal" || !shadows.length) return true;
      if (!isElementNode(backdropStart)) return false;
      const behind = solidGround(backdropStart);
      if (!behind) return false;
      const painted = [];
      for (const shadow of shadows) {
        if ((shadow.a ?? 1) < 0.98) return false;
        const out = blendColor(shadow, behind.color, blend);
        if (!out) return false;
        painted.push(out);
      }
      shadows = painted;
      return true;
    };
    if (leading) {
      if (!applyFilter(leading.filter, element, fieldAt === null)) return false;
      if (!applyBlend(leading.mixBlendMode, element, fieldAt === null)) return false;
    }
    for (let current = element; isElementNode(current); current = flatParent(current)) {
      const style = getComputedStyle(current);
      const covers = fieldAt === null || current === fieldAt || flatContains(current, fieldAt);
      if (!applyFilter(style.filter, current, covers)) return false;
      if (!applyBlend(style.mixBlendMode, flatParent(current), covers)) return false;
    }
    // 1.15 is the same color. Difference and exclusion of the body color on
    // the page land near 1.3, and the page shows only a trace, so a blend or
    // a filter that leaves a trace counts as no ink. Hard-light, multiply,
    // and luminosity stay far above it. A shadow that still contrasts is
    // the ink, even when the glyph itself washed out.
    const blank = (color) => contrastRatio(compositeOver(color, bg), bg) < 1.35;
    if (!blank(fg)) return false;
    for (const shadow of shadows) {
      if (!blank(shadow)) return false;
    }
    return true;
  }

  /**
   * The group `element` paints, blended with the backdrop behind it.
   *
   * `covers` means the chip beside the glyph is in the group, so it blends
   * with the same backdrop. Otherwise the chip is that backdrop, or behind
   * it, and only the glyph mixes. The backdrop search starts at
   * `backdropStart`: the host, for a pseudo, and the parent, for an element,
   * so a chip on the host is behind the label and not behind the host
   * itself. Normal is the group as it stands. A mode this cannot read, or a
   * backdrop that is not one color, is null.
   */
  function blendGroup(fg, bg, covers, mode, backdropStart) {
    const blend = String(mode || "normal")
      .trim()
      .toLowerCase();
    if (!blend || blend === "normal") return { fg, bg };
    if (!isElementNode(backdropStart)) return null;
    const behind = solidGround(backdropStart);
    if (!behind) return null;
    const nextFg = blendColor(fg, behind.color, blend);
    if (!nextFg) return null;
    if (!covers) return { fg: nextFg, bg };
    const nextBg = blendColor(bg, behind.color, blend);
    if (!nextBg) return null;
    return { fg: nextFg, bg: nextBg };
  }

  /**
   * The opaque background actually behind `element`, or null when there
   * isn't one this can be sure of.
   *
   * A uniform opaque gradient is that one color, the same as a solid chip.
   * A photo, a gradient whose stops differ, or a layer this cannot place
   * can be any color under the glyphs, so the text stays. A translucent
   * layer is a blend with whatever is behind it, and guessing that blend
   * would drop text that is still readable. The walk stops at the first
   * solid layer. No solid layer at all — a transparent page, whose canvas
   * color is not in the computed style — keeps the text.
   */
  function opaqueBackground(element) {
    for (let current = element; isElementNode(current); current = flatParent(current)) {
      const style = getComputedStyle(current);
      if (style.backgroundImage && style.backgroundImage !== "none") return backgroundBackdrop(style, current);
      const bg = rgbParts(style.backgroundColor);
      if (!bg) return null;
      if (bg.a >= 0.92) return bg;
      if (bg.a > 0.02) return null;
    }
    return null;
  }

  /**
   * Whether `paint` drawn over `element`'s background leaves no contrast.
   *
   * Only a near-match against a solid opaque background counts. Anything
   * else — an unparsed color, a missing background, a photo behind the
   * line — is ink.
   */
  function paintMatchesGround(element, paint) {
    return contrastBlanks(rgbParts(paint), element);
  }

  /**
   * Whether `fg` drawn over `element` leaves no contrast.
   *
   * Only a near-match against one opaque color counts. Anything else — an
   * unparsed color, a missing background, a photo behind the line — is ink.
   */
  function contrastBlanks(fg, element) {
    if (!fg || fg.a <= 0 || !isElementNode(element)) return false;
    const bg = opaqueBackground(element);
    if (!bg) return false;
    // Below this the two colors are the same color for any practical purpose.
    return contrastRatio(compositeOver(fg, bg), bg) < 1.15;
  }

  /**
   * Whether every covering image is one opaque color that matches the ground.
   *
   * A clipped gradient is the glyph paint. White letters on a white page are
   * blank when that paint is one color and the page is the same color. A
   * photo, a gradient whose stops differ, or a color this cannot place stays.
   */
  function uniformCoverBlanks(style, element) {
    const images = splitCssList(style.backgroundImage).filter((image) => image && image !== "none");
    let paint = null;
    for (const image of images) {
      const flat = uniformGradient(image);
      if (!flat || flat.varied) return false;
      if (flat.color.a <= 0.02) continue;
      if (flat.color.a < 0.92) return false;
      if (paint && !samePaint(paint, flat.color)) return false;
      paint = flat.color;
    }
    if (!paint) return false;
    const start = flatParent(element);
    return contrastBlanks(paint, start);
  }

  /**
   * The border box `style` paints into, with that style's own padding.
   *
   * The host's rectangle is the box. A generated label's padding lives on
   * `style`, not on the host, and an empty host is that label. The content
   * edge is where the glyphs are, so a tile in the padding can be told from
   * one that meets them.
   */
  function stylePaintBox(style, element) {
    const rect = element && typeof element.getBoundingClientRect === "function" ? element.getBoundingClientRect() : null;
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
    const edge = (value) => cssPx(value) ?? 0;
    const borderLeft = edge(style.borderLeftWidth);
    const borderRight = edge(style.borderRightWidth);
    const borderTop = edge(style.borderTopWidth);
    const borderBottom = edge(style.borderBottomWidth);
    return {
      x: rect.x,
      y: rect.y,
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
      borderLeft,
      borderRight,
      borderTop,
      borderBottom,
      contentLeft: borderLeft + edge(style.paddingLeft),
      contentRight: borderRight + edge(style.paddingRight),
      contentTop: borderTop + edge(style.paddingTop),
      contentBottom: borderBottom + edge(style.paddingBottom),
    };
  }

  /**
   * Whether every background image misses the glyphs.
   *
   * The tile is the image's size, position, repeat, and origin. A repeat
   * that fills the origin covers that box. One copy in the padding misses
   * the glyphs. A gradient is not that tile: the stops are the ink, so a
   * gap or a disk that misses the glyphs leaves the line blank even when
   * the image covers the box. Null when a layer cannot be placed, so the
   * caller keeps the text.
   */
  function backgroundImageMisses(style, element) {
    const images = splitCssList(style.backgroundImage);
    if (!images.length || images.every((image) => !image || image === "none")) return null;
    const count = images.length;
    const sizes = repeatCssList(splitCssList(style.backgroundSize), count);
    const repeats = repeatCssList(splitCssList(style.backgroundRepeat || "repeat"), count);
    const positions = repeatCssList(splitCssList(style.backgroundPosition), count);
    const origins = repeatCssList(splitCssList(style.backgroundOrigin || "padding-box"), count);
    const box = stylePaintBox(style, element);
    if (!box) return null;
    const previous = paintBoxOverride;
    paintBoxOverride = box;
    try {
      for (let i = 0; i < count; i += 1) {
        if (!images[i] || images[i] === "none") continue;
        const origin = origins[i] || "padding-box";
        const tile = maskTile(sizes[i], repeats[i], positions[i], element, origin, "no-clip");
        if (!tile) {
          if (gradientFunction(images[i]) && gradientImageMissesGlyphs(images[i], sizes[i], repeats[i], positions[i], element, origin)) {
            continue;
          }
          return null;
        }
        if (tile.kind === "empty") continue;
        if (gradientImageMissesGlyphs(images[i], sizes[i], repeats[i], positions[i], element, origin)) continue;
        if (tile.kind === "full") return false;
        if (!regionMissesGlyphs(tile.x, tile.y, tile.x + tile.w, tile.y + tile.h, box, box.width, box.height)) {
          return false;
        }
      }
      return true;
    } finally {
      paintBoxOverride = previous;
    }
  }

  /**
   * Whether a gradient image's ink misses the glyphs.
   *
   * The geometry is the one a mask already uses: the stops, the size, and
   * the position. Each copy is asked on its own, so a band in the padding of
   * every repeated tile misses the glyphs even when the tiles cover the line.
   * A gap between two bands and a disk in the padding paint nothing on the
   * glyphs. False when the image is not a gradient, or the ink cannot be
   * placed, so the tile decides.
   */
  /**
   * Glyph boxes for one image, in the paint box.
   *
   * The element's own text is the letters, which sit inside the line box.
   * The line box is taller than those letters, so a tile that only meets the
   * leading still misses them. A generated label has no text of its own, and
   * its padding is not the host's, so the content box is the fallback.
   */
  function imageGlyphRects(element) {
    const box = paintRect(element);
    if (!box) return [];
    const live = element && typeof getComputedStyle === "function" ? getComputedStyle(element) : null;
    const edge = (value) => cssPx(value) ?? 0;
    const own =
      live &&
      Math.abs((box.contentTop || 0) - (edge(live.borderTopWidth) + edge(live.paddingTop))) < 0.5 &&
      Math.abs((box.contentLeft || 0) - (edge(live.borderLeftWidth) + edge(live.paddingLeft))) < 0.5 &&
      Math.abs((box.contentRight || 0) - (edge(live.borderRightWidth) + edge(live.paddingRight))) < 0.5 &&
      Math.abs((box.contentBottom || 0) - (edge(live.borderBottomWidth) + edge(live.paddingBottom))) < 0.5;
    const doc = own && element.ownerDocument;
    if (doc && typeof doc.createTreeWalker === "function" && typeof NodeFilter !== "undefined") {
      const out = [];
      const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        for (const rect of textRects(node)) {
          out.push({
            x0: rect.left - box.left,
            y0: rect.top - box.top,
            x1: rect.right - box.left,
            y1: rect.bottom - box.top,
          });
        }
        node = walker.nextNode();
      }
      if (out.length) return out;
    }
    const span = glyphSpan(box);
    if (!span) return [];
    return [{ x0: span.left, y0: span.top, x1: span.right, y1: span.bottom }];
  }

  function gradientImageMissesGlyphs(image, size, repeat, position, element, origin) {
    if (!gradientFunction(image)) return false;
    const placed = placedImage(size, repeat, position, element, origin);
    if (!placed || placed.empty || !placed.layout.tiles || !placed.layout.tiles.length) return false;
    const copies = placed.layout.tiles;
    const sample = copies[0];
    const hits = gradientHitTest(image, { w: sample.w, h: sample.h }, "");
    if (!hits) return false;
    const glyphs = imageGlyphRects(element);
    if (!glyphs.length) return false;
    for (const glyph of glyphs) {
      for (const tile of copies) {
        const imageRect = {
          x0: placed.area.x + tile.x,
          y0: placed.area.y + tile.y,
          x1: placed.area.x + tile.x + tile.w,
          y1: placed.area.y + tile.y + tile.h,
        };
        const rect = intersectAxis(glyph, imageRect);
        if (!rect) continue;
        const local = {
          x0: rect.x0 - imageRect.x0,
          y0: rect.y0 - imageRect.y0,
          x1: rect.x1 - imageRect.x0,
          y1: rect.y1 - imageRect.y0,
        };
        if (hits(local)) return false;
      }
    }
    return true;
  }

  /**
   * Whether a background clipped to the glyphs leaves no ink.
   *
   * `background-clip: text` paints that background in the shape of the
   * glyphs. A list clips each image on its own, and only a layer clipped to
   * the glyphs can paint them: the field behind the line is a different
   * layer. An image is ink only where it meets those glyphs. One color that
   * matches the ground is blank, the same as white letters on a white page.
   * A tile that sits in the padding leaves the image blank, and so does a gradient whose
   * opaque stops miss them. The color is painted behind every part the image
   * leaves clear, so a gap or a missed tile still shows `background-color`
   * when that color is clipped to the glyphs too. That color is the glyph
   * color when it is visible against the box behind the element. An image
   * this cannot place stays. A solid chip is compared with the box behind
   * the element and not with itself: the element's own chip is the paint,
   * and a pseudo's chip is compared with the host. A chip that matches that
   * ground is the same blank as white letters on a white page. A translucent
   * chip is a blend, and the glyphs stay. Null when the background is not
   * clipped to the glyphs, or it adds no color, so the caller still decides.
   */
  function clippedBackgroundBlanks(style, element) {
    const clip = String(style.webkitBackgroundClip || style.backgroundClip || "")
      .trim()
      .toLowerCase();
    const clips = splitCssList(clip);
    if (!clips.includes("text")) return null;
    if (clip !== "text") return clippedListBlanks(style, element, clips);
    let imageMisses = false;
    if (style.backgroundImage && style.backgroundImage !== "none") {
      const misses = backgroundImageMisses(style, element);
      if (misses === null) return false;
      if (!misses) return uniformCoverBlanks(style, element);
      imageMisses = true;
    }
    return clippedChipBlanks(style, element, imageMisses);
  }

  /** One blend mode per background layer. A short list repeats. `normal` is the default. */
  function clipBlendModes(style, count) {
    const listed = splitCssList(String(style.backgroundBlendMode || "normal")).map((mode) => mode.toLowerCase());
    return repeatCssList(listed.length ? listed : ["normal"], count);
  }

  /**
   * `src` painted over `dst` by `mode`.
   *
   * The bottom layer of a clip list is the paint itself: a single image
   * clipped to the glyphs does not blend with the background color. Each
   * layer above blends with what is already there. Normal is source-over.
   * A mode this cannot read, or a partial alpha, is null.
   */
  function paintLayer(src, dst, mode) {
    if (!dst) return { r: src.r, g: src.g, b: src.b, a: src.a ?? 1 };
    if (!mode || mode === "normal") return sourceOver(src, dst);
    if ((src.a ?? 1) < 0.98 || (dst.a ?? 1) < 0.98) return null;
    return blendColor(src, dst, mode);
  }

  /**
   * Whether a clip list leaves the glyphs blank.
   *
   * Each image uses the clip at its own index, and a short list repeats.
   * A layer clipped to the padding or the border paints the field, not the
   * glyphs. The top glyph layer that meets the line is the paint: it is ink
   * when that color contrasts with the field, so white letters on a red box
   * stay and white letters on a white page do not. A blend mixes that layer
   * with the one under it, back to front, so two white clips in difference
   * are black type and a black clip screened over white padding disappears.
   * A transparent gradient paints nothing. When every glyph layer misses,
   * the color still shows through if the bottom layer is clipped to the
   * glyphs, and that color is compared with the box behind the element
   * rather than with itself. A layer this cannot place stays.
   */
  function clippedListBlanks(style, element, clips) {
    const images = splitCssList(style.backgroundImage);
    if (!images.length) return null;
    const layerClips = repeatCssList(clips, images.length);
    const sizes = repeatCssList(splitCssList(style.backgroundSize), images.length);
    const repeats = repeatCssList(splitCssList(style.backgroundRepeat || "repeat"), images.length);
    const positions = repeatCssList(splitCssList(style.backgroundPosition), images.length);
    const origins = repeatCssList(splitCssList(style.backgroundOrigin || "padding-box"), images.length);
    const modes = clipBlendModes(style, images.length);
    const blends = modes.some((mode) => mode && mode !== "normal");
    const box = stylePaintBox(style, element);
    const previous = paintBoxOverride;
    if (box) paintBoxOverride = box;
    try {
      if (blends) {
        let glyph = null;
        let field = null;
        let saw = false;
        for (let i = images.length - 1; i >= 0; i -= 1) {
          if (!images[i] || images[i] === "none") continue;
          const covers = imageLayerCovers(images[i], sizes[i], repeats[i], positions[i], element, origins[i] || "padding-box");
          if (covers === null) return false;
          if (!covers) continue;
          const flat = uniformGradient(images[i]);
          if (!flat || flat.varied) return false;
          if (flat.color.a <= 0.02) continue;
          if (flat.color.a < 0.92) return false;
          const onText = layerClips[i] === "text";
          if (onText) saw = true;
          if (onText) {
            glyph = paintLayer(flat.color, glyph, modes[i]);
            if (!glyph) return false;
          } else {
            field = paintLayer(flat.color, field, modes[i]);
            if (!field) return false;
            glyph = paintLayer(flat.color, glyph, modes[i]);
            if (!glyph) return false;
          }
        }
        if (glyph && saw) {
          const ground = field || clipListField(style, element, images, layerClips, sizes, repeats, positions, origins);
          if (!ground) return false;
          return contrastRatio(compositeOver(glyph, ground), ground) < 1.15;
        }
        if (!saw) return null;
        if (layerClips[images.length - 1] !== "text") return true;
        return clippedChipBlanks(style, element, true);
      }
      let saw = false;
      let glyph = null;
      for (let i = 0; i < images.length; i += 1) {
        if (layerClips[i] !== "text") continue;
        if (!images[i] || images[i] === "none") continue;
        saw = true;
        const covers = imageLayerCovers(
          images[i],
          sizes[i],
          repeats[i],
          positions[i],
          element,
          origins[i] || "padding-box",
        );
        if (covers === null) return false;
        if (!covers) continue;
        const flat = uniformGradient(images[i]);
        if (!flat || flat.varied) return false;
        if (flat.color.a <= 0.02) continue;
        if (flat.color.a < 0.92) return false;
        if (!glyph) glyph = flat.color;
      }
      if (glyph) {
        const field = clipListField(style, element, images, layerClips, sizes, repeats, positions, origins);
        if (!field) return false;
        return contrastRatio(compositeOver(glyph, field), field) < 1.15;
      }
      if (!saw) return null;
      if (layerClips[images.length - 1] !== "text") return true;
      return clippedChipBlanks(style, element, true);
    } finally {
      paintBoxOverride = previous;
    }
  }

  /**
   * The color behind a clip list's glyphs, or null when it is not one color.
   *
   * A layer that is not clipped to the glyphs paints the box. The top one
   * that meets the line is the field the letters sit on, so white glyphs on
   * a red layer stay. A transparent layer paints nothing and the walk
   * continues. The background color is that field only when the bottom layer
   * is not clipped to the glyphs; otherwise the color is the paint, and the
   * field is the box behind the element. A photo or a gradient whose stops
   * differ is not one color, and the caller keeps the text.
   */
  function clipListField(style, element, images, layerClips, sizes, repeats, positions, origins) {
    for (let i = 0; i < images.length; i += 1) {
      if (layerClips[i] === "text") continue;
      if (!images[i] || images[i] === "none") continue;
      const covers = imageLayerCovers(
        images[i],
        sizes[i],
        repeats[i],
        positions[i],
        element,
        origins[i] || "padding-box",
      );
      if (covers === null) return null;
      if (!covers) continue;
      const flat = uniformGradient(images[i]);
      if (!flat || flat.varied) return null;
      if (flat.color.a <= 0.02) continue;
      if (flat.color.a < 0.92) return null;
      return flat.color;
    }
    const bottom = layerClips.length ? layerClips[layerClips.length - 1] : "";
    if (bottom !== "text") {
      const chip = rgbParts(style.backgroundColor);
      if (chip && chip.a >= 0.92) return chip;
      if (chip && chip.a > 0.02) return null;
    }
    const live = element && typeof getComputedStyle === "function" ? getComputedStyle(element) : null;
    const own = Boolean(
      live &&
        live.backgroundColor === style.backgroundColor &&
        String(live.backgroundImage || "") === String(style.backgroundImage || ""),
    );
    const start = own ? flatParent(element) : element;
    if (!isElementNode(start)) return null;
    return opaqueBackground(start);
  }

  /**
   * Whether a solid color clipped to the glyphs matches the ground.
   *
   * A transparent color paints nothing once an image has already missed.
   * A translucent color is a blend, and the glyphs stay. The element's own
   * chip is the paint, so the comparison starts at the parent. A pseudo's
   * chip is compared with the host.
   */
  function clippedChipBlanks(style, element, imageMisses) {
    const chip = rgbParts(style.backgroundColor);
    if (!chip || chip.a <= 0.02) return imageMisses ? true : null;
    if (chip.a < 0.92) return false;
    const live = element && typeof getComputedStyle === "function" ? getComputedStyle(element) : null;
    const liveClip = live
      ? String(live.webkitBackgroundClip || live.backgroundClip || "")
          .trim()
          .toLowerCase()
      : "";
    // A list whose color is clipped to the glyphs is the same paint as a
    // single `text` clip. The element's own chip is not the ground under it.
    const ownPaint = Boolean(
      live && splitCssList(liveClip).includes("text") && live.backgroundColor === style.backgroundColor,
    );
    const start = ownPaint ? flatParent(element) : element;
    if (!isElementNode(start)) return false;
    const bg = opaqueBackground(start);
    if (!bg) return false;
    return contrastRatio(compositeOver(chip, bg), bg) < 1.15;
  }

  /** Whether two paints are the same color for a backdrop. */
  function samePaint(a, b) {
    return (
      Math.abs(a.r - b.r) < 1.5 &&
      Math.abs(a.g - b.g) < 1.5 &&
      Math.abs(a.b - b.b) < 1.5 &&
      Math.abs(a.a - b.a) < 0.02
    );
  }

  /** The stop list after a gradient's direction, or null when it is not one. */
  function gradientStopText(image) {
    const parsed = gradientFunction(image);
    if (!parsed) return null;
    const header =
      parsed.kind === "linear"
        ? parseLinearHeader(parsed.body)
        : parsed.kind === "radial"
          ? parseRadialHeader(parsed.body)
          : parseConicHeader(parsed.body);
    return header ? header.rest : null;
  }

  /**
   * Colors of a gradient's stops, or null when one cannot be read.
   *
   * A stop position is not a color. Every stop has to resolve to a paint,
   * including a transparent one, or the gradient is left unread.
   */
  function gradientStopColors(text) {
    const colors = [];
    const source = String(text || "");
    let i = 0;
    while (i < source.length) {
      while (i < source.length && /[\s,]/.test(source[i])) i += 1;
      if (i >= source.length) break;
      const color = readGradientColor(source, i);
      if (!color) return null;
      i = color.end;
      for (;;) {
        const pos = readGradientLength(source, i);
        if (!pos) break;
        i = pos.end;
      }
      const paint = rgbParts(color.value);
      if (!paint) return null;
      colors.push(paint);
      while (i < source.length && /\s/.test(source[i])) i += 1;
      if (i < source.length && source[i] !== ",") return null;
    }
    return colors.length ? colors : null;
  }

  /**
   * The one color a gradient paints, or null when the stops differ or cannot be read.
   *
   * `varied` is a gradient whose stops are not one paint. A caller that
   * needed that color leaves the line alone.
   */
  function uniformGradient(image) {
    const text = gradientStopText(image);
    if (text === null) return null;
    const colors = gradientStopColors(text);
    if (!colors) return null;
    const first = colors[0];
    for (const color of colors) {
      if (!samePaint(color, first)) return { varied: true };
    }
    return { varied: false, color: first };
  }

  /** Whether one background layer's ink meets the glyphs. Null when it cannot be placed. */
  function imageLayerCovers(image, size, repeat, position, element, origin) {
    const tile = maskTile(size, repeat, position, element, origin, "no-clip");
    if (!tile) return null;
    if (tile.kind === "empty") return false;
    if (gradientFunction(image) && gradientImageMissesGlyphs(image, size, repeat, position, element, origin)) {
      return false;
    }
    if (tile.kind === "full") return true;
    const box = paintRect(element);
    if (!box) return null;
    return !regionMissesGlyphs(tile.x, tile.y, tile.x + tile.w, tile.y + tile.h, box, box.width, box.height);
  }

  /**
   * The opaque color behind `style`'s glyphs, or null when it is not one color.
   *
   * A background image on top of the color is the ground when every stop is
   * the same opaque paint and that paint meets the glyphs. A transparent
   * gradient paints nothing, so the color under it, and then the page, is
   * the ground. A photo, a gradient whose stops differ, or a layer this
   * cannot place is not a color, and the caller keeps the text.
   */
  function backgroundBackdrop(style, element) {
    const images = splitCssList(style.backgroundImage).filter((image) => image && image !== "none");
    const count = images.length;
    const sizes = repeatCssList(splitCssList(style.backgroundSize), count);
    const repeats = repeatCssList(splitCssList(style.backgroundRepeat || "repeat"), count);
    const positions = repeatCssList(splitCssList(style.backgroundPosition), count);
    const origins = repeatCssList(splitCssList(style.backgroundOrigin || "padding-box"), count);
    const box = stylePaintBox(style, element);
    const previous = paintBoxOverride;
    if (box) paintBoxOverride = box;
    try {
      let painted = null;
      for (let i = 0; i < count; i += 1) {
        const covers = imageLayerCovers(images[i], sizes[i], repeats[i], positions[i], element, origins[i] || "padding-box");
        if (covers === null) return null;
        if (!covers) continue;
        const flat = uniformGradient(images[i]);
        if (!flat || flat.varied) return null;
        if (flat.color.a <= 0.02) continue;
        if (flat.color.a < 0.92) return null;
        painted = flat.color;
        break;
      }
      if (painted) return painted;
      const own = rgbParts(style.backgroundColor);
      if (own && own.a >= 0.92) return own;
      if (own && own.a > 0.02) return null;
      const parent = flatParent(element);
      if (!isElementNode(parent)) return null;
      return opaqueBackground(parent);
    } finally {
      paintBoxOverride = previous;
    }
  }

  /**
   * Whether `color` would show against the ground under `style`.
   *
   * A transparent color paints nothing. A color this cannot read stays.
   * A solid chip is compared with that chip. A gradient is that ground
   * when it is one color, and a transparent gradient is the page behind
   * it. A photo or a gradient whose stops differ stays. Anything else
   * uses the ground behind the element. A background clipped to the
   * glyphs is the paint, not that ground, so the comparison starts at
   * the parent. A filter or a blend recolors this paint the way it
   * recolors a fill: the glyph always, and the chip when the effect
   * covers the element that painted it. `leading` is a pseudo's own
   * style, applied before the host's.
   */
  function paintHasInk(color, style, element, leading = null) {
    const alpha = colorAlpha(color);
    if (alpha === null) return true;
    if (alpha <= 0) return false;
    const clip = String(style.webkitBackgroundClip || style.backgroundClip || "")
      .trim()
      .toLowerCase();
    const clipped = clip === "text";
    const shows = (fg, field, fieldAt) => !effectsBlanks(fg, field, fieldAt, element, leading);
    if (!clipped && style.backgroundImage && style.backgroundImage !== "none") {
      const ground = backgroundBackdrop(style, element);
      if (!ground) return true;
      const fg = rgbParts(color);
      if (!fg || fg.a <= 0) return false;
      return shows(fg, ground, null);
    }
    if (!clipped) {
      const own = rgbParts(style.backgroundColor);
      if (own && own.a >= 0.92) {
        const fg = rgbParts(color);
        if (!fg || fg.a <= 0) return false;
        return shows(fg, own, null);
      }
      if (own && own.a > 0.02) return true;
    }
    const ground = clipped ? flatParent(element) : element;
    if (!isElementNode(ground)) return true;
    const fg = rgbParts(color);
    if (!fg || fg.a <= 0) return false;
    const solid = solidGround(ground);
    if (!solid) return !paintMatchesGround(ground, color);
    return shows(fg, solid.color, solid.at);
  }

  /** The color of one shadow layer, or null when it cannot be read. */
  function shadowLayerColor(layer) {
    const text = String(layer || "").trim();
    if (!text || text === "none") return null;
    const fn = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/i.exec(text);
    if (fn) {
      let depth = 0;
      for (let i = fn.index; i < text.length; i += 1) {
        if (text[i] === "(") depth += 1;
        else if (text[i] === ")") {
          depth -= 1;
          if (depth === 0) return text.slice(fn.index, i + 1);
        }
      }
      return null;
    }
    const hex = /#[0-9a-f]{3,8}\b/i.exec(text);
    if (hex) return hex[0];
    const words = text
      .replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:px|em|rem|%)/gi, " ")
      .trim()
      .split(/\s+/)
      .filter((token) => /^[a-z]+$/i.test(token));
    return words[0] || null;
  }

  /**
   * Whether a text-shadow paints ink.
   *
   * A shadow whose color is transparent, or the same color as the ground
   * once the filter chain has recolored it, draws nothing. One layer with
   * ink is enough. A shadow this cannot read stays. `leading` is a
   * pseudo's own style.
   */
  function shadowHasInk(style, element, leading = null) {
    const shadow = style.textShadow;
    if (!shadow || shadow === "none") return false;
    const layers = splitCssList(shadow);
    if (!layers.length) return true;
    for (const layer of layers) {
      const color = shadowLayerColor(layer);
      if (!color) return true;
      if (paintHasInk(color, style, element, leading)) return true;
    }
    return false;
  }

  /**
   * Whether a stroke paints ink.
   *
   * Width alone is not ink. A transparent stroke, or one that matches the
   * ground after the filter chain, draws nothing. A color this cannot
   * read stays. `leading` is a pseudo's own style.
   */
  function strokeHasInk(style, element, leading = null) {
    const width = Number.parseFloat(style.webkitTextStrokeWidth || "0");
    if (!(width > 0)) return false;
    const color = style.webkitTextStrokeColor;
    if (!color) return true;
    return paintHasInk(color, style, element, leading);
  }

  /**
   * Whether `style` draws no glyphs. `element` is the box behind them when
   * `style` itself has no opaque ground: the element for its own text, and
   * the host for a `::before` or `::after`.
   *
   * A background on the style is the ground under those glyphs. A pseudo
   * with its own chip is compared with that chip, not with the page, so a
   * white badge on a dark label stays. A gradient or a photo is not a color
   * this can match, and the glyphs stay. A background clipped to the glyphs
   * is the paint, not that ground. A stroke and a shadow use that same
   * ground: a transparent color paints nothing, and a color that matches
   * the ground is the same blank as the fill. A filter or a blend mode
   * recolors that pair before the comparison, so black letters washed white
   * are the same blank as letters that were already white. A stroke and a
   * shadow take that same chain, so an outline or a shadow washed into the
   * page is blank too. `fromPseudo` is a generated label: its own filter
   * and blend run before the host's.
   */
  function stylePaintsNothing(style, element, fromPseudo = false) {
    const size = cssPx(style.fontSize);
    if (size !== null && size <= 0) return true;
    const fill = style.webkitTextFillColor;
    const paint = fill && fill.toLowerCase() !== "currentcolor" ? fill : style.color;
    const clip = String(style.webkitBackgroundClip || style.backgroundClip || "")
      .trim()
      .toLowerCase();
    const gradientText = clip === "text" && style.backgroundImage && style.backgroundImage !== "none";
    const leading = fromPseudo ? style : null;
    const shadow = shadowHasInk(style, element, leading);
    const stroke = strokeHasInk(style, element, leading);
    // A transparent fill is blank unless the page drew the glyphs another
    // way: a background clipped to them, a shadow that contrasts, or a
    // stroke that contrasts.
    if ((colorAlpha(paint) ?? 1) <= 0) {
      if (shadow || stroke) return false;
      const clipped = clippedBackgroundBlanks(style, element);
      if (clipped !== null) return clipped;
      return true;
    }
    if (gradientText || shadow || stroke) return false;
    if (style.backgroundImage && style.backgroundImage !== "none") return false;
    const own = rgbParts(style.backgroundColor);
    if (own && own.a >= 0.92) {
      const fg = rgbParts(paint);
      if (!fg || fg.a <= 0) return false;
      return effectsBlanks(fg, own, null, element, leading);
    }
    // A translucent layer is a blend. Guessing it would drop text that is
    // still readable, which is the same rule as walking ancestors.
    if (own && own.a > 0.02) return false;
    const fg = rgbParts(paint);
    if (!fg || fg.a <= 0) return false;
    const solid = solidGround(element);
    if (!solid) return paintMatchesGround(element, paint);
    return effectsBlanks(fg, solid.color, solid.at, element, leading);
  }

  function textPaintsNothing(element) {
    return stylePaintsNothing(getComputedStyle(element), element);
  }

  // Which element lays out a text node's line, and whether that element's
  // indent is large enough to push a whole line out. Reset with the clip
  // cache: changing the indent changes the answer.
  let blockOf = new WeakMap();
  let indentOf = new WeakMap();
  let blockBreakOf = new WeakMap();
  // CSS counters for one document. Reset with the other per-extract caches:
  // an author can change `counter-reset` between reads. `pseudoFull` is the
  // value a `::before` or `::after` reads, after that pseudo's own increment.
  let counterFull = new WeakMap();
  let pseudoFull = new WeakMap();
  let countedDocs = new WeakSet();
  // Whether a failed <object> is showing its fallback. Reset per extract:
  // the resource can finish loading between reads.
  let objectFallbackOf = new WeakMap();
  // Nesting depth of open-quote / close-quote while one walk is in tree order.
  let quoteDepth = 0;

  /**
   * Whether `display` is a block container, the box `text-indent` applies to.
   *
   * An inline sets the property and nothing happens: the indent belongs to
   * the block that lays the line out. `inline-block` is that block for its
   * own text. `display: contents` is neither, and the walk continues through
   * it.
   */
  function isBlockContainer(display) {
    return (
      display === "block" ||
      display === "flow-root" ||
      display === "inline-block" ||
      display === "inline-flex" ||
      display === "inline-grid" ||
      display === "flex" ||
      display === "grid" ||
      display === "list-item" ||
      display === "table-cell" ||
      display === "table-caption"
    );
  }

  /** The block container that lays `element`'s line out, or null. */
  function blockContainer(element) {
    const known = blockOf.get(element);
    if (known !== undefined) return known;
    let block = null;
    for (let current = element; current && block === null; current = flatParent(current)) {
      const cached = blockOf.get(current);
      if (cached !== undefined) {
        block = cached;
        break;
      }
      const display = getComputedStyle(current).display;
      if (display === "none") break;
      if (isBlockContainer(display)) block = current;
    }
    blockOf.set(element, block);
    return block;
  }

  /**
   * Whether `textIndent` is large enough that a whole line might sit outside
   * its box. A couple of ems — a first-line indent, a hanging indent — is
   * not. `100%` and a few thousand pixels are.
   *
   * Percentages come back unresolved, unlike a length in ems. They refer to
   * the width of this block, so `100%` is exactly one box wide.
   */
  function largeIndent(textIndent, width) {
    const token = (textIndent || "").trim().split(/\s+/)[0] || "";
    if (!token || token === "0" || token === "0px") return null;
    if (token.endsWith("%")) {
      const pct = Number.parseFloat(token);
      if (!Number.isFinite(pct) || Math.abs(pct) < 100) return null;
      return { negative: pct < 0 };
    }
    if (!token.endsWith("px")) return null;
    const px = Number.parseFloat(token);
    if (!Number.isFinite(px) || Math.abs(px) + 0.5 < width) return null;
    return { negative: px < 0 };
  }

  /**
   * The box that clips `block` on the inline axis, or null when nothing does.
   *
   * The search stops at a scrollport. Text inside one can be scrolled back
   * into view, and a clip outside it is the scrollport's own edge, not a
   * reason to drop the text.
   */
  function inlineClip(block) {
    for (let current = block; current; current = flatParent(current)) {
      const overflow = getComputedStyle(current).overflowX;
      if (overflow === "hidden" || overflow === "clip") return current;
      if (overflow === "auto" || overflow === "scroll") return null;
    }
    return null;
  }

  /** Resolved indent for `block`, or null when it cannot hide a line. */
  function indentInfo(block) {
    const known = indentOf.get(block);
    if (known !== undefined) return known;
    const width = block.clientWidth;
    const amount = width > 0 ? largeIndent(getComputedStyle(block).textIndent, width) : null;
    const info = amount ? { negative: amount.negative, clip: inlineClip(block) } : null;
    indentOf.set(block, info);
    return info;
  }

  /** Glyph boxes of `node`, ignoring fragments that have no ink. */
  function textRects(node) {
    const range = node.ownerDocument.createRange();
    range.selectNodeContents(node);
    const rects = [];
    for (const rect of range.getClientRects()) {
      if (rect.width > 0.5 && rect.height > 0.5) rects.push(rect);
    }
    return rects;
  }

  /** Whether `rect` draws inside `box`. A pixel of slop is subpixel rounding. */
  function overlapsBox(rect, box) {
    const slop = 1;
    return (
      rect.right > box.left + slop &&
      rect.left < box.right - slop &&
      rect.bottom > box.top + slop &&
      rect.top < box.bottom - slop
    );
  }

  /**
   * Whether `node`'s glyphs have all been pushed off the page by an indent.
   *
   * `text-indent: -9999px`, and `text-indent: 100%` on a line the box clips,
   * are how a page shows a picture in place of a heading and keeps the words
   * for assistive technology. The box is a normal size, so it is not a
   * collapsed box, and the element is not positioned, so nothing above asks
   * where the glyphs went. The glyphs are what get asked.
   *
   * Every glyph outside the clip means the line is not on the page. A line
   * that reaches back into the box, and a later line the indent never
   * applied to, still have ink, and then the whole text is read — the two
   * share a node whenever the page did not split them. With no clip, only a
   * negative indent can hide anything, and only by leaving the glyphs where
   * the document does not scroll. A positive indent with nothing clipping it
   * is the line drawn beside its box, and it stays.
   */
  function indentHides(node) {
    if (node.nodeType !== Node.TEXT_NODE) return false;
    const element = renderedParent(node);
    if (!element) return false;
    const block = blockContainer(element);
    if (!block) return false;
    const info = indentInfo(block);
    if (!info) return false;
    const rects = textRects(node);
    if (!rects.length) return false;
    if (info.clip) {
      const box = info.clip.getBoundingClientRect();
      for (const rect of rects) {
        if (overlapsBox(rect, box)) return false;
      }
      return true;
    }
    if (!info.negative) return false;
    const slop = 8;
    for (const rect of rects) {
      const top = rect.top + window.scrollY;
      const left = rect.left + window.scrollX;
      if (!(top + rect.height < -slop || left + rect.width < -slop)) return false;
    }
    return true;
  }

  /**
   * Whether this node is inside a box the page has collapsed to nothing.
   *
   * A shut accordion that is not a disclosure — `max-height: 0`, `height: 0`,
   * a grid row of `0fr`, a drawer of zero width — keeps its answer in the
   * tree as an ordinary block and clips the overflow. `display`, `visibility`
   * and `opacity` all still say the answer is there. Reading it speaks a
   * paragraph the page is holding back, and pays for the characters.
   *
   * The box itself stays rendered. A fixed bar nested inside it is painted
   * on the viewport, and an absolute note escapes a clip that is not its
   * containing block; both are still the page. A line clamp and a scrollport
   * have a real box, so neither matches, and the lines they clip are read
   * in full. `display: contents` has no box at all.
   */
  function collapsedHides(node, ignoreScreenReader = false) {
    const element = isElementNode(node) ? node : renderedParent(node);
    if (!element) return false;
    // A text node is in the flow of its rendered parent, so that parent is
    // the first box that might clip it. An element is clipped only by an
    // ancestor: calling the collapsed box itself hidden would hide the fixed
    // bar too. A slotted node is painted in the slot, not in the host.
    const start = isElementNode(node) ? flatParent(element) : element;
    for (let clip = start; clip; clip = flatParent(clip)) {
      if (!boxCollapsed(clip)) continue;
      if (escapesClip(element, clip)) continue;
      // The one-pixel screen-reader box collapses on purpose and stays in
      // the line. A shut accordion does not.
      if (ignoreScreenReader && screenReaderClip(getComputedStyle(clip))) continue;
      return true;
    }
    return false;
  }

  /** Whether `element`'s border box clips an axis down to nothing. */
  function boxCollapsed(element) {
    const known = clipCache.get(element);
    if (known !== undefined) return known;
    const style = getComputedStyle(element);
    let collapsed = false;
    if (style.display !== "contents" && style.display !== "none") {
      const clipY = style.overflowY === "hidden" || style.overflowY === "clip";
      const clipX = style.overflowX === "hidden" || style.overflowX === "clip";
      if (clipY || clipX) {
        const rect = element.getBoundingClientRect();
        collapsed = (clipY && rect.height <= COLLAPSED_PX) || (clipX && rect.width <= COLLAPSED_PX);
      }
    }
    clipCache.set(element, collapsed);
    return collapsed;
  }

  /**
   * Whether `element` is painted outside `clip`.
   *
   * Fixed boxes are painted against the viewport, and absolute boxes against
   * the nearest positioned ancestor. A collapsed box clips them only once
   * something in between — the clip included — has become their containing
   * block: a transform, a filter, a perspective, `contain: paint`, or a
   * position other than static for an absolute box. Until then the browser
   * still draws them, and they are part of the page.
   */
  function escapesClip(element, clip) {
    if (element === clip) return false;
    let mode = null;
    for (let current = element; current && current !== clip; current = flatParent(current)) {
      const position = getComputedStyle(current).position;
      if (position === "fixed") mode = "fixed";
      else if (position === "absolute" && mode !== "fixed") mode = "absolute";
    }
    if (mode !== "fixed" && mode !== "absolute") return false;
    for (let current = flatParent(element); current; current = flatParent(current)) {
      if (capturesPositioned(getComputedStyle(current), mode)) return false;
      if (current === clip) break;
    }
    return true;
  }

  /** Whether `style` makes the element a containing block for `mode`. */
  function capturesPositioned(style, mode) {
    if (mode === "absolute" && style.position !== "static") return true;
    if (style.transform && style.transform !== "none") return true;
    if (style.filter && style.filter !== "none") return true;
    if (style.perspective && style.perspective !== "none") return true;
    if (style.backdropFilter && style.backdropFilter !== "none") return true;
    const contain = style.contain || "";
    if (contain === "strict" || /\bpaint\b/.test(contain)) return true;
    const will = style.willChange || "";
    if (will.includes("transform") || will.includes("filter") || will.includes("perspective")) return true;
    return style.contentVisibility === "auto" || style.contentVisibility === "hidden";
  }

  /**
   * Whether this element is a code *block* rather than code written into a
   * sentence.
   *
   * The distinction matters because the two read completely differently. A
   * snippet is punctuation and indentation and rarely makes sense aloud, but
   * `autoCommit` in the middle of a sentence is the subject of that sentence —
   * dropping it leaves "set to false", which says something else entirely.
   *
   * Which one a `<code>` is cannot be told from the markup: the same tag holds
   * both, and the page decides by laying one out as a block and the other in
   * the run of text. So the layout is what gets asked, the same way visibility
   * is. `<pre>` needs no asking.
   */
  function isCodeBlock(element) {
    if (element.tagName === "PRE") return true;
    const display = getComputedStyle(element).display;
    return !display.startsWith("inline") && display !== "contents";
  }

  /**
   * A citation mark and nothing else: `[1]`, `[note 2]`, `(3)`, `1,2`, `†`.
   *
   * The brackets and the dagger are how a page points at a note without
   * putting the note in the sentence. A bare number is included too, because
   * the same mark is often written that way — callers still have to tell it
   * from an exponent, which is written with the same digits.
   */
  const CITE_MARK =
    /^(?:(?:\[(?:(?:notes?|fn|ref)\.?)?(?:\d+[a-z]?(?:[-–—]\d+[a-z]?)?|[a-z]{1,2})\]|\((?:(?:notes?|fn|ref)\.?)?\d+[a-z]?(?:[-–—]\d+[a-z]?)?\)|\d+(?:[-–—]\d+)?[a-z]?|[*†‡§¶‖※^↑↩←]+)[,;]?)+$/iu;

  /** Class and id tokens pages actually use for a reference, not a container. */
  const CITE_CLASS =
    /(?:^|[\s_-])(?:footnote|footnotes|endnote|endnotes|fnref|cite|cites|citation|citations|noteref|reference|references)(?=$|[\s_:-]|\d)/i;

  const CITE_ROLES = new Set(["doc-noteref", "doc-endnoteref"]);

  // The TeX source a `<semantics>` element carries beside the formula. It is
  // not the formula, and speaking it says "E equals m c caret 2".
  const FORMULA_NOISE = new Set(["ANNOTATION", "ANNOTATION-XML"]);

  function compactText(element) {
    return element.textContent.replace(/\s+/gu, "");
  }

  function isCitationMark(text) {
    return Boolean(text) && text.length <= 32 && CITE_MARK.test(text);
  }

  /**
   * Brackets, parentheses, daggers and a run of marks. A bare `2` is absent
   * on purpose: `mc²` is a superscript digit too, and the two cannot be told
   * apart from the characters alone.
   */
  function isDecoratedMark(text) {
    if (text.startsWith("[") || text.startsWith("(")) return true;
    if (/^[*†‡§¶‖※^↑↩←]+$/u.test(text)) return true;
    return /[,;]/.test(text);
  }

  function hasCitationClass(element) {
    return CITE_CLASS.test(`${element.getAttribute("class") || ""} ${element.id || ""}`);
  }

  function couldBeMarker(element) {
    if (CITE_ROLES.has(element.getAttribute("role"))) return true;
    const tag = element.tagName;
    if (tag === "SUP" || tag === "SUB" || tag === "A") return true;
    // A span is a marker only when the page has already labelled it as one.
    // Treating every span as a candidate would ask for the text of whatever
    // wrapper a site had put around the article.
    if (tag === "SPAN" || tag === "CITE") return hasCitationClass(element);
    return false;
  }

  /**
   * Whether this element is a citation marker rather than a word.
   *
   * The note at the bottom of the page is ordinary prose and is read when
   * the voice gets there. The mark in the sentence — the `[1]` after a
   * clause — is not part of the clause, and speaking it says "left bracket
   * one right bracket" in the middle of a thought.
   *
   * A bare superscript digit is kept. Nothing else about it says "footnote",
   * and dropping it would turn `mc²` into `mc`.
   */
  function marksCitation(element) {
    if (!couldBeMarker(element) || element.childElementCount > 8) return false;
    const compact = compactText(element);
    if (!isCitationMark(compact)) return false;
    if (CITE_ROLES.has(element.getAttribute("role")) || hasCitationClass(element)) return true;
    if (isDecoratedMark(compact)) return true;

    const link = element.tagName === "A" ? element : element.querySelector("a[href]");
    if (!link) return false;
    const href = link.getAttribute("href") || "";
    // A bare number that points at a note is a mark. The same number pointing
    // at a section — "see section 2" — is a word of the sentence. A superscript
    // digit with nowhere to go is an exponent, and so is one that links off
    // the page: `mc²` written as a link to the definition is the exponent, not
    // a note. A same-page fragment that is not a note stays a mark only when
    // a superscript is what carries it.
    if (linksToNote(href)) return true;
    if (href && !href.startsWith("#")) return false;
    if (element.tagName === "SUP" || element.tagName === "SUB") return true;
    const parent = link.parentElement?.tagName;
    return parent === "SUP" || parent === "SUB";
  }

  /**
   * Whether a fragment points at a note rather than at a section.
   *
   * `#fn1`, `#note-2` and `#cite_note-4` are notes. `#brake` is the heading a
   * sentence names, and the number in the link is part of that sentence.
   * A target the page has labelled as notes counts too, whatever its id.
   */
  function linksToNote(href) {
    if (!href.startsWith("#")) return false;
    let id = href.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // Keep the raw fragment.
    }
    if (!id) return false;
    if (/^(?:cite[-_]|fn|footnote|endnote|noteref|note|ref)(?=$|[-_.:\d])/i.test(id)) return true;
    const target = document.getElementById(id);
    if (!target) return false;
    if (CITE_ROLES.has(target.getAttribute("role")) || hasCitationClass(target)) return true;
    let home = target.parentElement;
    for (let hop = 0; home && hop < 6; hop += 1, home = home.parentElement) {
      if (hasCitationClass(home)) return true;
    }
    return false;
  }

  /** Whether a text node's element sits inside a citation marker. Memoised. */
  function inCitation(element, root, cache) {
    const stop = flatParent(root);
    for (let current = element; current && current !== stop; current = flatParent(current)) {
      let known = cache.get(current);
      if (known === undefined) cache.set(current, (known = marksCitation(current)));
      if (known) return true;
    }
    return false;
  }

  const WORD_CHAR = /\p{L}|\p{N}/u;

  // List markers that are a bullet or nothing. Every other predefined style
  // is an ordinal the page painted in front of the item.
  const SILENT_MARKERS = new Set(["none", "disc", "circle", "square", "disclosure-open", "disclosure-closed"]);

  /** Ten digits of a positional numeral system, starting at `zero`. */
  function digitsFrom(zero) {
    return String.fromCodePoint(...Array.from({ length: 10 }, (_, index) => zero + index));
  }

  // Predefined numeric counter styles. The spoken marker is these digits,
  // not a Latin transcription of them.
  const NUMERIC_STYLES = {
    decimal: digitsFrom(0x30),
    "arabic-indic": digitsFrom(0x0660),
    persian: digitsFrom(0x06f0),
    bengali: digitsFrom(0x09e6),
    devanagari: digitsFrom(0x0966),
    gujarati: digitsFrom(0x0ae6),
    gurmukhi: digitsFrom(0x0a66),
    kannada: digitsFrom(0x0ce6),
    malayalam: digitsFrom(0x0d66),
    oriya: digitsFrom(0x0b66),
    tamil: digitsFrom(0x0be6),
    telugu: digitsFrom(0x0c66),
    thai: digitsFrom(0x0e50),
    lao: digitsFrom(0x0ed0),
    myanmar: digitsFrom(0x1040),
    khmer: digitsFrom(0x17e0),
    cambodian: digitsFrom(0x17e0),
    mongolian: digitsFrom(0x1810),
  };

  const ALPHABETIC_STYLES = {
    "lower-alpha": "abcdefghijklmnopqrstuvwxyz",
    "lower-latin": "abcdefghijklmnopqrstuvwxyz",
    "upper-alpha": "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "upper-latin": "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "lower-greek": "αβγδεζηθικλμνξοπρστυφχψω",
  };

  // Quotation marks a voice can treat as punctuation. Anything else that is
  // only a glyph — a star, a check, a bullet — stays silent.
  const QUOTE_ONLY = /^["'“”‘’«»‹›„‚「」『』《》〈〉]+$/u;

  /** One CSS string starting at `start`, and the index just after its close. */
  function readCssString(content, start) {
    const quote = content[start];
    let i = start + 1;
    let body = "";
    while (i < content.length && content[i] !== quote) {
      if (content[i] === "\\" && i + 1 < content.length) {
        const hex = /^[0-9a-fA-F]{1,6}/.exec(content.slice(i + 1));
        if (hex) {
          const code = Number.parseInt(hex[0], 16);
          if (code) body += String.fromCodePoint(code);
          i += hex[0].length;
          if (content[i + 1] === " ") i += 1;
        } else {
          i += 1;
          body += content[i];
        }
      } else {
        body += content[i];
      }
      i += 1;
    }
    if (i < content.length && content[i] === quote) i += 1;
    return { value: body, next: i };
  }

  /** Quoted strings in a computed value, unescaped. Other tokens are dropped. */
  function cssStringValue(content) {
    if (!content || content === "none" || content === "normal") return "";
    let out = "";
    for (let i = 0; i < content.length; i += 1) {
      const quote = content[i];
      if (quote !== '"' && quote !== "'") continue;
      const parsed = readCssString(content, i);
      out += parsed.value;
      i = parsed.next - 1;
    }
    return out;
  }

  function readIdent(content, start) {
    const match = /^[A-Za-z_][\w-]*/.exec(content.slice(start));
    if (!match) return null;
    return { value: match[0], next: start + match[0].length };
  }

  /** Arguments of a CSS function whose `(` is at `open`, commas included. */
  function readArgs(content, open) {
    let i = open + 1;
    const parts = [];
    while (i < content.length && content[i] !== ")") {
      while (i < content.length && /[\s,]/.test(content[i])) i += 1;
      if (i >= content.length || content[i] === ")") break;
      if (content[i] === '"' || content[i] === "'") {
        const parsed = readCssString(content, i);
        parts.push(parsed.value);
        i = parsed.next;
        continue;
      }
      const ident = readIdent(content, i);
      if (ident) {
        parts.push(ident.value);
        i = ident.next;
        continue;
      }
      i += 1;
    }
    if (content[i] === ")") i += 1;
    return { parts, next: i };
  }

  /**
   * `counter-reset` / `counter-increment` / `counter-set` as name/amount
   * pairs. A missing amount is `fallback` (0 for a reset, 1 for an increment).
   */
  function parseCounterList(value, fallback) {
    if (!value || value === "none") return [];
    const parts = value.trim().split(/\s+/);
    const list = [];
    for (let i = 0; i < parts.length; i += 1) {
      const name = parts[i];
      if (!name || name === "none") continue;
      let amount = fallback;
      if (i + 1 < parts.length && /^-?\d+$/.test(parts[i + 1])) {
        amount = Number(parts[i + 1]);
        i += 1;
      }
      list.push({ name, amount });
    }
    return list;
  }

  function pushCounter(stacks, undo, name, value) {
    let stack = stacks.get(name);
    let created = false;
    if (!stack) {
      stack = [];
      stacks.set(name, stack);
      created = true;
    }
    stack.push(value);
    undo.push({ name, created });
  }

  /** Reset, then set, then increment, the same order the rest of the walk uses. */
  function applyCounterStyle(style, stacks, undo) {
    for (const { name, amount } of parseCounterList(style.counterReset, 0)) pushCounter(stacks, undo, name, amount);
    for (const { name, amount } of parseCounterList(style.counterSet, 0)) {
      const stack = stacks.get(name);
      if (!stack || stack.length === 0) pushCounter(stacks, undo, name, amount);
      else stack[stack.length - 1] = amount;
    }
    for (const { name, amount } of parseCounterList(style.counterIncrement, 1)) {
      const stack = stacks.get(name);
      if (!stack || stack.length === 0) pushCounter(stacks, undo, name, amount);
      else stack[stack.length - 1] += amount;
    }
  }

  function popCounterUndo(stacks, undo) {
    for (let i = undo.length - 1; i >= 0; i -= 1) {
      const { name, created } = undo[i];
      const stack = stacks.get(name);
      stack.pop();
      if (created && stack.length === 0) stacks.delete(name);
    }
  }

  function snapshotCounters(stacks) {
    const snapshot = new Map();
    for (const [name, values] of stacks) {
      if (values.length) snapshot.set(name, values.slice());
    }
    return snapshot;
  }

  /**
   * Whether a pseudo-element generates a box counters can touch.
   *
   * `content: none` and `content: normal` do not. An author increment on
   * such a pseudo must not move the next number. `display: none` is the
   * same rule as for an element.
   */
  function pseudoGeneratesBox(style) {
    if (!style || style.display === "none") return false;
    const content = style.content;
    return Boolean(content) && content !== "none" && content !== "normal";
  }

  /**
   * Apply `pseudo`'s own counters and remember the value its `content` reads.
   *
   * `::before` is the element's first child and `::after` its last. An
   * increment of a counter already in scope stays for the children and the
   * next sibling. A reset on the pseudo ends when the pseudo does: the
   * snapshot is taken first, then the reset is popped.
   */
  function rememberPseudo(element, pseudo, stacks) {
    const style = getComputedStyle(element, pseudo);
    if (!pseudoGeneratesBox(style)) return;
    const undo = [];
    applyCounterStyle(style, stacks, undo);
    let saved = pseudoFull.get(element);
    if (!saved) {
      saved = new Map();
      pseudoFull.set(element, saved);
    }
    saved.set(pseudo, snapshotCounters(stacks));
    popCounterUndo(stacks, undo);
  }

  /**
   * Elements whose counters run at `element`, in flat-tree order.
   *
   * A shadow root replaces the host's light children. A slot contributes
   * what it shows. Light children a shadow never slots are not rendered, so
   * they do not take a number.
   */
  function counterKids(element) {
    if (tagOf(element) === "SLOT" && typeof element.assignedNodes === "function") {
      const assigned = [];
      for (const node of element.assignedNodes()) {
        if (isElementNode(node)) assigned.push(node);
      }
      if (assigned.length) return assigned;
    }
    const shadow = hostedShadow(element);
    if (shadow) return [...shadow.children];
    return [...element.children];
  }

  /**
   * Innermost-last values of every counter in scope at `element`.
   *
   * A reset nests a new counter for the element and its descendants. An
   * increment changes the counter already in scope, which is why the next
   * sibling sees it. A counter named for the first time is created here and
   * does not leak to the next sibling. `::before` and `::after` are their
   * own steps: a number drawn on the label is the value after the pseudo's
   * increment, not the value the element had before it.
   *
   * An element that generates no box does not reset, set, or increment, and
   * neither do its descendants. `display: none` is that case. `visibility:
   * hidden` still has a box, so it still takes a number.
   *
   * The walk is the flat tree. A shadow root is part of it, so a counter
   * reset on the host is the one the shadow's children increment.
   */
  function buildCounters(doc) {
    if (!doc?.documentElement || countedDocs.has(doc)) return;
    countedDocs.add(doc);
    const stacks = new Map();
    const visit = (element) => {
      if (!isElementNode(element)) return;
      const style = getComputedStyle(element);
      if (style.display === "none") return;
      const undo = [];
      applyCounterStyle(style, stacks, undo);
      counterFull.set(element, snapshotCounters(stacks));
      rememberPseudo(element, "::before", stacks);
      for (const child of counterKids(element)) visit(child);
      rememberPseudo(element, "::after", stacks);
      popCounterUndo(stacks, undo);
    };
    visit(doc.documentElement);
  }

  /**
   * Values of `name` at `element`, outermost first.
   *
   * `list-item` is the counter the list marker uses. The engine keeps it
   * off `counter-reset`, so a `counter(list-item)` falls back to the ordinal
   * the item is showing, including `start`, `reversed` and `value`.
   */
  function counterValues(element, name, pseudo) {
    const doc = element?.ownerDocument;
    if (doc) buildCounters(doc);
    const scoped = pseudo ? pseudoFull.get(element)?.get(pseudo) : null;
    const values = (scoped || counterFull.get(element))?.get(name);
    if (values && values.length) return values;
    if (name === "list-item") {
      const implied = [];
      for (let current = element; current && isElementNode(current); current = flatParent(current)) {
        if (tagOf(current) !== "LI" || getComputedStyle(current).display !== "list-item") continue;
        const ordinal = ordinalValue(current);
        if (ordinal !== null) implied.push(ordinal);
      }
      if (implied.length) return implied.reverse();
    }
    return [0];
  }

  function numeric(value, digits) {
    if (!Number.isFinite(value) || value <= 0) return digits[0];
    let rest = value;
    let out = "";
    const base = digits.length;
    while (rest > 0) {
      out = digits[rest % base] + out;
      rest = Math.floor(rest / base);
    }
    return out;
  }

  function alphabetic(value, symbols) {
    if (!Number.isFinite(value) || value <= 0) return "";
    let rest = value;
    let out = "";
    const base = symbols.length;
    while (rest > 0) {
      rest -= 1;
      out = symbols[rest % base] + out;
      rest = Math.floor(rest / base);
    }
    return out;
  }

  /**
   * The counter glyph for `value` in `styleName`, or "" when that style is a
   * bullet or one this does not know. An unknown style stays blank: speaking
   * a decimal there would be a number the page does not show.
   */
  function formatCounter(value, styleName) {
    const style = (styleName || "decimal").trim().toLowerCase();
    if (!style || SILENT_MARKERS.has(style)) return "";
    const negative = value < 0;
    const magnitude = Math.abs(value);
    let body = "";
    if (style === "decimal" || style === "decimal-leading-zero") {
      body = numeric(magnitude, NUMERIC_STYLES.decimal);
      if (style === "decimal-leading-zero" && body.length < 2) body = `0${body}`;
    } else if (NUMERIC_STYLES[style]) {
      body = numeric(magnitude, NUMERIC_STYLES[style]);
    } else if (ALPHABETIC_STYLES[style]) {
      body = alphabetic(magnitude, ALPHABETIC_STYLES[style]) || (magnitude === 0 ? "0" : "");
    } else if (style === "lower-roman" || style === "upper-roman") {
      body = romanNumeral(magnitude);
      if (style === "upper-roman") body = body.toUpperCase();
    } else {
      return "";
    }
    if (!body) return "";
    return negative ? `-${body}` : body;
  }

  /** Language of `element`, for `quotes: auto`. */
  function languageOf(element) {
    for (let current = element; current && isElementNode(current); current = flatParent(current)) {
      const lang = current.lang || current.getAttribute?.("lang");
      if (lang) return String(lang).toLowerCase();
    }
    return String(document.documentElement?.lang || "").toLowerCase();
  }

  /** Open/close pairs for `quotes: auto`. The element's language picks them. */
  function autoQuotes(element) {
    const lang = languageOf(element);
    const match = (prefix) => lang === prefix || lang.startsWith(`${prefix}-`);
    if (match("fr") || match("it") || match("es") || match("pt")) return [["«", "»"], ["“", "”"]];
    if (match("de")) return [["„", "“"], ["‚", "‘"]];
    if (match("ja") || match("zh")) return [["「", "」"], ["『", "』"]];
    if (match("ru")) return [["«", "»"], ["„", "“"]];
    return [["“", "”"], ["‘", "’"]];
  }

  function quotePairs(element) {
    const raw = getComputedStyle(element).quotes;
    if (!raw || raw === "auto") return autoQuotes(element);
    if (raw === "none") return [["", ""]];
    const strings = [];
    for (let i = 0; i < raw.length; i += 1) {
      if (raw[i] !== '"' && raw[i] !== "'") continue;
      const parsed = readCssString(raw, i);
      strings.push(parsed.value);
      i = parsed.next - 1;
    }
    const pairs = [];
    for (let i = 0; i + 1 < strings.length; i += 2) pairs.push([strings[i], strings[i + 1]]);
    return pairs.length ? pairs : autoQuotes(element);
  }

  /** The mark `keyword` inserts, and the nesting change that goes with it. */
  function quoteGlyph(element, keyword) {
    const pairs = quotePairs(element);
    const at = (depth) => pairs[Math.min(Math.max(depth, 0), pairs.length - 1)] || ["", ""];
    if (keyword === "no-open-quote") {
      quoteDepth += 1;
      return "";
    }
    if (keyword === "no-close-quote") {
      quoteDepth = Math.max(0, quoteDepth - 1);
      return "";
    }
    if (keyword === "open-quote") {
      const glyph = at(quoteDepth)[0];
      quoteDepth += 1;
      return glyph;
    }
    quoteDepth = Math.max(0, quoteDepth - 1);
    return at(quoteDepth)[1];
  }

  /**
   * The used text of a `content` value: strings, `counter()` / `counters()`,
   * and quote keywords. `url()` and any other token contribute nothing.
   * Quote keywords move the nesting depth only when `applyQuotes` is set,
   * so a hidden mark does not change the quotes of the sentence after it.
   */
  function resolveContent(raw, element, { applyQuotes = true, pseudo = null } = {}) {
    let text = "";
    let fromQuote = false;
    let sawCounter = false;
    let literalInk = false;
    if (!raw || raw === "none" || raw === "normal") return { text, fromQuote, fromCounter: false };
    let i = 0;
    while (i < raw.length) {
      while (i < raw.length && /\s/.test(raw[i])) i += 1;
      if (i >= raw.length) break;
      if (raw[i] === '"' || raw[i] === "'") {
        const parsed = readCssString(raw, i);
        if (parsed.value.trim()) literalInk = true;
        text += parsed.value;
        i = parsed.next;
        continue;
      }
      const ident = readIdent(raw, i);
      if (!ident) {
        i += 1;
        continue;
      }
      i = ident.next;
      const name = ident.value.toLowerCase();
      if ((name === "counter" || name === "counters") && raw[i] === "(") {
        const args = readArgs(raw, i);
        i = args.next;
        const counterName = args.parts[0] || "";
        sawCounter = true;
        if (name === "counters") {
          const sep = args.parts[1] ?? "";
          const style = args.parts[2] || "decimal";
          text += counterValues(element, counterName, pseudo)
            .map((value) => formatCounter(value, style))
            .join(sep);
        } else {
          const style = args.parts[1] || "decimal";
          const values = counterValues(element, counterName, pseudo);
          text += formatCounter(values[values.length - 1], style);
        }
        continue;
      }
      if (name === "open-quote" || name === "close-quote" || name === "no-open-quote" || name === "no-close-quote") {
        if (!applyQuotes) continue;
        if (name === "open-quote" || name === "close-quote") fromQuote = true;
        const glyph = quoteGlyph(element, name);
        if (glyph.trim()) literalInk = true;
        text += glyph;
        continue;
      }
      if (raw[i] === "(") {
        const args = readArgs(raw, i);
        i = args.next;
      }
    }
    return { text, fromQuote, fromCounter: sawCounter && !literalInk };
  }

  /**
   * Whether generated text is spoken.
   *
   * A citation mark, a bullet, a star and a check are painted and not
   * spoken. A label made of letters or digits is. Quotation marks are the
   * exception: `open-quote` and `close-quote` are punctuation on the words
   * they wrap, with no word of their own, and every other glyph-only string
   * stays silent.
   */
  function speaksGenerated(text, { quote = false, fromCounter = false } = {}) {
    const compact = text.replace(/\s+/gu, "");
    if (!compact) return false;
    // Resolved first, then the citation check. A counter that is only digits
    // is a step label ("1", "1.1"). A literal "1" or "[1]" is still a mark.
    if (isCitationMark(compact)) return fromCounter && WORD_CHAR.test(compact);
    if (WORD_CHAR.test(compact)) return true;
    return quote && QUOTE_ONLY.test(compact);
  }

  /**
   * The used `white-space-collapse` of `style`.
   *
   * The engine reports it directly where it has the longhand. Otherwise the
   * `white-space` keyword says the same thing: `pre` and `pre-wrap` keep
   * breaks and spaces, `pre-line` keeps the breaks, `break-spaces` keeps both.
   */
  function whiteSpaceCollapseOf(style) {
    const collapse = style?.whiteSpaceCollapse;
    if (collapse) return collapse;
    const keyword = style?.whiteSpace || "normal";
    if (keyword === "break-spaces") return "break-spaces";
    if (keyword === "pre" || keyword === "pre-wrap") return "preserve";
    if (keyword === "pre-line") return "preserve-breaks";
    return "collapse";
  }

  /** Whether that collapse keeps a source newline as a line break. */
  function collapseKeepsBreaks(collapse) {
    return collapse === "preserve" || collapse === "preserve-breaks" || collapse === "break-spaces";
  }

  /**
   * The text a pseudo contributes, with a kept line break written as U+2028.
   *
   * A newline in `pre`, `pre-line`, `pre-wrap` or `break-spaces` is a line
   * the page draws. So is an in-flow block box: `display: block` (and the
   * other block displays) splits the inline line around the pseudo, even
   * when the content is empty. A float or an absolute box is blockified, so
   * its used display is `block`, and that is not a line: the label is a
   * word of the sentence the neighbours still share. A collapsed newline is
   * not a line. U+2028 is the break the slice walker already treats as one,
   * on a prelude and on a slice of its own.
   */
  function pseudoShape(style, rawText) {
    const block = inFlowBlock(style);
    const keeps = block || collapseKeepsBreaks(whiteSpaceCollapseOf(style));
    let text = "";
    let broke = false;
    for (const char of rawText) {
      if (char === "\n" || char === "\r" || char === "\u2028" || char === "\u2029") {
        if (keeps && !text.endsWith("\u2028")) {
          text += "\u2028";
          broke = true;
        }
        continue;
      }
      text += char;
    }
    if (block) {
      const body = text.replace(/\u2028/gu, "");
      text = body.trim() ? `\u2028${body}\u2028` : "\u2028";
      broke = true;
    } else if (outOfFlow(style)) {
      const body = text.replace(/\u2028/gu, "").trim();
      text = body ? ` ${body} ` : "";
      broke = false;
    }
    return { text, broke };
  }

  /** Whether `data` holds whitespace that keeps the words on either side apart. */
  function textSeparatesWords(data) {
    if (!data) return false;
    for (let i = 0; i < data.length; i += 1) {
      const char = data[i];
      if (ns.util.isSilent(char)) continue;
      if (ns.util.isWhitespace(char) || ns.util.isLineBreak(char)) return true;
    }
    return false;
  }

  /**
   * The padding edge a positioned pseudo is offset from, in viewport pixels.
   *
   * An absolute box uses the ancestor that captures it, or the document
   * origin when nothing does. A fixed box uses the viewport, unless an
   * ancestor has captured it. A relative box is offset from its own static
   * position, which for a generated label is the host. The used `left` and
   * `top` are already that offset: a visible absolute label's are the
   * static position, and `left: -9999px` is not.
   */
  function pseudoOffsetOrigin(element, position) {
    const view = viewOf(element);
    if (position === "fixed") {
      const captured = containingBlockOf(element, "fixed");
      if (!captured) return { x: 0, y: 0, fixed: true };
      return { ...paddingOrigin(captured), fixed: false };
    }
    if (position === "absolute") {
      const captured = containingBlockOf(element, "absolute");
      if (!captured) return { x: -view.scrollX, y: -view.scrollY, fixed: false };
      return { ...paddingOrigin(captured), fixed: false };
    }
    const rect = element.getBoundingClientRect();
    return { x: rect.left, y: rect.top, fixed: false };
  }

  /** The padding edge of `element`, which is where an absolute offset starts. */
  function paddingOrigin(element) {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      x: rect.left + (cssPx(style.borderLeftWidth) ?? 0),
      y: rect.top + (cssPx(style.borderTopWidth) ?? 0),
    };
  }

  /** The ancestor that is the containing block for `mode`, or null for the initial one. */
  function containingBlockOf(element, mode) {
    for (let current = flatParent(element); isElementNode(current); current = flatParent(current)) {
      if (capturesPositioned(getComputedStyle(current), mode)) return current;
    }
    return null;
  }

  /**
   * Whether a positioned generated box lies entirely off the page.
   *
   * The pseudo has no box of its own to measure. The used offsets and the
   * containing block are the same question `parkedOutside` asks of an
   * element, including a label drawn inside an open shadow.
   */
  function pseudoParked(style, element) {
    const position = style.position;
    if (position !== "absolute" && position !== "fixed" && position !== "relative") return false;
    const left = cssPx(style.left);
    const top = cssPx(style.top);
    if (left === null && top === null) return false;
    const origin = pseudoOffsetOrigin(element, position);
    const width = cssPx(style.width) ?? 0;
    const height = cssPx(style.height) ?? 0;
    const rect = {
      left: origin.x + (left ?? 0),
      top: origin.y + (top ?? 0),
      width,
      height,
    };
    const view = viewOf(element);
    if (origin.fixed) return outsideViewport(rect, 8, view);
    return outsideDocument(rect, 8, view);
  }

  /**
   * Whether the generated box is clipped down to nothing.
   *
   * A one-pixel screen-reader clip and a zero-size box with the overflow
   * cut off are the same recipes an element already drops. A one-pixel box
   * whose overflow is visible spills its glyphs, and that one stays.
   */
  function pseudoClippedEmpty(style) {
    if (screenReaderClip(style)) return true;
    if (!overflowClips(style)) return false;
    const width = cssPx(style.width);
    const height = cssPx(style.height);
    return width !== null && height !== null && width <= 1 && height <= 1;
  }

  /**
   * Whether one axis of the generated box is clipped to nothing.
   *
   * `height: 0` with the overflow cut off, including `max-height: 0` once
   * the used height is zero, and `width: 0` on an inline box, are the clips
   * an element already drops. The other axis can still be the line. A box
   * whose overflow is visible spills, and that one stays.
   */
  function pseudoAxisCollapsed(style) {
    const clipY = style.overflowY === "hidden" || style.overflowY === "clip";
    const clipX = style.overflowX === "hidden" || style.overflowX === "clip";
    if (!clipX && !clipY) return false;
    const width = cssPx(style.width);
    const height = cssPx(style.height);
    const xGone = clipX && width !== null && width <= COLLAPSED_PX;
    const yGone = clipY && height !== null && height <= COLLAPSED_PX;
    return xGone || yGone;
  }

  /**
   * Whether a nowrap indent pushes the generated glyphs out of their clip.
   *
   * `text-indent: -9999px` on an inline-block that clips its overflow is the
   * recipe an element already drops by measuring glyphs. The pseudo has no
   * text node to measure. The indent is the whole line when the text cannot
   * wrap back, and the box itself stays in the line.
   */
  function pseudoIndentHides(style) {
    if (style.overflowX !== "hidden" && style.overflowX !== "clip") return false;
    const width = cssPx(style.width);
    if (width === null || width <= 0) return false;
    if (!largeIndent(style.textIndent, width)) return false;
    const white = style.whiteSpace || "";
    return white === "nowrap" || white === "pre";
  }

  /** The width of generated glyphs in `style`'s font, or null when it cannot be measured. */
  function generatedWidth(style, text) {
    const ctx = channelContextOf();
    if (!ctx || text == null) return null;
    const font = style.font;
    if (!font) return null;
    ctx.font = font;
    const width = ctx.measureText(String(text)).width;
    return Number.isFinite(width) ? width : null;
  }

  /**
   * Whether a wrapping indent still leaves every glyph outside the clip.
   *
   * `text-indent` only shifts the first line. A line that can wrap stays
   * when the run is long enough to come back into the box. A label shorter
   * than the indent never gets there, and the box itself stays in the line.
   * `nowrap` is already decided by `pseudoIndentHides`.
   */
  function pseudoWrapIndentHides(style, text) {
    const white = style.whiteSpace || "";
    if (white === "nowrap" || white === "pre") return false;
    if (style.overflowX !== "hidden" && style.overflowX !== "clip") return false;
    const width = cssPx(style.width);
    if (width === null || width <= 0) return false;
    const indent = largeIndent(style.textIndent, width);
    if (!indent || !indent.negative) return false;
    const token = (style.textIndent || "").trim().split(/\s+/)[0] || "";
    let amount = null;
    if (token.endsWith("px")) amount = cssPx(token);
    else if (token.endsWith("%")) {
      const pct = Number.parseFloat(token);
      amount = Number.isFinite(pct) ? (width * pct) / 100 : null;
    }
    if (amount === null || !(amount < 0)) return false;
    const glyphs = generatedWidth(style, text);
    if (glyphs === null) return false;
    return glyphs <= Math.abs(amount) - 0.5;
  }

  /** A length in pixels, or null when the token is a percentage or anything else. */
  function lengthPx(token) {
    if (!token || token === "none") return null;
    if (token.endsWith("px")) return cssPx(token);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(token)) {
      const n = Number(token);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  /**
   * The 2D part of a computed `transform`, or null when it is not a matrix.
   *
   * `matrix(a, b, c, d, e, f)` maps a local point to `a·x + c·y + e` and
   * `b·x + d·y + f`. A turn or a scale is in `a`–`d`; the shift is `e` and
   * `f`. A 3D matrix keeps that same plane.
   */
  function cssMatrix(transform) {
    if (!transform || transform === "none") return null;
    const flat = /^matrix\(\s*([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)\s*\)$/.exec(
      transform,
    );
    if (flat) return flat.slice(1, 7).map(Number);
    const flat3 = /^matrix3d\(\s*([-\d.eE+]+(?:[,\s]+[-\d.eE+]+){15})\s*\)/.exec(transform);
    if (!flat3) return null;
    const n = flat3[1].split(/[,\s]+/).map(Number);
    if (n.length < 16 || n.some((part) => !Number.isFinite(part))) return null;
    return [n[0], n[1], n[4], n[5], n[12], n[13]];
  }

  /**
   * Whether a transform parks the generated glyphs off the page.
   *
   * The host's border box is where the label was laid out. A transform does
   * not move that box, which is why the words on either side stay apart, and
   * it does move the glyphs. A turn or a scale rides along with the shift:
   * the painted corners are what leave the page. A pure shift is that same
   * question. The `translate` property is not part of `transform`, so it is
   * added. A scale that flattens the glyphs stays with `transformFlattens`.
   */
  function pseudoTranslatedOff(style, element) {
    const host = element.getBoundingClientRect();
    const width = Math.max(cssPx(style.width) ?? host.width, 0);
    const height = Math.max(cssPx(style.height) ?? host.height, 0);
    let corners = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ];
    let moved = false;
    if (style.transform && style.transform !== "none") {
      const matrix = cssMatrix(style.transform);
      if (!matrix) return false;
      const [a, b, c, d, e, f] = matrix;
      corners = corners.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
      moved = true;
    }
    const listed = style.translate;
    if (listed && listed !== "none") {
      const parts = listed.trim().split(/\s+/);
      const tx = lengthPx(parts[0]);
      const ty = parts.length > 1 ? lengthPx(parts[1]) : 0;
      if (tx === null || ty === null) return false;
      corners = corners.map(([x, y]) => [x + tx, y + ty]);
      moved = true;
    }
    if (!moved) return false;
    const xs = corners.map((point) => point[0]);
    const ys = corners.map((point) => point[1]);
    const left = host.left + Math.min(...xs);
    const top = host.top + Math.min(...ys);
    const rect = {
      left,
      top,
      width: Math.max(host.left + Math.max(...xs) - left, 0),
      height: Math.max(host.top + Math.max(...ys) - top, 0),
    };
    rect.right = rect.left + rect.width;
    rect.bottom = rect.top + rect.height;
    const view = viewOf(element);
    if (style.position === "fixed") return outsideViewport(rect, 8, view);
    const port = nearestScrollport(element);
    if (port) return parkedOutside(port, getComputedStyle(port)) || outsideScrollContent(rect, port, 8);
    return outsideDocument(rect, 8, view);
  }

  /**
   * Geometry that hides a generated label the way it hides an element.
   *
   * A scale, a turn, a translation, or an indent that shoves the glyphs out
   * of a clip leaves the layout box in the line, so the words on either side
   * stay apart. A height of zero on an in-flow block is still that block's
   * line, and the glyphs are clipped away. A box parked off the page, a
   * one-pixel clip, a zero-size clip, and a zero width leave the line, and
   * the words they sat between touch.
   */
  function pseudoGeometry(style, element) {
    if (pseudoParked(style, element) || pseudoClippedEmpty(style)) return { removed: true, gap: false };
    if (pseudoAxisCollapsed(style)) {
      if (inFlowBlock(style)) return { removed: false, gap: true };
      // A zero-height inline box still has width, so it stays in the line
      // between the words. A zero width does not.
      const width = cssPx(style.width);
      const height = cssPx(style.height);
      const clipY = style.overflowY === "hidden" || style.overflowY === "clip";
      const yGone = clipY && height !== null && height <= COLLAPSED_PX;
      if (yGone && width !== null && width > COLLAPSED_PX) return { removed: false, gap: true };
      return { removed: true, gap: false };
    }
    if (pseudoIndentHides(style)) return { removed: false, gap: true };
    if (pseudoTranslatedOff(style, element)) {
      const inFlow = !outOfFlow(style);
      return { removed: !inFlow, gap: inFlow };
    }
    const flattened =
      transformFlattens(style.transform) || scaleFlattens(style.scale) || rotateFlattens(style.rotate);
    if (!flattened) return { removed: false, gap: false };
    const inFlow = !outOfFlow(style);
    return { removed: !inFlow, gap: inFlow };
  }

  /**
   * The generated box a clip or a mask is resolved against, or null.
   *
   * The clip's reference is the border box. With `box-sizing: content-box`,
   * `getComputedStyle` reports the content box, so the padding and the border
   * are added back. With `border-box` the used width is already that border
   * box, and adding them again opens an inset that has closed. The content
   * edge is recorded either way, so a clip that meets only the padding can
   * be told from one that meets the glyphs. A label with no used size is
   * left to the host.
   */
  function pseudoBorderBox(style) {
    const width = cssPx(style.width);
    const height = cssPx(style.height);
    if (width === null || height === null || !(width > 0) || !(height > 0)) return null;
    const borderLeft = cssPx(style.borderLeftWidth) ?? 0;
    const borderRight = cssPx(style.borderRightWidth) ?? 0;
    const borderTop = cssPx(style.borderTopWidth) ?? 0;
    const borderBottom = cssPx(style.borderBottomWidth) ?? 0;
    const contentLeft = borderLeft + (cssPx(style.paddingLeft) ?? 0);
    const contentRight = borderRight + (cssPx(style.paddingRight) ?? 0);
    const contentTop = borderTop + (cssPx(style.paddingTop) ?? 0);
    const contentBottom = borderBottom + (cssPx(style.paddingBottom) ?? 0);
    const box = (boxW, boxH) => ({
      width: boxW,
      height: boxH,
      left: 0,
      top: 0,
      right: boxW,
      bottom: boxH,
      borderLeft,
      borderRight,
      borderTop,
      borderBottom,
      contentLeft,
      contentRight,
      contentTop,
      contentBottom,
    });
    if (style.boxSizing === "border-box") return box(width, height);
    const boxW = width + contentLeft + contentRight;
    const boxH = height + contentTop + contentBottom;
    if (!(boxW > 0) || !(boxH > 0)) return null;
    return box(boxW, boxH);
  }

  /**
   * Whether a mask or a clip-path leaves the generated label with no ink.
   *
   * The geometry belongs to the label. Asking the host instead keeps a
   * label that paints nothing: `inset(40px)` on an 18px label, or a polygon
   * that misses the label and lands in the host.
   */
  function pseudoCoverHides(style, element) {
    const previous = paintBoxOverride;
    paintBoxOverride = pseudoBorderBox(style);
    try {
      return maskHides(style, element) || clipPathHides(style.clipPath, element);
    } finally {
      paintBoxOverride = previous;
    }
  }

  /**
   * The text of `pseudo` (`::before` or `::after`) when it is spoken, or ""
   * when it is absent, hidden, a citation, or only a mark.
   *
   * A generated line break is not a word, and it is still the line: the
   * text is a single U+2028 so the sentences on either side stay apart.
   * Text that paints nothing — the same check as a text node, including a
   * color that matches a solid background — is not spoken. A filter of
   * opacity zero, a mask that leaves no ink, and a clip-path that leaves
   * no area are the same skip an element already takes. So is the geometry
   * an element already uses: a flattened transform, a translation off the
   * page, a box parked with an offset, a one-pixel clip, a zero-size clip,
   * a clip on one axis, and an indent that shoves the glyphs out of the
   * box. When that text
   * separates words, or it is a citation mark, or a flattened box still
   * occupies the line, `gap` is set so the boundary and the sentence
   * highlight stop at the pseudo. A citation that paints nothing is still
   * that boundary: the mark is not a word, and the words beside it stay
   * apart. A photo or a gradient behind it is not that case.
   * `display: none` and a font size of zero take no line and leave no gap.
   * A parked box and an empty clip do not either.
   */
  function readPseudo(element, pseudo) {
    const style = getComputedStyle(element, pseudo);
    const raw = style?.content;
    if (!raw || raw === "none" || raw === "normal") return { text: "", citation: false, gap: false };
    const geometry = pseudoGeometry(style, element);
    const removed = style.display === "none" || (cssPx(style.fontSize) ?? 1) <= 0 || geometry.removed;
    const blank =
      removed ||
      geometry.gap ||
      style.visibility === "hidden" ||
      style.visibility === "collapse" ||
      Number.parseFloat(style.opacity) === 0 ||
      filterHides(style.filter) ||
      pseudoCoverHides(style, element) ||
      stylePaintsNothing(style, element, true);
    const resolved = resolveContent(raw, element, { applyQuotes: !blank, pseudo });
    const wrapIndent = !removed && !geometry.gap && pseudoWrapIndentHides(style, resolved.text);
    const shaped = pseudoShape(style, resolved.text);
    const spoken =
      !blank &&
      !wrapIndent &&
      speaksGenerated(shaped.text, { quote: resolved.fromQuote, fromCounter: resolved.fromCounter });
    if (spoken) return { text: shaped.text, citation: false, gap: false };
    // The break is the line the page kept. The words on it are not spoken
    // when the glyphs paint nothing, and the line still splits the sentence.
    if (!removed && shaped.broke) return { text: "\u2028", citation: false, gap: false };
    const compact = resolved.text.replace(/\s+/gu, "");
    // Asked after the paint check. An unpainted citation still occupies the
    // boundary, which is what keeps the words on either side apart. A mark
    // the layout dropped — display none, a zero font — does not.
    const citation = !removed && Boolean(compact) && isCitationMark(compact) && !resolved.fromCounter;
    const gap = !removed && (citation || textSeparatesWords(resolved.text) || geometry.gap || wrapIndent);
    return { text: "", citation, gap };
  }

  function romanNumeral(value) {
    if (!Number.isFinite(value) || value <= 0 || value >= 4000) return "";
    const pairs = [
      [1000, "m"],
      [900, "cm"],
      [500, "d"],
      [400, "cd"],
      [100, "c"],
      [90, "xc"],
      [50, "l"],
      [40, "xl"],
      [10, "x"],
      [9, "ix"],
      [5, "v"],
      [4, "iv"],
      [1, "i"],
    ];
    let rest = value;
    let out = "";
    for (const [amount, glyph] of pairs) {
      while (rest >= amount) {
        out += glyph;
        rest -= amount;
      }
    }
    return out;
  }

  /** The ordinal a list item is showing, honoring `start`, `reversed` and `value`. */
  function ordinalValue(item) {
    const parent = item.parentElement;
    if (!parent) return null;
    const siblings = [];
    for (const child of parent.children) {
      // A list item that generates no box does not take the next number.
      // `display: none` is not `list-item`. `display: block` is not either.
      if (tagOf(child) !== "LI" || getComputedStyle(child).display !== "list-item") continue;
      siblings.push(child);
    }
    const reversed = parent.tagName === "OL" && parent.hasAttribute("reversed");
    let next = 1;
    if (parent.tagName === "OL" && parent.hasAttribute("start")) {
      const parsed = Number.parseInt(parent.getAttribute("start"), 10);
      if (Number.isFinite(parsed)) next = parsed;
    } else if (reversed) {
      next = siblings.length;
    }
    for (const sibling of siblings) {
      let value = next;
      if (sibling.hasAttribute("value")) {
        const parsed = Number.parseInt(sibling.getAttribute("value"), 10);
        if (Number.isFinite(parsed)) value = parsed;
      }
      if (sibling === item) return value;
      next = value + (reversed ? -1 : 1);
    }
    return null;
  }

  /**
   * The marker painted for `element`, or "".
   *
   * `::marker` content wins when the page gave the marker its own text — a
   * custom "STEP", or a check that stays silent. `normal` means the marker
   * is the list style's ordinal. Bullets, disclosure triangles and `none`
   * are not words. A string used as `list-style-type` is that marker, not
   * the decimal it replaced.
   */
  function markerLabel(element) {
    if (!isElementNode(element) || tagOf(element) !== "LI") return "";
    const style = getComputedStyle(element);
    if (style.display !== "list-item") return "";
    const marker = getComputedStyle(element, "::marker");
    const raw = marker?.content;
    if (raw && raw !== "normal") {
      if (raw === "none") return "";
      const resolved = resolveContent(raw, element);
      if (!speaksGenerated(resolved.text, { quote: resolved.fromQuote, fromCounter: resolved.fromCounter })) return "";
      return resolved.text;
    }
    const type = style.listStyleType || "";
    if (!type || SILENT_MARKERS.has(type)) return "";
    if (type.includes('"') || type.includes("'")) {
      const value = cssStringValue(type);
      if (!speaksGenerated(value)) return "";
      return /\s$/u.test(value) ? value : `${value} `;
    }
    const ordinal = ordinalValue(element);
    if (ordinal === null) return "";
    const body = formatCounter(ordinal, type);
    if (!body) return "";
    return `${body}. `;
  }

  /**
   * Whether the element is painted, ancestors included. Memoised per walk.
   *
   * `aria-hidden` is deliberately not a reason. It takes an element out of
   * the accessibility tree and leaves it on the screen, which is how the
   * visible copy of a formula is marked so a screen reader will not read
   * the equation twice. `visible` still honours it, for everything else.
   */
  /**
   * Whether `element`'s own computed visibility takes it off the page.
   *
   * Asked only of the element under consideration. A hidden ancestor does
   * not hide a descendant whose computed visibility is `visible`: the
   * property inherits, and the descendant's value is already the used one.
   * `display: none` is the property that hides the subtree, and that one is
   * still asked of every ancestor.
   */
  function visibilityHides(element) {
    const visibility = getComputedStyle(element).visibility;
    return visibility === "hidden" || visibility === "collapse";
  }

  function painted(element, cache) {
    if (visibilityHides(element)) return false;
    const pending = [];
    let current = element;
    let result = true;
    while (current) {
      const cached = cache.get(current);
      if (cached !== undefined) {
        result = cached;
        break;
      }
      pending.push(current);
      if (!selfPainted(current)) {
        result = false;
        break;
      }
      current = flatParent(current);
    }
    for (const node of pending) cache.set(node, result);
    return result;
  }

  function selfPainted(element) {
    if (element.hasAttribute("hidden")) return false;
    // A formula inside a folded disclosure, or inside a box collapsed to
    // nothing, is not on the page, even when its face is `aria-hidden` and
    // would otherwise be the copy that is read.
    if (disclosureHides(element)) return false;
    if (collapsedHides(element)) return false;
    const style = getComputedStyle(element);
    if (style.display === "none") return false;
    if (style.contentVisibility === "hidden") return false;
    return !takenOutOfSight(element, style);
  }

  /** HTML uppercases its own tags; MathML and SVG do not. Compare one way. */
  function tagOf(element) {
    return element.tagName.toUpperCase();
  }

  /** An image, an SVG, or the copy marked so a screen reader skips it. */
  function isFace(element) {
    const tag = tagOf(element);
    return tag === "IMG" || tag === "SVG" || element.getAttribute("aria-hidden") === "true";
  }

  /** Whether `tags` contains the tag of `element` or of an ancestor below `stop`. */
  function tagWithin(element, stop, tags) {
    for (let current = element; current && current !== stop; current = flatParent(current)) {
      if (isElementNode(current) && tags.has(tagOf(current))) return true;
    }
    return false;
  }

  /**
   * Find every formula and decide which of its copies is read.
   *
   * A formula is drawn twice. The copy on the screen is what a listener
   * should hear: letters laid out in HTML, an SVG of paths, or an image.
   * The other copy is for assistive technology and is clipped to a pixel
   * or `display: none`, while the screen copy is `aria-hidden` so it is not
   * read twice. Honouring both rules drops the equation out of the sentence,
   * and "the relation holds" is then a different sentence. Reading both says
   * it twice.
   *
   * The element that holds the two copies and nothing else is the formula.
   * Its screen copy is read. Where that copy has no letters — paths, or an
   * image — the accessible copy or the image's alt is read instead, and the
   * highlight is the drawing. A `<math>` that is itself on screen, with no
   * twin, is not one of these and is read as it stands.
   */
  function indexFormulas(root, visibleCache) {
    const paintCache = new Map();
    const infoOf = new Map();
    const sourceOf = new Map();
    const glyphBlocked = new Set(["MATH", ...FORMULA_NOISE, ...SKIP_TAGS]);

    const describe = (element) => {
      let info = infoOf.get(element);
      if (info) return info;
      info = { widget: false, unpaintedMath: false, paintedPresentation: false, prose: false };
      infoOf.set(element, info);
      const tag = tagOf(element);

      if (tag === "MATH" && !painted(element, paintCache)) info.unpaintedMath = true;
      if (tag !== "MATH" && isFace(element) && painted(element, paintCache)) {
        info.paintedPresentation = true;
      }

      const kids = composedKids(element);
      let prose = false;
      if (!SKIP_TAGS.has(tag)) {
        for (const node of kids) {
          if (node.nodeType === Node.TEXT_NODE && node.data.trim()) prose = true;
        }
      }
      let childWidget = false;
      for (const child of kids) {
        if (!isElementNode(child)) continue;
        const childInfo = describe(child);
        const childTag = tagOf(child);
        if (childInfo.widget) childWidget = true;
        if (childTag === "MATH") {
          if (childInfo.unpaintedMath) info.unpaintedMath = true;
          continue;
        }
        if (childInfo.unpaintedMath) info.unpaintedMath = true;
        if (childInfo.paintedPresentation) info.paintedPresentation = true;
        // Letters inside the drawing, the script, or the aria-hidden copy
        // are the formula. Letters anywhere else are the sentence around it,
        // and a sentence is not a formula.
        if (!isFace(child) && !SKIP_TAGS.has(childTag) && childInfo.prose) prose = true;
      }
      info.prose = prose;
      info.widget =
        tag !== "MATH" &&
        tag !== "SVG" &&
        tag !== "IMG" &&
        !SKIP_TAGS.has(tag) &&
        !childWidget &&
        info.unpaintedMath &&
        info.paintedPresentation &&
        !prose;
      return info;
    };

    const top = root.ownerDocument?.documentElement;
    if (top && (top === root || top.contains(root))) describe(top);
    else describe(root);

    const owningWidget = (element) => {
      for (let current = element; current; current = flatParent(current)) {
        if (infoOf.get(current)?.widget) return current;
      }
      return null;
    };

    const hasGlyphs = (widget) => {
      // A face that is only a mark — a decorative asterisk beside a clipped
      // formula — is not the formula. Letters or digits are.
      let text = "";
      walkComposed(widget, (node) => {
        if (node.nodeType !== Node.TEXT_NODE) return;
        const parent = node.parentElement;
        if (parent && painted(parent, paintCache) && !tagWithin(parent, widget, glyphBlocked)) text += node.data;
      });
      return /[\p{L}\p{N}]/u.test(text);
    };

    const inMath = (element, widget) => tagWithin(element, widget, new Set(["MATH"]));

    const altImage = (widget) => {
      let found = null;
      walkComposed(widget, (node) => {
        if (found || !isElementNode(node) || tagOf(node) !== "IMG") return;
        if (inMath(node, widget)) return;
        if (!node.alt.trim() || !painted(node, paintCache)) return;
        found = node;
      });
      return found;
    };

    const faceBox = (widget) => {
      let svg = null;
      let img = null;
      walkComposed(widget, (node) => {
        if (!isElementNode(node) || inMath(node, widget) || !painted(node, paintCache)) return;
        const tag = tagOf(node);
        if (!svg && tag === "SVG") svg = node;
        if (!img && tag === "IMG") img = node;
      });
      return svg || img || widget;
    };

    const choose = (widget) => {
      const parent = widget.parentElement;
      // An ancestor that is genuinely hidden hides the formula with it. The
      // formula's own face is the one `aria-hidden` that does not.
      if (parent && !visible(parent, visibleCache)) return { kind: "none" };
      if (!painted(widget, paintCache)) return { kind: "none" };
      if (hasGlyphs(widget)) return { kind: "visual" };
      const img = altImage(widget);
      if (img) return { kind: "alt", box: img, text: img.alt.trim() };
      return { kind: "math", box: faceBox(widget) };
    };

    const sourceFor = (widget) => {
      let source = sourceOf.get(widget);
      if (!source) sourceOf.set(widget, (source = choose(widget)));
      return source;
    };

    return { owningWidget, sourceFor, paintCache };
  }

  /** Whether the element renders, ancestors included. Memoised per walk. */
  function visible(element, cache, ignoreInLine = false) {
    // `visibility: hidden` keeps the box in the line. A caller asking only
    // whether the run left the line ignores it. The cache has to be the
    // caller's: the two answers are not the same value.
    if (!ignoreInLine && visibilityHides(element)) return false;
    const pending = [];
    let current = element;
    let result = true;
    while (current) {
      const cached = cache.get(current);
      if (cached !== undefined) {
        result = cached;
        break;
      }
      pending.push(current);
      if (!selfRendered(current, ignoreInLine)) {
        result = false;
        break;
      }
      current = flatParent(current);
    }
    for (const node of pending) cache.set(node, result);
    return result;
  }

  /**
   * Whether `element` sits in a subtree the page has marked `inert`, not
   * counting `root` itself.
   *
   * The container the read chose may be inert. A dialog traps focus by
   * marking the article, and the article is still the page that was asked
   * for. What gets left out is a part that carries its own `inert`: a slide
   * held off to the side, a panel the page has not opened.
   *
   * The cache stores whether an element itself has the attribute. Ancestors
   * are asked on the way up, so one cache is right for every root.
   */
  function inInert(element, root, cache) {
    for (let current = element; current && current !== root; current = flatParent(current)) {
      let known = cache.get(current);
      if (known === undefined) cache.set(current, (known = current.hasAttribute("inert")));
      if (known) return true;
    }
    return false;
  }

  const WEIGHT_TAGS = new Set(["P", "LI", "H1", "H2", "H3", "H4", "BLOCKQUOTE"]);

  /**
   * A recommendation, a sidebar, or anything sitting in one.
   *
   * The class and id tokens are the ones a card of related reading wears
   * when it is not marked with the element. A story whose class merely
   * contains the letters is not one of them.
   */
  function recommendationName(element) {
    const id = (element.id || "").toLowerCase();
    const classes = String(element.className || "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const tokens = id ? [id, ...classes] : classes;
    for (const token of tokens) {
      if (token === "teaser" || token === "recommend" || token === "recommended" || token === "recommendation") {
        return true;
      }
      if (token.includes("teaser") || token.includes("recommend")) return true;
      if (token === "sidebar" || token.startsWith("sidebar-") || token.startsWith("sidebar_")) return true;
      if (token.startsWith("related-") || token.startsWith("related_")) return true;
    }
    return false;
  }

  function inMarginal(element) {
    for (let current = element; current && current !== document.body; current = flatParent(current)) {
      if (!isElementNode(current)) continue;
      if (current.tagName === "ASIDE") return true;
      if (landmarkRole(current) === "complementary") return true;
      if (recommendationName(current)) return true;
    }
    return false;
  }

  const TABLE_TAGS = new Set(["TD", "TH", "CAPTION"]);

  /**
   * Whether a descendant will be scored on its own, so this node's text is
   * not added again. A cell that holds a paragraph is the paragraph. A cell
   * that holds the ledger line is the line.
   */
  function holdsScoredText(node) {
    if (!isElementNode(node)) return false;
    const scored = (child) => {
      if (!isElementNode(child) || child === node) return false;
      const tag = tagOf(child);
      return WEIGHT_TAGS.has(tag) || TABLE_TAGS.has(tag);
    };
    if (!hasShadowTree(node)) {
      for (const child of node.querySelectorAll("p, li, h1, h2, h3, h4, blockquote, td, th, caption")) {
        if (scored(child)) return true;
      }
      return false;
    }
    let found = false;
    walkComposed(node, (child) => {
      if (!found && scored(child)) found = true;
    });
    return found;
  }

  /**
   * How much of `element` reads as the page.
   *
   * `readable` is the prose a listener would hear: paragraphs, headings,
   * list items, and the cells of a table. `score` is that length after the
   * link penalty, which is how two unnamed containers are compared — a block
   * of links is a poorer guess at the article than the same number of
   * words of prose. The penalty is the wrong question for a main landmark.
   * A story the page put in `<main>` is the story even when every paragraph
   * is a link, and a ledger is the story even though its words live in
   * cells. Those qualify on `readable`. See `pickLandmark`.
   */
  function textWeight(element, cache, inert) {
    let total = 0;
    let linked = 0;
    const counts = (node) => visible(node, cache) && !inInert(node, element, inert);
    const add = (node) => {
      if (!isElementNode(node) || !counts(node)) return;
      const tag = tagOf(node);
      if (WEIGHT_TAGS.has(tag)) total += node.textContent.length;
      else if (TABLE_TAGS.has(tag) && !holdsScoredText(node)) total += node.textContent.length;
      if (tag === "A") linked += node.textContent.length;
    };
    // The light-DOM path is the one every existing page is scored by.
    // Shadow roots are outside querySelectorAll, so a host whose article
    // is drawn in one is scored from the rendered tree instead.
    if (!hasShadowTree(element)) {
      for (const node of element.querySelectorAll("p, li, h1, h2, h3, h4, blockquote, td, th, caption")) add(node);
      for (const node of element.querySelectorAll("a")) add(node);
    } else {
      walkComposed(element, add);
    }
    return { readable: total, score: total - linked * 1.5 };
  }

  /** `selector` matches in the document and in every shadow root the walk can enter. */
  function queryAllDeep(selector) {
    const found = [];
    const visit = (root) => {
      if (!root.querySelectorAll) return;
      found.push(...root.querySelectorAll(selector));
      for (const host of root.querySelectorAll("*")) {
        const shadow = hostedShadow(host);
        if (shadow) visit(shadow);
      }
    };
    visit(document);
    return found;
  }

  function paragraphCount(element) {
    if (!hasShadowTree(element)) return element.querySelectorAll("p").length;
    let count = 0;
    walkComposed(element, (node) => {
      if (isElementNode(node) && node.tagName === "P") count += 1;
    });
    return count;
  }

  // A candidate has to clear this before it is trusted over the body.
  // Below it, the guess is a label or a blurb, and the body is the page.
  const MIN_CANDIDATE_SCORE = 400;

  /** Whether `element` is the page's main landmark, by tag or by role. */
  function isMainLandmark(element) {
    return tagOf(element) === "MAIN" || landmarkRole(element) === "main";
  }

  /**
   * Painted area of `element`, in CSS pixels squared.
   *
   * A `display: contents` landmark has no box; its children are the paint.
   * An empty or flattened box is not a landmark the page is showing.
   */
  function paintedArea(element) {
    const style = getComputedStyle(element);
    if (style.display === "contents") {
      let area = 0;
      for (const child of element.children) area += paintedArea(child);
      return area;
    }
    if (style.display === "none") return 0;
    const rect = element.getBoundingClientRect();
    if (rect.width <= COLLAPSED_PX || rect.height <= COLLAPSED_PX) return 0;
    return rect.width * rect.height;
  }

  /** The highest-scoring row matching `pred`. The first of two equal scores wins. */
  function bestRow(rows, pred) {
    let best = null;
    for (const row of rows) {
      if (!pred(row)) continue;
      if (!best || row.score > best.score) best = row;
    }
    return best;
  }

  /**
   * The content root inside a painted main landmark, or null when the page
   * has none that clears the bar.
   *
   * Character count is how two articles are compared. It is not how an
   * article is compared with the main landmark: a longer feature sitting
   * outside `<main>` is not the story the page named. The landmark has to
   * be painted — a hidden route left in the tree has no area — and among
   * several painted mains the larger box is the one on screen. It qualifies
   * on the text it would actually speak, links and table cells included.
   * The link penalty is how unnamed containers are ranked, and it would
   * otherwise drop a story whose paragraphs are links, or a ledger whose
   * words live in cells, below the bar. An article inside that landmark
   * still wins on the penalized score, which is what keeps the entry rather
   * than the landmark element when the entry is the article.
   */
  function pickLandmark(rows) {
    let landmark = null;
    let landmarkArea = 0;
    for (const row of rows) {
      if (!row.landmark || row.inert || row.marginal || row.readable <= MIN_CANDIDATE_SCORE) continue;
      const area = paintedArea(row.element);
      if (area <= 0) continue;
      if (!landmark || area > landmarkArea || (area === landmarkArea && row.score > landmark.score)) {
        landmark = row;
        landmarkArea = area;
      }
    }
    if (!landmark) return null;
    let inside = null;
    for (const row of rows) {
      if (row.element === landmark.element || row.inert || row.marginal) continue;
      if (row.score <= MIN_CANDIDATE_SCORE) continue;
      if (!flatContains(landmark.element, row.element)) continue;
      if (!inside || row.score > inside.score) inside = row;
    }
    return (inside || landmark).element;
  }

  /**
   * Whether `element` is an open dialog the page is actually showing.
   * A closed `<dialog>` is `display: none`. A landmark role has no open
   * flag; visibility is decided by the caller.
   */
  function dialogShowing(element) {
    if (tagOf(element) === "DIALOG") return element.open === true;
    const role = landmarkRole(element);
    return role === "dialog" || role === "alertdialog";
  }

  /**
   * An open dialog that holds the readable page, or null.
   *
   * A dialog is furniture when it sits on top of an article: the article is
   * what was asked for. It is the page when the rest of the document, with
   * that furniture removed, has nothing left to read — a notice that is the
   * only prose, including one wrapped in a landmark that would otherwise
   * be chosen and then dropped as chrome. The innermost dialog wins when
   * one is nested in another, so its prose is not skipped as a dialog
   * inside the outer one. A larger box wins between siblings.
   */
  function pageHoldingDialog(cache) {
    const inert = new Map();
    const rows = [];
    for (const element of queryAllDeep("dialog, [role='dialog'], [role='alertdialog']")) {
      if (!dialogShowing(element) || !visible(element, cache)) continue;
      if (element.hasAttribute("inert") || inInert(element, document.body, inert)) continue;
      const area = paintedArea(element);
      if (area <= 0) continue;
      const weight = textWeight(element, cache, inert);
      if (weight.score <= 0) continue;
      rows.push({ element, area, score: weight.score });
    }
    if (!rows.length) return null;
    const outside = buildFrom(document.body, null, PAGE_CHROME_TAGS, cache, {});
    if ((outside?.text.trim().length ?? 0) >= MIN_PAGE_CHARS) return null;
    rows.sort((a, b) => {
      if (flatContains(a.element, b.element)) return 1;
      if (flatContains(b.element, a.element)) return -1;
      if (b.area !== a.area) return b.area - a.area;
      return b.score - a.score;
    });
    return rows[0].element;
  }

  /**
   * Best guess at the article body, falling back to <body>.
   *
   * Only rendered candidates are scored. A single-page app routinely leaves
   * the previous route's markup in the document with `display: none`, and that
   * copy often holds more text than the page actually on screen — an index of
   * every post beats one post. Scoring it would hand back a container whose
   * every text node is then correctly rejected as hidden, which reads as "no
   * text on this page".
   *
   * An inert candidate loses to a rendered one. A slide that is a second
   * article, still painted and marked inert, can hold more text than the
   * article on screen; scoring it would read the slide. Held-back text
   * inside a candidate does not count toward it either. When the only
   * candidate above the threshold is itself inert, it is still the page.
   *
   * An article inside a sidebar, a complementary landmark, or a
   * recommendation card does not win on the strength of its tag. It is
   * scored with the other marginal containers and loses to any rendered
   * story that clears the threshold. It is still the page when nothing
   * else does — a document that is only that card should be read, not
   * skipped.
   *
   * A painted `<main>` (or `role=main`) outranks a longer article outside
   * it once the landmark has enough readable text, links and tables
   * included. See `pickLandmark`. An open dialog that holds an otherwise
   * empty page is the root, so its prose is not dropped as furniture.
   * An opaque layer that covers the window is decided later, in `extract`:
   * it is the page, and the story underneath is not.
   */
  function findMainContent(cache = new Map()) {
    clipCache = new WeakMap();
    parkedCache = new WeakMap();
    shadowCache = new WeakMap();
    const inert = new Map();
    const rows = [];
    const seen = new Set();

    const rank = (element) => {
      if (seen.has(element) || !visible(element, cache)) return;
      seen.add(element);
      const weight = textWeight(element, cache, inert);
      rows.push({
        element,
        score: weight.score,
        readable: weight.readable,
        inert: element.hasAttribute("inert"),
        marginal: inMarginal(element),
        landmark: isMainLandmark(element),
      });
    };

    const choose = (allowMarginal) => {
      const landmark = pickLandmark(rows);
      if (landmark) return landmark;
      const best = bestRow(rows, (row) => !row.inert && !row.marginal);
      if (best && best.score > MIN_CANDIDATE_SCORE) return best.element;
      // An inert article is the page when nothing rendered cleared the bar.
      // A plain div does not get to outscore it by being considered afterwards.
      const inertBest = bestRow(rows, (row) => row.inert);
      if (inertBest && inertBest.score > MIN_CANDIDATE_SCORE) return inertBest.element;
      if (!allowMarginal) return null;
      const marginalBest = bestRow(rows, (row) => row.marginal && !row.inert);
      if (marginalBest && marginalBest.score > MIN_CANDIDATE_SCORE) return marginalBest.element;
      return null;
    };

    // Selector matches are considered before plain containers, and the
    // first of two equal scores wins, so an article inside <main> stays
    // the article. A marginal article does not take that shortcut.
    for (const selector of MAIN_SELECTORS) {
      for (const element of queryAllDeep(selector)) rank(element);
    }
    const fromSelectors = choose(false);
    if (fromSelectors) return fromSelectors;

    for (const element of queryAllDeep("div, section, td")) {
      if (paragraphCount(element) < 3) continue;
      rank(element);
    }
    const fromBlocks = choose(true);
    if (fromBlocks) return fromBlocks;

    const dialog = pageHoldingDialog(cache);
    if (dialog) return dialog;
    return document.body;
  }

  /**
   * Whether `element` ends the sentence in front of it.
   *
   * A block tag does, which is why two paragraphs do not run together. So
   * does a used block display on a tag that is otherwise inline: two
   * `display:block` spans are two lines, and the second one starts its own
   * sentence. A float is blockified as well, but it is painted beside the
   * line it was written into, and that line stays one sentence. An absolute
   * or fixed box is the same kind of exception: taking it out of the line
   * is not a paragraph break.
   */
  function establishesBlock(element) {
    if (BLOCK_TAGS.has(element.tagName)) return true;
    const known = blockBreakOf.get(element);
    if (known !== undefined) return known;
    const style = getComputedStyle(element);
    const establishes = inFlowBlock(style);
    blockBreakOf.set(element, establishes);
    return establishes;
  }

  /**
   * The block box `element` belongs to, including itself.
   *
   * A label painted on an empty block has no text node, so the sentence
   * break has to come from this box rather than from a word inside it.
   */
  function owningBlock(element) {
    for (let current = element; current && isElementNode(current); current = flatParent(current)) {
      if (establishesBlock(current)) return current;
    }
    return document.body;
  }

  function blockAncestor(node) {
    let current = flatParent(node);
    while (current && !establishesBlock(current)) current = flatParent(current);
    return current || document.body;
  }

  function rangeIntersects(range, node) {
    if (!range) return true;
    try {
      return range.intersectsNode(node);
    } catch {
      // A range and a node in different trees — a selection in the document
      // and a text node in a shadow root — throw instead of returning false.
      return false;
    }
  }

  function clipToSelection(node, range) {
    const length = node.data.length;
    if (!range) return [0, length];
    if (!rangeIntersects(range, node)) return null;
    let start = 0;
    let end = length;
    if (node === range.startContainer) start = Math.min(range.startOffset, length);
    if (node === range.endContainer) end = Math.min(range.endOffset, length);
    return end > start ? [start, end] : null;
  }

  /**
   * The `<button>` that owns `node`, if that button is still in the same
   * sentence. A button that has established its own block is a control.
   */
  function enclosingButton(node) {
    for (let current = flatParent(node); current; current = flatParent(current)) {
      if (!isElementNode(current)) continue;
      if (tagOf(current) === "BUTTON") return current;
      if (establishesBlock(current)) return null;
    }
    return null;
  }

  /**
   * Whether `button` shares its sentence with words that are not its label.
   *
   * A label between two words is part of the sentence. A button that is the
   * only thing in its paragraph is a control, and so is a button that sits
   * between paragraphs: the paragraphs are their own sentences.
   */
  function sharesSentence(button) {
    const block = blockAncestor(button);
    if (!block) return false;
    let found = false;
    const visit = (node) => {
      if (found || node === button) return;
      if (isElementNode(node) && node !== block && establishesBlock(node)) return;
      if (node.nodeType === Node.TEXT_NODE) {
        if (/[^\s]/.test(node.data || "")) found = true;
        return;
      }
      const kids = composedKids(node);
      for (let i = 0; i < kids.length; i += 1) visit(kids[i]);
    };
    const kids = composedKids(block);
    for (let i = 0; i < kids.length; i += 1) visit(kids[i]);
    return found;
  }

  /**
   * Whether `element` is a word drawn inside an SVG, or HTML in a foreignObject.
   * A `<title>` or `<desc>` stops the walk before the `<svg>` and stays out.
   */
  function svgShowsWords(element) {
    for (let current = element; current && isElementNode(current); current = flatParent(current)) {
      const tag = tagOf(current);
      if (tag === "TEXT" || tag === "TSPAN" || tag === "TEXTPATH" || tag === "FOREIGNOBJECT") return true;
      if (tag === "SVG") return false;
    }
    return false;
  }

  /**
   * Whether `element` is showing the fallback inside an `<object>`.
   * A loaded resource replaces that fallback, and the children then have no box.
   */
  function objectShowsFallback(element) {
    const known = objectFallbackOf.get(element);
    if (known !== undefined) return known;
    const range = element.ownerDocument.createRange();
    let shown = false;
    const kids = element.childNodes;
    for (let i = 0; kids && i < kids.length && !shown; i += 1) {
      const child = kids[i];
      try {
        if (child.nodeType === Node.TEXT_NODE) {
          if (!String(child.data || "").trim()) continue;
          range.selectNodeContents(child);
        } else if (isElementNode(child)) range.selectNode(child);
        else continue;
      } catch {
        continue;
      }
      for (const rect of range.getClientRects()) {
        if (rect.width > COLLAPSED_PX && rect.height > COLLAPSED_PX) {
          shown = true;
          break;
        }
      }
    }
    objectFallbackOf.set(element, shown);
    return shown;
  }

  // How many same-origin frames a read will enter. One more than that is a
  // page framing itself, and the words would be spoken twice.
  const MAX_FRAME_DEPTH = 2;

  /**
   * The body of a visible same-origin frame, or null.
   * A cross-origin frame throws or has no document, and stays skipped.
   */
  function frameBody(iframe, seenDocs, depth, cache) {
    if (!isElementNode(iframe) || tagOf(iframe) !== "IFRAME") return null;
    if (depth >= MAX_FRAME_DEPTH || !visible(iframe, cache)) return null;
    let doc = null;
    try {
      doc = iframe.contentDocument;
      if (!doc || doc === document || seenDocs.has(doc) || !doc.body) return null;
      void doc.body.childNodes.length;
    } catch {
      return null;
    }
    return doc.body;
  }

  function collectTextNodes(
    root,
    range,
    chromeTags,
    cache = new Map(),
    { readCodeBlocks = false, skipCitations = true, skipRuby = true, skipInert = true, skipStruck = true } = {},
  ) {
    // Asking the layout costs a style resolve, and a page of API docs has a
    // great many `<code>` elements, so each one is asked once per walk.
    const codeBlocks = new Map();
    const inCodeBlock = (element) => {
      let known = codeBlocks.get(element);
      if (known === undefined) codeBlocks.set(element, (known = isCodeBlock(element)));
      return known;
    };
    // One style resolve per element. A page of prices asks this of every
    // ancestor of every word, and the answer does not change during a walk.
    const struck = new Map();
    const isStruck = (element) => {
      let known = struck.get(element);
      if (known !== undefined) return known;
      if (STRUCK_TAGS.has(tagOf(element))) {
        struck.set(element, true);
        return true;
      }
      let line = "";
      try {
        line = getComputedStyle(element).textDecorationLine || "";
      } catch {
        line = "";
      }
      known = line.split(/\s+/).includes("line-through");
      struck.set(element, known);
      return known;
    };
    const citations = new Map();
    const inert = new Map();
    quoteDepth = 0;
    // Held-back text stays in the slice list so the words on either side do
    // not run together, and so a selection of nothing else can still read it.
    const heldBack = (element) => skipInert && inInert(element, root, inert);
    const formulas = indexFormulas(root, cache);
    const hiddenFormula = new Set(["MATH", ...FORMULA_NOISE]);
    const mathTag = new Set(["MATH"]);

    const boundary = flatParent(root);
    const skippedAncestor = (element, ignoreStrike = false) => {
      for (let el = element; el && el !== boundary; el = flatParent(el)) {
        if (!isElementNode(el)) continue;
        const tag = tagOf(el);
        if (FORMULA_NOISE.has(tag)) return true;
        if (SKIP_TAGS.has(tag)) {
          // A failed <object> lays its fallback out. A loaded one (an image,
          // a PDF, a plugin) replaces that fallback and stays skipped.
          if (tag === "OBJECT" && objectShowsFallback(el)) continue;
          // Words in <text>/<tspan> and HTML in a <foreignObject> are on the
          // page. A <title>, a <desc>, and a path drawing are not a sentence.
          if (tag === "SVG" && svgShowsWords(element)) continue;
          return true;
        }
        if (skipRuby && RUBY_ANNOTATION.has(tag)) return true;
        // The root itself being struck is the page, not a retraction inside
        // it. A line through the article would otherwise leave nothing to say.
        if (!ignoreStrike && skipStruck && el !== root && isStruck(el)) return true;
        if (!readCodeBlocks && CODE_TAGS.has(tag) && inCodeBlock(el)) return true;
        if (el !== root && marksChrome(el, tag, chromeTags)) return true;
      }
      return false;
    };

    // Strike follows the flat tree, starting at the node itself. A light
    // parent walk stops at the host and never enters the slot the text is
    // painted in, so a strike wrapped around that slot would still be read.
    const struckFrom = (node) => {
      if (!skipStruck || !node) return false;
      for (let el = flatParent(node); el && el !== boundary; el = flatParent(el)) {
        if (!isElementNode(el) || el === root) continue;
        if (isStruck(el)) return true;
      }
      return false;
    };

    // A dropped run that is still in the line keeps a word boundary when it
    // held a space, including a space at its own edge. A run with no space
    // was already one token with the words it touched, and those stay one token.
    const separatesWords = (data) => textSeparatesWords(data);

    // `painted` closes over the cache `indexFormulas` built. A glyph inside
    // an `aria-hidden` face is still on screen; `visible` would drop it.
    function formulasPainted(element) {
      return painted(element, formulas.paintCache);
    }

    // The in-line answer is not the spoken answer. A faded run fails `visible`
    // and would poison this cache if the two shared it.
    const inLineCache = new Map();

    const acceptText = (node, { ignoreStrike = false, ignoreInLine = false } = {}) => {
      // A text node of nothing but a space is still a space. The one between
      // `<em>only</em> <em>while</em>` is its own node, and dropping it
      // speaks "onlywhile". A newline in ordinary HTML is that same space;
      // `white-space` decides later whether this one is kept.
      if (!node.data) return false;
      // A slotted node is painted in the slot. Asking the host misses a
      // shadow ancestor that hides, fades, or collapses that slot. A text
      // node parented by the shadow root has no element parent; the host is
      // what renders it, and that is the flat parent.
      const parent = renderedParent(node);
      if (!parent) return false;
      // Before the formula branch, so a folded equation is not rescued by
      // being the copy that would have been spoken.
      if (disclosureHides(node)) return false;

      const widget = formulas.owningWidget(parent);
      if (widget) {
        const source = formulas.sourceFor(widget);
        // The copy that is not on screen, and a formula that is itself
        // hidden, contribute nothing. An image formula is spoken from its
        // alt, spliced in below, rather than from a text node.
        if (source.kind === "visual") {
          if (tagWithin(parent, widget, hiddenFormula)) return false;
          if (!formulasPainted(parent)) return false;
        } else if (source.kind === "math") {
          if (!tagWithin(parent, widget, mathTag)) return false;
          if (tagWithin(parent, widget, FORMULA_NOISE)) return false;
        } else {
          return false;
        }
        if ((!ignoreStrike && struckFrom(node)) || skippedAncestor(parent, ignoreStrike)) return false;
        return true;
      }

      // `visible` walks past the root as well, so a root that sits inside a
      // hidden container yields nothing rather than hidden text. A collapsed
      // box stays rendered — a fixed bar inside it may still be on the page
      // — so its own text has to be asked separately. This stays after the
      // formula branch: the accessible copy of an equation is a one-pixel
      // box on purpose, and that copy is the one a path drawing is read from.
      // `ignoreInLine` asks the same question with the skips that leave a run
      // in the line set aside, so a hole can be told from a run that left.
      if (collapsedHides(node, ignoreInLine) || !visible(parent, ignoreInLine ? inLineCache : cache, ignoreInLine)) {
        return false;
      }
      // After visibility, so a hidden subtree is not measured. A line the
      // indent pushed out has a normal box and would otherwise be read.
      if (indentHides(node)) return false;
      // The element is on the page and its glyphs are not. Transparent text,
      // a zero alpha, white on a white ground, and a transparent fill all
      // have a normal box and no ink. A box that is still there is the same
      // hole as a fade: `ignoreInLine` is how the hole is told from a run
      // that left. A font size of zero has no box, and that is not a hole.
      // A background that cannot be resolved — a photo, a gradient — is ink,
      // which `textPaintsNothing` already keeps.
      if (textPaintsNothing(parent) && !(ignoreInLine && textHasInk(node))) return false;
      // A light child of a shadow host has a normal parent box — the host
      // is as tall as the shadow — and no glyphs of its own.
      if (unpaintedLightText(node)) return false;
      if ((!ignoreStrike && struckFrom(node)) || skippedAncestor(parent, ignoreStrike)) return false;
      const button = enclosingButton(node);
      if (button && !sharesSentence(button)) return false;
      return true;
    };

    /**
     * Whether `node` was dropped even though the line still holds it.
     *
     * Opacity zero, visibility hidden, a filter of opacity(0), a slot hidden
     * the same way, a screen-reader clip, a strike, and text that still
     * occupies its box but paints nothing are one skip: the run stays
     * between the words beside it. Asking again with that skip set aside is
     * the whole test, and it is the same answer the sentence tint uses —
     * the hole is a gap slice, and a range stops at a gap. A run that still
     * fails left the line — display none, a collapsed box, a folded
     * disclosure — and is not a hole. A run that now passes contained or
     * bordered a space when its characters say so, and that space stays a
     * word boundary.
     */
    const skippedInLine = (node) =>
      Boolean(node?.data) &&
      rangeIntersects(range, node) &&
      acceptText(node, { ignoreStrike: true, ignoreInLine: true });

    /**
     * Whether a dropped inline box still keeps its neighbors apart.
     *
     * The width belongs to the atomic inline the glyphs sit in, which may
     * be an ancestor of an `em`. A flatten, a shift, a clip, an indent, or
     * a zero height takes the glyphs and leaves that width. The clip may be
     * on the child rather than on the box. `offsetWidth`
     * is the layout box: a scale does not change it, and a transform's
     * border box can be a point. A zero width still lets the words touch.
     * A block of height zero is its own line, decided separately.
     */
    const inlineRemainderSeparates = (node) => {
      if (!node?.data || !/\S/u.test(node.data)) return false;
      const start = renderedParent(node);
      if (!start) return false;
      // A clip or a mask on the way up to the atomic inline removes the
      // glyphs and leaves that box's width between the words.
      let covered = indentHides(node);
      for (let current = start; isElementNode(current); current = flatParent(current)) {
        const style = getComputedStyle(current);
        if (style.display === "none") return false;
        if (outOfFlow(style)) return false;
        if (clipPathHides(style.clipPath, current) || maskHides(style, current)) covered = true;
        if (inFlowBlock(style)) break;
        if (!atomicInlineDisplay(style.display)) continue;
        if (!(current.offsetWidth > COLLAPSED_PX)) continue;
        const parent = flatParent(current);
        if (isElementNode(parent) && !visible(parent, cache)) return false;
        const rect = current.getBoundingClientRect();
        const flattened =
          transformApplies(style, current) &&
          (transformFlattens(style.transform) || scaleFlattens(style.scale) || rotateFlattens(style.rotate));
        if (covered || flattened || (boxCollapsed(current) && rect.height <= COLLAPSED_PX) || parkedOutside(current, style)) {
          return true;
        }
      }
      return false;
    };

    /**
     * Whether a dropped block of height zero still splits the line.
     *
     * `display: block` with the overflow cut off keeps its line even when
     * the glyphs are gone. An atomic inline is a gap, not this break. A
     * float or an absolute box is out of the line, so the words beside it
     * stay one sentence.
     */
    const blockRemainderBreaks = (node) => {
      if (!node?.data || !/\S/u.test(node.data)) return false;
      const start = renderedParent(node);
      if (!start) return false;
      let found = false;
      for (let current = start; isElementNode(current); current = flatParent(current)) {
        const style = getComputedStyle(current);
        if (style.display === "none") return false;
        if (outOfFlow(style)) return false;
        if (found || !inFlowBlock(style)) continue;
        if (!boxCollapsed(current)) return false;
        const rect = current.getBoundingClientRect();
        if (!(rect.height <= COLLAPSED_PX)) return false;
        found = true;
      }
      return found;
    };

    const literalAlt = (img, text) => ({
      node: null,
      literal: text,
      box: img,
      start: 0,
      end: text.length,
      gap: false,
    });

    const altSliceFor = (img) => {
      const widget = formulas.owningWidget(img);
      if (!widget) return null;
      const source = formulas.sourceFor(widget);
      if (source.kind !== "alt" || source.box !== img || !source.text) return null;
      if (!rangeIntersects(range, img)) return null;
      if (skippedAncestor(img) || heldBack(img)) return null;
      return literalAlt(img, source.text);
    };

    /**
     * The alt a broken image is painting in its own box.
     *
     * An ordinary image keeps its alt to itself: the alt is read only where
     * it is the formula. The exception is an image that failed (`complete`
     * and `naturalWidth === 0`) and still has a box big enough to show the
     * text. That text is on the screen, where the picture would have been.
     * A loaded image, and one that has not finished trying, stays silent.
     */
    const brokenAltFor = (img) => {
      if (formulas.owningWidget(img)) return null;
      const text = String(img.alt || "").trim();
      if (!text) return null;
      if (!img.complete || img.naturalWidth !== 0) return null;
      if (!rangeIntersects(range, img)) return null;
      if (skippedAncestor(img) || heldBack(img) || !visible(img, cache)) return null;
      const rect = img.getBoundingClientRect();
      if (rect.width <= 8 || rect.height <= 8) return null;
      return literalAlt(img, text);
    };

    const slices = [];
    // Labels painted by ::before, and list markers, waiting for the next
    // real word in the same block. They have no text node, so the highlight
    // attaches to that word. A label whose own box is a different block is
    // a sentence by itself: an empty line is still a line.
    const pendingBefore = [];
    const generatedSlice = (piece) => ({
      node: null,
      literal: piece.text,
      box: piece.block,
      start: 0,
      end: piece.text.length,
      gap: false,
      block: piece.block,
    });
    const blockOfNode = (node) => {
      if (!node) return null;
      const element = node.nodeType === Node.ELEMENT_NODE ? node : renderedParent(node);
      return element && isElementNode(element) ? owningBlock(element) : null;
    };

    /**
     * Whether a generated label's block is part of what is being read.
     *
     * A step the listener picked speaks its own number. The step above the
     * selection does not, and neither does a `::before` on a paragraph the
     * selection does not touch. A container that merely holds the selection
     * is not one of those blocks. A page read has no range, so every block is.
     */
    const generatedInSelection = (block) => {
      if (!range || !block) return true;
      if (!rangeIntersects(range, block)) return false;
      const startBlock = blockOfNode(range.startContainer);
      const endBlock = blockOfNode(range.endContainer);
      if (block === startBlock || block === endBlock) return true;
      try {
        if (block.contains(range.startContainer) && block.contains(range.endContainer)) return false;
      } catch {
        return false;
      }
      return true;
    };

    const takePending = (wordBlock, attachSame) => {
      let prelude = "";
      const keep = [];
      for (const piece of pendingBefore) {
        if (!generatedInSelection(piece.block)) continue;
        if (piece.block !== wordBlock) {
          slices.push(generatedSlice(piece));
          continue;
        }
        if (attachSame) prelude += piece.text;
        else keep.push(piece);
      }
      pendingBefore.length = 0;
      for (const piece of keep) pendingBefore.push(piece);
      return prelude;
    };
    const pushText = (node) => {
      const clipped = clipToSelection(node, range);
      if (!clipped) return;
      const parent = renderedParent(node);
      const widget = formulas.owningWidget(parent);
      const source = widget ? formulas.sourceFor(widget) : null;
      const gap = (skipCitations && inCitation(parent, root, citations)) || heldBack(parent);
      // A citation or an inert run is not a word the label can attach to.
      // The next spoken word is. A label from another block cannot wait:
      // it would be glued onto this one.
      const textual = !gap && sliceKind({ node, start: clipped[0], end: clipped[1] }) === "text";
      const prelude = takePending(owningBlock(parent), textual);
      slices.push({
        node,
        start: clipped[0],
        end: clipped[1],
        // The characters this node held when the offsets were taken. Assigning
        // a new string to the same text node leaves those offsets in place and
        // pointing at whatever glyphs landed there.
        taken: node.data,
        // Kept as a slice so the words on either side stay apart, and so a
        // mark sitting against a comma does not grow a space of its own.
        // Nothing in it is spoken.
        gap,
        // A formula whose letters are not on the page — an SVG of paths —
        // is highlighted as the drawing, which is.
        box: source?.kind === "math" ? source.box : null,
        prelude,
      });
    };

    const noteBefore = (element) => {
      if (!visible(element, cache) || skippedAncestor(element)) return;
      const before = readPseudo(element, "::before");
      const block = owningBlock(element);
      if (!generatedInSelection(block)) return;
      // A citation, or a pseudo that paints nothing and still separates
      // words, is a hole. The sentence tint stops at the hole.
      if (before.citation || before.gap) slices.push({ node: null, gap: true, start: 0, end: 0 });
      const label = `${markerLabel(element)}${before.text}`;
      if (label) pendingBefore.push({ text: label, block });
    };

    const noteAfter = (element) => {
      if (!visible(element, cache) || skippedAncestor(element)) return;
      const after = readPseudo(element, "::after");
      const block = owningBlock(element);
      if (!generatedInSelection(block)) return;
      if (after.citation || after.gap) slices.push({ node: null, gap: true, start: 0, end: 0 });
      if (!after.text) return;
      for (let i = slices.length - 1; i >= 0; i -= 1) {
        const slice = slices[i];
        if (slice.gap || slice.literal != null || !slice.node) continue;
        if (slice.node !== element && !flatContains(element, slice.node)) break;
        if (sliceKind(slice) !== "text") continue;
        slice.postlude = `${slice.postlude || ""}${after.text}`;
        return;
      }
      pendingBefore.push({ text: after.text, block: owningBlock(element) });
    };

    // The root itself is not a descendant. An image asked for by name — a
    // selection of just the equation — is still the formula.
    if (isElementNode(root) && tagOf(root) === "IMG") {
      const alt = altSliceFor(root) || brokenAltFor(root);
      if (alt) slices.push(alt);
    }

    // Parents before children, then the element again on the way out, so a
    // ::before lands in front of the element's words and a ::after behind them.
    // A same-origin iframe is entered as its own document, up to a couple of
    // levels, and left again so a frame that frames the page cannot recurse.
    const seenDocs = new Set();
    let frameDepth = 0;
    const stack = [];
    const seed = composedKids(root);
    for (let i = seed.length - 1; i >= 0; i -= 1) stack.push({ node: seed[i], phase: "enter" });
    while (stack.length) {
      const frame = stack.pop();
      const node = frame.node;
      if (frame.phase === "leave" || frame.phase === "leave-frame") {
        if (frame.phase === "leave-frame") frameDepth -= 1;
        if (isElementNode(node)) noteAfter(node);
        continue;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        if (acceptText(node)) pushText(node);
        else if (inlineRemainderSeparates(node)) {
          // The glyphs are clipped away. The inline box still has width, so
          // the words it sits between stay apart.
          slices.push({ node: null, gap: true, start: 0, end: 0 });
        } else if (blockRemainderBreaks(node)) {
          // The block still ends the line. The word inside it is not spoken.
          slices.push({ node: null, literal: "\u2028", start: 0, end: 1, gap: false });
        } else if (skippedInLine(node)) {
          // The glyphs stay out of the spoken string. The hole stays in the
          // slice list so a space that lived only inside the run still
          // separates the words on either side, and so a later range can
          // stop at the hole instead of painting across it.
          slices.push({
            node: null,
            gap: true,
            separates: separatesWords(node.data || ""),
            start: 0,
            end: 0,
          });
        }
        continue;
      }
      if (isElementNode(node) && tagOf(node) === "IMG") {
        const alt = altSliceFor(node) || brokenAltFor(node);
        if (alt) slices.push(alt);
      }
      if (isElementNode(node)) noteBefore(node);
      const body = isElementNode(node) ? frameBody(node, seenDocs, frameDepth, cache) : null;
      if (body) {
        seenDocs.add(body.ownerDocument);
        frameDepth += 1;
        stack.push({ node, phase: "leave-frame" });
      } else {
        stack.push({ node, phase: "leave" });
      }
      const nested = body ? composedKids(body) : composedKids(node);
      for (let i = nested.length - 1; i >= 0; i -= 1) stack.push({ node: nested[i], phase: "enter" });
    }
    for (const piece of pendingBefore) {
      if (generatedInSelection(piece.block)) slices.push(generatedSlice(piece));
    }
    return slices;
  }

  /**
   * The characters a slice contributes, and the node they sit at.
   * An image formula has no text node; its alt is the characters and the
   * image is where they sit.
   */
  function sliceText(slice) {
    if (slice.literal != null) return { data: slice.literal, start: 0, end: slice.literal.length, at: slice.box };
    return { data: slice.node.data, start: slice.start, end: slice.end, at: slice.node };
  }

  /** First character a slice would actually speak, ignoring its own spaces. */
  function firstSolidChar(slice) {
    const { data, start, end } = sliceText(slice);
    for (let offset = start; offset < end; offset += 1) {
      const char = data[offset];
      if (ns.util.isSilent(char) || ns.util.isWhitespace(char) || ns.util.isLineBreak(char)) continue;
      return char;
    }
    return "";
  }

  /**
   * What a slice contributes. A slice of only a soft hyphen contributes
   * nothing: it joins the letters on either side. A slice of only a space,
   * including the newline the source put between two elements, contributes
   * a space. U+2028 and U+2029 are the exception, because they are breaks
   * rather than spaces.
   */
  function sliceKind(slice) {
    const { data, start, end } = sliceText(slice);
    let space = false;
    let breakChar = false;
    for (let offset = start; offset < end; offset += 1) {
      const char = data[offset];
      if (ns.util.isSilent(char)) continue;
      if (ns.util.isLineBreak(char)) {
        breakChar = true;
        continue;
      }
      if (ns.util.isWhitespace(char)) {
        space = true;
        continue;
      }
      return "text";
    }
    if (breakChar) return "break";
    if (space) return "space";
    return "empty";
  }

  /**
   * The next rendered node, not descending into `node` itself.
   * Slots and open shadow roots are flattened, so a `<br>` drawn in a
   * shadow root still sits between the text nodes on either side of it.
   */
  function nodeAfter(node) {
    let current = node;
    while (current) {
      const parent = flatParent(current);
      if (!parent) return null;
      const kids = composedKids(parent);
      let index = kids.indexOf(current);
      // A slot is not in its parent's flattened list: the list holds the
      // nodes the slot shows. The next flattened node is the one after
      // those, which is where a break drawn beside the slot sits.
      if (index < 0 && isElementNode(current) && current.tagName === "SLOT") {
        const assigned = current.assignedNodes?.({ flatten: true }) || [];
        const last = assigned.length ? assigned[assigned.length - 1] : null;
        index = last ? kids.indexOf(last) : -1;
      }
      if (index >= 0 && index + 1 < kids.length) return kids[index + 1];
      current = parent;
    }
    return null;
  }

  /**
   * Whether a `<br>` that still takes a line sits between two text nodes.
   *
   * A line break is not an ancestor of either side, so the block walk never
   * sees it, and the two lines run together. One the page has faded or
   * hidden still takes that line, and it is still a break. One the layout
   * dropped is not: the words on either side are one line. One inside a ruby
   * annotation or an inert subtree is not a break either: it belongs to the
   * reading, or to the part the page is holding back, and the words on
   * either side of it stay one sentence.
   */
  function lineBreakBetween(fromNode, toNode, cache) {
    if (!fromNode || !toNode || fromNode === toNode || fromNode.nextSibling === toNode) return false;
    let current = nodeAfter(fromNode);
    for (let guard = 0; current && guard < 200; guard += 1) {
      if (current === toNode) return false;
      // A break inside a ruby annotation belongs to the reading, which is
      // not spoken, and descending would split the word. A break inside an
      // inert subtree belongs to the part the page is holding back.
      if (
        current.nodeType === Node.ELEMENT_NODE &&
        (RUBY_ANNOTATION.has(tagOf(current)) || current.hasAttribute("inert"))
      ) {
        current = nodeAfter(current);
        continue;
      }
      if (breakSplitsLine(current, cache)) return true;
      const first = isElementNode(current) ? composedFirst(current) : null;
      // Descend into a run the line still holds, so a break inside a fade
      // or a hidden slot is still the line it takes. A run that left the
      // line has nothing to descend into.
      if (first && !SKIP_TAGS.has(current.tagName) && stillInLine(current, cache)) {
        current = first;
        continue;
      }
      current = nodeAfter(current);
    }
    return false;
  }

  /** The next character that will be spoken after `index`, skipping markers. */
  function nextSpokenChar(slices, index) {
    for (let i = index + 1; i < slices.length; i += 1) {
      if (slices[i].gap) continue;
      const char = firstSolidChar(slices[i]);
      if (char) return char;
    }
    return "";
  }

  // How `white-space` treats the characters of one element. Reset with the
  // other per-extract caches: a page can restyle between reads.
  let whiteSpaceOf = new WeakMap();
  const COLLAPSED_SPACE = { breaks: false, spaces: false };

  /**
   * Whether `element` keeps source newlines as line breaks, and whether it
   * keeps each space.
   *
   * Ordinary HTML collapses both: a newline is a space, and a run of spaces
   * is one space. `pre`, `pre-wrap` and `break-spaces` keep every space and
   * every newline. `pre-line` keeps the newlines and still collapses spaces.
   * The used value is `white-space-collapse` where the engine has it, and
   * the `white-space` keyword otherwise.
   */
  function whiteSpaceMode(element) {
    const known = whiteSpaceOf.get(element);
    if (known) return known;
    const collapse = whiteSpaceCollapseOf(getComputedStyle(element));
    const mode = {
      breaks: collapseKeepsBreaks(collapse),
      spaces: collapse === "preserve" || collapse === "break-spaces",
    };
    whiteSpaceOf.set(element, mode);
    return mode;
  }

  /** The element whose `white-space` applies to `slice`, if it has one. */
  function sliceElement(slice) {
    const node = slice.node;
    if (!node) return null;
    if (node.nodeType === Node.ELEMENT_NODE) return node;
    return renderedParent(node);
  }

  /** `white-space` for `slice`. A slice with no element collapses, as HTML does. */
  function sliceSpaceMode(slice) {
    const element = sliceElement(slice);
    return element && isElementNode(element) ? whiteSpaceMode(element) : COLLAPSED_SPACE;
  }

  /** A newline the source wrote. U+2028 and U+2029 are asked separately. */
  function isSegmentBreak(char) {
    return char === "\n" || char === "\r";
  }

  /**
   * Breaks and preserved spaces in a slice that holds nothing else.
   * A collapsible space is neither: the caller turns the run into one space.
   */
  function sliceSpaceFacts(slice, mode) {
    const { data, start, end } = sliceText(slice);
    let breaks = false;
    let spaces = 0;
    for (let offset = start; offset < end; offset += 1) {
      const char = data[offset];
      if (ns.util.isSilent(char)) continue;
      if (ns.util.isLineBreak(char) || (mode.breaks && isSegmentBreak(char))) {
        breaks = true;
        continue;
      }
      if (mode.spaces && ns.util.isWhitespace(char) && !isSegmentBreak(char)) spaces += 1;
    }
    return { breaks, spaces };
  }

  /**
   * Flatten the page into one string plus a per-character map back to
   * (text node, offset), so any character range can become a DOM Range
   * later without re-walking the tree.
   *
   * Spaces collapse the way the element's `white-space` says. A preserved
   * newline is a sentence break. A preserved run of spaces stays a run.
   */
  function buildText(slices) {
    const chars = [];
    const charNodes = [];
    const charOffsets = [];
    let pendingSpace = false;
    let pendingBreak = false;
    let previousBlock = null;
    let previousNode = null;
    // A break that is still in the line is not the visibility answer. This
    // cache is its own so the two cannot be written over each other.
    const lineCache = new Map();

    const pushSynthetic = (char) => {
      chars.push(char);
      charNodes.push(-1);
      charOffsets.push(-1);
    };

    const emitBreak = () => {
      while (
        chars.length &&
        ns.util.isWhitespace(chars[chars.length - 1]) &&
        chars[chars.length - 1] !== "\n"
      ) {
        chars.pop();
        charNodes.pop();
        charOffsets.pop();
      }
      if (chars.length && chars[chars.length - 1] !== "\n") pushSynthetic("\n");
      pendingSpace = false;
      pendingBreak = false;
    };

    for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
      const slice = slices[sliceIndex];
      if (slice.gap) {
        // A citation mark, or text the page has marked inert, is not spoken.
        // Between two words it still has to leave them apart — `pond[1]lasts`
        // and `pond<span inert>held</span>lasts` are both "pond lasts" — and
        // against punctuation it has to leave no space, so `water[1],` stays
        // "water,". A run the line still holds — a strike, a fade, a hidden
        // slot, a screen-reader clip — is the same hole, except a run with
        // no space was already touching the words beside it and stays one token.
        const previous = chars.length ? chars[chars.length - 1] : "";
        const next = nextSpokenChar(slices, sliceIndex);
        const separates = slice.separates !== false;
        if (separates && previous && next && WORD_CHAR.test(previous) && WORD_CHAR.test(next)) pendingSpace = true;
        continue;
      }
      const source = sliceText(slice);
      const block = slice.block || blockAncestor(source.at);
      const kind = sliceKind(slice);
      // A blank slice is not a block of its own, and it is not a position to
      // measure the next break from. The following word still sees a `<br>`
      // that sat in front of the space.
      if (kind !== "text") {
        const mode = sliceSpaceMode(slice);
        const facts = sliceSpaceFacts(slice, mode);
        if (kind === "break" || facts.breaks) pendingBreak = true;
        else if (facts.spaces && chars.length) {
          for (let n = 0; n < facts.spaces; n += 1) {
            chars.push(" ");
            charNodes.push(sliceIndex);
            charOffsets.push(source.start);
          }
          pendingSpace = false;
        } else if (
          kind === "space" &&
          previousBlock &&
          block === previousBlock &&
          chars.length &&
          (mode.spaces || chars[chars.length - 1] !== "\n")
        ) {
          pendingSpace = true;
        }
        continue;
      }

      const blockBefore = previousBlock && block !== previousBlock;
      const breakBefore =
        pendingBreak ||
        (!blockBefore && previousNode && lineBreakBetween(previousNode, source.at, lineCache));
      // A break with nothing before it is the start of the text. Leaving it
      // pending would split the next line, which is how a zero-height
      // paragraph was landing between the two words after it.
      if (blockBefore || breakBefore) {
        if (chars.length) emitBreak();
        else pendingBreak = false;
      }
      previousBlock = block;
      previousNode = source.at;

      // Generated text has no node. Every one of its characters points at
      // the adjacent real character, which is what a highlight can select.
      const emitAttached = (text, offset) => {
        for (let i = 0; i < text.length; i += 1) {
          const char = text[i];
          if (ns.util.isSilent(char)) continue;
          if (ns.util.isLineBreak(char) || char === "\n" || char === "\r") {
            emitBreak();
            continue;
          }
          if (ns.util.isWhitespace(char)) {
            pendingSpace = chars.length > 0;
            continue;
          }
          if (pendingSpace) {
            chars.push(" ");
            charNodes.push(sliceIndex);
            charOffsets.push(offset);
            pendingSpace = false;
          }
          chars.push(char);
          charNodes.push(sliceIndex);
          charOffsets.push(offset);
        }
      };

      const data = source.data;
      const mode = sliceSpaceMode(slice);
      if (slice.prelude) emitAttached(slice.prelude, source.start);
      for (let offset = source.start; offset < source.end; offset += 1) {
        const char = data[offset];
        if (ns.util.isSilent(char)) continue;
        // A preserved newline is the line the page painted. Anywhere else a
        // newline is a space, which is what HTML does with one.
        if (ns.util.isLineBreak(char) || (mode.breaks && isSegmentBreak(char))) {
          emitBreak();
          continue;
        }
        if (ns.util.isWhitespace(char)) {
          if (mode.spaces && !isSegmentBreak(char) && chars.length) {
            chars.push(" ");
            charNodes.push(sliceIndex);
            charOffsets.push(offset);
            pendingSpace = false;
            continue;
          }
          // A collapsible space after a forced break is the start of the
          // next line. HTML drops it, so it must not come back as a space
          // in front of the first word.
          if (!mode.spaces && chars.length && chars[chars.length - 1] === "\n") continue;
          pendingSpace = chars.length > 0;
          continue;
        }
        if (pendingSpace) {
          chars.push(" ");
          charNodes.push(sliceIndex);
          charOffsets.push(offset);
          pendingSpace = false;
        }
        chars.push(char);
        charNodes.push(sliceIndex);
        charOffsets.push(offset);
      }
      if (slice.postlude) emitAttached(slice.postlude, Math.max(source.start, source.end - 1));
    }

    while (chars.length && ns.util.isWhitespace(chars[chars.length - 1])) {
      chars.pop();
      charNodes.pop();
      charOffsets.pop();
    }

    return {
      text: chars.join(""),
      charNodes: Int32Array.from(charNodes),
      charOffsets: Int32Array.from(charOffsets),
    };
  }

  /**
   * Whether `style` paints over whatever is behind the box.
   *
   * A full-viewport layer with no background is a click shield: the story
   * shows through it, and it is not the page. A layer with a solid
   * background, or a gradient or image, is what the window is showing.
   */
  function opaqueBackdrop(style) {
    const opacity = Number.parseFloat(style.opacity);
    if (Number.isFinite(opacity) && opacity < 0.92) return false;
    if (style.backgroundImage && style.backgroundImage !== "none") return true;
    const alpha = colorAlpha(style.backgroundColor);
    return alpha !== null && alpha >= 0.92;
  }

  /** Whether `element`'s border box covers the viewport, edges included. */
  function coversViewport(element) {
    const rect = element.getBoundingClientRect();
    const slop = 4;
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.left <= slop &&
      rect.top <= slop &&
      rect.right >= window.innerWidth - slop &&
      rect.bottom >= window.innerHeight - slop
    );
  }

  /**
   * The deepest ancestor of `node` that is an opaque viewport-sized box.
   *
   * `document.body` is skipped. It covers the window on every page and its
   * background is the page color, not a layer laid over the story.
   */
  function deepestOpaqueCover(node) {
    for (
      let current = node;
      current && current !== document.body && current !== document.documentElement;
      current = current.parentElement
    ) {
      if (!coversViewport(current)) continue;
      const style = getComputedStyle(current);
      if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none") continue;
      if (!opaqueBackdrop(style)) continue;
      return current;
    }
    return null;
  }

  /**
   * The opaque box the window is actually showing, or null.
   *
   * A fixed layer with a solid background that fills the viewport is the
   * page: elementFromPoint lands on it, and the story underneath is not on
   * screen. Sampled on a grid so a sticky header, which only covers the top,
   * is not mistaken for one. The points have to agree. A layout shell that
   * merely wraps the article covers the window too, and the caller tells
   * those apart by whether the article sits inside the box.
   */
  function opaqueViewportCover() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width < 80 || height < 80) return null;
    const xs = [0.2, 0.5, 0.8].map((part) => width * part);
    const ys = [0.25, 0.5, 0.75].map((part) => height * part);
    const hits = new Map();
    let samples = 0;
    for (const y of ys) {
      for (const x of xs) {
        samples += 1;
        const node = document.elementFromPoint(x, y);
        const cover = node ? deepestOpaqueCover(node) : null;
        if (!cover) continue;
        hits.set(cover, (hits.get(cover) || 0) + 1);
      }
    }
    let best = null;
    let bestCount = 0;
    for (const [element, count] of hits) {
      if (count > bestCount) {
        best = element;
        bestCount = count;
      }
    }
    if (!best || bestCount < samples * 0.7) return null;
    return best;
  }

  // The last selection a read was asked to speak. A selection read drops the
  // browser's highlight so the spoken word can show through, and a field's
  // own caret never lives on `window.getSelection`'s range. Both are kept
  // here, so the next Read selection still has the words the listener picked.
  let rememberedRange = null;
  let rememberedField = null;

  // Types whose `selectionStart` addresses the text. The others throw.
  const TEXT_CONTROL_TYPES = new Set(["", "text", "search", "url", "tel", "password", "email"]);

  function isTextControl(element) {
    if (!isElementNode(element)) return false;
    if (element.tagName === "TEXTAREA") return true;
    if (element.tagName !== "INPUT") return false;
    return TEXT_CONTROL_TYPES.has((element.getAttribute("type") || "").toLowerCase());
  }

  /** The text a control currently has selected, or null when the caret is only a caret. */
  function controlSelection(element) {
    if (!isTextControl(element)) return null;
    let start = 0;
    let end = 0;
    try {
      start = element.selectionStart;
      end = element.selectionEnd;
    } catch {
      // `number` and a few other types have no text selection to read.
      return null;
    }
    if (start == null || end == null || end <= start) return null;
    const text = String(element.value ?? "").slice(start, end);
    if (!text.trim()) return null;
    return { element, start, end, text };
  }

  /**
   * A document selection with real text.
   *
   * A focused field reports a collapsed range on the body and still puts the
   * field's text on `Selection.toString`. That collapsed range is not the
   * selection — the field's own offsets are, and they are read separately.
   */
  /** A non-collapsed selection in `view`, or null. A focused field is not one. */
  function selectionFromView(view) {
    let selection = null;
    try {
      selection = view?.getSelection?.();
    } catch {
      return null;
    }
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    try {
      return range.toString().trim() ? range : null;
    } catch {
      return null;
    }
  }

  /**
   * The selection in `view`, or in a same-origin frame it shows.
   *
   * Selecting inside a frame leaves the top document's selection empty. The
   * range lives on the frame's document, up to the same depth a page read
   * will enter. A cross-origin frame has no document and is skipped.
   */
  function selectionInDocument(view, depth) {
    const own = selectionFromView(view);
    if (own) return own;
    if (!view || depth >= MAX_FRAME_DEPTH) return null;
    let frames = [];
    try {
      frames = view.document?.querySelectorAll?.("iframe, frame") ?? [];
    } catch {
      return null;
    }
    for (const frame of frames) {
      let child = null;
      try {
        child = frame.contentDocument?.defaultView;
      } catch {
        child = null;
      }
      if (!child || child === view) continue;
      const found = selectionInDocument(child, depth + 1);
      if (found) return found;
    }
    return null;
  }

  function domSelectionRange() {
    return selectionInDocument(window, 0);
  }

  /** Whether a document — or a same-origin frame — has text selected. */
  function hasDomSelection() {
    return Boolean(domSelectionRange());
  }

  function rangeAlive(range) {
    if (!range) return false;
    try {
      const start = range.startContainer;
      const end = range.endContainer;
      if (!start?.isConnected || !end?.isConnected) return false;
      return Boolean(range.toString().trim());
    } catch {
      return false;
    }
  }

  /** Saved field offsets, re-read from the value so an edit in between is heard. */
  function rememberedFieldSelection() {
    const kept = rememberedField;
    if (!kept?.element?.isConnected) return null;
    const live = controlSelection(kept.element);
    if (live) return live;
    try {
      const value = String(kept.element.value ?? "");
      if (kept.start < 0 || kept.end > value.length || kept.start >= kept.end) return null;
      const text = value.slice(kept.start, kept.end);
      if (!text.trim()) return null;
      return { element: kept.element, start: kept.start, end: kept.end, text };
    } catch {
      return null;
    }
  }

  /**
   * The one control on the page that still has a range selected.
   *
   * Opening the popup moves focus off the field, and the offsets stay. Two
   * such controls is not a choice this can make, so it makes none.
   */
  function loneFieldSelection() {
    const nodes = document.querySelectorAll("textarea, input");
    let found = null;
    const limit = Math.min(nodes.length, 200);
    for (let i = 0; i < limit; i += 1) {
      const field = controlSelection(nodes[i]);
      if (!field) continue;
      if (found) return null;
      found = field;
    }
    return found;
  }

  function rememberRange(range) {
    try {
      rememberedRange = range.cloneRange();
    } catch {
      rememberedRange = null;
    }
    rememberedField = null;
  }

  function rememberField(field) {
    rememberedField = { element: field.element, start: field.start, end: field.end };
    rememberedRange = null;
  }

  /**
   * What Read selection should speak.
   *
   * A selection the listener can still see wins, including the text selected
   * inside a focused field. After that highlight is cleared, the range kept
   * from the read that cleared it is the selection. A field the popup blurred
   * is used only when nothing was kept, so a leftover range in some other
   * control cannot steal a paragraph the listener just asked to hear again.
   */
  function selectionTarget() {
    const live = domSelectionRange();
    if (live) {
      rememberRange(live);
      return { kind: "range", range: live };
    }
    const focused = controlSelection(document.activeElement);
    if (focused) {
      rememberField(focused);
      return { kind: "field", field: focused };
    }
    if (!rangeAlive(rememberedRange)) {
      const lone = loneFieldSelection();
      if (lone) {
        rememberField(lone);
        return { kind: "field", field: lone };
      }
    }
    const keptField = rememberedFieldSelection();
    if (keptField) return { kind: "field", field: keptField };
    if (rangeAlive(rememberedRange)) return { kind: "range", range: rememberedRange };
    return null;
  }

  /**
   * A field's value is not a text node the walk can see — the control is
   * skipped on a page read, and its selection is a pair of offsets. The
   * slice is the selected text, and the control is where a highlight sits.
   */
  function documentFromField(field) {
    const slice = {
      node: null,
      literal: field.text,
      box: field.element,
      start: 0,
      end: field.text.length,
      gap: false,
    };
    const built = buildText([slice]);
    if (!built.text.trim()) return null;
    return { ...built, slices: [slice], root: field.element, scope: "selection", mapped: true };
  }

  function buildFrom(root, range, chromeTags, cache, options) {
    const slices = collectTextNodes(root, range, chromeTags, cache, options);
    if (!slices.length) return null;
    const built = buildText(slices);
    if (!built.text.trim()) return null;
    return { ...built, slices };
  }

  /**
   * @param {"page"|"selection"} scope
   * @param {{readCodeBlocks?: boolean, skipCitations?: boolean, root?: Element}} options
   *   `root` names the container to read, for a caller that already knows
   *   where the text is — the Google Docs editor, say. Nothing is guessed and
   *   nothing falls back to the body: a named container that holds no text is
   *   an answer, and its caller has somewhere else to look.
   * @returns {{text, charNodes, charOffsets, slices, root, scope, mapped}|null}
   */
  function extract(scope, { readCodeBlocks = false, root: given = null } = {}) {
    paintBoxOverride = null;
    clipCache = new WeakMap();
    parkedCache = new WeakMap();
    shadowCache = new WeakMap();
    blockOf = new WeakMap();
    indentOf = new WeakMap();
    blockBreakOf = new WeakMap();
    paintOrderCache = new WeakMap();
    whiteSpaceOf = new WeakMap();
    counterFull = new WeakMap();
    pseudoFull = new WeakMap();
    countedDocs = new WeakSet();
    objectFallbackOf = new WeakMap();
    quoteDepth = 0;
    const options = { readCodeBlocks };
    const picked = scope === "selection" ? selectionTarget() : null;
    if (scope === "selection" && !picked) return null;
    if (picked?.kind === "field") return documentFromField(picked.field);
    const range = picked?.kind === "range" ? picked.range : null;

    if (given && !range) {
      const built = buildFrom(given, null, CONTENT_CHROME_TAGS, new Map(), options);
      return built ? { ...built, root: given, scope: "page", mapped: true } : null;
    }

    if (range) {
      let root = range.commonAncestorContainer;
      if (root.nodeType !== Node.ELEMENT_NODE) root = root.parentElement;
      // A selection of nothing but a snippet, a citation marker, a ruby
      // annotation, text the page has marked inert, or words it has struck
      // through is still text the user picked out and asked to hear, and
      // silence is not an answer to that — an empty selection is read as the
      // whole page. So a selection the filters would empty is read with
      // those set aside.
      const built =
        root &&
        (buildFrom(root, range, null, new Map(), options) ??
          buildFrom(root, range, null, new Map(), {
            readCodeBlocks: true,
            skipCitations: false,
            skipRuby: false,
            skipInert: false,
            skipStruck: false,
          }));
      return built ? { ...built, root, scope: "selection", mapped: true } : null;
    }

    const body = document.body;
    if (!body) return null;

    const cache = new Map();
    const main = findMainContent(cache);
    let root = main && main !== body ? main : null;
    // A cover that does not contain the chosen story is what the window
    // shows. The body fallback must not then uncover the story: a short
    // cover is still the page, and silence is closer to the truth than
    // reading what the layer is hiding.
    const cover = opaqueViewportCover();
    const showingCover = Boolean(cover && !flatContains(cover, root || body));
    if (showingCover) root = cover;
    let built = root ? buildFrom(root, null, CONTENT_CHROME_TAGS, cache, options) : null;

    if (showingCover) {
      return built ? { ...built, root, scope: "page", mapped: true } : null;
    }

    // Picking the article body is a guess, and a guess that comes back nearly
    // empty is worth abandoning. Every visible word in the body minus the page
    // furniture reads worse than a clean article, and far better than silence.
    if (!built || built.text.trim().length < MIN_PAGE_CHARS) {
      const fallback = buildFrom(body, null, PAGE_CHROME_TAGS, cache, options);
      if (fallback && fallback.text.trim().length > (built?.text.trim().length ?? 0)) {
        built = fallback;
        root = body;
      }
    }

    // A landmark that holds nothing but an open dialog reads as empty: the
    // dialog is furniture once the landmark is the root. When that guess and
    // the body fallback are both nearly empty, the dialog is the page.
    if (!built || built.text.trim().length < MIN_PAGE_CHARS) {
      const dialog = pageHoldingDialog(cache);
      if (dialog && dialog !== root) {
        const fromDialog = buildFrom(dialog, null, CONTENT_CHROME_TAGS, cache, options);
        if (fromDialog && fromDialog.text.trim().length > (built?.text.trim().length ?? 0)) {
          built = fromDialog;
          root = dialog;
        }
      }
    }

    // The element the text came out of, which is the region a click can land
    // in. It is what the reader marks while a read is running, so the pointer
    // can say the words under it are clickable.
    //
    // `mapped` says every character has a text node behind it, which is true
    // of anything that came out of this walk and false of text fetched from
    // elsewhere — see `docs.js`.
    return built ? { ...built, root: root ?? body, scope: "page", mapped: true } : null;
  }

  /**
   * The per-character map read backwards: which characters of `doc.text` came
   * out of each slice. Built on first use, since only click-to-jump needs it.
   *
   * `charNodes` cannot simply be searched, because the synthetic paragraph
   * breaks carry -1 and the trailing-whitespace trim can shorten a slice's
   * run after the fact. One pass over the finished arrays settles both.
   */
  function reverseIndex(doc) {
    if (doc.reverse) return doc.reverse;
    const spans = new Map();
    for (let i = 0; i < doc.charNodes.length; i += 1) {
      const slice = doc.charNodes[i];
      if (slice < 0) continue;
      const span = spans.get(slice);
      if (span) span[1] = i;
      else spans.set(slice, [i, i]);
    }
    // The walk visits each text node once, so a node belongs to one slice.
    // An image formula has no text node; the first character it contributed
    // is what a click on the drawing lands on.
    const byNode = new Map();
    const byBox = new Map();
    for (let i = 0; i < doc.slices.length; i += 1) {
      const node = doc.slices[i].node;
      if (node && !byNode.has(node)) byNode.set(node, i);
    }
    for (let i = 0; i < doc.charNodes.length; i += 1) {
      const sliceIndex = doc.charNodes[i];
      if (sliceIndex < 0) continue;
      const box = doc.slices[sliceIndex].box;
      // The space in front of a formula is charged to its first slice. A click
      // on the drawing belongs on the formula, not on that space.
      if (box && !byBox.has(box) && !ns.util.isWhitespace(doc.text[i])) byBox.set(box, i);
    }
    doc.reverse = { spans, byNode, byBox };
    return doc.reverse;
  }

  /**
   * Index into `doc.text` for a (text node, offset) pair, or -1 when that
   * node is not part of what is being read.
   */
  function charIndexAt(doc, node, offset) {
    if (!doc?.slices?.length || !node) return -1;
    const { spans, byNode } = reverseIndex(doc);
    const sliceIndex = byNode.get(node);
    const span = sliceIndex === undefined ? null : spans.get(sliceIndex);
    if (!span) return -1;

    const slice = doc.slices[sliceIndex];
    // A click lands on the live string. An insertion or deletion in front of
    // a word moves that word, and the offset the click reports is the new
    // one. Map it back onto the string the page was read from when the head
    // or the tail is still intact. A click inside the edited stretch is not
    // a click on a word being spoken.
    let wanted = offset;
    if (slice.taken != null && slice.node?.nodeType === Node.TEXT_NODE && slice.node.data !== slice.taken) {
      const original = takenOffset(slice.taken, slice.node.data, offset);
      if (original < 0) return -1;
      wanted = original;
    }
    wanted = Math.min(Math.max(wanted, slice.start), slice.end - 1);
    if (!offsetHolds(slice, wanted) && slice.node?.data === slice.taken) return -1;
    if (slice.taken != null && slice.node?.nodeType === Node.TEXT_NODE && slice.node.data !== slice.taken) {
      if (wanted < 0 || wanted >= slice.taken.length || slice.node.data[offset] !== slice.taken[wanted]) return -1;
    }

    // Offsets rise across a slice's characters, with the separating space
    // sharing the offset of the character it precedes — so the last entry at
    // or before `wanted` is the character itself rather than that space.
    let low = span[0];
    let high = span[1];
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (doc.charOffsets[mid] <= wanted) {
        found = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    // Before the first character this slice kept — leading whitespace, say —
    // the nearest thing the reader can speak is that first character.
    return found >= 0 ? found : span[0];
  }

  /**
   * The document under a point in this page's viewport, and that point in
   * the document's own viewport.
   *
   * Hit-testing this page stops at a frame. The words inside a same-origin
   * frame live in that frame's document, so a click there is asked of the
   * frame. A cross-origin frame has no document and stays the element it is.
   */
  function viewAtPoint(x, y) {
    let view = window;
    let px = x;
    let py = y;
    for (let depth = 0; depth < MAX_FRAME_DEPTH; depth += 1) {
      let element = null;
      try {
        element = view.document.elementFromPoint(px, py);
      } catch {
        break;
      }
      const tag = element?.tagName;
      if (tag !== "IFRAME" && tag !== "FRAME") break;
      let child = null;
      try {
        child = element.contentDocument?.defaultView;
      } catch {
        child = null;
      }
      if (!child?.document) break;
      const host = element.getBoundingClientRect();
      let insetX = 0;
      let insetY = 0;
      try {
        const style = view.getComputedStyle(element);
        insetX = Number.parseFloat(style.borderLeftWidth) || 0;
        insetY = Number.parseFloat(style.borderTopWidth) || 0;
      } catch {
        insetX = 0;
      }
      px = px - host.left - insetX;
      py = py - host.top - insetY;
      view = child;
    }
    return { view, x: px, y: py };
  }

  /** The text node and offset under a viewport point, across both APIs. */
  function caretAt(view, x, y) {
    const doc = view?.document || document;
    if (typeof doc.caretPositionFromPoint === "function") {
      const position = doc.caretPositionFromPoint(x, y);
      if (position?.offsetNode) return { node: position.offsetNode, offset: position.offset };
    }
    // WebKit, and Chrome before 128, only have the older spelling.
    if (typeof doc.caretRangeFromPoint === "function") {
      const range = doc.caretRangeFromPoint(x, y);
      if (range) return { node: range.startContainer, offset: range.startOffset };
    }
    return null;
  }

  /**
   * The offset of the character of `node` drawn under (x, y) — the one after
   * the caret or the one before it — or -1 when the point is on neither.
   *
   * The caret APIs answer a different question: they snap to the nearest
   * caret position wherever the point is, so the blank end of a short line,
   * the gap between two paragraphs and the padding around them all come back
   * as text. Taken on their own they make all of that blank space clickable,
   * and the cursor promise it. A point counts as on a character when it is
   * inside the box the character is drawn in, stretched to the full height of
   * its line so the leading between two lines of a paragraph is not a hole.
   */
  function characterAt(node, offset, x, y) {
    const length = node.data.length;
    const owner = node.ownerDocument;
    const range = owner.createRange();
    const view = owner.defaultView || window;
    const lineHeight = parseFloat(view.getComputedStyle(node.parentElement ?? owner.body).lineHeight);
    for (const start of [offset, offset - 1]) {
      if (start < 0 || start >= length) continue;
      range.setStart(node, start);
      range.setEnd(node, start + 1);
      for (const rect of range.getClientRects()) {
        const leading = Number.isFinite(lineHeight) ? Math.max(0, (lineHeight - rect.height) / 2) : 0;
        if (
          x >= rect.left - HIT_SLOP_PX &&
          x <= rect.right + HIT_SLOP_PX &&
          y >= rect.top - leading - HIT_SLOP_PX &&
          y <= rect.bottom + leading + HIT_SLOP_PX
        ) {
          return start;
        }
      }
    }
    return -1;
  }

  /** Sub-pixel rounding at a glyph's edge should not make it a hole. */
  const HIT_SLOP_PX = 1;

  /**
   * Index into `doc.text` of the character under a viewport point, or -1 if
   * the point is not on a character being read — off the text altogether, or
   * on blank space inside the element it came from.
   */
  function charIndexFromPoint(doc, x, y) {
    const located = viewAtPoint(x, y);
    const caret = caretAt(located.view, located.x, located.y);
    if (caret?.node?.nodeType === Node.TEXT_NODE) {
      const at = characterAt(caret.node, caret.offset, located.x, located.y);
      if (at >= 0) {
        const index = charIndexAt(doc, caret.node, at);
        if (index >= 0) return index;
      }
    }
    // A formula drawn as an image or as paths has no character box to hit.
    // The drawing itself is the word.
    const element = located.view.document.elementFromPoint(located.x, located.y);
    if (!element || !doc?.slices?.length) return -1;
    const { byBox } = reverseIndex(doc);
    for (let current = element; current; current = flatParent(current)) {
      const index = byBox.get(current);
      if (index !== undefined) return index;
    }
    // The caret APIs sometimes stop at a shadow host. The element under the
    // point is already inside the open shadow, so the character is found by
    // the boxes of the text rendered there.
    let hit = -1;
    walkComposed(element, (node) => {
      if (hit >= 0 || node.nodeType !== Node.TEXT_NODE) return;
      const at = offsetAtPoint(node, located.x, located.y);
      if (at < 0) return;
      const index = charIndexAt(doc, node, at);
      if (index >= 0) hit = index;
    });
    return hit;
  }

  /** The offset of the character of `node` whose glyph contains (x, y), or -1. */
  function offsetAtPoint(node, x, y) {
    const length = node.data?.length ?? 0;
    if (!length) return -1;
    const range = node.ownerDocument.createRange();
    const lineHeight = parseFloat(getComputedStyle(node.parentElement ?? document.body).lineHeight);
    const leadingFor = (rect) => (Number.isFinite(lineHeight) ? Math.max(0, (lineHeight - rect.height) / 2) : 0);
    range.selectNodeContents(node);
    let covers = false;
    for (const rect of range.getClientRects()) {
      if (pointInGlyph(rect, x, y, leadingFor(rect))) {
        covers = true;
        break;
      }
    }
    if (!covers) return -1;
    for (let start = 0; start < length; start += 1) {
      range.setStart(node, start);
      range.setEnd(node, start + 1);
      for (const rect of range.getClientRects()) {
        if (pointInGlyph(rect, x, y, leadingFor(rect))) return start;
      }
    }
    return -1;
  }

  function pointInGlyph(rect, x, y, leading) {
    return (
      x >= rect.left - HIT_SLOP_PX &&
      x <= rect.right + HIT_SLOP_PX &&
      y >= rect.top - leading - HIT_SLOP_PX &&
      y <= rect.bottom + leading + HIT_SLOP_PX
    );
  }

  /**
   * DOM Range covering global character indices [start, end), or null when
   * those characters are in no node of the page — text fetched from somewhere
   * else, which is how a canvas-drawn Google Doc is read.
   */
  function anchorOf(slice) {
    return slice?.box || slice?.node || null;
  }

  /**
   * Whether offset `offset` of `slice` still holds the character it held
   * when the page was read.
   *
   * A missing snapshot — an image alt, a generated label — has nothing to
   * compare, and stays. A text node that was rewritten, or shortened past
   * the offset, does not.
   */
  function offsetHolds(slice, offset) {
    if (!slice || slice.taken == null) return true;
    const node = slice.node;
    if (!node || node.nodeType !== Node.TEXT_NODE) return true;
    const live = node.data;
    if (offset < 0 || offset >= live.length || offset >= slice.taken.length) return false;
    return live[offset] === slice.taken[offset];
  }

  /**
   * The one edit that turns `taken` into `live`, as an unchanged head, an
   * unchanged tail, and how far the tail moved.
   *
   * Two edits in the same node look like one change covering everything
   * between them. A word in that stretch is not mapped: guessing which copy
   * it became would highlight the wrong glyphs.
   */
  function editShift(taken, live) {
    const limit = Math.min(taken.length, live.length);
    let prefix = 0;
    while (prefix < limit && taken[prefix] === live[prefix]) prefix += 1;
    let suffix = 0;
    while (
      suffix < limit - prefix &&
      taken[taken.length - 1 - suffix] === live[live.length - 1 - suffix]
    ) {
      suffix += 1;
    }
    return { prefix, suffix, delta: live.length - taken.length };
  }

  /** Where a character of `taken` sits in `live`, or -1 when the edit covers it. */
  function liveOffset(taken, live, offset) {
    const { prefix, suffix, delta } = editShift(taken, live);
    if (offset < prefix) return offset;
    if (suffix > 0 && offset >= taken.length - suffix) return offset + delta;
    return -1;
  }

  /** Where a character of `live` sat in `taken`, or -1 when it is part of the edit. */
  function takenOffset(taken, live, offset) {
    if (offset < 0 || offset >= live.length) return -1;
    const { prefix, suffix, delta } = editShift(taken, live);
    if (offset < prefix) return offset;
    if (suffix > 0 && offset >= live.length - suffix) return offset - delta;
    return -1;
  }

  /**
   * A range for the same glyphs after one insertion or deletion moved them.
   *
   * The span has to sit in one text node, and every character of it has to
   * fall in the unchanged head or the unchanged tail. The live slice is
   * checked against the original before the range is returned.
   */
  function relocatedRange(startSlice, endSlice, startOffset, endOffset) {
    if (!startSlice || startSlice !== endSlice) return null;
    if (startSlice.box || startSlice.taken == null) return null;
    const node = startSlice.node;
    if (!node || node.nodeType !== Node.TEXT_NODE) return null;
    if (endOffset <= startOffset) return null;
    const taken = startSlice.taken;
    const live = node.data;
    const mappedStart = liveOffset(taken, live, startOffset);
    const mappedLast = liveOffset(taken, live, endOffset - 1);
    if (mappedStart < 0 || mappedLast < 0) return null;
    const mappedEnd = mappedLast + 1;
    if (mappedEnd > live.length) return null;
    if (taken.slice(startOffset, endOffset) !== live.slice(mappedStart, mappedEnd)) return null;
    const range = node.ownerDocument.createRange();
    try {
      range.setStart(node, mappedStart);
      range.setEnd(node, mappedEnd);
    } catch {
      return null;
    }
    return range;
  }

  /**
   * Whether the glyphs extracted for [start, end) are still in the nodes
   * the offsets name.
   *
   * The highlight is a live range: it keeps the offset and shows whatever
   * the node says now. A page that assigns a new sentence to the same text
   * node would otherwise light slices of that sentence at the old word
   * boundaries, while the audio goes on speaking the original.
   */
  function textHolds(doc, start, end) {
    if (!doc?.charNodes || !doc.slices) return true;
    const last = Math.min(end, doc.charNodes.length);
    for (let i = Math.max(0, start); i < last; i += 1) {
      const sliceIndex = doc.charNodes[i];
      if (sliceIndex < 0) continue;
      if (!offsetHolds(doc.slices[sliceIndex], doc.charOffsets[i])) return false;
    }
    return true;
  }

  /** One range for [start, end), or null when those characters share no node. */
  function buildRange(doc, start, end) {
    const held = textHolds(doc, start, end);
    const { charNodes, charOffsets, slices } = doc;
    let from = start;
    while (from < end && charNodes[from] < 0) from += 1;
    let to = end - 1;
    while (to >= from && charNodes[to] < 0) to -= 1;
    if (from > to) return null;

    const startSlice = slices[charNodes[from]];
    const endSlice = slices[charNodes[to]];
    if (!held) {
      return relocatedRange(startSlice, endSlice, charOffsets[from], charOffsets[to] + 1);
    }
    const owner = (startSlice.box || startSlice.node)?.ownerDocument || document;
    const endOwner = (endSlice.box || endSlice.node)?.ownerDocument || document;
    if (owner !== endOwner) return null;
    const range = owner.createRange();
    try {
      // A formula with no letters of its own is one drawing, so the whole
      // of it highlights together. Letters on the page highlight as letters.
      if (startSlice.box && endSlice.box && startSlice.box === endSlice.box) {
        range.selectNode(startSlice.box);
        return range;
      }
      if (startSlice.box) range.setStartBefore(startSlice.box);
      else range.setStart(startSlice.node, charOffsets[from]);
      if (endSlice.box) range.setEndAfter(endSlice.box);
      else range.setEnd(endSlice.node, charOffsets[to] + 1);
    } catch {
      // A single Range cannot cross a shadow boundary. Callers that can
      // paint several ranges use `rangesFor`.
      return null;
    }
    return range;
  }

  /** Whether a skipped run sits between two spoken slices. */
  function gapBetween(slices, earlier, later) {
    if (earlier < 0 || later < 0 || earlier === later) return false;
    const from = Math.min(earlier, later) + 1;
    const to = Math.max(earlier, later);
    for (let index = from; index < to; index += 1) {
      if (slices[index]?.gap) return true;
    }
    return false;
  }

  /**
   * DOM ranges covering global character indices [start, end).
   *
   * One range when the characters share a tree and nothing skipped sits
   * between them, which is every light-DOM article and a shadow article
   * whose text lives in one root. A sentence that steps through a slot
   * into another tree is several ranges, because a Range cannot cross
   * that boundary. A skipped run that is still in the line — a strike, a
   * fade, a hidden slot, a screen-reader clip — or a citation or an inert
   * span between two spoken slices is several ranges too, so the tint is
   * only the words that were spoken.
   */
  function rangesFor(doc, start, end) {
    if (!doc?.slices?.length) return [];
    const { charNodes, slices } = doc;
    const ranges = [];
    let runFrom = -1;
    let runRoot = null;
    let runSlice = -1;
    const flush = (until) => {
      if (runFrom < 0) return;
      const range = buildRange(doc, runFrom, until);
      if (range) ranges.push(range);
      runFrom = -1;
      runRoot = null;
      runSlice = -1;
    };
    for (let i = start; i < end; i += 1) {
      const sliceIndex = charNodes[i];
      if (sliceIndex < 0) continue;
      const root = anchorOf(slices[sliceIndex])?.getRootNode?.() ?? null;
      if (runFrom < 0) {
        runFrom = i;
        runRoot = root;
        runSlice = sliceIndex;
        continue;
      }
      if (root !== runRoot || gapBetween(slices, runSlice, sliceIndex)) {
        flush(i);
        runFrom = i;
        runRoot = root;
      }
      runSlice = sliceIndex;
    }
    flush(end);
    return ranges;
  }

  function rangeFor(doc, start, end) {
    return rangesFor(doc, start, end)[0] ?? null;
  }

  /**
   * A control the listener is typing into, including kinds whose text cannot
   * be read — a number field, a date field. The shortcut leaves those alone
   * unless they hold a selection this can speak.
   */
  function isTypingField(element) {
    if (!isElementNode(element)) return false;
    if (element.tagName === "TEXTAREA") return true;
    if (element.tagName === "INPUT") {
      const type = (element.getAttribute("type") || "text").toLowerCase();
      const notText = new Set([
        "button",
        "submit",
        "reset",
        "checkbox",
        "radio",
        "file",
        "image",
        "hidden",
        "range",
        "color",
      ]);
      return !notText.has(type);
    }
    if (element.isContentEditable) return true;
    return element.getAttribute?.("role") === "textbox";
  }

  /** The element with focus, following it into a same-origin frame. */
  function focusedElement(view, depth = 0) {
    if (!view || depth > MAX_FRAME_DEPTH) return null;
    let element = null;
    try {
      element = view.document?.activeElement ?? null;
    } catch {
      return null;
    }
    if (!element || depth >= MAX_FRAME_DEPTH) return element;
    if (element.tagName !== "IFRAME" && element.tagName !== "FRAME") return element;
    let child = null;
    try {
      child = element.contentDocument?.defaultView;
    } catch {
      child = null;
    }
    if (!child || child === view) return element;
    return focusedElement(child, depth + 1) || element;
  }

  function elementPath(node) {
    const parts = [];
    let current = node?.nodeType === 1 ? node : node?.parentElement;
    for (let guard = 0; current && current.nodeType === 1 && guard < 16; guard += 1) {
      const parent = current.parentElement;
      let index = 0;
      if (parent) {
        const children = parent.children;
        for (let i = 0; i < children.length; i += 1) {
          if (children[i] === current) {
            index = i;
            break;
          }
        }
      }
      parts.push(`${current.tagName}:${index}`);
      current = parent;
    }
    return parts.join("/");
  }

  function nodeLocator(node) {
    const parent = node?.parentNode;
    if (!parent) return elementPath(node);
    let index = 0;
    const children = parent.childNodes;
    for (let i = 0; i < children.length; i += 1) {
      if (children[i] === node) {
        index = i;
        break;
      }
    }
    return `${elementPath(parent.nodeType === 1 ? parent : parent.parentElement)}#${index}`;
  }

  function rangeKey(range) {
    let text = "";
    try {
      text = range.toString();
    } catch {
      text = "";
    }
    return `range|${nodeLocator(range.startContainer)}|${range.startOffset}|${nodeLocator(range.endContainer)}|${range.endOffset}|${text}`;
  }

  function fieldKey(field) {
    return `field|${elementPath(field.element)}|${field.start}|${field.end}|${field.text}`;
  }

  function containsNode(element, node) {
    if (!element || !node) return false;
    const host = node.nodeType === 1 ? node : node.parentElement;
    return Boolean(host && (element === host || element.contains(host)));
  }

  /**
   * The selection inside the field that has focus, or null when the caret is
   * only a caret. A selection somewhere else on the page does not count: the
   * key belongs to the field until the field itself has text picked out.
   */
  function focusedSelectionKey() {
    const element = focusedElement(window);
    if (!element || !isTypingField(element)) return null;
    if (isTextControl(element)) {
      const field = controlSelection(element);
      return field ? fieldKey(field) : null;
    }
    const view = element.ownerDocument?.defaultView;
    const range = selectionFromView(view);
    if (!range || !containsNode(element, range.commonAncestorContainer)) return null;
    return rangeKey(range);
  }

  function fieldSelections(view, depth, found) {
    if (!view || depth > MAX_FRAME_DEPTH || found.length > 1) return found;
    let doc = null;
    try {
      doc = view.document;
    } catch {
      return found;
    }
    if (!doc) return found;
    const nodes = doc.querySelectorAll("textarea, input");
    const limit = Math.min(nodes.length, 200);
    for (let i = 0; i < limit; i += 1) {
      const field = controlSelection(nodes[i]);
      if (!field) continue;
      found.push(field);
      if (found.length > 1) return found;
    }
    if (depth >= MAX_FRAME_DEPTH) return found;
    const frames = doc.querySelectorAll("iframe, frame");
    for (const frame of frames) {
      let child = null;
      try {
        child = frame.contentDocument?.defaultView;
      } catch {
        child = null;
      }
      if (!child || child === view) continue;
      fieldSelections(child, depth + 1, found);
      if (found.length > 1) return found;
    }
    return found;
  }

  /**
   * The selection a shortcut can see right now.
   *
   * The range kept after a read clears the highlight is not one of these.
   * That fallback is what Read selection uses so a second press of the
   * button repeats the words; the shortcut, with nothing selected and
   * nothing playing, must not.
   */
  function liveSelectionKey() {
    const range = domSelectionRange();
    if (range) return rangeKey(range);
    const found = fieldSelections(window, 0, []);
    return found.length === 1 ? fieldKey(found[0]) : null;
  }

  /** Focus is in a text field, including one in a same-origin frame. */
  function editingFocused() {
    return isTypingField(focusedElement(window));
  }

  /**
   * The selection the shortcut would read. While a field has focus, only
   * text selected in that field — a highlight left elsewhere is not a reason
   * to take the key.
   */
  function shortcutSelectionKey() {
    if (editingFocused()) return focusedSelectionKey();
    return liveSelectionKey();
  }

  ns.extract = {
    extract,
    rangeFor,
    rangesFor,
    textHolds,
    findMainContent,
    isCodeBlock,
    charIndexAt,
    charIndexFromPoint,
    viewAtPoint,
    hasDomSelection,
    editingFocused,
    shortcutSelectionKey,
  };
})(globalThis.__readAloud);
