/**
 * Shared shapes for feature settings ("設定" tabs). Used both by the server (validation) and by
 * the browser (the settings form), so nothing here may import server-only modules.
 */
import type { Setting, SettingOption } from './manifest';

/** A feature's settings as GET /guilds/:guildId/modules/:id returns them, keyed by manifest key. */
export type ModuleValues = Record<string, unknown>;

export interface OptionSet {
  options: SettingOption[];
  /** Value to use when nothing is chosen yet, or when the parent setting changes. */
  default?: string;
}

/**
 * Lists the bot provides for settings with `optionsFrom: 'bot'` (GET /guilds/:guildId/modules/:id/options),
 * keyed by setting key. A setting with `dependsOn` reads `byParent[<parent value>]`.
 */
export type ModuleOptions = Record<string, OptionSet & { byParent?: Record<string, OptionSet> }>;

/** channelMatrix value: channel ID → column key → checked. Rows with nothing checked are left out. */
export type MatrixValue = Record<string, Record<string, boolean>>;

/** Discord channel types the bot accepts as a text channel: 0 text, 5 announcement. */
export const TEXT_CHANNEL_TYPES = [0, 5];

/** The choices for a select or order setting, given the current form values. */
export function optionSetFor(setting: Setting, values: ModuleValues, options: ModuleOptions): OptionSet {
  if (setting.options) return { options: setting.options };
  const entry = options[setting.key];
  if (!entry) return { options: [] };
  if (setting.dependsOn) return entry.byParent?.[String(values[setting.dependsOn] ?? '')] ?? { options: [] };
  return entry;
}

/** Drops matrix rows with nothing checked and unknown columns, so equal tables compare equal. */
export function normalizeMatrix(value: MatrixValue, columns: { key: string }[]): MatrixValue {
  const result: MatrixValue = {};
  for (const id of Object.keys(value).sort()) {
    const row = Object.fromEntries(columns.map((column) => [column.key, value[id]?.[column.key] === true]));
    if (Object.values(row).some(Boolean)) result[id] = row;
  }
  return result;
}

/** What the browser gets for channel pickers: text channels only, in Discord order. */
export interface ChannelOption { id: string; name: string; category: string | null }
/** What the browser gets for role pickers: assignable roles, highest first. */
export interface RoleOption { id: string; name: string; color: number }

/** Groups consecutive channels under their category, keeping the given (Discord) order. */
export function groupByCategory(channels: ChannelOption[]) {
  const groups: { category: string | null; channels: ChannelOption[] }[] = [];
  for (const channel of channels) {
    const group = groups.find((item) => item.category === channel.category);
    if (group) group.channels.push(channel);
    else groups.push({ category: channel.category, channels: [channel] });
  }
  return groups;
}
