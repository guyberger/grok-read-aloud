import Foundation

/// Shared size of the floating panel. The resting pill and the open card use
/// the same width so the left and right edges stay put.
public enum PanelMetrics {
    /// Points. Both states use this width.
    public static let width: Double = 400
    /// Points. The resting pill's height.
    public static let pillHeight: Double = 44
    /// Points. Continuous corner radius of the open card.
    public static let expandedCornerRadius: Double = 14
    /// Seconds. Height and cross-fade when Reduce Motion is off.
    public static let expandDuration: Double = 0.22

    /// Corner radius of the floating window at `height`.
    ///
    /// The resting pill is a capsule. Over the next pill-height of growth the
    /// radius eases from that capsule to the card's continuous radius, and
    /// stays there. It never grows with the window, so the open and close
    /// don't bulge a corner or leave the rectangular frame showing.
    public static func cornerRadius(height: Double) -> Double {
        guard height.isFinite, height > 0 else { return 0 }
        let capsule = height / 2
        if height <= pillHeight {
            return capsule
        }
        let progress = min(1, (height - pillHeight) / pillHeight)
        let eased = progress * progress * (3 - 2 * progress)
        let pillCapsule = pillHeight / 2
        let blended = pillCapsule + (expandedCornerRadius - pillCapsule) * eased
        return min(capsule, blended)
    }
}
