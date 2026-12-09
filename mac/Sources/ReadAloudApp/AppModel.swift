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
    @Published var hotkey: Hotkey
    @Published var showsReadAgain = false
    @Published var panelHovered = false
    @Published var isFinished = false
    @Published var accessNotice = false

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
    private var audio: [Int: PreparedAudio] = [:]
    private var loadedIndex: Int?
    private var notice = ""
    private var clock: Timer?
    private var started = false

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
        setBridgeDocument(false)
        guard let text = ClipboardFallback.read() else {
            show("The clipboard has no text.")
            return
        }
        let app = frontApps.target()
        beginReading(text: text, title: "Clipboard", sourceApp: app?.localizedName ?? "")
    }

    /// Replays the text the finished read just spoke, from the first word.
    func readAgain() {
        let text = queue.sourceText
        guard !text.isEmpty else { return }
        let replayTitle = queue.title.isEmpty ? title : queue.title
        let replayApp = queue.sourceApp.isEmpty ? sourceApp : queue.sourceApp
        beginReading(text: text, title: replayTitle, sourceApp: replayApp, prepare: !bridgeDocument)
    }

    func setPanelHovered(_ hovering: Bool) {
        panel.setHovering(hovering, now: Date())
        miniPlayer.noteHover(hovering)
        publish()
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
        cancelFetches()
        audio.removeAll()
        apply(PanelClose.apply(clock: &panel, queue: &queue))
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
        cancelPrefetch()
        let effect = queue.setVoice(value)
        voiceId = queue.voiceId
        Preferences.voiceId = queue.voiceId
        audio = audio.filter { $0.key == queue.index }
        apply(effect)
    }

    func setLanguage(_ value: String) {
        cancelPrefetch()
        let effect = queue.setLanguage(value)
        language = queue.language
        Preferences.language = queue.language
        audio = audio.filter { $0.key == queue.index }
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
        refreshCredentialFlag()
        publish()
    }

    func openSettings() {
        SettingsWindow.show(model: self)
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
        guard credential() != nil else {
            show("Add an xAI API key in Settings to start.")
            return
        }
        guard let app = frontApps.target() else {
            show("Nothing is in front to read.")
            return
        }
        // The page highlight does not need Accessibility. The extension returns
        // the document string, and the Mac player speaks it.
        if BrowserBridge.isChromium(bundleID: app.bundleIdentifier ?? ""),
           let page = await ChromeBridgeClient.shared.prepare() {
            beginReading(
                text: page.text,
                title: page.title.isEmpty ? (app.localizedName ?? "Chrome") : page.title,
                sourceApp: app.localizedName ?? "Chrome",
                prepare: false
            )
            return
        }
        setBridgeDocument(false)
        let trusted = AccessibilityExtractor.isTrusted()
        accessibilityTrusted = trusted
        guard trusted else {
            // The menu is closed when the shortcut fires, so a stored string
            // never reaches the listener. The panel is the surface they can see.
            AccessibilityExtractor.promptForAccess()
            panel.showAccessPrompt()
            show("Allow Read Aloud in System Settings → Privacy & Security → Accessibility, then try again.")
            publish()
            return
        }
        let extracted = await AccessibilityExtractor.extract(app: app)
        if let extracted, !extracted.text.isEmpty {
            beginReading(text: extracted.text, title: extracted.title, sourceApp: extracted.appName)
            return
        }
        if clipboardFallback, let copied = await ClipboardFallback.copySelection() {
            beginReading(text: copied, title: extracted?.title ?? "Selection", sourceApp: app.localizedName ?? "")
            return
        }
        show("Nothing to read in the frontmost window.")
    }

    private func beginReading(text: String, title: String, sourceApp: String, prepare: Bool = true) {
        guard credential() != nil else {
            show("Add an xAI API key in Settings to start.")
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
                show("The reading engine failed.")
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
        switch effect.engine {
        case .stop:
            player.stop()
            loadedIndex = nil
        case .pause:
            player.pause()
        case .play(let index, let fromStart):
            if fromStart || loadedIndex != index {
                startAudio(index)
            } else {
                player.resume()
            }
        case .none:
            break
        }
        publish()
        if queue.status != .error {
            fetch(effect.fetchIndexes)
        }
        syncClock()
    }

    private func startAudio(_ index: Int) {
        guard let prepared = audio[index] else { return }
        do {
            try player.play(data: prepared.data, lead: prepared.lead)
            loadedIndex = index
        } catch {
            let secret = credential() ?? ""
            let effect = queue.fail(
                index: index,
                requestSession: queue.session,
                message: error.localizedDescription,
                secrets: [secret]
            )
            player.pause()
            publish()
            if effect.accepted {
                message = queue.errorMessage
            }
            SafeLog.error(queue.errorMessage, secrets: [secret])
        }
    }

    private func fetch(_ indexes: [Int]) {
        for index in indexes {
            guard tasks[index] == nil, queue.chunks.indices.contains(index) else { continue }
            let chunk = queue.chunks[index]
            let session = queue.session
            let voice = queue.voiceId
            let language = queue.language
            let secret = credential() ?? ""
            guard !secret.isEmpty else {
                show("Add an xAI API key in Settings to start.")
                return
            }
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
                        index: index,
                        session: session,
                        voice: voice,
                        language: language,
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
                    self.receiveFailure(index: index, session: session, error: error, secret: secret)
                }
            }
        }
    }

    private func receive(index: Int, session: Int, voice: String, language: String, audio prepared: PreparedAudio) {
        tasks[index] = nil
        guard session == queue.session else { return }
        let sameVoice = voice == queue.voiceId && language == queue.language
        if !sameVoice && index != queue.index {
            fetch(queue.fetchIndexes)
            return
        }
        audio[index] = prepared
        let effect = queue.supply(index: index, requestSession: session, duration: prepared.duration)
        apply(effect)
    }

    private func receiveFailure(index: Int, session: Int, error: Error, secret: String) {
        tasks[index] = nil
        guard session == queue.session else { return }
        let text = Redactor.publicError(error, secrets: [secret])
        let effect = queue.fail(index: index, requestSession: session, message: text, secrets: [secret])
        if effect.accepted {
            SafeLog.error(queue.errorMessage, secrets: [secret])
        }
        apply(effect)
        if !effect.accepted {
            fetch(queue.fetchIndexes)
        }
    }

    private func chunkEnded() {
        let effect = queue.finishedCurrent()
        apply(effect)
    }

    private func cancelFetches() {
        for task in tasks.values { task.cancel() }
        tasks.removeAll()
    }

    private func cancelPrefetch() {
        for (index, task) in tasks where index != queue.index {
            task.cancel()
            tasks[index] = nil
        }
    }

    private func publish() {
        status = queue.status
        title = queue.title
        sourceApp = queue.sourceApp
        rate = queue.rate
        voiceId = queue.voiceId
        language = queue.language
        chunkLabel = queue.chunkLabel
        let fraction = loadedIndex == queue.index ? player.fraction : 0
        excerpt = followExcerpt(fraction: fraction)
        progress = queue.progress(fraction: fraction)
        timeLeft = queue.timeLeft(fraction: fraction)
        notePanel()
        if panel.mode == .accessPrompt && !notice.isEmpty {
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

    private func refreshClock() {
        guard status == .playing else { return }
        let fraction = player.fraction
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
        if let prepared = audio[queue.index], let time = spokenSynthesisTime(fraction: fraction),
           let sentence = try? ReadingEngine.shared.sentenceText(trackJSON: prepared.trackJSON, time: time),
           !sentence.isEmpty {
            return sentence
        }
        return queue.excerpt(fraction: fraction)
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
            case .hidden, .finished, .accessPrompt:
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
