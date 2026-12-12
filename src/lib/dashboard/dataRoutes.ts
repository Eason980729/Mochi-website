/**
 * Data tab operations (stage 5). Each entry is one slash command: the dashboard may only do what
 * the command does (spec §1), so every write names its command, and its input is checked here the
 * way the command checks it before the bot API is called. Server-side only.
 *
 * Permissions: every command below is `admin_only` in the bot (Discord Administrator, or a role
 * granted with /admin access), except /weapon search, which anyone may use. The dashboard only lets
 * in users who pass that same check (spec §3), and the bot checks the user again on each call.
 */
import type { Role } from './botApi';
import {
  LIVE_NAME_MAX, LIVE_PLATFORMS, LIVE_URL_MAX, LOTTERY_POOL_NAME_MAX, LOTTERY_PRIZE_NAME_MAX, LOTTERY_WEIGHT_MAX,
  REACTION_EMOJI_MAX, REACTION_LABEL_MAX, WEAPON_TYPES,
} from './data';

export type Method = 'GET' | 'POST' | 'DELETE';

export interface DataContext {
  roles: Role[];
}

type Checked = { body: Record<string, unknown> } | { errors: Record<string, string> };

export interface DataOperation {
  feature: string;
  method: Method;
  /** Path below /guilds/:guildId, as both the website route and the bot API use it. */
  pattern: RegExp;
  /** The slash command this reproduces. */
  command: string;
  /** Query parameters passed on to the bot (GET only). */
  query?: string[];
  /** Needs the role list to validate. */
  needsRoles?: boolean;
  validate?: (body: Record<string, unknown>, context: DataContext) => Checked;
}

const ID = '(\\d{1,20})';
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : null);

function check(rules: [key: string, error: string | null][], body: Record<string, unknown>): Checked {
  const errors = Object.fromEntries(rules.filter(([, error]) => error).map(([key, error]) => [key, error!]));
  return Object.keys(errors).length ? { errors } : { body };
}

export const operations: DataOperation[] = [
  // ---- reaction --------------------------------------------------------------------------------
  { feature: 'reaction', method: 'GET', pattern: /^\/reaction\/panels$/, command: '/reaction list' },
  {
    feature: 'reaction', method: 'POST', pattern: new RegExp(`^/reaction/panels/${ID}/mappings$`), command: '/reaction add', needsRoles: true,
    validate: (body, { roles }) => {
      const emoji = text(body.emoji);
      const label = text(body.label ?? '');
      const role = roles.find((item) => item.id === body.roleId);
      return check([
        ['emoji', !emoji ? '請輸入 emoji。' : emoji.length > REACTION_EMOJI_MAX ? `emoji 最多 ${REACTION_EMOJI_MAX} 字。` : null],
        // Same as the command: the bot must be able to give the role (Manage Roles, and above it).
        ['roleId', !role ? '請選擇身分組。' : !role.manageable ? 'Mochi 無法給予這個身分組：請確認 Mochi 有管理身分組權限，且 Mochi 的最高身分組高於它。' : null],
        ['label', label === null ? '請輸入文字。' : label.length > REACTION_LABEL_MAX ? `顯示文字最多 ${REACTION_LABEL_MAX} 字。` : null],
      ], { emoji, roleId: role?.id, label });
    },
  },
  { feature: 'reaction', method: 'DELETE', pattern: new RegExp(`^/reaction/panels/${ID}/mappings/([^/]{1,300})$`), command: '/reaction remove' },
  { feature: 'reaction', method: 'DELETE', pattern: new RegExp(`^/reaction/panels/${ID}$`), command: '/reaction delete' },

  // ---- live --------------------------------------------------------------------------------------
  { feature: 'live', method: 'GET', pattern: /^\/live\/streamers$/, command: '/live list' },
  {
    feature: 'live', method: 'POST', pattern: /^\/live\/streamers$/, command: '/live add',
    validate: (body) => {
      const name = text(body.name);
      const url = text(body.url);
      return check([
        ['platform', LIVE_PLATFORMS.includes(body.platform as never) ? null : '請選擇平台。'],
        ['name', !name ? '請輸入主播名稱。' : name.length > LIVE_NAME_MAX ? `名稱最多 ${LIVE_NAME_MAX} 字。` : null],
        // Same as the command: a full http(s) address.
        ['url', !url || !/^https?:\/\/\S+$/i.test(url) ? '請輸入完整直播頁或頻道網址。' : url.length > LIVE_URL_MAX ? `網址最多 ${LIVE_URL_MAX} 字。` : null],
      ], { platform: body.platform, name, url });
    },
  },
  { feature: 'live', method: 'DELETE', pattern: new RegExp(`^/live/streamers/${ID}$`), command: '/live remove' },
  { feature: 'live', method: 'POST', pattern: new RegExp(`^/live/streamers/${ID}/check$`), command: '/live test' },
  { feature: 'live', method: 'POST', pattern: new RegExp(`^/live/streamers/${ID}/notify$`), command: '/live notify' },

  // ---- lottery -----------------------------------------------------------------------------------
  { feature: 'lottery', method: 'GET', pattern: /^\/lottery$/, command: '/lottery pool list、/lottery info' },
  {
    feature: 'lottery', method: 'POST', pattern: /^\/lottery\/pools$/, command: '/lottery pool create',
    validate: (body) => {
      const name = text(body.name);
      return check([['name', !name ? '請輸入抽獎池名稱。' : name.length > LOTTERY_POOL_NAME_MAX ? `抽獎池名稱最多 ${LOTTERY_POOL_NAME_MAX} 個字元。` : null]], { name });
    },
  },
  { feature: 'lottery', method: 'DELETE', pattern: new RegExp(`^/lottery/pools/${ID}$`), command: '/lottery pool delete' },
  {
    feature: 'lottery', method: 'POST', pattern: new RegExp(`^/lottery/pools/${ID}/prizes$`), command: '/lottery pool manage（新增獎項）',
    validate: (body) => {
      const name = text(body.name);
      const weight = body.weight;
      return check([
        ['name', !name ? '請輸入獎項名稱。' : name.length > LOTTERY_PRIZE_NAME_MAX ? `獎項名稱最多 ${LOTTERY_PRIZE_NAME_MAX} 字。` : null],
        ['weight', typeof weight !== 'number' || !Number.isInteger(weight) || weight < 1 || weight > LOTTERY_WEIGHT_MAX ? `權重請輸入 1 到 ${LOTTERY_WEIGHT_MAX} 的整數。` : null],
      ], { name, weight });
    },
  },
  { feature: 'lottery', method: 'DELETE', pattern: new RegExp(`^/lottery/pools/${ID}/prizes/${ID}$`), command: '/lottery pool manage（移除獎項）' },
  { feature: 'lottery', method: 'GET', pattern: new RegExp(`^/lottery/sessions/${ID}/records$`), command: '/lottery records', query: ['page'] },
  { feature: 'lottery', method: 'POST', pattern: new RegExp(`^/lottery/sessions/${ID}/stop$`), command: '/lottery stop' },

  // ---- weapon ------------------------------------------------------------------------------------
  {
    feature: 'weapon', method: 'GET', pattern: /^\/weapon\/codes$/, command: '/weapon search', query: ['q', 'type', 'page'],
  },
];

/** Query values are checked too: free text is capped, the type must be one of the bot's. */
export function cleanQuery(operation: DataOperation, search: URLSearchParams) {
  const query = new URLSearchParams();
  for (const key of operation.query ?? []) {
    const value = search.get(key)?.trim();
    if (!value) continue;
    if (key === 'page' && /^\d{1,5}$/.test(value)) query.set(key, value);
    if (key === 'q') query.set(key, value.slice(0, 50));
    if (key === 'type' && WEAPON_TYPES.includes(value as never)) query.set(key, value);
  }
  return query;
}

export function findOperation(method: string, path: string) {
  return operations.find((operation) => operation.method === method && operation.pattern.test(path));
}
