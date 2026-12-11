import { Router } from 'express';
import { requireAuth } from '../middleware/authContext.js';
import {
  cancelMatchController,
  confirmMatchReceiptController,
  getMatchByIdController,
  listMatchesController,
} from '../controllers/matchController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listMatchesController);
router.get('/:id', getMatchByIdController);
router.post('/:id/confirm-receipt', confirmMatchReceiptController);
router.post('/:id/cancel', cancelMatchController);

export default router;
