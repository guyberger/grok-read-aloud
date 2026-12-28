#import <AVFoundation/AVFoundation.h>
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Render clock for a node that might not be attached.
/// `lastRenderTime` raises an NSException when the node has no engine.
/// Swift cannot catch that, so this returns nil instead of leaving the process.
AVAudioTime * _Nullable RALastRenderTime(AVAudioNode * _Nullable node);

/// Player time for a render clock sample. Nil when the node cannot answer.
AVAudioTime * _Nullable RAPlayerTimeForNodeTime(AVAudioPlayerNode * _Nullable node, AVAudioTime * _Nullable nodeTime);

/// The engine's output, or nil when asking for it would raise.
AVAudioOutputNode * _Nullable RAOutputNode(AVAudioEngine * _Nullable engine);

/// How many audio calls this process caught. A real playback path stays at zero.
int RAAudioExceptionCount(void);
void RAResetAudioExceptionCount(void);

NS_ASSUME_NONNULL_END
