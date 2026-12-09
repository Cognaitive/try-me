import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client using the publishable key. The database only exposes narrow
 * public.site_* functions; writes additionally require SITE_GATE_SECRET (see getGateSecret),
 * so no service-role key is needed by this site.
 */
let cached: SupabaseClient | null = null;

export function getSupabaseServer(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  if (!cached) {
    cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return cached;
}

export function getGateSecret(): string | null {
  const secret = process.env.SITE_GATE_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}
