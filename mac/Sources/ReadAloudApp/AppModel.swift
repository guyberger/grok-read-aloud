import AppKit
import Foundation
import ReadAloudCore

private struct PreparedAudio {
    var data: Data
    var lead: Double
    var duration: Double
    var trackJSON: String
}

/// Menu-bar state. The popover paints from these fields; synthesis, the
/// accessibility walk, and playback all happen off the path that opens it.
@MainActor
final class AppModel: ObservableObject {
    static weak var shared: AppModel?

    @Published var status: PlaybackStatus = .idle
    @Published var title = ""
    @Published var sourceApp = ""
    @Published var excerpt = ""
    @Published var progress = 0.0
    @Published var chunkLabel = "No audio loaded"
    @Published var timeLeft = ""
    @Published var rate: Double
    @Published var voiceId: String
    @Published var language: String
    @Published var voices: [Voice] = VoiceCatalog.fallback
    @Published var message = ""
    @Published var accessibilityTrusted = false
    @Published var clipboardFallback: Bool
    @Published var hasAPIKey = false
    @Published var usingEnvironmentKey = false
    @Published var apiKeyPhase: ApiKeyTestPhase = .idle
    @Published var hotkey: Hotkey
    @Published var showsReadAgain = false
    @Published var panelHovered = false
    @Published var isFinished = false
    @Published var accessNotice = false
    @Published var panelNotice = false
    /// UTF-16 offsets into `excerpt`. Negative when the sentence has no spoken word.
    @Published var spokenWordStart = -1
    @Published var spokenWordEnd = -1

    private var queue: PlaybackQueue
    private var panel = PanelClock()
    /// The current read's text came from the page, so engine indexes can be painted there.
    private var bridgeDocument = false
    private var lastHighlight: TimingSpan?
    private var lingerTimer: Timer?
    private let client = TtsClient()
    private let player = SpeechPlayer()
    private let nowPlaying = NowPlayingController()
    private let miniPlayer = MiniPlayerController()
    let frontApps = FrontAppTracker()
    private var tasks: [Int: Task<Void, Never>] = [:]
    private var ledger = FetchLedger()
    private var readAttempt = ReadAttempt()
    private var audio: [Int: PreparedAudio] = [:]
    private var loadedIndex: Int?
    private var pendingSeek: (index: Int, fraction: Double)?
    /// The duration bar is following the pointer. The playhead clock must not
    /// paint over that position until the scrub is committed.
    private var scrubbing = false
    private var preparingTitle = ""
    private var preparingApp = ""
    private var preparingWatch: Task<Void, Never>?
    private var apiKeyTestGeneration = 0
    private var notice = ""
    private var clock: Timer?
    private var started = false
    /// Holds a fixture still while a screenshot harness is open. Hover and
    /// publish would otherwise replace it with the empty queue.
    private var screenshotLock = false
    private var screenshotCard = false

    init() {
        let rate = Preferences.rate
        let voiceId = Preferences.voiceId
        let language = Preferences.language
        self.rate = rate
        self.voiceId = voiceId
        self.language = language
        self.clipboardFallback = Preferences.clipboardFallback
        self.hotkey = Preferences.hotkey
        queue = PlaybackQueue(rate: rate, voiceId: voiceId, language: language)
        voices = VoiceCatalog.names(for: VoiceCatalog.fallback, ensuring: voiceId)
        Self.shared = self
        refreshCredentialFlag()
        accessibilityTrusted = AccessibilityExtractor.isTrusted()
    }

    func activateServices() {
        guard !started else { return }
        started = true
        frontApps.start()
        player.onEnded = { [weak self] in
            self?.chunkEnded()
        }
        player.onFailure = { [weak self] error in
            self?.reportPlaybackFailure(error)
        }
        player.setRate(rate)
        let readPress: @Sendable () -> Void = {
            Task { @MainActor in
                AppModel.shared?.readHotkeyPressed()
            }
        }
        let pausePress: @Sendable () -> Void = {
            Task { @MainActor in
                AppModel.shared?.pauseHotkeyPressed()
            }
        }
        HotkeyMonitor.shared.start(readHotkey: hotkey, onRead: readPress, onPause: pausePress)
        nowPlaying.install()
        ChromeBridgeClient.shared.start()
        refreshVoices(reportError: false)
    }

    func popoverOpened() {
        accessibilityTrusted = AccessibilityExtractor.isTrusted()
        refreshCredentialFlag()
    }

    func readActiveWindow() {
        Task { await readFrontmost() }
    }

    func readClipboard() {
        _ = readAttempt.start()
        setBridgeDocument(false)
        guard let text = ClipboardFallback.read() else {
            showOnPanel("The clipboard has no text.")
            return
        }
        let app = frontApps.target()
        beginReading(text: text, title: "Clipboard", sourceApp: app?.localizedName ?? "")
    }

    /// Replays the text the finished read just spoke, from the first word.
    func readAgain() {
        _ = readAttempt.start()
        let text = queue.sourceText
        guard !text.isEmpty else { return }
        let replayTitle = queue.title.isEmpty ? title : queue.title
        let replayApp = queue.sourceApp.isEmpty ? sourceApp : queue.sourceApp
        beginReading(text: text, title: replayTitle, sourceApp: replayApp, prepare: !bridgeDocument)
    }

    func setPanelHovered(_ hovering: Bool) {
        if screenshotLock {
            let show = screenshotCard || hovering
            panelHovered = show
            miniPlayer.noteHover(show)
            return
        }
        panel.setHovering(hovering, now: Date())
        miniPlayer.noteHover(hovering)
        publish()
    }

    /// The floating dock's SwiftUI height. The panel is not in Auto Layout, so
    /// this is what actually grows and shrinks the window.
    func noteDockHeight(_ height: CGFloat) {
        miniPlayer.noteContentHeight(height)
    }

    /// Shows the floating player and the menu with sample copy, for screenshots.
    /// It does not start a read or touch the network.
    func presentScreenshotFixture(kind: String) {
        screenshotLock = true
        let failed = kind == "error"
        screenshotCard = kind == "card" || failed
        title = "Weekly review"
        sourceApp = "Notes"
        let sentence = "The pond fills slowly while the wheel turns and the afternoon stays quiet."
        excerpt = sentence
        if let range = sentence.range(of: "wheel"),
           let lower = range.lowerBound.samePosition(in: sentence.utf16),
           let upper = range.upperBound.samePosition(in: sentence.utf16) {
            spokenWordStart = sentence.utf16.distance(from: sentence.utf16.startIndex, to: lower)
            spokenWordEnd = sentence.utf16.distance(from: sentence.utf16.startIndex, to: upper)
        }
        status = failed ? .error : .playing
        message = failed ? "The request failed (500)." : ""
        rate = 1.25
        progress = failed ? 0.42 : 0.36
        chunkLabel = "Part 2 of 6"
        timeLeft = failed ? "" : "about 4 min left"
        showsReadAgain = !failed
        isFinished = false
        accessNotice = false
        panelNotice = false
        panelHovered = screenshotCard
        voices = VoiceCatalog.names(for: VoiceCatalog.fallback, ensuring: voiceId)
        miniPlayer.setVisible(true, model: self)
        miniPlayer.moveToScreenshotOrigin()
    }

    func screenshotPanelPNG() -> Data? {
        miniPlayer.snapshotPNG()
    }

    /// Writes the pill, the open panel, the error state, and the menu in both appearances.
    func writeScreenshotSet(to directory: String) async {
        let root = URL(fileURLWithPath: directory, isDirectory: true)
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let appearances: [(NSAppearance.Name, String)] = [(.aqua, "light"), (.darkAqua, "dark")]
        for (appearance, appearanceName) in appearances {
            NSApp.appearance = NSAppearance(named: appearance)
            ScreenshotMenus.applyAppearance()
            miniPlayer.applyAppearance()
            for kind in ["pill", "card", "error"] {
                presentScreenshotFixture(kind: kind)
                try? await Task.sleep(nanoseconds: 250_000_000)
                if let data = screenshotPanelPNG() {
                    try? data.write(to: root.appendingPathComponent("panel-\(kind)-\(appearanceName).png"))
                }
                if kind == "card", let data = ScreenshotMenus.snapshotPNG() {
                    try? data.write(to: root.appendingPathComponent("menu-\(appearanceName).png"))
                }
            }
        }
    }

    func togglePlayPause() {
        switch status {
        case .playing, .loading:
            pause()
        case .paused:
            resume()
        case .idle, .error:
            readActiveWindow()
        }
    }

    func pause() {
        // Nothing is playing yet. Pause cancels the lookup instead of waiting it out.
        if panel.mode == .preparing {
            closePanel()
            return
        }
        apply(queue.pause())
    }

    func resume() {
        apply(queue.resume())
    }

    func resumeFromRemote() {
        if status == .paused { resume() }
    }

    func stop() {
        closePanel()
    }

    /// Stops the current read and hides the panel. The next read shows it again.
    func closePanel() {
        _ = readAttempt.start()
        cancelFetches()
        audio.removeAll()
        pendingSeek = nil
        scrubbing = false
        apply(PanelClose.apply(clock: &panel, queue: &queue))
    }

    /// The bar follows the pointer. The audio moves when the scrub ends.
    func previewJump(progress value: Double) {
        guard ClickToJump.isActive(status: status) else { return }
        scrubbing = true
        progress = min(0.999, max(0, value))
    }

    /// Click-to-jump. Ignored unless the read is loading or playing.
    func jumpTo(progress value: Double) {
        scrubbing = false
        let effect = queue.seek(toProgress: value)
        guard effect.accepted else { return }
        apply(effect)
    }

    func next() {
        apply(queue.nextChunk())
    }

    func previous() {
        apply(queue.previousChunk())
    }

    func setRate(_ value: Double) {
        let effect = queue.setRate(value)
        rate = queue.rate
        Preferences.rate = queue.rate
        player.setRate(queue.rate)
        apply(effect)
    }

    func setVoice(_ value: String) {
        retargetVoice {
            let effect = queue.setVoice(value)
            voiceId = queue.voiceId
            Preferences.voiceId = queue.voiceId
            return effect
        }
    }

    func setLanguage(_ value: String) {
        retargetVoice {
            let effect = queue.setLanguage(value)
            language = queue.language
            Preferences.language = queue.language
            return effect
        }
    }

    /// Audio already in hand keeps its voice. A request that has not arrived is
    /// cancelled, so the late response cannot start the old voice.
    private func retargetVoice(_ change: () -> QueueEffect) {
        let keepCurrent = queue.available.contains(queue.index)
        if keepCurrent {
            cancelPrefetch()
        } else {
            cancelFetches()
            audio.removeAll()
        }
        let effect = change()
        if keepCurrent {
            audio = audio.filter { $0.key == queue.index }
        }
        apply(effect)
    }

    func setClipboardFallback(_ enabled: Bool) {
        clipboardFallback = enabled
        Preferences.clipboardFallback = enabled
    }

    func setHotkey(_ value: Hotkey) {
        if value.isOptionSpace {
            show("Option+Space is left unused. Pick another shortcut.")
            return
        }
        if value == .pause {
            show("Option+Shift+P pauses and resumes. Pick another shortcut to start a read.")
            return
        }
        hotkey = value
        Preferences.hotkey = value
        HotkeyMonitor.shared.update(value)
    }

    func saveAPIKey(_ value: String) {
        do {
            try KeychainStore.save(value)
            notice = ""
            refreshCredentialFlag()
            publish()
            refreshVoices(reportError: false)
        } catch {
            show(error.localizedDescription)
        }
    }

    func removeAPIKey() {
        KeychainStore.delete()
        apiKeyTestGeneration += 1
        apiKeyPhase = .idle
        refreshCredentialFlag()
        publish()
    }

    /// Checks the typed key, or the saved one when the field is empty.
    /// The key is sent once and never stored in `apiKeyPhase` or the log.
    func testAPIKey(_ typed: String) {
        apiKeyTestGeneration += 1
        let generation = apiKeyTestGeneration
        let decision = ApiKeyTest.start(typedKey: typed, savedKey: credential())
        apiKeyPhase = decision.phase
        guard let key = decision.key else { return }
        Task { [weak self] in
            guard let self else { return }
            do {
                _ = try await self.client.listVoices(apiKey: key)
                guard self.apiKeyTestGeneration == generation else { return }
                self.apiKeyPhase = ApiKeyTest.finish(error: nil, secrets: [key])
            } catch is CancellationError {
                return
            } catch {
                guard self.apiKeyTestGeneration == generation else { return }
                let text = Redactor.publicError(error, secrets: [key])
                self.apiKeyPhase = ApiKeyTest.finish(error: error, secrets: [key])
                SafeLog.error(text, secrets: [key])
            }
        }
    }

    func openSettings() {
        SettingsWindow.show(model: self)
    }

    /// A relaunch of an app that is already running. The menu bar opens when
    /// its status item can take a click. Otherwise the floating panel (when a
    /// read is up) or settings is brought forward.
    func handleReopen(hasVisibleWindows: Bool) {
        let panelUp = miniPlayer.isOnScreen || panel.isVisible
        var request = AppReopen.request(
            hasVisibleWindows: hasVisibleWindows,
            panelVisible: panelUp,
            settingsVisible: SettingsWindow.isVisible,
            menuBarReachable: MenuBarOpener.isReachable()
        )
        if request.activate {
            NSApp.activate()
        }
        if request.openMenuBar {
            if MenuBarOpener.open() {
                return
            }
            request = AppReopen.afterMenuBarMiss()
        }
        if request.showPanel {
            if panel.isVisible {
                miniPlayer.setVisible(true, model: self)
            }
            miniPlayer.bringForward()
        }
        if request.showSettings {
            openSettings()
        }
    }

    func requestAccessibility() {
        AccessibilityExtractor.promptForAccess()
        accessibilityTrusted = AccessibilityExtractor.isTrusted()
    }

    func refreshVoices(reportError: Bool) {
        guard let secret = credential() else { return }
        Task { [weak self] in
            guard let self else { return }
            do {
                let live = try await self.client.listVoices(apiKey: secret)
                if !live.isEmpty {
                    self.voices = VoiceCatalog.names(for: live, ensuring: self.voiceId)
                }
            } catch is CancellationError {
                return
            } catch {
                let text = Redactor.publicError(error, secrets: [secret])
                if reportError { self.show(text) }
                SafeLog.error(text, secrets: [secret])
            }
        }
    }

    /// Option+Shift+R. Always reads the current selection or focus, replacing a read already going.
    func readHotkeyPressed() {
        switch HotkeyRouting.route(.read, status: status) {
        case .startRead:
            readActiveWindow()
        case .pause, .resume, .none:
            break
        }
    }

    /// Option+Shift+P. Pauses or resumes. It does not start a read.
    func pauseHotkeyPressed() {
        switch HotkeyRouting.route(.pauseResume, status: status) {
        case .pause:
            pause()
        case .resume:
            resume()
        case .startRead, .none:
            break
        }
    }

    private func readFrontmost() async {
        let token = readAttempt.start()
        guard credential() != nil else {
            showOnPanel("Add an xAI API key in Settings to start.")
            return
        }
        guard let app = frontApps.target() else {
            showOnPanel("Nothing is in front to read.")
            return
        }
        let appName = app.localizedName ?? ""
        beginPreparing(title: appName.isEmpty ? "Read Aloud" : appName, sourceApp: appName)
        await Task.yield()
        guard readAttempt.isCurrent(token) else { return }
        // The page highlight does not need Accessibility. The extension returns
        // the document string, and the Mac player speaks it.
        if BrowserBridge.isChromium(bundleID: app.bundleIdentifier ?? ""),
           let page = await ChromeBridgeClient.shared.prepare() {
            guard readAttempt.isCurrent(token) else { return }
            beginReading(
                text: page.text,
                title: page.title.isEmpty ? (appName.isEmpty ? "Chrome" : appName) : page.title,
                sourceApp: appName.isEmpty ? "Chrome" : appName,
                prepare: false
            )
            return
        }
        guard readAttempt.isCurrent(token) else { return }
        setBridgeDocument(false)
        let trusted = AccessibilityExtractor.isTrusted()
        accessibilityTrusted = trusted
        guard trusted else {
            guard readAttempt.isCurrent(token) else { return }
            // The menu is closed when the shortcut fires, so a stored string
            // never reaches the listener. The panel is the surface they can see.
            AccessibilityExtractor.promptForAccess()
            panel.showAccessPrompt()
            show("Allow Read Aloud in System Settings → Privacy & Security → Accessibility, then try again.")
            publish()
            return
        }
        let extracted = await AccessibilityExtractor.extract(app: app)
        guard readAttempt.isCurrent(token) else { return }
        if let extracted, !extracted.text.isEmpty {
            beginReading(text: extracted.text, title: extracted.title, sourceApp: extracted.appName)
            return
        }
        if clipboardFallback, let copied = await ClipboardFallback.copySelection() {
            guard readAttempt.isCurrent(token) else { return }
            beginReading(text: copied, title: extracted?.title ?? "Selection", sourceApp: appName)
            return
        }
        showOnPanel("Nothing to read in the frontmost window.")
    }

    private func beginReading(text: String, title: String, sourceApp: String, prepare: Bool = true) {
        guard credential() != nil else {
            showOnPanel("Add an xAI API key in Settings to start.")
            return
        }
        if prepare {
            setBridgeDocument(false)
        } else {
            setBridgeDocument(true)
        }
        let spoken: String
        if prepare {
            do {
                spoken = try ReadingEngine.shared.prepareText(text)
            } catch {
                showOnPanel("The reading engine failed.")
                return
            }
        } else {
            // The extension already produced the document string. Preparing it
            // again would move the indexes the highlight paints.
            spoken = text
        }
        notice = ""
        cancelFetches()
        audio.removeAll()
        loadedIndex = nil
        let effect = queue.start(text: spoken, title: title, sourceApp: sourceApp)
        apply(effect)
    }

    private func apply(_ effect: QueueEffect) {
        if let fraction = effect.seekFraction {
            pendingSeek = (queue.index, fraction)
        }
        switch effect.engine {
        case .stop:
            player.stop()
            loadedIndex = nil
        case .pause:
            if PlaybackSilence.stopsEngine(engine: .pause, status: queue.status) {
                player.stop()
                loadedIndex = nil
            } else {
                player.pause()
            }
        case .play(let index, let fromStart):
            let restart = fromStart || loadedIndex != index || pendingSeek?.index == index
            if restart {
                startAudio(index)
            } else {
                pendingSeek = nil
                player.resume()
            }
        case .none:
            if let pending = pendingSeek, pending.index == queue.index, player.hasListeningAudio {
                player.seek(to: pending.fraction)
                pendingSeek = nil
            }
        }
        publish()
        if queue.status != .error {
            fetch(effect.fetchIndexes)
        }
        syncClock()
    }

    private func startAudio(_ index: Int) {
        guard let prepared = audio[index] else { return }
        let fraction = pendingSeek?.index == index ? pendingSeek?.fraction ?? 0 : 0
        pendingSeek = nil
        do {
            try player.play(data: prepared.data, lead: prepared.lead, fromFraction: fraction)
            loadedIndex = index
        } catch {
            let secret = credential() ?? ""
            let effect = queue.fail(
                index: index,
                requestSession: queue.session,
                message: error.localizedDescription,
                secrets: [secret]
            )
            player.stop()
            loadedIndex = nil
            publish()
            if effect.accepted {
                message = queue.errorMessage
            }
            SafeLog.error(queue.errorMessage, secrets: [secret])
        }
    }

    /// A rate change, a seek, or a device change failed after audio had
    /// already started. `play` reports through `startAudio` instead.
    private func reportPlaybackFailure(_ error: Error) {
        let secret = credential() ?? ""
        let effect = queue.fail(
            index: queue.index,
            requestSession: queue.session,
            message: error.localizedDescription,
            secrets: [secret]
        )
        player.stop()
        loadedIndex = nil
        publish()
        if effect.accepted {
            message = queue.errorMessage
        }
        SafeLog.error(queue.errorMessage, secrets: [secret])
    }

    private func fetch(_ indexes: [Int]) {
        for index in indexes {
            guard !ledger.isOpen(index), queue.chunks.indices.contains(index) else { continue }
            let chunk = queue.chunks[index]
            let session = queue.session
            let voice = queue.voiceId
            let language = queue.language
            let secret = credential() ?? ""
            guard !secret.isEmpty else {
                showOnPanel("Add an xAI API key in Settings to start.")
                return
            }
            let ticket = ledger.issue(index: index, session: session, voiceId: voice, language: language)
            tasks[index] = Task { [weak self] in
                guard let self else { return }
                do {
                    let synthesis = try await self.client.synthesizeWithRetry(
                        apiKey: secret,
                        text: chunk.submission,
                        voiceId: voice,
                        language: language
                    )
                    let prepared = try ReadingEngine.shared.prepare(
                        submission: chunk.submission,
                        context: chunk.context,
                        graphChars: synthesis.graphChars,
                        graphTimes: synthesis.graphTimes,
                        duration: synthesis.duration,
                        globalStart: chunk.start
                    )
                    let spoken = prepared.duration > 0 ? prepared.duration : max(0, synthesis.duration - prepared.lead)
                    self.receive(
                        ticket: ticket,
                        audio: PreparedAudio(
                            data: synthesis.audio,
                            lead: prepared.lead,
                            duration: spoken,
                            trackJSON: prepared.trackJSON
                        )
                    )
                } catch is CancellationError {
                    return
                } catch {
                    self.receiveFailure(ticket: ticket, error: error, secret: secret)
                }
            }
        }
    }

    private func receive(ticket: FetchTicket, audio prepared: PreparedAudio) {
        switch ledger.arrive(ticket, session: queue.session, voiceId: queue.voiceId, language: queue.language) {
        case .stale:
            return
        case .supersededVoice:
            tasks[ticket.index] = nil
            fetch(queue.fetchIndexes)
            return
        case .accept:
            tasks[ticket.index] = nil
            audio[ticket.index] = prepared
            let effect = queue.supply(index: ticket.index, requestSession: ticket.session, duration: prepared.duration)
            apply(effect)
        }
    }

    private func receiveFailure(ticket: FetchTicket, error: Error, secret: String) {
        let arrival = ledger.arrive(ticket, session: queue.session, voiceId: queue.voiceId, language: queue.language)
        switch arrival {
        case .stale:
            return
        case .supersededVoice:
            tasks[ticket.index] = nil
            fetch(queue.fetchIndexes)
        case .accept:
            tasks[ticket.index] = nil
            let text = Redactor.publicError(error, secrets: [secret])
            let effect = queue.fail(index: ticket.index, requestSession: ticket.session, message: text, secrets: [secret])
            if effect.accepted {
                SafeLog.error(queue.errorMessage, secrets: [secret])
            }
            apply(effect)
            if !effect.accepted {
                fetch(queue.fetchIndexes)
            }
        }
    }

    private func chunkEnded() {
        let effect = queue.finishedCurrent()
        apply(effect)
    }

    private func cancelFetches() {
        for task in tasks.values { task.cancel() }
        tasks.removeAll()
        ledger.cancelAll()
    }

    private func cancelPrefetch() {
        for (index, task) in tasks where index != queue.index {
            task.cancel()
            tasks[index] = nil
        }
        ledger.cancelExcept(queue.index)
    }

    private func publish() {
        if ReadSurface.keepsPreparingPlaceholder(mode: panel.mode, status: queue.status) {
            publishPreparing()
            return
        }
        preparingWatch?.cancel()
        preparingWatch = nil
        status = queue.status
        title = queue.title
        sourceApp = queue.sourceApp
        rate = queue.rate
        voiceId = queue.voiceId
        language = queue.language
        chunkLabel = queue.chunkLabel
        let fraction = displayedFraction()
        excerpt = followExcerpt(fraction: fraction)
        if !scrubbing {
            progress = queue.progress(fraction: fraction)
        }
        timeLeft = queue.timeLeft(fraction: fraction)
        notePanel()
        if panel.mode == .accessPrompt && !notice.isEmpty {
            message = notice
        } else if panel.mode == .notice && !notice.isEmpty {
            message = notice
        } else {
            message = queue.errorMessage.isEmpty ? notice : queue.errorMessage
        }
        if bridgeDocument && queue.status == .idle {
            setBridgeDocument(false)
        }
        let replaying = panel.mode == .live || panel.mode == .finished
        showsReadAgain = replaying && !queue.sourceText.isEmpty
        panelHovered = panel.hovering
        isFinished = panel.mode == .finished
        accessNotice = panel.mode == .accessPrompt
        panelNotice = panel.mode == .notice
        miniPlayer.setVisible(panel.isVisible, model: self)
        syncLingerTimer()
        let sourceDuration = queue.durations[queue.index] ?? 0
        let wall = sourceDuration > 0 ? sourceDuration / max(queue.rate, 0.01) : 0
        nowPlaying.update(
            title: title,
            appName: sourceApp,
            status: status,
            fraction: fraction,
            duration: wall > 0 ? wall : nil
        )
    }

    private func displayedFraction() -> Double {
        let pending = pendingSeek?.index == queue.index ? pendingSeek?.fraction : nil
        return DockProgress.displayed(
            playhead: player.fraction,
            pending: pending,
            playheadReady: loadedIndex == queue.index
        )
    }

    private func refreshClock() {
        guard status == .playing, !scrubbing else { return }
        let fraction = displayedFraction()
        excerpt = followExcerpt(fraction: fraction)
        forwardHighlight(fraction: fraction)
        progress = queue.progress(fraction: fraction)
        timeLeft = queue.timeLeft(fraction: fraction)
        let sourceDuration = queue.durations[queue.index] ?? 0
        let wall = sourceDuration > 0 ? sourceDuration / max(queue.rate, 0.01) : 0
        nowPlaying.update(
            title: title,
            appName: sourceApp,
            status: status,
            fraction: fraction,
            duration: wall > 0 ? wall : nil
        )
    }

    /// The sentence the shared timings say is being spoken. Before those
    /// timings exist, the chunk's own sentences stand in.
    /// Synthesis time for the spoken audio: the playhead as a fraction of the
    /// track's 1× duration. The panel and the highlight both use this, which
    /// is the clock `wordAt` and `sentenceAt` expect. Zero is the first spoken
    /// sample, after the lead-in the player already skipped.
    private func spokenSynthesisTime(fraction: Double) -> Double? {
        guard let prepared = audio[queue.index], !prepared.trackJSON.isEmpty, prepared.duration > 0 else {
            return nil
        }
        return fraction * prepared.duration
    }

    private func followExcerpt(fraction: Double) -> String {
        guard let prepared = audio[queue.index], let time = spokenSynthesisTime(fraction: fraction),
              let sentence = try? ReadingEngine.shared.sentenceSpan(trackJSON: prepared.trackJSON, time: time),
              !sentence.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            spokenWordStart = -1
            spokenWordEnd = -1
            return queue.excerpt(fraction: fraction)
        }
        let word = try? ReadingEngine.shared.wordSpan(trackJSON: prepared.trackJSON, time: time)
        let line = SpokenWord.line(sentence: sentence, word: word)
        if let start = line.wordStart, let end = line.wordEnd {
            spokenWordStart = start
            spokenWordEnd = end
        } else {
            spokenWordStart = -1
            spokenWordEnd = -1
        }
        return line.text
    }

    /// Paint the word `wordAt` returns. The span is the engine's. This does
    /// not estimate one.
    private func forwardHighlight(fraction: Double) {
        guard bridgeDocument, let prepared = audio[queue.index],
              let time = spokenSynthesisTime(fraction: fraction),
              let word = try? ReadingEngine.shared.wordSpan(trackJSON: prepared.trackJSON, time: time) else {
            return
        }
        if word.start == lastHighlight?.start && word.end == lastHighlight?.end { return }
        let sentence = try? ReadingEngine.shared.sentenceSpan(trackJSON: prepared.trackJSON, time: time)
        lastHighlight = word
        ChromeBridgeClient.shared.highlight(
            wordStart: word.start,
            wordEnd: word.end,
            sentenceStart: sentence?.start ?? word.start,
            sentenceEnd: sentence?.end ?? word.end
        )
    }

    private func setBridgeDocument(_ enabled: Bool) {
        let restarting = enabled && bridgeDocument
        let leaving = bridgeDocument && !enabled
        if restarting || leaving {
            lastHighlight = nil
            ChromeBridgeClient.shared.clear()
        }
        bridgeDocument = enabled
    }

    private func syncClock() {
        if status == .playing {
            guard clock == nil else { return }
            let timer = Timer(timeInterval: 0.1, repeats: true) { _ in
                Task { @MainActor in
                    AppModel.shared?.refreshClock()
                }
            }
            RunLoop.main.add(timer, forMode: .common)
            clock = timer
        } else {
            clock?.invalidate()
            clock = nil
        }
    }

    private func notePanel() {
        switch status {
        case .loading, .playing, .paused:
            panel.readingStarted()
        case .error:
            // An access prompt stays up until a read starts or the listener dismisses it.
            if panel.mode != .accessPrompt {
                panel.readingStarted()
            }
        case .idle:
            switch panel.mode {
            case .hidden, .finished, .accessPrompt, .notice, .preparing:
                break
            case .live:
                if !queue.chunks.isEmpty && !queue.sourceText.isEmpty {
                    panel.readingFinished(now: Date())
                } else {
                    panel.stopped()
                }
            }
        }
    }

    /// The panel is up before the page lookup. Publish must not replace it with the idle queue.
    private func publishPreparing() {
        status = .loading
        title = preparingTitle
        sourceApp = preparingApp
        excerpt = ReadSurface.preparingExcerpt
        message = ""
        progress = 0
        chunkLabel = ReadSurface.preparingLabel
        timeLeft = ""
        showsReadAgain = false
        panelHovered = panel.hovering
        isFinished = false
        accessNotice = false
        panelNotice = false
        spokenWordStart = -1
        spokenWordEnd = -1
        miniPlayer.setVisible(true, model: self)
        syncLingerTimer()
        nowPlaying.update(
            title: preparingTitle,
            appName: preparingApp,
            status: .loading,
            fraction: 0,
            duration: nil
        )
    }

    /// Stops the current audio and shows the pill while the front window is read.
    private func beginPreparing(title: String, sourceApp: String) {
        cancelFetches()
        audio.removeAll()
        loadedIndex = nil
        pendingSeek = nil
        scrubbing = false
        player.stop()
        _ = queue.stop()
        preparingTitle = title
        preparingApp = sourceApp
        notice = ""
        panel.beginPreparing()
        publish()
        armPreparingWatch()
    }

    /// A lookup that never returns used to leave the dock on "Reading…" with no audio and no error.
    private func armPreparingWatch() {
        preparingWatch?.cancel()
        preparingWatch = Task { [weak self] in
            let seconds = ReadSurface.lookupTimeoutSeconds
            try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
            guard let self, self.panel.mode == .preparing else { return }
            self.showOnPanel(ReadSurface.lookupTimeoutMessage)
        }
    }

    private func showOnPanel(_ text: String) {
        notice = text
        panel.showNotice()
        publish()
    }

    private func syncLingerTimer() {
        lingerTimer?.invalidate()
        lingerTimer = nil
        guard panel.mode == .finished, !panel.hovering, let deadline = panel.deadline else { return }
        let delay = max(deadline.timeIntervalSinceNow, 0.01)
        let timer = Timer(timeInterval: delay, repeats: false) { _ in
            Task { @MainActor in
                AppModel.shared?.lingerFired()
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        lingerTimer = timer
    }

    private func lingerFired() {
        guard panel.tick(now: Date()) else { return }
        publish()
    }

    private func show(_ text: String) {
        notice = text
        message = text
    }

    private func credential() -> String? {
        if let key = KeychainStore.read() { return key }
        let environment = ProcessInfo.processInfo.environment["XAI_API_KEY"]?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if let environment, !environment.isEmpty { return environment }
        return nil
    }

    private func refreshCredentialFlag() {
        let keychain = KeychainStore.read() != nil
        let environment = ProcessInfo.processInfo.environment["XAI_API_KEY"]?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let hasEnvironment = environment?.isEmpty == false
        hasAPIKey = keychain || hasEnvironment
        usingEnvironmentKey = !keychain && hasEnvironment
    }
}

enum RateLabel {
    static func text(_ rate: Double) -> String {
        var value = String(format: "%.2f", rate)
        while value.contains(".") && (value.hasSuffix("0") || value.hasSuffix(".")) {
            value.removeLast()
        }
        return value + "×"
    }
}
