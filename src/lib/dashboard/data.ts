/**
 * Data tabs (stage 5): what the bot API returns for each feature's records, and the limits its
 * commands enforce. Shared by the server routes and the islands, so no server imports here.
 * Every write mirrors one slash command; the comments name it.
 */

// ---- reaction (/reaction add, remove, delete, list) ------------------------------------------

export interface ReactionMapping {
  emoji: string;
  roleId: string;
  /** Shown on the panel; the bot stores the role mention when it was left empty. */
  label: string;
}

export interface ReactionPanel {
  messageId: string;
  channelId: string;
  title: string;
  description: string;
  createdAt: string;
  mappings: ReactionMapping[];
}

/** Discord allows 20 different reactions on one message; /reaction add fails past that. */
export const REACTION_MAX_MAPPINGS = 20;
export const REACTION_EMOJI_MAX = 100;
export const REACTION_LABEL_MAX = 100;

// ---- live (/live add, remove, list, test, notify) ----------------------------------------------

export const LIVE_PLATFORMS = ['YouTube', 'Twitch', 'TikTok'] as const;
export type LivePlatform = (typeof LIVE_PLATFORMS)[number];
export const LIVE_NAME_MAX = 100;
export const LIVE_URL_MAX = 500;

export interface LiveStreamer {
  id: number;
  platform: LivePlatform;
  name: string;
  url: string;
  isLive: boolean;
  lastTitle: string;
  lastLiveUrl: string;
  lastError: string;
  lastCheckedAt: string | null;
}

export interface LiveData {
  channelId: string | null;
  streamers: LiveStreamer[];
}

/** /live test and /live notify answer with the streamer's new state and the bot's message. */
export interface LiveActionResult {
  data: LiveData;
  message: string;
}

// ---- lottery (/lottery pool create, manage, list, delete; /lottery stop, info, records) ---------

export const LOTTERY_POOL_NAME_MAX = 80;
export const LOTTERY_PRIZE_NAME_MAX = 120;
/** The prize modal's weight box takes at most 4 digits, at least 1. */
export const LOTTERY_WEIGHT_MAX = 9999;

export interface LotteryPrize {
  id: number;
  name: string;
  weight: number;
}

export interface LotteryPool {
  id: number;
  name: string;
  createdAt: string;
  prizes: LotteryPrize[];
  /** Active sessions started from this pool: the pool cannot be deleted while there are any. */
  activeSessions: number;
}

export type LotterySessionStatus = 'active' | 'ended' | 'stopped';

export interface LotterySession {
  id: number;
  poolName: string;
  channelId: string;
  drawsTotal: number;
  drawsRemaining: number;
  status: LotterySessionStatus;
  createdAt: string;
  endedAt: string | null;
}

export interface LotteryRecord {
  id: number;
  userName: string;
  prizeName: string;
  createdAt: string;
}

export interface LotteryData {
  pools: LotteryPool[];
  sessions: LotterySession[];
}

// ---- weapon (/weapon search) ---------------------------------------------------------------------

/** The bot's fixed weapon type list (cogs/custom/weapon_codes.py WEAPON_TYPES). */
export const WEAPON_TYPES = ['步槍', '衝鋒槍', '霰彈槍', '輕機槍', '精準射手步槍', '狙擊步槍', '手槍', '特殊武器'] as const;

export interface WeaponCode {
  id: number;
  userName: string;
  weaponType: string;
  weaponName: string;
  modeName: string;
  code: string;
  fullCode: string;
  description: string;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const WEAPON_PAGE_SIZE = 20;
