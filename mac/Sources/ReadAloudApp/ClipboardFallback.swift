import AppKit
import CoreGraphics

/// Saves the pasteboard, asks the frontmost app to copy, then puts the
/// pasteboard back. Used only when Accessibility is granted and the tree
/// still came back empty, and only if the setting is on.
@MainActor
enum ClipboardFallback {
    static func read() -> String? {
        let text = NSPasteboard.general.string(forType: .string)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard let text, !text.isEmpty else { return nil }
        return text
    }

    static func copySelection() async -> String? {
        let snapshot = Snapshot.capture()
        let pasteboard = NSPasteboard.general
        let before = pasteboard.changeCount
        postCommandC()
        let deadline = Date().addingTimeInterval(0.45)
        while Date() < deadline && pasteboard.changeCount == before {
            try? await Task.sleep(nanoseconds: 30_000_000)
        }
        let copied: String?
        if pasteboard.changeCount != before {
            let text = pasteboard.string(forType: .string)?
                .trimmingCharacters(in: .whitespacesAndNewlines)
            copied = (text?.isEmpty == false) ? text : nil
        } else {
            copied = nil
        }
        snapshot.restore()
        return copied
    }

    /// kVK_ANSI_C with the Command flag. Posting requires Accessibility access.
    private static func postCommandC() {
        let source = CGEventSource(stateID: .combinedSessionState)
        let keyCode: CGKeyCode = 0x08
        guard let down = CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: true),
              let up = CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: false) else {
            return
        }
        down.flags = .maskCommand
        up.flags = .maskCommand
        down.post(tap: .cghidEventTap)
        up.post(tap: .cghidEventTap)
    }
}

private struct Snapshot {
    var items: [[NSPasteboard.PasteboardType: Data]]

    static func capture() -> Snapshot {
        let pasteboard = NSPasteboard.general
        let items = (pasteboard.pasteboardItems ?? []).map { item in
            var bag: [NSPasteboard.PasteboardType: Data] = [:]
            for type in item.types {
                if let data = item.data(forType: type) {
                    bag[type] = data
                }
            }
            return bag
        }
        return Snapshot(items: items)
    }

    func restore() {
        let pasteboard = NSPasteboard.general
        pasteboard.clearContents()
        let objects: [NSPasteboardItem] = items.map { bag in
            let item = NSPasteboardItem()
            for (type, data) in bag {
                item.setData(data, forType: type)
            }
            return item
        }
        if !objects.isEmpty {
            pasteboard.writeObjects(objects)
        }
    }
}
