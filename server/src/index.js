import app from './app.js';
import { env, getEnvDiagnostics } from './config/env.js';

const diagnostics = getEnvDiagnostics();

app.listen(env.port, () => {
  console.log(`FoodLoop API listening on http://localhost:${env.port}`);
  console.log(`Health check: http://localhost:${env.port}/api/health`);
  console.log(
    `Supabase config status: url=${diagnostics.urlConfigured ? 'configured' : 'missing/invalid'}, userClient=${diagnostics.userClientReady ? 'ready' : 'not_ready'}, adminClient=${diagnostics.adminClientReady ? 'ready' : 'not_ready'}`
  );
  if (diagnostics.missingVariables.length > 0) {
    console.warn(`Missing environment variables: ${diagnostics.missingVariables.join(', ')}`);
  }
  if (diagnostics.invalidVariables.length > 0) {
    console.warn(`Invalid environment variables: ${diagnostics.invalidVariables.join(', ')}`);
  }
});
