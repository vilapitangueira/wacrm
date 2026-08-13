// ============================================================
// Provider-agnostic tail of inbound WhatsApp message processing.
//
// Extracted from the Meta webhook route (src/app/api/whatsapp/webhook/
// route.ts) so a second provider (Evolution API — see
// src/app/api/whatsapp/webhook/evolution/[configId]/route.ts) can reuse
// the exact same contact/conversation resolution, idempotent message
// persistence, automations/flows/AI-reply dispatch, and outbound
// webhook fan-out, instead of re-implementing (and inevitably drifting
// from) that logic a second time.
//
// Split into two entry points because Meta's reaction handling needs
// the resolved contact/conversation BEFORE deciding whether there's a
// message to persist at all:
//   1. `resolveContactAndConversation` — find-or-create both rows,
//      fire `conversation.created`, capture attribution on first
//      appearance. Callers branch here (e.g. reactions short-circuit).
//   2. `persistAndDispatchInboundMessage` — idempotent message insert,
//      conversation bump, reopen, broadcast-reply flag, flow dispatch,
//      automations dispatch, AI auto-reply, `message.received` webhook.
//
// What stays OUT of this module, by design:
//   - Provider-specific payload parsing (Meta's `WhatsAppMessage` shape
//     vs Evolution's Baileys `proto.IWebMessageInfo` shape).
//   - Reactions and swipe-reply context resolution — Meta-only in
//     Phase 1; the Meta route calls step 1, checks for a reaction
//     itself, and only calls step 2 for actual messages.
// ============================================================

import { createClient } from '@supabase/supabase-js'
import { findExistingContact, isUniqueViolation } from '@/lib/contacts/dedupe'
import { reopenClosedConversation } from '@/lib/conversations/reopen'
import { runAutomationsForTrigger } from '@/lib/automations/engine'
import { dispatchInboundToFlows } from '@/lib/flows/engine'
import { dispatchInboundToAiReply } from '@/lib/ai/auto-reply'
import { dispatchWebhookEvent } from '@/lib/webhooks/deliver'
import { resolveClickAttribution, recordContactAttribution } from '@/lib/tracking/attribution'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _adminClient: any = null
export function supabaseAdmin() {
  if (!_adminClient) {
    _adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
  }
  return _adminClient
}

// The messages.content_type CHECK constraint (migration 010) allows:
//   text, image, document, audio, video, location, template, interactive
export const ALLOWED_CONTENT_TYPES = new Set([
  'text', 'image', 'document', 'audio', 'video',
  'location', 'template', 'interactive',
])

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ContactRow = any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ConversationRow = any

interface ContactOutcome {
  contact: ContactRow
  wasCreated: boolean
}

/**
 * Find a contact by phone within the account, or create one. Shared by
 * every provider's inbound path so "same phone number" dedup logic
 * (findExistingContact) never diverges between them.
 */
export async function findOrCreateContact(
  accountId: string,
  configOwnerUserId: string,
  phone: string,
  name: string
): Promise<ContactOutcome | null> {
  const existingContact = await findExistingContact(supabaseAdmin(), accountId, phone)

  if (existingContact) {
    if (name && name !== existingContact.name) {
      await supabaseAdmin()
        .from('contacts')
        .update({ name, updated_at: new Date().toISOString() })
        .eq('id', existingContact.id)
    }
    return { contact: existingContact, wasCreated: false }
  }

  const { data: newContact, error: createError } = await supabaseAdmin()
    .from('contacts')
    .insert({
      account_id: accountId,
      user_id: configOwnerUserId,
      phone,
      name: name || phone,
    })
    .select()
    .single()

  if (createError) {
    if (isUniqueViolation(createError)) {
      const raced = await findExistingContact(supabaseAdmin(), accountId, phone)
      if (raced) return { contact: raced, wasCreated: false }
    }
    console.error('Error creating contact:', createError)
    return null
  }

  return { contact: newContact, wasCreated: true }
}

/**
 * Find the account's open-ended conversation with a contact, or create
 * one. Oldest-first + single row (not `.single()`) so pre-existing
 * duplicates converge on the canonical survivor instead of erroring.
 */
export async function findOrCreateConversation(
  accountId: string,
  configOwnerUserId: string,
  contactId: string,
): Promise<{ conversation: ConversationRow; created: boolean } | null> {
  const { data: existingRows, error: findError } = await supabaseAdmin()
    .from('conversations')
    .select('*')
    .eq('account_id', accountId)
    .eq('contact_id', contactId)
    .order('created_at', { ascending: true })
    .limit(1)

  if (findError) {
    console.error('Error finding conversation:', findError)
    return null
  }

  if (existingRows && existingRows.length > 0) {
    return { conversation: existingRows[0], created: false }
  }

  const { data: newConv, error: createError } = await supabaseAdmin()
    .from('conversations')
    .insert({ account_id: accountId, user_id: configOwnerUserId, contact_id: contactId })
    .select()
    .single()

  if (createError) {
    if (isUniqueViolation(createError)) {
      const { data: raced } = await supabaseAdmin()
        .from('conversations')
        .select('*')
        .eq('account_id', accountId)
        .eq('contact_id', contactId)
        .order('created_at', { ascending: true })
        .limit(1)
      if (raced && raced.length > 0) {
        return { conversation: raced[0], created: false }
      }
    }
    console.error('Error creating conversation:', createError)
    return null
  }

  return { conversation: newConv, created: true }
}

/**
 * Resolve a provider's own message id into our internal `messages.id`,
 * scoped to one conversation. Used for swipe-reply context and reaction
 * targets. A miss (null) is expected and fine — the parent predates
 * this CRM install or was never persisted.
 */
export async function lookupInternalIdByProviderMessageId(
  providerMessageId: string,
  conversationId: string
): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from('messages')
    .select('id')
    .eq('message_id', providerMessageId)
    .eq('conversation_id', conversationId)
    .maybeSingle()
  if (error) {
    console.error('[inbound-pipeline] lookupInternalIdByProviderMessageId failed:', error.message)
    return null
  }
  return data?.id ?? null
}

/**
 * If the contact is on a still-unreplied broadcast_recipients row, flip
 * it to `replied`. Best-effort — failures must not break the main
 * inbound flow.
 */
export async function flagBroadcastReplyIfAny(accountId: string, contactId: string) {
  try {
    const { data: recs, error } = await supabaseAdmin()
      .from('broadcast_recipients')
      .select('id, status, broadcast_id, broadcasts!inner(account_id)')
      .eq('contact_id', contactId)
      .eq('broadcasts.account_id', accountId)
      .in('status', ['sent', 'delivered', 'read'])
      .order('created_at', { ascending: false })
      .limit(1)

    if (error || !recs || recs.length === 0) return

    const row = recs[0]
    const { error: updErr } = await supabaseAdmin()
      .from('broadcast_recipients')
      .update({ status: 'replied', replied_at: new Date().toISOString() })
      .eq('id', row.id)

    if (updErr) {
      console.error('Error marking broadcast recipient replied:', updErr)
    }
  } catch (err) {
    console.error('flagBroadcastReplyIfAny failed:', err)
  }
}

export interface ResolvedThread {
  contact: ContactRow
  contactWasCreated: boolean
  conversation: ConversationRow
  conversationWasCreated: boolean
}

/**
 * Step 1: find-or-create the contact + conversation, fire
 * `conversation.created` when the thread was just opened, and capture
 * click/CTWA attribution on first appearance. Every provider's inbound
 * path calls this first — Meta branches on the result to short-circuit
 * reactions before step 2; Evolution (Phase 1: no reactions) calls
 * straight through to `persistAndDispatchInboundMessage`.
 */
export async function resolveContactAndConversation(params: {
  accountId: string
  configOwnerUserId: string
  contactPhone: string
  contactName: string
  /** First-touch text, used for tracking-link attribution matching. */
  firstMessageText?: string | null
  /** CTWA/ad referral payload — Meta-only in Phase 1. */
  referral?: Record<string, unknown> | null
}): Promise<ResolvedThread | null> {
  const { accountId, configOwnerUserId, contactPhone, contactName, firstMessageText, referral = null } = params

  const contactOutcome = await findOrCreateContact(accountId, configOwnerUserId, contactPhone, contactName)
  if (!contactOutcome) return null
  const contactRecord = contactOutcome.contact

  const convResult = await findOrCreateConversation(accountId, configOwnerUserId, contactRecord.id)
  if (!convResult) return null
  const conversation = convResult.conversation

  if (convResult.created) {
    await dispatchWebhookEvent(supabaseAdmin(), accountId, 'conversation.created', {
      conversation_id: conversation.id,
      contact_id: contactRecord.id,
    })
  }

  // Tracking / attribution — best-effort, non-blocking (CLAUDE.md §13).
  // Only attempted on first appearance so contact_attribution's
  // "written once" guarantee isn't racing repeated lookups.
  if (contactOutcome.wasCreated || convResult.created) {
    try {
      const chain = await resolveClickAttribution(supabaseAdmin(), accountId, firstMessageText ?? undefined)
      const ctwaClid = (referral?.ctwa_clid as string | undefined) ?? null
      if (chain || ctwaClid) {
        await recordContactAttribution(supabaseAdmin(), {
          accountId,
          contactId: contactRecord.id,
          chain,
          ctwaClid,
          ctwaReferral: referral ?? null,
        })
        await dispatchWebhookEvent(supabaseAdmin(), accountId, 'lead.attributed', {
          contact_id: contactRecord.id,
          conversation_id: conversation.id,
          source: chain ? 'tracking_link' : 'ctwa',
        })
      }
      if (referral) {
        await supabaseAdmin()
          .from('conversations')
          .update({
            ctwa_clid: (referral.ctwa_clid as string | undefined) ?? null,
            ad_referral: referral,
          })
          .eq('id', conversation.id)
      }
    } catch (err) {
      console.error('[module=tracking] attribution capture failed:', err)
    }
  }

  return {
    contact: contactRecord,
    contactWasCreated: contactOutcome.wasCreated,
    conversation,
    conversationWasCreated: convResult.created,
  }
}

/**
 * Step 2: persist an inbound message against an already-resolved
 * thread and run the full downstream pipeline — idempotent insert,
 * conversation bump, reopen, broadcast-reply flag, flow dispatch,
 * automations dispatch, AI auto-reply, and the `message.received`
 * outbound webhook.
 */
export async function persistAndDispatchInboundMessage(params: {
  accountId: string
  configOwnerUserId: string
  thread: ResolvedThread
  providerMessageId: string
  timestampMs: number
  contentType: string
  contentText: string | null
  mediaUrl: string | null
  /** Interactive button/list tap id — Meta-only in Phase 1. */
  interactiveReplyId?: string | null
  /** Swipe-reply parent, already resolved to our internal id. */
  replyToInternalId?: string | null
}): Promise<void> {
  const {
    accountId,
    configOwnerUserId,
    thread,
    providerMessageId,
    timestampMs,
    contentText,
    mediaUrl,
    interactiveReplyId = null,
    replyToInternalId = null,
  } = params
  const { contact: contactRecord, contactWasCreated, conversation } = thread

  const contentType = ALLOWED_CONTENT_TYPES.has(params.contentType) ? params.contentType : 'text'

  const { count: priorCustomerMsgCount } = await supabaseAdmin()
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversation.id)
    .eq('sender_type', 'customer')
  const isFirstInboundMessage = (priorCustomerMsgCount ?? 0) === 0

  // Idempotent insert — a webhook delivery can replay the same provider
  // message id (retry, at-least-once delivery). The unique index on
  // (conversation_id, message_id) makes a replay conflict;
  // `ignoreDuplicates` turns that into ON CONFLICT DO NOTHING, and the
  // `.select()` returns the row ONLY on a genuine first insert.
  const { data: insertedRows, error: msgError } = await supabaseAdmin()
    .from('messages')
    .upsert(
      {
        conversation_id: conversation.id,
        sender_type: 'customer',
        content_type: contentType,
        content_text: contentText,
        media_url: mediaUrl,
        message_id: providerMessageId,
        status: 'delivered',
        created_at: new Date(timestampMs).toISOString(),
        reply_to_message_id: replyToInternalId,
        interactive_reply_id: interactiveReplyId,
      },
      { onConflict: 'conversation_id,message_id', ignoreDuplicates: true }
    )
    .select('id')

  if (msgError) {
    console.error('Error inserting message:', msgError)
    return
  }

  if (!insertedRows || insertedRows.length === 0) {
    console.info(
      '[inbound-pipeline] duplicate inbound message ignored (idempotent replay):',
      providerMessageId
    )
    return
  }

  const { error: convError } = await supabaseAdmin().rpc('bump_conversation_on_inbound', {
    p_conversation_id: conversation.id,
    p_last_message_text: contentText || `[${contentType}]`,
  })
  if (convError) {
    console.error('Error updating conversation:', convError)
  }

  await reopenClosedConversation(supabaseAdmin(), conversation)
  await flagBroadcastReplyIfAny(accountId, contactRecord.id)

  const flowResult = await dispatchInboundToFlows({
    accountId,
    userId: configOwnerUserId,
    contactId: contactRecord.id,
    conversationId: conversation.id,
    message: interactiveReplyId
      ? {
          kind: 'interactive_reply',
          reply_id: interactiveReplyId,
          reply_title: contentText ?? '',
          meta_message_id: providerMessageId,
        }
      : {
          kind: 'text',
          text: contentText ?? '',
          meta_message_id: providerMessageId,
        },
    isFirstInboundMessage,
  })
  const flowConsumed = flowResult.consumed

  const inboundText = contentText ?? ''
  const automationTriggers: (
    | 'new_contact_created'
    | 'first_inbound_message'
    | 'new_message_received'
    | 'keyword_match'
    | 'interactive_reply'
  )[] = []
  if (!flowConsumed) {
    automationTriggers.push('new_message_received', 'keyword_match')
    if (interactiveReplyId) {
      automationTriggers.push('interactive_reply')
    }
  }
  if (contactWasCreated) automationTriggers.unshift('new_contact_created')
  if (isFirstInboundMessage) automationTriggers.unshift('first_inbound_message')

  for (const triggerType of automationTriggers) {
    await runAutomationsForTrigger({
      accountId,
      triggerType,
      contactId: contactRecord.id,
      context: {
        message_text: inboundText,
        conversation_id: conversation.id,
        interactive_reply_id: interactiveReplyId ?? undefined,
      },
    }).catch((err) => console.error('[automations] dispatch failed:', err))
  }

  if (!flowConsumed && !interactiveReplyId && inboundText.trim()) {
    await dispatchInboundToAiReply({
      accountId,
      conversationId: conversation.id,
      contactId: contactRecord.id,
      configOwnerUserId,
    })
  }

  await dispatchWebhookEvent(supabaseAdmin(), accountId, 'message.received', {
    conversation_id: conversation.id,
    contact_id: contactRecord.id,
    whatsapp_message_id: providerMessageId,
    content_type: contentType,
    text: contentText,
  })
}
