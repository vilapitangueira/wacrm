/**
 * Single place that loads an account's `whatsapp_config` row and
 * decrypts the right secret column based on `provider`. Before Evolution
 * API existed, every send call site (send-message.ts, flows/meta-send.ts,
 * automations/meta-send.ts, broadcast-core.ts, react/route.ts)
 * independently queried `whatsapp_config` and called `decrypt()` on
 * `access_token` — fine with one provider, but a second provider would
 * mean five places that each need to learn the new branch. This module
 * is the "REUSE" step (CLAUDE.md §2) that keeps that from happening.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from './encryption'

export type ResolvedWhatsappConfig =
  | {
      provider: 'meta'
      configId: string
      accountId: string
      phoneNumberId: string
      accessToken: string
      wabaId: string | null
    }
  | {
      provider: 'evolution'
      configId: string
      accountId: string
      baseUrl: string
      instanceName: string
      apiKey: string
    }

/**
 * Load and decrypt the WhatsApp connection for an account. Returns
 * `null` when the account has no config row (mirrors the previous
 * per-call-site `.maybeSingle()` behaviour).
 */
export async function loadWhatsappConfig(
  db: SupabaseClient,
  accountId: string,
): Promise<ResolvedWhatsappConfig | null> {
  const { data: config, error } = await db
    .from('whatsapp_config')
    .select('*')
    .eq('account_id', accountId)
    .maybeSingle()

  if (error) {
    console.error('[whatsapp] failed to load config:', error.message)
    return null
  }
  if (!config) return null

  if (config.provider === 'evolution') {
    return {
      provider: 'evolution',
      configId: config.id,
      accountId,
      baseUrl: config.evolution_base_url,
      instanceName: config.evolution_instance_name,
      apiKey: decrypt(config.evolution_api_key),
    }
  }

  return {
    provider: 'meta',
    configId: config.id,
    accountId,
    phoneNumberId: config.phone_number_id,
    accessToken: decrypt(config.access_token),
    wabaId: config.waba_id ?? null,
  }
}
