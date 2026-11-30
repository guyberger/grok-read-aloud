/**
 * The one place an upstream error becomes text a person can see, or that is
 * stored, or that might be logged.
 *
 * An API rejection sometimes quotes the credential it was given. That string
 * must not reach the on-page notice, the reader, the popup, the options page,
 * or anything written down. Callers hand in the secrets they hold — the API
 * key, an access token — and every shaped token is removed whether or not it
 * was one of those.
 */

const MIN_ECHO = 8;

/** `Bearer <token>`, stopped at the first character that cannot be part of one. */
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;

/** `sk-` and `xai-` tokens. Short enough to catch a real key, long enough to leave ordinary words. */
const STYLED_KEY = /\b(?:sk|xai)-[A-Za-z0-9_-]{12,}/g;

/** A signed JWT. Three base64url parts, the first beginning `eyJ`. */
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;

/** ASCII case fold that keeps indexes aligned with the original string. */
function fold(text) {
  return text.replace(/[A-Z]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 32));
}

/**
 * Remove `secret` and any long contiguous echo of it.
 *
 * A rejection often quotes a prefix or a suffix rather than the whole value.
 * Any run of {@link MIN_ECHO} or more characters that actually occurs inside
 * the secret is part of that quote, so it goes too.
 */
function stripSecret(text, secret) {
  if (secret.length < MIN_ECHO || !text) return text;
  const foldedSecret = fold(secret);
  const folded = fold(text);
  let out = "";
  let cursor = 0;
  for (let index = 0; index < folded.length; index += 1) {
    const room = Math.min(foldedSecret.length, folded.length - index);
    let matched = 0;
    for (let length = room; length >= MIN_ECHO; length -= 1) {
      if (foldedSecret.includes(folded.slice(index, index + length))) {
        matched = length;
        break;
      }
    }
    if (matched < MIN_ECHO) continue;
    out += text.slice(cursor, index);
    index += matched - 1;
    cursor = index + 1;
  }
  out += text.slice(cursor);
  return out;
}

/**
 * Collapse the gaps a removal leaves, without touching a sentence that never
 * held a secret. A trailing colon that only introduced the credential goes;
 * a period that ends a real message stays.
 */
function tidy(text) {
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.;:])/g, "$1")
    .replace(/[:\s,-]+$/g, "")
    .replace(/^[\s,:-]+/g, "")
    .trim();
}

/**
 * `secrets` are the exact values this process holds. Anything shorter than
 * {@link MIN_ECHO} is ignored so a tiny setting cannot eat ordinary words.
 */
export function redactSecrets(text, secrets = []) {
  let out = text == null ? "" : String(text);
  const seen = new Set();
  const values = [];
  for (const secret of secrets) {
    if (typeof secret !== "string") continue;
    const value = secret.trim();
    if (value.length < MIN_ECHO || seen.has(value)) continue;
    seen.add(value);
    values.push(value);
  }
  values.sort((left, right) => right.length - left.length);
  for (const secret of values) out = stripSecret(out, secret);
  out = out.replace(BEARER, "");
  out = out.replace(STYLED_KEY, "");
  out = out.replace(JWT, "");
  return tidy(out);
}

/**
 * The string to show for `error`. A message that was only a credential becomes
 * a status, which is still enough to say the request failed.
 */
export function publicError(error, secrets = []) {
  const raw = typeof error === "string" ? error : error?.message || (error == null ? "" : String(error));
  const cleaned = redactSecrets(raw, secrets);
  if (cleaned) return cleaned;
  const status = Number(error?.status);
  if (Number.isFinite(status) && status > 0) return `The request failed (${status}).`;
  return "The request failed.";
}
