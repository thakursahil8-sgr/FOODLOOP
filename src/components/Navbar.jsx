import React, { useState } from 'react';
import { Menu, X, LogIn, LogOut, UserPlus } from 'lucide-react';
import { FoodLoopLogo } from './FoodLoopLogo';
import { useAuth } from '../context/AuthContext';
import { navigate } from '../lib/navigation';

const NAV_LINKS = [
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Explore', href: '#explore' },
  { label: 'Impact', href: '#impact' },
  { label: 'Contact', href: '#contact' },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, profile, openAuthModal, signOut } = useAuth();

  return (
    <header className="relative z-40 w-full">
      <div className="mx-auto flex max-w-[1260px] items-center justify-between px-5 py-5 sm:px-8 lg:px-10">
        {/* Left cluster: Logo + Navigation links (mirrors reference screenshot spacing) */}
        <div className="flex items-center gap-10 lg:gap-12">
          <FoodLoopLogo variant="hero" />
          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 lg:gap-8">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-[14px] font-medium text-[#d8f19c]/90 transition-colors hover:text-white"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>

        {/* Right cluster: Auth CTA + Get Started + mobile toggle */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {user ? (
            <>
              <span className="hidden sm:inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[12px] font-medium text-[#e7f8bc]">
                <span className="max-w-[160px] truncate">{user.email}</span>
                {profile?.role && (
                  <span className="rounded-full bg-[#ccf44a]/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#ccf44a]">
                    {profile.role}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="hidden sm:inline-flex items-center justify-center rounded-full border border-white/25 bg-white/10 px-4 py-2 text-[13px] font-semibold text-white transition-all hover:bg-white/20"
              >
                Dashboard
              </button>
              <button
                type="button"
                onClick={signOut}
                className="hidden sm:inline-flex items-center justify-center gap-1.5 rounded-full bg-[#ccf44a] px-4 py-2 text-[13px] font-semibold text-[#11220b] shadow-sm transition-all hover:bg-[#d8fa68] hover:shadow-md"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="hidden sm:inline-flex items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/5 px-5 py-2.5 text-[13.5px] font-semibold text-white transition-all hover:bg-white/15"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('signup')}
                className="hidden sm:inline-flex items-center justify-center gap-1.5 rounded-full bg-[#ccf44a] px-5 py-2.5 text-[13.5px] font-semibold text-[#11220b] shadow-sm transition-all hover:bg-[#d8fa68] hover:shadow-md active:scale-[0.99]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Create Account</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white md:hidden hover:bg-white/10"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="mx-5 mb-4 rounded-2xl border border-white/15 bg-[#132c0d]/95 p-5 backdrop-blur-md md:hidden">
          <nav className="flex flex-col gap-3.5">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="text-[15px] font-medium text-[#e1f5b2] hover:text-white"
              >
                {link.label}
              </a>
            ))}
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('/dashboard');
                  }}
                  className="mt-2 inline-flex items-center justify-center rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-[14px] font-semibold text-white"
                >
                  Open Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    signOut();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#ccf44a] px-5 py-2.5 text-[14px] font-semibold text-[#11220b]"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    openAuthModal('signin');
                  }}
                  className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-[14px] font-semibold text-white"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    openAuthModal('signup');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#ccf44a] px-5 py-2.5 text-[14px] font-semibold text-[#11220b]"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Create Account</span>
                </button>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
