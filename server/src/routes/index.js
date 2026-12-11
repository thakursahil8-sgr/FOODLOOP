import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import profileRoutes from './profileRoutes.js';
import organizationRoutes from './organizationRoutes.js';
import donationRoutes from './donationRoutes.js';
import volunteerRoutes from './volunteerRoutes.js';
import matchRoutes from './matchRoutes.js';
import deliveryRoutes from './deliveryRoutes.js';
import adminRoutes from './adminRoutes.js';
import notificationRoutes from './notificationRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/profiles', profileRoutes);
router.use('/organizations', organizationRoutes);
router.use('/donations', donationRoutes);
router.use('/volunteers', volunteerRoutes);
router.use('/matches', matchRoutes);
router.use('/deliveries', deliveryRoutes);
router.use('/admin', adminRoutes);
router.use('/notifications', notificationRoutes);

export default router;
