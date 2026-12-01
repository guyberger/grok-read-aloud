import XCTest
@testable import ReadAloudCore

final class ChunkerTests: XCTestCase {
    private let article = [
        "Grok reads the page aloud.",
        "Each word lights up as it is spoken, which makes it easy to follow along.",
        "Long articles are split into parts so audio starts quickly.",
    ].joined(separator: "\n")

    func testTitleFullStopDoesNotEndASentence() {
        XCTAssertEqual(
            Chunker.sentences(in: "The study was led by Dr. West and Prof. East. Both agreed."),
            ["The study was led by Dr. West and Prof. East.", "Both agreed."]
        )
    }

    func testDottedInitialismIsOneSentence() {
        XCTAssertEqual(
            Chunker.sentences(in: "Ship it to the U.S. market in Q3. Europe follows."),
            ["Ship it to the U.S. market in Q3.", "Europe follows."]
        )
        XCTAssertEqual(
            Chunker.sentences(in: "J. R. R. Tokens wrote it. Slowly."),
            ["J. R. R. Tokens wrote it.", "Slowly."]
        )
        XCTAssertEqual(
            Chunker.sentences(in: "The talk starts at 9 a.m. sharp. Be early."),
            ["The talk starts at 9 a.m. sharp.", "Be early."]
        )
    }

    func testEditorialShorthandDoesNotEndASentence() {
        XCTAssertEqual(
            Chunker.sentences(in: "Use a flag, e.g. --dry-run, first. Then commit."),
            ["Use a flag, e.g. --dry-run, first.", "Then commit."]
        )
        XCTAssertEqual(
            Chunker.sentences(in: "West et al. measured it in Sept. 1974. Nobody repeated it."),
            ["West et al. measured it in Sept. 1974.", "Nobody repeated it."]
        )
    }

    func testSentenceEndsAfterTheClosingQuote() {
        XCTAssertEqual(
            Chunker.sentences(in: "She said \"Stop.\" He did not."),
            ["She said \"Stop.\"", "He did not."]
        )
        XCTAssertEqual(
            Chunker.sentences(in: "Ask them (if you can.) Later, perhaps."),
            ["Ask them (if you can.)", "Later, perhaps."]
        )
    }

    func testBracketMidSentenceIsNotTheEnd() {
        XCTAssertEqual(
            Chunker.sentences(in: "Use the flag (the short one) carefully. Then commit."),
            ["Use the flag (the short one) carefully.", "Then commit."]
        )
    }

    func testRealFullStopsStillEndSentences() {
        XCTAssertEqual(
            Chunker.sentences(in: "The mill closed in 1974. Nothing replaced it."),
            ["The mill closed in 1974.", "Nothing replaced it."]
        )
        XCTAssertEqual(
            Chunker.sentences(in: "Wheels, sluices, gates, etc. The list is long."),
            ["Wheels, sluices, gates, etc.", "The list is long."]
        )
        XCTAssertEqual(
            Chunker.sentences(in: "Stop! Then go? Now."),
            ["Stop!", "Then go?", "Now."]
        )
    }

    func testSentencesBreakOnParagraphNewlines() {
        XCTAssertEqual(
            Chunker.sentences(in: "One line\nAnother line"),
            ["One line", "Another line"]
        )
    }

    func testNoBreakSpaceCanEndASentenceButNotAnAbbreviation() {
        let text = "It stores 20\u{00A0}km of head. The account ends here.\u{00A0}The next thought starts."
        XCTAssertEqual(
            Chunker.sentences(in: text),
            [
                "It stores 20\u{00A0}km of head.",
                "The account ends here.",
                "The next thought starts.",
            ]
        )
        XCTAssertEqual(Chunker.sentences(in: "Led by Dr.\u{00A0}West yesterday.").count, 1)
    }

    func testChunkRangesStayWithinTheLimitAndCoverEveryWord() {
        let text = String(repeating: article + "\n", count: 12)
        let ranges = Chunker.chunkRanges(text, maxChars: 500)
        XCTAssertGreaterThan(ranges.count, 1)
        for range in ranges {
            XCTAssertLessThanOrEqual(range.end - range.start, 500)
            XCTAssertGreaterThan(range.end, range.start)
        }
        XCTAssertEqual(tokens(rejoined(text, ranges)), tokens(text))
    }

    func testChunkRangesPreferSentenceBoundaries() {
        XCTAssertEqual(Chunker.chunkRanges(article, maxChars: 600).count, 1)
        let long = [article, article, article].joined(separator: "\n")
        let tight = Chunker.chunkRanges(long, maxChars: 220)
        XCTAssertGreaterThan(tight.count, 1)
        let source = long as NSString
        for range in tight.dropLast() {
            let piece = source.substring(with: NSRange(location: range.start, length: range.end - range.start))
            let tail = piece.trimmingCharacters(in: .whitespacesAndNewlines).suffix(1)
            XCTAssertTrue(".!?\n".contains(tail))
        }
    }

    func testChunkRangesDoNotCutInsideAnAbbreviation() {
        let sentence = "The survey was led by Dr. West of the Mt. Cedar institute, who filed it in Sept. 1974. "
        let text = String(repeating: sentence, count: 12)
        let ranges = Chunker.chunkRanges(text, maxChars: 300)
        XCTAssertGreaterThan(ranges.count, 3)
        let source = text as NSString
        for range in ranges.dropLast() {
            let piece = source.substring(with: NSRange(location: range.start, length: range.end - range.start))
            let tail = piece.trimmingCharacters(in: .whitespacesAndNewlines)
            XCTAssertNil(tail.range(of: #"\b(Dr|Mt|Sept)\.$"#, options: .regularExpression))
        }
    }

    func testChunkRangesCutAfterTheClosingQuote() {
        let sentence = "He said \"Not at this tide, not for anyone, not for the abbot himself.\" "
        let text = String(repeating: sentence, count: 12)
        let ranges = Chunker.chunkRanges(text, maxChars: 200)
        XCTAssertGreaterThan(ranges.count, 3)
        let source = text as NSString
        for range in ranges {
            let piece = source.substring(with: NSRange(location: range.start, length: range.end - range.start))
                .trimmingCharacters(in: .whitespacesAndNewlines)
            XCTAssertFalse(piece.hasPrefix("\""))
        }
        for range in ranges.dropLast() {
            let piece = source.substring(with: NSRange(location: range.start, length: range.end - range.start))
                .trimmingCharacters(in: .whitespacesAndNewlines)
            XCTAssertTrue(piece.hasSuffix(".\""))
        }
    }

    func testChunkRangesSkipWhitespaceOnlyPieces() {
        let text = "   \n\n  Hello there, world.  \n\n   "
        let ranges = Chunker.chunkRanges(text, maxChars: 300)
        XCTAssertEqual(ranges.count, 1)
        let slice = (text as NSString).substring(with: NSRange(location: ranges[0].start, length: ranges[0].end - ranges[0].start))
        XCTAssertEqual(slice.trimmingCharacters(in: .whitespacesAndNewlines), "Hello there, world.")
    }

    func testFirstChunkIsSmallAndLaterChunksGrow() {
        let text = String(repeating: article + "\n", count: 20)
        let ranges = Chunker.chunkRanges(text, maxChars: 1200, firstChars: 240)
        let sizes = ranges.map { $0.end - $0.start }
        XCTAssertLessThanOrEqual(sizes[0], 240)
        XCTAssertGreaterThan(sizes[1], sizes[0])
        for (index, size) in sizes.prefix(4).enumerated() {
            XCTAssertLessThanOrEqual(size, 240 * (1 << index))
        }
        XCTAssertTrue(sizes.contains { $0 > 900 })
        for size in sizes {
            XCTAssertLessThanOrEqual(size, 1200)
        }
        let source = text as NSString
        for range in ranges.dropLast() {
            let piece = source.substring(with: NSRange(location: range.start, length: range.end - range.start))
            let tail = piece.trimmingCharacters(in: .whitespacesAndNewlines).suffix(1)
            XCTAssertTrue(".!?\n".contains(tail))
        }
        XCTAssertEqual(tokens(rejoined(text, ranges)), tokens(text))
    }

    func testWithoutFirstCharsTheChunkingIsUnchanged() {
        let text = String(repeating: article + "\n", count: 9)
        let plain = Chunker.chunkRanges(text, maxChars: 600)
        let explicit = Chunker.chunkRanges(text, maxChars: 600, firstChars: 0)
        XCTAssertEqual(plain, explicit)
    }

    func testShortLineIsKeptWithTheParagraphItIntroduces() {
        let sentence = "The wheel turns while the pond drains back out through the sluice. "
        let heading = "At the sluice"
        let text = sentence.repeated(8) + "\n" + heading + "\n" + sentence.repeated(4)
        let ranges = Chunker.chunkRanges(text, maxChars: 320)
        let headingAt = (text as NSString).range(of: heading).location
        XCTAssertGreaterThan(ranges.count, 1)
        let source = text as NSString
        for range in ranges {
            let piece = source.substring(with: NSRange(location: range.start, length: range.end - range.start))
                .trimmingCharacters(in: .whitespacesAndNewlines)
            XCTAssertFalse(piece.hasSuffix(heading))
        }
        guard let holding = ranges.first(where: { headingAt >= $0.start && headingAt < $0.end }) else {
            XCTFail("the heading was dropped")
            return
        }
        let piece = source.substring(with: NSRange(location: holding.start, length: holding.end - holding.start))
        XCTAssertTrue(piece.contains(heading))
        XCTAssertTrue(piece.contains("The wheel turns"))
    }

    func testLeadingContextIsThePreviousSentence() {
        let text = "The pond fills slowly. The wheel begins to turn once the gate is open."
        XCTAssertEqual(Chunker.leadingContext(text, before: 0), "")
        let wheel = (text as NSString).range(of: "The wheel").location
        XCTAssertEqual(Chunker.leadingContext(text, before: wheel), "The pond fills slowly. ")
    }

    func testLeadingContextKeepsAClosingQuoteAndDoesNotStopOnAnAbbreviation() {
        let paragraph = "First paragraph ends.\nSecond paragraph starts here."
        let second = (paragraph as NSString).range(of: "Second").location
        XCTAssertEqual(Chunker.leadingContext(paragraph, before: second), "First paragraph ends.\n")

        let quoted = "Hello. He said \"Stop.\" Then he left."
        let then = (quoted as NSString).range(of: "Then").location
        XCTAssertEqual(Chunker.leadingContext(quoted, before: then), "He said \"Stop.\" ")

        let titled = "The survey was led by Dr. West of the institute. She filed it."
        let she = (titled as NSString).range(of: "She").location
        XCTAssertEqual(
            Chunker.leadingContext(titled, before: she),
            "The survey was led by Dr. West of the institute. "
        )
    }

    func testLeadingContextIsCappedOnAWordBoundary() {
        let long = String(repeating: "word ", count: 80) + "end. Next sentence starts now."
        let next = (long as NSString).range(of: "Next").location
        let context = Chunker.leadingContext(long, before: next, maxChars: 40)
        XCTAssertFalse(context.isEmpty)
        XCTAssertLessThanOrEqual(context.utf16.count, 40)
        XCTAssertTrue(context.hasSuffix("end. "))
        XCTAssertEqual(context.first, "w")
    }

    func testForcedBoundaryStartsAChunk() {
        let paragraph = "The wheel turns. The pond fills. The gate opens. The mill waits."
        let text = String(repeating: paragraph + "\n", count: 8)
        let at = (text as NSString).range(of: "gate", options: [], range: NSRange(location: 80, length: text.utf16.count - 80)).location
        let ranges = Chunker.chunkRanges(text, maxChars: 80, boundaries: [at])
        XCTAssertTrue(ranges.contains { $0.start == at })
        XCTAssertEqual(tokens(rejoined(text, ranges)), tokens(text))
    }

    func testLeadSecondsFollowCodePoints() {
        let context = "The pond fills slowly. "
        let submission = context + "The wheel begins."
        let per = 0.05
        let times = (0..<submission.unicodeScalars.count).map { index in
            [Double(index) * per, Double(index + 1) * per]
        }
        let lead = Chunker.leadSeconds(
            submission: submission,
            contextUTF16Length: context.utf16.count,
            duration: Double(submission.unicodeScalars.count) * per,
            graphTimes: times
        )
        XCTAssertEqual(lead, Double(context.unicodeScalars.count) * per, accuracy: 1e-9)
    }

    func testSpeechChunksCarryThePreviousSentenceAsUnspokenContext() {
        let text = "The pond fills slowly. The wheel begins to turn once the gate is open."
        let chunks = Chunker.speechChunks(text, maxChars: 200, firstChars: 80)
        XCTAssertGreaterThanOrEqual(chunks.count, 1)
        XCTAssertEqual(chunks[0].context, "")
        if chunks.count > 1 {
            XCTAssertFalse(chunks[1].context.isEmpty)
            XCTAssertTrue(chunks[1].submission.hasPrefix(chunks[1].context))
        }
    }

    private func rejoined(_ text: String, _ ranges: [ChunkRange]) -> String {
        let source = text as NSString
        return ranges.map { range in
            source.substring(with: NSRange(location: range.start, length: range.end - range.start))
        }.joined(separator: " ")
    }

    private func tokens(_ text: String) -> [String] {
        var words: [String] = []
        var current = ""
        for character in text {
            if character == "\n" || character == "\t" || character == "\r" || character == " "
                || character.unicodeScalars.allSatisfy({ $0.properties.generalCategory == .spaceSeparator }) {
                if !current.isEmpty {
                    words.append(current)
                    current = ""
                }
            } else {
                current.append(character)
            }
        }
        if !current.isEmpty { words.append(current) }
        return words
    }
}

private extension String {
    func repeated(_ count: Int) -> String {
        String(repeating: self, count: count)
    }
}
