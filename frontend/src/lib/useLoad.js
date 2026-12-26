// Load data from the API: const { data, loading, error, reload } = useLoad(() => api.get('/courses'), [])
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from './api';

export function useLoad(loader, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await loader();
      setData(res?.data ?? res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, deps);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, setData, loading, error, reload };
}
