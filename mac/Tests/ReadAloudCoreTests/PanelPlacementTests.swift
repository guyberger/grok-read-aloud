import XCTest
@testable import ReadAloudCore

final class PanelPlacementTests: XCTestCase {
    private let screen = PanelRect(x: 0, y: 40, width: 1280, height: 760)

    func testInitialPlacementSitsInsideTheTopRight() {
        let frame = PanelPlacement.initial(visible: screen, width: 400, height: 44)
        XCTAssertEqual(frame.width, 400)
        XCTAssertEqual(frame.height, 44)
        XCTAssertGreaterThanOrEqual(frame.x, screen.x)
        XCTAssertGreaterThanOrEqual(frame.y, screen.y)
        XCTAssertLessThanOrEqual(frame.maxX, screen.maxX)
        XCTAssertLessThanOrEqual(frame.maxY, screen.maxY)
        XCTAssertEqual(frame.maxX, screen.maxX - 16)
    }

    func testGrowthNearTheBottomStaysOnScreen() {
        let current = PanelRect(x: 100, y: 40, width: 400, height: 44)
        let frame = PanelPlacement.fitted(current: current, visible: screen, width: 400, height: 360)
        XCTAssertEqual(frame.width, 400)
        XCTAssertEqual(frame.height, 360)
        XCTAssertGreaterThanOrEqual(frame.y, screen.y)
        XCTAssertLessThanOrEqual(frame.maxY, screen.maxY)
        XCTAssertEqual(frame.x, 100)
    }

    func testACardTallerThanTheScreenPinsToTheVisibleFrame() {
        let frame = PanelPlacement.fitted(
            current: PanelRect(x: -20, y: 500, width: 400, height: 44),
            visible: screen,
            width: 900,
            height: 2000
        )
        XCTAssertEqual(frame.x, screen.x)
        XCTAssertEqual(frame.y, screen.y)
        XCTAssertEqual(frame.width, 900)
        XCTAssertEqual(frame.height, screen.height)
        XCTAssertLessThanOrEqual(frame.maxX, screen.maxX)
    }
}
