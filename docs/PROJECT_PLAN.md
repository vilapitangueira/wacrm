# Project Plan — Incremental Roadmap

Adjusted from `PROJECT_REQUIREMENTS.md` §45 ("Fases recomendadas") after the real audit (`docs/WACRM_AUDIT.md`, `docs/DATABASE_AUDIT.md`, `docs/INTEGRATION_AUDIT.md`, `docs/WACRM_REUSE_MAP.md`). The original doc's own instruction applies: *"Não seguir cegamente a ordem se o código existente indicar dependências diferentes"* — most early phases are already done.

## Status of original phases (FASE 0-22)

| Original phase | Status |
|---|---|
| FASE 0-2 (baseline, audit, architecture) | ✅ Done — this pass |
| FASE 3 (users/roles/permissions/teams) | ✅ Already implemented |
| FASE 4 (custom fields + tags) | ✅ Already implemented |
| FASE 5 (deals/pipeline/kanban) | ✅ Implemented; stage-history table not present (minor, deferred until requested) |
| FASE 6 (public API) | ✅ Implemented; needs idempotency-key hardening |
| FASE 7 (webhooks + n8n) | ⚠️ Webhooks implemented but no retry/dead-letter; n8n not started |
| FASE 8-9 (WhatsApp provider abstraction, Evolution/Z-API) | ❌ Not started — hardcoded to Meta Cloud |
| FASE 10-16 (tracking, attribution, Google/Meta Ads, conversions) | ❌ Not started — 0% |
| FASE 17 (dashboards) | ❌ Not started (blocked on attribution data) |
| FASE 18 (AI agent + handoff) | ✅ Already implemented (in-app, not n8n) |
| FASE 19 (structured conversation analysis) | ❌ Not started |
| FASE 20 (automations) | ✅ Already implemented (both step-tree automations and visual Flows) |
| FASE 21 (internal chat) | ❌ Not started, lowest priority |
| FASE 22 (hardening/E2E/security/docs) | Ongoing |

## Revised incremental sequence (real remaining work)

Ordered by the requirements doc's own conflict-priority list (§46: data safety → security → attribution integrity → CRM function → compatibility → API/n8n → sales → Google/Meta → dashboards → automations → AI → secondary → aesthetics), and by dependency (attribution data must exist before dashboards can show it).

1. **Public API / webhook hardening** — `Idempotency-Key` on messages/broadcasts, retry+dead-letter for outbound webhooks. Small, closes real data-integrity risk, unblocks safe n8n reliance.
2. **n8n wiring** — event schema doc (`docs/N8N_INTEGRATION.md`), sample workflow JSON, verify webhook delivery reliability is sufficient before calling n8n "primary."
3. **WhatsApp provider abstraction** — extract Meta Cloud behind an interface (no behavior change), only add Evolution/Z-API implementations when a specific need is confirmed.
4. **Web tracking + attribution capture** — `tracking_sessions`, `contact_attribution`, CTWA/GCLID capture in the webhook, first-party tracking script. Must never block WhatsApp (`CLAUDE.md` §13) — build and test this constraint explicitly.
5. **Google Ads / Meta Ads adapters** — scheduled sync, offline conversions, CTWA — only once attribution capture (step 4) is in place to receive the data.
6. **Attribution-driven dashboards** — after real data exists; aggregate via scheduled jobs, every metric drill-down-able to source rows.
7. **Structured conversation analysis (n8n-assisted)** — after n8n wiring (step 2) and dashboards exist to surface it.
8. **Internal chat** — only if/when requested; not blocking any other phase.

## Process for every step above

Per `CLAUDE.md` §6 (Change Impact Protocol) and §30: investigate → plan → implement → test → document → continue, reporting after each phase: what was done, why, files changed, database impact, how to test, what the user must configure, possible errors, rollback.

## Immediate next action

This plan is ready to execute, but **no specific feature has been requested yet** — per `CLAUDE.md` §33, "Add X" should not be interpreted as "modernize the entire CRM." The user should pick the first concrete item from the sequence above (or request something else entirely); implementation will proceed on that single item using the REUSE-first process, not the whole roadmap at once.
