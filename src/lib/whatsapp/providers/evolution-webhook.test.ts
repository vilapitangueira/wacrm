import { describe, it, expect } from 'vitest'
import { parseEvolutionMessagesUpsert, parseEvolutionConnectionUpdate } from './evolution-webhook'

describe('parseEvolutionMessagesUpsert', () => {
  it('parses a single inbound text message', () => {
    const body = {
      event: 'messages.upsert',
      instance: 'wacrm-main',
      data: {
        key: { id: 'ABC123', remoteJid: '5511999999999@s.whatsapp.net', fromMe: false },
        pushName: 'Ada',
        messageTimestamp: 1700000000,
        message: { conversation: 'hello' },
      },
    }
    const out = parseEvolutionMessagesUpsert(body)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({
      contactPhone: '5511999999999',
      contactName: 'Ada',
      providerMessageId: 'ABC123',
      contentType: 'text',
      contentText: 'hello',
      hasMedia: false,
    })
    expect(out[0].timestampMs).toBe(1700000000 * 1000)
  })

  it('parses a batch of messages under data.messages', () => {
    const body = {
      event: 'messages.upsert',
      data: {
        messages: [
          {
            key: { id: 'M1', remoteJid: '111@s.whatsapp.net', fromMe: false },
            message: { conversation: 'one' },
          },
          {
            key: { id: 'M2', remoteJid: '222@s.whatsapp.net', fromMe: false },
            message: { extendedTextMessage: { text: 'two' } },
          },
        ],
      },
    }
    const out = parseEvolutionMessagesUpsert(body)
    expect(out.map((m) => m.providerMessageId)).toEqual(['M1', 'M2'])
    expect(out[1].contentText).toBe('two')
  })

  it('skips messages we sent ourselves (fromMe)', () => {
    const body = {
      event: 'messages.upsert',
      data: {
        key: { id: 'ECHO1', remoteJid: '111@s.whatsapp.net', fromMe: true },
        message: { conversation: 'echo' },
      },
    }
    expect(parseEvolutionMessagesUpsert(body)).toHaveLength(0)
  })

  it('parses image/video/document/audio messages with caption + mimetype', () => {
    const mk = (message: Record<string, unknown>) => ({
      event: 'messages.upsert',
      data: {
        key: { id: 'X1', remoteJid: '111@s.whatsapp.net', fromMe: false },
        message,
      },
    })

    expect(parseEvolutionMessagesUpsert(mk({ imageMessage: { caption: 'pic', mimetype: 'image/jpeg' } }))[0]).toMatchObject({
      contentType: 'image',
      contentText: 'pic',
      hasMedia: true,
      mediaMimeType: 'image/jpeg',
    })
    expect(parseEvolutionMessagesUpsert(mk({ documentMessage: { fileName: 'doc.pdf', mimetype: 'application/pdf' } }))[0]).toMatchObject({
      contentType: 'document',
      contentText: 'doc.pdf',
      hasMedia: true,
    })
    expect(parseEvolutionMessagesUpsert(mk({ audioMessage: { mimetype: 'audio/ogg' } }))[0]).toMatchObject({
      contentType: 'audio',
      contentText: null,
      hasMedia: true,
    })
  })

  it('ignores unsupported message kinds (e.g. no recognizable payload)', () => {
    const body = {
      event: 'messages.upsert',
      data: {
        key: { id: 'U1', remoteJid: '111@s.whatsapp.net', fromMe: false },
        message: { locationMessage: { degreesLatitude: 1, degreesLongitude: 2 } },
      },
    }
    expect(parseEvolutionMessagesUpsert(body)).toHaveLength(0)
  })

  it('returns empty for a non-messages.upsert event', () => {
    const body = { event: 'connection.update', data: { state: 'open' } }
    expect(parseEvolutionMessagesUpsert(body)).toHaveLength(0)
  })

  it('drops a message with no remoteJid (cannot resolve a contact)', () => {
    const body = {
      event: 'messages.upsert',
      data: {
        key: { id: 'NOJID' },
        message: { conversation: 'hi' },
      },
    }
    expect(parseEvolutionMessagesUpsert(body)).toHaveLength(0)
  })
})

describe('parseEvolutionConnectionUpdate', () => {
  it('parses an open state', () => {
    expect(parseEvolutionConnectionUpdate({ event: 'connection.update', data: { state: 'open' } })).toEqual({
      state: 'open',
    })
  })

  it('parses a close state', () => {
    expect(parseEvolutionConnectionUpdate({ event: 'connection.update', data: { state: 'close' } })).toEqual({
      state: 'close',
    })
  })

  it('returns null for an unrecognized state value', () => {
    expect(parseEvolutionConnectionUpdate({ event: 'connection.update', data: { state: 'bogus' } })).toBeNull()
  })

  it('returns null for a non-connection.update event', () => {
    expect(parseEvolutionConnectionUpdate({ event: 'messages.upsert', data: { state: 'open' } })).toBeNull()
  })
})
