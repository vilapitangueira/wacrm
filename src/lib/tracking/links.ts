import type { SupabaseClient } from "@supabase/supabase-js";
import { isUniqueViolation } from "@/lib/contacts/dedupe";
import { generateProtocol, generateSlug } from "@/lib/tracking/ids";

export interface TrackingLinkRow {
  id: string;
  account_id: string;
  slug: string;
  destination_phone: string;
  message_template: string | null;
  label: string | null;
  active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface CreateTrackingLinkInput {
  accountId: string;
  destinationPhone: string;
  messageTemplate?: string | null;
  label?: string | null;
  createdBy?: string | null;
}

const MAX_SLUG_ATTEMPTS = 5;
const MAX_PROTOCOL_ATTEMPTS = 5;

/**
 * Creates a tracking_links row with a fresh random slug, retrying on
 * the (extremely unlikely) unique-constraint collision — same
 * collision-then-retry pattern as findOrCreateContact/Conversation in
 * src/lib/whatsapp/resolve-conversation.ts.
 */
export async function createTrackingLink(
  db: SupabaseClient,
  input: CreateTrackingLinkInput,
): Promise<TrackingLinkRow> {
  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
    const { data, error } = await db
      .from("tracking_links")
      .insert({
        account_id: input.accountId,
        slug: generateSlug(),
        destination_phone: input.destinationPhone,
        message_template: input.messageTemplate ?? null,
        label: input.label ?? null,
        created_by: input.createdBy ?? null,
      })
      .select("*")
      .single();

    if (!error) return data as TrackingLinkRow;
    if (!isUniqueViolation(error)) throw error;
  }
  throw new Error("Failed to generate a unique tracking link slug");
}

export async function getTrackingLinkBySlug(
  db: SupabaseClient,
  slug: string,
): Promise<TrackingLinkRow | null> {
  const { data, error } = await db
    .from("tracking_links")
    .select("*")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();

  if (error || !data) return null;
  return data as TrackingLinkRow;
}

export interface RecordClickInput {
  accountId: string;
  trackingLinkId: string;
  visitorId?: string | null;
  sessionId?: string | null;
  pageUrl?: string | null;
  userAgent?: string | null;
  ipHash?: string | null;
}

export interface WhatsAppClickRow {
  id: string;
  protocol: string;
}

/**
 * Records a click and mints a unique `protocol`, retrying on
 * collision. This never throws for "just couldn't record it" reasons
 * that a caller can't recover from cheaply — callers (the /l/:slug
 * redirect) must still redirect even if this fails, per CLAUDE.md §13
 * extended to our own tracking pipeline.
 */
export async function recordClick(
  db: SupabaseClient,
  input: RecordClickInput,
): Promise<WhatsAppClickRow | null> {
  for (let attempt = 0; attempt < MAX_PROTOCOL_ATTEMPTS; attempt++) {
    const { data, error } = await db
      .from("whatsapp_clicks")
      .insert({
        account_id: input.accountId,
        tracking_link_id: input.trackingLinkId,
        protocol: generateProtocol(),
        visitor_id: input.visitorId ?? null,
        session_id: input.sessionId ?? null,
        page_url: input.pageUrl ?? null,
        user_agent: input.userAgent ?? null,
        ip_hash: input.ipHash ?? null,
      })
      .select("id, protocol")
      .single();

    if (!error) return data as WhatsAppClickRow;
    if (!isUniqueViolation(error)) return null;
  }
  return null;
}
