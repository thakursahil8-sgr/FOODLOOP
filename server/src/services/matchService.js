import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '../utils/appError.js';

const MATCH_BASE_COLUMNS =
  'id, donation_id, ngo_id, match_score, match_reason, status, created_at, updated_at';

const MATCH_EXTENDED_COLUMNS =
  `${MATCH_BASE_COLUMNS}, ngo_receipt_confirmed_at, ngo_receipt_confirmed_by`;

function isMissingColumnError(error) {
  return error?.code === '42703' || /column .* does not exist/i.test(error?.message || '');
}

function isMissingRpcError(error) {
  return (
    error?.code === 'PGRST202' ||
    /could not find the function/i.test(error?.message || '')
  );
}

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

async function enrichMatches(supabase, matches) {
  if (!matches || matches.length === 0) return [];

  const donationIds = Array.from(new Set(matches.map((m) => m.donation_id)));
  const ngoIds = Array.from(new Set(matches.map((m) => m.ngo_id)));

  const { data: donations } = await supabase
    .from('food_donations')
    .select(
      'id, restaurant_id, food_name, category, quantity_meals, storage_method, pickup_deadline, status'
    )
    .in('id', donationIds);

  const restaurantIds = Array.from(
    new Set((donations || []).map((d) => d.restaurant_id))
  );
  const orgIds = Array.from(new Set([...ngoIds, ...restaurantIds]));

  const { data: orgs } =
    orgIds.length > 0
      ? await supabase
          .from('organizations')
          .select('id, name, organization_type, address')
          .in('id', orgIds)
      : { data: [] };

  const donationsById = new Map((donations || []).map((d) => [d.id, d]));
  const orgsById = new Map((orgs || []).map((o) => [o.id, o]));

  return matches.map((m) => {
    const donation = donationsById.get(m.donation_id) || null;
    const ngo = orgsById.get(m.ngo_id) || null;
    const restaurant = donation
      ? orgsById.get(donation.restaurant_id) || null
      : null;

    return {
      ...m,
      donation,
      ngo,
      restaurant,
    };
  });
}

export async function listMatches(supabase, user, filters) {
  await requireActiveCallerProfile(supabase, user);

  let query = supabase
    .from('donation_matches')
    .select(MATCH_EXTENDED_COLUMNS)
    .order('created_at', { ascending: false });

  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  query = query.range(filters.offset, filters.offset + filters.limit - 1);

  let { data, error } = await query;

  if (error && isMissingColumnError(error)) {
    let fallback = supabase
      .from('donation_matches')
      .select(MATCH_BASE_COLUMNS)
      .order('created_at', { ascending: false });
    if (filters.status) fallback = fallback.eq('status', filters.status);
    fallback = fallback.range(filters.offset, filters.offset + filters.limit - 1);
    ({ data, error } = await fallback);
  }

  if (error) {
    throw error;
  }

  return enrichMatches(supabase, data || []);
}

export async function getMatchById(supabase, user, matchId) {
  await requireActiveCallerProfile(supabase, user);

  let { data, error } = await supabase
    .from('donation_matches')
    .select(MATCH_EXTENDED_COLUMNS)
    .eq('id', matchId)
    .maybeSingle();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from('donation_matches')
      .select(MATCH_BASE_COLUMNS)
      .eq('id', matchId)
      .maybeSingle());
  }

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Donation match not found.');
  }

  const [enriched] = await enrichMatches(supabase, [data]);
  return enriched;
}

export async function confirmNgoReceipt(supabase, user, matchId) {
  const profile = await requireActiveCallerProfile(supabase, user);
  if (profile.role !== 'ngo') {
    throw new ForbiddenError('Only NGO profiles can confirm donation receipt.');
  }

  const { data, error } = await supabase.rpc('confirm_ngo_donation_receipt', {
    p_match_id: matchId,
  });

  if (error) {
    if (isMissingRpcError(error)) {
      throw new ServiceUnavailableError(
        'NGO receipt confirmation requires database Migration 005 to be applied.'
      );
    }
    throw error;
  }

  return data;
}

export async function cancelMatchReservation(supabase, user, matchId) {
  await requireActiveCallerProfile(supabase, user);

  const { data, error } = await supabase.rpc('cancel_donation_reservation', {
    p_match_id: matchId,
  });

  if (error) {
    throw error;
  }

  return data;
}
