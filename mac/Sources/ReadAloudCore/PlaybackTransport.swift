import Foundation

/// Playback status. Nothing outside the transport writes it.
///
/// Port of the statuses in `src/content/transport.js`: idle, loading, playing,
/// paused, and error. Every command is defined for every status.
public enum PlaybackStatus: String, Equatable, Sendable, CaseIterable {
    case idle
    case loading
    case playing
    case paused
    case error
}

public enum EngineAction: Equatable, Sendable {
    case none
    case stop
    case pause
    case play
}

public struct TransportState: Equatable, Sendable {
    public var status: PlaybackStatus
    public var generation: Int
    public var held: Bool
    public var audible: Bool

    public init(status: PlaybackStatus, generation: Int, held: Bool, audible: Bool) {
        self.status = status
        self.generation = generation
        self.held = held
        self.audible = audible
    }
}

public struct TransportOutcome: Equatable, Sendable {
    public var state: TransportState
    public var engine: EngineAction
    public var accepted: Bool

    public init(state: TransportState, engine: EngineAction, accepted: Bool) {
        self.state = state
        self.engine = engine
        self.accepted = accepted
    }
}

public enum TransportCommand: Equatable, Sendable {
    case reset
    case stop
    case commit
    case load
    case pause
    case resume
    case jump
    case chunkReady(generation: Int)
    case fail(generation: Int)
    case finish
    case yield
    case voice
    case rate
}

/// The playback transport from `src/content/transport.js`.
///
/// `generation` is the read currently wanted. Stop, a new start, and a jump
/// move it on, and a chunk from an older generation is ignored.
///
/// `held` means the listener has asked for silence. A chunk that arrives while
/// it is set is loaded and not started. It survives the generation bump that
/// commits a start, so a pause during the moment before the first request is
/// still a pause when that request returns.
///
/// `audible` means the engine holds the chunk this generation asked for.
public struct PlaybackTransport: Equatable, Sendable {
    public private(set) var state: TransportState

    public init() {
        state = TransportState(status: .idle, generation: 0, held: false, audible: false)
    }

    public mutating func dispatch(_ command: TransportCommand) -> TransportOutcome {
        let outcome = reduce(state, command)
        state = outcome.state
        return outcome
    }

    private func reduce(_ state: TransportState, _ command: TransportCommand) -> TransportOutcome {
        switch command {
        case .reset, .stop:
            return onReset(state)
        case .commit:
            return onCommit(state)
        case .load:
            return onLoad(state)
        case .pause:
            return onPause(state)
        case .resume:
            return onResume(state)
        case .jump:
            return onJump(state)
        case .chunkReady(let generation):
            return onChunkReady(state, generation)
        case .fail(let generation):
            return onFail(state, generation)
        case .finish:
            return onFinish(state)
        case .yield:
            return onYield(state)
        case .voice, .rate:
            return onNoted(state)
        }
    }

    private func outcome(
        _ state: TransportState,
        status: PlaybackStatus? = nil,
        generation: Int? = nil,
        held: Bool? = nil,
        audible: Bool? = nil,
        engine: EngineAction = .none,
        accepted: Bool = false
    ) -> TransportOutcome {
        TransportOutcome(
            state: TransportState(
                status: status ?? state.status,
                generation: generation ?? state.generation,
                held: held ?? state.held,
                audible: audible ?? state.audible
            ),
            engine: engine,
            accepted: accepted
        )
    }

    private func reject(_ state: TransportState) -> TransportOutcome {
        outcome(state)
    }

    private func onReset(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .idle, .loading, .playing, .paused, .error:
            return outcome(
                state,
                status: .idle,
                generation: state.generation + 1,
                held: false,
                audible: false,
                engine: .stop,
                accepted: state.status != .idle
            )
        }
    }

    private func onCommit(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .idle, .loading, .playing, .paused, .error:
            return outcome(state, generation: state.generation + 1, accepted: true)
        }
    }

    private func onLoad(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .idle, .loading, .playing, .paused, .error:
            return outcome(
                state,
                status: state.held ? .paused : .loading,
                audible: false,
                accepted: true
            )
        }
    }

    private func onPause(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .idle:
            return reject(state)
        case .loading, .playing:
            return outcome(state, status: .paused, held: true, engine: .pause, accepted: true)
        case .paused:
            return outcome(state, held: true)
        case .error:
            return outcome(state, engine: .pause, accepted: true)
        }
    }

    private func onResume(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .idle, .loading, .playing, .error:
            return reject(state)
        case .paused:
            if state.audible {
                return outcome(state, status: .playing, held: false, engine: .play, accepted: true)
            }
            return outcome(state, status: .loading, held: false, audible: false, accepted: true)
        }
    }

    private func onJump(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .idle, .error:
            return reject(state)
        case .loading, .playing, .paused:
            return outcome(
                state,
                status: .loading,
                generation: state.generation + 1,
                held: false,
                audible: false,
                engine: .pause,
                accepted: true
            )
        }
    }

    private func onChunkReady(_ state: TransportState, _ generation: Int) -> TransportOutcome {
        if generation != state.generation { return reject(state) }
        switch state.status {
        case .loading:
            if state.held {
                return outcome(state, status: .paused, held: true, audible: true, accepted: true)
            }
            return outcome(state, status: .playing, held: false, audible: true, engine: .play, accepted: true)
        case .paused:
            return outcome(state, held: true, audible: true, accepted: true)
        case .idle, .playing, .error:
            return reject(state)
        }
    }

    private func onFail(_ state: TransportState, _ generation: Int) -> TransportOutcome {
        if generation != state.generation { return reject(state) }
        switch state.status {
        case .idle, .loading, .playing, .paused, .error:
            return outcome(
                state,
                status: .error,
                held: false,
                audible: false,
                engine: .pause,
                accepted: true
            )
        }
    }

    private func onFinish(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .playing:
            return outcome(state, status: .idle, held: false, audible: false, accepted: true)
        case .idle, .loading, .paused, .error:
            return reject(state)
        }
    }

    private func onYield(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .playing:
            return onPause(state)
        case .idle, .loading, .paused, .error:
            return reject(state)
        }
    }

    private func onNoted(_ state: TransportState) -> TransportOutcome {
        switch state.status {
        case .idle, .loading, .playing, .paused, .error:
            return outcome(state, accepted: true)
        }
    }
}
