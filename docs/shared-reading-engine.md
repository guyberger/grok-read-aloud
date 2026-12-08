# The shared reading engine

The extension and the Mac app read with one engine. Text cleanup, sentence and
chunk splits, the speech request, word timing, and speed with the pitch held
still all live in `src/engine/reading-engine.js`. A bug fixed there is fixed
for both.

The extension already speaks a bulleted list without dropping a word and
without the voice breaking up. The Mac app was doing those jobs again in
Swift, and that second copy is what skipped words and sounded choppy. The Mac
app stops owning them. It evaluates this file and calls it.

## What each side keeps

The engine has no DOM, no extension API, no network, and no audio device.

The extension still owns the page: extraction, the highlight, follow and
scroll, click-to-jump, the popup, and playback through a media element or Web
Audio. Those stay in `src/content/`. `src/content/align.js` and
`src/content/stretch.js` are the adapters that publish the engine on the
content-script namespace, so the reader calls the same `align` and `stretch`
it always has. `src/common/tts-client.js` still performs the fetch, the retry,
and the redaction. The request body and the parsed response come from the
engine.

The Mac app still owns the menu bar, the floating panel, Accessibility
extraction, the hotkey, the Keychain, and the audio device. It does not keep
a second sentence splitter, a second timestamp aligner, or a pitch-shifting
playback rate. `mac/Sources/ReadAloudCore/ReadingEngine.swift` evaluates this
file in JavaScriptCore and is what the read calls. The Swift port in
`Chunker.swift` is not on that path.

JavaScriptCore is the Mac host. It ships with the system, so the app does not
gain a runtime to ship, sign, or update. The file the extension injects is
the file the app evaluates. A second Swift port would be the bug again. A
bundled interpreter would be another binary. JavaScriptCore takes the same
source and the same UTF-16 indexes the timestamps already use.

## Loading

The background injects `engine/reading-engine.js` before `content/align.js`
and `content/stretch.js`. The service worker loads the same file through
`src/common/engine-bridge.js` before it builds a request. The popup does not
load it. Opening the popup stays two files.

Evaluating the file sets `globalThis.__readAloudEngine`. `interface` is `1`.
Callers treat that number as the contract. Adding a field or an operation can
stay at 1. Renaming or removing one is a new number.

## Host call

```javascript
const engine = globalThis.__readAloudEngine;
const reply = JSON.parse(engine.host.call(operation, JSON.stringify(input)));
```

`operation` is one of the names below. The second argument is a JSON string,
or an object when the host can pass one. The return is always a JSON string.
A failure is `{ "ok": false, "error": "..." }` and the error text is fixed.
It does not echo the page, the request, or a credential.

`prepareText` — `{ "text" }`. Plain text the way a page string is prepared
before it is split: silent characters dropped (the same set the extractor
drops), horizontal whitespace collapsed to one space, newlines kept as
sentence breaks, bullet markers kept. Words are not removed. The extension
does not need this; extraction already produced the document string. The Mac
app runs it on Accessibility text after it has dropped editor chrome.

`plan` — `{ "text", "maxChars"?, "firstChars"?, "boundaries"? }`. Defaults
are a 240-character first chunk doubling up to 1200, which is a read. The
reply's `chunks` are `{ index, start, end, text, context, contextChars,
submission }`. Indexes are JavaScript UTF-16 indexes into `text`. Pass them
back as numbers. Do not measure the string again in Swift. `context` is the
previous sentence, submitted and not played. `submission` is `context` plus
`text`.

`sentences` — `{ "text" }`. Sentence spans, `{ start, end, text }`, using the
same end rule as the chunker. A newline ends a sentence, which is why a
bullet list is one sentence per line. An abbreviation such as `Dr.` does not.

`speechRequest` — `{ "text", "voiceId", "language", "sampleRate"?, "bitRate"? }`.
The reply's `body` is the JSON posted to `POST /v1/tts`. `speed` is `1`,
`with_timestamps` is true, and `text_normalization` is false, on every chunk.
A listener's speed is not an argument. Sample rate defaults to 24000 and
bitrate to 64000. The host attaches the credential and performs the request.
The engine never sees the key.

`parseSpeech` — `{ "body" }`, the API's JSON. The reply carries `audio`,
`contentType`, `duration`, `graphChars`, and `graphTimes`. `audio` is still
base64. No audio means `{ "ok": false }`.

`prepare` — `{ "submission", "context", "graphChars", "graphTimes",
"duration", "globalStart" }`. Pass `context` and `submission` from the plan
chunk, and `globalStart` as that chunk's `start`. The reply's `track` is the
timing track for the spoken part. `lead` on that track is how many seconds of
the 1× audio to skip. `graphChars` and `graphTimes` on the reply, beside the
track, are the spoken part only.

`timings` — `{ "text", "graphChars", "graphTimes", "duration", "globalStart"? }`
for text that was submitted with no lead-in. The reply's `track.lead` is 0.

`stretch` — `{ "samples", "rate", "sampleRate"? }`. `samples` are mono floats
in about `-1` to `1`, at 24000 Hz unless `sampleRate` says otherwise. The
reply's `samples` are the time-stretched audio, `pitchPreserving` is true,
and there is no pitch argument. For a real buffer, call
`engine.stretch.stretchSync(samples, rate, sampleRate)` with a typed array
instead of passing the samples through JSON. It is the same function. Play
the result at 1×. Do not also set a playback rate and do not set a pitch
shift: either of those moves the voice.

`sentenceAt` — `{ "track", "time" }`. The sentence whose `t0` is the last one
at or before `time`, or `null` when the clock is still before the first. `time`
is on the synthesis clock below. This is what the floating panel shows.

`wordAt` — `{ "track", "time" }`. The word whose `t0` is the last one at or
before `time`, or `null` before the first word. Same clock as `sentenceAt`.
The Chrome highlight bridge paints that word's `start` and `end` into the
page. It does not build another timing track.

`playback` — no input. `{ "pitchPreserving": true, "requestSpeed": 1,
"clock": "synthesis", "interface": 1 }`.

## Word timing

A timing track is the highlight's clock and the panel's clock. The Chrome
highlight bridge reads this and does not grow a second aligner. This engine
does not map spans to DOM ranges. The extension already does that from
`start` and `end`, and the bridge can keep doing it.

```json
{
  "words": [{ "text": "meetings", "start": 180, "end": 188, "t0": 4.2, "t1": 4.7 }],
  "sentences": [{ "text": "… meetings", "start": 40, "end": 189, "t0": 1.1, "t1": 4.7 }],
  "lead": 0.4,
  "duration": 6.1,
  "aligned": true,
  "globalStart": 0,
  "clock": "synthesis"
}
```

`start` and `end` are UTF-16 indexes into the document string. They match the
`words` and `sentences` of `buildChunkTimeline`: `globalStart` is the chunk's
start in that string, and a span's `start` is already absolute. `text` is the
slice between them. The extension's highlight ignores `text` and keeps using
`start`, `end`, `t0`, and `t1`.

`t0` and `t1` are seconds on the synthesis clock. Zero is the first sample of
the spoken chunk, after the lead-in. The API was asked for 1× audio, so these
are not scaled by the listener's speed.

`aligned` is false when the timestamps were missing, empty, not finite,
all zero, reversed, or shifted past the clip. The spans are then spread
across `duration`. Paint those spans. Do not invent another clock. The
highlight bridge asks `wordAt` for the span at the playhead and paints
`start` and `end`.

`lead` is seconds of leading context on that same 1× clock. Skip it before
the spoken chunk. The extension player reports time with `getTime()`, which
is already synthesis time (`mediaTime * rate - lead`). Compare `t0` to
`getTime()` directly. Do not multiply by the rate again.

A host whose playhead is media time of audio that was stretched by `rate`
and started at the beginning of the file converts with the helpers on
`engine.timing`:

- synthesis time = `toSynthesisTime(mediaTime, rate)`, which is `mediaTime * rate`
- the lead, on the media clock, is `toMediaTime(lead, rate)`, which is `lead / rate`

`duration` is spoken seconds at 1×, lead excluded. Time remaining divides it
by the listener's rate. It does not re-synthesize.

## Speed

The request speed is always 1. The stretcher is WSOLA: output second `t` is
input second `t * rate`, and each window keeps the length of a pitch period.
That is the whole speed control. The extension's media element and Web Audio
fallback play the stretched bytes at 1×. The Mac audio device does the same
with the samples `stretchSync` returns. `AVAudioUnitTimePitch`, and any
playback rate other than 1, is not this engine.

## The list that lost a word

`tests/fixtures/engine/four-bullets.txt` is the four-line list whose spoken
form must include `meetings`, intact, inside one chunk and one sentence.
`tests/engine-hosts.test.js` runs that file, and the other files in
`tests/fixtures/engine/`, through two hosts:

- the extension host, which is the content-script namespace (`align` and
  `stretch`)
- the Mac host, which is this file alone, called through `host.call`, with
  no DOM and no extension API, the way JavaScriptCore evaluates it.
  `mac/Tests/ReadAloudCoreTests/ReadingEngineTests.swift` runs the same
  four-bullet file through JavaScriptCore.

The two replies match. A curly apostrophe, a soft hyphen, and a run of
spaces are in the other fixtures so a cleanup cannot delete the word while
making the string tidy.

## What the Mac call site does

`ReadingEngine` evaluates the file. After Accessibility has chosen the text
and dropped editor chrome, the app does this:

1. `prepareText`, then `plan` on the prepared string (`PlaybackQueue.start`).
2. For each chunk, `speechRequest` with `chunk.submission`, then the app's
   own HTTP (`TtsClient`).
3. `prepare` with that chunk's `submission`, `context`, `start` as
   `globalStart`, and the timestamps the response carried. Read `track`.
4. Decode the mp3 to mono floats, `stretchSync` at the listener's rate, play
   the result at 1× from `track.lead / rate` seconds (`SpeechPlayer`).
5. Drive the panel with `sentenceAt` on `track`, using synthesis time.

The Swift chunker, its lead-in math, and a time-pitch unit are not on this
path.
