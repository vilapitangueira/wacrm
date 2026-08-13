/**
 * Thin adapter from the provider-agnostic send interface (./types.ts)
 * onto the existing Meta Cloud API helpers (../meta-api.ts). No
 * behavior change — this only exists so `send-message.ts` can dispatch
 * on `provider` without special-casing Meta's argument shape.
 */

import {
  sendTextMessage as metaSendTextMessage,
  sendMediaMessage as metaSendMediaMessage,
} from '../meta-api'
import type { SendTextArgs, SendMediaArgs, SendResult } from './types'

export interface MetaCredentials {
  phoneNumberId: string
  accessToken: string
}

export async function sendTextMessage(
  creds: MetaCredentials,
  args: SendTextArgs,
): Promise<SendResult> {
  return metaSendTextMessage({
    phoneNumberId: creds.phoneNumberId,
    accessToken: creds.accessToken,
    to: args.to,
    text: args.text,
    contextMessageId: args.contextMessageId,
  })
}

export async function sendMediaMessage(
  creds: MetaCredentials,
  args: SendMediaArgs,
): Promise<SendResult> {
  return metaSendMediaMessage({
    phoneNumberId: creds.phoneNumberId,
    accessToken: creds.accessToken,
    to: args.to,
    kind: args.kind,
    link: args.link,
    caption: args.caption,
    filename: args.filename,
    contextMessageId: args.contextMessageId,
  })
}
