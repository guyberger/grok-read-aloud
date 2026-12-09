# Shared by mac/build.sh. Sourced, not executed.
# Bash 3.2 compatible: that is the bash shipped with macOS.

SIGN_CERT_CN="Read Aloud Local Codesign"
SIGN_BUNDLE_ID="com.grok.read-aloud"
SIGN_PARTITION_LIST="apple-tool:,apple:,codesign:"

# SHA-1 of the named identity from `security find-identity -p codesigning`
# (no -v). An untrusted cert is still an identity: -v hides it as
# CSSMERR_TP_NOT_TRUSTED and reports 0 valid identities. codesign does not
# need the cert to be trusted.
identity_hash_from_find_output() {
  local output="$1"
  local cn="$2"
  local line hash name
  while IFS= read -r line; do
    if [[ "$line" =~ ^[[:space:]]*[0-9]+\)[[:space:]]+([0-9A-Fa-f]{40})[[:space:]]+\"([^\"]+)\" ]]; then
      hash="${BASH_REMATCH[1]}"
      name="${BASH_REMATCH[2]}"
      if [[ "$name" == "$cn" ]]; then
        printf '%s\n' "$hash" | tr '[:lower:]' '[:upper:]'
        return 0
      fi
    fi
  done <<< "$output"
  return 1
}

# codesign -d -r- prints the leaf hash in lowercase. find-identity's SHA-1 is
# uppercase. Both sides are folded so the requirement check still matches.
requirement_names_certificate() {
  local shown="$1"
  local hash="$2"
  local shown_fold hash_fold
  shown_fold="$(printf '%s' "$shown" | tr '[:upper:]' '[:lower:]')"
  hash_fold="$(printf '%s' "$hash" | tr '[:upper:]' '[:lower:]')"
  case "$shown_fold" in
    *"$hash_fold"*) return 0 ;;
  esac
  return 1
}

# Requirement keyed to the certificate. A cdhash changes on every ad-hoc
# rebuild, so the Accessibility grant must not depend on one.
designated_requirement() {
  local hash="$1"
  local ident="$2"
  hash="$(printf '%s' "$hash" | tr '[:lower:]' '[:upper:]')"
  printf '=designated => identifier "%s" and certificate leaf = H"%s"\n' "$ident" "$hash"
}

# Homebrew OpenSSL 3 and 4 default to a PKCS#12 that `security import` rejects.
# `-legacy` writes the older form. LibreSSL has no `-legacy` and already writes it.
# Prints two lines: openssl binary, then "legacy" or "plain".
choose_pkcs12_exporter() {
  local bin="$1"
  local help="$2"
  local have_usr_bin="$3"
  if printf '%s\n' "$help" | grep -q -- '-legacy'; then
    printf '%s\nlegacy\n' "$bin"
    return 0
  fi
  if [[ "$have_usr_bin" == 1 ]]; then
    printf '%s\nplain\n' /usr/bin/openssl
    return 0
  fi
  printf '%s\nplain\n' "$bin"
}

# One command, pasted into Terminal. The password is read there, not stored here.
key_access_command() {
  local keychain="$1"
  local shown="$keychain"
  if [[ "$keychain" == "$HOME/Library/Keychains/login.keychain-db" ]]; then
    shown='$HOME/Library/Keychains/login.keychain-db'
  elif [[ "$keychain" == "$HOME/Library/Keychains/login.keychain" ]]; then
    shown='$HOME/Library/Keychains/login.keychain'
  fi
  printf 'read -r -s -p "Login keychain password: " PASS && echo && security set-key-partition-list -S %s -s -k "$PASS" "%s"; unset PASS\n' \
    "$SIGN_PARTITION_LIST" "$shown"
}

print_key_access_command() {
  local keychain="$1"
  echo "codesign cannot use the signing key until the login keychain allows it." >&2
  echo "Run this once in Terminal, then rebuild:" >&2
  key_access_command "$keychain" >&2
}

login_keychain_path() {
  local modern="$HOME/Library/Keychains/login.keychain-db"
  local legacy="$HOME/Library/Keychains/login.keychain"
  if [[ -e "$modern" ]]; then
    printf '%s\n' "$modern"
  else
    printf '%s\n' "$legacy"
  fi
}
