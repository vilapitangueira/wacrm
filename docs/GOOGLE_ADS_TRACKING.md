# Google Ads — Offline Conversion Sync (stub)

## Status

**Not wired to a live API call.** `src/lib/marketing/providers/google-ads.ts` implements the full `ConversionProvider` interface and is called automatically by `recordConversion()` (`src/lib/marketing/conversions.ts`) whenever a conversion is recorded (`POST /api/v1/conversions`), but it only ever returns `{status:'not_configured'}` today — no credentials exist in this repo/deployment, and per `CLAUDE.md` §14/§30 nothing here fabricates a call or pretends one happened.

`conversions.google_sync_status` reflects this: `not_configured` until the adapter is finished and credentials are set.

## What's captured, ready to send

`gclid` is preserved end-to-end: `tracking_sessions.gclid` (captured by `public/tracker.js` from the landing URL) → `visitors.first_touch`/`last_touch` → `contact_attribution` → `conversions.gclid`, whenever it was actually present on a visit. Never fabricated.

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

## Scheduled sync (future)

Campaign cost/performance sync (not just offline conversions) should follow the existing cron pattern used by `src/app/api/automations/cron/route.ts` — a shared-secret-protected route triggered on a schedule, not a live per-dashboard-load query (`CLAUDE.md` §16, §17). Not built yet; build when there's a concrete need.
