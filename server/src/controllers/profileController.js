import {
  createMyProfile,
  getMyProfile,
  updateMyProfile,
} from '../services/profileService.js';
import {
  validateCreateProfilePayload,
  validateGetMyProfileQuery,
  validateUpdateProfilePayload,
} from '../validators/profileValidator.js';

export async function getMyProfileController(req, res, next) {
  try {
    validateGetMyProfileQuery(req.query);
    const profile = await getMyProfile(req.supabase, req.user);
    res.status(200).json({ profile });
  } catch (error) {
    next(error);
  }
}

export async function createProfileController(req, res, next) {
  try {
    const payload = validateCreateProfilePayload(req.body);
    const profile = await createMyProfile(req.supabase, req.user, payload);
    res.status(201).json({ profile });
  } catch (error) {
    next(error);
  }
}

export async function updateMyProfileController(req, res, next) {
  try {
    const updates = validateUpdateProfilePayload(req.body);
    const profile = await updateMyProfile(req.supabase, req.user, updates);
    res.status(200).json({ profile });
  } catch (error) {
    next(error);
  }
}
