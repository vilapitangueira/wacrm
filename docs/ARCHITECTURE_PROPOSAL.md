# Architecture Proposal — WACRM Evolution

This proposes how to build the **genuinely missing** pieces identified in `docs/WACRM_REUSE_MAP.md`, using patterns the existing codebase already proves out. It does not touch anything classified REUSE.

## 1. Tracking & Attribution (biggest gap — 0% implemented)

Follow the chain in `CLAUDE.md` §15: AD → CLICK → SITE → SESSION → PAGE JOURNEY → WHATSAPP → CONVERSATION → LEAD → DEAL → REVENUE.

**New tables (additive migrations, account-scoped, RLS via `is_account_member` — reuse the exact pattern from migration 017+):**
- `tracking_sessions` — `id, account_id, session_key (client-generated), first_touch JSONB, last_touch JSONB, landing_url, referrer, utm_source/medium/campaign/term/content, gclid, gbraid, wbraid, fbclid, ctwa_clid, user_agent, device_type, created_at, expires_at`.
- `tracking_page_views` — `id, session_id, url, referrer, occurred_at` (optional, only if page-journey detail is actually required — start without it and add if needed, per `CLAUDE.md` §17 "don't prematurely create heavy analytics infrastructure").
- `contact_attribution` — `id, contact_id, account_id, session_id (nullable — WhatsApp-only leads may arrive with just a `ctwa_clid`), source, first_touch JSONB, last_touch JSONB, created_at`. One row per contact captures the attribution chain at Lead-creation time; **never overwritten** (data integrity per `CLAUDE.md` §14) — corrections are new rows, not updates.
- `conversations.ctwa_clid` and `conversations.ad_referral JSONB` (nullable, additive columns) — Meta's Cloud API webhook already delivers a `referral` object with `ctwa_clid`/`source_id` on ad-originated conversations; today `src/app/api/whatsapp/webhook/route.ts` discards it. Capture it as-is; never synthesize a value if absent (`UNKNOWN / NOT AVAILABLE` per `CLAUDE.md` §14).

**Web tracking script**: a small first-party JS snippet (new `src/app/api/tracking/collect/route.ts` + a `public/` script) that reads UTMs/click-IDs from the landing URL, persists a `tracking_sessions` row, and hands the `session_key` to the WhatsApp CTA link (`?text=` deep link or a redirect param) so the session can be joined to the conversation once the user messages in. Must use `fetch(..., {keepalive:true})`/`sendBeacon` and must never block the WhatsApp CTA click (`CLAUDE.md` §13) — the click-to-WhatsApp link works even if tracking fails.

**Join point**: when a new `contacts`/`conversations` row is created from an inbound webhook, look up the `session_key` (passed via the WhatsApp message's initial text/referral payload) or `ctwa_clid` and write `contact_attribution` once. This is additive logic inside the existing `resolve-conversation.ts` / webhook handler, not a rewrite.

## 2. Google Ads & Meta Ads adapters

Model on the existing `src/lib/ai/providers/{shared,openai,anthropic}.ts` abstraction (already proven in this codebase):
- `src/lib/marketing/providers/google-ads.ts`, `meta-ads.ts`, `shared.ts` — each adapter owns its own auth/credentials (stored encrypted, same pattern as `ai_configs.api_key`/`whatsapp_config.access_token`), its own rate limits, and fails independently (`CLAUDE.md` §23: "Google offline ≠ WhatsApp offline").
- Scheduled sync (cron route, same pattern as `src/app/api/automations/cron` / `src/app/api/flows/cron`) pulls campaign cost/performance on a schedule — **not** live per-dashboard-load queries (`CLAUDE.md` §16, §17).
- Offline conversion feedback (Google) and Conversions API (Meta) are separate, optional, additive features gated by whether valid click IDs exist for a given deal/contract — never fabricate a GCLID/CTWA to force a match.

## 3. WhatsApp Provider Abstraction

- Introduce `src/lib/whatsapp/providers/{shared.ts, meta-cloud.ts, evolution.ts, z-api.ts}` mirroring the AI-provider pattern. `shared.ts` defines a normalized interface (`sendText`, `sendMedia`, `sendTemplate`, `sendInteractive`, `parseInboundWebhook`, `verifyWebhookSignature`).
- `meta-api.ts`'s existing logic becomes the `meta-cloud.ts` implementation — no behavior change for existing accounts.
- `whatsapp_config` gets an additive `provider TEXT NOT NULL DEFAULT 'meta_cloud'` column (migration), so existing rows keep working with zero data migration risk.
- Only build Evolution/Z-API adapters when there is a concrete request to support them — don't build speculatively (`CLAUDE.md` §5, §27).

## 4. n8n Integration

Per `CLAUDE.md` §12, reuse what exists — do not invent a parallel event/auth system:
- **CRM → n8n**: reuse `webhook_endpoints` + `src/lib/webhooks/{deliver,sign,events}.ts` exactly as-is. Add new event types to the existing `events TEXT[]` vocabulary as needed (e.g. `message.received` already covers the AI-trigger case). n8n is just another registered webhook endpoint.
- **n8n → CRM**: reuse the existing Public API (`/api/v1`) + `api_keys` auth — n8n calls the CRM the same way any external integration does. No special n8n-only route needed.
- **Reliability gap that must be fixed first**: outbound webhook delivery today is best-effort/no-retry (`docs/INTEGRATION_AUDIT.md` §3). Before treating n8n as "primary automation layer" (`CLAUDE.md` §12), add a minimal retry queue (e.g. a `webhook_delivery_attempts` table + a cron worker reusing the `automations/cron` scheduling pattern) so "n8n offline ≠ lost message" (`CLAUDE.md` §23) actually holds.
- Document the event schema and provide sample importable n8n workflow JSON in `docs/N8N_INTEGRATION.md` once the retry queue exists.

## 5. Public API / Webhook hardening (small, high-value, low-risk)

- Add `Idempotency-Key` header support to `POST /api/v1/messages` and `POST /api/v1/broadcasts` (store recent keys keyed by account+hash, short TTL) — closes a real duplicate-send risk flagged in the integration audit, directly serves `CLAUDE.md` §22.
- Webhook retry/dead-letter queue as above.

## 6. Dashboards

Do not build until attribution data exists to back it (`CLAUDE.md` §17). When built: aggregate via scheduled jobs into a small `daily_attribution_metrics`-style table rather than live-querying `contact_attribution` on every dashboard load, and every number must be traceable back to `deals` → `contacts` → `contact_attribution` rows (drill-down requirement, requirements doc §39).

## Non-goals (explicitly out of scope right now)

- Rebuilding contacts/conversations/deals/pipelines/tags/custom fields/automations/AI — all REUSE per the reuse map.
- A parallel auth/permission system — extend `src/lib/auth/roles.ts` instead.
- Internal chat — lowest priority per requirements doc's own conflict list; build only when requested.
