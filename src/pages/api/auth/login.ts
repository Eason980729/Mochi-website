import type { APIRoute } from 'astro';
import { authorizeUrl, oauthConfigured } from '../../../lib/dashboard/discord';
import { STATE_COOKIE, safeNext, sessionSecret } from '../../../lib/dashboard/session';

export const prerender = false;

export const GET: APIRoute = ({ url, cookies, redirect }) => {
  if (!oauthConfigured() || !sessionSecret()) return redirect('/dashboard/login?error=config');
  const state = crypto.randomUUID();
  const next = safeNext(url.searchParams.get('next'));
  cookies.set(STATE_COOKIE, JSON.stringify({ state, next }), {
    path: '/api/auth', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', maxAge: 600,
  });
  return redirect(authorizeUrl(url.origin, state).toString());
};
