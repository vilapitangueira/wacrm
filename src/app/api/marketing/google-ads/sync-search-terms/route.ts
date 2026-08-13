import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { fetchClickTerms, isGoogleAdsClickSyncConfigured } from '@/lib/marketing/providers/google-ads-click-sync'

/**
 * Resolves `contact_attribution.gclid` rows to the Google Ads keyword
 * that matched the click (see src/lib/marketing/providers/
 * google-ads-click-sync.ts for why this is a "keyword", not the
 * literal search query). Meant to be hit on a schedule (Vercel Cron /
 * external pinger) — reuses `AUTOMATION_CRON_SECRET` so operators
 * only have one cron secret to manage, same as
 * src/app/api/automations/cron/route.ts and src/app/api/flows/cron/route.ts.
 *
 * Inert (200, `configured: false`, nothing processed) until the
 * Google Ads OAuth env vars are set — this is an expected state, not
 * a failure, so it's a 200 rather than an error status.
 *
 * `click_view` (the underlying Google Ads API resource) only covers
 * the last 90 days and requires a single-day `segments.date` filter
 * per query, so unsynced rows are grouped by day and one API call is
 * made per day represented in the batch.
 */
export async function GET(request: Request) {
  const expected = process.env.AUTOMATION_CRON_SECRET
  if (!expected) {
    return NextResponse.json({ error: 'cron not configured' }, { status: 503 })
  }
  const supplied = request.headers.get('x-cron-secret') ?? ''
  const suppliedBuf = Buffer.from(supplied)
  const expectedBuf = Buffer.from(expected)
  if (
    suppliedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(suppliedBuf, expectedBuf)
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!isGoogleAdsClickSyncConfigured()) {
    return NextResponse.json({ configured: false, processed: 0, matched: 0 })
  }

  const admin = supabaseAdmin()

  // click_view's 90-day retention makes older rows unrecoverable
  // anyway — excluding them up front keeps the batch focused on rows
  // that can actually still be resolved.
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString()

  const { data: due, error } = await admin
    .from('contact_attribution')
    .select('id, gclid, created_at')
    .not('gclid', 'is', null)
    .is('google_search_term_synced_at', null)
    .gte('created_at', ninetyDaysAgo)
    .order('created_at', { ascending: true })
    .limit(200)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!due || due.length === 0) {
    return NextResponse.json({ configured: true, processed: 0, matched: 0 })
  }

  // Group by the click's UTC date — click_view requires exactly one
  // segments.date per query.
  const byDate = new Map<string, { id: string; gclid: string }[]>()
  for (const row of due) {
    const date = (row.created_at as string).slice(0, 10) // YYYY-MM-DD
    const bucket = byDate.get(date) ?? []
    bucket.push({ id: row.id as string, gclid: row.gclid as string })
    byDate.set(date, bucket)
  }

  let processed = 0
  let matched = 0
  const syncedAt = new Date().toISOString()

  for (const [date, rows] of byDate) {
    const gclids = [...new Set(rows.map((r) => r.gclid))]
    let result
    try {
      result = await fetchClickTerms(gclids, date)
    } catch (err) {
      console.error('[module=google-ads] click_view query failed for', date, ':', err)
      continue // leave this day's rows unsynced — retried next run
    }

    for (const row of rows) {
      const match = result.matches.get(row.gclid)
      const { error: updateError } = await admin
        .from('contact_attribution')
        .update({
          google_search_term: match?.keyword ?? null,
          google_search_term_synced_at: syncedAt,
        })
        .eq('id', row.id)
      if (updateError) {
        console.error('[module=google-ads] failed to persist sync result for', row.id, ':', updateError.message)
        continue
      }
      processed++
      if (match?.keyword) matched++
    }
  }

  return NextResponse.json({ configured: true, processed, matched })
}
