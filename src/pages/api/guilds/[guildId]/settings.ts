import type { APIRoute } from 'astro';
import { botError, fail, json, readJsonBody, requireGuild } from '../../../../lib/dashboard/api';
import { getBotApi } from '../../../../lib/dashboard/botApi';
import { validateSettingsPatch } from '../../../../lib/dashboard/validate';

export const prerender = false;

export const PATCH: APIRoute = async (context) => {
  const body = await readJsonBody(context);
  if (body instanceof Response) return body;
  const access = await requireGuild(context);
  if (access instanceof Response) return access;
  const api = getBotApi();
  try {
    const roles = await api.getRoles(access.userId, access.guildId);
    const result = validateSettingsPatch(body, { guildId: access.guildId, roles });
    if (!result.ok) return fail(400, '有些設定需要修正。', result.errors);
    return json(await api.updateGuildSettings(access.userId, access.guildId, result.patch));
  } catch (error) {
    return botError(error);
  }
};
