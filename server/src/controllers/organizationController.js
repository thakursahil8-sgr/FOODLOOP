import {
  createOrganization,
  getOrganizationById,
  listOrganizations,
  updateOrganization,
} from '../services/organizationService.js';
import {
  validateCreateOrganizationPayload,
  validateListOrganizationsQuery,
  validateOrganizationId,
  validateUpdateOrganizationPayload,
} from '../validators/organizationValidator.js';

export async function listOrganizationsController(req, res, next) {
  try {
    const filters = validateListOrganizationsQuery(req.query);
    const organizations = await listOrganizations(req.supabase, req.user, filters);
    res.status(200).json({ organizations });
  } catch (error) {
    next(error);
  }
}

export async function getOrganizationByIdController(req, res, next) {
  try {
    const organizationId = validateOrganizationId(req.params.id);
    const organization = await getOrganizationById(
      req.supabase,
      req.user,
      organizationId
    );
    res.status(200).json({ organization });
  } catch (error) {
    next(error);
  }
}

export async function createOrganizationController(req, res, next) {
  try {
    const payload = validateCreateOrganizationPayload(req.body);
    const organization = await createOrganization(req.supabase, req.user, payload);
    res.status(201).json({ organization });
  } catch (error) {
    next(error);
  }
}

export async function updateOrganizationController(req, res, next) {
  try {
    const organizationId = validateOrganizationId(req.params.id);
    const updates = validateUpdateOrganizationPayload(req.body);
    const organization = await updateOrganization(
      req.supabase,
      req.user,
      organizationId,
      updates
    );
    res.status(200).json({ organization });
  } catch (error) {
    next(error);
  }
}
