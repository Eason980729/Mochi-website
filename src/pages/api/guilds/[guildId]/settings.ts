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
    const [channels, roles] = await Promise.all([
      api.getChannels(access.userId, access.guildId),
      api.getRoles(access.userId, access.guildId),
    ]);
    const result = validateSettingsPatch(body, { guildId: access.guildId, channels, roles });
    if (!result.ok) return fail(400, '有些設定需要修正。', result.errors);
    // A log event list without a channel is meaningless: check against the stored channel too.
    if (result.patch.logEvents?.length && !('logChannelId' in result.patch)) {
      const current = await api.getGuildSettings(access.userId, access.guildId);
      if (!current.logChannelId) return fail(400, '有些設定需要修正。', { logChannelId: '要記錄事件，請先選擇日誌頻道。' });
    }
    return json(await api.updateGuildSettings(access.userId, access.guildId, result.patch));
  } catch (error) {
    return botError(error);
  }
};
