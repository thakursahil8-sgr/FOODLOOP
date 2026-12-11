import { ValidationError } from '../utils/appError.js';

const VOLUNTEER_CREATE_FIELDS = new Set([
  'transport_type',
  'max_delivery_meals',
  'available',
  'latitude',
  'longitude',
]);

const VOLUNTEER_UPDATE_FIELDS = new Set([
  'transport_type',
  'max_delivery_meals',
  'available',
  'latitude',
  'longitude',
]);

const ALLOWED_TRANSPORT_TYPES = new Set([
  'walking',
  'bicycle',
  'scooter',
  'car',
  'van',
  'refrigerated_van',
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

function validateTransportType(value) {
  if (typeof value !== 'string' || !ALLOWED_TRANSPORT_TYPES.has(value)) {
    throw new ValidationError(
      'transport_type must be one of: walking, bicycle, scooter, car, van, refrigerated_van.'
    );
  }
  return value;
}

function validateMaxDeliveryMeals(value) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 1000) {
    throw new ValidationError(
      'max_delivery_meals must be an integer between 1 and 1000.'
    );
  }
  return value;
}

export function validateCreateVolunteerPayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, VOLUNTEER_CREATE_FIELDS);

  if (!Object.hasOwn(body, 'transport_type')) {
    throw new ValidationError('transport_type is required.');
  }

  const payload = {
    transport_type: validateTransportType(body.transport_type),
    ...validateCoordinatesPair(body),
  };

  if (Object.hasOwn(body, 'max_delivery_meals')) {
    payload.max_delivery_meals = validateMaxDeliveryMeals(body.max_delivery_meals);
  }

  if (Object.hasOwn(body, 'available')) {
    if (typeof body.available !== 'boolean') {
      throw new ValidationError('available must be a boolean.');
    }
    payload.available = body.available;
  }

  return payload;
}

export function validateUpdateVolunteerPayload(body) {
  assertPlainObject(body);
  rejectDisallowedFields(body, VOLUNTEER_UPDATE_FIELDS);

  const updates = {
    ...validateCoordinatesPair(body),
  };

  if (Object.hasOwn(body, 'transport_type')) {
    updates.transport_type = validateTransportType(body.transport_type);
  }

  if (Object.hasOwn(body, 'max_delivery_meals')) {
    updates.max_delivery_meals = validateMaxDeliveryMeals(body.max_delivery_meals);
  }

  if (Object.hasOwn(body, 'available')) {
    if (typeof body.available !== 'boolean') {
      throw new ValidationError('available must be a boolean.');
    }
    updates.available = body.available;
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError(
      'At least one editable field (transport_type, max_delivery_meals, available, latitude, or longitude) is required.'
    );
  }

  return updates;
}
