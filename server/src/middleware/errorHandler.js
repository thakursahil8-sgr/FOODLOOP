import { env } from '../config/env.js';
import { AppError } from '../utils/appError.js';

const sanitizeMessage = (message) => {
  if (typeof message !== 'string' || !message.trim()) {
    return 'An unexpected server error occurred.';
  }
  return message.replace(/\binternal\.[a-zA-Z0-9_]+/g, 'internal helper');
};

const mapRaiseException = (message) => {
  const safe = sanitizeMessage(message);

  if (/authentication required/i.test(safe)) {
    return { statusCode: 401, code: 'UNAUTHORIZED', message: safe };
  }
  if (/unauthorized|permission/i.test(safe)) {
    return { statusCode: 403, code: 'FORBIDDEN', message: safe };
  }
  if (/not found/i.test(safe)) {
    return { statusCode: 404, code: 'NOT_FOUND', message: safe };
  }
  if (/already|cannot|insufficient|immutable|invalid|required|must be|below|passed|concurrently|no longer available|not verified and active/i.test(safe)) {
    return { statusCode: 409, code: 'CONFLICT', message: safe };
  }

  return { statusCode: 400, code: 'DATABASE_RULE_ERROR', message: safe };
};

export function normalizeError(err) {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: sanitizeMessage(err.message),
      details: err.details || null,
    };
  }

  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err)) {
    return {
      statusCode: 400,
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body.',
      details: null,
    };
  }

  const dbCode = err?.code;
  if (typeof dbCode === 'string') {
    switch (dbCode) {
      case '23505':
        return {
          statusCode: 409,
          code: 'CONFLICT',
          message: 'A conflicting record already exists.',
          details: null,
        };
      case '23503':
        return {
          statusCode: 400,
          code: 'FOREIGN_KEY_VIOLATION',
          message: 'Referenced record does not exist or cannot be removed while referenced.',
          details: null,
        };
      case '23502':
        return {
          statusCode: 400,
          code: 'MISSING_REQUIRED_FIELD',
          message: 'A required field is missing.',
          details: null,
        };
      case '23514':
        return {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Input failed database validation rules.',
          details: null,
        };
      case '22P02':
        return {
          statusCode: 400,
          code: 'INVALID_FORMAT',
          message: 'Invalid identifier or input format.',
          details: null,
        };
      case '42501':
        return {
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'You do not have permission to perform this action.',
          details: null,
        };
      case 'PGRST116':
        return {
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Requested resource was not found.',
          details: null,
        };
      case 'PGRST301':
      case 'PGRST302':
        return {
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Invalid or expired authentication token.',
          details: null,
        };
      case 'P0001':
        return {
          ...mapRaiseException(err.message),
          details: null,
        };
      default:
        break;
    }
  }

  const fallbackStatus = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
  const isProd = env.nodeEnv === 'production';

  return {
    statusCode: fallbackStatus,
    code: fallbackStatus >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR',
    message:
      isProd && fallbackStatus >= 500
        ? 'An unexpected server error occurred.'
        : sanitizeMessage(err?.message),
    details: null,
  };
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} does not exist.`,
  });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const normalized = normalizeError(err);

  if (env.nodeEnv === 'production') {
    console.error('[API Error]', {
      statusCode: normalized.statusCode,
      code: normalized.code,
      method: req.method,
      path: req.originalUrl,
    });
  } else {
    console.error('[API Error]', err);
  }

  return res.status(normalized.statusCode).json({
    error: normalized.code,
    message: normalized.message,
    ...(normalized.details ? { details: normalized.details } : {}),
  });
}
