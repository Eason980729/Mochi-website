/**
 * Validates a general-settings PATCH from the browser before it reaches the bot. The bot checks
 * again; this keeps obviously wrong values (and unknown keys) from ever leaving the website.
 */
import type { Channel, Role } from './botApi';
import { languages, logEvents, type GuildSettings } from './general';

export type ValidationResult =
  | { ok: true; patch: Partial<GuildSettings> }
  | { ok: false; errors: Record<string, string> };

const TEXT_CHANNEL_TYPES = new Set([0, 5]);
const isSnowflake = (value: unknown): value is string => typeof value === 'string' && /^\d{15,21}$/.test(value);

export function isValidTimezone(value: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Channels that can receive Mochi's messages (text and announcement). */
export const isMessageChannel = (channel: Channel) => TEXT_CHANNEL_TYPES.has(channel.type);
/** Roles that can be granted rights: not @everyone and not bot/integration roles. */
export const isAssignableRole = (role: Role, guildId: string) => role.id !== guildId && !role.managed;

export function validateSettingsPatch(
  body: unknown,
  context: { guildId: string; channels: Channel[]; roles: Role[] },
): ValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, errors: { _: '資料格式不正確。' } };
  const input = body as Record<string, unknown>;
  const patch: Partial<GuildSettings> = {};
  const errors: Record<string, string> = {};
  const allowed = new Set(['language', 'timezone', 'themeColor', 'adminRoleIds', 'logChannelId', 'logEvents']);
  for (const key of Object.keys(input)) if (!allowed.has(key)) errors[key] = '不支援的設定項目。';

  if ('language' in input) {
    if (languages.some((option) => option.value === input.language)) patch.language = input.language as string;
    else errors.language = '請選擇清單中的語言。';
  }
  if ('timezone' in input) {
    if (typeof input.timezone === 'string' && isValidTimezone(input.timezone)) patch.timezone = input.timezone;
    else errors.timezone = '請選擇有效的時區。';
  }
  if ('themeColor' in input) {
    if (typeof input.themeColor === 'string' && /^#[0-9a-f]{6}$/i.test(input.themeColor)) patch.themeColor = input.themeColor.toUpperCase();
    else errors.themeColor = '顏色格式應為 #RRGGBB。';
  }
  if ('adminRoleIds' in input) {
    const ids = input.adminRoleIds;
    const valid = new Set(context.roles.filter((role) => isAssignableRole(role, context.guildId)).map((role) => role.id));
    if (Array.isArray(ids) && ids.length <= 25 && ids.every((id) => isSnowflake(id) && valid.has(id))) patch.adminRoleIds = [...new Set(ids as string[])];
    else errors.adminRoleIds = '包含不存在或無法授權的身分組。';
  }
  if ('logChannelId' in input) {
    const id = input.logChannelId;
    if (id === null) patch.logChannelId = null;
    else if (isSnowflake(id) && context.channels.some((channel) => channel.id === id && isMessageChannel(channel))) patch.logChannelId = id;
    else errors.logChannelId = '請選擇存在的文字頻道。';
  }
  if ('logEvents' in input) {
    const events = input.logEvents;
    if (Array.isArray(events) && events.every((event) => typeof event === 'string' && logEvents.includes(event))) patch.logEvents = [...new Set(events as string[])];
    else errors.logEvents = '包含不支援的事件。';
  }
  if (patch.logEvents?.length && ('logChannelId' in patch ? patch.logChannelId === null : false)) {
    errors.logChannelId = '要記錄事件，請先選擇日誌頻道。';
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, patch };
}
