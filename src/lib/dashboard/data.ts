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

// ---- Discord ------------------------------------------------------------------------------------
/** Discord allows a channel to be renamed about twice per 10 minutes. */
export const CHANNEL_RENAME_LIMIT = { count: 2, windowSeconds: 600 };
export const CHANNEL_NAME_MAX = 100;
/** A rename the bot made: the ticket as it is now, and the channel's new name. */
export interface RenameResult<T> {
  ticket: T;
  channelName: string;
}

// ---- ticket (v1, /ticket) — independent of ticket-v2 --------------------------------------------
export type TicketStatus = 'open' | 'closed';
export const TICKET_PAGE_SIZE = 20;
export interface TicketV1 {
  /** /ticket's own numbering (ticket_counters), unrelated to ticket-v2's. */
  number: number;
  channelId: string;
  /** Current channel name for an open ticket; null when closed or the channel is gone. */
  channelName: string | null;
  ownerId: string;
  /** Display name, or null when the member has left. */
  ownerName: string | null;
  /** 「客服需求」 from the opening form (tickets.ticket_requirement). */
  requirement: string;
  status: TicketStatus;
  createdAt: string;
  closedAt: string | null;
  closedByName: string | null;
  /** A CSV backup exists (made when the ticket was closed). */
  hasCsv: boolean;
}
/** /ticket rename: "<number>__<label>", cut to 100 characters (format_ticket_channel_name). */
export const ticketV1ChannelName = (number: number, label: string) => {
  const prefix = `${number}__`;
  return `${prefix}${normalizeName(label).slice(0, CHANNEL_NAME_MAX - prefix.length)}`;
};

// ---- ticket-v2 (/ticket-v2) — independent of ticket v1 ------------------------------------------
export const TICKET_V2_MAX_BUTTONS = 25;
export const TICKET_V2_BUTTON_NAME_MAX = 80;
export const TICKET_V2_MAX_FIELDS = 5;
export const TICKET_V2_FIELD_NAME_MAX = 45;
export const TICKET_V2_MODES = { direct: '直接開單', form: '表單開單' } as const;
export type TicketV2Mode = keyof typeof TICKET_V2_MODES;
export const TICKET_V2_STYLES = { primary: '藍色', secondary: '灰色', success: '綠色', danger: '紅色' } as const;
export type TicketV2Style = keyof typeof TICKET_V2_STYLES;
export interface TicketV2Button {
  id: number;
  name: string;
  mode: TicketV2Mode;
  style: TicketV2Style;
  fields: { id: number; name: string }[];
  roleIds: string[];
}
export interface TicketV2Buttons {
  /** The panel has been posted with /ticket-v2 panel (the commands say so when it has not). */
  panelPosted: boolean;
  buttons: TicketV2Button[];
}
/** Role add/remove also syncs open tickets; the bot reports how that went. */
export interface TicketV2RoleResult {
  data: TicketV2Buttons;
  message: string;
}
export interface TicketV2 {
  number: number;
  channelId: string;
  channelName: string | null;
  ownerId: string;
  ownerName: string | null;
  buttonName: string;
  mode: TicketV2Mode;
  /** Form answers, field name → value (empty for direct tickets). */
  formData: Record<string, string>;
  status: TicketStatus;
  createdAt: string;
  closedAt: string | null;
  closedByName: string | null;
  hasCsv: boolean;
}
/** Same as the bot's normalize_button_name: trimmed, inner whitespace collapsed. */
export const normalizeName = (raw: string) => raw.trim().split(/\s+/).filter(Boolean).join(' ');
/** /ticket-v2 rename: "<label>-00012" with the label lower-cased and slugged (format_ticket_channel_name). */
export const ticketV2ChannelName = (label: string, number: number) => {
  const suffix = `-${String(number).padStart(5, '0')}`;
  const slug = normalizeName(label).toLowerCase().replace(/[^\p{L}\p{N}_\u4e00-\u9fff-]+/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'ticket-v2';
  return `${slug.slice(0, CHANNEL_NAME_MAX - suffix.length)}${suffix}`;
};
