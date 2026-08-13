// ============================================================
// POST /api/tracking/collect
// OPTIONS /api/tracking/collect
//
// Public, unauthenticated ingestion endpoint for public/tracker.js.
// The "site key" is the account_id itself — not a secret, embedded in
// plain HTML by design (same trust model as a GA measurement ID or a
// Stripe publishable key): it only lets a caller bucket write-only
// tracking rows under that account, it grants no read access (RLS
// still applies to everything else) and no ability to touch any other
// account's data.
//
// Cross-origin by design (the script runs on the customer's own
// site), so this route sets permissive CORS headers itself — no other
// route in this codebase needs that, since everything else is either
// same-origin dashboard traffic or Bearer-token API traffic.
//
// Must NEVER be the reason a visitor fails to reach WhatsApp
// (CLAUDE.md §13): every failure path here logs and returns 200/204
// rather than surfacing an error the tracker script would need to
// handle, and the tracker never blocks the WhatsApp click on this
// call succeeding.
// ============================================================

import { NextResponse } from "next/server";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/tracking/request";
import { mergeTouch, type TouchData } from "@/lib/tracking/touch";
import { supabaseAdmin } from "@/lib/tracking/admin-client";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

interface CollectPayload {
  account_id?: string;
  visitor_id?: string;
  session_id?: string;
  event?: "page_view" | "session_start";
  url?: string;
  title?: string;
  referrer?: string;
  user_agent?: string;
  vendor?: string;
  language?: string;
  timezone?: string;
  screen_width?: number;
  screen_height?: number;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  fbclid?: string;
  gbraid?: string;
  wbraid?: string;
  landing_page?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`tracking-collect:${ip}`, RATE_LIMITS.trackingCollect);
    if (!limit.success) {
      const res = rateLimitResponse(limit);
      for (const [k, v] of Object.entries(CORS_HEADERS)) res.headers.set(k, v);
      return res;
    }

    const body = (await request.json().catch(() => null)) as CollectPayload | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false }, { status: 400, headers: CORS_HEADERS });
    }

    const { account_id, visitor_id, session_id } = body;
    if (!isNonEmptyString(account_id) || !UUID_RE.test(account_id)) {
      return NextResponse.json({ ok: false }, { status: 400, headers: CORS_HEADERS });
    }
    if (!isNonEmptyString(visitor_id) || !isNonEmptyString(session_id)) {
      return NextResponse.json({ ok: false }, { status: 400, headers: CORS_HEADERS });
    }

    // Best-effort from here — any DB failure is logged, never surfaced.
    void ingest(account_id, visitor_id, session_id, body).catch((err) => {
      console.error("[module=tracking] collect ingest failed:", err);
    });

    return NextResponse.json({ ok: true }, { status: 202, headers: CORS_HEADERS });
  } catch (err) {
    console.error("[module=tracking] collect handler error:", err);
    // Still 200 — a tracking failure must never look like a hard error
    // to a caller that might (incorrectly) retry-loop or alert on it.
    return NextResponse.json({ ok: true }, { status: 200, headers: CORS_HEADERS });
  }
}

async function ingest(
  accountId: string,
  visitorId: string,
  sessionId: string,
  body: CollectPayload,
) {
  const db = supabaseAdmin();

  const touch: TouchData = {
    utm_source: body.utm_source ?? null,
    utm_medium: body.utm_medium ?? null,
    utm_campaign: body.utm_campaign ?? null,
    utm_term: body.utm_term ?? null,
    utm_content: body.utm_content ?? null,
    gclid: body.gclid ?? null,
    fbclid: body.fbclid ?? null,
    gbraid: body.gbraid ?? null,
    wbraid: body.wbraid ?? null,
    landing_page: body.landing_page ?? body.url ?? null,
    referrer: body.referrer ?? null,
    captured_at: new Date().toISOString(),
  };

  const { data: existingVisitor } = await db
    .from("visitors")
    .select("id, first_touch")
    .eq("account_id", accountId)
    .eq("visitor_id", visitorId)
    .maybeSingle();

  const { firstTouch, lastTouch } = mergeTouch(
    (existingVisitor?.first_touch as TouchData | null) ?? null,
    touch,
  );

  let visitorRowId: string;
  if (existingVisitor) {
    visitorRowId = existingVisitor.id;
    await db
      .from("visitors")
      .update({
        last_seen: new Date().toISOString(),
        first_touch: firstTouch,
        last_touch: lastTouch,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingVisitor.id);
  } else {
    const { data: inserted, error } = await db
      .from("visitors")
      .insert({
        account_id: accountId,
        visitor_id: visitorId,
        first_touch: firstTouch,
        last_touch: lastTouch,
      })
      .select("id")
      .single();
    if (error || !inserted) return;
    visitorRowId = inserted.id;
  }

  const { data: existingSession } = await db
    .from("tracking_sessions")
    .select("id")
    .eq("account_id", accountId)
    .eq("session_id", sessionId)
    .maybeSingle();

  let sessionRowId: string;
  if (existingSession) {
    sessionRowId = existingSession.id;
  } else {
    const { data: insertedSession, error } = await db
      .from("tracking_sessions")
      .insert({
        account_id: accountId,
        visitor_id: visitorRowId,
        session_id: sessionId,
        utm_source: body.utm_source ?? null,
        utm_medium: body.utm_medium ?? null,
        utm_campaign: body.utm_campaign ?? null,
        utm_term: body.utm_term ?? null,
        utm_content: body.utm_content ?? null,
        gclid: body.gclid ?? null,
        fbclid: body.fbclid ?? null,
        gbraid: body.gbraid ?? null,
        wbraid: body.wbraid ?? null,
        landing_page: body.landing_page ?? body.url ?? null,
        referrer: body.referrer ?? null,
      })
      .select("id")
      .single();
    if (error || !insertedSession) return;
    sessionRowId = insertedSession.id;
  }

  if (body.url) {
    await db.from("tracking_page_views").insert({
      account_id: accountId,
      visitor_id: visitorRowId,
      session_id: sessionRowId,
      url: body.url,
      title: body.title ?? null,
      referrer: body.referrer ?? null,
      user_agent: body.user_agent ?? null,
      browser_vendor: body.vendor ?? null,
      language: body.language ?? null,
      timezone: body.timezone ?? null,
      screen_width: typeof body.screen_width === "number" ? body.screen_width : null,
      screen_height: typeof body.screen_height === "number" ? body.screen_height : null,
    });
  }
}
