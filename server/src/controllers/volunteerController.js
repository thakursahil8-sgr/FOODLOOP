import {
  createMyVolunteerProfile,
  getMyVolunteerCertificates,
  getMyVolunteerProfile,
  updateMyVolunteerProfile,
} from '../services/volunteerService.js';
import {
  validateCreateVolunteerPayload,
  validateUpdateVolunteerPayload,
} from '../validators/volunteerValidator.js';

export async function getMyVolunteerController(req, res, next) {
  try {
    const volunteer = await getMyVolunteerProfile(req.supabase, req.user);
    res.status(200).json({ volunteer });
  } catch (error) {
    next(error);
  }
}

export async function createVolunteerController(req, res, next) {
  try {
    const payload = validateCreateVolunteerPayload(req.body);
    const volunteer = await createMyVolunteerProfile(req.supabase, req.user, payload);
    res.status(201).json({ volunteer });
  } catch (error) {
    next(error);
  }
}

export async function updateMyVolunteerController(req, res, next) {
  try {
    const updates = validateUpdateVolunteerPayload(req.body);
    const volunteer = await updateMyVolunteerProfile(req.supabase, req.user, updates);
    res.status(200).json({ volunteer });
  } catch (error) {
    next(error);
  }
}

export async function getMyVolunteerCertificatesController(req, res, next) {
  try {
    const result = await getMyVolunteerCertificates(req.supabase, req.user);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
