import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { api, ApiError, streamEvents } from './api';
import type { Me } from './types';

export interface Progress { node: string; label: string; detail: string }
export interface Toast { id: number; title: string; body: string; tone: 'info' | 'error' }

interface Store {
  me: Me | null;
  online: boolean;
  /** Naik setiap ada perubahan data di server. */
  version: number;
  progress: Record<string, Progress>;
  toast: Toast | null;
  refresh: () => void;
  say: (title: string, body?: string, tone?: Toast['tone']) => void;
  fail: (e: unknown) => void;
  dismiss: () => void;
}

const Context = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [online, setOnline] = useState(true);
  const [version, setVersion] = useState(0);
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const counter = useRef(0);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const say = useCallback((title: string, body = '', tone: Toast['tone'] = 'info') => {
    setToast({ id: ++counter.current, title, body, tone });
  }, []);
  const fail = useCallback((e: unknown) => {
    say(e instanceof Error ? e.message : 'Terjadi gangguan. Coba lagi.', '', 'error');
  }, [say]);
  const dismiss = useCallback(() => setToast(null), []);

  useEffect(() => {
    let live = true;
    api<Me>('GET', '/me').then((m) => { if (live) { setMe(m); setOnline(true); } })
      .catch((e) => { if (live && e instanceof ApiError && e.status === 0) setOnline(false); });
    return () => { live = false; };
  }, [version]);

  useEffect(() => {
    const stop = new AbortController();
    let last: number | null = null;
    let delay = 1000;
    (async () => {
      while (!stop.signal.aborted) {
        try {
          await streamEvents(last, stop.signal, (id, e) => {
            const reconnected = last !== null && e === null;
            last = id;
            delay = 1000;
            setOnline(true);
            if (reconnected) refresh();
            if (!e) return;
            if (e.type === 'progress') {
              setProgress((p) => ({ ...p, [e.session_id]: e as unknown as Progress }));
              return;
            }
            if (e.type === 'notification') say(String(e.title), String(e.body));
            refresh();
          });
        } catch {
          if (stop.signal.aborted) return;
          setOnline(false);
        }
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 2, 15000);
      }
    })();
    return () => stop.abort();
  }, [refresh, say]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((now) => (now?.id === toast.id ? null : now)), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const value = useMemo(() => ({ me, online, version, progress, toast, refresh, say, fail, dismiss }),
    [me, online, version, progress, toast, refresh, say, fail, dismiss]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useStore(): Store {
  const store = useContext(Context);
  if (!store) throw new Error('StoreProvider belum dipasang');
  return store;
}

/** Memuat data dan menyegarkannya saat server memberi tahu ada perubahan. Data lama tetap tampil selama memuat. */
export function useData<T>(path: string | null) {
  const { version } = useStore();
  const [state, setState] = useState<{ path: string | null; data: T | null; error: ApiError | null }>({ path, data: null, error: null });
  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>('GET', path)
      .then((data) => live && setState({ path, data, error: null }))
      .catch((error) => live && setState((s) => ({ path, data: s.path === path ? s.data : null, error })));
    return () => { live = false; };
  }, [path, version]);
  return state.path === path ? state : { path, data: null, error: null };
}

/** Menjalankan satu aksi pada satu waktu, dengan galat yang ditampilkan ke pengguna. */
export function useAction() {
  const { fail, refresh } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const lock = useRef(false);
  const run = useCallback(async (name: string, work: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(name);
    try {
      await work();
      refresh();
    } catch (e) {
      fail(e);
      refresh();
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }, [fail, refresh]);
  return { busy, run };
}
