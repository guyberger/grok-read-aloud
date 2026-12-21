import Foundation

/// One in-flight speech request. A later issue for the same chunk invalidates it.
public struct FetchTicket: Equatable, Sendable {
    public var token: Int
    public var index: Int
    public var session: Int
    public var voiceId: String
    public var language: String

    public init(token: Int, index: Int, session: Int, voiceId: String, language: String) {
        self.token = token
        self.index = index
        self.session = session
        self.voiceId = voiceId
        self.language = language
    }
}

public enum FetchArrival: Equatable, Sendable {
    /// This ticket is the one the queue is still waiting on, in the voice it asked for.
    case accept
    /// A newer request, a cancelled request, or a different read.
    case stale
    /// The ticket was current, but the voice or language changed before the audio arrived.
    case supersededVoice
}

/// Which speech requests may still update the player.
///
/// A completion has to present the ticket it was issued, because clearing
/// "whatever task is stored for this chunk" drops the newer request.
public struct FetchLedger: Equatable, Sendable {
    private var next = 0
    private var open: [Int: FetchTicket] = [:]

    public init() {}

    public func isOpen(_ index: Int) -> Bool {
        open[index] != nil
    }

    public mutating func issue(index: Int, session: Int, voiceId: String, language: String) -> FetchTicket {
        next += 1
        let ticket = FetchTicket(
            token: next,
            index: index,
            session: session,
            voiceId: voiceId,
            language: language
        )
        open[index] = ticket
        return ticket
    }

    public mutating func cancelAll() {
        open.removeAll()
    }

    /// Drops every request except the chunk that is already playing.
    public mutating func cancelExcept(_ index: Int) {
        open = open.filter { $0.key == index }
    }

    public mutating func arrive(
        _ ticket: FetchTicket,
        session: Int,
        voiceId: String,
        language: String
    ) -> FetchArrival {
        guard open[ticket.index]?.token == ticket.token else { return .stale }
        open[ticket.index] = nil
        guard ticket.session == session else { return .stale }
        if ticket.voiceId != voiceId || ticket.language != language {
            return .supersededVoice
        }
        return .accept
    }
}
