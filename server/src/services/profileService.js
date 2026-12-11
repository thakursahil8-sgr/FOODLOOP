import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/appError.js';

const PROFILE_COLUMNS =
  'id, full_name, email, role, phone, is_active, created_at, updated_at';

const ALLOWED_SELF_SIGNUP_ROLES = new Set(['restaurant', 'ngo', 'volunteer']);

function resolveInitialProfileRole(user) {
  const appMetadata = user?.app_metadata;
  const hasAppRole =
    appMetadata &&
    typeof appMetadata === 'object' &&
    Object.hasOwn(appMetadata, 'role') &&
    appMetadata.role !== undefined &&
    appMetadata.role !== null;

  if (!hasAppRole) {
    // Schema 001 requires profiles.role NOT NULL with no table default;
    // default to lowest-privilege non-admin role when app_metadata.role is absent.
    return 'volunteer';
  }

  const appRole = appMetadata.role;

  if (appRole === 'admin') {
    throw new ForbiddenError('Unauthorized: cannot self-assign admin role.');
  }

  if (typeof appRole !== 'string' || !ALLOWED_SELF_SIGNUP_ROLES.has(appRole)) {
    throw new ForbiddenError('Unauthorized: invalid role assignment.');
  }

  return appRole;
}

export async function getMyProfile(supabase, user) {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Profile not found for the authenticated user.');
  }

  return data;
}

export async function createMyProfile(supabase, user, payload) {
  if (typeof user?.email !== 'string' || !user.email.trim()) {
    throw new ValidationError(
      'Authenticated user must have a verified email address to create a profile.'
    );
  }

  const role = resolveInitialProfileRole(user);

  const insertPayload = {
    id: user.id,
    full_name: payload.full_name,
    email: user.email,
    role,
    ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
  };

  const { data, error } = await supabase
    .from('profiles')
    .insert(insertPayload)
    .select(PROFILE_COLUMNS)
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new ConflictError('Profile already exists for the authenticated user.');
    }
    throw error;
  }

  return data;
}

export async function updateMyProfile(supabase, user, updates) {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', user.id)
    .select(PROFILE_COLUMNS)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Profile not found or inactive.');
  }

  return data;
}
