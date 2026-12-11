import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const trimEnv = (value) => (typeof value === 'string' ? value.trim() : '');

const parseOrigins = (rawOrigins) => {
  if (!rawOrigins) return ['http://localhost:5173'];
  const origins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : ['http://localhost:5173'];
};

const parsePort = (rawPort) => {
  if (!rawPort) return 5000;
  const parsed = Number(rawPort);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return null;
  }
  return parsed;
};

const isValidHttpUrl = (rawUrl) => {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const rawPort = trimEnv(process.env.PORT);
const parsedPort = parsePort(rawPort);

export const env = {
  nodeEnv: trimEnv(process.env.NODE_ENV) || 'development',
  port: parsedPort ?? 5000,
  portValid: parsedPort !== null,
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN || process.env.FRONTEND_URL),
  supabaseUrl: trimEnv(process.env.SUPABASE_URL),
  supabaseAnonKey: trimEnv(process.env.SUPABASE_ANON_KEY),
  supabaseServiceRoleKey: trimEnv(process.env.SUPABASE_SERVICE_ROLE_KEY),
};

export const isSupabaseUrlConfigured = () => isValidHttpUrl(env.supabaseUrl);

export const isUserSupabaseConfigured = () =>
  Boolean(isSupabaseUrlConfigured() && env.supabaseAnonKey);

export const isAdminSupabaseConfigured = () =>
  Boolean(isSupabaseUrlConfigured() && env.supabaseServiceRoleKey);

export const isSupabaseConfigured = () => isAdminSupabaseConfigured();

/**
 * Returns non-sensitive environment configuration diagnostics (variable names and booleans only).
 */
export const getEnvDiagnostics = () => {
  const missing = [];
  const invalid = [];

  if (!env.supabaseUrl) {
    missing.push('SUPABASE_URL');
  } else if (!isSupabaseUrlConfigured()) {
    invalid.push('SUPABASE_URL');
  }

  if (!env.supabaseAnonKey) {
    missing.push('SUPABASE_ANON_KEY');
  }

  if (!env.supabaseServiceRoleKey) {
    missing.push('SUPABASE_SERVICE_ROLE_KEY');
  }

  if (rawPort && !env.portValid) {
    invalid.push('PORT');
  }

  return {
    urlConfigured: isSupabaseUrlConfigured(),
    userClientReady: isUserSupabaseConfigured(),
    adminClientReady: isAdminSupabaseConfigured(),
    missingVariables: missing,
    invalidVariables: invalid,
  };
};
