import React, { useState } from 'react';
import { X, AlertCircle, CheckCircle2, ImagePlus } from 'lucide-react';
import { ApiError, createDonation, uploadDonationImage } from '../lib/api';

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function DonationFormModal({
  open,
  onClose,
  organizations,
  selectedOrgId,
  onCreated,
}) {
  const now = new Date();
  const defaultPrepared = toLocalInputValue(new Date(now.getTime() - 30 * 60 * 1000));
  const defaultDeadline = toLocalInputValue(new Date(now.getTime() + 4 * 60 * 60 * 1000));

  const [restaurantId, setRestaurantId] = useState(selectedOrgId || '');
  const [foodName, setFoodName] = useState('');
  const [category, setCategory] = useState('cooked_meals');
  const [description, setDescription] = useState('');
  const [quantityMeals, setQuantityMeals] = useState('25');
  const [preparedAt, setPreparedAt] = useState(defaultPrepared);
  const [pickupDeadline, setPickupDeadline] = useState(defaultDeadline);
  const [storageMethod, setStorageMethod] = useState('hot_held');
  const [safetyConfirmed, setSafetyConfirmed] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  if (!open) return null;

  const verifiedActiveOrgs = organizations.filter(
    (org) => org.organization_type === 'restaurant' && org.is_verified && org.is_active
  );

  const effectiveOrgId =
    restaurantId && verifiedActiveOrgs.some((o) => o.id === restaurantId)
      ? restaurantId
      : verifiedActiveOrgs[0]?.id || '';

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    const trimmedName = foodName.trim();
    const trimmedCategory = category.trim();
    const qty = Number(quantityMeals);

    if (trimmedName.length < 2) {
      setErrorMessage('Food name must be at least 2 characters.');
      return;
    }
    if (trimmedCategory.length < 2) {
      setErrorMessage('Category must be at least 2 characters.');
      return;
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) {
      setErrorMessage('Quantity (meals) must be a positive whole number.');
      return;
    }

    const preparedMs = Date.parse(preparedAt);
    const deadlineMs = Date.parse(pickupDeadline);
    if (Number.isNaN(preparedMs) || Number.isNaN(deadlineMs)) {
      setErrorMessage('Please enter valid prepared and pickup deadline timestamps.');
      return;
    }
    if (deadlineMs <= preparedMs) {
      setErrorMessage('Pickup deadline must be later than prepared time.');
      return;
    }
    if (deadlineMs <= Date.now()) {
      setErrorMessage('Pickup deadline must be in the future.');
      return;
    }
    if (!effectiveOrgId) {
      setErrorMessage('A verified, active restaurant organization is required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        restaurant_id: effectiveOrgId,
        food_name: trimmedName,
        category: trimmedCategory,
        quantity_meals: qty,
        prepared_at: new Date(preparedMs).toISOString(),
        pickup_deadline: new Date(deadlineMs).toISOString(),
        storage_method: storageMethod,
        donor_safety_confirmed: safetyConfirmed,
      };
      if (description.trim()) {
        payload.description = description.trim();
      }

      const res = await createDonation(payload);
      let finalDonation = res?.donation || null;
      let photoWarning = null;

      if (selectedPhoto && finalDonation?.id) {
        try {
          const uploadRes = await uploadDonationImage(finalDonation.id, selectedPhoto);
          if (uploadRes?.donation) {
            finalDonation = uploadRes.donation;
          }
        } catch (uploadErr) {
          photoWarning =
            uploadErr instanceof ApiError
              ? uploadErr.message
              : 'Donation created, but food photo upload could not be completed.';
        }
      }

      setFoodName('');
      setDescription('');
      setSafetyConfirmed(false);
      setSelectedPhoto(null);
      onCreated?.(finalDonation, photoWarning);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Unable to log donation. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f240b]/70 px-4 py-6 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-donation-title"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-[#dfe9d4] bg-white p-6 shadow-[0_24px_60px_-15px_rgba(9,24,6,0.45)]">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="Close donation form"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-[#5b6855] hover:bg-[#edf5e3] hover:text-[#15280f]"
        >
          <X className="h-4 w-4" />
        </button>

        <h3
          id="create-donation-title"
          className="font-serif text-[24px] font-medium text-[#14270f]"
        >
          Log Surplus Food
        </h3>
        <p className="mt-1 text-[12.5px] text-[#5c6c56]">
          Publish an available surplus food batch for verified NGOs to discover and reserve.
        </p>

        {errorMessage && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#f5c2c0] bg-[#fef2f2] p-3 text-[12.5px] text-[#8f2420]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-[12.5px]">
          {verifiedActiveOrgs.length > 1 && (
            <div>
              <label className="block font-semibold text-[#1a2e13]">
                Restaurant Organization
              </label>
              <select
                value={effectiveOrgId}
                onChange={(e) => setRestaurantId(e.target.value)}
                disabled={submitting}
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              >
                {verifiedActiveOrgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1a2e13]">Food Name</label>
              <input
                type="text"
                value={foodName}
                onChange={(e) => setFoodName(e.target.value)}
                disabled={submitting}
                placeholder="Vegetable Biryani Trays"
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1a2e13]">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={submitting}
                placeholder="cooked_meals, produce, bakery"
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1a2e13]">
                Quantity (Meals)
              </label>
              <input
                type="number"
                min="1"
                max="100000"
                step="1"
                value={quantityMeals}
                onChange={(e) => setQuantityMeals(e.target.value)}
                disabled={submitting}
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1a2e13]">
                Storage Method
              </label>
              <select
                value={storageMethod}
                onChange={(e) => setStorageMethod(e.target.value)}
                disabled={submitting}
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              >
                <option value="hot_held">Hot Held</option>
                <option value="refrigerated">Refrigerated</option>
                <option value="ambient">Ambient</option>
                <option value="frozen">Frozen</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1a2e13]">Prepared At</label>
              <input
                type="datetime-local"
                value={preparedAt}
                onChange={(e) => setPreparedAt(e.target.value)}
                disabled={submitting}
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1a2e13]">
                Pickup Deadline
              </label>
              <input
                type="datetime-local"
                value={pickupDeadline}
                onChange={(e) => setPickupDeadline(e.target.value)}
                disabled={submitting}
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1a2e13]">
              Notes / Description (optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={submitting}
              placeholder="Packaging details, allergens, or pickup instructions..."
              className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1a2e13]">
              Food Batch Photo (optional · JPG/PNG/WEBP, max 5 MB)
            </label>
            <div className="mt-1 flex items-center gap-2 rounded-xl border border-dashed border-[#cfdcb9] bg-[#fafcf8] px-3 py-2">
              <ImagePlus className="h-4 w-4 shrink-0 text-[#37751f]" />
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setSelectedPhoto(e.target.files?.[0] || null)}
                disabled={submitting}
                className="w-full text-[11.5px] text-[#35462f] file:mr-2.5 file:rounded-lg file:border-0 file:bg-[#e5f6cb] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-[#224d13]"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-[#e3ecd7] bg-[#f4f8ee] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={safetyConfirmed}
              onChange={(e) => setSafetyConfirmed(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 h-4 w-4 accent-[#2b5a1e]"
            />
            <span className="text-[12px] text-[#1d3b14]">
              <strong>Donor food safety confirmation:</strong> Food has been stored safely
              and is suitable for immediate redistribution. (Required before NGOs can view or
              reserve.)
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-full border border-[#cfdcc1] bg-white px-5 py-2 text-[13px] font-semibold text-[#172b10] hover:bg-[#f7faf2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#ccf44a] px-6 py-2 text-[13px] font-semibold text-[#11220b] shadow-xs hover:bg-[#d8fa68] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{submitting ? 'Submitting...' : 'Publish Donation'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
