import React from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { FoodLoopLogo } from './FoodLoopLogo';

export function ContactFooter() {
  return (
    <footer id="contact" className="mx-auto max-w-[1180px] px-5 pt-14 pb-12 sm:px-8 lg:px-10">
      {/* Final CTA Card */}
      <div className="flex flex-col items-center justify-between gap-6 rounded-[24px] border border-[#dfe9d4] bg-[#eef5e3] px-7 py-10 text-center sm:px-12 lg:flex-row lg:text-left">
        <div className="max-w-xl">
          <h2 className="font-serif text-[30px] sm:text-[36px] font-medium leading-tight text-[#14270f]">
            Ready to turn surplus food into hope?
          </h2>
          <p className="mt-2 text-[15px] text-[#4b5b45]">
            Partner with FoodLoop as a restaurant, NGO kitchen, or volunteer courier in your neighborhood.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <a
            href="#top"
            className="inline-flex items-center gap-2 rounded-full bg-[#ccf44a] px-6 py-3 text-[14px] font-semibold text-[#11220b] shadow-sm transition-all hover:bg-[#d8fa68]"
          >
            <span>Get Started</span>
            <ArrowRight className="h-4 w-4" />
          </a>
          <a
            href="mailto:hello@foodloop.org"
            className="inline-flex items-center gap-2 rounded-full border border-[#cfdcc1] bg-white px-5 py-3 text-[14px] font-semibold text-[#172b10] transition-colors hover:bg-[#f7faf2]"
          >
            <Mail className="h-4 w-4 text-[#356f1e]" />
            <span>hello@foodloop.org</span>
          </a>
        </div>
      </div>

      {/* Bottom Legal & Navigation Strip */}
      <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-[#e5ecdd] pt-7 text-[13px] text-[#64725e] sm:flex-row">
        <div className="flex items-center gap-3">
          <FoodLoopLogo variant="dashboard" />
          <span className="hidden sm:inline text-[#c4d1b9]">|</span>
          <span className="hidden sm:inline">Turn Surplus Food Into Hope.</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-6">
          <a href="#how-it-works" className="hover:text-[#182e11] transition-colors">
            How It Works
          </a>
          <a href="#explore" className="hover:text-[#182e11] transition-colors">
            Explore
          </a>
          <a href="#impact" className="hover:text-[#182e11] transition-colors">
            Impact
          </a>
          <a href="mailto:hello@foodloop.org" className="hover:text-[#182e11] transition-colors">
            Contact
          </a>
        </div>
      </div>
    </footer>
  );
}
