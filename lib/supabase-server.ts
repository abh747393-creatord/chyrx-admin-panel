// Server-side Supabase client (service role). SERVER ONLY — never import
// this file from a client component. The service-role key bypasses RLS,
// so it is used only in server components / route handlers for trusted
// admin reads. Returns null when not configured.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function getSupabaseServer(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
