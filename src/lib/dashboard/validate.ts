/**
 * Validates a guild-settings PATCH from the browser before it reaches the bot. The bot checks
 * again; this keeps obviously wrong values (and unknown keys) from ever leaving the website.
 */
import type { Channel, Role } from './botApi';
import type { GuildSettings } from './general';
import type { Feature, Setting } from './manifest';
import { optionSetFor, TEXT_CHANNEL_TYPES, type MatrixValue, type ModuleOptions, type ModuleValues } from './settings';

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

// ---------------------------------------------------------------------------------------------
// Feature settings ("設定" tabs): generic checks driven by the manifest, plus the few rules that
// tie two settings together. Errors are keyed by setting key, like the 權限 page.

export type ModuleValidationResult =
  | { ok: true; patch: ModuleValues }
  | { ok: false; errors: Record<string, string> };

export interface ModuleValidationContext {
  guildId: string;
  channels: Channel[];
  roles: Role[];
  options: ModuleOptions;
  /** Current values, for rules that look at settings the patch does not touch. */
  current: ModuleValues;
}

const LIST_LIMIT = 50;

export function validateModulePatch(feature: Feature, body: unknown, context: ModuleValidationContext): ModuleValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, errors: { _: '資料格式不正確。' } };
  const input = body as Record<string, unknown>;
  const settings = new Map((feature.settings ?? []).map((setting) => [setting.key, setting]));
  const textChannels = new Set(context.channels.filter((channel) => TEXT_CHANNEL_TYPES.includes(channel.type)).map((channel) => channel.id));
  const assignable = new Set(context.roles.filter((role) => isAssignableRole(role, context.guildId)).map((role) => role.id));
  const patch: ModuleValues = {};
  const errors: Record<string, string> = {};

  // Settings that look at another one (dependsOn, lockedBy) last, so they see its new value.
  const later = (key: string) => Number(Boolean(settings.get(key)?.dependsOn || settings.get(key)?.lockedBy));
  const keys = Object.keys(input).sort((a, b) => later(a) - later(b));
  for (const key of keys) {
    const setting = settings.get(key);
    if (!setting) { errors[key] = '不支援的設定項目。'; continue; }
    if (setting.readonly) { errors[key] = `這個項目只能用 ${setting.command ?? '指令'} 變更。`; continue; }
    const result = checkValue(setting, input[key], { ...context.current, ...patch }, context, textChannels, assignable);
    if ('error' in result) errors[key] = result.error;
    else patch[key] = result.value;
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  crossCheck(feature.id, patch, context, errors);
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, patch };
}

type Checked = { value: unknown } | { error: string };

function checkValue(
  setting: Setting, value: unknown, values: ModuleValues, context: ModuleValidationContext,
  textChannels: Set<string>, assignable: Set<string>,
): Checked {
  switch (setting.type) {
    case 'boolean':
      return typeof value === 'boolean' ? { value } : { error: '請選擇開啟或關閉。' };
    case 'text':
    case 'textarea': {
      if (typeof value !== 'string') return { error: '請輸入文字。' };
      const text = value.trim();
      if (setting.maxLength && text.length > setting.maxLength) return { error: `最多 ${setting.maxLength} 字，目前 ${text.length} 字。` };
      if (setting.required && !text) return { error: '這個項目不能留空。' };
      return { value: text };
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isInteger(value)) return { error: '請輸入整數。' };
      if ((setting.min !== undefined && value < setting.min) || (setting.max !== undefined && value > setting.max)) {
        return { error: `請輸入 ${setting.min ?? '−∞'} 到 ${setting.max ?? '∞'} 之間的數字。` };
      }
      return { value };
    }
    case 'select': {
      const choices = optionSetFor(setting, values, context.options).options.map((option) => option.value);
      if (value === null && !setting.required) return { value };
      return typeof value === 'string' && choices.includes(value) ? { value } : { error: '請從清單中選擇。' };
    }
    case 'channel':
      if (value === null) return setting.required ? { error: '請選擇頻道；這個頻道設定後無法清空。' } : { value };
      return isSnowflake(value) && textChannels.has(value) ? { value } : { error: '請選擇這個伺服器的文字頻道。' };
    case 'channels': {
      const limit = setting.max ?? LIST_LIMIT;
      if (!Array.isArray(value) || value.length > limit) return { error: `最多選擇 ${limit} 個頻道。` };
      if (!value.every((id) => isSnowflake(id) && textChannels.has(id))) return { error: '包含不存在或不是文字頻道的頻道。' };
      return { value: [...new Set(value as string[])] };
    }
    case 'role':
      if (value === null && !setting.required) return { value };
      return isSnowflake(value) && assignable.has(value) ? { value } : { error: '請選擇可以使用的身分組。' };
    case 'roles': {
      const limit = setting.max ?? LIST_LIMIT;
      if (!Array.isArray(value) || value.length > limit) return { error: `最多選擇 ${limit} 個身分組。` };
      // Saved roles stay valid even if they are no longer assignable: removing them is what addOnly forbids.
      const kept = new Set(setting.addOnly ? (context.current[setting.key] as string[] | null) ?? [] : []);
      if (!value.every((id) => isSnowflake(id) && (assignable.has(id) || kept.has(id)))) return { error: '包含不存在或無法使用的身分組。' };
      if ([...kept].some((id) => !value.includes(id))) return { error: `已加入的身分組無法移除（${setting.command ?? '指令'} 只能新增）。` };
      return { value: [...new Set(value as string[])] };
    }
    case 'channelMatrix': {
      const columns = setting.columns ?? [];
      if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: '資料格式不正確。' };
      const rows = value as Record<string, unknown>;
      for (const [id, row] of Object.entries(rows)) {
        if (!isSnowflake(id) || !textChannels.has(id)) return { error: '包含不存在或不是文字頻道的頻道。' };
        if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: '資料格式不正確。' };
        for (const [column, checked] of Object.entries(row)) {
          if (!columns.some((item) => item.key === column) || typeof checked !== 'boolean') return { error: '資料格式不正確。' };
        }
      }
      const current = (context.current[setting.key] as MatrixValue | null) ?? {};
      const changes: MatrixValue = {};
      for (const [id, row] of Object.entries(rows as MatrixValue)) {
        const changed = Object.entries(row).filter(([column, checked]) => checked !== (current[id]?.[column] ?? false));
        if (changed.length) changes[id] = Object.fromEntries(changed);
      }
      // Rows of channels blocked before and after this save: the command would be refused in them.
      if (setting.lockedBy) {
        const before = new Set((context.current[setting.lockedBy] as string[] | null) ?? []);
        const after = new Set((values[setting.lockedBy] as string[] | null) ?? []);
        if (Object.keys(changes).some((id) => before.has(id) && after.has(id))) {
          return { error: '隔離頻道的共同知識庫設定無法變更；請先解除隔離。' };
        }
      }
      return { value: changes };
    }
    default:
      return { error: '這個項目目前無法從後台設定。' };
  }
}

/** Rules that span settings; they mirror what the bot's commands refuse. */
function crossCheck(featureId: string, patch: ModuleValues, context: ModuleValidationContext, errors: Record<string, string>) {
  const merged = { ...context.current, ...patch };
  if (featureId === 'ai') {
    // Same as /ai model set: a new model starts from its default reasoning setting.
    if ('modelKey' in patch && patch.modelKey !== context.current.modelKey && !('thinkingMode' in patch)) {
      const fallback = context.options.thinkingMode?.byParent?.[String(patch.modelKey)]?.default;
      if (fallback) patch.thinkingMode = fallback;
    }
    // Same as /ai channel natural-add: a blocked channel cannot become a natural-conversation channel.
    const blocked = new Set(merged.blockedChannelIds as string[]);
    if ('naturalChannelIds' in patch && (patch.naturalChannelIds as string[]).some((id) => blocked.has(id))) {
      errors.naturalChannelIds = '隔離頻道不能開啟自然對話；請先解除隔離。';
    }
  }
  if (featureId === 'manufacture' && patch.autoUpdate === true && !merged.channelId) {
    errors.autoUpdate = '請先在頻道裡用 /manufacture setup 設定推薦頻道。';
  }
}
