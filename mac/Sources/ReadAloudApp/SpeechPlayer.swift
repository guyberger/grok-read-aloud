import AppKit
import AVFoundation
import CoreAudio
import Foundation
import ReadAloudAudioProbe
import ReadAloudCore

/// Plays one chunk with the pitch held still.
///
/// The mp3 is decoded to mono floats and time-stretched by the shared reading
/// engine, then played at 1×. A playback rate, or a time-pitch unit, would
/// move the voice. The listener's speed is only the stretch.
///
/// The player node is created detached. `lastRenderTime` raises an
/// NSException until `connect` attaches it, and Swift cannot catch that, so
/// the render clock is read only after the node is in the engine and the
/// engine is running. A device change or a wake stops the engine and drops
/// the graph; playback is rebuilt from the last fraction instead of touching
/// a detached node.
@MainActor
final class SpeechPlayer {
    var onEnded: (@MainActor () -> Void)?
    var onFailure: (@MainActor (Error) -> Void)?

    private let engine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private let observers = AudioObserverBag()
    private var connectedFormat: AVAudioFormat?
    private var source: PCM?
    private var stretched: [Float]?
    private var synthesisLead = 0.0
    private var rate = 1.0
    private var epoch = 0
    private var originFrames: Int64 = 0
    private var spokenFrames: Int64 = 0
    private var lastFraction = 0.0
    private var fractionAnchor = 0.0
    private var fractionAnchorDate = Date()
    /// Host time of the render quantum that scheduled the current buffer.
    /// A sample from that same quantum is the buffer from before the seek.
    private var renderBaselineHost: UInt64?
    private var playbackSampleRate = 0.0
    /// The listener asked for sound. Pause and stop clear it. A device change
    /// restarts only while this is set, so a paused read stays paused.
    private var playingIntent = false
    private var recovering = false

    private struct PCM {
        var samples: [Float]
        var sampleRate: Double
    }

    init() {
        let config = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange,
            object: engine,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.recoverFromOutputChange()
            }
        }
        observers.add(NotificationCenter.default, config)
        let wake = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didWakeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.recoverFromWake()
            }
        }
        observers.add(NSWorkspace.shared.notificationCenter, wake)
    }

    func setRate(_ rate: Double) {
        let next = PlaybackQueue.clampRate(rate)
        let position = fraction
        let playing = nodeIsPlaying
        self.rate = next
        guard let source else { return }
        do {
            let rendered = try ReadingEngine.shared.stretch(
                samples: source.samples,
                rate: next,
                sampleRate: source.sampleRate
            )
            stretched = rendered
            try schedule(rendered, sampleRate: source.sampleRate, fromFraction: position, play: playing)
        } catch {
            onFailure?(error)
        }
    }

    /// The stretched buffer is in the player, so a scrub can land in it.
    var hasListeningAudio: Bool {
        stretched != nil && spokenFrames > 0 && nodeAttached
    }

    /// Listening length of the buffer now scheduled, after the lead-in and the stretch.
    var listeningDuration: Double {
        guard spokenFrames > 0, playbackSampleRate > 0 else { return 0 }
        return Double(spokenFrames) / playbackSampleRate
    }

    /// Moves within the chunk already stretched at the current rate. Pitch does not change.
    func seek(to fraction: Double) {
        guard let source, let stretched else { return }
        let playing = nodeIsPlaying
        do {
            try schedule(stretched, sampleRate: source.sampleRate, fromFraction: fraction, play: playing)
        } catch {
            onFailure?(error)
        }
    }

    var fraction: Double {
        let rendered = renderedFraction()
        let value = PlayheadClock.fraction(
            anchor: fractionAnchor,
            rendered: rendered,
            elapsed: Date().timeIntervalSince(fractionAnchorDate),
            duration: listeningDuration,
            playing: nodeIsPlaying
        )
        if let rendered {
            let device = min(1, max(0, rendered))
            let start = min(1, max(0, fractionAnchor))
            if device + 0.02 >= start, abs(device - start) >= 0.001 {
                fractionAnchor = device
                fractionAnchorDate = Date()
            }
        }
        lastFraction = value
        return value
    }

    func play(data: Data, lead: Double, fromFraction: Double = 0) throws {
        epoch += 1
        let decoded = try decode(data)
        source = decoded
        synthesisLead = max(0, lead)
        lastFraction = 0
        let rendered = try ReadingEngine.shared.stretch(
            samples: decoded.samples,
            rate: rate,
            sampleRate: decoded.sampleRate
        )
        stretched = rendered
        try schedule(rendered, sampleRate: decoded.sampleRate, fromFraction: fromFraction, play: true)
    }

    func pause() {
        fractionAnchor = fraction
        fractionAnchorDate = Date()
        playingIntent = false
        guard nodeAttached else { return }
        playerNode.pause()
    }

    func resume() {
        fractionAnchorDate = Date()
        guard nodeAttached, let source, let stretched else { return }
        playingIntent = true
        if engine.isRunning, connectedFormat != nil {
            playerNode.play()
            return
        }
        do {
            try schedule(stretched, sampleRate: source.sampleRate, fromFraction: lastFraction, play: true)
        } catch {
            playingIntent = false
            onFailure?(error)
        }
    }

    func stop() {
        epoch += 1
        playingIntent = false
        if nodeAttached {
            playerNode.stop()
        }
        source = nil
        stretched = nil
        synthesisLead = 0
        originFrames = 0
        spokenFrames = 0
        lastFraction = 0
        fractionAnchor = 0
        fractionAnchorDate = Date()
        renderBaselineHost = nil
        playbackSampleRate = 0
        if engine.isRunning { engine.stop() }
    }

    /// The output device changed. The engine is already stopped and the old
    /// connections are gone. Rebuild only when sound was requested.
    func recoverFromOutputChange() {
        recover(forceRewire: true)
    }

    /// Sleep can stop the engine without a configuration notice. A paused
    /// read stays paused; a running one restarts when the engine is down.
    func recoverFromWake() {
        recover(forceRewire: false)
    }

    var isNodeAttached: Bool { nodeAttached }

    var isPlayingAudio: Bool { nodeIsPlaying }

    var isEngineRunning: Bool { engine.isRunning }

    static func outputDeviceAvailable() -> Bool {
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var device = AudioDeviceID(0)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        let status = AudioObjectGetPropertyData(
            AudioObjectID(kAudioObjectSystemObject),
            &address,
            0,
            nil,
            &size,
            &device
        )
        return status == noErr && device != 0
    }

    /// Suffix `AVAudioFile` uses to pick a decoder. Speech is mp3; a test
    /// fixture may be wav, caf, or aiff. The bytes win over the name.
    static func containerExtension(for data: Data) -> String {
        if data.count >= 12,
           data.prefix(4) == Data("RIFF".utf8),
           data.subdata(in: 8..<12) == Data("WAVE".utf8) {
            return "wav"
        }
        if data.prefix(4) == Data("caff".utf8) { return "caf" }
        if data.prefix(4) == Data("FORM".utf8) { return "aiff" }
        return "mp3"
    }

    private var nodeAttached: Bool {
        engine.attachedNodes.contains(playerNode)
    }

    private var nodeIsPlaying: Bool {
        guard nodeAttached, engine.isRunning else { return false }
        return playerNode.isPlaying
    }

    /// Device playhead, or nil when the node is detached, the engine is
    /// stopped, or the render clock has not moved since the last seek.
    private func renderedFraction() -> Double? {
        guard spokenFrames > 0, nodeAttached, engine.isRunning else { return nil }
        guard let nodeTime = RALastRenderTime(playerNode),
              let playerTime = RAPlayerTimeForNodeTime(playerNode, nodeTime) else {
            return nil
        }
        if let baseline = renderBaselineHost, nodeTime.hostTime == baseline {
            return nil
        }
        let played = Double(originFrames) + Double(max(0, playerTime.sampleTime))
        return min(1, played / Double(spokenFrames))
    }

    private func recover(forceRewire: Bool) {
        guard !recovering else { return }
        let shouldResume = playingIntent
        let position = shouldResume ? fraction : lastFraction
        let engineStopped = !engine.isRunning
        guard forceRewire || engineStopped else { return }
        connectedFormat = nil
        guard shouldResume, let source, let rendered = stretched else { return }
        recovering = true
        defer { recovering = false }
        do {
            try schedule(rendered, sampleRate: source.sampleRate, fromFraction: position, play: true)
        } catch {
            playingIntent = false
            onFailure?(error)
        }
    }

    private func schedule(_ samples: [Float], sampleRate: Double, fromFraction: Double, play: Bool) throws {
        let leadFrames = Int((synthesisLead / max(rate, 0.01) * sampleRate).rounded())
        let spokenStart = leadFrames > 0 && leadFrames < samples.count ? leadFrames : 0
        let spokenCount = samples.count - spokenStart
        guard spokenCount > 0, sampleRate > 0 else { throw PlayerError.undecodable }
        let clamped = min(0.999, max(0, fromFraction))
        let skip = min(spokenCount - 1, Int((Double(spokenCount) * clamped).rounded(.down)))
        let slice = Array(samples[(spokenStart + skip)...])
        guard !slice.isEmpty else { throw PlayerError.undecodable }
        let format = AVAudioFormat(
            commonFormat: .pcmFormatFloat32,
            sampleRate: sampleRate,
            channels: 1,
            interleaved: false
        )
        guard let format,
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(slice.count)) else {
            throw PlayerError.undecodable
        }
        buffer.frameLength = AVAudioFrameCount(slice.count)
        guard let channel = buffer.floatChannelData?[0] else { throw PlayerError.undecodable }
        for index in 0..<slice.count {
            channel[index] = slice[index]
        }

        // Bump before `stop`. Stopping the previous buffer runs its completion,
        // and that completion must not see the epoch it was scheduled with.
        epoch += 1
        let token = epoch
        do {
            try connect(format: format)
        } catch {
            playingIntent = false
            throw error
        }
        if nodeAttached {
            playerNode.stop()
        }
        guard nodeAttached else {
            playingIntent = false
            throw PlayerError.engine
        }

        let audible = Self.outputDeviceAvailable() && engineOutputConnected
        if audible && !engine.isRunning {
            engine.prepare()
            do {
                try engine.start()
            } catch {
                // The node is attached and the buffer can still be queued.
                // Starting is what reaches the speakers.
            }
        }

        originFrames = Int64(skip)
        spokenFrames = Int64(spokenCount)
        playbackSampleRate = sampleRate
        lastFraction = clamped
        fractionAnchor = clamped
        fractionAnchorDate = Date()
        renderBaselineHost = engine.isRunning ? RALastRenderTime(playerNode)?.hostTime : nil
        playerNode.scheduleBuffer(buffer, at: nil, options: []) { [weak self] in
            Task { @MainActor in
                guard let self, self.epoch == token else { return }
                self.onEnded?()
            }
        }
        if play && engine.isRunning {
            playerNode.play()
            playingIntent = true
            return
        }
        playingIntent = false
        if play {
            throw PlayerError.engine
        }
    }

    private var engineOutputConnected: Bool {
        !engine.outputConnectionPoints(for: engine.mainMixerNode, outputBus: 0).isEmpty
    }

    /// Attaches the player before any render-clock read. Returns after the
    /// player is in the graph. The mixer is opened onto the output device
    /// when one exists; a missing device leaves the player connected so a
    /// buffer can still be scheduled.
    private func connect(format: AVAudioFormat) throws {
        if !nodeAttached {
            engine.attach(playerNode)
        }
        guard nodeAttached else { throw PlayerError.engine }
        engine.mainMixerNode.outputVolume = 1
        playerNode.volume = 1

        let output = Self.outputDeviceAvailable() ? RAOutputNode(engine) : nil
        let sameFormat = connectedFormat?.sampleRate == format.sampleRate
            && connectedFormat?.channelCount == format.channelCount
        let playerWired = !engine.outputConnectionPoints(for: playerNode, outputBus: 0).isEmpty
        if sameFormat && playerWired {
            if let output, engine.outputConnectionPoints(for: engine.mainMixerNode, outputBus: 0).isEmpty {
                engine.connect(engine.mainMixerNode, to: output, format: nil)
            }
            return
        }
        if engine.isRunning { engine.stop() }
        if playerWired {
            engine.disconnectNodeOutput(playerNode)
        }
        engine.connect(playerNode, to: engine.mainMixerNode, format: format)
        if let output, engine.outputConnectionPoints(for: engine.mainMixerNode, outputBus: 0).isEmpty {
            engine.connect(engine.mainMixerNode, to: output, format: nil)
        }
        connectedFormat = format
    }

    private func decode(_ data: Data) throws -> PCM {
        let ext = Self.containerExtension(for: data)
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("read-aloud-\(UUID().uuidString).\(ext)")
        try data.write(to: url, options: .atomic)
        defer { try? FileManager.default.removeItem(at: url) }
        let file = try AVAudioFile(forReading: url)
        let format = file.processingFormat
        guard file.length > 0,
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(file.length)) else {
            throw PlayerError.undecodable
        }
        try file.read(into: buffer)
        let frames = Int(buffer.frameLength)
        let channels = Int(format.channelCount)
        guard frames > 0, channels > 0, let channelData = buffer.floatChannelData else {
            throw PlayerError.undecodable
        }
        var mono = [Float](repeating: 0, count: frames)
        for channel in 0..<channels {
            let samples = channelData[channel]
            for index in 0..<frames {
                mono[index] += samples[index]
            }
        }
        if channels > 1 {
            let scale = Float(channels)
            for index in 0..<frames {
                mono[index] /= scale
            }
        }
        return PCM(samples: mono, sampleRate: format.sampleRate)
    }
}

/// Removes notification tokens when the player goes away. The bag is not on
/// the main actor: `removeObserver` is safe from deinit.
private final class AudioObserverBag: @unchecked Sendable {
    private let lock = NSLock()
    private var tokens: [(NotificationCenter, NSObjectProtocol)] = []

    func add(_ center: NotificationCenter, _ token: NSObjectProtocol) {
        lock.lock()
        tokens.append((center, token))
        lock.unlock()
    }

    deinit {
        lock.lock()
        let held = tokens
        tokens.removeAll()
        lock.unlock()
        for (center, token) in held {
            center.removeObserver(token)
        }
    }
}

enum PlayerError: LocalizedError {
    case undecodable
    case engine

    var errorDescription: String? {
        switch self {
        case .undecodable:
            return "The audio for this part could not be played."
        case .engine:
            return "The audio engine didn't start."
        }
    }
}
