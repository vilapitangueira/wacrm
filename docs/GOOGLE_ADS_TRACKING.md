# Google Ads — Offline Conversion Sync (stub)

## Status

**Not wired to a live API call.** `src/lib/marketing/providers/google-ads.ts` implements the full `ConversionProvider` interface and is called automatically by `recordConversion()` (`src/lib/marketing/conversions.ts`) whenever a conversion is recorded (`POST /api/v1/conversions`), but it only ever returns `{status:'not_configured'}` today — no credentials exist in this repo/deployment, and per `CLAUDE.md` §14/§30 nothing here fabricates a call or pretends one happened.

`conversions.google_sync_status` reflects this: `not_configured` until the adapter is finished and credentials are set.

## What's captured, ready to send

`gclid` is preserved end-to-end: `tracking_sessions.gclid` (captured by `public/tracker.js` from the landing URL) → `visitors.first_touch`/`last_touch` → `contact_attribution` → `conversions.gclid`, whenever it was actually present on a visit. Never fabricated. Since migration `040_ad_attribution_enrichment.sql`, `gclid` and `utm_campaign` are also promoted onto flat, indexed columns directly on `contact_attribution` (still sourced from the same `first_touch`/`last_touch` JSONB — this is a read-path convenience, not a new capture mechanism).

## Search term (click_view sync) — built, inert until configured

**Not wired to live credentials, same as the conversion-upload adapter below** — but the code path is fully built (`src/lib/marketing/providers/google-ads-click-sync.ts` + `GET /api/marketing/google-ads/sync-search-terms`), ready to activate the moment credentials are set.

**Important caveat**: Google never exposes the literal search query a user typed anywhere keyed by `gclid` (it's treated as competitor-sensitive data). The closest available signal is the Google Ads API's [`click_view`](https://developers.google.com/google-ads/api/fields/latest/click_view) resource, which returns `click_view.keyword_info.text` — the **keyword that matched the click** (what you bid on), not necessarily word-for-word what the user searched. `contact_attribution.google_search_term` stores this value, named for continuity with how the feature is commonly described, but every place that surfaces it (this doc, the migration's column comment, `docs/ATTRIBUTION.md`) says explicitly that it's a matched keyword, not a verbatim query.

Mechanics:
- `click_view` only covers the **last 90 days**, and every query **must** filter to exactly one day (`segments.date = '<date>'`) — a hard API constraint, not a design choice.
- `GET /api/marketing/google-ads/sync-search-terms` (protected by `x-cron-secret` matching `AUTOMATION_CRON_SECRET` — the same secret already used by the automations/flows cron routes, so there's still only one cron secret to manage) is meant to run on a schedule (e.g. hourly). Each run:
  1. Selects up to 200 `contact_attribution` rows with a `gclid` and no `google_search_term_synced_at` yet, from the last 90 days.
  2. Groups them by day (their `created_at` date) and runs one `click_view` query per day represented.
  3. Writes `google_search_term` (the matched keyword, or `null` if `click_view` had no row for that `gclid` — e.g. a non-search click) and stamps `google_search_term_synced_at` either way, so unmatched rows aren't retried forever.
- Until `GOOGLE_ADS_CLIENT_ID/CLIENT_SECRET/REFRESH_TOKEN/CUSTOMER_ID/DEVELOPER_TOKEN` (below) are all set, the route returns `{configured: false, processed: 0, matched: 0}` and does nothing — it's safe to point a cron at it today and it'll just no-op until you're ready.

## Required configuration (when you're ready to wire this up)

Set these in `.env.local` / your deploy environment:

```
GOOGLE_ADS_CLIENT_ID=
GOOGLE_ADS_CLIENT_SECRET=
GOOGLE_ADS_REFRESH_TOKEN=
GOOGLE_ADS_CUSTOMER_ID=
GOOGLE_ADS_CONVERSION_ACTION_ID=
GOOGLE_ADS_DEVELOPER_TOKEN=
```

Then implement the actual `UploadClickConversions` call in `google-ads.ts` (the `// TODO` marks the exact spot) per Google's [offline conversion import via GCLID](https://developers.google.com/google-ads/api/docs/conversions/upload-clicks) docs. `isConfigured()` already gates on all six vars being present, so partial configuration safely stays `not_configured` rather than half-attempting a call.

## Setting up Google Ads API credentials

Needed for both the conversion-upload adapter above and the search-term sync. Checklist:

1. Apply for a **developer token** in your Google Ads manager account (Tools & Settings → API Center) — Google reviews this, it isn't instant.
2. Create an **OAuth 2.0 client** (Client ID + Client Secret) in Google Cloud Console for the Google Ads API.
3. Generate a **refresh token** for that OAuth client against the Google Ads account you want to read/write (Google's [OAuth quickstart](https://developers.google.com/google-ads/api/docs/oauth/cloud-project) walks through this once).
4. Note the target account's **Customer ID** (the `XXX-XXX-XXXX` number, digits only for the env var).
5. Set `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_REFRESH_TOKEN`, `GOOGLE_ADS_CUSTOMER_ID`, `GOOGLE_ADS_DEVELOPER_TOKEN` (and `GOOGLE_ADS_CONVERSION_ACTION_ID` if also wiring conversion upload) in your deploy environment.
6. Point a scheduler (cron, GitHub Actions, Vercel Cron, an external pinger — whatever you already use) at `GET /api/marketing/google-ads/sync-search-terms` with header `x-cron-secret: <AUTOMATION_CRON_SECRET>`. No separate secret needed if the automations/flows cron is already configured.

## Scheduled sync (future)

Campaign cost/performance sync (not just offline conversions and search terms) should follow the same cron pattern — a shared-secret-protected route triggered on a schedule, not a live per-dashboard-load query (`CLAUDE.md` §16, §17). Not built yet; build when there's a concrete need.
