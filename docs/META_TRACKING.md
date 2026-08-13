# Meta Ads — Conversions API Sync (stub)

## Status

**Not wired to a live API call.** `src/lib/marketing/providers/meta-ads.ts` implements the full `ConversionProvider` interface and is called automatically by `recordConversion()` whenever a conversion is recorded, but it only ever returns `{status:'not_configured'}` today — no credentials exist in this repo/deployment.

`conversions.meta_sync_status` reflects this the same way `google_sync_status` does.

## What's captured, ready to send

- `fbclid` — captured by `public/tracker.js` from the landing URL, preserved through `tracking_sessions` → `contact_attribution` → `conversions.fbclid`.
- `ctwa_clid` — Meta's own Click-to-WhatsApp ad click id, captured directly from the webhook's `referral` payload onto `conversations.ctwa_clid` and `contact_attribution.ctwa_clid` when the lead arrived via a native CTWA ad (independent of your own tracking links).
- **The rest of the CTWA referral** (`source_url`, `source_id`, `source_type`, `media_type`, `headline`, `body`) — Meta sends this on the first inbound message of a CTWA conversation. It's captured verbatim onto `conversations.ad_referral` (as before) **and**, since migration `040_ad_attribution_enrichment.sql`, also onto `contact_attribution.ctwa_referral` (raw JSONB) with `source_id` additionally promoted to its own indexed `contact_attribution.ctwa_source_id` column for dashboard filtering. See `docs/ATTRIBUTION.md` for a query example.
  - There is **no separate ad-creative fetch** (no actual image/video file is downloaded) — only whatever Meta includes in the referral payload itself (`source_url` is the ad's link, not a media asset URL). Getting the real creative would require a separate Meta Marketing API / Ads Library integration with `ads_read` permission on the ad account, which is out of scope today.
  - **No UTM parameters exist for a CTWA lead** — the click goes straight to WhatsApp and never touches a webpage, so `contact_attribution.gclid`/`utm_campaign` are always null for `{"kind":"ctwa"}` rows. This is a Meta platform constraint, not a gap in this codebase.
- The contact's phone number, hashed (SHA-256) before it would ever be sent — `meta-ads.ts`'s `hashPhone()` — never transmitted in the clear.

## Required configuration (when you're ready to wire this up)

```
META_CAPI_PIXEL_ID=
META_CAPI_ACCESS_TOKEN=
```

Then implement the actual `POST graph.facebook.com/{pixel_id}/events` call in `meta-ads.ts` (the `// TODO` marks the exact spot, and the `eventPayload` shape is already built correctly per Meta's [Conversions API](https://developers.facebook.com/docs/marketing-api/conversions-api) docs — `event_name`, `event_time`, `action_source`, `user_data.ph`/`user_data.fbc`, `custom_data.value`/`currency`).

## LGPD note

Only a hashed phone is ever prepared for transmission, and only when `fbclid`/CTWA data justifies a real advertising-attribution use — see `docs/PRIVACY_AND_LGPD.md`.
