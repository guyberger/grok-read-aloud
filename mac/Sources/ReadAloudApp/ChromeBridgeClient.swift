import Darwin
import Foundation
import ReadAloudCore

/// Writes the native-messaging host and talks to the extension through it.
///
/// The host script is started by Chrome. This process listens on the socket
/// the script connects to. A missing client means the extension is not
/// reachable, and the caller reads without a highlight.
final class ChromeBridgeClient {
    static let shared = ChromeBridgeClient()

    private let lock = NSLock()
    private var listenFD: Int32 = -1
    private var clientFD: Int32 = -1
    private var started = false
    private var next = 0
    private var waiter: WaitBox?

    func start() {
        installHost()
        lock.lock()
        if started {
            lock.unlock()
            return
        }
        started = true
        lock.unlock()
        DispatchQueue.global(qos: .userInitiated).async {
            self.listen()
        }
    }

    /// The page text the extension extracted, or nil when it did not answer.
    func prepare() async -> PreparedPage? {
        let id = freshID()
        let box = WaitBox()
        box.id = id
        let previous = replaceWaiter(box)
        previous?.finish(nil)
        let wrote = write(BrowserBridge.prepareMessage(id: id))
        if !wrote {
            clearWaiter(box)
            return nil
        }
        Task {
            try? await Task.sleep(nanoseconds: 400_000_000)
            box.finish(nil)
        }
        let page = await box.value()
        clearWaiter(box)
        return page
    }

    private func replaceWaiter(_ box: WaitBox) -> WaitBox? {
        lock.lock()
        let previous = waiter
        waiter = box
        lock.unlock()
        return previous
    }

    private func clearWaiter(_ box: WaitBox) {
        lock.lock()
        if waiter === box { waiter = nil }
        lock.unlock()
    }

    func highlight(wordStart: Int, wordEnd: Int, sentenceStart: Int, sentenceEnd: Int) {
        let id = freshID()
        let message = BrowserBridge.highlightMessage(
            id: id,
            wordStart: wordStart,
            wordEnd: wordEnd,
            sentenceStart: sentenceStart,
            sentenceEnd: sentenceEnd
        )
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            _ = self?.write(message)
        }
    }

    func clear() {
        let id = freshID()
        let message = BrowserBridge.clearMessage(id: id)
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            _ = self?.write(message)
        }
    }

    private func freshID() -> String {
        lock.lock()
        next += 1
        let id = String(next)
        lock.unlock()
        return id
    }

    private func installHost() {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let support = home
            .appendingPathComponent("Library/Application Support/Read Aloud", isDirectory: true)
        try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        let script = support.appendingPathComponent("chrome-native-host")
        let body = ChromeNativeHostScript.source.hasSuffix("\n")
            ? ChromeNativeHostScript.source
            : ChromeNativeHostScript.source + "\n"
        try? body.write(to: script, atomically: true, encoding: .utf8)
        try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: script.path)
        let manifest = BrowserBridge.hostManifest(executable: script.path)
        let dirs = BrowserBridge.hostManifestDirectories(home: home.path) { root in
            var isDirectory: ObjCBool = false
            return FileManager.default.fileExists(atPath: root, isDirectory: &isDirectory) && isDirectory.boolValue
        }
        for dir in dirs {
            let folder = URL(fileURLWithPath: dir, isDirectory: true)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let file = folder.appendingPathComponent("\(BrowserBridge.hostName).json")
            try? manifest.write(to: file, atomically: true, encoding: .utf8)
        }
        let socketDir = support.path
        if !FileManager.default.fileExists(atPath: socketDir) {
            try? FileManager.default.createDirectory(atPath: socketDir, withIntermediateDirectories: true)
        }
    }

    private func socketPath() -> String {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/Read Aloud/bridge.sock")
            .path
    }

    private func listen() {
        let path = socketPath()
        guard path.utf8.count < 104 else { return }
        unlink(path)
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { return }
        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)
        let pathBytes = Array(path.utf8CString)
        guard pathBytes.count <= 104 else {
            close(fd)
            return
        }
        withUnsafeMutableBytes(of: &addr.sun_path) { raw in
            // sun_path is a tuple of CChar. The raw view is UInt8, so each
            // byte is copied with its bit pattern rather than assigned as Int8.
            for (index, byte) in pathBytes.enumerated() where index < raw.count {
                raw[index] = UInt8(bitPattern: byte)
            }
        }
        let size = socklen_t(MemoryLayout<sockaddr_un>.size)
        let bound = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.bind(fd, $0, size)
            }
        }
        guard bound == 0, Darwin.listen(fd, 4) == 0 else {
            close(fd)
            return
        }
        _ = chmod(path, 0o600)
        lock.lock()
        listenFD = fd
        lock.unlock()
        while true {
            let client = accept(fd, nil, nil)
            if client < 0 { break }
            lock.lock()
            if clientFD >= 0 { close(clientFD) }
            clientFD = client
            lock.unlock()
            readClient(client)
        }
    }

    private func readClient(_ fd: Int32) {
        var buffer = Data()
        var chunk = [UInt8](repeating: 0, count: 4096)
        while true {
            let count = chunk.withUnsafeMutableBytes { raw -> Int in
                guard let base = raw.baseAddress else { return -1 }
                return recv(fd, base, raw.count, 0)
            }
            if count <= 0 { break }
            buffer.append(contentsOf: chunk.prefix(count))
            while let payload = NativeFrame.pop(from: &buffer) {
                deliver(payload)
            }
        }
        lock.lock()
        if clientFD == fd { clientFD = -1 }
        lock.unlock()
        close(fd)
    }

    private func deliver(_ payload: Data) {
        guard let object = try? JSONSerialization.jsonObject(with: payload) as? [String: Any] else { return }
        lock.lock()
        let box = waiter
        lock.unlock()
        guard let box, object["id"] as? String == box.id else { return }
        guard object["type"] as? String == "prepared" else { return }
        box.finish(PreparedPage.parse(object))
    }

    @discardableResult
    private func write(_ object: [String: Any]) -> Bool {
        guard let json = try? JSONSerialization.data(withJSONObject: object),
              let frame = NativeFrame.encode(json: json) else { return false }
        lock.lock()
        let fd = clientFD
        lock.unlock()
        guard fd >= 0 else { return false }
        var sent = 0
        let bytes = [UInt8](frame)
        while sent < bytes.count {
            let count = bytes.withUnsafeBytes { raw -> Int in
                guard let base = raw.baseAddress else { return -1 }
                return Darwin.send(fd, base.advanced(by: sent), bytes.count - sent, 0)
            }
            if count <= 0 { return false }
            sent += count
        }
        return true
    }
}

/// One prepare answer. `finish` runs at most once.
private final class WaitBox: @unchecked Sendable {
    var id: String?
    private let lock = NSLock()
    private var done = false
    private var continuation: CheckedContinuation<PreparedPage?, Never>?
    private var parked: PreparedPage??

    func value() async -> PreparedPage? {
        await withCheckedContinuation { continuation in
            lock.lock()
            if let parked {
                self.parked = nil
                lock.unlock()
                continuation.resume(returning: parked)
                return
            }
            self.continuation = continuation
            lock.unlock()
        }
    }

    func finish(_ page: PreparedPage?) {
        lock.lock()
        if done {
            lock.unlock()
            return
        }
        done = true
        let continuation = self.continuation
        self.continuation = nil
        if continuation == nil { parked = .some(page) }
        lock.unlock()
        continuation?.resume(returning: page)
    }
}
