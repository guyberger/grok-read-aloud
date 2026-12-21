import XCTest
@testable import ReadAloudCore

final class ReadAttemptTests: XCTestCase {
    func testOnlyTheLatestLookupMayBegin() {
        var attempt = ReadAttempt()
        let first = attempt.start()
        let second = attempt.start()
        XCTAssertFalse(attempt.isCurrent(first))
        XCTAssertTrue(attempt.isCurrent(second))
        _ = attempt.start()
        XCTAssertFalse(attempt.isCurrent(second))
    }
}
