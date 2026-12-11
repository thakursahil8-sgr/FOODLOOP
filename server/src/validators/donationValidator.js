import { ValidationError } from '../utils/appError.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CREATE_DONATION_ALLOWED_FIELDS = new Set([
  'restaurant_id',
  'food_name',
  'category',
  'description',
  'quantity_meals',
  'prepared_at',
  'pickup_deadline',
  'storage_method',
  'donor_safety_confirmed',
]);

const RESERVE_ALLOWED_FIELDS = new Set(['ngo_id']);
const IMAGE_UPLOAD_URL_ALLOWED_FIELDS = new Set(['filename']);
const ATTACH_IMAGE_ALLOWED_FIELDS = new Set(['image_url']);
const FILENAME_REGEX =
  /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(jpg|jpeg|png|webp)$/i;

const LIST_ALLOWED_QUERY_KEYS = new Set([
  'status',
  'category',
  'storage_method',
  'restaurant_id',
  'mine',
  'limit',
  'offset',
  'sort',
]);

const ALLOWED_DONATION_STATUSES = new Set([
  'available',
  'reserved',
  'picked_up',
  'in_transit',
  'delivered',
  'expired',
  'cancelled',
]);

const ALLOWED_STORAGE_METHODS = new Set([
  'ambient',
  'refrigerated',
  'hot_held',
  'frozen',
]);

const ALLOWED_SORT_OPTIONS = new Set([
  'created_at_desc',
  'pickup_deadline_asc',
]);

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

export function validateUuid(value, label = 'id') {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw new ValidationError(`Invalid ${label} format.`);
  }
  return value;
}

function validateRequiredText(value, label, minLen, maxLen) {
  if (typeof value !== 'string') {
    throw new ValidationError(`${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new ValidationError(
      `${label} must be between ${minLen} and ${maxLen} characters.`
    );
  }
  return trimmed;
}

function validateDescription(value) {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError('description must be a string or null.');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > 1000) {
    throw new ValidationError('description cannot exceed 1000 characters.');
  }
  return trimmed;
}

function validateQuantityMeals(value) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > 100000) {
    throw new ValidationError('quantity_meals must be a positive integer (1 to 100000).');
  }
  return value;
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

export function validateCreateDonationPayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, CREATE_DONATION_ALLOWED_FIELDS);

  for (const requiredField of [
    'food_name',
    'category',
    'quantity_meals',
    'prepared_at',
    'pickup_deadline',
    'storage_method',
  ]) {
    if (!Object.hasOwn(body, requiredField)) {
      throw new ValidationError(`${requiredField} is required.`);
    }
  }

  const preparedAtIso = validateTimestamp(body.prepared_at, 'prepared_at');
  const pickupDeadlineIso = validateTimestamp(body.pickup_deadline, 'pickup_deadline');

  if (Date.parse(pickupDeadlineIso) <= Date.parse(preparedAtIso)) {
    throw new ValidationError('pickup_deadline must be later than prepared_at.');
  }

  if (Date.parse(pickupDeadlineIso) <= Date.now()) {
    throw new ValidationError('pickup_deadline must be in the future.');
  }

  if (
    typeof body.storage_method !== 'string' ||
    !ALLOWED_STORAGE_METHODS.has(body.storage_method)
  ) {
    throw new ValidationError(
      'storage_method must be one of: ambient, refrigerated, hot_held, frozen.'
    );
  }

  const payload = {
    food_name: validateRequiredText(body.food_name, 'food_name', 2, 200),
    category: validateRequiredText(body.category, 'category', 2, 100),
    quantity_meals: validateQuantityMeals(body.quantity_meals),
    prepared_at: preparedAtIso,
    pickup_deadline: pickupDeadlineIso,
    storage_method: body.storage_method,
  };

  if (Object.hasOwn(body, 'restaurant_id')) {
    payload.restaurant_id = validateUuid(body.restaurant_id, 'restaurant_id');
  }

  if (Object.hasOwn(body, 'description')) {
    payload.description = validateDescription(body.description);
  }

  if (Object.hasOwn(body, 'donor_safety_confirmed')) {
    if (typeof body.donor_safety_confirmed !== 'boolean') {
      throw new ValidationError('donor_safety_confirmed must be a boolean.');
    }
    payload.donor_safety_confirmed = body.donor_safety_confirmed;
  }

  return payload;
}

export function validateListDonationsQuery(query) {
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
    category: null,
    storageMethod: null,
    restaurantId: null,
    mineOnly: false,
    limit: 20,
    offset: 0,
    sort: 'created_at_desc',
  };

  if (Object.hasOwn(safeQuery, 'status')) {
    if (
      typeof safeQuery.status !== 'string' ||
      !ALLOWED_DONATION_STATUSES.has(safeQuery.status)
    ) {
      throw new ValidationError('Invalid donation status filter.');
    }
    filters.status = safeQuery.status;
  }

  if (Object.hasOwn(safeQuery, 'category')) {
    filters.category = validateRequiredText(safeQuery.category, 'category', 2, 100);
  }

  if (Object.hasOwn(safeQuery, 'storage_method')) {
    if (
      typeof safeQuery.storage_method !== 'string' ||
      !ALLOWED_STORAGE_METHODS.has(safeQuery.storage_method)
    ) {
      throw new ValidationError('Invalid storage_method filter.');
    }
    filters.storageMethod = safeQuery.storage_method;
  }

  if (Object.hasOwn(safeQuery, 'restaurant_id')) {
    filters.restaurantId = validateUuid(safeQuery.restaurant_id, 'restaurant_id');
  }

  if (Object.hasOwn(safeQuery, 'mine')) {
    if (safeQuery.mine !== 'true' && safeQuery.mine !== 'false') {
      throw new ValidationError('mine must be true or false.');
    }
    filters.mineOnly = safeQuery.mine === 'true';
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

  if (Object.hasOwn(safeQuery, 'sort')) {
    if (
      typeof safeQuery.sort !== 'string' ||
      !ALLOWED_SORT_OPTIONS.has(safeQuery.sort)
    ) {
      throw new ValidationError('sort must be created_at_desc or pickup_deadline_asc.');
    }
    filters.sort = safeQuery.sort;
  }

  return filters;
}

export function validateReserveDonationPayload(body) {
  if (body === undefined || body === null) {
    return {};
  }
  assertPlainObject(body);
  rejectDisallowedFields(body, RESERVE_ALLOWED_FIELDS);

  const payload = {};
  if (Object.hasOwn(body, 'ngo_id')) {
    payload.ngo_id = validateUuid(body.ngo_id, 'ngo_id');
  }

  return payload;
}

export function validateDonationImageUploadPayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, IMAGE_UPLOAD_URL_ALLOWED_FIELDS);

  if (typeof body.filename !== 'string') {
    throw new ValidationError('filename must be a non-empty string.');
  }

  const trimmed = body.filename.trim();
  if (
    trimmed !== body.filename ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('%') ||
    !FILENAME_REGEX.test(trimmed)
  ) {
    throw new ValidationError(
      'filename must match <name>.(jpg|jpeg|png|webp) without path segments.'
    );
  }

  return { filename: trimmed };
}

export function validateAttachDonationImagePayload(restaurantId, donationId, body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, ATTACH_IMAGE_ALLOWED_FIELDS);

  if (typeof body.image_url !== 'string') {
    throw new ValidationError('image_url must be a canonical storage path string.');
  }

  const path = body.image_url.trim();
  const expectedPrefix = `${restaurantId}/${donationId}/`;
  const leaf = path.startsWith(expectedPrefix) ? path.slice(expectedPrefix.length) : '';
  if (
    path !== body.image_url ||
    path.includes('..') ||
    path.includes('%') ||
    path.includes('\\') ||
    !path.startsWith(expectedPrefix) ||
    !FILENAME_REGEX.test(leaf)
  ) {
    throw new ValidationError(
      'image_url must follow canonical path <restaurant_id>/<donation_id>/<filename>.(jpg|jpeg|png|webp).'
    );
  }

  return { image_url: path };
}
