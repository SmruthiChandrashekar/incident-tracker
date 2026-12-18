import { useCallback, useEffect, useState } from 'react';

// Loads data for a page and tracks loading and errors.
//   const { data, error, loading, reload, setData } = useApi(() => servicesApi.list(), []);
// It reloads whenever a value in `deps` changes. While reloading, the old data stays on screen.
export function useApi(load, deps) {
  const [reloadCount, setReloadCount] = useState(0);
  const key = JSON.stringify([deps, reloadCount]);
  const [result, setResult] = useState({ key: null, data: null, error: null });

  useEffect(() => {
    let current = true; // ignore answers that arrive after the page has moved on
    load().then(
      (data) => current && setResult({ key, data, error: null }),
      (error) => current && setResult((previous) => ({ key, data: previous.data, error })),
    );
    return () => {
      current = false;
    };
    // `load` is a new function on every render; `key` captures everything it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  // For when an action returns the updated record, e.g. after changing an incident's status.
  const setData = useCallback((data) => setResult((previous) => ({ ...previous, data })), []);

  const loading = result.key !== key;
  return { data: result.data, error: loading ? null : result.error, loading, reload, setData };
}
