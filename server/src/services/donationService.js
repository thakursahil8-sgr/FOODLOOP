import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/appError.js';
import { validateAttachDonationImagePayload } from '../validators/donationValidator.js';

const DONATION_COLUMNS =
  'id, restaurant_id, food_name, category, description, quantity_meals, image_url, prepared_at, pickup_deadline, storage_method, donor_safety_confirmed, status, created_at, updated_at';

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

async function resolveOwnedVerifiedOrganization(
  supabase,
  userId,
  expectedType,
  explicitOrgId,
  actionLabel
) {
  if (explicitOrgId) {
    const { data: org, error } = await supabase
      .from('organizations')
      .select('id, owner_id, organization_type, is_verified, is_active')
      .eq('id', explicitOrgId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!org) {
      throw new NotFoundError('Organization not found.');
    }

    if (org.owner_id !== userId) {
      throw new ForbiddenError('Unauthorized: you do not own this organization.');
    }

    if (org.organization_type !== expectedType) {
      throw new ForbiddenError(
        `Only ${expectedType} organizations can ${actionLabel}.`
      );
    }

    if (org.is_verified !== true || org.is_active !== true) {
      throw new ForbiddenError(
        `Your ${expectedType} organization must be verified and active to ${actionLabel}.`
      );
    }

    return org;
  }

  const { data: orgs, error } = await supabase
    .from('organizations')
    .select('id, owner_id, organization_type, is_verified, is_active')
    .eq('owner_id', userId)
    .eq('organization_type', expectedType);

  if (error) {
    throw error;
  }

  if (!orgs || orgs.length === 0) {
    throw new ForbiddenError(
      `You must own a verified, active ${expectedType} organization to ${actionLabel}.`
    );
  }

  if (orgs.length > 1) {
    const fieldName = expectedType === 'restaurant' ? 'restaurant_id' : 'ngo_id';
    throw new ValidationError(
      `${fieldName} is required when you own multiple ${expectedType} organizations.`
    );
  }

  const org = orgs[0];
  if (org.is_verified !== true || org.is_active !== true) {
    throw new ForbiddenError(
      `Your ${expectedType} organization must be verified and active to ${actionLabel}.`
    );
  }

  return org;
}

export async function createDonation(supabase, user, payload) {
  const profile = await requireActiveCallerProfile(supabase, user);

  if (profile.role !== 'restaurant') {
    throw new ForbiddenError('Only restaurant profiles can create food donations.');
  }

  const restaurantOrg = await resolveOwnedVerifiedOrganization(
    supabase,
    user.id,
    'restaurant',
    payload.restaurant_id,
    'create donations'
  );

  const insertPayload = {
    restaurant_id: restaurantOrg.id,
    food_name: payload.food_name,
    category: payload.category,
    quantity_meals: payload.quantity_meals,
    prepared_at: payload.prepared_at,
    pickup_deadline: payload.pickup_deadline,
    storage_method: payload.storage_method,
    donor_safety_confirmed: payload.donor_safety_confirmed ?? false,
    status: 'available',
    ...(payload.description !== undefined ? { description: payload.description } : {}),
  };

  const { data, error } = await supabase
    .from('food_donations')
    .insert(insertPayload)
    .select(DONATION_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function listDonations(supabase, user, filters) {
  await requireActiveCallerProfile(supabase, user);

  let ownedRestaurantIds = null;
  if (filters.mineOnly) {
    const { data: ownedOrgs, error: orgError } = await supabase
      .from('organizations')
      .select('id')
      .eq('owner_id', user.id)
      .eq('organization_type', 'restaurant');

    if (orgError) {
      throw orgError;
    }

    ownedRestaurantIds = (ownedOrgs || []).map((org) => org.id);
    if (ownedRestaurantIds.length === 0) {
      return [];
    }

    if (filters.restaurantId && !ownedRestaurantIds.includes(filters.restaurantId)) {
      return [];
    }
  }

  let query = supabase.from('food_donations').select(DONATION_COLUMNS);

  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  if (filters.category) {
    query = query.eq('category', filters.category);
  }

  if (filters.storageMethod) {
    query = query.eq('storage_method', filters.storageMethod);
  }

  if (filters.restaurantId) {
    query = query.eq('restaurant_id', filters.restaurantId);
  } else if (ownedRestaurantIds) {
    query = query.in('restaurant_id', ownedRestaurantIds);
  }

  if (filters.sort === 'pickup_deadline_asc') {
    query = query.order('pickup_deadline', { ascending: true });
  } else {
    query = query.order('created_at', { ascending: false });
  }

  query = query.range(filters.offset, filters.offset + filters.limit - 1);

  const { data, error } = await query;

  if (error) {
    throw error;
  }

  return data || [];
}

export async function getDonationById(supabase, user, donationId) {
  await requireActiveCallerProfile(supabase, user);

  const { data, error } = await supabase
    .from('food_donations')
    .select(DONATION_COLUMNS)
    .eq('id', donationId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Food donation not found.');
  }

  return data;
}

export async function reserveDonation(supabase, user, donationId, payload) {
  const profile = await requireActiveCallerProfile(supabase, user);

  if (profile.role !== 'ngo') {
    throw new ForbiddenError('Only NGO profiles can reserve food donations.');
  }

  const ngoOrg = await resolveOwnedVerifiedOrganization(
    supabase,
    user.id,
    'ngo',
    payload.ngo_id,
    'reserve food donations'
  );

  const { data, error } = await supabase.rpc('reserve_food_donation', {
    p_donation_id: donationId,
    p_ngo_id: ngoOrg.id,
  });

  if (error) {
    throw error;
  }

  return data;
}

async function requireOwnedAvailableRestaurantDonation(supabase, user, donationId) {
  const profile = await requireActiveCallerProfile(supabase, user);

  if (profile.role !== 'restaurant') {
    throw new ForbiddenError('Only restaurant profiles can manage food donation photos.');
  }

  const { data: donation, error: donationError } = await supabase
    .from('food_donations')
    .select(DONATION_COLUMNS)
    .eq('id', donationId)
    .maybeSingle();

  if (donationError) {
    throw donationError;
  }

  if (!donation) {
    throw new NotFoundError('Food donation not found.');
  }

  const org = await resolveOwnedVerifiedOrganization(
    supabase,
    user.id,
    'restaurant',
    donation.restaurant_id,
    'upload food donation photos'
  );

  if (donation.status !== 'available') {
    throw new ConflictError(
      `Food photos can only be modified while donation status is available (current: ${donation.status}).`
    );
  }

  return { donation, organization: org };
}

export async function createDonationImageUploadUrl(supabase, user, donationId, filename) {
  const { donation } = await requireOwnedAvailableRestaurantDonation(
    supabase,
    user,
    donationId
  );

  const objectPath = `${donation.restaurant_id}/${donation.id}/${filename}`;
  const { data, error } = await supabase.storage
    .from('donation-images')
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

export async function attachDonationImage(supabase, user, donationId, body) {
  const { donation } = await requireOwnedAvailableRestaurantDonation(
    supabase,
    user,
    donationId
  );

  const { image_url } = validateAttachDonationImagePayload(
    donation.restaurant_id,
    donation.id,
    body
  );

  const { data, error } = await supabase
    .from('food_donations')
    .update({ image_url })
    .eq('id', donationId)
    .select(DONATION_COLUMNS)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new NotFoundError('Food donation not found.');
  }

  return data;
}

export async function getDonationImageSignedUrl(supabase, user, donationId) {
  const donation = await getDonationById(supabase, user, donationId);

  if (!donation.image_url) {
    throw new NotFoundError('No food photo has been uploaded for this donation.');
  }

  const { data, error } = await supabase.storage
    .from('donation-images')
    .createSignedUrl(donation.image_url, 300);

  if (error) {
    throw error;
  }

  return {
    objectPath: donation.image_url,
    signedUrl: data?.signedUrl || null,
    expiresIn: 300,
  };
}
