import { defineMiddleware, sequence } from 'astro:middleware';
import { isUnpublishedHtml } from './data/docs-publication';
import { botError, notFound } from './lib/dashboard/api';
import { getBotApi } from './lib/dashboard/botApi';
import { isBotUnavailable } from './lib/dashboard/botApiError';
import { findOwnerOperation } from './lib/dashboard/ownerRoutes';
import { NOT_FOUND } from './lib/dashboard/context';
import { readSession, type SessionUser } from './lib/dashboard/session';

const isUnder = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Asks the bot whether this user is the bot owner. Fails closed when owner status cannot be verified. */
async function isOwner(user: SessionUser | null) {
  if (!user) return false;
  try {
    return (await getBotApi().getUserAccess(user.id)).owner === true;
  } catch (error) {
    if (isBotUnavailable(error)) throw error;
    console.error('Owner check failed', error);
    return false;
  }
}

const dashboardAuth = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  if (context.isPrerendered) return next();
  // Owner APIs: anyone but the owner, signed in or not, gets the same 404 as a missing API path.
  if (isUnder(pathname, '/api/owner')) {
    const user = await readSession(context.cookies);
    const path = pathname.slice('/api/owner'.length);
    if (!user || !findOwnerOperation(context.request.method, path)) return notFound();
    try {
      if (!(await isOwner(user))) return notFound();
    } catch (error) {
      return botError(error);
    }
    context.locals.user = user;
    context.locals.owner = true;
    return next();
  }
  // Dashboard JSON API: the session is required, and the route itself checks guild access.
  if (pathname.startsWith('/api/guilds/')) {
    const user = await readSession(context.cookies);
    if (!user) return new Response(JSON.stringify({ error: '請重新登入。' }), { status: 401, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    context.locals.user = user;
    return next();
  }
  if (!pathname.startsWith('/dashboard')) return next();
  const user = await readSession(context.cookies);
  if (user) context.locals.user = user;
  if (!user && pathname !== '/dashboard/login') {
    const nextPath = context.url.pathname + context.url.search;
    return context.redirect(`/dashboard/login?next=${encodeURIComponent(nextPath)}`);
  }
  let response: Response;
  try {
    if (pathname === '/dashboard/unavailable' || pathname === NOT_FOUND) {
      response = await next();
    } else {
      context.locals.owner = await isOwner(user);
      // The owner panel uses the same 404 as an unknown address.
      response = isUnder(pathname, '/dashboard/owner') && !context.locals.owner
        ? await context.rewrite(NOT_FOUND)
        : await next();
    }
  } catch (error) {
    if (!isBotUnavailable(error)) throw error;
    response = await context.rewrite('/dashboard/unavailable');
  }
  // Signed-in pages are per-user: never cache or index them.
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
});

const docsPublication = defineMiddleware(async (context, next) => {
  const response = await next();
  // Only the static build renders Docs; on-demand dashboard pages skip the HTML scan.
  if (!context.isPrerendered) return response;
  if (!response.headers.get('content-type')?.includes('text/html')) return response;

  // Pagefind otherwise falls back to indexing whole pages when no published body exists.
  // This runs during SSG; unpublished source content has already been removed by the loader.
  const html = await response.clone().text();
  if (!isUnpublishedHtml(html)) return response;
  if (!/<html\b/.test(html)) throw new Error('Unpublished Docs must render an HTML document.');
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(html.replace(/<html\b/, '<html data-pagefind-ignore="all"'), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});

export const onRequest = sequence(dashboardAuth, docsPublication);
