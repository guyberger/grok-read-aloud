import AppKit
import QuartzCore
import ReadAloudCore
import SwiftUI

struct MiniPlayerView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var extensionHeight = CGFloat(0)

    var body: some View {
        let width = CGFloat(PanelMetrics.width)
        let collapsed = CGFloat(DockLayout.minimizedHeight)
        let revealed = showCard ? extensionHeight : 0
        let contentHeight = collapsed + revealed
        VStack(alignment: .leading, spacing: 0) {
            anchored
                .frame(width: width, height: collapsed)
            extended
                .frame(width: width, height: revealed, alignment: .top)
                .clipped()
                .opacity(showCard ? 1 : 0)
                .allowsHitTesting(showCard)
                .accessibilityHidden(!showCard)
        }
        .frame(width: width, height: collapsed + revealed, alignment: .top)
        .background(alignment: .top) {
            // Measured at its own height, so clipping the revealed block does
            // not feed a zero height back into the next hover.
            extended
                .frame(width: width, alignment: .top)
                .fixedSize(horizontal: false, vertical: true)
                .background {
                    GeometryReader { proxy in
                        Color.clear.preference(key: PanelExtensionHeightKey.self, value: proxy.size.height)
                    }
                }
                .hidden()
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        .clipShape(PanelOutline())
        .overlay {
            PanelOutline()
                .strokeBorder(Color.primary.opacity(0.12), lineWidth: 1)
                .allowsHitTesting(false)
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: PanelMetrics.expandDuration), value: showCard)
        .animation(reduceMotion ? nil : .easeInOut(duration: PanelMetrics.expandDuration), value: revealed)
        .onPreferenceChange(PanelExtensionHeightKey.self) { extensionHeight = $0 }
        .onHover { hovering in
            model.setPanelHovered(hovering)
        }
        .onAppear {
            Task { @MainActor in
                model.noteDockHeight(contentHeight)
            }
        }
        .onChange(of: contentHeight) { _, height in
            Task { @MainActor in
                model.noteDockHeight(height)
            }
        }
    }

    /// The top row is always the dock. Hover reveals the block under it.
    /// An access or error message is already extended so it can be read.
    private var showCard: Bool {
        model.panelHovered
            || model.accessNotice
            || (model.status == .error && !model.message.isEmpty)
    }

    /// Same frames minimized and extended: sentence, rate, play, duration bar.
    private var anchored: some View {
        HStack(alignment: .center, spacing: DockLayout.controlGap) {
            VStack(alignment: .leading, spacing: DockLayout.lineToScrub) {
                Text(readingLine)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(.primary)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .frame(height: DockLayout.lineHeight)
                ScrubBar(
                    progress: model.progress,
                    active: ClickToJump.isActive(status: model.status),
                    onPreview: { fraction in
                        model.previewJump(progress: fraction)
                    }
                ) { fraction in
                    model.jumpTo(progress: fraction)
                }
                .frame(height: DockLayout.scrubHeight)
            }
            Text(RateLabel.text(model.rate))
                .font(.system(size: 13, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(ReadAloudColor.accent)
                .frame(width: DockLayout.rateWidth, height: DockLayout.playSide, alignment: .trailing)
            pillTransport
                .frame(width: DockLayout.playSide, height: DockLayout.playSide)
        }
        .padding(.horizontal, DockLayout.inset)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var pillTransport: some View {
        Button {
            if model.status == .loading {
                model.stop()
            } else {
                model.togglePlayPause()
            }
        } label: {
            Image(systemName: pillSymbol)
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 28, height: 28)
                .background(ReadAloudColor.accent, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(pillHelp)
        .help(pillHelp)
    }

    /// Opens under the anchored row. Nothing in here repeats that row's controls.
    private var extended: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(titleText)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    Text(metaLine)
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer(minLength: 8)
                closeButton
            }
            followBlock
            HStack {
                Text(model.chunkLabel)
                Spacer()
                Text(model.timeLeft)
            }
            .font(.system(size: 11, weight: .medium))
            .foregroundStyle(.secondary)
            HStack(spacing: 8) {
                iconButton("backward.fill", help: "Previous part") { model.previous() }
                iconButton("forward.fill", help: "Next part") { model.next() }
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
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// 44pt is the hit target. The glyph stays small so the row still fits the shared width.
    private var closeButton: some View {
        Button {
            model.closePanel()
        } label: {
            Image(systemName: "xmark")
                .font(.system(size: 11, weight: .bold))
                .frame(width: 28, height: 28)
                .background(Color.primary.opacity(0.08), in: Circle())
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Close")
        .help("Close")
    }

    private var followBlock: some View {
        let notice = model.accessNotice || model.panelNotice || (model.status == .error && !model.message.isEmpty)
        return Group {
            if notice {
                Text(model.message.isEmpty ? " " : model.message)
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(.primary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(
                        model.status == .error && !model.accessNotice
                            ? Color.red.opacity(0.14)
                            : Color.primary.opacity(0.06),
                        in: RoundedRectangle(cornerRadius: 8, style: .continuous)
                    )
            } else {
                FollowSentence(
                    text: model.excerpt.isEmpty ? " " : model.excerpt,
                    wordStart: model.spokenWordStart,
                    wordEnd: model.spokenWordEnd
                )
            }
        }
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

    private var readingLine: String {
        DockCopy.readingLine(
            excerpt: model.excerpt,
            title: model.title,
            notice: model.message,
            showingNotice: model.accessNotice || model.panelNotice || (model.status == .error && !model.message.isEmpty)
        )
    }

    private var pillSymbol: String {
        switch model.status {
        case .playing:
            return "pause.fill"
        case .loading:
            return "stop.fill"
        case .paused, .idle, .error:
            return "play.fill"
        }
    }

    private var playLabel: String {
        switch model.status {
        case .playing, .loading: return "Pause"
        case .paused: return "Resume"
        case .idle, .error: return "Play"
        }
    }

    private var pillHelp: String {
        model.status == .loading ? "Stop" : playLabel
    }

    private var metaLine: String {
        if model.accessNotice { return "Needs Accessibility" }
        if model.panelNotice { return "Read Aloud" }
        if !model.sourceApp.isEmpty { return model.sourceApp }
        return statusLabel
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

private struct PanelExtensionHeightKey: PreferenceKey {
    static var defaultValue: CGFloat = 0

    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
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
    /// Height SwiftUI actually laid out. The hosting view uses an autoresizing
    /// mask, so AppKit never asks it for this, and the card used to stay
    /// painted inside the 44pt pill. Clicks then hit a button that was not on
    /// screen, and that button's main-actor check crashed.
    private var contentHeight = CGFloat(PanelMetrics.pillHeight)
    private let keys = PanelKeyMonitor()

    func noteHover(_ hovering: Bool) {
        keys.isHovered = hovering
    }

    func applyAppearance() {
        panel?.appearance = NSApp.appearance
    }

    /// Pixels of the panel, including the material. Screen capture on this
    /// machine does not composite the floating window, so the harness asks
    /// the view to draw itself.
    func snapshotPNG() -> Data? {
        guard let view = panel?.contentView else { return nil }
        view.layoutSubtreeIfNeeded()
        let bounds = view.bounds
        guard bounds.width > 1, bounds.height > 1,
              let rep = view.bitmapImageRepForCachingDisplay(in: bounds) else { return nil }
        view.cacheDisplay(in: bounds, to: rep)
        return rep.representation(using: .png, properties: [:])
    }

    /// Centers the panel on the main screen so a screenshot lands on it.
    func moveToScreenshotOrigin() {
        guard let panel, let visible = NSScreen.main?.visibleFrame else { return }
        panel.setFrameOrigin(NSPoint(
            x: visible.midX - panel.frame.width / 2,
            y: visible.midY - panel.frame.height / 2
        ))
    }

    func setVisible(_ visible: Bool, model: AppModel) {
        keys.isVisible = visible
        if !visible { keys.isKey = false }
        if visible {
            let panel = ensurePanel(model: model)
            let firstShow = !positioned
            let showing = !panel.isVisible
            fit(panel, animated: !firstShow)
            if firstShow {
                place(panel)
                positioned = true
            }
            panel.orderFrontRegardless()
            if showing {
                panel.invalidateShadow()
            }
        } else {
            panel?.orderOut(nil)
        }
    }

    private func ensurePanel(model: AppModel) -> NSPanel {
        if let panel { return panel }
        let width = CGFloat(PanelMetrics.width)
        let height = CGFloat(PanelMetrics.pillHeight)
        let host = ClearHostingView(rootView: AnyView(MiniPlayerView().environmentObject(model)))
        host.sizingOptions = [.intrinsicContentSize]
        host.wantsLayer = true
        host.layer?.isOpaque = false
        host.layer?.backgroundColor = NSColor.clear.cgColor
        let material = PanelMaterialView(frame: NSRect(x: 0, y: 0, width: width, height: height))
        host.frame = material.bounds
        host.autoresizingMask = [.width, .height]
        material.addSubview(host)
        let panel = ReadAloudPanel(
            contentRect: NSRect(x: 0, y: 0, width: width, height: height),
            styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView],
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
        panel.contentView = material
        self.panel = panel
        keys.close = {
            Task { @MainActor in
                AppModel.shared?.closePanel()
            }
        }
        keys.watchKey(panel)
        keys.install()
        return panel
    }

    /// SwiftUI reports the height it laid out. Apply it on the main actor;
    /// a GCD hop from `invalidateIntrinsicContentSize` never ran, because this
    /// view is not in Auto Layout, and it called main-actor code with no executor.
    func noteContentHeight(_ height: CGFloat) {
        let next = height.isFinite
            ? max(CGFloat(PanelMetrics.pillHeight), height)
            : CGFloat(PanelMetrics.pillHeight)
        let changed = abs(next - contentHeight) > 0.5
        contentHeight = next
        guard changed, let panel, panel.isVisible else { return }
        let jump = abs(panel.frame.height - next) > 8
        fit(panel, animated: positioned && jump)
    }

    /// Keeps the left and right edges fixed. Only the height changes, and it
    /// eases unless Reduce Motion is on.
    private func fit(_ panel: NSPanel, animated: Bool) {
        let width = CGFloat(PanelMetrics.width)
        let height = max(CGFloat(PanelMetrics.pillHeight), contentHeight)
        let frame = placedFrame(panel: panel, width: width, height: height)
        if abs(panel.frame.width - width) < 1 && abs(panel.frame.height - height) < 1 {
            return
        }
        let reduceMotion = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        if animated && !reduceMotion {
            NSAnimationContext.runAnimationGroup { context in
                context.duration = PanelMetrics.expandDuration
                context.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
                panel.animator().setFrame(frame, display: true)
            } completionHandler: {
                panel.invalidateShadow()
            }
        } else {
            panel.setFrame(frame, display: true)
            panel.invalidateShadow()
        }
    }

    private func place(_ panel: NSPanel) {
        let mouse = NSEvent.mouseLocation
        let screen = NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main
        guard let visible = screen?.visibleFrame else { return }
        let fitted = PanelPlacement.initial(
            visible: PanelRect(x: visible.minX, y: visible.minY, width: visible.width, height: visible.height),
            width: Double(panel.frame.width),
            height: Double(panel.frame.height)
        )
        panel.setFrameOrigin(NSPoint(x: fitted.x, y: fitted.y))
    }

    /// Top-right of the screen under the pointer, then pulled back inside the visible frame.
    private func placedFrame(panel: NSPanel, width: CGFloat, height: CGFloat) -> NSRect {
        let mouse = NSEvent.mouseLocation
        let screen = panel.screen ?? NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main
        guard let visible = screen?.visibleFrame else {
            return NSRect(x: panel.frame.minX, y: panel.frame.maxY - height, width: width, height: height)
        }
        let current = PanelRect(
            x: Double(panel.frame.minX),
            y: Double(panel.frame.minY),
            width: Double(panel.frame.width),
            height: Double(panel.frame.height)
        )
        let bounds = PanelRect(x: visible.minX, y: visible.minY, width: visible.width, height: visible.height)
        let fitted = PanelPlacement.fitted(current: current, visible: bounds, width: Double(width), height: Double(height))
        return NSRect(x: fitted.x, y: fitted.y, width: fitted.width, height: fitted.height)
    }
}

/// Escape closes the panel only while it is key or the pointer is on it.
/// The callback reads plain flags so it does not touch the panel off the main actor.
private final class PanelKeyMonitor {
    var isVisible = false
    var isKey = false
    var isHovered = false
    var close: () -> Void = {}
    private var local: Any?
    private var global: Any?
    private var keyObservers: [NSObjectProtocol] = []

    /// kVK_Escape.
    private static let escape: UInt16 = 53

    func watchKey(_ panel: NSPanel) {
        let center = NotificationCenter.default
        let became = center.addObserver(
            forName: NSWindow.didBecomeKeyNotification,
            object: panel,
            queue: .main
        ) { [weak self] _ in
            self?.isKey = true
        }
        let resigned = center.addObserver(
            forName: NSWindow.didResignKeyNotification,
            object: panel,
            queue: .main
        ) { [weak self] _ in
            self?.isKey = false
        }
        keyObservers.append(became)
        keyObservers.append(resigned)
    }

    func install() {
        if local == nil {
            local = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
                guard let self, event.keyCode == Self.escape, self.wantsClose(includeKey: true) else {
                    return event
                }
                self.close()
                return nil
            }
        }
        if global == nil {
            global = NSEvent.addGlobalMonitorForEvents(matching: .keyDown) { [weak self] event in
                guard let self, event.keyCode == Self.escape, self.wantsClose(includeKey: true) else { return }
                self.close()
            }
        }
    }

    private func wantsClose(includeKey: Bool) -> Bool {
        guard isVisible else { return false }
        return PanelClose.shouldClose(isKey: includeKey && isKey, isHovered: isHovered)
    }

    func remove() {
        let center = NotificationCenter.default
        for observer in keyObservers {
            center.removeObserver(observer)
        }
        keyObservers = []
        if let local {
            NSEvent.removeMonitor(local)
            self.local = nil
        }
        if let global {
            NSEvent.removeMonitor(global)
            self.global = nil
        }
    }

    deinit {
        remove()
    }
}
