import { ForbiddenError, NotFoundError } from '../utils/appError.js';

const ORGANIZATION_COLUMNS =
  'id, owner_id, name, organization_type, address, latitude, longitude, capacity_meals, accepted_food_categories, is_verified, is_active, created_at, updated_at';

const ALLOWED_CREATOR_ROLES = new Set(['restaurant', 'ngo']);

async function requireActiveCallerProfile(supabase, user) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data || data.is_active !== true) {
    throw new ForbiddenError('An active user profile is required.');
  }

  return data;
}

export async function listOrganizations(supabase, user, filters) {
  await requireActiveCallerProfile(supabase, user);

  let query = supabase
    .from('organizations')
    .select(ORGANIZATION_COLUMNS)
    .order('created_at', { ascending: false });

  if (filters.organizationType) {
    query = query.eq('organization_type', filters.organizationType);
  }

  if (filters.mineOnly) {
    query = query.eq('owner_id', user.id);
  }

  const { data, error } = await query;

  if (error) {
    throw error;
  }

  return data || [];
}

export async function getOrganizationById(supabase, user, organizationId) {
  await requireActiveCallerProfile(supabase, user);

  const { data, error } = await supabase
    .from('organizations')
    .select(ORGANIZATION_COLUMNS)
    .eq('id', organizationId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Organization not found.');
  }

  return data;
}

export async function createOrganization(supabase, user, payload) {
  const profile = await requireActiveCallerProfile(supabase, user);

  if (!ALLOWED_CREATOR_ROLES.has(profile.role)) {
    throw new ForbiddenError(
      'Only restaurant or NGO profiles can create organizations.'
    );
  }

  // Omit capacity_meals, is_verified, and is_active so PostgreSQL defaults
  // (0, false, true) and trg_guard_organization_mutation apply.
  const insertPayload = {
    owner_id: user.id,
    organization_type: profile.role,
    name: payload.name,
    address: payload.address,
    ...(payload.latitude !== undefined ? { latitude: payload.latitude } : {}),
    ...(payload.longitude !== undefined ? { longitude: payload.longitude } : {}),
    ...(payload.accepted_food_categories !== undefined
      ? { accepted_food_categories: payload.accepted_food_categories }
      : {}),
  };

  const { data, error } = await supabase
    .from('organizations')
    .insert(insertPayload)
    .select(ORGANIZATION_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function updateOrganization(supabase, user, organizationId, updates) {
  await requireActiveCallerProfile(supabase, user);

  const { data: existing, error: fetchError } = await supabase
    .from('organizations')
    .select('id, owner_id')
    .eq('id', organizationId)
    .maybeSingle();

  if (fetchError) {
    throw fetchError;
  }

  if (!existing) {
    throw new NotFoundError('Organization not found.');
  }

  if (existing.owner_id !== user.id) {
    throw new ForbiddenError(
      'You do not have permission to update this organization.'
    );
  }

  const { data, error } = await supabase
    .from('organizations')
    .update(updates)
    .eq('id', organizationId)
    .eq('owner_id', user.id)
    .select(ORGANIZATION_COLUMNS)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Organization not found.');
  }

  return data;
}
