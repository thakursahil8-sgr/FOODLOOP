import React from 'react';
import {
  LayoutDashboard,
  MapPin,
  Users,
  History,
  PackageOpen,
  Sparkles,
  Route,
  LogOut,
  X,
} from 'lucide-react';
import { FoodLoopLogo } from './FoodLoopLogo';
import { navigate } from '../lib/navigation';

const OVERVIEW_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'map', label: 'NGO Map', icon: MapPin },
  { id: 'volunteers', label: 'Volunteers', icon: Users },
  { id: 'history', label: 'Donation History', icon: History },
  { id: 'surplus', label: 'Surplus Items', icon: PackageOpen },
];

const AI_ITEMS = [
  { id: 'matches', label: 'Smart Matches', icon: Sparkles },
  { id: 'routes', label: 'Live Routes', icon: Route },
];

function SidebarNavGroup({
  title,
  items,
  activeNav = 'dashboard',
  interactive = false,
  onSelectNav,
  onCloseMobile,
}) {
  return (
    <div className="mt-6">
      <p className="px-3 text-[10px] font-semibold tracking-[0.08em] text-[#7c8777] uppercase">
        {title}
      </p>
      <ul className="mt-2 space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          const inner = (
            <>
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-[#28571a]' : 'text-[#7e8a78]'
                }`}
                strokeWidth={1.85}
              />
              <span>{item.label}</span>
            </>
          );

          return (
            <li key={item.id}>
              {interactive && onSelectNav ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelectNav(item.id);
                    onCloseMobile?.();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12.5px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[#eff4e8] text-[#152810] font-semibold'
                      : 'text-[#5b6656] hover:bg-[#f4f8ee] hover:text-[#152810]'
                  }`}
                >
                  {inner}
                </button>
              ) : (
                <div
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12.5px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[#eff4e8] text-[#152810] font-semibold'
                      : 'text-[#5b6656]'
                  }`}
                >
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SidebarInnerContent({
  isAuthenticated,
  role,
  fullScreen,
  activeNav,
  onSelectNav,
  fullName,
  userEmail,
  onSignOut,
  onCloseMobile,
}) {
  const statusLabel = isAuthenticated ? 'Live API Connected' : 'Demo Preview';
  const statusDescription = isAuthenticated
    ? role === 'admin'
      ? 'Managing role provisioning and separate organization verification.'
      : role === 'ngo'
        ? 'Viewing verified available donations and reservation status.'
        : role === 'restaurant'
          ? 'Connected to live donations and deterministic NGO matching.'
          : role === 'volunteer'
            ? 'Managing assigned food rescue deliveries and availability.'
            : 'Connected to your authenticated FoodLoop account.'
    : 'Sign in to view live restaurant donations and NGO rescue matching.';

  return (
    <>
      <div className="flex items-center justify-between px-2">
        {fullScreen ? (
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              navigate('/');
            }}
            className="text-left"
            title="View FoodLoop Landing Page"
          >
            <FoodLoopLogo variant="dashboard" />
          </button>
        ) : (
          <FoodLoopLogo variant="dashboard" />
        )}
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation drawer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5b6656] hover:bg-[#eff4e8] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <SidebarNavGroup
        title="Overview"
        items={OVERVIEW_ITEMS}
        activeNav={activeNav}
        interactive={fullScreen}
        onSelectNav={onSelectNav}
        onCloseMobile={onCloseMobile}
      />
      <SidebarNavGroup
        title="AI Matching"
        items={AI_ITEMS}
        activeNav={activeNav}
        interactive={fullScreen}
        onSelectNav={onSelectNav}
        onCloseMobile={onCloseMobile}
      />

      <div className="mt-auto pt-6 space-y-3">
        <div className="rounded-xl border border-[#e3ecd7] bg-[#f4f8ee] p-3">
          <div className="flex items-center gap-2">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                isAuthenticated ? 'bg-[#4fb82d]' : 'bg-[#8a9a83]'
              }`}
            />
            <span className="text-[11px] font-semibold text-[#1d3b14]">
              {statusLabel}
            </span>
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-[#5e6b58]">
            {statusDescription}
          </p>
        </div>

        {fullScreen && isAuthenticated && (
          <div className="rounded-xl border border-[#e3ecd7] bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-semibold text-[#152810] truncate">
                {fullName || 'FoodLoop Account'}
              </p>
              {role && (
                <span className="shrink-0 rounded-full bg-[#e6f6cf] px-2 py-0.5 text-[9.5px] font-semibold uppercase text-[#285915]">
                  {role}
                </span>
              )}
            </div>
            {userEmail && (
              <p className="mt-0.5 text-[10.5px] text-[#64705e] truncate">
                {userEmail}
              </p>
            )}
            {onSignOut && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile?.();
                  onSignOut();
                }}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#d6e4c7] bg-[#fafcf8] px-3 py-1.5 text-[11.5px] font-semibold text-[#1b3214] transition-colors hover:bg-[#edf5e3]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function DashboardSidebar({
  isAuthenticated = false,
  role = null,
  fullScreen = false,
  activeNav = 'dashboard',
  onSelectNav,
  fullName = '',
  userEmail = '',
  onSignOut,
  mobileOpen = false,
  onCloseMobile,
}) {
  if (!fullScreen) {
    return (
      <aside className="hidden lg:flex w-[205px] shrink-0 flex-col border-r border-[#edf1e7] bg-[#fcfdfb] px-3.5 py-5">
        <SidebarInnerContent
          isAuthenticated={isAuthenticated}
          role={role}
          fullScreen={false}
        />
      </aside>
    );
  }

  return (
    <>
      {/* Desktop full-height sticky sidebar */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen w-[236px] shrink-0 flex-col border-r border-[#edf1e7] bg-[#fcfdfb] px-4 py-5 overflow-y-auto">
        <SidebarInnerContent
          isAuthenticated={isAuthenticated}
          role={role}
          fullScreen
          activeNav={activeNav}
          onSelectNav={onSelectNav}
          fullName={fullName}
          userEmail={userEmail}
          onSignOut={onSignOut}
        />
      </aside>

      {/* Mobile / Tablet collapsible drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard navigation"
        >
          <div
            className="fixed inset-0 bg-[#0f240b]/55 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-[264px] max-w-[82vw] flex-col border-r border-[#edf1e7] bg-[#fcfdfb] px-4 py-5 overflow-y-auto shadow-2xl">
            <SidebarInnerContent
              isAuthenticated={isAuthenticated}
              role={role}
              fullScreen
              activeNav={activeNav}
              onSelectNav={onSelectNav}
              fullName={fullName}
              userEmail={userEmail}
              onSignOut={onSignOut}
              onCloseMobile={onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
