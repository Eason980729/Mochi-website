/**
 * Dashboard data access. Pages only talk to the bot through this interface, so swapping the
 * mock for the real bot API later changes no page. Server-side only: the browser never calls
 * the bot. Every call carries the signed-in Discord user ID; the bot has the final say on access.
 */
import { BOT_API_MODE, BOT_API_URL, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, MOCK_OWNER_IDS } from 'astro:env/server';
import { features, getFeature } from './manifest';
import { defaultSettings, type GuildSettings } from './general';
import type { ModuleOptions, ModuleValues } from './settings';
import type { FeatureId, FeatureStates, GuildFeature } from './status';

export type { GuildFeature, GuildSettings, ModuleOptions, ModuleValues };

export interface Guild {
  id: string;
  name: string;
  /** Discord icon hash, or null for the default initials badge. */
  icon: string | null;
}

export interface SettingsChange {
  /** ISO 8601 time. */
  at: string;
  userName: string;
  /** Manifest feature ID, or null for the general settings pages. */
  featureId: string | null;
  summary: string;
}

/** One feature's bindings, as `/scope 查看` shows them (GET /owner/scope). */
export interface ScopeBinding {
  featureId: string;
  /** Guilds the feature is bound to; empty for Global and Owner features, which cannot be bound. */
  guildIds: string[];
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
  /** GET /guilds/:guildId/features: features this guild may use (Global + bound), each with its setup state. */
  getGuildFeatures(userId: string, guildId: string): Promise<GuildFeature[]>;
  /** GET /guilds/:guildId/changes (proposed addition to the contract draft): newest first. */
  getRecentChanges(userId: string, guildId: string, limit?: number): Promise<SettingsChange[]>;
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
  /** GET /owner/scope: every feature's bindings. The bot refuses anyone but the owner. */
  getOwnerScope(userId: string): Promise<ScopeBinding[]>;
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
  /** Setup facts that are not settings (panels, counts); features left out report their empty state. */
  facts: Partial<FeatureStates>;
  /** Stored settings per feature; missing keys fall back to the manifest default. */
  modules: Partial<Record<FeatureId, ModuleValues>>;
  /** ticket-v2 panel buttons (only their count is shown, on the overview). */
  ticketButtons: { id: number; name: string }[];
  settings: GuildSettings;
  changes: SettingsChange[];
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const mockGuilds: MockGuild[] = [
  {
    id: '100000000000000001', name: 'Mochi 測試伺服器', icon: null,
    bound: ['ai', 'music', 'ticket-v2', 'valo', 'manufacture', 'live', 'lottery', 'ticket'],
    facts: {
      reaction: { panels: 2, mappings: 5 },
      music: { panelChannelId: '300000000000000008' },
      'ticket-v2': { panelChannelId: '300000000000000002', buttons: 0 },
      live: { channelId: null, streamers: 3 },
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
      'ticket-v2': { panelContent: '有任何問題，請點下方按鈕開單。' },
      manufacture: { channelId: '300000000000000009', autoUpdate: false },
      live: { channelId: '300000000000000002' },
      ticket: { accessRoleIds: ['200000000000000001'] },
    },
    ticketButtons: [{ id: 1, name: '購買諮詢' }, { id: 2, name: '售後服務' }, { id: 3, name: '合作洽談' }],
    settings: { adminRoleIds: ['200000000000000002'] },
    changes: [
      { at: minutesAgo(12), userName: 'eason', featureId: 'welcome', summary: '更新了歡迎訊息的發送頻道' },
      { at: minutesAgo(95), userName: 'eason', featureId: null, summary: '更新了管理角色' },
      { at: minutesAgo(60 * 26), userName: 'mod_hana', featureId: 'live', summary: '新增了直播主「mochi_live」' },
      { at: minutesAgo(60 * 24 * 3), userName: 'eason', featureId: 'reaction', summary: '新增了反應身分組面板「遊戲身分」' },
      { at: minutesAgo(60 * 24 * 6), userName: 'mod_hana', featureId: 'ai', summary: '開啟了伺服器 AI' },
    ],
  },
  {
    id: '100000000000000002', name: '週末打遊戲', icon: null,
    bound: ['music', 'valo'],
    facts: {},
    modules: { delta: { channelId: '300000000000000008' } },
    ticketButtons: [],
    settings: { ...defaultSettings },
    changes: [],
  },
  {
    id: '100000000000000003', name: '讀書會', icon: null,
    bound: [],
    facts: {},
    modules: {},
    ticketButtons: [],
    settings: { ...defaultSettings },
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

/** Stand-in for the bot's chat model list (data/ai_models.json): each model has its own reasoning choices. */
const mockModels = [
  { key: 'mochi-fast', name: 'Mochi 快速', speed: '快', reasoning: { default: 'off', options: [{ value: 'off', label: '關閉思考' }, { value: 'on', label: '開啟思考' }] } },
  { key: 'mochi-standard', name: 'Mochi 標準', speed: '中等', reasoning: { default: 'medium', options: [{ value: 'low', label: '推理強度：低' }, { value: 'medium', label: '推理強度：中' }, { value: 'high', label: '推理強度：高' }] } },
  { key: 'mochi-deep', name: 'Mochi 深度', speed: '慢', reasoning: { default: 'on', options: [{ value: 'on', label: '一律思考' }] } },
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
};

const settingLabels: Record<keyof GuildSettings, string> = { adminRoleIds: '管理角色' };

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
    return features
      .filter((feature) => feature.scope === 'global' || (feature.scope !== 'owner' && guild.bound.includes(feature.id)))
      .map((feature) => {
        const id = feature.id as FeatureId;
        return { id, state: this.stateOf(guild, id) } as GuildFeature;
      });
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

  async getModuleSettings(_userId: string, guildId: string, featureId: string) {
    return this.moduleValues(this.guild(guildId), featureId as FeatureId);
  }

  async updateModuleSettings(userId: string, guildId: string, featureId: string, patch: ModuleValues) {
    const guild = this.guild(guildId);
    const id = featureId as FeatureId;
    const feature = getFeature(id);
    if (!feature?.settings) throw new BotApiError('Feature has no settings', 404);
    const before = this.moduleValues(guild, id);
    guild.modules[id] = { ...guild.modules[id], ...structuredClone(patch) };
    const after = this.moduleValues(guild, id);
    const changed = feature.settings.filter((setting) => JSON.stringify(before[setting.key]) !== JSON.stringify(after[setting.key]));
    if (changed.length) this.log(guild, userId, id, `更新了${feature.name}的${changed.map((setting) => setting.label).join('、')}`);
    return after;
  }

  async getModuleOptions(_userId: string, guildId: string, featureId: string): Promise<ModuleOptions> {
    this.guild(guildId);
    if (featureId === 'ai') {
      return {
        modelKey: { default: mockModels[1].key, options: mockModels.map((model) => ({ value: model.key, label: model.name, description: `速度：${model.speed}` })) },
        thinkingMode: { options: [], byParent: Object.fromEntries(mockModels.map((model) => [model.key, model.reasoning])) },
      };
    }
    return {};
  }

  async getOwnerScope(userId: string) {
    if (!this.ownerIds.includes(userId)) throw new BotApiError('Owner only', 404);
    return features.map((feature) => ({
      featureId: feature.id,
      guildIds: feature.scope === 'optional' || feature.scope === 'custom'
        ? mockGuilds.filter((guild) => guild.bound.includes(feature.id)).map((guild) => guild.id)
        : [],
    }));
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
    }
    return values;
  }

  /** What GET /features reports: facts, with the parts that are settings read from the settings. */
  private stateOf(guild: MockGuild, id: FeatureId): FeatureStates[FeatureId] {
    const base = { ...emptyStates[id], ...guild.facts[id] } as Record<string, unknown>;
    if (!getFeature(id)?.settings) return base as FeatureStates[FeatureId];
    const values = this.moduleValues(guild, id);
    switch (id) {
      case 'welcome': case 'delta': case 'live': return { ...base, channelId: values.channelId } as FeatureStates[FeatureId];
      case 'customer': return { orderChannelId: values.orderChannelId as string | null };
      case 'manufacture': return { channelId: values.channelId as string | null, autoUpdate: Boolean(values.autoUpdate) };
      case 'ticket': return { ...base, accessRoles: (values.accessRoleIds as string[]).length } as FeatureStates[FeatureId];
      case 'ticket-v2': return { ...base, buttons: guild.ticketButtons.length } as FeatureStates[FeatureId];
      case 'ai': return {
        enabled: Boolean(values.enabled),
        modelName: mockModels.find((model) => model.key === values.modelKey)?.name ?? null,
        naturalChannels: (values.naturalChannelIds as string[]).length,
        blockedChannels: (values.blockedChannelIds as string[]).length,
      };
      default: return base as FeatureStates[FeatureId];
    }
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

  getModuleSettings(userId: string, guildId: string, featureId: string) {
    return this.request<ModuleValues>(userId, `/guilds/${guildId}/modules/${featureId}`);
  }

  updateModuleSettings(userId: string, guildId: string, featureId: string, patch: ModuleValues) {
    return this.request<ModuleValues>(userId, `/guilds/${guildId}/modules/${featureId}`, {
      method: 'PATCH', body: JSON.stringify(patch),
    });
  }

  getModuleOptions(userId: string, guildId: string, featureId: string) {
    return this.request<ModuleOptions>(userId, `/guilds/${guildId}/modules/${featureId}/options`);
  }

  getOwnerScope(userId: string) {
    return this.request<ScopeBinding[]>(userId, '/owner/scope');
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
