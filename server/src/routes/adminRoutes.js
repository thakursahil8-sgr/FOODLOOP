import { Router } from 'express';
import { requireAuth } from '../middleware/authContext.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import {
  listAdminOrganizationsController,
  listAdminUsersController,
  reconcileUserRoleController,
  updateUserRoleController,
  verifyOrganizationController,
} from '../controllers/adminController.js';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/users', listAdminUsersController);
router.patch('/users/:id/role', updateUserRoleController);
router.post('/users/:id/reconcile-role', reconcileUserRoleController);

router.get('/organizations', listAdminOrganizationsController);
router.patch('/organizations/:id/verification', verifyOrganizationController);

export default router;
