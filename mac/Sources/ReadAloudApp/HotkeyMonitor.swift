import AppKit
import Carbon

/// A global shortcut registered with Carbon `RegisterEventHotKey`.
///
/// That API delivers the key to this process without Input Monitoring, and the
/// default Option+Shift+R does not take Option+Space.
struct Hotkey: Equatable, Sendable {
    var keyCode: UInt32
    var modifiers: UInt32

    /// Carbon modifier masks: `cmdKey`, `shiftKey`, `optionKey`, `controlKey`.
    static let command: UInt32 = 1 << 8
    static let shift: UInt32 = 1 << 9
    static let option: UInt32 = 1 << 11
    static let control: UInt32 = 1 << 12

    /// kVK_ANSI_R with Option and Shift.
    static let `default` = Hotkey(keyCode: 0x0F, modifiers: option | shift)

    /// Option+Space is left for the system and for other tools.
    var isOptionSpace: Bool {
        keyCode == 0x31
            && modifiers & Self.option != 0
            && modifiers & Self.command == 0
            && modifiers & Self.control == 0
    }

    var display: String {
        var parts = ""
        if modifiers & Self.control != 0 { parts += "⌃" }
        if modifiers & Self.option != 0 { parts += "⌥" }
        if modifiers & Self.shift != 0 { parts += "⇧" }
        if modifiers & Self.command != 0 { parts += "⌘" }
        parts += Self.keyName(keyCode)
        return parts
    }

    /// Words for the panel subtitle, so the shortcut stays readable in both appearances.
    var plainDisplay: String {
        var parts: [String] = []
        if modifiers & Self.control != 0 { parts.append("Ctrl") }
        if modifiers & Self.option != 0 { parts.append("Opt") }
        if modifiers & Self.shift != 0 { parts.append("Shift") }
        if modifiers & Self.command != 0 { parts.append("Cmd") }
        parts.append(Self.keyName(keyCode))
        return parts.joined(separator: "+")
    }

    static func carbonModifiers(from flags: NSEvent.ModifierFlags) -> UInt32 {
        var mask: UInt32 = 0
        if flags.contains(.control) { mask |= control }
        if flags.contains(.option) { mask |= option }
        if flags.contains(.shift) { mask |= shift }
        if flags.contains(.command) { mask |= command }
        return mask
    }

    static func keyName(_ keyCode: UInt32) -> String {
        names[keyCode] ?? "Key \(keyCode)"
    }

    private static let names: [UInt32: String] = [
        0x00: "A", 0x01: "S", 0x02: "D", 0x03: "F", 0x04: "H", 0x05: "G",
        0x06: "Z", 0x07: "X", 0x08: "C", 0x09: "V", 0x0B: "B", 0x0C: "Q",
        0x0D: "W", 0x0E: "E", 0x0F: "R", 0x10: "Y", 0x11: "T", 0x12: "1",
        0x13: "2", 0x14: "3", 0x15: "4", 0x16: "6", 0x17: "5", 0x18: "=",
        0x19: "9", 0x1A: "7", 0x1B: "-", 0x1C: "8", 0x1D: "0", 0x1E: "]",
        0x1F: "O", 0x20: "U", 0x21: "[", 0x22: "I", 0x23: "P", 0x25: "L",
        0x26: "J", 0x27: "'", 0x28: "K", 0x29: ";", 0x2A: "\\", 0x2B: ",",
        0x2C: "/", 0x2D: "N", 0x2E: "M", 0x2F: ".", 0x31: "Space", 0x32: "`",
    ]
}

/// Installs one Carbon hot-key handler for the life of the process.
final class HotkeyMonitor {
    static let shared = HotkeyMonitor()

    private var hotKey: EventHotKeyRef?
    private var handler: EventHandlerRef?
    private var installed = false
    private let lock = NSLock()
    private var onPress: (@Sendable () -> Void)?

    func start(hotkey: Hotkey, onPress: @escaping @Sendable () -> Void) {
        lock.lock()
        self.onPress = onPress
        lock.unlock()
        installIfNeeded()
        register(hotkey.isOptionSpace ? .default : hotkey)
    }

    func update(_ hotkey: Hotkey) {
        register(hotkey.isOptionSpace ? .default : hotkey)
    }

    func fire() {
        lock.lock()
        let handler = onPress
        lock.unlock()
        DispatchQueue.main.async {
            handler?()
        }
    }

    private func installIfNeeded() {
        guard !installed else { return }
        installed = true
        // kEventClassKeyboard ('keyb') / kEventHotKeyPressed.
        var spec = EventTypeSpec(eventClass: OSType(0x6B657962), eventKind: 5)
        InstallEventHandler(
            GetApplicationEventTarget(),
            hotKeyEventHandler,
            1,
            &spec,
            Unmanaged.passUnretained(self).toOpaque(),
            &handler
        )
    }

    private func register(_ hotkey: Hotkey) {
        if let hotKey {
            UnregisterEventHotKey(hotKey)
            self.hotKey = nil
        }
        var ref: EventHotKeyRef?
        let identifier = EventHotKeyID(signature: OSType(0x52414C44), id: 1)
        let status = RegisterEventHotKey(
            hotkey.keyCode,
            hotkey.modifiers,
            identifier,
            GetApplicationEventTarget(),
            0,
            &ref
        )
        if status == noErr {
            hotKey = ref
        }
    }
}

/// File-level so this can be a C function pointer. A method would capture `self`.
private func hotKeyEventHandler(
    _: EventHandlerCallRef?,
    _: EventRef?,
    _ userData: UnsafeMutableRawPointer?
) -> OSStatus {
    guard let userData else { return noErr }
    Unmanaged<HotkeyMonitor>.fromOpaque(userData).takeUnretainedValue().fire()
    return noErr
}
