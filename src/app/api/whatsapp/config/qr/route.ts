import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { connectInstance, getConnectionState } from '@/lib/whatsapp/providers/evolution-api'
import { decrypt } from '@/lib/whatsapp/encryption'

/**
 * GET /api/whatsapp/config/qr
 *
 * Polled by the Settings → WhatsApp page while an Evolution connection
 * is pending, so the QR code stays fresh (Evolution QR codes expire
 * after ~60s) and the UI can flip to "connected" without the user
 * needing to click anything. Meta accounts have no QR step — this
 * route is a 400 for them.
 */
export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('account_id')
      .eq('user_id', user.id)
      .maybeSingle()
    const accountId = profile?.account_id as string | undefined
    if (!accountId) {
      return NextResponse.json({ error: 'Your profile is not linked to an account.' }, { status: 403 })
    }

    const { data: config, error: configError } = await supabase
      .from('whatsapp_config')
      .select('id, provider, status, evolution_base_url, evolution_instance_name, evolution_api_key, qr_code')
      .eq('account_id', accountId)
      .maybeSingle()

    if (configError || !config || config.provider !== 'evolution') {
      return NextResponse.json(
        { error: 'No Evolution API configuration found for this account.' },
        { status: 400 }
      )
    }

    if (config.status === 'connected') {
      return NextResponse.json({ connected: true, qr_code: null })
    }

    const creds = {
      baseUrl: config.evolution_base_url,
      apiKey: decrypt(config.evolution_api_key),
      instanceName: config.evolution_instance_name,
    }

    const state = await getConnectionState(creds)
    if (state === 'open') {
      await supabase
        .from('whatsapp_config')
        .update({ status: 'connected', connected_at: new Date().toISOString(), qr_code: null })
        .eq('id', config.id)
      return NextResponse.json({ connected: true, qr_code: null })
    }

    // Refresh the QR code — Evolution's codes are short-lived, so a
    // stale one would just sit there failing every scan attempt.
    const { qrCode } = await connectInstance(creds)
    if (qrCode && qrCode !== config.qr_code) {
      await supabase.from('whatsapp_config').update({ qr_code: qrCode }).eq('id', config.id)
    }

    return NextResponse.json({ connected: false, state, qr_code: qrCode ?? config.qr_code ?? null })
  } catch (error) {
    console.error('Error in WhatsApp config QR GET:', error)
    return NextResponse.json({ error: 'Failed to refresh QR code' }, { status: 500 })
  }
}
