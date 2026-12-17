'use strict';

// HMAC verification for inbound bridge directives.
//
// Wire contract (matches aws/lambda/shared/src/hmac.js):
//   - Headers are carried inside the WSS `directive` envelope's `headers` field:
//       msg.headers['x-aloxberry-timestamp']   Unix ms as decimal string
//       msg.headers['x-aloxberry-signature']   hex(HMAC-SHA256(key, signingString))
//   - signingString = `${timestamp}\n${JSON.stringify(directive)}`
//   - key = skillSecret raw bytes (the daemon holds this from BRIDGE_CONNECTION_CREDENTIAL;
//          the Lambda holds the same 32 bytes — stored as hex in DDB — and decodes
//          before signing)
//
// Why verify on the daemon at all? The bridge is a dumb router — it
// authenticates only the *Lambda* (via its env-var dispatch secret) but
// cannot prove a directive originated from a Lambda the user actually
// authorized. A compromised bridge could otherwise replay/forge directives
// to anyone's plugin. End-to-end HMAC keeps the trust boundary at the user's
// own credential pair.

const crypto = require('node:crypto');

const HEADER_TIMESTAMP = 'x-aloxberry-timestamp';
const HEADER_SIGNATURE = 'x-aloxberry-signature';
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

// Remembers directives that already verified, so a captured one cannot be
// run a second time inside the clock-skew window.
//
// Keyed on the MAC the daemon COMPUTED, never on the signature string it
// received: hex is malleable as text ("AB" and "ab" decode to the same bytes,
// and Node ignores trailing non-hex characters), so a replay could dodge a
// cache keyed on the raw header just by changing its spelling.
//
// Only directives with a valid MAC get in, so an attacker without the
// skillSecret cannot grow the map. It is in-memory: a daemon restart forgets
// it, which leaves a replay window of at most MAX_CLOCK_SKEW_MS.
class ReplayGuard {
  constructor() {
    this.seen = new Map(); // computed MAC (hex) → ms after which it has expired
  }

  // Returns true the first time a MAC is seen, false on every repeat.
  accept(macHex, timestamp, now = Date.now()) {
    for (const [mac, expiresAt] of this.seen) {
      if (expiresAt < now) this.seen.delete(mac);
    }
    if (this.seen.has(macHex)) return false;
    // Past this point the timestamp check rejects the directive by itself.
    this.seen.set(macHex, timestamp + MAX_CLOCK_SKEW_MS);
    return true;
  }
}

class VerifyError extends Error {
  constructor(reason, message) {
    super(message || reason);
    this.name = 'VerifyError';
    this.reason = reason; // short machine-readable code, safe for logging
  }
}

function buildSigningString(timestamp, body) {
  return `${timestamp}\n${body || ''}`;
}

// Verify a directive envelope.
//
// Inputs:
//   directive      — the parsed Alexa directive object (same JSON the Lambda signed)
//   headers        — case-insensitive map of header key → value
//   skillSecret    — Buffer of 32 raw bytes
//   now (optional) — ms since epoch, defaults to Date.now() (used by tests)
//   replayGuard (optional) — ReplayGuard; when given, each directive verifies once
//
// Returns: { ok: true } on success.
// Throws VerifyError otherwise — reason is one of:
//   'missing_header' | 'bad_timestamp' | 'expired' | 'bad_signature_hex' |
//   'signature_mismatch' | 'no_secret' | 'replayed'
function verifyDirective({ directive, headers, skillSecret, now = Date.now(), replayGuard = null }) {
  if (!skillSecret || skillSecret.length === 0) {
    throw new VerifyError('no_secret', 'daemon has no skillSecret loaded');
  }
  const h = lowerCaseHeaders(headers);
  const timestamp = h[HEADER_TIMESTAMP];
  const signature = h[HEADER_SIGNATURE];
  if (!timestamp || !signature) {
    throw new VerifyError('missing_header', `expected ${HEADER_TIMESTAMP} and ${HEADER_SIGNATURE}`);
  }
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) {
    throw new VerifyError('bad_timestamp', `not a number: ${timestamp}`);
  }
  if (Math.abs(now - ts) > MAX_CLOCK_SKEW_MS) {
    throw new VerifyError('expired',
      `timestamp drift ${Math.abs(now - ts)}ms exceeds ${MAX_CLOCK_SKEW_MS}ms`);
  }

  // Re-stringify the directive deterministically. JSON.stringify is stable
  // for object key order *as inserted* — the bridge passes the directive
  // through verbatim from the Lambda's JSON.parse, so key order is preserved.
  const body = JSON.stringify(directive);
  const expected = crypto.createHmac('sha256', skillSecret)
    .update(buildSigningString(ts, body), 'utf8')
    .digest();

  let provided;
  try {
    provided = Buffer.from(signature, 'hex');
  } catch {
    throw new VerifyError('bad_signature_hex', 'signature is not valid hex');
  }
  if (provided.length !== expected.length) {
    throw new VerifyError('signature_mismatch', 'signature length differs');
  }
  if (!crypto.timingSafeEqual(provided, expected)) {
    throw new VerifyError('signature_mismatch', 'signature does not match');
  }
  if (replayGuard && !replayGuard.accept(expected.toString('hex'), ts, now)) {
    throw new VerifyError('replayed', 'directive was already processed');
  }
  return { ok: true };
}

function lowerCaseHeaders(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object') return out;
  for (const k of Object.keys(headers)) out[k.toLowerCase()] = headers[k];
  return out;
}

module.exports = {
  verifyDirective,
  VerifyError,
  ReplayGuard,
  HEADER_TIMESTAMP,
  HEADER_SIGNATURE,
  MAX_CLOCK_SKEW_MS,
};
