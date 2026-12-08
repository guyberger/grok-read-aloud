import Foundation

/// Whether the front app can take an in-page highlight, and the messages that
/// carry an engine word span to the extension.
///
/// The Mac app plays the audio. One voice, one speed, and the floating panel
/// stay on that player. The extension paints `start` and `end` from `wordAt`
/// on the shared timing track. It does not synthesise and it does not time
/// the word. When the extension does not answer, the caller reads the way it
/// always has, with no highlight.
public enum BrowserBridge {
    public static let hostName = "com.grok.read_aloud"
    /// Id of the unpacked extension, from the public key in the Chrome manifest.
    public static let extensionID = "ninognoomllfgcgfdhcgkngdgcpbmlgo"
    public static let maxFrameBytes = 1024 * 1024

    private static let chromiumBundleIDs: Set<String> = [
        "com.google.chrome",
        "com.google.chrome.beta",
        "com.google.chrome.canary",
        "com.google.chrome.dev",
        "org.chromium.chromium",
        "com.microsoft.edgemac",
        "com.brave.browser",
        "company.thebrowser.browser",
        "com.vivaldi.vivaldi",
        "com.operasoftware.opera",
    ]

    public static func isChromium(bundleID: String) -> Bool {
        chromiumBundleIDs.contains(bundleID.lowercased())
    }

    /// Hand the page to the extension only when that browser is in front and
    /// the extension answered. Anything else stays a plain Mac read.
    public static func shouldHandOff(bundleID: String, reachable: Bool) -> Bool {
        reachable && isChromium(bundleID: bundleID)
    }

    public static func hostManifest(executable: String) -> String {
        let object: [String: Any] = [
            "allowed_origins": ["chrome-extension://\(extensionID)/"],
            "description": "Read Aloud",
            "name": hostName,
            "path": executable,
            "type": "stdio",
        ]
        let data = try? JSONSerialization.data(withJSONObject: object, options: [.prettyPrinted, .sortedKeys])
        let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? "{}\n"
        return text.hasSuffix("\n") ? text : text + "\n"
    }

    /// Chrome's host directory for each Chromium browser whose support folder
    /// is already there. Chrome's own directory is always included.
    public static func hostManifestDirectories(home: String, existing: (String) -> Bool) -> [String] {
        let roots = [
            "\(home)/Library/Application Support/Google/Chrome",
            "\(home)/Library/Application Support/Google/Chrome Beta",
            "\(home)/Library/Application Support/Google/Chrome Canary",
            "\(home)/Library/Application Support/Chromium",
            "\(home)/Library/Application Support/Microsoft Edge",
            "\(home)/Library/Application Support/BraveSoftware/Brave-Browser",
            "\(home)/Library/Application Support/Arc/User Data",
            "\(home)/Library/Application Support/Vivaldi",
            "\(home)/Library/Application Support/com.operasoftware.Opera",
        ]
        return roots.compactMap { root in
            let chrome = root.hasSuffix("/Google/Chrome")
            guard chrome || existing(root) else { return nil }
            return "\(root)/NativeMessagingHosts"
        }
    }

    public static func prepareMessage(id: String) -> [String: Any] {
        ["v": 1, "id": id, "type": "prepare"]
    }

    public static func highlightMessage(
        id: String,
        wordStart: Int,
        wordEnd: Int,
        sentenceStart: Int,
        sentenceEnd: Int
    ) -> [String: Any] {
        [
            "v": 1,
            "id": id,
            "type": "highlight",
            "start": wordStart,
            "end": wordEnd,
            "sentenceStart": sentenceStart,
            "sentenceEnd": sentenceEnd,
        ]
    }

    public static func clearMessage(id: String) -> [String: Any] {
        ["v": 1, "id": id, "type": "clear"]
    }
}

public struct PreparedPage: Equatable, Sendable {
    public var text: String
    public var title: String
    public var scope: String

    public init(text: String, title: String, scope: String) {
        self.text = text
        self.title = title
        self.scope = scope
    }

    /// The document string the engine will time. Empty and failed answers are
    /// not a page, so the caller falls back to the plain Mac read.
    public static func parse(_ reply: [String: Any]) -> PreparedPage? {
        guard Self.flag(reply["ok"]),
              let text = reply["text"] as? String,
              !text.isEmpty else { return nil }
        let scope = (reply["scope"] as? String) == "selection" ? "selection" : "page"
        return PreparedPage(text: text, title: reply["title"] as? String ?? "", scope: scope)
    }

    private static func flag(_ value: Any?) -> Bool {
        if let flag = value as? Bool { return flag }
        if let number = value as? NSNumber { return number.boolValue }
        return false
    }
}

/// Chrome's native-messaging frame: a little-endian length, then JSON.
public enum NativeFrame {
    public static func encode(json: Data) -> Data? {
        guard json.count <= BrowserBridge.maxFrameBytes else { return nil }
        var length = UInt32(json.count).littleEndian
        var frame = Data(bytes: &length, count: 4)
        frame.append(json)
        return frame
    }

    /// Removes one complete message from the front of `buffer`.
    public static func pop(from buffer: inout Data) -> Data? {
        guard buffer.count >= 4 else { return nil }
        let count = buffer.prefix(4).withUnsafeBytes { raw -> UInt32 in
            raw.load(as: UInt32.self).littleEndian
        }
        guard count <= BrowserBridge.maxFrameBytes else {
            buffer.removeAll()
            return nil
        }
        let total = 4 + Int(count)
        guard buffer.count >= total else { return nil }
        let payload = buffer.subdata(in: 4..<total)
        buffer.removeSubrange(0..<total)
        return payload
    }
}
