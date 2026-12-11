import {
  attachDonationImage,
  createDonation,
  createDonationImageUploadUrl,
  getDonationById,
  getDonationImageSignedUrl,
  listDonations,
  reserveDonation,
} from '../services/donationService.js';
import { getRecommendedNgosForDonation } from '../services/matchingService.js';
import {
  validateCreateDonationPayload,
  validateDonationImageUploadPayload,
  validateListDonationsQuery,
  validateReserveDonationPayload,
  validateUuid,
} from '../validators/donationValidator.js';

export async function createDonationController(req, res, next) {
  try {
    const payload = validateCreateDonationPayload(req.body);
    const donation = await createDonation(req.supabase, req.user, payload);
    res.status(201).json({ donation });
  } catch (error) {
    next(error);
  }
}

export async function listDonationsController(req, res, next) {
  try {
    const filters = validateListDonationsQuery(req.query);
    const donations = await listDonations(req.supabase, req.user, filters);
    res.status(200).json({
      donations,
      pagination: {
        limit: filters.limit,
        offset: filters.offset,
        count: donations.length,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getDonationByIdController(req, res, next) {
  try {
    const donationId = validateUuid(req.params.id, 'donation id');
    const donation = await getDonationById(req.supabase, req.user, donationId);
    res.status(200).json({ donation });
  } catch (error) {
    next(error);
  }
}

export async function reserveDonationController(req, res, next) {
  try {
    const donationId = validateUuid(req.params.id, 'donation id');
    const payload = validateReserveDonationPayload(req.body);
    const reservation = await reserveDonation(
      req.supabase,
      req.user,
      donationId,
      payload
    );
    res.status(200).json({ reservation });
  } catch (error) {
    next(error);
  }
}

export async function getDonationMatchesController(req, res, next) {
  try {
    const donationId = validateUuid(req.params.id, 'donation id');
    const result = await getRecommendedNgosForDonation(
      req.supabase,
      req.user,
      donationId
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function createDonationImageUploadUrlController(req, res, next) {
  try {
    const donationId = validateUuid(req.params.id, 'donation id');
    const { filename } = validateDonationImageUploadPayload(req.body);
    const result = await createDonationImageUploadUrl(
      req.supabase,
      req.user,
      donationId,
      filename
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function attachDonationImageController(req, res, next) {
  try {
    const donationId = validateUuid(req.params.id, 'donation id');
    const donation = await attachDonationImage(
      req.supabase,
      req.user,
      donationId,
      req.body
    );
    res.status(200).json({ donation });
  } catch (error) {
    next(error);
  }
}

export async function getDonationImageSignedUrlController(req, res, next) {
  try {
    const donationId = validateUuid(req.params.id, 'donation id');
    const result = await getDonationImageSignedUrl(
      req.supabase,
      req.user,
      donationId
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
