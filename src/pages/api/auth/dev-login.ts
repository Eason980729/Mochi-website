import type { APIRoute } from 'astro';
import { createSession, safeNext } from '../../../lib/dashboard/session';

export const prerender = false;

/** `astro dev` only: sign in as a fake user to work on the dashboard without a Discord app. */
export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
  await createSession(cookies, { id: '000000000000000001', name: '測試管理員', avatar: null }, false);
  return redirect(safeNext(url.searchParams.get('next')));
};
