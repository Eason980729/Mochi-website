/** Browser-side helpers for the dashboard islands. No server imports here. */
import type { ScopeResult } from './owner';

export type PatchResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; errors: Record<string, string>; status?: number; rateLimited?: boolean; savedScope?: ScopeResult };

export const patchJson = <T,>(url: string, body: unknown) => sendJson<T>('PATCH', url, body);

/** GET a dashboard API route; same result shape as the writes. */
export async function getJson<T>(url: string): Promise<PatchResult<T>> {
  try {
    const response = await fetch(url, { credentials: 'same-origin' });
    const data = await response.json().catch(() => ({}));
    if (response.ok) return { ok: true, data: data as T };
    if (response.status === 401 || (response.status === 404 && data.error === 'Not found')) return { ok: false, message: '登入已過期，請重新整理頁面後再登入。', errors: {} };
    return { ok: false, message: data.error ?? '讀取失敗，請稍後再試。', errors: {} };
  } catch {
    return { ok: false, message: '網路連線失敗，請檢查連線後再試。', errors: {} };
  }
}

/** A JSON write (PATCH, POST, DELETE) to a dashboard API route. */
export async function sendJson<T>(method: 'PATCH' | 'POST' | 'PUT' | 'DELETE', url: string, body: unknown = {}): Promise<PatchResult<T>> {
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok) return { ok: true, data: data as T };
    if (response.status === 401) {
      return { ok: false, message: '登入已過期，請重新整理頁面後再登入。', errors: {} };
    }
    // Owner APIs answer a lapsed session with the plain 404 every unknown path gets.
    if (response.status === 404 && data.error === 'Not found') return { ok: false, message: '登入已過期，請重新整理頁面後再登入。', errors: {} };
    return {
      ok: false, message: data.error ?? '操作失敗，請稍後再試。', errors: data.errors ?? {}, status: response.status,
      rateLimited: response.status === 429, savedScope: data.savedScope,
    };
  } catch {
    return { ok: false, message: '網路連線失敗，請檢查連線後再試。', errors: {} };
  }
}

/** Download a file from a dashboard API route (errors come back as JSON and are reported). */
export async function downloadFile(url: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok) {
      if (response.status === 401) return { ok: false, message: '登入已過期，請重新整理頁面後再登入。' };
      const data = await response.json().catch(() => ({}));
      return { ok: false, message: data.error ?? '下載失敗，請稍後再試。' };
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const name = /filename\*=UTF-8''([^;]+)/.exec(disposition)?.[1];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download = name ? decodeURIComponent(name) : 'download';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    return { ok: true };
  } catch {
    return { ok: false, message: '網路連線失敗，請檢查連線後再試。' };
  }
}

/** "00012", the way the bot shows ticket numbers. */
export const ticketId = (number: number) => `#${String(number).padStart(5, '0')}`;

/** Warn before leaving a form with unsaved changes. Returns the cleanup. */
export function guardUnsaved(isDirty: () => boolean) {
  const handler = (event: BeforeUnloadEvent) => {
    if (!isDirty()) return;
    event.preventDefault();
  };
  addEventListener('beforeunload', handler);
  return () => removeEventListener('beforeunload', handler);
}

export const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const timeFormat = new Intl.DateTimeFormat('zh-TW', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Taipei' });
/** Bot times in Taipei time, the bot's own time zone. */
export const formatTime = (iso: string | null | undefined) => (iso ? timeFormat.format(new Date(iso)) : '—');

/** Case-insensitive match of a search box against any of the given fields. */
export const matches = (query: string, ...fields: (string | number | null | undefined)[]) => {
  const needle = query.trim().toLowerCase();
  return !needle || fields.some((field) => String(field ?? '').toLowerCase().includes(needle));
};

/** One page of a list held in the browser. */
export function pageOf<T>(items: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { items: items.slice((current - 1) * size, current * size), page: current, pages, total: items.length };
}
