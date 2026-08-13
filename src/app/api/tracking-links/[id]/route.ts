import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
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
  const update: Record<string, unknown> = {}
  if (typeof body?.destination_phone === 'string') {
    const trimmed = body.destination_phone.trim()
    if (!trimmed) {
      return NextResponse.json({ error: 'destination_phone cannot be empty' }, { status: 400 })
    }
    update.destination_phone = trimmed
  }
  if (typeof body?.message_template === 'string') {
    update.message_template = body.message_template.trim() || null
  }
  if (typeof body?.label === 'string') {
    update.label = body.label.trim() || null
  }
  if (typeof body?.active === 'boolean') {
    update.active = body.active
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 })
  }

  // Scoped by BOTH id and account_id — defense in depth on top of RLS
  // (tracking_links_update, migration 038, requires agent+).
  const { data, error } = await supabase
    .from('tracking_links')
    .update(update)
    .eq('id', id)
    .eq('account_id', accountId)
    .select('*')
    .maybeSingle()

  if (error) {
    console.error('[tracking-links PATCH] failed:', error.message)
    return NextResponse.json({ error: 'Failed to update tracking link' }, { status: 500 })
  }
  if (!data) {
    return NextResponse.json({ error: 'Tracking link not found' }, { status: 404 })
  }

  return NextResponse.json({ link: data })
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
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

  // RLS (tracking_links_delete, migration 038) requires admin+ — an
  // agent's session-scoped delete affects 0 rows rather than erroring,
  // which is why this checks the row actually disappeared.
  const { error, count } = await supabase
    .from('tracking_links')
    .delete({ count: 'exact' })
    .eq('id', id)
    .eq('account_id', accountId)

  if (error) {
    console.error('[tracking-links DELETE] failed:', error.message)
    return NextResponse.json({ error: 'Failed to delete tracking link' }, { status: 500 })
  }
  if (!count) {
    return NextResponse.json(
      { error: 'Tracking link not found, or you need admin permissions to delete it.' },
      { status: 404 }
    )
  }

  return NextResponse.json({ success: true })
}
