import assert from "node:assert/strict";
import test from "node:test";
import { publicError, redactSecrets } from "../src/common/redact.js";

const KEY = "mock-local-key";

test("the configured key is removed and the failure is still described", () => {
  const cleaned = redactSecrets(`Incorrect API key provided: ${KEY}`, [KEY]);
  assert.equal(cleaned.includes(KEY), false);
  assert.equal(cleaned, "Incorrect API key provided");
});

test("a partial echo of the configured key is removed", () => {
  const prefix = KEY.slice(0, 10);
  const suffix = KEY.slice(4);
  const cleaned = redactSecrets(`rejected (${prefix}… and again ${suffix})`, [KEY]);
  assert.equal(cleaned.includes(prefix), false);
  assert.equal(cleaned.includes(suffix), false);
  assert.match(cleaned, /rejected/);
});

test("the same key in a different case is removed", () => {
  const cleaned = redactSecrets(`Incorrect API key provided: ${KEY.toUpperCase()}`, [KEY]);
  assert.equal(cleaned.toLowerCase().includes(KEY), false);
  assert.match(cleaned, /API key/);
});

test("a bearer value is removed even when it is not the configured key", () => {
  const cleaned = redactSecrets("rejected: Bearer mock-bearer-token-value for this call", []);
  assert.equal(cleaned.includes("mock-bearer-token-value"), false);
  assert.match(cleaned, /rejected/);
});

test("an sk- token and an xai- token are removed", () => {
  const sk = "sk-abcdefghijklmnop";
  const xai = "xai-abcdefghijklmnop";
  const cleaned = redactSecrets(`Incorrect API key provided: ${sk} then ${xai}`, ["test-key"]);
  assert.equal(cleaned.includes(sk), false);
  assert.equal(cleaned.includes(xai), false);
  assert.match(cleaned, /API key/);
});

test("a signed token is removed", () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.sigvalueok";
  const cleaned = redactSecrets(`session failed: ${jwt}`, []);
  assert.equal(cleaned.includes(jwt), false);
  assert.equal(cleaned.includes("eyJ"), false);
  assert.match(cleaned, /session failed/);
});

test("a message that never held a credential is unchanged", () => {
  const message = "Rate limit reached for grok-tts: 12 requests per minute.";
  assert.equal(redactSecrets(message, [KEY]), message);
  assert.equal(redactSecrets("Incorrect API key provided.", [KEY]), "Incorrect API key provided.");
  assert.equal(redactSecrets("upstream unavailable", ["test-key"]), "upstream unavailable");
});

test("a message that is only the credential becomes a status", () => {
  const error = new Error(KEY);
  error.status = 401;
  assert.equal(publicError(error, [KEY]), "The request failed (401).");
});

test("every copy of the key is removed", () => {
  const cleaned = redactSecrets(`${KEY} and then ${KEY} again`, [KEY]);
  assert.equal(cleaned.includes(KEY), false);
});
