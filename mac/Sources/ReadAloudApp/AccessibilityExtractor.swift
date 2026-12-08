import AppKit
import ApplicationServices
import ReadAloudCore

struct ExtractedDocument: Sendable {
    var text: String
    var title: String
    var appName: String
    var bundleID: String
    var source: String
}

/// Remembers the last app that was not this one, so a click in the menu bar
/// still reads the window the user was looking at.
@MainActor
final class FrontAppTracker {
    private static weak var active: FrontAppTracker?
    private(set) var lastExternal: NSRunningApplication?

    func start() {
        let current = NSWorkspace.shared.frontmostApplication
        if !Self.isUs(current) { lastExternal = current }
        Self.active = self
        NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didActivateApplicationNotification,
            object: nil,
            queue: .main
        ) { note in
            let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
            Task { @MainActor in
                guard let tracker = FrontAppTracker.active, let app, !FrontAppTracker.isUs(app) else { return }
                tracker.lastExternal = app
            }
        }
    }

    func target() -> NSRunningApplication? {
        let current = NSWorkspace.shared.frontmostApplication
        if !Self.isUs(current) { return current }
        return lastExternal
    }

    nonisolated private static func isUs(_ app: NSRunningApplication?) -> Bool {
        guard let app else { return false }
        if app.processIdentifier == ProcessInfo.processInfo.processIdentifier { return true }
        if let bundle = Bundle.main.bundleIdentifier, app.bundleIdentifier == bundle { return true }
        return false
    }
}

enum AccessibilityExtractor {
    static func isTrusted() -> Bool {
        AXIsProcessTrusted()
    }

    /// Shows the system prompt and opens Privacy & Security → Accessibility.
    static func promptForAccess() {
        let promptKey = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
        let options = [promptKey: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(options)
        let candidates = [
            "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility",
            "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
        ]
        for candidate in candidates {
            guard let url = URL(string: candidate) else { continue }
            if NSWorkspace.shared.open(url) { return }
        }
    }

    static func extract(app: NSRunningApplication) async -> ExtractedDocument? {
        let pid = app.processIdentifier
        let name = app.localizedName ?? "App"
        let bundle = app.bundleIdentifier ?? ""
        return await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                let document = Self.walk(pid: pid, appName: name, bundleID: bundle)
                continuation.resume(returning: document)
            }
        }
    }

    private static func walk(pid: pid_t, appName: String, bundleID: String) -> ExtractedDocument? {
        guard isTrusted() else { return nil }
        let application = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(application, 2)

        if let focused = copyElement(application, kAXFocusedUIElementAttribute) {
            let selected = selectedText(startingAt: focused)
            if !selected.isEmpty {
                return ExtractedDocument(
                    text: selected,
                    title: windowTitle(of: application) ?? appName,
                    appName: appName,
                    bundleID: bundleID,
                    source: "selection"
                )
            }
        }

        guard let window = focusedWindow(application) else { return nil }
        // Re-read on every start. The focused element decides which page in this
        // window is in front; background tabs and other pages stay in the tree
        // and must not be concatenated in front of it.
        let focused = copyElement(application, kAXFocusedUIElementAttribute)
        let chain = focused.map { ancestors(from: $0, upTo: window) } ?? []
        var count = 0
        let tree = snapshot(window, chain: chain, chainHasPage: chain.contains(where: pageSurface), depth: 0, count: &count)
        let notion = isNotion(bundleID: bundleID, appName: appName)
        let text = FrontDocument.text(in: tree, notionShaped: notion)
        guard !text.isEmpty else { return nil }
        return ExtractedDocument(
            text: text,
            title: windowTitle(of: window) ?? windowTitle(of: application) ?? appName,
            appName: appName,
            bundleID: bundleID,
            source: "window"
        )
    }

    private static func isNotion(bundleID: String, appName: String) -> Bool {
        if bundleID.lowercased().contains("notion") { return true }
        return appName.compare("Notion", options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame
    }

    private static let skippedRoles: Set<String> = [
        "AXButton", "AXPopUpButton", "AXMenuButton", "AXCheckBox", "AXRadioButton",
        "AXSlider", "AXImage", "AXMenu", "AXMenuBar", "AXMenuItem", "AXToolbar",
        "AXProgressIndicator", "AXBusyIndicator", "AXColorWell", "AXIncrementor",
        "AXDisclosureTriangle", "AXValueIndicator",
    ]

    /// A fresh tree for this call. Page surfaces that are not on the focus chain
    /// are kept as shells so the chooser can see them, without reading their text.
    private static func snapshot(
        _ element: AXUIElement,
        chain: [AXUIElement],
        chainHasPage: Bool,
        depth: Int,
        count: inout Int
    ) -> AXNode {
        count += 1
        let role = copyString(element, kAXRoleAttribute)
        let subrole = copyString(element, kAXSubroleAttribute)
        let description = copyString(element, kAXRoleDescriptionAttribute)
        let title = copyString(element, kAXTitleAttribute)
        let value = copyString(element, kAXValueAttribute)
        let onChain = chain.contains { CFEqual($0, element) }
        let surface = FrontDocument.isPageSurface(role: role, subrole: subrole, roleDescription: description)
        let prune = surface && chainHasPage && !onChain
        var children: [AXNode] = []
        if !prune && depth < 30 && count < 8000 && !skippedRoles.contains(role) {
            for child in copyChildren(element) {
                children.append(snapshot(child, chain: chain, chainHasPage: chainHasPage, depth: depth + 1, count: &count))
                if count >= 8000 { break }
            }
        }
        return AXNode(
            role: role,
            title: title,
            value: value,
            focused: onChain && (chain.first.map { CFEqual($0, element) } ?? false) || copyBool(element, kAXFocusedAttribute),
            selected: copyBool(element, kAXSelectedAttribute),
            subrole: subrole,
            roleDescription: description,
            originX: copyOriginX(element),
            children: children
        )
    }

    private static func ancestors(from element: AXUIElement, upTo window: AXUIElement) -> [AXUIElement] {
        var chain: [AXUIElement] = []
        var current: AXUIElement? = element
        var hops = 0
        while let element = current, hops < 40 {
            chain.append(element)
            if CFEqual(element, window) { break }
            current = copyElement(element, kAXParentAttribute)
            hops += 1
        }
        return chain
    }

    private static func pageSurface(_ element: AXUIElement) -> Bool {
        FrontDocument.isPageSurface(
            role: copyString(element, kAXRoleAttribute),
            subrole: copyString(element, kAXSubroleAttribute),
            roleDescription: copyString(element, kAXRoleDescriptionAttribute)
        )
    }

    private static func selectedText(startingAt element: AXUIElement) -> String {
        var current: AXUIElement? = element
        var hops = 0
        while let element = current, hops < 12 {
            let text = copyString(element, kAXSelectedTextAttribute)
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty { return text }
            current = copyElement(element, kAXParentAttribute)
            hops += 1
        }
        return ""
    }

    private static func focusedWindow(_ application: AXUIElement) -> AXUIElement? {
        if let window = copyElement(application, kAXFocusedWindowAttribute) { return window }
        if let window = copyElement(application, kAXMainWindowAttribute) { return window }
        return copyElements(application, kAXWindowsAttribute).first
    }

    private static func windowTitle(of element: AXUIElement) -> String? {
        let title = copyString(element, kAXTitleAttribute)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return title.isEmpty ? nil : title
    }

    private static func copyBool(_ element: AXUIElement, _ attribute: String) -> Bool {
        guard let value = copyValue(element, attribute) else { return false }
        if let flag = value as? Bool { return flag }
        if let number = value as? NSNumber { return number.boolValue }
        return false
    }

    private static func copyString(_ element: AXUIElement, _ attribute: String) -> String {
        guard let value = copyValue(element, attribute) as? String else { return "" }
        return value
    }

    private static func copyElement(_ element: AXUIElement, _ attribute: String) -> AXUIElement? {
        guard let value = copyValue(element, attribute) else { return nil }
        guard CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        return (value as! AXUIElement)
    }

    private static func copyChildren(_ element: AXUIElement) -> [AXUIElement] {
        copyElements(element, kAXChildrenAttribute)
    }

    private static func copyElements(_ element: AXUIElement, _ attribute: String) -> [AXUIElement] {
        guard let value = copyValue(element, attribute) else { return [] }
        if let elements = value as? [AXUIElement] { return elements }
        if CFGetTypeID(value) == AXUIElementGetTypeID() {
            return [value as! AXUIElement]
        }
        return []
    }

    private static func copyOriginX(_ element: AXUIElement) -> Double? {
        guard let value = copyValue(element, kAXPositionAttribute) else { return nil }
        guard CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
        let axValue = value as! AXValue
        var point = CGPoint.zero
        guard AXValueGetValue(axValue, .cgPoint, &point) else { return nil }
        return Double(point.x)
    }

    private static func copyValue(_ element: AXUIElement, _ attribute: String) -> CFTypeRef? {
        var value: CFTypeRef?
        let result = AXUIElementCopyAttributeValue(element, attribute as CFString, &value)
        guard result == .success else { return nil }
        return value
    }
}
