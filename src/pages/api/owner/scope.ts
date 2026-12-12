import type { APIRoute } from 'astro';
import { botError, json, notFound } from '../../../lib/dashboard/api';
import { getBotApi } from '../../../lib/dashboard/botApi';

export const prerender = false;

/** GET: feature bindings, the same data `/scope 查看` shows. Owner only (middleware, and again here). */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user || locals.owner !== true) return notFound();
  try {
    return json(await getBotApi().getOwnerScope(locals.user.id));
  } catch (error) {
    return botError(error);
  }
};
