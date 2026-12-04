import Foundation

/// The one place an upstream error becomes text a person can see.
///
/// Port of `src/common/redact.js`. An API rejection sometimes quotes the
/// credential it was given. That string must not reach the panel, a notice,
/// or a log line. Callers hand in the secrets they hold, and every shaped
/// token is removed whether or not it was one of those.
public enum Redactor {
    public static let minimumEcho = 8

    /// `Bearer <token>`, stopped at the first character that cannot be part of one.
    private static let bearer = try! NSRegularExpression(
        pattern: #"\bBearer\s+[A-Za-z0-9._~+/=-]{8,}"#,
        options: [.caseInsensitive]
    )

    /// `sk-` and `xai-` tokens. Short enough to catch a real key, long enough to leave ordinary words.
    private static let styledKey = try! NSRegularExpression(
        pattern: #"\b(?:sk|xai)-[A-Za-z0-9_-]{12,}"#
    )

    /// A signed JWT. Three base64url parts, the first beginning `eyJ`.
    private static let jwt = try! NSRegularExpression(
        pattern: #"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"#
    )

    /// Remove known secrets and shaped tokens from `text`.
    public static func redact(_ text: String?, secrets: [String] = []) -> String {
        var out = text ?? ""
        var seen = Set<String>()
        var values: [String] = []
        for secret in secrets {
            let value = secret.trimmingCharacters(in: .whitespacesAndNewlines)
            if value.count < minimumEcho || seen.contains(value) { continue }
            seen.insert(value)
            values.append(value)
        }
        values.sort { $0.count > $1.count }
        for secret in values {
            out = stripSecret(out, secret: secret)
        }
        out = replacing(bearer, in: out, with: "")
        out = replacing(styledKey, in: out, with: "")
        out = replacing(jwt, in: out, with: "")
        return tidy(out)
    }

    /// The string to show for an error. A message that was only a credential
    /// becomes a status, which is still enough to say the request failed.
    public static func publicMessage(_ text: String?, status: Int = 0, secrets: [String] = []) -> String {
        let cleaned = redact(text, secrets: secrets)
        if !cleaned.isEmpty { return cleaned }
        if status > 0 { return "The request failed (\(status))." }
        return "The request failed."
    }

    public static func publicError(_ error: Error, secrets: [String] = []) -> String {
        if let failure = error as? TtsFailure {
            return publicMessage(failure.message, status: failure.status, secrets: secrets)
        }
        if let localized = error as? LocalizedError, let description = localized.errorDescription {
            return publicMessage(description, secrets: secrets)
        }
        return publicMessage(String(describing: error), secrets: secrets)
    }

    /// ASCII case fold that keeps indexes aligned with the original string.
    private static func fold(_ text: String) -> String {
        String(text.map { character in
            guard let scalar = character.unicodeScalars.first,
                  character.unicodeScalars.count == 1,
                  scalar.value >= 65, scalar.value <= 90,
                  let lower = UnicodeScalar(scalar.value + 32) else {
                return character
            }
            return Character(lower)
        })
    }

    /// Remove `secret` and any long contiguous echo of it.
    ///
    /// A rejection often quotes a prefix or a suffix rather than the whole
    /// value. Any run of `minimumEcho` or more characters that actually occurs
    /// inside the secret is part of that quote, so it goes too.
    private static func stripSecret(_ text: String, secret: String) -> String {
        if secret.count < minimumEcho || text.isEmpty { return text }
        let foldedSecret = fold(secret)
        let original = Array(text)
        let folded = Array(fold(text))
        var out = ""
        var cursor = 0
        var index = 0
        while index < folded.count {
            let room = min(foldedSecret.count, folded.count - index)
            var matched = 0
            var length = room
            while length >= minimumEcho {
                let slice = String(folded[index..<(index + length)])
                if foldedSecret.contains(slice) {
                    matched = length
                    break
                }
                length -= 1
            }
            if matched < minimumEcho {
                index += 1
                continue
            }
            out += String(original[cursor..<index])
            index += matched - 1
            cursor = index + 1
            index += 1
        }
        if cursor < original.count {
            out += String(original[cursor...])
        }
        return out
    }

    /// Collapse the gaps a removal leaves, without touching a sentence that
    /// never held a secret. A trailing colon that only introduced the
    /// credential goes; a period that ends a real message stays.
    private static func tidy(_ text: String) -> String {
        var out = text
        out = replacing(#"[ \t]{2,}"#, in: out, with: " ")
        out = replacing(#"[ \t]+([,.;:])"#, in: out, with: "$1")
        out = replacing(#"[:\s,-]+$"#, in: out, with: "")
        out = replacing(#"^[\s,:-]+"#, in: out, with: "")
        return out.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func replacing(_ pattern: String, in text: String, with template: String) -> String {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return text }
        return replacing(regex, in: text, with: template)
    }

    private static func replacing(_ regex: NSRegularExpression, in text: String, with template: String) -> String {
        let range = NSRange(text.startIndex..., in: text)
        return regex.stringByReplacingMatches(in: text, range: range, withTemplate: template)
    }
}
