import { Router } from 'express';
import { requireAuth } from '../middleware/authContext.js';
import {
  attachDonationImageController,
  createDonationController,
  createDonationImageUploadUrlController,
  getDonationByIdController,
  getDonationImageSignedUrlController,
  getDonationMatchesController,
  listDonationsController,
  reserveDonationController,
} from '../controllers/donationController.js';

const router = Router();

router.use(requireAuth);

router.post('/', createDonationController);
router.get('/', listDonationsController);
router.get('/:id/matches', getDonationMatchesController);
router.post('/:id/image-upload-url', createDonationImageUploadUrlController);
router.patch('/:id/image', attachDonationImageController);
router.get('/:id/image-url', getDonationImageSignedUrlController);
router.get('/:id', getDonationByIdController);
router.post('/:id/reserve', reserveDonationController);

export default router;
