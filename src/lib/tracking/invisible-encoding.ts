/**
 * Optional secondary channel: encode a numeric protocol as invisible
 * zero-width Unicode characters appended to a WhatsApp message.
 *
 * This is deliberately a BACKUP, not the primary mechanism — the
 * visible protocol text (see src/lib/tracking/attribution.ts
 * `extractProtocol`) is what the webhook matches first. If a user's
 * WhatsApp client, a copy/paste, or a re-typed message strips these
 * invisible characters, attribution still works via the visible
 * protocol. `decodeInvisible` returning null must never be treated as
 * an error.
 *
 * Each protocol digit (0-9) is packed into 4 bits and represented as
 * two zero-width characters from a private 4-symbol alphabet (2 bits
 * per character). A start marker (Word Joiner, U+2060) precedes the
 * payload so `decodeInvisible` can locate it inside otherwise-normal
 * message text without disturbing the visible characters at all.
 */

const START_MARKER = "⁠"; // WORD JOINER — precedes the encoded payload
const BIT_CHARS = ["​", "‌", "‍", "﻿"] as const; // ZWSP, ZWNJ, ZWJ, ZWNBSP — 2 bits each

const CHAR_TO_BITS = new Map<string, number>(
  BIT_CHARS.map((ch, i) => [ch, i]),
);

/**
 * Append an invisible, zero-width encoding of `payload` (expected to
 * be a digits-only protocol string) to `text`. Every visible character
 * of `text` is preserved exactly — the encoding is purely additive at
 * the end of the string.
 */
export function encodeInvisible(text: string, payload: string): string {
  const digits = payload.replace(/\D/g, "");
  if (!digits) return text;

  let bits = "";
  for (const digit of digits) {
    bits += Number(digit).toString(2).padStart(4, "0");
  }
  // Pad to a multiple of 2 bits (BIT_CHARS encode 2 bits each).
  if (bits.length % 2 !== 0) bits += "0";

  let encoded = START_MARKER;
  for (let i = 0; i < bits.length; i += 2) {
    const value = parseInt(bits.slice(i, i + 2), 2);
    encoded += BIT_CHARS[value];
  }

  return text + encoded;
}

/**
 * Recover the digits-only payload previously embedded by
 * `encodeInvisible`, or null if `text` carries no recognizable
 * invisible payload (e.g. the characters were stripped, or none were
 * ever present).
 */
export function decodeInvisible(text: string): string | null {
  const markerIndex = text.indexOf(START_MARKER);
  if (markerIndex === -1) return null;

  let bits = "";
  for (let i = markerIndex + START_MARKER.length; i < text.length; i++) {
    const value = CHAR_TO_BITS.get(text[i]);
    if (value === undefined) break; // first non-payload character ends the run
    bits += value.toString(2).padStart(2, "0");
  }
  if (!bits) return null;

  let digits = "";
  for (let i = 0; i + 4 <= bits.length; i += 4) {
    const nibble = parseInt(bits.slice(i, i + 4), 2);
    if (nibble > 9) break; // invalid nibble — stop, return what decoded so far
    digits += String(nibble);
  }

  return digits || null;
}
