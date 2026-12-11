import { ValidationError } from '../utils/appError.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIST_ALLOWED_QUERY_KEYS = new Set(['status', 'limit', 'offset']);

const ALLOWED_MATCH_STATUSES = new Set([
  'suggested',
  'reserved',
  'confirmed',
  'declined',
  'cancelled',
  'completed',
]);

export function validateMatchId(id) {
  if (typeof id !== 'string' || !UUID_REGEX.test(id)) {
    throw new ValidationError('Invalid match id format.');
  }
  return id;
}

export function validateListMatchesQuery(query) {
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
      !ALLOWED_MATCH_STATUSES.has(safeQuery.status)
    ) {
      throw new ValidationError('Invalid match status filter.');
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
