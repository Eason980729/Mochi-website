import type { APIRoute } from 'astro';
import { fetchUserFromCode } from '../../../lib/dashboard/discord';
import { STATE_COOKIE, createSession, safeNext } from '../../../lib/dashboard/session';

export const prerender = false;

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const saved = cookies.get(STATE_COOKIE)?.value;
  cookies.delete(STATE_COOKIE, { path: '/api/auth' });
  let expected: { state?: string; next?: string } = {};
  try { expected = saved ? JSON.parse(saved) : {}; } catch {}

  // Cancelled on Discord's consent screen.
  if (url.searchParams.get('error')) return redirect('/dashboard/login?error=denied');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state || !expected.state || state !== expected.state) return redirect('/dashboard/login?error=state');

  try {
    const user = await fetchUserFromCode(url.origin, code);
    await createSession(cookies, user, url.protocol === 'https:');
  } catch (error) {
    console.error('Dashboard login failed', error);
    return redirect('/dashboard/login?error=discord');
  }
  return redirect(safeNext(expected.next));
};
