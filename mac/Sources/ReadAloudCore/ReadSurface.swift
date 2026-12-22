import Foundation

/// What the floating dock is allowed to paint while a read is starting.
///
/// The shortcut shows a placeholder before the front window has been read.
/// That placeholder must give way as soon as the queue is loading, playing,
/// or in error. Leaving it up hides a failed request and a read that is
/// already speaking.
public enum ReadSurface {
    public static let preparingExcerpt = "Reading the front window…"
    public static let preparingLabel = "Reading…"
    public static let lookupTimeoutSeconds = 20.0
    public static let lookupTimeoutMessage = "The front window didn't respond. Try again, or use Read Clipboard."

    /// The lookup line stays only while nothing has been queued and nothing has failed.
    public static func keepsPreparingPlaceholder(mode: PanelMode, status: PlaybackStatus) -> Bool {
        guard mode == .preparing else { return false }
        switch status {
        case .idle:
            return true
        case .loading, .playing, .paused, .error:
            return false
        }
    }

    /// An access prompt, a panel notice, or a playback error replaces the sentence.
    public static func showsNotice(status: PlaybackStatus, message: String, access: Bool, panelNotice: Bool) -> Bool {
        if access || panelNotice { return true }
        let trimmed = message.trimmingCharacters(in: .whitespacesAndNewlines)
        switch status {
        case .error:
            return !trimmed.isEmpty
        case .idle, .loading, .playing, .paused:
            return false
        }
    }
}
