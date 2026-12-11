import React, { useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthModal } from './components/AuthModal';
import { HeroSection } from './components/HeroSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { ExploreSection } from './components/ExploreSection';
import { ImpactSection } from './components/ImpactSection';
import { ContactFooter } from './components/ContactFooter';
import { DashboardPreview } from './components/DashboardPreview';
import { FoodLoopLogo } from './components/FoodLoopLogo';
import { navigate, usePathname } from './lib/navigation';

function AppRoutes() {
  const pathname = usePathname();
  const { user, authLoading, passwordRecoveryActive } = useAuth();
  const isDashboardRoute = pathname === '/dashboard';

  useEffect(() => {
    if (pathname !== '/' && pathname !== '/dashboard') {
      navigate('/', { replace: true });
      return;
    }

    if (isDashboardRoute && !authLoading && !user) {
      navigate('/', { replace: true });
    }
  }, [authLoading, isDashboardRoute, pathname, user]);

  if (isDashboardRoute) {
    if (authLoading || (!user && !passwordRecoveryActive)) {
      return (
        <div className="min-h-screen w-full bg-[#f8faf5] flex flex-col items-center justify-center gap-3 px-4">
          <FoodLoopLogo variant="dashboard" />
          <p className="text-[13px] font-medium text-[#35512a]">
            {authLoading
              ? 'Loading your FoodLoop workspace...'
              : 'Redirecting to FoodLoop home...'}
          </p>
          <AuthModal />
        </div>
      );
    }

    return (
      <div className="min-h-screen w-full bg-[#fcfdfb] text-[#111f0d]">
        <DashboardPreview fullScreen />
        <AuthModal />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8faf5] text-[#111f0d]">
      <HeroSection />
      <HowItWorksSection />
      <ExploreSection />
      <ImpactSection />
      <ContactFooter />
      <AuthModal />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}

export default App;
