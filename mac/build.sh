#!/usr/bin/env bash
# Build mac/dist/Read Aloud.app and, with --install, copy it to /Applications.
#
# Signing uses one self-signed certificate in the login keychain so a rebuild
# keeps the same identity. An ad-hoc signature is a new identity every time,
# and macOS then ignores the Accessibility grant while the switch stays on.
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
cp "$ROOT/../src/engine/reading-engine.js" "$APP/Contents/Resources/reading-engine.js"
chmod +x "$APP/Contents/MacOS/Read Aloud"

if ! command -v codesign >/dev/null 2>&1; then
  echo "codesign is not on PATH. The app was assembled at: $APP" >&2
  exit 1
fi

CERT_CN="Read Aloud Local Codesign"

login_keychain() {
  local modern="$HOME/Library/Keychains/login.keychain-db"
  local legacy="$HOME/Library/Keychains/login.keychain"
  if [[ -e "$modern" ]]; then
    printf '%s' "$modern"
  else
    printf '%s' "$legacy"
  fi
}

KEYCHAIN="$(login_keychain)"

lookup_identity() {
  local found
  found="$(security find-identity -v -p codesigning "$KEYCHAIN" 2>/dev/null \
    | sed -n "s/.*\"${CERT_CN}\".*/${CERT_CN}/p" \
    | head -n 1)"
  if [[ -n "$found" ]]; then
    printf '%s' "$found"
    return 0
  fi
  return 1
}

certificate_present() {
  security find-certificate -c "$CERT_CN" "$KEYCHAIN" >/dev/null 2>&1
}

trust_pem() {
  local pem="$1"
  security add-trusted-cert -r trustAsRoot -p codeSign -k "$KEYCHAIN" "$pem"
}

create_identity() {
  local tmp pass conf
  tmp="$(mktemp -d)"
  pass="$(openssl rand -hex 16)"
  conf="$tmp/cert.conf"
  cat > "$conf" << EOF
[req]
distinguished_name = req_dn
x509_extensions = codesign_ext
prompt = no
[req_dn]
CN = ${CERT_CN}
[codesign_ext]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = critical,codeSigning
EOF
  if ! openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
    -config "$conf" -extensions codesign_ext \
    -keyout "$tmp/key.pem" -out "$tmp/cert.pem" >/dev/null 2>&1; then
    rm -rf "$tmp"
    return 1
  fi
  if ! openssl pkcs12 -export -inkey "$tmp/key.pem" -in "$tmp/cert.pem" \
    -out "$tmp/cert.p12" -name "$CERT_CN" -passout "pass:${pass}" >/dev/null 2>&1; then
    rm -rf "$tmp"
    return 1
  fi
  if ! security import "$tmp/cert.p12" -k "$KEYCHAIN" -P "$pass" -f pkcs12 -t priv -t cert -A >/dev/null 2>&1; then
    rm -rf "$tmp"
    return 1
  fi
  # The key stays in the login keychain. Allow codesign to use it on later builds
  # without a prompt when the keychain password is available to this command.
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "" "$KEYCHAIN" >/dev/null 2>&1 || true
  trust_pem "$tmp/cert.pem" >/dev/null 2>&1 || true
  rm -rf "$tmp"
  return 0
}

trust_existing() {
  local tmp pem
  tmp="$(mktemp -d)"
  pem="$tmp/cert.pem"
  if ! security find-certificate -c "$CERT_CN" -p "$KEYCHAIN" > "$pem" 2>/dev/null; then
    rm -rf "$tmp"
    return 1
  fi
  trust_pem "$pem" >/dev/null 2>&1 || true
  rm -rf "$tmp"
  return 0
}

sign_app() {
  local app="$1"
  local identity=""
  identity="$(lookup_identity || true)"
  if [[ -z "$identity" ]]; then
    if certificate_present; then
      trust_existing || true
    else
      create_identity || true
    fi
    identity="$(lookup_identity || true)"
  fi
  if [[ -n "$identity" ]] && codesign --force --deep --sign "$identity" "$app"; then
    echo "Signed with the stable identity \"${identity}\"."
    return 0
  fi
  if [[ -n "$identity" ]]; then
    echo "WARNING: Could not sign with \"${identity}\"." >&2
  else
    echo "WARNING: Could not create or reuse \"${CERT_CN}\" in the login keychain." >&2
  fi
  echo "WARNING: Signing ad-hoc. This signature changes on every rebuild, so macOS will stop honoring the Accessibility grant while System Settings still shows it on." >&2
  codesign --force --deep --sign - "$app"
}

sign_app "$APP"

if [[ "${1:-}" == "--install" ]]; then
  DEST="/Applications/Read Aloud.app"
  rm -rf "$DEST"
  cp -R "$APP" "$DEST"
  echo "Installed $DEST"
else
  echo "Built $APP"
  echo "Install with: $ROOT/build.sh --install"
fi
