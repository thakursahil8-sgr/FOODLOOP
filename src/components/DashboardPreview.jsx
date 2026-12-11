import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  LogIn,
  LogOut,
  UserPlus,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Menu,
  ArrowRight,
  Award,
  Truck,
} from 'lucide-react';
import { DashboardSidebar } from './DashboardSidebar';
import { FoodLoopLogo } from './FoodLoopLogo';
import { StatCard } from './StatCard';
import { DonationTable } from './DonationTable';
import { RightInsightPanel } from './RightInsightPanel';
import { DonationFormModal } from './DonationFormModal';
import { OrganizationModal } from './OrganizationModal';
import { NotificationBell } from './NotificationBell';
import { VolunteerCertificateModal } from './VolunteerCertificateModal';
import { WorkspaceMapPanel } from './WorkspaceMapPanel';
import {
  OrganizationSetupCard,
  ProfileSetupCard,
  VolunteerSetupCard,
} from './AccountSetupCard';
import { VolunteerDeliveryTable } from './VolunteerDeliveryTable';
import { VolunteerDeliveryPanel } from './VolunteerDeliveryPanel';
import { NgoReservationsTable } from './NgoReservationsTable';
import { AdminDashboardPanel } from './AdminDashboardPanel';
import { IMPACT_METRICS } from '../data/mockDashboardData';
import { useAuth } from '../context/AuthContext';
import { navigate } from '../lib/navigation';
import {
  ApiError,
  cancelMatchReservation,
  claimDeliveryTask,
  confirmMatchReceipt,
  getDeliveryById,
  getDonationById,
  getDonationMatches,
  getMyVolunteerCertificates,
  listAvailableDeliveryTasks,
  listDeliveries,
  listDonations,
  listMatches,
  reserveDonation,
  updateMyVolunteerProfile,
} from '../lib/api';

export function DashboardPreview({ fullScreen = false }) {
  const {
    user,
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
    openAuthModal,
    signOut,
    refreshAccountContext,
  } = useAuth();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [activeNav, setActiveNav] = useState('dashboard');
  const [notifRefreshTrigger, setNotifRefreshTrigger] = useState(0);

  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [donations, setDonations] = useState([]);
  const [donationsLoading, setDonationsLoading] = useState(false);
  const [donationsError, setDonationsError] = useState(null);

  const [ngoFilters, setNgoFilters] = useState({
    category: '',
    storage_method: '',
    sort: 'created_at_desc',
  });
  const [categoryInput, setCategoryInput] = useState('');

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [orgModalState, setOrgModalState] = useState({
    open: false,
    mode: 'edit',
  });
  const [bannerMessage, setBannerMessage] = useState(null);

  const [selectedDonation, setSelectedDonation] = useState(null);
  const [donationDetailLoading, setDonationDetailLoading] = useState(false);
  const [donationDetailError, setDonationDetailError] = useState(null);

  const [matchesState, setMatchesState] = useState({
    loading: false,
    error: null,
    recommendations: [],
  });

  const [reserving, setReserving] = useState(false);
  const [reserveError, setReserveError] = useState(null);
  const [reserveSuccess, setReserveSuccess] = useState(null);

  const [ngoTab, setNgoTab] = useState('available');
  const [ngoMatches, setNgoMatches] = useState([]);
  const [ngoMatchesLoading, setNgoMatchesLoading] = useState(false);
  const [ngoMatchesError, setNgoMatchesError] = useState(null);
  const [cancellingMatchId, setCancellingMatchId] = useState(null);
  const [confirmingMatchId, setConfirmingMatchId] = useState(null);
  const [cancelMatchError, setCancelMatchError] = useState(null);

  const [availableTasks, setAvailableTasks] = useState([]);
  const [availableTasksLoading, setAvailableTasksLoading] = useState(false);
  const [availableTasksError, setAvailableTasksError] = useState(null);
  const [availableTasksNeedsMigration, setAvailableTasksNeedsMigration] = useState(false);
  const [claimingMatchId, setClaimingMatchId] = useState(null);
  const [volunteerCertificates, setVolunteerCertificates] = useState([]);
  const [volunteerLiveSummary, setVolunteerLiveSummary] = useState(null);
  const [certificateModalOpen, setCertificateModalOpen] = useState(false);

  const [deliveries, setDeliveries] = useState([]);
  const [deliveryStats, setDeliveryStats] = useState({
    activeCount: 0,
    completedCount: 0,
    cancelledCount: 0,
    totalMealsDelivered: 0,
  });
  const [deliveriesLoading, setDeliveriesLoading] = useState(false);
  const [deliveriesError, setDeliveriesError] = useState(null);
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState('');
  const [selectedDelivery, setSelectedDelivery] = useState(null);
  const [deliveryDetailLoading, setDeliveryDetailLoading] = useState(false);
  const [deliveryDetailError, setDeliveryDetailError] = useState(null);
  const [togglingAvailability, setTogglingAvailability] = useState(false);

  const matchingOrgs = useMemo(() => {
    if (!profile) return [];
    return organizations.filter((org) => org.organization_type === profile.role);
  }, [organizations, profile]);

  const selectedOrg = useMemo(() => {
    if (matchingOrgs.length === 0) return null;
    const found = matchingOrgs.find((org) => org.id === selectedOrgId);
    if (found) return found;
    return (
      matchingOrgs.find((org) => org.is_verified && org.is_active) ||
      matchingOrgs[0]
    );
  }, [matchingOrgs, selectedOrgId]);

  useEffect(() => {
    if (selectedOrg && selectedOrg.id !== selectedOrgId) {
      setSelectedOrgId(selectedOrg.id);
    }
  }, [selectedOrg, selectedOrgId]);

  const fetchDonations = useCallback(async () => {
    if (!profile || (profile.role !== 'restaurant' && profile.role !== 'ngo')) {
      setDonations([]);
      return;
    }

    setDonationsLoading(true);
    setDonationsError(null);
    try {
      const query =
        profile.role === 'restaurant'
          ? {
              mine: 'true',
              ...(selectedOrg ? { restaurant_id: selectedOrg.id } : {}),
              limit: 20,
              sort: 'created_at_desc',
            }
          : {
              status: 'available',
              ...(ngoFilters.category.trim()
                ? { category: ngoFilters.category.trim() }
                : {}),
              ...(ngoFilters.storage_method
                ? { storage_method: ngoFilters.storage_method }
                : {}),
              sort: ngoFilters.sort,
              limit: 20,
            };

      const res = await listDonations(query);
      setDonations(Array.isArray(res?.donations) ? res.donations : []);
    } catch (err) {
      setDonations([]);
      setDonationsError(
        err instanceof ApiError
          ? err.message
          : 'Unable to load donations from the API.'
      );
    } finally {
      setDonationsLoading(false);
    }
  }, [ngoFilters, profile, selectedOrg]);

  const fetchNgoMatches = useCallback(async () => {
    if (!profile || profile.role !== 'ngo') {
      setNgoMatches([]);
      return;
    }

    setNgoMatchesLoading(true);
    setNgoMatchesError(null);
    try {
      const res = await listMatches({ limit: 50 });
      setNgoMatches(Array.isArray(res?.matches) ? res.matches : []);
    } catch (err) {
      setNgoMatches([]);
      setNgoMatchesError(
        err instanceof ApiError
          ? err.message
          : 'Unable to load your NGO reservations.'
      );
    } finally {
      setNgoMatchesLoading(false);
    }
  }, [profile]);

  const fetchDeliveries = useCallback(async () => {
    if (!profile || profile.role !== 'volunteer' || pendingRoleRequest || !volunteerProfile) {
      setDeliveries([]);
      return;
    }

    setDeliveriesLoading(true);
    setDeliveriesError(null);
    try {
      const res = await listDeliveries({ limit: 50 });
      const rows = Array.isArray(res?.deliveries) ? res.deliveries : [];
      setDeliveries(rows);
      setDeliveryStats(
        res?.stats || {
          activeCount: 0,
          completedCount: 0,
          cancelledCount: 0,
          totalMealsDelivered: 0,
        }
      );
      setSelectedDelivery((prev) => {
        if (!prev) return null;
        return rows.find((item) => item.id === prev.id) || prev;
      });
    } catch (err) {
      setDeliveries([]);
      setDeliveriesError(
        err instanceof ApiError
          ? err.message
          : 'Unable to load assigned deliveries from the API.'
      );
    } finally {
      setDeliveriesLoading(false);
    }
  }, [pendingRoleRequest, profile, volunteerProfile]);

  const fetchAvailableTasks = useCallback(async () => {
    if (!profile || profile.role !== 'volunteer' || pendingRoleRequest || !volunteerProfile) {
      setAvailableTasks([]);
      return;
    }

    setAvailableTasksLoading(true);
    setAvailableTasksError(null);
    try {
      const res = await listAvailableDeliveryTasks();
      setAvailableTasks(Array.isArray(res?.tasks) ? res.tasks : []);
      setAvailableTasksNeedsMigration(false);
    } catch (err) {
      setAvailableTasks([]);
      if (err instanceof ApiError && err.status === 503) {
        setAvailableTasksNeedsMigration(true);
        setAvailableTasksError(null);
      } else {
        setAvailableTasksError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load available delivery tasks.'
        );
      }
    } finally {
      setAvailableTasksLoading(false);
    }
  }, [pendingRoleRequest, profile, volunteerProfile]);

  const fetchVolunteerCertificates = useCallback(async () => {
    if (!profile || profile.role !== 'volunteer' || pendingRoleRequest || !volunteerProfile) {
      setVolunteerCertificates([]);
      setVolunteerLiveSummary(null);
      return;
    }

    try {
      const res = await getMyVolunteerCertificates();
      if (res?.volunteer) {
        setVolunteerLiveSummary(res.volunteer);
      }
      setVolunteerCertificates(Array.isArray(res?.certificates) ? res.certificates : []);
    } catch {
      // Preserve existing fallback volunteerProfile values if certificates API is unavailable
    }
  }, [pendingRoleRequest, profile, volunteerProfile]);

  useEffect(() => {
    if (profile && (profile.role === 'restaurant' || profile.role === 'ngo')) {
      fetchDonations();
    } else {
      setDonations([]);
      setSelectedDonation(null);
    }
  }, [fetchDonations, profile]);

  useEffect(() => {
    if (profile?.role === 'ngo') {
      fetchNgoMatches();
    } else {
      setNgoMatches([]);
    }
  }, [fetchNgoMatches, profile?.role]);

  useEffect(() => {
    if (profile?.role === 'volunteer' && !pendingRoleRequest && volunteerProfile) {
      fetchDeliveries();
      fetchAvailableTasks();
      fetchVolunteerCertificates();
    } else {
      setDeliveries([]);
      setAvailableTasks([]);
      setVolunteerCertificates([]);
      setVolunteerLiveSummary(null);
      setSelectedDelivery(null);
    }
  }, [
    fetchAvailableTasks,
    fetchDeliveries,
    fetchVolunteerCertificates,
    pendingRoleRequest,
    profile?.role,
    volunteerProfile,
  ]);

  const loadMatchesForDonation = useCallback(async (donation) => {
    if (!donation || donation.status !== 'available') {
      setMatchesState({ loading: false, error: null, recommendations: [] });
      return;
    }
    setMatchesState({ loading: true, error: null, recommendations: [] });
    try {
      const res = await getDonationMatches(donation.id);
      setMatchesState({
        loading: false,
        error: null,
        recommendations: Array.isArray(res?.recommendations) ? res.recommendations : [],
      });
    } catch (err) {
      setMatchesState({
        loading: false,
        error:
          err instanceof ApiError
            ? err.message
            : 'Unable to load NGO recommendations.',
        recommendations: [],
      });
    }
  }, []);

  const handleSelectDonation = useCallback(
    async (donation) => {
      setReserveError(null);
      setReserveSuccess(null);
      setDonationDetailError(null);

      if (profile?.role === 'restaurant') {
        setSelectedDonation(donation);
        await loadMatchesForDonation(donation);
        return;
      }

      if (profile?.role === 'ngo') {
        setSelectedDonation(donation);
        setDonationDetailLoading(true);
        try {
          const res = await getDonationById(donation.id);
          if (res?.donation) {
            setSelectedDonation(res.donation);
          }
        } catch (err) {
          setDonationDetailError(
            err instanceof ApiError
              ? err.message
              : 'Unable to load donation details.'
          );
        } finally {
          setDonationDetailLoading(false);
        }
      }
    },
    [loadMatchesForDonation, profile?.role]
  );

  const handleDonationCreated = useCallback(
    async (createdDonation, photoWarning = null) => {
      setBannerMessage(
        photoWarning
          ? `Surplus food donation published, but photo attachment failed: ${photoWarning}`
          : 'Surplus food donation published successfully.'
      );
      setNotifRefreshTrigger((c) => c + 1);
      await fetchDonations();
      if (createdDonation) {
        setSelectedDonation(createdDonation);
        await loadMatchesForDonation(createdDonation);
      }
    },
    [fetchDonations, loadMatchesForDonation]
  );

  const handleReserveDonation = useCallback(async () => {
    if (reserving || !selectedDonation || !selectedOrg) return;
    setReserving(true);
    setReserveError(null);
    setReserveSuccess(null);

    try {
      const res = await reserveDonation(selectedDonation.id, {
        ngo_id: selectedOrg.id,
      });
      const reservation = res?.reservation;
      setReserveSuccess(
        `Donation reserved successfully (status: ${reservation?.status || 'reserved'}).`
      );
      setSelectedDonation((prev) =>
        prev ? { ...prev, status: 'reserved' } : prev
      );
      setNotifRefreshTrigger((c) => c + 1);
      await fetchDonations();
      await fetchNgoMatches();
    } catch (err) {
      setReserveError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reserve donation. Please try again.'
      );
    } finally {
      setReserving(false);
    }
  }, [fetchDonations, fetchNgoMatches, reserving, selectedDonation, selectedOrg]);

  const handleConfirmMatchReceipt = useCallback(
    async (matchId) => {
      if (confirmingMatchId || cancellingMatchId) return;
      setConfirmingMatchId(matchId);
      setCancelMatchError(null);
      try {
        await confirmMatchReceipt(matchId);
        setBannerMessage(
          'Physical food receipt confirmed! Verified volunteer couriers can now claim this delivery task.'
        );
        setNotifRefreshTrigger((c) => c + 1);
        await Promise.all([fetchNgoMatches(), fetchDonations()]);
      } catch (err) {
        setCancelMatchError(
          err instanceof ApiError
            ? err.message
            : 'Unable to confirm food receipt right now.'
        );
      } finally {
        setConfirmingMatchId(null);
      }
    },
    [cancellingMatchId, confirmingMatchId, fetchDonations, fetchNgoMatches]
  );

  const handleCancelMatch = useCallback(
    async (matchId) => {
      if (cancellingMatchId || confirmingMatchId) return;
      setCancellingMatchId(matchId);
      setCancelMatchError(null);
      try {
        await cancelMatchReservation(matchId);
        setBannerMessage('Reservation cancelled successfully.');
        setNotifRefreshTrigger((c) => c + 1);
        await Promise.all([fetchNgoMatches(), fetchDonations()]);
      } catch (err) {
        setCancelMatchError(
          err instanceof ApiError
            ? err.message
            : 'Unable to cancel reservation right now.'
        );
      } finally {
        setCancellingMatchId(null);
      }
    },
    [cancellingMatchId, confirmingMatchId, fetchDonations, fetchNgoMatches]
  );

  const handleSelectDelivery = useCallback(async (delivery) => {
    setDeliveryDetailError(null);
    setSelectedDelivery(delivery);
    setDeliveryDetailLoading(true);
    try {
      const res = await getDeliveryById(delivery.id);
      if (res?.delivery) {
        setSelectedDelivery(res.delivery);
      }
    } catch (err) {
      setDeliveryDetailError(
        err instanceof ApiError ? err.message : 'Unable to load delivery details.'
      );
    } finally {
      setDeliveryDetailLoading(false);
    }
  }, []);

  const handleDeliveryUpdated = useCallback(
    async (updatedDelivery, volunteerProgress = null) => {
      if (updatedDelivery) {
        setSelectedDelivery(updatedDelivery);
      }
      if (volunteerProgress) {
        const previousCount = volunteerCertificates.length;
        setVolunteerLiveSummary(volunteerProgress);
        if (Array.isArray(volunteerProgress.certificates)) {
          setVolunteerCertificates(volunteerProgress.certificates);
          if (volunteerProgress.certificates.length > previousCount) {
            setCertificateModalOpen(true);
            setBannerMessage(
              `Congratulations! You completed ${volunteerProgress.successful_deliveries_count} deliveries and earned a FoodLoop Milestone Certificate!`
            );
          } else {
            setBannerMessage(
              `Delivery completed! Effort score updated to ${volunteerProgress.effort_score} pts.`
            );
          }
        }
      }
      setNotifRefreshTrigger((c) => c + 1);
      await Promise.all([
        fetchDeliveries(),
        fetchAvailableTasks(),
        fetchVolunteerCertificates(),
      ]);
    },
    [
      fetchAvailableTasks,
      fetchDeliveries,
      fetchVolunteerCertificates,
      volunteerCertificates.length,
    ]
  );

  const handleClaimAvailableTask = useCallback(
    async (matchId) => {
      if (claimingMatchId) return;
      setClaimingMatchId(matchId);
      setAvailableTasksError(null);
      try {
        const res = await claimDeliveryTask(matchId);
        setBannerMessage(
          'Delivery task claimed! Review pickup/dropoff details in the right panel.'
        );
        if (res?.delivery) {
          setSelectedDelivery(res.delivery);
        }
        setNotifRefreshTrigger((c) => c + 1);
        await Promise.all([fetchAvailableTasks(), fetchDeliveries()]);
      } catch (err) {
        setAvailableTasksError(
          err instanceof ApiError
            ? err.message
            : 'Unable to claim delivery task.'
        );
      } finally {
        setClaimingMatchId(null);
      }
    },
    [claimingMatchId, fetchAvailableTasks, fetchDeliveries]
  );

  const handleToggleVolunteerAvailability = useCallback(async () => {
    if (!volunteerProfile || !volunteerProfile.is_active || togglingAvailability) return;
    setTogglingAvailability(true);
    setDeliveriesError(null);
    try {
      await updateMyVolunteerProfile({ available: !volunteerProfile.available });
      setBannerMessage(
        !volunteerProfile.available
          ? 'Volunteer status updated to Available.'
          : 'Volunteer availability paused.'
      );
      await refreshAccountContext();
    } catch (err) {
      setDeliveriesError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update availability right now.'
      );
    } finally {
      setTogglingAvailability(false);
    }
  }, [refreshAccountContext, togglingAvailability, volunteerProfile]);

  const isAuthenticated = Boolean(user);
  const canUseOrgDashboard =
    profile && (profile.role === 'restaurant' || profile.role === 'ngo');
  const isVolunteerDashboard =
    profile && profile.role === 'volunteer' && !pendingRoleRequest;
  const isAdminDashboard = Boolean(
    profile && profile.role === 'admin' && profile.is_active === true
  );
  const canUseRoleDashboard = Boolean(
    canUseOrgDashboard || isVolunteerDashboard || isAdminDashboard
  );

  const filteredDeliveries = useMemo(() => {
    if (!deliveryStatusFilter) return deliveries;
    return deliveries.filter((d) => d.status === deliveryStatusFilter);
  }, [deliveries, deliveryStatusFilter]);

  const mergedVolunteerProfile = useMemo(() => {
    if (!volunteerProfile) return null;
    if (!volunteerLiveSummary) return volunteerProfile;
    return {
      ...volunteerProfile,
      effort_score:
        volunteerLiveSummary.effort_score ?? volunteerProfile.effort_score ?? 0,
      successful_deliveries_count:
        volunteerLiveSummary.successful_deliveries_count ??
        volunteerProfile.successful_deliveries_count ??
        0,
      total_meals_delivered:
        volunteerLiveSummary.total_meals_delivered ??
        volunteerProfile.total_meals_delivered ??
        0,
      reliability_score:
        volunteerLiveSummary.reliability_score ?? volunteerProfile.reliability_score,
    };
  }, [volunteerLiveSummary, volunteerProfile]);

  const volunteerMetrics = useMemo(() => {
    if (!isVolunteerDashboard) return [];
    const effScore = mergedVolunteerProfile?.effort_score ?? 0;
    const completedTotal =
      mergedVolunteerProfile?.successful_deliveries_count ?? deliveryStats.completedCount;
    return [
      {
        id: 'active-deliveries',
        value: String(deliveryStats.activeCount),
        label: 'Active Deliveries',
        trend: volunteerProfile?.available ? 'Available for dispatch' : 'Paused',
      },
      {
        id: 'completed-deliveries',
        value: `${completedTotal} / 50`,
        label: 'Certificate Milestone',
        trend:
          volunteerCertificates.length > 0
            ? `${volunteerCertificates.length} certificate earned`
            : `${Math.max(0, 50 - completedTotal)} to reward`,
      },
      {
        id: 'effort-score',
        value: `${effScore} pts`,
        label: 'Volunteer Effort Score',
        trend: `${deliveryStats.totalMealsDelivered} meals delivered`,
      },
    ];
  }, [
    deliveryStats,
    isVolunteerDashboard,
    mergedVolunteerProfile,
    volunteerCertificates.length,
    volunteerProfile?.available,
  ]);

  const liveMetrics = useMemo(() => {
    if (!canUseOrgDashboard) return [];
    if (profile.role === 'restaurant') {
      const availableCount = donations.filter((d) => d.status === 'available').length;
      const totalMeals = donations.reduce(
        (sum, d) => sum + (Number(d.quantity_meals) || 0),
        0
      );
      return [
        {
          id: 'logged',
          value: String(donations.length),
          label: 'Logged Donations',
          trend: `${availableCount} available`,
        },
        {
          id: 'meals',
          value: String(totalMeals),
          label: 'Total Meals Logged',
          trend: 'Live API sum',
        },
        {
          id: 'impact',
          value: 'Unavailable',
          label: 'NGOs Helped',
          trend: 'Not in current API',
        },
      ];
    }

    const totalAvailableMeals = donations.reduce(
      (sum, d) => sum + (Number(d.quantity_meals) || 0),
      0
    );
    return [
      {
        id: 'available',
        value: String(donations.length),
        label: 'Available Donations',
        trend: 'Verified & safe',
      },
      {
        id: 'meals',
        value: String(totalAvailableMeals),
        label: 'Available Meals',
        trend: 'Live API sum',
      },
      {
        id: 'capacity',
        value: selectedOrg ? String(selectedOrg.capacity_meals) : '—',
        label: 'Configured NGO Capacity',
        trend: 'Free capacity checked on reserve',
      },
    ];
  }, [canUseOrgDashboard, donations, profile?.role, selectedOrg]);

  // Landing page preview mode (never renders live workspace inside hero preview box)
  if (!fullScreen) {
    return (
      <div className="relative z-20 mx-auto w-full max-w-[1060px] px-3 sm:px-6 lg:px-8">
        <div className="rounded-[24px] sm:rounded-[28px] bg-[#10180e] p-[5px] sm:p-[7px] shadow-[0_32px_85px_-12px_rgba(9,24,6,0.58)] ring-1 ring-white/15">
          <div className="flex flex-col xl:flex-row overflow-hidden rounded-[19px] sm:rounded-[22px] bg-white">
            <DashboardSidebar isAuthenticated={isAuthenticated} role={profile?.role || null} />

            <main className="flex-1 min-w-0 p-4 sm:p-6 bg-white">
              <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold text-[#182c12]">
                      Redistribution Impact (Preview)
                    </h2>
                    <p className="text-[11px] text-[#5c6c56]">
                      {isAuthenticated
                        ? `Signed in as ${user?.email} (${profile?.role || 'account'})`
                        : 'Sign in with your FoodLoop account to launch your full-screen dashboard'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isAuthenticated ? (
                      <>
                        <button
                          type="button"
                          onClick={() => navigate('/dashboard')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#ccf44a] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#11220b] shadow-2xs transition-colors hover:bg-[#d8fa68]"
                        >
                          <span>Open Full Dashboard</span>
                          <ArrowRight className="h-3.5 w-3.5 text-[#1b3214]" />
                        </button>
                        <button
                          type="button"
                          onClick={signOut}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6e4c7] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#1b3214] shadow-2xs transition-colors hover:bg-[#f7faf2]"
                        >
                          <LogOut className="h-3.5 w-3.5 text-[#37751f]" />
                          <span>Sign Out</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openAuthModal('signin')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6e4c7] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#1b3214] shadow-2xs transition-colors hover:bg-[#f7faf2]"
                        >
                          <LogIn className="h-3.5 w-3.5 text-[#37751f]" />
                          Sign In
                        </button>
                        <button
                          type="button"
                          onClick={() => openAuthModal('signup')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#ccf44a] px-3 py-1.5 text-[11.5px] font-semibold text-[#11220b] shadow-2xs transition-colors hover:bg-[#d8fa68]"
                        >
                          <UserPlus className="h-3.5 w-3.5 text-[#1b3214]" />
                          Create Account
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {IMPACT_METRICS.map((metric) => (
                    <StatCard
                      key={metric.id}
                      value={metric.value}
                      label={metric.label}
                      trend={metric.trend}
                    />
                  ))}
                </div>
              </div>

              <DonationTable liveMode={false} />
            </main>

            <RightInsightPanel liveMode={false} />
          </div>
        </div>
      </div>
    );
  }

  const orgReady = Boolean(selectedOrg?.is_verified && selectedOrg?.is_active);

  return (
    <div className="min-h-screen w-full bg-[#fcfdfb] flex flex-col lg:flex-row">
      {/* Mobile / Tablet Collapsible Header */}
      <header className="flex lg:hidden items-center justify-between gap-3 border-b border-[#edf1e7] bg-[#fcfdfb] px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d6e4c7] bg-white text-[#172b10] hover:bg-[#edf5e3]"
          >
            <Menu className="h-4 w-4" />
          </button>
          <FoodLoopLogo variant="dashboard" />
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <span className="hidden sm:inline-block max-w-[180px] truncate text-[11.5px] font-medium text-[#4c5e46]">
            {user?.email}
          </span>
          {profile?.role && (
            <span className="shrink-0 rounded-full bg-[#e6f6cf] px-2.5 py-0.5 text-[10px] font-semibold uppercase text-[#285915]">
              {profile.role}
            </span>
          )}
          <NotificationBell refreshTrigger={notifRefreshTrigger} />
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-1 rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1b3214] hover:bg-[#f7faf2]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <DashboardSidebar
        fullScreen
        isAuthenticated={isAuthenticated}
        role={profile?.role || null}
        activeNav={activeNav}
        onSelectNav={(navId) => {
          setActiveNav(navId);
          if (profile?.role === 'ngo') {
            if (navId === 'history') setNgoTab('reservations');
            if (navId === 'surplus') setNgoTab('available');
          }
          if (profile?.role === 'volunteer' && navId === 'history') {
            setDeliveryStatusFilter('delivered');
          }
        }}
        fullName={profile?.full_name || ''}
        userEmail={user?.email || ''}
        onSignOut={signOut}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col xl:flex-row">
        <main className="flex-1 min-w-0 bg-white p-4 sm:p-6 lg:p-8">
          {/* Desktop Account Context Strip */}
          <div className="hidden lg:flex items-center justify-between gap-4 border-b border-[#eff3ea] pb-4 mb-5">
            <div>
              <h1 className="font-serif text-[22px] font-medium text-[#14270f]">
                {profile?.role === 'admin'
                  ? 'Administrator Console'
                  : profile?.role === 'restaurant'
                    ? 'Restaurant Partner Workspace'
                    : profile?.role === 'ngo'
                      ? 'NGO Kitchen Workspace'
                      : profile?.role === 'volunteer' && !pendingRoleRequest
                        ? 'Volunteer Courier Workspace'
                        : 'FoodLoop Account Workspace'}
              </h1>
              <p className="text-[12px] text-[#5c6c56]">
                Authenticated as <strong>{profile?.full_name || 'Account'}</strong> ·{' '}
                <span>{user?.email}</span>
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              {profile?.role && (
                <span className="rounded-full border border-[#d3eca9] bg-[#e6f6cf] px-3 py-1 text-[11px] font-semibold uppercase text-[#285915]">
                  {profile.role}
                </span>
              )}
              <NotificationBell refreshTrigger={notifRefreshTrigger} />
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e4c7] bg-white px-4 py-1.5 text-[12px] font-semibold text-[#1b3214] hover:bg-[#f7faf2]"
              >
                <LogOut className="h-3.5 w-3.5 text-[#37751f]" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Auth / Profile Loading or Error States */}
            {authLoading || profileLoading ? (
              <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-6 text-center text-[13px] text-[#35512a]">
                Verifying your FoodLoop profile and organizations...
              </div>
            ) : profileError ? (
              <div className="rounded-2xl border border-[#f5c2c0] bg-[#fef2f2] p-5">
                <div className="flex items-start gap-2.5 text-[#8f2420]">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <h3 className="text-[14px] font-semibold">
                      Unable to Load Account Profile
                    </h3>
                    <p className="mt-1 text-[12.5px]">{profileError}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={refreshAccountContext}
                        className="rounded-full border border-[#d6c2c0] bg-white px-4 py-1.5 text-[12px] font-semibold text-[#8f2420] hover:bg-[#fff8f8]"
                      >
                        Retry
                      </button>
                      <button
                        type="button"
                        onClick={openAuthModal}
                        className="rounded-full bg-[#ccf44a] px-4 py-1.5 text-[12px] font-semibold text-[#11220b]"
                      >
                        Sign In Again
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : profileMissing ? (
              <ProfileSetupCard
                userEmail={user.email}
                onCompleted={refreshAccountContext}
              />
            ) : isAdminDashboard ? (
              <AdminDashboardPanel adminProfile={profile} />
            ) : isVolunteerDashboard ? (
              volunteerLoading ? (
                <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-6 text-center text-[13px] text-[#35512a]">
                  Loading your volunteer dispatch profile...
                </div>
              ) : volunteerError ? (
                <div className="rounded-2xl border border-[#f5c2c0] bg-[#fef2f2] p-5">
                  <div className="flex items-start gap-2.5 text-[#8f2420]">
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                    <div>
                      <h3 className="text-[14px] font-semibold">
                        Unable to Load Volunteer Profile
                      </h3>
                      <p className="mt-1 text-[12.5px]">{volunteerError}</p>
                      <button
                        type="button"
                        onClick={refreshAccountContext}
                        className="mt-3 rounded-full border border-[#d6c2c0] bg-white px-4 py-1.5 text-[12px] font-semibold text-[#8f2420] hover:bg-[#fff8f8]"
                      >
                        Retry
                      </button>
                    </div>
                  </div>
                </div>
              ) : volunteerMissing || !volunteerProfile ? (
                <VolunteerSetupCard onCompleted={refreshAccountContext} />
              ) : (
                <>
                  <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-[14px] font-semibold text-[#182c12]">
                          Volunteer Delivery Dispatch
                        </h2>
                        <p className="text-[11px] text-[#5c6c56]">
                          {profile.full_name} ·{' '}
                          {volunteerProfile.is_active
                            ? volunteerProfile.available
                              ? 'Available for assignments'
                              : 'Availability paused'
                            : 'Volunteer profile deactivated'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {volunteerCertificates.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCertificateModalOpen(true)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#173611] px-3 py-1.5 text-[11.5px] font-semibold text-[#ccf44a] hover:bg-[#224e19]"
                          >
                            <Award className="h-3.5 w-3.5" />
                            <span>View Certificate ({volunteerCertificates.length})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleToggleVolunteerAvailability}
                          disabled={
                            togglingAvailability || !volunteerProfile.is_active
                          }
                          className={`rounded-lg border px-3 py-1.5 text-[11.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                            volunteerProfile.available
                              ? 'border-[#b9de89] bg-[#ccf44a] text-[#11220b] hover:bg-[#d8fa68]'
                              : 'border-[#d6e4c7] bg-white text-[#1b3214] hover:bg-[#f7faf2]'
                          }`}
                        >
                          {togglingAvailability
                            ? 'Saving...'
                            : volunteerProfile.available
                              ? 'Available (Pause)'
                              : 'Paused (Go Available)'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            fetchDeliveries();
                            fetchAvailableTasks();
                            fetchVolunteerCertificates();
                          }}
                          disabled={deliveriesLoading || availableTasksLoading}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1b3214] hover:bg-[#f7faf2] disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              deliveriesLoading || availableTasksLoading ? 'animate-spin' : ''
                            }`}
                          />
                          <span>Refresh</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {volunteerMetrics.map((metric) => (
                        <StatCard
                          key={metric.id}
                          value={metric.value}
                          label={metric.label}
                          trend={metric.trend}
                        />
                      ))}
                    </div>
                  </div>

                  {bannerMessage && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#c9e6a8] bg-[#eef7df] px-3.5 py-2.5 text-[12px] text-[#224d13]">
                      <span className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        {bannerMessage}
                      </span>
                      <button
                        type="button"
                        onClick={() => setBannerMessage(null)}
                        className="text-[11px] font-semibold underline"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {(activeNav === 'map' || activeNav === 'routes') ? (
                    <WorkspaceMapPanel
                      mode={activeNav === 'routes' ? 'routes' : 'map'}
                      role="volunteer"
                      volunteerProfile={mergedVolunteerProfile}
                      deliveries={deliveries}
                      availableTasks={availableTasks}
                    />
                  ) : (
                    <>
                      {/* Open Available Tasks (Released after NGO Receipt Confirmation) */}
                      <div className="mt-4 rounded-xl border border-[#e3ecd7] bg-[#fafcf8] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#162711]">
                              <Truck className="h-4 w-4 text-[#2d5d1a]" />
                              <span>Available Delivery Tasks</span>
                            </h3>
                            <p className="text-[11px] text-[#5c6c56]">
                              Confirmed by NGOs and ready for atomic volunteer pickup claiming.
                            </p>
                          </div>
                          <span className="rounded-full bg-[#e5f6cb] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#285915]">
                            {availableTasksLoading ? 'Loading...' : `${availableTasks.length} open`}
                          </span>
                        </div>

                        {availableTasksNeedsMigration ? (
                          <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#f6d6a8] bg-[#fff8eb] p-2.5 text-[11px] text-[#7c4d08]">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              Run <code>supabase/migrations_v3/005_complete_dispatch_notifications_and_certificates.sql</code>{' '}
                              in the staging SQL Editor to activate task browsing, claiming, and 50-delivery certificates.
                            </span>
                          </div>
                        ) : availableTasksError ? (
                          <div className="mt-3 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2.5 text-[11.5px] text-[#8f2420]">
                            {availableTasksError}
                          </div>
                        ) : availableTasks.length === 0 ? (
                          <p className="mt-3 rounded-lg border border-dashed border-[#d6e4c7] bg-white p-3 text-center text-[11.5px] text-[#5c6c56]">
                            No unclaimed tasks right now. New tasks appear automatically after an NGO confirms food receipt.
                          </p>
                        ) : (
                          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {availableTasks.map((task) => {
                              const isClaiming = claimingMatchId === task.match_id;
                              return (
                                <div
                                  key={task.match_id}
                                  className="rounded-lg border border-[#dce8cd] bg-white p-3 text-[11.5px]"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="font-semibold text-[#182912] truncate">
                                        {task.food_name}
                                      </p>
                                      <p className="text-[10.5px] text-[#5c6c56]">
                                        {task.quantity_meals} meals · {task.category}
                                        {task.route_distance_km !== null &&
                                        task.route_distance_km !== undefined
                                          ? ` · ${task.route_distance_km} km`
                                          : ''}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleClaimAvailableTask(task.match_id)}
                                      disabled={
                                        Boolean(claimingMatchId) ||
                                        !volunteerProfile.is_active ||
                                        !volunteerProfile.available
                                      }
                                      className="shrink-0 rounded-lg bg-[#ccf44a] px-3 py-1 text-[11px] font-semibold text-[#11220b] hover:bg-[#d8fa68] disabled:cursor-not-allowed disabled:opacity-55"
                                    >
                                      {isClaiming ? 'Claiming...' : 'Claim Task'}
                                    </button>
                                  </div>
                                  <p className="mt-1.5 text-[10.5px] text-[#455340] truncate">
                                    <strong>From:</strong> {task.restaurant_name} →{' '}
                                    <strong>To:</strong> {task.ngo_name}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    {[
                      { value: '', label: 'All' },
                      { value: 'assigned', label: 'Assigned' },
                      { value: 'en_route_pickup', label: 'En Route' },
                      { value: 'picked_up', label: 'Picked Up' },
                      { value: 'in_transit', label: 'In Transit' },
                      { value: 'delivered', label: 'Delivered' },
                      { value: 'cancelled', label: 'Cancelled' },
                    ].map((chip) => {
                      const active = deliveryStatusFilter === chip.value;
                      return (
                        <button
                          key={chip.value || 'all'}
                          type="button"
                          onClick={() => setDeliveryStatusFilter(chip.value)}
                          className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-[#173611] bg-[#173611] text-white'
                              : 'border-[#d6e4c7] bg-white text-[#31452c] hover:bg-[#edf5e3]'
                          }`}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>

                  <VolunteerDeliveryTable
                    deliveries={filteredDeliveries}
                    loading={deliveriesLoading}
                    error={deliveriesError}
                    selectedDeliveryId={selectedDelivery?.id || null}
                    onSelectDelivery={handleSelectDelivery}
                    onRetry={fetchDeliveries}
                  />
                    </>
                  )}
                </>
              )
            ) : !canUseRoleDashboard ? (
              <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-5">
                <h2 className="text-[15px] font-semibold text-[#182c12]">
                  Signed in as {profile.full_name} ({profile.role})
                </h2>
                {pendingRoleRequest ? (
                  <div className="mt-2.5 rounded-xl border border-[#e6dec0] bg-[#fffaf0] p-3.5 text-[12.5px] text-[#73510a]">
                    <p className="font-semibold">
                      Pending {pendingRoleRequest.toUpperCase()} Role Approval
                    </p>
                    <p className="mt-1">
                      Your account and base profile (<code>volunteer</code>) were created
                      safely. Under FoodLoop&apos;s security rules,{' '}
                      <code>{pendingRoleRequest}</code> privileges must be approved
                      server-side by an administrator before organization onboarding (
                      <code>POST /api/organizations</code>) becomes available. Once approved,
                      your new organization will also require separate admin verification
                      before logging or reserving donations.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={refreshAccountContext}
                        className="rounded-full bg-[#ccf44a] px-4 py-1.5 text-[11.5px] font-semibold text-[#11220b] hover:bg-[#d8fa68]"
                      >
                        Check Approval Status
                      </button>
                      <button
                        type="button"
                        onClick={clearPendingRoleRequest}
                        className="rounded-full border border-[#d9cfaa] bg-white px-4 py-1.5 text-[11.5px] font-semibold text-[#73510a] hover:bg-[#fffdf6]"
                      >
                        Continue as Volunteer Instead
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1.5 text-[12.5px] text-[#4c5e46]">
                    Your profile is active as <strong>{profile.role}</strong>. Restaurant
                    donation creation and NGO reservation workflows are scoped to{' '}
                    <code>restaurant</code> and <code>ngo</code> accounts.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-[14px] font-semibold text-[#182c12]">
                        {profile.role === 'restaurant'
                          ? 'Restaurant Redistribution'
                          : 'NGO Food Rescue'}
                      </h2>
                      <p className="text-[11px] text-[#5c6c56]">
                        {selectedOrg
                          ? `${selectedOrg.name} · ${
                              orgReady
                                ? 'Verified & Active'
                                : !selectedOrg.is_active
                                  ? 'Organization Deactivated'
                                  : 'Pending Admin Verification'
                            }`
                          : 'Organization setup required'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {matchingOrgs.length > 1 && (
                        <select
                          aria-label="Select organization"
                          value={selectedOrg?.id || ''}
                          onChange={(e) => {
                            setSelectedOrgId(e.target.value);
                            setSelectedDonation(null);
                          }}
                          className="rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#1b3214]"
                        >
                          {matchingOrgs.map((org) => (
                            <option key={org.id} value={org.id}>
                              {org.name} {!org.is_verified ? '(Unverified)' : ''}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          fetchDonations();
                          if (profile.role === 'ngo') {
                            fetchNgoMatches();
                          }
                        }}
                        disabled={donationsLoading || ngoMatchesLoading}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1b3214] hover:bg-[#f7faf2] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            donationsLoading || ngoMatchesLoading ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Refresh</span>
                      </button>

                      {profile.role === 'restaurant' && selectedOrg && (
                        <button
                          type="button"
                          onClick={() => setCreateModalOpen(true)}
                          disabled={!orgReady}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6e4c7] bg-[#ccf44a] px-3 py-1.5 text-[11.5px] font-semibold text-[#11220b] shadow-2xs hover:bg-[#d8fa68] disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          <Plus className="h-3.5 w-3.5 text-[#1b3214]" />
                          Log Surplus Food
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {liveMetrics.map((metric) => (
                      <StatCard
                        key={metric.id}
                        value={metric.value}
                        label={metric.label}
                        trend={metric.trend}
                      />
                    ))}
                  </div>
                </div>

                {bannerMessage && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#c9e6a8] bg-[#eef7df] px-3.5 py-2.5 text-[12px] text-[#224d13]">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      {bannerMessage}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBannerMessage(null)}
                      className="text-[11px] font-semibold underline"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {orgsError && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#f5c2c0] bg-[#fef2f2] p-3 text-[12px] text-[#8f2420]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{orgsError}</span>
                  </div>
                )}

                {!orgsLoading && !orgsError && matchingOrgs.length === 0 ? (
                  <OrganizationSetupCard
                    role={profile.role}
                    onCompleted={refreshAccountContext}
                  />
                ) : (
                  <>
                    {selectedOrg && !orgReady && (
                      <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#f6d6a8] bg-[#fff8eb] p-3 text-[12px] text-[#7c4d08]">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          {!selectedOrg.is_active
                            ? 'This organization is currently deactivated and cannot create or reserve donations.'
                            : 'This organization is pending administrator verification. Verified status is required before publishing or reserving food.'}
                        </span>
                      </div>
                    )}

                    {/* NGO Tab Switcher: Available Donations vs My Reservations */}
                    {profile.role === 'ngo' && (
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setNgoTab('available')}
                          className={`rounded-full border px-3.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                            ngoTab === 'available'
                              ? 'border-[#173611] bg-[#173611] text-white'
                              : 'border-[#d6e4c7] bg-white text-[#1b3214] hover:bg-[#edf5e3]'
                          }`}
                        >
                          Available Donations ({donations.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setNgoTab('reservations')}
                          className={`rounded-full border px-3.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                            ngoTab === 'reservations'
                              ? 'border-[#173611] bg-[#173611] text-white'
                              : 'border-[#d6e4c7] bg-white text-[#1b3214] hover:bg-[#edf5e3]'
                          }`}
                        >
                          My Reservations ({ngoMatches.length})
                        </button>
                      </div>
                    )}

                    {/* NGO Supported Filter Bar */}
                    {profile.role === 'ngo' && ngoTab === 'available' && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setNgoFilters((prev) => ({
                            ...prev,
                            category: categoryInput.trim(),
                          }));
                        }}
                        className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#ebefe6] bg-[#fafcf8] p-2.5 text-[11.5px]"
                      >
                        <input
                          type="text"
                          value={categoryInput}
                          onChange={(e) => setCategoryInput(e.target.value)}
                          placeholder="Filter by category (e.g. cooked_meals)"
                          className="min-w-[170px] flex-1 rounded-lg border border-[#d6e2c8] bg-white px-2.5 py-1.5 text-[#14270f] outline-none focus:border-[#4c9028]"
                        />
                        <button
                          type="submit"
                          className="rounded-lg border border-[#cfdcc1] bg-white px-3 py-1.5 font-semibold text-[#1b3214] hover:bg-[#edf5e3]"
                        >
                          Apply
                        </button>
                        <select
                          aria-label="Storage method filter"
                          value={ngoFilters.storage_method}
                          onChange={(e) =>
                            setNgoFilters((prev) => ({
                              ...prev,
                              storage_method: e.target.value,
                            }))
                          }
                          className="rounded-lg border border-[#d6e2c8] bg-white px-2.5 py-1.5 text-[#14270f]"
                        >
                          <option value="">All Storage</option>
                          <option value="hot_held">Hot Held</option>
                          <option value="refrigerated">Refrigerated</option>
                          <option value="ambient">Ambient</option>
                          <option value="frozen">Frozen</option>
                        </select>
                        <select
                          aria-label="Sort donations"
                          value={ngoFilters.sort}
                          onChange={(e) =>
                            setNgoFilters((prev) => ({ ...prev, sort: e.target.value }))
                          }
                          className="rounded-lg border border-[#d6e2c8] bg-white px-2.5 py-1.5 text-[#14270f]"
                        >
                          <option value="created_at_desc">Newest First</option>
                          <option value="pickup_deadline_asc">Earliest Deadline</option>
                        </select>
                        {(ngoFilters.category || categoryInput || ngoFilters.storage_method) && (
                          <button
                            type="button"
                            onClick={() => {
                              setCategoryInput('');
                              setNgoFilters({
                                category: '',
                                storage_method: '',
                                sort: 'created_at_desc',
                              });
                            }}
                            className="rounded-lg border border-[#cfdcc1] bg-white px-2.5 py-1.5 font-semibold text-[#1b3214] hover:bg-[#edf5e3]"
                          >
                            Reset
                          </button>
                        )}
                      </form>
                    )}

                    {(activeNav === 'map' || activeNav === 'routes') ? (
                      <WorkspaceMapPanel
                        mode={activeNav === 'routes' ? 'routes' : 'map'}
                        role={profile.role}
                        organizations={matchingOrgs}
                        recommendations={matchesState?.recommendations || []}
                        onEditOrganization={() =>
                          setOrgModalState({ open: true, mode: 'edit' })
                        }
                      />
                    ) : profile.role === 'ngo' && ngoTab === 'reservations' ? (
                      <NgoReservationsTable
                        matches={ngoMatches}
                        loading={ngoMatchesLoading}
                        error={ngoMatchesError}
                        cancellingId={cancellingMatchId}
                        confirmingId={confirmingMatchId}
                        actionError={cancelMatchError}
                        cancelError={cancelMatchError}
                        onConfirmReceipt={handleConfirmMatchReceipt}
                        onCancelMatch={handleCancelMatch}
                        onRetry={fetchNgoMatches}
                      />
                    ) : (
                      <DonationTable
                        liveMode
                        role={profile.role}
                        donations={
                          activeNav === 'history'
                            ? donations.filter((d) => d.status !== 'available')
                            : donations
                        }
                        loading={donationsLoading}
                        error={donationsError}
                        selectedDonationId={selectedDonation?.id || null}
                        onSelectDonation={handleSelectDonation}
                        onRetry={fetchDonations}
                      />
                    )}
                  </>
                )}
              </>
            )}
          </main>

          {canUseOrgDashboard && (
            <RightInsightPanel
              liveMode
              role={profile.role}
              selectedOrg={selectedOrg}
              selectedDonation={selectedDonation}
              donationDetailLoading={donationDetailLoading}
              donationDetailError={donationDetailError}
              matchesState={matchesState}
              reserving={reserving}
              reserveError={reserveError}
              reserveSuccess={reserveSuccess}
              onReserveDonation={handleReserveDonation}
              onEditOrganization={() =>
                setOrgModalState({ open: true, mode: 'edit' })
              }
              onAddOrganization={() =>
                setOrgModalState({ open: true, mode: 'create' })
              }
            />
          )}

          {isVolunteerDashboard && volunteerProfile && (
            <VolunteerDeliveryPanel
              volunteerProfile={mergedVolunteerProfile}
              certificates={volunteerCertificates}
              selectedDelivery={selectedDelivery}
              detailLoading={deliveryDetailLoading}
              detailError={deliveryDetailError}
              onDeliveryUpdated={handleDeliveryUpdated}
              onOpenCertificates={() => setCertificateModalOpen(true)}
            />
          )}
      </div>

      {certificateModalOpen && (
        <VolunteerCertificateModal
          open={certificateModalOpen}
          certificates={volunteerCertificates}
          onClose={() => setCertificateModalOpen(false)}
        />
      )}

      {profile?.role === 'restaurant' && createModalOpen && (
        <DonationFormModal
          open={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          organizations={matchingOrgs}
          selectedOrgId={selectedOrg?.id || ''}
          onCreated={handleDonationCreated}
        />
      )}

      {canUseOrgDashboard && orgModalState.open && (
        <OrganizationModal
          open={orgModalState.open}
          mode={orgModalState.mode}
          role={profile.role}
          organization={orgModalState.mode === 'edit' ? selectedOrg : null}
          onClose={() => setOrgModalState({ open: false, mode: 'edit' })}
          onSaved={async (savedOrg, actionMode) => {
            setBannerMessage(
              actionMode === 'edit'
                ? 'Organization profile updated successfully.'
                : 'New organization registered (pending administrator verification).'
            );
            await refreshAccountContext();
            if (savedOrg?.id) {
              setSelectedOrgId(savedOrg.id);
            }
          }}
        />
      )}
    </div>
  );
}
