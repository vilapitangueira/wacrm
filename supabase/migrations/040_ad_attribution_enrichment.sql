-- ============================================================
-- 040_ad_attribution_enrichment.sql — richer CTWA + Google Ads
-- fields on contact_attribution.
--
-- Extends migration 038's contact_attribution table (does not
-- replace it). Two gaps closed here:
--
--   1. CTWA (Click-to-WhatsApp ads): Meta's inbound webhook
--      `referral` payload (source_url, source_id, source_type,
--      media_type, headline, body, ctwa_clid) was already being
--      captured onto `conversations.ad_referral`/`ctwa_clid`
--      (migration 038), but only the bare `ctwa_clid` string ever
--      reached `contact_attribution` — the richer ad fields were
--      not queryable/joinable at the lead-attribution level. This
--      adds `ctwa_referral` (raw payload, verbatim — CLAUDE.md §14
--      forbids reshaping/losing raw provider data) and
--      `ctwa_source_id` (extracted, indexed — PROJECT_REQUIREMENTS.md
--      §38 wants source_id filterable in dashboards).
--
--   2. Google Ads: `gclid` and UTMs were already captured into
--      `visitors.first_touch`/`last_touch` (migration 038, via
--      public/tracker.js) and already reach `contact_attribution`
--      inside those same JSONB columns — but unpacking JSONB on
--      every dashboard filter is wasteful. `gclid`/`utm_campaign`
--      are promoted to flat, indexed columns here. This is a
--      read-path convenience, not a new capture mechanism.
--
--      `google_search_term`/`google_search_term_synced_at` are new
--      columns for the (separate, credential-gated) Google Ads
--      click_view sync — see src/lib/marketing/providers/
--      google-ads-click-sync.ts. IMPORTANT: the value Google's API
--      returns here is the *matched keyword* for the click, not
--      necessarily the literal search query the user typed — Google
--      does not expose the verbatim query via any API keyed by
--      gclid. Naming this "search_term" (not "keyword") for
--      user-facing continuity with how the feature was requested,
--      but this caveat is documented here and in
--      docs/GOOGLE_ADS_TRACKING.md so it's never silently overstated.
--
-- No UTM columns are added for the CTWA path — a Click-to-WhatsApp
-- ad click goes straight to WhatsApp and never touches a webpage, so
-- there is no UTM to capture there. Fabricating one would violate
-- CLAUDE.md §14.
--
-- Purely additive — every new column is nullable, no existing row is
-- touched. Idempotent — safe to run multiple times.
-- ============================================================

ALTER TABLE contact_attribution
  ADD COLUMN IF NOT EXISTS ctwa_referral jsonb,
  ADD COLUMN IF NOT EXISTS ctwa_source_id text,
  ADD COLUMN IF NOT EXISTS gclid text,
  ADD COLUMN IF NOT EXISTS utm_campaign text,
  ADD COLUMN IF NOT EXISTS google_search_term text,
  ADD COLUMN IF NOT EXISTS google_search_term_synced_at timestamptz;

COMMENT ON COLUMN contact_attribution.ctwa_referral IS
  'Raw Meta CTWA referral payload (source_url, source_id, source_type, media_type, headline, body), verbatim from the inbound webhook. Mirrors conversations.ad_referral.';
COMMENT ON COLUMN contact_attribution.ctwa_source_id IS
  'Extracted from ctwa_referral.source_id for indexed dashboard filtering (PROJECT_REQUIREMENTS.md §38).';
COMMENT ON COLUMN contact_attribution.gclid IS
  'Promoted from first_touch/last_touch JSONB for indexed dashboard filtering. Not a new capture path — gclid is already captured by public/tracker.js.';
COMMENT ON COLUMN contact_attribution.utm_campaign IS
  'Promoted from first_touch/last_touch JSONB for indexed dashboard filtering. Not a new capture path.';
COMMENT ON COLUMN contact_attribution.google_search_term IS
  'Populated by the Google Ads click_view sync (src/lib/marketing/providers/google-ads-click-sync.ts), inert until Google Ads API credentials are configured. This is Google''s MATCHED KEYWORD for the click, not necessarily the literal search query the user typed — see docs/GOOGLE_ADS_TRACKING.md.';
COMMENT ON COLUMN contact_attribution.google_search_term_synced_at IS
  'When the click_view sync last attempted to resolve this row (set even on a miss, so unmatched rows are not retried forever).';

CREATE INDEX IF NOT EXISTS contact_attribution_ctwa_source_id_idx
  ON contact_attribution (account_id, ctwa_source_id)
  WHERE ctwa_source_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS contact_attribution_gclid_idx
  ON contact_attribution (account_id, gclid)
  WHERE gclid IS NOT NULL;

-- Backing index for the sync cron's "select unsynced rows with a
-- gclid" query (task #14) — partial index keeps it small since most
-- rows won't have a gclid at all.
CREATE INDEX IF NOT EXISTS contact_attribution_gclid_unsynced_idx
  ON contact_attribution (created_at)
  WHERE gclid IS NOT NULL AND google_search_term_synced_at IS NULL;
