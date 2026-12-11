import React from 'react';

const IMPACT_STATS = [
  { value: '14,820+', label: 'Fresh meals rescued & delivered' },
  { value: '42', label: 'Verified partner NGOs served' },
  { value: '128', label: 'Active neighborhood volunteers' },
  { value: '18 min', label: 'Average pickup-to-NGO transit' },
];

export function ImpactSection() {
  return (
    <section id="impact" className="mx-auto max-w-[1180px] px-5 py-10 sm:px-8 lg:px-10">
      <div className="relative overflow-hidden rounded-[28px] hero-forest-bg px-7 py-12 sm:px-12 sm:py-16 text-white shadow-[0_24px_60px_-20px_rgba(16,40,11,0.45)]">
        <div className="pointer-events-none absolute inset-0 hero-grain-overlay opacity-70" />
        <div className="relative z-10 flex flex-col gap-10 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-lg">
            <span className="inline-flex items-center rounded-full border border-[#ccf44a]/35 bg-[#ccf44a]/10 px-3.5 py-1 text-[12px] font-semibold tracking-wide text-[#ccf44a] uppercase">
              Measurable Impact
            </span>
            <h2 className="mt-4 font-serif text-[34px] sm:text-[42px] font-medium leading-[1.12] tracking-tight">
              Good food belongs on plates,{' '}
              <span className="text-[#a6f134]">never in landfills.</span>
            </h2>
            <p className="mt-3.5 text-[15px] leading-relaxed text-white/80">
              Restaurants cut daily food waste, NGOs receive dependable nutritious meals, and volunteers create immediate local impact.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:w-[490px]">
            {IMPACT_STATS.map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-white/15 bg-white/[0.07] p-5 backdrop-blur-xs"
              >
                <p className="font-serif text-[30px] sm:text-[34px] font-medium leading-none text-[#ccf44a]">
                  {stat.value}
                </p>
                <p className="mt-2.5 text-[13px] leading-snug text-white/85">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
