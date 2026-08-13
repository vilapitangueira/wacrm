// ============================================================
// GET  /api/v1/tracking-links  — list tracking links (scope: tracking_links:read)
// POST /api/v1/tracking-links  — create a tracking link (scope: tracking_links:write)
//
// A tracking link is the "/l/:slug" click-to-WhatsApp CTA created
// once per campaign/placement (see docs/TRACKING.md). Same
// requireApiKey + envelope + keyset-pagination conventions as every
// other v1 resource (mirrors src/app/api/v1/contacts/route.ts).
// ============================================================

import { requireApiKey } from "@/lib/auth/api-context";
import { ok, okList, fail, toApiErrorResponse } from "@/lib/api/v1/respond";
import { parseListParams, keysetFilter, buildPage } from "@/lib/api/v1/pagination";
import { createTrackingLink } from "@/lib/tracking/links";

export async function GET(request: Request) {
  try {
    const ctx = await requireApiKey(request, "tracking_links:read");
    const { limit, cursor } = parseListParams(request);

    let query = ctx.supabase
      .from("tracking_links")
      .select("*")
      .eq("account_id", ctx.accountId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);

    const kf = keysetFilter(cursor);
    if (kf) query = query.or(kf);

    const { data, error } = await query;
    if (error) {
      console.error("[api/v1/tracking-links] list error:", error);
      return fail("internal", "Failed to list tracking links", 500);
    }

    const { items, nextCursor } = buildPage(
      (data ?? []) as Array<{ created_at: string; id: string }>,
      limit,
    );
    return okList(items, nextCursor);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireApiKey(request, "tracking_links:write");

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return fail("bad_request", "Request body must be a JSON object", 400);
    }

    const destinationPhone =
      typeof body.destination_phone === "string" ? body.destination_phone.trim() : "";
    if (!destinationPhone) {
      return fail("bad_request", "'destination_phone' is required", 400);
    }

    const link = await createTrackingLink(ctx.supabase, {
      accountId: ctx.accountId,
      destinationPhone,
      messageTemplate: typeof body.message_template === "string" ? body.message_template : null,
      label: typeof body.label === "string" ? body.label : null,
      createdBy: ctx.createdBy ?? null,
    });

    return ok(link, 201);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
