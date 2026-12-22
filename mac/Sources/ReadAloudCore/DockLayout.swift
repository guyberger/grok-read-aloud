import Foundation

/// A rectangle in the dock's own coordinates. The origin is the top-left and
/// y grows downward, matching the SwiftUI row.
public struct DockFrame: Equatable, Sendable {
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

/// Frames for the controls that exist in both dock sizes.
///
/// Hover adds a block under `extensionOriginY`. It does not rebuild the top
/// row, so the reading line, the rate, the play button, and the duration bar
/// keep these frames.
public struct DockChrome: Equatable, Sendable {
    public var width: Double
    public var height: Double
    public var readingLine: DockFrame
    public var rate: DockFrame
    public var play: DockFrame
    public var scrub: DockFrame
    public var extensionOriginY: Double

    public init(
        width: Double,
        height: Double,
        readingLine: DockFrame,
        rate: DockFrame,
        play: DockFrame,
        scrub: DockFrame,
        extensionOriginY: Double
    ) {
        self.width = width
        self.height = height
        self.readingLine = readingLine
        self.rate = rate
        self.play = play
        self.scrub = scrub
        self.extensionOriginY = extensionOriginY
    }
}

public enum DockLayout {
    public static let minimizedHeight = PanelMetrics.pillHeight
    public static let inset = 12.0
    public static let playSide = 28.0
    public static let rateWidth = 56.0
    public static let controlGap = 8.0
    /// The sentence line and the bar under it, inside the minimized row.
    public static let lineHeight = 20.0
    public static let scrubHeight = 14.0
    public static let lineToScrub = 2.0
    /// Used when hover opens the card before SwiftUI has measured it.
    /// A zero measurement used to leave the window at 44pt with the card clipped inside it.
    public static let fallbackExtension = 400.0

    /// The block under the dock. A measurement that has not landed yet still
    /// opens the card, so the window cannot stay pill-height while the content changes.
    public static func resolvedExtension(_ measured: Double, expanded: Bool) -> Double {
        guard expanded else { return 0 }
        guard measured.isFinite, measured >= 40 else { return fallbackExtension }
        return measured
    }

    public static func chrome(
        expanded: Bool,
        width: Double = PanelMetrics.width,
        extensionHeight: Double = 0
    ) -> DockChrome {
        let play = DockFrame(
            x: width - inset - playSide,
            y: (minimizedHeight - playSide) / 2,
            width: playSide,
            height: playSide
        )
        let rate = DockFrame(
            x: play.x - controlGap - rateWidth,
            y: play.y,
            width: rateWidth,
            height: playSide
        )
        let textWidth = max(0, rate.x - controlGap - inset)
        let stack = lineHeight + lineToScrub + scrubHeight
        let stackTop = (minimizedHeight - stack) / 2
        let readingLine = DockFrame(x: inset, y: stackTop, width: textWidth, height: lineHeight)
        let scrub = DockFrame(
            x: inset,
            y: stackTop + lineHeight + lineToScrub,
            width: textWidth,
            height: scrubHeight
        )
        let extra = expanded ? max(0, extensionHeight) : 0
        return DockChrome(
            width: width,
            height: minimizedHeight + extra,
            readingLine: readingLine,
            rate: rate,
            play: play,
            scrub: scrub,
            extensionOriginY: minimizedHeight
        )
    }
}

/// The words on the floating dock.
public enum DockCopy {
    /// The sentence being spoken, when there is one. A notice replaces it.
    /// The document title is only a stand-in, and the line is never blank:
    /// an empty dock is what made a selection look like it had no text.
    public static func readingLine(excerpt: String, title: String, notice: String, showingNotice: Bool) -> String {
        if showingNotice {
            let note = notice.trimmingCharacters(in: .whitespacesAndNewlines)
            if !note.isEmpty { return note }
        }
        let sentence = excerpt.trimmingCharacters(in: .whitespacesAndNewlines)
        if !sentence.isEmpty { return sentence }
        let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
        if !name.isEmpty { return name }
        return "Read Aloud"
    }

    /// Whether `excerpt` is the text of a read the dock should show.
    public static func showsReadingText(excerpt: String, status: PlaybackStatus) -> Bool {
        let sentence = excerpt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !sentence.isEmpty else { return false }
        switch status {
        case .loading, .playing, .paused:
            return true
        case .idle, .error:
            return false
        }
    }
}

/// Where a card taller than its window sits, and when the window still has to move.
///
/// AppKit's origin is the bottom-left and y grows upward. Pinning the child to
/// the top keeps the reading line in the pill. Centering it (`(host - child) / 2`)
/// is what put "Reading…" and the transport buttons in the 44pt slice.
public enum DockPin {
    public static func topOriginY(childHeight: Double, hostHeight: Double) -> Double {
        guard childHeight.isFinite, hostHeight.isFinite, hostHeight > 0 else { return 0 }
        if childHeight <= hostHeight + 0.5 { return 0 }
        return hostHeight - childHeight
    }

    /// Compare the live window, not the last height that was requested.
    /// A frame the animator dropped used to look applied and then never retry.
    public static func needsFrameChange(frameHeight: Double, targetHeight: Double) -> Bool {
        guard frameHeight.isFinite, targetHeight.isFinite else { return true }
        return abs(frameHeight - targetHeight) > 0.5
    }
}
