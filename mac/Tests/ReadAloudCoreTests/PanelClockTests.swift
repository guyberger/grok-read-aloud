import XCTest
@testable import ReadAloudCore

final class PanelClockTests: XCTestCase {
    private let start = Date(timeIntervalSince1970: 1_700_000_000)

    func testFinishedPanelStaysForEightSecondsThenCloses() {
        var clock = PanelClock()
        clock.readingStarted()
        clock.readingFinished(now: start)
        XCTAssertEqual(clock.mode, .finished)
        XCTAssertTrue(clock.isVisible)
        XCTAssertTrue(clock.showsReadAgain)
        XCTAssertEqual(clock.deadline, start.addingTimeInterval(8))
        XCTAssertFalse(clock.tick(now: start.addingTimeInterval(7.9)))
        XCTAssertEqual(clock.mode, .finished)
        XCTAssertTrue(clock.tick(now: start.addingTimeInterval(8)))
        XCTAssertEqual(clock.mode, .hidden)
        XCTAssertFalse(clock.isVisible)
        XCTAssertFalse(clock.showsReadAgain)
    }

    func testHoveringHoldsTheFinishedPanel() {
        var clock = PanelClock()
        clock.readingStarted()
        clock.readingFinished(now: start)
        clock.setHovering(true, now: start.addingTimeInterval(1))
        XCTAssertNil(clock.deadline)
        XCTAssertFalse(clock.tick(now: start.addingTimeInterval(60)))
        XCTAssertEqual(clock.mode, .finished)
        XCTAssertTrue(clock.showsReadAgain)
        clock.setHovering(false, now: start.addingTimeInterval(60))
        XCTAssertEqual(clock.deadline, start.addingTimeInterval(68))
        XCTAssertFalse(clock.tick(now: start.addingTimeInterval(67)))
        XCTAssertTrue(clock.tick(now: start.addingTimeInterval(68)))
        XCTAssertEqual(clock.mode, .hidden)
    }

    func testHoverDuringALiveReadDoesNotFinishIt() {
        var clock = PanelClock()
        clock.readingStarted()
        clock.setHovering(true, now: start)
        XCTAssertEqual(clock.mode, .live)
        XCTAssertFalse(clock.showsReadAgain)
        XCTAssertFalse(clock.tick(now: start.addingTimeInterval(30)))
    }

    func testAccessPromptStaysUntilDismissed() {
        var clock = PanelClock()
        clock.showAccessPrompt()
        XCTAssertEqual(clock.mode, .accessPrompt)
        XCTAssertTrue(clock.isVisible)
        XCTAssertFalse(clock.showsReadAgain)
        XCTAssertNil(clock.deadline)
        XCTAssertFalse(clock.tick(now: start.addingTimeInterval(30)))
        clock.setHovering(true, now: start)
        XCTAssertFalse(clock.tick(now: start.addingTimeInterval(90)))
        XCTAssertEqual(clock.mode, .accessPrompt)
        clock.stopped()
        XCTAssertEqual(clock.mode, .hidden)
    }

    func testStopClearsAFinishedPanel() {
        var clock = PanelClock()
        clock.readingStarted()
        clock.readingFinished(now: start)
        clock.stopped()
        XCTAssertEqual(clock.mode, .hidden)
        XCTAssertFalse(clock.hovering)
        XCTAssertNil(clock.deadline)
    }

    func testPreparingAndNoticeStayUpUntilAReadOrAStop() {
        var clock = PanelClock()
        clock.beginPreparing()
        XCTAssertEqual(clock.mode, .preparing)
        XCTAssertTrue(clock.isVisible)
        XCTAssertFalse(clock.tick(now: start.addingTimeInterval(30)))
        clock.showNotice()
        XCTAssertEqual(clock.mode, .notice)
        XCTAssertTrue(clock.isVisible)
        XCTAssertFalse(clock.showsReadAgain)
        clock.readingStarted()
        XCTAssertEqual(clock.mode, .live)
        clock.showNotice()
        clock.stopped()
        XCTAssertEqual(clock.mode, .hidden)
    }

    func testANewReadReplacesTheFinishedPanel() {
        var clock = PanelClock()
        clock.readingFinished(now: start)
        clock.readingStarted()
        XCTAssertEqual(clock.mode, .live)
        XCTAssertFalse(clock.showsReadAgain)
        XCTAssertNil(clock.deadline)
    }
}
