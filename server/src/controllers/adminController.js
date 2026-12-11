import { getSupabaseAdmin } from '../config/supabase.js';
import {
  approveUserRole,
  listOrganizationsForAdmin,
  listUsersForAdmin,
  reconcileUserRoleMetadata,
  updateOrganizationVerification,
} from '../services/adminService.js';
import {
  validateAdminListOrganizationsQuery,
  validateAdminListUsersQuery,
  validateAdminUuidParam,
  validateReconcileRolePayload,
  validateUpdateUserRolePayload,
  validateVerifyOrganizationPayload,
} from '../validators/adminValidator.js';

export function createAdminControllers({
  getAdminClient = getSupabaseAdmin,
} = {}) {
  return {
    async listAdminUsersController(req, res, next) {
      try {
        const filters = validateAdminListUsersQuery(req.query);
        const users = await listUsersForAdmin(req.supabase, req.user, filters);
        res.status(200).json({
          users,
          pagination: {
            limit: filters.limit,
            offset: filters.offset,
            count: users.length,
          },
        });
      } catch (error) {
        next(error);
      }
    },

    async updateUserRoleController(req, res, next) {
      try {
        const targetUserId = validateAdminUuidParam(req.params.id, 'user id');
        const { role } = validateUpdateUserRolePayload(req.body);
        const result = await approveUserRole(
          req.supabase,
          req.user,
          targetUserId,
          role,
          { getAdminClient }
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    async reconcileUserRoleController(req, res, next) {
      try {
        const targetUserId = validateAdminUuidParam(req.params.id, 'user id');
        validateReconcileRolePayload(req.body);
        const result = await reconcileUserRoleMetadata(
          req.supabase,
          req.user,
          targetUserId,
          { getAdminClient }
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    async listAdminOrganizationsController(req, res, next) {
      try {
        const filters = validateAdminListOrganizationsQuery(req.query);
        const organizations = await listOrganizationsForAdmin(
          req.supabase,
          req.user,
          filters
        );
        res.status(200).json({
          organizations,
          pagination: {
            limit: filters.limit,
            offset: filters.offset,
            count: organizations.length,
          },
        });
      } catch (error) {
        next(error);
      }
    },

    async verifyOrganizationController(req, res, next) {
      try {
        const organizationId = validateAdminUuidParam(
          req.params.id,
          'organization id'
        );
        const updates = validateVerifyOrganizationPayload(req.body);
        const organization = await updateOrganizationVerification(
          req.supabase,
          req.user,
          organizationId,
          updates
        );
        res.status(200).json({ organization });
      } catch (error) {
        next(error);
      }
    },
  };
}

const defaultControllers = createAdminControllers();

export const {
  listAdminUsersController,
  updateUserRoleController,
  reconcileUserRoleController,
  listAdminOrganizationsController,
  verifyOrganizationController,
} = defaultControllers;
