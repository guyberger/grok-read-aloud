import XCTest
@testable import ReadAloudCore

final class ApiKeyTestTests: XCTestCase {
    func testEmptyKeyFailsBeforeARequestAndATypedKeyBeatsTheSavedOne() {
        let missing = ApiKeyTest.start(typedKey: "  ", savedKey: "  ")
        XCTAssertEqual(missing.phase, .failed(ApiKeyTest.missingMessage))
        XCTAssertNil(missing.key)
        XCTAssertFalse(ApiKeyTest.message(for: missing.phase).contains("sk-"))

        let savedOnly = ApiKeyTest.start(typedKey: "", savedKey: " saved-key-value ")
        XCTAssertEqual(savedOnly.phase, .testing)
        XCTAssertEqual(savedOnly.key, "saved-key-value")
        XCTAssertEqual(ApiKeyTest.message(for: .testing), ApiKeyTest.testingMessage)

        let typed = ApiKeyTest.start(typedKey: " typed-key-value ", savedKey: "saved-key-value")
        XCTAssertEqual(typed.phase, .testing)
        XCTAssertEqual(typed.key, "typed-key-value")
    }

    func testSuccessAndHttpFailuresNeverEchoTheKey() {
        let key = "xai-secretvalue1"
        XCTAssertEqual(ApiKeyTest.finish(error: nil, secrets: [key]), .works)
        XCTAssertEqual(ApiKeyTest.message(for: .works), "API key works.")
        XCTAssertEqual(ApiKeyTest.finishHTTP(status: 200, body: Data(#"{"voices":[]}"#.utf8), secrets: [key]), .works)
        XCTAssertEqual(ApiKeyTest.finishHTTP(status: 204, body: nil, secrets: [key]), .works)

        let rejected = ApiKeyTest.finishHTTP(
            status: 401,
            body: Data(#"{"error":"Incorrect API key provided: \#(key) Bearer \#(key)"}"#.utf8),
            secrets: [key]
        )
        expectFailure(rejected, key: key, contains: "API key")

        let forbidden = ApiKeyTest.finishHTTP(
            status: 403,
            body: Data(#"{"error":{"message":"Forbidden \#(key)"}}"#.utf8),
            secrets: [key]
        )
        expectFailure(forbidden, key: key, contains: "Forbidden")

        let billing = ApiKeyTest.finishHTTP(
            status: 429,
            body: Data(#"{"error":"You have insufficient credits for this request."}"#.utf8),
            secrets: [key]
        )
        expectFailure(billing, key: key, contains: "insufficient credits")

        let network = ApiKeyTest.finish(
            error: TtsFailure(message: "Could not reach the API. \(key)", retryable: true),
            secrets: [key]
        )
        expectFailure(network, key: key, contains: "Could not reach the API")
        XCTAssertEqual(ApiKeyTest.message(for: .idle), "")
    }

    func testAPlaybackFailureReplacesThePreparingLine() {
        XCTAssertTrue(ReadSurface.keepsPreparingPlaceholder(mode: .preparing, status: .idle))
        XCTAssertFalse(ReadSurface.keepsPreparingPlaceholder(mode: .preparing, status: .loading))
        XCTAssertFalse(ReadSurface.keepsPreparingPlaceholder(mode: .preparing, status: .playing))
        XCTAssertFalse(ReadSurface.keepsPreparingPlaceholder(mode: .preparing, status: .paused))
        XCTAssertFalse(ReadSurface.keepsPreparingPlaceholder(mode: .preparing, status: .error))
        XCTAssertFalse(ReadSurface.keepsPreparingPlaceholder(mode: .live, status: .idle))

        let key = "xai-secretvalue1"
        let failure = TtsErrorInterpreter.failure(
            status: 401,
            body: Data(#"{"error":"Incorrect API key provided: \#(key)"}"#.utf8),
            secrets: [key]
        )
        XCTAssertTrue(ReadSurface.showsNotice(status: .error, message: failure.message, access: false, panelNotice: false))
        XCTAssertFalse(ReadSurface.showsNotice(status: .loading, message: failure.message, access: false, panelNotice: false))
        XCTAssertTrue(ReadSurface.showsNotice(status: .idle, message: "", access: true, panelNotice: false))
        let line = DockCopy.readingLine(
            excerpt: ReadSurface.preparingExcerpt,
            title: "Notes",
            notice: failure.message,
            showingNotice: true
        )
        XCTAssertEqual(line, failure.message)
        XCTAssertNotEqual(line, ReadSurface.preparingExcerpt)
        XCTAssertFalse(line.contains(key))
        XCTAssertFalse(line.contains("Reading"))
    }

    func testHoverGrowsTheWindowAndPinsTheTopRow() {
        XCTAssertEqual(DockLayout.resolvedExtension(0, expanded: false), 0)
        XCTAssertEqual(DockLayout.resolvedExtension(0, expanded: true), DockLayout.fallbackExtension)
        XCTAssertEqual(DockLayout.resolvedExtension(12, expanded: true), DockLayout.fallbackExtension)
        XCTAssertEqual(DockLayout.resolvedExtension(280, expanded: true), 280)

        let mini = DockLayout.chrome(expanded: false)
        let full = DockLayout.chrome(expanded: true, extensionHeight: DockLayout.resolvedExtension(280, expanded: true))
        XCTAssertEqual(mini.height, DockLayout.minimizedHeight)
        XCTAssertEqual(full.height, mini.height + 280)
        XCTAssertGreaterThan(full.height, 44)
        XCTAssertEqual(mini.readingLine, full.readingLine)
        XCTAssertEqual(mini.play, full.play)
        XCTAssertEqual(mini.scrub, full.scrub)
        XCTAssertEqual(full.extensionOriginY, mini.height)

        let pinned = DockPin.topOriginY(childHeight: 320, hostHeight: 44)
        XCTAssertEqual(pinned, 44 - 320, accuracy: 0.001)
        XCTAssertNotEqual(pinned, (44.0 - 320.0) / 2, accuracy: 0.001)
        XCTAssertEqual(DockPin.topOriginY(childHeight: 44, hostHeight: 44), 0)
        XCTAssertTrue(DockPin.needsFrameChange(frameHeight: 44, targetHeight: full.height))
        XCTAssertFalse(DockPin.needsFrameChange(frameHeight: full.height, targetHeight: full.height + 0.2))
        XCTAssertTrue(DockPin.needsFrameChange(frameHeight: .nan, targetHeight: 44))
    }

    private func expectFailure(_ phase: ApiKeyTestPhase, key: String, contains: String) {
        guard case .failed(let message) = phase else {
            XCTFail("expected a failure, got \(phase)")
            return
        }
        XCTAssertTrue(message.contains(contains), message)
        XCTAssertFalse(message.contains(key), message)
        XCTAssertFalse(message.contains("secretvalue"), message)
        XCTAssertEqual(ApiKeyTest.message(for: phase), message)
    }
}
