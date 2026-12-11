import XCTest
@testable import ReadAloudCore

final class PanelMetricsTests: XCTestCase {
    func testRestingPillIsACapsule() {
        XCTAssertEqual(
            PanelMetrics.cornerRadius(height: PanelMetrics.pillHeight),
            PanelMetrics.pillHeight / 2
        )
        XCTAssertEqual(PanelMetrics.cornerRadius(height: 20), 10)
        XCTAssertEqual(PanelMetrics.cornerRadius(height: 0), 0)
        XCTAssertEqual(PanelMetrics.cornerRadius(height: -4), 0)
    }

    func testOpenPanelUsesTheCardRadius() {
        XCTAssertEqual(PanelMetrics.expandedCornerRadius, 14)
        XCTAssertEqual(
            PanelMetrics.cornerRadius(height: PanelMetrics.pillHeight * 2),
            PanelMetrics.expandedCornerRadius
        )
        XCTAssertEqual(PanelMetrics.cornerRadius(height: 480), PanelMetrics.expandedCornerRadius)
    }

    /// Halfway through the ease span, smoothstep(0.5) is 0.5, so the radius
    /// is halfway from the pill capsule (22) to the card (14).
    func testOpenEasesFromTheCapsuleToTheCard() {
        let midHeight = PanelMetrics.pillHeight * 1.5
        XCTAssertEqual(PanelMetrics.cornerRadius(height: midHeight), 18, accuracy: 0.001)

        var height = PanelMetrics.pillHeight
        var previous = PanelMetrics.cornerRadius(height: height)
        while height < PanelMetrics.pillHeight * 2 {
            height += 2
            let radius = PanelMetrics.cornerRadius(height: height)
            XCTAssertLessThanOrEqual(radius, previous)
            XCTAssertGreaterThanOrEqual(radius, 0)
            XCTAssertLessThanOrEqual(radius, height / 2)
            previous = radius
        }
        XCTAssertEqual(previous, PanelMetrics.expandedCornerRadius)
    }
}