import { ValidationError } from '../utils/appError.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIST_ALLOWED_KEYS = new Set(['unread_only', 'limit', 'offset']);

export function validateNotificationId(id) {
  if (typeof id !== 'string' || !UUID_REGEX.test(id)) {
    throw new ValidationError('Invalid notification id format.');
  }
  return id;
}

export function validateListNotificationsQuery(query = {}) {
  const safeQuery = query && typeof query === 'object' ? query : {};
  const unknown = Object.keys(safeQuery).filter((k) => !LIST_ALLOWED_KEYS.has(k));
  if (unknown.length > 0) {
    throw new ValidationError(
      `Unsupported query parameters: ${unknown.join(', ')}.`
    );
  }

  let unreadOnly = false;
  if (Object.hasOwn(safeQuery, 'unread_only')) {
    if (safeQuery.unread_only !== 'true' && safeQuery.unread_only !== 'false') {
      throw new ValidationError('unread_only must be true or false.');
    }
    unreadOnly = safeQuery.unread_only === 'true';
  }

  let limit = 30;
  if (Object.hasOwn(safeQuery, 'limit')) {
    const parsed = Number(safeQuery.limit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      throw new ValidationError('limit must be an integer between 1 and 100.');
    }
    limit = parsed;
  }

  let offset = 0;
  if (Object.hasOwn(safeQuery, 'offset')) {
    const parsed = Number(safeQuery.offset);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10000) {
      throw new ValidationError('offset must be an integer between 0 and 10000.');
    }
    offset = parsed;
  }

  return { unreadOnly, limit, offset };
}
