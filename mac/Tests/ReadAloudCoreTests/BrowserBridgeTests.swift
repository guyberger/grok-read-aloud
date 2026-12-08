import XCTest
@testable import ReadAloudCore

final class BrowserBridgeTests: XCTestCase {
    func testOnlyAReachableChromiumBrowserHandsOff() {
        XCTAssertTrue(BrowserBridge.shouldHandOff(bundleID: "com.google.Chrome", reachable: true))
        XCTAssertTrue(BrowserBridge.shouldHandOff(bundleID: "com.microsoft.edgemac", reachable: true))
        XCTAssertFalse(BrowserBridge.shouldHandOff(bundleID: "com.google.Chrome", reachable: false))
        XCTAssertFalse(BrowserBridge.shouldHandOff(bundleID: "notion.id", reachable: true))
        XCTAssertFalse(BrowserBridge.isChromium(bundleID: "com.apple.Safari"))
    }

    func testHostManifestNamesTheExtensionAndNothingSecret() throws {
        let manifest = BrowserBridge.hostManifest(executable: "/Applications/Read Aloud.app/Contents/MacOS/host")
        let data = Data(manifest.utf8)
        let object = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        XCTAssertEqual(object?["name"] as? String, BrowserBridge.hostName)
        XCTAssertEqual(object?["type"] as? String, "stdio")
        XCTAssertEqual(object?["path"] as? String, "/Applications/Read Aloud.app/Contents/MacOS/host")
        let origins = object?["allowed_origins"] as? [String]
        XCTAssertEqual(origins, ["chrome-extension://\(BrowserBridge.extensionID)/"])
        XCTAssertFalse(manifest.contains("xai-"))
        XCTAssertFalse(manifest.lowercased().contains("api_key"))
    }

    func testChromeDirectoryIsAlwaysListedAndOtherBrowsersOnlyWhenPresent() {
        let home = "/Users/listener"
        let dirs = BrowserBridge.hostManifestDirectories(home: home) { root in
            root.hasSuffix("/BraveSoftware/Brave-Browser")
        }
        XCTAssertTrue(dirs.contains("\(home)/Library/Application Support/Google/Chrome/NativeMessagingHosts"))
        XCTAssertTrue(dirs.contains("\(home)/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts"))
        XCTAssertFalse(dirs.contains { $0.contains("Microsoft Edge") })
    }

    func testPrepareAnswerKeepsTheDocumentString() {
        let page = PreparedPage.parse([
            "ok": true,
            "text": "The mill keeps its wheel.",
            "title": "Tide mill",
            "scope": "selection",
        ])
        XCTAssertEqual(page, PreparedPage(text: "The mill keeps its wheel.", title: "Tide mill", scope: "selection"))
        XCTAssertNil(PreparedPage.parse(["ok": false, "text": "gone"]))
        XCTAssertNil(PreparedPage.parse(["ok": true, "text": ""]))
    }

    func testHighlightMessageCarriesEngineIndexes() throws {
        let message = BrowserBridge.highlightMessage(
            id: "4",
            wordStart: 4,
            wordEnd: 8,
            sentenceStart: 0,
            sentenceEnd: 24
        )
        let data = try JSONSerialization.data(withJSONObject: message)
        let object = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        XCTAssertEqual(object?["type"] as? String, "highlight")
        XCTAssertEqual(object?["start"] as? Int, 4)
        XCTAssertEqual(object?["end"] as? Int, 8)
        XCTAssertEqual(object?["sentenceStart"] as? Int, 0)
        XCTAssertEqual(object?["sentenceEnd"] as? Int, 24)
    }

    func testNativeFrameRoundTrip() throws {
        let json = Data("{\"type\":\"ping\"}".utf8)
        let frame = try XCTUnwrap(NativeFrame.encode(json: json))
        var buffer = frame + frame
        let first = try XCTUnwrap(NativeFrame.pop(from: &buffer))
        let second = try XCTUnwrap(NativeFrame.pop(from: &buffer))
        XCTAssertEqual(first, json)
        XCTAssertEqual(second, json)
        XCTAssertTrue(buffer.isEmpty)
        var short = frame.prefix(3)
        XCTAssertNil(NativeFrame.pop(from: &short))
    }
}
