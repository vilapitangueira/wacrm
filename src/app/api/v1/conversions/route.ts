// ============================================================
// POST /api/v1/conversions — record a business outcome for a contact
// (scope: conversions:write).
//
// The hook n8n (or a future "mark deal won" dashboard action) calls
// once a lead is qualified or a deal closes. Pulls gclid/fbclid from
// the contact's attribution record automatically — callers only
// supply the business fact, never the tracking IDs (CLAUDE.md §14:
// never let a caller fabricate marketing data).
// ============================================================

import { requireApiKey } from "@/lib/auth/api-context";
import { ok, fail, toApiErrorResponse } from "@/lib/api/v1/respond";
import { recordConversion } from "@/lib/marketing/conversions";

export async function POST(request: Request) {
  try {
    const ctx = await requireApiKey(request, "conversions:write");

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return fail("bad_request", "Request body must be a JSON object", 400);
    }

    const contactId = typeof body.contact_id === "string" ? body.contact_id : "";
    const conversionType = typeof body.conversion_type === "string" ? body.conversion_type : "";
    if (!contactId) return fail("bad_request", "'contact_id' is required", 400);
    if (!conversionType) return fail("bad_request", "'conversion_type' is required", 400);

    const { data: contact } = await ctx.supabase
      .from("contacts")
      .select("id")
      .eq("id", contactId)
      .eq("account_id", ctx.accountId)
      .maybeSingle();
    if (!contact) return fail("not_found", "Contact not found in this account", 404);

    const conversionValue =
      typeof body.conversion_value === "number" ? body.conversion_value : null;

    const row = await recordConversion(ctx.supabase, {
      accountId: ctx.accountId,
      contactId,
      dealId: typeof body.deal_id === "string" ? body.deal_id : null,
      conversionType,
      conversionValue,
      currency: typeof body.currency === "string" ? body.currency : null,
    });

    return ok(row, 201);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
