# Web Tracking & WhatsApp Click Attribution

Implements the chain described in `CLAUDE.md` §15:

```
AD/UTM click → visitor → session → tracking_link click (protocol)
  → WhatsApp message (webhook) → contact/conversation → contact_attribution
  → conversion
```

This is additive to the existing WACRM — it does not touch contacts, conversations, messages, auth, or any other core domain. See `docs/WACRM_REUSE_MAP.md` and `docs/ARCHITECTURE_PROPOSAL.md` for how this fits the rest of the audit.

## Components

| Piece | Where |
|---|---|
| Client tracker script | `public/tracker.js` |
| Collector endpoint | `POST /api/tracking/collect` (`src/app/api/tracking/collect/route.ts`) |
| Redirect endpoint | `GET /l/:slug` (`src/app/l/[slug]/route.ts`) |
| Core logic | `src/lib/tracking/*.ts` |
| Webhook extension | `src/app/api/whatsapp/webhook/route.ts` (attribution block) |
| DB schema | `supabase/migrations/038_tracking_attribution.sql` |
| Public API | `POST/GET /api/v1/tracking-links`, `POST /api/v1/conversions` |

## 1. Install the tracker on your site

```html
<script src="https://YOUR_WACRM_DOMAIN/tracker.js" data-account="YOUR_ACCOUNT_ID" async></script>
```

`YOUR_ACCOUNT_ID` is your WACRM account's UUID (find it in Settings). It is **not a secret** — it only lets the script write tracking rows scoped to your account, the same trust model as a Google Analytics measurement ID.

The script:
- Generates and persists a `visitor_id` (localStorage + cookie, 1-year TTL).
- Generates a `session_id` per browser session (sessionStorage).
- Captures `utm_source/medium/campaign/term/content`, `gclid`, `fbclid`, `gbraid`, `wbraid` from the landing URL.
- Sends a page-view "collect" call (`sendBeacon` with a `fetch(keepalive:true)` fallback) — fire-and-forget, never blocks the page.
- Enriches any `<a data-wa-track href="https://YOUR_WACRM_DOMAIN/l/...">` link with `?vid=&sid=` **synchronously**, before navigation — the link works identically even if the script fails to load or the network is down.

## 2. Create a tracking link

```bash
curl -X POST https://YOUR_WACRM_DOMAIN/api/v1/tracking-links \
  -H "Authorization: Bearer wacrm_live_..." \
  -H "Content-Type: application/json" \
  -d '{
    "destination_phone": "5511999998888",
    "label": "Instagram bio link",
    "message_template": "(Protocolo nº: {protocol}) Não apague esta mensagem, envie para iniciarmos seu atendimento. Olá!"
  }'
```

Requires an API key with the `tracking_links:write` scope (Settings → API Keys). Returns a `slug` — the link to publish is `https://YOUR_WACRM_DOMAIN/l/<slug>`.

`message_template` is optional; omit it to use the default PT-BR template. `{protocol}` is replaced with the click's unique protocol at redirect time.

## 3. How the redirect works

`GET /l/:slug`:
1. Looks up the `tracking_links` row by slug (404 if missing/inactive).
2. Rate-limited per IP (`RATE_LIMITS.trackingRedirect`, 60/min — generous, since a false 429 here directly blocks a real customer from reaching WhatsApp).
3. Records a `whatsapp_clicks` row with a fresh, random 9-digit `protocol`, linked to the visitor/session if `?vid=`/`?sid=` were present.
4. Builds the WhatsApp message from the template, substitutes `{protocol}`.
5. Optionally appends an invisible zero-width encoding of the protocol (see below).
6. Issues an HTTP 302 to `https://api.whatsapp.com/send?phone=...&text=...`.

If the click-record insert fails for any reason, the redirect **still happens** — a tracking failure must never block a customer from reaching WhatsApp (`CLAUDE.md` §13).

Kept on the standard Next.js Node runtime rather than an Edge Function: a single indexed Postgres lookup + insert is already well under 50ms, and Edge would complicate the service-role Supabase client for no measurable latency win at this codebase's scale.

## 4. The protocol

A 9-digit, cryptographically random string (never sequential — avoids enumeration), unique per click. It is:
- **Visible**, embedded in the message text: `(Protocolo nº: 991100768) ...`.
- **Optionally also invisible**, encoded as zero-width Unicode characters appended after the visible text (`src/lib/tracking/invisible-encoding.ts`), toggled via `TRACKING_INVISIBLE_PROTOCOL` (default on, set to `"false"` to disable).

The visible protocol is the **primary** mechanism — the invisible encoding is a backup only. If a WhatsApp client, copy/paste, or a user retyping the message strips the invisible characters, attribution still works from the visible text. `decodeInvisible` returning `null` is expected and never treated as an error.

## 5. Matching an inbound message back to a click

`src/app/api/whatsapp/webhook/route.ts` extracts the protocol from the first inbound message of a new contact/conversation (`extractProtocol`, falling back to `decodeInvisible`), resolves the click → tracking link → visitor → session chain (`resolveClickAttribution`), and writes a `contact_attribution` row exactly once (`recordContactAttribution` — a unique index on `contact_id` is the DB-level backstop).

This block is wrapped in try/catch and never re-thrown: a tracking failure must never affect message persistence or the webhook's ACK to Meta.

Meta's native Click-to-WhatsApp ad `referral` payload (delivered on the first message of a CTWA-ad conversation) is captured independently onto `conversations.ctwa_clid` / `conversations.ad_referral` — this works even for leads that never touched your own tracking link.

## 6. Configuration

| Env var | Default | Purpose |
|---|---|---|
| `TRACKING_INVISIBLE_PROTOCOL` | `true` | Set to `"false"` to disable the invisible zero-width encoding |
| `TRACKING_IP_SALT` | `wacrm-tracking` | Salt for the one-way IP hash stored on `whatsapp_clicks.ip_hash` (never the raw IP) |

Nothing else is required to configure for tracking/redirect/webhook attribution to work end-to-end. Google/Meta conversion sync needs additional env vars — see `docs/GOOGLE_ADS_TRACKING.md` / `docs/META_TRACKING.md`.

## Testing locally

```bash
npm run test -- src/lib/tracking
npm run test -- src/app/l
npm run test -- src/app/api/tracking
npm run test -- src/app/api/whatsapp/webhook
```
