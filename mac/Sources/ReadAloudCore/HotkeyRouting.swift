import Foundation

/// What a global shortcut asked for.
public enum PanelHotkey: Equatable, Sendable {
    /// Always starts a read of the current selection or focus.
    case read
    /// Pauses a read that is going, or resumes one that is paused.
    case pauseResume
}

/// What the player should do. Starting a read replaces whatever is playing.
public enum HotkeyRoute: Equatable, Sendable {
    case startRead
    case pause
    case resume
    case none
}

public enum HotkeyRouting {
    public static func route(_ hotkey: PanelHotkey, status: PlaybackStatus) -> HotkeyRoute {
        switch hotkey {
        case .read:
            return .startRead
        case .pauseResume:
            switch status {
            case .playing, .loading:
                return .pause
            case .paused:
                return .resume
            case .idle, .error:
                return .none
            }
        }
    }
}
