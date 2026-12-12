/** Browser-side helpers for the dashboard islands. No server imports here. */

export type PatchResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; errors: Record<string, string> };

export async function patchJson<T>(url: string, body: unknown): Promise<PatchResult<T>> {
  try {
    const response = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok) return { ok: true, data: data as T };
    if (response.status === 401) {
      return { ok: false, message: '登入已過期，請重新整理頁面後再登入。', errors: {} };
    }
    return { ok: false, message: data.error ?? '儲存失敗，請稍後再試。', errors: data.errors ?? {} };
  } catch {
    return { ok: false, message: '網路連線失敗，請檢查連線後再試。', errors: {} };
  }
}

/** Tells the page (sidebar dots) that a feature was switched on or off. */
export function announceFeatureToggle(id: string, enabled: boolean) {
  document.dispatchEvent(new CustomEvent('mochi:feature-toggled', { detail: { id, enabled } }));
}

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
