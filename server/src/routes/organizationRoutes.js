import { Router } from 'express';
import { requireAuth } from '../middleware/authContext.js';
import {
  createOrganizationController,
  getOrganizationByIdController,
  listOrganizationsController,
  updateOrganizationController,
} from '../controllers/organizationController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listOrganizationsController);
router.get('/:id', getOrganizationByIdController);
router.post('/', createOrganizationController);
router.patch('/:id', updateOrganizationController);

export default router;
