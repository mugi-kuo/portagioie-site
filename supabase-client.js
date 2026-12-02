import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export function getSupabase() {
  const config = window.PORTAGIOIE_CONFIG || {};
  if (!config.supabaseUrl || !config.supabaseAnonKey) return null;
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
}
