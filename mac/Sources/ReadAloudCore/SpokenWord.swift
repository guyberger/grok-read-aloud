import Foundation

/// The sentence slice the panel can show, with the spoken word still inside it.
public struct SpokenLine: Equatable, Sendable {
    public var text: String
    /// UTF-16 offsets into `text`. Nil when this slice has no spoken word.
    public var wordStart: Int?
    public var wordEnd: Int?

    public init(text: String, wordStart: Int? = nil, wordEnd: Int? = nil) {
        self.text = text
        self.wordStart = wordStart
        self.wordEnd = wordEnd
    }
}

public enum SpokenWord {
    /// Characters. Long enough for four lines, short enough that the word stays on the card.
    public static let windowCharacters = 180

    /// `word` and `sentence` are document UTF-16 offsets. The returned range is
    /// into the trimmed sentence, which is what the panel draws.
    public static func line(sentence: TimingSpan, word: TimingSpan?) -> SpokenLine {
        let trimmed = sentence.text.trimmingCharacters(in: .whitespacesAndNewlines)
        let leading = sentence.text.prefix(while: { $0.isWhitespace }).utf16.count
        guard let word,
              word.end > word.start,
              word.start >= sentence.start,
              word.end <= sentence.end else {
            return window(text: trimmed, wordStart: nil, wordEnd: nil)
        }
        let start = word.start - sentence.start - leading
        let end = word.end - sentence.start - leading
        guard start >= 0, end <= trimmed.utf16.count, end > start else {
            return window(text: trimmed, wordStart: nil, wordEnd: nil)
        }
        return window(text: trimmed, wordStart: start, wordEnd: end)
    }

    public static func window(text: String, wordStart: Int?, wordEnd: Int?) -> SpokenLine {
        let count = text.utf16.count
        guard count > windowCharacters, let wordStart, let wordEnd, wordEnd > wordStart, wordEnd <= count else {
            return SpokenLine(text: text, wordStart: wordStart, wordEnd: wordEnd)
        }
        let margin = 24
        var from = max(0, wordStart - margin)
        var to = min(count, from + windowCharacters)
        if to - from < windowCharacters {
            from = max(0, to - windowCharacters)
        }
        from = snap(text, utf16: from, towardEnd: true)
        to = snap(text, utf16: to, towardEnd: false)
        if to <= from { return SpokenLine(text: text, wordStart: wordStart, wordEnd: wordEnd) }
        let slice = utf16Slice(text, from: from, to: to)
        var shown = slice
        if from > 0 { shown = "… " + shown }
        if to < count { shown += " …" }
        let prefix = from > 0 ? 2 : 0
        let start = prefix + (wordStart - from)
        let end = prefix + (wordEnd - from)
        guard end <= shown.utf16.count, start >= 0, end > start else {
            return SpokenLine(text: shown)
        }
        return SpokenLine(text: shown, wordStart: start, wordEnd: end)
    }

    /// A String range for a UTF-16 span. Nil when the span is not inside `text`.
    public static func stringRange(in text: String, start: Int, end: Int) -> Range<String.Index>? {
        guard start >= 0, end > start, end <= text.utf16.count else { return nil }
        let utf16 = text.utf16
        guard let lower = utf16.index(utf16.startIndex, offsetBy: start, limitedBy: utf16.endIndex),
              let upper = utf16.index(lower, offsetBy: end - start, limitedBy: utf16.endIndex),
              let startIndex = String.Index(lower, within: text),
              let endIndex = String.Index(upper, within: text) else {
            return nil
        }
        return startIndex..<endIndex
    }

    private static func snap(_ text: String, utf16 offset: Int, towardEnd: Bool) -> Int {
        let utf16 = text.utf16
        guard offset > 0, offset < utf16.count else { return offset }
        guard let index = utf16.index(utf16.startIndex, offsetBy: offset, limitedBy: utf16.endIndex) else {
            return offset
        }
        if String.Index(index, within: text) != nil { return offset }
        if towardEnd {
            var cursor = offset + 1
            while cursor < utf16.count {
                if let next = utf16.index(utf16.startIndex, offsetBy: cursor, limitedBy: utf16.endIndex),
                   String.Index(next, within: text) != nil {
                    return cursor
                }
                cursor += 1
            }
            return utf16.count
        }
        var cursor = offset - 1
        while cursor > 0 {
            if let next = utf16.index(utf16.startIndex, offsetBy: cursor, limitedBy: utf16.endIndex),
               String.Index(next, within: text) != nil {
                return cursor
            }
            cursor -= 1
        }
        return 0
    }

    private static func utf16Slice(_ text: String, from: Int, to: Int) -> String {
        guard let range = stringRange(in: text, start: from, end: to) else { return text }
        return String(text[range])
    }
}
