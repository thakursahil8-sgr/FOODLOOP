import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Navigation,
  Clock,
  AlertCircle,
  CheckCircle2,
  ShieldAlert,
  Info,
  ExternalLink,
  Image as ImageIcon,
} from 'lucide-react';
import { AI_NGO_MATCHES, VOLUNTEER_ROUTES } from '../data/mockDashboardData';
import { ApiError, getDonationImageUrl } from '../lib/api';

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const MATCH_STRENGTH_STYLES = {
  strong: 'bg-[#e5f6cb] text-[#295915]',
  moderate: 'bg-[#fef4d6] text-[#855a07]',
  weak: 'bg-[#f4f5f3] text-[#64705e]',
};

export function RightInsightPanel({
  liveMode = false,
  role = null,
  selectedOrg = null,
  selectedDonation = null,
  donationDetailLoading = false,
  donationDetailError = null,
  matchesState = null,
  reserving = false,
  reserveError = null,
  reserveSuccess = null,
  onReserveDonation,
  onEditOrganization,
  onAddOrganization,
}) {
  const [photoUrl, setPhotoUrl] = useState(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState(null);

  useEffect(() => {
    setPhotoUrl(null);
    setPhotoError(null);
  }, [selectedDonation?.id]);

  async function handleViewDonationPhoto() {
    if (!selectedDonation?.id || photoLoading) return;
    setPhotoLoading(true);
    setPhotoError(null);
    try {
      const res = await getDonationImageUrl(selectedDonation.id);
      if (res?.signedUrl) {
        setPhotoUrl(res.signedUrl);
      } else {
        setPhotoError('Photo URL unavailable.');
      }
    } catch (err) {
      setPhotoError(
        err instanceof ApiError ? err.message : 'Unable to load food photo.'
      );
    } finally {
      setPhotoLoading(false);
    }
  }

  if (!liveMode) {
    const topMatch = AI_NGO_MATCHES[0];

    return (
      <aside className="w-full xl:w-[258px] shrink-0 border-t xl:border-t-0 xl:border-l border-[#edf1e7] bg-[#fcfdfb] p-4 sm:p-5 flex flex-col gap-4">
        {/* Partner Restaurant Snapshot */}
        <div>
          <div className="flex items-center justify-between">
            <p className="text-[12.5px] font-semibold text-[#182912]">
              Olive &amp; Vine Bistro
            </p>
            <span className="rounded-full bg-[#eef6df] px-2 py-0.5 text-[10px] font-semibold text-[#2d5d1a]">
              Verified Donor
            </span>
          </div>
          <div className="mt-2 overflow-hidden rounded-xl border border-[#e6ebe0] bg-[#eef2ea]">
            <img
              src="/images/partner-bistro.jpg"
              alt="Olive and Vine Bistro storefront"
              className="h-[110px] w-full object-cover"
            />
          </div>
        </div>

        {/* AI-Recommended NGO Matches */}
        <div className="rounded-xl border border-[#e3ecd7] bg-[#f3f7ec] p-3.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#3b7a21]" />
            <h4 className="text-[12px] font-bold text-[#172b10]">
              AI-Recommended NGO Matches
            </h4>
          </div>
          <p className="mt-1 text-[10.5px] leading-snug text-[#5b6855]">
            Ranked by proximity, cold-chain readiness &amp; urgent meal demand.
          </p>

          <div className="mt-3 rounded-lg border border-[#e4ecd9] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[12.5px] font-semibold text-[#172910]">
                  {topMatch.name}
                </p>
                <p className="mt-0.5 text-[10.5px] text-[#6a7665]">
                  {topMatch.distance} · {topMatch.eta}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-[#e5f6cb] px-2 py-0.5 text-[9.5px] font-bold text-[#295915]">
                {topMatch.score}
              </span>
            </div>

            <div className="mt-2 flex items-center gap-1.5">
              <span className="inline-flex items-center rounded-md bg-[#fff3d6] px-2 py-0.5 text-[10px] font-semibold text-[#875807]">
                {topMatch.priority}
              </span>
              <span className="text-[10.5px] text-[#5e6b58] truncate">
                {topMatch.needSummary}
              </span>
            </div>

            <div className="mt-3 w-full rounded-lg bg-[#90dc38] py-1.5 text-center text-[11.5px] font-semibold text-[#11220b] shadow-xs">
              Assign Volunteer
            </div>
          </div>
        </div>

        {/* Active Volunteer Dispatch Status */}
        <div>
          <div className="flex items-center justify-between">
            <h4 className="text-[11.5px] font-semibold text-[#1b2c15]">
              Active Volunteers
            </h4>
            <span className="text-[10.5px] font-medium text-[#5c6a57]">
              Live Feed
            </span>
          </div>
          <div className="mt-2 space-y-2">
            {VOLUNTEER_ROUTES.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-lg border border-[#ebefe6] bg-white px-2.5 py-2"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1a2b14] truncate">
                    <Navigation className="h-3 w-3 shrink-0 text-[#458a24]" />
                    <span>{item.volunteer}</span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#6d7968] truncate">
                    {item.route}
                  </p>
                </div>
                <span className="ml-2 shrink-0 inline-flex items-center gap-1 text-[10px] font-medium text-[#31631c]">
                  <Clock className="h-2.5 w-2.5" />
                  {item.eta}
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    );
  }

  const orgReady = Boolean(selectedOrg?.is_verified && selectedOrg?.is_active);
  const orgBadgeLabel = !selectedOrg
    ? 'No Organization'
    : !selectedOrg.is_active
      ? 'Deactivated'
      : selectedOrg.is_verified
        ? role === 'ngo'
          ? 'Verified NGO'
          : 'Verified Donor'
        : 'Pending Verification';

  return (
    <aside className="w-full xl:w-[295px] shrink-0 border-t xl:border-t-0 xl:border-l border-[#edf1e7] bg-[#fcfdfb] p-4 sm:p-5 flex flex-col gap-4">
      {/* Live Organization Card */}
      <div className="rounded-xl border border-[#e3ecd7] bg-white p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-[#182912] truncate">
              {selectedOrg?.name || 'Organization Setup Required'}
            </p>
            {selectedOrg?.address && (
              <p className="mt-0.5 text-[10.5px] text-[#64705e] truncate">
                {selectedOrg.address}
              </p>
            )}
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              orgReady
                ? 'bg-[#eef6df] text-[#2d5d1a]'
                : 'bg-[#fff3d6] text-[#875807]'
            }`}
          >
            {orgBadgeLabel}
          </span>
        </div>
        {role === 'ngo' && selectedOrg && (
          <p className="mt-2 text-[10.5px] text-[#5c6c56]">
            Configured capacity: <strong>{selectedOrg.capacity_meals} meals</strong>
            {' · '}
            <span>Admin-managed</span>
          </p>
        )}
        {selectedOrg && (
          <>
            <p className="mt-1 text-[10px] text-[#64705e]">
              {selectedOrg.latitude !== null && selectedOrg.longitude !== null
                ? 'Coordinates set for distance matching'
                : 'Coordinates not set (distance matching unavailable)'}
            </p>
            {Array.isArray(selectedOrg.accepted_food_categories) &&
              selectedOrg.accepted_food_categories.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {selectedOrg.accepted_food_categories.slice(0, 6).map((cat) => (
                    <span
                      key={cat}
                      className="rounded-md bg-[#f3f6ee] px-1.5 py-0.5 text-[9.5px] font-medium text-[#31442a]"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              )}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {onEditOrganization && (
                <button
                  type="button"
                  onClick={onEditOrganization}
                  disabled={!selectedOrg.is_active}
                  className="rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#1b3214] hover:bg-[#edf5e3] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Edit Profile
                </button>
              )}
              {onAddOrganization && (
                <button
                  type="button"
                  onClick={onAddOrganization}
                  className="rounded-lg border border-[#d6e4c7] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#1b3214] hover:bg-[#edf5e3]"
                >
                  + Add Org
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Restaurant: Smart NGO Matching Panel */}
      {role === 'restaurant' && (
        <div className="rounded-xl border border-[#e3ecd7] bg-[#f3f7ec] p-3.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#3b7a21]" />
            <h4 className="text-[12px] font-bold text-[#172b10]">
              Smart NGO Recommendations
            </h4>
          </div>
          <p className="mt-1 text-[10.5px] leading-snug text-[#5b6855]">
            Deterministic ranking by verification, category compatibility, configured capacity, and distance.
          </p>

          {!selectedDonation ? (
            <p className="mt-3 rounded-lg border border-dashed border-[#cfdcb9] bg-white/70 p-3 text-[11.5px] text-[#5c6c56]">
              Select an available donation from the table to view eligible NGOs.
            </p>
          ) : selectedDonation.status !== 'available' ? (
            <div className="mt-3 rounded-lg border border-[#e4ecd9] bg-white p-3 text-[11.5px] text-[#5a6754]">
              <strong>{selectedDonation.food_name}</strong> is currently{' '}
              <strong>{selectedDonation.status}</strong>. Recommendations apply only to{' '}
              <code>available</code> donations.
            </div>
          ) : matchesState?.loading ? (
            <p className="mt-3 rounded-lg bg-white p-3 text-[11.5px] text-[#5c6c56]">
              Loading NGO recommendations...
            </p>
          ) : matchesState?.error ? (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2.5 text-[11.5px] text-[#8f2420]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{matchesState.error}</span>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="flex items-start gap-1.5 rounded-lg border border-[#e6dec0] bg-[#fffaf0] p-2 text-[10px] leading-snug text-[#73510a]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Configured capacity is shown only as an upper bound; final availability across
                  other restaurants is verified when an NGO reserves.
                </span>
              </div>

              {(matchesState?.recommendations || []).length === 0 ? (
                <p className="rounded-lg border border-[#e4ecd9] bg-white p-3 text-[11.5px] text-[#5c6c56]">
                  No eligible verified NGOs meet this donation&apos;s meal volume right now.
                </p>
              ) : (
                matchesState.recommendations.map((rec) => (
                  <div
                    key={rec.organizationId}
                    className="rounded-lg border border-[#e4ecd9] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-[#172910] truncate">
                          {rec.organizationName}
                        </p>
                        <p className="mt-0.5 text-[10px] text-[#6a7665]">
                          {rec.distance?.available
                            ? `${rec.distance.km} km away`
                            : 'Distance unavailable'}
                          {' · '}
                          Cap: {rec.capacity?.configuredCapacityMeals ?? 0} meals
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                          MATCH_STRENGTH_STYLES[rec.matchStrength] ||
                          MATCH_STRENGTH_STYLES.moderate
                        }`}
                      >
                        {rec.score}/100
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-[#eef6df] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#2d5d1a]">
                        {rec.verification?.isVerified ? 'Verified NGO' : 'Unverified'}
                      </span>
                      <span className="rounded-md bg-[#f3f6ee] px-1.5 py-0.5 text-[9.5px] font-medium text-[#31442a]">
                        {rec.categoryCompatibility?.status}
                      </span>
                      <span className="rounded-md bg-[#fff8eb] px-1.5 py-0.5 text-[9.5px] font-medium text-[#7c4d08]">
                        Capacity unverified
                      </span>
                    </div>

                    <p className="mt-2 text-[10px] leading-snug text-[#5b6855]">
                      {rec.explanation}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* NGO: Donation Detail & Explicit Reservation Panel */}
      {role === 'ngo' && (
        <div className="rounded-xl border border-[#e3ecd7] bg-[#f3f7ec] p-3.5">
          <h4 className="text-[12px] font-bold text-[#172b10]">
            Donation Details &amp; Reservation
          </h4>

          {!selectedDonation ? (
            <p className="mt-2.5 rounded-lg border border-dashed border-[#cfdcb9] bg-white/70 p-3 text-[11.5px] text-[#5c6c56]">
              Click &ldquo;Inspect&rdquo; on any available donation to view full safety details
              and reserve.
            </p>
          ) : donationDetailLoading ? (
            <p className="mt-2.5 rounded-lg bg-white p-3 text-[11.5px] text-[#5c6c56]">
              Loading donation details...
            </p>
          ) : donationDetailError ? (
            <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2.5 text-[11.5px] text-[#8f2420]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{donationDetailError}</span>
            </div>
          ) : (
            <div className="mt-2.5 rounded-lg border border-[#e4ecd9] bg-white p-3 space-y-2 text-[11px]">
              <p className="text-[12.5px] font-semibold text-[#172910]">
                {selectedDonation.food_name}
              </p>
              {selectedDonation.description && (
                <p className="text-[#5a6754]">{selectedDonation.description}</p>
              )}
              <div className="space-y-1 border-t border-[#eff3ea] pt-2 text-[#455340]">
                <p>
                  <strong>Quantity:</strong> {selectedDonation.quantity_meals} meals
                </p>
                <p>
                  <strong>Category:</strong> {selectedDonation.category}
                </p>
                <p>
                  <strong>Storage:</strong> {selectedDonation.storage_method}
                </p>
                <p>
                  <strong>Prepared:</strong> {formatShortDate(selectedDonation.prepared_at)}
                </p>
                <p>
                  <strong>Deadline:</strong> {formatShortDate(selectedDonation.pickup_deadline)}
                </p>
                <p>
                  <strong>Safety Confirmed:</strong>{' '}
                  {selectedDonation.donor_safety_confirmed ? 'Yes' : 'No'}
                </p>
              </div>

              {selectedDonation.image_url && (
                <div className="space-y-1.5 border-t border-[#eff3ea] pt-2">
                  <button
                    type="button"
                    onClick={handleViewDonationPhoto}
                    disabled={photoLoading}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#cfdcc1] bg-[#fafcf8] py-1.5 text-[11px] font-semibold text-[#1b3214] hover:bg-[#edf5e3]"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-[#37751f]" />
                    <span>{photoLoading ? 'Loading Photo...' : 'View Food Photo'}</span>
                  </button>
                  {photoError && (
                    <p className="text-[10.5px] text-[#8f2420]">{photoError}</p>
                  )}
                  {photoUrl && (
                    <a
                      href={photoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-1 rounded-lg bg-[#eef7df] px-2.5 py-1.5 text-[10.5px] font-semibold text-[#224d13] hover:underline"
                    >
                      <span>Open Photo in New Tab</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              {reserveSuccess && (
                <div className="flex items-start gap-1.5 rounded-lg border border-[#c9e6a8] bg-[#eef7df] p-2 text-[11px] text-[#224d13]">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{reserveSuccess}</span>
                </div>
              )}

              {reserveError && (
                <div className="flex items-start gap-1.5 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2 text-[11px] text-[#8f2420]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{reserveError}</span>
                </div>
              )}

              {!orgReady && (
                <div className="flex items-start gap-1.5 rounded-lg border border-[#f6d6a8] bg-[#fff8eb] p-2 text-[10.5px] text-[#7c4d08]">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Your NGO organization must be verified and active before reserving.
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={onReserveDonation}
                disabled={
                  reserving ||
                  !orgReady ||
                  selectedDonation.status !== 'available'
                }
                className="mt-2 w-full rounded-lg bg-[#90dc38] py-2 text-center text-[11.5px] font-semibold text-[#11220b] shadow-xs transition-colors hover:bg-[#a0e848] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {reserving
                  ? 'Reserving...'
                  : selectedDonation.status !== 'available'
                    ? `Status: ${selectedDonation.status}`
                    : 'Reserve Donation'}
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
