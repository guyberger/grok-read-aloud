import AppKit
import SwiftUI

@main
struct ReadAloudMain: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var model = AppModel()

    var body: some Scene {
        MenuBarExtra {
            MenuBarView()
                .environmentObject(model)
        } label: {
            MenuBarSymbol(model: model)
        }
        .menuBarExtraStyle(.window)
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        if ProcessInfo.processInfo.environment["READ_ALOUD_APPEARANCE"] == "dark" {
            NSApp.appearance = NSAppearance(named: .darkAqua)
        } else if ProcessInfo.processInfo.environment["READ_ALOUD_APPEARANCE"] == "light" {
            NSApp.appearance = NSAppearance(named: .aqua)
        }
        Task { @MainActor in
            var model = AppModel.shared
            for _ in 0..<40 where model == nil {
                try? await Task.sleep(nanoseconds: 50_000_000)
                model = AppModel.shared
            }
            guard let model else {
                fputs("Read Aloud model was not created\n", stderr)
                return
            }
            model.activateServices()
            guard CommandLine.arguments.contains("--screenshot") else { return }
            let args = Array(CommandLine.arguments.drop(while: { $0 != "--screenshot" }).dropFirst())
            let kind = args.first ?? "card"
            ScreenshotMenus.show(model: model)
            if kind == "all" {
                let directory = args.dropFirst().first ?? "/tmp/read-aloud-shot/ui"
                await model.writeScreenshotSet(to: directory)
                NSApp.terminate(nil)
                return
            }
            model.presentScreenshotFixture(kind: kind)
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    /// A second launch while this accessory app is already running. AppKit
    /// does not open a window for that event, so the menu bar, the floating
    /// panel, or settings has to.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if let model = AppModel.shared {
            model.handleReopen(hasVisibleWindows: flag)
        } else {
            NSApp.activate()
        }
        return true
    }
}

/// Opens the menu-bar popover when SwiftUI has installed its status item.
enum MenuBarOpener {
    static func isReachable() -> Bool {
        button() != nil
    }

    @discardableResult
    static func open() -> Bool {
        guard let button = button() else { return false }
        button.performClick(nil)
        return true
    }

    private static func button() -> NSStatusBarButton? {
        for window in NSApp.windows {
            if let found = statusButton(in: window.contentView) {
                return found
            }
        }
        return nil
    }

    private static func statusButton(in view: NSView?) -> NSStatusBarButton? {
        guard let view else { return nil }
        if let button = view as? NSStatusBarButton {
            return button
        }
        for subview in view.subviews {
            if let found = statusButton(in: subview) {
                return found
            }
        }
        return nil
    }
}
