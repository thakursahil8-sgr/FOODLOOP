import React from 'react';
import { CheckCircle2, MapPinned, ShieldCheck, Zap } from 'lucide-react';

const PLATFORM_PILLARS = [
  {
    icon: Zap,
    title: 'AI Perishability Prioritization',
    description:
      'Hot prepared meals and delicate greens are automatically routed first to NGOs within a 15-minute volunteer radius.',
    points: ['Real-time shelf-life scoring', 'Dietary & allergen tagging'],
  },
  {
    icon: MapPinned,
    title: 'Coordinated Volunteer Dispatch',
    description:
      'Match pickups with volunteers already nearby by bike, car, or refrigerated van—eliminating missed handoffs.',
    points: ['Live pickup-to-dropoff status', 'Zero-friction handoff verification'],
  },
  {
    icon: ShieldCheck,
    title: 'Food-Safe NGO Network',
    description:
      'Every receiving NGO lists daily meal demand, storage capability, and receiving hours so surplus never goes to waste.',
    points: ['Verified community kitchens', 'Capacity-aware NGO matching'],
  },
];

export function ExploreSection() {
  return (
    <section
      id="explore"
      className="mx-auto max-w-[1180px] px-5 py-16 sm:px-8 lg:px-10"
    >
      <div className="rounded-[28px] border border-[#dfe9d4] bg-white p-7 sm:p-11 lg:p-14 shadow-[0_14px_45px_-18px_rgba(18,39,13,0.12)]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center rounded-full bg-[#eef7df] px-3.5 py-1 text-[12px] font-semibold tracking-wide text-[#2a5b19] uppercase">
              Explore FoodLoop
            </span>
            <h2 className="mt-4 font-serif text-[32px] sm:text-[42px] font-medium leading-[1.12] tracking-tight text-[#14270f]">
              Built for speed, freshness, and zero wasted meals.
            </h2>
          </div>
          <p className="max-w-md text-[14.5px] leading-relaxed text-[#586652]">
            Every feature in FoodLoop focuses on one mission: moving high-quality surplus food from restaurant kitchens to community tables safely.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {PLATFORM_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-2xl border border-[#e7efe0] bg-[#fafcf7] p-6"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#ccf44a] text-[#13260c]">
                  <Icon className="h-5 w-5" strokeWidth={2} />
                </div>
                <h3 className="mt-4 text-[17px] font-semibold text-[#15280f]">
                  {pillar.title}
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[#5c6956]">
                  {pillar.description}
                </p>
                <ul className="mt-4 space-y-2 border-t border-[#e8efe1] pt-4">
                  {pillar.points.map((pt) => (
                    <li
                      key={pt}
                      className="flex items-center gap-2 text-[13px] font-medium text-[#2c4423]"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ea927]" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
