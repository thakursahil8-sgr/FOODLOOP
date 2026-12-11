import { Router } from 'express';
import { requireAuth } from '../middleware/authContext.js';
import {
  createVolunteerController,
  getMyVolunteerCertificatesController,
  getMyVolunteerController,
  updateMyVolunteerController,
} from '../controllers/volunteerController.js';

const router = Router();

router.use(requireAuth);

router.get('/me', getMyVolunteerController);
router.get('/me/certificates', getMyVolunteerCertificatesController);
router.post('/', createVolunteerController);
router.patch('/me', updateMyVolunteerController);

export default router;
