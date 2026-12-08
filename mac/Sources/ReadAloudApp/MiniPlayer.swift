import AppKit
import ReadAloudCore
import SwiftUI

struct MiniPlayerView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(model.title.isEmpty ? "Read Aloud" : model.title)
                        .font(.system(size: 13, weight: .semibold))
                        .lineLimit(1)
                    Text(subtitle)
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                Text(statusLabel)
                    .font(.system(size: 10, weight: .semibold))
                    .textCase(.uppercase)
                    .foregroundStyle(model.status == .playing || model.isFinished ? ReadAloudColor.accent : .secondary)
            }
            Text(followText)
                .font(.system(size: 15))
                .lineLimit(model.accessNotice ? 6 : 3)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 4) {
                GeometryReader { proxy in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.primary.opacity(0.08))
                        Capsule()
                            .fill(ReadAloudColor.accent)
                            .frame(width: max(0, proxy.size.width * model.progress))
                    }
                }
                .frame(height: 5)
                HStack {
                    Text(model.chunkLabel)
                    Spacer()
                    Text(model.timeLeft)
                }
                .font(.system(size: 11))
                .foregroundStyle(.secondary)
            }
            HStack(spacing: 8) {
                Button {
                    model.previous()
                } label: {
                    Image(systemName: "backward.fill")
                }
                .help("Previous part")
                Button {
                    model.next()
                } label: {
                    Image(systemName: "forward.fill")
                }
                .help("Next part")
                Button {
                    model.togglePlayPause()
                } label: {
                    Text(playLabel)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(ReadAloudColor.accent)
                .disabled(model.status == .loading)
                Button("Stop") { model.stop() }
            }
            .controlSize(.small)
            if model.showsReadAgain {
                Button {
                    model.readAgain()
                } label: {
                    Text("Read again")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(ReadAloudColor.accent)
            }
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("Speed")
                        .font(.system(size: 12))
                    Spacer()
                    Text(RateLabel.text(model.rate))
                        .font(.system(size: 12))
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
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
            .font(.system(size: 12))
        }
        .padding(16)
        .frame(width: 400)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .onHover { hovering in
            model.setPanelHovered(hovering)
        }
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
        if model.sourceApp.isEmpty { return statusLabel }
        return "\(model.sourceApp) · \(statusLabel)"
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
                .font(.system(size: 11, weight: selected ? .semibold : .regular))
                .monospacedDigit()
                .frame(maxWidth: .infinity)
                .padding(.vertical, 4)
                .foregroundStyle(selected ? Color.white : Color.primary)
                .background(selected ? ReadAloudColor.accent : Color.primary.opacity(0.06), in: Capsule())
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
        } else {
            panel?.orderOut(nil)
        }
    }

    private func ensurePanel(model: AppModel) -> NSPanel {
        if let panel { return panel }
        let host = NSHostingView(rootView: AnyView(MiniPlayerView().environmentObject(model)))
        host.sizingOptions = [.intrinsicContentSize]
        let panel = NSPanel(
            contentRect: NSRect(x: 0, y: 0, width: 400, height: 360),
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
        panel.hasShadow = true
        panel.isReleasedWhenClosed = false
        panel.contentView = host
        host.frame = panel.contentView?.bounds ?? host.frame
        host.autoresizingMask = [.width, .height]
        self.panel = panel
        return panel
    }

    private func fit(_ panel: NSPanel) {
        guard let host = panel.contentView as? NSHostingView<AnyView> else { return }
        host.frame.size.width = 400
        host.layoutSubtreeIfNeeded()
        let fitted = host.fittingSize
        let height = fitted.height > 80 ? fitted.height : panel.frame.height
        let top = panel.frame.maxY
        panel.setFrame(NSRect(x: panel.frame.origin.x, y: top - height, width: 400, height: height), display: true)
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
