import manifest from '../../data/features.json';

export type Scope = 'global' | 'optional' | 'custom' | 'owner';
export type Tab = 'overview' | 'settings' | 'layout' | 'data' | 'advanced';
export type SettingType =
  | 'boolean' | 'number' | 'text' | 'textarea'
  | 'select' | 'channel' | 'channels' | 'role' | 'roles' | 'color'
  /** A table of channels, each with one checkbox per column (e.g. AI shared memory Collect / Use). */
  | 'channelMatrix';

export interface Setting {
  key: string;
  label: string;
  type: SettingType;
  default?: unknown;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  /** type = channelMatrix: the checkbox columns. */
  columns?: { key: string; label: string }[];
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
  status: 'available' | 'coming_soon';
}

export const features = manifest.features as Feature[];

/** Standard tab order and labels; a feature shows only the tabs its manifest lists. */
export const tabs: { id: Tab; label: string; stage: number }[] = [
  { id: 'overview', label: '概要', stage: 2 },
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
export const featureTabs = (feature: Feature) => tabs.filter((tab) => feature.tabs.includes(tab.id));
