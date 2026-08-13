// ============================================================
// GET /l/[slug]
//
// Public, unauthenticated fast redirect: tracking_links.slug →
// WhatsApp deep link. This is the actual "click to WhatsApp" path —
// CLAUDE.md §13 applies directly here, not just to third-party
// tracking. The click record (whatsapp_clicks insert) is best-effort:
// if it fails, we still redirect. A missing/inactive slug 404s rather
// than redirecting nowhere, but every other failure mode degrades to
// "redirect anyway."
//
// Kept on the standard Node runtime rather than Edge: a single
// indexed lookup plus one insert is already well under 50ms, and
// Edge would complicate the service-role Supabase client for no
// measurable latency win — not worth a second deploy target for this
// codebase's scale (see docs/TRACKING.md for the full rationale).
// ============================================================

import { NextResponse } from "next/server";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";
import { getClientIp, hashIp } from "@/lib/tracking/request";
import { getTrackingLinkBySlug, recordClick } from "@/lib/tracking/links";
import { buildWhatsAppMessage, buildWhatsAppUrl, applyInvisibleProtocol } from "@/lib/tracking/message";
import { supabaseAdmin } from "@/lib/tracking/admin-client";

const INVISIBLE_PROTOCOL_ENABLED = process.env.TRACKING_INVISIBLE_PROTOCOL !== "false";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;

  const ip = getClientIp(request);
  const limit = checkRateLimit(`tracking-redirect:${ip}`, RATE_LIMITS.trackingRedirect);
  if (!limit.success) return rateLimitResponse(limit);

  if (!slug || typeof slug !== "string") {
    return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
  }

  const db = supabaseAdmin();
  const link = await getTrackingLinkBySlug(db, slug).catch((err) => {
    console.error("[module=tracking] redirect lookup failed:", err);
    return null;
  });

  if (!link) {
    return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const visitorParam = url.searchParams.get("vid");
  const sessionParam = url.searchParams.get("sid");

  let protocol: string | null = null;
  try {
    const visitorRow = visitorParam
      ? await db
          .from("visitors")
          .select("id")
          .eq("account_id", link.account_id)
          .eq("visitor_id", visitorParam)
          .maybeSingle()
      : null;
    const sessionRow = sessionParam
      ? await db
          .from("tracking_sessions")
          .select("id")
          .eq("account_id", link.account_id)
          .eq("session_id", sessionParam)
          .maybeSingle()
      : null;

    const click = await recordClick(db, {
      accountId: link.account_id,
      trackingLinkId: link.id,
      visitorId: visitorRow?.data?.id ?? null,
      sessionId: sessionRow?.data?.id ?? null,
      pageUrl: request.headers.get("referer") ?? null,
      userAgent: request.headers.get("user-agent") ?? null,
      ipHash: hashIp(ip),
    });
    protocol = click?.protocol ?? null;
  } catch (err) {
    console.error("[module=tracking] click record failed:", err);
  }

  // Fallback protocol lets the redirect still carry a usable message
  // even if the DB write failed outright — attribution is simply lost
  // for that one click, but the customer still reaches WhatsApp.
  const effectiveProtocol = protocol ?? "000000000";
  let message = buildWhatsAppMessage(link, effectiveProtocol);
  message = applyInvisibleProtocol(message, effectiveProtocol, INVISIBLE_PROTOCOL_ENABLED);

  const waUrl = buildWhatsAppUrl(link.destination_phone, message);
  return NextResponse.redirect(waUrl, 302);
}
