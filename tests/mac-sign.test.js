import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const lib = new URL("../mac/tools/sign-identity.sh", import.meta.url).pathname;
const buildScript = new URL("../mac/build.sh", import.meta.url).pathname;
const plist = new URL("../mac/Support/Info.plist", import.meta.url).pathname;

function bash(body) {
  return execFileSync("bash", ["-c", body], { encoding: "utf8" });
}

function call(fn, ...args) {
  const quoted = args.map((arg) => `'${String(arg).replace(/'/g, `'\\''`)}'`).join(" ");
  return bash(`
    set -euo pipefail
    source '${lib}'
    ${fn} ${quoted}
  `).trim();
}

const FIND_OUTPUT = `Policy: Code Signing
  Matching identities
  1) AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA "Other Cert"
  2) 9cdb1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b "Read Aloud Local Codesign" (CSSMERR_TP_NOT_TRUSTED)
     2 identities found

  Valid identities only
  1) AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA "Other Cert"
     1 valid identities found
`;

test("an untrusted codesign identity is selected by its SHA-1", () => {
  const hash = call("identity_hash_from_find_output", FIND_OUTPUT, "Read Aloud Local Codesign");
  assert.equal(hash, "9CDB1A2B3C4D5E6F708192A3B4C5D6E7F8091A2B");
});

test("a valid-only listing with no trusted copy is not an identity", () => {
  const onlyValid = `Policy: Code Signing
  Matching identities
     0 valid identities found
`;
  const result = spawnSync("bash", ["-c", `
    set -euo pipefail
    source '${lib}'
    identity_hash_from_find_output '${onlyValid.replace(/'/g, `'\\''`)}' 'Read Aloud Local Codesign'
  `], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout.trim(), "");
});

test("the designated requirement names the certificate and not a cdhash", () => {
  const hash = "9CDB1A2B3C4D5E6F708192A3B4C5D6E7F8091A2B";
  const requirement = call("designated_requirement", hash, "com.grok.read-aloud");
  assert.equal(
    requirement,
    `=designated => identifier "com.grok.read-aloud" and certificate leaf = H"${hash}"`,
  );
  assert.equal(requirement.includes("cdhash"), false);
});

test("a lowercase leaf hash still names the uppercase certificate", () => {
  const hash = "9CDBF7D6AABBCCDDEEFF00112233445566778899";
  const shown = `designated => identifier "com.grok.read-aloud" and certificate leaf = H"${hash.toLowerCase()}"`;
  assert.equal(call("requirement_names_certificate", shown, hash), "");
  const other = spawnSync("bash", ["-c", `
    set -euo pipefail
    source '${lib}'
    requirement_names_certificate '${shown.replace(/'/g, `'\\''`)}' 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
  `], { encoding: "utf8" });
  assert.notEqual(other.status, 0);
});

test("the bundle id in the requirement matches the app", () => {
  const info = readFileSync(plist, "utf8");
  assert.match(info, /<key>CFBundleIdentifier<\/key>\s*<string>com\.grok\.read-aloud<\/string>/);
  const requirement = call("designated_requirement", "AA", "com.grok.read-aloud");
  assert.match(requirement, /identifier "com\.grok\.read-aloud"/);
});

test("Homebrew OpenSSL uses -legacy, and LibreSSL falls back to /usr/bin/openssl", () => {
  const legacy = call("choose_pkcs12_exporter", "/opt/homebrew/bin/openssl", " -legacy\n -inkey\n", "1");
  assert.equal(legacy, "/opt/homebrew/bin/openssl\nlegacy");
  const libressl = call("choose_pkcs12_exporter", "/usr/bin/openssl", " -inkey file\n -cert file\n", "1");
  assert.equal(libressl, "/usr/bin/openssl\nplain");
  const neither = call("choose_pkcs12_exporter", "/opt/openssl/bin/openssl", " -inkey file\n", "0");
  assert.equal(neither, "/opt/openssl/bin/openssl\nplain");
});

test("the one-time key command prompts in Terminal and names the login keychain", () => {
  const command = bash(`
    set -euo pipefail
    source '${lib}'
    HOME=/Users/example
    key_access_command "$HOME/Library/Keychains/login.keychain-db"
  `).trim();
  assert.equal(
    command,
    'read -r -s -p "Login keychain password: " PASS && echo && security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$PASS" "$HOME/Library/Keychains/login.keychain-db"; unset PASS',
  );
  assert.equal(command.includes('-k ""'), false);
});

test("the build script signs by hash and does not trust the cert or hide key errors", () => {
  const script = readFileSync(buildScript, "utf8");
  const library = readFileSync(lib, "utf8");
  assert.match(script, /source "\$ROOT\/tools\/sign-identity\.sh"/);
  assert.match(script, /find-identity -p codesigning/);
  assert.equal(script.includes("find-identity -v"), false);
  assert.equal(script.includes("add-trusted-cert"), false);
  assert.equal(library.includes("add-trusted-cert"), false);
  assert.equal(script.includes('-k ""'), false);
  assert.equal(script.includes("|| true"), false);
  assert.match(script, /set-key-partition-list -S "\$SIGN_PARTITION_LIST" -s -k "\$password"/);
  assert.match(script, /--requirements "\$requirement"/);
  const parsed = spawnSync("bash", ["-n", buildScript]);
  assert.equal(parsed.status, 0, parsed.stderr?.toString());
  const parsedLib = spawnSync("bash", ["-n", lib]);
  assert.equal(parsedLib.status, 0, parsedLib.stderr?.toString());
});
