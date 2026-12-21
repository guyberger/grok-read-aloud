import Foundation

/// What the player should do after a queue transition.
public enum QueueEngine: Equatable, Sendable {
    case none
    case stop
    case pause
    /// `fromStart` is false when resuming a chunk the engine already holds.
    case play(index: Int, fromStart: Bool)
}

public struct QueueEffect: Equatable, Sendable {
    public var accepted: Bool
    public var engine: QueueEngine
    /// Chunk indexes that still need audio: the current one and the next two,
    /// skipping anything already in hand.
    public var fetchIndexes: [Int]
    /// Where to start inside the current chunk, when a click moved the playhead.
    public var seekFraction: Double?

    public init(accepted: Bool, engine: QueueEngine, fetchIndexes: [Int], seekFraction: Double? = nil) {
        self.accepted = accepted
        self.engine = engine
        self.fetchIndexes = fetchIndexes
        self.seekFraction = seekFraction
    }

    static let ignored = QueueEffect(accepted: false, engine: .none, fetchIndexes: [])
}

/// The read: chunk list, playhead, and which audio to fetch next.
///
/// The transport decides the status. This type decides which chunk that status
/// is about, and keeps the next one or two chunks requested so the join does
/// not wait on the network. Speed changes the player only; the API is always
/// asked for 1× audio, matching the extension.
public struct PlaybackQueue: Equatable, Sendable {
    public static let prefetchAhead = 2
    public static let minimumRate = 0.75
    public static let maximumRate = 2.5
    /// Tappable speeds on the floating panel. The slider still covers the full range.
    public static let speedPresets: [Double] = [1, 1.25, 1.5, 1.75, 2]

    public private(set) var transport = PlaybackTransport()
    public private(set) var session = 0
    public private(set) var title = ""
    public private(set) var sourceApp = ""
    public private(set) var chunks: [SpeechChunk] = []
    /// The text this read started from. A finished read keeps it so Read again
    /// can replay the same words. Stop clears it.
    public private(set) var sourceText = ""
    public private(set) var index = 0
    public private(set) var rate = 1.0
    public private(set) var voiceId = VoiceCatalog.default
    public private(set) var language = VoiceCatalog.defaultLanguage
    public private(set) var errorMessage = ""
    public private(set) var available: Set<Int> = []
    public private(set) var durations: [Int: Double] = [:]
    /// Prefetch failures, so a chunk that failed ahead of the playhead is not
    /// requested again until the playhead actually reaches it.
    public private(set) var prefetchFailures: Set<Int> = []

    public init(
        rate: Double = 1,
        voiceId: String = VoiceCatalog.default,
        language: String = VoiceCatalog.defaultLanguage
    ) {
        self.rate = Self.clampRate(rate)
        self.voiceId = voiceId.isEmpty ? VoiceCatalog.default : voiceId
        self.language = language.isEmpty ? VoiceCatalog.defaultLanguage : language
    }

    public var status: PlaybackStatus { transport.state.status }
    public var generation: Int { transport.state.generation }
    public var held: Bool { transport.state.held }
    public var audible: Bool { transport.state.audible }

    public var fetchIndexes: [Int] {
        guard status == .loading || status == .playing || status == .paused else { return [] }
        guard !chunks.isEmpty else { return [] }
        let upper = min(chunks.count - 1, index + Self.prefetchAhead)
        guard index <= upper else { return [] }
        return (index...upper).filter { candidate in
            if available.contains(candidate) { return false }
            if candidate != index && prefetchFailures.contains(candidate) { return false }
            return true
        }
    }

    public var chunkLabel: String {
        guard !chunks.isEmpty else { return "No audio loaded" }
        return "Part \(index + 1) of \(chunks.count)"
    }

    public static func clampRate(_ value: Double) -> Double {
        let clamped = min(maximumRate, max(minimumRate, value))
        return (clamped * 20).rounded() / 20
    }

    /// Whether a preset chip should draw as the current speed.
    /// A slider value between presets matches none of them.
    public static func presetIsCurrent(_ preset: Double, rate: Double) -> Bool {
        abs(preset - rate) < 0.001
    }

    public mutating func start(text: String, title: String, sourceApp: String, chunkChars: Int = Chunker.defaultChunkChars) -> QueueEffect {
        session += 1
        _ = transport.dispatch(.stop)
        _ = transport.dispatch(.commit)
        self.title = title
        self.sourceApp = sourceApp
        sourceText = text
        errorMessage = ""
        available = []
        durations = [:]
        prefetchFailures = []
        index = 0
        do {
            chunks = try ReadingEngine.shared.plan(
                text: text,
                maxChars: chunkChars,
                firstChars: Chunker.firstChunkChars
            )
        } catch {
            chunks = []
            errorMessage = "The reading engine failed."
            _ = transport.dispatch(.fail(generation: transport.state.generation))
            return QueueEffect(accepted: true, engine: .stop, fetchIndexes: [])
        }
        guard !chunks.isEmpty else {
            errorMessage = "Nothing to read."
            _ = transport.dispatch(.fail(generation: transport.state.generation))
            return QueueEffect(accepted: true, engine: .stop, fetchIndexes: [])
        }
        _ = transport.dispatch(.load)
        return QueueEffect(accepted: true, engine: .stop, fetchIndexes: fetchIndexes)
    }

    public mutating func pause() -> QueueEffect {
        let outcome = transport.dispatch(.pause)
        return QueueEffect(accepted: outcome.accepted, engine: map(outcome.engine), fetchIndexes: fetchIndexes)
    }

    public mutating func resume() -> QueueEffect {
        let outcome = transport.dispatch(.resume)
        let engine: QueueEngine
        if outcome.engine == .play {
            engine = .play(index: index, fromStart: false)
        } else {
            engine = map(outcome.engine)
        }
        return QueueEffect(accepted: outcome.accepted, engine: engine, fetchIndexes: fetchIndexes)
    }

    public mutating func stop() -> QueueEffect {
        session += 1
        let outcome = transport.dispatch(.stop)
        chunks = []
        index = 0
        available = []
        durations = [:]
        prefetchFailures = []
        errorMessage = ""
        title = ""
        sourceApp = ""
        sourceText = ""
        return QueueEffect(accepted: outcome.accepted, engine: .stop, fetchIndexes: [])
    }

    public mutating func nextChunk() -> QueueEffect {
        skip(1)
    }

    public mutating func previousChunk() -> QueueEffect {
        skip(-1)
    }

    public mutating func setRate(_ value: Double) -> QueueEffect {
        rate = Self.clampRate(value)
        _ = transport.dispatch(.rate)
        return QueueEffect(accepted: true, engine: .none, fetchIndexes: fetchIndexes)
    }

    /// The chunk already in flight keeps the voice it was asked in. Prefetched
    /// audio was asked in the old voice, so it is dropped and fetched again.
    public mutating func setVoice(_ value: String) -> QueueEffect {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return .ignored }
        voiceId = trimmed
        _ = transport.dispatch(.voice)
        dropPrefetch()
        return QueueEffect(accepted: true, engine: .none, fetchIndexes: fetchIndexes)
    }

    public mutating func setLanguage(_ value: String) -> QueueEffect {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return .ignored }
        language = trimmed
        _ = transport.dispatch(.voice)
        dropPrefetch()
        return QueueEffect(accepted: true, engine: .none, fetchIndexes: fetchIndexes)
    }

    /// Audio for `index` arrived from a fetch tagged with `requestSession`.
    ///
    /// A prefetch issued before a jump is still usable. Playback starts only
    /// when `index` is the chunk the listener is waiting on.
    public mutating func supply(index: Int, requestSession: Int, duration: Double) -> QueueEffect {
        guard requestSession == session, chunks.indices.contains(index) else { return .ignored }
        available.insert(index)
        if duration > 0 { durations[index] = duration }
        prefetchFailures.remove(index)
        guard index == self.index else {
            return QueueEffect(accepted: true, engine: .none, fetchIndexes: fetchIndexes)
        }
        let outcome = transport.dispatch(.chunkReady(generation: transport.state.generation))
        let engine: QueueEngine = outcome.engine == .play ? .play(index: index, fromStart: true) : .none
        return QueueEffect(accepted: outcome.accepted, engine: engine, fetchIndexes: fetchIndexes)
    }

    /// A failed fetch. Only the current chunk puts the read into an error;
    /// a prefetch failure waits and tries again when the playhead arrives.
    public mutating func fail(index: Int, requestSession: Int, message: String, secrets: [String] = []) -> QueueEffect {
        guard requestSession == session else { return .ignored }
        guard index == self.index else {
            if chunks.indices.contains(index) { prefetchFailures.insert(index) }
            return QueueEffect(accepted: false, engine: .none, fetchIndexes: fetchIndexes)
        }
        let outcome = transport.dispatch(.fail(generation: transport.state.generation))
        if outcome.accepted {
            errorMessage = Redactor.publicMessage(message, status: 0, secrets: secrets)
        }
        return QueueEffect(accepted: outcome.accepted, engine: map(outcome.engine), fetchIndexes: [])
    }

    /// The current chunk's audio ran out.
    ///
    /// A pause that lands in the gap after the buffer ends still advances.
    /// Leaving that pause ignored resumes a buffer that will never start again.
    public mutating func finishedCurrent() -> QueueEffect {
        let endedWhileHeld = status == .paused && held
        guard status == .playing || endedWhileHeld else { return .ignored }
        guard index + 1 < chunks.count else {
            _ = transport.dispatch(.finish)
            return QueueEffect(accepted: true, engine: .stop, fetchIndexes: [])
        }
        index += 1
        prefetchFailures.remove(index)
        if endedWhileHeld {
            if !available.contains(index) {
                _ = transport.dispatch(.load)
            }
            return QueueEffect(accepted: true, engine: .stop, fetchIndexes: fetchIndexes)
        }
        if available.contains(index) {
            return QueueEffect(accepted: true, engine: .play(index: index, fromStart: true), fetchIndexes: fetchIndexes)
        }
        _ = transport.dispatch(.load)
        return QueueEffect(accepted: true, engine: .stop, fetchIndexes: fetchIndexes)
    }

    /// Moves the playhead to `progress` of the whole read. Only while loading or playing.
    public mutating func seek(toProgress progress: Double) -> QueueEffect {
        guard ClickToJump.isActive(status: status) else { return .ignored }
        guard !chunks.isEmpty else { return .ignored }
        let clamped = min(0.999, max(0, progress))
        let scaled = clamped * Double(chunks.count)
        let target = min(chunks.count - 1, Int(scaled))
        let local = min(0.999, max(0, scaled - Double(target)))
        if target == index {
            return QueueEffect(accepted: true, engine: .none, fetchIndexes: fetchIndexes, seekFraction: local)
        }
        index = target
        prefetchFailures.remove(target)
        _ = transport.dispatch(.jump)
        if available.contains(target) {
            let outcome = transport.dispatch(.chunkReady(generation: transport.state.generation))
            let engine: QueueEngine = outcome.engine == .play ? .play(index: target, fromStart: true) : .stop
            return QueueEffect(accepted: true, engine: engine, fetchIndexes: fetchIndexes, seekFraction: local)
        }
        return QueueEffect(accepted: true, engine: .stop, fetchIndexes: fetchIndexes, seekFraction: local)
    }

    /// The sentence the follow-along panel shows for `fraction` of the current chunk.
    public func excerpt(fraction: Double) -> String {
        guard chunks.indices.contains(index) else { return "" }
        let text = chunks[index].text.trimmingCharacters(in: .whitespacesAndNewlines)
        let parts = (try? ReadingEngine.shared.sentences(in: text)) ?? []
        guard !parts.isEmpty else { return text }
        let clamped = min(0.999, max(0, fraction))
        let which = min(parts.count - 1, Int(clamped * Double(parts.count)))
        return parts[which]
    }

    public func progress(fraction: Double) -> Double {
        guard !chunks.isEmpty else { return 0 }
        let clamped = min(1, max(0, fraction))
        return min(1, (Double(index) + clamped) / Double(chunks.count))
    }

    /// Seconds of listening left, or nil before the first chunk's duration is known.
    public func remainingSeconds(fraction: Double) -> Double? {
        guard status == .loading || status == .playing || status == .paused else { return nil }
        guard chunks.indices.contains(index) else { return nil }
        guard let pace = secondsPerCharacter() else { return nil }
        let clamped = min(1, max(0, fraction))
        let remainingThis: Double
        if let duration = durations[index] {
            remainingThis = duration * (1 - clamped)
        } else {
            remainingThis = Double(chunks[index].text.utf16.count) * pace
        }
        var after = 0
        var cursor = index + 1
        while cursor < chunks.count {
            after += chunks[cursor].text.utf16.count
            cursor += 1
        }
        let seconds = (remainingThis + Double(after) * pace) / max(rate, 0.01)
        return max(0, seconds)
    }

    public func timeLeft(fraction: Double) -> String {
        guard let seconds = remainingSeconds(fraction: fraction), seconds > 0 else { return "" }
        if seconds < 60 { return "under a minute left" }
        let minutes = Int((seconds / 60).rounded())
        if minutes < 60 { return "about \(minutes) min left" }
        let hours = minutes / 60
        let rest = minutes % 60
        if rest == 0 { return "about \(hours) h left" }
        return "about \(hours) h \(rest) min left"
    }

    private mutating func skip(_ delta: Int) -> QueueEffect {
        guard status == .loading || status == .playing || status == .paused else { return .ignored }
        guard !chunks.isEmpty else { return .ignored }
        let target: Int
        if delta < 0 {
            target = max(0, index - 1)
        } else {
            guard index + 1 < chunks.count else { return .ignored }
            target = index + 1
        }
        index = target
        prefetchFailures.remove(target)
        _ = transport.dispatch(.jump)
        if available.contains(target) {
            let outcome = transport.dispatch(.chunkReady(generation: transport.state.generation))
            let engine: QueueEngine = outcome.engine == .play ? .play(index: target, fromStart: true) : .pause
            return QueueEffect(accepted: true, engine: engine, fetchIndexes: fetchIndexes)
        }
        return QueueEffect(accepted: true, engine: .pause, fetchIndexes: fetchIndexes)
    }

    private mutating func dropPrefetch() {
        guard status == .loading || status == .playing || status == .paused else { return }
        if available.contains(index) {
            let kept = durations[index]
            available = [index]
            if let kept {
                durations = [index: kept]
            } else {
                durations = [:]
            }
        } else {
            available = []
            durations = [:]
        }
        prefetchFailures = []
    }

    private func secondsPerCharacter() -> Double? {
        for (chunkIndex, duration) in durations where duration > 0 && chunks.indices.contains(chunkIndex) {
            let count = chunks[chunkIndex].text.utf16.count
            if count > 0 { return duration / Double(count) }
        }
        return nil
    }

    private func map(_ engine: EngineAction) -> QueueEngine {
        switch engine {
        case .none:
            return .none
        case .stop:
            return .stop
        case .pause:
            return .pause
        case .play:
            return .play(index: index, fromStart: true)
        }
    }
}
