import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getMediaBase64 } from '@/lib/whatsapp/providers/evolution-api'
import { decrypt } from '@/lib/whatsapp/encryption'

/**
 * Evolution API's counterpart to src/app/api/whatsapp/media/[mediaId]/route.ts.
 * `configId` is in the path (rather than resolved from the caller's
 * account, like the Meta route) because a message's media must be
 * fetched through the SAME Evolution instance it arrived on — mirrors
 * how the webhook route resolves tenancy by configId.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ configId: string; messageId: string }> }
) {
  try {
    const { configId, messageId } = await params
    if (!configId || !messageId) {
      return NextResponse.json({ error: 'configId and messageId are required' }, { status: 400 })
    }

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

    // Scope the config lookup to BOTH configId and the caller's account
    // so a teammate can't fetch another account's media by guessing ids.
    const { data: config, error: configError } = await supabase
      .from('whatsapp_config')
      .select('*')
      .eq('id', configId)
      .eq('account_id', accountId)
      .eq('provider', 'evolution')
      .maybeSingle()

    if (configError || !config) {
      return NextResponse.json({ error: 'WhatsApp not configured' }, { status: 400 })
    }

    const { base64, mimeType } = await getMediaBase64({
      baseUrl: config.evolution_base_url,
      apiKey: decrypt(config.evolution_api_key),
      instanceName: config.evolution_instance_name,
      messageId,
    })

    return new Response(new Uint8Array(Buffer.from(base64, 'base64')), {
      status: 200,
      headers: {
        'Content-Type': mimeType || 'application/octet-stream',
        'Cache-Control': 'public, max-age=86400',
      },
    })
  } catch (error) {
    console.error('Error in Evolution WhatsApp media GET:', error)
    return NextResponse.json({ error: 'Failed to fetch media' }, { status: 500 })
  }
}
