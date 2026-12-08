import Foundation
import ReadAloudCore

/// Settings that are not the API key. The key lives in the Keychain.
enum Preferences {
    private static let defaults = UserDefaults.standard

    static var voiceId: String {
        get { defaults.string(forKey: "voiceId") ?? VoiceCatalog.default }
        set { defaults.set(newValue, forKey: "voiceId") }
    }

    static var language: String {
        get { defaults.string(forKey: "language") ?? VoiceCatalog.defaultLanguage }
        set { defaults.set(newValue, forKey: "language") }
    }

    static var rate: Double {
        get {
            let stored = defaults.object(forKey: "rate") as? Double ?? 1
            return PlaybackQueue.clampRate(stored)
        }
        set { defaults.set(PlaybackQueue.clampRate(newValue), forKey: "rate") }
    }

    static var clipboardFallback: Bool {
        get { defaults.bool(forKey: "clipboardFallback") }
        set { defaults.set(newValue, forKey: "clipboardFallback") }
    }

    static var hotkey: Hotkey {
        get {
            guard let code = defaults.object(forKey: "hotkeyCode") as? Int,
                  let modifiers = defaults.object(forKey: "hotkeyModifiers") as? Int else {
                return .default
            }
            let hotkey = Hotkey(keyCode: UInt32(code), modifiers: UInt32(modifiers))
            return hotkey.isOptionSpace ? .default : hotkey
        }
        set {
            let hotkey = newValue.isOptionSpace ? Hotkey.default : newValue
            defaults.set(Int(hotkey.keyCode), forKey: "hotkeyCode")
            defaults.set(Int(hotkey.modifiers), forKey: "hotkeyModifiers")
        }
    }
}
