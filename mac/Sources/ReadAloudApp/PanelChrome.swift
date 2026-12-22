import AppKit
import QuartzCore
import ReadAloudCore
import SwiftUI

/// Borderless panel that can still become key, so Escape and the controls work.
final class ReadAloudPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

/// Hosting view with no rectangular fill of its own. The panel material sits
/// behind it; an opaque hosting layer is the light square outside the capsule.
final class ClearHostingView<Content: View>: NSHostingView<Content> {
    /// The dock's revealed block changes the ideal height after the first layout.
    var onIntrinsicChange: (() -> Void)?

    override var isOpaque: Bool { false }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        wantsLayer = true
        layer?.isOpaque = false
        layer?.backgroundColor = NSColor.clear.cgColor
    }

    override func invalidateIntrinsicContentSize() {
        super.invalidateIntrinsicContentSize()
        let callback = onIntrinsicChange
        DispatchQueue.main.async {
            callback?()
        }
    }
}

/// Popover material masked to the panel outline.
///
/// SwiftUI's material is a behind-window blur composited for the view's
/// rectangle. A capsule fill does not mask that blur, so the square corners
/// stay visible. `maskImage` is the AppKit mask for that blur. When this view
/// is the window content view, the same mask is what the window shadow follows.
final class PanelMaterialView: NSVisualEffectView {
    private var appliedSize: NSSize = .zero
    private var appliedRadius: CGFloat = -1

    override var isOpaque: Bool { false }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        material = .popover
        blendingMode = .behindWindow
        state = .active
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func layout() {
        super.layout()
        let size = bounds.size
        guard size.width > 1, size.height > 1 else { return }
        let radius = min(
            CGFloat(PanelMetrics.cornerRadius(height: Double(size.height))),
            min(size.width, size.height) / 2
        )
        for subview in subviews where subview.frame != bounds {
            subview.frame = bounds
        }
        clipHostingViews(radius: radius)

        let sizeChanged = abs(size.width - appliedSize.width) > 0.5
            || abs(size.height - appliedSize.height) > 0.5
        let radiusChanged = abs(radius - appliedRadius) > 0.25
        guard sizeChanged || radiusChanged || maskImage == nil else { return }
        appliedSize = size
        appliedRadius = radius
        maskImage = PanelCornerMask.image(size: size)
        window?.invalidateShadow()
    }

    /// The hosting view's own layer is square even when its SwiftUI content is
    /// clipped. Round that layer to the same outline so it cannot peek out.
    private func clipHostingViews(radius: CGFloat) {
        for subview in subviews {
            subview.wantsLayer = true
            subview.layer?.isOpaque = false
            subview.layer?.backgroundColor = NSColor.clear.cgColor
            subview.layer?.cornerRadius = radius
            subview.layer?.cornerCurve = .continuous
            subview.layer?.masksToBounds = true
        }
    }
}

enum PanelCornerMask {
    /// Alpha mask for the material. Opaque inside `PanelOutline`, clear in the
    /// corners, so the blur and the window shadow follow the same curve as the hairline.
    static func image(size: NSSize) -> NSImage? {
        guard size.width >= 1, size.height >= 1 else { return nil }
        let cgPath = PanelOutline().path(in: CGRect(origin: .zero, size: size)).cgPath
        return NSImage(size: size, flipped: false) { rect in
            guard let ctx = NSGraphicsContext.current?.cgContext else { return false }
            ctx.saveGState()
            ctx.translateBy(x: rect.minX, y: rect.minY)
            ctx.addPath(cgPath)
            ctx.setFillColor(NSColor.black.cgColor)
            ctx.fillPath()
            ctx.restoreGState()
            return true
        }
    }
}

/// Outline shared by the clip and the hairline. The radius comes from the
/// view's current height, so it tracks the collapse animation.
struct PanelOutline: InsettableShape {
    var insetAmount: CGFloat = 0

    func path(in rect: CGRect) -> Path {
        let rect = rect.insetBy(dx: insetAmount, dy: insetAmount)
        guard rect.width > 0, rect.height > 0 else { return Path() }
        let radius = max(
            0,
            CGFloat(PanelMetrics.cornerRadius(height: Double(rect.height))) - insetAmount
        )
        return RoundedRectangle(cornerRadius: radius, style: .continuous).path(in: rect)
    }

    func inset(by amount: CGFloat) -> PanelOutline {
        var copy = self
        copy.insetAmount += amount
        return copy
    }
}
