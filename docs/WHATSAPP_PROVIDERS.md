# WhatsApp Providers

WACRM connects to WhatsApp through a pluggable provider. As of
`supabase/migrations/039_evolution_whatsapp_provider.sql`, two providers
are supported:

| Provider | `whatsapp_config.provider` | Connection method | Requires |
|---|---|---|---|
| Meta WhatsApp Business Cloud API | `meta` (default) | Business Manager credentials | Meta Business Manager, App, WABA, phone number |
| Evolution API | `evolution` | QR-code pairing | A self-hosted (or hosted) Evolution API instance |

One `whatsapp_config` row per account (`UNIQUE(account_id)`, migration
017) — an account uses one provider at a time, chosen at connect time in
Settings → WhatsApp.

## Why two providers

Meta's official Cloud API requires a Business Manager, an approved App,
and (for production numbers) a 2FA PIN — friction some users can't or
don't want to go through. Evolution API is an open-source, self-hosted
WhatsApp gateway (built on Baileys) that pairs the same way WhatsApp Web
does: scan a QR code with the phone. `PROJECT_REQUIREMENTS.md` §12 names
Evolution API (and Z-API) as desired providers for exactly this reason.

## Architecture

Modeled on the existing AI-provider dispatch pattern
(`src/lib/ai/providers/`, see `generateReply` in `src/lib/ai/generate.ts`):

```
src/lib/whatsapp/
  config-loader.ts        — loads + decrypts a whatsapp_config row for either provider
  inbound-pipeline.ts     — provider-agnostic tail of inbound processing
  providers/
    types.ts              — shared SendTextArgs / SendMediaArgs / SendResult shapes
    meta.ts                — thin adapter onto meta-api.ts
    evolution-api.ts       — Evolution API REST client (instance lifecycle + send + inbound media)
    evolution-webhook.ts   — parses Evolution's Baileys-shaped webhook payloads
```

### Outbound send

`src/lib/whatsapp/send-message.ts` (the shared core behind the inbox
reply route and the public `/api/v1/messages` endpoint) branches on
`whatsapp_config.provider` and calls either `meta-api.ts` or
`providers/evolution-api.ts`. `template` and `interactive` message types
are Meta-only concepts (WhatsApp's approved-template system, button/list
menus) and return a `provider_unsupported` `SendMessageError` for
Evolution accounts.

### Inbound webhook

Each provider has its own route, because their payload shapes and auth
schemes are unrelated:

- **Meta**: `src/app/api/whatsapp/webhook/route.ts` — one shared URL for
  every account; Meta's `entry[].changes[].value` envelope; tenancy
  resolved by `phone_number_id`; HMAC-SHA256 signature
  (`x-hub-signature-256`) verified against `META_APP_SECRET`.
- **Evolution**: `src/app/api/whatsapp/webhook/evolution/[configId]/route.ts`
  — one URL per account (`configId` = `whatsapp_config.id`, since
  Evolution has no `phone_number_id`-equivalent to globally match on);
  Baileys' `messages.upsert` / `connection.update` events; authenticated
  by a per-account shared secret (`evolution_webhook_secret`, generated
  at connect time) sent back in the `X-Webhook-Secret` header — Evolution
  has no built-in request signing like Meta's.

Both routes parse their provider's payload into a
`NormalizedInboundMessage` and hand off to
`src/lib/whatsapp/inbound-pipeline.ts`, which owns everything
provider-agnostic: contact/conversation resolution, idempotent message
persistence, conversation bump/reopen, broadcast-reply flagging, Flow
dispatch, Automation dispatch, AI auto-reply, and the outbound
`message.received` webhook. This is what keeps that logic from being
implemented (and drifting) twice.

### Inbound media

Meta: `src/app/api/whatsapp/media/[mediaId]/route.ts` proxies Meta's
authenticated CDN. Evolution:
`src/app/api/whatsapp/media/evolution/[configId]/[messageId]/route.ts`
fetches base64 bytes via Evolution's `getBase64FromMediaMessage`
endpoint.

## Connecting Evolution API

1. Settings → WhatsApp → select **Evolution API**.
2. Enter the instance's **Base URL**, **Instance Name**, and **API Key**
   (the `AUTHENTICATION_API_KEY` your Evolution deployment is configured
   with, or a per-instance key it issued).
3. Save — wacrm creates (or connects to) the instance and shows a QR
   code.
4. Open WhatsApp Business on the phone that should represent this
   account → Linked Devices → Link a Device → scan the code.
5. wacrm tries to configure the instance's webhook automatically
   (`POST /webhook/set/{instance}`); if that doesn't stick (Evolution's
   remote webhook-config endpoint has shifted across versions), the
   Webhook Configuration card shows the URL + `X-Webhook-Secret` to
   paste into the instance's webhook settings manually.
6. Once scanned, `connection.update` (or the Settings page's polling
   fallback) flips the account to Connected.

## Phase 1 scope (what's built)

- Connect via QR code, disconnect, reconnect.
- Inbound + outbound **text and media** (image/video/document/audio)
  through the normal inbox, contacts, conversations, automations,
  Flows, and AI auto-reply — the exact same pipeline Meta messages use.
- Public API sends (`/api/v1/messages`) work for Evolution accounts for
  the same message types.

## Phase 2 (deferred, not yet built)

Tracked here rather than implemented speculatively — see CLAUDE.md §5
("record unrelated work as TECHNICAL DEBT / FUTURE SUGGESTION").

- **Flows engine** (`src/lib/flows/meta-send.ts`) and **Automations
  engine** (`src/lib/automations/meta-send.ts`) still call Meta only.
  Wiring them to Evolution is mechanical once a call site swaps to
  `config-loader.ts` + `providers/evolution-api.ts`, following the same
  pattern as `send-message.ts`.
- **Broadcast campaigns** (`src/lib/whatsapp/broadcast-core.ts`) require
  Meta's approved-template system by design (outside the 24h customer
  service window, WhatsApp requires a pre-approved template). Evolution
  has no template-approval concept — sending plain text instead carries
  a real risk of the number being banned for spam-like bulk sends. This
  needs its own product decision (e.g. an explicit "I understand the
  risk" opt-in) before it's wired up, not just a mechanical port.
- **Reactions** (`sendReactionMessage`) — Baileys supports these
  technically; not wired up in Phase 1.
- **A third provider (Z-API)** would follow the same
  `providers/<name>.ts` + `providers/<name>-webhook.ts` pattern.

## Security notes

- Both `evolution_api_key` and `evolution_webhook_secret` are encrypted
  at rest with the same AES-256-GCM scheme as Meta's `access_token`
  (`src/lib/whatsapp/encryption.ts`).
- The Evolution webhook secret is compared with a constant-time
  comparison (`crypto.timingSafeEqual`), same approach as Meta's
  signature check.
- `evolution_base_url` is user-supplied — outbound calls to it are not
  currently passed through the SSRF guard used for outbound webhook
  endpoints (`src/lib/webhooks/ssrf.ts`). This is a lower risk than the
  outbound-webhook case (the value is admin-entered infrastructure
  config, not attacker-supplied), but worth hardening if Evolution
  support broadens.
