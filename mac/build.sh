#!/usr/bin/env bash
# Build mac/dist/Read Aloud.app and, with --install, copy it to /Applications.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

if ! command -v swift >/dev/null 2>&1; then
  echo "swift is not on PATH. Install Xcode 15 or newer and run this on macOS 14 or newer." >&2
  exit 1
fi

swift build -c release
BIN="$(swift build -c release --show-bin-path)"
APP="$ROOT/dist/Read Aloud.app"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN/ReadAloudApp" "$APP/Contents/MacOS/Read Aloud"
cp "$ROOT/Support/Info.plist" "$APP/Contents/Info.plist"
chmod +x "$APP/Contents/MacOS/Read Aloud"

if ! command -v codesign >/dev/null 2>&1; then
  echo "codesign is not on PATH. The app was assembled at: $APP" >&2
  exit 1
fi

codesign --force --deep --sign - "$APP"

if [[ "${1:-}" == "--install" ]]; then
  DEST="/Applications/Read Aloud.app"
  rm -rf "$DEST"
  cp -R "$APP" "$DEST"
  echo "Installed $DEST"
else
  echo "Built $APP"
  echo "Install with: $ROOT/build.sh --install"
fi
