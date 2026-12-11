import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  MapPin,
  ShieldAlert,
  Star,
  Truck,
} from 'lucide-react';
import {
  ApiError,
  getDeliveryProofUrl,
  updateDeliveryStatus,
  uploadDeliveryProof,
} from '../lib/api';

const LIFECYCLE_STEPS = [
  { key: 'assigned', label: 'Assigned' },
  { key: 'en_route_pickup', label: 'En Route to Pickup' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'in_transit', label: 'In Transit' },
  { key: 'delivered', label: 'Delivered' },
];

const TRANSPORT_LABELS = {
  walking: 'Walking',
  bicycle: 'Bicycle',
  scooter: 'Scooter',
  car: 'Car',
  van: 'Van',
  refrigerated_van: 'Refrigerated Van',
};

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

export function VolunteerDeliveryPanel({
  volunteerProfile,
  certificates = [],
  selectedDelivery,
  detailLoading = false,
  detailError = null,
  onDeliveryUpdated,
  onOpenCertificates,
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadedProofByDelivery, setUploadedProofByDelivery] = useState({});
  const [uploadingProof, setUploadingProof] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState(null);
  const [loadingProofUrl, setLoadingProofUrl] = useState(false);

  useEffect(() => {
    setSelectedFile(null);
    setActionError(null);
    setActionSuccess(null);
    setProofPreviewUrl(null);
  }, [selectedDelivery?.id]);

  const deliveryId = selectedDelivery?.id || null;
  const uploadedProofPath =
    (deliveryId && uploadedProofByDelivery[deliveryId]) ||
    selectedDelivery?.proof_image_url ||
    null;

  async function handleStatusTransition(nextStatus) {
    if (!selectedDelivery || updatingStatus) return;
    setActionError(null);
    setActionSuccess(null);

    const payload = { status: nextStatus };

    if (nextStatus === 'picked_up') {
      payload.pickup_time = new Date().toISOString();
    } else if (nextStatus === 'delivered') {
      if (!uploadedProofPath) {
        setActionError(
          'Mandatory delivery proof image must be uploaded before marking delivered.'
        );
        return;
      }
      const pickupMs = selectedDelivery.pickup_time
        ? new Date(selectedDelivery.pickup_time).getTime()
        : 0;
      const safeNowMs = Math.max(Date.now(), Number.isFinite(pickupMs) ? pickupMs : 0);
      payload.delivery_time = new Date(safeNowMs).toISOString();
      payload.proof_image_url = uploadedProofPath;
    }

    setUpdatingStatus(true);
    try {
      const res = await updateDeliveryStatus(selectedDelivery.id, payload);
      setActionSuccess(`Delivery updated to "${nextStatus}".`);
      await onDeliveryUpdated?.(res?.delivery || null, res?.volunteerProgress || null);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update delivery status right now.'
      );
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleProofUpload() {
    if (!selectedDelivery || !selectedFile || uploadingProof) return;
    setActionError(null);
    setActionSuccess(null);
    setUploadingProof(true);

    try {
      const { objectPath } = await uploadDeliveryProof(selectedDelivery.id, selectedFile);
      setUploadedProofByDelivery((prev) => ({
        ...prev,
        [selectedDelivery.id]: objectPath,
      }));
      setSelectedFile(null);
      setActionSuccess('Delivery proof uploaded to private storage.');
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Unable to upload delivery proof.'
      );
    } finally {
      setUploadingProof(false);
    }
  }

  async function handleLoadProofUrl() {
    if (!selectedDelivery || loadingProofUrl) return;
    setActionError(null);
    setLoadingProofUrl(true);

    try {
      const res = await getDeliveryProofUrl(selectedDelivery.id);
      if (res?.signedUrl) {
        setProofPreviewUrl(res.signedUrl);
      } else {
        setActionError('Signed proof URL was not returned.');
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Unable to load proof image.'
      );
    } finally {
      setLoadingProofUrl(false);
    }
  }

  const currentStepIdx = selectedDelivery
    ? LIFECYCLE_STEPS.findIndex((step) => step.key === selectedDelivery.status)
    : -1;
  const canUploadProof =
    selectedDelivery?.status === 'picked_up' ||
    selectedDelivery?.status === 'in_transit';

  const effortScore = volunteerProfile?.effort_score ?? 0;
  const successfulDeliveries = volunteerProfile?.successful_deliveries_count ?? 0;
  const nextMilestone = Math.floor(successfulDeliveries / 50 + 1) * 50;
  const progressIntoCycle = successfulDeliveries % 50;
  const milestonePct =
    successfulDeliveries > 0 && progressIntoCycle === 0
      ? 100
      : Math.min(100, Math.round((progressIntoCycle / 50) * 100));

  return (
    <aside className="w-full xl:w-[295px] shrink-0 border-t xl:border-t-0 xl:border-l border-[#edf1e7] bg-[#fcfdfb] p-4 sm:p-5 flex flex-col gap-4">
      {/* Volunteer Summary Card */}
      <div className="rounded-xl border border-[#e3ecd7] bg-white p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#182912]">
              <Truck className="h-3.5 w-3.5 text-[#37751f]" />
              <span>
                {TRANSPORT_LABELS[volunteerProfile?.transport_type] ||
                  volunteerProfile?.transport_type ||
                  'Volunteer'}
              </span>
            </p>
            <p className="mt-0.5 text-[10.5px] text-[#64705e]">
              Max capacity: {volunteerProfile?.max_delivery_meals ?? '—'} meals · Reliability:{' '}
              {volunteerProfile?.reliability_score ?? '5.0'}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              !volunteerProfile?.is_active
                ? 'bg-[#fef2f2] text-[#8f2420]'
                : volunteerProfile?.available
                  ? 'bg-[#eef6df] text-[#2d5d1a]'
                  : 'bg-[#fff3d6] text-[#875807]'
            }`}
          >
            {!volunteerProfile?.is_active
              ? 'Deactivated'
              : volunteerProfile?.available
                ? 'Available'
                : 'Paused'}
          </span>
        </div>
      </div>

      {/* Volunteer Effort Score & 50-Delivery Certificate Card */}
      <div className="rounded-xl border border-[#d6e4c7] bg-gradient-to-br from-[#f4f8ee] to-white p-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[12px] font-bold text-[#172b10]">
            <Star className="h-3.5 w-3.5 text-[#3b7a21]" />
            <span>Volunteer Effort &amp; Milestone</span>
          </p>
          <span className="rounded-full bg-[#173611] px-2.5 py-0.5 text-[10px] font-bold text-[#ccf44a]">
            {effortScore} pts
          </span>
        </div>

        <p className="mt-1.5 text-[10.5px] leading-snug text-[#4f6049]">
          Earn points on every verified delivery (base + meal bonus + on-time + photo proof).
          Unlock an official FoodLoop Certificate at <strong>50</strong> deliveries.
        </p>

        <div className="mt-2.5">
          <div className="flex items-center justify-between text-[10.5px] font-semibold text-[#294021]">
            <span>Progress to {nextMilestone} deliveries</span>
            <span>
              {successfulDeliveries} / {nextMilestone}
            </span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#e3ecd7]">
            <div
              className="h-full rounded-full bg-[#4c9028] transition-all"
              style={{ width: `${milestonePct}%` }}
            />
          </div>
        </div>

        {certificates.length > 0 ? (
          <button
            type="button"
            onClick={onOpenCertificates}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#ccf44a] py-1.5 text-[11px] font-semibold text-[#11220b] hover:bg-[#d8fa68]"
          >
            <Award className="h-3.5 w-3.5" />
            <span>View Certificate ({certificates.length})</span>
          </button>
        ) : (
          <p className="mt-2.5 text-[10px] text-[#64705e]">
            {Math.max(0, 50 - successfulDeliveries)} more successful deliveries to unlock
            your first certificate.
          </p>
        )}
      </div>

      {/* Selected Delivery Detail & Stepper */}
      <div className="rounded-xl border border-[#e3ecd7] bg-[#f3f7ec] p-3.5">
        <h4 className="text-[12px] font-bold text-[#172b10]">
          Delivery Lifecycle Stepper
        </h4>

        {!selectedDelivery ? (
          <p className="mt-2.5 rounded-lg border border-dashed border-[#cfdcb9] bg-white/70 p-3 text-[11.5px] text-[#5c6c56]">
            Select &ldquo;Manage&rdquo; on an assigned delivery to inspect pickup/dropoff
            details, upload proof, and update status.
          </p>
        ) : detailLoading ? (
          <p className="mt-2.5 rounded-lg bg-white p-3 text-[11.5px] text-[#5c6c56]">
            Loading delivery details...
          </p>
        ) : detailError ? (
          <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2.5 text-[11.5px] text-[#8f2420]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{detailError}</span>
          </div>
        ) : (
          <div className="mt-2.5 rounded-lg border border-[#e4ecd9] bg-white p-3 space-y-3 text-[11px]">
            <div>
              <p className="text-[12.5px] font-semibold text-[#172910]">
                {selectedDelivery.donation?.food_name || 'Food Batch'}
              </p>
              <p className="text-[10.5px] text-[#5c6c56]">
                {selectedDelivery.donation?.quantity_meals ?? '—'} meals ·{' '}
                {selectedDelivery.donation?.storage_method || 'ambient'}
              </p>
            </div>

            <div className="space-y-1.5 border-t border-[#eff3ea] pt-2 text-[#455340]">
              <p className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3b7a21]" />
                <span>
                  <strong>Pickup:</strong>{' '}
                  {selectedDelivery.pickupRestaurant?.name || 'Restaurant'}
                  {selectedDelivery.pickupRestaurant?.address
                    ? ` (${selectedDelivery.pickupRestaurant.address})`
                    : ''}
                </span>
              </p>
              <p className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1f5394]" />
                <span>
                  <strong>Dropoff:</strong>{' '}
                  {selectedDelivery.dropoffNgo?.name || 'NGO'}
                  {selectedDelivery.dropoffNgo?.address
                    ? ` (${selectedDelivery.dropoffNgo.address})`
                    : ''}
                </span>
              </p>
              {selectedDelivery.pickup_time && (
                <p>
                  <strong>Picked Up:</strong> {formatShortDate(selectedDelivery.pickup_time)}
                </p>
              )}
              {selectedDelivery.delivery_time && (
                <p>
                  <strong>Delivered:</strong>{' '}
                  {formatShortDate(selectedDelivery.delivery_time)}
                </p>
              )}
            </div>

            {/* Stepper */}
            {selectedDelivery.status === 'cancelled' ? (
              <div className="rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2 text-[11px] font-semibold text-[#8f2420]">
                Delivery Status: Cancelled
              </div>
            ) : (
              <ol className="space-y-1.5 border-t border-[#eff3ea] pt-2">
                {LIFECYCLE_STEPS.map((step, index) => {
                  const completed = currentStepIdx >= index;
                  const isCurrent = currentStepIdx === index;
                  return (
                    <li key={step.key} className="flex items-center gap-2 text-[11px]">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9.5px] font-bold ${
                          completed
                            ? 'bg-[#2b5a1e] text-white'
                            : 'border border-[#cfdcb9] bg-[#fafcf8] text-[#7c8777]'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <span
                        className={
                          isCurrent
                            ? 'font-semibold text-[#172b10]'
                            : completed
                              ? 'text-[#315622]'
                              : 'text-[#7c8777]'
                        }
                      >
                        {step.label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}

            {actionSuccess && (
              <div className="flex items-start gap-1.5 rounded-lg border border-[#c9e6a8] bg-[#eef7df] p-2 text-[11px] text-[#224d13]">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{actionSuccess}</span>
              </div>
            )}

            {actionError && (
              <div className="flex items-start gap-1.5 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2 text-[11px] text-[#8f2420]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Mandatory Proof Upload Section (only allowed by DB in picked_up or in_transit) */}
            {canUploadProof && (
              <div className="space-y-2 rounded-lg border border-[#e3ecd7] bg-[#fafcf7] p-2.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#182c12]">
                  <ImagePlus className="h-3.5 w-3.5 text-[#37751f]" />
                  <span>Delivery Proof Image (Required for Delivery)</span>
                </p>
                {uploadedProofPath ? (
                  <p className="text-[10.5px] text-[#285915] break-all">
                    Uploaded: <code>{uploadedProofPath}</code>
                  </p>
                ) : (
                  <p className="text-[10px] text-[#5c6c56]">
                    Upload JPG, PNG, or WEBP (max 5 MB) to private bucket{' '}
                    <code>delivery-proofs</code>.
                  </p>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  disabled={uploadingProof || updatingStatus}
                  className="block w-full text-[10.5px] text-[#31452c] file:mr-2 file:rounded-md file:border file:border-[#d6e4c7] file:bg-white file:px-2 file:py-1 file:text-[10.5px] file:font-semibold file:text-[#1b3214]"
                />
                <button
                  type="button"
                  onClick={handleProofUpload}
                  disabled={!selectedFile || uploadingProof || updatingStatus}
                  className="w-full rounded-lg border border-[#cfdcc1] bg-white py-1.5 text-[11px] font-semibold text-[#1b3214] hover:bg-[#edf5e3] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {uploadingProof ? 'Uploading Proof...' : 'Upload Delivery Proof'}
                </button>
              </div>
            )}

            {/* Lifecycle Transition Buttons */}
            {!volunteerProfile?.is_active && (
              <div className="flex items-start gap-1.5 rounded-lg border border-[#f6d6a8] bg-[#fff8eb] p-2 text-[10.5px] text-[#7c4d08]">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>Deactivated volunteer accounts cannot modify deliveries.</span>
              </div>
            )}

            {volunteerProfile?.is_active && selectedDelivery.status === 'assigned' && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => handleStatusTransition('en_route_pickup')}
                  disabled={updatingStatus}
                  className="w-full rounded-lg bg-[#90dc38] py-2 text-[11.5px] font-semibold text-[#11220b] hover:bg-[#a0e848] disabled:opacity-55"
                >
                  {updatingStatus ? 'Updating...' : 'Start Pickup Route'}
                </button>
                <button
                  type="button"
                  onClick={() => handleStatusTransition('cancelled')}
                  disabled={updatingStatus}
                  className="w-full rounded-lg border border-[#f0c7c5] bg-white py-1.5 text-[11px] font-semibold text-[#8f2420] hover:bg-[#fef2f2] disabled:opacity-55"
                >
                  Cancel Assignment
                </button>
              </div>
            )}

            {volunteerProfile?.is_active &&
              selectedDelivery.status === 'en_route_pickup' && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => handleStatusTransition('picked_up')}
                    disabled={updatingStatus}
                    className="w-full rounded-lg bg-[#90dc38] py-2 text-[11.5px] font-semibold text-[#11220b] hover:bg-[#a0e848] disabled:opacity-55"
                  >
                    {updatingStatus ? 'Confirming...' : 'Confirm Food Picked Up'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusTransition('cancelled')}
                    disabled={updatingStatus}
                    className="w-full rounded-lg border border-[#f0c7c5] bg-white py-1.5 text-[11px] font-semibold text-[#8f2420] hover:bg-[#fef2f2] disabled:opacity-55"
                  >
                    Cancel Assignment
                  </button>
                </div>
              )}

            {volunteerProfile?.is_active && selectedDelivery.status === 'picked_up' && (
              <button
                type="button"
                onClick={() => handleStatusTransition('in_transit')}
                disabled={updatingStatus || uploadingProof}
                className="w-full rounded-lg bg-[#90dc38] py-2 text-[11.5px] font-semibold text-[#11220b] hover:bg-[#a0e848] disabled:opacity-55"
              >
                {updatingStatus ? 'Updating...' : 'Mark In Transit'}
              </button>
            )}

            {volunteerProfile?.is_active && selectedDelivery.status === 'in_transit' && (
              <button
                type="button"
                onClick={() => handleStatusTransition('delivered')}
                disabled={updatingStatus || uploadingProof || !uploadedProofPath}
                className="w-full rounded-lg bg-[#90dc38] py-2 text-[11.5px] font-semibold text-[#11220b] hover:bg-[#a0e848] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {updatingStatus
                  ? 'Finalizing Delivery...'
                  : !uploadedProofPath
                    ? 'Upload Proof to Complete'
                    : 'Confirm Delivery Completed'}
              </button>
            )}

            {selectedDelivery.status === 'delivered' &&
              selectedDelivery.proof_image_url && (
                <div className="space-y-2 border-t border-[#eff3ea] pt-2">
                  <button
                    type="button"
                    onClick={handleLoadProofUrl}
                    disabled={loadingProofUrl}
                    className="w-full rounded-lg border border-[#cfdcc1] bg-white py-1.5 text-[11px] font-semibold text-[#1b3214] hover:bg-[#edf5e3]"
                  >
                    {loadingProofUrl ? 'Loading Signed URL...' : 'View Delivery Proof'}
                  </button>
                  {proofPreviewUrl && (
                    <a
                      href={proofPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-1 rounded-lg bg-[#eef7df] px-2.5 py-1.5 text-[11px] font-semibold text-[#224d13] hover:underline"
                    >
                      <span>Open Proof Image</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
          </div>
        )}
      </div>
    </aside>
  );
}
