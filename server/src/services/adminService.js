import { getSupabaseAdmin } from '../config/supabase.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../utils/appError.js';

const PROFILE_COLUMNS =
  'id, full_name, email, role, phone, is_active, created_at, updated_at';

const ORGANIZATION_COLUMNS =
  'id, owner_id, name, organization_type, address, latitude, longitude, capacity_meals, accepted_food_categories, is_verified, is_active, created_at, updated_at';

const KNOWN_ROLES = new Set(['volunteer', 'restaurant', 'ngo', 'admin']);
const userRoleLocks = new Map();

function logAdminEvent(level, event, details = {}) {
  const payload = JSON.stringify({
    timestamp: new Date().toISOString(),
    scope: 'admin_service',
    event,
    ...details,
  });
  if (level === 'error') {
    console.error(payload);
  } else {
    console.info(payload);
  }
}

/**
 * Serializes concurrent role updates/reconciliations targeting the same userId
 * within this Node process to avoid read-modify-write metadata races.
 */
async function withUserRoleLock(userId, fn) {
  const previous = userRoleLocks.get(userId) || Promise.resolve();
  let releaseCurrent;
  const current = new Promise((resolve) => {
    releaseCurrent = resolve;
  });
  const chained = previous.then(() => current, () => current);
  userRoleLocks.set(userId, chained);

  await previous;
  try {
    return await fn();
  } finally {
    releaseCurrent();
    if (userRoleLocks.get(userId) === chained) {
      userRoleLocks.delete(userId);
    }
  }
}

function normalizeMetadataObject(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return {};
  }
  return { ...meta };
}

function areUnrelatedMetadataEqual(a, b) {
  const normA = normalizeMetadataObject(a);
  const normB = normalizeMetadataObject(b);
  const keysA = Object.keys(normA).filter((k) => k !== 'role');
  const keysB = Object.keys(normB).filter((k) => k !== 'role');

  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) => JSON.stringify(normA[key]) === JSON.stringify(normB[key])
  );
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function requireActiveAdminActor(supabase, user) {
  if (!user?.id) {
    throw new ForbiddenError('Active administrator privileges are required.');
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data || data.is_active !== true || data.role !== 'admin') {
    throw new ForbiddenError('Active administrator privileges are required.');
  }

  return data;
}

/**
 * Performs just-in-time latest Auth read, safe merge preserving unrelated app_metadata keys,
 * bounded transient retry, and post-write readback verification.
 */
async function syncAppMetadataRoleSafely(
  adminClient,
  targetUserId,
  targetRole,
  { expectedBaselineMetadata = null } = {}
) {
  const { data: latestFetch, error: latestFetchErr } =
    await adminClient.auth.admin.getUserById(targetUserId);

  if (latestFetchErr || !latestFetch?.user) {
    throw new ServiceUnavailableError(
      'Unable to fetch latest authentication user state for metadata sync.'
    );
  }

  const latestUser = latestFetch.user;
  const latestMeta = normalizeMetadataObject(latestUser.app_metadata);

  if (
    expectedBaselineMetadata !== null &&
    !areUnrelatedMetadataEqual(expectedBaselineMetadata, latestMeta)
  ) {
    throw new ConflictError(
      'Concurrent authentication metadata update detected; aborting metadata overwrite.'
    );
  }

  const mergedAppMetadata = {
    ...latestMeta,
    role: targetRole,
  };

  let lastUpdateErr = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const { error: updateErr } = await adminClient.auth.admin.updateUserById(
      targetUserId,
      { app_metadata: mergedAppMetadata }
    );

    if (!updateErr) {
      lastUpdateErr = null;
      break;
    }

    lastUpdateErr = updateErr;
    if (attempt < 2) {
      await sleep(150);
    }
  }

  if (lastUpdateErr) {
    throw lastUpdateErr;
  }

  const { data: verifyFetch, error: verifyErr } =
    await adminClient.auth.admin.getUserById(targetUserId);

  if (verifyErr || !verifyFetch?.user) {
    logAdminEvent('error', 'APP_METADATA_VERIFY_READBACK_FAILED', {
      targetUserId,
      targetRole,
    });
    throw new ServiceUnavailableError(
      'Authentication metadata write could not be verified.'
    );
  }

  const verifiedMeta = normalizeMetadataObject(verifyFetch.user.app_metadata);
  if (verifiedMeta.role !== targetRole) {
    throw new ServiceUnavailableError(
      'Authentication metadata verification failed: role did not persist.'
    );
  }

  if (!areUnrelatedMetadataEqual(latestMeta, verifiedMeta)) {
    logAdminEvent('error', 'APP_METADATA_CONCURRENT_MODIFICATION', {
      targetUserId,
      targetRole,
    });
  }

  return verifiedMeta;
}

export async function listUsersForAdmin(supabase, callerUser, filters) {
  await requireActiveAdminActor(supabase, callerUser);

  let query = supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .order('created_at', { ascending: false });

  if (filters.role) {
    query = query.eq('role', filters.role);
  }

  if (filters.search) {
    const sanitized = filters.search.replace(/[,()*%]/g, '');
    if (sanitized) {
      query = query.or(
        `full_name.ilike.%${sanitized}%,email.ilike.%${sanitized}%`
      );
    }
  }

  query = query.range(filters.offset, filters.offset + filters.limit - 1);

  const { data: profiles, error } = await query;
  if (error) {
    throw error;
  }

  const rows = profiles || [];
  if (rows.length === 0) {
    return [];
  }

  const userIds = rows.map((p) => p.id);

  const [{ data: volunteers }, { data: organizations }] = await Promise.all([
    supabase.from('volunteers').select('id, profile_id').in('profile_id', userIds),
    supabase.from('organizations').select('id, owner_id').in('owner_id', userIds),
  ]);

  const volunteerSet = new Set((volunteers || []).map((v) => v.profile_id));
  const orgCounts = new Map();
  for (const org of organizations || []) {
    orgCounts.set(org.owner_id, (orgCounts.get(org.owner_id) || 0) + 1);
  }

  return rows.map((p) => {
    const hasVolunteerRecord = volunteerSet.has(p.id);
    const organizationCount = orgCounts.get(p.id) || 0;
    return {
      ...p,
      has_volunteer_record: hasVolunteerRecord,
      organization_count: organizationCount,
      role_convertible:
        p.role !== 'admin' && !hasVolunteerRecord && organizationCount === 0,
    };
  });
}

export async function approveUserRole(
  supabase,
  callerUser,
  targetUserId,
  nextRole,
  { getAdminClient = getSupabaseAdmin } = {}
) {
  return withUserRoleLock(targetUserId, async () => {
    await requireActiveAdminActor(supabase, callerUser);

    if (targetUserId === callerUser.id) {
      throw new ForbiddenError('Administrators cannot modify their own role.');
    }

    const { data: existingProfile, error: profileErr } = await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('id', targetUserId)
      .maybeSingle();

    if (profileErr) {
      throw profileErr;
    }

    if (!existingProfile) {
      throw new NotFoundError('User profile not found.');
    }

    if (existingProfile.role === 'admin') {
      throw new ForbiddenError('Administrator profile roles cannot be altered via API.');
    }

    if (existingProfile.role !== nextRole) {
      const [{ data: volRow, error: volErr }, { data: orgRow, error: orgErr }] =
        await Promise.all([
          supabase
            .from('volunteers')
            .select('id')
            .eq('profile_id', targetUserId)
            .maybeSingle(),
          supabase
            .from('organizations')
            .select('id')
            .eq('owner_id', targetUserId)
            .limit(1)
            .maybeSingle(),
        ]);

      if (volErr) throw volErr;
      if (orgErr) throw orgErr;

      if (volRow) {
        throw new ConflictError(
          'Cannot change profile role while a volunteer record exists.'
        );
      }

      if (orgRow) {
        throw new ConflictError(
          'Cannot change profile role while profile owns an organization.'
        );
      }
    }

    const adminClient = getAdminClient();
    if (!adminClient) {
      throw new ServiceUnavailableError(
        'Server-side Supabase Admin client is not configured.'
      );
    }

    const { data: authFetch, error: authFetchErr } =
      await adminClient.auth.admin.getUserById(targetUserId);

    if (authFetchErr) {
      throw new ServiceUnavailableError(
        'Unable to read target user authentication metadata.'
      );
    }

    if (!authFetch?.user) {
      throw new NotFoundError('Target authentication user not found.');
    }

    const previousProfileRole = existingProfile.role;
    const baselineAppMetadata = normalizeMetadataObject(
      authFetch.user.app_metadata
    );

    if (
      previousProfileRole === nextRole &&
      baselineAppMetadata.role === nextRole
    ) {
      return {
        profile: existingProfile,
        metadataSynced: true,
        alreadyAtTarget: true,
      };
    }

    let updatedProfile = existingProfile;
    let dbUpdated = false;

    if (previousProfileRole !== nextRole) {
      const { data: savedProfile, error: updateProfileErr } = await supabase
        .from('profiles')
        .update({ role: nextRole })
        .eq('id', targetUserId)
        .select(PROFILE_COLUMNS)
        .maybeSingle();

      if (updateProfileErr) {
        throw updateProfileErr;
      }

      if (!savedProfile) {
        throw new NotFoundError('User profile not found.');
      }

      updatedProfile = savedProfile;
      dbUpdated = true;
    }

    try {
      await syncAppMetadataRoleSafely(adminClient, targetUserId, nextRole, {
        expectedBaselineMetadata: baselineAppMetadata,
      });

      logAdminEvent('info', 'ADMIN_ROLE_APPROVED', {
        actorId: callerUser.id,
        targetUserId,
        previousRole: previousProfileRole,
        nextRole,
        repairedDriftOnly: !dbUpdated,
      });

      return {
        profile: updatedProfile,
        metadataSynced: true,
        repairedDriftOnly: !dbUpdated,
      };
    } catch (syncError) {
      if (dbUpdated) {
        const { error: rollbackErr } = await supabase
          .from('profiles')
          .update({ role: previousProfileRole })
          .eq('id', targetUserId)
          .select('id')
          .maybeSingle();

        if (!rollbackErr) {
          logAdminEvent('error', 'ADMIN_ROLE_UPDATE_ROLLED_BACK', {
            actorId: callerUser.id,
            targetUserId,
            attemptedRole: nextRole,
            restoredRole: previousProfileRole,
          });
          throw new ServiceUnavailableError(
            'Unable to synchronize authentication metadata; profile role change was rolled back cleanly.'
          );
        }

        logAdminEvent('error', 'ADMIN_ROLE_SYNC_DRIFT', {
          actorId: callerUser.id,
          targetUserId,
          authoritativeProfileRole: nextRole,
          rollbackAttempted: true,
          rollbackSucceeded: false,
        });

        throw new AppError(
          'Profile role updated in database, but authentication metadata synchronization and rollback failed. Reconciliation is required.',
          503,
          'RECONCILIATION_REQUIRED',
          {
            reconciliationRequired: true,
            targetUserId,
            authoritativeProfileRole: nextRole,
          }
        );
      }

      throw syncError instanceof AppError
        ? syncError
        : new ServiceUnavailableError(
            'Unable to synchronize authentication metadata during role reconciliation.'
          );
    }
  });
}

export async function reconcileUserRoleMetadata(
  supabase,
  callerUser,
  targetUserId,
  { getAdminClient = getSupabaseAdmin } = {}
) {
  return withUserRoleLock(targetUserId, async () => {
    await requireActiveAdminActor(supabase, callerUser);

    const { data: existingProfile, error: profileErr } = await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('id', targetUserId)
      .maybeSingle();

    if (profileErr) {
      throw profileErr;
    }

    if (!existingProfile) {
      throw new NotFoundError('User profile not found.');
    }

    const authoritativeRole = existingProfile.role;
    if (!KNOWN_ROLES.has(authoritativeRole)) {
      throw new ConflictError('Authoritative database profile has an unsupported role.');
    }

    const adminClient = getAdminClient();
    if (!adminClient) {
      throw new ServiceUnavailableError(
        'Server-side Supabase Admin client is not configured.'
      );
    }

    const { data: authFetch, error: authFetchErr } =
      await adminClient.auth.admin.getUserById(targetUserId);

    if (authFetchErr) {
      throw new ServiceUnavailableError(
        'Unable to read authentication user metadata.'
      );
    }

    if (!authFetch?.user) {
      throw new NotFoundError('Authentication user not found.');
    }

    const currentMeta = normalizeMetadataObject(authFetch.user.app_metadata);
    if (currentMeta.role === authoritativeRole) {
      return {
        profile: existingProfile,
        authoritativeRole,
        metadataSynced: true,
        reconciled: false,
      };
    }

    try {
      await syncAppMetadataRoleSafely(
        adminClient,
        targetUserId,
        authoritativeRole,
        { expectedBaselineMetadata: currentMeta }
      );
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError(
        'Failed to reconcile authentication metadata to authoritative profile role.',
        503,
        'RECONCILIATION_REQUIRED',
        {
          reconciliationRequired: true,
          targetUserId,
          authoritativeProfileRole: authoritativeRole,
        }
      );
    }

    logAdminEvent('info', 'ADMIN_ROLE_RECONCILED', {
      actorId: callerUser.id,
      targetUserId,
      authoritativeRole,
    });

    return {
      profile: existingProfile,
      authoritativeRole,
      metadataSynced: true,
      reconciled: true,
    };
  });
}

export async function listOrganizationsForAdmin(supabase, callerUser, filters) {
  await requireActiveAdminActor(supabase, callerUser);

  let query = supabase
    .from('organizations')
    .select(ORGANIZATION_COLUMNS)
    .order('created_at', { ascending: false });

  if (filters.organizationType) {
    query = query.eq('organization_type', filters.organizationType);
  }

  if (filters.isVerified !== null) {
    query = query.eq('is_verified', filters.isVerified);
  }

  if (filters.isActive !== null) {
    query = query.eq('is_active', filters.isActive);
  }

  query = query.range(filters.offset, filters.offset + filters.limit - 1);

  const { data: orgs, error } = await query;
  if (error) {
    throw error;
  }

  const rows = orgs || [];
  if (rows.length === 0) {
    return [];
  }

  const ownerIds = Array.from(new Set(rows.map((o) => o.owner_id)));
  const { data: owners } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, is_active')
    .in('id', ownerIds);

  const ownersById = new Map((owners || []).map((o) => [o.id, o]));

  return rows.map((org) => ({
    ...org,
    owner: ownersById.get(org.owner_id) || null,
  }));
}

export async function updateOrganizationVerification(
  supabase,
  callerUser,
  organizationId,
  updates
) {
  await requireActiveAdminActor(supabase, callerUser);

  const { data: existing, error: fetchErr } = await supabase
    .from('organizations')
    .select(ORGANIZATION_COLUMNS)
    .eq('id', organizationId)
    .maybeSingle();

  if (fetchErr) {
    throw fetchErr;
  }

  if (!existing) {
    throw new NotFoundError('Organization not found.');
  }

  if (
    Object.hasOwn(updates, 'capacity_meals') &&
    existing.organization_type !== 'ngo'
  ) {
    throw new ValidationError(
      'capacity_meals can only be updated for NGO organizations.'
    );
  }

  const { data: updated, error: updateErr } = await supabase
    .from('organizations')
    .update(updates)
    .eq('id', organizationId)
    .select(ORGANIZATION_COLUMNS)
    .maybeSingle();

  if (updateErr) {
    throw updateErr;
  }

  if (!updated) {
    throw new NotFoundError('Organization not found.');
  }

  logAdminEvent('info', 'ADMIN_ORGANIZATION_VERIFICATION_UPDATED', {
    actorId: callerUser.id,
    organizationId,
    is_verified: updated.is_verified,
    is_active: updated.is_active,
  });

  return updated;
}
