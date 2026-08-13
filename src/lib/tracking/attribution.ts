import type { SupabaseClient } from "@supabase/supabase-js";
import { decodeInvisible } from "@/lib/tracking/invisible-encoding";
import { isUniqueViolation } from "@/lib/contacts/dedupe";

/**
 * Recovers the protocol from an inbound WhatsApp message body.
 *
 * Priority order (per spec): visible protocol text first, invisible
 * zero-width payload second. Callers should only fall back to
 * `decodeInvisible` when this returns null.
 *
 * Users often edit the pre-filled message before sending (adding a
 * question, deleting a sentence) but rarely retype the digits inside
 * the parenthetical, so both a labeled match ("Protocolo nº: X") and
 * a bare 9-digit fallback are attempted.
 */
export function extractProtocol(messageText: string | null | undefined): string | null {
  if (!messageText) return null;

  const labeled = messageText.match(/protocolo\s*n[ºo°]?\s*:?\s*(\d{6,12})/i);
  if (labeled) return labeled[1];

  const bare = messageText.match(/\b\d{9}\b/);
  return bare ? bare[0] : null;
}

export interface ClickAttributionChain {
  whatsappClickId: string;
  trackingLinkId: string;
  accountId: string;
  visitorId: string | null;
  sessionId: string | null;
  firstTouch: unknown;
  lastTouch: unknown;
}

/**
 * Resolves the full click → link → visitor → session chain for a
 * protocol string, trying the visible protocol first and the
 * invisible-encoded payload (if any) second.
 */
export async function resolveClickAttribution(
  db: SupabaseClient,
  accountId: string,
  messageText: string | null | undefined,
): Promise<ClickAttributionChain | null> {
  const candidates = [extractProtocol(messageText), decodeInvisible(messageText ?? "")].filter(
    (v): v is string => Boolean(v),
  );
  if (candidates.length === 0) return null;

  for (const protocol of candidates) {
    const { data: click } = await db
      .from("whatsapp_clicks")
      .select("id, tracking_link_id, account_id, visitor_id, session_id")
      .eq("protocol", protocol)
      .eq("account_id", accountId)
      .maybeSingle();

    if (!click) continue;

    let firstTouch: unknown = null;
    let lastTouch: unknown = null;
    if (click.visitor_id) {
      const { data: visitor } = await db
        .from("visitors")
        .select("first_touch, last_touch")
        .eq("id", click.visitor_id)
        .maybeSingle();
      firstTouch = visitor?.first_touch ?? null;
      lastTouch = visitor?.last_touch ?? null;
    }

    return {
      whatsappClickId: click.id,
      trackingLinkId: click.tracking_link_id,
      accountId: click.account_id,
      visitorId: click.visitor_id,
      sessionId: click.session_id,
      firstTouch,
      lastTouch,
    };
  }

  return null;
}

export interface RecordContactAttributionInput {
  accountId: string;
  contactId: string;
  chain?: ClickAttributionChain | null;
  ctwaClid?: string | null;
  /**
   * Raw Meta CTWA referral payload (source_url, source_id, source_type,
   * media_type, headline, body) — Meta-only, present when the first
   * inbound message carried a `referral` object. Never fabricated when
   * absent (CLAUDE.md §14).
   */
  ctwaReferral?: Record<string, unknown> | null;
}

/** Shape of `visitors.first_touch`/`last_touch` — see migration 038. */
interface TouchSnapshot {
  gclid?: string | null;
  utm_campaign?: string | null;
}

/**
 * Writes the contact_attribution row exactly once (the unique index
 * on contact_id is the DB-level backstop). A unique-violation on
 * retry is treated as success — some other concurrent path already
 * recorded it, and per CLAUDE.md §14 we never overwrite.
 */
export async function recordContactAttribution(
  db: SupabaseClient,
  input: RecordContactAttributionInput,
): Promise<void> {
  const { data: existing } = await db
    .from("contact_attribution")
    .select("id")
    .eq("contact_id", input.contactId)
    .maybeSingle();
  if (existing) return;

  const ctwaSourceId =
    typeof input.ctwaReferral?.source_id === "string" ? input.ctwaReferral.source_id : null;

  const source = input.chain
    ? { kind: "tracking_link", whatsapp_click_id: input.chain.whatsappClickId }
    : input.ctwaClid
      ? { kind: "ctwa", source_id: ctwaSourceId }
      : { kind: "unknown" };

  // gclid/utm_campaign are promoted from the touch JSONB onto flat,
  // indexed columns for dashboard filtering — not a new capture path,
  // the values already live in first_touch/last_touch (migration 038,
  // via public/tracker.js). last_touch wins when both are present,
  // matching the precedence already used by recordConversion()
  // (src/lib/marketing/conversions.ts).
  const touch = (input.chain?.lastTouch ?? input.chain?.firstTouch ?? null) as TouchSnapshot | null;

  const { error } = await db.from("contact_attribution").insert({
    account_id: input.accountId,
    contact_id: input.contactId,
    whatsapp_click_id: input.chain?.whatsappClickId ?? null,
    visitor_id: input.chain?.visitorId ?? null,
    session_id: input.chain?.sessionId ?? null,
    ctwa_clid: input.ctwaClid ?? null,
    ctwa_referral: input.ctwaReferral ?? null,
    ctwa_source_id: ctwaSourceId,
    gclid: touch?.gclid ?? null,
    utm_campaign: touch?.utm_campaign ?? null,
    source,
    first_touch: input.chain?.firstTouch ?? null,
    last_touch: input.chain?.lastTouch ?? null,
  });

  if (error && !isUniqueViolation(error)) throw error;
}
