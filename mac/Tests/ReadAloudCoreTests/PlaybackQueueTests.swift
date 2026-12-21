import XCTest
@testable import ReadAloudCore

final class PlaybackQueueTests: XCTestCase {
    private let page = String(repeating: "The pond fills slowly while the wheel turns. ", count: 40)

    func testStartLoadsAndAsksForTheCurrentChunkPlusTwo() {
        var queue = PlaybackQueue()
        let effect = queue.start(text: page, title: "Weekly review", sourceApp: "Notion")
        XCTAssertEqual(queue.status, .loading)
        XCTAssertEqual(queue.title, "Weekly review")
        XCTAssertEqual(queue.sourceApp, "Notion")
        XCTAssertGreaterThan(queue.chunks.count, 3)
        XCTAssertEqual(queue.index, 0)
        XCTAssertEqual(effect.engine, .stop)
        XCTAssertEqual(effect.fetchIndexes, [0, 1, 2])
        XCTAssertLessThanOrEqual(queue.chunks[0].text.utf16.count, 240)
    }

    func testPauseDuringLoadHoldsTheChunkWhenItArrives() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Notion")
        let session = queue.session
        XCTAssertTrue(queue.pause().accepted)
        XCTAssertEqual(queue.status, .paused)
        XCTAssertTrue(queue.held)
        let supplied = queue.supply(index: 0, requestSession: session, duration: 4)
        XCTAssertEqual(queue.status, .paused)
        XCTAssertTrue(queue.audible)
        XCTAssertEqual(supplied.engine, .none)
        let resumed = queue.resume()
        XCTAssertEqual(queue.status, .playing)
        XCTAssertEqual(resumed.engine, .play(index: 0, fromStart: false))
    }

    func testSupplyOfTheCurrentChunkStartsPlayback() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        let effect = queue.supply(index: 0, requestSession: session, duration: 3)
        XCTAssertEqual(queue.status, .playing)
        XCTAssertEqual(effect.engine, .play(index: 0, fromStart: true))
        XCTAssertTrue(queue.audible)
        XCTAssertFalse(effect.fetchIndexes.contains(0))
        XCTAssertTrue(effect.fetchIndexes.contains(1))
    }

    func testPrefetchSupplyDoesNotChangeStatus() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 3)
        let prefetch = queue.supply(index: 1, requestSession: session, duration: 5)
        XCTAssertEqual(queue.status, .playing)
        XCTAssertEqual(queue.index, 0)
        XCTAssertEqual(prefetch.engine, .none)
        XCTAssertTrue(queue.available.contains(1))
    }

    func testStaleSessionIsIgnored() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let stale = queue.session
        _ = queue.stop()
        XCTAssertEqual(queue.status, .idle)
        let effect = queue.supply(index: 0, requestSession: stale, duration: 3)
        XCTAssertFalse(effect.accepted)
        XCTAssertEqual(queue.status, .idle)
    }

    func testFailureRedactsTheKeyAndPrefetchFailureDoesNot() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 3)
        let key = "mock-local-key"
        let prefetch = queue.fail(index: 1, requestSession: session, message: "temporary \(key)", secrets: [key])
        XCTAssertEqual(queue.status, .playing)
        XCTAssertFalse(prefetch.accepted)
        XCTAssertFalse(queue.fetchIndexes.contains(1))

        let failed = queue.fail(
            index: 0,
            requestSession: session,
            message: "Incorrect API key provided: \(key)",
            secrets: [key]
        )
        XCTAssertEqual(queue.status, .error)
        XCTAssertTrue(failed.accepted)
        XCTAssertEqual(failed.engine, .pause)
        XCTAssertFalse(queue.errorMessage.contains(key))
        XCTAssertTrue(queue.errorMessage.contains("API key"))
    }

    func testNextPlaysACachedChunkAndPreviousRestartsTheFirst() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 3)
        _ = queue.supply(index: 1, requestSession: session, duration: 4)
        let forward = queue.nextChunk()
        XCTAssertEqual(queue.index, 1)
        XCTAssertEqual(queue.status, .playing)
        XCTAssertEqual(forward.engine, .play(index: 1, fromStart: true))
        let back = queue.previousChunk()
        XCTAssertEqual(queue.index, 0)
        XCTAssertEqual(back.engine, .play(index: 0, fromStart: true))
        let restart = queue.previousChunk()
        XCTAssertEqual(queue.index, 0)
        XCTAssertEqual(restart.engine, .play(index: 0, fromStart: true))
    }

    func testNextWithoutAudioPausesAndLoads() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 3)
        let forward = queue.nextChunk()
        XCTAssertEqual(queue.index, 1)
        XCTAssertEqual(queue.status, .loading)
        XCTAssertEqual(forward.engine, .pause)
        XCTAssertTrue(forward.fetchIndexes.contains(1))
    }

    func testFinishAdvancesOrEnds() {
        var queue = PlaybackQueue()
        _ = queue.start(text: "One short sentence is the whole read.", title: "Note", sourceApp: "Notes")
        let session = queue.session
        XCTAssertEqual(queue.chunks.count, 1)
        _ = queue.supply(index: 0, requestSession: session, duration: 2)
        let done = queue.finishedCurrent()
        XCTAssertEqual(queue.status, .idle)
        XCTAssertTrue(done.accepted)
        XCTAssertEqual(done.engine, .stop)
    }

    func testFinishOfAMiddleChunkPlaysTheCachedNextOne() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 2)
        _ = queue.supply(index: 1, requestSession: session, duration: 2)
        let effect = queue.finishedCurrent()
        XCTAssertEqual(queue.index, 1)
        XCTAssertEqual(queue.status, .playing)
        XCTAssertEqual(effect.engine, .play(index: 1, fromStart: true))
    }

    func testEmptyTextIsAnError() {
        var queue = PlaybackQueue()
        let effect = queue.start(text: "   \n  ", title: "", sourceApp: "")
        XCTAssertEqual(queue.status, .error)
        XCTAssertEqual(queue.errorMessage, "Nothing to read.")
        XCTAssertEqual(effect.engine, .stop)
        XCTAssertTrue(effect.fetchIndexes.isEmpty)
    }

    func testPauseWhileIdleIsRejectedAndStopClearsTheRead() {
        var queue = PlaybackQueue()
        XCTAssertFalse(queue.pause().accepted)
        XCTAssertEqual(queue.status, .idle)
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let stopped = queue.stop()
        XCTAssertEqual(queue.status, .idle)
        XCTAssertEqual(stopped.engine, .stop)
        XCTAssertTrue(queue.chunks.isEmpty)
        XCTAssertEqual(queue.title, "")
    }

    func testRateClampsAndDoesNotRetargetTheRead() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 8)
        XCTAssertEqual(queue.status, .playing)
        _ = queue.setRate(3)
        XCTAssertEqual(queue.rate, 2.5)
        XCTAssertEqual(queue.status, .playing)
        _ = queue.setRate(0.2)
        XCTAssertEqual(queue.rate, 0.75)
        XCTAssertEqual(queue.status, .playing)
    }

    func testVoiceChangeDropsPrefetchButKeepsTheCurrentChunk() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 3)
        _ = queue.supply(index: 1, requestSession: session, duration: 3)
        let effect = queue.setVoice("ara")
        XCTAssertEqual(queue.voiceId, "ara")
        XCTAssertEqual(queue.status, .playing)
        XCTAssertEqual(queue.available, [0])
        XCTAssertTrue(effect.fetchIndexes.contains(1))
        XCTAssertFalse(effect.fetchIndexes.contains(0))
    }

    func testSecondStartReplacesTheFirstSession() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "First", sourceApp: "Pages")
        let first = queue.session
        _ = queue.start(text: "A different page, still long enough to chunk into a read of its own. " + page, title: "Second", sourceApp: "Notion")
        XCTAssertNotEqual(queue.session, first)
        XCTAssertEqual(queue.title, "Second")
        XCTAssertEqual(queue.status, .loading)
        let stale = queue.supply(index: 0, requestSession: first, duration: 1)
        XCTAssertFalse(stale.accepted)
        XCTAssertEqual(queue.status, .loading)
    }

    func testExcerptFollowsTheSentenceInsideTheChunk() {
        var queue = PlaybackQueue()
        _ = queue.start(text: "Alpha sentence is first. Beta sentence is second.", title: "Note", sourceApp: "Notes")
        XCTAssertEqual(queue.chunks.count, 1)
        XCTAssertEqual(queue.excerpt(fraction: 0), "Alpha sentence is first.")
        XCTAssertEqual(queue.excerpt(fraction: 0.9), "Beta sentence is second.")
    }

    func testTimeLeftUsesTheChunkDuration() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        XCTAssertNil(queue.remainingSeconds(fraction: 0))
        _ = queue.supply(index: 0, requestSession: queue.session, duration: 30)
        let remaining = queue.remainingSeconds(fraction: 0)
        XCTAssertNotNil(remaining)
        XCTAssertGreaterThan(remaining ?? 0, 30)
        XCTAssertFalse(queue.timeLeft(fraction: 0).isEmpty)
    }

    func testJumpWhileIdleIsRejected() {
        var queue = PlaybackQueue()
        XCTAssertFalse(queue.nextChunk().accepted)
        XCTAssertFalse(queue.previousChunk().accepted)
    }

    func testSpeedPresetsSitInsideTheSliderAndHighlightOnlyTheCurrentOne() {
        XCTAssertEqual(PlaybackQueue.speedPresets, [1, 1.25, 1.5, 1.75, 2])
        for preset in PlaybackQueue.speedPresets {
            XCTAssertEqual(PlaybackQueue.clampRate(preset), preset)
            XCTAssertTrue(PlaybackQueue.presetIsCurrent(preset, rate: preset))
        }
        XCTAssertFalse(PlaybackQueue.presetIsCurrent(1.25, rate: 1.3))
        XCTAssertFalse(PlaybackQueue.presetIsCurrent(1, rate: 1.25))
    }

    func testPresetRateMidReadDoesNotMoveThePlayhead() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 8)
        let index = queue.index
        let chunks = queue.chunks
        for preset in PlaybackQueue.speedPresets {
            let effect = queue.setRate(preset)
            XCTAssertEqual(effect.engine, .none)
            XCTAssertEqual(queue.rate, preset)
            XCTAssertEqual(queue.status, .playing)
            XCTAssertEqual(queue.index, index)
            XCTAssertEqual(queue.session, session)
            XCTAssertEqual(queue.chunks, chunks)
        }
    }

    func testPauseAtTheEndOfAChunkAdvancesAndStaysPaused() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 2)
        _ = queue.supply(index: 1, requestSession: session, duration: 2)
        XCTAssertTrue(queue.pause().accepted)
        let effect = queue.finishedCurrent()
        XCTAssertEqual(queue.index, 1)
        XCTAssertEqual(queue.status, .paused)
        XCTAssertEqual(effect.engine, .stop)
        let resumed = queue.resume()
        XCTAssertEqual(queue.status, .playing)
        XCTAssertEqual(resumed.engine, .play(index: 1, fromStart: false))
    }

    func testPauseAtTheEndOfAnUncachedChunkDoesNotStartIt() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 2)
        XCTAssertTrue(queue.pause().accepted)
        let effect = queue.finishedCurrent()
        XCTAssertEqual(queue.index, 1)
        XCTAssertEqual(queue.status, .paused)
        XCTAssertTrue(effect.fetchIndexes.contains(1))
        let supplied = queue.supply(index: 1, requestSession: session, duration: 2)
        XCTAssertEqual(queue.status, .paused)
        XCTAssertEqual(supplied.engine, .none)
    }

    func testSeekWhilePlayingMovesInsideTheReadAndSeekWhilePausedDoesNot() {
        var queue = PlaybackQueue()
        _ = queue.start(text: page, title: "Notes", sourceApp: "Pages")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 2)
        let inside = queue.seek(toProgress: 0.01)
        XCTAssertTrue(inside.accepted)
        XCTAssertEqual(queue.index, 0)
        XCTAssertEqual(inside.engine, .none)
        XCTAssertNotNil(inside.seekFraction)
        XCTAssertTrue(queue.pause().accepted)
        XCTAssertFalse(queue.seek(toProgress: 0.5).accepted)
        XCTAssertEqual(queue.index, 0)
        _ = queue.resume()
        let jump = queue.seek(toProgress: 0.99)
        XCTAssertTrue(jump.accepted)
        XCTAssertGreaterThan(queue.index, 0)
        XCTAssertEqual(queue.status, .loading)
        XCTAssertTrue(PlaybackSilence.stopsEngine(engine: jump.engine, status: queue.status))
    }

    func testSilenceHoldsOnlyAListenerPause() {
        XCTAssertFalse(PlaybackSilence.stopsEngine(engine: .pause, status: .paused))
        XCTAssertTrue(PlaybackSilence.stopsEngine(engine: .pause, status: .loading))
        XCTAssertTrue(PlaybackSilence.stopsEngine(engine: .pause, status: .error))
        XCTAssertTrue(PlaybackSilence.stopsEngine(engine: .stop, status: .paused))
        XCTAssertFalse(PlaybackSilence.stopsEngine(engine: .none, status: .playing))
    }

    func testFinishKeepsTheSourceTextAndStopClearsIt() {
        var queue = PlaybackQueue()
        let text = "One short sentence is the whole read."
        _ = queue.start(text: text, title: "Note", sourceApp: "Notes")
        let session = queue.session
        _ = queue.supply(index: 0, requestSession: session, duration: 2)
        let done = queue.finishedCurrent()
        XCTAssertEqual(queue.status, .idle)
        XCTAssertTrue(done.accepted)
        XCTAssertEqual(queue.sourceText, text)
        XCTAssertEqual(queue.title, "Note")
        XCTAssertFalse(queue.chunks.isEmpty)
        _ = queue.stop()
        XCTAssertEqual(queue.sourceText, "")
        XCTAssertTrue(queue.chunks.isEmpty)
    }
}
