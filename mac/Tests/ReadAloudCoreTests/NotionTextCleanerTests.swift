import XCTest
@testable import ReadAloudCore

final class NotionTextCleanerTests: XCTestCase {
    func testStripsNotionChromeSidebarAndBreadcrumbs() {
        let body = "This is the first paragraph of the page. It is long enough to be real body text that should be read aloud in full."
        let nodes = [
            AccessibilityNode(role: "AXStaticText", text: "Search", originX: 16),
            AccessibilityNode(role: "AXStaticText", text: "Home", originX: 16),
            AccessibilityNode(role: "AXStaticText", text: "Inbox", originX: 16),
            AccessibilityNode(role: "AXStaticText", text: "Private", originX: 16),
            AccessibilityNode(role: "AXStaticText", text: "Getting Started / Notes / Weekly", originX: 280),
            AccessibilityNode(role: "AXButton", text: "Add icon", originX: 280),
            AccessibilityNode(role: "AXButton", text: "Add cover", originX: 280),
            AccessibilityNode(role: "AXHeading", text: "Weekly review", originX: 280),
            AccessibilityNode(role: "AXStaticText", text: "Add verification", originX: 280),
            AccessibilityNode(role: "AXStaticText", text: "Add comment", originX: 280),
            AccessibilityNode(role: "AXStaticText", text: body, originX: 280),
            AccessibilityNode(role: "AXStaticText", text: "This is the second.", originX: 280),
        ]
        XCTAssertEqual(
            NotionTextCleaner.text(from: nodes, notionShaped: true),
            "Weekly review\n\n\(body)\n\nThis is the second."
        )
    }

    func testEditorChromeIsRemovedWhereverItSits() {
        let text = NotionTextCleaner.cleanPlainText(
            "Notes\n\nAdd icon\nAdd cover\nThe page itself.\nAdd comment\nA second paragraph.",
            notionShaped: false
        )
        XCTAssertEqual(text, "Notes\n\nThe page itself.\n\nA second paragraph.")
        XCTAssertFalse(text.localizedCaseInsensitiveContains("add icon"))
        XCTAssertFalse(text.localizedCaseInsensitiveContains("add cover"))
        XCTAssertFalse(text.localizedCaseInsensitiveContains("add comment"))
    }

    func testASentenceThatMentionsSearchIsKept() {
        let text = NotionTextCleaner.cleanPlainText(
            "Weekly review\n\nTry Search in the body of the paragraph and keep this sentence.",
            notionShaped: true
        )
        XCTAssertTrue(text.contains("Try Search in the body"))
        XCTAssertTrue(text.contains("Weekly review"))
    }

    func testLeadingNavigationIsDroppedOnlyBeforeThePage() {
        let text = NotionTextCleaner.cleanPlainText(
            "Search\nHome\nInbox\nWeekly review\n\nThe body stays.\nSearch",
            notionShaped: true
        )
        XCTAssertEqual(text, "Weekly review\n\nThe body stays.\n\nSearch")
    }

    func testParagraphBreaksSurviveTheCleaner() {
        let nodes = [
            AccessibilityNode(role: "AXHeading", text: "Title"),
            AccessibilityNode(role: "AXStaticText", text: "First paragraph."),
            AccessibilityNode(role: "AXStaticText", text: "Second paragraph."),
        ]
        XCTAssertEqual(
            NotionTextCleaner.text(from: nodes, notionShaped: false),
            "Title\n\nFirst paragraph.\n\nSecond paragraph."
        )
    }

    func testSidebarHeuristicDoesNotRunForOtherApps() {
        let nodes = [
            AccessibilityNode(role: "AXStaticText", text: "Search", originX: 12),
            AccessibilityNode(
                role: "AXStaticText",
                text: "A long paragraph that lives in the document and must be read even if a sidebar sits beside it on the left.",
                originX: 300
            ),
        ]
        let text = NotionTextCleaner.text(from: nodes, notionShaped: false)
        XCTAssertTrue(text.contains("Search"))
        XCTAssertTrue(text.contains("long paragraph"))
    }
}
