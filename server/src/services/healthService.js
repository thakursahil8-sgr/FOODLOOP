import { env, getEnvDiagnostics } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';

/**
 * Computes honest server & database readiness status without fabricating connections.
 */
export async function getHealthStatus() {
  const diagnostics = getEnvDiagnostics();
  let databaseStatus = 'not_configured';
  let databaseError = null;

  if (diagnostics.adminClientReady) {
    const supabase = getSupabaseAdmin();
    try {
      const { error } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true });

      if (error) {
        databaseStatus = 'unreachable_or_unmigrated';
        databaseError = error.message;
      } else {
        databaseStatus = 'connected';
      }
    } catch (err) {
      databaseStatus = 'connection_error';
      databaseError = err instanceof Error ? err.message : 'Unknown error';
    }
  }

  return {
    status: 'ok',
    service: 'foodloop-api',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    supabase: {
      urlConfigured: diagnostics.urlConfigured,
      userClientReady: diagnostics.userClientReady,
      adminClientReady: diagnostics.adminClientReady,
      databaseStatus,
      ...(diagnostics.missingVariables.length > 0
        ? { missingVariables: diagnostics.missingVariables }
        : {}),
      ...(diagnostics.invalidVariables.length > 0
        ? { invalidVariables: diagnostics.invalidVariables }
        : {}),
      ...(databaseError && env.nodeEnv !== 'production'
        ? { detail: databaseError }
        : {}),
    },
  };
}
