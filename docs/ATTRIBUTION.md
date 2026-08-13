# Attribution Chain

How to trace a lead, deal, or reported number back to its marketing source, and which table holds each hop of the chain from `CLAUDE.md` §15:

```
AD → CLICK → SITE → SESSION → PAGE JOURNEY → WHATSAPP → CONVERSATION
  → LEAD/CONTACT → QUALIFICATION → DEAL → CONTRACT → REVENUE
```

| Hop | Table | Key columns |
|---|---|---|
| Site visit | `visitors` | `visitor_id`, `first_touch`, `last_touch` |
| Session (UTMs/click-IDs at that visit) | `tracking_sessions` | `session_id`, `utm_*`, `gclid`, `fbclid`, `gbraid`, `wbraid` |
| Page journey (optional detail) | `tracking_page_views` | `url`, `session_id`, `created_at` |
| WhatsApp CTA click | `whatsapp_clicks` | `protocol`, `tracking_link_id`, `visitor_id`, `session_id` |
| CTA definition (campaign/placement) | `tracking_links` | `slug`, `destination_phone`, `label` |
| Conversation (+ native CTWA ad data) | `conversations` | `ctwa_clid`, `ad_referral` |
| Lead → source link (written once) | `contact_attribution` | `contact_id`, `whatsapp_click_id`, `visitor_id`, `session_id`, `ctwa_clid`, `ctwa_referral`, `ctwa_source_id`, `gclid`, `utm_campaign`, `google_search_term`, `first_touch`, `last_touch` |
| Business outcome | `conversions` | `contact_id`, `deal_id`, `conversion_type`, `conversion_value`, `gclid`, `fbclid` |
| Pipeline / revenue | `deals` (existing table, untouched) | `conversions.deal_id` |

## Tracing a lead

```sql
select
  c.id as contact_id, c.name, c.phone,
  ca.source, ca.first_touch, ca.last_touch,
  ca.ctwa_clid, ca.ctwa_source_id, ca.ctwa_referral,
  ca.gclid, ca.utm_campaign, ca.google_search_term,
  wc.protocol, tl.label as campaign_label,
  v.visitor_id
from contacts c
join contact_attribution ca on ca.contact_id = c.id
left join whatsapp_clicks wc on wc.id = ca.whatsapp_click_id
left join tracking_links tl on tl.id = wc.tracking_link_id
left join visitors v on v.id = ca.visitor_id
where c.id = '<contact-id>';
```

### CTWA ad detail (media/URL/headline) for a lead

`ctwa_referral` holds Meta's raw referral payload verbatim — pull specific fields out with `->>`:

```sql
select
  contact_id,
  ctwa_source_id,
  ctwa_referral ->> 'source_url' as ad_source_url,
  ctwa_referral ->> 'media_type' as ad_media_type,
  ctwa_referral ->> 'headline'   as ad_headline,
  ctwa_referral ->> 'body'       as ad_body
from contact_attribution
where ctwa_clid is not null and contact_id = '<contact-id>';
```

Note: this is whatever Meta included on the referral of the CTWA ad click — there is no separate call to fetch the actual ad creative image/video file. See `docs/META_TRACKING.md`.

## Tracing a conversion / contract back to a campaign

```sql
select
  conv.conversion_type, conv.conversion_value, conv.currency, conv.created_at,
  conv.gclid, conv.fbclid,
  tl.label as campaign_label
from conversions conv
left join whatsapp_clicks wc on wc.id = conv.whatsapp_click_id
left join tracking_links tl on tl.id = wc.tracking_link_id
where conv.contact_id = '<contact-id>'
order by conv.created_at desc;
```

## Data integrity rules (CLAUDE.md §14, §22)

- `contact_attribution` is written **once** per contact, at first-contact time. Later messages never overwrite it — a correction would be a new row/table, not an UPDATE, and none exists today because none has been needed.
- `visitors.first_touch` is set once and never overwritten; `last_touch` always reflects the most recent session.
- Every click gets a unique, non-sequential `protocol` — no enumeration risk, and idempotent-by-construction (a Postgres unique index on `whatsapp_clicks.protocol`).
- Nothing here fabricates a `gclid`/`fbclid`/campaign when one wasn't actually observed — a lead with no attributable source simply has a null `contact_attribution.source` chain (`{"kind":"unknown"}`), never a guessed value.
- A Click-to-WhatsApp ad click goes straight to WhatsApp and never touches a webpage, so there is no UTM to capture for a CTWA-sourced lead — `contact_attribution.gclid`/`utm_campaign` stay null for `{"kind":"ctwa"}` rows. This is expected, not a bug.
- `google_search_term` is Google's **matched keyword** for the click (via the Google Ads API's `click_view` resource), not necessarily the literal query the user typed — Google does not expose the verbatim search query anywhere keyed by `gclid`. See `docs/GOOGLE_ADS_TRACKING.md`. It's populated asynchronously by a scheduled sync (`GET /api/marketing/google-ads/sync-search-terms`), inert until Google Ads API credentials are configured, so it can be null for a while after a lead first arrives even when a `gclid` is present.

## Dashboards

None are built yet (per `CLAUDE.md` §17 — don't pre-build analytics infrastructure before real data volume justifies it). When built, they must aggregate via scheduled jobs into a small metrics table rather than live-querying `contact_attribution` on every dashboard load, and every number must drill down to the source rows above.
