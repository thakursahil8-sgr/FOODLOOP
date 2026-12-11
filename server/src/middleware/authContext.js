import { createUserSupabaseClient } from '../config/supabase.js';
import {
  ServiceUnavailableError,
  UnauthorizedError,
} from '../utils/appError.js';

const BEARER_HEADER_REGEX = /^Bearer\s+(\S+)$/i;
const JWT_FORMAT_REGEX = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/**
 * Extracts and validates the Bearer JWT from the Authorization header.
 */
export function extractBearerToken(authorizationHeader) {
  if (typeof authorizationHeader !== 'string' || !authorizationHeader.trim()) {
    throw new UnauthorizedError('Authorization header is required.');
  }

  const trimmed = authorizationHeader.trim();
  const match = BEARER_HEADER_REGEX.exec(trimmed);
  if (!match) {
    throw new UnauthorizedError(
      'Malformed Authorization header. Expected "Bearer <token>".'
    );
  }

  const token = match[1];
  if (!JWT_FORMAT_REGEX.test(token)) {
    throw new UnauthorizedError('Malformed Bearer token.');
  }

  return token;
}

/**
 * Factory for JWT verification middleware that attaches req.supabase and req.user
 * exclusively from Supabase Auth verification (never from request body fields).
 */
export function createAuthContext({ createClient = createUserSupabaseClient } = {}) {
  return async function authContext(req, _res, next) {
    try {
      const accessToken = extractBearerToken(req.headers?.authorization);
      const supabase = createClient(accessToken);

      if (!supabase) {
        return next(
          new ServiceUnavailableError(
            'Supabase user authentication client is not configured.'
          )
        );
      }

      const { data, error } = await supabase.auth.getUser(accessToken);

      if (error) {
        if (error.name === 'AuthRetryableFetchError' || (error.status && error.status >= 500)) {
          return next(
            new ServiceUnavailableError(
              'Unable to verify authentication token with Supabase.'
            )
          );
        }
        return next(new UnauthorizedError('Invalid or expired authentication token.'));
      }

      if (!data?.user?.id) {
        return next(new UnauthorizedError('Invalid or expired authentication token.'));
      }

      req.supabase = supabase;
      req.user = data.user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export const requireAuth = createAuthContext();
export default requireAuth;
