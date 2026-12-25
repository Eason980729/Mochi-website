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
  lastTitle: string | null;
  lastLiveUrl: string | null;
  lastError: string | null;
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
export const LOTTERY_RECORD_PAGE_SIZE = 25;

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
  description: string | null;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const WEAPON_PAGE_SIZE = 25;

// ---- wallet (/wallet history; read-only) — independent of customer -----------------------------
// Amounts are whole numbers; times are UTC ISO 8601 from the bot.

/** One row of the balance list: members with wallet records, highest balance first. */
export interface WalletBalance {
  userId: string;
  /** Server nickname, or null when the member has left the server. */
  userName: string | null;
  balance: number;
  transactions: number;
  /** Time of the latest transaction. */
  updatedAt: string | null;
}

/** One /wallet add or /wallet deduct record. */
export interface WalletTransaction {
  id: number;
  /** Positive for an add, negative for a deduction. */
  delta: number;
  balanceAfter: number;
  operatorId: string;
  operatorName: string | null;
  /** Empty string when no note was given. */
  note: string;
  createdAt: string;
}

/** /wallet history: a member's balance and records, newest first. No records: balance 0 and no items. */
export interface WalletHistory extends Page<WalletTransaction> {
  userId: string;
  userName: string | null;
  balance: number;
}

export const WALLET_PAGE_SIZE = 25;
/** Amounts with thousands separators and no currency sign, e.g. 12,345. */
export const formatWalletAmount = (amount: number) => amount.toLocaleString('en-US', { maximumFractionDigits: 0 });

// ---- giveaway (/giveaway list, info, tickets, cancel, end, edit, reroll) — unrelated to lottery ----------------
// Times are UTC ISO 8601 from the bot.

export const GIVEAWAY_STATUS_LABELS = { scheduled: '進行中', drawing: '開獎中', ended: '已結束', cancelled: '已取消' } as const;
export type GiveawayStatus = keyof typeof GIVEAWAY_STATUS_LABELS;
export const GIVEAWAY_ENTRY_LABELS = { button: '按鈕報名', reaction: '反應報名', role: '身分組直抽' } as const;
export const GIVEAWAY_PAGE_SIZE = 25;
/** "#0003", the way the bot shows ticket numbers. */
export const giveawayTicket = (number: number) => `#${String(number).padStart(4, '0')}`;

/** Same limits as the commands (services/giveaway/models.py). */
export const GIVEAWAY_LIMITS = { title: 100, note: 200, winners: 50, days: 90, prizes: 10, prizeName: 50, slots: 50, totalSlots: 100 } as const;
/** The bot's end times are Taipei time (UTC+8, no daylight saving) as "2026-12-31T20:00" for a datetime-local field. */
export const taipeiInput = (iso: string) => new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 16);
export const taipeiIso = (value: string) => {
  const time = Date.parse(`${value.slice(0, 16)}:00+08:00`);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

export interface GiveawaySummary {
  /** The server's own giveaway number (guild_seq), as the commands take it. */
  number: number;
  title: string;
  /** quick: one prize; raffle: numbered tickets and several prizes. */
  kind: 'quick' | 'raffle';
  /** null for a raffle. */
  entryMode: keyof typeof GIVEAWAY_ENTRY_LABELS | null;
  status: GiveawayStatus;
  channelId: string;
  endAt: string;
  /** When the draw started or it was cancelled; null while scheduled. */
  endedAt: string | null;
  /** Current winners the bot could not DM. */
  dmFailures: number;
}
export interface GiveawayWinner {
  id: number;
  userId: string;
  /** Server nickname, or null when the member has left. */
  userName: string | null;
  ticketNumber: number | null;
  /** null: not sent yet, or DMs are off. */
  dmStatus: 'sent' | 'failed' | null;
}
export interface GiveawayPrize {
  id: number;
  name: string;
  slots: number;
  /** Current winners only (rerolled ones are left out); empty before the draw. */
  winners: GiveawayWinner[];
}
/** /giveaway info. */
export interface GiveawayDetail extends GiveawaySummary {
  createdAt: string;
  messageUrl: string | null;
  createdById: string;
  createdByName: string | null;
  dmWinners: boolean;
  /** Drawn from this role (entryMode role). */
  poolRoleId: string | null;
  eligibleRoleId: string | null;
  note: string | null;
  announceChannelId: string | null;
  revealMode: 'all' | 'sequential';
  revealInterval: number;
  /** null when unknown: a role draw, or reactions before the draw. */
  entryCount: number | null;
  /** Active tickets; null unless a raffle. */
  ticketCount: number | null;
  /** Top prize first. */
  prizes: GiveawayPrize[];
}
/** /giveaway edit. panelUpdated false: saved, but the Discord message could not be redrawn. */
export interface GiveawayEditResult { detail: GiveawayDetail; panelUpdated: boolean }
/** /giveaway reroll. */
export type GiveawayRerollResult =
  | {
    status: 'done'; detail: GiveawayDetail; newWinnerIds: number[];
    replaced: Pick<GiveawayWinner, 'userId' | 'userName' | 'ticketNumber'>[];
    /** How many should have been drawn. */
    wanted: number;
    announced: boolean; dmFailed: number;
  }
  /** Nothing changed: only this many could be drawn, fewer than would be replaced. Ask, then send allowFewer. */
  | { status: 'shortage'; available: number }
  /** Still announcing or sending DMs. */
  | { status: 'running' };
/** /giveaway tickets, one row per ticket. */
export interface GiveawayTicket {
  number: number;
  userId: string;
  userName: string | null;
  /** The holder's name when the ticket was issued. */
  holderName: string | null;
  status: 'active' | 'revoked';
  /** The prize this ticket currently wins. */
  prizeName: string | null;
}

// ---- rating (/rating view, rank, remove, invite_text) ------------------------------------------
// Averages are rounded half-up to one decimal by the bot; times are UTC ISO 8601.

export const RATING_PAGE_SIZE = 25;
/** Fewer reviews than this are left out of /rating rank. */
export const RATING_MIN_RANK_REVIEWS = 3;
export const RATING_CRITERIA = [['skill', '技術水平'], ['attitude', '服務態度'], ['interaction', '局內互動']] as const;
/** /rating invite_text, same limit and placeholders as the command (services/rating/models.py). */
export const RATING_INVITE_MAX = 1000;
export const RATING_PLACEHOLDERS = { customer: '{客戶}', companions: '{陪玩}' };
export const formatRating = (value: number | null) => (value === null ? '—' : value.toFixed(1));

export interface RatingCompanion {
  userId: string;
  /** Server nickname, or null when the member has left. */
  userName: string | null;
  /** false after /rating unregister; the reviews are kept. */
  active: boolean;
  /** Place in /rating rank, or null when not ranked. */
  rank: number | null;
  /** Reviews that count (removed ones are left out). */
  reviews: number;
  /** Averages; null without reviews. */
  score: number | null;
  skill: number | null;
  attitude: number | null;
  interaction: number | null;
  /** The companion's card post. */
  cardUrl: string;
}
export interface RatingReview {
  id: number;
  /** The real reviewer, for anonymous reviews too: /rating view shows admins the same. */
  reviewerId: string;
  reviewerName: string | null;
  anonymous: boolean;
  score: number;
  skill: number;
  attitude: number;
  interaction: number;
  /** Empty string when none was written. */
  comment: string;
  createdAt: string;
}
/** /rating view: one companion and their reviews, newest first. */
export interface RatingCompanionReviews extends Page<RatingReview> {
  companion: RatingCompanion;
}
/** body null: the server uses the default text. */
export interface RatingInviteText {
  body: string | null;
  default: string;
}
/** /rating remove. panel: what happened to the card panel afterwards; the review is removed either way. */
export type RatingPanelResult = 'updated' | 'reposted' | 'pin_failed' | 'thread_missing' | 'forbidden' | 'not_found' | 'failed';
export interface RatingRemoveResult {
  panel: RatingPanelResult;
}
export const RATING_PANEL_PROBLEMS: Partial<Record<RatingPanelResult, string>> = {
  pin_failed: '已重新發布評分面板，但置頂失敗，請確認 Mochi 有「釘選訊息」權限。',
  thread_missing: '找不到名片貼文，評分面板沒有更新。',
  forbidden: 'Mochi 沒有權限更新名片貼文的評分面板（需要「管理討論串」與「釘選訊息」）。',
  not_found: '找不到陪玩資料，評分面板沒有更新。',
  failed: '名片貼文的評分面板還沒確認更新，可能稍後就會完成；如果一直沒變，下次有新評價時會再更新。',
};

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
export const TICKET_PAGE_SIZE = 25;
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
  requirement: string | null;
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

// ---- customer (/customer) -----------------------------------------------------------------------
/**
 * Amounts are whole numbers and shown the way the bot shows them, f"${amount:,}": "$12,345",
 * "$-1,234" (Python puts the sign after the $), no decimals.
 */
export const formatMoney = (amount: number) => `$${amount.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
/** The bot stores int64; the browser can only count exactly up to 2^53 − 1, so the dashboard stops there. */
export const CUSTOMER_AMOUNT_MAX = Number.MAX_SAFE_INTEGER;
export const CUSTOMER_REASON_MAX = 500;
export const CUSTOMER_ALIAS_MAX = 200;
export const CUSTOMER_PAGE_SIZE = 25;
/** services/customer_stats/vip.py VIP_TIERS (fixed in the bot). */
export const VIP_TIERS = [
  { minimum: 5_000, name: 'VIP 1' }, { minimum: 15_000, name: 'VIP 2' }, { minimum: 30_000, name: 'VIP 3' },
  { minimum: 50_000, name: 'VIP 4' }, { minimum: 100_000, name: 'VIP 5' },
] as const;
export const vipLevel = (total: number) => [...VIP_TIERS].reverse().find((tier) => total >= tier.minimum)?.name ?? '一般';
/** The bot's display_customer_name / normalize_customer_name (NFKC, whitespace collapsed; casefold to compare). */
export const displayCustomerName = (value: string) => normalizeName(value.normalize('NFKC'));
export const normalizeCustomerName = (value: string) => displayCustomerName(value).toLowerCase();

export type AdjustmentOperation = 'add' | 'deduct' | 'set';
/** Wording of /customer adjust's reply: 添加 $500, 扣除 $500, 重新設定為 $500. */
export const ADJUSTMENT_LABELS: Record<AdjustmentOperation, string> = { add: '添加', deduct: '扣除', set: '重新設定為' };
/** Balance after an adjustment, as the bot computes it, or the bot's refusal. */
export function adjustedBalance(before: number, operation: AdjustmentOperation, amount: number): { after: number } | { error: string } {
  if (!Number.isSafeInteger(amount) || amount < 0) return { error: '金額必須是可儲存的非負整數' };
  if (operation !== 'set' && amount === 0) return { error: '添加或扣除的金額必須大於 0' };
  const after = operation === 'add' ? before + amount : operation === 'deduct' ? before - amount : amount;
  if (after < 0) return { error: `扣除後不可小於 $0（目前累積消費為 ${formatMoney(before)}）` };
  if (!Number.isSafeInteger(after)) return { error: '調整後金額超過可儲存範圍' };
  return { after };
}

export interface Customer {
  id: number;
  name: string;
  aliases: string[];
  discordUserId: string | null;
  /** Display name of the bound member, or null when unbound or they left. */
  memberName: string | null;
  /** Valid orders (PARSED or UNLINKED, message not deleted), the bot's order_count. */
  orderCount: number;
  adjustmentCount: number;
  /** Orders plus adjustments, the bot's total_spent. */
  totalSpent: number;
}
export interface CustomerActivity {
  type: 'order' | 'adjustment';
  id: number;
  occurredAt: string;
  // order
  amount?: number;
  item?: string | null;
  note?: string | null;
  jumpUrl?: string;
  // adjustment
  operation?: AdjustmentOperation;
  operationAmount?: number;
  balanceAfter?: number;
  actorName?: string | null;
  reason?: string | null;
}
export interface AdjustmentResult {
  customer: Customer;
  operation: AdjustmentOperation;
  operationAmount: number;
  balanceBefore: number;
  balanceAfter: number;
}
export interface Member {
  id: string;
  name: string;
  username: string;
}
export interface RebindResult {
  customer: Customer;
  previousUserId: string | null;
  previousName: string | null;
}
export type MatchStatus = 'high_confidence' | 'ambiguous' | 'low_confidence' | 'none';
/** MATCH_STATUS_LABELS in the cog. */
export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  high_confidence: '高可信', ambiguous: '多個可能人選', low_confidence: '低可信，需人工確認', none: '沒有候選',
};
export interface LinkItem {
  customer: Customer;
  status: MatchStatus;
  candidates: Member[];
  /** Only for a single high-confidence match (MatchResult.suggested_user_id). */
  suggestedUserId: string | null;
  reason: string;
}
export interface ConfirmAllResult {
  confirmed: number;
  conflicts: number;
  /** Suggested members who had left the guild, so were not linked (they stay in items). */
  departed: number;
  items: LinkItem[];
}
export type ReviewStatus = 'PARTIAL' | 'AMBIGUOUS' | 'INVALID';
/** PARSE_STATUS_LABELS in the cog. */
export const PARSE_STATUS_LABELS: Record<string, string> = {
  PARSED: '已解析', PARTIAL: '資料不完整', UNLINKED: '尚未綁定 Discord', AMBIGUOUS: '資料有歧義', INVALID: '無法辨識',
};
export interface ReviewOrder {
  messageId: string;
  channelId: string;
  status: ReviewStatus;
  customerNameRaw: string | null;
  amount: number | null;
  reason: string | null;
  updatedAt: string;
  jumpUrl: string;
}
export interface RetryResult {
  /** "這則訊息不像派單明細，未建立新資料。" */
  ignored: boolean;
  status: string | null;
  reason: string | null;
}
/** ImportSummary in the bot, field for field. */
export interface ImportSummary {
  dryRun: boolean;
  messagesScanned: number; candidateMessages: number; parsed: number; partial: number; ambiguous: number; invalid: number;
  ordersImported: number; ordersUpdated: number; duplicateOrders: number; customersDiscovered: number;
  linkedCustomers: number; unlinkedCustomers: number; ambiguousMatches: number; totalAmountImported: number; unexpectedErrors: number;
}
/** _import_summary_embed's fields, in order. */
export const IMPORT_SUMMARY_FIELDS: [label: string, key: keyof ImportSummary, money?: boolean][] = [
  ['掃描訊息數', 'messagesScanned'], ['候選派單數', 'candidateMessages'], ['成功解析', 'parsed'], ['資料不完整', 'partial'],
  ['資料有歧義', 'ambiguous'], ['無法辨識', 'invalid'], ['新增訂單', 'ordersImported'], ['更新訂單', 'ordersUpdated'],
  ['重複略過', 'duplicateOrders'], ['新發現客戶', 'customersDiscovered'], ['已綁定客戶', 'linkedCustomers'],
  ['未綁定客戶', 'unlinkedCustomers'], ['配對有歧義', 'ambiguousMatches'], ['成功匯入總金額', 'totalAmountImported', true], ['非預期錯誤', 'unexpectedErrors'],
];
/** A history import running in the bot (spec §9: it runs as a job and reports progress). */
export interface ImportJob {
  id: string;
  channelId: string;
  dryRun: boolean;
  status: 'running' | 'done' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  /** Live progress while running; the channel's total is unknown until the end. */
  messagesScanned: number;
  candidateMessages: number;
  summary: ImportSummary | null;
  error: string | null;
}
export interface ClearPreview {
  channelId: string;
  orders: number;
  activeAmount: number;
  affectedCustomers: number;
}
export interface ClearResult extends ClearPreview {
  customersRemoved: number;
}
