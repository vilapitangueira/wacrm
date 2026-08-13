# Privacy & LGPD — Tracking/Attribution Domain

Scope: `visitors`, `tracking_sessions`, `tracking_page_views`, `whatsapp_clicks`, `contact_attribution`, `conversions` (`supabase/migrations/038_tracking_attribution.sql`) and `public/tracker.js`. The rest of WACRM's existing privacy posture (contacts, conversations, messages) is unchanged by this feature.

## Purpose (finalidade)

Attribute a WhatsApp lead/conversation to the marketing channel (ad, campaign, organic) that produced it, so campaign performance and revenue can be measured. Not used for cross-site profiling, ad targeting, or any purpose beyond attribution and analytics.

## Data collected

- **Visitor identity**: a randomly generated `visitor_id` (UUID), stored in a first-party cookie/localStorage. Not derived from any device fingerprint.
- **Campaign parameters**: `utm_source/medium/campaign/term/content`, `gclid`, `fbclid`, `gbraid`, `wbraid` — only when actually present in the landing URL, never inferred or fabricated (`CLAUDE.md` §14).
- **Page context**: URL, title, referrer.
- **Browser context**: `navigator.userAgent`, `navigator.vendor`, `navigator.language`, timezone, screen width/height. Used only as low-resolution session context, **never** as a fingerprinting identifier or combined to re-identify a visitor across sessions (`CLAUDE.md` §21) — the `visitor_id` cookie/localStorage value is the sole persistent identifier.
- **IP address**: never stored raw. `whatsapp_clicks.ip_hash` stores a salted SHA-256 hash only, sufficient for abuse-rate analysis, not for reversing to an IP.
- **WhatsApp message content**: unchanged from the existing webhook — this feature only reads the protocol substring out of the message text; it does not log full message bodies anywhere new.

## What is explicitly NOT collected

- Precise geolocation (GPS) — never requested.
- Device fingerprinting (canvas/audio/font enumeration, etc.).
- Cross-site tracking cookies/pixels beyond the first-party `visitor_id`.
- Any data from a WhatsApp click ID (protocol) beyond the click event itself.

## Retention

- `tracking_page_views` (raw page-journey log): recommended default 12 months, prunable on a schedule — this is the highest-volume, lowest-value-per-row table.
- `visitors` / `tracking_sessions` / `whatsapp_clicks`: retained as long as they're referenced by a live `contact_attribution` row (i.e., as long as the associated lead/contact exists).
- `contact_attribution` / `conversions`: retained indefinitely alongside the contact — they're the auditable source-of-truth for "where did this contact/deal come from," matching the retention of `contacts`/`deals` themselves.

No automatic purge job ships with this migration — retention policy is documented here for the account owner to schedule (e.g. a periodic delete on `tracking_page_views` older than 12 months) once real data volume makes it necessary, rather than pre-built speculatively (`CLAUDE.md` §17).

## Deletion

Deleting a `contacts` row cascades (`ON DELETE CASCADE`) to its `contact_attribution` and `conversions` rows. `visitors`/`tracking_sessions`/`whatsapp_clicks` are not contact-scoped (a visitor may never become a contact) and are deleted independently if a data-subject request requires it — look up by the visitor's `visitor_id` cookie value.

## Access control

Every new table is account-scoped and RLS-gated with the same `is_account_member()` helper as every other table in this schema (`017_account_sharing.sql`) — no new permission model. Only members of the account that owns the tracking data can read it; the public collector/redirect/webhook endpoints write through the service role and never expose read access.

## Consent

The tracker records UTM/click-ID attribution, not marketing-cookie consent state itself — if your jurisdiction/site requires a cookie-consent banner before running third-party or non-essential first-party analytics, gate loading `tracker.js` behind that consent flow the same way you would any other analytics script (this is a site-implementation decision, not something the CRM can enforce from the server).
