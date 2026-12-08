import Foundation

/// One node from an accessibility tree, enough to tell which page is in front.
///
/// The Mac app re-reads this from the focused window on every start. Nothing
/// here is cached: a second call with a different focused node reads that page.
public struct AXNode: Equatable, Sendable {
    public var role: String
    public var title: String
    public var value: String
    public var focused: Bool
    public var selected: Bool
    public var subrole: String
    public var roleDescription: String
    public var originX: Double?
    public var children: [AXNode]

    public init(
        role: String,
        title: String = "",
        value: String = "",
        focused: Bool = false,
        selected: Bool = false,
        subrole: String = "",
        roleDescription: String = "",
        originX: Double? = nil,
        children: [AXNode] = []
    ) {
        self.role = role
        self.title = title
        self.value = value
        self.focused = focused
        self.selected = selected
        self.subrole = subrole
        self.roleDescription = roleDescription
        self.originX = originX
        self.children = children
    }
}

/// Picks the page actually on screen inside the focused window.
///
/// A window can hold more than one document: a background browser tab, a
/// Notion page that is still mounted, another window's web area. Reading the
/// first `AXWebArea` speaks that other page. The page to read is the innermost
/// focused or selected document, or the document named by the selected tab.
public enum FrontDocument {
    public static func text(in root: AXNode, notionShaped: Bool) -> String {
        let page = pageNode(in: root)
        return NotionTextCleaner.text(from: textNodes(in: page), notionShaped: notionShaped)
    }

    /// The focused window's front document, or the window itself when it has no web area.
    public static func pageNode(in root: AXNode) -> AXNode {
        frontPage(in: focusedWindow(in: root))
    }

    public static func isPageSurface(role: String, subrole: String = "", roleDescription: String = "") -> Bool {
        if role == "AXWebArea" || role == "AXDocument" { return true }
        if subrole == "AXDocument" { return true }
        let description = roleDescription.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return description == "main" || description == "document"
    }

    private static func focusedWindow(in root: AXNode) -> AXNode {
        let windows = collect(root) { $0.role == "AXWindow" }
        guard !windows.isEmpty else { return root }
        if let focused = windows.last(where: containsFocus) { return focused }
        if let marked = windows.last(where: { $0.focused || $0.selected }) { return marked }
        if windows.count == 1 { return windows[0] }
        return windows.last ?? root
    }

    private static func frontPage(in window: AXNode) -> AXNode {
        let surfaces = collect(window, where: isPageSurface)
        let holdingFocus = surfaces.filter(containsFocus)
        if let inner = holdingFocus.last { return inner }
        if let marked = surfaces.last(where: { $0.focused || $0.selected }) { return marked }
        if let title = selectedTabTitle(in: window), !title.isEmpty,
           let match = surfaces.last(where: { surfaceTitle($0) == title }) {
            return match
        }
        let hidden = unselectedTabTitles(in: window)
        let visible = surfaces.filter { surface in
            let name = surfaceTitle(surface)
            return name.isEmpty || !hidden.contains(name)
        }
        if visible.count == 1 { return visible[0] }
        if surfaces.count == 1 { return surfaces[0] }
        if surfaces.isEmpty { return window }
        return visible.last ?? surfaces.last ?? window
    }

    private static func isPageSurface(_ node: AXNode) -> Bool {
        isPageSurface(role: node.role, subrole: node.subrole, roleDescription: node.roleDescription)
    }

    private static func containsFocus(_ node: AXNode) -> Bool {
        if node.focused { return true }
        return node.children.contains(where: containsFocus)
    }

    private static func surfaceTitle(_ node: AXNode) -> String {
        let title = node.title.trimmingCharacters(in: .whitespacesAndNewlines)
        if !title.isEmpty { return title }
        return node.value.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func selectedTabTitle(in node: AXNode) -> String? {
        let chosen = tabs(in: node).last { $0.selected || $0.focused }
        guard let chosen else { return nil }
        let title = chosen.title.trimmingCharacters(in: .whitespacesAndNewlines)
        if !title.isEmpty { return title }
        let value = chosen.value.trimmingCharacters(in: .whitespacesAndNewlines)
        return value.isEmpty ? nil : value
    }

    private static func unselectedTabTitles(in node: AXNode) -> Set<String> {
        Set(tabs(in: node).compactMap { tab -> String? in
            if tab.selected || tab.focused { return nil }
            let title = tab.title.trimmingCharacters(in: .whitespacesAndNewlines)
            if !title.isEmpty { return title }
            let value = tab.value.trimmingCharacters(in: .whitespacesAndNewlines)
            return value.isEmpty ? nil : value
        })
    }

    /// Tabs, and radio buttons that live in a tab group (Chromium's tab strip).
    private static func tabs(in root: AXNode) -> [AXNode] {
        var found: [AXNode] = []
        func walk(_ node: AXNode, inTabGroup: Bool) {
            let group = inTabGroup || node.role == "AXTabGroup" || node.role == "AXTabList"
            if node.role == "AXTab" || (group && node.role == "AXRadioButton") {
                found.append(node)
            }
            for child in node.children {
                walk(child, inTabGroup: group)
            }
        }
        walk(root, inTabGroup: false)
        return found
    }

    private static func collect(_ node: AXNode, where predicate: (AXNode) -> Bool) -> [AXNode] {
        var found: [AXNode] = []
        func walk(_ node: AXNode) {
            if predicate(node) { found.append(node) }
            node.children.forEach(walk)
        }
        walk(node)
        return found
    }

    private static let textRoles: Set<String> = [
        "AXStaticText", "AXHeading", "AXTextArea", "AXTextField", "AXLink",
    ]

    private static func textNodes(in page: AXNode) -> [AccessibilityNode] {
        var nodes: [AccessibilityNode] = []
        func walk(_ node: AXNode) {
            if textRoles.contains(node.role) {
                let text = node.value.isEmpty ? node.title : node.value
                if !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    nodes.append(AccessibilityNode(role: node.role, text: text, originX: node.originX))
                }
            }
            node.children.forEach(walk)
        }
        walk(page)
        return nodes
    }
}
