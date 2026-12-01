import Foundation
import os
import ReadAloudCore

/// Logs only after redaction. A credential must not reach the system log.
enum SafeLog {
    private static let logger = Logger(subsystem: "com.grok.read-aloud", category: "app")

    static func error(_ message: String, secrets: [String] = []) {
        let safe = Redactor.redact(message, secrets: secrets)
        let line = safe.isEmpty ? "The request failed." : safe
        logger.error("\(line, privacy: .public)")
    }
}
