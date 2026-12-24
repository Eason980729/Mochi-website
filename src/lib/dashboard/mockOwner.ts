/**
 * Mock of the bot's owner API (/owner/...): /scope, /system, /system-panel, /presence and
 * /manufacture auth status. Each operation follows the bot's rules, refusals included.
 * Server-side only.
 */
import { BotApiError } from './botApiError';
import {
  PRESENCE_MAX_ENTRIES, PRESENCE_STATUSES, SCOPE_POLICIES, renderPresence, scopeUpdate, validatePresenceEntry,
  type AuthSnapshot, type BotGuild, type PanelState, type PresenceEntry, type PresenceState, type PresenceStatus,
  type ScopeAction, type ScopeCategory, type ScopeOverview, type ScopeResult, type ScopeSync, type ScopeTarget, type SystemSnapshot,
} from './owner';

const refuse = (reason: string, status = 400) => new BotApiError(reason, status, reason);
const BACKEND_GUILD_ID = '100000000000000009';

/** What the mock Discord side lends the owner mock: the bot's guilds and the feature bindings. */
export interface ScopeHost {
  guilds: BotGuild[];
  /** Keep the dashboard's mock guild features in step with a binding. */
  setBound: (identifier: string, guildIds: string[]) => void;
  bound: (identifier: string) => string[];
}

// ---- /scope ----
/** Root commands per Cog folder in the bot (cogs/<category>/…). */
const TARGETS: [ScopeCategory, string, string][] = [
  ['global', 'admin', 'cogs.global.admin'], ['global', 'delta', 'cogs.global.delta_password'], ['global', 'reaction', 'cogs.global.reaction_roles'],
  ['global', 'welcome', 'cogs.global.welcome'],
  ['optional', 'ai', 'cogs.optional.ai_chat'], ['optional', 'manufacture', 'cogs.optional.delta_manufacture'], ['optional', 'music', 'cogs.optional.music'],
  ['optional', 'ticket-v2', 'cogs.optional.ticket_v2'], ['optional', 'valo', 'cogs.optional.valorant'],
  ['optional', 'giveaway', 'cogs.optional.giveaway'],
  ['custom', 'customer', 'cogs.custom.customer_stats'], ['custom', 'live', 'cogs.custom.live_notifications'], ['custom', 'lottery', 'cogs.custom.lottery'],
  ['custom', 'rating', 'cogs.custom.rating'],
  ['custom', 'ticket', 'cogs.custom.ticket'], ['custom', 'weapon', 'cogs.custom.weapon_codes'],
  ['custom', 'wallet', 'cogs.custom.wallet'],
  ['owner', 'presence', 'cogs.owner.presence'], ['owner', 'scope', 'cogs.owner.owner_tools'], ['owner', 'system', 'cogs.owner.owner_tools'],
  ['owner', 'system-panel', 'cogs.owner.owner_tools'],
];
/** A guild the bot has left that a binding still names (the bot refuses to save it again). */
const LEFT_GUILD = '100000000000000077';
let scopes: Map<string, string[]> | null = null;
function scopeState(host: ScopeHost) {
  if (!scopes) {
    scopes = new Map(TARGETS.filter(([category]) => SCOPE_POLICIES[category].bindable).map(([, id]) => [id, host.bound(id)]));
    scopes.set('valo', [...(scopes.get('valo') ?? []), LEFT_GUILD]);
  }
  return scopes;
}
const target = (host: ScopeHost, identifier: string): ScopeTarget => {
  const found = TARGETS.find(([, id]) => id === identifier);
  if (!found) throw refuse(`未知功能：\`${identifier}\``, 404);
  const [category, id, module] = found;
  return { identifier: id, displayName: `/${id}`, module, category, guildIds: scopeState(host).get(id) ?? [] };
};

/**
 * Discord allows about 200 command creates a day per application; the mock runs out after 4
 * syncs in 10 minutes so the dashboard's rate-limit message can be tried.
 */
const SYNC_LIMIT = 4;
/** /music's sync always fails globally in the mock (no HTTP response), so the 502 path can be tried. */
const GLOBAL_FAILURE_TARGET = 'music';
const SYNC_WINDOW_MS = 10 * 60_000;
const syncs: number[] = [];
function sync(identifier: string, previous: string[], next: string[]): ScopeSync {
  const now = Date.now();
  // The bot syncs each affected guild after the global sync; when the global sync fails it tries none.
  const affected = [...new Set([...previous, ...next])];
  while (syncs.length && now - syncs[0] > SYNC_WINDOW_MS) syncs.shift();
  if (syncs.length >= SYNC_LIMIT) {
    const retryAfter = Math.ceil((SYNC_WINDOW_MS - (now - syncs[0])) / 1000);
    return { rootCommands: null, error: 'Discord 限制了斜線指令的同步次數（429 Too Many Requests）。', rateLimited: true, retryAfter, failedGuilds: [], skippedGuilds: affected };
  }
  syncs.push(now);
  if (identifier === GLOBAL_FAILURE_TARGET) {
    return { rootCommands: null, error: 'Cannot connect to host discord.com:443', rateLimited: false, retryAfter: null, failedGuilds: [], skippedGuilds: affected };
  }
  // Guild 讀書會 has lost the applications.commands scope in the mock, so its guild sync fails.
  const failedGuilds = affected.filter((id) => id === '100000000000000003')
    .map((guildId) => ({ guildId, error: '403 Forbidden (error code: 50001): Missing Access', rateLimited: false, retryAfter: null }));
  return { rootCommands: 17, error: null, rateLimited: false, retryAfter: null, failedGuilds, skippedGuilds: [] };
}

// ---- /system ----
function systemSnapshot(): SystemSnapshot {
  const now = Date.now();
  const wave = (base: number, swing: number, period: number) => base + swing * Math.sin(now / period);
  const iso = (secondsAgo: number) => new Date(now - secondsAgo * 1000).toISOString();
  const GiB = 1024 ** 3;
  const usage = (used: number, total: number) => ({ used, total, percent: (100 * used) / total });
  const io = (rate: number, total: number) => ({ read: total, write: total * 0.4, readRate: rate, writeRate: rate * 0.3 });
  return {
    host: {
      sampledAt: iso(2), error: null, cpuCount: 8, cpuPercent: wave(34, 20, 7000), temperature: wave(52, 6, 9000),
      ram: usage(11.6 * GiB, 15.5 * GiB), swap: usage(0.4 * GiB, 4 * GiB),
      disks: [{ path: '/', usage: usage(41 * GiB, 98 * GiB) }, { path: '/data', usage: usage(870 * GiB, 931 * GiB) }],
      network: { name: 'enp3s0', io: io(wave(310_000, 200_000, 5000), 0) },
      diskIo: [{ name: 'sda', io: io(wave(90_000, 60_000, 4000), 0) }, { name: 'sdb', io: io(1_200, 0, ) }],
      load: [1.42, 1.18, 0.97], uptime: 1_234_567,
    },
    process: {
      sampledAt: iso(2), error: null, pid: 4242, cpuPercent: wave(12, 6, 6000), rss: 612 * 1024 ** 2, threads: 23, fds: 87,
      io: io(4_096, 3.2 * GiB), uptime: 345_678, ffmpeg: { count: 1, cpuPercent: 3.4, rss: 48 * 1024 ** 2 },
    },
    containers: [
      { name: 'custom-dc-bot-search-searxng-1', sampledAt: iso(6), error: null, status: 'running', health: 'healthy', cpuPercent: 0.6,
        memory: usage(182 * 1024 ** 2, 15.5 * GiB), network: io(1_800, 2.1 * GiB), blockIo: io(0, 520 * 1024 ** 2), restarts: 0, uptime: 990_000 },
      { name: 'custom-dc-bot-ai-postgres', sampledAt: iso(40), error: 'Docker 統計讀取逾時，顯示上一次的數據', status: 'running', health: 'healthy', cpuPercent: 1.9,
        memory: usage(1.4 * GiB, 2 * GiB), network: io(600, 0.8 * GiB), blockIo: io(12_000, 14 * GiB), restarts: 1, uptime: 86_000 },
    ],
    loopLag: { sampledAt: iso(1), latestMs: 1.8, p95Ms: 6.4, maxMs: 21.7, samples: 60 },
  };
}
/** panel.py: state of the fixed /system-panel message. */
let systemPanel: { status: 'active' | 'disabled'; channelId: string | null; messageId: string | null } =
  { status: 'active', channelId: '300000000000000901', messageId: '900000000000000101' };
function systemPanelState(): PanelState {
  const link = systemPanel.messageId ? `https://discord.com/channels/${BACKEND_GUILD_ID}/${systemPanel.channelId}/${systemPanel.messageId}` : 'N/A';
  const active = systemPanel.status === 'active';
  return { exists: active, message: `狀態：${active ? '運作中' : '已停用'}\n啟用：${active ? '是' : '否'}\n頁面：主機 · 模式：Emoji\n訊息：${link}` };
}

// ---- /manufacture auth status ----
let auth: Omit<AuthSnapshot, 'checkedNow'> = {
  status: 'UNVERIFIED', lastResult: 'VALID', lastCheckedAt: new Date(Date.now() - 26 * 3600_000).toISOString(), lastSuccessAt: new Date(Date.now() - 26 * 3600_000).toISOString(),
  source: null, configuration: { error: false, usingRetained: false, revoked: false, sourceFormat: 'v2', legacyConversionFailed: false },
};

// ---- /presence ----
let nextEntryId = 10;
const presence = {
  status: 'online' as PresenceStatus,
  rotationEnabled: true,
  intervalSeconds: 300,
  currentIndex: 0,
  switchedAt: Date.now(),
  entries: [
    { id: 1, position: 1, type: 'custom', text: '在 {guilds} 個伺服器陪大家', url: null, enabled: true },
    { id: 2, position: 2, type: 'listening', text: '/music play', url: null, enabled: true },
    { id: 3, position: 3, type: 'watching', text: '{members} 位成員・延遲 {ping}', url: null, enabled: true },
    { id: 4, position: 4, type: 'streaming', text: 'Mochi 開發直播', url: 'https://www.twitch.tv/mochi', enabled: false },
  ] as PresenceEntry[],
  panel: { channelId: '300000000000000901', messageId: '900000000000000102' } as { channelId: string | null; messageId: string | null },
};
const active = () => presence.entries.filter((entry) => entry.enabled);
const current = () => { const list = active(); return list.length ? list[presence.currentIndex % list.length] : null; };
function context(host: ScopeHost): Record<string, string> {
  const now = new Date();
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', ...options }).format(now);
  return {
    guilds: host.guilds.length.toLocaleString('en-US'),
    members: host.guilds.reduce((sum, guild) => sum + (guild.memberCount ?? 0), 0).toLocaleString('en-US'),
    channels: '58', ping: '42ms',
    time: part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    date: part({ year: 'numeric', month: '2-digit', day: '2-digit' }).replaceAll('-', '/'),
  };
}
function presenceState(host: ScopeHost): PresenceState {
  // Rotation advances in the background, like the bot's timer.
  const list = active();
  const rotating = presence.rotationEnabled && list.length >= 2;
  if (rotating) {
    const steps = Math.floor((Date.now() - presence.switchedAt) / (presence.intervalSeconds * 1000));
    if (steps > 0) { presence.currentIndex = (presence.currentIndex + steps) % list.length; presence.switchedAt += steps * presence.intervalSeconds * 1000; }
  }
  const shown = current();
  const values = context(host);
  return {
    status: presence.status, rotationEnabled: presence.rotationEnabled, intervalSeconds: presence.intervalSeconds,
    entries: presence.entries.map((entry) => ({ ...entry })), currentId: shown?.id ?? null, rendered: shown ? renderPresence(shown.text, values) : null,
    rotating, nextSwitchAt: rotating ? new Date(presence.switchedAt + presence.intervalSeconds * 1000).toISOString() : null, lastError: null, context: values,
  };
}
/** _keep_current_locked: keep showing the same entry when the active list shifts around it. */
function keepCurrent(previous: PresenceEntry | null) {
  const list = active();
  const index = previous ? list.findIndex((entry) => entry.id === previous.id) : -1;
  presence.currentIndex = !list.length ? 0 : index >= 0 ? index : presence.currentIndex % list.length;
}
function findEntry(raw: string) {
  const entry = presence.entries.find((item) => item.id === Number(raw));
  if (!entry) throw refuse('找不到這個狀態項目，可能已被刪除。', 404);
  return entry;
}
function presencePanelState(): PanelState {
  return presence.panel.messageId
    ? { exists: true, message: `面板訊息：https://discord.com/channels/${BACKEND_GUILD_ID}/${presence.panel.channelId}/${presence.panel.messageId}` }
    : { exists: false, message: '目前沒有固定面板。' };
}

export function mockOwner(host: ScopeHost, method: string, path: string, body: Record<string, unknown>): unknown {
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const route = `${method} /${parts.map((part, index) => (index === 2 && /^\d+$/.test(part)) || (parts[0] === 'scope' && index === 1) ? ':' : part).join('/')}`;
  switch (route) {
    case 'GET /scope': // /scope (overview)
      return { targets: TARGETS.map(([, id]) => target(host, id)), guilds: host.guilds } satisfies ScopeOverview;
    case 'GET /scope/:':
      return target(host, parts[1]);
    case 'PUT /scope/:': { // /scope feature action guild_ids
      const item = target(host, parts[1]);
      const policy = SCOPE_POLICIES[item.category];
      const action = body.action as ScopeAction;
      const requested = (body.guildIds as string[]) ?? [];
      if (!policy.bindable) throw refuse(`${item.displayName} 是${policy.label}類型，不提供 Guild Scope 操作。`);
      const botIn = (id: string) => host.guilds.some((guild) => guild.id === id);
      if (action === 'add' || action === 'set') {
        const missing = requested.find((id) => !botIn(id));
        if (missing) throw refuse(`Bot 目前不在伺服器 \`${missing}\`，無法同步該 guild 指令。`);
      }
      const updated = scopeUpdate(item.guildIds, action, requested);
      if (policy.maxGuilds !== null && updated.length > policy.maxGuilds) {
        throw refuse(`${item.displayName} 最多只能綁定 ${policy.maxGuilds} 個 Guild；請先解除原本綁定。`);
      }
      if (action === 'remove' && updated.join() === item.guildIds.join()) return { target: item, unchanged: true, sync: null } satisfies ScopeResult;
      const stale = updated.find((id) => !botIn(id));
      if (stale) throw refuse(`Bot 目前不在伺服器 \`${stale}\`，無法同步該 guild 指令。`);
      // Written first, then synced, as the command does: a failed sync leaves the setting saved.
      scopeState(host).set(item.identifier, updated);
      host.setBound(item.identifier, updated);
      const result: ScopeResult = { target: target(host, item.identifier), unchanged: false, sync: sync(item.identifier, item.guildIds, updated) };
      if (result.sync?.rateLimited) {
        const message = '設定已寫入，但 Discord 限制了斜線指令的同步次數。';
        throw new BotApiError(message, 429, message, result.sync.retryAfter ?? undefined, result);
      }
      if (result.sync?.error) {
        const message = `設定已寫入，但全域同步失敗：\`${result.sync.error}\`。請重啟 bot 或稍後再試。`;
        throw new BotApiError(message, 502, message, undefined, result);
      }
      return result;
    }
    case 'GET /system':
      return systemSnapshot();
    case 'GET /system/panel':
      return systemPanelState();
    case 'DELETE /system/panel': { // /system-panel 移除
      if (systemPanel.status !== 'active') return { ...systemPanelState(), message: '固定面板已移除。' };
      systemPanel = { status: 'disabled', channelId: null, messageId: null };
      return { ...systemPanelState(), message: '固定面板已移除。' };
    }
    case 'GET /manufacture/auth':
      return { ...auth, checkedNow: false } satisfies AuthSnapshot;
    case 'POST /manufacture/auth/verify': { // /manufacture auth status check_now:True
      const now = new Date().toISOString();
      auth = { ...auth, status: 'VALID', lastResult: 'VALID', lastCheckedAt: now, lastSuccessAt: now, source: 'AUTHENTICATED' };
      return { ...auth, checkedNow: true } satisfies AuthSnapshot;
    }
    case 'GET /presence':
      return presenceState(host);
    case 'PUT /presence/status': // /presence status
      if (!(PRESENCE_STATUSES as readonly string[]).includes(String(body.status))) throw refuse('未知的在線狀態。');
      presence.status = body.status as PresenceStatus;
      return presenceState(host);
    case 'PUT /presence/rotation': { // /presence rotation
      if (body.enabled === undefined && body.interval === undefined) throw refuse('請至少指定 enabled 或 interval。');
      if (typeof body.enabled === 'boolean') presence.rotationEnabled = body.enabled;
      if (typeof body.interval === 'number') { presence.intervalSeconds = body.interval; presence.switchedAt = Date.now(); }
      return presenceState(host);
    }
    case 'POST /presence/entries': { // /presence add
      const checked = validatePresenceEntry(String(body.type), String(body.text ?? ''), (body.url as string | null) ?? null);
      if ('error' in checked) throw refuse(checked.error);
      if (presence.entries.length >= PRESENCE_MAX_ENTRIES) throw refuse(`最多只能設定 ${PRESENCE_MAX_ENTRIES} 則狀態。`);
      presence.entries.push({ id: nextEntryId++, position: presence.entries.length + 1, type: checked.type, text: checked.text, url: checked.url, enabled: true });
      if (active().length === 1) presence.currentIndex = 0;
      return presenceState(host);
    }
    case 'PATCH /presence/entries/:': { // /presence edit (and the panel's 停用／啟用)
      const entry = findEntry(parts[2]);
      const previous = current();
      const type = typeof body.type === 'string' ? body.type : entry.type;
      const checked = validatePresenceEntry(type, typeof body.text === 'string' ? body.text : entry.text, typeof body.url === 'string' ? body.url : entry.url);
      if ('error' in checked) throw refuse(checked.error);
      Object.assign(entry, { type: checked.type, text: checked.text, url: checked.url, enabled: typeof body.enabled === 'boolean' ? body.enabled : entry.enabled });
      keepCurrent(previous);
      return presenceState(host);
    }
    case 'DELETE /presence/entries/:': { // /presence remove
      const entry = findEntry(parts[2]);
      const previous = current();
      presence.entries = presence.entries.filter((item) => item !== entry).map((item, index) => ({ ...item, position: index + 1 }));
      keepCurrent(previous);
      return presenceState(host);
    }
    case 'POST /presence/entries/:/show': { // the fixed panel's 立即顯示 (show_entry)
      const entry = findEntry(parts[2]);
      if (!entry.enabled) throw refuse('這則狀態已停用，請先啟用再顯示。');
      presence.currentIndex = active().findIndex((item) => item.id === entry.id);
      presence.switchedAt = Date.now();
      return presenceState(host);
    }
    case 'POST /presence/next': { // /presence next
      if (!active().length) throw refuse('目前沒有啟用中的狀態項目。');
      presence.currentIndex = (presence.currentIndex + 1) % active().length;
      presence.switchedAt = Date.now();
      return presenceState(host);
    }
    case 'GET /presence/panel':
      return presencePanelState();
    case 'DELETE /presence/panel': { // /presence panel 移除
      if (!presence.panel.messageId) return presencePanelState();
      presence.panel = { channelId: null, messageId: null };
      return { exists: false, message: '🗑️ 固定面板已移除。' } satisfies PanelState;
    }
  }
  throw new BotApiError(`Mock has no owner route ${route}`, 404);
}
