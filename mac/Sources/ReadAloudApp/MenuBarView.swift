import AppKit
import ReadAloudCore
import SwiftUI

enum ReadAloudColor {
    static let accent = Color(red: 0.31, green: 0.275, blue: 0.898)
}

struct MenuBarView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            header
            if !model.title.isEmpty {
                Text(model.title)
                    .font(.system(size: 13, weight: .semibold))
                    .lineLimit(2)
                if !model.sourceApp.isEmpty {
                    Text(model.sourceApp)
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                }
            }
            if !model.excerpt.isEmpty && model.status != .error && !model.panelNotice && !model.accessNotice {
                FollowSentence(
                    text: model.excerpt,
                    wordStart: model.spokenWordStart,
                    wordEnd: model.spokenWordEnd
                )
            }
            progress
            transport
            controls
            if !model.message.isEmpty {
                Text(model.message)
                    .font(.system(size: 12))
                    .foregroundStyle(model.status == .error ? Color.red : .secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !model.accessibilityTrusted {
                permission
            }
            Divider()
            Button("Settings…") { model.openSettings() }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
            Button("Quit") { NSApp.terminate(nil) }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
        }
        .padding(14)
        .frame(width: 320)
        .onAppear { model.popoverOpened() }
    }

    private var header: some View {
        HStack {
            Text("Read Aloud")
                .font(.system(size: 15, weight: .semibold))
            Spacer()
            Text(statusLabel)
                .font(.system(size: 11, weight: .semibold))
                .textCase(.uppercase)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(Color.primary.opacity(0.06), in: Capsule())
                .foregroundStyle(model.status == .playing ? ReadAloudColor.accent : .secondary)
        }
    }

    private var progress: some View {
        VStack(alignment: .leading, spacing: 2) {
            ScrubBar(progress: model.progress, active: ClickToJump.isActive(status: model.status), onPreview: { fraction in
                model.previewJump(progress: fraction)
            }) { fraction in
                model.jumpTo(progress: fraction)
            }
            HStack {
                Text(model.chunkLabel)
                Spacer()
                Text(model.timeLeft)
            }
            .font(.system(size: 11))
            .foregroundStyle(.secondary)
        }
    }

    private var transport: some View {
        HStack(spacing: 8) {
            Button {
                model.previous()
            } label: {
                Image(systemName: "backward.fill")
            }
            .disabled(!canSkip)
            .help("Previous part")
            Button {
                if model.status == .loading {
                    model.stop()
                } else {
                    model.togglePlayPause()
                }
            } label: {
                Text(playLabel)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(ReadAloudColor.accent)
            Button {
                model.next()
            } label: {
                Image(systemName: "forward.fill")
            }
            .disabled(!canSkip)
            .help("Next part")
            Button("Stop") { model.stop() }
                .disabled(model.status == .idle)
        }
        .controlSize(.regular)
    }

    private var controls: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Speed")
                Spacer()
                Text(RateLabel.text(model.rate))
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
            }
            .font(.system(size: 12))
            Slider(
                value: Binding(get: { model.rate }, set: { model.setRate($0) }),
                in: PlaybackQueue.minimumRate...PlaybackQueue.maximumRate,
                step: 0.05
            )
            Picker("Voice", selection: Binding(get: { model.voiceId }, set: { model.setVoice($0) })) {
                ForEach(model.voices) { voice in
                    Text(voice.name).tag(voice.voiceId)
                }
            }
            .pickerStyle(.menu)
            Button {
                model.readActiveWindow()
            } label: {
                HStack {
                    Text("Read Active Window")
                    Spacer()
                    Text(model.hotkey.display)
                        .foregroundStyle(.secondary)
                }
            }
            .buttonStyle(.plain)
            Button {
                model.pauseHotkeyPressed()
            } label: {
                HStack {
                    Text(model.status == .paused ? "Resume" : "Pause")
                    Spacer()
                    Text(Hotkey.pause.display)
                        .foregroundStyle(.secondary)
                }
            }
            .buttonStyle(.plain)
            .disabled(model.status != .playing && model.status != .paused && model.status != .loading)
            Button("Close panel") { model.closePanel() }
                .buttonStyle(.plain)
            Button("Read Clipboard") { model.readClipboard() }
                .buttonStyle(.plain)
        }
    }

    private var permission: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Accessibility access is off. Read Aloud needs it to read the frontmost window, including Notion.")
                .font(.system(size: 12))
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Button("Open Accessibility Settings") { model.requestAccessibility() }
        }
    }

    private var statusLabel: String {
        switch model.status {
        case .idle: return "Ready"
        case .loading: return "Loading"
        case .playing: return "Playing"
        case .paused: return "Paused"
        case .error: return "Error"
        }
    }

    private var playLabel: String {
        switch model.status {
        case .playing: return "Pause"
        case .paused: return "Resume"
        case .loading: return "Stop"
        case .error: return "Try again"
        case .idle: return "Read"
        }
    }

    private var canSkip: Bool {
        switch model.status {
        case .loading, .playing, .paused: return true
        case .idle, .error: return false
        }
    }
}

struct MenuBarSymbol: View {
    @ObservedObject var model: AppModel

    var body: some View {
        Image(systemName: model.status == .playing ? "speaker.wave.2.fill" : "speaker.wave.2")
            .accessibilityLabel("Read Aloud")
    }
}
