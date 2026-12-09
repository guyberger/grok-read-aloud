import Foundation

/// Closing the floating panel stops the read and hides the panel.
/// The next read shows the panel again.
public enum PanelClose {
    /// Escape closes the panel only while that panel is key, or the pointer is on it.
    public static func shouldClose(isKey: Bool, isHovered: Bool) -> Bool {
        isKey || isHovered
    }

    /// Same end state as stop, then hide. A later `readingStarted` shows the panel.
    public static func apply(clock: inout PanelClock, queue: inout PlaybackQueue) -> QueueEffect {
        clock.stopped()
        return queue.stop()
    }
}
