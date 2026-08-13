# Integration Audit — WACRM

## 1. WhatsApp Provider Integrations

**Two providers as of migration `039_evolution_whatsapp_provider.sql`: Meta WhatsApp Cloud API (official) and Evolution API (self-hosted, QR-code pairing).** One `whatsapp_config` row per account, discriminated by a `provider` column — see `docs/WHATSAPP_PROVIDERS.md` for the full design and Phase 2 (Flows/Automations/Broadcast) follow-up scope.

- `src/lib/whatsapp/meta-api.ts` — Meta's Graph API client; talks directly to `https://graph.facebook.com/v21.0` (hardcoded). Phone verification, Cloud API registration + 2FA PIN, media fetch, sending, template sync. Unchanged.
- `src/lib/whatsapp/providers/{types,meta,evolution-api,evolution-webhook}.ts` — the new provider-abstraction seam, modeled on `src/lib/ai/providers/`. `evolution-api.ts` talks to a self-hosted Evolution instance (instance create/connect/QR, connection state, send text/media, webhook config, inbound media fetch); `evolution-webhook.ts` normalizes Evolution's Baileys-shaped `messages.upsert` / `connection.update` payloads.
- `src/lib/whatsapp/config-loader.ts` — single place that loads + decrypts a `whatsapp_config` row for either provider; used by `send-message.ts`. Flows (`src/lib/flows/meta-send.ts`), Automations (`src/lib/automations/meta-send.ts`), and Broadcasts (`src/lib/whatsapp/broadcast-core.ts`) still call Meta directly only — **Phase 2 scope**, not yet wired to Evolution.
- `src/lib/whatsapp/inbound-pipeline.ts` — the provider-agnostic tail of inbound processing (contact/conversation resolution, idempotent persist, flow/automation/AI-reply dispatch, outbound webhook fan-out), extracted from the Meta webhook route so both providers share it.
- `src/app/api/whatsapp/webhook/route.ts` — Meta's webhook (payload parsing + reaction/swipe-reply handling only now; the shared tail moved to `inbound-pipeline.ts`).
- `src/app/api/whatsapp/webhook/evolution/[configId]/route.ts` — Evolution's webhook, authenticated via a per-account shared secret (`X-Webhook-Secret` header) rather than Meta-style HMAC signing (Evolution has no built-in request signing).
- **Z-API: still zero code, zero config, zero stubs.**
- **Phase 1 scope**: Evolution accounts support connect (QR), and inbound/outbound **text + media** only. Meta-only concepts (approved templates, interactive button/list menus, reactions) are not yet supported for Evolution — `send-message.ts` returns a `provider_unsupported` error for them.
- Migrations: `013`/`014`/`015` still Meta-specific (unchanged); `039_evolution_whatsapp_provider.sql` adds the `provider` discriminator + Evolution columns, additive only.

**Conclusion:** provider abstraction now exists for the core connect + inbox chat path; Flows/Automations/Broadcasts and Z-API remain Meta-only / unbuilt.

## 2. Public API (`/api/v1`)

Documented in `docs/public-api.md`; implementation matches closely.

- Routes: `src/app/api/v1/{me,messages,contacts,contacts/[id],conversations,conversations/[id],conversations/[id]/messages,broadcasts,broadcasts/[id],webhooks,webhooks/[id]}`.
- Versioning: single `/api/v1` path prefix, no header-based negotiation.
- Auth: Bearer API key (`wacrm_live_…`), account-scoped, SHA-256 hashed (`026_api_keys.sql`), scope-checked per route.
- Rate limiting: `src/lib/rate-limit.ts` — **in-memory, per-process, fixed-window** (120 req/min/key per docs). Not shared across instances; no Redis backing — author has already flagged this as the upgrade path.
- Pagination: cursor-based, `src/lib/api/v1/pagination.ts`.
- **No `Idempotency-Key` header support** on `POST /api/v1/messages` or `POST /api/v1/broadcasts`. Repeated calls will send duplicate messages. (`src/lib/flows/engine.ts` idempotency is internal to Flows, unrelated to the public API.)
- Response envelope: `{ data }` / `{ error: { code, message } }` (`src/lib/api/v1/respond.ts`).

## 3. Webhooks (outbound, `webhook_endpoints`)

- `028_webhook_endpoints.sql` (table), `037_webhook_broadcast_reliability.sql` (`failure_count`, atomic RPC).
- `src/lib/webhooks/{deliver,sign,ssrf,endpoints,events}.ts`.
- Signature: HMAC-SHA256 over `${timestamp}.${rawBody}`, header `X-Wacrm-Signature: t=…,v1=…`.
- **Delivery is best-effort, single attempt, 5s timeout, no retry, no backoff, no queue, no dead-letter table** — explicitly called out in code comments and docs as future work.
- Failure handling: `record_webhook_failure` RPC increments `failure_count`; auto-disable after `MAX_CONSECUTIVE_FAILURES = 15`; success resets counter.
- SSRF protection: `src/lib/webhooks/ssrf.ts` blocks localhost/RFC1918/link-local/cloud metadata IPs.
- Events supported today: `message.received`, `message.status_updated`, `conversation.created` only.

**Conclusion:** signature verification and SSRF protection are solid; retry/dead-letter queue is explicitly absent — this is the natural extension point per `CLAUDE.md` §11, not a rebuild.

## 4. n8n integration

**No n8n code exists anywhere in the repo.** Confirmed by grep across `docs/`, `src/`, `mcp-server/`, `supabase/`.

- `PROJECT_REQUIREMENTS.md` describes the intended architecture in detail (§14 "IA via n8n", §18 "n8n") — CRM persists message → emits webhook → n8n AI agent runs → n8n calls CRM API → CRM persists AI response → CRM sends via WhatsApp provider. None of this is built; `docs/N8N_INTEGRATION.md` does not exist yet.
- **Reality diverges from the requirements doc**: the AI auto-reply pipeline is fully built inside the Next.js app (see §6), not via n8n.

**Conclusion:** n8n is 100% aspirational — real integration work (webhook event schema, importable workflow JSON, `docs/N8N_INTEGRATION.md`) has not started.

## 5. MCP server (`mcp-server/`)

Thin, well-scoped wrapper over the public API — no issues found.

- `mcp-server/src/{index,client,config}.ts` — env-driven (`WACRM_BASE_URL`, `WACRM_API_KEY`, `WACRM_ENABLE_WRITES`, `WACRM_ENABLE_BROADCASTS`).
- `mcp-server/src/tools/{read,write,broadcast,index}.ts` — reads always-on, writes/broadcasts opt-in, broadcasts require explicit `confirm`.
- Published as `wacrm-mcp` on npm; standalone package, not an in-app `/api/mcp` endpoint.

## 6. AI reply / knowledge pipeline

Entirely in-app (Next.js), **not** n8n-based, despite the requirements doc's n8n-centric design.

1. Trigger: `src/app/api/whatsapp/webhook/route.ts` → `dispatchInboundToAiReply()` (only if no Flow consumed the message and text is non-empty).
2. `src/lib/ai/auto-reply.ts` orchestrates: `loadAiConfig` → eligibility gates (disabled/human-assigned/`ai_autoreply_disabled`/per-conversation cap/competing auto-responder) → account rate limit (`RATE_LIMITS.aiAutoReplyAccount`) → `buildConversationContext` → `retrieveKnowledge` (RAG, embeddings + chunking) → `buildSystemPrompt` + `generateReply` (provider adapters) → `handoff.ts` if signaled → atomic `claim_ai_reply_slot` RPC → `logAiUsage` → send via `src/lib/flows/meta-send.ts`.
3. Migrations: `029`–`033`.
4. Other touchpoints: `src/app/api/ai/{draft,playground,test,autoreply/[conversationId],usage}`.

## 7. Google Ads / Meta Ads / tracking / attribution

**Verified via grep for `gclid`, `ctwa`, `utm_`, `attribution`, `fbclid`, `ad_id`, `campaign_id` across `src/` and `supabase/migrations/`.**

- **Does not exist anywhere — 0% implemented.** No columns, tables, or handling code. Meta's Cloud API delivers `ctwa_clid` on ad-originated conversations but the webhook handler does not read or persist it.
- `PROJECT_REQUIREMENTS.md` lists Google/Meta Ads tracking and `docs/TRACKING.md` as future roadmap items only.

## Summary Table

| Area | Status |
|---|---|
| WhatsApp provider abstraction | Meta + Evolution API (connect + text/media); Flows/Automations/Broadcasts + Z-API still Meta-only/absent |
| Public API v1 | Implemented; **no idempotency-key support** |
| Outbound webhooks | Implemented (HMAC + SSRF-guarded); **no retry/dead-letter queue** |
| n8n integration | Absent in code; extensively planned in `PROJECT_REQUIREMENTS.md` |
| MCP server | Implemented, read-only by default |
| AI reply pipeline | Implemented fully in-app (diverges from n8n-centric requirements doc) |
| Google/Meta Ads tracking & attribution | Absent entirely — roadmap item only |
