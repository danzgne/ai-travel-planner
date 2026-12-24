import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";

/** GET `path`, again on `reload()`. The last answer stays while a new one loads. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: unknown }>({
    path,
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (path === null) return;
    let current = true;
    setLoading(true);
    api<T>(path)
      .then(
        (data) => {
          if (current) setState({ path, data, error: null });
        },
        (error: unknown) => {
          if (current) setState((s) => ({ path, data: s.path === path ? s.data : null, error }));
        },
      )
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [path, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const setData = useCallback((data: T) => setState((s) => ({ ...s, data })), []);
  return { data: state.data, error: state.error, loading, reload, setData };
}
