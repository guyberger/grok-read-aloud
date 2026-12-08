import XCTest
@testable import ReadAloudCore

/// Two pages are in the tree. Only the one in front is read, and a later read
/// sees whatever is in front then — the tree is an argument, not a cache.
final class FrontDocumentTests: XCTestCase {
    private let background = "Alpha is the page left open in the background and must not be spoken."
    private let front = "Beta is the page on screen and is the only text that should be read."

    func testFocusedWebAreaIsReadWhenItIsNotTheFirst() {
        let window = AXNode(role: "AXWindow", focused: true, children: [
            webArea(title: "Alpha", body: background, focused: false),
            webArea(title: "Beta", body: front, focused: true),
        ])
        let spoken = FrontDocument.text(in: window, notionShaped: true)
        XCTAssertTrue(spoken.contains(front))
        XCTAssertFalse(spoken.contains(background))
        XCTAssertFalse(spoken.contains("Alpha"))
    }

    func testSelectedTabIsReadWhenNeitherWebAreaIsFocused() {
        let window = AXNode(role: "AXWindow", focused: true, children: [
            AXNode(role: "AXTabGroup", children: [
                AXNode(role: "AXTab", title: "Alpha", selected: false),
                AXNode(role: "AXTab", title: "Beta", selected: true),
            ]),
            webArea(title: "Alpha", body: background, focused: false),
            webArea(title: "Beta", body: front, focused: false),
        ])
        let spoken = FrontDocument.text(in: window, notionShaped: false)
        XCTAssertTrue(spoken.contains(front))
        XCTAssertFalse(spoken.contains(background))
    }

    func testBackgroundWindowIsExcluded() {
        let app = AXNode(role: "AXApplication", children: [
            AXNode(role: "AXWindow", title: "Alpha", focused: false, children: [
                webArea(title: "Alpha", body: background, focused: false),
            ]),
            AXNode(role: "AXWindow", title: "Beta", focused: true, children: [
                webArea(title: "Beta", body: front, focused: true),
            ]),
        ])
        let spoken = FrontDocument.text(in: app, notionShaped: false)
        XCTAssertTrue(spoken.contains(front))
        XCTAssertFalse(spoken.contains(background))
    }

    func testInnermostDocumentContainingFocusBeatsTheOuterWebArea() {
        let window = AXNode(role: "AXWindow", focused: true, children: [
            AXNode(role: "AXWebArea", title: "Notion", children: [
                AXNode(role: "AXDocument", title: "Alpha", children: [
                    AXNode(role: "AXStaticText", value: background),
                ]),
                AXNode(role: "AXDocument", title: "Beta", children: [
                    AXNode(role: "AXStaticText", value: front, focused: true),
                ]),
            ]),
        ])
        let spoken = FrontDocument.text(in: window, notionShaped: true)
        XCTAssertTrue(spoken.contains(front))
        XCTAssertFalse(spoken.contains(background))
    }

    func testEachReadUsesTheTreeItWasGiven() {
        let frontSecond = AXNode(role: "AXWindow", focused: true, children: [
            webArea(title: "Alpha", body: background, focused: false),
            webArea(title: "Beta", body: front, focused: true),
        ])
        let frontFirst = AXNode(role: "AXWindow", focused: true, children: [
            webArea(title: "Alpha", body: background, focused: true),
            webArea(title: "Beta", body: front, focused: false),
        ])
        XCTAssertTrue(FrontDocument.text(in: frontSecond, notionShaped: false).contains(front))
        XCTAssertTrue(FrontDocument.text(in: frontFirst, notionShaped: false).contains(background))
        XCTAssertFalse(FrontDocument.text(in: frontFirst, notionShaped: false).contains(front))
    }

    private func webArea(title: String, body: String, focused: Bool) -> AXNode {
        AXNode(role: "AXWebArea", title: title, focused: focused, children: [
            AXNode(role: "AXHeading", value: title),
            AXNode(role: "AXStaticText", value: body),
        ])
    }
}
