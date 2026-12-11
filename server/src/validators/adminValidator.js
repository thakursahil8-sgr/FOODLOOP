import { ForbiddenError, ValidationError } from '../utils/appError.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIST_USERS_ALLOWED_QUERY = new Set(['role', 'search', 'limit', 'offset']);
const LIST_ORGS_ALLOWED_QUERY = new Set([
  'organization_type',
  'is_verified',
  'is_active',
  'limit',
  'offset',
]);

const ALLOWED_FILTER_ROLES = new Set(['volunteer', 'restaurant', 'ngo', 'admin']);
const ALLOWED_TARGET_ROLES = new Set(['volunteer', 'restaurant', 'ngo']);
const ALLOWED_ORG_TYPES = new Set(['restaurant', 'ngo']);
const VERIFY_ORG_ALLOWED_FIELDS = new Set([
  'is_verified',
  'is_active',
  'capacity_meals',
]);

function assertPlainObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
}

function rejectDisallowedKeys(obj, allowedKeys, label = 'fields') {
  const disallowed = Object.keys(obj).filter((key) => !allowedKeys.has(key));
  if (disallowed.length > 0) {
    throw new ValidationError(
      `Disallowed or unknown ${label}: ${disallowed.join(', ')}.`,
      { disallowed }
    );
  }
}

function parsePagination(query) {
  let limit = 50;
  let offset = 0;

  if (query.limit !== undefined) {
    if (
      typeof query.limit !== 'string' ||
      !/^\d+$/.test(query.limit.trim())
    ) {
      throw new ValidationError('limit must be an integer between 1 and 100.');
    }
    const parsedLimit = Number(query.limit.trim());
    if (parsedLimit < 1 || parsedLimit > 100) {
      throw new ValidationError('limit must be an integer between 1 and 100.');
    }
    limit = parsedLimit;
  }

  if (query.offset !== undefined) {
    if (
      typeof query.offset !== 'string' ||
      !/^\d+$/.test(query.offset.trim())
    ) {
      throw new ValidationError('offset must be a non-negative integer.');
    }
    offset = Number(query.offset.trim());
  }

  return { limit, offset };
}

function parseBooleanFilter(value, label) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new ValidationError(`${label} must be true or false.`);
}

export function validateAdminUuidParam(value, label = 'id') {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw new ValidationError(`Invalid ${label} format.`);
  }
  return value;
}

export function validateAdminListUsersQuery(query = {}) {
  rejectDisallowedKeys(query, LIST_USERS_ALLOWED_QUERY, 'query parameters');
  const { limit, offset } = parsePagination(query);

  let role = null;
  if (query.role !== undefined && query.role !== '') {
    if (typeof query.role !== 'string' || !ALLOWED_FILTER_ROLES.has(query.role)) {
      throw new ValidationError(
        'role filter must be one of: volunteer, restaurant, ngo, admin.'
      );
    }
    role = query.role;
  }

  let search = null;
  if (query.search !== undefined && query.search !== '') {
    if (typeof query.search !== 'string') {
      throw new ValidationError('search must be a string.');
    }
    const trimmed = query.search.trim();
    if (trimmed.length > 100) {
      throw new ValidationError('search must be 100 characters or fewer.');
    }
    search = trimmed || null;
  }

  return { role, search, limit, offset };
}

export function validateUpdateUserRolePayload(body) {
  assertPlainObject(body);
  rejectDisallowedKeys(body, new Set(['role']));

  if (!Object.hasOwn(body, 'role') || typeof body.role !== 'string') {
    throw new ValidationError('role is required.');
  }

  if (body.role === 'admin') {
    throw new ForbiddenError('Promoting accounts to admin is not permitted via API.');
  }

  if (!ALLOWED_TARGET_ROLES.has(body.role)) {
    throw new ValidationError(
      'role must be one of: volunteer, restaurant, ngo.'
    );
  }

  return { role: body.role };
}

export function validateReconcileRolePayload(body) {
  if (body === undefined || body === null) {
    return {};
  }

  assertPlainObject(body);
  if (Object.keys(body).length > 0) {
    throw new ValidationError(
      'Role reconciliation does not accept client-supplied roles or request body fields.'
    );
  }

  return {};
}

export function validateAdminListOrganizationsQuery(query = {}) {
  rejectDisallowedKeys(query, LIST_ORGS_ALLOWED_QUERY, 'query parameters');
  const { limit, offset } = parsePagination(query);

  let organizationType = null;
  if (query.organization_type !== undefined && query.organization_type !== '') {
    if (
      typeof query.organization_type !== 'string' ||
      !ALLOWED_ORG_TYPES.has(query.organization_type)
    ) {
      throw new ValidationError(
        'organization_type must be restaurant or ngo.'
      );
    }
    organizationType = query.organization_type;
  }

  const isVerified =
    query.is_verified !== undefined && query.is_verified !== ''
      ? parseBooleanFilter(query.is_verified, 'is_verified')
      : null;

  const isActive =
    query.is_active !== undefined && query.is_active !== ''
      ? parseBooleanFilter(query.is_active, 'is_active')
      : null;

  return { organizationType, isVerified, isActive, limit, offset };
}

export function validateVerifyOrganizationPayload(body) {
  assertPlainObject(body);
  rejectDisallowedKeys(body, VERIFY_ORG_ALLOWED_FIELDS);

  const updates = {};

  if (Object.hasOwn(body, 'is_verified')) {
    if (typeof body.is_verified !== 'boolean') {
      throw new ValidationError('is_verified must be a boolean.');
    }
    updates.is_verified = body.is_verified;
  }

  if (Object.hasOwn(body, 'is_active')) {
    if (typeof body.is_active !== 'boolean') {
      throw new ValidationError('is_active must be a boolean.');
    }
    updates.is_active = body.is_active;
  }

  if (Object.hasOwn(body, 'capacity_meals')) {
    if (
      typeof body.capacity_meals !== 'number' ||
      !Number.isInteger(body.capacity_meals) ||
      body.capacity_meals < 0 ||
      body.capacity_meals > 100000
    ) {
      throw new ValidationError(
        'capacity_meals must be an integer between 0 and 100000.'
      );
    }
    updates.capacity_meals = body.capacity_meals;
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError(
      'At least one verification field (is_verified, is_active, or capacity_meals) is required.'
    );
  }

  return updates;
}
