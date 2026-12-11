import { createClient } from '@supabase/supabase-js';
import {
  env,
  isAdminSupabaseConfigured,
  isUserSupabaseConfigured,
} from './env.js';

let supabaseAdminClient = null;

/**
 * Server-side Supabase client using the service role key.
 * NEVER expose this client or SUPABASE_SERVICE_ROLE_KEY to the frontend.
 */
export const getSupabaseAdmin = () => {
  if (!isAdminSupabaseConfigured()) {
    return null;
  }

  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return supabaseAdminClient;
};

/**
 * Creates a user-scoped Supabase client using the anon key and a caller JWT
 * so database queries execute under the caller's Row Level Security (RLS) policies.
 */
export const createUserSupabaseClient = (accessToken) => {
  if (!isUserSupabaseConfigured()) {
    return null;
  }

  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: accessToken
      ? { headers: { Authorization: `Bearer ${accessToken}` } }
      : undefined,
  });
};
