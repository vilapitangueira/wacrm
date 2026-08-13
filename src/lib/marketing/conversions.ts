import type { SupabaseClient } from "@supabase/supabase-js";
import { dispatchWebhookEvent } from "@/lib/webhooks/deliver";
import { googleAdsProvider } from "./providers/google-ads";
import { metaAdsProvider } from "./providers/meta-ads";
import type { ConversionSyncStatus } from "./providers/shared";

export interface RecordConversionInput {
  accountId: string;
  contactId: string;
  dealId?: string | null;
  conversionType: string;
  conversionValue?: number | null;
  currency?: string | null;
}

export interface ConversionRow {
  id: string;
  account_id: string;
  contact_id: string;
  deal_id: string | null;
  conversion_type: string;
  conversion_value: number | null;
  currency: string | null;
  gclid: string | null;
  fbclid: string | null;
  google_sync_status: ConversionSyncStatus;
  meta_sync_status: ConversionSyncStatus;
  created_at: string;
}

/**
 * Records a business outcome for a contact, pulling gclid/fbclid from
 * the contact's (immutable) attribution record — never fabricated,
 * `UNKNOWN / NOT AVAILABLE` in practice means both stay null
 * (CLAUDE.md §14). Attempts the Google/Meta adapters best-effort:
 * their failure never blocks the conversion row being recorded, which
 * is the durable source of truth.
 */
export async function recordConversion(
  db: SupabaseClient,
  input: RecordConversionInput,
): Promise<ConversionRow> {
  const { data: attribution } = await db
    .from("contact_attribution")
    .select("first_touch, last_touch, whatsapp_click_id")
    .eq("contact_id", input.contactId)
    .maybeSingle();

  const touch = (attribution?.last_touch ?? attribution?.first_touch ?? null) as {
    gclid?: string | null;
    fbclid?: string | null;
  } | null;

  const { data: contact } = await db
    .from("contacts")
    .select("phone")
    .eq("id", input.contactId)
    .maybeSingle();

  const { data: inserted, error } = await db
    .from("conversions")
    .insert({
      account_id: input.accountId,
      contact_id: input.contactId,
      deal_id: input.dealId ?? null,
      conversion_type: input.conversionType,
      conversion_value: input.conversionValue ?? null,
      currency: input.currency ?? null,
      gclid: touch?.gclid ?? null,
      fbclid: touch?.fbclid ?? null,
      whatsapp_click_id: attribution?.whatsapp_click_id ?? null,
    })
    .select("*")
    .single();

  if (error || !inserted) {
    throw error ?? new Error("Failed to record conversion");
  }

  const row = inserted as ConversionRow;

  await dispatchWebhookEvent(db, input.accountId, "conversion.recorded", {
    conversion_id: row.id,
    contact_id: row.contact_id,
    deal_id: row.deal_id,
    conversion_type: row.conversion_type,
  });

  // Fire-and-forget offline-conversion sync — each provider isolates
  // its own failure and never throws (CLAUDE.md §23).
  void syncToProviders(db, row, contact?.phone ?? null);

  return row;
}

async function syncToProviders(
  db: SupabaseClient,
  row: ConversionRow,
  phone: string | null,
): Promise<void> {
  const occurredAt = row.created_at;

  try {
    const result = await googleAdsProvider.sendConversion({
      contactId: row.contact_id,
      conversionType: row.conversion_type,
      conversionValue: row.conversion_value,
      currency: row.currency,
      gclid: row.gclid,
      fbclid: row.fbclid,
      phone,
      occurredAt,
    });
    await db
      .from("conversions")
      .update({ google_sync_status: result.status })
      .eq("id", row.id);
  } catch (err) {
    console.error("[module=google-ads] sync failed:", err);
    await db.from("conversions").update({ google_sync_status: "error" }).eq("id", row.id);
  }

  try {
    const result = await metaAdsProvider.sendConversion({
      contactId: row.contact_id,
      conversionType: row.conversion_type,
      conversionValue: row.conversion_value,
      currency: row.currency,
      gclid: row.gclid,
      fbclid: row.fbclid,
      phone,
      occurredAt,
    });
    await db
      .from("conversions")
      .update({ meta_sync_status: result.status })
      .eq("id", row.id);
  } catch (err) {
    console.error("[module=meta-ads] sync failed:", err);
    await db.from("conversions").update({ meta_sync_status: "error" }).eq("id", row.id);
  }
}
