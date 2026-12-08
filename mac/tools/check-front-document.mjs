/**
 * The front-page cases from FrontDocumentTests, for a machine without Swift.
 *
 * Mirrors `FrontDocument.text` in Sources/ReadAloudCore/FrontDocument.swift.
 * Run: node mac/tools/check-front-document.mjs
 */

const background = "Alpha is the page left open in the background and must not be spoken.";
const front = "Beta is the page on screen and is the only text that should be read.";

const textRoles = new Set(["AXStaticText", "AXHeading", "AXTextArea", "AXTextField", "AXLink"]);

function node(role, extra = {}) {
  return {
    role,
    title: "",
    value: "",
    focused: false,
    selected: false,
    subrole: "",
    roleDescription: "",
    children: [],
    ...extra,
  };
}

function isPageSurface(n) {
  if (n.role === "AXWebArea" || n.role === "AXDocument") return true;
  if (n.subrole === "AXDocument") return true;
  const description = n.roleDescription.trim().toLowerCase();
  return description === "main" || description === "document";
}

function containsFocus(n) {
  if (n.focused) return true;
  return n.children.some(containsFocus);
}

function collect(n, predicate, found = []) {
  if (predicate(n)) found.push(n);
  for (const child of n.children) collect(child, predicate, found);
  return found;
}

function surfaceTitle(n) {
  const title = n.title.trim();
  if (title) return title;
  return n.value.trim();
}

function tabs(root) {
  const found = [];
  function walk(n, inTabGroup) {
    const group = inTabGroup || n.role === "AXTabGroup" || n.role === "AXTabList";
    if (n.role === "AXTab" || (group && n.role === "AXRadioButton")) found.push(n);
    for (const child of n.children) walk(child, group);
  }
  walk(root, false);
  return found;
}

function focusedWindow(root) {
  const windows = collect(root, (n) => n.role === "AXWindow");
  if (!windows.length) return root;
  const focused = windows.filter(containsFocus);
  if (focused.length) return focused[focused.length - 1];
  const marked = windows.filter((n) => n.focused || n.selected);
  if (marked.length) return marked[marked.length - 1];
  if (windows.length === 1) return windows[0];
  return windows[windows.length - 1];
}

function frontPage(window) {
  const surfaces = collect(window, isPageSurface);
  const holding = surfaces.filter(containsFocus);
  if (holding.length) return holding[holding.length - 1];
  const marked = surfaces.filter((n) => n.focused || n.selected);
  if (marked.length) return marked[marked.length - 1];
  const chosen = tabs(window).filter((tab) => tab.selected || tab.focused).at(-1);
  const title = chosen ? surfaceTitle(chosen) : "";
  if (title) {
    const match = surfaces.filter((surface) => surfaceTitle(surface) === title);
    if (match.length) return match[match.length - 1];
  }
  const hidden = new Set(
    tabs(window)
      .filter((tab) => !tab.selected && !tab.focused)
      .map(surfaceTitle)
      .filter(Boolean),
  );
  const visible = surfaces.filter((surface) => {
    const name = surfaceTitle(surface);
    return !name || !hidden.has(name);
  });
  if (visible.length === 1) return visible[0];
  if (surfaces.length === 1) return surfaces[0];
  if (!surfaces.length) return window;
  return visible.at(-1) ?? surfaces.at(-1) ?? window;
}

function textOf(root) {
  const page = frontPage(focusedWindow(root));
  const lines = [];
  function walk(n) {
    if (textRoles.has(n.role)) {
      const text = (n.value || n.title).trim();
      if (text) lines.push(text);
    }
    n.children.forEach(walk);
  }
  walk(page);
  return lines.join("\n\n");
}

function webArea(title, body, focused) {
  return node("AXWebArea", {
    title,
    focused,
    children: [node("AXHeading", { value: title }), node("AXStaticText", { value: body })],
  });
}

const cases = [
  [
    "focused web area is the second one",
    node("AXWindow", {
      focused: true,
      children: [webArea("Alpha", background, false), webArea("Beta", front, true)],
    }),
    front,
    background,
  ],
  [
    "selected tab is the second one",
    node("AXWindow", {
      focused: true,
      children: [
        node("AXTabGroup", {
          children: [
            node("AXTab", { title: "Alpha", selected: false }),
            node("AXTab", { title: "Beta", selected: true }),
          ],
        }),
        webArea("Alpha", background, false),
        webArea("Beta", front, false),
      ],
    }),
    front,
    background,
  ],
  [
    "background window is excluded",
    node("AXApplication", {
      children: [
        node("AXWindow", {
          title: "Alpha",
          focused: false,
          children: [webArea("Alpha", background, false)],
        }),
        node("AXWindow", {
          title: "Beta",
          focused: true,
          children: [webArea("Beta", front, true)],
        }),
      ],
    }),
    front,
    background,
  ],
  [
    "innermost document containing focus",
    node("AXWindow", {
      focused: true,
      children: [
        node("AXWebArea", {
          title: "Notion",
          children: [
            node("AXDocument", { title: "Alpha", children: [node("AXStaticText", { value: background })] }),
            node("AXDocument", {
              title: "Beta",
              children: [node("AXStaticText", { value: front, focused: true })],
            }),
          ],
        }),
      ],
    }),
    front,
    background,
  ],
];

let failed = 0;
for (const [name, tree, keep, drop] of cases) {
  const spoken = textOf(tree);
  const ok = spoken.includes(keep) && !spoken.includes(drop);
  if (!ok) {
    failed += 1;
    console.error(`FAIL ${name}\n${spoken}`);
  } else {
    console.log(`ok ${name}`);
  }
}

const secondFront = textOf(
  node("AXWindow", {
    focused: true,
    children: [webArea("Alpha", background, false), webArea("Beta", front, true)],
  }),
);
const firstFront = textOf(
  node("AXWindow", {
    focused: true,
    children: [webArea("Alpha", background, true), webArea("Beta", front, false)],
  }),
);
if (!secondFront.includes(front) || !firstFront.includes(background) || firstFront.includes(front)) {
  failed += 1;
  console.error("FAIL re-read uses the tree it was given");
} else {
  console.log("ok re-read uses the tree it was given");
}

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("front document checks passed");
