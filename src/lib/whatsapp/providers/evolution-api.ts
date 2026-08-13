/**
 * Evolution API helpers (self-hosted WhatsApp gateway, Baileys-based,
 * QR-code pairing — no Meta Business Manager required).
 *
 * Mirrors the shape of `../meta-api.ts`: every function takes a single
 * named-options object (`baseUrl` + `instanceName` + `apiKey` first),
 * throws a plain `Error` on a non-2xx response, and returns a small
 * normalized result. Endpoint paths follow Evolution API v2's REST
 * surface (https://doc.evolution-api.com) — verify against the target
 * instance's own Swagger docs (`{baseUrl}/docs` or its bundled manager)
 * before relying on this in production, since the surface has shifted
 * across major versions.
 */

export interface EvolutionSendResult {
  messageId: string
}

interface EvolutionErrorResponse {
  message?: string | string[]
  error?: string
  response?: { message?: string | string[] }
}

async function throwEvolutionError(response: Response, fallback: string): Promise<never> {
  let message = fallback
  try {
    const data = (await response.json()) as EvolutionErrorResponse
    const raw = data.response?.message ?? data.message ?? data.error
    if (raw) message = Array.isArray(raw) ? raw.join('; ') : raw
  } catch {
    // response body wasn't JSON — keep the fallback
  }
  throw new Error(message)
}

function headers(apiKey: string): Record<string, string> {
  return { 'Content-Type': 'application/json', apikey: apiKey }
}

// ============================================================
// Instance lifecycle (connect via QR code)
// ============================================================

export interface CreateInstanceArgs {
  baseUrl: string
  /**
   * The API key the user entered in Settings. Self-hosted Evolution
   * instances are commonly configured with a single AUTHENTICATION_API_KEY
   * that doubles as both the global key (create) and every instance's
   * own key (send/connect) — we ask the user for one key and use it for
   * both. If their instance instead issues per-instance keys, they'd
   * enter the global key here to create + connect, matching Evolution's
   * own manager UI flow.
   */
  apiKey: string
  instanceName: string
}

export interface CreateInstanceResult {
  /** Base64 PNG QR code, when Evolution returns one inline on create. */
  qrCode: string | null
}

/**
 * Create a new Evolution instance. If the instance already exists,
 * callers should fall back to `connectInstance` instead — Evolution
 * returns a 403/409-class error on a duplicate name.
 */
export async function createInstance(args: CreateInstanceArgs): Promise<CreateInstanceResult> {
  const { baseUrl, instanceName, apiKey } = args
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/instance/create`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({
      instanceName,
      qrcode: true,
      integration: 'WHATSAPP-BAILEYS',
    }),
  })
  if (!response.ok) {
    await throwEvolutionError(response, `Evolution API error: ${response.status}`)
  }
  const data = await response.json()
  const qrCode = data?.qrcode?.base64 ?? data?.qrcode?.code ?? null
  return { qrCode }
}

export interface ConnectInstanceArgs {
  baseUrl: string
  apiKey: string
  instanceName: string
}

export interface ConnectInstanceResult {
  qrCode: string | null
}

/**
 * Request a fresh QR code for an existing (disconnected) instance.
 */
export async function connectInstance(args: ConnectInstanceArgs): Promise<ConnectInstanceResult> {
  const { baseUrl, apiKey, instanceName } = args
  const response = await fetch(
    `${baseUrl.replace(/\/$/, '')}/instance/connect/${encodeURIComponent(instanceName)}`,
    { headers: headers(apiKey) },
  )
  if (!response.ok) {
    await throwEvolutionError(response, `Evolution API error: ${response.status}`)
  }
  const data = await response.json()
  const qrCode = data?.base64 ?? data?.qrcode?.base64 ?? null
  return { qrCode }
}

export interface GetConnectionStateArgs {
  baseUrl: string
  apiKey: string
  instanceName: string
}

export type EvolutionConnectionState = 'open' | 'connecting' | 'close'

/**
 * Poll the instance's current connection state. `open` = paired and
 * ready to send/receive; `close` = disconnected/logged out;
 * `connecting` = QR shown, waiting for the phone to scan it.
 */
export async function getConnectionState(
  args: GetConnectionStateArgs,
): Promise<EvolutionConnectionState> {
  const { baseUrl, apiKey, instanceName } = args
  const response = await fetch(
    `${baseUrl.replace(/\/$/, '')}/instance/connectionState/${encodeURIComponent(instanceName)}`,
    { headers: headers(apiKey) },
  )
  if (!response.ok) {
    await throwEvolutionError(response, `Evolution API error: ${response.status}`)
  }
  const data = await response.json()
  const state = data?.instance?.state ?? data?.state
  return state === 'open' || state === 'connecting' ? state : 'close'
}

export interface SetWebhookArgs {
  baseUrl: string
  apiKey: string
  instanceName: string
  webhookUrl: string
  /** Header value Evolution should send back with every event — compared against `evolution_webhook_secret`. */
  webhookSecret: string
}

/**
 * Configure the instance's webhook to POST MESSAGES_UPSERT and
 * CONNECTION_UPDATE events to our route, with a shared-secret header
 * for authentication (Evolution has no built-in request signing like
 * Meta's x-hub-signature-256). Best-effort — the settings UI also
 * shows the URL/secret for the user to paste manually as a fallback,
 * since exact field names vary across Evolution API versions.
 */
export async function setWebhook(args: SetWebhookArgs): Promise<void> {
  const { baseUrl, apiKey, instanceName, webhookUrl, webhookSecret } = args
  const response = await fetch(
    `${baseUrl.replace(/\/$/, '')}/webhook/set/${encodeURIComponent(instanceName)}`,
    {
      method: 'POST',
      headers: headers(apiKey),
      body: JSON.stringify({
        webhook: {
          enabled: true,
          url: webhookUrl,
          headers: { 'X-Webhook-Secret': webhookSecret },
          events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'],
        },
      }),
    },
  )
  if (!response.ok) {
    await throwEvolutionError(response, `Evolution API error: ${response.status}`)
  }
}

// ============================================================
// Sending
// ============================================================

export interface SendTextMessageArgs {
  baseUrl: string
  apiKey: string
  instanceName: string
  /** E.164-ish digits, no leading +. Evolution appends its own JID suffix. */
  to: string
  text: string
}

export async function sendTextMessage(args: SendTextMessageArgs): Promise<EvolutionSendResult> {
  const { baseUrl, apiKey, instanceName, to, text } = args
  const response = await fetch(
    `${baseUrl.replace(/\/$/, '')}/message/sendText/${encodeURIComponent(instanceName)}`,
    {
      method: 'POST',
      headers: headers(apiKey),
      body: JSON.stringify({ number: to, text }),
    },
  )
  if (!response.ok) {
    await throwEvolutionError(response, `Evolution API error: ${response.status}`)
  }
  const data = await response.json()
  const messageId = data?.key?.id ?? data?.message?.key?.id
  if (!messageId) throw new Error('Evolution API accepted the send but returned no message id.')
  return { messageId }
}

export type EvolutionMediaKind = 'image' | 'video' | 'document' | 'audio'

export interface SendMediaMessageArgs {
  baseUrl: string
  apiKey: string
  instanceName: string
  to: string
  kind: EvolutionMediaKind
  /** Public URL Evolution fetches at send time. */
  link: string
  caption?: string
  filename?: string
}

/**
 * Send an image, video, document, or audio (voice note) via a public
 * URL. `audio` is routed to Evolution's dedicated WhatsApp-audio
 * endpoint so it renders as a playable voice note, same intent as
 * Meta's audio special-case in meta-api.ts.
 */
export async function sendMediaMessage(args: SendMediaMessageArgs): Promise<EvolutionSendResult> {
  const { baseUrl, apiKey, instanceName, to, kind, link, caption, filename } = args
  if (!link) throw new Error('sendMediaMessage requires a link.')

  const isAudio = kind === 'audio'
  const path = isAudio ? 'sendWhatsAppAudio' : 'sendMedia'
  const body: Record<string, unknown> = isAudio
    ? { number: to, audio: link }
    : {
        number: to,
        mediatype: kind,
        media: link,
        ...(caption ? { caption } : {}),
        ...(kind === 'document' && filename ? { fileName: filename } : {}),
      }

  const response = await fetch(
    `${baseUrl.replace(/\/$/, '')}/message/${path}/${encodeURIComponent(instanceName)}`,
    { method: 'POST', headers: headers(apiKey), body: JSON.stringify(body) },
  )
  if (!response.ok) {
    await throwEvolutionError(response, `Evolution API error: ${response.status}`)
  }
  const data = await response.json()
  const messageId = data?.key?.id ?? data?.message?.key?.id
  if (!messageId) throw new Error('Evolution API accepted the send but returned no message id.')
  return { messageId }
}

// ============================================================
// Inbound media
// ============================================================

export interface GetMediaBase64Args {
  baseUrl: string
  apiKey: string
  instanceName: string
  /** The inbound message's own key.id, whose media we want to fetch. */
  messageId: string
}

/**
 * Resolve an inbound media message to its base64 bytes + MIME type via
 * Evolution's chat-scoped media endpoint.
 */
export async function getMediaBase64(
  args: GetMediaBase64Args,
): Promise<{ base64: string; mimeType: string }> {
  const { baseUrl, apiKey, instanceName, messageId } = args
  const response = await fetch(
    `${baseUrl.replace(/\/$/, '')}/chat/getBase64FromMediaMessage/${encodeURIComponent(instanceName)}`,
    {
      method: 'POST',
      headers: headers(apiKey),
      body: JSON.stringify({ message: { key: { id: messageId } } }),
    },
  )
  if (!response.ok) {
    await throwEvolutionError(response, `Evolution media fetch failed: ${response.status}`)
  }
  const data = await response.json()
  if (!data?.base64) throw new Error('Evolution API did not return media base64.')
  return { base64: data.base64, mimeType: data.mimetype || 'application/octet-stream' }
}
