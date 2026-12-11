import { ValidationError } from '../utils/appError.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FILENAME_REGEX =
  /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(jpg|jpeg|png|webp)$/i;

const LIST_ALLOWED_QUERY_KEYS = new Set(['status', 'limit', 'offset']);

const ALLOWED_DELIVERY_STATUSES = new Set([
  'assigned',
  'en_route_pickup',
  'picked_up',
  'in_transit',
  'delivered',
  'cancelled',
]);

const ALLOWED_TARGET_STATUSES = new Set([
  'en_route_pickup',
  'picked_up',
  'in_transit',
  'delivered',
  'cancelled',
]);

const STATUS_UPDATE_ALLOWED_FIELDS = new Set([
  'status',
  'pickup_time',
  'delivery_time',
  'proof_image_url',
]);

const PROOF_URL_ALLOWED_FIELDS = new Set(['filename']);

function assertPlainObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
}

function rejectDisallowedFields(body, allowedFields) {
  const disallowed = Object.keys(body).filter((key) => !allowedFields.has(key));
  if (disallowed.length > 0) {
    throw new ValidationError(
      `Disallowed or unknown fields: ${disallowed.join(', ')}.`,
      { disallowedFields: disallowed }
    );
  }
}

function validateTimestamp(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ValidationError(`${label} must be a valid ISO-8601 timestamp string.`);
  }
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    throw new ValidationError(`${label} must be a valid ISO-8601 timestamp string.`);
  }
  return new Date(ms).toISOString();
}

export function validateDeliveryId(id) {
  if (typeof id !== 'string' || !UUID_REGEX.test(id)) {
    throw new ValidationError('Invalid delivery id format.');
  }
  return id;
}

export function validateListDeliveriesQuery(query) {
  const safeQuery = query && typeof query === 'object' ? query : {};
  const unknown = Object.keys(safeQuery).filter(
    (key) => !LIST_ALLOWED_QUERY_KEYS.has(key)
  );
  if (unknown.length > 0) {
    throw new ValidationError(
      `Unsupported query parameters: ${unknown.join(', ')}.`,
      { unsupportedParams: unknown }
    );
  }

  const filters = {
    status: null,
    limit: 20,
    offset: 0,
  };

  if (Object.hasOwn(safeQuery, 'status')) {
    if (
      typeof safeQuery.status !== 'string' ||
      !ALLOWED_DELIVERY_STATUSES.has(safeQuery.status)
    ) {
      throw new ValidationError('Invalid delivery status filter.');
    }
    filters.status = safeQuery.status;
  }

  if (Object.hasOwn(safeQuery, 'limit')) {
    const parsedLimit = Number(safeQuery.limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw new ValidationError('limit must be an integer between 1 and 50.');
    }
    filters.limit = parsedLimit;
  }

  if (Object.hasOwn(safeQuery, 'offset')) {
    const parsedOffset = Number(safeQuery.offset);
    if (!Number.isInteger(parsedOffset) || parsedOffset < 0 || parsedOffset > 10000) {
      throw new ValidationError('offset must be an integer between 0 and 10000.');
    }
    filters.offset = parsedOffset;
  }

  return filters;
}

export function validateProofUploadPayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, PROOF_URL_ALLOWED_FIELDS);

  if (typeof body.filename !== 'string') {
    throw new ValidationError('filename is required.');
  }
  const filename = body.filename.trim();
  if (
    filename !== body.filename ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes('%') ||
    !FILENAME_REGEX.test(filename)
  ) {
    throw new ValidationError(
      'filename must be a safe image name ending in .jpg, .jpeg, .png, or .webp.'
    );
  }

  return { filename };
}

export function validateUpdateDeliveryStatusPayload(deliveryId, body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, STATUS_UPDATE_ALLOWED_FIELDS);

  if (
    typeof body.status !== 'string' ||
    !ALLOWED_TARGET_STATUSES.has(body.status)
  ) {
    throw new ValidationError(
      'status must be one of: en_route_pickup, picked_up, in_transit, delivered, cancelled.'
    );
  }

  const updates = { status: body.status };

  if (Object.hasOwn(body, 'pickup_time')) {
    if (body.pickup_time === null) {
      updates.pickup_time = null;
    } else {
      updates.pickup_time = validateTimestamp(body.pickup_time, 'pickup_time');
    }
  }

  if (Object.hasOwn(body, 'delivery_time')) {
    if (body.delivery_time === null) {
      updates.delivery_time = null;
    } else {
      updates.delivery_time = validateTimestamp(body.delivery_time, 'delivery_time');
    }
  }

  if (Object.hasOwn(body, 'proof_image_url')) {
    if (typeof body.proof_image_url !== 'string') {
      throw new ValidationError('proof_image_url must be a canonical storage path string.');
    }
    const path = body.proof_image_url.trim();
    const expectedPrefix = `${deliveryId}/`;
    const leaf = path.startsWith(expectedPrefix) ? path.slice(expectedPrefix.length) : '';
    if (
      path !== body.proof_image_url ||
      path.includes('..') ||
      path.includes('%') ||
      path.includes('\\') ||
      !path.startsWith(expectedPrefix) ||
      !FILENAME_REGEX.test(leaf)
    ) {
      throw new ValidationError(
        'proof_image_url must follow canonical path <delivery_id>/<filename>.(jpg|jpeg|png|webp).'
      );
    }
    updates.proof_image_url = path;
  }

  if (updates.status === 'picked_up' && !updates.pickup_time) {
    throw new ValidationError('pickup_time is required when marking a delivery as picked_up.');
  }

  if (updates.status === 'delivered') {
    if (!updates.delivery_time) {
      throw new ValidationError('delivery_time is required when marking a delivery as delivered.');
    }
    if (!updates.proof_image_url) {
      throw new ValidationError('proof_image_url is required when marking a delivery as delivered.');
    }
  }

  if (updates.pickup_time && updates.delivery_time) {
    if (Date.parse(updates.delivery_time) < Date.parse(updates.pickup_time)) {
      throw new ValidationError('delivery_time cannot precede pickup_time.');
    }
  }

  return updates;
}
