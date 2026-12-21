import Foundation

/// A read that is still the one the listener asked for.
///
/// Looking up the front window is async. A second shortcut, Stop, or Read again
/// starts a new attempt, and the lookup that returns later must not begin a read.
public struct ReadAttempt: Equatable, Sendable {
    public private(set) var token = 0

    public init() {}

    public mutating func start() -> Int {
        token += 1
        return token
    }

    public func isCurrent(_ token: Int) -> Bool {
        self.token == token
    }
}
