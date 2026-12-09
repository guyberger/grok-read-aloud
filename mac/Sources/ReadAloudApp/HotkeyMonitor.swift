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

    /// kVK_ANSI_R with Option and Shift. Always starts a new read.
    static let `default` = Hotkey(keyCode: 0x0F, modifiers: option | shift)
    /// kVK_ANSI_P with Option and Shift. Pauses or resumes. Not configurable.
    static let pause = Hotkey(keyCode: 0x23, modifiers: option | shift)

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

/// Installs the Carbon hot-key handler for the life of the process.
///
/// Two shortcuts: id 1 starts a read, id 2 pauses or resumes.
final class HotkeyMonitor {
    static let shared = HotkeyMonitor()
    static let readID: UInt32 = 1
    static let pauseID: UInt32 = 2

    private var hotKeys: [UInt32: EventHotKeyRef] = [:]
    private var handler: EventHandlerRef?
    private var installed = false
    private let lock = NSLock()
    private var onRead: (@Sendable () -> Void)?
    private var onPause: (@Sendable () -> Void)?

    func start(
        readHotkey: Hotkey,
        onRead: @escaping @Sendable () -> Void,
        onPause: @escaping @Sendable () -> Void
    ) {
        lock.lock()
        self.onRead = onRead
        self.onPause = onPause
        lock.unlock()
        installIfNeeded()
        let read = (readHotkey == .pause || readHotkey.isOptionSpace) ? Hotkey.default : readHotkey
        register(id: Self.readID, hotkey: read)
        register(id: Self.pauseID, hotkey: .pause)
    }

    func update(_ hotkey: Hotkey) {
        let read = (hotkey == .pause || hotkey.isOptionSpace) ? Hotkey.default : hotkey
        register(id: Self.readID, hotkey: read)
    }

    func fire(id: UInt32) {
        lock.lock()
        let read = onRead
        let pause = onPause
        lock.unlock()
        DispatchQueue.main.async {
            switch id {
            case HotkeyMonitor.readID:
                read?()
            case HotkeyMonitor.pauseID:
                pause?()
            default:
                break
            }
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

    private func register(id: UInt32, hotkey: Hotkey) {
        if let existing = hotKeys[id] {
            UnregisterEventHotKey(existing)
            hotKeys[id] = nil
        }
        var ref: EventHotKeyRef?
        let identifier = EventHotKeyID(signature: OSType(0x52414C44), id: id)
        let status = RegisterEventHotKey(
            hotkey.keyCode,
            hotkey.modifiers,
            identifier,
            GetApplicationEventTarget(),
            0,
            &ref
        )
        if status == noErr, let ref {
            hotKeys[id] = ref
        }
    }
}

/// File-level so this can be a C function pointer. A method would capture `self`.
private func hotKeyEventHandler(
    _: EventHandlerCallRef?,
    _ event: EventRef?,
    _ userData: UnsafeMutableRawPointer?
) -> OSStatus {
    guard let userData, let event else { return noErr }
    var hotKeyID = EventHotKeyID()
    let status = withUnsafeMutablePointer(to: &hotKeyID) { pointer in
        GetEventParameter(
            event,
            EventParamName(kEventParamDirectObject),
            EventParamType(typeEventHotKeyID),
            nil,
            MemoryLayout<EventHotKeyID>.size,
            nil,
            UnsafeMutableRawPointer(pointer)
        )
    }
    if status == noErr {
        Unmanaged<HotkeyMonitor>.fromOpaque(userData).takeUnretainedValue().fire(id: hotKeyID.id)
    }
    return noErr
}
