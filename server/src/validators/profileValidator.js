import { ValidationError } from '../utils/appError.js';

const CREATE_ALLOWED_FIELDS = new Set(['full_name', 'phone']);
const UPDATE_ALLOWED_FIELDS = new Set(['full_name', 'phone']);
const PHONE_REGEX = /^[+\d\s().-]{5,30}$/;

function assertPlainObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
}

function rejectDisallowedFields(body, allowedFields) {
  const keys = Object.keys(body);
  const disallowed = keys.filter((key) => !allowedFields.has(key));
  if (disallowed.length > 0) {
    throw new ValidationError(
      `Disallowed or unknown fields: ${disallowed.join(', ')}.`,
      { disallowedFields: disallowed }
    );
  }
}

function validateFullName(value) {
  if (typeof value !== 'string') {
    throw new ValidationError('full_name must be a string.');
  }
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 200) {
    throw new ValidationError('full_name must be between 2 and 200 characters.');
  }
  return trimmed;
}

function validatePhone(value) {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError('phone must be a string or null.');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (!PHONE_REGEX.test(trimmed)) {
    throw new ValidationError(
      'phone must be 5 to 30 characters and contain only digits, spaces, +, -, (, ), or .'
    );
  }
  return trimmed;
}

/**
 * Validates GET /api/profiles/me query parameters to ensure no user ID override is attempted.
 */
export function validateGetMyProfileQuery(query) {
  if (query && (Object.hasOwn(query, 'id') || Object.hasOwn(query, 'user_id'))) {
    throw new ValidationError('Querying another user profile is not permitted.');
  }
}

/**
 * Validates POST /api/profiles payload against the strict creation allowlist.
 */
export function validateCreateProfilePayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, CREATE_ALLOWED_FIELDS);

  if (!Object.hasOwn(body, 'full_name')) {
    throw new ValidationError('full_name is required.');
  }

  const sanitized = {
    full_name: validateFullName(body.full_name),
  };

  if (Object.hasOwn(body, 'phone')) {
    sanitized.phone = validatePhone(body.phone);
  }

  return sanitized;
}

/**
 * Validates PATCH /api/profiles/me payload against the strict update allowlist.
 */
export function validateUpdateProfilePayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, UPDATE_ALLOWED_FIELDS);

  const updates = {};

  if (Object.hasOwn(body, 'full_name')) {
    updates.full_name = validateFullName(body.full_name);
  }

  if (Object.hasOwn(body, 'phone')) {
    updates.phone = validatePhone(body.phone);
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError(
      'At least one editable field (full_name or phone) is required.'
    );
  }

  return updates;
}
