/**
 * Dashboard login session: a small HMAC-signed, HttpOnly cookie. It holds only the Discord
 * profile needed to draw the page; no Discord access token is kept. Guild access is asked of the
 * bot on every request, so a revoked permission takes effect without logging out.
 */
import type { AstroCookies } from 'astro';
import { SESSION_SECRET } from 'astro:env/server';

export interface SessionUser {
  id: string;
  name: string;
  /** Discord avatar hash, or null for the default avatar. */
  avatar: string | null;
}

interface Payload extends SessionUser {
  /** Expiry, seconds since the epoch. */
  exp: number;
}

export const SESSION_COOKIE = 'mochi_session';
/** Short-lived OAuth state + post-login path, scoped to /api/auth. */
export const STATE_COOKIE = 'mochi_oauth_state';
const MAX_AGE = 60 * 60 * 24 * 7;
// Local development only; production refuses to sign or read sessions without SESSION_SECRET.
const DEV_SECRET = 'mochi-local-development-session-secret';

const encoder = new TextEncoder();
const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

export function sessionSecret(): string | undefined {
  if (SESSION_SECRET && SESSION_SECRET.length >= 32) return SESSION_SECRET;
  return import.meta.env.DEV ? DEV_SECRET : undefined;
}

async function key(secret: string) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function createSession(cookies: AstroCookies, user: SessionUser, secure: boolean) {
  const secret = sessionSecret();
  if (!secret) throw new Error('SESSION_SECRET is not set (32+ characters).');
  const payload: Payload = { ...user, exp: Math.floor(Date.now() / 1000) + MAX_AGE };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(body)));
  cookies.set(SESSION_COOKIE, `${body}.${toBase64Url(signature)}`, {
    path: '/', httpOnly: true, secure, sameSite: 'lax', maxAge: MAX_AGE,
  });
}

export async function readSession(cookies: AstroCookies): Promise<SessionUser | null> {
  const value = cookies.get(SESSION_COOKIE)?.value;
  const secret = sessionSecret();
  if (!value || !secret) return null;
  const [body, signature] = value.split('.');
  if (!body || !signature) return null;
  try {
    const valid = await crypto.subtle.verify('HMAC', await key(secret), fromBase64Url(signature), encoder.encode(body));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as Payload;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null;
    return { id: String(payload.id), name: String(payload.name), avatar: payload.avatar ?? null };
  } catch {
    return null;
  }
}

export function clearSession(cookies: AstroCookies) {
  cookies.delete(SESSION_COOKIE, { path: '/' });
}

/** Only same-site dashboard paths may be used as a post-login destination. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith('/dashboard') || value.startsWith('//')) return '/dashboard';
  return value;
}
