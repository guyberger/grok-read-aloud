import Foundation

/// A rectangle in screen points. The origin is the bottom-left, as AppKit uses.
public struct PanelRect: Equatable, Sendable {
    public var x: Double
    public var y: Double
    public var width: Double
    public var height: Double

    public init(x: Double, y: Double, width: Double, height: Double) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }

    public var maxX: Double { x + width }
    public var maxY: Double { y + height }
}

/// Keeps the floating panel inside the visible screen.
///
/// The pill and the card share one width. Growth keeps the top edge put, and
/// slides upward only when the card would otherwise leave the bottom of the screen.
public enum PanelPlacement {
    public static func initial(
        visible: PanelRect,
        width: Double,
        height: Double,
        marginX: Double = 16,
        marginY: Double = 12
    ) -> PanelRect {
        let size = clamped(width: width, height: height, visible: visible)
        let proposed = PanelRect(
            x: visible.maxX - size.width - marginX,
            y: visible.maxY - size.height - marginY,
            width: size.width,
            height: size.height
        )
        return fitted(current: proposed, visible: visible, width: size.width, height: size.height)
    }

    public static func fitted(current: PanelRect, visible: PanelRect, width: Double, height: Double) -> PanelRect {
        let size = clamped(width: width, height: height, visible: visible)
        var frame = PanelRect(
            x: current.x,
            y: current.maxY - size.height,
            width: size.width,
            height: size.height
        )
        if frame.y < visible.y { frame.y = visible.y }
        if frame.maxY > visible.maxY { frame.y = visible.maxY - size.height }
        if frame.x < visible.x { frame.x = visible.x }
        if frame.maxX > visible.maxX { frame.x = visible.maxX - size.width }
        return frame
    }

    private static func clamped(width: Double, height: Double, visible: PanelRect) -> (width: Double, height: Double) {
        let width = min(max(width, 1), max(visible.width, 1))
        let height = min(max(height, 1), max(visible.height, 1))
        return (width, height)
    }
}
