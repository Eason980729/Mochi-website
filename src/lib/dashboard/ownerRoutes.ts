/**
 * The owner panel's operations (spec §6 Owner, §7). Each one is a slash command (or, for the
 * presence panel's 立即顯示, the bot's own fixed-panel button). The middleware lets only the
 * owner reach /api/owner; the bot checks again. Server-side only.
 */
import {
  ACTIVITY_TYPES, PRESENCE_INTERVAL_MAX, PRESENCE_INTERVAL_MIN, PRESENCE_STATUSES, PRESENCE_TEXT_MAX, STREAM_URL_PATTERN,
} from './owner';

export type OwnerMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Checked = { body: Record<string, unknown> } | { errors: Record<string, string> };
export interface OwnerOperation {
  method: OwnerMethod;
  /** Path below /owner, as both the website route and the bot API use it. */
  pattern: RegExp;
  command: string;
  validate?: (body: Record<string, unknown>) => Checked;
}

const ID = '\\d{1,20}';
function check(rules: [key: string, error: string | null][], body: Record<string, unknown>): Checked {
  const errors = Object.fromEntries(rules.filter(([, error]) => error).map(([key, error]) => [key, error!]));
  return Object.keys(errors).length ? { errors } : { body };
}
/** /presence add and edit: the same fields and rules as models.py validate_entry. */
function entryRules(body: Record<string, unknown>, partial: boolean): Checked {
  const has = (key: string) => body[key] !== undefined;
  const type = String(body.type ?? '');
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  const clean: Record<string, unknown> = {};
  const rules: [string, string | null][] = [];
  if (!partial || has('type')) { rules.push(['type', (ACTIVITY_TYPES as readonly string[]).includes(type) ? null : '請選擇活動類型。']); clean.type = type; }
  if (!partial || has('text')) {
    rules.push(['text', !text ? '狀態文字不可為空白。' : text.length > PRESENCE_TEXT_MAX ? `狀態文字最多 ${PRESENCE_TEXT_MAX} 字。` : null]);
    clean.text = text;
  }
  if (!partial || has('url') || type === 'streaming') {
    rules.push(['url', type === 'streaming' && !STREAM_URL_PATTERN.test(url) ? '直播中需要填寫 Twitch 或 YouTube 的 https 網址。' : null]);
    clean.url = url || null;
  }
  if (has('enabled')) { rules.push(['enabled', typeof body.enabled === 'boolean' ? null : '請選擇啟用或停用。']); clean.enabled = body.enabled; }
  return check(rules, clean);
}

export const ownerOperations: OwnerOperation[] = [
  { method: 'GET', pattern: /^\/scope$/, command: '/scope' },
  {
    method: 'PUT', pattern: /^\/scope\/[a-z0-9_-]{1,32}$/, command: '/scope 設定／追加／移除／解除全部 Guild',
    validate: (body) => {
      const action = String(body.action);
      const ids = Array.isArray(body.guildIds) ? body.guildIds.map(String) : null;
      return check([
        ['action', ['set', 'add', 'remove', 'clear'].includes(action) ? null : '請選擇操作。'],
        ['guildIds', action === 'clear' ? null : !ids || !ids.every((id) => /^\d{17,20}$/.test(id)) ? '伺服器 ID 格式不正確。'
          : (action === 'add' || action === 'remove') && !ids.length ? '請選擇伺服器。' : null],
      ], { action, guildIds: action === 'clear' ? [] : ids });
    },
  },
  { method: 'GET', pattern: /^\/system$/, command: '/system' },
  { method: 'GET', pattern: /^\/system\/panel$/, command: '/system-panel 查看狀態' },
  { method: 'DELETE', pattern: /^\/system\/panel$/, command: '/system-panel 移除' },
  { method: 'GET', pattern: /^\/manufacture\/auth$/, command: '/manufacture auth status' },
  { method: 'POST', pattern: /^\/manufacture\/auth\/verify$/, command: '/manufacture auth status check_now:True' },
  { method: 'GET', pattern: /^\/presence$/, command: '/presence list' },
  {
    method: 'PUT', pattern: /^\/presence\/status$/, command: '/presence status',
    validate: (body) => check([['status', (PRESENCE_STATUSES as readonly string[]).includes(String(body.status)) ? null : '未知的在線狀態。']], { status: body.status }),
  },
  {
    method: 'PUT', pattern: /^\/presence\/rotation$/, command: '/presence rotation',
    validate: (body) => {
      const clean: Record<string, unknown> = {};
      if (typeof body.enabled === 'boolean') clean.enabled = body.enabled;
      if (body.interval !== undefined) clean.interval = body.interval;
      const interval = body.interval;
      return check([
        ['enabled', body.enabled === undefined && interval === undefined ? '請至少指定 enabled 或 interval。' : null],
        ['interval', interval === undefined || (Number.isInteger(interval) && (interval as number) >= PRESENCE_INTERVAL_MIN && (interval as number) <= PRESENCE_INTERVAL_MAX)
          ? null : `輪播間隔需介於 ${PRESENCE_INTERVAL_MIN} 到 ${PRESENCE_INTERVAL_MAX} 秒之間。`],
      ], clean);
    },
  },
  { method: 'POST', pattern: /^\/presence\/entries$/, command: '/presence add', validate: (body) => entryRules(body, false) },
  { method: 'PATCH', pattern: new RegExp(`^/presence/entries/${ID}$`), command: '/presence edit', validate: (body) => entryRules(body, true) },
  { method: 'DELETE', pattern: new RegExp(`^/presence/entries/${ID}$`), command: '/presence remove' },
  { method: 'POST', pattern: new RegExp(`^/presence/entries/${ID}/show$`), command: '狀態固定面板的「立即顯示」' },
  { method: 'POST', pattern: /^\/presence\/next$/, command: '/presence next' },
  { method: 'GET', pattern: /^\/presence\/panel$/, command: '/presence panel 查看狀態' },
  { method: 'DELETE', pattern: /^\/presence\/panel$/, command: '/presence panel 移除' },
];

export const findOwnerOperation = (method: string, path: string) =>
  ownerOperations.find((operation) => operation.method === method && operation.pattern.test(path));
