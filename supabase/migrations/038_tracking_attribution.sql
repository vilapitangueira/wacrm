-- ============================================================
-- 038_tracking_attribution.sql — Web tracking, WhatsApp click
-- links, and lead attribution.
--
-- Closes the one genuinely-missing domain identified by the audit in
-- docs/WACRM_AUDIT.md / docs/DATABASE_AUDIT.md / docs/WACRM_REUSE_MAP.md:
-- there is currently zero tracking/attribution capability in this
-- schema. This migration is purely additive — no existing table is
-- altered destructively, only two nullable columns are added to
-- `conversations`.
--
-- Chain implemented (CLAUDE.md §15):
--   AD/UTM click → visitor → session → tracking_link click (protocol)
--   → WhatsApp message (webhook) → contact/conversation → contact_attribution
--   → conversion
--
-- Design notes
--   - Every table is account-scoped and RLS-gated with the existing
--     is_account_member() helper (017_account_sharing.sql) — same
--     pattern as webhook_endpoints (028) and api_keys (026). No new
--     auth/permission system.
--   - `visitors.first_touch` / `contact_attribution.first_touch` are
--     written once and never overwritten (CLAUDE.md §14 data
--     integrity + §22 idempotency) — application code enforces this
--     via COALESCE-on-conflict, not a DB trigger, so it stays simple
--     and inspectable.
--   - Rows here are written primarily by service-role code paths
--     (public tracking collector, the /l/:slug redirect, and the
--     WhatsApp webhook) which bypass RLS entirely. RLS policies exist
--     so the dashboard (a future UI) can read/write directly under a
--     normal authenticated session without a new access model.
--   - `whatsapp_clicks.protocol` is the human-visible identifier
--     embedded in the pre-filled WhatsApp message text and matched
--     back against inbound webhook messages. It is short, random,
--     and NOT sequential (avoids enumeration, CLAUDE.md §3/security).
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ============================================================
-- VISITORS — persistent, cross-session identity for a site visitor.
-- ============================================================
CREATE TABLE IF NOT EXISTS visitors (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  visitor_id   text NOT NULL,               -- client-generated UUID, persisted in cookie/localStorage
  first_seen   timestamptz NOT NULL DEFAULT now(),
  last_seen    timestamptz NOT NULL DEFAULT now(),
  first_touch  jsonb,                       -- {utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, fbclid, gbraid, wbraid, landing_page, referrer} — set once
  last_touch   jsonb,                       -- same shape, always overwritten with the most recent touch
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS visitors_account_visitor_id_idx
  ON visitors (account_id, visitor_id);
CREATE INDEX IF NOT EXISTS visitors_account_id_idx ON visitors (account_id);

ALTER TABLE visitors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS visitors_select ON visitors;
CREATE POLICY visitors_select ON visitors FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS visitors_insert ON visitors;
CREATE POLICY visitors_insert ON visitors FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS visitors_update ON visitors;
CREATE POLICY visitors_update ON visitors FOR UPDATE
  USING (is_account_member(account_id, 'agent'));

-- ============================================================
-- TRACKING_SESSIONS — one row per browser session, captures the
-- UTM/click-ID context observed at session start.
-- ============================================================
CREATE TABLE IF NOT EXISTS tracking_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  visitor_id    uuid REFERENCES visitors(id) ON DELETE CASCADE,
  session_id    text NOT NULL,              -- client-generated, sessionStorage-scoped
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  utm_term      text,
  utm_content   text,
  gclid         text,
  fbclid        text,
  gbraid        text,
  wbraid        text,
  landing_page  text,
  referrer      text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS tracking_sessions_account_session_id_idx
  ON tracking_sessions (account_id, session_id);
CREATE INDEX IF NOT EXISTS tracking_sessions_visitor_id_idx ON tracking_sessions (visitor_id);
CREATE INDEX IF NOT EXISTS tracking_sessions_account_id_idx ON tracking_sessions (account_id);

ALTER TABLE tracking_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tracking_sessions_select ON tracking_sessions;
CREATE POLICY tracking_sessions_select ON tracking_sessions FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS tracking_sessions_insert ON tracking_sessions;
CREATE POLICY tracking_sessions_insert ON tracking_sessions FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

-- ============================================================
-- TRACKING_PAGE_VIEWS — lightweight page-journey log. Kept minimal
-- (no separate aggregation table) per CLAUDE.md §17 — add heavier
-- analytics structures only when real usage proves the need.
-- ============================================================
CREATE TABLE IF NOT EXISTS tracking_page_views (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  visitor_id      uuid REFERENCES visitors(id) ON DELETE CASCADE,
  session_id      uuid REFERENCES tracking_sessions(id) ON DELETE CASCADE,
  url             text NOT NULL,
  title           text,
  referrer        text,
  user_agent      text,
  browser_vendor  text,
  language        text,
  timezone        text,
  screen_width    integer,
  screen_height   integer,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tracking_page_views_session_created_idx
  ON tracking_page_views (session_id, created_at);
CREATE INDEX IF NOT EXISTS tracking_page_views_account_id_idx ON tracking_page_views (account_id);

ALTER TABLE tracking_page_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tracking_page_views_select ON tracking_page_views;
CREATE POLICY tracking_page_views_select ON tracking_page_views FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS tracking_page_views_insert ON tracking_page_views;
CREATE POLICY tracking_page_views_insert ON tracking_page_views FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

-- ============================================================
-- TRACKING_LINKS — a reusable "/l/:slug" click-to-WhatsApp CTA,
-- created once per campaign/placement (not per visitor/click).
-- ============================================================
CREATE TABLE IF NOT EXISTS tracking_links (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id         uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slug               text NOT NULL,          -- random, non-enumerable, used in the public URL
  destination_phone  text NOT NULL,          -- E.164, no '+' (matches WhatsApp API convention used elsewhere in this repo)
  message_template   text,                   -- '{protocol}' placeholder; NULL falls back to the app-level default template
  label              text,                   -- human-readable campaign/placement name
  active             boolean NOT NULL DEFAULT true,
  created_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS tracking_links_slug_idx ON tracking_links (slug);
CREATE INDEX IF NOT EXISTS tracking_links_account_id_idx ON tracking_links (account_id);

ALTER TABLE tracking_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tracking_links_select ON tracking_links;
CREATE POLICY tracking_links_select ON tracking_links FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS tracking_links_insert ON tracking_links;
CREATE POLICY tracking_links_insert ON tracking_links FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS tracking_links_update ON tracking_links;
CREATE POLICY tracking_links_update ON tracking_links FOR UPDATE
  USING (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS tracking_links_delete ON tracking_links;
CREATE POLICY tracking_links_delete ON tracking_links FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- ============================================================
-- WHATSAPP_CLICKS — one row per actual click on a tracking link.
-- `protocol` is the value embedded (visibly and/or invisibly) in the
-- pre-filled WhatsApp message and matched against inbound webhook
-- text to resolve attribution.
-- ============================================================
CREATE TABLE IF NOT EXISTS whatsapp_clicks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tracking_link_id  uuid NOT NULL REFERENCES tracking_links(id) ON DELETE CASCADE,
  protocol          text NOT NULL,           -- short random digit string, unique, non-sequential
  visitor_id        uuid REFERENCES visitors(id) ON DELETE SET NULL,
  session_id        uuid REFERENCES tracking_sessions(id) ON DELETE SET NULL,
  page_url          text,
  user_agent        text,
  ip_hash           text,                    -- salted hash only — never store raw IP (LGPD data minimization)
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_clicks_protocol_idx ON whatsapp_clicks (protocol);
CREATE INDEX IF NOT EXISTS whatsapp_clicks_account_id_idx ON whatsapp_clicks (account_id);
CREATE INDEX IF NOT EXISTS whatsapp_clicks_tracking_link_id_idx ON whatsapp_clicks (tracking_link_id);

ALTER TABLE whatsapp_clicks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_clicks_select ON whatsapp_clicks;
CREATE POLICY whatsapp_clicks_select ON whatsapp_clicks FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS whatsapp_clicks_insert ON whatsapp_clicks;
CREATE POLICY whatsapp_clicks_insert ON whatsapp_clicks FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

-- ============================================================
-- CONTACT_ATTRIBUTION — the durable link between a contact/lead and
-- the marketing chain that produced it. Written ONCE at first-contact
-- time (CLAUDE.md §14: corrections are new rows, never UPDATEs of an
-- existing attribution row) so historical reporting never drifts.
-- ============================================================
CREATE TABLE IF NOT EXISTS contact_attribution (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id         uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id         uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  whatsapp_click_id  uuid REFERENCES whatsapp_clicks(id) ON DELETE SET NULL,
  visitor_id         uuid REFERENCES visitors(id) ON DELETE SET NULL,
  session_id         uuid REFERENCES tracking_sessions(id) ON DELETE SET NULL,
  ctwa_clid          text,                   -- Meta Click-to-WhatsApp ad click id, when the lead arrived via a native CTWA ad (no tracking_link involved)
  source             jsonb,                  -- free-form provenance snapshot (e.g. {"kind":"tracking_link","protocol":"..."} or {"kind":"ctwa"} or {"kind":"unknown"})
  first_touch        jsonb,
  last_touch         jsonb,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- One attribution record per contact — enforces the "written once" rule at the DB level.
CREATE UNIQUE INDEX IF NOT EXISTS contact_attribution_contact_id_idx ON contact_attribution (contact_id);
CREATE INDEX IF NOT EXISTS contact_attribution_account_id_idx ON contact_attribution (account_id);

ALTER TABLE contact_attribution ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contact_attribution_select ON contact_attribution;
CREATE POLICY contact_attribution_select ON contact_attribution FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS contact_attribution_insert ON contact_attribution;
CREATE POLICY contact_attribution_insert ON contact_attribution FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

-- ============================================================
-- CONVERSIONS — a business outcome (lead qualified, deal won, sale)
-- tied back to a contact, ready to feed Google/Meta offline-conversion
-- sync once credentials are configured (src/lib/marketing/providers/).
-- ============================================================
CREATE TABLE IF NOT EXISTS conversions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id         uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id         uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  deal_id            uuid REFERENCES deals(id) ON DELETE SET NULL,
  conversion_type    text NOT NULL,          -- e.g. 'lead_qualified', 'deal_won', free text, validated in app layer
  conversion_value   numeric,
  currency           text,
  gclid              text,
  fbclid             text,
  whatsapp_click_id  uuid REFERENCES whatsapp_clicks(id) ON DELETE SET NULL,
  google_sync_status text NOT NULL DEFAULT 'not_configured' CHECK (google_sync_status IN ('not_configured', 'pending', 'sent', 'error')),
  meta_sync_status   text NOT NULL DEFAULT 'not_configured' CHECK (meta_sync_status IN ('not_configured', 'pending', 'sent', 'error')),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS conversions_account_id_idx ON conversions (account_id);
CREATE INDEX IF NOT EXISTS conversions_contact_id_idx ON conversions (contact_id);

ALTER TABLE conversions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conversions_select ON conversions;
CREATE POLICY conversions_select ON conversions FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS conversions_insert ON conversions;
CREATE POLICY conversions_insert ON conversions FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS conversions_update ON conversions;
CREATE POLICY conversions_update ON conversions FOR UPDATE
  USING (is_account_member(account_id, 'agent'));

-- ============================================================
-- CONVERSATIONS — capture Meta's native Click-to-WhatsApp `referral`
-- payload (delivered on the first inbound message of a CTWA-ad
-- conversation) alongside our own tracking_link-based attribution.
-- Nullable, additive, never populated retroactively.
-- ============================================================
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS ctwa_clid  text,
  ADD COLUMN IF NOT EXISTS ad_referral jsonb;
