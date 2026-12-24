/**
 * Dashboard data access. Pages only talk to the bot through this interface, so swapping the
 * mock for the real bot API changes no page. Server-side only: the browser never calls
 * the bot. Every call carries the signed-in Discord user ID; the bot has the final say on access.
 */
import { BOT_API_MODE, BOT_API_URL, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, BOT_API_SECRET, MOCK_OWNER_IDS } from 'astro:env/server';
import { HttpBotApi } from './httpBotApi';
import { BOT_UNAVAILABLE, BotApiError } from './botApiError';
import { features, getFeature } from './manifest';
import { mockData, mockDataFacts, mockDataFile, mockSetLiveChannel } from './mockData';
import { mockSetCustomerChannel } from './mockCustomer';
import { mockOwner, type ScopeHost } from './mockOwner';
import { defaultSettings, type GuildSettings } from './general';
import { TEXT_CHANNEL_TYPES, type MatrixValue, type ModuleOptions, type ModuleValues } from './settings';
import type { FeatureId, FeatureStates, GuildFeature } from './status';

export type { GuildFeature, GuildSettings, ModuleOptions, ModuleValues };

export interface Guild {
  id: string;
  name: string;
  /** Discord icon hash, or null for the default initials badge. */
  icon: string | null;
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
  /**
   * The bot can give this role: it has Manage Roles and its highest role is above this one
   * (the check /reaction add makes). Never true for @everyone or managed roles.
   */
  manageable: boolean;
}

/** A downloaded file. */
export interface DataFile {
  filename: string;
  type: string;
  body: ArrayBuffer;
}

export interface BotApi {
  /** GET /users/:userId/guilds: guilds the bot is in where this user may open the dashboard. */
  getUserGuilds(userId: string): Promise<Guild[]>;
  /** GET /users/:userId/access. */
  getUserAccess(userId: string): Promise<UserAccess>;
  /** GET /guilds/:guildId/features: features this guild may use (Global + bound), each with its setup state. */
  getGuildFeatures(userId: string, guildId: string): Promise<GuildFeature[]>;
  /** GET /guilds/:guildId/settings */
  getGuildSettings(userId: string, guildId: string): Promise<GuildSettings>;
  /** PATCH /guilds/:guildId/settings: only the given keys change; returns the full settings. */
  updateGuildSettings(userId: string, guildId: string, patch: Partial<GuildSettings>): Promise<GuildSettings>;
  /** GET /guilds/:guildId/modules/:id: a feature's settings, every manifest key present. */
  getModuleSettings(userId: string, guildId: string, featureId: string): Promise<ModuleValues>;
  /** PATCH /guilds/:guildId/modules/:id: only the given keys change; returns all settings. */
  updateModuleSettings(userId: string, guildId: string, featureId: string, patch: ModuleValues): Promise<ModuleValues>;
  /** GET /guilds/:guildId/modules/:id/options: lists for settings with optionsFrom 'bot'. */
  getModuleOptions(userId: string, guildId: string, featureId: string): Promise<ModuleOptions>;
  /**
   * Data tabs (spec §7「資料分頁」): `path` is relative to /guilds/:guildId, e.g. "/live/streamers".
   * Each write runs the same checks and side effects as its slash command; a refusal throws
   * BotApiError with the command's explanation in `reason`.
   */
  data<T>(userId: string, guildId: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown, query?: URLSearchParams): Promise<T>;
  /** A file from a data tab (the CSV backups of /ticket csv and /ticket-v2 csv). */
  dataFile(userId: string, guildId: string, path: string): Promise<DataFile>;
  /** /owner/... (spec §7): the owner panel. The bot answers only the owner, anyone else gets 404. */
  owner<T>(userId: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T>;
  /** GET /guilds/:guildId/channels */
  getChannels(userId: string, guildId: string): Promise<Channel[]>;
  /** GET /guilds/:guildId/roles */
  getRoles(userId: string, guildId: string): Promise<Role[]>;
}

export { BotApiError };

// ---------------------------------------------------------------------------------------------
// Mock: fake data for local dashboard development. Changes are kept in
// memory only: they last while the dev server (or one Worker instance) runs.

interface MockGuild extends Guild {
  bound: string[];
  /** Setup facts that are not settings (panels, counts); features left out report their empty state. */
  facts: Partial<FeatureStates>;
  /** Stored settings per feature; missing keys fall back to the manifest default. */
  modules: Partial<Record<FeatureId, ModuleValues>>;
  settings: GuildSettings;
}


/** The non-owner dev-login account (src/pages/api/auth/dev-login.ts). */
const MOCK_MEMBER_ID = '000000000000000002';

const mockGuilds: MockGuild[] = [
  {
    id: '100000000000000001', name: 'Mochi 測試伺服器', icon: null,
    bound: ['ai', 'music', 'ticket-v2', 'valo', 'manufacture', 'live', 'lottery', 'ticket', 'weapon', 'customer', 'wallet', 'giveaway', 'rating'],
    facts: {
      music: { panelChannelId: '300000000000000008' },
      'ticket-v2': { panelChannelId: '300000000000000002', buttons: 0 },
      ticket: { panelChannelId: '300000000000000002', accessRoles: 0 },
    },
    modules: {
      welcome: { channelId: '300000000000000003', message: '歡迎 {user} 加入 {server}！記得先到 #公告 看看規則。' },
      ai: {
        enabled: true, modelKey: 'mochi-standard', thinkingMode: 'medium', guildTone: '',
        blockedChannelIds: ['300000000000000005', '300000000000000006'],
        naturalChannelIds: ['300000000000000009'],
        sharedMemory: { '300000000000000005': { collect: true, use: false }, '300000000000000008': { collect: false, use: true }, '300000000000000009': { collect: false, use: false } },
      },
      manufacture: { channelId: '300000000000000009', autoUpdate: false },
      live: { channelId: '300000000000000002' },
      ticket: { accessRoleIds: ['200000000000000001'] },
      customer: { orderChannelId: '300000000000000012' },
    },
    settings: { adminRoleIds: ['200000000000000002'] },
  },
  {
    id: '100000000000000002', name: '週末打遊戲', icon: null,
    bound: ['music', 'valo', 'giveaway', 'rating'],
    facts: {},
    modules: { delta: { channelId: '300000000000000008' } },
    settings: { ...defaultSettings },
  },
  {
    id: '100000000000000003', name: '讀書會', icon: null,
    bound: [],
    facts: {},
    modules: {},
    settings: { ...defaultSettings },
  },
];

const mockChannels: Channel[] = [
  { id: '300000000000000001', name: '資訊', type: 4, parentId: null, position: 0 },
  { id: '300000000000000002', name: '公告', type: 5, parentId: '300000000000000001', position: 1 },
  { id: '300000000000000003', name: '歡迎', type: 0, parentId: '300000000000000001', position: 2 },
  { id: '300000000000000004', name: '管理', type: 4, parentId: null, position: 3 },
  { id: '300000000000000005', name: 'mochi-日誌', type: 0, parentId: '300000000000000004', position: 4 },
  { id: '300000000000000006', name: '管理員聊天', type: 0, parentId: '300000000000000004', position: 5 },
  { id: '300000000000000012', name: '派單明細', type: 0, parentId: '300000000000000004', position: 5 },
  { id: '300000000000000007', name: '聊天', type: 4, parentId: null, position: 6 },
  { id: '300000000000000008', name: '一般', type: 0, parentId: '300000000000000007', position: 7 },
  { id: '300000000000000009', name: '遊戲討論', type: 0, parentId: '300000000000000007', position: 8 },
  { id: '300000000000000010', name: '語音大廳', type: 2, parentId: '300000000000000007', position: 9 },
  { id: '300000000000000011', name: '閒聊', type: 0, parentId: null, position: 10 },
];

/** Mochi's own role is at position 7: roles above it (伺服器擁有者) are ones the bot cannot give. */
const mockRoles = (guildId: string): Role[] => [
  { id: guildId, name: '@everyone', color: 0, position: 0, managed: false },
  { id: '200000000000000001', name: '版主', color: 0x1B6E4C, position: 5, managed: false },
  { id: '200000000000000002', name: '管理團隊', color: 0xC0563F, position: 6, managed: false },
  { id: '200000000000000003', name: '活動小組', color: 0x3B82C4, position: 4, managed: false },
  { id: '200000000000000004', name: '成員', color: 0, position: 2, managed: false },
  { id: '200000000000000005', name: '遊戲夥伴', color: 0x8B5CC4, position: 3, managed: false },
  { id: '200000000000000006', name: 'Mochi', color: 0x6FCF9B, position: 7, managed: true },
  { id: '200000000000000007', name: '伺服器擁有者', color: 0xD4A017, position: 8, managed: false },
].map((role) => ({ ...role, manageable: role.id !== guildId && !role.managed && role.position < 7 }));

/** Stand-in for the bot's chat model list (data/ai_models.json): each model has its own reasoning choices. */
const mockModels = [
  { key: 'mochi-fast', name: 'Mochi 快速', reasoning: { default: 'off', options: [{ value: 'off', label: '關閉思考' }, { value: 'on', label: '開啟思考' }] } },
  { key: 'mochi-standard', name: 'Mochi 標準', reasoning: { default: 'medium', options: [{ value: 'low', label: '推理強度：低' }, { value: 'medium', label: '推理強度：中' }, { value: 'high', label: '推理強度：高' }] } },
  { key: 'mochi-deep', name: 'Mochi 深度', reasoning: { default: 'on', options: [{ value: 'on', label: '一律思考' }] } },
];

/** What the bot reports for a feature nobody has set up yet. */
const emptyStates: FeatureStates = {
  welcome: { channelId: null },
  reaction: { panels: 0, mappings: 0 },
  delta: { channelId: null },
  ai: { enabled: false, modelName: null, naturalChannels: 0, blockedChannels: 0 },
  music: { panelChannelId: null },
  'ticket-v2': { panelChannelId: null, buttons: 0 },
  valo: {},
  manufacture: { channelId: null, autoUpdate: false },
  live: { channelId: null, streamers: 0 },
  lottery: { pools: 0, activeSessions: 0 },
  ticket: { panelChannelId: null, accessRoles: 0 },
  weapon: {},
  customer: { orderChannelId: null },
  wallet: { members: 0, transactions: 0 },
  giveaway: { open: 0, total: 0 },
  rating: { companions: 0, reviews: 0 },
};


export class MockBotApi implements BotApi {
  constructor(private readonly ownerIds: string[] = []) {}

  /**
   * The bot lists guilds where the user passes admin_only. In the mock, the non-owner test
   * account (測試成員) is not an admin in 讀書會, so that guild is missing for them.
   */
  async getUserGuilds(userId: string) {
    return mockGuilds
      .filter((guild) => !(userId === MOCK_MEMBER_ID && guild.id === '100000000000000003'))
      .map(({ id, name, icon }) => ({ id, name, icon }));
  }

  async getUserAccess(userId: string) {
    return { owner: this.ownerIds.includes(userId) };
  }

  async getGuildFeatures(_userId: string, guildId: string) {
    const guild = this.guild(guildId);
    return features
      .filter((feature) => feature.scope === 'global' || (feature.scope !== 'owner' && guild.bound.includes(feature.id)))
      .map((feature) => {
        const id = feature.id as FeatureId;
        return { id, state: this.stateOf(guild, id) } as GuildFeature;
      });
  }

  async getGuildSettings(_userId: string, guildId: string) {
    return structuredClone(this.guild(guildId).settings);
  }

  async updateGuildSettings(_userId: string, guildId: string, patch: Partial<GuildSettings>) {
    const guild = this.guild(guildId);
    guild.settings = { ...guild.settings, ...structuredClone(patch) };
    return structuredClone(guild.settings);
  }

  async getModuleSettings(_userId: string, guildId: string, featureId: string) {
    return this.moduleValues(this.guild(guildId), featureId as FeatureId);
  }

  async updateModuleSettings(_userId: string, guildId: string, featureId: string, patch: ModuleValues) {
    const guild = this.guild(guildId);
    const id = featureId as FeatureId;
    const feature = getFeature(id);
    if (!feature?.settings) throw new BotApiError('Feature has no settings', 404);
    const previous = guild.modules[id];
    const updated = { ...previous, ...structuredClone(patch) };
    if (id === 'ai' && patch.sharedMemory) {
      const stored = { ...(previous?.sharedMemory as MatrixValue | undefined) };
      for (const [channelId, row] of Object.entries(patch.sharedMemory as MatrixValue)) {
        stored[channelId] = { ...stored[channelId], ...row };
      }
      updated.sharedMemory = stored;
    }
    guild.modules[id] = updated;
    return this.moduleValues(guild, id);
  }

  async getModuleOptions(_userId: string, guildId: string, featureId: string): Promise<ModuleOptions> {
    const guild = this.guild(guildId);
    if (featureId === 'ai') {
      const current = mockModels.find((model) => model.key === this.moduleValues(guild, 'ai').modelKey) ?? mockModels[1];
      return {
        modelKey: { default: mockModels[1].key, options: mockModels.map((model) => ({ value: model.key, label: model.name })) },
        thinkingMode: { ...current.reasoning, byParent: Object.fromEntries(mockModels.map((model) => [model.key, model.reasoning])) },
      };
    }
    return {};
  }

  async owner<T>(userId: string, method: string, path: string, body: unknown = {}) {
    if (!this.ownerIds.includes(userId)) throw new BotApiError('Owner only', 404);
    const host: ScopeHost = {
      // The bot's guilds: the dashboard's mock guilds plus its own backend guild.
      guilds: [...mockGuilds.map((guild, index) => ({ id: guild.id, name: guild.name, memberCount: [128, 42, 17][index] ?? 10 })),
        { id: '100000000000000009', name: 'Mochi 後台', memberCount: 3 }],
      bound: (id) => mockGuilds.filter((guild) => guild.bound.includes(id)).map((guild) => guild.id),
      setBound: (id, guildIds) => {
        for (const guild of mockGuilds) guild.bound = guild.bound.filter((item) => item !== id).concat(guildIds.includes(guild.id) ? [id] : []);
      },
    };
    return structuredClone(mockOwner(host, method, path, (body ?? {}) as Record<string, unknown>)) as T;
  }

  async data<T>(userId: string, guildId: string, method: 'GET' | 'POST' | 'DELETE', path: string, body: unknown = {}, query = new URLSearchParams()) {
    const guild = this.guild(guildId);
    if (path.startsWith('/live') && guild.bound.includes('live')) mockSetLiveChannel(guildId, this.moduleValues(guild, 'live').channelId as string | null);
    if (path.startsWith('/customer') && guild.bound.includes('customer')) mockSetCustomerChannel(guildId, this.moduleValues(guild, 'customer').orderChannelId as string | null);
    const actor = userId === MOCK_MEMBER_ID ? '測試成員' : '測試管理員';
    return structuredClone(mockData(guildId, method, path, (body ?? {}) as Record<string, unknown>, query, actor)) as T;
  }

  async dataFile(_userId: string, guildId: string, path: string) {
    this.guild(guildId);
    const file = mockDataFile(guildId, path);
    return { filename: file.filename, type: 'text/csv; charset=utf-8', body: new TextEncoder().encode(file.body).buffer as ArrayBuffer };
  }

  async getChannels(_userId: string, guildId: string) {
    this.guild(guildId);
    return mockChannels;
  }

  async getRoles(_userId: string, guildId: string) {
    this.guild(guildId);
    return mockRoles(guildId);
  }

  /** Stored values over manifest defaults; AI model defaults come from the model list. */
  private moduleValues(guild: MockGuild, id: FeatureId): ModuleValues {
    const feature = getFeature(id);
    if (!feature?.settings) throw new BotApiError('Feature has no settings', 404);
    const stored = guild.modules[id] ?? {};
    const values: ModuleValues = {};
    for (const setting of feature.settings) values[setting.key] = structuredClone(stored[setting.key] ?? setting.default ?? null);
    if (id === 'ai') {
      const model = mockModels.find((item) => item.key === values.modelKey) ?? mockModels[1];
      values.modelKey = model.key;
      values.thinkingMode ??= model.reasoning.default;
      const stored = values.sharedMemory as MatrixValue;
      const natural = new Set(values.naturalChannelIds as string[]);
      values.sharedMemory = Object.fromEntries(mockChannels.filter((channel) => TEXT_CHANNEL_TYPES.includes(channel.type))
        .map(({ id }) => [id, {
          collect: natural.has(id) || (stored[id]?.collect ?? false),
          use: natural.has(id) || (stored[id]?.use ?? false),
        }]));
    }
    return values;
  }

  /** What GET /features reports: facts, with the parts that are settings read from the settings. */
  private stateOf(guild: MockGuild, id: FeatureId): FeatureStates[FeatureId] {
    const fromData = mockDataFacts(guild.id) as Partial<Record<FeatureId, object>>;
    const base = { ...emptyStates[id], ...guild.facts[id], ...fromData[id] } as Record<string, unknown>;
    if (!getFeature(id)?.settings) return base as FeatureStates[FeatureId];
    const values = this.moduleValues(guild, id);
    switch (id) {
      case 'welcome': case 'delta': case 'live': return { ...base, channelId: values.channelId } as FeatureStates[FeatureId];
      case 'customer': return { orderChannelId: values.orderChannelId as string | null };
      case 'manufacture': return { channelId: values.channelId as string | null, autoUpdate: Boolean(values.autoUpdate) };
      case 'ticket': return { ...base, accessRoles: (values.accessRoleIds as string[]).length } as FeatureStates[FeatureId];
      case 'ai': return {
        enabled: Boolean(values.enabled),
        modelName: mockModels.find((model) => model.key === values.modelKey)?.name ?? null,
        naturalChannels: (values.naturalChannelIds as string[]).length,
        blockedChannels: (values.blockedChannelIds as string[]).length,
      };
      default: return base as FeatureStates[FeatureId];
    }
  }


  private guild(guildId: string) {
    const guild = mockGuilds.find((item) => item.id === guildId);
    if (!guild) throw new BotApiError('Unknown guild', 404);
    return guild;
  }
}

export { HttpBotApi };

let instance: BotApi | undefined;

export function getBotApi(): BotApi {
  if (instance) return instance;
  if (BOT_API_MODE === 'http') {
    if (!BOT_API_URL || !CF_ACCESS_CLIENT_ID || !CF_ACCESS_CLIENT_SECRET || !BOT_API_SECRET) {
      throw new BotApiError('Missing HTTP bot API settings', 503, BOT_UNAVAILABLE);
    }
    instance = new HttpBotApi(BOT_API_URL, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, BOT_API_SECRET);
  } else {
    const owners = (MOCK_OWNER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
    instance = new MockBotApi(owners);
  }
  return instance;
}
