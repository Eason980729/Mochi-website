import type { APIRoute } from 'astro';
import { botError, fail, json, readJsonBody, requireGuild } from '../../../../../lib/dashboard/api';
import { getBotApi } from '../../../../../lib/dashboard/botApi';
import { getFeature } from '../../../../../lib/dashboard/manifest';

export const prerender = false;

export const PATCH: APIRoute = async (context) => {
  const body = await readJsonBody(context);
  if (body instanceof Response) return body;
  const access = await requireGuild(context);
  if (access instanceof Response) return access;
  const enabled = (body as { enabled?: unknown } | null)?.enabled;
  if (typeof enabled !== 'boolean') return fail(400, '缺少啟用狀態。');

  const feature = getFeature(context.params.featureId ?? '');
  if (!feature || feature.scope === 'owner' || feature.status !== 'available') return fail(404, '找不到這個功能。');
  const api = getBotApi();
  try {
    // Admins only switch what the owner made available (Global, or bound to this guild).
    const available = await api.getGuildFeatures(access.userId, access.guildId);
    if (!available.some((item) => item.id === feature.id)) return fail(404, '這個伺服器沒有開放此功能。');
    return json(await api.setFeatureEnabled(access.userId, access.guildId, feature.id, enabled));
  } catch (error) {
    return botError(error);
  }
};
