import React from 'react';
import { UtensilsCrossed, Sparkles, Truck } from 'lucide-react';

const STEPS = [
  {
    step: '01',
    icon: UtensilsCrossed,
    title: 'Restaurants log surplus food',
    description:
      'Partner kitchens enter unsold prepared trays, fresh produce, or baked goods in under 30 seconds before closing.',
  },
  {
    step: '02',
    icon: Sparkles,
    title: 'AI matches the closest NGO',
    description:
      'FoodLoop evaluates meal volume, dietary fit, cold-storage capacity, and urgency to pair each batch with the best nearby NGO.',
  },
  {
    step: '03',
    icon: Truck,
    title: 'Volunteers deliver fresh meals',
    description:
      'Verified neighborhood volunteers receive optimal pickup windows and live route guidance so food arrives safe and warm.',
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="mx-auto max-w-[1180px] px-5 pt-24 pb-16 sm:px-8 lg:px-10"
    >
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center rounded-full border border-[#d6e6c4] bg-[#eef6e3] px-3.5 py-1 text-[12px] font-semibold tracking-wide text-[#275518] uppercase">
          How It Works
        </span>
        <h2 className="mt-4 font-serif text-[34px] sm:text-[44px] font-medium leading-[1.12] tracking-tight text-[#14270f]">
          From surplus kitchen trays to community tables in minutes.
        </h2>
        <p className="mt-3.5 text-[15.5px] leading-relaxed text-[#52604d]">
          A streamlined three-part loop built specifically for restaurants, food-rescue NGOs, and local volunteer drivers.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
        {STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.step}
              className="group relative rounded-2xl border border-[#e3ebd9] bg-white p-7 shadow-[0_8px_30px_-14px_rgba(20,39,15,0.12)] transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#edf6df] text-[#285917]">
                  <Icon className="h-5 w-5" strokeWidth={2} />
                </div>
                <span className="font-serif text-[22px] font-medium text-[#b3c5a6]">
                  {item.step}
                </span>
              </div>
              <h3 className="mt-5 text-[18px] font-semibold text-[#15280f]">
                {item.title}
              </h3>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#5a6754]">
                {item.description}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
