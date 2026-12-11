import {
  claimDeliveryTask,
  createDeliveryProofUploadUrl,
  getDeliveryById,
  getDeliveryProofSignedUrl,
  getVolunteerProgressSummary,
  listAvailableDeliveryTasks,
  listDeliveries,
  updateDeliveryStatus,
} from '../services/deliveryService.js';
import {
  validateDeliveryId,
  validateListDeliveriesQuery,
  validateProofUploadPayload,
  validateUpdateDeliveryStatusPayload,
} from '../validators/deliveryValidator.js';

export async function listDeliveriesController(req, res, next) {
  try {
    const filters = validateListDeliveriesQuery(req.query);
    const result = await listDeliveries(req.supabase, req.user, filters);
    res.status(200).json({
      deliveries: result.deliveries,
      stats: result.stats,
      pagination: {
        limit: filters.limit,
        offset: filters.offset,
        count: result.deliveries.length,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getDeliveryByIdController(req, res, next) {
  try {
    const deliveryId = validateDeliveryId(req.params.id);
    const delivery = await getDeliveryById(req.supabase, req.user, deliveryId);
    res.status(200).json({ delivery });
  } catch (error) {
    next(error);
  }
}

export async function updateDeliveryStatusController(req, res, next) {
  try {
    const deliveryId = validateDeliveryId(req.params.id);
    const updates = validateUpdateDeliveryStatusPayload(deliveryId, req.body);
    const delivery = await updateDeliveryStatus(
      req.supabase,
      req.user,
      deliveryId,
      updates
    );
    const volunteerProgress =
      delivery.status === 'delivered'
        ? await getVolunteerProgressSummary(req.supabase, delivery.volunteer_id)
        : null;
    res.status(200).json({
      delivery,
      ...(volunteerProgress ? { volunteerProgress } : {}),
    });
  } catch (error) {
    next(error);
  }
}

export async function listAvailableTasksController(req, res, next) {
  try {
    const tasks = await listAvailableDeliveryTasks(req.supabase, req.user);
    res.status(200).json({ tasks });
  } catch (error) {
    next(error);
  }
}

export async function claimDeliveryTaskController(req, res, next) {
  try {
    const matchId = validateDeliveryId(req.params.id);
    const delivery = await claimDeliveryTask(req.supabase, req.user, matchId);
    res.status(201).json({ delivery });
  } catch (error) {
    next(error);
  }
}

export async function createDeliveryProofUploadUrlController(req, res, next) {
  try {
    const deliveryId = validateDeliveryId(req.params.id);
    const { filename } = validateProofUploadPayload(req.body);
    const result = await createDeliveryProofUploadUrl(
      req.supabase,
      req.user,
      deliveryId,
      filename
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getDeliveryProofSignedUrlController(req, res, next) {
  try {
    const deliveryId = validateDeliveryId(req.params.id);
    const result = await getDeliveryProofSignedUrl(
      req.supabase,
      req.user,
      deliveryId
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
