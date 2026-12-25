/**
 * Data tab operations (stage 5). Each entry is one slash command: the dashboard may only do what
 * the command does (spec §1), so every write names its command, and its input is checked here the
 * way the command checks it before the bot API is called. Server-side only.
 *
 * Permissions: every command below is `admin_only` in the bot (Discord Administrator, or a role
 * granted with /admin access), except /weapon search (anyone) and /ticket-v2 close (admins, or that
 * button's support roles), /customer query (anyone). Wallet is read-only and admin_only like /wallet history. The dashboard only lets in users who pass admin_only (spec §3), so no
 * operation is looser than its command, and the bot checks the user again on each call.
 */
import type { Channel, Role } from './botApi';
import { TEXT_CHANNEL_TYPES } from './settings';
import {
  LIVE_NAME_MAX, LIVE_PLATFORMS, LIVE_URL_MAX, LOTTERY_POOL_NAME_MAX, LOTTERY_PRIZE_NAME_MAX, LOTTERY_WEIGHT_MAX,
  REACTION_EMOJI_MAX, REACTION_LABEL_MAX, WEAPON_TYPES, CHANNEL_NAME_MAX, normalizeName,
  TICKET_V2_BUTTON_NAME_MAX, TICKET_V2_FIELD_NAME_MAX, TICKET_V2_MODES, TICKET_V2_STYLES,
  CUSTOMER_ALIAS_MAX, CUSTOMER_AMOUNT_MAX, CUSTOMER_REASON_MAX, displayCustomerName, GIVEAWAY_LIMITS, GIVEAWAY_STATUS_LABELS, RATING_INVITE_MAX,
} from './data';

export type Method = 'GET' | 'POST' | 'DELETE';

export interface DataContext {
  roles: Role[];
  channels: Channel[];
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
  /** Values the "status" query parameter may take (default: open, closed). */
  statuses?: string[];
  /** Needs the role list to validate. */
  needsRoles?: boolean;
  /** Needs the channel list to validate. */
  needsChannels?: boolean;
  /** Answers with a file download instead of JSON. */
  file?: boolean;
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

  // ---- wallet — read-only; /wallet add and /wallet deduct stay commands (spec §6) ------------
  { feature: 'wallet', method: 'GET', pattern: /^\/wallet\/balances$/, command: '/wallet history（列出全部成員的餘額）', query: ['q', 'page'] },
  { feature: 'wallet', method: 'GET', pattern: new RegExp(`^/wallet/members/${ID}/transactions$`), command: '/wallet history', query: ['page'] },

  // ---- giveaway — admin_only like its commands; unrelated to lottery (spec §6) ------------------
  { feature: 'giveaway', method: 'GET', pattern: /^\/giveaway\/giveaways$/, command: '/giveaway list（列出全部）', query: ['q', 'status', 'page'], statuses: Object.keys(GIVEAWAY_STATUS_LABELS) },
  { feature: 'giveaway', method: 'GET', pattern: new RegExp(`^/giveaway/giveaways/${ID}$`), command: '/giveaway info' },
  { feature: 'giveaway', method: 'GET', pattern: new RegExp(`^/giveaway/giveaways/${ID}/tickets$`), command: '/giveaway tickets', query: ['q', 'page'] },
  { feature: 'giveaway', method: 'POST', pattern: new RegExp(`^/giveaway/giveaways/${ID}/cancel$`), command: '/giveaway cancel', validate: () => ({ body: {} }) },
  {
    // The status the user confirmed: a first draw needs "scheduled", a retry "drawing" (no confirmation in the command).
    feature: 'giveaway', method: 'POST', pattern: new RegExp(`^/giveaway/giveaways/${ID}/draw$`), command: '/giveaway end',
    validate: (body) => check([['retry', typeof body.retry === 'boolean' ? null : '請重新整理後再試一次。']], { retry: body.retry }),
  },

  {
    // Only the given fields change, as with the command's options; the picture stays a command.
    feature: 'giveaway', method: 'POST', pattern: new RegExp(`^/giveaway/giveaways/${ID}/edit$`), command: '/giveaway edit', needsRoles: true,
    validate: (body, { roles }) => giveawayEditCheck(body, roles),
  },
  {
    feature: 'giveaway', method: 'POST', pattern: new RegExp(`^/giveaway/giveaways/${ID}/reroll$`), command: '/giveaway reroll',
    validate: (body) => {
      const id = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;
      const { prizeId, scope, winnerIds, allowFewer } = body;
      const valid = id(prizeId) && (scope === 'winner' || scope === 'prize') && typeof allowFewer === 'boolean'
        && Array.isArray(winnerIds) && winnerIds.length <= GIVEAWAY_LIMITS.totalSlots && winnerIds.every(id) && (scope === 'prize' || winnerIds.length === 1);
      return check([['winnerIds', valid ? null : '請重新整理後再試一次。']], { prizeId, scope, winnerIds, allowFewer });
    },
  },

  // ---- rating — /rating view names anonymous reviewers to admins only, and only they get in here ----
  { feature: 'rating', method: 'GET', pattern: /^\/rating\/companions$/, command: '/rating rank（列出全部陪玩）', query: ['q', 'status', 'page'], statuses: ['active', 'inactive'] },
  { feature: 'rating', method: 'GET', pattern: new RegExp(`^/rating/companions/${ID}/reviews$`), command: '/rating view', query: ['page'] },
  { feature: 'rating', method: 'DELETE', pattern: new RegExp(`^/rating/reviews/${ID}$`), command: '/rating remove' },
  { feature: 'rating', method: 'GET', pattern: /^\/rating\/invite-text$/, command: '/rating invite_text（目前的文字）' },
  {
    feature: 'rating', method: 'POST', pattern: /^\/rating\/invite-text$/, command: '/rating invite_text',
    validate: (input) => {
      const body = input.body === null ? '' : text(input.body); // null or empty: back to the default
      return check([['body', body === null ? '請輸入文字。' : body.length > RATING_INVITE_MAX ? `說明文字最多 ${RATING_INVITE_MAX} 字。` : null]], { body: body || null });
    },
  },

  // ---- ticket (v1) — its own paths and data, nothing shared with ticket-v2 ---------------------
  { feature: 'ticket', method: 'GET', pattern: /^\/ticket\/tickets$/, command: '/ticket csv（依編號或使用者查詢）', query: ['q', 'status', 'page'] },
  { feature: 'ticket', method: 'GET', pattern: new RegExp(`^/ticket/tickets/${ID}/csv$`), command: '/ticket csv', file: true },
  { feature: 'ticket', method: 'POST', pattern: new RegExp(`^/ticket/tickets/${ID}/rename$`), command: '/ticket rename', validate: (body) => renameCheck(body) },
  { feature: 'ticket', method: 'POST', pattern: new RegExp(`^/ticket/tickets/${ID}/close$`), command: '/ticket close' },

  // ---- ticket-v2 — its own paths and data, nothing shared with ticket v1 ------------------------
  { feature: 'ticket-v2', method: 'GET', pattern: /^\/ticket-v2\/buttons$/, command: '/ticket-v2 button-add 等的現況' },
  {
    feature: 'ticket-v2', method: 'POST', pattern: /^\/ticket-v2\/buttons$/, command: '/ticket-v2 button-add',
    validate: (body) => {
      const name = normalizeName(String(body.name ?? ''));
      const style = body.style ?? 'secondary';
      return check([
        ['name', !name ? '請輸入有效的按鈕名稱。' : name.length > TICKET_V2_BUTTON_NAME_MAX ? `按鈕名稱最多 ${TICKET_V2_BUTTON_NAME_MAX} 字。` : null],
        ['mode', Object.hasOwn(TICKET_V2_MODES, String(body.mode)) ? null : '請選擇開單方式。'],
        ['style', Object.hasOwn(TICKET_V2_STYLES, String(style)) ? null : '請選擇按鈕顏色。'],
      ], { name, mode: body.mode, style });
    },
  },
  {
    feature: 'ticket-v2', method: 'POST', pattern: new RegExp(`^/ticket-v2/buttons/${ID}/style$`), command: '/ticket-v2 button-style',
    validate: (body) => check([['style', Object.hasOwn(TICKET_V2_STYLES, String(body.style)) ? null : '請選擇按鈕顏色。']], { style: body.style }),
  },
  { feature: 'ticket-v2', method: 'DELETE', pattern: new RegExp(`^/ticket-v2/buttons/${ID}$`), command: '/ticket-v2 button-remove' },
  {
    feature: 'ticket-v2', method: 'POST', pattern: new RegExp(`^/ticket-v2/buttons/${ID}/fields$`), command: '/ticket-v2 field-add',
    validate: (body) => {
      const name = normalizeName(String(body.name ?? ''));
      return check([['name', !name ? '請輸入有效的欄位名稱。' : name.length > TICKET_V2_FIELD_NAME_MAX ? `欄位名稱最多 ${TICKET_V2_FIELD_NAME_MAX} 字。` : null]], { name });
    },
  },
  { feature: 'ticket-v2', method: 'DELETE', pattern: new RegExp(`^/ticket-v2/buttons/${ID}/fields/${ID}$`), command: '/ticket-v2 field-remove' },
  {
    feature: 'ticket-v2', method: 'POST', pattern: new RegExp(`^/ticket-v2/buttons/${ID}/roles$`), command: '/ticket-v2 role-add', needsRoles: true,
    // The command takes any role; @everyone is left out here, which is stricter, never looser.
    validate: (body, { roles }) => {
      const role = roles.find((item) => item.id === body.roleId && item.position > 0);
      return check([['roleId', role ? null : '請選擇身分組。']], { roleId: role?.id });
    },
  },
  { feature: 'ticket-v2', method: 'DELETE', pattern: new RegExp(`^/ticket-v2/buttons/${ID}/roles/${ID}$`), command: '/ticket-v2 role-remove' },
  { feature: 'ticket-v2', method: 'GET', pattern: /^\/ticket-v2\/tickets$/, command: '/ticket-v2 csv（依編號或使用者查詢）', query: ['q', 'status', 'page'] },
  { feature: 'ticket-v2', method: 'GET', pattern: new RegExp(`^/ticket-v2/tickets/${ID}/csv$`), command: '/ticket-v2 csv', file: true },
  { feature: 'ticket-v2', method: 'POST', pattern: new RegExp(`^/ticket-v2/tickets/${ID}/rename$`), command: '/ticket-v2 rename', validate: (body) => renameCheck(body) },
  { feature: 'ticket-v2', method: 'POST', pattern: new RegExp(`^/ticket-v2/tickets/${ID}/close$`), command: '/ticket-v2 close' },

  // ---- customer --------------------------------------------------------------------------------
  { feature: 'customer', method: 'GET', pattern: /^\/customer\/customers$/, command: '/customer query（列出全部）', query: ['q', 'page'] },
  { feature: 'customer', method: 'GET', pattern: new RegExp(`^/customer/customers/${ID}$`), command: '/customer query' },
  { feature: 'customer', method: 'GET', pattern: new RegExp(`^/customer/customers/${ID}/activities$`), command: '/customer query → 展開', query: ['page'] },
  {
    feature: 'customer', method: 'POST', pattern: new RegExp(`^/customer/customers/${ID}/adjust$`), command: '/customer adjust',
    validate: (body) => {
      const amount = body.amount;
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      const operation = String(body.operation);
      const whole = typeof amount === 'number' && Number.isInteger(amount);
      return check([
        ['operation', ['add', 'deduct', 'set'].includes(operation) ? null : '請選擇調整方式。'],
        // Same rules as the bot: a non-negative whole number; adding or deducting needs more than 0.
        ['amount', !whole || amount < 0 || amount > CUSTOMER_AMOUNT_MAX ? '金額必須是可儲存的非負整數'
          : operation !== 'set' && amount === 0 ? '添加或扣除的金額必須大於 0' : null],
        ['reason', reason.length > CUSTOMER_REASON_MAX ? `備註不可超過 ${CUSTOMER_REASON_MAX} 個字` : null],
      ], { operation, amount, reason: reason || null });
    },
  },
  {
    feature: 'customer', method: 'POST', pattern: new RegExp(`^/customer/customers/${ID}/rebind$`), command: '/customer rebind',
    validate: (body) => check([['userId', /^\d{17,20}$/.test(String(body.userId)) ? null : '請選擇 Discord 成員。']], { userId: String(body.userId) }),
  },
  {
    feature: 'customer', method: 'POST', pattern: new RegExp(`^/customer/customers/${ID}/aliases$`), command: '/customer alias',
    validate: (body) => {
      const alias = displayCustomerName(String(body.alias ?? ''));
      return check([['alias', !alias ? '請輸入別名。' : alias.length > CUSTOMER_ALIAS_MAX ? `別名最多 ${CUSTOMER_ALIAS_MAX} 字。` : null]], { alias });
    },
  },
  {
    feature: 'customer', method: 'POST', pattern: new RegExp(`^/customer/customers/${ID}/merge$`), command: '/customer merge',
    validate: (body) => check([['sourceId', Number.isInteger(body.sourceId) ? null : '請選擇要併入的客戶。']], { sourceId: body.sourceId }),
  },
  { feature: 'customer', method: 'GET', pattern: /^\/customer\/members$/, command: '成員選單（指令裡的 Discord 成員選擇器）', query: ['q'] },
  { feature: 'customer', method: 'POST', pattern: /^\/customer\/links\/refresh$/, command: '/customer links' },
  { feature: 'customer', method: 'POST', pattern: /^\/customer\/links\/confirm-all$/, command: '/customer links → 全部確認高可信配對' },
  {
    feature: 'customer', method: 'POST', pattern: new RegExp(`^/customer/links/${ID}/link$`), command: '/customer links → 確認／選擇成員',
    validate: (body) => check([['userId', /^\d{17,20}$/.test(String(body.userId)) ? null : '請選擇 Discord 成員。']], { userId: String(body.userId) }),
  },
  { feature: 'customer', method: 'POST', pattern: new RegExp(`^/customer/links/${ID}/skip$`), command: '/customer links → 跳過' },
  { feature: 'customer', method: 'GET', pattern: /^\/customer\/errors$/, command: '/customer errors（列出全部）', query: ['page'] },
  { feature: 'customer', method: 'POST', pattern: new RegExp(`^/customer/messages/${ID}/retry$`), command: '/customer retry' },
  { feature: 'customer', method: 'GET', pattern: /^\/customer\/import$/, command: '/customer import-history（目前的匯入）' },
  { feature: 'customer', method: 'GET', pattern: /^\/customer\/import\/[0-9a-f]{32}$/, command: '/customer import-history（進度）' },
  {
    feature: 'customer', method: 'POST', pattern: /^\/customer\/import$/, command: '/customer import-history', needsChannels: true,
    validate: (body, { channels }) => check([
      ['channelId', textChannel(channels, body.channelId) ? null : '請選擇文字頻道。'],
      ['dryRun', typeof body.dryRun === 'boolean' ? null : '請選擇是否只預覽。'],
    ], { channelId: body.channelId, dryRun: body.dryRun }),
  },
  { feature: 'customer', method: 'GET', pattern: /^\/customer\/clear-preview$/, command: '/customer clear-data（預覽）', query: ['channelId'] },
  {
    feature: 'customer', method: 'POST', pattern: /^\/customer\/clear$/, command: '/customer clear-data', needsChannels: true,
    validate: (body, { channels }) => check([['channelId', textChannel(channels, body.channelId) ? null : '請選擇文字頻道。']], { channelId: body.channelId }),
  },
];

/** The commands take a discord.TextChannel: text and announcement channels. */
const textChannel = (channels: Channel[], id: unknown) => channels.some((channel) => channel.id === id && TEXT_CHANNEL_TYPES.includes(channel.type));

/** /giveaway edit: the rules of its options, end time and prize form. The bot checks them again, with the giveaway's kind. */
function giveawayEditCheck(input: Record<string, unknown>, roles: Role[]): Checked {
  const body: Record<string, unknown> = {};
  const rules: [string, string | null][] = [];
  const whole = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;
  const limits = GIVEAWAY_LIMITS;
  if ('title' in input) {
    const title = body.title = text(input.title);
    rules.push(['title', !title ? '請輸入名稱。' : title.length > limits.title ? `名稱最多 ${limits.title} 字。` : null]);
  }
  if ('endAt' in input) {
    const value = body.endAt = typeof input.endAt === 'string' ? input.endAt : '';
    const left = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(value) ? Date.parse(value) - Date.now() : NaN;
    rules.push(['endAt', Number.isNaN(left) ? '請輸入結束時間。' : left <= 0 ? '結束時間必須在未來。'
      : left > limits.days * 86_400_000 ? `結束時間最多只能設定在 ${limits.days} 天內。` : null]);
  }
  if ('winners' in input) {
    body.winners = input.winners;
    rules.push(['winners', whole(input.winners, limits.winners) ? null : `中獎人數請輸入 1 到 ${limits.winners} 的整數。`]);
  }
  if ('note' in input) {
    const note = input.note === null ? '' : text(input.note);
    body.note = note || null;
    rules.push(['note', note === null ? '請輸入文字。' : note.length > limits.note ? `說明最多 ${limits.note} 字。` : null]);
  }
  if ('eligibleRoleId' in input) {
    body.eligibleRoleId = input.eligibleRoleId; // null: no restriction, what the command stores for @everyone
    rules.push(['eligibleRoleId', input.eligibleRoleId === null || roles.some((role) => role.id === input.eligibleRoleId && role.position > 0) ? null : '請選擇身分組。']);
  }
  if ('prizes' in input) {
    const list = (Array.isArray(input.prizes) ? input.prizes : []).map((item) => ({ name: text(item?.name) ?? '', slots: item?.slots as unknown }));
    body.prizes = list;
    const names = list.map((prize) => prize.name);
    rules.push(['prizes', !list.length ? '請至少輸入一個獎項。' : list.length > limits.prizes ? `獎項最多 ${limits.prizes} 個。`
      : names.some((name) => !name || name.length > limits.prizeName) ? `每個獎項都要有名稱，最多 ${limits.prizeName} 字。`
      : new Set(names).size !== names.length ? '獎項名稱不能重複。'
      : !list.every((prize) => whole(prize.slots, limits.slots)) ? `每個獎項的名額請輸入 1 到 ${limits.slots} 的整數。`
      : list.reduce((sum, prize) => sum + (prize.slots as number), 0) > limits.totalSlots ? `所有獎項的名額合計最多 ${limits.totalSlots} 名。` : null]);
  }
  if (!rules.length) rules.push(['form', '沒有要修改的內容。']);
  return check(rules, body);
}

/** /ticket rename and /ticket-v2 rename: a name without the ticket number (the bot adds it). */
function renameCheck(body: Record<string, unknown>): Checked {
  const name = normalizeName(String(body.name ?? ''));
  return check([['name', !name ? '請輸入有效的頻道名稱。' : name.length > CHANNEL_NAME_MAX ? `頻道名稱最多 ${CHANNEL_NAME_MAX} 字。` : null]], { name });
}

/** Query values are checked too: free text is capped, the type must be one of the bot's. */
export function cleanQuery(operation: DataOperation, search: URLSearchParams) {
  const query = new URLSearchParams();
  for (const key of operation.query ?? []) {
    const value = search.get(key)?.trim();
    if (!value) continue;
    if (key === 'page' && /^\d{1,5}$/.test(value) && Number(value) > 0) query.set(key, value);
    if (key === 'q') query.set(key, value.slice(0, 50));
    if (key === 'type' && WEAPON_TYPES.includes(value as never)) query.set(key, value);
    if (key === 'status' && (operation.statuses ?? ['open', 'closed']).includes(value)) query.set(key, value);
    if (key === 'channelId' && /^\d{17,20}$/.test(value)) query.set(key, value);
  }
  return query;
}

export function findOperation(method: string, path: string) {
  return operations.find((operation) => operation.method === method && operation.pattern.test(path));
}
