import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { isFrontendSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  ApiError,
  createMyProfile,
  getMyProfile,
  getMyVolunteerProfile,
  listOrganizations,
} from '../lib/api';
import { getCurrentPathname, navigate } from '../lib/navigation';

const AuthContext = createContext(null);

const PENDING_ROLE_STORAGE_PREFIX = 'foodloop_pending_role_request:';

function normalizeEmailKey(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function readPendingRoleHint(email) {
  const key = normalizeEmailKey(email);
  if (!key) return null;
  try {
    const val = window.localStorage.getItem(`${PENDING_ROLE_STORAGE_PREFIX}${key}`);
    return val === 'restaurant' || val === 'ngo' ? val : null;
  } catch {
    return null;
  }
}

function writePendingRoleHint(email, role) {
  const key = normalizeEmailKey(email);
  if (!key) return;
  try {
    if (role === 'restaurant' || role === 'ngo') {
      window.localStorage.setItem(`${PENDING_ROLE_STORAGE_PREFIX}${key}`, role);
    } else {
      window.localStorage.removeItem(`${PENDING_ROLE_STORAGE_PREFIX}${key}`);
    }
  } catch {
    // Ignore storage unavailability
  }
}

function removePendingRoleHint(email) {
  const key = normalizeEmailKey(email);
  if (!key) return;
  try {
    window.localStorage.removeItem(`${PENDING_ROLE_STORAGE_PREFIX}${key}`);
  } catch {
    // Ignore storage unavailability
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [profileMissing, setProfileMissing] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [orgsError, setOrgsError] = useState(null);
  const [volunteerProfile, setVolunteerProfile] = useState(null);
  const [volunteerMissing, setVolunteerMissing] = useState(false);
  const [volunteerLoading, setVolunteerLoading] = useState(false);
  const [volunteerError, setVolunteerError] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('signin');
  const [pendingRoleRequest, setPendingRoleRequest] = useState(null);
  const [passwordRecoveryActive, setPasswordRecoveryActive] = useState(false);
  const [passwordRecoveryError, setPasswordRecoveryError] = useState(null);

  const skipNextAuthReloadRef = useRef(false);
  const lastLoadedUserIdRef = useRef(null);
  const recoveryEventRef = useRef(false);

  const clearAccountData = useCallback(() => {
    lastLoadedUserIdRef.current = null;
    setProfile(null);
    setProfileMissing(false);
    setProfileError(null);
    setOrganizations([]);
    setOrgsError(null);
    setVolunteerProfile(null);
    setVolunteerMissing(false);
    setVolunteerError(null);
    setPendingRoleRequest(null);
  }, []);

  const loadAccountContext = useCallback(
    async (activeSession) => {
      if (!activeSession?.access_token) {
        clearAccountData();
        return;
      }

      const incomingUserId = activeSession.user?.id || null;
      if (
        lastLoadedUserIdRef.current &&
        incomingUserId &&
        lastLoadedUserIdRef.current !== incomingUserId
      ) {
        clearAccountData();
      }
      lastLoadedUserIdRef.current = incomingUserId;

      setProfileLoading(true);
      setProfileError(null);
      setProfileMissing(false);
      setOrgsError(null);
      setVolunteerError(null);
      setVolunteerMissing(false);

      try {
        const res = await getMyProfile();
        const loadedProfile = res?.profile || null;
        setProfile(loadedProfile);
        setProfileMissing(!loadedProfile);

        const userEmail = loadedProfile?.email || activeSession.user?.email;
        if (loadedProfile && loadedProfile.role === 'volunteer') {
          const hint = readPendingRoleHint(userEmail);
          setPendingRoleRequest(hint);
        } else if (loadedProfile) {
          removePendingRoleHint(userEmail);
          setPendingRoleRequest(null);
        }

        if (
          loadedProfile &&
          (loadedProfile.role === 'restaurant' || loadedProfile.role === 'ngo')
        ) {
          setOrgsLoading(true);
          try {
            const orgRes = await listOrganizations({ mine: 'true' });
            setOrganizations(
              Array.isArray(orgRes?.organizations) ? orgRes.organizations : []
            );
          } catch (orgErr) {
            setOrganizations([]);
            setOrgsError(
              orgErr instanceof ApiError
                ? orgErr.message
                : 'Unable to load your organizations.'
            );
          } finally {
            setOrgsLoading(false);
          }
        } else {
          setOrganizations([]);
        }

        if (loadedProfile && loadedProfile.role === 'volunteer') {
          setVolunteerLoading(true);
          try {
            const volRes = await getMyVolunteerProfile();
            const loadedVol = volRes?.volunteer || null;
            setVolunteerProfile(loadedVol);
            setVolunteerMissing(!loadedVol);
          } catch (volErr) {
            setVolunteerProfile(null);
            if (volErr instanceof ApiError && volErr.status === 404) {
              setVolunteerMissing(true);
              setVolunteerError(null);
            } else {
              setVolunteerMissing(false);
              setVolunteerError(
                volErr instanceof ApiError
                  ? volErr.message
                  : 'Unable to load your volunteer profile.'
              );
            }
          } finally {
            setVolunteerLoading(false);
          }
        } else {
          setVolunteerProfile(null);
          setVolunteerMissing(false);
        }
      } catch (err) {
        setProfile(null);
        setOrganizations([]);
        setVolunteerProfile(null);
        setVolunteerMissing(false);
        if (err instanceof ApiError && err.status === 404) {
          setProfileMissing(true);
          setProfileError(null);
        } else if (err instanceof ApiError && err.isUnauthorized) {
          setProfileError('Your session has expired. Please sign in again.');
        } else {
          setProfileError(
            err instanceof ApiError
              ? err.message
              : 'Unable to verify your FoodLoop profile.'
          );
        }
      } finally {
        setProfileLoading(false);
      }
    },
    [clearAccountData]
  );

  useEffect(() => {
    let mounted = true;

    if (!isFrontendSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return () => {
        mounted = false;
      };
    }

    const searchParams = new URLSearchParams(window.location.search);
    const rawHash = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(rawHash);

    const urlError =
      hashParams.get('error') || searchParams.get('error') || null;
    const urlErrorCode =
      hashParams.get('error_code') || searchParams.get('error_code') || null;
    const urlErrorDesc =
      hashParams.get('error_description') ||
      searchParams.get('error_description') ||
      null;
    const urlFlowType =
      hashParams.get('type') || searchParams.get('type') || null;

    const scrubAuthParamsFromUrl = () => {
      if (window.location.hash || window.location.search) {
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname
        );
      }
    };

    if (urlError || urlErrorCode) {
      const expiredOrInvalid =
        /expired|invalid|denied/i.test(
          `${urlError || ''} ${urlErrorCode || ''} ${urlErrorDesc || ''}`
        ) || urlFlowType === 'recovery';

      setPasswordRecoveryActive(false);
      setPasswordRecoveryError(
        expiredOrInvalid
          ? 'Your password recovery link is invalid or has expired. Please request a new recovery email below.'
          : 'Unable to verify the authentication link. Please try requesting a new email.'
      );
      setAuthModalMode('forgot');
      setAuthModalOpen(true);
      scrubAuthParamsFromUrl();
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        const currentSession = data?.session || null;
        setSession(currentSession);
        setAuthLoading(false);
        if (urlFlowType === 'recovery') {
          if (currentSession && !urlError && !urlErrorCode) {
            recoveryEventRef.current = true;
            setPasswordRecoveryActive(true);
            setPasswordRecoveryError(null);
            setAuthModalMode('recovery');
            setAuthModalOpen(true);
          } else if (!currentSession && !urlError && !urlErrorCode) {
            setPasswordRecoveryActive(false);
            setPasswordRecoveryError(
              'Your password recovery session is missing or expired. Please request a new recovery email.'
            );
            setAuthModalMode('forgot');
            setAuthModalOpen(true);
          }
          scrubAuthParamsFromUrl();
        }
        if (currentSession) {
          loadAccountContext(currentSession);
        }
      })
      .catch(() => {
        if (!mounted) return;
        setAuthLoading(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession || null);
        if (event === 'PASSWORD_RECOVERY') {
          recoveryEventRef.current = true;
          setPasswordRecoveryActive(true);
          setPasswordRecoveryError(null);
          setAuthModalMode('recovery');
          setAuthModalOpen(true);
          scrubAuthParamsFromUrl();
        }
        if (skipNextAuthReloadRef.current) {
          skipNextAuthReloadRef.current = false;
          return;
        }
        if (nextSession) {
          loadAccountContext(nextSession);
          if (
            event === 'SIGNED_IN' &&
            !recoveryEventRef.current &&
            urlFlowType !== 'recovery' &&
            getCurrentPathname() === '/'
          ) {
            navigate('/dashboard');
          }
        } else {
          clearAccountData();
        }
      }
    );

    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [clearAccountData, loadAccountContext]);

  const signInWithPassword = useCallback(async (email, password) => {
    if (!isFrontendSupabaseConfigured || !supabase) {
      throw new Error('Supabase Auth is not configured in frontend environment.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      throw error;
    }
    return data;
  }, []);

  /**
   * Registers a new Supabase Auth user without trusting client-supplied roles in user_metadata.
   * If a session is immediately issued, provisions the backend profile via POST /api/profiles.
   */
  const signUpWithPassword = useCallback(
    async ({ fullName, email, phone, password, requestedRole }) => {
      if (!isFrontendSupabaseConfigured || !supabase) {
        throw new Error('Supabase Auth is not configured in frontend environment.');
      }

      if (requestedRole === 'admin') {
        throw new Error('Administrator accounts cannot be self-registered.');
      }

      skipNextAuthReloadRef.current = true;
      let authData;
      try {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });

        if (error) {
          skipNextAuthReloadRef.current = false;
          throw error;
        }

        // Supabase returns empty identities when email already exists and confirmation is enabled
        if (
          data?.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          skipNextAuthReloadRef.current = false;
          throw new Error(
            'An account with this email is already registered. Please sign in instead.'
          );
        }

        authData = data;
      } catch (err) {
        skipNextAuthReloadRef.current = false;
        throw err;
      }

      if (!authData?.session) {
        skipNextAuthReloadRef.current = false;
        if (requestedRole === 'restaurant' || requestedRole === 'ngo') {
          writePendingRoleHint(email, requestedRole);
          setPendingRoleRequest(requestedRole);
        }
        return {
          requiresEmailConfirmation: true,
          profileCreated: false,
          profile: null,
        };
      }

      setSession(authData.session);
      if (requestedRole === 'restaurant' || requestedRole === 'ngo') {
        writePendingRoleHint(email, requestedRole);
        setPendingRoleRequest(requestedRole);
      } else {
        removePendingRoleHint(email);
        setPendingRoleRequest(null);
      }

      try {
        const profileRes = await createMyProfile({
          full_name: fullName.trim(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
        });
        await loadAccountContext(authData.session);
        return {
          requiresEmailConfirmation: false,
          profileCreated: true,
          profile: profileRes?.profile || null,
        };
      } catch (profileErr) {
        await loadAccountContext(authData.session);
        return {
          requiresEmailConfirmation: false,
          profileCreated: false,
          profileError:
            profileErr instanceof ApiError
              ? profileErr.message
              : 'Account created, but profile setup requires completion below.',
          profile: null,
        };
      }
    },
    [loadAccountContext]
  );

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    recoveryEventRef.current = false;
    setPasswordRecoveryActive(false);
    clearAccountData();
    navigate('/', { replace: true });
  }, [clearAccountData]);

  const refreshAccountContext = useCallback(async () => {
    if (!supabase) return;
    try {
      await supabase.auth.refreshSession();
    } catch {
      // Fall back to existing session check if refresh fails transiently
    }
    const { data } = await supabase.auth.getSession();
    const currentSession = data?.session || null;
    setSession(currentSession);
    await loadAccountContext(currentSession);
  }, [loadAccountContext]);

  const clearPendingRoleRequest = useCallback(() => {
    removePendingRoleHint(profile?.email || session?.user?.email);
    setPendingRoleRequest(null);
  }, [profile?.email, session?.user?.email]);

  const requestPasswordReset = useCallback(async (email) => {
    if (!isFrontendSupabaseConfigured || !supabase) {
      throw new Error('Supabase Auth is not configured in frontend environment.');
    }
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });
    if (error) {
      throw error;
    }
  }, []);

  const completePasswordRecovery = useCallback(
    async (newPassword) => {
      if (!isFrontendSupabaseConfigured || !supabase) {
        throw new Error('Supabase Auth is not configured in frontend environment.');
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        throw new Error(
          'Your recovery session has expired or is invalid. Please request a new recovery email.'
        );
      }

      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        throw error;
      }

      if (typeof window !== 'undefined' && (window.location.hash || window.location.search)) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      recoveryEventRef.current = false;
      setPasswordRecoveryActive(false);
      setPasswordRecoveryError(null);
      await supabase.auth.signOut();
      setSession(null);
      clearAccountData();
    },
    [clearAccountData]
  );

  const dismissPasswordRecovery = useCallback(() => {
    recoveryEventRef.current = false;
    setPasswordRecoveryActive(false);
    setPasswordRecoveryError(null);
    setAuthModalOpen(false);
  }, []);

  const openAuthModal = useCallback((mode = 'signin') => {
    const allowedModes = new Set(['signin', 'signup', 'forgot', 'recovery']);
    setAuthModalMode(allowedModes.has(mode) ? mode : 'signin');
    setAuthModalOpen(true);
  }, []);

  const value = {
    isSupabaseReady: isFrontendSupabaseConfigured,
    session,
    user: session?.user || null,
    authLoading,
    profile,
    profileMissing,
    profileLoading,
    profileError,
    organizations,
    orgsLoading,
    orgsError,
    volunteerProfile,
    volunteerMissing,
    volunteerLoading,
    volunteerError,
    pendingRoleRequest,
    clearPendingRoleRequest,
    passwordRecoveryActive,
    passwordRecoveryError,
    authModalOpen,
    authModalMode,
    setAuthModalMode,
    openAuthModal,
    closeAuthModal: () => setAuthModalOpen(false),
    signInWithPassword,
    signUpWithPassword,
    requestPasswordReset,
    completePasswordRecovery,
    dismissPasswordRecovery,
    signOut,
    refreshAccountContext,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
