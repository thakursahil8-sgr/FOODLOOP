import { isFrontendSupabaseConfigured, supabase } from './supabaseClient';

const RAW_API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'API_ERROR', details = null, isNetworkError = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.isNetworkError = isNetworkError;
    this.isUnauthorized = status === 401 || code === 'UNAUTHORIZED';
    this.isForbidden = status === 403 || code === 'FORBIDDEN';
  }
}

async function getAccessToken() {
  if (!isFrontendSupabaseConfigured || !supabase) {
    throw new ApiError('Supabase authentication is not configured in frontend environment.', {
      status: 503,
      code: 'AUTH_NOT_CONFIGURED',
    });
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new ApiError('Unable to read authentication session. Please sign in again.', {
      status: 401,
      code: 'UNAUTHORIZED',
    });
  }

  const accessToken = data?.session?.access_token;
  if (!accessToken) {
    throw new ApiError('Your session has expired or you are not signed in.', {
      status: 401,
      code: 'UNAUTHORIZED',
    });
  }

  return accessToken;
}

function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const serialized = searchParams.toString();
  return serialized ? `?${serialized}` : '';
}

async function safeParseJson(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function apiRequest(path, { method = 'GET', body, query, requiresAuth = true } = {}) {
  const headers = new Headers();

  if (requiresAuth) {
    const accessToken = await getAccessToken();
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let serializedBody;
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
    serializedBody = JSON.stringify(body);
  }

  const url = `${API_BASE_URL}${path}${buildQueryString(query)}`;

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: serializedBody,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the FoodLoop server. Please verify the backend is running and try again.',
      {
        status: 0,
        code: 'NETWORK_ERROR',
        isNetworkError: true,
      }
    );
  }

  const data = await safeParseJson(response);

  if (!response.ok) {
    const code = data?.error || (response.status === 401 ? 'UNAUTHORIZED' : 'API_ERROR');
    const message =
      data?.message ||
      (response.status === 401
        ? 'Your session is invalid or expired. Please sign in again.'
        : response.status === 403
          ? 'You do not have permission to perform this action.'
          : 'Request failed.');

    throw new ApiError(message, {
      status: response.status,
      code,
      details: data?.details || null,
    });
  }

  return data;
}

// Health
export const getApiHealth = () => apiRequest('/health', { requiresAuth: false });

// Profiles (Phase 2A)
export const getMyProfile = () => apiRequest('/profiles/me');
export const createMyProfile = (payload) =>
  apiRequest('/profiles', { method: 'POST', body: payload });
export const updateMyProfile = (updates) =>
  apiRequest('/profiles/me', { method: 'PATCH', body: updates });

// Organizations (Phase 2B)
export const listOrganizations = (query) =>
  apiRequest('/organizations', { query });
export const getOrganizationById = (id) =>
  apiRequest(`/organizations/${encodeURIComponent(id)}`);
export const createOrganization = (payload) =>
  apiRequest('/organizations', { method: 'POST', body: payload });
export const updateOrganization = (id, updates) =>
  apiRequest(`/organizations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: updates,
  });

// Donations, Matching & Reservations (Phase 2C)
export const listDonations = (query) =>
  apiRequest('/donations', { query });
export const getDonationById = (id) =>
  apiRequest(`/donations/${encodeURIComponent(id)}`);
export const createDonation = (payload) =>
  apiRequest('/donations', { method: 'POST', body: payload });
export const getDonationMatches = (id) =>
  apiRequest(`/donations/${encodeURIComponent(id)}/matches`);
export const reserveDonation = (id, payload = {}) =>
  apiRequest(`/donations/${encodeURIComponent(id)}/reserve`, {
    method: 'POST',
    body: payload,
  });

// Volunteers (Phase 2D)
export const getMyVolunteerProfile = () => apiRequest('/volunteers/me');
export const createVolunteerProfile = (payload) =>
  apiRequest('/volunteers', { method: 'POST', body: payload });
export const updateMyVolunteerProfile = (updates) =>
  apiRequest('/volunteers/me', { method: 'PATCH', body: updates });

// Donation Matches / Reservations (Phase 2D)
export const listMatches = (query) => apiRequest('/matches', { query });
export const getMatchById = (id) =>
  apiRequest(`/matches/${encodeURIComponent(id)}`);
export const cancelMatchReservation = (id) =>
  apiRequest(`/matches/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  });
export const confirmMatchReceipt = (id) =>
  apiRequest(`/matches/${encodeURIComponent(id)}/confirm-receipt`, {
    method: 'POST',
  });

// Notifications
export const listNotifications = (query) =>
  apiRequest('/notifications', { query });
export const markNotificationRead = (id) =>
  apiRequest(`/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
  });
export const markAllNotificationsRead = () =>
  apiRequest('/notifications/read-all', {
    method: 'POST',
  });

// Volunteer Effort Score & Milestone Certificates
export const getMyVolunteerCertificates = () =>
  apiRequest('/volunteers/me/certificates');

// Donation Photos (Phase 2C/2D storage integration)
export const createDonationImageUploadUrl = (id, filename) =>
  apiRequest(`/donations/${encodeURIComponent(id)}/image-upload-url`, {
    method: 'POST',
    body: { filename },
  });
export const attachDonationImage = (id, imageUrl) =>
  apiRequest(`/donations/${encodeURIComponent(id)}/image`, {
    method: 'PATCH',
    body: { image_url: imageUrl },
  });
export const getDonationImageUrl = (id) =>
  apiRequest(`/donations/${encodeURIComponent(id)}/image-url`);

// Deliveries, Available Tasks & Delivery Proofs (Phase 2D)
export const listDeliveries = (query) => apiRequest('/deliveries', { query });
export const listAvailableDeliveryTasks = () =>
  apiRequest('/deliveries/available');
export const claimDeliveryTask = (matchId) =>
  apiRequest(`/deliveries/${encodeURIComponent(matchId)}/claim`, {
    method: 'POST',
  });
export const getDeliveryById = (id) =>
  apiRequest(`/deliveries/${encodeURIComponent(id)}`);
export const updateDeliveryStatus = (id, payload) =>
  apiRequest(`/deliveries/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: payload,
  });
export const createDeliveryProofUploadUrl = (id, filename) =>
  apiRequest(`/deliveries/${encodeURIComponent(id)}/proof-upload-url`, {
    method: 'POST',
    body: { filename },
  });
export const getDeliveryProofUrl = (id) =>
  apiRequest(`/deliveries/${encodeURIComponent(id)}/proof-url`);

const ALLOWED_PROOF_MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function uploadDeliveryProof(deliveryId, file) {
  if (!isFrontendSupabaseConfigured || !supabase) {
    throw new ApiError('Supabase storage is not configured in frontend environment.', {
      status: 503,
      code: 'STORAGE_NOT_CONFIGURED',
    });
  }

  if (!file) {
    throw new ApiError('Please select a delivery proof image.', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  const ext = ALLOWED_PROOF_MIME_TO_EXT[file.type];
  if (!ext) {
    throw new ApiError('Delivery proof must be a JPG, PNG, or WEBP image.', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new ApiError('Delivery proof image must be 5 MB or smaller.', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  const safeFilename = `proof-${Date.now()}.${ext}`;
  const { objectPath, token } = await createDeliveryProofUploadUrl(deliveryId, safeFilename);

  if (!objectPath || !token) {
    throw new ApiError('Unable to initialize delivery proof upload.', {
      status: 502,
      code: 'UPLOAD_INIT_FAILED',
    });
  }

  const { error } = await supabase.storage
    .from('delivery-proofs')
    .uploadToSignedUrl(objectPath, token, file, {
      contentType: file.type,
    });

  if (error) {
    throw new ApiError(error.message || 'Failed to upload delivery proof image.', {
      status: 400,
      code: 'STORAGE_UPLOAD_FAILED',
    });
  }

  return { objectPath };
}

export async function uploadDonationImage(donationId, file) {
  if (!isFrontendSupabaseConfigured || !supabase) {
    throw new ApiError('Supabase storage is not configured in frontend environment.', {
      status: 503,
      code: 'STORAGE_NOT_CONFIGURED',
    });
  }

  if (!file) {
    throw new ApiError('Please select a food donation image.', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  const ext = ALLOWED_PROOF_MIME_TO_EXT[file.type];
  if (!ext) {
    throw new ApiError('Food photo must be a JPG, PNG, or WEBP image.', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new ApiError('Food photo must be 5 MB or smaller.', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  const safeFilename = `donation-${Date.now()}.${ext}`;
  const { objectPath, token } = await createDonationImageUploadUrl(
    donationId,
    safeFilename
  );

  if (!objectPath || !token) {
    throw new ApiError('Unable to initialize donation image upload.', {
      status: 502,
      code: 'UPLOAD_INIT_FAILED',
    });
  }

  const { error } = await supabase.storage
    .from('donation-images')
    .uploadToSignedUrl(objectPath, token, file, {
      contentType: file.type,
    });

  if (error) {
    throw new ApiError(error.message || 'Failed to upload food photo.', {
      status: 400,
      code: 'STORAGE_UPLOAD_FAILED',
    });
  }

  const attachRes = await attachDonationImage(donationId, objectPath);
  return {
    objectPath,
    donation: attachRes?.donation || null,
  };
}

// Admin Role Provisioning & Organization Verification
export const adminListUsers = (query) =>
  apiRequest('/admin/users', { query });
export const adminUpdateUserRole = (userId, role) =>
  apiRequest(`/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: { role },
  });
export const adminReconcileUserRole = (userId) =>
  apiRequest(`/admin/users/${encodeURIComponent(userId)}/reconcile-role`, {
    method: 'POST',
  });
export const adminListOrganizations = (query) =>
  apiRequest('/admin/organizations', { query });
export const adminVerifyOrganization = (organizationId, updates) =>
  apiRequest(`/admin/organizations/${encodeURIComponent(organizationId)}/verification`, {
    method: 'PATCH',
    body: updates,
  });
