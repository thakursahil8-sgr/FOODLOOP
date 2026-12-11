/**
 * Offline, operator-invoked script to bootstrap the FIRST dedicated admin account
 * on foodloop-staging ONLY.
 *
 * SECURITY PROPERTIES:
 * - Never imported by the Express server.
 * - Fails closed unless pointing strictly to foodloop-staging (sheeqggmqitfurfnsrkk.supabase.co).
 * - Requires explicit confirmation CLI flags and an environment-provided password.
 * - Never modifies existing volunteer/partner profiles or existing Auth users.
 * - Supports retry/resume ONLY with recorded original Auth creation evidence.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { env, isAdminSupabaseConfigured } from '../src/config/env.js';
import { getSupabaseAdmin } from '../src/config/supabase.js';

const EXPECTED_PROJECT_NAME = 'foodloop-staging';
const EXPECTED_PROJECT_REF = 'sheeqggmqitfurfnsrkk';
const EXPECTED_STAGING_HOST = `${EXPECTED_PROJECT_REF}.supabase.co`;
const BOOTSTRAP_ORIGIN = 'foodloop-staging-admin-cli';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RECEIPT_PATH = path.join(
  os.tmpdir(),
  `foodloop-${EXPECTED_PROJECT_REF}-admin-bootstrap-receipt.json`
);

function parseCliArgs(argv) {
  const args = { flags: new Set(), values: {} };
  for (const token of argv) {
    if (!token.startsWith('--')) continue;
    const eqIndex = token.indexOf('=');
    if (eqIndex === -1) {
      args.flags.add(token.slice(2));
    } else {
      const key = token.slice(2, eqIndex);
      const val = token.slice(eqIndex + 1);
      args.values[key] = val;
    }
  }
  return args;
}

function failClosed(message) {
  console.error(`[BOOTSTRAP ABORTED] ${message}`);
  process.exit(1);
}

function printGuardedSqlFallback({ authUserId, email, fullName }) {
  const safeName = (fullName || 'Staging Admin').replace(/'/g, "''");
  const safeEmail = (email || '').replace(/'/g, "''");
  console.error('\n--- MANUAL GUARDED SQL EDITOR FALLBACK (foodloop-staging ONLY) ---');
  console.error('1. Confirm Supabase Dashboard project is foodloop-staging (sheeqggmqitfurfnsrkk).');
  console.error('2. Run FIRST and confirm current_user is postgres or supabase_admin:');
  console.error('   SELECT current_user, session_user, current_database();\n');
  console.error('3. If confirmed, run this guarded INSERT manually:');
  console.error(`INSERT INTO public.profiles (id, full_name, email, role, is_active)
SELECT
  u.id,
  '${safeName}',
  u.email,
  'admin',
  true
FROM auth.users u
WHERE u.id = '${authUserId}'::uuid
  AND lower(btrim(u.email)) = lower(btrim('${safeEmail}'))
  AND u.raw_app_meta_data ->> 'role' = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = u.id OR lower(btrim(p.email)) = lower(btrim(u.email))
  )
  AND NOT EXISTS (SELECT 1 FROM public.volunteers v WHERE v.profile_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.owner_id = u.id);`);
  console.error('--- END SQL FALLBACK ---\n');
}

async function findAuthUserByEmail(adminClient, normalizedEmail) {
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) {
      throw new Error(`Failed to list Auth users cleanly: ${error.message}`);
    }

    const users = data?.users || [];
    const match = users.find(
      (u) =>
        typeof u.email === 'string' &&
        u.email.trim().toLowerCase() === normalizedEmail
    );
    if (match) {
      return match;
    }

    if (users.length < perPage) {
      return null;
    }
    page += 1;
  }
}

async function readRecoveryReceipt() {
  try {
    const raw = await fs.readFile(RECEIPT_PATH, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return null;
    }
    throw new Error(`Unable to read bootstrap recovery receipt: ${err.message}`);
  }
}

async function writeRecoveryReceipt(receipt) {
  await fs.writeFile(RECEIPT_PATH, JSON.stringify(receipt, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

async function removeRecoveryReceipt() {
  try {
    await fs.unlink(RECEIPT_PATH);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      console.warn(`Warning: unable to remove receipt file: ${err.message}`);
    }
  }
}

async function main() {
  const { flags, values } = parseCliArgs(process.argv.slice(2));

  if (env.nodeEnv === 'production' || process.env.NODE_ENV === 'production') {
    failClosed('Refusing to run while NODE_ENV=production.');
  }

  if (!env.supabaseUrl) {
    failClosed('SUPABASE_URL is not configured in server/.env.');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(env.supabaseUrl);
  } catch {
    failClosed('SUPABASE_URL is not a valid URL.');
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.hostname !== EXPECTED_STAGING_HOST
  ) {
    failClosed(
      `Target hostname (${parsedUrl.hostname}) does not match expected staging host (${EXPECTED_STAGING_HOST}).`
    );
  }

  if (!flags.has('confirm-staging-bootstrap')) {
    failClosed('Missing required confirmation flag: --confirm-staging-bootstrap');
  }

  if (values['confirm-project'] !== EXPECTED_PROJECT_NAME) {
    failClosed(`Missing or invalid --confirm-project=${EXPECTED_PROJECT_NAME}`);
  }

  if (values['confirm-project-ref'] !== EXPECTED_PROJECT_REF) {
    failClosed(`Missing or invalid --confirm-project-ref=${EXPECTED_PROJECT_REF}`);
  }

  const email = typeof values.email === 'string' ? values.email.trim() : '';
  const fullName = typeof values.name === 'string' ? values.name.trim() : '';
  if (!email || !email.includes('@')) {
    failClosed('A valid --email=<new-admin-email> flag is required.');
  }
  if (fullName.length < 2 || fullName.length > 200) {
    failClosed('A valid --name="<Full Name>" flag (2-200 chars) is required.');
  }

  if (!isAdminSupabaseConfigured()) {
    failClosed('Server Supabase admin credentials are not configured.');
  }

  const adminClient = getSupabaseAdmin();
  const normalizedEmail = email.toLowerCase();

  // Preflight: inspect existing profiles & Auth users (abort on ambiguity)
  const { data: existingProfileByEmail, error: profileEmailErr } =
    await adminClient
      .from('profiles')
      .select('id, email, role, is_active')
      .ilike('email', normalizedEmail)
      .maybeSingle();

  if (profileEmailErr) {
    failClosed(`Preflight profile lookup failed: ${profileEmailErr.message}`);
  }

  const existingAuthUser = await findAuthUserByEmail(
    adminClient,
    normalizedEmail
  );

  // Branch A: Profile already exists
  if (existingProfileByEmail) {
    if (existingProfileByEmail.role !== 'admin') {
      failClosed(
        `Refusing to modify existing '${existingProfileByEmail.role}' account.`
      );
    }

    const [{ data: volRow }, { data: orgRow }] = await Promise.all([
      adminClient
        .from('volunteers')
        .select('id')
        .eq('profile_id', existingProfileByEmail.id)
        .maybeSingle(),
      adminClient
        .from('organizations')
        .select('id')
        .eq('owner_id', existingProfileByEmail.id)
        .limit(1)
        .maybeSingle(),
    ]);

    if (volRow || orgRow) {
      failClosed(
        'Existing account has volunteer or organization records; aborting.'
      );
    }

    if (
      !existingAuthUser ||
      existingAuthUser.id !== existingProfileByEmail.id ||
      existingAuthUser.app_metadata?.role !== 'admin'
    ) {
      failClosed(
        'Ownership verification failed between existing admin profile and Auth user.'
      );
    }

    console.info(
      JSON.stringify({
        event: 'BOOTSTRAP_ALREADY_COMPLETE',
        projectRef: EXPECTED_PROJECT_REF,
        adminProfileId: existingProfileByEmail.id,
        role: 'admin',
      })
    );
    await removeRecoveryReceipt();
    return;
  }

  // Branch C: Auth user already exists without profile (resume-only, strict proof required)
  if (existingAuthUser) {
    if (!flags.has('resume-existing-admin-auth')) {
      failClosed(
        'An Auth user already exists for this email without a profile. Re-run with --resume-existing-admin-auth, --auth-user-id=<uuid>, and --bootstrap-attempt-id=<uuid> only if created by a failed bootstrap attempt.'
      );
    }

    const expectedAuthUserId = values['auth-user-id'] || '';
    const expectedAttemptId = values['bootstrap-attempt-id'] || '';
    if (
      !UUID_REGEX.test(expectedAuthUserId) ||
      !UUID_REGEX.test(expectedAttemptId)
    ) {
      failClosed(
        'Valid --auth-user-id=<uuid> and --bootstrap-attempt-id=<uuid> are required to resume.'
      );
    }

    const receipt = await readRecoveryReceipt();
    if (!receipt) {
      failClosed(
        `Protected recovery receipt missing at ${RECEIPT_PATH}. Cannot independently establish creation ownership; aborting without modifying the Auth user.`
      );
    }

    const { data: liveAuthRes, error: liveAuthErr } =
      await adminClient.auth.admin.getUserById(expectedAuthUserId);
    if (liveAuthErr || !liveAuthRes?.user) {
      failClosed('Unable to verify target Auth user record by ID; aborting.');
    }

    const authUser = liveAuthRes.user;
    const ownershipVerified =
      authUser.id === existingAuthUser.id &&
      authUser.id === receipt.authUserId &&
      receipt.projectRef === EXPECTED_PROJECT_REF &&
      typeof authUser.email === 'string' &&
      authUser.email.trim().toLowerCase() === normalizedEmail &&
      receipt.email.toLowerCase() === normalizedEmail &&
      authUser.app_metadata?.role === 'admin' &&
      authUser.app_metadata?.bootstrap_origin === BOOTSTRAP_ORIGIN &&
      authUser.app_metadata?.bootstrap_attempt_id === expectedAttemptId &&
      receipt.bootstrapAttemptId === expectedAttemptId &&
      authUser.created_at === receipt.createdAt;

    if (!ownershipVerified) {
      failClosed(
        'Auth user ownership evidence did not match recovery receipt; aborting without modifying the Auth user.'
      );
    }

    const [
      { data: profileById, error: pIdErr },
      { data: volRow, error: vErr },
      { data: orgRow, error: oErr },
    ] = await Promise.all([
      adminClient
        .from('profiles')
        .select('id')
        .eq('id', authUser.id)
        .maybeSingle(),
      adminClient
        .from('volunteers')
        .select('id')
        .eq('profile_id', authUser.id)
        .maybeSingle(),
      adminClient
        .from('organizations')
        .select('id')
        .eq('owner_id', authUser.id)
        .limit(1)
        .maybeSingle(),
    ]);

    if (pIdErr || vErr || oErr || profileById || volRow || orgRow) {
      failClosed(
        'Target Auth user already has profile/volunteer/organization data or lookup failed; aborting.'
      );
    }

    const { data: resumedProfile, error: resumeInsertErr } = await adminClient
      .from('profiles')
      .insert({
        id: authUser.id,
        full_name: fullName,
        email: authUser.email,
        role: 'admin',
        is_active: true,
      })
      .select('id, role, is_active')
      .single();

    if (resumeInsertErr) {
      console.error(
        `[BOOTSTRAP PROFILE INSERT FAILED] ${resumeInsertErr.message}`
      );
      printGuardedSqlFallback({
        authUserId: authUser.id,
        email: authUser.email,
        fullName,
      });
      process.exit(1);
    }

    await removeRecoveryReceipt();
    console.info(
      JSON.stringify({
        event: 'BOOTSTRAP_RESUMED_COMPLETE',
        projectRef: EXPECTED_PROJECT_REF,
        adminProfileId: resumedProfile.id,
        role: resumedProfile.role,
      })
    );
    return;
  }

  // Branch B: Fresh Bootstrap (never touches any existing Auth user or volunteer)
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
  if (password.length < 12) {
    failClosed(
      'BOOTSTRAP_ADMIN_PASSWORD environment variable (min 12 chars) is required for new admin creation.'
    );
  }

  const bootstrapAttemptId = crypto.randomUUID();
  const { data: createdAuth, error: createAuthErr } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: {
        role: 'admin',
        bootstrap_origin: BOOTSTRAP_ORIGIN,
        bootstrap_attempt_id: bootstrapAttemptId,
      },
    });

  if (createAuthErr || !createdAuth?.user?.id) {
    failClosed(
      `Failed to create staging admin Auth user: ${createAuthErr?.message || 'Unknown error'}`
    );
  }

  const newAuthUser = createdAuth.user;
  await writeRecoveryReceipt({
    projectRef: EXPECTED_PROJECT_REF,
    authUserId: newAuthUser.id,
    email: newAuthUser.email,
    bootstrapAttemptId,
    createdAt: newAuthUser.created_at,
  });

  const { data: insertedProfile, error: insertProfileErr } = await adminClient
    .from('profiles')
    .insert({
      id: newAuthUser.id,
      full_name: fullName,
      email: newAuthUser.email,
      role: 'admin',
      is_active: true,
    })
    .select('id, role, is_active')
    .single();

  if (insertProfileErr) {
    console.error(
      JSON.stringify({
        event: 'BOOTSTRAP_PROFILE_INSERT_FAILED',
        authUserCreated: true,
        authUserId: newAuthUser.id,
        bootstrapAttemptId,
        receiptPath: RECEIPT_PATH,
        errorCode: insertProfileErr.code || null,
        errorMessage: insertProfileErr.message,
      })
    );
    printGuardedSqlFallback({
      authUserId: newAuthUser.id,
      email: newAuthUser.email,
      fullName,
    });
    process.exit(1);
  }

  await removeRecoveryReceipt();
  console.info(
    JSON.stringify({
      event: 'BOOTSTRAP_COMPLETE',
      projectRef: EXPECTED_PROJECT_REF,
      adminProfileId: insertedProfile.id,
      role: insertedProfile.role,
    })
  );
}

main().catch((err) => {
  failClosed(err instanceof Error ? err.message : 'Unexpected bootstrap error.');
});
