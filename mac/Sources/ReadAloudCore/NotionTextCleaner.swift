import Foundation

/// One text node from an accessibility walk.
///
/// `originX` is the node's horizontal origin in screen points. The cleaner
/// uses it to drop a left-hand sidebar when the page body sits further right,
/// which is how Notion desktop lays out a page.
public struct AccessibilityNode: Equatable, Sendable {
    public var role: String
    public var text: String
    public var originX: Double?

    public init(role: String, text: String, originX: Double? = nil) {
        self.role = role
        self.text = text
        self.originX = originX
    }
}

/// Turns an accessibility walk into the words worth reading.
///
/// Notion's editor draws chrome into the same tree as the page: "Add icon",
/// "Add cover", "Add verification", "Add comment", the sidebar, and the
/// breadcrumb trail. Those lines are dropped. Paragraph breaks between the
/// remaining blocks are kept, because a newline is what the chunker treats as
/// the end of a sentence.
public enum NotionTextCleaner {
    /// Editor controls that are never the page, wherever they sit.
    public static let editorChrome: Set<String> = [
        "add icon",
        "add cover",
        "add verification",
        "add comment",
        "add a comment",
        "add property",
        "add a property",
    ]

    /// Sidebar and toolbar labels. Dropped only from the run before the page
    /// itself, so a later paragraph that happens to be one of these words stays.
    public static let navigationChrome: Set<String> = [
        "search",
        "home",
        "inbox",
        "settings",
        "settings & members",
        "trash",
        "private",
        "shared",
        "favorites",
        "favourites",
        "teamspaces",
        "recents",
        "notion ai",
        "new page",
        "updates",
        "share",
        "favorite",
        "favourite",
        "library",
        "templates",
    ]

    /// How far left of the body a short node has to sit before it counts as sidebar.
    static let sidebarGap: Double = 140

    public static func text(from nodes: [AccessibilityNode], notionShaped: Bool) -> String {
        var pieces = nodes.map { node in
            Piece(text: node.text, originX: node.originX)
        }
        if notionShaped {
            pieces = droppingSidebar(pieces)
        }
        var lines: [String] = []
        for piece in pieces {
            for raw in piece.text.components(separatedBy: .newlines) {
                let line = normalize(raw)
                if line.isEmpty || isEditorChrome(line) { continue }
                lines.append(line)
            }
        }
        if notionShaped {
            lines = droppingLeadingChrome(lines)
        }
        return lines.joined(separator: "\n\n")
    }

    /// The same cleaner for a single dumped string, when the walk could not
    /// split the page into nodes.
    public static func cleanPlainText(_ raw: String, notionShaped: Bool) -> String {
        let nodes = raw.components(separatedBy: .newlines).map {
            AccessibilityNode(role: "AXStaticText", text: $0)
        }
        return text(from: nodes, notionShaped: notionShaped)
    }

    private struct Piece {
        var text: String
        var originX: Double?
    }

    private static func droppingSidebar(_ pieces: [Piece]) -> [Piece] {
        let anchors = pieces.compactMap { piece -> Double? in
            guard piece.text.trimmingCharacters(in: .whitespacesAndNewlines).count >= 80 else { return nil }
            return piece.originX
        }.sorted()
        guard !anchors.isEmpty else { return pieces }
        let contentX = anchors[(anchors.count - 1) / 2]
        return pieces.filter { piece in
            guard let origin = piece.originX else { return true }
            if origin >= contentX - sidebarGap { return true }
            if piece.text.trimmingCharacters(in: .whitespacesAndNewlines).count >= 80 { return true }
            return false
        }
    }

    private static func droppingLeadingChrome(_ lines: [String]) -> [String] {
        var index = 0
        while index < lines.count && isLeadingChrome(lines[index]) {
            index += 1
        }
        if index >= lines.count { return [] }
        return Array(lines[index...])
    }

    private static func isLeadingChrome(_ line: String) -> Bool {
        if isEditorChrome(line) { return true }
        if navigationChrome.contains(canonical(line)) { return true }
        return isBreadcrumb(line)
    }

    private static func isEditorChrome(_ line: String) -> Bool {
        editorChrome.contains(canonical(line))
    }

    private static func isBreadcrumb(_ line: String) -> Bool {
        let text = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count <= 120, !text.isEmpty else { return false }
        return text.contains(" / ") || text.contains(" › ") || text.contains(" > ") || text.contains(" » ")
    }

    private static func canonical(_ line: String) -> String {
        var text = line.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let trail = CharacterSet(charactersIn: ".:…")
        while let last = text.unicodeScalars.last, trail.contains(last) {
            text.unicodeScalars.removeLast()
        }
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalize(_ line: String) -> String {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        var out = ""
        var pendingSpace = false
        for scalar in trimmed.unicodeScalars {
            if CharacterSet.whitespaces.contains(scalar) {
                pendingSpace = !out.isEmpty
                continue
            }
            if pendingSpace {
                out.append(" ")
                pendingSpace = false
            }
            out.unicodeScalars.append(scalar)
        }
        return out
    }
}
