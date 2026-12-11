import { Router } from 'express';
import { requireAuth } from '../middleware/authContext.js';
import {
  createProfileController,
  getMyProfileController,
  updateMyProfileController,
} from '../controllers/profileController.js';

const router = Router();

router.use(requireAuth);

router.get('/me', getMyProfileController);
router.post('/', createProfileController);
router.patch('/me', updateMyProfileController);

export default router;
