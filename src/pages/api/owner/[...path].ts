import type { APIContext, APIRoute } from 'astro';
import { botError, fail, json, notFound, readJsonBody } from '../../../lib/dashboard/api';
import { getBotApi } from '../../../lib/dashboard/botApi';
import { findOwnerOperation, type OwnerMethod } from '../../../lib/dashboard/ownerRoutes';

export const prerender = false;

/**
 * Owner panel: /api/owner/<path> runs the operation in ownerRoutes.ts that matches (each is a
 * slash command) and passes it to the bot at /owner/<path>. The middleware already answers 404 to
 * anyone but the owner; checked again here. An unknown path gets the same 404.
 */
async function handle(context: APIContext, method: OwnerMethod) {
  const user = context.locals.user;
  if (!user || context.locals.owner !== true) return notFound();
  const path = `/${context.params.path ?? ''}`;
  const operation = findOwnerOperation(method, path);
  if (!operation) return notFound();
  let body: Record<string, unknown> = {};
  if (method !== 'GET') {
    const read = await readJsonBody(context);
    if (read instanceof Response) return read;
    if (!read || typeof read !== 'object' || Array.isArray(read)) return fail(400, '資料格式不正確。');
    body = read as Record<string, unknown>;
  }
  if (operation.validate) {
    const checked = operation.validate(body);
    if ('errors' in checked) return fail(400, '有些欄位需要修正。', checked.errors);
    body = checked.body;
  }
  try {
    return json(await getBotApi().owner(user.id, method, path, method === 'GET' ? undefined : body));
  } catch (error) {
    return botError(error);
  }
}

export const GET: APIRoute = (context) => handle(context, 'GET');
export const POST: APIRoute = (context) => handle(context, 'POST');
export const PUT: APIRoute = (context) => handle(context, 'PUT');
export const PATCH: APIRoute = (context) => handle(context, 'PATCH');
export const DELETE: APIRoute = (context) => handle(context, 'DELETE');
