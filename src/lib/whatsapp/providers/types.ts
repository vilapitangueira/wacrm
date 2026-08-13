/**
 * Provider-agnostic send interface — modeled on the dispatch pattern in
 * `src/lib/ai/providers/` (see `generateReply` in `src/lib/ai/generate.ts`).
 * `send-message.ts` branches on `whatsapp_config.provider` and calls the
 * matching adapter (`./meta.ts` or `./evolution-api.ts`) through this
 * shape, so the send core doesn't need to know each provider's wire
 * format.
 */

export type WhatsappProvider = 'meta' | 'evolution'

export interface SendTextArgs {
  to: string
  text: string
  /** Provider's own id of the message being replied to (quote preview). Meta-only in Phase 1. */
  contextMessageId?: string
}

export type MediaKind = 'image' | 'video' | 'document' | 'audio'

export interface SendMediaArgs {
  to: string
  kind: MediaKind
  link: string
  caption?: string
  filename?: string
  contextMessageId?: string
}

export interface SendResult {
  /** Provider's own message id (Meta's wamid, Evolution's key.id). */
  messageId: string
}
