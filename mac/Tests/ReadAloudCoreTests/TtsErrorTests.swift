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

    func testMalformedPayloadsHaveNoAudioAndNoKey() throws {
        let key = "xai-supersecretvalue"
        let cases = [
            Data(),
            Data("{".utf8),
            Data(#"{"error":"nope \#(key)"}"#.utf8),
            Data(#"{"audio":""}"#.utf8),
            Data(#"{"audio":"@@@@"}"#.utf8),
            Data(#"{"audio":"\#(key)"}"#.utf8),
        ]
        for data in cases {
            XCTAssertThrowsError(try TtsClient.decodeSynthesis(data)) { error in
                let text = Redactor.publicError(error, secrets: [key])
                XCTAssertFalse(text.contains(key))
                XCTAssertFalse(text.contains("supersecret"))
            }
        }
        let audio = Data([0xFF, 0xFB, 0x90, 0x00])
        let payload = #"{"audio":"\#(audio.base64EncodedString())","duration":1.5}"#
        let decoded = try TtsClient.decodeSynthesis(Data(payload.utf8))
        XCTAssertEqual(decoded.audio, audio)
        XCTAssertEqual(decoded.duration, 1.5)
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
