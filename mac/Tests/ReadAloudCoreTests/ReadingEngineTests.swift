import XCTest
@testable import ReadAloudCore

/// The four-bullet list, run through JavaScriptCore the way the app runs it.
final class ReadingEngineTests: XCTestCase {
    private func fixture(_ name: String) throws -> String {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("tests/fixtures/engine/\(name)")
        return try String(contentsOf: url, encoding: .utf8)
    }

    func testFourBulletsKeepMeetingsInOneChunkAndOneSentence() throws {
        let text = try fixture("four-bullets.txt")
        let prepared = try ReadingEngine.shared.prepareText(text)
        XCTAssertTrue(prepared.contains("meetings"))
        XCTAssertEqual(prepared.components(separatedBy: "meetings").count - 1, 1)

        let chunks = try ReadingEngine.shared.plan(text: prepared, maxChars: 1200, firstChars: 240)
        let holders = chunks.filter { $0.text.contains("meetings") }
        XCTAssertEqual(holders.count, 1)
        XCTAssertTrue(holders[0].text.contains("afternoon meetings"))
        let spoken = chunks.map(\.text).joined()
        XCTAssertEqual(spoken.components(separatedBy: "meetings").count - 1, 1)

        let sentences = try ReadingEngine.shared.sentences(in: prepared)
        XCTAssertEqual(sentences.filter { $0.contains("meetings") }.count, 1)
        XCTAssertTrue(sentences.contains { $0.contains("it'll") && $0.contains("meetings") })
    }

    func testCurlyApostrophesDoNotSplitTheMeetingsSentence() throws {
        let straight = try ReadingEngine.shared.sentences(in: try fixture("four-bullets.txt"))
        let curly = try ReadingEngine.shared.sentences(in: try fixture("four-bullets-curly.txt"))
        XCTAssertEqual(curly.count, straight.count)
        XCTAssertEqual(curly.filter { $0.contains("meetings") }.count, 1)
    }

    func testPlainTextCleanupKeepsMeetings() throws {
        let cleaned = try ReadingEngine.shared.prepareText(try fixture("meetings-soft-hyphen.txt"))
        XCTAssertTrue(cleaned.contains("meetings"))
        XCTAssertFalse(cleaned.contains("\u{00AD}"))
        let spaced = try ReadingEngine.shared.prepareText(try fixture("meetings-spaced.txt"))
        XCTAssertTrue(spaced.contains("afternoon meetings"))
    }

    func testSpeechRequestStaysAtOneTimesWithoutAPitchField() throws {
        let body = try ReadingEngine.shared.speechRequest(
            text: "Hello meetings.",
            voiceId: "eve",
            language: "en",
            sampleRate: 24000,
            bitRate: 64000
        )
        XCTAssertEqual(body["speed"] as? Int ?? (body["speed"] as? NSNumber)?.intValue, 1)
        XCTAssertEqual(body["text_normalization"] as? Bool ?? (body["text_normalization"] as? NSNumber)?.boolValue, false)
        XCTAssertEqual(body["with_timestamps"] as? Bool ?? (body["with_timestamps"] as? NSNumber)?.boolValue, true)
        XCTAssertNil(body["pitch"])
    }

    func testStretchAtOneTimesReturnsTheSameSamples() throws {
        let samples: [Float] = [0, 0.25, -0.5, 1]
        let out = try ReadingEngine.shared.stretch(samples: samples, rate: 1, sampleRate: 24000)
        XCTAssertEqual(out, samples)
    }

    func testFasterStretchIsShorter() throws {
        var samples: [Float] = []
        samples.reserveCapacity(2400)
        for index in 0..<2400 {
            samples.append(Float(sin(Double(index) / 24000 * 200 * Double.pi * 2)))
        }
        let out = try ReadingEngine.shared.stretch(samples: samples, rate: 2, sampleRate: 24000)
        XCTAssertLessThan(out.count, samples.count)
    }

    func testWordSpanIsTheEngineTrackAtThatTime() throws {
        let text = "The mill keeps its wheel."
        let prepared = try ReadingEngine.shared.prepare(
            submission: text,
            context: "",
            graphChars: nil,
            graphTimes: nil,
            duration: 2,
            globalStart: 0
        )
        let word = try ReadingEngine.shared.wordSpan(trackJSON: prepared.trackJSON, time: 0)
        XCTAssertEqual(word?.text, "The")
        XCTAssertEqual(word?.start, 0)
        XCTAssertEqual(word?.end, 3)
        let sentence = try ReadingEngine.shared.sentenceSpan(trackJSON: prepared.trackJSON, time: 0)
        XCTAssertEqual(sentence?.start, 0)
        XCTAssertTrue(sentence?.text.contains("wheel") == true)
    }

    func testQueuePlansTheFourBulletsThroughTheEngine() throws {
        var queue = PlaybackQueue()
        let text = try ReadingEngine.shared.prepareText(try fixture("four-bullets.txt"))
        _ = queue.start(text: text, title: "List", sourceApp: "Notes")
        XCTAssertEqual(queue.status, .loading)
        let holders = queue.chunks.filter { $0.text.contains("meetings") }
        XCTAssertEqual(holders.count, 1)
        XCTAssertTrue(holders[0].text.contains("afternoon meetings"))
    }
}
