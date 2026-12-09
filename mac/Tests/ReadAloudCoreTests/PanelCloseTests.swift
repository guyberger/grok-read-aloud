import XCTest
@testable import ReadAloudCore

final class PanelCloseTests: XCTestCase {
    private let page = String(repeating: "The pond fills slowly while the wheel turns. ", count: 8)

    func testEscapeClosesOnlyWhenKeyOrHovered() {
        XCTAssertFalse(PanelClose.shouldClose(isKey: false, isHovered: false))
        XCTAssertTrue(PanelClose.shouldClose(isKey: true, isHovered: false))
        XCTAssertTrue(PanelClose.shouldClose(isKey: false, isHovered: true))
        XCTAssertTrue(PanelClose.shouldClose(isKey: true, isHovered: true))
    }

    func testCloseStopsAPlayingReadAndHidesThePanel() {
        var clock = PanelClock()
        var queue = PlaybackQueue()
        clock.readingStarted()
        clock.setHovering(true, now: Date(timeIntervalSince1970: 1_700_000_000))
        _ = queue.start(text: page, title: "Notes", sourceApp: "Notes")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 4)
        XCTAssertEqual(queue.status, .playing)
        XCTAssertTrue(clock.isVisible)

        let effect = PanelClose.apply(clock: &clock, queue: &queue)

        XCTAssertEqual(effect.engine, .stop)
        XCTAssertEqual(clock.mode, .hidden)
        XCTAssertFalse(clock.isVisible)
        XCTAssertFalse(clock.hovering)
        XCTAssertNil(clock.deadline)
        XCTAssertEqual(queue.status, .idle)
        XCTAssertEqual(queue.sourceText, "")
        XCTAssertEqual(queue.title, "")
        XCTAssertTrue(queue.chunks.isEmpty)
    }

    func testCloseHidesAFinishedPanelAndTheNextReadShowsIt() {
        var clock = PanelClock()
        var queue = PlaybackQueue()
        let text = "One short sentence is the whole read."
        _ = queue.start(text: text, title: "Note", sourceApp: "Notes")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 2)
        _ = queue.finishedCurrent()
        clock.readingStarted()
        clock.readingFinished(now: Date(timeIntervalSince1970: 1_700_000_000))
        XCTAssertEqual(clock.mode, .finished)
        XCTAssertEqual(queue.sourceText, text)

        _ = PanelClose.apply(clock: &clock, queue: &queue)

        XCTAssertEqual(clock.mode, .hidden)
        XCTAssertEqual(queue.status, .idle)
        XCTAssertEqual(queue.sourceText, "")

        clock.readingStarted()
        XCTAssertEqual(clock.mode, .live)
        XCTAssertTrue(clock.isVisible)
    }

    func testCloseDismissesAnAccessPrompt() {
        var clock = PanelClock()
        var queue = PlaybackQueue()
        clock.showAccessPrompt()
        XCTAssertEqual(clock.mode, .accessPrompt)

        _ = PanelClose.apply(clock: &clock, queue: &queue)

        XCTAssertEqual(clock.mode, .hidden)
        XCTAssertFalse(clock.isVisible)
        XCTAssertEqual(queue.status, .idle)
    }
}
