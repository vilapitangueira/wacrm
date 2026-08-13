import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Lazy, shared service-role client for the tracking domain (public
// collector, /l/:slug redirect, webhook attribution lookups). None of
// these callers have an `auth.uid()` session, so they read/write
// through the service role — same pattern as src/lib/ai/admin-client.ts,
// src/lib/flows/admin-client.ts, src/lib/automations/admin-client.ts.
let _adminClient: SupabaseClient | null = null;

export function supabaseAdmin(): SupabaseClient {
  if (!_adminClient) {
    _adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );
  }
  return _adminClient;
}
