import { ForbiddenError, UnauthorizedError } from '../utils/appError.js';

/**
 * Verifies against public.profiles (using caller-scoped req.supabase under RLS)
 * that the authenticated user has an active administrator profile.
 * Never trusts user_metadata, app_metadata alone, or client-supplied flags.
 */
export async function requireAdmin(req, _res, next) {
  try {
    if (!req.supabase || !req.user?.id) {
      return next(new UnauthorizedError('Authentication is required.'));
    }

    const { data, error } = await req.supabase
      .from('profiles')
      .select('id, full_name, email, role, is_active')
      .eq('id', req.user.id)
      .maybeSingle();

    if (error) {
      return next(error);
    }

    if (!data || data.is_active !== true || data.role !== 'admin') {
      return next(
        new ForbiddenError('Active administrator privileges are required.')
      );
    }

    req.adminProfile = data;
    return next();
  } catch (error) {
    return next(error);
  }
}

export default requireAdmin;
