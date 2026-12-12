/**
 * Validates a guild-settings PATCH from the browser before it reaches the bot. The bot checks
 * again; this keeps obviously wrong values (and unknown keys) from ever leaving the website.
 */
import type { Role } from './botApi';
import type { GuildSettings } from './general';

export type ValidationResult =
  | { ok: true; patch: Partial<GuildSettings> }
  | { ok: false; errors: Record<string, string> };

const isSnowflake = (value: unknown): value is string => typeof value === 'string' && /^\d{15,21}$/.test(value);

/** Roles that can be granted rights: not @everyone and not bot/integration roles. */
export const isAssignableRole = (role: Role, guildId: string) => role.id !== guildId && !role.managed;

export function validateSettingsPatch(body: unknown, context: { guildId: string; roles: Role[] }): ValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, errors: { _: '資料格式不正確。' } };
  const input = body as Record<string, unknown>;
  const patch: Partial<GuildSettings> = {};
  const errors: Record<string, string> = {};
  for (const key of Object.keys(input)) if (key !== 'adminRoleIds') errors[key] = '不支援的設定項目。';

  if ('adminRoleIds' in input) {
    const ids = input.adminRoleIds;
    const valid = new Set(context.roles.filter((role) => isAssignableRole(role, context.guildId)).map((role) => role.id));
    if (Array.isArray(ids) && ids.length <= 25 && ids.every((id) => isSnowflake(id) && valid.has(id))) patch.adminRoleIds = [...new Set(ids as string[])];
    else errors.adminRoleIds = '包含不存在或無法授權的身分組。';
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, patch };
}
