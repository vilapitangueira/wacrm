import { randomBytes, randomUUID } from "crypto";

/**
 * Identifier generators for the tracking/attribution domain.
 *
 * `slug` (tracking_links) and `protocol` (whatsapp_clicks) are
 * deliberately random, not sequential — enumerating one link/click
 * must not reveal another's data (CLAUDE.md §3 security, §22
 * idempotency/duplicate prevention relies on unique-constraint
 * retries rather than predictable IDs).
 */

const SLUG_ALPHABET =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** Client-side visitor identity. UUID v4 — persisted in cookie/localStorage. */
export function generateVisitorId(): string {
  return randomUUID();
}

/** Per-browser-session identity. UUID v4 — persisted in sessionStorage. */
export function generateSessionId(): string {
  return randomUUID();
}

/**
 * Public `/l/:slug` path segment. 24 URL-safe characters from a
 * crypto-random source — not derived from any sequential counter, so
 * it can't be enumerated.
 */
export function generateSlug(length = 24): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
}

/**
 * The visible identifier embedded in the pre-filled WhatsApp message
 * ("Protocolo nº: 991100768"). Digits only (matches the reference
 * format), crypto-random, fixed width so `extractProtocol` can match
 * it reliably even inside free-form user-edited text.
 */
export function generateProtocol(length = 9): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += (bytes[i] % 10).toString();
  }
  // Never start with 0 — keeps the protocol visually stable/consistent length
  // when displayed and avoids surprising "leading zero" copy-paste bugs.
  if (out[0] === "0") {
    out = String((bytes[0] % 9) + 1) + out.slice(1);
  }
  return out;
}
