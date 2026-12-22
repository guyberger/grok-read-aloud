import AVFoundation
import Foundation
import ReadAloudCore

/// Plays one chunk with the pitch held still.
///
/// The mp3 is decoded to mono floats and time-stretched by the shared reading
/// engine, then played at 1×. A playback rate, or a time-pitch unit, would
/// move the voice. The listener's speed is only the stretch.
@MainActor
final class SpeechPlayer {
    var onEnded: (@MainActor () -> Void)?

    private let engine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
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

    private struct PCM {
        var samples: [Float]
        var sampleRate: Double
    }

    func setRate(_ rate: Double) {
        let next = PlaybackQueue.clampRate(rate)
        let position = fraction
        let playing = playerNode.isPlaying
        self.rate = next
        guard let source else { return }
        guard let rendered = try? ReadingEngine.shared.stretch(
            samples: source.samples,
            rate: next,
            sampleRate: source.sampleRate
        ) else { return }
        stretched = rendered
        try? schedule(rendered, sampleRate: source.sampleRate, fromFraction: position, play: playing)
    }

    /// The stretched buffer is in the player, so a scrub can land in it.
    var hasListeningAudio: Bool {
        stretched != nil && spokenFrames > 0
    }

    /// Listening length of the buffer now scheduled, after the lead-in and the stretch.
    var listeningDuration: Double {
        guard spokenFrames > 0, playbackSampleRate > 0 else { return 0 }
        return Double(spokenFrames) / playbackSampleRate
    }

    /// Moves within the chunk already stretched at the current rate. Pitch does not change.
    func seek(to fraction: Double) {
        guard let source, let stretched else { return }
        try? schedule(stretched, sampleRate: source.sampleRate, fromFraction: fraction, play: playerNode.isPlaying)
    }

    var fraction: Double {
        let rendered = renderedFraction()
        let value = PlayheadClock.fraction(
            anchor: fractionAnchor,
            rendered: rendered,
            elapsed: Date().timeIntervalSince(fractionAnchorDate),
            duration: listeningDuration,
            playing: playerNode.isPlaying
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

    /// Device playhead, or nil when the render clock has not moved since the last seek.
    private func renderedFraction() -> Double? {
        guard spokenFrames > 0,
              let nodeTime = playerNode.lastRenderTime,
              let playerTime = playerNode.playerTime(forNodeTime: nodeTime) else {
            return nil
        }
        if let baseline = renderBaselineHost, nodeTime.hostTime == baseline {
            return nil
        }
        let played = Double(originFrames) + Double(max(0, playerTime.sampleTime))
        return min(1, played / Double(spokenFrames))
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
        playerNode.pause()
    }

    func resume() {
        fractionAnchorDate = Date()
        if !engine.isRunning {
            try? engine.start()
        }
        playerNode.play()
    }

    func stop() {
        epoch += 1
        playerNode.stop()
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

        epoch += 1
        let token = epoch
        playerNode.stop()
        originFrames = Int64(skip)
        spokenFrames = Int64(spokenCount)
        playbackSampleRate = sampleRate
        lastFraction = clamped
        fractionAnchor = clamped
        fractionAnchorDate = Date()
        renderBaselineHost = playerNode.lastRenderTime?.hostTime
        try connect(format: format)
        if !engine.isRunning {
            engine.prepare()
            try engine.start()
        }
        if !engine.isRunning {
            throw PlayerError.engine
        }
        playerNode.scheduleBuffer(buffer, at: nil, options: []) { [weak self] in
            Task { @MainActor in
                guard let self, self.epoch == token else { return }
                self.onEnded?()
            }
        }
        if play {
            playerNode.play()
        }
    }

    private func connect(format: AVAudioFormat) throws {
        // A menu-bar app's mixer stays silent until the output device is open.
        // Referencing the output node does that. Connecting it when nothing
        // else has is what actually reaches the speakers.
        let output = engine.outputNode
        engine.mainMixerNode.outputVolume = 1
        playerNode.volume = 1
        if connectedFormat?.sampleRate == format.sampleRate && connectedFormat?.channelCount == format.channelCount {
            if engine.outputConnectionPoints(for: engine.mainMixerNode, outputBus: 0).isEmpty {
                engine.connect(engine.mainMixerNode, to: output, format: nil)
            }
            return
        }
        if engine.isRunning { engine.stop() }
        if connectedFormat == nil {
            engine.attach(playerNode)
        } else {
            engine.disconnectNodeOutput(playerNode)
        }
        engine.connect(playerNode, to: engine.mainMixerNode, format: format)
        if engine.outputConnectionPoints(for: engine.mainMixerNode, outputBus: 0).isEmpty {
            engine.connect(engine.mainMixerNode, to: output, format: nil)
        }
        connectedFormat = format
    }

    private func decode(_ data: Data) throws -> PCM {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("read-aloud-\(UUID().uuidString).mp3")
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
