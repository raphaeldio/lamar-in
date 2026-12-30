import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const TOKEN_KEY = 'lamarin.token';

function baseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  // Saat pengembangan, Metro berjalan di 8081 dan API di 8000. Hasil build disajikan oleh API sendiri.
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.port !== '8081') return window.location.origin;
  return 'http://localhost:8000';
}

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

let token: string | null = null;
let signingIn: Promise<void> | null = null;

async function signIn(): Promise<void> {
  const res = await fetch(`${baseUrl()}/api/auth/demo`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  if (!res.ok) throw new ApiError('Server tidak bisa membuat akun demo.', res.status);
  token = (await res.json()).token as string;
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

/** Akun demo dibuat sekali. Panggilan bersamaan berbagi satu proses masuk. */
async function ensureToken(): Promise<string> {
  token ??= await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) {
    signingIn ??= signIn().finally(() => { signingIn = null; });
    await signingIn;
  }
  return token as string;
}

export async function forgetToken(): Promise<void> {
  token = null;
  await AsyncStorage.removeItem(TOKEN_KEY);
}

async function request(path: string, init: RequestInit, again = true): Promise<Response> {
  let res: Response;
  let used: string;
  try {
    used = await ensureToken();
    res = await fetch(`${baseUrl()}/api${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${used}` } });
  } catch (e) {
    if (e instanceof ApiError || (e as Error).name === 'AbortError') throw e;
    throw new ApiError('Tidak bisa terhubung. Periksa internet Anda, lalu coba lagi.', 0);
  }
  if (res.status === 401 && again) {
    if (token === used) await forgetToken();
    return request(path, init, false);
  }
  return res;
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const form = typeof FormData !== 'undefined' && body instanceof FormData;
  const res = await request(path, {
    method,
    headers: body && !form ? { 'Content-Type': 'application/json' } : undefined,
    body: form ? (body as FormData) : body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data && typeof data.detail === 'string' ? data.detail : 'Permintaan tidak bisa diproses. Periksa isian Anda.';
    throw new ApiError(detail, res.status);
  }
  return data as T;
}

export interface ServerEvent { type: string; session_id: string; [key: string]: unknown }

/** Membaca SSE lewat fetch karena EventSource tidak bisa mengirim header Authorization. */
export async function streamEvents(after: number | null, signal: AbortSignal, onEvent: (id: number, e: ServerEvent | null) => void) {
  const res = await request(`/events${after === null ? '' : `?after=${after}`}`, { signal });
  if (!res.ok || !res.body) throw new ApiError('Saluran notifikasi terputus.', res.status);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      const field = (name: string) => block.split('\n').find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2);
      const id = field('id');
      if (id) onEvent(Number(id), field('event') === 'ready' ? null : JSON.parse(field('data') ?? '{}'));
    }
  }
}
