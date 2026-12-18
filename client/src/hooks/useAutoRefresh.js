import { useEffect } from 'react';

// Calls refresh() every `ms` while the tab is visible, e.g. to show new health results.
// (Polling is enough here: health checks run every 30 s, so there's nothing faster to show.)
export function useAutoRefresh(refresh, ms) {
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, ms);
    return () => clearInterval(id);
  }, [refresh, ms]);
}
