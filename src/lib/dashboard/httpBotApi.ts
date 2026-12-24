/** Server-only transport for the bot's Cloudflare Access-protected API. */
import type { BotApi, Channel, DataFile, Guild, GuildFeature, GuildSettings, ModuleOptions, ModuleValues, Role, UserAccess } from './botApi';
import { BOT_UNAVAILABLE, BotApiError, DISCORD_UNAVAILABLE } from './botApiError';
import type { LiveActionResult, LiveData, LotteryData, LotteryRecord, Page, ReactionPanel, RenameResult, TicketV1, TicketV2, WeaponCode } from './data';
import type { PresenceState, ScopeResult } from './owner';

const READ_TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 30_000;
const sqliteTime = (value: string) => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value) ? value.replace(' ', 'T') + 'Z' : value;
const optionalSqliteTime = (value: string | null) => value === null ? null : sqliteTime(value);
const createdAt = <T extends { createdAt: string }>(item: T): T => ({ ...item, createdAt: sqliteTime(item.createdAt) });
const ticketTimes = <T extends TicketV1 | TicketV2>(ticket: T): T => ({
  ...createdAt(ticket), closedAt: optionalSqliteTime(ticket.closedAt),
});
const liveTimes = (data: LiveData): LiveData => ({
  ...data,
  streamers: data.streamers.map((row) => ({ ...row, lastCheckedAt: optionalSqliteTime(row.lastCheckedAt) })),
});

type OwnerMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type WirePresence = Omit<PresenceState, 'nextSwitchAt'> & { nextSwitchAt: number | null };
type ManufactureSettings = { enabled: boolean };
type ErrorBody = Partial<ScopeResult> & { error?: unknown; retryAfter?: unknown };

function baseAddress(value: string) {
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
        url.username || url.password || url.search || url.hash) throw new Error();
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url;
  } catch {
    throw new BotApiError('Invalid bot API URL', 503, BOT_UNAVAILABLE);
  }
}

/** Ticket renames answer 503 { error } when Discord itself is unreachable (routes/tickets.py). */
const RENAME_PATH = /\/ticket(?:-v2)?\/tickets\/[^/]+\/rename$/;

const segment = encodeURIComponent;
const guildPath = (guildId: string) => `/guilds/${segment(guildId)}`;
const modulePath = (guildId: string, featureId: string) => `${guildPath(guildId)}/modules/${segment(featureId)}`;

export class HttpBotApi implements BotApi {
  private readonly base: URL;

  constructor(
    baseUrl: string,
    private readonly accessId: string,
    private readonly accessSecret: string,
    private readonly botSecret: string,
  ) {
    this.base = baseAddress(baseUrl);
  }

  getUserGuilds(userId: string) {
    return this.request<Guild[]>(userId, `/users/${segment(userId)}/guilds`);
  }

  getUserAccess(userId: string) {
    return this.request<UserAccess>(userId, `/users/${segment(userId)}/access`);
  }

  getGuildFeatures(userId: string, guildId: string) {
    return this.request<GuildFeature[]>(userId, `${guildPath(guildId)}/features`);
  }

  getGuildSettings(userId: string, guildId: string) {
    return this.request<GuildSettings>(userId, `${guildPath(guildId)}/settings`);
  }

  updateGuildSettings(userId: string, guildId: string, patch: Partial<GuildSettings>) {
    return this.request<GuildSettings>(userId, `${guildPath(guildId)}/settings`, 'PATCH', patch);
  }

  async getModuleSettings(userId: string, guildId: string, featureId: string): Promise<ModuleValues> {
    const path = modulePath(guildId, featureId);
    if (featureId === 'manufacture') {
      const settings = await this.request<ManufactureSettings>(userId, path);
      return this.manufactureValues(userId, guildId, settings);
    }
    return this.request<ModuleValues>(userId, path);
  }

  async updateModuleSettings(userId: string, guildId: string, featureId: string, patch: ModuleValues): Promise<ModuleValues> {
    const path = modulePath(guildId, featureId);
    if (featureId === 'manufacture') {
      const { autoUpdate, ...rest } = patch;
      const wire = autoUpdate === undefined ? rest : { ...rest, enabled: autoUpdate };
      const settings = await this.request<ManufactureSettings>(userId, path, 'PATCH', wire);
      return this.manufactureValues(userId, guildId, settings);
    }
    return this.request<ModuleValues>(userId, path, 'PATCH', patch);
  }

  private async manufactureValues(userId: string, guildId: string, settings: ManufactureSettings): Promise<ModuleValues> {
    const feature = (await this.getGuildFeatures(userId, guildId)).find((entry) => entry.id === 'manufacture');
    if (!feature || typeof settings.enabled !== 'boolean') {
      throw new BotApiError('Incomplete manufacture module response', 503, BOT_UNAVAILABLE);
    }
    return { channelId: feature.state.channelId, autoUpdate: settings.enabled };
  }

  getModuleOptions(userId: string, guildId: string, featureId: string) {
    return this.request<ModuleOptions>(userId, `${modulePath(guildId, featureId)}/options`);
  }

  async owner<T>(userId: string, method: OwnerMethod, path: string, body?: unknown): Promise<T> {
    if (path === '/presence' || (path.startsWith('/presence/') && path !== '/presence/panel')) {
      // The bot reports its rotation deadline as Unix seconds; the dashboard uses ISO strings.
      const state = await this.request<WirePresence>(userId, `/owner${path}`, method, body);
      const nextSwitchAt = state.nextSwitchAt === null ? null : new Date(state.nextSwitchAt * 1000).toISOString();
      return { ...state, nextSwitchAt } as T;
    }
    return this.request<T>(userId, `/owner${path}`, method, body);
  }

  dataFile(userId: string, guildId: string, path: string): Promise<DataFile> {
    return this.send(userId, `${guildPath(guildId)}${path}`, 'GET', undefined, async (response) => {
      const disposition = response.headers.get('content-disposition') ?? '';
      const utf8 = /(?:^|;)\s*filename\*=UTF-8''([^;\s]+)/i.exec(disposition)?.[1];
      const plain = /(?:^|;)\s*filename="([^"]+)"/i.exec(disposition)?.[1]
        ?? /(?:^|;)\s*filename=([^;\s]+)/i.exec(disposition)?.[1];
      const filename = utf8 ? decodeURIComponent(utf8) : plain;
      const type = response.headers.get('content-type');
      if (!filename || type?.split(';')[0].trim().toLowerCase() !== 'text/csv') {
        throw new BotApiError('Invalid CSV response', 503, BOT_UNAVAILABLE);
      }
      return { filename, type: 'text/csv; charset=utf-8', body: await response.arrayBuffer() };
    });
  }

  async data<T>(
    userId: string, guildId: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown, query?: URLSearchParams,
  ): Promise<T> {
    const search = query?.size ? `?${query}` : '';
    const data: unknown = await this.request(userId, `${guildPath(guildId)}${path}${search}`, method, body);
    return this.dashboardData(path, data) as T;
  }

  private dashboardData(path: string, value: unknown) {
    // SQLite CURRENT_TIMESTAMP is UTC. Include the offset so browsers render it in Taipei time.
    if (path.startsWith('/reaction/panels')) return (value as ReactionPanel[]).map(createdAt);
    if (/^\/live\/streamers\/[^/]+\/(?:check|notify)$/.test(path)) {
      const result = value as LiveActionResult;
      return { ...result, data: liveTimes(result.data) };
    }
    if (path.startsWith('/live/streamers')) return liveTimes(value as LiveData);
    if (/^\/lottery\/sessions\/[^/]+\/records$/.test(path)) {
      const page = value as Page<LotteryRecord>;
      return { ...page, items: page.items.map(createdAt) };
    }
    if (path === '/lottery' || path.startsWith('/lottery/')) {
      const data = value as LotteryData;
      return {
        pools: data.pools.map(createdAt),
        sessions: data.sessions.map((row) => ({ ...createdAt(row), endedAt: optionalSqliteTime(row.endedAt) })),
      };
    }
    if (path === '/weapon/codes') {
      const page = value as Page<WeaponCode>;
      return { ...page, items: page.items.map(createdAt) };
    }
    // Wallet, giveaway and rating times are already UTC ISO 8601 with an offset, so they pass through unchanged.
    if (/^\/ticket(?:-v2)?\/tickets$/.test(path)) {
      const page = value as Page<TicketV1 | TicketV2>;
      return { ...page, items: page.items.map(ticketTimes) };
    }
    if (/^\/ticket(?:-v2)?\/tickets\/[^/]+\/rename$/.test(path)) {
      const result = value as RenameResult<TicketV1 | TicketV2>;
      return { ...result, ticket: ticketTimes(result.ticket) };
    }
    if (/^\/ticket(?:-v2)?\/tickets\/[^/]+\/close$/.test(path)) return ticketTimes(value as TicketV1 | TicketV2);
    // The bot returns the remaining review items; the dashboard's skip operation acknowledges with {}.
    if (/^\/customer\/links\/[^/]+\/skip$/.test(path)) return {};
    return value;
  }

  getChannels(userId: string, guildId: string) {
    return this.request<Channel[]>(userId, `${guildPath(guildId)}/channels`);
  }

  getRoles(userId: string, guildId: string) {
    return this.request<Role[]>(userId, `${guildPath(guildId)}/roles`);
  }

  private request<T>(userId: string, path: string, method: OwnerMethod = 'GET', body?: unknown): Promise<T> {
    return this.send(userId, path, method, body, (response) => response.json() as Promise<T>);
  }

  private async send<T>(
    userId: string, path: string, method: OwnerMethod, body: unknown, read: (response: Response) => Promise<T>,
  ): Promise<T> {
    try {
      const url = new URL(path.slice(1), this.base);
      if (url.origin !== this.base.origin || !url.pathname.startsWith(this.base.pathname)) {
        throw new BotApiError('Invalid bot API path', 503, BOT_UNAVAILABLE);
      }
      const headers = {
        'CF-Access-Client-Id': this.accessId,
        'CF-Access-Client-Secret': this.accessSecret,
        'X-Bot-Api-Secret': this.botSecret,
        'X-User-Id': userId,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      };
      const signal = AbortSignal.timeout(method === 'GET' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);
      // Access may redirect to login. Custom secret headers must stay on the configured origin.
      const response = await fetch(url, {
        method, body: body === undefined ? undefined : JSON.stringify(body), headers, signal,
        cache: 'no-store', redirect: 'manual',
      });
      const status = response.status;
      if (status === 503 && method === 'POST' && RENAME_PATH.test(path) && response.headers.get('content-type')?.includes('application/json')) {
        const data = await response.json().catch(() => null) as ErrorBody | null;
        if (typeof data?.error === 'string' && data.error.includes('無法連線到 Discord')) {
          throw new BotApiError('Bot API could not reach Discord', 503, DISCORD_UNAVAILABLE);
        }
        throw new BotApiError(`Bot API returned ${status}`, 503, BOT_UNAVAILABLE);
      }
      if (status === 401 || status === 503 || (status >= 300 && status < 400) ||
          (status === 403 && response.headers.get('content-type')?.includes('text/html'))) {
        await response.body?.cancel();
        throw new BotApiError(`Bot API returned ${status}`, status === 401 ? 401 : 503, BOT_UNAVAILABLE);
      }
      if (!response.ok) {
        const data = await response.json().catch(() => null) as ErrorBody | null;
        // 429 (rate limited) and 502 (global sync failed) both come after the scope was written.
        const savedScope = (status === 429 || status === 502) && method === 'PUT' && path.startsWith('/owner/scope/') &&
          data?.target && typeof data.unchanged === 'boolean' && data.sync
          ? { target: data.target, unchanged: data.unchanged, sync: data.sync }
          : undefined;
        const retryAfter = typeof data?.retryAfter === 'number' && Number.isFinite(data.retryAfter) && data.retryAfter >= 0
          ? data.retryAfter : undefined;
        throw new BotApiError(`Bot API returned ${status}`, status,
          typeof data?.error === 'string' ? data.error : undefined, retryAfter, savedScope);
      }
      return await read(response);
    } catch (cause) {
      if (cause instanceof BotApiError) throw cause;
      throw new BotApiError('Bot API request or response failed', 503, BOT_UNAVAILABLE);
    }
  }
}
