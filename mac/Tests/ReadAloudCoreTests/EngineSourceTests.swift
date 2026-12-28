import XCTest
@testable import ReadAloudCore

final class EngineSourceTests: XCTestCase {
    func testBundleCopyWinsOverTheCheckoutFallback() throws {
        let fixture = try Fixture()
        defer { fixture.remove() }
        try fixture.writeBundle("var __readAloudEngine = { from: 'bundle' };\n")
        try fixture.writeFallback("var __readAloudEngine = { from: 'fallback' };\n")
        let text = try EngineSource.text(bundle: fixture.bundle(), fallback: fixture.fallback)
        XCTAssertTrue(text.contains("bundle"))
        XCTAssertFalse(text.contains("fallback"))
    }

    func testMissingMarkerInTheBundleFallsThroughToTheCheckout() throws {
        let fixture = try Fixture()
        defer { fixture.remove() }
        try fixture.writeBundle("var notTheEngine = 1;\n")
        try fixture.writeFallback("var __readAloudEngine = { from: 'fallback' };\n")
        let text = try EngineSource.text(bundle: fixture.bundle(), fallback: fixture.fallback)
        XCTAssertTrue(text.contains("fallback"))
    }

    func testMissingBundleUsesTheCheckoutFile() throws {
        let fixture = try Fixture()
        defer { fixture.remove() }
        try fixture.writeFallback("var __readAloudEngine = { from: 'fallback' };\n")
        let text = try EngineSource.text(bundle: fixture.bundle(), fallback: fixture.fallback)
        XCTAssertTrue(text.contains("fallback"))
    }

    func testMissingMarkerEverywhereThrows() throws {
        let fixture = try Fixture()
        defer { fixture.remove() }
        try fixture.writeBundle("var notTheEngine = 1;\n")
        try fixture.writeFallback("var alsoNot = 1;\n")
        XCTAssertThrowsError(try EngineSource.text(bundle: fixture.bundle(), fallback: fixture.fallback)) { error in
            guard case ReadingEngineError.unavailable = error else {
                return XCTFail("expected the engine to be unavailable")
            }
        }
    }

    private struct Fixture {
        let root: URL
        let fallback: URL

        init() throws {
            let id = UUID().uuidString
            root = FileManager.default.temporaryDirectory.appendingPathComponent("engine-source-\(id).bundle")
            fallback = FileManager.default.temporaryDirectory.appendingPathComponent("engine-source-\(id).js")
            try FileManager.default.createDirectory(
                at: root.appendingPathComponent("Contents/Resources"),
                withIntermediateDirectories: true
            )
            let info = """
            <?xml version="1.0" encoding="UTF-8"?>
            <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
            <plist version="1.0"><dict>
            <key>CFBundlePackageType</key><string>BNDL</string>
            <key>CFBundleIdentifier</key><string>test.read-aloud.engine-source</string>
            </dict></plist>
            """
            try info.write(to: root.appendingPathComponent("Contents/Info.plist"), atomically: true, encoding: .utf8)
        }

        func writeBundle(_ script: String) throws {
            try script.write(
                to: root.appendingPathComponent("Contents/Resources/reading-engine.js"),
                atomically: true,
                encoding: .utf8
            )
        }

        func writeFallback(_ script: String) throws {
            try script.write(to: fallback, atomically: true, encoding: .utf8)
        }

        func bundle() throws -> Bundle {
            try XCTUnwrap(Bundle(url: root))
        }

        func remove() {
            try? FileManager.default.removeItem(at: root)
            try? FileManager.default.removeItem(at: fallback)
        }
    }
}
