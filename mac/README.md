# Read Aloud for Mac

A menu-bar app that reads the frontmost window — Notion desktop included — with the same xAI Grok voices as the Chrome extension.

The popover opens immediately. Fetching speech, walking Accessibility, and playing audio all happen after that. While a read is going, a small floating panel shows the sentence being spoken, because Notion's page cannot be highlighted from outside the app.

## Requirements

macOS 14 or newer, and Xcode 15 or newer (Swift 5.9).

## Build

```bash
mac/build.sh
```

That runs `swift build -c release`, writes `mac/dist/Read Aloud.app` (`LSUIElement` so there is no Dock icon), and ad-hoc signs it.

```bash
mac/build.sh --install
```

copies the app to `/Applications/Read Aloud.app`.

The signature is ad-hoc. The first time you open the app, macOS may refuse it until you right-click `Read Aloud.app` and choose Open. Rebuilding changes the signature, and macOS may ask for Accessibility access again after that.

Run the unit tests from `mac/`:

```bash
cd mac && swift test
```

The front-page cases (two tabs or two windows, only the one in front is read) do not need a Mac with Notion open. On a machine without Swift they can be checked with:

```bash
node mac/tools/check-front-document.mjs
```

## API key

Open the menu bar item and choose Settings. Paste an API key from the xAI console and click Save key. The key is stored in the Keychain under `com.grok.read-aloud` and is not shown again.

If `XAI_API_KEY` is set in the environment and the Keychain has no key, the app uses the environment variable. A saved key wins when both exist.

Errors go through the same redaction as the extension, so a key, a `Bearer` token, an `sk-` or `xai-` token, or a signed token is removed before it can reach the panel or the log.

## Accessibility

Reading the frontmost window needs Accessibility access.

1. Open the menu and click **Open Accessibility Settings**, or go there yourself: System Settings → Privacy & Security → Accessibility.
2. Turn on **Read Aloud**.
3. Press **⌥⇧R** (Option+Shift+R), or choose **Read Active Window**.

The shortcut is registered with Carbon's `RegisterEventHotKey`, so it does not need Input Monitoring and it does not take Option+Space. Change it in Settings.

## What gets read

1. Selected text, when Accessibility reports a selection.
2. Otherwise the page in front inside the focused window — the focused or selected document, not a background tab or another window. The tree is read again on every start. For Notion, editor chrome (`Add icon`, `Add cover`, `Add verification`, `Add comment`), the sidebar, and the breadcrumb line are left out. Paragraph breaks stay.
3. If that comes back empty and **If Accessibility returns nothing, copy the selection** is on in Settings, the app sends Command-C, reads the text, and puts the clipboard back. That setting is off until you turn it on.

**Read Clipboard** reads whatever is already on the clipboard and does not change it.

## Playback

Speech is requested from `POST https://api.x.ai/v1/tts` with the same body as the extension: `voice_id`, language, speed `1`, timestamps on, text normalization off, mp3 at 24 kHz and 64 kbps. Text is split on sentence and paragraph boundaries, the first chunk is short so audio starts quickly, and the next two chunks are fetched while the current one plays.

Speed on the slider (0.75×–2.5×) does not change the pitch. The API audio stays at 1×, and `AVAudioUnitTimePitch` does the stretch with pitch held at zero. Headphones' play, pause, next, and previous keys control the same read.

There is no auto-update.
