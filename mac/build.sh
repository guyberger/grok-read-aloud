#!/usr/bin/env bash
# Build mac/dist/Read Aloud.app and, with --install, copy it to /Applications.
#
# Signing reuses one self-signed certificate in the login keychain. The
# designated requirement names that certificate, not the cdhash, so a rebuild
# keeps the Accessibility grant. An ad-hoc signature is a new cdhash every time.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

# Drop LC_RPATH entries that point at an Xcode toolchain. The app must load
# /usr/lib/swift/libswift_Concurrency.dylib, not a second copy from the toolchain.
strip_toolchain_rpaths() {
  local bin="$1"
  local rpaths rpath
  rpaths="$(otool -l "$bin" | awk '
    $1 == "cmd" && $2 == "LC_RPATH" { want = 1; next }
    want && $1 == "path" { print $2; want = 0 }
  ')"
  while IFS= read -r rpath; do
    [[ -z "$rpath" ]] && continue
    case "$rpath" in
      *Xcode*.app*|*Toolchains*|*swift-*)
        install_name_tool -delete_rpath "$rpath" "$bin"
        ;;
    esac
  done <<< "$rpaths"
}

# shellcheck source=tools/sign-identity.sh
source "$ROOT/tools/sign-identity.sh"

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

# The app reads this from Contents/Resources. Without it, a checkout path
# compiled into the binary is the only copy, and an installed app has none.
ENGINE="$ROOT/../src/engine/reading-engine.js"
if [[ ! -f "$ENGINE" ]]; then
  echo "Missing the reading engine at $ENGINE" >&2
  exit 1
fi
cp "$ENGINE" "$APP/Contents/Resources/reading-engine.js"

# SwiftPM records the Xcode toolchain as an rpath. Loading that copy of
# libswift_Concurrency beside the OS one makes SwiftUI's MainActor.assumeIsolated
# fault (SIGSEGV at 0x30) when a button click arrives from AppKit. Keep the
# system runtime and drop toolchain rpaths before signing.
strip_toolchain_rpaths "$APP/Contents/MacOS/Read Aloud"

if ! command -v codesign >/dev/null 2>&1; then
  echo "codesign is not on PATH. The app was assembled at: $APP" >&2
  exit 1
fi

KEYCHAIN="$(login_keychain_path)"

certificate_present() {
  security find-certificate -c "$SIGN_CERT_CN" "$KEYCHAIN" >/dev/null 2>&1
}

lookup_identity_hash() {
  local output
  # No -v: a cert that is not trusted is still listed, with CSSMERR_TP_NOT_TRUSTED.
  if ! output="$(security find-identity -p codesigning "$KEYCHAIN")"; then
    return 1
  fi
  identity_hash_from_find_output "$output" "$SIGN_CERT_CN"
}

# Allow codesign to use the private key without a SecurityAgent dialog later.
# The login keychain password is required. An empty password is not a substitute.
allow_codesign_key() {
  local password="$1"
  security set-key-partition-list -S "$SIGN_PARTITION_LIST" -s -k "$password" "$KEYCHAIN"
}

ensure_key_access() {
  local password=""
  if [[ ! -t 0 ]]; then
    echo "This build has no terminal, so it cannot ask for the login keychain password." >&2
    return 1
  fi
  read -r -s -p "Login keychain password (one time, so codesign can use the signing key): " password
  echo
  if [[ -z "$password" ]]; then
    echo "No login keychain password entered." >&2
    return 1
  fi
  if ! allow_codesign_key "$password"; then
    password=""
    unset password
    echo "Could not allow codesign to use the signing key." >&2
    return 1
  fi
  password=""
  unset password
  return 0
}

export_pkcs12() {
  local key="$1"
  local cert="$2"
  local out="$3"
  local pass="$4"
  local bin help have_usr choice use_bin mode
  bin="$(command -v openssl)"
  if ! help="$("$bin" pkcs12 -help 2>&1)"; then
    help="${help:-}"
  fi
  if [[ -x /usr/bin/openssl ]]; then
    have_usr=1
  else
    have_usr=0
  fi
  choice="$(choose_pkcs12_exporter "$bin" "$help" "$have_usr")"
  use_bin="$(printf '%s\n' "$choice" | sed -n '1p')"
  mode="$(printf '%s\n' "$choice" | sed -n '2p')"
  if [[ "$mode" == "legacy" ]]; then
    "$use_bin" pkcs12 -export -legacy -inkey "$key" -in "$cert" -out "$out" \
      -name "$SIGN_CERT_CN" -passout "pass:${pass}"
  else
    "$use_bin" pkcs12 -export -inkey "$key" -in "$cert" -out "$out" \
      -name "$SIGN_CERT_CN" -passout "pass:${pass}"
  fi
}

# Create the certificate only when the login keychain does not already have it.
create_identity() {
  if certificate_present; then
    echo "Reusing the existing \"${SIGN_CERT_CN}\" certificate." >&2
    return 0
  fi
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
CN = ${SIGN_CERT_CN}
[codesign_ext]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = critical,codeSigning
EOF
  if ! openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
    -config "$conf" -extensions codesign_ext \
    -keyout "$tmp/key.pem" -out "$tmp/cert.pem" >/dev/null; then
    rm -rf "$tmp"
    return 1
  fi
  if ! export_pkcs12 "$tmp/key.pem" "$tmp/cert.pem" "$tmp/cert.p12" "$pass"; then
    rm -rf "$tmp"
    return 1
  fi
  if ! security import "$tmp/cert.p12" -k "$KEYCHAIN" -P "$pass" -f pkcs12 -t priv -t cert -A; then
    rm -rf "$tmp"
    return 1
  fi
  rm -rf "$tmp"
  pass=""
  unset pass
  return 0
}

sign_with_hash() {
  local app="$1"
  local hash="$2"
  local requirement err
  requirement="$(designated_requirement "$hash" "$SIGN_BUNDLE_ID")"
  if err="$(codesign --force --sign "$hash" --identifier "$SIGN_BUNDLE_ID" --requirements "$requirement" "$app" 2>&1)"; then
    return 0
  fi
  printf '%s\n' "$err" >&2
  case "$err" in
    *errSecInternalComponent*|*"User interaction is not allowed"*)
      if ensure_key_access; then
        if err="$(codesign --force --sign "$hash" --identifier "$SIGN_BUNDLE_ID" --requirements "$requirement" "$app" 2>&1)"; then
          return 0
        fi
        printf '%s\n' "$err" >&2
      fi
      return 2
      ;;
  esac
  return 1
}

requirement_is_stable() {
  local app="$1"
  local hash="$2"
  local shown
  if ! shown="$(codesign -d -r- "$app" 2>&1)"; then
    printf '%s\n' "$shown" >&2
    return 1
  fi
  if ! requirement_names_certificate "$shown" "$hash"; then
    echo "The signature requirement does not name certificate ${hash}." >&2
    printf '%s\n' "$shown" >&2
    return 1
  fi
  case "$shown" in
    *cdhash*)
      echo "The signature requirement is keyed to a cdhash, so a rebuild would drop the Accessibility grant." >&2
      printf '%s\n' "$shown" >&2
      return 1
      ;;
  esac
  return 0
}

sign_app() {
  local app="$1"
  local hash=""
  local status=0
  if ! hash="$(lookup_identity_hash)"; then
    hash=""
  fi
  if [[ -z "$hash" ]]; then
    if certificate_present; then
      echo "\"${SIGN_CERT_CN}\" is in the login keychain but has no private key. Not creating a second certificate." >&2
    elif ! create_identity; then
      echo "Could not create \"${SIGN_CERT_CN}\" in the login keychain." >&2
    elif ! hash="$(lookup_identity_hash)"; then
      hash=""
    fi
  fi
  if [[ -n "$hash" ]]; then
    sign_with_hash "$app" "$hash" || status=$?
    if [[ "$status" -eq 0 ]]; then
      if requirement_is_stable "$app" "$hash"; then
        echo "Signed with ${SIGN_CERT_CN} (${hash})."
        echo "The designated requirement is this certificate, so a rebuild keeps the Accessibility grant."
        return 0
      fi
      echo "Signed with ${SIGN_CERT_CN}, but the designated requirement is not the certificate. Not replacing it with an ad-hoc signature." >&2
      return 1
    fi
    if [[ "$status" -eq 2 ]]; then
      print_key_access_command "$KEYCHAIN"
    fi
  else
    echo "Could not create or reuse \"${SIGN_CERT_CN}\" in the login keychain." >&2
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
