import Foundation

/// What a second launch should put on screen.
///
/// The app runs as an accessory. Launching it again while it is already
/// running delivers a reopen with no window, and the system would otherwise
/// leave the listener looking at whatever was already in front.
public struct ReopenRequest: Equatable, Sendable {
    public var activate: Bool
    public var openMenuBar: Bool
    public var showPanel: Bool
    public var showSettings: Bool

    public init(activate: Bool, openMenuBar: Bool, showPanel: Bool, showSettings: Bool) {
        self.activate = activate
        self.openMenuBar = openMenuBar
        self.showPanel = showPanel
        self.showSettings = showSettings
    }
}

public enum AppReopen {
    /// `menuBarReachable` is whether the status item can take a click.
    /// A panel that is already up wins, so a read is not covered by settings.
    /// When nothing is up, the menu bar is the surface. Settings is the
    /// window that stays when the status item cannot be opened.
    public static func request(
        hasVisibleWindows: Bool,
        panelVisible: Bool,
        settingsVisible: Bool,
        menuBarReachable: Bool
    ) -> ReopenRequest {
        if panelVisible {
            return ReopenRequest(activate: true, openMenuBar: false, showPanel: true, showSettings: false)
        }
        if settingsVisible {
            return ReopenRequest(activate: true, openMenuBar: false, showPanel: false, showSettings: true)
        }
        if hasVisibleWindows {
            return ReopenRequest(activate: true, openMenuBar: false, showPanel: false, showSettings: false)
        }
        if menuBarReachable {
            return ReopenRequest(activate: true, openMenuBar: true, showPanel: false, showSettings: false)
        }
        return ReopenRequest(activate: true, openMenuBar: false, showPanel: false, showSettings: true)
    }

    /// The status item was listed, but the click did not open the popover.
    public static func afterMenuBarMiss() -> ReopenRequest {
        ReopenRequest(activate: true, openMenuBar: false, showPanel: false, showSettings: true)
    }
}
