import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService.js';
import {
  validateListNotificationsQuery,
  validateNotificationId,
} from '../validators/notificationValidator.js';

export async function listNotificationsController(req, res, next) {
  try {
    const filters = validateListNotificationsQuery(req.query);
    const result = await listNotifications(req.supabase, req.user, filters);
    res.status(200).json({
      notifications: result.notifications,
      unreadCount: result.unreadCount,
      pagination: {
        limit: filters.limit,
        offset: filters.offset,
        count: result.notifications.length,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function markNotificationReadController(req, res, next) {
  try {
    const id = validateNotificationId(req.params.id);
    const notification = await markNotificationRead(req.supabase, req.user, id);
    res.status(200).json({ notification });
  } catch (error) {
    next(error);
  }
}

export async function markAllNotificationsReadController(req, res, next) {
  try {
    const result = await markAllNotificationsRead(req.supabase, req.user);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
