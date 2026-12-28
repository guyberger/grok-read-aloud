#import "ReadAloudAudioProbe.h"

static int exceptionCount = 0;

static void RANoteException(void) {
    exceptionCount += 1;
}

int RAAudioExceptionCount(void) {
    return exceptionCount;
}

void RAResetAudioExceptionCount(void) {
    exceptionCount = 0;
}

AVAudioTime *RALastRenderTime(AVAudioNode *node) {
    if (node == nil) {
        return nil;
    }
    @try {
        return [node lastRenderTime];
    } @catch (NSException *exception) {
        RANoteException();
        return nil;
    }
}

AVAudioTime *RAPlayerTimeForNodeTime(AVAudioPlayerNode *node, AVAudioTime *nodeTime) {
    if (node == nil || nodeTime == nil) {
        return nil;
    }
    @try {
        return [node playerTimeForNodeTime:nodeTime];
    } @catch (NSException *exception) {
        RANoteException();
        return nil;
    }
}

AVAudioOutputNode *RAOutputNode(AVAudioEngine *engine) {
    if (engine == nil) {
        return nil;
    }
    @try {
        return [engine outputNode];
    } @catch (NSException *exception) {
        RANoteException();
        return nil;
    }
}
