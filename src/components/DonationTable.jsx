import React from 'react';
import { RECENT_DONATIONS } from '../data/mockDashboardData';

const STATUS_STYLES = {
  Delivered: 'bg-[#e6f6cf] text-[#285915] border-[#d3eca9]',
  delivered: 'bg-[#e6f6cf] text-[#285915] border-[#d3eca9]',
  'In Transit': 'bg-[#fef4d6] text-[#855a07] border-[#f6e4aa]',
  in_transit: 'bg-[#fef4d6] text-[#855a07] border-[#f6e4aa]',
  'Picked Up': 'bg-[#e2f5ec] text-[#176442] border-[#c6ead9]',
  picked_up: 'bg-[#e2f5ec] text-[#176442] border-[#c6ead9]',
  Matched: 'bg-[#e9f2fe] text-[#1f5394] border-[#cfe1fb]',
  reserved: 'bg-[#e9f2fe] text-[#1f5394] border-[#cfe1fb]',
  available: 'bg-[#e6f6cf] text-[#285915] border-[#d3eca9]',
  expired: 'bg-[#f4f5f3] text-[#64705e] border-[#e0e4dc]',
  cancelled: 'bg-[#fef2f2] text-[#8f2420] border-[#f5c2c0]',
};

function formatTimestamp(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatStatusLabel(status) {
  if (!status) return 'Unknown';
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function DonationTable({
  liveMode = false,
  role = null,
  donations = [],
  loading = false,
  error = null,
  selectedDonationId = null,
  onSelectDonation,
  onRetry,
}) {
  if (!liveMode) {
    return (
      <div className="mt-5">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-[14px] font-semibold text-[#162711]">
            Recent Food Donations
          </h3>
          <span className="text-[11.5px] font-medium text-[#5d6b58]">
            Preview Data
          </span>
        </div>

        <div className="mt-2.5 overflow-hidden rounded-xl border border-[#ebefe6] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#eff3ea] bg-[#fafcf8] text-[10px] font-semibold tracking-[0.06em] text-[#7c8777] uppercase">
                  <th className="py-2.5 pl-4 pr-3">Food Item</th>
                  <th className="px-3 py-2.5">Matched NGO</th>
                  <th className="px-3 py-2.5">Quantity</th>
                  <th className="px-3 py-2.5">Volunteer</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Donation Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f4ec] text-[12px]">
                {RECENT_DONATIONS.map((row) => (
                  <tr key={row.id} className="hover:bg-[#fafcf7] transition-colors">
                    <td className="py-2.5 pl-4 pr-3">
                      <p className="font-semibold text-[#182912]">{row.foodItem}</p>
                      <p className="text-[10.5px] text-[#7c8777]">{row.loggedAt}</p>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[#3b4737]">
                      {row.ngo}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center rounded-md bg-[#f3f6ee] px-2 py-0.5 text-[11px] font-medium text-[#31442a]">
                        {row.quantity}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[#515e4c]">{row.volunteer}</td>
                    <td className="py-2.5 pl-3 pr-4 text-right">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                          STATUS_STYLES[row.status] ?? 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const title =
    role === 'ngo' ? 'Available Food Donations' : 'Your Logged Food Donations';

  return (
    <div className="mt-5">
      <div className="flex items-center justify-between px-0.5">
        <h3 className="text-[14px] font-semibold text-[#162711]">{title}</h3>
        <span className="text-[11.5px] font-medium text-[#5d6b58]">
          {loading ? 'Loading...' : `${donations.length} record(s)`}
        </span>
      </div>

      <div className="mt-2.5 overflow-hidden rounded-xl border border-[#ebefe6] bg-white">
        {loading ? (
          <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
            Loading donations from FoodLoop API...
          </div>
        ) : error ? (
          <div className="p-5 text-center">
            <p className="text-[12.5px] font-medium text-[#8f2420]">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-2.5 rounded-full border border-[#cfdcc1] bg-white px-4 py-1.5 text-[11.5px] font-semibold text-[#172b10] hover:bg-[#f7faf2]"
              >
                Retry
              </button>
            )}
          </div>
        ) : donations.length === 0 ? (
          <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
            {role === 'ngo'
              ? 'No verified, available donations match your current filters.'
              : 'No donations logged yet. Use "Log Surplus Food" to create your first batch.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#eff3ea] bg-[#fafcf8] text-[10px] font-semibold tracking-[0.06em] text-[#7c8777] uppercase">
                  <th className="py-2.5 pl-4 pr-3">Food Item</th>
                  <th className="px-3 py-2.5">Category &amp; Storage</th>
                  <th className="px-3 py-2.5">Quantity</th>
                  <th className="px-3 py-2.5">Pickup Deadline</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f4ec] text-[12px]">
                {donations.map((row) => {
                  const isSelected = row.id === selectedDonationId;
                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#f3f8ea]' : 'hover:bg-[#fafcf7]'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-3">
                        <p className="font-semibold text-[#182912]">{row.food_name}</p>
                        <p className="text-[10.5px] text-[#7c8777]">
                          {row.donor_safety_confirmed ? 'Safety confirmed' : 'Safety unconfirmed'}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-[#3b4737]">
                        <p className="font-medium">{row.category}</p>
                        <p className="text-[10.5px] text-[#7c8777]">
                          {formatStatusLabel(row.storage_method)}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center rounded-md bg-[#f3f6ee] px-2 py-0.5 text-[11px] font-medium text-[#31442a]">
                          {row.quantity_meals} meals
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-[#515e4c]">
                        {formatTimestamp(row.pickup_deadline)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                            STATUS_STYLES[row.status] ?? 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
                          {formatStatusLabel(row.status)}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectDonation?.(row)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            isSelected
                              ? 'border-[#2b5a1e] bg-[#2b5a1e] text-white'
                              : 'border-[#d6e4c7] bg-white text-[#1b3214] hover:bg-[#edf5e3]'
                          }`}
                        >
                          {role === 'restaurant'
                            ? row.status === 'available'
                              ? 'Find NGOs'
                              : 'Details'
                            : 'Inspect'}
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
  );
}
