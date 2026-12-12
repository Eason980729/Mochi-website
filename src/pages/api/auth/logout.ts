import type { APIRoute } from 'astro';
import { clearSession } from '../../../lib/dashboard/session';

export const prerender = false;

export const POST: APIRoute = ({ request, url, cookies, redirect }) => {
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
  clearSession(cookies);
  return redirect('/dashboard/login?signed_out=1', 303);
};
