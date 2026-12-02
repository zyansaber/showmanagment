import { useEffect, useMemo, useState } from 'react';
import { dbSubscribe } from '@/lib/firebase';
import type { DirectoryShow as Show } from '@/lib/showPlanning';

export function useShowDirectory() {
  const [records, setRecords] = useState<Record<string, Show>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => dbSubscribe('shows', value => {
    setRecords((value || {}) as Record<string, Show>);
    setLoading(false);
    setError('');
  }, () => {
    setError('Unable to load shows. Refresh to try again.');
    setLoading(false);
  }), []);
  const directory = useMemo(() => {
    const entries = Object.entries(records).filter(([, show]) => show && typeof show === 'object');
    const keys = new Map(entries.map(([key, show]) => [show.id || key, key]));
    return { keys, shows: entries.map(([key, show]) => ({ ...show, id: show.id || key })) };
  }, [records]);
  return { ...directory, error, loading };
}
