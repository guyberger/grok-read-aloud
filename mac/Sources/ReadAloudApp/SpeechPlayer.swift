import AVFoundation
import Foundation
import ReadAloudCore

/// Plays mp3 chunks with the pitch held still.
///
/// `AVAudioPlayer.rate` (the `enableRate` path) speeds the samples up and the
/// voice rises with them. `AVAudioUnitTimePitch` changes the rate and leaves
/// `pitch` at 0 cents, so 0.75× and 2.5× are the same voice. The API is always
/// asked for 1× audio; this unit is the only place speed is applied.
@MainActor
final class SpeechPlayer {
    var onEnded: (@MainActor () -> Void)?

    private let engine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private let timePitch = AVAudioUnitTimePitch()
    private var connectedFormat: AVAudioFormat?
    private var files: [URL] = []
    private var epoch = 0
    private var spokenFrames: AVAudioFramePosition = 0
    private var lastFraction = 0.0

    init() {
        timePitch.pitch = 0
        timePitch.rate = 1
    }

    func setRate(_ rate: Double) {
        timePitch.rate = Float(PlaybackQueue.clampRate(rate))
        timePitch.pitch = 0
    }

    var fraction: Double {
        guard spokenFrames > 0,
              let nodeTime = playerNode.lastRenderTime,
              let playerTime = playerNode.playerTime(forNodeTime: nodeTime) else {
            return lastFraction
        }
        let samples = Double(max(0, playerTime.sampleTime))
        lastFraction = min(1, samples / Double(spokenFrames))
        return lastFraction
    }

    func play(data: Data, lead: Double) throws {
        epoch += 1
        let token = epoch
        playerNode.stop()
        lastFraction = 0
        let stale = files
        files = []
        for url in stale {
            try? FileManager.default.removeItem(at: url)
        }
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("read-aloud-\(UUID().uuidString).mp3")
        try data.write(to: url, options: .atomic)
        files.append(url)
        let file = try AVAudioFile(forReading: url)
        try connect(format: file.processingFormat)
        let sampleRate = file.processingFormat.sampleRate
        guard sampleRate > 0, file.length > 0 else { throw PlayerError.undecodable }
        let leadFrames = AVAudioFramePosition(max(0, lead) * sampleRate)
        let startFrame = min(max(0, leadFrames), file.length)
        let remaining = file.length - startFrame
        let playFrom = remaining > 0 ? startFrame : 0
        let frames = file.length - playFrom
        guard frames > 0, frames <= AVAudioFramePosition(Int64(UInt32.max)) else { throw PlayerError.undecodable }
        spokenFrames = frames
        let frameCount = AVAudioFrameCount(UInt32(frames))
        if !engine.isRunning {
            try engine.start()
        }
        timePitch.pitch = 0
        playerNode.scheduleSegment(
            file,
            startingFrame: playFrom,
            frameCount: frameCount,
            at: nil
        ) { [weak self] in
            Task { @MainActor in
                guard let self, self.epoch == token else { return }
                self.onEnded?()
            }
        }
        playerNode.play()
    }

    func pause() {
        playerNode.pause()
    }

    func resume() {
        if !engine.isRunning {
            try? engine.start()
        }
        timePitch.pitch = 0
        playerNode.play()
    }

    func stop() {
        epoch += 1
        playerNode.stop()
        spokenFrames = 0
        lastFraction = 0
        if engine.isRunning { engine.stop() }
        let stale = files
        files = []
        for url in stale {
            try? FileManager.default.removeItem(at: url)
        }
    }

    private func connect(format: AVAudioFormat) throws {
        if connectedFormat == format { return }
        if engine.isRunning { engine.stop() }
        if connectedFormat == nil {
            engine.attach(playerNode)
            engine.attach(timePitch)
        } else {
            engine.disconnectNodeOutput(playerNode)
            engine.disconnectNodeOutput(timePitch)
        }
        engine.connect(playerNode, to: timePitch, format: format)
        engine.connect(timePitch, to: engine.mainMixerNode, format: format)
        timePitch.pitch = 0
        connectedFormat = format
    }
}

enum PlayerError: LocalizedError {
    case undecodable

    var errorDescription: String? {
        "The audio for this part could not be played."
    }
}
