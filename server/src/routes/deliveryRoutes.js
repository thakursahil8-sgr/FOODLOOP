import { Router } from 'express';
import { requireAuth } from '../middleware/authContext.js';
import {
  claimDeliveryTaskController,
  createDeliveryProofUploadUrlController,
  getDeliveryByIdController,
  getDeliveryProofSignedUrlController,
  listAvailableTasksController,
  listDeliveriesController,
  updateDeliveryStatusController,
} from '../controllers/deliveryController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listDeliveriesController);
router.get('/available', listAvailableTasksController);
router.post('/:id/claim', claimDeliveryTaskController);
router.get('/:id', getDeliveryByIdController);
router.patch('/:id/status', updateDeliveryStatusController);
router.post('/:id/proof-upload-url', createDeliveryProofUploadUrlController);
router.get('/:id/proof-url', getDeliveryProofSignedUrlController);

export default router;
