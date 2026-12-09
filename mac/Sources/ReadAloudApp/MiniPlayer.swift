import AppKit
import ReadAloudCore
import SwiftUI

struct MiniPlayerView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Group {
            if showCard {
                card
            } else {
                pill
            }
        }
        .padding(12)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: showCard)
        .onHover { hovering in
            model.setPanelHovered(hovering)
        }
    }

    /// The pill is what appears at once. The card opens under the pointer.
    /// An access or error message is already expanded so it can be read.
    private var showCard: Bool {
        model.panelHovered
            || model.accessNotice
            || (model.status == .error && !model.message.isEmpty)
    }

    private var pill: some View {
        HStack(spacing: 8) {
            Text(titleText)
                .font(.system(size: 13, weight: .semibold))
                .lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading)
            Text(RateLabel.text(model.rate))
                .font(.system(size: 13, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(ReadAloudColor.accent)
            pillTransport
        }
        .padding(.horizontal, 12)
        .frame(width: 320, height: 44)
        .background {
            ZStack {
                Capsule().fill(.regularMaterial)
                Capsule().strokeBorder(Color.primary.opacity(0.12), lineWidth: 1)
            }
        }
        .overlay(alignment: .bottomLeading) {
            pillProgress
                .padding(.leading, 14)
                .padding(.trailing, 108)
                .padding(.bottom, 6)
        }
        .shadow(color: .black.opacity(0.18), radius: 12, y: 4)
    }

    private var pillProgress: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.primary.opacity(0.16))
                Capsule()
                    .fill(ReadAloudColor.accent)
                    .frame(width: max(0, proxy.size.width * model.progress))
            }
        }
        .frame(height: 3)
        .accessibilityHidden(true)
    }

    private var pillTransport: some View {
        Button {
            model.togglePlayPause()
        } label: {
            Image(systemName: transportSymbol)
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 28, height: 28)
                .background(ReadAloudColor.accent, in: Circle())
        }
        .buttonStyle(.plain)
        .disabled(model.status == .loading)
        .accessibilityLabel(playLabel)
        .help(playLabel)
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(titleText)
                        .font(.system(size: 13, weight: .semibold))
                        .lineLimit(1)
                    Text(subtitle)
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer(minLength: 8)
                statusPill
            }
            Text(followText)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(.primary)
                .lineLimit(model.accessNotice ? 6 : 3)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 4) {
                progressBar
                HStack {
                    Text(model.chunkLabel)
                    Spacer()
                    Text(model.timeLeft)
                }
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(.secondary)
            }
            HStack(spacing: 8) {
                iconButton("backward.fill", help: "Previous part") { model.previous() }
                iconButton("forward.fill", help: "Next part") { model.next() }
                Button {
                    model.togglePlayPause()
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: transportSymbol)
                        Text(playLabel)
                    }
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 32)
                    .background(ReadAloudColor.accent, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(model.status == .loading)
                iconButton("stop.fill", help: "Stop") { model.stop() }
            }
            if model.showsReadAgain {
                Button {
                    model.readAgain()
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "arrow.clockwise")
                        Text("Read again")
                    }
                    .font(.system(size: 13, weight: .semibold))
                    .frame(maxWidth: .infinity)
                    .frame(height: 28)
                    .background(Color.primary.opacity(0.08), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                }
                .buttonStyle(.plain)
            }
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("Speed")
                        .font(.system(size: 13, weight: .semibold))
                    Spacer()
                    Text(RateLabel.text(model.rate))
                        .font(.system(size: 15, weight: .bold))
                        .monospacedDigit()
                }
                HStack(spacing: 4) {
                    ForEach(PlaybackQueue.speedPresets, id: \.self) { preset in
                        SpeedChip(
                            title: RateLabel.text(preset),
                            selected: PlaybackQueue.presetIsCurrent(preset, rate: model.rate)
                        ) {
                            model.setRate(preset)
                        }
                    }
                }
                Slider(
                    value: Binding(get: { model.rate }, set: { model.setRate($0) }),
                    in: PlaybackQueue.minimumRate...PlaybackQueue.maximumRate,
                    step: 0.05
                )
            }
            Picker("Voice", selection: Binding(get: { model.voiceId }, set: { model.setVoice($0) })) {
                ForEach(model.voices) { voice in
                    Text(voice.name).tag(voice.voiceId)
                }
            }
            .pickerStyle(.menu)
            .font(.system(size: 13, weight: .semibold))
            .frame(minHeight: 28)
        }
        .padding(16)
        .frame(width: 400)
        .background {
            ZStack {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(.regularMaterial)
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(Color.primary.opacity(0.12), lineWidth: 1)
            }
        }
        .shadow(color: .black.opacity(0.18), radius: 16, y: 6)
    }

    private var statusPill: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(statusIsLive ? ReadAloudColor.accent : Color.secondary)
                .frame(width: 8, height: 8)
            Text(statusLabel)
                .font(.system(size: 12, weight: .semibold))
        }
        .padding(.horizontal, 10)
        .frame(height: 28)
        .foregroundStyle(statusIsLive ? ReadAloudColor.accent : Color.secondary)
        .background(Color.primary.opacity(0.08), in: Capsule())
    }

    private var progressBar: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.primary.opacity(0.12))
                Capsule()
                    .fill(ReadAloudColor.accent)
                    .frame(width: max(0, proxy.size.width * model.progress))
            }
        }
        .frame(height: 5)
        .accessibilityLabel("Reading progress")
    }

    private func iconButton(_ symbol: String, help: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 12, weight: .semibold))
                .frame(width: 28, height: 28)
                .background(Color.primary.opacity(0.08), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(.plain)
        .help(help)
        .accessibilityLabel(help)
    }

    private var titleText: String {
        model.title.isEmpty ? "Read Aloud" : model.title
    }

    private var transportSymbol: String {
        model.status == .playing ? "pause.fill" : "play.fill"
    }

    private var statusIsLive: Bool {
        model.status == .playing || model.isFinished
    }

    private var followText: String {
        if model.accessNotice && !model.message.isEmpty { return model.message }
        if model.status == .error && !model.message.isEmpty { return model.message }
        if model.excerpt.isEmpty { return " " }
        return model.excerpt
    }

    private var playLabel: String {
        switch model.status {
        case .playing: return "Pause"
        case .paused: return "Resume"
        case .loading: return "Loading…"
        case .idle, .error: return "Play"
        }
    }

    private var subtitle: String {
        var parts: [String] = []
        if !model.sourceApp.isEmpty { parts.append(model.sourceApp) }
        parts.append(statusLabel)
        parts.append(model.hotkey.plainDisplay)
        return parts.joined(separator: " · ")
    }

    private var statusLabel: String {
        if model.accessNotice { return "Access" }
        if model.isFinished { return "Finished" }
        switch model.status {
        case .idle: return "Ready"
        case .loading: return "Loading"
        case .playing: return "Playing"
        case .paused: return "Paused"
        case .error: return "Error"
        }
    }
}

private struct SpeedChip: View {
    var title: String
    var selected: Bool
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 12, weight: .semibold))
                .monospacedDigit()
                .frame(maxWidth: .infinity)
                .frame(height: 28)
                .foregroundStyle(selected ? Color.white : Color.primary)
                .background(selected ? ReadAloudColor.accent : Color.primary.opacity(0.08), in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : .isButton)
    }
}

@MainActor
final class MiniPlayerController {
    private var panel: NSPanel?
    private var positioned = false

    func setVisible(_ visible: Bool, model: AppModel) {
        if visible {
            let panel = ensurePanel(model: model)
            if !positioned {
                place(panel)
                positioned = true
            }
            fit(panel)
            panel.orderFrontRegardless()
            // SwiftUI reports the pill or card size after this turn's layout.
            DispatchQueue.main.async { [weak self] in
                guard let self, let panel = self.panel, panel.isVisible else { return }
                self.fit(panel)
            }
        } else {
            panel?.orderOut(nil)
        }
    }

    private func ensurePanel(model: AppModel) -> NSPanel {
        if let panel { return panel }
        let host = NSHostingView(rootView: AnyView(MiniPlayerView().environmentObject(model)))
        host.sizingOptions = [.intrinsicContentSize]
        let panel = NSPanel(
            contentRect: NSRect(x: 0, y: 0, width: 320, height: 44),
            styleMask: [.nonactivatingPanel, .titled, .fullSizeContentView, .utilityWindow],
            backing: .buffered,
            defer: false
        )
        panel.title = "Read Aloud"
        panel.titleVisibility = .hidden
        panel.titlebarAppearsTransparent = true
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.hidesOnDeactivate = false
        panel.isMovableByWindowBackground = true
        panel.acceptsMouseMovedEvents = true
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.isReleasedWhenClosed = false
        panel.contentView = host
        host.frame = panel.contentView?.bounds ?? host.frame
        host.autoresizingMask = [.width, .height]
        self.panel = panel
        return panel
    }

    /// Sizes the window to the pill or the card. Anchored at the top-right so
    /// the hover open grows down and to the left, and the first show stays a
    /// layout pass with no other work.
    private func fit(_ panel: NSPanel) {
        guard let host = panel.contentView as? NSHostingView<AnyView> else { return }
        host.layoutSubtreeIfNeeded()
        var fitted = host.fittingSize
        if fitted.width < 40 || fitted.height < 20 {
            host.frame.size.width = 400
            host.layoutSubtreeIfNeeded()
            fitted = host.fittingSize
        }
        let width = fitted.width > 40 ? fitted.width : 320
        let height = fitted.height > 20 ? fitted.height : 44
        let right = panel.frame.maxX
        let top = panel.frame.maxY
        panel.setFrame(
            NSRect(x: right - width, y: top - height, width: width, height: height),
            display: true
        )
    }

    private func place(_ panel: NSPanel) {
        let mouse = NSEvent.mouseLocation
        let screen = NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main
        guard let visible = screen?.visibleFrame else { return }
        let size = panel.frame.size
        panel.setFrameOrigin(NSPoint(
            x: visible.maxX - size.width - 16,
            y: visible.maxY - size.height - 12
        ))
    }
}
