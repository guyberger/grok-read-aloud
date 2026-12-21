import XCTest
@testable import ReadAloudCore

final class SpokenWordTests: XCTestCase {
    func testTheWordIsMarkedInsideTheTrimmedSentence() throws {
        let sentence = TimingSpan(text: "  The pond turns.  ", start: 10, end: 28)
        let word = TimingSpan(text: "pond", start: 16, end: 20)
        let line = SpokenWord.line(sentence: sentence, word: word)
        XCTAssertEqual(line.text, "The pond turns.")
        let range = try XCTUnwrap(SpokenWord.stringRange(in: line.text, start: line.wordStart ?? -1, end: line.wordEnd ?? -1))
        XCTAssertEqual(String(line.text[range]), "pond")
    }

    func testAWordPastTheWindowStaysInsideTheSlice() throws {
        let sentence = String(repeating: "alpha ", count: 40) + "spoken " + String(repeating: "omega ", count: 10)
        let start = sentence.utf16.distance(from: sentence.utf16.startIndex, to: sentence.range(of: "spoken")!.lowerBound.samePosition(in: sentence.utf16)!)
        let end = start + "spoken".utf16.count
        let line = SpokenWord.window(text: sentence, wordStart: start, wordEnd: end)
        XCTAssertLessThan(line.text.utf16.count, sentence.utf16.count)
        let range = try XCTUnwrap(SpokenWord.stringRange(in: line.text, start: line.wordStart ?? -1, end: line.wordEnd ?? -1))
        XCTAssertEqual(String(line.text[range]), "spoken")
    }

    func testEmojiBeforeTheWordDoesNotMoveTheRange() throws {
        let text = "Hello 👋 world"
        let word = text.range(of: "world")!
        let utf = text.utf16
        let start = utf.distance(from: utf.startIndex, to: word.lowerBound.samePosition(in: utf)!)
        let end = utf.distance(from: utf.startIndex, to: word.upperBound.samePosition(in: utf)!)
        let range = try XCTUnwrap(SpokenWord.stringRange(in: text, start: start, end: end))
        XCTAssertEqual(String(text[range]), "world")
    }

    func testAnEmptyOrOutOfRangeWordIsNotMarked() {
        let sentence = TimingSpan(text: "One line.", start: 0, end: 9)
        let line = SpokenWord.line(sentence: sentence, word: nil)
        XCTAssertEqual(line.text, "One line.")
        XCTAssertNil(line.wordStart)
        XCTAssertNil(SpokenWord.stringRange(in: "Hi", start: 0, end: 8))
    }
}
