import { ValidationError } from '../utils/appError.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ORG_ALLOWED_FIELDS = new Set([
  'name',
  'address',
  'latitude',
  'longitude',
  'accepted_food_categories',
]);

const LIST_ALLOWED_QUERY_KEYS = new Set(['organization_type', 'mine']);
const ALLOWED_ORG_TYPES = new Set(['restaurant', 'ngo']);

const MAX_CATEGORIES = 20;
const MIN_CATEGORY_LENGTH = 2;
const MAX_CATEGORY_LENGTH = 50;
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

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

function validateName(value) {
  if (typeof value !== 'string') {
    throw new ValidationError('name must be a string.');
  }
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 200) {
    throw new ValidationError('name must be between 2 and 200 characters.');
  }
  return trimmed;
}

function validateAddress(value) {
  if (typeof value !== 'string') {
    throw new ValidationError('address must be a string.');
  }
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 500) {
    throw new ValidationError('address must be between 3 and 500 characters.');
  }
  return trimmed;
}

function validateCoordinate(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ValidationError(`${label} must be a finite number.`);
  }
  if (value < min || value > max) {
    throw new ValidationError(`${label} must be between ${min} and ${max}.`);
  }
  return value;
}

function validateCoordinatesPair(body) {
  const hasLat = Object.hasOwn(body, 'latitude');
  const hasLng = Object.hasOwn(body, 'longitude');

  if (!hasLat && !hasLng) {
    return {};
  }

  if (hasLat !== hasLng) {
    throw new ValidationError(
      'latitude and longitude must both be provided together or both be null.'
    );
  }

  if (body.latitude === null && body.longitude === null) {
    return { latitude: null, longitude: null };
  }

  if (body.latitude === null || body.longitude === null) {
    throw new ValidationError(
      'latitude and longitude must both be provided together or both be null.'
    );
  }

  return {
    latitude: validateCoordinate(body.latitude, 'latitude', -90, 90),
    longitude: validateCoordinate(body.longitude, 'longitude', -180, 180),
  };
}

function validateCategories(value) {
  if (!Array.isArray(value)) {
    throw new ValidationError('accepted_food_categories must be an array of strings.');
  }
  if (value.length > MAX_CATEGORIES) {
    throw new ValidationError(
      `accepted_food_categories cannot contain more than ${MAX_CATEGORIES} items.`
    );
  }

  const normalized = [];
  const seen = new Set();

  for (const item of value) {
    if (typeof item !== 'string') {
      throw new ValidationError('Each item in accepted_food_categories must be a string.');
    }
    if (CONTROL_CHAR_REGEX.test(item)) {
      throw new ValidationError('Category items cannot contain control characters.');
    }
    const trimmed = item.trim();
    if (trimmed.length < MIN_CATEGORY_LENGTH || trimmed.length > MAX_CATEGORY_LENGTH) {
      throw new ValidationError(
        `Each category item must be between ${MIN_CATEGORY_LENGTH} and ${MAX_CATEGORY_LENGTH} characters.`
      );
    }
    const dedupeKey = trimmed.toLowerCase();
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      normalized.push(trimmed);
    }
  }

  return normalized;
}

export function validateOrganizationId(id) {
  if (typeof id !== 'string' || !UUID_REGEX.test(id)) {
    throw new ValidationError('Invalid organization id format.');
  }
  return id;
}

export function validateListOrganizationsQuery(query) {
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
    organizationType: null,
    mineOnly: false,
  };

  if (Object.hasOwn(safeQuery, 'organization_type')) {
    const rawType = safeQuery.organization_type;
    if (typeof rawType !== 'string' || !ALLOWED_ORG_TYPES.has(rawType)) {
      throw new ValidationError('organization_type must be restaurant or ngo.');
    }
    filters.organizationType = rawType;
  }

  if (Object.hasOwn(safeQuery, 'mine')) {
    const rawMine = safeQuery.mine;
    if (rawMine !== 'true' && rawMine !== 'false') {
      throw new ValidationError('mine must be true or false.');
    }
    filters.mineOnly = rawMine === 'true';
  }

  return filters;
}

export function validateCreateOrganizationPayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, ORG_ALLOWED_FIELDS);

  if (!Object.hasOwn(body, 'name')) {
    throw new ValidationError('name is required.');
  }
  if (!Object.hasOwn(body, 'address')) {
    throw new ValidationError('address is required.');
  }

  const payload = {
    name: validateName(body.name),
    address: validateAddress(body.address),
    ...validateCoordinatesPair(body),
  };

  if (Object.hasOwn(body, 'accepted_food_categories')) {
    payload.accepted_food_categories = validateCategories(body.accepted_food_categories);
  }

  return payload;
}

export function validateUpdateOrganizationPayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, ORG_ALLOWED_FIELDS);

  const updates = {
    ...validateCoordinatesPair(body),
  };

  if (Object.hasOwn(body, 'name')) {
    updates.name = validateName(body.name);
  }

  if (Object.hasOwn(body, 'address')) {
    updates.address = validateAddress(body.address);
  }

  if (Object.hasOwn(body, 'accepted_food_categories')) {
    updates.accepted_food_categories = validateCategories(body.accepted_food_categories);
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError(
      'At least one editable field (name, address, latitude, longitude, or accepted_food_categories) is required.'
    );
  }

  return updates;
}
