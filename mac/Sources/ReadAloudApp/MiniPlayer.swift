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
        let revealed = CGFloat(DockLayout.resolvedExtension(Double(extensionHeight), expanded: showCard))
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
        .onPreferenceChange(PanelExtensionHeightKey.self) { measured in
            guard measured >= 40 else { return }
            extensionHeight = measured
        }
        .onHover { hovering in
            model.setPanelHovered(hovering)
        }
        .onAppear { reportHeight() }
        .onChange(of: extensionHeight) { _, _ in reportHeight() }
        .onChange(of: showCard) { _, _ in reportHeight() }
    }

    /// The height is recorded here and applied on the next main-queue turn.
    /// `setFrame` inside this preference pass calls `layoutSubtreeIfNeeded`
    /// on the hosting view while AppKit is already laying it out. The panel
    /// still moves by `setFrame` directly: `animator().setFrame` on this
    /// borderless panel never committed, so the window stayed 44pt.
    private func reportHeight() {
        let extra = DockLayout.resolvedExtension(extensionHeight, expanded: showCard)
        let height = DockLayout.chrome(expanded: showCard, extensionHeight: extra).height
        model.noteDockHeight(CGFloat(height))
    }

    /// The top row is always the dock. Hover reveals the block under it.
    /// An access or error message is already extended so it can be read.
    private var showCard: Bool {
        model.panelHovered || showingNotice
    }

    private var showingNotice: Bool {
        ReadSurface.showsNotice(
            status: model.status,
            message: model.message,
            access: model.accessNotice,
            panelNotice: model.panelNotice
        )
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
        ClickControl(helpText: pillHelp, action: {
            if model.status == .loading {
                model.stop()
            } else {
                model.togglePlayPause()
            }
        }) {
            Image(systemName: pillSymbol)
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 28, height: 28)
                .background(ReadAloudColor.accent, in: Circle())
        }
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
                ClickControl(helpText: "Read again", action: { model.readAgain() }) {
                    HStack(spacing: 6) {
                        Image(systemName: "arrow.clockwise")
                        Text("Read again")
                    }
                    .font(.system(size: 13, weight: .semibold))
                    .frame(maxWidth: .infinity)
                    .frame(height: 28)
                    .background(Color.primary.opacity(0.08), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                }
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
                MacSlider(
                    value: Binding(get: { model.rate }, set: { model.setRate($0) }),
                    range: PlaybackQueue.minimumRate...PlaybackQueue.maximumRate,
                    step: 0.05
                )
            }
            MacPopup(
                items: model.voices.map { ($0.voiceId, $0.name) },
                selection: model.voiceId,
                onSelect: { model.setVoice($0) }
            )
            .frame(minHeight: 28)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// 44pt is the hit target. The glyph stays small so the row still fits the shared width.
    private var closeButton: some View {
        ClickControl(helpText: "Close", action: { model.closePanel() }) {
            Image(systemName: "xmark")
                .font(.system(size: 11, weight: .bold))
                .frame(width: 28, height: 28)
                .background(Color.primary.opacity(0.08), in: Circle())
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
    }

    private var followBlock: some View {
        let notice = showingNotice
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
        ClickControl(helpText: help, action: action) {
            Image(systemName: symbol)
                .font(.system(size: 12, weight: .semibold))
                .frame(width: 28, height: 28)
                .background(Color.primary.opacity(0.08), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
    }

    private var titleText: String {
        model.title.isEmpty ? "Read Aloud" : model.title
    }

    private var readingLine: String {
        DockCopy.readingLine(
            excerpt: model.excerpt,
            title: model.title,
            notice: model.message,
            showingNotice: showingNotice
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
        ClickControl(action: action) {
            Text(title)
                .font(.system(size: 12, weight: .semibold))
                .monospacedDigit()
                .frame(maxWidth: .infinity)
                .frame(height: 28)
                .foregroundStyle(selected ? Color.white : Color.primary)
                .background(selected ? ReadAloudColor.accent : Color.primary.opacity(0.08), in: Capsule())
        }
        .accessibilityAddTraits(selected ? .isSelected : [])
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
    private let frames = FrameAnimator()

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

    var isOnScreen: Bool {
        panel?.isVisible == true
    }

    /// Brings the floating panel forward. A relaunch has no window of its own.
    func bringForward() {
        guard let panel else { return }
        panel.orderFrontRegardless()
        NSApp.activate()
    }

    func setVisible(_ visible: Bool, model: AppModel) {
        keys.isVisible = visible
        if !visible {
            keys.isKey = false
            frames.stop()
        }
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
        // Intrinsic sizing laid the card out at its full height and AppKit
        // centered that tall view in the 44pt pill. Lay out to the panel frame
        // instead, and grow the panel to match.
        host.sizingOptions = []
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

    /// SwiftUI reports the height it laid out. The frame is applied on the
    /// next main-queue turn, outside the layout pass that reported it.
    /// The live frame is what matters: `animator().setFrame` on a borderless
    /// non-key panel drops the change and the next call used to treat it as done.
    func noteContentHeight(_ height: CGFloat) {
        let next = height.isFinite
            ? max(CGFloat(PanelMetrics.pillHeight), height)
            : CGFloat(PanelMetrics.pillHeight)
        contentHeight = next
        guard panel?.isVisible == true else { return }
        scheduleFrameUpdate()
    }

    private var frameUpdateScheduled = false

    private func scheduleFrameUpdate() {
        guard !frameUpdateScheduled else { return }
        frameUpdateScheduled = true
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.frameUpdateScheduled = false
            self.applyScheduledFrame()
        }
    }

    private func applyScheduledFrame() {
        guard let panel, panel.isVisible else { return }
        guard DockPin.needsFrameChange(frameHeight: Double(panel.frame.height), targetHeight: Double(contentHeight))
            || abs(panel.frame.width - CGFloat(PanelMetrics.width)) > 1 else { return }
        let jump = abs(panel.frame.height - contentHeight) > 8
        fit(panel, animated: positioned && jump)
    }

    /// Keeps the left and right edges fixed. Only the height changes, and it
    /// eases unless Reduce Motion is on. Each step calls `setFrame` directly.
    private func fit(_ panel: NSPanel, animated: Bool) {
        let width = CGFloat(PanelMetrics.width)
        let height = max(CGFloat(PanelMetrics.pillHeight), contentHeight)
        let frame = placedFrame(panel: panel, width: width, height: height)
        if !DockPin.needsFrameChange(frameHeight: Double(panel.frame.height), targetHeight: Double(height)),
           abs(panel.frame.width - width) < 1 {
            return
        }
        let reduceMotion = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        frames.start(panel: panel, to: frame, animated: animated && !reduceMotion)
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

/// Eases a panel frame by calling `setFrame` on each tick.
///
/// `animator().setFrame` does not commit on a borderless panel that is not key,
/// so the dock stayed 44pt while the card inside it changed. This type is not
/// isolated to the main actor: the timer fires on the main thread and only
/// touches the panel.
private final class FrameAnimator {
    private weak var panel: NSPanel?
    private var from = NSRect.zero
    private var to = NSRect.zero
    private var began = 0.0
    private var timer: Timer?
    private var destination = NSRect.zero

    func stop() {
        timer?.invalidate()
        timer = nil
    }

    func start(panel: NSPanel, to target: NSRect, animated: Bool) {
        if let timer, timer.isValid, nearly(destination, target), self.panel === panel {
            return
        }
        stop()
        self.panel = panel
        destination = target
        guard animated else {
            panel.setFrame(target, display: true)
            panel.invalidateShadow()
            return
        }
        from = panel.frame
        to = target
        began = CACurrentMediaTime()
        let timer = Timer(timeInterval: 1.0 / 60.0, repeats: true) { [weak self] timer in
            self?.tick(timer)
        }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    private func tick(_ timer: Timer) {
        guard let panel else {
            timer.invalidate()
            self.timer = nil
            return
        }
        let raw = min(1, (CACurrentMediaTime() - began) / PanelMetrics.expandDuration)
        let eased = raw * raw * (3 - 2 * raw)
        let rect = NSRect(
            x: from.minX + (to.minX - from.minX) * eased,
            y: from.minY + (to.minY - from.minY) * eased,
            width: from.width + (to.width - from.width) * eased,
            height: from.height + (to.height - from.height) * eased
        )
        panel.setFrame(rect, display: true)
        if raw >= 1 {
            panel.setFrame(to, display: true)
            panel.invalidateShadow()
            timer.invalidate()
            self.timer = nil
        }
    }

    private func nearly(_ lhs: NSRect, _ rhs: NSRect) -> Bool {
        abs(lhs.height - rhs.height) < 0.5
            && abs(lhs.width - rhs.width) < 0.5
            && abs(lhs.minX - rhs.minX) < 0.5
            && abs(lhs.minY - rhs.minY) < 0.5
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
