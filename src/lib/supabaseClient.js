import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isFrontendSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * Browser-safe Supabase client using ONLY the public anon key.
 * Row Level Security (RLS) enforces all access rules on PostgreSQL.
 * NEVER place SUPABASE_SERVICE_ROLE_KEY in frontend code or VITE_* env vars.
 */
export const supabase = isFrontendSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;
