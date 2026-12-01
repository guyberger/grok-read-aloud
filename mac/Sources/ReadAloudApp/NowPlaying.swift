import Foundation
import MediaPlayer
import ReadAloudCore

/// Media keys and the system Now Playing info. Play, pause, next, and previous
/// go through the same queue as the on-screen controls.
@MainActor
final class NowPlayingController {
    private var installed = false

    func install() {
        guard !installed else { return }
        installed = true
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = true
        center.pauseCommand.isEnabled = true
        center.togglePlayPauseCommand.isEnabled = true
        center.nextTrackCommand.isEnabled = true
        center.previousTrackCommand.isEnabled = true
        center.stopCommand.isEnabled = true

        center.playCommand.addTarget { _ in
            Task { @MainActor in AppModel.shared?.resumeFromRemote() }
            return .success
        }
        center.pauseCommand.addTarget { _ in
            Task { @MainActor in AppModel.shared?.pause() }
            return .success
        }
        center.togglePlayPauseCommand.addTarget { _ in
            Task { @MainActor in AppModel.shared?.togglePlayPause() }
            return .success
        }
        center.nextTrackCommand.addTarget { _ in
            Task { @MainActor in AppModel.shared?.next() }
            return .success
        }
        center.previousTrackCommand.addTarget { _ in
            Task { @MainActor in AppModel.shared?.previous() }
            return .success
        }
        center.stopCommand.addTarget { _ in
            Task { @MainActor in AppModel.shared?.stop() }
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

}
