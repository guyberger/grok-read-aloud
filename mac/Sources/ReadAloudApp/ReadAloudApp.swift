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
}
