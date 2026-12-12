import { defineMiddleware, sequence } from 'astro:middleware';
import { isUnpublishedHtml } from './data/docs-publication';
import { readSession } from './lib/dashboard/session';

const dashboardAuth = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  if (context.isPrerendered) return next();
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
  const response = await next();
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
