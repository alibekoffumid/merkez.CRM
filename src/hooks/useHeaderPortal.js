import { useState, useEffect } from 'react';

export function useHeaderPortal() {
  const [isDesktopHeader, setIsDesktopHeader] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [headerPortalEl, setHeaderPortalEl] = useState(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => {
      setIsDesktopHeader(mq.matches);
      setHeaderPortalEl(document.getElementById('warehouse-header-actions-portal'));
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return {
    isDesktopHeader,
    headerPortalEl,
    useDarkPortal: isDesktopHeader && Boolean(headerPortalEl),
  };
}
