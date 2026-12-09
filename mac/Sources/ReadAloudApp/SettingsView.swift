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
                    Button("Save key") {
                        model.saveAPIKey(apiKey)
                        apiKey = ""
                    }
                    .disabled(apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    Button("Remove key") { model.removeAPIKey() }
                        .disabled(!model.hasAPIKey || model.usingEnvironmentKey)
                }
                Text(keyStatus)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                Text("The key is stored in the Keychain. It is not shown again, and it never appears in an error.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            Section("Voice") {
                Picker("Voice", selection: Binding(get: { model.voiceId }, set: { model.setVoice($0) })) {
                    ForEach(model.voices) { voice in
                        Text(voice.name).tag(voice.voiceId)
                    }
                }
                Picker("Language", selection: Binding(get: { model.language }, set: { model.setLanguage($0) })) {
                    ForEach(VoiceCatalog.languages) { language in
                        Text(language.label).tag(language.code)
                    }
                }
                Button("Refresh voices") { model.refreshVoices(reportError: true) }
                    .disabled(!model.hasAPIKey)
                HStack {
                    Text("Default speed")
                    Slider(
                        value: Binding(get: { model.rate }, set: { model.setRate($0) }),
                        in: PlaybackQueue.minimumRate...PlaybackQueue.maximumRate,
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
                    Button(listening ? "Cancel" : "Change") {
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
                Toggle(
                    "If Accessibility returns nothing, copy the selection",
                    isOn: Binding(get: { model.clipboardFallback }, set: { model.setClipboardFallback($0) })
                )
                Text("Off unless you turn it on. The clipboard is restored afterwards. Read Clipboard in the menu reads whatever is already copied.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            Section("Accessibility") {
                Text(model.accessibilityTrusted ? "Accessibility access is on." : "Accessibility access is off.")
                    .foregroundStyle(.secondary)
                Button("Open Accessibility Settings") { model.requestAccessibility() }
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
