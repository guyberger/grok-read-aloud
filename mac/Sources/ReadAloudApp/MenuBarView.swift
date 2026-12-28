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
            NavigationRow(title: "Settings") { model.openSettings() }
            MacButton(title: "Quit") { NSApp.terminate(nil) }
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
            statusMark
        }
        .frame(minHeight: 22)
    }

    /// Error is the exception, so it is the only badge. Loading is a fact the
    /// transport button does not say. Ready, Playing, and Paused are the button.
    @ViewBuilder
    private var statusMark: some View {
        switch model.status {
        case .error:
            Text("Error")
                .font(.system(size: 11, weight: .semibold))
                .textCase(.uppercase)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(Color.red.opacity(0.14), in: Capsule())
                .foregroundStyle(.red)
        case .loading:
            Text("Loading")
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(.secondary)
        case .idle, .playing, .paused:
            Color.clear.frame(width: 1, height: 1)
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
                Text(partLabel)
                Spacer()
                Text(model.timeLeft.isEmpty ? " " : model.timeLeft)
            }
            .font(.system(size: 11))
            .foregroundStyle(.secondary)
        }
    }

    private var transport: some View {
        HStack(spacing: 8) {
            MacButton(title: "", symbol: "backward.fill", enabled: canSkip) { model.previous() }
                .help("Previous part")
            MacButton(title: playLabel, enabled: true, prominent: true) {
                if model.status == .loading {
                    model.stop()
                } else {
                    model.togglePlayPause()
                }
            }
            MacButton(title: "", symbol: "forward.fill", enabled: canSkip) { model.next() }
                .help("Next part")
            MacButton(title: "Stop", enabled: model.status != .idle) { model.stop() }
        }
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
            MacSlider(
                value: Binding(get: { model.rate }, set: { model.setRate($0) }),
                range: PlaybackQueue.minimumRate...PlaybackQueue.maximumRate,
                step: 0.05
            )
            MacPopup(
                items: model.voices.map { ($0.voiceId, $0.name) },
                selection: model.voiceId,
                onSelect: { model.setVoice($0) }
            )
            ClickControl(action: { model.readActiveWindow() }) {
                HStack {
                    Text("Read Active Window")
                    Spacer()
                    Text(model.hotkey.display)
                        .foregroundStyle(.secondary)
                }
            }
            ClickControl(enabled: model.status == .playing || model.status == .paused || model.status == .loading, action: {
                model.pauseHotkeyPressed()
            }) {
                HStack {
                    Text(model.status == .paused ? "Resume" : "Pause")
                    Spacer()
                    Text(Hotkey.pause.display)
                        .foregroundStyle(.secondary)
                }
            }
            MacButton(title: "Close panel") { model.closePanel() }
            MacButton(title: "Read Clipboard") { model.readClipboard() }
        }
    }

    private var permission: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Accessibility access is off. Read Aloud needs it to read the frontmost window, including Notion.")
                .font(.system(size: 12))
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            NavigationRow(title: "Open Accessibility Settings") { model.requestAccessibility() }
        }
    }

    /// Keeps the part line's height when nothing is loaded, without the
    /// placeholder sentence.
    private var partLabel: String {
        let label = model.chunkLabel.trimmingCharacters(in: .whitespacesAndNewlines)
        if label.isEmpty || label == "No audio loaded" { return " " }
        return label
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
