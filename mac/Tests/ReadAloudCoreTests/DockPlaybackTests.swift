import XCTest
@testable import ReadAloudCore

final class DockPlaybackTests: XCTestCase {
    func testHoverExtendsWithoutMovingSharedControls() {
        let mini = DockLayout.chrome(expanded: false)
        let full = DockLayout.chrome(expanded: true, extensionHeight: 320)
        XCTAssertEqual(mini.play, full.play)
        XCTAssertEqual(mini.rate, full.rate)
        XCTAssertEqual(mini.readingLine, full.readingLine)
        XCTAssertEqual(mini.scrub, full.scrub)
        XCTAssertEqual(mini.play.x, full.play.x)
        XCTAssertEqual(mini.play.y, full.play.y)
        XCTAssertEqual(mini.height, DockLayout.minimizedHeight)
        XCTAssertEqual(full.height, mini.height + 320)
        XCTAssertEqual(full.extensionOriginY, mini.height)
        XCTAssertGreaterThan(full.height, mini.height)
        XCTAssertGreaterThan(mini.readingLine.width, 100)
        XCTAssertGreaterThan(mini.scrub.width, 80)
        XCTAssertLessThanOrEqual(mini.scrub.maxX, mini.play.x)
        XCTAssertLessThanOrEqual(mini.readingLine.maxX, mini.rate.x)
        XCTAssertLessThanOrEqual(mini.readingLine.maxY, mini.scrub.y)
        XCTAssertEqual(mini.play.width, DockLayout.playSide)
        XCTAssertEqual(mini.play.height, DockLayout.playSide)
    }

    func testCollapsedDockHasNoExtensionAndExpandedOneStartsUnderTheRow() {
        let mini = DockLayout.chrome(expanded: false, extensionHeight: 200)
        XCTAssertEqual(mini.height, DockLayout.minimizedHeight)
        XCTAssertEqual(mini.extensionOriginY, DockLayout.minimizedHeight)
        let full = DockLayout.chrome(expanded: true, extensionHeight: 200)
        XCTAssertEqual(full.extensionOriginY, mini.height)
        XCTAssertGreaterThanOrEqual(full.extensionOriginY, mini.scrub.maxY)
    }

    func testDockShowsTheSelectionInsteadOfTheDocumentTitle() {
        let sentence = "The wheel turns while the pond stays quiet."
        let line = DockCopy.readingLine(
            excerpt: sentence,
            title: "Weekly review",
            notice: "",
            showingNotice: false
        )
        XCTAssertEqual(line, sentence)
        XCTAssertTrue(DockCopy.showsReadingText(excerpt: line, status: .playing))
        XCTAssertTrue(DockCopy.showsReadingText(excerpt: line, status: .loading))
        XCTAssertFalse(DockCopy.showsReadingText(excerpt: line, status: .idle))
    }

    func testDockDoesNotGoBlankAndANoticeReplacesTheSentence() {
        let blank = DockCopy.readingLine(excerpt: "  ", title: " ", notice: "", showingNotice: false)
        XCTAssertFalse(blank.isEmpty)
        let notice = DockCopy.readingLine(
            excerpt: "The wheel turns.",
            title: "Notes",
            notice: "Nothing to read in the frontmost window.",
            showingNotice: true
        )
        XCTAssertEqual(notice, "Nothing to read in the frontmost window.")
        XCTAssertFalse(DockCopy.showsReadingText(excerpt: " ", status: .playing))
    }

    func testSelectionPlayheadAdvancesWhenTheDeviceClockIsStuck() {
        let walked = PlayheadClock.fraction(anchor: 0, rendered: 0, elapsed: 0.5, duration: 2, playing: true)
        XCTAssertEqual(walked, 0.25, accuracy: 0.001)
    }

    func testSelectionScrubIsNotPulledBackByAStaleDeviceClock() {
        let held = PlayheadClock.fraction(anchor: 0.4, rendered: 0, elapsed: 0, duration: 2, playing: true)
        XCTAssertEqual(held, 0.4, accuracy: 0.001)
        let walked = PlayheadClock.fraction(anchor: 0.4, rendered: 0.1, elapsed: 0.2, duration: 2, playing: true)
        XCTAssertEqual(walked, 0.5, accuracy: 0.001)
        let caughtUp = PlayheadClock.fraction(anchor: 0.4, rendered: 0.62, elapsed: 0.1, duration: 2, playing: true)
        XCTAssertEqual(caughtUp, 0.62, accuracy: 0.001)
        let paused = PlayheadClock.fraction(anchor: 0.4, rendered: nil, elapsed: 3, duration: 2, playing: false)
        XCTAssertEqual(paused, 0.4, accuracy: 0.001)
    }

    func testPendingSelectionScrubStaysOnTheBarUntilAudioIsReady() {
        XCTAssertEqual(
            DockProgress.displayed(playhead: 0, pending: 0.4, playheadReady: false),
            0.4,
            accuracy: 0.001
        )
        XCTAssertEqual(
            DockProgress.displayed(playhead: 0.2, pending: 0.4, playheadReady: true),
            0.2,
            accuracy: 0.001
        )
        XCTAssertEqual(DockProgress.displayed(playhead: 0, pending: nil, playheadReady: false), 0, accuracy: 0.001)
    }

    func testSelectionScrubLandsInsideTheSpokenChunk() {
        var queue = PlaybackQueue()
        let text = "The wheel turns while the pond stays quiet."
        _ = queue.start(text: text, title: "Weekly review", sourceApp: "Notes")
        XCTAssertFalse(queue.chunks.isEmpty)
        let session = queue.session
        for index in queue.chunks.indices {
            _ = queue.supply(index: index, requestSession: session, duration: 4)
        }
        XCTAssertEqual(queue.status, .playing)
        let effect = queue.seek(toProgress: 0.4)
        XCTAssertTrue(effect.accepted)
        let local = try? XCTUnwrap(effect.seekFraction)
        let fraction = local ?? -1
        XCTAssertGreaterThanOrEqual(fraction, 0)
        XCTAssertLessThan(fraction, 1)
        XCTAssertEqual(queue.progress(fraction: fraction), 0.4, accuracy: 0.02)
        XCTAssertFalse(queue.excerpt(fraction: fraction).isEmpty)
        let line = DockCopy.readingLine(
            excerpt: queue.excerpt(fraction: fraction),
            title: queue.title,
            notice: "",
            showingNotice: false
        )
        XCTAssertFalse(line.isEmpty)
        XCTAssertNotEqual(line, queue.title)
        XCTAssertTrue(queue.pause().accepted)
        XCTAssertFalse(queue.seek(toProgress: 0.8).accepted)
    }

    func testUnevenChunksUseDurationForTheBarAndTheScrub() {
        let durations = [0: 1.0, 1: 3.0]
        XCTAssertEqual(
            ReadProgress.progress(index: 1, fraction: 0, count: 2, durations: durations),
            0.25,
            accuracy: 0.001
        )
        let spot = ReadProgress.locate(progress: 0.5, count: 2, durations: durations)
        XCTAssertEqual(spot.index, 1)
        XCTAssertEqual(spot.fraction, 1.0 / 3.0, accuracy: 0.001)
        let even = ReadProgress.locate(progress: 0.8, count: 4, durations: [0: 100])
        XCTAssertEqual(even.index, 3)
        XCTAssertEqual(even.fraction, 0.2, accuracy: 0.001)
    }
}
