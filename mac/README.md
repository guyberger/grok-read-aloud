# Read Aloud for Mac

A menu-bar app that reads the frontmost window — Notion desktop included — with the same xAI Grok voices as the Chrome extension.

The popover opens immediately. Fetching speech, walking Accessibility, and playing audio all happen after that. While a read is going, a pill shows the title, speed, and progress. Resting the pointer on it opens the full panel at the same width: the sentence, transport, speed, and voice. Notion's page cannot be highlighted from outside the app, so the sentence is shown there.

## Requirements

macOS 14 or newer, and Xcode 15 or newer (Swift 5.9).

## Build

```bash
mac/build.sh
```

That runs `swift build -c release`, writes `mac/dist/Read Aloud.app` (`LSUIElement` so there is no Dock icon), and signs it.

```bash
mac/build.sh --install
```

copies the app to `/Applications/Read Aloud.app`.

Signing uses one self-signed certificate named **Read Aloud Local Codesign** in the login keychain. The first build creates it when that name is not already there, and later builds reuse the same certificate and key. The app's designated requirement names that certificate, not the cdhash, so a rebuild keeps the Accessibility grant. codesign does not need the certificate to be marked trusted. An ad-hoc signature is a new cdhash every build, and macOS then ignores the grant while System Settings still shows the switch on.

The first time codesign cannot use the key, a build run in Terminal asks once for the login keychain password and allows `codesign` to use the key after that. If the build cannot ask, run this once in Terminal and then rebuild:

```bash
read -r -s -p "Login keychain password: " PASS && echo && security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$PASS" "$HOME/Library/Keychains/login.keychain-db"; unset PASS
```

If the certificate cannot be created or the key still cannot be used, the script signs ad-hoc and prints that command again. An ad-hoc build may need a right-click Open the first time, and a later rebuild will need Accessibility allowed again.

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
3. Press **⌥⇧R** (Option+Shift+R) to read the selection or the frontmost window. It always starts that read, even when one is already playing or paused.
4. Press **⌥⇧P** (Option+Shift+P) to pause or resume.

Both shortcuts are registered with Carbon's `RegisterEventHotKey`, so they do not need Input Monitoring and they do not take Option+Space. The read shortcut can be changed in Settings. Pause and resume stay on ⌥⇧P.

If the shortcut is pressed before Accessibility is allowed, the floating panel shows that message and macOS asks for access.

## What gets read

1. Selected text, when Accessibility reports a selection.
2. Otherwise the page in front inside the focused window — the focused or selected document, not a background tab or another window. The tree is read again on every start. For Notion, editor chrome (`Add icon`, `Add cover`, `Add verification`, `Add comment`), the sidebar, and the breadcrumb line are left out. Paragraph breaks stay.
3. If that comes back empty and **If Accessibility returns nothing, copy the selection** is on in Settings, the app sends Command-C, reads the text, and puts the clipboard back. That setting is off until you turn it on.

**Read Clipboard** reads whatever is already on the clipboard and does not change it.

## Playback

Speech is requested from `POST https://api.x.ai/v1/tts` with the same body as the extension: `voice_id`, language, speed `1`, timestamps on, text normalization off, mp3 at 24 kHz and 64 kbps. Text is split on sentence and paragraph boundaries, the first chunk is short so audio starts quickly, and the next two chunks are fetched while the current one plays.

Speed on the slider (0.75×–2.5×) and the presets 1×, 1.25×, 1.5×, 1.75×, and 2× does not change the pitch, and it does not restart the read or skip ahead. The API audio stays at 1×. The app evaluates the same reading engine as the extension and time-stretches the decoded audio there, then plays that result at 1×. The preset that matches the current speed is highlighted. Headphones' play, pause, next, and previous keys control the same read.

Splitting, the speech request, and the word timings come from that engine too. A list is read the same way the extension reads it, including every word of a bullet.

**Read again** is on the open panel during the read and after it finishes, and replays that same text from the start. When a read finishes, the pill stays for about 8 seconds. Resting the pointer on it keeps it from closing on its own and opens the full panel. If Reduce Motion is on, that open is instant.

The open panel has a Close button at the top right. Close stops the read and hides the panel, the same as Stop. Escape does that while the panel is key or the pointer is on it, and **Close panel** in the menu does too. The next ⌥⇧R shows the panel again.

There is no auto-update.
