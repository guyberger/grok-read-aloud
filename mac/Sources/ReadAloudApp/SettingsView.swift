import AppKit
import ReadAloudCore
import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var model: AppModel
    @State private var apiKey = ""
    @State private var listening = false

    var body: some View {
        Form {
            Section("xAI API key") {
                SecureField("API key", text: $apiKey)
                HStack {
                    MacButton(title: "Save key", enabled: !typedKey.isEmpty) {
                        model.saveAPIKey(apiKey)
                        apiKey = ""
                    }
                    MacButton(title: "Remove key", enabled: model.hasAPIKey && !model.usingEnvironmentKey) {
                        model.removeAPIKey()
                    }
                    MacButton(title: "Test API key", enabled: !testingKey) {
                        model.testAPIKey(apiKey)
                    }
                    ProgressView()
                        .controlSize(.small)
                        .frame(width: 16, height: 16)
                        .opacity(testingKey ? 1 : 0)
                        .accessibilityHidden(!testingKey)
                }
                Text(keyStatus)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                Text(apiKeyResult.isEmpty ? " " : apiKeyResult)
                    .font(.callout)
                    .foregroundStyle(apiKeyFailed ? Color.red : Color.primary)
                    .frame(maxWidth: .infinity, minHeight: 18, alignment: .leading)
                    .opacity(apiKeyResult.isEmpty ? 0 : 1)
                    .accessibilityHidden(apiKeyResult.isEmpty)
                Text("The key is stored in the Keychain. It is not shown again, and it never appears in an error.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            Section("Voice") {
                MacPopup(
                    items: model.voices.map { ($0.voiceId, $0.name) },
                    selection: model.voiceId,
                    onSelect: { model.setVoice($0) }
                )
                MacPopup(
                    items: VoiceCatalog.languages.map { ($0.code, $0.label) },
                    selection: model.language,
                    onSelect: { model.setLanguage($0) }
                )
                MacButton(title: "Refresh voices", enabled: model.hasAPIKey) {
                    model.refreshVoices(reportError: true)
                }
                HStack {
                    Text("Default speed")
                    MacSlider(
                        value: Binding(get: { model.rate }, set: { model.setRate($0) }),
                        range: PlaybackQueue.minimumRate...PlaybackQueue.maximumRate,
                        step: 0.05
                    )
                    Text(RateLabel.text(model.rate))
                        .monospacedDigit()
                        .frame(width: 52, alignment: .trailing)
                }
            }
            Section("Shortcut") {
                HStack {
                    Text(listening ? "Press a shortcut…" : model.hotkey.display)
                    Spacer()
                    MacButton(title: listening ? "Cancel" : "Change") {
                        listening.toggle()
                    }
                }
                Text("⌥⇧R starts a new read, even if one is already playing. ⌥⇧P pauses and resumes. Option+Space is not used. These shortcuts do not need Input Monitoring.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
                HotkeyCapture(listening: $listening) { hotkey in
                    listening = false
                    model.setHotkey(hotkey)
                }
            }
            Section("Reading") {
                MacToggle(
                    title: "If Accessibility returns nothing, copy the selection",
                    isOn: Binding(get: { model.clipboardFallback }, set: { model.setClipboardFallback($0) })
                )
                Text("The clipboard is restored afterwards. Read Clipboard reads what is already copied.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            Section("Accessibility") {
                Text(model.accessibilityTrusted ? "Accessibility access is on." : "Accessibility access is off.")
                    .foregroundStyle(.secondary)
                NavigationRow(title: "Open Accessibility Settings") { model.requestAccessibility() }
                Text("System Settings → Privacy & Security → Accessibility. Turn on Read Aloud, then try the shortcut again.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            if !model.message.isEmpty {
                Section {
                    Text(model.message)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .formStyle(.grouped)
        .frame(width: 460, height: 560)
        .padding(8)
    }

    private var typedKey: String {
        apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var testingKey: Bool {
        if case .testing = model.apiKeyPhase { return true }
        return false
    }

    private var apiKeyFailed: Bool {
        if case .failed = model.apiKeyPhase { return true }
        return false
    }

    private var apiKeyResult: String {
        ApiKeyTest.message(for: model.apiKeyPhase)
    }

    private var keyStatus: String {
        if model.usingEnvironmentKey { return "Using XAI_API_KEY from the environment." }
        if model.hasAPIKey { return "A key is saved in the Keychain." }
        return "No key yet. Paste one from the xAI console, or set XAI_API_KEY."
    }
}

private struct HotkeyCapture: NSViewRepresentable {
    @Binding var listening: Bool
    var onHotkey: (Hotkey) -> Void

    func makeNSView(context: Context) -> NSView {
        NSView(frame: .zero)
    }

    func updateNSView(_ nsView: NSView, context: Context) {
        context.coordinator.listening = $listening
        context.coordinator.onHotkey = onHotkey
        context.coordinator.sync()
    }

    static func dismantleNSView(_ nsView: NSView, coordinator: Coordinator) {
        coordinator.stop()
    }

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    final class Coordinator {
        var listening: Binding<Bool> = .constant(false)
        var onHotkey: (Hotkey) -> Void = { _ in }
        private var monitor: Any?

        func sync() {
            let shouldListen = listening.wrappedValue
            if shouldListen && monitor == nil {
                monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
                    guard let self, self.listening.wrappedValue else { return event }
                    if event.keyCode == 53 {
                        DispatchQueue.main.async { self.listening.wrappedValue = false }
                        return nil
                    }
                    let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
                    let modifiers = Hotkey.carbonModifiers(from: flags)
                    if modifiers == 0 { return event }
                    let hotkey = Hotkey(keyCode: UInt32(event.keyCode), modifiers: modifiers)
                    if hotkey.isOptionSpace { return nil }
                    DispatchQueue.main.async {
                        self.listening.wrappedValue = false
                        self.onHotkey(hotkey)
                    }
                    return nil
                }
            }
            if !shouldListen {
                stop()
            }
        }

        func stop() {
            if let monitor {
                NSEvent.removeMonitor(monitor)
                self.monitor = nil
            }
        }
    }
}

@MainActor
enum SettingsWindow {
    private static var window: NSWindow?

    static func show(model: AppModel) {
        if window == nil {
            let host = NSHostingController(rootView: SettingsView().environmentObject(model))
            let panel = NSWindow(contentViewController: host)
            panel.title = "Read Aloud Settings"
            panel.styleMask = [.titled, .closable, .miniaturizable]
            panel.setContentSize(NSSize(width: 480, height: 580))
            panel.isReleasedWhenClosed = false
            window = panel
        }
        NSApp.activate()
        window?.center()
        window?.makeKeyAndOrderFront(nil)
    }
}
