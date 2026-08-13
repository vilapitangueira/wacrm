import crypto from 'node:crypto'
import { NextResponse, after } from 'next/server'
import { decrypt } from '@/lib/whatsapp/encryption'
import {
  supabaseAdmin,
  resolveContactAndConversation,
  persistAndDispatchInboundMessage,
} from '@/lib/whatsapp/inbound-pipeline'
import {
  parseEvolutionMessagesUpsert,
  parseEvolutionConnectionUpdate,
  type EvolutionWebhookBody,
} from '@/lib/whatsapp/providers/evolution-webhook'

// See src/app/api/whatsapp/webhook/route.ts for why processing runs
// inside after() rather than before the response.
export const maxDuration = 60

/**
 * Per-account Evolution API webhook. `configId` (whatsapp_config.id) is
 * in the path because Evolution has no Meta-style phone_number_id to
 * globally match inbound events against — see docs/WHATSAPP_PROVIDERS.md.
 *
 * Auth: Evolution has no built-in request signing like Meta's
 * x-hub-signature-256, so we compare a shared secret (generated at
 * connect time, configured on the Evolution instance's webhook headers)
 * sent back in X-Webhook-Secret, constant-time.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ configId: string }> }
) {
  const { configId } = await params
  const secretHeader = request.headers.get('x-webhook-secret')

  const { data: config, error } = await supabaseAdmin()
    .from('whatsapp_config')
    .select('id, account_id, user_id, provider, evolution_webhook_secret, evolution_base_url, evolution_instance_name, evolution_api_key')
    .eq('id', configId)
    .eq('provider', 'evolution')
    .maybeSingle()

  if (error || !config) {
    console.error('[webhook/evolution] no matching config for id:', configId, error)
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  if (!config.evolution_webhook_secret || !secretHeader) {
    console.warn('[webhook/evolution] rejected request with missing secret')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let expectedSecret: string
  try {
    expectedSecret = decrypt(config.evolution_webhook_secret)
  } catch (err) {
    console.error('[webhook/evolution] failed to decrypt stored secret:', err)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const a = Buffer.from(secretHeader)
  const b = Buffer.from(expectedSecret)
  const secretMatches = a.length === b.length && crypto.timingSafeEqual(a, b)
  if (!secretMatches) {
    console.warn('[webhook/evolution] rejected request with invalid secret')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: EvolutionWebhookBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  after(async () => {
    try {
      await processEvolutionWebhook(body, {
        configId: config.id,
        accountId: config.account_id,
        configOwnerUserId: config.user_id,
      })
    } catch (err) {
      console.error('[webhook/evolution] processing failed:', err)
    }
  })

  return NextResponse.json({ status: 'received' }, { status: 200 })
}

async function processEvolutionWebhook(
  body: EvolutionWebhookBody,
  ctx: { configId: string; accountId: string; configOwnerUserId: string }
) {
  // Instance connect/disconnect — mirror onto whatsapp_config.status so
  // the settings UI's QR-polling flips to "connected" without the user
  // needing to click "test connection" (Evolution pushes this
  // proactively, unlike Meta).
  const connectionUpdate = parseEvolutionConnectionUpdate(body)
  if (connectionUpdate) {
    const update: Record<string, unknown> =
      connectionUpdate.state === 'open'
        ? { status: 'connected', connected_at: new Date().toISOString(), qr_code: null }
        : connectionUpdate.state === 'close'
          ? { status: 'disconnected' }
          : {}
    if (Object.keys(update).length > 0) {
      const { error } = await supabaseAdmin()
        .from('whatsapp_config')
        .update(update)
        .eq('id', ctx.configId)
      if (error) {
        console.error('[webhook/evolution] failed to update connection status:', error.message)
      }
    }
    return
  }

  const messages = parseEvolutionMessagesUpsert(body)
  for (const message of messages) {
    const thread = await resolveContactAndConversation({
      accountId: ctx.accountId,
      configOwnerUserId: ctx.configOwnerUserId,
      contactPhone: message.contactPhone,
      contactName: message.contactName,
      firstMessageText: message.contentText,
      // Evolution has no CTWA/ad-referral concept — Meta-only in Phase 1.
      referral: null,
    })
    if (!thread) continue

    const mediaUrl = message.hasMedia
      ? `/api/whatsapp/media/evolution/${ctx.configId}/${encodeURIComponent(message.providerMessageId)}`
      : null

    await persistAndDispatchInboundMessage({
      accountId: ctx.accountId,
      configOwnerUserId: ctx.configOwnerUserId,
      thread,
      providerMessageId: message.providerMessageId,
      timestampMs: message.timestampMs,
      contentType: message.contentType,
      contentText: message.contentText,
      mediaUrl,
    })
  }
}
