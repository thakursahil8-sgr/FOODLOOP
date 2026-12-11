import React, { useState } from 'react';
import { AlertCircle, Building2, Truck, UserCheck } from 'lucide-react';
import {
  ApiError,
  createMyProfile,
  createOrganization,
  createVolunteerProfile,
} from '../lib/api';

export function ProfileSetupCard({ userEmail, onCompleted }) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (fullName.trim().length < 2) {
      setErrorMessage('Full name must be at least 2 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = { full_name: fullName.trim() };
      if (phone.trim()) {
        payload.phone = phone.trim();
      }
      await createMyProfile(payload);
      await onCompleted?.();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Unable to create profile. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-[#dfe9d4] bg-[#fafcf7] p-4 sm:p-5">
      <div className="flex items-start gap-2.5">
        <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#2b5a1e]" />
        <div>
          <h3 className="text-[14px] font-semibold text-[#162711]">
            Complete Your FoodLoop Profile
          </h3>
          <p className="mt-1 text-[12px] text-[#5a6754]">
            Signed in as <strong>{userEmail}</strong>, but no profile exists yet. Roles are
            provisioned server-side by FoodLoop administrators.
          </p>
        </div>
      </div>

      {errorMessage && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2.5 text-[12px] text-[#8f2420]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          disabled={submitting}
          placeholder="Full Name"
          className="rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
        />
        <input
          type="text"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          disabled={submitting}
          placeholder="Phone (optional)"
          className="rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
        />
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-[#ccf44a] px-4 py-2 text-[12.5px] font-semibold text-[#11220b] hover:bg-[#d8fa68] disabled:opacity-60"
        >
          {submitting ? 'Creating...' : 'Create Profile'}
        </button>
      </form>
    </div>
  );
}

export function OrganizationSetupCard({ role, onCompleted }) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [categories, setCategories] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (name.trim().length < 2) {
      setErrorMessage('Organization name must be at least 2 characters.');
      return;
    }
    if (address.trim().length < 3) {
      setErrorMessage('Address must be at least 3 characters.');
      return;
    }

    const latStr = latitude.trim();
    const lngStr = longitude.trim();
    if ((latStr && !lngStr) || (!latStr && lngStr)) {
      setErrorMessage('Provide both latitude and longitude, or leave both blank.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        address: address.trim(),
      };
      if (latStr && lngStr) {
        const parsedLat = Number(latStr);
        const parsedLng = Number(lngStr);
        if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
          setErrorMessage('Latitude must be a number between -90 and 90.');
          setSubmitting(false);
          return;
        }
        if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
          setErrorMessage('Longitude must be a number between -180 and 180.');
          setSubmitting(false);
          return;
        }
        payload.latitude = parsedLat;
        payload.longitude = parsedLng;
      }
      const parsedCategories = categories
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      if (parsedCategories.length > 0) {
        payload.accepted_food_categories = parsedCategories;
      }

      await createOrganization(payload);
      await onCompleted?.();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Unable to register organization.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-[#dfe9d4] bg-[#fafcf7] p-4 sm:p-5">
      <div className="flex items-start gap-2.5">
        <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-[#2b5a1e]" />
        <div>
          <h3 className="text-[14px] font-semibold text-[#162711]">
            Register Your {role === 'ngo' ? 'NGO' : 'Restaurant'} Organization
          </h3>
          <p className="mt-1 text-[12px] text-[#5a6754]">
            No organization is linked to your account yet. New organizations start pending
            admin verification.
          </p>
        </div>
      </div>

      {errorMessage && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#f5c2c0] bg-[#fef2f2] p-2.5 text-[12px] text-[#8f2420]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={submitting}
            placeholder={role === 'ngo' ? 'NGO Kitchen Name' : 'Restaurant Name'}
            className="rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
          />
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            disabled={submitting}
            placeholder="Street Address"
            className="rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            disabled={submitting}
            placeholder="Latitude (optional, e.g. 28.6139)"
            className="rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
          />
          <input
            type="text"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            disabled={submitting}
            placeholder="Longitude (optional, e.g. 77.2090)"
            className="rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
          />
        </div>
        {role === 'ngo' && (
          <input
            type="text"
            value={categories}
            onChange={(e) => setCategories(e.target.value)}
            disabled={submitting}
            placeholder="Accepted categories (comma-separated, e.g. cooked_meals, produce)"
            className="w-full rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
          />
        )}
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-[#ccf44a] px-5 py-2 text-[12.5px] font-semibold text-[#11220b] hover:bg-[#d8fa68] disabled:opacity-60"
        >
          {submitting ? 'Registering...' : 'Create Organization'}
        </button>
      </form>
    </div>
  );
}

const TRANSPORT_OPTIONS = [
  { value: 'walking', label: 'Walking' },
  { value: 'bicycle', label: 'Bicycle' },
  { value: 'scooter', label: 'Scooter / Motorcycle' },
  { value: 'car', label: 'Car' },
  { value: 'van', label: 'Van' },
  { value: 'refrigerated_van', label: 'Refrigerated Van' },
];

export function VolunteerSetupCard({ onCompleted }) {
  const [transportType, setTransportType] = useState('car');
  const [maxDeliveryMeals, setMaxDeliveryMeals] = useState('25');
  const [available, setAvailable] = useState(true);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    const parsedMeals = Number(maxDeliveryMeals);
    if (!Number.isInteger(parsedMeals) || parsedMeals < 1 || parsedMeals > 1000) {
      setErrorMessage('Max delivery meals must be an integer between 1 and 1000.');
      return;
    }

    const latStr = latitude.trim();
    const lngStr = longitude.trim();
    if ((latStr && !lngStr) || (!latStr && lngStr)) {
      setErrorMessage('Provide both latitude and longitude, or leave both blank.');
      return;
    }

    const payload = {
      transport_type: transportType,
      max_delivery_meals: parsedMeals,
      available,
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
    }

    setSubmitting(true);
    try {
      await createVolunteerProfile(payload);
      await onCompleted?.();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Unable to create your volunteer profile right now.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#173611] text-[#ccf44a]">
          <Truck className="h-4 w-4" />
        </div>
        <div>
          <h2 className="text-[15px] font-semibold text-[#182c12]">
            Complete Volunteer Onboarding
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[#4c5e46]">
            Set up your volunteer vehicle and meal capacity to manage assigned food deliveries.
          </p>
        </div>
      </div>

      {errorMessage && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#efc4bc] bg-[#fdeee9] px-3 py-2 text-[12px] text-[#9b2c1a]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#31452c]">
              Transport Type
            </label>
            <select
              value={transportType}
              onChange={(e) => setTransportType(e.target.value)}
              disabled={submitting}
              className="w-full rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
            >
              {TRANSPORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#31452c]">
              Max Meals per Delivery (1–1000)
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              value={maxDeliveryMeals}
              onChange={(e) => setMaxDeliveryMeals(e.target.value)}
              disabled={submitting}
              className="w-full rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            type="text"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            disabled={submitting}
            placeholder="Latitude (optional, e.g. 28.6139)"
            className="rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
          />
          <input
            type="text"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            disabled={submitting}
            placeholder="Longitude (optional, e.g. 77.2090)"
            className="rounded-xl border border-[#d6e2c8] bg-white px-3 py-2 text-[12.5px] text-[#14270f] outline-none focus:border-[#4c9028]"
          />
        </div>

        <label className="flex items-center gap-2 text-[12.5px] text-[#31452c]">
          <input
            type="checkbox"
            checked={available}
            onChange={(e) => setAvailable(e.target.checked)}
            disabled={submitting}
            className="h-4 w-4 rounded border-[#d6e2c8] text-[#173611]"
          />
          Available for delivery assignments
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-[#ccf44a] px-5 py-2 text-[12.5px] font-semibold text-[#11220b] hover:bg-[#d8fa68] disabled:opacity-60"
        >
          {submitting ? 'Saving Volunteer Profile...' : 'Save Volunteer Profile'}
        </button>

        <p className="text-[11px] text-[#5c6c56]">
          Requested a Restaurant Partner or NGO Kitchen role? Wait for administrator role
          approval before completing volunteer onboarding.
        </p>
      </form>
    </div>
  );
}
