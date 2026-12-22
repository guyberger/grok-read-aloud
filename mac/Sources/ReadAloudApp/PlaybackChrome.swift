import AppKit
import ReadAloudCore
import SwiftUI

/// The sentence on the panel, with the spoken word marked.
struct FollowSentence: View {
    var text: String
    var wordStart: Int
    var wordEnd: Int

    var body: some View {
        Text(styled)
            .font(.system(size: 16, weight: .regular))
            .foregroundStyle(.primary)
            .lineLimit(4)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var styled: AttributedString {
        let shown = text.isEmpty ? " " : text
        var attributed = AttributedString(shown)
        guard wordStart >= 0, wordEnd > wordStart,
              let range = SpokenWord.stringRange(in: shown, start: wordStart, end: wordEnd),
              let span = Range(range, in: attributed) else {
            return attributed
        }
        attributed[span].font = .system(size: 16, weight: .semibold)
        attributed[span].backgroundColor = ReadAloudColor.accent.opacity(0.22)
        return attributed
    }
}

/// The shared progress bar. A click seeks only while loading or playing.
///
/// The hit target is an AppKit view. A SwiftUI drag on this panel never sees
/// the mouse: the borderless window treats the background as a drag, so the
/// gesture ends without a jump and the bar appears dead.
struct ScrubBar: View {
    var progress: Double
    var active: Bool
    var onPreview: ((Double) -> Void)? = nil
    var onJump: (Double) -> Void

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.primary.opacity(0.14))
                    .frame(height: 5)
                Capsule()
                    .fill(ReadAloudColor.accent)
                    .frame(width: max(0, proxy.size.width * min(1, max(0, progress))), height: 5)
                ScrubCatcher(active: active, onPreview: onPreview, onJump: onJump)
            }
            .frame(maxHeight: .infinity, alignment: .center)
        }
        .frame(height: 14)
        .accessibilityLabel("Reading progress")
        .help(active ? "Jump to this point" : "")
    }
}

/// Claims the mouse so a scrub is not turned into a window drag.
private struct ScrubCatcher: NSViewRepresentable {
    var active: Bool
    var onPreview: ((Double) -> Void)?
    var onJump: (Double) -> Void

    func makeNSView(context: Context) -> ScrubHitView {
        let view = ScrubHitView()
        view.onPreview = onPreview
        view.onCommit = onJump
        view.scrubbingEnabled = active
        return view
    }

    func updateNSView(_ view: ScrubHitView, context: Context) {
        view.onPreview = onPreview
        view.onCommit = onJump
        view.scrubbingEnabled = active
    }
}

private final class ScrubHitView: NSView {
    var scrubbingEnabled = false
    var onPreview: ((Double) -> Void)?
    var onCommit: (Double) -> Void = { _ in }

    override var isOpaque: Bool { false }
    override var mouseDownCanMoveWindow: Bool { false }

    override func hitTest(_ point: NSPoint) -> NSView? {
        // `point` is in the superview. Comparing it to `bounds` misses the bar
        // whenever this view is not sitting at the superview origin.
        let local = superview.map { convert(point, from: $0) } ?? point
        return bounds.contains(local) ? self : nil
    }

    override func mouseDown(with event: NSEvent) {
        scrub(event, commit: false)
    }

    override func mouseDragged(with event: NSEvent) {
        scrub(event, commit: false)
    }

    override func mouseUp(with event: NSEvent) {
        scrub(event, commit: true)
    }

    private func scrub(_ event: NSEvent, commit: Bool) {
        guard scrubbingEnabled, bounds.width > 1 else { return }
        let point = convert(event.locationInWindow, from: nil)
        let fraction = min(0.999, max(0, point.x / bounds.width))
        let preview = onPreview
        let commitAction = onCommit
        // The closures update the main-actor model. Calling them straight from
        // AppKit leaves the Swift executor unset, and the next SwiftUI button
        // faults inside MainActor.assumeIsolated.
        Task { @MainActor in
            if commit {
                commitAction(fraction)
            } else {
                preview?(fraction)
            }
        }
    }
}
