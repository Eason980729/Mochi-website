/**
 * Setup state of each feature, as GET /guilds/:guildId/features returns it, and how the dashboard
 * reads it. The bot reports plain facts (channel IDs, counts); whether a feature counts as set up
 * is decided here, following what the bot itself needs before the feature does anything.
 */

/** Facts per feature. Features with nothing to set up (music, valo, weapon, wallet, giveaway, rating) report no "configured". */
export interface FeatureStates {
  welcome: { channelId: string | null };
  reaction: { panels: number; mappings: number };
  delta: { channelId: string | null };
  ai: { enabled: boolean; modelName: string | null; naturalChannels: number; blockedChannels: number };
  music: { panelChannelId: string | null };
  'ticket-v2': { panelChannelId: string | null; buttons: number };
  valo: Record<string, never>;
  manufacture: { channelId: string | null; autoUpdate: boolean };
  live: { channelId: string | null; streamers: number };
  lottery: { pools: number; activeSessions: number };
  ticket: { panelChannelId: string | null; accessRoles: number };
  weapon: Record<string, never>;
  customer: { orderChannelId: string | null };
  wallet: { members: number; transactions: number };
  giveaway: { open: number; total: number };
  rating: { companions: number; reviews: number };
}

export type FeatureId = keyof FeatureStates;

/** One guild feature as the bot reports it: available here (Global or bound), with its facts. */
export type GuildFeature = { [K in FeatureId]: { id: K; state: FeatureStates[K] } }[FeatureId];

export interface FeatureSetup {
  /** true / false: set up or not (sidebar dot); null: nothing to set up, so no dot. */
  configured: boolean | null;
  /** Main line on the overview tab. */
  summary: string;
  /** Extra lines (counts). */
  details: string[];
  /**
   * What to do next. `settings`: it can be done on the settings tab, so the overview links there
   * and lists the command as the other way. Otherwise only the command text is shown.
   */
  hint?: { text: string; command: string; settings?: boolean };
}

type ChannelName = (id: string) => string;

const describers: { [K in FeatureId]: (state: FeatureStates[K], channel: ChannelName) => FeatureSetup } = {
  welcome: ({ channelId }, channel) => channelId
    ? { configured: true, summary: `歡迎訊息會發到 ${channel(channelId)}。`, details: [] }
    : { configured: false, summary: '尚未設定發送頻道，新成員加入時不會發送歡迎訊息。', details: [], hint: { text: '可以用 /welcome channel 設定。', command: '/welcome channel', settings: true } },

  reaction: ({ panels, mappings }) => {
    if (panels === 0) return { configured: false, summary: '還沒有反應身分組面板。', details: [], hint: { text: '可以在頻道裡用 /reaction panel 建立。', command: '/reaction panel' } };
    if (mappings === 0) return { configured: false, summary: `有 ${panels} 個面板，但還沒有綁定身分組。`, details: [], hint: { text: '可以用 /reaction add 綁定 emoji 與身分組。', command: '/reaction add' } };
    return { configured: true, summary: `有 ${panels} 個面板，共 ${mappings} 個身分組可以領取。`, details: [] };
  },

  delta: ({ channelId }, channel) => channelId
    ? { configured: true, summary: `每天 08:00 會把每日密碼發到 ${channel(channelId)}。`, details: [] }
    : { configured: false, summary: '尚未設定發送頻道，不會發送每日密碼。', details: [], hint: { text: '可以用 /delta channel 設定。', command: '/delta channel', settings: true } },

  ai: ({ enabled, modelName, naturalChannels, blockedChannels }) => enabled
    ? {
      configured: true,
      summary: `伺服器 AI 已開啟${modelName ? `，使用 ${modelName}` : ''}。`,
      details: [`自然對話頻道 ${naturalChannels} 個・隔離頻道 ${blockedChannels} 個`],
    }
    : { configured: false, summary: '伺服器 AI 尚未開啟，成員還不能使用 AI 聊天。', details: [], hint: { text: '可以用 /ai enable 開啟。', command: '/ai enable', settings: true } },

  music: ({ panelChannelId }, channel) => ({
    configured: null,
    summary: panelChannelId ? `音樂面板在 ${channel(panelChannelId)}。` : '還沒有音樂面板，成員仍可以直接用 /music 指令。',
    details: [],
    hint: panelChannelId ? undefined : { text: '可以在頻道裡用 /music panel 建立面板。', command: '/music panel' },
  }),

  'ticket-v2': ({ panelChannelId, buttons }, channel) => {
    if (!panelChannelId) return { configured: false, summary: '還沒有客服面板。', details: [], hint: { text: '可以在頻道裡用 /ticket-v2 panel 建立。', command: '/ticket-v2 panel' } };
    if (buttons === 0) return { configured: false, summary: `客服面板在 ${channel(panelChannelId)}，但還沒有按鈕，成員無法開單。`, details: [], hint: { text: '可以用 /ticket-v2 button-add 新增按鈕。', command: '/ticket-v2 button-add' } };
    return { configured: true, summary: `客服面板在 ${channel(panelChannelId)}，共 ${buttons} 個按鈕。`, details: [] };
  },

  valo: () => ({ configured: null, summary: '沒有需要設定的項目，成員各自用 /valo login 連結帳號。', details: [] }),

  manufacture: ({ channelId, autoUpdate }, channel) => {
    if (!channelId) return { configured: false, summary: '尚未設定推薦頻道。', details: [], hint: { text: '可以在頻道裡用 /manufacture setup 設定。', command: '/manufacture setup' } };
    if (!autoUpdate) return { configured: false, summary: `推薦頻道是 ${channel(channelId)}，但自動更新已停用。`, details: [], hint: { text: '可以用 /manufacture setup 重新啟用。', command: '/manufacture setup', settings: true } };
    return { configured: true, summary: `生產推薦在 ${channel(channelId)}，每 30 分鐘自動更新。`, details: [] };
  },

  live: ({ channelId, streamers }, channel) => {
    if (!channelId) {
      return {
        configured: false, summary: '尚未設定通知頻道，不會發送開台通知。',
        details: streamers > 0 ? [`已加入 ${streamers} 位主播。`] : [],
        hint: { text: '可以用 /live channel 設定。', command: '/live channel', settings: true },
      };
    }
    if (streamers === 0) return { configured: false, summary: `通知頻道是 ${channel(channelId)}，但還沒有加入主播。`, details: [], hint: { text: '可以用 /live add 新增。', command: '/live add' } };
    return { configured: true, summary: `${streamers} 位主播的開台通知會發到 ${channel(channelId)}。`, details: [] };
  },

  lottery: ({ pools, activeSessions }) => pools > 0
    ? { configured: true, summary: `有 ${pools} 個抽獎池。`, details: [`進行中的抽獎 ${activeSessions} 場`] }
    : { configured: false, summary: '還沒有抽獎池。', details: [], hint: { text: '可以用 /lottery pool create 建立。', command: '/lottery pool create' } },

  ticket: ({ panelChannelId, accessRoles }, channel) => panelChannelId
    ? { configured: true, summary: `客服中心面板在 ${channel(panelChannelId)}。`, details: [`可查看所有客服單的身分組 ${accessRoles} 個`] }
    : { configured: false, summary: '還沒有客服中心面板。', details: [], hint: { text: '可以在頻道裡用 /ticket panel 建立。', command: '/ticket panel' } },

  weapon: () => ({ configured: null, summary: '沒有需要設定的項目，成員可以直接用 /weapon 分享與查詢。', details: [] }),

  customer: ({ orderChannelId }, channel) => orderChannelId
    ? { configured: true, summary: `會讀取 ${channel(orderChannelId)} 的派單明細來統計。`, details: [] }
    : { configured: false, summary: '尚未設定派單明細頻道，不會統計消費。', details: [], hint: { text: '可以用 /customer channel 設定。', command: '/customer channel', settings: true } },

  wallet: ({ members, transactions }) => members > 0
    ? { configured: null, summary: `${members.toLocaleString('en-US')} 位成員有錢包紀錄，共 ${transactions.toLocaleString('en-US')} 筆異動。`, details: [] }
    : { configured: null, summary: '還沒有成員有錢包紀錄。', details: [], hint: { text: '可以用 /wallet add 為成員儲值，或在頻道裡用 /wallet panel 建立面板。', command: '/wallet add' } },

  giveaway: ({ open, total }) => total > 0
    ? { configured: null, summary: open > 0 ? `有 ${open} 場抽獎正在進行。` : '目前沒有進行中的抽獎。', details: [`這個伺服器共辦過 ${total.toLocaleString('en-US')} 場抽獎`] }
    : { configured: null, summary: '還沒有任何抽獎。', details: [], hint: { text: '可以在頻道裡用 /giveaway button 建立第一場抽獎。', command: '/giveaway button' } },

  rating: ({ companions, reviews }) => companions > 0 || reviews > 0
    ? { configured: null, summary: `登記中的陪玩 ${companions.toLocaleString('en-US')} 位，共 ${reviews.toLocaleString('en-US')} 則評價。`, details: [] }
    : { configured: null, summary: '還沒有登記任何陪玩。', details: [], hint: { text: '可以在陪玩的名片貼文裡用 /rating register 登記。', command: '/rating register' } },
};

/** Overview text for one feature. `channel` turns an ID into a display name such as "#歡迎". */
export function describeSetup(feature: GuildFeature, channel: ChannelName): FeatureSetup {
  const describe = describers[feature.id] as (state: unknown, channel: ChannelName) => FeatureSetup;
  return describe(feature.state, channel);
}

/** Set up or not, without channel names (sidebar, overview list). */
export const isConfigured = (feature: GuildFeature) => describeSetup(feature, () => '').configured;
