import AppKit
import SwiftUI

/// A plain window of the menu-bar popover, so a screenshot can see it without
/// clicking the status item. Used by the `--screenshot` launch argument.
@MainActor
enum ScreenshotMenus {
    private static var window: NSWindow?
    private static weak var model: AppModel?

    static func show(model: AppModel?) {
        guard let model else { return }
        self.model = model
        let host = NSHostingController(rootView: menu(model))
        let window = NSWindow(contentViewController: host)
        window.title = "Read Aloud Menu"
        window.styleMask = [.titled, .closable]
        window.backgroundColor = .windowBackgroundColor
        window.isOpaque = true
        window.appearance = NSApp.appearance
        window.setContentSize(NSSize(width: 320, height: 560))
        window.isReleasedWhenClosed = false
        if let visible = NSScreen.main?.visibleFrame {
            window.setFrameOrigin(NSPoint(x: visible.minX + 40, y: visible.midY - 80))
        }
        NSApp.activate()
        window.makeKeyAndOrderFront(nil)
        self.window = window
    }

    static func applyAppearance() {
        guard let model, let window else { return }
        window.appearance = NSApp.appearance
        window.backgroundColor = .windowBackgroundColor
        window.contentViewController = NSHostingController(rootView: menu(model))
    }

    private static func menu(_ model: AppModel) -> some View {
        let dark = NSApp.appearance?.name == .darkAqua
        return MenuBarView()
            .environmentObject(model)
            .environment(\.colorScheme, dark ? .dark : .light)
            .background(dark ? Color(white: 0.12) : Color(nsColor: .windowBackgroundColor))
    }

    static func snapshotPNG() -> Data? {
        guard let view = window?.contentView else { return nil }
        view.layoutSubtreeIfNeeded()
        let bounds = view.bounds
        guard bounds.width > 1, bounds.height > 1,
              let rep = view.bitmapImageRepForCachingDisplay(in: bounds) else { return nil }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        (window?.backgroundColor ?? .windowBackgroundColor).setFill()
        NSBezierPath(rect: bounds).fill()
        view.displayIgnoringOpacity(bounds, in: NSGraphicsContext.current!)
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using: .png, properties: [:])
    }
}
