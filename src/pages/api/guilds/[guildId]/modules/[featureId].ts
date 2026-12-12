import type { APIRoute } from 'astro';
import { botError, fail, json, readJsonBody, requireGuild } from '../../../../../lib/dashboard/api';
import { getBotApi } from '../../../../../lib/dashboard/botApi';
import { getFeature, isTabReady } from '../../../../../lib/dashboard/manifest';
import { isConfigured } from '../../../../../lib/dashboard/status';
import { validateModulePatch } from '../../../../../lib/dashboard/validate';

export const prerender = false;

/** Saves a feature's settings tab. Answers { values, configured } so the page can update the sidebar dot. */
export const PATCH: APIRoute = async (context) => {
  const body = await readJsonBody(context);
  if (body instanceof Response) return body;
  const access = await requireGuild(context);
  if (access instanceof Response) return access;
  const feature = getFeature(context.params.featureId ?? '');
  if (!feature || feature.scope === 'owner' || !isTabReady(feature, 'settings')) return fail(404, '找不到這個功能。');
  const api = getBotApi();
  try {
    // Only features this guild can use (Global or bound).
    const available = await api.getGuildFeatures(access.userId, access.guildId);
    if (!available.some((item) => item.id === feature.id)) return fail(404, '找不到這個功能。');
    const [channels, roles, options, current] = await Promise.all([
      api.getChannels(access.userId, access.guildId),
      api.getRoles(access.userId, access.guildId),
      api.getModuleOptions(access.userId, access.guildId, feature.id),
      api.getModuleSettings(access.userId, access.guildId, feature.id),
    ]);
    const result = validateModulePatch(feature, body, { guildId: access.guildId, channels, roles, options, current });
    if (!result.ok) return fail(400, '有些設定需要修正。', result.errors);
    const values = await api.updateModuleSettings(access.userId, access.guildId, feature.id, result.patch);
    const state = (await api.getGuildFeatures(access.userId, access.guildId)).find((item) => item.id === feature.id);
    return json({ values, configured: state ? isConfigured(state) : null });
  } catch (error) {
    return botError(error);
  }
};
