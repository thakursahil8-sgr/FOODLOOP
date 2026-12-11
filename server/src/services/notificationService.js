import { ForbiddenError, NotFoundError } from '../utils/appError.js';

const NOTIFICATION_COLUMNS = 'id, user_id, title, message, is_read, created_at';

async function requireActiveCallerProfile(supabase, user) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data || data.is_active !== true) {
    throw new ForbiddenError('An active user profile is required.');
  }
  return data;
}

export async function listNotifications(supabase, user, filters) {
  await requireActiveCallerProfile(supabase, user);

  let query = supabase
    .from('notifications')
    .select(NOTIFICATION_COLUMNS)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (filters.unreadOnly) {
    query = query.eq('is_read', false);
  }

  query = query.range(filters.offset, filters.offset + filters.limit - 1);

  const [{ data, error }, { count: unreadCount, error: countErr }] =
    await Promise.all([
      query,
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false),
    ]);

  if (error) throw error;
  if (countErr) throw countErr;

  return {
    notifications: data || [],
    unreadCount: unreadCount ?? 0,
  };
}

export async function markNotificationRead(supabase, user, notificationId) {
  await requireActiveCallerProfile(supabase, user);

  const { data, error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId)
    .eq('user_id', user.id)
    .select(NOTIFICATION_COLUMNS)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new NotFoundError('Notification not found.');
  }
  return data;
}

export async function markAllNotificationsRead(supabase, user) {
  await requireActiveCallerProfile(supabase, user);

  const { data, error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', user.id)
    .eq('is_read', false)
    .select('id');

  if (error) throw error;
  return { updatedCount: Array.isArray(data) ? data.length : 0 };
}
