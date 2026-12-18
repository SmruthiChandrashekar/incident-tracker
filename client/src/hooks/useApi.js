import { useCallback, useEffect, useState } from 'react';

// Loads data for a page and tracks loading and errors.
//   const { data, error, loading, reload, setData } = useApi(() => servicesApi.list(), []);
// It loads again whenever a value in `deps` changes.
//
// What's on screen while loading:
// - reload() of the same thing: the old data stays visible (no flicker).
// - different deps (e.g. another incident's id): data is null until the new answer arrives,
//   so a page can never show, or act on, the previous record under the new address.
//   Lists can pass { keepPreviousData: true } to keep showing the old rows while filtering.
export function useApi(load, deps, { keepPreviousData = false } = {}) {
  const [reloadCount, setReloadCount] = useState(0);
  const depsKey = JSON.stringify(deps);
  const requestKey = `${depsKey}#${reloadCount}`;
  const [result, setResult] = useState({
    depsKey: null,
    requestKey: null,
    data: null,
    error: null,
  });

  useEffect(() => {
    let current = true; // ignore answers that arrive after the page has moved on
    load().then(
      (data) => current && setResult({ depsKey, requestKey, data, error: null }),
      (error) =>
        current &&
        setResult((previous) => ({
          depsKey,
          requestKey,
          // Keep the old data only if it's for the same thing; the page shows the error above it.
          data: previous.depsKey === depsKey ? previous.data : null,
          error,
        })),
    );
    return () => {
      current = false;
    };
    // `load` is a new function on every render; `requestKey` captures everything it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  // For when an action returns the updated record, e.g. after changing an incident's status.
  const setData = useCallback((data) => setResult((previous) => ({ ...previous, data })), []);

  const sameThing = keepPreviousData || result.depsKey === depsKey;
  const loading = result.requestKey !== requestKey;
  return {
    data: sameThing ? result.data : null,
    error: loading ? null : result.error,
    loading,
    reload,
    setData,
  };
}
