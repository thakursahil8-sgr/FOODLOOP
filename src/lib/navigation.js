import { useEffect, useState } from 'react';

const NAVIGATE_EVENT = 'foodloop:navigate';

export function normalizePathname(pathname) {
  if (typeof pathname !== 'string' || !pathname.trim()) {
    return '/';
  }
  const clean = pathname.replace(/\/+$/, '');
  return clean || '/';
}

export function getCurrentPathname() {
  if (typeof window === 'undefined') {
    return '/';
  }
  return normalizePathname(window.location.pathname);
}

export function navigate(to, { replace = false } = {}) {
  if (typeof window === 'undefined') return;
  const target = normalizePathname(to);
  const current = getCurrentPathname();

  if (current !== target) {
    if (replace) {
      window.history.replaceState({}, '', target);
    } else {
      window.history.pushState({}, '', target);
    }
    window.dispatchEvent(new Event(NAVIGATE_EVENT));
  } else if (replace) {
    window.history.replaceState({}, '', target);
  }

  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function usePathname() {
  const [pathname, setPathname] = useState(getCurrentPathname);

  useEffect(() => {
    const sync = () => setPathname(getCurrentPathname());
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
    };
  }, []);

  return pathname;
}
