import Foundation
import MediaPlayer
import ReadAloudCore

/// Media keys and the system Now Playing info. Play, pause, next, and previous
/// go through the same queue as the on-screen controls.
@MainActor
final class NowPlayingController {
    private weak var model: AppModel?
    private var installed = false

    func install(model: AppModel) {
        self.model = model
        guard !installed else { return }
        installed = true
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = true
        center.pauseCommand.isEnabled = true
        center.togglePlayPauseCommand.isEnabled = true
        center.nextTrackCommand.isEnabled = true
        center.previousTrackCommand.isEnabled = true
        center.stopCommand.isEnabled = true

        center.playCommand.addTarget { [weak self] _ in
            self?.hop { $0.resumeFromRemote() }
            return .success
        }
        center.pauseCommand.addTarget { [weak self] _ in
            self?.hop { $0.pause() }
            return .success
        }
        center.togglePlayPauseCommand.addTarget { [weak self] _ in
            self?.hop { $0.togglePlayPause() }
            return .success
        }
        center.nextTrackCommand.addTarget { [weak self] _ in
            self?.hop { $0.next() }
            return .success
        }
        center.previousTrackCommand.addTarget { [weak self] _ in
            self?.hop { $0.previous() }
            return .success
        }
        center.stopCommand.addTarget { [weak self] _ in
            self?.hop { $0.stop() }
            return .success
        }
    }

    func update(title: String, appName: String, status: PlaybackStatus, fraction: Double, duration: Double?) {
        let center = MPNowPlayingInfoCenter.default()
        guard status == .playing || status == .paused || status == .loading else {
            center.nowPlayingInfo = nil
            center.playbackState = .stopped
            return
        }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: title.isEmpty ? "Read Aloud" : title,
            MPMediaItemPropertyArtist: appName.isEmpty ? "Read Aloud" : appName,
            MPMediaItemPropertyAlbumTitle: "Read Aloud",
            MPNowPlayingInfoPropertyPlaybackRate: status == .playing ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: max(0, (duration ?? 0) * fraction),
        ]
        if let duration, duration > 0 {
            info[MPMediaItemPropertyPlaybackDuration] = duration
        }
        center.nowPlayingInfo = info
        switch status {
        case .playing:
            center.playbackState = .playing
        case .paused, .loading:
            center.playbackState = .paused
        case .idle, .error:
            center.playbackState = .stopped
        }
    }

    /// The media-key handler is not on the main actor. Hop without calling an
    /// isolated method from that callback.
    nonisolated private func hop(_ action: @escaping @MainActor (AppModel) -> Void) {
        Task { @MainActor [weak self] in
            guard let model = self?.model else { return }
            action(model)
        }
    }
}
