import Foundation

/// Shared size of the floating panel. The resting pill and the open card use
/// the same width so the left and right edges stay put.
public enum PanelMetrics {
    /// Points. Both states use this width.
    public static let width: Double = 400
    /// Points. The resting pill's height.
    public static let pillHeight: Double = 44
    /// Seconds. Height and cross-fade when Reduce Motion is off.
    public static let expandDuration: Double = 0.22
}
