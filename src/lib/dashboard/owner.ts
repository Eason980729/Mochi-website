/**
 * Owner panel: types and rules shared by the browser, the API routes and the mock. Each rule is
 * copied from the bot (paths in comments); keep them in step when the bot changes.
 */

// ---- /scope (services/command_scope.py) -------------------------------------------------------
export type ScopeCategory = 'global' | 'optional' | 'custom' | 'owner';
/** SCOPE_POLICIES: label, and how many guilds a target may be bound to (null = no limit). */
export const SCOPE_POLICIES: Record<ScopeCategory, { label: string; bindable: boolean; maxGuilds: number | null }> = {
  global: { label: '全域通用', bindable: false, maxGuilds: 0 },
  optional: { label: '通用指定', bindable: true, maxGuilds: null },
  custom: { label: '客製化', bindable: true, maxGuilds: 1 },
  owner: { label: 'Owner', bindable: false, maxGuilds: 0 },
};
export const SCOPE_ORDER: ScopeCategory[] = ['global', 'optional', 'custom', 'owner'];

/** A scope target: a root slash command, or a Cog without one (its module name). */
export interface ScopeTarget {
  identifier: string;
  /** "/ai" for a command, the module's name otherwise (ScopeTarget.display_name). */
  displayName: string;
  module: string;
  category: ScopeCategory;
  guildIds: string[];
}
export interface BotGuild {
  id: string;
  name: string;
  memberCount: number | null;
}
export interface ScopeOverview {
  targets: ScopeTarget[];
  /** Guilds the bot is in (what !guilds lists). */
  guilds: BotGuild[];
}
export type ScopeAction = 'set' | 'add' | 'remove' | 'clear';
export interface ScopeSync {
  /** Root commands synced globally, or null when the global sync failed. */
  rootCommands: number | null;
  error: string | null;
  rateLimited: boolean;
  /** Seconds until Discord accepts another sync. */
  retryAfter: number | null;
  failedGuilds: { guildId: string; error: string; rateLimited: boolean; retryAfter: number | null }[];
  /** Guilds not tried: the global sync failed, or a guild sync hit 429 and the rest were left. */
  skippedGuilds: string[];
}
export interface ScopeResult {
  target: ScopeTarget;
  /** /scope 移除 that changed nothing ("範圍沒有變更"); nothing was saved or synced. */
  unchanged: boolean;
  sync: ScopeSync | null;
}
/** _parse_scope_guild_ids keeps the first of each ID; calculate_scope_update applies the action. */
export function scopeUpdate(current: string[], action: ScopeAction, requested: string[]) {
  const unique = (ids: string[]) => ids.filter((id, index) => ids.indexOf(id) === index);
  if (action === 'add') return unique([...current, ...requested]);
  if (action === 'remove') return current.filter((id) => !requested.includes(id));
  if (action === 'clear') return [];
  return unique(requested);
}

// ---- /system (services/system_monitor) --------------------------------------------------------
export interface Usage { used: number | null; total: number | null; percent: number | null }
export interface IO { read: number | null; write: number | null; readRate: number | null; writeRate: number | null }
export interface SystemSnapshot {
  host: {
    sampledAt: string | null; error: string | null; cpuCount: number | null; cpuPercent: number | null; temperature: number | null;
    ram: Usage; swap: Usage; disks: { path: string; usage: Usage }[]; network: { name: string; io: IO }; diskIo: { name: string; io: IO }[];
    load: [number, number, number] | null; uptime: number | null;
  };
  process: {
    sampledAt: string | null; error: string | null; pid: number | null; cpuPercent: number | null; rss: number | null; threads: number | null;
    fds: number | null; io: IO; uptime: number | null; ffmpeg: { count: number | null; cpuPercent: number | null; rss: number | null };
  };
  containers: {
    name: string; sampledAt: string | null; error: string | null; status: string | null; health: string | null; cpuPercent: number | null;
    memory: Usage; network: IO; blockIo: IO; restarts: number | null; uptime: number | null;
  }[];
  loopLag: { sampledAt: string | null; latestMs: number | null; p95Ms: number | null; maxMs: number | null; samples: number };
}
/** "3 分 20 秒" for a Discord retry_after. */
export function waitText(seconds: number) {
  const total = Math.ceil(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (!hours) return minutes ? `${minutes} 分${rest ? ` ${rest} 秒` : '鐘'}` : `${rest} 秒`;
  return [`${hours} 小時`, minutes && `${minutes} 分`, rest && `${rest} 秒`].filter(Boolean).join(' ');
}
/** formatting.py numeric() */
export const numeric = (value: number | null | undefined, suffix = '', precision = 1) =>
  value === null || value === undefined || !Number.isFinite(value) ? 'N/A' : `${value.toFixed(precision)}${suffix}`;
/** formatting.py size(): binary units, one decimal. */
export function size(value: number | null | undefined, rate = false) {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) return 'N/A';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toFixed(1)} ${units[unit]}${rate ? '/s' : ''}`;
}
/** formatting.py duration(): "3天 04:05:06". */
export function duration(seconds: number | null | undefined) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return 'N/A';
  const whole = Math.floor(seconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(whole / 86400)}天 ${pad(Math.floor((whole % 86400) / 3600))}:${pad(Math.floor((whole % 3600) / 60))}:${pad(whole % 60)}`;
}
/** formatting.py progress(): one decimal; green under 70, yellow under 90, red otherwise. */
export function percentBar(percent: number | null | undefined) {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return null;
  const displayed = Math.round(percent * 10) / 10 || 0;
  const value = Math.max(0, Math.min(100, displayed));
  return { text: `${displayed.toFixed(1)}%`, value, level: value < 70 ? 'ok' : value < 90 ? 'warn' : 'high' } as const;
}
/** formatting.py sampled(): stale_after is 6 s for host and process, 3 s for the loop lag, 15 s for containers. */
export function sampled(stamp: string | null, staleAfter: number, now = Date.now()) {
  if (!stamp) return { text: '最後採樣：N/A（等待首次採樣）', stale: false };
  const date = new Date(stamp);
  const age = Math.max(0, (now - date.getTime()) / 1000);
  const parts = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).reduce<Record<string, string>>((all, part) => ({ ...all, [part.type]: part.value }), {});
  return { text: `最後採樣：${parts.month}/${parts.day} ${parts.hour}:${parts.minute}:${parts.second} UTC+8${age > staleAfter ? ' · 過期' : ''}`, stale: age > staleAfter };
}
/** formatting.py io_line() */
export function ioLine(value: IO, network = false, totals = false) {
  const [read, write] = network ? ['↓', '↑'] : ['讀', '寫'];
  const line = `${read} ${size(value.readRate, true)} · ${write} ${size(value.writeRate, true)}`;
  return totals ? `${line}\n累計：${read} ${size(value.read)} · ${write} ${size(value.write)}` : line;
}
/** A fixed panel's state, as /system-panel 查看狀態 and /presence panel 查看狀態 report it. */
export interface PanelState {
  /** A panel (or a removal still to finish) exists, so 移除 has something to do. */
  exists: boolean;
  /** The command's own status text. */
  message: string;
}

// ---- /manufacture auth status (services/manufacture) -------------------------------------------
export type AuthStatus = 'VALID' | 'INVALID' | 'UNVERIFIED' | 'UNKNOWN' | 'MISSING';
/** embeds.py authentication_status_embed status_labels */
export const AUTH_STATUS_LABELS: Record<AuthStatus, string> = {
  VALID: 'VALID｜最近一次登入驗證成功',
  INVALID: 'INVALID｜登入 API 明確認證失敗',
  UNVERIFIED: 'UNVERIFIED｜目前憑證尚未驗證',
  UNKNOWN: 'UNKNOWN｜目前無法判定憑證有效性',
  MISSING: 'MISSING｜未設定有效憑證',
};
/** AuthenticationSnapshot; it holds no credential material. */
export interface AuthSnapshot {
  status: AuthStatus;
  lastResult: AuthStatus | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  /** RecommendationSource from the bot, or null when there is no successful source. */
  source: 'AUTHENTICATED' | null;
  configuration: { error: boolean; usingRetained: boolean; revoked: boolean; sourceFormat: string | null; legacyConversionFailed: boolean };
  /** True when this answer came from check_now (已完成主動驗證). */
  checkedNow: boolean;
}
/** The embed's 設定檔狀態 text. */
export function authConfigText(configuration: AuthSnapshot['configuration']) {
  let text = configuration.error && configuration.usingRetained ? '設定檔目前無法使用；仍保留並使用上一次有效憑證。'
    : configuration.error ? '設定檔目前無法使用，且沒有可保留的有效憑證。'
      : configuration.revoked ? '已透過空的 v2 credentials 明確撤銷憑證。'
        : configuration.sourceFormat ? `已載入 ${configuration.sourceFormat} 格式。` : '尚未載入有效設定。';
  if (configuration.legacyConversionFailed) text += ' 舊格式 URL 無法安全轉換為認證參數；請提供含有效 query 的 HTTPS URL 或 v2 credentials。';
  return text;
}

// ---- /presence (services/presence) --------------------------------------------------------------
export const PRESENCE_STATUSES = ['online', 'idle', 'dnd', 'invisible'] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];
export const PRESENCE_STATUS_LABELS: Record<PresenceStatus, string> = { online: '線上', idle: '閒置', dnd: '請勿打擾', invisible: '隱身' };
export const PRESENCE_STATUS_COLORS: Record<PresenceStatus, string> = { online: '#23A55A', idle: '#F0B232', dnd: '#F23F43', invisible: '#80848E' };
export const ACTIVITY_TYPES = ['custom', 'playing', 'listening', 'watching', 'competing', 'streaming'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  custom: '自訂狀態', playing: '正在玩', listening: '正在聽', watching: '正在看', competing: '正在參加', streaming: '直播中',
};
export const PRESENCE_MAX_ENTRIES = 25;
export const PRESENCE_TEXT_MAX = 128;
export const PRESENCE_INTERVAL_MIN = 60;
export const PRESENCE_INTERVAL_MAX = 86400;
export const STREAM_URL_PATTERN = /^https:\/\/(?:www\.|m\.)?(?:twitch\.tv|youtube\.com|youtu\.be)\/\S+$/;
/** renderer.py VARIABLES */
export const PRESENCE_VARIABLES: Record<string, string> = {
  guilds: '伺服器數', members: '總成員數', channels: '總頻道數', ping: '延遲（毫秒）', time: '現在時間（HH:MM，台北）', date: '今天日期（YYYY/MM/DD，台北）',
};
/** renderer.py render(): unknown placeholders stay literal; longer than 128 is cut with "…". */
export function renderPresence(template: string, context: Record<string, string>) {
  const text = template.replace(/\{([a-z_]+)\}/g, (match, name: string) => context[name] ?? match);
  return text.length > PRESENCE_TEXT_MAX ? `${text.slice(0, PRESENCE_TEXT_MAX - 1)}…` : text;
}
/** models.py validate_entry(); returns the cleaned entry or the bot's message. */
export function validatePresenceEntry(type: string, text: string, url: string | null): { error: string } | { type: ActivityType; text: string; url: string | null } {
  if (!(ACTIVITY_TYPES as readonly string[]).includes(type)) return { error: '未知的活動類型。' };
  const clean = (text ?? '').trim();
  if (!clean) return { error: '狀態文字不可為空白。' };
  if (clean.length > PRESENCE_TEXT_MAX) return { error: `狀態文字最多 ${PRESENCE_TEXT_MAX} 字。` };
  let link = (url ?? '').trim() || null;
  if (type === 'streaming') {
    if (link === null || !STREAM_URL_PATTERN.test(link)) return { error: '直播中需要填寫 Twitch 或 YouTube 的 https 網址。' };
  } else link = null;
  return { type: type as ActivityType, text: clean, url: link };
}
/** panel.py format_interval() */
export const formatInterval = (seconds: number) =>
  seconds % 3600 === 0 ? `${seconds / 3600} 小時` : seconds % 60 === 0 ? `${seconds / 60} 分鐘` : `${seconds} 秒`;

export interface PresenceEntry {
  id: number;
  position: number;
  type: ActivityType;
  text: string;
  url: string | null;
  enabled: boolean;
}
/** PresenceSnapshot plus the variable values (collect_context) for previews. */
export interface PresenceState {
  status: PresenceStatus;
  rotationEnabled: boolean;
  intervalSeconds: number;
  entries: PresenceEntry[];
  /** The entry shown now, or null when none is enabled. */
  currentId: number | null;
  /** The current entry with its variables filled in. */
  rendered: string | null;
  /** Rotation is on and at least two entries are enabled. */
  rotating: boolean;
  nextSwitchAt: string | null;
  lastError: string | null;
  context: Record<string, string>;
}
