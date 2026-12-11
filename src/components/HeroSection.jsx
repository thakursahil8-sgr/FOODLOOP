import React from 'react';
import { Navbar } from './Navbar';
import { DashboardPreview } from './DashboardPreview';
import { LeftProduceTote, RightProduceKraftBag } from './HeroProduceBags';

export function HeroSection() {
  return (
    <div id="top" className="relative">
      {/* Deep Forest-Green Hero Canvas matching reference screenshot */}
      <section className="relative overflow-hidden hero-forest-bg pb-[230px] sm:pb-[260px] lg:pb-[300px]">
        {/* Subtle organic grain texture overlay */}
        <div className="pointer-events-none absolute inset-0 hero-grain-overlay" />

        {/* Soft ambient top-center lime/olive spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[22%] h-[360px] w-[720px] -translate-x-1/2 rounded-full bg-[#5aa12a]/20 blur-[100px]"
        />

        <Navbar />

        {/* Centered Editorial Hero Copy */}
        <div className="relative z-20 mx-auto max-w-[820px] px-5 pt-10 pb-8 sm:pt-14 sm:pb-10 text-center">
          <h1 className="font-serif text-[46px] sm:text-[62px] lg:text-[74px] font-medium leading-[1.03] tracking-[-0.025em] text-white">
            Turn surplus food
            <span className="block text-[#a6f134]">into hope.</span>
          </h1>

          <p className="mx-auto mt-5 max-w-[560px] text-[15.5px] sm:text-[17px] leading-[1.55] font-normal text-white/85">
            Connecting restaurants, NGOs and volunteers to make sure good food reaches people who need it.
          </p>

          {/* Rounded Pill CTAs */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5 sm:gap-4">
            <a
              href="#contact"
              className="inline-flex items-center justify-center rounded-full bg-[#ccf44a] px-7 py-3.5 text-[14.5px] font-semibold text-[#11220b] shadow-[0_10px_25px_-8px_rgba(204,244,74,0.55)] transition-all hover:bg-[#d8fa68] hover:-translate-y-0.5 active:translate-y-0"
            >
              Get Started
            </a>
            <a
              href="#how-it-works"
              className="inline-flex items-center justify-center rounded-full bg-white px-7 py-3.5 text-[14.5px] font-semibold text-[#13220f] shadow-[0_10px_25px_-8px_rgba(0,0,0,0.3)] transition-all hover:bg-[#f4f8ee] hover:-translate-y-0.5 active:translate-y-0"
            >
              Explore How It Works
            </a>
          </div>
        </div>

        {/* Flanking Realistic Produce Grocery Bags */}
        <LeftProduceTote />
        <RightProduceKraftBag />
      </section>

      {/* Large White Dashboard Preview Overlapping Bottom of Hero */}
      <div className="-mt-[195px] sm:-mt-[225px] lg:-mt-[255px]">
        <DashboardPreview />
      </div>
    </div>
  );
}
