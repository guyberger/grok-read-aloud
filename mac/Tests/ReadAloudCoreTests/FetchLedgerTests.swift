import XCTest
@testable import ReadAloudCore

final class FetchLedgerTests: XCTestCase {
    func testALaterTicketMakesTheEarlierOneStale() {
        var ledger = FetchLedger()
        let first = ledger.issue(index: 0, session: 1, voiceId: "eve", language: "en")
        let second = ledger.issue(index: 0, session: 1, voiceId: "ara", language: "en")
        XCTAssertEqual(ledger.arrive(first, session: 1, voiceId: "ara", language: "en"), .stale)
        XCTAssertEqual(ledger.arrive(second, session: 1, voiceId: "ara", language: "en"), .accept)
        XCTAssertFalse(ledger.isOpen(0))
    }

    func testAVoiceChangeOnTheOpenTicketAsksForAnotherFetch() {
        var ledger = FetchLedger()
        let ticket = ledger.issue(index: 1, session: 4, voiceId: "eve", language: "en")
        XCTAssertEqual(ledger.arrive(ticket, session: 4, voiceId: "rex", language: "en"), .supersededVoice)
        XCTAssertFalse(ledger.isOpen(1))
    }

    func testCancelDropsTheTicketWithoutTouchingADifferentChunk() {
        var ledger = FetchLedger()
        let current = ledger.issue(index: 0, session: 2, voiceId: "eve", language: "en")
        let prefetch = ledger.issue(index: 1, session: 2, voiceId: "eve", language: "en")
        ledger.cancelExcept(0)
        XCTAssertEqual(ledger.arrive(prefetch, session: 2, voiceId: "eve", language: "en"), .stale)
        XCTAssertEqual(ledger.arrive(current, session: 2, voiceId: "eve", language: "en"), .accept)
    }

    func testANewReadRejectsTheOldSession() {
        var ledger = FetchLedger()
        let ticket = ledger.issue(index: 0, session: 1, voiceId: "eve", language: "en")
        XCTAssertEqual(ledger.arrive(ticket, session: 2, voiceId: "eve", language: "en"), .stale)
    }
}
