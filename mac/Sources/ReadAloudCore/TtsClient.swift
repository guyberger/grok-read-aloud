import Foundation

/// Speech settings every request in a read shares.
///
/// Port of `SPEECH_FORMAT` in `src/common/tts-client.js`. Reading speed is not
/// one of them: the API is always asked for 1×, and the player time-stretches.
/// Codec, sample rate, and bitrate stay pinned so a later chunk cannot come
/// back at another rate and play at another pitch.
public enum SpeechFormat {
    public static let apiBase = "https://api.x.ai/v1"
    public static let maxRequestChars = 60_000
    public static let codec = "mp3"
    public static let sampleRate = 24_000
    public static let bitRate = 64_000
    public static let speed = 1
}

public struct SpeechSynthesis: Equatable, Sendable {
    public var audio: Data
    public var contentType: String
    public var duration: Double
    public var graphChars: [String]?
    public var graphTimes: [[Double]]?

    public init(
        audio: Data,
        contentType: String,
        duration: Double,
        graphChars: [String]? = nil,
        graphTimes: [[Double]]? = nil
    ) {
        self.audio = audio
        self.contentType = contentType
        self.duration = duration
        self.graphChars = graphChars
        self.graphTimes = graphTimes
    }
}

public struct TtsFailure: Error, Equatable, Sendable, LocalizedError {
    public var message: String
    public var status: Int
    public var retryable: Bool

    public var errorDescription: String? { message }

    public init(message: String, status: Int = 0, retryable: Bool = false) {
        self.message = message
        self.status = status
        self.retryable = retryable
    }
}

/// Turns an API error body into the failure the extension would show.
///
/// Kept separate from the network call so the redaction and the retry decision
/// can be tested without reaching `api.x.ai`.
public enum TtsErrorInterpreter {
    /// A 429 is normally worth retrying, unless the account has nothing left to spend.
    private static let exhausted = try! NSRegularExpression(
        pattern: #"\b(credit|credits|quota|balance|billing|spend|spending limit|payment|insufficient)\b"#,
        options: [.caseInsensitive]
    )

    public static func failure(status: Int, body: Data?, secrets: [String]) -> TtsFailure {
        let detail = errorDetail(parse(body))
        let safe = Redactor.redact(detail, secrets: secrets)
        if status == 401 || status == 403 {
            return TtsFailure(
                message: safe.isEmpty ? "API key was rejected. Check it in Settings." : safe,
                status: status
            )
        }
        if status == 400 && detail.range(of: "api key", options: [.caseInsensitive]) != nil {
            return TtsFailure(message: "API key was rejected. Check it in Settings.", status: 400)
        }
        if status == 429 {
            let retryable = exhausted.firstMatch(
                in: detail,
                range: NSRange(detail.startIndex..., in: detail)
            ) == nil
            return TtsFailure(
                message: safe.isEmpty ? "Rate limited by the API. Slowing down and retrying." : safe,
                status: 429,
                retryable: retryable
            )
        }
        if status >= 500 {
            return TtsFailure(
                message: safe.isEmpty ? "API error \(status)." : safe,
                status: status,
                retryable: true
            )
        }
        return TtsFailure(
            message: safe.isEmpty ? "API error \(status)." : safe,
            status: status
        )
    }

    private static func parse(_ data: Data?) -> Any? {
        guard let data, !data.isEmpty else { return nil }
        if let json = try? JSONSerialization.jsonObject(with: data) { return json }
        return String(data: data, encoding: .utf8)
    }

    /// The message text out of any of the shapes the API uses for errors.
    private static func errorDetail(_ body: Any?) -> String {
        guard let body else { return "" }
        if let text = body as? String { return text.trimmingCharacters(in: .whitespacesAndNewlines) }
        if let object = body as? [String: Any] {
            for key in ["error", "message", "detail", "code"] {
                let nested = errorDetail(object[key])
                if !nested.isEmpty { return nested }
            }
        }
        return ""
    }
}

/// Client for `POST /v1/tts` and `GET /v1/tts/voices`.
///
/// The request body comes from the shared reading engine, the same body the
/// extension posts: `voice_id`, language, speed 1, timestamps on, text
/// normalization off, and mp3 at 24 kHz / 64 kbps. There is no model field;
/// the voice id is the voice. Speed is not taken from the caller.
public struct TtsClient: Sendable {
    public init() {}

    public func listVoices(apiKey: String) async throws -> [Voice] {
        let data = try await send(url: endpoint("tts/voices"), method: "GET", apiKey: apiKey, body: nil)
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        let rows = json?["voices"] as? [[String: Any]] ?? []
        return rows.compactMap { row in
            let voiceId = (row["voice_id"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            guard !voiceId.isEmpty else { return nil }
            let name = (row["name"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return Voice(voiceId: voiceId, name: name.isEmpty ? voiceId : name)
        }
    }

    public func synthesize(
        apiKey: String,
        text: String,
        voiceId: String,
        language: String,
        bitRate: Int = SpeechFormat.bitRate,
        sampleRate: Int = SpeechFormat.sampleRate
    ) async throws -> SpeechSynthesis {
        let key = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        if key.isEmpty {
            throw TtsFailure(message: "No API key set. Add an xAI API key in Settings.")
        }
        if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            throw TtsFailure(message: "Nothing to read.")
        }
        if text.utf16.count > SpeechFormat.maxRequestChars {
            throw TtsFailure(
                message: "Chunk of \(text.utf16.count) characters exceeds the \(SpeechFormat.maxRequestChars) character limit."
            )
        }

        let payload = try ReadingEngine.shared.speechRequest(
            text: text,
            voiceId: voiceId,
            language: language.isEmpty ? "en" : language,
            sampleRate: sampleRate,
            bitRate: bitRate
        )
        let body = try JSONSerialization.data(withJSONObject: payload)
        let data = try await send(url: endpoint("tts"), method: "POST", apiKey: key, body: body)
        return try Self.decodeSynthesis(data)
    }

    /// The audio payload, or a failure that names no credential.
    /// Malformed JSON, a missing field, and empty or truncated audio all fail here.
    public static func decodeSynthesis(_ data: Data) throws -> SpeechSynthesis {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw TtsFailure(message: "API response contained no audio.")
        }
        guard let audioText = json["audio"] as? String,
              let audio = Data(base64Encoded: audioText, options: [.ignoreUnknownCharacters]),
              !audio.isEmpty else {
            throw TtsFailure(message: "API response contained no audio.")
        }
        let contentType = (json["content_type"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "audio/mpeg"
        let duration = number(json["duration"]) ?? 0
        let timestamps = json["audio_timestamps"] as? [String: Any]
        let graphChars = timestamps?["graph_chars"] as? [String]
        let graphTimes = (timestamps?["graph_times"] as? [[Any]])?.compactMap { pair -> [Double]? in
            let numbers = pair.compactMap { number($0) }
            return numbers.count >= 2 ? [numbers[0], numbers[1]] : nil
        }
        return SpeechSynthesis(
            audio: audio,
            contentType: contentType,
            duration: duration,
            graphChars: graphChars,
            graphTimes: graphTimes
        )
    }

    public func synthesizeWithRetry(
        apiKey: String,
        text: String,
        voiceId: String,
        language: String,
        attempts: Int = 3
    ) async throws -> SpeechSynthesis {
        let tries = max(1, attempts)
        var lastError: Error?
        for attempt in 0..<tries {
            do {
                return try await synthesize(apiKey: apiKey, text: text, voiceId: voiceId, language: language)
            } catch {
                if Self.isCancellation(error) { throw CancellationError() }
                lastError = error
                let retryable = (error as? TtsFailure)?.retryable ?? true
                if !retryable || attempt == tries - 1 { throw error }
                let delay = UInt64(600_000_000) << attempt
                try await Task.sleep(nanoseconds: delay)
            }
        }
        throw lastError ?? TtsFailure(message: "The request failed.")
    }

    private func endpoint(_ path: String) -> URL {
        URL(string: "\(SpeechFormat.apiBase)/\(path)")!
    }

    private func send(url: URL, method: String, apiKey: String, body: Data?) async throws -> Data {
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let body { request.httpBody = body }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            if Self.isCancellation(error) { throw CancellationError() }
            throw TtsFailure(
                message: Redactor.publicError(error, secrets: [apiKey]),
                retryable: true
            )
        }
        guard let http = response as? HTTPURLResponse else {
            throw TtsFailure(message: "The request failed.", retryable: true)
        }
        if (200..<300).contains(http.statusCode) { return data }
        throw TtsErrorInterpreter.failure(status: http.statusCode, body: data, secrets: [apiKey])
    }

    /// `JSONSerialization` boxes numbers as `NSNumber`, not `Double` or `Int`.
    private static func number(_ value: Any?) -> Double? {
        if let number = value as? Double { return number }
        if let number = value as? Int { return Double(number) }
        if let number = value as? NSNumber { return number.doubleValue }
        return nil
    }

    private static func isCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        if let urlError = error as? URLError, urlError.code == .cancelled { return true }
        return false
    }
}
