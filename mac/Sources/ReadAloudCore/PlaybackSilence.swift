import Foundation

/// Whether an engine command may leave the current buffer paused in place.
///
/// A listener pause holds the playhead. A skip, a failure, or a finished chunk
/// only uses `.pause` to mean "be quiet", and that has to stop the device or
/// the old audio keeps the output running.
public enum PlaybackSilence {
    public static func stopsEngine(engine: QueueEngine, status: PlaybackStatus) -> Bool {
        switch engine {
        case .stop:
            return true
        case .pause:
            return status != .paused
        case .play, .none:
            return false
        }
    }
}
