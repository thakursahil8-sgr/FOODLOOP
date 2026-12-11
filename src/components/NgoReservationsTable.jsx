import React from 'react';
import { CheckCircle2 } from 'lucide-react';

const MATCH_STATUS_STYLES = {
  reserved: 'bg-[#e9f2fe] text-[#1f5394] border-[#cfe1fb]',
  confirmed: 'bg-[#e6f6cf] text-[#285915] border-[#d3eca9]',
  cancelled: 'bg-[#fef2f2] text-[#8f2420] border-[#f5c2c0]',
  rejected: 'bg-[#f4f5f3] text-[#64705e] border-[#e0e4dc]',
  expired: 'bg-[#f4f5f3] text-[#64705e] border-[#e0e4dc]',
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

export function NgoReservationsTable({
  matches = [],
  loading = false,
  error = null,
  cancellingId = null,
  confirmingId = null,
  actionError = null,
  cancelError = null,
  onConfirmReceipt,
  onCancelMatch,
  onRetry,
}) {
  const displayError = actionError || cancelError;

  return (
    <div className="mt-5 space-y-3">
      {displayError && (
        <div className="rounded-xl border border-[#f5c2c0] bg-[#fef2f2] px-3.5 py-2.5 text-[12px] text-[#8f2420]">
          {displayError}
        </div>
      )}

      <div>
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-[14px] font-semibold text-[#162711]">
            Your NGO Reservations
          </h3>
          <span className="text-[11.5px] font-medium text-[#5d6b58]">
            {loading ? 'Loading...' : `${matches.length} reservation(s)`}
          </span>
        </div>

        <div className="mt-2.5 overflow-hidden rounded-xl border border-[#ebefe6] bg-white">
          {loading ? (
            <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
              Loading your reservations from FoodLoop API...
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
          ) : matches.length === 0 ? (
            <div className="p-6 text-center text-[12.5px] text-[#5c6c56]">
              No reservations found yet. Switch to &ldquo;Available Donations&rdquo; to
              inspect and reserve surplus food batches.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#eff3ea] bg-[#fafcf8] text-[10px] font-semibold tracking-[0.06em] text-[#7c8777] uppercase">
                    <th className="py-2.5 pl-4 pr-3">Food Item</th>
                    <th className="px-3 py-2.5">Restaurant Donor</th>
                    <th className="px-3 py-2.5">Meals</th>
                    <th className="px-3 py-2.5">Pickup Deadline</th>
                    <th className="px-3 py-2.5">Match Status</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f4ec] text-[12px]">
                  {matches.map((match) => {
                    const isReserved = match.status === 'reserved';
                    const isConfirmed = match.status === 'confirmed';
                    const canConfirmReceipt = isReserved && onConfirmReceipt;
                    const canCancel = isReserved || isConfirmed;
                    const isCancelling = cancellingId === match.id;
                    const isConfirming = confirmingId === match.id;
                    const rowBusy = Boolean(cancellingId) || Boolean(confirmingId);
                    return (
                      <tr key={match.id} className="hover:bg-[#fafcf7] transition-colors">
                        <td className="py-2.5 pl-4 pr-3">
                          <p className="font-semibold text-[#182912]">
                            {match.donation?.food_name || 'Food Batch'}
                          </p>
                          <p className="text-[10.5px] text-[#7c8777]">
                            {match.donation?.category || 'Surplus Food'}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-[#3b4737]">
                          <p className="font-medium truncate max-w-[160px]">
                            {match.restaurant?.name || 'Restaurant'}
                          </p>
                          <p className="text-[10.5px] text-[#7c8777] truncate max-w-[160px]">
                            {match.restaurant?.address || '—'}
                          </p>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center rounded-md bg-[#f3f6ee] px-2 py-0.5 text-[11px] font-medium text-[#31442a]">
                            {match.donation?.quantity_meals ?? '—'} meals
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-[#515e4c]">
                          {formatTimestamp(match.donation?.pickup_deadline)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                              MATCH_STATUS_STYLES[match.status] ??
                              'bg-slate-100 text-slate-700'
                            }`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
                            {formatStatusLabel(match.status)}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {isConfirmed && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#eef6df] px-2 py-0.5 text-[10.5px] font-semibold text-[#295915]">
                                <CheckCircle2 className="h-3 w-3" />
                                {match.ngo_receipt_confirmed_at
                                  ? 'Receipt Confirmed'
                                  : 'Confirmed'}
                              </span>
                            )}
                            {canConfirmReceipt && (
                              <button
                                type="button"
                                onClick={() => onConfirmReceipt(match.id)}
                                disabled={rowBusy}
                                className="rounded-lg bg-[#90dc38] px-2.5 py-1 text-[11px] font-semibold text-[#11220b] hover:bg-[#a0e848] disabled:cursor-not-allowed disabled:opacity-55"
                              >
                                {isConfirming ? 'Confirming...' : 'Confirm Receipt'}
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => onCancelMatch?.(match.id)}
                                disabled={rowBusy}
                                className="rounded-lg border border-[#f0c7c5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#8f2420] hover:bg-[#fef2f2] disabled:cursor-not-allowed disabled:opacity-55"
                              >
                                {isCancelling ? 'Cancelling...' : 'Cancel'}
                              </button>
                            )}
                            {!isConfirmed && !canConfirmReceipt && !canCancel && (
                              <span className="text-[11px] text-[#7c8777]">—</span>
                            )}
                          </div>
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
    </div>
  );
}
