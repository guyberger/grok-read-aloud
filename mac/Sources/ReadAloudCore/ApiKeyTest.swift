import Foundation

/// Result of the Settings "Test API key" control.
///
/// The phase is the whole UI state. A failure carries the redacted message
/// and never the key that was sent.
public enum ApiKeyTestPhase: Equatable, Sendable {
    case idle
    case testing
    case works
    case failed(String)
}

/// Decides whether a key test can start, and what a response means.
///
/// The typed field wins over the saved key. An empty pair does not start a
/// request. HTTP handling matches the speech client: 2xx works, and every
/// other status uses the same redacted failure the dock would show.
public enum ApiKeyTest {
    public static let testingMessage = "Testing API key…"
    public static let worksMessage = "API key works."
    public static let missingMessage = "No API key set. Paste one, or save one in the Keychain."

    public struct Start: Equatable, Sendable {
        public var phase: ApiKeyTestPhase
        public var key: String?

        public init(phase: ApiKeyTestPhase, key: String?) {
            self.phase = phase
            self.key = key
        }
    }

    public static func start(typedKey: String, savedKey: String?) -> Start {
        let typed = typedKey.trimmingCharacters(in: .whitespacesAndNewlines)
        let saved = savedKey?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let key = typed.isEmpty ? saved : typed
        if key.isEmpty {
            return Start(phase: .failed(missingMessage), key: nil)
        }
        return Start(phase: .testing, key: key)
    }

    public static func finish(error: Error?, secrets: [String]) -> ApiKeyTestPhase {
        guard let error else { return .works }
        let message = Redactor.publicError(error, secrets: secrets)
        if message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return .failed("The request failed.")
        }
        return .failed(message)
    }

    public static func finishHTTP(status: Int, body: Data?, secrets: [String]) -> ApiKeyTestPhase {
        if (200..<300).contains(status) { return .works }
        let failure = TtsErrorInterpreter.failure(status: status, body: body, secrets: secrets)
        return finish(error: failure, secrets: secrets)
    }

    public static func message(for phase: ApiKeyTestPhase) -> String {
        switch phase {
        case .idle:
            return ""
        case .testing:
            return testingMessage
        case .works:
            return worksMessage
        case .failed(let message):
            return message
        }
    }
}
