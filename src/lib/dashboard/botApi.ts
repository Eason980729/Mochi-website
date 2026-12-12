/**
 * Dashboard data access. Pages only talk to the bot through this interface, so swapping the
 * mock for the real bot API later changes no page. Server-side only: the browser never calls
 * the bot. Every call carries the signed-in Discord user ID; the bot has the final say on access.
 */
import { BOT_API_MODE, BOT_API_URL, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, MOCK_OWNER_IDS } from 'astro:env/server';
import { features, type Scope } from './manifest';

export interface Guild {
  id: string;
  name: string;
  /** Discord icon hash, or null for the default initials badge. */
  icon: string | null;
}

/** One feature this guild may use (Global, or bound by the owner) and whether it is switched on. */
export interface GuildFeature {
  id: string;
  enabled: boolean;
}

export interface SettingsChange {
  /** ISO 8601 time. */
  at: string;
  userName: string;
  /** Manifest feature ID, or null for the general settings pages. */
  featureId: string | null;
  summary: string;
}

export interface UserAccess {
  /** Bot owner (owner panel). Decided by the bot from the Discord user ID. */
  owner: boolean;
}

export interface BotApi {
  /** GET /users/:userId/guilds: guilds the bot is in where this user may open the dashboard. */
  getUserGuilds(userId: string): Promise<Guild[]>;
  /** GET /users/:userId/access (proposed addition to the contract draft). */
  getUserAccess(userId: string): Promise<UserAccess>;
  /** GET /guilds/:guildId/features */
  getGuildFeatures(userId: string, guildId: string): Promise<GuildFeature[]>;
  /** GET /guilds/:guildId/changes (proposed addition to the contract draft): newest first. */
  getRecentChanges(userId: string, guildId: string, limit?: number): Promise<SettingsChange[]>;
}

export class BotApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'BotApiError';
  }
}

// ---------------------------------------------------------------------------------------------
// Mock: fixed fake data for building the dashboard before the bot API exists.

const mockGuilds: (Guild & { bound: string[]; disabled: string[] })[] = [
  {
    id: '100000000000000001', name: 'Mochi 測試伺服器', icon: null,
    bound: ['ai', 'music', 'ticket-v2', 'valo', 'manufacture', 'live', 'lottery', 'ticket'],
    disabled: ['valo', 'lottery'],
  },
  {
    id: '100000000000000002', name: '週末打遊戲', icon: null,
    bound: ['music', 'valo'],
    disabled: ['delta'],
  },
  {
    id: '100000000000000003', name: '讀書會', icon: null,
    bound: [],
    disabled: ['reaction'],
  },
];

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

export class MockBotApi implements BotApi {
  constructor(private readonly ownerIds: string[] = []) {}

  async getUserGuilds(_userId: string) {
    return mockGuilds.map(({ id, name, icon }) => ({ id, name, icon }));
  }

  async getUserAccess(userId: string) {
    return { owner: this.ownerIds.includes(userId) };
  }

  async getGuildFeatures(_userId: string, guildId: string) {
    const guild = this.guild(guildId);
    const visible = (scope: Scope, id: string) => scope === 'global' || guild.bound.includes(id);
    return features
      .filter((feature) => feature.scope !== 'owner' && visible(feature.scope, feature.id))
      .map((feature) => ({ id: feature.id, enabled: !guild.disabled.includes(feature.id) }));
  }

  async getRecentChanges(_userId: string, guildId: string, limit = 5) {
    this.guild(guildId);
    const changes: SettingsChange[] = [
      { at: minutesAgo(12), userName: 'eason', featureId: 'welcome', summary: '更新了歡迎訊息的發送頻道' },
      { at: minutesAgo(95), userName: 'eason', featureId: null, summary: '將時區改為 Asia/Taipei' },
      { at: minutesAgo(60 * 26), userName: 'mod_hana', featureId: 'music', summary: '把預設音量調整為 60' },
      { at: minutesAgo(60 * 24 * 3), userName: 'eason', featureId: 'reaction', summary: '新增了反應身分組面板「遊戲身分」' },
      { at: minutesAgo(60 * 24 * 6), userName: 'mod_hana', featureId: null, summary: '設定了日誌頻道' },
    ];
    return changes.slice(0, limit);
  }

  private guild(guildId: string) {
    const guild = mockGuilds.find((item) => item.id === guildId);
    if (!guild) throw new BotApiError('Unknown guild', 404);
    return guild;
  }
}

// ---------------------------------------------------------------------------------------------
// HTTP: the real bot API behind Cloudflare Tunnel + Access. Shell only until the bot side exists;
// response shapes follow the contract draft and must be checked against the real API.

export class HttpBotApi implements BotApi {
  constructor(
    private readonly baseUrl: string,
    private readonly accessId: string,
    private readonly accessSecret: string,
  ) {}

  getUserGuilds(userId: string) {
    return this.request<Guild[]>(userId, `/users/${userId}/guilds`);
  }

  getUserAccess(userId: string) {
    return this.request<UserAccess>(userId, `/users/${userId}/access`);
  }

  getGuildFeatures(userId: string, guildId: string) {
    return this.request<GuildFeature[]>(userId, `/guilds/${guildId}/features`);
  }

  getRecentChanges(userId: string, guildId: string, limit = 5) {
    return this.request<SettingsChange[]>(userId, `/guilds/${guildId}/changes?limit=${limit}`);
  }

  private async request<T>(userId: string, path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(new URL(path, this.baseUrl), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': userId,
        'CF-Access-Client-Id': this.accessId,
        'CF-Access-Client-Secret': this.accessSecret,
        ...init.headers,
      },
    });
    if (!response.ok) throw new BotApiError(`Bot API ${response.status} for ${path}`, response.status);
    return response.json() as Promise<T>;
  }
}

let instance: BotApi | undefined;

export function getBotApi(): BotApi {
  if (instance) return instance;
  if (BOT_API_MODE === 'http') {
    if (!BOT_API_URL || !CF_ACCESS_CLIENT_ID || !CF_ACCESS_CLIENT_SECRET) {
      throw new Error('BOT_API_MODE=http needs BOT_API_URL, CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET.');
    }
    instance = new HttpBotApi(BOT_API_URL, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET);
  } else {
    const owners = (MOCK_OWNER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
    instance = new MockBotApi(owners);
  }
  return instance;
}
