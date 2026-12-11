import React, { useEffect, useState } from 'react';
import { X, AlertCircle, Info } from 'lucide-react';
import { ApiError, createOrganization, updateOrganization } from '../lib/api';

function parseCategoriesInput(raw) {
  const seen = new Set();
  const list = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(trimmed);
    }
  }
  return list;
}

export function OrganizationModal({
  open,
  mode = 'edit',
  role,
  organization = null,
  onClose,
  onSaved,
}) {
  const isEdit = mode === 'edit' && Boolean(organization);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [categories, setCategories] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);

    if (isEdit && organization) {
      setName(organization.name || '');
      setAddress(organization.address || '');
      setLatitude(
        organization.latitude !== null && organization.latitude !== undefined
          ? String(organization.latitude)
          : ''
      );
      setLongitude(
        organization.longitude !== null && organization.longitude !== undefined
          ? String(organization.longitude)
          : ''
      );
      setCategories(
        Array.isArray(organization.accepted_food_categories)
          ? organization.accepted_food_categories.join(', ')
          : ''
      );
    } else {
      setName('');
      setAddress('');
      setLatitude('');
      setLongitude('');
      setCategories('');
    }
  }, [isEdit, open, organization]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedAddress = address.trim();

    if (trimmedName.length < 2 || trimmedName.length > 200) {
      setErrorMessage('Organization name must be between 2 and 200 characters.');
      return;
    }
    if (trimmedAddress.length < 3 || trimmedAddress.length > 500) {
      setErrorMessage('Address must be between 3 and 500 characters.');
      return;
    }

    const latStr = latitude.trim();
    const lngStr = longitude.trim();
    if ((latStr && !lngStr) || (!latStr && lngStr)) {
      setErrorMessage(
        'Provide both latitude and longitude together, or leave both blank.'
      );
      return;
    }

    const payload = {
      name: trimmedName,
      address: trimmedAddress,
    };

    if (latStr && lngStr) {
      const parsedLat = Number(latStr);
      const parsedLng = Number(lngStr);
      if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
        setErrorMessage('Latitude must be a number between -90 and 90.');
        return;
      }
      if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
        setErrorMessage('Longitude must be a number between -180 and 180.');
        return;
      }
      payload.latitude = parsedLat;
      payload.longitude = parsedLng;
    } else if (isEdit) {
      payload.latitude = null;
      payload.longitude = null;
    }

    const parsedCats = parseCategoriesInput(categories);
    if (parsedCats.length > 20) {
      setErrorMessage('Accepted food categories cannot exceed 20 items.');
      return;
    }
    for (const item of parsedCats) {
      if (item.length < 2 || item.length > 50) {
        setErrorMessage('Each food category must be between 2 and 50 characters.');
        return;
      }
    }

    if (role === 'ngo' || isEdit || parsedCats.length > 0) {
      payload.accepted_food_categories = parsedCats;
    }

    setSubmitting(true);
    try {
      const res = isEdit
        ? await updateOrganization(organization.id, payload)
        : await createOrganization(payload);
      await onSaved?.(res?.organization || null, isEdit ? 'edit' : 'create');
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Unable to save organization details right now.'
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
      aria-labelledby="org-modal-title"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-[#dfe9d4] bg-white p-6 shadow-[0_24px_60px_-15px_rgba(9,24,6,0.45)]">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="Close organization dialog"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-[#5b6855] hover:bg-[#edf5e3] hover:text-[#15280f]"
        >
          <X className="h-4 w-4" />
        </button>

        <h3
          id="org-modal-title"
          className="font-serif text-[24px] font-medium text-[#14270f]"
        >
          {isEdit
            ? `Manage ${role === 'ngo' ? 'NGO' : 'Restaurant'} Profile`
            : `Add ${role === 'ngo' ? 'NGO' : 'Restaurant'} Organization`}
        </h3>
        <p className="mt-1 text-[12.5px] text-[#5c6c56]">
          {isEdit
            ? 'Update organization contact location and accepted food categories.'
            : 'New organizations start pending administrator verification before logging or reserving food.'}
        </p>

        {errorMessage && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#f5c2c0] bg-[#fef2f2] p-3 text-[12.5px] text-[#8f2420]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-[12.5px]">
          <div>
            <label className="block font-semibold text-[#1a2e13]">
              Organization Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={submitting}
              placeholder={role === 'ngo' ? 'Hope Kitchen NGO' : 'Olive & Vine Bistro'}
              className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1a2e13]">
              Street Address
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              disabled={submitting}
              placeholder="123 Market Street"
              className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1a2e13]">
                Latitude (optional)
              </label>
              <input
                type="text"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                disabled={submitting}
                placeholder="28.6139"
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1a2e13]">
                Longitude (optional)
              </label>
              <input
                type="text"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                disabled={submitting}
                placeholder="77.2090"
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1a2e13]">
              {role === 'ngo'
                ? 'Accepted Food Categories (comma-separated)'
                : 'Food Categories (optional, comma-separated)'}
            </label>
            <input
              type="text"
              value={categories}
              onChange={(e) => setCategories(e.target.value)}
              disabled={submitting}
              placeholder="cooked_meals, produce, bakery"
              className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
            />
          </div>

          {isEdit && role === 'ngo' && (
            <div className="flex items-start gap-2 rounded-xl border border-[#e6dec0] bg-[#fffaf0] p-3 text-[11.5px] text-[#73510a]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  Configured Meal Capacity: {organization?.capacity_meals ?? 0} meals
                </p>
                <p className="mt-0.5">
                  Under FoodLoop database security rules, operational meal capacity and
                  verification status are set by FoodLoop administrators.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-full border border-[#cfdcc1] bg-white px-4 py-2 font-semibold text-[#172b10] hover:bg-[#f7faf2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-[#ccf44a] px-5 py-2 font-semibold text-[#11220b] hover:bg-[#d8fa68] disabled:opacity-60"
            >
              {submitting
                ? 'Saving...'
                : isEdit
                  ? 'Save Changes'
                  : 'Create Organization'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
