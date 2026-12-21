import Foundation

/// Click-to-jump is a playing control. Idle, paused, finished, and error do not seek.
public enum ClickToJump {
    public static func isActive(status: PlaybackStatus) -> Bool {
        switch status {
        case .playing, .loading:
            return true
        case .idle, .paused, .error:
            return false
        }
    }
}
