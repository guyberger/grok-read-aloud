import XCTest
@testable import ReadAloudCore

final class RedactorTests: XCTestCase {
    private let key = "mock-local-key"

    func testConfiguredKeyIsRemovedAndTheFailureIsStillDescribed() {
        let cleaned = Redactor.redact("Incorrect API key provided: \(key)", secrets: [key])
        XCTAssertFalse(cleaned.contains(key))
        XCTAssertEqual(cleaned, "Incorrect API key provided")
    }

    func testPartialEchoOfTheConfiguredKeyIsRemoved() {
        let prefix = String(key.prefix(10))
        let suffix = String(key.dropFirst(4))
        let cleaned = Redactor.redact("rejected (\(prefix)… and again \(suffix))", secrets: [key])
        XCTAssertFalse(cleaned.contains(prefix))
        XCTAssertFalse(cleaned.contains(suffix))
        XCTAssertTrue(cleaned.contains("rejected"))
    }

    func testSameKeyInADifferentCaseIsRemoved() {
        let cleaned = Redactor.redact("Incorrect API key provided: \(key.uppercased())", secrets: [key])
        XCTAssertFalse(cleaned.lowercased().contains(key))
        XCTAssertTrue(cleaned.contains("API key"))
    }

    func testBearerValueIsRemovedEvenWhenItIsNotTheConfiguredKey() {
        let cleaned = Redactor.redact("rejected: Bearer mock-bearer-token-value for this call", secrets: [])
        XCTAssertFalse(cleaned.contains("mock-bearer-token-value"))
        XCTAssertTrue(cleaned.contains("rejected"))
    }

    func testStyledTokensAreRemoved() {
        let sk = "sk-abcdefghijklmnop"
        let xai = "xai-abcdefghijklmnop"
        let cleaned = Redactor.redact("Incorrect API key provided: \(sk) then \(xai)", secrets: ["test-key"])
        XCTAssertFalse(cleaned.contains(sk))
        XCTAssertFalse(cleaned.contains(xai))
        XCTAssertTrue(cleaned.contains("API key"))
    }

    func testSignedTokenIsRemoved() {
        let jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.sigvalueok"
        let cleaned = Redactor.redact("session failed: \(jwt)", secrets: [])
        XCTAssertFalse(cleaned.contains(jwt))
        XCTAssertFalse(cleaned.contains("eyJ"))
        XCTAssertTrue(cleaned.contains("session failed"))
    }

    func testMessageThatNeverHeldACredentialIsUnchanged() {
        let message = "Rate limit reached for grok-tts: 12 requests per minute."
        XCTAssertEqual(Redactor.redact(message, secrets: [key]), message)
        XCTAssertEqual(Redactor.redact("Incorrect API key provided.", secrets: [key]), "Incorrect API key provided.")
        XCTAssertEqual(Redactor.redact("upstream unavailable", secrets: ["test-key"]), "upstream unavailable")
    }

    func testMessageThatIsOnlyTheCredentialBecomesAStatus() {
        XCTAssertEqual(Redactor.publicMessage(key, status: 401, secrets: [key]), "The request failed (401).")
    }

    func testEveryCopyOfTheKeyIsRemoved() {
        let cleaned = Redactor.redact("\(key) and then \(key) again", secrets: [key])
        XCTAssertFalse(cleaned.contains(key))
    }
}
