import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../utils/appError.js';
import { calculateHaversineKm } from './matchingService.js';

function isMissingRpcError(error) {
  return (
    error?.code === 'PGRST202' ||
    /could not find the function/i.test(error?.message || '')
  );
}

const DELIVERY_COLUMNS =
  'id, match_id, volunteer_id, pickup_time, delivery_time, status, proof_image_url, created_at, updated_at';

const ALLOWED_TRANSITIONS = {
  assigned: new Set(['en_route_pickup', 'cancelled']),
  en_route_pickup: new Set(['picked_up', 'cancelled']),
  picked_up: new Set(['in_transit']),
  in_transit: new Set(['delivered']),
  delivered: new Set(),
  cancelled: new Set(),
};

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

async function enrichDeliveries(supabase, deliveries) {
  if (!deliveries || deliveries.length === 0) return [];

  const matchIds = Array.from(new Set(deliveries.map((d) => d.match_id)));
  const { data: matches } = await supabase
    .from('donation_matches')
    .select('id, donation_id, ngo_id, status')
    .in('id', matchIds);

  const donationIds = Array.from(
    new Set((matches || []).map((m) => m.donation_id))
  );
  const { data: donations } =
    donationIds.length > 0
      ? await supabase
          .from('food_donations')
          .select(
            'id, restaurant_id, food_name, category, quantity_meals, storage_method, pickup_deadline, status'
          )
          .in('id', donationIds)
      : { data: [] };

  const orgIds = Array.from(
    new Set([
      ...(matches || []).map((m) => m.ngo_id),
      ...(donations || []).map((d) => d.restaurant_id),
    ])
  );
  const { data: orgs } =
    orgIds.length > 0
      ? await supabase
          .from('organizations')
          .select('id, name, organization_type, address, latitude, longitude')
          .in('id', orgIds)
      : { data: [] };

  const matchesById = new Map((matches || []).map((m) => [m.id, m]));
  const donationsById = new Map((donations || []).map((d) => [d.id, d]));
  const orgsById = new Map((orgs || []).map((o) => [o.id, o]));

  return deliveries.map((delivery) => {
    const match = matchesById.get(delivery.match_id) || null;
    const donation = match ? donationsById.get(match.donation_id) || null : null;
    const pickupRestaurant = donation
      ? orgsById.get(donation.restaurant_id) || null
      : null;
    const dropoffNgo = match ? orgsById.get(match.ngo_id) || null : null;

    return {
      ...delivery,
      match,
      donation,
      pickupRestaurant,
      dropoffNgo,
    };
  });
}

function buildDeliveryStats(enrichedDeliveries) {
  let activeCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let totalMealsDelivered = 0;

  for (const d of enrichedDeliveries) {
    if (d.status === 'delivered') {
      completedCount += 1;
      totalMealsDelivered += Number(d.donation?.quantity_meals) || 0;
    } else if (d.status === 'cancelled') {
      cancelledCount += 1;
    } else {
      activeCount += 1;
    }
  }

  return {
    activeCount,
    completedCount,
    cancelledCount,
    totalMealsDelivered,
  };
}

export async function listDeliveries(supabase, user, filters) {
  await requireActiveCallerProfile(supabase, user);

  let query = supabase
    .from('deliveries')
    .select(DELIVERY_COLUMNS)
    .order('created_at', { ascending: false });

  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  query = query.range(filters.offset, filters.offset + filters.limit - 1);

  const { data, error } = await query;

  if (error) {
    throw error;
  }

  const enriched = await enrichDeliveries(supabase, data || []);
  return {
    deliveries: enriched,
    stats: buildDeliveryStats(enriched),
  };
}

export async function getDeliveryById(supabase, user, deliveryId) {
  await requireActiveCallerProfile(supabase, user);

  const { data, error } = await supabase
    .from('deliveries')
    .select(DELIVERY_COLUMNS)
    .eq('id', deliveryId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Delivery not found.');
  }

  const [enriched] = await enrichDeliveries(supabase, [data]);
  return enriched;
}

export async function listAvailableDeliveryTasks(supabase, user) {
  const profile = await requireActiveCallerProfile(supabase, user);
  if (profile.role !== 'volunteer') {
    throw new ForbiddenError('Only volunteer profiles can browse available delivery tasks.');
  }

  const { data, error } = await supabase.rpc('list_available_delivery_tasks');

  if (error) {
    if (isMissingRpcError(error)) {
      throw new ServiceUnavailableError(
        'Volunteer task listing requires database Migration 005 to be applied.'
      );
    }
    throw error;
  }

  return (data || []).map((task) => ({
    ...task,
    route_distance_km: calculateHaversineKm(
      task.restaurant_latitude,
      task.restaurant_longitude,
      task.ngo_latitude,
      task.ngo_longitude
    ),
  }));
}

export async function claimDeliveryTask(supabase, user, matchId) {
  const profile = await requireActiveCallerProfile(supabase, user);
  if (profile.role !== 'volunteer') {
    throw new ForbiddenError('Only volunteer profiles can claim delivery tasks.');
  }

  const { data, error } = await supabase.rpc('claim_delivery_task', {
    p_match_id: matchId,
  });

  if (error) {
    if (isMissingRpcError(error)) {
      throw new ServiceUnavailableError(
        'Atomic task claiming requires database Migration 005 to be applied.'
      );
    }
    throw error;
  }

  const [enriched] = await enrichDeliveries(supabase, [data]);
  return enriched;
}

export async function getVolunteerProgressSummary(supabase, volunteerId) {
  if (!volunteerId) return null;
  try {
    const { data: vol } = await supabase
      .from('volunteers')
      .select(
        'id, effort_score, successful_deliveries_count, total_meals_delivered, reliability_score'
      )
      .eq('id', volunteerId)
      .maybeSingle();

    if (!vol) return null;

    const { data: certs } = await supabase
      .from('volunteer_certificates')
      .select(
        'id, certificate_code, milestone_deliveries, effort_score_at_issue, total_meals_delivered, recipient_name, issued_at'
      )
      .eq('volunteer_id', volunteerId)
      .order('milestone_deliveries', { ascending: true });

    return {
      effort_score: vol.effort_score ?? 0,
      successful_deliveries_count: vol.successful_deliveries_count ?? 0,
      total_meals_delivered: vol.total_meals_delivered ?? 0,
      reliability_score: vol.reliability_score ?? 5,
      certificates: certs || [],
    };
  } catch {
    return null;
  }
}

async function requireAssignedVolunteerDelivery(supabase, user, deliveryId) {
  const profile = await requireActiveCallerProfile(supabase, user);

  if (profile.role !== 'volunteer') {
    throw new ForbiddenError('Only assigned active volunteers can update delivery execution.');
  }

  const { data: volunteer, error: volError } = await supabase
    .from('volunteers')
    .select('id, profile_id, is_active')
    .eq('profile_id', user.id)
    .maybeSingle();

  if (volError) {
    throw volError;
  }

  if (!volunteer || volunteer.is_active !== true) {
    throw new ForbiddenError('An active volunteer record is required.');
  }

  const { data: delivery, error: delError } = await supabase
    .from('deliveries')
    .select(DELIVERY_COLUMNS)
    .eq('id', deliveryId)
    .maybeSingle();

  if (delError) {
    throw delError;
  }

  if (!delivery) {
    throw new NotFoundError('Delivery not found.');
  }

  if (delivery.volunteer_id !== volunteer.id) {
    throw new ForbiddenError('You are not assigned to this delivery.');
  }

  return delivery;
}

export async function updateDeliveryStatus(supabase, user, deliveryId, updates) {
  const existing = await requireAssignedVolunteerDelivery(supabase, user, deliveryId);

  if (existing.status === 'delivered') {
    throw new ConflictError('Delivered records are finalized and immutable.');
  }

  const allowedNext = ALLOWED_TRANSITIONS[existing.status] || new Set();
  if (!allowedNext.has(updates.status)) {
    throw new ConflictError(
      `Invalid delivery status transition from ${existing.status} to ${updates.status}.`
    );
  }

  const effectivePickupTime = updates.pickup_time ?? existing.pickup_time;
  if (updates.delivery_time && effectivePickupTime) {
    if (Date.parse(updates.delivery_time) < Date.parse(effectivePickupTime)) {
      throw new ValidationError('delivery_time cannot precede pickup_time.');
    }
  }

  const { data, error } = await supabase
    .from('deliveries')
    .update(updates)
    .eq('id', deliveryId)
    .select(DELIVERY_COLUMNS)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Delivery not found.');
  }

  const [enriched] = await enrichDeliveries(supabase, [data]);
  return enriched;
}

export async function createDeliveryProofUploadUrl(supabase, user, deliveryId, filename) {
  const delivery = await requireAssignedVolunteerDelivery(supabase, user, deliveryId);

  if (delivery.status !== 'picked_up' && delivery.status !== 'in_transit') {
    throw new ConflictError(
      `Delivery proof can only be uploaded while status is picked_up or in_transit (current: ${delivery.status}).`
    );
  }

  const objectPath = `${deliveryId}/${filename}`;
  const { data, error } = await supabase.storage
    .from('delivery-proofs')
    .createSignedUploadUrl(objectPath);

  if (error) {
    throw error;
  }

  return {
    objectPath,
    signedUrl: data?.signedUrl || null,
    token: data?.token || null,
  };
}

export async function getDeliveryProofSignedUrl(supabase, user, deliveryId) {
  const delivery = await getDeliveryById(supabase, user, deliveryId);

  if (!delivery.proof_image_url) {
    throw new NotFoundError('No delivery proof image has been uploaded for this delivery.');
  }

  const { data, error } = await supabase.storage
    .from('delivery-proofs')
    .createSignedUrl(delivery.proof_image_url, 300);

  if (error) {
    throw error;
  }

  return {
    objectPath: delivery.proof_image_url,
    signedUrl: data?.signedUrl || null,
    expiresIn: 300,
  };
}
