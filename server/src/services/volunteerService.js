import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/appError.js';

const VOLUNTEER_BASE_COLUMNS =
  'id, profile_id, latitude, longitude, transport_type, available, max_delivery_meals, reliability_score, is_active, created_at, updated_at';

const VOLUNTEER_EXTENDED_COLUMNS =
  `${VOLUNTEER_BASE_COLUMNS}, effort_score, successful_deliveries_count, total_meals_delivered`;

const CERTIFICATE_COLUMNS =
  'id, volunteer_id, certificate_code, milestone_deliveries, effort_score_at_issue, total_meals_delivered, recipient_name, issued_at';

function normalizeVolunteerMetrics(row) {
  if (!row) return row;
  return {
    ...row,
    effort_score: row.effort_score ?? 0,
    successful_deliveries_count: row.successful_deliveries_count ?? 0,
    total_meals_delivered: row.total_meals_delivered ?? 0,
  };
}

function isMissingColumnError(error) {
  return error?.code === '42703' || /column .* does not exist/i.test(error?.message || '');
}

function isMissingRelationError(error) {
  return error?.code === '42P01' || /relation .* does not exist/i.test(error?.message || '');
}

async function requireActiveVolunteerProfile(supabase, user) {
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

  if (data.role !== 'volunteer') {
    throw new ForbiddenError('Only volunteer profiles can access volunteer records.');
  }

  return data;
}

export async function getMyVolunteerProfile(supabase, user) {
  await requireActiveVolunteerProfile(supabase, user);

  let { data, error } = await supabase
    .from('volunteers')
    .select(VOLUNTEER_EXTENDED_COLUMNS)
    .eq('profile_id', user.id)
    .maybeSingle();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from('volunteers')
      .select(VOLUNTEER_BASE_COLUMNS)
      .eq('profile_id', user.id)
      .maybeSingle());
  }

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Volunteer record not found for the authenticated user.');
  }

  return normalizeVolunteerMetrics(data);
}

export async function getMyVolunteerCertificates(supabase, user) {
  const volunteer = await getMyVolunteerProfile(supabase, user);

  const { data, error } = await supabase
    .from('volunteer_certificates')
    .select(CERTIFICATE_COLUMNS)
    .eq('volunteer_id', volunteer.id)
    .order('milestone_deliveries', { ascending: true });

  if (error) {
    if (isMissingRelationError(error)) {
      return {
        volunteer,
        certificates: [],
        schemaReady: false,
      };
    }
    throw error;
  }

  return {
    volunteer,
    certificates: data || [],
    schemaReady: true,
  };
}

export async function createMyVolunteerProfile(supabase, user, payload) {
  await requireActiveVolunteerProfile(supabase, user);

  const insertPayload = {
    profile_id: user.id,
    transport_type: payload.transport_type,
    ...(payload.max_delivery_meals !== undefined
      ? { max_delivery_meals: payload.max_delivery_meals }
      : {}),
    ...(payload.available !== undefined ? { available: payload.available } : {}),
    ...(payload.latitude !== undefined ? { latitude: payload.latitude } : {}),
    ...(payload.longitude !== undefined ? { longitude: payload.longitude } : {}),
  };

  let { data, error } = await supabase
    .from('volunteers')
    .insert(insertPayload)
    .select(VOLUNTEER_EXTENDED_COLUMNS)
    .single();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from('volunteers')
      .insert(insertPayload)
      .select(VOLUNTEER_BASE_COLUMNS)
      .single());
  }

  if (error) {
    if (error.code === '23505') {
      throw new ConflictError('Volunteer record already exists for this user.');
    }
    throw error;
  }

  return normalizeVolunteerMetrics(data);
}

export async function updateMyVolunteerProfile(supabase, user, updates) {
  await requireActiveVolunteerProfile(supabase, user);

  let { data, error } = await supabase
    .from('volunteers')
    .update(updates)
    .eq('profile_id', user.id)
    .select(VOLUNTEER_EXTENDED_COLUMNS)
    .maybeSingle();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from('volunteers')
      .update(updates)
      .eq('profile_id', user.id)
      .select(VOLUNTEER_BASE_COLUMNS)
      .maybeSingle());
  }

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Volunteer record not found or inactive.');
  }

  return normalizeVolunteerMetrics(data);
}
