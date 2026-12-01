import XCTest
@testable import ReadAloudCore

final class TtsErrorTests: XCTestCase {
    private let key = "mock-local-key"

    func testRejectionDoesNotEchoTheKeyBearerOrStyledToken() {
        let sk = "sk-abcdefghijklmnop"
        let body = #"{"error":{"message":"Incorrect API key provided: \#(key) Bearer mock-bearer-token-value \#(sk)"}}"#
            .data(using: .utf8)
        let failure = TtsErrorInterpreter.failure(status: 401, body: body, secrets: [key])
        XCTAssertEqual(failure.status, 401)
        XCTAssertFalse(failure.retryable)
        XCTAssertFalse(failure.message.contains(key))
        XCTAssertFalse(failure.message.contains(sk))
        XCTAssertFalse(failure.message.contains("mock-bearer-token-value"))
        XCTAssertTrue(failure.message.contains("API key"))
    }

    func testSpendingLimitIsNotRetried() {
        let body = #"{"error":"You have insufficient credits for this request."}"#.data(using: .utf8)
        let failure = TtsErrorInterpreter.failure(status: 429, body: body, secrets: [])
        XCTAssertFalse(failure.retryable)
        XCTAssertTrue(failure.message.contains("insufficient credits"))
    }

    func testOrdinaryRateLimitIsRetried() {
        let body = #"{"message":"Rate limit reached. Slowing down."}"#.data(using: .utf8)
        let failure = TtsErrorInterpreter.failure(status: 429, body: body, secrets: [])
        XCTAssertTrue(failure.retryable)
        XCTAssertEqual(failure.message, "Rate limit reached. Slowing down.")
    }

    func testServerErrorIsRetriedWithoutAQuotedKey() {
        let body = #"{"error":"upstream said \#(key)"}"#.data(using: .utf8)
        let failure = TtsErrorInterpreter.failure(status: 503, body: body, secrets: [key])
        XCTAssertTrue(failure.retryable)
        XCTAssertEqual(failure.status, 503)
        XCTAssertFalse(failure.message.contains(key))
        XCTAssertTrue(failure.message.contains("upstream said"))
    }

    func testSpeechFormatMatchesTheExtension() {
        XCTAssertEqual(SpeechFormat.apiBase, "https://api.x.ai/v1")
        XCTAssertEqual(SpeechFormat.codec, "mp3")
        XCTAssertEqual(SpeechFormat.sampleRate, 24_000)
        XCTAssertEqual(SpeechFormat.bitRate, 64_000)
        XCTAssertEqual(SpeechFormat.speed, 1)
        XCTAssertEqual(SpeechFormat.maxRequestChars, 60_000)
        XCTAssertEqual(VoiceCatalog.fallback.first?.voiceId, "eve")
    }
}
