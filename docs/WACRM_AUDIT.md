# WACRM Codebase Audit

Stack: Next.js 16 (App Router) + React 19 + TypeScript + Supabase (Postgres/Auth/Realtime/Storage), Tailwind 4, `next-intl` (en/ko), `@dnd-kit` (kanban), `@xyflow/react` + `@dagrejs/dagre` (flow canvas), Vitest for tests, ESLint + Prettier. Package manager: npm.

Scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `format`, `format:check`, `test`, `test:watch` (see `package.json`).

## 1. Auth

- `src/middleware.ts` — Supabase SSR middleware (`@supabase/ssr`). Refreshes session via `getUser()`, redirects logged-in users away from `/login`/`/signup`/`/forgot-password`, redirects unauthenticated users away from protected routes, rejects unauthenticated non-webhook `/api/whatsapp/*` calls with 401. `withRefreshedCookies` preserves rotated Supabase cookies on redirects/JSON responses.
- `src/app/(auth)/{login,signup,forgot-password}` + `src/components/auth/`.
- `src/hooks/use-auth.tsx` — client `AuthProvider`/`useAuth()`: single `getSession()` + `onAuthStateChange`; exposes `user`, `profile`, `account`, `accountRole`, `accountStatus`, capability booleans.
- `src/lib/auth/account.ts` — server-side `getCurrentAccount()` / `requireRole(min)`; typed `UnauthorizedError`/`ForbiddenError`.
- `src/lib/auth/invitations.ts`, `src/app/api/invitations/[token]/{peek,redeem}`, `src/app/join/[token]/page.tsx`.
- `src/lib/supabase/{client,server}.ts`.

Auth is Supabase email/password with SSR cookie sessions; client and server independently re-resolve account/role (no shared session cache across the boundary).

## 2. Users / Members / Accounts (multi-tenancy)

- Root concept: `accounts` table (migration 017+). Every `profiles` row has `account_id` + `account_role`; all domain tables are scoped by `account_id` with RLS via `is_account_member()`.
- `src/lib/account/members.ts`, `src/app/api/account/{route,members,invitations,api-keys,transfer-ownership}`.
- One account = one workspace/company shared by multiple users. Ownership transferable; membership via invite tokens.

## 3. Permissions / Roles

- `src/lib/auth/roles.ts` — single source of truth: `AccountRole = owner|admin|agent|viewer`, `roleRank`, `hasMinRole`, capability predicates (`canManageMembers`, `canEditSettings`, `canSendMessages`, `canViewOnly`, `canDeleteAccount`, `canTransferOwnership`). Mirrors SQL `is_account_member` 1:1.
- Server: `requireRole(min)` in API routes + independent Postgres RLS enforcement.
- Client: `src/hooks/use-can.ts` (`useCan(action)`, fails closed while loading) + derived booleans on `useAuth()`.
- Tests: `src/lib/auth/roles.test.ts`, `account.test.ts`, `api-context.test.ts`.

Policy changes are meant to be a one-file diff (`roles.ts`) plus call-site updates — **extend this file, don't create a parallel permission system.**

## 4. Contacts

- `src/lib/contacts/dedupe.ts` (+test) — canonical dedup: `normalizePhone`, `findExistingContact`, `phonesMatch`, `isUniqueViolation` (Postgres 23505 backstop), `dedupeByPhone` (CSV). Shared by webhook auto-create, manual form, CSV import.
- `src/lib/contacts/{parse-contact-csv,resolve-import-tags,tag-api,tag-chain,tag-events,tag-write}.ts`.
- `src/app/api/contacts/`, `src/components/contacts/` (incl. `custom-fields-manager.tsx`).
- Identity key: normalized (digits-only) phone, unique per account at DB level (migration 022).

## 5. Conversations & Messages

- `src/lib/inbox/conversations.ts`, `src/lib/conversations/reopen.ts` (auto-reopen closed threads on new inbound).
- `src/lib/whatsapp/resolve-conversation.ts` — maps inbound webhook events to conversation/contact.
- `src/components/inbox/*` (conversation list, message thread/bubble/media/reactions/actions, quick-reply picker, template picker, AI thread banner).
- `src/components/interactive/{interactive-builder,interactive-preview}.tsx`.
- `src/components/presence/*`, `src/hooks/use-presence.ts` (heartbeat-based, re-derives online/offline every 15s).
- `src/hooks/use-realtime.ts`, `use-total-unread.ts` — Supabase Realtime channel subscriptions.
- `src/lib/whatsapp/{send-message,meta-api,interactive,template-*,webhook-signature}.ts`; `src/app/api/whatsapp/webhook/route.ts` (1191 lines, all inbound message types); `src/app/api/whatsapp/{send,react,media}/`.

Shared team inbox: one conversation/message thread per contact per account, Realtime pushes updates live, presence heartbeat shows who's online.

## 6. Deals / Pipelines / Kanban

- `src/app/(dashboard)/pipelines/page.tsx`.
- `src/components/pipelines/{pipeline-board,deal-card,deal-form,pipeline-settings,pipeline-analytics}.tsx` — `pipeline-board.tsx` uses `@dnd-kit/core` for drag-to-move-stage.
- Settings gated behind admin+ (`canEditSettings`).

## 7. Tags

- `src/lib/contacts/{tag-write,tag-events,tag-chain,tag-api,resolve-import-tags}.ts` — single write path shared by UI, CSV import, automations, flows. `tag-events.ts` fans out tag changes to trigger automations/flows.
- `src/components/settings/tag-manager.tsx` (admin+).
- Server-side tag filtering: RPC `filter_contacts_by_tags` (migration 025).

## 8. Custom Fields

- `src/components/contacts/custom-fields-manager.tsx` (per-contact values), `src/components/settings/{custom-fields-settings,fields-and-tags-panel}.tsx` (account-level definitions, admin+).
- No dedicated `src/lib/custom-fields/` module — logic is colocated in components.

## 9. Automations / Flows (two distinct systems)

**Automations** (trigger→condition→action step-tree, no visual canvas):
- `src/lib/automations/{engine,builder-tree,steps-tree,validate,templates,trigger-meta,meta-send,admin-client}.ts`.
- `src/components/automations/automation-builder.tsx` (nested list/tree editor, supports branch/condition steps).
- `src/app/api/automations/{route,[id],[id]/duplicate,cron,engine}`.

**Flows** (visual node-graph WhatsApp conversation builder):
- `src/lib/flows/engine.ts` — `dispatchInboundToFlows`, single entry point called by the webhook per inbound message. Concurrency-safe via idempotent `meta_message_id`, optimistic `current_node_key`-preconditioned updates, partial unique index (one active run per contact).
- `src/lib/flows/{fallback,meta-send,edges,layout,validate,types,templates,admin-client}.ts` — `layout.ts` uses dagre for auto-layout.
- `src/components/flows/{flow-canvas (xyflow),flow-builder,flow-editor-shell,flow-editor-state,header,validation-panel,shared}.tsx`, `forms/{node-config-form,fields}.tsx`.
- `src/app/api/flows/{route,[id],[id]/activate,[id]/runs,cron,templates}`.

Both are invoked from the inbound WhatsApp webhook; Flows run first, Automations and AI auto-reply follow if a Flow didn't consume the message.

## 10. Broadcasts

- `src/app/(dashboard)/broadcasts/{page,new/page,[id]/page}.tsx`; `src/components/broadcasts/step{1-4}-*.tsx` (template → audience → personalize → schedule wizard).
- `src/hooks/use-broadcast-sending.ts` — client batching (`SEND_BATCH_SIZE=10`, `SEND_BATCH_DELAY_MS=1000ms`); recently fixed (issue #472/PR #481) so a campaign's own fan-out no longer self-throttles against the account rate limit.
- `src/lib/whatsapp/broadcast-core.ts`, `src/app/api/whatsapp/broadcast/route.ts` (per-batch send, rate-limited).

## 11. AI reply / AI knowledge

- `src/lib/ai/{config,defaults,auto-reply,generate,context,knowledge,chunk,embeddings,query,handoff,usage,validate,admin-client,types}.ts`, `providers/{anthropic,openai,shared}.ts` (pluggable LLM provider abstraction — **this pattern already exists, model any new provider abstraction on it**).
- `src/app/api/ai/{autoreply/[conversationId],config,draft,knowledge,knowledge/[id],knowledge/reindex,playground,test,usage}`.
- `src/components/inbox/ai-thread-banner.tsx`.
- Pipeline: eligibility gates → rate limit → RAG context (embeddings + FTS hybrid) → provider generate → handoff or send. Fully in-app (not n8n — see `docs/INTEGRATION_AUDIT.md`).

## 12. Notifications

- `src/app/(dashboard)/notifications/page.tsx`, `src/hooks/use-unread-notifications.ts`. Backed by `notifications` table (only `conversation_assigned` type exists today). No dedicated `src/lib/notifications/` module.

## 13. Internal chat

Does not exist. Only customer-facing shared inbox exists.

## 14. i18n

- `src/i18n/request.ts` (next-intl request config), `src/i18n/{messages.test.ts,icu-safety.test.ts}`, `messages/{en,ko}.json`.

## Notable pattern

Recent commits (#471 lockout, #472 broadcast throttle, #474 nested automation steps, #478 template button replies, #288 refresh-token cookies) show active, careful attention to multi-tenant edge cases and WhatsApp reliability — a mature, actively maintained core. Treat these areas as stable per `CLAUDE.md` §8.
