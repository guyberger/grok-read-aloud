import AVFoundation
import ReadAloudAudioProbe
import XCTest
@testable import ReadAloudApp

/// Playback from a player that has never been attached. `lastRenderTime`
/// raises before that, and these calls are how the dock reads the playhead.
@MainActor
final class SpeechPlayerTests: XCTestCase {
    func testContainerExtensionFollowsTheBytes() {
        var wav = Data("RIFF".utf8)
        wav.append(Data(count: 4))
        wav.append(Data("WAVE".utf8))
        XCTAssertEqual(SpeechPlayer.containerExtension(for: wav), "wav")
        XCTAssertEqual(SpeechPlayer.containerExtension(for: Data("caff".utf8)), "caf")
        XCTAssertEqual(SpeechPlayer.containerExtension(for: Data("FORM".utf8)), "aiff")
        XCTAssertEqual(SpeechPlayer.containerExtension(for: Data([0xFF, 0xFB, 0x90, 0x00])), "mp3")
        XCTAssertEqual(SpeechPlayer.containerExtension(for: Data()), "mp3")
    }

    func testRenderClockIsSafeBeforeTheNodeIsAttached() {
        RAResetAudioExceptionCount()
        let player = SpeechPlayer()
        XCTAssertFalse(player.isNodeAttached)
        XCTAssertFalse(player.hasListeningAudio)
        XCTAssertEqual(player.listeningDuration, 0)
        XCTAssertEqual(player.fraction, 0, accuracy: 0.0001)
        XCTAssertFalse(player.isPlayingAudio)
        XCTAssertFalse(player.isEngineRunning)
        player.pause()
        player.resume()
        player.seek(to: 0.4)
        player.setRate(1.5)
        player.recoverFromWake()
        player.recoverFromOutputChange()
        player.stop()
        XCTAssertEqual(player.fraction, 0, accuracy: 0.0001)
        XCTAssertFalse(player.hasListeningAudio)
        XCTAssertEqual(RAAudioExceptionCount(), 0)
    }

    func testPlaySeekRatePauseAndOutputChangeStayAttached() throws {
        RAResetAudioExceptionCount()
        let player = SpeechPlayer()
        let data = try wavFixture(frames: 24_000)
        guard SpeechPlayer.outputDeviceAvailable() else {
            XCTAssertThrowsError(try player.play(data: data, lead: 0.01, fromFraction: 0))
            XCTAssertTrue(player.isNodeAttached)
            XCTAssertTrue(player.hasListeningAudio)
            XCTAssertEqual(player.fraction, 0, accuracy: 0.05)
            player.pause()
            player.resume()
            player.stop()
            XCTAssertEqual(player.fraction, 0, accuracy: 0.0001)
            XCTAssertEqual(RAAudioExceptionCount(), 0)
            return
        }

        try player.play(data: data, lead: 0, fromFraction: 0)
        XCTAssertTrue(player.isNodeAttached)
        XCTAssertTrue(player.isEngineRunning)
        XCTAssertTrue(player.isPlayingAudio)
        XCTAssertTrue(player.hasListeningAudio)
        XCTAssertGreaterThan(player.listeningDuration, 0.4)
        let full = player.listeningDuration
        let started = player.fraction
        XCTAssertGreaterThanOrEqual(started, 0)
        XCTAssertLessThanOrEqual(started, 1)

        player.setRate(2)
        XCTAssertTrue(player.hasListeningAudio)
        XCTAssertLessThan(player.listeningDuration, full)
        XCTAssertTrue(player.isPlayingAudio)
        let fast = player.listeningDuration

        player.setRate(1)
        XCTAssertGreaterThan(player.listeningDuration, fast)

        player.seek(to: 0.35)
        let scrubbed = player.fraction
        XCTAssertGreaterThan(scrubbed, 0.25)
        XCTAssertLessThan(scrubbed, 0.55)

        player.pause()
        XCTAssertFalse(player.isPlayingAudio)
        let held = player.fraction
        player.recoverFromWake()
        XCTAssertFalse(player.isPlayingAudio)
        XCTAssertEqual(player.fraction, held, accuracy: 0.05)

        player.recoverFromOutputChange()
        XCTAssertFalse(player.isPlayingAudio)
        XCTAssertTrue(player.isNodeAttached)
        player.resume()
        XCTAssertTrue(player.isPlayingAudio)
        XCTAssertTrue(player.hasListeningAudio)

        player.recoverFromOutputChange()
        XCTAssertTrue(player.isPlayingAudio)
        XCTAssertTrue(player.isNodeAttached)
        let afterChange = player.fraction
        XCTAssertGreaterThanOrEqual(afterChange, 0)
        XCTAssertLessThanOrEqual(afterChange, 1)

        player.stop()
        XCTAssertFalse(player.hasListeningAudio)
        XCTAssertFalse(player.isPlayingAudio)
        XCTAssertFalse(player.isEngineRunning)
        XCTAssertEqual(player.listeningDuration, 0)
        XCTAssertEqual(player.fraction, 0, accuracy: 0.0001)
        player.pause()
        player.recoverFromOutputChange()
        player.recoverFromWake()
        XCTAssertEqual(player.fraction, 0, accuracy: 0.0001)

        try player.play(data: data, lead: 0, fromFraction: 0.2)
        XCTAssertTrue(player.hasListeningAudio)
        XCTAssertTrue(player.isPlayingAudio)
        let resumed = player.fraction
        XCTAssertGreaterThan(resumed, 0.1)
        XCTAssertLessThan(resumed, 0.45)
        player.stop()
        XCTAssertFalse(player.isEngineRunning)
        XCTAssertEqual(RAAudioExceptionCount(), 0)
    }

    private func wavFixture(frames: Int) throws -> Data {
        let format = AVAudioFormat(
            commonFormat: .pcmFormatFloat32,
            sampleRate: 24_000,
            channels: 1,
            interleaved: false
        )
        let buffer = AVAudioPCMBuffer(pcmFormat: format!, frameCapacity: AVAudioFrameCount(frames))
        let pcm = try XCTUnwrap(buffer)
        pcm.frameLength = AVAudioFrameCount(frames)
        let samples = try XCTUnwrap(pcm.floatChannelData?[0])
        for index in 0..<frames {
            samples[index] = sin(Float(index) * 0.04) * 0.2
        }
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("read-aloud-fixture-\(UUID().uuidString).wav")
        defer { try? FileManager.default.removeItem(at: url) }
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: 24_000,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 32,
            AVLinearPCMIsFloatKey: true,
            AVLinearPCMIsBigEndianKey: false,
        ]
        try writeWav(pcm, to: url, settings: settings)
        return try Data(contentsOf: url)
    }

    private func writeWav(_ buffer: AVAudioPCMBuffer, to url: URL, settings: [String: Any]) throws {
        let file = try AVAudioFile(forWriting: url, settings: settings)
        try file.write(from: buffer)
    }
}
