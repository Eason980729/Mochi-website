import manifest from '../../data/features.json';

export type Scope = 'global' | 'optional' | 'custom' | 'owner';
export type Tab = 'overview' | 'settings' | 'layout' | 'manage' | 'data' | 'advanced';
export type SettingType =
  | 'boolean' | 'number' | 'text' | 'textarea'
  | 'select' | 'channel' | 'channels' | 'role' | 'roles' | 'color'
  /** A table of channels, each with one checkbox per column (e.g. AI shared memory Collect / Use). */
  | 'channelMatrix';

export interface SettingOption { value: string; label: string; description?: string }

export interface Setting {
  key: string;
  label: string;
  type: SettingType;
  default?: unknown;
  /** type = select with a fixed list. */
  options?: SettingOption[];
  /** select: the list comes from the bot (GET /guilds/:guildId/modules/:id/options). */
  optionsFrom?: 'bot';
  /** select: the bot's list depends on another setting's value (e.g. thinking mode per model). */
  dependsOn?: string;
  min?: number;
  max?: number;
  /** text / textarea: limit set by the website (see the spec for where each comes from). */
  maxLength?: number;
  /** A value is needed: the command has no way to clear it (channel, select) or takes no empty text. */
  required?: boolean;
  /** channels / roles: the command can only add, so saved items cannot be removed (e.g. /ticket access). */
  addOnly?: boolean;
  /** Shown but changed only with a command (e.g. /manufacture setup posts a message). */
  readonly?: boolean;
  /** type = channelMatrix: the checkbox columns. */
  columns?: { key: string; label: string }[];
  /** type = channelMatrix: rows for channels listed in this channels setting are forced fully on. */
  forcedBy?: string;
  /**
   * type = channelMatrix: rows for channels listed in this channels setting cannot change, because the
   * command runs in the channel itself and is refused there (AI shared memory in a blocked channel).
   */
  lockedBy?: string;
  /** type = channels: channels chosen in this other setting cannot be picked here. */
  conflictsWith?: string;
  /** Slash command(s) that change the same value, shown as a hint. */
  command?: string;
  description?: string;
}

export interface Feature {
  /** Matches the slash command name, e.g. "ticket-v2". */
  id: string;
  name: string;
  /** One-line description, shown on the overview tab. */
  description: string;
  scope: Scope;
  tabs: Tab[];
  settings?: Setting[];
  /** Behaviour the bot hard-codes, listed read-only on the settings tab. */
  fixed?: string[];
  status: 'available' | 'coming_soon';
}

export const features = manifest.features as Feature[];

/**
 * Parts on hold (spec §8, stage 4): the manifest and spec keep them, the dashboard does not show them.
 * The "layout" tab and the template library come back by emptying this list.
 */
export const ON_HOLD = { tabs: ['layout'] as Tab[], templates: true };

/** Standard tab order and labels; a feature shows only the tabs its manifest lists. */
export const tabs: { id: Tab; label: string; stage: number }[] = [
  { id: 'overview', label: '概要', stage: 2 },
  { id: 'manage', label: '管理', stage: 5 },
  { id: 'settings', label: '設定', stage: 3 },
  { id: 'layout', label: '訊息樣式', stage: 4 },
  { id: 'data', label: '資料', stage: 5 },
  { id: 'advanced', label: '進階', stage: 3 },
];

export const scopeLabels: Record<Exclude<Scope, 'owner'>, string> = {
  global: '基本功能',
  optional: '擴充功能',
  custom: '專屬功能',
};

export const getFeature = (id: string) => features.find((feature) => feature.id === id);
export const featureTabs = (feature: Feature) =>
  tabs.filter((tab) => feature.tabs.includes(tab.id) && !ON_HOLD.tabs.includes(tab.id));

/** Stage the dashboard has reached: tabs from later stages show "即將推出". */
export const CURRENT_STAGE = 3;
/** Stage 5 ships the manage (things to act on) and data (records to look up) tabs in batches: ready for these features. */
export const DATA_READY = new Set(['reaction', 'live', 'lottery', 'weapon', 'ticket', 'ticket-v2', 'customer', 'wallet', 'giveaway', 'rating']);
export const isTabReady = (feature: Feature, tab: Tab) =>
  tab === 'manage' || tab === 'data'
    ? DATA_READY.has(feature.id)
    : (tabs.find((item) => item.id === tab)?.stage ?? Infinity) <= CURRENT_STAGE
      && (tab !== 'settings' || Boolean(feature.settings?.length));
