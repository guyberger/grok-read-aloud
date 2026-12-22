import Foundation

/// The fraction through the chunk now playing.
///
/// The device clock is the render time of the buffer. A short selection often
/// reports that time as stuck at the start, and a scrub's first samples are
/// still the buffer from before the click. Either one leaves the bar where it
/// was. The bar walks from `anchor` by listening time instead, and only takes
/// a device sample that has moved forward of that anchor.
public enum PlayheadClock {
    public static func fraction(
        anchor: Double,
        rendered: Double?,
        elapsed: Double,
        duration: Double,
        playing: Bool
    ) -> Double {
        let start = unit(anchor)
        let walked: Double
        if playing, duration.isFinite, duration > 0, elapsed.isFinite, elapsed > 0 {
            walked = min(0.999, max(0, start + elapsed / duration))
        } else {
            walked = start
        }
        guard let rendered, rendered.isFinite else { return walked }
        let device = unit(rendered)
        if device + 0.02 < start { return walked }
        if abs(device - start) < 0.001 { return walked }
        return device
    }

    private static func unit(_ value: Double) -> Double {
        guard value.isFinite else { return 0 }
        return min(1, max(0, value))
    }
}

/// What the duration bar paints while a seek is in flight.
public enum DockProgress {
    /// `playheadReady` is false until the chunk the bar is showing is the one
    /// in the player. A click made before that audio is attached keeps
    /// `pending` on the bar instead of snapping back to the start.
    public static func displayed(playhead: Double, pending: Double?, playheadReady: Bool) -> Double {
        if let pending, pending.isFinite, !playheadReady {
            return min(0.999, max(0, pending))
        }
        guard playheadReady else { return 0 }
        guard playhead.isFinite else { return 0 }
        return min(1, max(0, playhead))
    }
}
