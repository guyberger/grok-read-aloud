import XCTest
@testable import ReadAloudCore

/// Deterministic stress of the read: rapid transport, bad text, and planted secrets.
final class PlaybackFuzzTests: XCTestCase {
    func testRandomTransportKeepsTheInvariants() {
        var random = SplitMix(seed: 20261221)
        let secret = "xai-fuzzplantedsecret"
        for round in 0..<40 {
            var queue = PlaybackQueue()
            let text = sample(random.next() % 8)
            _ = queue.start(text: text, title: "Fuzz \(round)", sourceApp: "Notes")
            check(queue, secret: secret)
            for _ in 0..<250 {
                step(&queue, &random, secret: secret)
                check(queue, secret: secret)
            }
            _ = queue.stop()
            XCTAssertEqual(queue.status, .idle)
            XCTAssertTrue(queue.chunks.isEmpty)
            XCTAssertEqual(queue.sourceText, "")
            XCTAssertFalse(queue.errorMessage.contains(secret))
        }
    }

    func testEdgeTextPlansOrFailsCleanly() throws {
        let samples = [
            "",
            "   \n\t  ",
            "Hello",
            "Hello 👋 world",
            "这是一个句子。第二句也在。",
            "See https://example.com/a?b=1&c=2 today.",
            "func add() {\n  return 1\n}\n",
            "One\n\nTwo\n\nThree",
            String(repeating: "The wheel turns while the pond fills. ", count: 80),
        ]
        for text in samples {
            let prepared = (try? ReadingEngine.shared.prepareText(text)) ?? text
            var queue = PlaybackQueue()
            let effect = queue.start(text: prepared, title: "Edge", sourceApp: "Notes")
            if prepared.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                XCTAssertEqual(queue.status, .error)
                XCTAssertEqual(effect.engine, .stop)
                XCTAssertFalse(queue.errorMessage.contains("xai-"))
            } else {
                XCTAssertTrue(queue.status == .loading || queue.status == .error)
                XCTAssertTrue(queue.fetchIndexes.allSatisfy { queue.chunks.indices.contains($0) })
            }
            let body = try ReadingEngine.shared.speechRequest(
                text: "Hello",
                voiceId: "eve",
                language: "en",
                sampleRate: 24000,
                bitRate: 64000
            )
            XCTAssertEqual((body["speed"] as? NSNumber)?.intValue ?? body["speed"] as? Int, 1)
            XCTAssertNil(body["pitch"])
        }
    }

    private func step(_ queue: inout PlaybackQueue, _ random: inout SplitMix, secret: String) {
        switch random.next() % 12 {
        case 0:
            _ = queue.pause()
        case 1:
            _ = queue.resume()
        case 2:
            _ = queue.nextChunk()
        case 3:
            _ = queue.previousChunk()
        case 4:
            _ = queue.setRate([0.2, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 9][Int(random.next() % 9)])
        case 5:
            _ = queue.setVoice(["eve", "ara", "rex", " "][Int(random.next() % 4)])
        case 6:
            _ = queue.setLanguage(["en", "ja", ""][Int(random.next() % 3)])
        case 7:
            let index = queue.chunks.isEmpty ? 0 : Int(random.next() % UInt64(queue.chunks.count))
            _ = queue.supply(index: index, requestSession: queue.session, duration: Double(random.next() % 20))
        case 8:
            let index = queue.chunks.isEmpty ? 0 : Int(random.next() % UInt64(max(queue.chunks.count, 1)))
            _ = queue.fail(
                index: index,
                requestSession: queue.session,
                message: "upstream said \(secret) Bearer \(secret)",
                secrets: [secret]
            )
        case 9:
            _ = queue.finishedCurrent()
        case 10:
            _ = queue.seek(toProgress: Double(random.next() % 1000) / 1000)
        default:
            _ = queue.start(text: sample(random.next() % 8), title: "Again", sourceApp: "Notes")
        }
    }

    private func check(_ queue: PlaybackQueue, secret: String) {
        XCTAssertTrue(PlaybackStatus.allCases.contains(queue.status))
        if queue.chunks.isEmpty {
            XCTAssertEqual(queue.index, 0)
        } else {
            XCTAssertTrue(queue.chunks.indices.contains(queue.index))
        }
        XCTAssertGreaterThanOrEqual(queue.rate, PlaybackQueue.minimumRate)
        XCTAssertLessThanOrEqual(queue.rate, PlaybackQueue.maximumRate)
        XCTAssertEqual(queue.fetchIndexes, Array(Set(queue.fetchIndexes)).sorted())
        for index in queue.fetchIndexes {
            XCTAssertTrue(queue.chunks.indices.contains(index))
            XCTAssertFalse(queue.available.contains(index))
        }
        XCTAssertFalse(queue.errorMessage.contains(secret))
        let active = ClickToJump.isActive(status: queue.status)
        if queue.status != .playing && queue.status != .loading {
            XCTAssertFalse(active)
        }
    }

    private func sample(_ index: UInt64) -> String {
        switch index {
        case 0: return "   "
        case 1: return "Hello"
        case 2: return "Hello 👋 world. Second sentence follows."
        case 3: return "这是一个句子。下一句。"
        case 4: return "See https://example.com/path?q=1 right now."
        case 5: return "func run() {\n  return\n}\n\nAfter the block."
        case 6: return String(repeating: "The pond fills slowly while the wheel turns. ", count: 30)
        default: return "One\n\nTwo\n\nThree words here."
        }
    }
}

/// A tiny deterministic generator so a failure repeats on the next run.
private struct SplitMix {
    var state: UInt64

    init(seed: UInt64) {
        state = seed
    }

    mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}
