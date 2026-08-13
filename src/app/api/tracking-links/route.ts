import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createTrackingLink } from '@/lib/tracking/links'

/**
 * Session-authenticated CRUD for tracking links, backing the
 * Settings → Tracking Links dashboard page. Distinct from
 * `/api/v1/tracking-links` (API-key authenticated, for external
 * integrations) — this one runs under the caller's own Supabase
 * session so `tracking_links`' RLS policies (agent+ to write, any
 * member to read) are the actual authorization boundary, same
 * pattern as `/api/whatsapp/config`.
 */
async function resolveAccountId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('profiles')
    .select('account_id')
    .eq('user_id', userId)
    .maybeSingle()
  return (data?.account_id as string | undefined) ?? null
}

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const accountId = await resolveAccountId(supabase, user.id)
  if (!accountId) {
    return NextResponse.json({ error: 'Your profile is not linked to an account.' }, { status: 403 })
  }

  const { data, error } = await supabase
    .from('tracking_links')
    .select('*')
    .eq('account_id', accountId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[tracking-links GET] failed:', error.message)
    return NextResponse.json({ error: 'Failed to load tracking links' }, { status: 500 })
  }

  return NextResponse.json({ links: data ?? [] })
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const accountId = await resolveAccountId(supabase, user.id)
  if (!accountId) {
    return NextResponse.json({ error: 'Your profile is not linked to an account.' }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const destinationPhone = typeof body?.destination_phone === 'string' ? body.destination_phone.trim() : ''
  if (!destinationPhone) {
    return NextResponse.json({ error: 'destination_phone is required' }, { status: 400 })
  }
  const label = typeof body?.label === 'string' && body.label.trim() ? body.label.trim() : null
  const messageTemplate =
    typeof body?.message_template === 'string' && body.message_template.trim()
      ? body.message_template.trim()
      : null

  try {
    // RLS (tracking_links_insert, migration 038) requires agent+; a
    // viewer's session-scoped insert is rejected by Postgres itself,
    // surfacing here as a thrown error caught below.
    const link = await createTrackingLink(supabase, {
      accountId,
      destinationPhone,
      messageTemplate,
      label,
      createdBy: user.id,
    })
    return NextResponse.json({ link }, { status: 201 })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    console.error('[tracking-links POST] failed:', message)
    return NextResponse.json({ error: 'Failed to create tracking link' }, { status: 500 })
  }
}
