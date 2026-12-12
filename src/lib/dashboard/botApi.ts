/**
 * Dashboard data access. Pages only talk to the bot through this interface, so swapping the
 * mock for the real bot API later changes no page. Server-side only: the browser never calls
 * the bot. Every call carries the signed-in Discord user ID; the bot has the final say on access.
 */
import { BOT_API_MODE, BOT_API_URL, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, MOCK_OWNER_IDS } from 'astro:env/server';
import { features, type Scope } from './manifest';
import { defaultSettings, type GuildSettings } from './general';

export type { GuildSettings };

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

/** Discord channel types the dashboard uses: 0 text, 2 voice, 4 category, 5 announcement, 15 forum. */
export interface Channel {
  id: string;
  name: string;
  type: number;
  /** Category channel ID, or null at the top level. */
  parentId: string | null;
  position: number;
}

export interface Role {
  id: string;
  name: string;
  /** Integer RGB colour, 0 for none. */
  color: number;
  position: number;
  /** Bot or integration role that cannot be assigned. */
  managed: boolean;
}

export interface BotApi {
  /** GET /users/:userId/guilds: guilds the bot is in where this user may open the dashboard. */
  getUserGuilds(userId: string): Promise<Guild[]>;
  /** GET /users/:userId/access (proposed addition to the contract draft). */
  getUserAccess(userId: string): Promise<UserAccess>;
  /** GET /guilds/:guildId/features */
  getGuildFeatures(userId: string, guildId: string): Promise<GuildFeature[]>;
  /** PATCH /guilds/:guildId/features/:id { enabled } */
  setFeatureEnabled(userId: string, guildId: string, featureId: string, enabled: boolean): Promise<GuildFeature>;
  /** GET /guilds/:guildId/changes (proposed addition to the contract draft): newest first. */
  getRecentChanges(userId: string, guildId: string, limit?: number): Promise<SettingsChange[]>;
  /** GET /guilds/:guildId/settings */
  getGuildSettings(userId: string, guildId: string): Promise<GuildSettings>;
  /** PATCH /guilds/:guildId/settings: only the given keys change; returns the full settings. */
  updateGuildSettings(userId: string, guildId: string, patch: Partial<GuildSettings>): Promise<GuildSettings>;
  /** GET /guilds/:guildId/channels */
  getChannels(userId: string, guildId: string): Promise<Channel[]>;
  /** GET /guilds/:guildId/roles */
  getRoles(userId: string, guildId: string): Promise<Role[]>;
}

export class BotApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'BotApiError';
  }
}

// ---------------------------------------------------------------------------------------------
// Mock: fake data for building the dashboard before the bot API exists. Changes are kept in
// memory only: they last while the dev server (or one Worker instance) runs.

interface MockGuild extends Guild {
  bound: string[];
  disabled: Set<string>;
  settings: GuildSettings;
  changes: SettingsChange[];
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const mockGuilds: MockGuild[] = [
  {
    id: '100000000000000001', name: 'Mochi 測試伺服器', icon: null,
    bound: ['ai', 'music', 'ticket-v2', 'valo', 'manufacture', 'live', 'lottery', 'ticket'],
    disabled: new Set(['valo', 'lottery']),
    settings: { ...defaultSettings, adminRoleIds: ['200000000000000002'], logChannelId: '300000000000000005', logEvents: ['member_join', 'member_leave', 'mochi_settings'] },
    changes: [
      { at: minutesAgo(12), userName: 'eason', featureId: 'welcome', summary: '更新了歡迎訊息的發送頻道' },
      { at: minutesAgo(95), userName: 'eason', featureId: null, summary: '將時區改為 Asia/Taipei' },
      { at: minutesAgo(60 * 26), userName: 'mod_hana', featureId: 'music', summary: '把預設音量調整為 60' },
      { at: minutesAgo(60 * 24 * 3), userName: 'eason', featureId: 'reaction', summary: '新增了反應身分組面板「遊戲身分」' },
      { at: minutesAgo(60 * 24 * 6), userName: 'mod_hana', featureId: null, summary: '設定了日誌頻道' },
    ],
  },
  {
    id: '100000000000000002', name: '週末打遊戲', icon: null,
    bound: ['music', 'valo'],
    disabled: new Set(['delta']),
    settings: { ...defaultSettings },
    changes: [],
  },
  {
    id: '100000000000000003', name: '讀書會', icon: null,
    bound: [],
    disabled: new Set(['reaction']),
    settings: { ...defaultSettings, timezone: 'Asia/Tokyo' },
    changes: [],
  },
];

const mockChannels: Channel[] = [
  { id: '300000000000000001', name: '資訊', type: 4, parentId: null, position: 0 },
  { id: '300000000000000002', name: '公告', type: 5, parentId: '300000000000000001', position: 1 },
  { id: '300000000000000003', name: '歡迎', type: 0, parentId: '300000000000000001', position: 2 },
  { id: '300000000000000004', name: '管理', type: 4, parentId: null, position: 3 },
  { id: '300000000000000005', name: 'mochi-日誌', type: 0, parentId: '300000000000000004', position: 4 },
  { id: '300000000000000006', name: '管理員聊天', type: 0, parentId: '300000000000000004', position: 5 },
  { id: '300000000000000007', name: '聊天', type: 4, parentId: null, position: 6 },
  { id: '300000000000000008', name: '一般', type: 0, parentId: '300000000000000007', position: 7 },
  { id: '300000000000000009', name: '遊戲討論', type: 0, parentId: '300000000000000007', position: 8 },
  { id: '300000000000000010', name: '語音大廳', type: 2, parentId: '300000000000000007', position: 9 },
  { id: '300000000000000011', name: '閒聊', type: 0, parentId: null, position: 10 },
];

const mockRoles = (guildId: string): Role[] => [
  { id: guildId, name: '@everyone', color: 0, position: 0, managed: false },
  { id: '200000000000000001', name: '版主', color: 0x1B6E4C, position: 5, managed: false },
  { id: '200000000000000002', name: '管理團隊', color: 0xC0563F, position: 6, managed: false },
  { id: '200000000000000003', name: '活動小組', color: 0x3B82C4, position: 4, managed: false },
  { id: '200000000000000004', name: '成員', color: 0, position: 2, managed: false },
  { id: '200000000000000005', name: '遊戲夥伴', color: 0x8B5CC4, position: 3, managed: false },
  { id: '200000000000000006', name: 'Mochi', color: 0x6FCF9B, position: 7, managed: true },
];

const settingLabels: Record<keyof GuildSettings, string> = {
  language: '語言', timezone: '時區', themeColor: '主題色',
  adminRoleIds: '管理角色', logChannelId: '日誌頻道', logEvents: '日誌事件',
};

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
      .map((feature) => ({ id: feature.id, enabled: !guild.disabled.has(feature.id) }));
  }

  async setFeatureEnabled(userId: string, guildId: string, featureId: string, enabled: boolean) {
    const guild = this.guild(guildId);
    const available = (await this.getGuildFeatures(userId, guildId)).some((feature) => feature.id === featureId);
    if (!available) throw new BotApiError('Feature not available in this guild', 403);
    if (enabled) guild.disabled.delete(featureId);
    else guild.disabled.add(featureId);
    const name = features.find((feature) => feature.id === featureId)?.name ?? featureId;
    this.log(guild, userId, featureId, `${enabled ? '啟用' : '停用'}了${name}`);
    return { id: featureId, enabled };
  }

  async getRecentChanges(_userId: string, guildId: string, limit = 5) {
    return this.guild(guildId).changes.slice(0, limit);
  }

  async getGuildSettings(_userId: string, guildId: string) {
    return structuredClone(this.guild(guildId).settings);
  }

  async updateGuildSettings(userId: string, guildId: string, patch: Partial<GuildSettings>) {
    const guild = this.guild(guildId);
    const changed = (Object.keys(patch) as (keyof GuildSettings)[])
      .filter((key) => JSON.stringify(patch[key]) !== JSON.stringify(guild.settings[key]));
    guild.settings = { ...guild.settings, ...structuredClone(patch) };
    if (changed.length) this.log(guild, userId, null, `更新了${changed.map((key) => settingLabels[key]).join('、')}`);
    return structuredClone(guild.settings);
  }

  async getChannels(_userId: string, guildId: string) {
    this.guild(guildId);
    return mockChannels;
  }

  async getRoles(_userId: string, guildId: string) {
    this.guild(guildId);
    return mockRoles(guildId);
  }

  private log(guild: MockGuild, userId: string, featureId: string | null, summary: string) {
    const userName = userId === '000000000000000001' ? '測試管理員' : userId;
    guild.changes.unshift({ at: new Date().toISOString(), userName, featureId, summary });
    guild.changes.length = Math.min(guild.changes.length, 50);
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

  setFeatureEnabled(userId: string, guildId: string, featureId: string, enabled: boolean) {
    return this.request<GuildFeature>(userId, `/guilds/${guildId}/features/${featureId}`, {
      method: 'PATCH', body: JSON.stringify({ enabled }),
    });
  }

  getRecentChanges(userId: string, guildId: string, limit = 5) {
    return this.request<SettingsChange[]>(userId, `/guilds/${guildId}/changes?limit=${limit}`);
  }

  getGuildSettings(userId: string, guildId: string) {
    return this.request<GuildSettings>(userId, `/guilds/${guildId}/settings`);
  }

  updateGuildSettings(userId: string, guildId: string, patch: Partial<GuildSettings>) {
    return this.request<GuildSettings>(userId, `/guilds/${guildId}/settings`, {
      method: 'PATCH', body: JSON.stringify(patch),
    });
  }

  getChannels(userId: string, guildId: string) {
    return this.request<Channel[]>(userId, `/guilds/${guildId}/channels`);
  }

  getRoles(userId: string, guildId: string) {
    return this.request<Role[]>(userId, `/guilds/${guildId}/roles`);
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
