import XCTest
@testable import ReadAloudCore

final class HotkeyRoutingTests: XCTestCase {
    func testReadAlwaysStartsAndNeverPauses() {
        for status in PlaybackStatus.allCases {
            XCTAssertEqual(
                HotkeyRouting.route(.read, status: status),
                .startRead,
                "\(status) should start a new read"
            )
        }
    }

    func testPauseResumeTogglesOnlyWhileAReadIsUnderway() {
        XCTAssertEqual(HotkeyRouting.route(.pauseResume, status: .playing), .pause)
        XCTAssertEqual(HotkeyRouting.route(.pauseResume, status: .loading), .pause)
        XCTAssertEqual(HotkeyRouting.route(.pauseResume, status: .paused), .resume)
        XCTAssertEqual(HotkeyRouting.route(.pauseResume, status: .idle), .none)
        XCTAssertEqual(HotkeyRouting.route(.pauseResume, status: .error), .none)
    }

    func testPanelWidthIsSharedByBothStates() {
        XCTAssertEqual(PanelMetrics.width, 400)
        XCTAssertEqual(PanelMetrics.pillHeight, 44)
        XCTAssertGreaterThanOrEqual(PanelMetrics.expandDuration, 0.2)
        XCTAssertLessThanOrEqual(PanelMetrics.expandDuration, 0.25)
    }
}
