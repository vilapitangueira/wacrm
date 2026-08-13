# Database Audit — WACRM

Source: `supabase/migrations/001_initial_schema.sql` through `037_webhook_broadcast_reliability.sql` (37 files). No `supabase/config.toml`, no `supabase/functions/`, no `seed.sql` exist — schema lives entirely in `supabase/migrations/`. Cross-checked against `src/types/index.ts` (generated/hand-kept TS types match the schema; no undocumented tables).

## 1. Tables

**Core CRM**
- `profiles` — `id, user_id→auth.users, full_name, email, avatar_url, role (legacy), account_id→accounts, account_role account_role_enum, beta_features TEXT[]`. UNIQUE(user_id). Trigger `enforce_profile_privilege_columns` blocks client writes to `account_id`/`account_role`.
- `contacts` — `id, account_id, phone, phone_normalized (GENERATED STORED digits-only), name, email, company, avatar_url`. UNIQUE(account_id, phone_normalized) partial.
- `tags`, `contact_tags` (join, UNIQUE(contact_id, tag_id))
- `custom_fields`, `contact_custom_values` (UNIQUE(contact_id, custom_field_id))
- `contact_notes`

**Conversations/Messaging**
- `conversations` — `status CHECK(open/pending/closed)`, `assigned_agent_id`, unread/last-message summary columns. UNIQUE(account_id, contact_id) — deduped in migration 036. Realtime-enabled.
- `messages` — `sender_type(customer/agent/bot)`, `content_type(text/image/document/audio/video/location/template/interactive)`, `status(sending/sent/delivered/read/failed)`, `reply_to_message_id` (self-FK), `interactive_reply_id`, `interactive_payload`, `ai_generated`. UNIQUE(conversation_id, message_id) — idempotency (037). Realtime-enabled.
- `message_reactions` — UNIQUE(message_id, actor_type, actor_id)
- `quick_replies` — `kind CHECK(text/interactive)`

**WhatsApp config / templates**
- `whatsapp_config` — `phone_number_id (UNIQUE)`, `waba_id`, `access_token` (encrypted), `status(connected/disconnected)`. UNIQUE(account_id) — one number per account.
- `message_templates` — Meta template lifecycle: `category(Marketing/Utility/Authentication)`, `status` (raw Meta enum DRAFT..PENDING_DELETION), `quality_score(GREEN/YELLOW/RED)`, `buttons JSONB`.

**Pipelines/Deals**
- `pipelines`, `pipeline_stages` (`position`, `color`)
- `deals` — `pipeline_id, stage_id, contact_id (SET NULL), value NUMERIC(12,2), currency, status(open/won/lost), assigned_to→profiles`

**Broadcasts**
- `broadcasts` — `status(draft/scheduled/sending/sent/failed)`, aggregate counters
- `broadcast_recipients` — `status(pending/sent/delivered/read/replied/failed)`, `whatsapp_message_id` UNIQUE partial

**Automations (step-tree engine)**
- `automations`, `automation_steps` (self-FK `parent_step_id`, `branch(yes/no)`), `automation_logs`, `automation_pending_executions` (wait-step queue, service-role only)

**Flows (visual chatbot builder)**
- `flows` — `status(draft/active/archived)`, `trigger_type(keyword/first_inbound_message/manual)`
- `flow_nodes` — `node_type(start/send_buttons/send_list/send_message/send_media/collect_input/condition/set_tag/handoff/http_fetch/end)`. UNIQUE(flow_id, node_key).
- `flow_runs` — `status(active/completed/handed_off/timed_out/paused_by_agent/failed)`, `vars JSONB`. Partial UNIQUE(account_id, contact_id) WHERE status='active'. Realtime-enabled.
- `flow_run_events` — append-only audit log

**Multi-tenancy**
- `accounts` — `owner_user_id`, `default_currency (CHECK ^[A-Z]{3}$)`. UNIQUE(owner_user_id).
- `account_invitations` — `token_hash (SHA-256, UNIQUE)`, `role account_role_enum (<>'owner')`

**Presence**: `member_presence` — `status(online/away)`, writes only via `touch_presence()` RPC. Realtime.

**Notifications**: `notifications` — `type(conversation_assigned)` (only value so far). REPLICA IDENTITY FULL, realtime, column-level GRANT restricts client UPDATE to `read_at` only.

**API/Integrations**
- `api_keys` — `key_hash (SHA-256 UNIQUE)`, `scopes TEXT[]`
- `webhook_endpoints` — `secret` (AES-256-GCM), `events TEXT[]`, `failure_count`

**AI**
- `ai_configs` — UNIQUE(account_id), `provider(openai/anthropic)`, `api_key` (encrypted), `auto_reply_max_per_conversation CHECK(1-20)`
- `ai_knowledge_documents`, `ai_knowledge_chunks` (`fts tsvector GENERATED`, `embedding vector(1536)`, pgvector HNSW index)
- `ai_usage_log` — `mode(auto_reply/draft)`, token counters

## 2. Enums

Only one true Postgres ENUM: **`account_role_enum`**: `owner`, `admin`, `agent`, `viewer`.

Everything else is `TEXT` + `CHECK` (see per-table notes above). Full list of CHECK-based sets: `conversations.status`, `messages.sender_type/content_type/status`, `whatsapp_config.status`, `message_templates.category/status/quality_score`, `deals.status`, `broadcasts.status`, `broadcast_recipients.status`, `automation_logs.status`, `automation_steps.branch`, `automation_pending_executions.branch/status`, `flows.status/trigger_type`, `flow_nodes.node_type`, `flow_runs.status`, `flow_run_events.event_type`, `message_reactions.actor_type`, `member_presence.status`, `notifications.type`, `ai_configs.provider`, `ai_usage_log.provider/mode`, `quick_replies.kind`.

## 3. RLS Policies

Every application table has RLS enabled. Current model (migration 017+): SECURITY DEFINER helper `is_account_member(target_account_id, min_role DEFAULT 'viewer')` with role rank owner(4) > admin(3) > agent(2) > viewer(1).

- **Operational tables** (contacts, conversations, deals, broadcasts, automations, flows, messages, etc.): viewer SELECT, agent+ INSERT/UPDATE/DELETE.
- **Settings-class tables** (tags, custom_fields, whatsapp_config, message_templates, pipelines, api_keys, webhook_endpoints, ai_configs, ai_knowledge_*): viewer SELECT, admin+ write.
- **Read-only/service-role-write** (automation_logs, flow_runs, automation_pending_executions, notifications, member_presence, ai_usage_log): client SELECT only; writes via service_role or SECURITY DEFINER RPCs.
- `profiles`: privilege-column lockdown trigger (GHSA-fg5p-2qc3-jmxr fix, migration 034).
- Two documented security-fix migrations: **032** (converted `match_ai_knowledge_fts/semantic` from SECURITY DEFINER to INVOKER — fixed cross-tenant KB read) and **034** (profiles privilege lockdown).

## 4. Functions / RPCs (selected, service-role or SECURITY DEFINER unless noted)

`handle_new_user`, `is_account_member`, `set_member_role`, `remove_account_member`, `transfer_account_ownership`, `peek_invitation`, `redeem_invitation`, `merge_duplicate_contacts`, `touch_presence`, `filter_contacts_by_tags` (SECURITY INVOKER), `record_webhook_failure`, `notify_conversation_assigned` (trigger), `claim_ai_reply_slot`, `match_ai_knowledge_fts`/`match_ai_knowledge_semantic` (SECURITY INVOKER since 032), `merge_duplicate_conversations`, `bump_conversation_on_inbound`, `create_broadcast_with_recipients`, `increment_automation_execution_count`, `increment_flow_execution_count`.

## 5. Triggers

`set_updated_at` (many tables), `on_auth_user_created` (bootstraps profile + personal account), `broadcast_recipients_aggregate`, `on_conversation_assigned`, `enforce_profile_privilege_columns`.

## 6. Views / Materialized Views

**None exist.**

## 7. Storage Buckets

- `avatars` — public, 2MB, per-user path RLS
- `flow-media` — public, 16MB, account-scoped path RLS
- `chat-media` — public, 16MB (incl. voice notes), account-scoped path RLS

Extensions: `uuid-ossp`, `vector` (pgvector, for AI embeddings). Realtime publication includes `messages`, `conversations`, `message_reactions`, `flow_runs`, `member_presence`, `notifications`.

## 8. Domain Coverage Checklist

| Domain | Status |
|---|---|
| Contacts, Conversations, Messages | ✅ |
| Deals / Pipelines | ✅ |
| Tags / Custom fields | ✅ |
| Users / Members / Accounts / Roles | ✅ |
| API keys / Webhook endpoints | ✅ |
| Automations (step-tree) / Flows (visual graph) | ✅ |
| AI reply / AI knowledge (RAG, pgvector) | ✅ |
| Broadcasts | ✅ |
| Notifications / Presence | ✅ |
| Templates / Interactive messages | ✅ |
| **Tracking / Attribution (UTM, GCLID, CTWA, fbclid, Google Ads, Meta Ads)** | ❌ **NOT IMPLEMENTED — no columns, tables, or code anywhere** |

## 9. Cross-cutting patterns worth knowing before making changes

- Secrets encrypted at rest (AES-256-GCM): `whatsapp_config.access_token`, `webhook_endpoints.secret`, `ai_configs.api_key`/`embeddings_api_key`.
- Secrets shown once, hashed for storage (SHA-256): `account_invitations.token_hash`, `api_keys.key_hash`.
- Dedup pattern (merge-then-constrain) used twice: contacts by phone (022), conversations by contact (036) — reuse this pattern for any future dedup need.
- `user_id` columns on domain tables are legacy/audit-only post-017; **`account_id` is the real tenancy key** everywhere.
