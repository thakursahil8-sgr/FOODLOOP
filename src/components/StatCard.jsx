import React from 'react';

export function StatCard({ value, label, trend }) {
  return (
    <div className="rounded-xl border border-[#e1ebd5] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(17,34,11,0.03)]">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[22px] sm:text-[25px] font-bold tracking-tight text-[#14250f]">
          {value}
        </p>
        {trend && (
          <span className="hidden sm:inline-block rounded-full bg-[#eef7de] px-2 py-0.5 text-[10px] font-semibold text-[#31631c]">
            {trend}
          </span>
        )}
      </div>
      <p className="mt-1 text-[11.5px] font-medium text-[#64705e]">{label}</p>
    </div>
  );
}
