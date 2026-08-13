/**
 * Parses Evolution API's inbound webhook payloads into the
 * provider-agnostic `NormalizedInboundMessage` shape consumed by
 * `src/lib/whatsapp/inbound-pipeline.ts`.
 *
 * Evolution wraps Baileys' `proto.IWebMessageInfo` objects. The exact
 * envelope has shifted across Evolution API versions — this parser
 * accepts the two shapes seen across current major versions (a single
 * message under `data`, or an array under `data.messages`) and should
 * be verified against the target instance's actual payloads (Evolution
 * ships a webhook payload log / test-send in its manager UI) before
 * relying on it in production.
 */

export interface EvolutionWebhookBody {
  event?: string
  instance?: string
  data?: unknown
}

interface BaileysKey {
  id?: string
  remoteJid?: string
  fromMe?: boolean
}

interface BaileysMessage {
  key?: BaileysKey
  pushName?: string
  messageTimestamp?: number | string
  message?: {
    conversation?: string
    extendedTextMessage?: { text?: string }
    imageMessage?: { caption?: string; mimetype?: string }
    videoMessage?: { caption?: string; mimetype?: string }
    documentMessage?: { caption?: string; mimetype?: string; fileName?: string }
    audioMessage?: { mimetype?: string }
  }
}

export interface ParsedEvolutionMessage {
  /** Digits-only sender phone, extracted from the JID (e.g. "5511999999999@s.whatsapp.net"). */
  contactPhone: string
  contactName: string
  providerMessageId: string
  timestampMs: number
  contentType: 'text' | 'image' | 'video' | 'document' | 'audio'
  contentText: string | null
  /** True when this event has a media payload to resolve via getMediaBase64. */
  hasMedia: boolean
  mediaMimeType: string | null
}

function jidToPhone(jid: string | undefined): string {
  if (!jid) return ''
  return jid.split('@')[0].replace(/\D/g, '')
}

/**
 * Extract the individual Baileys message objects from a webhook body,
 * regardless of whether Evolution sent one message or a batch.
 */
function extractMessages(body: EvolutionWebhookBody): BaileysMessage[] {
  const data = body.data as
    | BaileysMessage
    | { messages?: BaileysMessage[] }
    | undefined
  if (!data) return []
  if (Array.isArray((data as { messages?: BaileysMessage[] }).messages)) {
    return (data as { messages: BaileysMessage[] }).messages
  }
  if ((data as BaileysMessage).key) {
    return [data as BaileysMessage]
  }
  return []
}

/**
 * Parse a `messages.upsert` webhook body into normalized messages.
 * Filters out messages we sent ourselves (`key.fromMe`) — those are
 * delivery echoes, not inbound customer messages.
 */
export function parseEvolutionMessagesUpsert(body: EvolutionWebhookBody): ParsedEvolutionMessage[] {
  if (body.event && body.event.toLowerCase() !== 'messages.upsert') return []

  const out: ParsedEvolutionMessage[] = []
  for (const msg of extractMessages(body)) {
    if (!msg.key?.id || msg.key.fromMe) continue

    const contactPhone = jidToPhone(msg.key.remoteJid)
    if (!contactPhone) continue

    const timestampMs = msg.messageTimestamp
      ? Number(msg.messageTimestamp) * 1000
      : Date.now()

    const m = msg.message ?? {}
    if (m.conversation || m.extendedTextMessage?.text) {
      out.push({
        contactPhone,
        contactName: msg.pushName || contactPhone,
        providerMessageId: msg.key.id,
        timestampMs,
        contentType: 'text',
        contentText: m.conversation || m.extendedTextMessage?.text || null,
        hasMedia: false,
        mediaMimeType: null,
      })
    } else if (m.imageMessage) {
      out.push({
        contactPhone,
        contactName: msg.pushName || contactPhone,
        providerMessageId: msg.key.id,
        timestampMs,
        contentType: 'image',
        contentText: m.imageMessage.caption || null,
        hasMedia: true,
        mediaMimeType: m.imageMessage.mimetype || null,
      })
    } else if (m.videoMessage) {
      out.push({
        contactPhone,
        contactName: msg.pushName || contactPhone,
        providerMessageId: msg.key.id,
        timestampMs,
        contentType: 'video',
        contentText: m.videoMessage.caption || null,
        hasMedia: true,
        mediaMimeType: m.videoMessage.mimetype || null,
      })
    } else if (m.documentMessage) {
      out.push({
        contactPhone,
        contactName: msg.pushName || contactPhone,
        providerMessageId: msg.key.id,
        timestampMs,
        contentType: 'document',
        contentText: m.documentMessage.caption || m.documentMessage.fileName || null,
        hasMedia: true,
        mediaMimeType: m.documentMessage.mimetype || null,
      })
    } else if (m.audioMessage) {
      out.push({
        contactPhone,
        contactName: msg.pushName || contactPhone,
        providerMessageId: msg.key.id,
        timestampMs,
        contentType: 'audio',
        contentText: null,
        hasMedia: true,
        mediaMimeType: m.audioMessage.mimetype || null,
      })
    }
    // Unsupported message kinds (location, sticker, reaction, poll, ...)
    // are silently skipped in Phase 1 — see docs/WHATSAPP_PROVIDERS.md.
  }
  return out
}

export interface ParsedConnectionUpdate {
  state: 'open' | 'connecting' | 'close'
}

/**
 * Parse a `connection.update` webhook body into the instance's new
 * connection state, or null if the payload doesn't carry one.
 */
export function parseEvolutionConnectionUpdate(
  body: EvolutionWebhookBody,
): ParsedConnectionUpdate | null {
  if (body.event && body.event.toLowerCase() !== 'connection.update') return null
  const data = body.data as { state?: string } | undefined
  const state = data?.state
  if (state === 'open' || state === 'connecting' || state === 'close') {
    return { state }
  }
  return null
}
