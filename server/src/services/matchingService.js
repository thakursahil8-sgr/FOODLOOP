import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/appError.js';

const EARTH_RADIUS_KM = 6371;
const MAX_DISTANCE_DECAY_KM = 50;

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculates great-circle Haversine distance in kilometers, or null if coordinates are missing.
 */
export function calculateHaversineKm(lat1, lon1, lat2, lon2) {
  if (
    typeof lat1 !== 'number' ||
    !Number.isFinite(lat1) ||
    typeof lon1 !== 'number' ||
    !Number.isFinite(lon1) ||
    typeof lat2 !== 'number' ||
    !Number.isFinite(lat2) ||
    typeof lon2 !== 'number' ||
    !Number.isFinite(lon2)
  ) {
    return null;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

function evaluateCategoryCompatibility(donationCategory, acceptedCategories) {
  const normalizedTarget =
    typeof donationCategory === 'string' ? donationCategory.trim().toLowerCase() : '';
  const list = Array.isArray(acceptedCategories) ? acceptedCategories : [];

  if (list.length === 0) {
    return {
      status: 'unspecified',
      points: 20,
      rank: 2,
      label: 'no category restrictions specified',
    };
  }

  const exactMatch = list.some(
    (item) => typeof item === 'string' && item.trim().toLowerCase() === normalizedTarget
  );

  if (exactMatch) {
    return {
      status: 'exact_match',
      points: 40,
      rank: 3,
      label: `exact category match for '${donationCategory}'`,
    };
  }

  return {
    status: 'incompatible',
    points: 0,
    rank: 1,
    label: `category '${donationCategory}' is not in accepted categories`,
  };
}

function computeDistanceScore(distanceKm) {
  if (distanceKm === null) {
    return 0;
  }
  const ratio = Math.max(0, 1 - distanceKm / MAX_DISTANCE_DECAY_KM);
  return Math.round(20 * ratio * 100) / 100;
}

function deriveMatchStrength(categoryStatus, score) {
  if (categoryStatus === 'incompatible') {
    return 'weak';
  }
  if (categoryStatus === 'exact_match' && score >= 75) {
    return 'strong';
  }
  return 'moderate';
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

async function fetchVisibleReservedMealsByNgo(supabase) {
  const { data: matches, error: matchError } = await supabase
    .from('donation_matches')
    .select('donation_id, ngo_id, status')
    .in('status', ['reserved', 'confirmed']);

  if (matchError) {
    throw matchError;
  }

  if (!matches || matches.length === 0) {
    return new Map();
  }

  const donationIds = Array.from(new Set(matches.map((m) => m.donation_id)));
  const { data: donations, error: donError } = await supabase
    .from('food_donations')
    .select('id, quantity_meals, status')
    .in('id', donationIds)
    .in('status', ['reserved', 'picked_up', 'in_transit']);

  if (donError) {
    throw donError;
  }

  const mealsByDonationId = new Map(
    (donations || []).map((d) => [d.id, d.quantity_meals])
  );

  const reservedByNgo = new Map();
  for (const m of matches) {
    const qty = mealsByDonationId.get(m.donation_id) || 0;
    if (qty > 0) {
      reservedByNgo.set(m.ngo_id, (reservedByNgo.get(m.ngo_id) || 0) + qty);
    }
  }

  return reservedByNgo;
}

export async function getRecommendedNgosForDonation(supabase, user, donationId) {
  await requireActiveCallerProfile(supabase, user);

  const { data: donation, error: donationError } = await supabase
    .from('food_donations')
    .select(
      'id, restaurant_id, food_name, category, quantity_meals, status, pickup_deadline'
    )
    .eq('id', donationId)
    .maybeSingle();

  if (donationError) {
    throw donationError;
  }

  if (!donation) {
    throw new NotFoundError('Food donation not found.');
  }

  const { data: restaurantOrg, error: restError } = await supabase
    .from('organizations')
    .select('id, owner_id, organization_type, latitude, longitude, is_verified, is_active')
    .eq('id', donation.restaurant_id)
    .maybeSingle();

  if (restError) {
    throw restError;
  }

  if (!restaurantOrg || restaurantOrg.owner_id !== user.id) {
    throw new ForbiddenError(
      'Only the restaurant owner of this donation may view recommended NGO matches.'
    );
  }

  if (donation.status !== 'available') {
    throw new ConflictError(
      `NGO recommendations are only available when donation status is available (current: ${donation.status}).`
    );
  }

  const { data: ngoOrgs, error: ngoError } = await supabase
    .from('organizations')
    .select(
      'id, name, organization_type, latitude, longitude, capacity_meals, accepted_food_categories, is_verified, is_active'
    )
    .eq('organization_type', 'ngo')
    .eq('is_verified', true)
    .eq('is_active', true);

  if (ngoError) {
    throw ngoError;
  }

  const visibleReservedByNgo = await fetchVisibleReservedMealsByNgo(supabase);

  const recommendations = [];

  for (const ngo of ngoOrgs || []) {
    if (
      ngo.organization_type !== 'ngo' ||
      ngo.is_verified !== true ||
      ngo.is_active !== true
    ) {
      continue;
    }

    const configuredCapacity = Number.isInteger(ngo.capacity_meals)
      ? ngo.capacity_meals
      : 0;
    const visibleReserved = visibleReservedByNgo.get(ngo.id) || 0;
    const visibleUpperBoundRemaining = configuredCapacity - visibleReserved;

    // Exclude NGOs that definitely cannot hold this donation's meal quantity.
    if (configuredCapacity <= 0 || visibleUpperBoundRemaining < donation.quantity_meals) {
      continue;
    }

    const distanceKm = calculateHaversineKm(
      restaurantOrg.latitude,
      restaurantOrg.longitude,
      ngo.latitude,
      ngo.longitude
    );
    const categoryEval = evaluateCategoryCompatibility(
      donation.category,
      ngo.accepted_food_categories
    );

    const verificationPoints = 25;
    const categoryPoints = categoryEval.points;
    // Partial points only: cross-restaurant NGO reservations cannot be verified under RLS.
    const capacityPoints = 5;
    const distancePoints = computeDistanceScore(distanceKm);
    const score =
      Math.round(
        (verificationPoints + categoryPoints + capacityPoints + distancePoints) * 100
      ) / 100;

    const distanceText =
      distanceKm !== null ? `${distanceKm} km away` : 'distance unavailable (missing coordinates)';
    const capacityText = `configured capacity ${configuredCapacity} meals (${visibleReserved} reserved with your restaurant; cross-restaurant reservations verified on reserve)`;

    recommendations.push({
      organizationId: ngo.id,
      organizationName: ngo.name,
      organizationType: ngo.organization_type,
      verification: {
        isVerified: true,
        isActive: true,
        ownerProfileActive: 'unverified_by_rls',
      },
      distance: {
        available: distanceKm !== null,
        km: distanceKm,
      },
      categoryCompatibility: {
        status: categoryEval.status,
        donationCategory: donation.category,
        acceptedCategories: Array.isArray(ngo.accepted_food_categories)
          ? ngo.accepted_food_categories
          : [],
      },
      capacity: {
        status: 'unverified',
        eligible: null,
        configuredCapacityMeals: configuredCapacity,
        visibleReservedMeals: visibleReserved,
        requiredMeals: donation.quantity_meals,
        note: 'Cross-restaurant active NGO reservations are hidden by RLS; exact remaining capacity is enforced atomically by reserve_food_donation().',
      },
      score,
      matchStrength: deriveMatchStrength(categoryEval.status, score),
      scoreBreakdown: {
        verificationPoints,
        categoryPoints,
        capacityPoints,
        distancePoints,
      },
      _categoryRank: categoryEval.rank,
      explanation: `Verified active NGO; ${categoryEval.label}; ${distanceText}; ${capacityText}.`,
    });
  }

  recommendations.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b._categoryRank !== a._categoryRank) return b._categoryRank - a._categoryRank;
    if (a.distance.km !== null && b.distance.km !== null) {
      if (a.distance.km !== b.distance.km) return a.distance.km - b.distance.km;
    } else if (a.distance.km !== null || b.distance.km !== null) {
      return a.distance.km !== null ? -1 : 1;
    }
    if (b.capacity.configuredCapacityMeals !== a.capacity.configuredCapacityMeals) {
      return b.capacity.configuredCapacityMeals - a.capacity.configuredCapacityMeals;
    }
    return a.organizationName.localeCompare(b.organizationName);
  });

  return {
    donationId: donation.id,
    limitations: [
      'Cross-restaurant active NGO reservations are hidden by donation_matches RLS; capacity is checked as an upper bound (configured capacity minus visible own-restaurant reservations) and enforced atomically at reservation time.',
      'NGO owner profile is_active state is not directly readable by restaurant callers due to profiles RLS and is enforced at reservation time by reserve_food_donation().',
    ],
    recommendations: recommendations.map(({ _categoryRank, ...publicFields }) => publicFields),
  };
}
