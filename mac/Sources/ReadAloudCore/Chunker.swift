import Foundation

/// Sentence and request splitting, ported from `src/content/align.js`.
///
/// The app does not call this. A read goes through `ReadingEngine`, which
/// evaluates that same file, so a fix there is the fix here too. These types
/// and the tests of this port stay so the old boundaries can still be compared.
///
/// Indexes are UTF-16 code units, the same units JavaScript strings use, so a
/// chunk boundary lands on the same character it does in the extension.
public struct ChunkRange: Equatable, Sendable {
    public var start: Int
    public var end: Int

    public init(start: Int, end: Int) {
        self.start = start
        self.end = end
    }
}

/// One synthesis request: the spoken slice, plus the previous sentence submitted
/// with it and not played. That prefix is what keeps the voice from starting
/// over at every chunk boundary (`leadingContext` in `align.js`).
public struct SpeechChunk: Equatable, Sendable {
    public var index: Int
    public var start: Int
    public var end: Int
    public var text: String
    public var context: String

    public var submission: String { context + text }
    public var contextUTF16: Int { context.utf16.count }

    public init(index: Int, start: Int, end: Int, text: String, context: String) {
        self.index = index
        self.start = start
        self.end = end
        self.text = text
        self.context = context
    }
}

public enum Chunker {
    /// Steady-state request size. Matches `DEFAULT_SETTINGS.chunkChars`.
    public static let defaultChunkChars = 1200
    /// Cap on the first request of a read. Matches `FIRST_CHUNK_CHARS`.
    public static let firstChunkChars = 240
    /// How much of the previous sentence is submitted and then skipped.
    public static let contextChars = 200

    public static func chunkRanges(
        _ text: String,
        maxChars: Int,
        firstChars: Int = 0,
        boundaries: [Int] = []
    ) -> [ChunkRange] {
        let source = IndexedText(text)
        let limit = max(200, maxChars)
        let first = firstChars > 0 ? min(max(80, firstChars), limit) : limit
        let cuts = Array(Set(boundaries.filter { $0 > 0 && $0 < source.count })).sorted()
        var ranges: [ChunkRange] = []
        var from = 0
        for cut in cuts + [source.count] {
            chunkSegment(source, from: from, to: cut, first: first, limit: limit, ranges: &ranges)
            from = cut
        }
        return ranges.filter {
            !source.slice($0.start, $0.end).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }

    public static func speechChunks(
        _ text: String,
        maxChars: Int = defaultChunkChars,
        firstChars: Int = firstChunkChars
    ) -> [SpeechChunk] {
        let ranges = chunkRanges(text, maxChars: maxChars, firstChars: firstChars)
        let source = IndexedText(text)
        return ranges.enumerated().map { index, range in
            let spoken = source.slice(range.start, range.end)
            let context = leadingContext(text, before: range.start)
            return SpeechChunk(index: index, start: range.start, end: range.end, text: spoken, context: context)
        }
    }

    /// Sentences of `text`, trimmed the way the extension's tests compare them.
    public static func sentences(in text: String) -> [String] {
        let source = IndexedText(text)
        return tokenRanges(source, ends: { sentenceEndsAt(source, $0) }).map { range in
            source.slice(range.start, range.end).trimmingCharacters(in: .whitespacesAndNewlines)
        }.filter { !$0.isEmpty }
    }

    /// The sentence immediately before `before`, capped at `maxChars`.
    /// Empty at the top of the text. The returned string is exactly the slice
    /// that ends at `before`.
    public static func leadingContext(_ text: String, before start: Int, maxChars: Int = contextChars) -> String {
        let source = IndexedText(text)
        if start <= 0 { return "" }
        var cursor = min(start, source.count) - 1
        while cursor >= 0 && source.isSpace(cursor) { cursor -= 1 }
        if cursor < 0 { return "" }
        while cursor >= 0 && sentenceEndsAt(source, cursor) { cursor -= 1 }
        if cursor < 0 { return "" }

        let from = max(0, start - maxChars)
        var contextStart = from
        var index = cursor
        while index >= from {
            if sentenceEndsAt(source, index) {
                contextStart = index + 1
                break
            }
            index -= 1
        }
        while contextStart < start && source.isSpace(contextStart) { contextStart += 1 }
        if contextStart == from && from > 0 && !source.isSpace(from - 1) && !sentenceEndsAt(source, from - 1) {
            while contextStart < start && !source.isSpace(contextStart) { contextStart += 1 }
            while contextStart < start && source.isSpace(contextStart) { contextStart += 1 }
        }
        if contextStart >= start { return "" }
        let context = source.slice(contextStart, start)
        if context.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "" }
        return context
    }

    /// Seconds into the audio where the spoken chunk begins.
    ///
    /// `graphTimes` is one `[start, end]` pair per Unicode code point, which is
    /// the shape `audio_timestamps.graph_times` has when normalization is off.
    /// When the pairs are missing, the lead is the context's share of `duration`.
    public static func leadSeconds(
        submission: String,
        contextUTF16Length: Int,
        duration: Double,
        graphTimes: [[Double]]?
    ) -> Double {
        guard contextUTF16Length > 0 else { return 0 }
        let units = Array(submission.utf16)
        let capped = min(contextUTF16Length, units.count)
        if let graphTimes, !graphTimes.isEmpty {
            let scalarIndex = codePointIndex(utf16Offset: capped, units: units)
            if scalarIndex < graphTimes.count, let start = graphTimes[scalarIndex].first, start.isFinite {
                return max(0, start)
            }
        }
        guard duration > 0, !units.isEmpty else { return 0 }
        return duration * Double(capped) / Double(units.count)
    }

    private static func codePointIndex(utf16Offset: Int, units: [UInt16]) -> Int {
        var unit = 0
        var scalars = 0
        while unit < utf16Offset && unit < units.count {
            if UTF16.isLeadSurrogate(units[unit]), unit + 1 < units.count, UTF16.isTrailSurrogate(units[unit + 1]) {
                unit += 2
            } else {
                unit += 1
            }
            scalars += 1
        }
        return scalars
    }

    private static let shortLineChars = 64

    private static func limitAt(_ index: Int, first: Int, limit: Int) -> Int {
        if index >= 16 { return limit }
        let factor = 1 << index
        if first > 0 && factor > Int.max / first { return limit }
        return min(limit, first * factor)
    }

    private static func chunkSegment(
        _ text: IndexedText,
        from: Int,
        to: Int,
        first: Int,
        limit: Int,
        ranges: inout [ChunkRange]
    ) {
        var start = from
        var index = 0
        while start < to {
            let pieceLimit = limitAt(index, first: first, limit: limit)
            index += 1
            while start < to && text.isSpace(start) { start += 1 }
            if start >= to { break }
            if to - start <= pieceLimit {
                ranges.append(ChunkRange(start: start, end: to))
                break
            }

            let windowLength = min(pieceLimit, text.count - start)
            var cut = text.lastNewline(from: start, length: windowLength)
            if Double(cut) < Double(pieceLimit) * 0.4 {
                cut = -1
                var cursor = windowLength - 1
                let floor = Double(pieceLimit) * 0.4
                while Double(cursor) >= floor {
                    if sentenceEndsAt(text, start + cursor) {
                        cut = cursor + 1
                        break
                    }
                    cursor -= 1
                }
            }
            if cut < 0 {
                var cursor = windowLength - 1
                let floor = Double(pieceLimit) * 0.4
                while Double(cursor) >= floor {
                    if text.isSpace(start + cursor) {
                        cut = cursor
                        break
                    }
                    cursor -= 1
                }
            }
            if cut < 0 { cut = windowLength }
            let end = joinShortLine(text, start: start, end: start + cut, limit: pieceLimit)
            ranges.append(ChunkRange(start: start, end: end))
            start = end
        }
    }

    private static func lineStart(_ text: IndexedText, start: Int, end: Int) -> Int {
        var index = end - 1
        while index >= start {
            if text.unit(index) == 10 { return index + 1 }
            index -= 1
        }
        return start
    }

    private static func joinShortLine(_ text: IndexedText, start: Int, end: Int, limit: Int) -> Int {
        let from = lineStart(text, start: start, end: end)
        if from <= start { return end }
        let line = text.slice(from, end).trimmingCharacters(in: .whitespacesAndNewlines)
        if line.isEmpty || line.utf16.count >= shortLineChars { return end }
        if Double(from - start) < Double(limit) * 0.4 { return end }
        return from
    }

    private static let sentenceEnders: Set<Character> = [".", "!", "?", "…", "。", "！", "？"]
    private static let closers: Set<Character> = ["\"", "'", "”", "’", "»", "›", ")", "]", "}", "」", "』", "〉"]
    private static let abbreviations: Set<String> = [
        "mr", "mrs", "ms", "mx", "dr", "prof", "rev", "hon", "sr", "jr", "st", "fr",
        "gen", "col", "sgt", "capt", "lt", "maj", "pres", "gov", "sen", "rep",
        "al", "ca", "cf", "viz", "approx", "est", "fig", "figs", "eq", "eqs", "ref",
        "refs", "vol", "vols", "ch", "chs", "sec", "secs", "pp", "para", "ed", "eds",
        "trans", "repr", "dept", "univ", "vs",
        "inc", "ltd", "corp", "co", "llc", "plc", "bros",
        "mt", "ave", "rd", "blvd", "apt",
        "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov",
        "dec", "mon", "tue", "tues", "wed", "thu", "thur", "thurs", "fri", "sat", "sun",
    ]

    private static func abbreviates(_ text: IndexedText, dot: Int) -> Bool {
        var start = dot
        while start > 0 && text.isLetter(start - 1) { start -= 1 }
        if start == dot { return false }
        if dot - start == 1 && (start == 0 || !text.isLetterOrDigit(start - 1)) { return true }
        return abbreviations.contains(text.slice(start, dot).lowercased())
    }

    private static func sentenceEndsAt(_ text: IndexedText, _ index: Int) -> Bool {
        guard let character = text.character(index) else { return false }
        if character == "\n" { return true }
        if !sentenceEnders.contains(character) && !closers.contains(character) { return false }
        if index + 1 < text.count {
            guard text.isSpace(index + 1) else { return false }
        }
        var stop = index
        while stop >= 0, let closer = text.character(stop), closers.contains(closer) {
            stop -= 1
        }
        guard let ender = text.character(stop), sentenceEnders.contains(ender) else { return false }
        return ender == "." ? !abbreviates(text, dot: stop) : true
    }

    private static func tokenRanges(_ text: IndexedText, ends: (Int) -> Bool) -> [ChunkRange] {
        var tokens: [ChunkRange] = []
        var start = -1
        for index in 0..<text.count {
            if !text.isSpace(index) && start == -1 { start = index }
            if start != -1 && ends(index) {
                tokens.append(ChunkRange(start: start, end: index + 1))
                start = -1
            }
        }
        if start != -1 { tokens.append(ChunkRange(start: start, end: text.count)) }
        return tokens
    }
}

/// UTF-16 view of a string, so the chunker can walk it the way JavaScript does.
private struct IndexedText {
    let units: [UInt16]

    init(_ text: String) {
        units = Array(text.utf16)
    }

    var count: Int { units.count }

    func unit(_ index: Int) -> UInt16? {
        guard index >= 0 && index < units.count else { return nil }
        return units[index]
    }

    func character(_ index: Int) -> Character? {
        guard let scalar = scalar(index) else { return nil }
        return Character(scalar)
    }

    func scalar(_ index: Int) -> UnicodeScalar? {
        guard let unit = unit(index) else { return nil }
        // Lone surrogates are not characters the sentence rules care about.
        if UTF16.isLeadSurrogate(unit) || UTF16.isTrailSurrogate(unit) { return nil }
        return UnicodeScalar(UInt32(unit))
    }

    func isSpace(_ index: Int) -> Bool {
        guard let character = character(index) else { return false }
        if character == "\n" || character == "\t" || character == "\r" || character == "\u{000C}"
            || character == "\u{000B}" || character == "\u{200B}" {
            return true
        }
        guard let scalar = scalar(index) else { return false }
        return scalar.properties.generalCategory == .spaceSeparator
    }

    func isLetter(_ index: Int) -> Bool {
        guard let scalar = scalar(index) else { return false }
        switch scalar.properties.generalCategory {
        case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter:
            return true
        default:
            return false
        }
    }

    func isLetterOrDigit(_ index: Int) -> Bool {
        if isLetter(index) { return true }
        guard let scalar = scalar(index) else { return false }
        switch scalar.properties.generalCategory {
        case .decimalNumber, .letterNumber, .otherNumber:
            return true
        default:
            return false
        }
    }

    func slice(_ start: Int, _ end: Int) -> String {
        guard start < end, start >= 0, end <= units.count else { return "" }
        return String(decoding: units[start..<end], as: UTF16.self)
    }

    /// Index of the last `\n` inside `[from, from + length)`, relative to `from`, or -1.
    func lastNewline(from: Int, length: Int) -> Int {
        var found = -1
        let end = min(count, from + length)
        var index = from
        while index < end {
            if units[index] == 10 { found = index - from }
            index += 1
        }
        return found
    }
}
