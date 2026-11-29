import { useCallback, useEffect, useState } from 'react';

/** Charge une donnée asynchrone et expose { data, error, loading, reload }. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    return run().then((data) => setState({ data, loading: false })).catch((e: Error) => setState({ error: e.message, loading: false }));
  }, [run]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload, setData: (data: T) => setState({ data, loading: false }) };
}
