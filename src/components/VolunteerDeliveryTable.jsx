import React from 'react';

const DELIVERY_STATUS_STYLES = {
  assigned: 'bg-[#e9f2fe] text-[#1f5394] border-[#cfe1fb]',
  en_route_pickup: 'bg-[#fef4d6] text-[#855a07] border-[#f6e4aa]',
  picked_up: 'bg-[#e2f5ec] text-[#176442] border-[#c6ead9]',
  in_transit: 'bg-[#fef4d6] text-[#855a07] border-[#f6e4aa]',
  delivered: 'bg-[#e6f6cf] text-[#285915] border-[#d3eca9]',
  cancelled: 'bg-[#fef2f2] text-[#8f2420] border-[#f5c2c0]',
};

function formatStatusLabel(status) {
  if (!status) return 'Unknown';
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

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

export function VolunteerDeliveryTable({
  deliveries = [],
  loading = false,
  error = null,
  selectedDeliveryId = null,
  onSelectDelivery,
  onRetry,
}) {
  return (
    <div className="mt-5">
      <div className="flex items-center justify-between px-0.5">
        <h3 className="text-[14px] font-semibold text-[#162711]">
          Assigned &amp; Past Deliveries
        </h3>
        <span className="text-[11.5px] font-medium text-[#5d6b58]">
          {loading ? 'Loading...' : `${deliveries.length} delivery(s)`}
        </span>
      </div>

      <div className="mt-2.5 overflow-hidden rounded-xl border border-[#ebefe6] bg-white">
        {loading ? (
          <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
            Loading your assigned deliveries from FoodLoop API...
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
        ) : deliveries.length === 0 ? (
          <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
            No deliveries found for the selected filter. Only deliveries assigned to your
            volunteer profile are visible under current database policies.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#eff3ea] bg-[#fafcf8] text-[10px] font-semibold tracking-[0.06em] text-[#7c8777] uppercase">
                  <th className="py-2.5 pl-4 pr-3">Food Batch</th>
                  <th className="px-3 py-2.5">Route (Pickup → Dropoff)</th>
                  <th className="px-3 py-2.5">Meals</th>
                  <th className="px-3 py-2.5">Updated</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f4ec] text-[12px]">
                {deliveries.map((row) => {
                  const isSelected = row.id === selectedDeliveryId;
                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#f3f8ea]' : 'hover:bg-[#fafcf7]'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-3">
                        <p className="font-semibold text-[#182912]">
                          {row.donation?.food_name || 'Food Batch'}
                        </p>
                        <p className="text-[10.5px] text-[#7c8777]">
                          {row.donation?.category || 'Surplus Food'}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-[#3b4737]">
                        <p className="font-medium truncate max-w-[180px]">
                          {row.pickupRestaurant?.name || 'Restaurant Pickup'} →{' '}
                          {row.dropoffNgo?.name || 'NGO Dropoff'}
                        </p>
                        <p className="text-[10.5px] text-[#7c8777] truncate max-w-[180px]">
                          {row.dropoffNgo?.address || row.pickupRestaurant?.address || '—'}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center rounded-md bg-[#f3f6ee] px-2 py-0.5 text-[11px] font-medium text-[#31442a]">
                          {row.donation?.quantity_meals ?? '—'} meals
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-[#515e4c]">
                        {formatTimestamp(row.updated_at || row.created_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                            DELIVERY_STATUS_STYLES[row.status] ??
                            'bg-slate-100 text-slate-700'
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
                          {formatStatusLabel(row.status)}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectDelivery?.(row)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            isSelected
                              ? 'border-[#2b5a1e] bg-[#2b5a1e] text-white'
                              : 'border-[#d6e4c7] bg-white text-[#1b3214] hover:bg-[#edf5e3]'
                          }`}
                        >
                          Manage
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
