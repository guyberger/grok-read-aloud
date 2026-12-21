import Foundation

/// How long the floating panel stays up, and when it may close.
///
/// A finished read lingers so Read again is reachable. The pointer resting on
/// the panel holds that linger. An access prompt stays until the listener
/// dismisses it or starts a read.
public enum PanelMode: Equatable, Sendable {
    case hidden
    case live
    case finished
    case accessPrompt
    /// The shortcut landed and the page lookup has not returned yet.
    case preparing
    /// A failure the listener can read, with no read underneath it.
    case notice
}

public struct PanelClock: Equatable, Sendable {
    public static let lingerSeconds: TimeInterval = 8

    public private(set) var mode: PanelMode = .hidden
    public private(set) var hovering = false
    public private(set) var deadline: Date?

    public init() {}

    public var isVisible: Bool {
        switch mode {
        case .hidden:
            return false
        case .live, .finished, .accessPrompt, .preparing, .notice:
            return true
        }
    }

    public var showsReadAgain: Bool {
        mode == .finished
    }

    public mutating func readingStarted() {
        mode = .live
        deadline = nil
    }

    public mutating func readingFinished(now: Date) {
        mode = .finished
        deadline = hovering ? nil : now.addingTimeInterval(Self.lingerSeconds)
    }

    public mutating func stopped() {
        mode = .hidden
        hovering = false
        deadline = nil
    }

    public mutating func showAccessPrompt() {
        mode = .accessPrompt
        deadline = nil
    }

    public mutating func beginPreparing() {
        mode = .preparing
        deadline = nil
    }

    public mutating func showNotice() {
        mode = .notice
        deadline = nil
    }

    /// Hovering a finished panel clears the deadline. Leaving it starts a fresh linger.
    public mutating func setHovering(_ hovering: Bool, now: Date) {
        self.hovering = hovering
        guard mode == .finished else { return }
        if hovering {
            deadline = nil
        } else {
            deadline = now.addingTimeInterval(Self.lingerSeconds)
        }
    }

    /// Hides a finished panel whose linger has elapsed. Returns whether it closed.
    @discardableResult
    public mutating func tick(now: Date) -> Bool {
        guard mode == .finished, !hovering, let deadline, now >= deadline else { return false }
        mode = .hidden
        self.hovering = false
        self.deadline = nil
        return true
    }
}
