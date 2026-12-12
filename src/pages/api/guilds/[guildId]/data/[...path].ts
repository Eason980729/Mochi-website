import type { APIContext, APIRoute } from 'astro';
import { botError, fail, json, readJsonBody, requireGuild } from '../../../../../lib/dashboard/api';
import { getBotApi } from '../../../../../lib/dashboard/botApi';
import { cleanQuery, findOperation, type Method } from '../../../../../lib/dashboard/dataRoutes';
import { getFeature, isTabReady } from '../../../../../lib/dashboard/manifest';

export const prerender = false;

/**
 * Data tabs: /api/guilds/:guildId/data/<path> runs the one operation in dataRoutes.ts that matches
 * the method and path (each is a slash command), then passes it to the bot API at the same path.
 */
async function handle(context: APIContext, method: Method) {
  let body: Record<string, unknown> = {};
  if (method !== 'GET') {
    const read = await readJsonBody(context);
    if (read instanceof Response) return read;
    if (!read || typeof read !== 'object' || Array.isArray(read)) return fail(400, '資料格式不正確。');
    body = read as Record<string, unknown>;
  }
  const access = await requireGuild(context);
  if (access instanceof Response) return access;

  const path = `/${context.params.path ?? ''}`;
  const operation = findOperation(method, path);
  const feature = operation && getFeature(operation.feature);
  if (!operation || !feature || !isTabReady(feature, 'data')) return fail(404, '找不到這個項目。');

  const api = getBotApi();
  try {
    // Only features this guild can use (Global or bound).
    const available = await api.getGuildFeatures(access.userId, access.guildId);
    if (!available.some((item) => item.id === feature.id)) return fail(404, '找不到這個功能。');
    if (operation.validate) {
      const [roles, channels] = await Promise.all([
        operation.needsRoles ? api.getRoles(access.userId, access.guildId) : [],
        operation.needsChannels ? api.getChannels(access.userId, access.guildId) : [],
      ]);
      const checked = operation.validate(body, { roles, channels });
      if ('errors' in checked) return fail(400, '有些欄位需要修正。', checked.errors);
      body = checked.body;
    }
    const botPath = path.split('/').map((part) => encodeURIComponent(part)).join('/');
    if (operation.file) {
      const file = await api.dataFile(access.userId, access.guildId, botPath);
      const ascii = file.filename.replace(/[^\w.-]/g, '_');
      return new Response(file.body, {
        headers: {
          'Content-Type': file.type,
          'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    const query = method === 'GET' ? cleanQuery(operation, context.url.searchParams) : undefined;
    return json(await api.data(access.userId, access.guildId, method, botPath, method === 'GET' ? undefined : body, query));
  } catch (error) {
    return botError(error);
  }
}

export const GET: APIRoute = (context) => handle(context, 'GET');
export const POST: APIRoute = (context) => handle(context, 'POST');
export const DELETE: APIRoute = (context) => handle(context, 'DELETE');
