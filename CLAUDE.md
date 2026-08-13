@AGENTS.md

# PROJECT CONSTITUTION — WACRM EVOLUTION

> These instructions are permanent for this repository and complement the rules loaded from `AGENTS.md`.
>
> The detailed functional scope is defined in `PROJECT_REQUIREMENTS.md`.
>
> If a rule below conflicts with a generic implementation preference, prioritize data integrity, security, backward compatibility, and preservation of the existing WACRM implementation.

---

## 1. Project context

This repository already contains an implemented WACRM installation.

DO NOT:

- install another WACRM;
- create a second CRM;
- start a parallel application;
- recreate features that already exist;
- create parallel databases, authentication systems, contacts, deals, pipelines, tags, users, APIs, webhooks, or automations without first proving they are necessary.

The goal is:

> EVOLVE THE EXISTING WACRM INCREMENTALLY, SAFELY, MODULARLY, AND SCALABLY.

The local repository, current database, migrations, types, configuration, and existing behavior are the primary source of truth.

External documentation may be used as a reference, but never assume that the local installation matches external documentation without checking the repository first.

---

## 2. Mandatory rule: investigate before creating

Before creating any:

- table;
- column;
- enum;
- index;
- foreign key;
- RLS policy;
- trigger;
- function;
- view;
- migration;
- component;
- page;
- route;
- service;
- repository;
- hook;
- provider;
- API;
- endpoint;
- webhook;
- auth mechanism;
- permission system;
- user structure;
- contact structure;
- deal structure;
- pipeline;
- tag system;
- custom field system;
- automation system;
- integration;

search the existing project first.

Check, as applicable:

1. source code;
2. database schema;
3. migrations;
4. TypeScript/database types;
5. components;
6. services;
7. repositories;
8. hooks;
9. API routes;
10. backend functions;
11. Supabase functions/RPCs;
12. triggers;
13. views;
14. RLS;
15. existing integrations;
16. settings;
17. environment configuration;
18. project documentation;
19. tests;
20. dependencies.

Mandatory preference order:

REUSE  
→ EXTEND  
→ REFACTOR ONLY IF NECESSARY  
→ CREATE NEW

Do not duplicate entities that already represent the same business concept.

Examples:

- if `contacts` exists, do not create `crm_contacts` or `lead_contacts`;
- if `deals` exists, do not create `opportunities` only because another CRM uses that name;
- if `members` or equivalent exists, investigate it before creating another CRM users table;
- if `tags` exists, do not create `labels`;
- if `pipelines` exists, extend it;
- if an automation engine exists, extend it;
- if a public API exists, extend it;
- if a webhook mechanism exists, extend it.

---

## 3. Database rules

NEVER design a new database structure before auditing the existing database.

Before any schema change, inspect:

- schemas;
- tables;
- columns;
- types;
- enums;
- relationships;
- foreign keys;
- indexes;
- unique constraints;
- RLS;
- policies;
- triggers;
- functions;
- views;
- materialized views;
- RPCs;
- migrations;
- Supabase/PostgreSQL usage;
- generated TypeScript database types.

Do not create a parallel database model for information that already exists.

Prefer real columns for core domain data that requires:

- integrity;
- indexing;
- constraints;
- relationships;
- frequent filtering;
- high-performance queries.

Prefer custom fields for configurable business-specific information when appropriate.

Every database change must include:

- justification;
- migration;
- compatibility analysis;
- validation;
- rollback/recovery strategy.

Prefer additive schema evolution:

ADD  
→ MIGRATE  
→ VALIDATE  
→ DEPRECATE  
→ REMOVE ONLY WHEN SAFE

Avoid destructive schema changes unless strictly necessary.

---

## 4. Preserve the existing project

Before changing files:

1. run `git status`;
2. identify the current branch;
3. identify uncommitted changes;
4. preserve user changes;
5. do not overwrite unrelated work;
6. do not use destructive Git commands;
7. do not run `git reset --hard`;
8. do not use destructive `git clean`;
9. do not force-checkout modified files;
10. keep changes focused and traceable.

Before major work, establish the current baseline:

- build;
- lint;
- tests;
- current runtime behavior where feasible.

---

## 5. Change only what was requested

This is a permanent rule.

When asked to:

- add a feature;
- improve a report;
- add a field;
- change a screen;
- add an integration;
- change a behavior;

modify only:

- the requested scope;
- directly required dependencies;
- unavoidable related infrastructure.

Do NOT use a small request as an excuse to:

- redesign unrelated screens;
- replace libraries;
- reorganize the whole repository;
- rename unrelated entities;
- change frameworks;
- change databases;
- replace Supabase;
- replace authentication;
- change global design;
- rewrite unrelated components;
- refactor unrelated modules;
- break stable APIs;
- alter working behavior outside the request.

If unrelated technical debt is discovered, record it as:

`TECHNICAL DEBT / FUTURE SUGGESTION`

Do not change it unless it is:

- a relevant security issue;
- a direct blocker;
- a direct data-loss risk;
- necessary to safely implement the requested feature.

---

## 6. Change impact protocol

Before a relevant implementation, determine:

### REQUESTED CHANGE
What is being requested?

### EXISTING IMPLEMENTATION
What already exists?

### IN SCOPE
What must change?

### OUT OF SCOPE
What must remain untouched?

### FILES EXPECTED TO CHANGE
Which files/modules are likely to be modified?

### DATABASE IMPACT
Is a migration required?

### API IMPACT
Will any public or internal contract change?

### N8N IMPACT
Could existing n8n workflows be affected?

### SECURITY IMPACT
Are authentication, authorization, credentials, or permissions affected?

### REGRESSION RISK
What existing behavior could break?

### TEST PLAN
How will the change be validated?

Do not repeatedly ask for approval for normal, reversible, in-scope changes.

Stop and request user input only when there is:

- meaningful data-loss risk;
- a destructive operation;
- a major breaking change;
- a missing external credential that cannot be discovered;
- a business decision that cannot be inferred technically.

---

## 7. Architecture for continuous evolution

This CRM will receive continuous future improvements.

Favor, when compatible with the existing architecture:

- low coupling;
- high cohesion;
- separation of concerns;
- service/use-case layers;
- adapters/providers for external integrations;
- centralized data access patterns;
- explicit contracts/interfaces;
- event-driven secondary processing where useful;
- API versioning;
- webhook versioning;
- idempotency;
- feature flags for high-risk/new features;
- observability;
- regression tests.

Do NOT reorganize the entire repository merely to fit a theoretical architecture.

Respect the actual WACRM structure and extend it compatibly.

---

## 8. Stable core

Treat existing core areas as stable whenever possible:

- Auth;
- Users / Members;
- Permissions;
- Contacts;
- Conversations;
- Messages;
- Deals;
- Pipelines;
- Database;
- API core.

New features should preferably connect to the stable core through defined interfaces/contracts instead of repeatedly modifying core behavior.

---

## 9. External integrations must be isolated

Important external integrations should be implemented through adapters/providers when this improves maintainability.

For WhatsApp, prefer a normalized provider abstraction compatible with the current codebase.

Desired providers include:

- Meta Cloud API;
- Evolution API;
- Z-API.

Provider-specific code must not be spread throughout unrelated CRM modules.

The same principle should be considered for:

- Google Ads;
- Meta Ads;
- n8n;
- future marketing providers;
- future messaging providers.

Disabling or changing one provider should not break unrelated providers.

---

## 10. API-first

Important CRM functionality should be accessible through a secure API whenever appropriate.

Before creating new endpoints, inspect and extend the existing API.

When applicable, support:

- API versioning;
- API keys;
- scopes/permissions;
- rate limiting;
- pagination;
- idempotency keys;
- input validation;
- standardized errors;
- logs;
- auditability;
- OpenAPI/Swagger documentation.

Do not silently break stable API contracts.

Use deprecation or a new API version for incompatible changes.

---

## 11. Webhooks and asynchronous processing

Before creating a new webhook system, inspect the existing one.

Reliable webhook/event delivery should consider, when appropriate:

- `event_id`;
- event name;
- payload version;
- timestamp;
- HMAC signature;
- retry;
- queue;
- attempt logs;
- dead-letter/reprocessing;
- idempotency.

Temporary n8n downtime must not cause permanent event loss.

Secondary integrations should be asynchronous when synchronous coupling would threaten CRM reliability.

---

## 12. n8n is a primary automation layer

n8n will remain one of the main automation tools.

Preferred direction:

CRM  
→ webhook/event  
→ n8n

and:

n8n  
→ CRM API  
→ CRM

The primary conversational AI agent will run in n8n.

Preferred AI flow:

LEAD MESSAGE  
→ CRM receives and persists message  
→ CRM emits webhook/event  
→ n8n AI agent runs  
→ n8n calls CRM API  
→ CRM persists AI response  
→ CRM sends through WhatsApp provider

Avoid:

n8n → WhatsApp provider directly → message not registered in CRM.

The CRM must remain the official source of conversation history.

---

## 13. Tracking must never block WhatsApp

This rule is absolute.

If any of the following is unavailable:

- tracking;
- analytics;
- n8n;
- Google Ads;
- Meta Ads;
- attribution service;

the user must still be able to contact the business through WhatsApp.

Tracking/analytics failures must never prevent:

- opening WhatsApp;
- receiving messages;
- sending messages;
- core CRM operation.

Use async processing, `sendBeacon`, `fetch(..., { keepalive: true })`, queues, retries, or equivalent approaches where appropriate.

---

## 14. Marketing data integrity

NEVER invent or infer unsupported marketing data.

Never fabricate:

- campaign;
- ad;
- keyword;
- ad set;
- placement;
- `source_id`;
- GCLID;
- CTWA CLID;
- spend;
- attribution source;
- relationships between click IDs and campaigns.

If a value cannot be reliably determined:

`UNKNOWN / NOT AVAILABLE`

Data integrity is more important than filling every field.

---

## 15. Attribution chain is a critical business requirement

The CRM should preserve the chain whenever technically possible:

AD  
→ CLICK  
→ SITE  
→ SESSION  
→ PAGE JOURNEY  
→ WHATSAPP  
→ CONVERSATION  
→ LEAD / CONTACT  
→ QUALIFICATION  
→ DEAL  
→ CONTRACT  
→ REVENUE

The system must prioritize the ability to answer:

- which source generated the Lead?
- which campaign generated the Lead?
- which ad/source_id generated the conversation?
- which GCLID/CTWA is associated with the customer?
- which campaigns generated contracts?
- which campaigns generated revenue?
- what was CAC?
- what was ROAS?

The primary commercial outcome is:

> CONTRACTS AND REVENUE BY ORIGIN

not merely clicks, messages, or Lead volume.

---

## 16. Google Ads and Meta Ads

Google Ads and Meta integrations must be modular and resilient.

Before implementation, verify capabilities against current official provider documentation when internet access is available.

Do not assume an API supports a field or lookup simply because it appears in a requirement or older example.

Google:

- preserve GCLID / GBRAID / WBRAID;
- preserve UTMs;
- support campaign cost/performance synchronization;
- support offline conversion feedback when valid identifiers are available;
- do not query external APIs live for every dashboard if scheduled synchronization is more reliable.

Meta:

- preserve CTWA identifiers and referral data when actually available;
- preserve `source_id` when provided;
- store relevant raw referral payload for debugging/audit when appropriate;
- support configurable conversion feedback;
- never fabricate campaign/ad metadata.

---

## 17. Analytics and dashboards must be auditable

Every important metric should have a traceable source.

Example:

`37 contracts`

should allow, when technically reasonable:

37 contracts  
→ deals  
→ contacts  
→ conversations  
→ attribution records  
→ campaign/click identifiers

Dashboards must not display numbers that cannot be explained from stored data.

Avoid expensive live queries when more appropriate structures exist.

Evaluate based on actual need:

- indexes;
- views;
- materialized views;
- aggregated tables;
- scheduled jobs;
- caching;
- daily metric tables.

Do not prematurely create heavy analytics infrastructure without measuring need.

---

## 18. AI-generated insights must be grounded

AI may explain or summarize computed insights, but it must not invent analytical conclusions.

Preferred model:

SQL / Analytics Engine  
→ calculated metrics  
→ structured JSON  
→ AI turns the result into natural language

Avoid:

entire database  
→ LLM guesses trends

Every significant insight should be backed by queryable evidence.

---

## 19. Permissions are server-side concerns

Permissions must not exist only in the frontend.

When appropriate, enforce them through:

- backend;
- API;
- authorization layer;
- RLS/database policies.

Examples of future permission domains include:

- contacts;
- conversations;
- deals;
- pipelines;
- marketing;
- finance;
- dashboards;
- automations;
- integrations;
- users;
- administration.

Reuse the existing WACRM users/members/auth/roles architecture wherever possible.

Do not create a parallel authentication system.

---

## 20. Security

Apply security according to the current architecture and risk.

Consider:

- authentication;
- authorization;
- RLS;
- tenant/account isolation;
- least privilege;
- secure secret storage;
- encrypted credentials where appropriate;
- input validation;
- XSS prevention;
- CSRF protection where applicable;
- SQL injection prevention;
- rate limiting;
- webhook validation;
- HMAC;
- API key scopes;
- audit logs;
- backups.

Never hardcode secrets.

Never expose or log full secrets unnecessarily.

---

## 21. LGPD and privacy

This CRM will store personal information and conversation history.

Design with:

- data minimization;
- access control;
- retention;
- export;
- deletion;
- anonymization when appropriate;
- consent where required;
- secure credentials;
- auditability.

Tracking is intended for attribution and analytics, not aggressive browser fingerprinting.

Do not request precise GPS location solely for marketing tracking.

---

## 22. Idempotency and duplicate prevention

Correctly handle:

- duplicated webhook events;
- duplicated `message_id`;
- duplicated `event_id`;
- duplicated conversions;
- duplicated Leads;
- retries;
- repeated provider callbacks;
- multiple sessions;
- multiple GCLIDs;
- multiple CTWA identifiers.

A retry must not accidentally create duplicate:

- messages;
- Leads;
- deals;
- contracts;
- conversions.

---

## 23. Resilience rules

Google offline ≠ WhatsApp offline.  
Meta offline ≠ CRM offline.  
n8n offline ≠ lost message.  
Analytics offline ≠ lost Lead.  
Tracking offline ≠ blocked WhatsApp.

Use when appropriate:

- queues;
- retries;
- exponential backoff;
- idempotency;
- dead-letter queues;
- reconciliation jobs;
- asynchronous workers.

Core CRM messaging should not depend synchronously on secondary analytics/marketing systems.

---

## 24. Observability

Logs should identify the failing module when practical.

Examples:

- `[module=tracking]`
- `[module=google-ads]`
- `[module=meta-ads]`
- `[module=whatsapp-evolution]`
- `[module=n8n]`
- `[module=automation]`

Log appropriate operational context:

- error;
- correlation ID;
- attempt;
- duration;
- outcome.

Do not log secrets.

---

## 25. Testing and regression

Use the existing test framework.

Do not introduce another testing framework without a real need.

After relevant changes, verify impacted behavior and regressions, especially:

- login;
- contacts;
- inbox;
- WhatsApp receive;
- WhatsApp send;
- conversations;
- messages;
- Kanban;
- deals;
- pipelines;
- tags;
- custom fields;
- tracking;
- API;
- webhooks;
- n8n;
- Google Ads;
- Meta;
- human support flow.

For critical integration chains, create end-to-end tests where feasible.

---

## 26. Migrations

Prefer small, focused migrations.

Avoid giant migrations affecting unrelated modules.

A migration should be easy to:

- understand;
- test;
- review;
- debug;
- revert or compensate.

Do not delete old structures immediately when integrations may still depend on them.

Use deprecation/migration periods when necessary.

---

## 27. Feature flags

Consider feature flags for relevant high-impact additions such as:

- new tracking system;
- attribution dashboard;
- Google Ads synchronization;
- Meta conversions;
- automation engine changes;
- new AI behavior;
- internal chat.

Use existing feature flag infrastructure if present.

Do not introduce excessive feature-flag complexity for trivial changes.

---

## 28. Documentation

Keep code and documentation aligned.

Create or update documentation only when relevant.

Important project documents may include:

- `README.md`
- `docs/ARCHITECTURE.md`
- `docs/DATABASE.md`
- `docs/API.md`
- `docs/OPENAPI.yaml`
- `docs/N8N_INTEGRATION.md`
- `docs/WHATSAPP_PROVIDERS.md`
- `docs/TRACKING.md`
- `docs/ATTRIBUTION.md`
- `docs/GOOGLE_ADS_TRACKING.md`
- `docs/META_TRACKING.md`
- `docs/DASHBOARDS.md`
- `docs/AUTOMATIONS.md`
- `docs/AI_AGENT.md`
- `docs/PERMISSIONS.md`
- `docs/PRIVACY_AND_LGPD.md`
- `CHANGELOG.md`

Do not create duplicate documentation when an equivalent file already exists.

---

## 29. Initial project audit documents

Before the large evolution project begins, create or update as necessary:

### `docs/WACRM_AUDIT.md`
Document current WACRM architecture and capabilities.

### `docs/DATABASE_AUDIT.md`
Document existing database schema, relationships, indexes, RLS, migrations, functions, triggers, views, and reusable structures.

### `docs/WACRM_REUSE_MAP.md`
For every major domain classify:

- REUSE
- EXTEND
- REFACTOR
- CREATE

Include location, database structures, and proposed change.

### `docs/INTEGRATION_AUDIT.md`
Map WhatsApp, n8n, APIs, webhooks, Google, Meta, and other integrations.

### `docs/ARCHITECTURE_PROPOSAL.md`
Describe the architecture proposed AFTER studying the actual repository.

### `docs/PROJECT_PLAN.md`
Define the incremental implementation roadmap.

Do not stop merely because these documents are complete if the next implementation steps are safe and technically clear.

---

## 30. Implementation behavior

Do not only provide suggestions.

When asked to implement a feature in this repository, use the following loop:

INVESTIGATE  
→ PLAN  
→ IMPLEMENT  
→ TEST  
→ DOCUMENT  
→ CONTINUE

Do not repeatedly ask:

“Can I continue?”

Continue through safe, reversible steps.

If an external credential is missing:

1. search existing configuration;
2. inspect `.env.example` and related settings;
3. inspect referenced secret names;
4. implement everything that can safely be implemented without the secret;
5. clearly identify the remaining configuration needed.

Never invent credentials.

---

## 31. Communication with the user

Assume the user has limited technical knowledge.

At the end of each major phase explain:

### WHAT WAS DONE

### WHY IT WAS DONE

### FILES CHANGED

### DATABASE IMPACT

### HOW TO TEST

### WHAT THE USER MUST CONFIGURE

### POSSIBLE ERRORS

### HOW TO ROLLBACK

Use clear, practical language.

---

## 32. Definition of Done

A relevant change is complete only when:

- [ ] it satisfies the requested scope;
- [ ] existing structures were reused when possible;
- [ ] no duplicate architecture was introduced;
- [ ] unrelated modules were preserved;
- [ ] validation is adequate;
- [ ] permissions/security are adequate;
- [ ] database changes are migrated safely;
- [ ] relevant tests were run;
- [ ] regression risks were checked;
- [ ] logs show no relevant new errors;
- [ ] documentation was updated where necessary;
- [ ] rollback/recovery was considered;
- [ ] existing integrations remain compatible.

---

## 33. Permanent rule for all future requests

When the user says:

“Add X”

interpret it as:

INVESTIGATE X  
→ LOCATE THE CORRECT MODULE  
→ IDENTIFY DEPENDENCIES  
→ REUSE EXISTING STRUCTURES  
→ CHANGE THE MINIMUM NECESSARY  
→ TEST X  
→ TEST RELATED REGRESSIONS  
→ DOCUMENT THE CHANGE

Do not interpret:

“Add X”

as:

“Modernize the entire CRM.”

If an existing part of the system works and is outside the requested scope:

> PRESERVE IT.

---

## 34. Detailed functional requirements

The detailed functional requirements for:

- tracking;
- visitor/session attribution;
- WhatsApp;
- Meta Cloud API;
- Evolution;
- Z-API;
- n8n;
- AI;
- users;
- teams;
- permissions;
- Kanban;
- pipelines;
- deals;
- custom fields;
- tags;
- automations;
- internal chat;
- Google Ads;
- Meta CTWA;
- offline conversions;
- attribution;
- analytics;
- dashboards;
- conversation analysis;
- settings;
- security;
- end-to-end testing;

are defined in:

`PROJECT_REQUIREMENTS.md`

Read that document before implementing any related feature.

---

# FINAL PROJECT PRINCIPLE

The existing WACRM is the FOUNDATION.

Do not rebuild the foundation.

The project must evolve toward a system that is:

- reliable;
- auditable;
- extensible;
- API-first;
- data-driven;
- secure;
- scalable;
- easy to operate;

and, above all, able to preserve the relationship:

AD  
→ LEAD  
→ CONVERSATION  
→ OPPORTUNITY  
→ CONTRACT  
→ REVENUE

SEARCH FIRST.

REUSE FIRST.

EXTEND SECOND.

CREATE NEW ONLY WHEN NECESSARY.
