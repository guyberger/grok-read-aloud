import XCTest
@testable import ReadAloudCore

final class ClickToJumpTests: XCTestCase {
    func testJumpIsOnlyActiveWhileLoadingOrPlaying() {
        for status in PlaybackStatus.allCases {
            let active = ClickToJump.isActive(status: status)
            switch status {
            case .playing, .loading:
                XCTAssertTrue(active)
            case .idle, .paused, .error:
                XCTAssertFalse(active)
            }
        }
    }
}
