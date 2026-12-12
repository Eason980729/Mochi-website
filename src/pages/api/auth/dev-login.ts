import type { APIRoute } from 'astro';
import { createSession, safeNext } from '../../../lib/dashboard/session';

export const prerender = false;

/** Fake users for `astro dev`. Only the first is listed in .dev.vars MOCK_OWNER_IDS (bot owner). */
const devUsers = {
  admin: { id: '000000000000000001', name: '測試管理員', avatar: null },
  member: { id: '000000000000000002', name: '測試成員', avatar: null },
};

/** `astro dev` only: sign in as a fake user (`?as=member` for a non-owner) without a Discord app. */
export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
  const user = url.searchParams.get('as') === 'member' ? devUsers.member : devUsers.admin;
  await createSession(cookies, user, false);
  return redirect(safeNext(url.searchParams.get('next')));
};
