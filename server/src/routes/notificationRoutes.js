import { Router } from 'express';
import { requireAuth } from '../middleware/authContext.js';
import {
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
} from '../controllers/notificationController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listNotificationsController);
router.post('/read-all', markAllNotificationsReadController);
router.patch('/:id/read', markNotificationReadController);

export default router;
