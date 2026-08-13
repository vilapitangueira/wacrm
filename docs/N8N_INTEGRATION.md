# n8n Integration

Per `CLAUDE.md` §12, n8n plugs into the **existing** webhook and public-API infrastructure — there is no bespoke n8n transport, no separate auth system, and no new database structure for this.

```
CRM  →  webhook_endpoints (existing, HMAC-signed)  →  n8n
n8n  →  /api/v1 (existing, API-key scoped)          →  CRM
```

## 1. CRM → n8n (register n8n as a webhook subscriber)

Use the existing webhook management API/UI (Settings → Webhooks, or `POST /api/v1/webhooks` — scope `webhooks:manage`) to register your n8n instance's "Webhook" trigger URL as an endpoint, subscribed to the events you care about:

```bash
curl -X POST https://YOUR_WACRM_DOMAIN/api/v1/webhooks \
  -H "Authorization: Bearer wacrm_live_..." \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://your-n8n-instance/webhook/wacrm-lead-attributed",
    "events": ["lead.attributed", "conversion.recorded", "message.received"]
  }'
```

Every delivery is HMAC-signed (`src/lib/webhooks/sign.ts`) — verify `X-Wacrm-Signature: t=<unix>,v1=<hmac-sha256 hex>` over `${t}.${rawBody}` using the `secret` returned at registration time, exactly like every other webhook consumer of this CRM.

### Event payloads relevant to tracking/attribution

**`lead.attributed`** — fired once, when a new contact/conversation is matched to a tracking click or a CTWA ad referral:
```json
{
  "contact_id": "uuid",
  "conversation_id": "uuid",
  "source": "tracking_link" 
}
```

**`conversion.recorded`** — fired when `POST /api/v1/conversions` records a business outcome:
```json
{
  "conversion_id": "uuid",
  "contact_id": "uuid",
  "deal_id": "uuid|null",
  "conversion_type": "lead_qualified"
}
```

**`message.received`** — unchanged, already existed. Still the trigger for the primary conversational AI flow described in `CLAUDE.md` §12.

## 2. n8n → CRM (calling back)

n8n calls `/api/v1/*` the same way any external integration does — mint an API key (Settings → API Keys) with only the scopes the workflow needs:

- `conversions:write` — record a qualification/won outcome after an AI or human review step.
- `tracking_links:read` / `tracking_links:write` — list or provision campaign links programmatically.
- `contacts:write`, `conversations:read`, `messages:send` — existing scopes, for any conversational step.

Example: after an n8n AI agent qualifies a lead, it calls:
```bash
curl -X POST https://YOUR_WACRM_DOMAIN/api/v1/conversions \
  -H "Authorization: Bearer wacrm_live_..." \
  -H "Content-Type: application/json" \
  -d '{"contact_id": "uuid", "conversion_type": "lead_qualified"}'
```
`gclid`/`fbclid` are attached automatically server-side from the contact's `contact_attribution` record — n8n never needs to look them up or pass them.

## 3. Reliability

Outbound delivery (`src/lib/webhooks/deliver.ts`) is best-effort with automatic endpoint disabling after 15 consecutive failures — there is currently no retry/dead-letter queue. Before treating n8n as load-bearing for anything business-critical, confirm your n8n instance's uptime is sufficient, or add a retry queue (tracked as a separate improvement per `docs/ARCHITECTURE_PROPOSAL.md` §4 — not part of this tracking feature).

## 4. Sample workflow

`n8n/workflows/lead-attribution-notify.json` — an importable example: receives `lead.attributed`, verifies the HMAC signature, and posts a Slack/notification message. Documented example, not a live integration (no n8n instance ships with this repo).
