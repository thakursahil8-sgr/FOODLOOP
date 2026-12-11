import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Building2,
  UserCog,
} from 'lucide-react';
import { StatCard } from './StatCard';
import {
  ApiError,
  adminListOrganizations,
  adminListUsers,
  adminReconcileUserRole,
  adminUpdateUserRole,
  adminVerifyOrganization,
} from '../lib/api';

const ROLE_BADGE_STYLES = {
  admin: 'bg-[#173611] text-[#ccf44a] border-[#173611]',
  restaurant: 'bg-[#fef4d6] text-[#855a07] border-[#f6e4aa]',
  ngo: 'bg-[#e9f2fe] text-[#1f5394] border-[#cfe1fb]',
  volunteer: 'bg-[#e6f6cf] text-[#285915] border-[#d3eca9]',
};

export function AdminDashboardPanel({ adminProfile }) {
  const [activeTab, setActiveTab] = useState('users');

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState(null);
  const [userSearchInput, setUserSearchInput] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [roleDrafts, setRoleDrafts] = useState({});
  const [busyUserId, setBusyUserId] = useState(null);

  const [orgs, setOrgs] = useState([]);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [orgsError, setOrgsError] = useState(null);
  const [orgVerifiedFilter, setOrgVerifiedFilter] = useState('');
  const [capacityDrafts, setCapacityDrafts] = useState({});
  const [busyOrgId, setBusyOrgId] = useState(null);

  const [actionBanner, setActionBanner] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [reconcilePromptUserId, setReconcilePromptUserId] = useState(null);

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError(null);
    try {
      const res = await adminListUsers({
        ...(userRoleFilter ? { role: userRoleFilter } : {}),
        ...(userSearch ? { search: userSearch } : {}),
        limit: 50,
      });
      const list = Array.isArray(res?.users) ? res.users : [];
      setUsers(list);
      setRoleDrafts((prev) => {
        const next = { ...prev };
        for (const u of list) {
          if (!next[u.id] && u.role !== 'admin') {
            next[u.id] = u.role;
          }
        }
        return next;
      });
    } catch (err) {
      setUsers([]);
      setUsersError(
        err instanceof ApiError ? err.message : 'Unable to load user profiles.'
      );
    } finally {
      setUsersLoading(false);
    }
  }, [userRoleFilter, userSearch]);

  const fetchOrganizations = useCallback(async () => {
    setOrgsLoading(true);
    setOrgsError(null);
    try {
      const res = await adminListOrganizations({
        ...(orgVerifiedFilter ? { is_verified: orgVerifiedFilter } : {}),
        limit: 50,
      });
      const list = Array.isArray(res?.organizations) ? res.organizations : [];
      setOrgs(list);
      setCapacityDrafts((prev) => {
        const next = { ...prev };
        for (const org of list) {
          if (next[org.id] === undefined) {
            next[org.id] = String(org.capacity_meals ?? 0);
          }
        }
        return next;
      });
    } catch (err) {
      setOrgs([]);
      setOrgsError(
        err instanceof ApiError ? err.message : 'Unable to load organizations.'
      );
    } finally {
      setOrgsLoading(false);
    }
  }, [orgVerifiedFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    fetchOrganizations();
  }, [fetchOrganizations]);

  async function handleApplyRole(userRow) {
    const nextRole = roleDrafts[userRow.id] || userRow.role;
    if (busyUserId || !nextRole) return;
    setBusyUserId(userRow.id);
    setActionError(null);
    setActionBanner(null);
    setReconcilePromptUserId(null);

    try {
      const res = await adminUpdateUserRole(userRow.id, nextRole);
      setActionBanner(
        res?.alreadyAtTarget
          ? `${userRow.full_name} already has role "${nextRole}" (metadata synced).`
          : `Role for ${userRow.full_name} updated to "${nextRole}" (organizations remain verified separately).`
      );
      await fetchUsers();
    } catch (err) {
      if (err instanceof ApiError && err.details?.reconciliationRequired) {
        setReconcilePromptUserId(userRow.id);
      }
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update user role right now.'
      );
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleReconcileRole(userRow) {
    if (busyUserId) return;
    setBusyUserId(userRow.id);
    setActionError(null);
    setActionBanner(null);

    try {
      const res = await adminReconcileUserRole(userRow.id);
      setReconcilePromptUserId(null);
      setActionBanner(
        res?.reconciled
          ? `Auth metadata for ${userRow.full_name} reconciled to DB role "${res.authoritativeRole}".`
          : `Auth metadata for ${userRow.full_name} is already aligned with DB role "${res.authoritativeRole}".`
      );
      await fetchUsers();
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reconcile Auth metadata.'
      );
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleUpdateOrg(org, updates, successText) {
    if (busyOrgId) return;
    setBusyOrgId(org.id);
    setActionError(null);
    setActionBanner(null);

    try {
      await adminVerifyOrganization(org.id, updates);
      setActionBanner(successText);
      await fetchOrganizations();
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update organization status.'
      );
    } finally {
      setBusyOrgId(null);
    }
  }

  async function handleSaveNgoCapacity(org) {
    const raw = capacityDrafts[org.id] ?? '';
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100000) {
      setActionError('NGO capacity_meals must be a whole number between 0 and 100000.');
      return;
    }
    await handleUpdateOrg(
      org,
      { capacity_meals: parsed },
      `Updated capacity for ${org.name} to ${parsed} meals.`
    );
  }

  const metrics = useMemo(() => {
    const partnerCount = users.filter(
      (u) => u.role === 'restaurant' || u.role === 'ngo'
    ).length;
    const unverifiedOrgs = orgs.filter((o) => !o.is_verified).length;
    const verifiedOrgs = orgs.filter((o) => o.is_verified && o.is_active).length;

    return [
      {
        id: 'users',
        value: String(users.length),
        label: 'Loaded Profiles',
        trend: `${partnerCount} restaurant/NGO`,
      },
      {
        id: 'unverified-orgs',
        value: String(unverifiedOrgs),
        label: 'Pending Verification',
        trend: 'Org verification queue',
      },
      {
        id: 'verified-orgs',
        value: String(verifiedOrgs),
        label: 'Verified Active Orgs',
        trend: 'Live API count',
      },
    ];
  }, [orgs, users]);

  return (
    <>
      <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold text-[#182c12]">
              Admin Onboarding &amp; Verification Console
            </h2>
            <p className="text-[11px] text-[#5c6c56]">
              Signed in as {adminProfile?.full_name} · Role provisioning is strictly
              separate from organization verification
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              fetchUsers();
              fetchOrganizations();
            }}
            disabled={usersLoading || orgsLoading}
            className="inline-flex items-center gap-1 rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1b3214] hover:bg-[#f7faf2] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                usersLoading || orgsLoading ? 'animate-spin' : ''
              }`}
            />
            <span>Refresh</span>
          </button>
        </div>

        <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {metrics.map((metric) => (
            <StatCard
              key={metric.id}
              value={metric.value}
              label={metric.label}
              trend={metric.trend}
            />
          ))}
        </div>
      </div>

      {actionBanner && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#c9e6a8] bg-[#eef7df] px-3.5 py-2.5 text-[12px] text-[#224d13]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {actionBanner}
          </span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-[11px] font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#f5c2c0] bg-[#fef2f2] px-3.5 py-2.5 text-[12px] text-[#8f2420]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <span>{actionError}</span>
            {reconcilePromptUserId && (
              <p className="mt-1 text-[11px] font-medium">
                Use &ldquo;Reconcile Auth&rdquo; on that user row to synchronize{' '}
                <code>app_metadata.role</code> from <code>public.profiles.role</code>.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Stage 1 vs Stage 2 Tabs */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
            activeTab === 'users'
              ? 'border-[#173611] bg-[#173611] text-white'
              : 'border-[#d6e4c7] bg-white text-[#1b3214] hover:bg-[#edf5e3]'
          }`}
        >
          <UserCog className="h-3.5 w-3.5" />
          <span>1. Role Provisioning ({users.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('organizations')}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
            activeTab === 'organizations'
              ? 'border-[#173611] bg-[#173611] text-white'
              : 'border-[#d6e4c7] bg-white text-[#1b3214] hover:bg-[#edf5e3]'
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          <span>2. Organization Verification ({orgs.length})</span>
        </button>
      </div>

      {activeTab === 'users' ? (
        <div className="mt-4 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setUserSearch(userSearchInput.trim());
            }}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[#ebefe6] bg-[#fafcf8] p-2.5 text-[11.5px]"
          >
            <input
              type="text"
              value={userSearchInput}
              onChange={(e) => setUserSearchInput(e.target.value)}
              placeholder="Search user name or email..."
              className="min-w-[170px] flex-1 rounded-lg border border-[#d6e2c8] bg-white px-2.5 py-1.5 text-[#14270f] outline-none focus:border-[#4c9028]"
            />
            <button
              type="submit"
              className="rounded-lg border border-[#cfdcc1] bg-white px-3 py-1.5 font-semibold text-[#1b3214] hover:bg-[#edf5e3]"
            >
              Search
            </button>
            <select
              aria-label="Filter users by role"
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value)}
              className="rounded-lg border border-[#d6e2c8] bg-white px-2.5 py-1.5 text-[#14270f]"
            >
              <option value="">All Roles</option>
              <option value="volunteer">Volunteer</option>
              <option value="restaurant">Restaurant</option>
              <option value="ngo">NGO</option>
              <option value="admin">Admin</option>
            </select>
          </form>

          <div className="overflow-hidden rounded-xl border border-[#ebefe6] bg-white">
            {usersLoading ? (
              <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
                Loading user profiles...
              </div>
            ) : usersError ? (
              <div className="p-5 text-center text-[12.5px] text-[#8f2420]">
                {usersError}
              </div>
            ) : users.length === 0 ? (
              <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
                No user profiles match the current filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#eff3ea] bg-[#fafcf8] text-[10px] font-semibold tracking-[0.06em] text-[#7c8777] uppercase">
                      <th className="py-2.5 pl-4 pr-3">User</th>
                      <th className="px-3 py-2.5">Current Role</th>
                      <th className="px-3 py-2.5">State / Lock</th>
                      <th className="px-3 py-2.5">Approve Role</th>
                      <th className="py-2.5 pl-3 pr-4 text-right">Sync</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f4ec] text-[12px]">
                    {users.map((u) => {
                      const isBusy = busyUserId === u.id;
                      const lockReason =
                        u.role === 'admin'
                          ? 'Admin locked'
                          : u.has_volunteer_record
                            ? 'Volunteer onboarded'
                            : u.organization_count > 0
                              ? `${u.organization_count} org(s) owned`
                              : null;

                      return (
                        <tr key={u.id} className="hover:bg-[#fafcf7] transition-colors">
                          <td className="py-2.5 pl-4 pr-3">
                            <p className="font-semibold text-[#182912]">
                              {u.full_name}
                            </p>
                            <p className="text-[10.5px] text-[#7c8777]">{u.email}</p>
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                                ROLE_BADGE_STYLES[u.role] ?? 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-[#515e4c]">
                            {lockReason ? (
                              <span className="font-medium text-[#7c4d08]">
                                {lockReason}
                              </span>
                            ) : u.is_active ? (
                              'Eligible for role update'
                            ) : (
                              'Inactive profile'
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {u.role_convertible ? (
                              <div className="flex items-center gap-1.5">
                                <select
                                  aria-label={`Select role for ${u.email}`}
                                  value={roleDrafts[u.id] || u.role}
                                  onChange={(e) =>
                                    setRoleDrafts((prev) => ({
                                      ...prev,
                                      [u.id]: e.target.value,
                                    }))
                                  }
                                  disabled={isBusy}
                                  className="rounded-lg border border-[#d6e2c8] bg-white px-2 py-1 text-[11px]"
                                >
                                  <option value="volunteer">volunteer</option>
                                  <option value="restaurant">restaurant</option>
                                  <option value="ngo">ngo</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleApplyRole(u)}
                                  disabled={isBusy}
                                  className="rounded-lg bg-[#ccf44a] px-2.5 py-1 text-[11px] font-semibold text-[#11220b] hover:bg-[#d8fa68] disabled:opacity-55"
                                >
                                  {isBusy ? 'Saving...' : 'Apply'}
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#7c8777]">—</span>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 pr-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleReconcileRole(u)}
                              disabled={isBusy}
                              className="rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1b3214] hover:bg-[#edf5e3] disabled:opacity-55"
                            >
                              Reconcile Auth
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { value: '', label: 'All Organizations' },
              { value: 'false', label: 'Pending Verification' },
              { value: 'true', label: 'Verified' },
            ].map((chip) => {
              const active = orgVerifiedFilter === chip.value;
              return (
                <button
                  key={chip.value || 'all'}
                  type="button"
                  onClick={() => setOrgVerifiedFilter(chip.value)}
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

          <div className="overflow-hidden rounded-xl border border-[#ebefe6] bg-white">
            {orgsLoading ? (
              <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
                Loading organizations...
              </div>
            ) : orgsError ? (
              <div className="p-5 text-center text-[12.5px] text-[#8f2420]">
                {orgsError}
              </div>
            ) : orgs.length === 0 ? (
              <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
                No organizations found. Approved Restaurant and NGO users can create
                organizations after role provisioning.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#eff3ea] bg-[#fafcf8] text-[10px] font-semibold tracking-[0.06em] text-[#7c8777] uppercase">
                      <th className="py-2.5 pl-4 pr-3">Organization</th>
                      <th className="px-3 py-2.5">Type &amp; Owner</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">NGO Capacity</th>
                      <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f4ec] text-[12px]">
                    {orgs.map((org) => {
                      const isBusy = busyOrgId === org.id;
                      return (
                        <tr key={org.id} className="hover:bg-[#fafcf7] transition-colors">
                          <td className="py-2.5 pl-4 pr-3">
                            <p className="font-semibold text-[#182912]">{org.name}</p>
                            <p className="text-[10.5px] text-[#7c8777] truncate max-w-[180px]">
                              {org.address}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium capitalize text-[#31452c]">
                              {org.organization_type}
                            </p>
                            <p className="text-[10.5px] text-[#7c8777]">
                              {org.owner?.email || org.owner_id}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-col gap-1">
                              <span
                                className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  org.is_verified
                                    ? 'border-[#d3eca9] bg-[#e6f6cf] text-[#285915]'
                                    : 'border-[#f6e4aa] bg-[#fef4d6] text-[#855a07]'
                                }`}
                              >
                                <ShieldCheck className="h-3 w-3" />
                                {org.is_verified ? 'Verified' : 'Unverified'}
                              </span>
                              <span className="text-[10px] text-[#5c6c56]">
                                {org.is_active ? 'Active' : 'Deactivated'}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            {org.organization_type === 'ngo' ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  max={100000}
                                  value={capacityDrafts[org.id] ?? String(org.capacity_meals ?? 0)}
                                  onChange={(e) =>
                                    setCapacityDrafts((prev) => ({
                                      ...prev,
                                      [org.id]: e.target.value,
                                    }))
                                  }
                                  disabled={isBusy}
                                  className="w-20 rounded-lg border border-[#d6e2c8] bg-white px-2 py-1 text-[11px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveNgoCapacity(org)}
                                  disabled={isBusy}
                                  className="rounded-lg border border-[#d6e4c7] bg-white px-2 py-1 text-[11px] font-semibold text-[#1b3214] hover:bg-[#edf5e3]"
                                >
                                  Set
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#7c8777]">N/A</span>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 pr-4 text-right space-x-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateOrg(
                                  org,
                                  { is_verified: !org.is_verified },
                                  `${org.name} marked as ${
                                    !org.is_verified ? 'Verified' : 'Unverified'
                                  }.`
                                )
                              }
                              disabled={isBusy}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-55 ${
                                org.is_verified
                                  ? 'border border-[#e6dec0] bg-[#fffaf0] text-[#73510a] hover:bg-[#fef4d6]'
                                  : 'bg-[#ccf44a] text-[#11220b] hover:bg-[#d8fa68]'
                              }`}
                            >
                              {org.is_verified ? 'Unverify' : 'Verify'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateOrg(
                                  org,
                                  { is_active: !org.is_active },
                                  `${org.name} ${
                                    !org.is_active ? 'activated' : 'deactivated'
                                  }.`
                                )
                              }
                              disabled={isBusy}
                              className="rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1b3214] hover:bg-[#edf5e3] disabled:opacity-55"
                            >
                              {org.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
