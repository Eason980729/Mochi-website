/**
 * Mock of the bot API's /giveaway endpoints (spec §7). Its own data: nothing is shared
 * with /lottery, a different feature. Server-side only.
 */
import { BotApiError } from './botApiError';
import {
  GIVEAWAY_PAGE_SIZE, GIVEAWAY_STATUS_LABELS, giveawayTicket,
  type GiveawayDetail, type GiveawayEditResult, type GiveawayPrize, type GiveawayRerollResult, type GiveawaySummary, type GiveawayTicket, type GiveawayWinner, type Page,
} from './data';

interface MockGiveaway extends GiveawayDetail {
  tickets: GiveawayTicket[];
  /** A running draw finishes at this time; "drawing" without it is a draw that failed. */
  drawnAt?: number;
  /** Everyone (or, for a raffle, every ticket) that ever won: never drawn again. */
  won?: Set<string | number>;
}
const DRAW_MS = 5000;

let nextId = 1;
const refuse = (reason: string, status = 400) => new BotApiError(reason, status, reason);
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const DAY = 60 * 24;
const names = ['hana', 'kuro', 'yuki', 'ren', '小麻糬', 'sora', 'mika', 'taro', '阿凱', 'nana'];
/** Member 7 has left the server: no name any more. */
const member = (index: number) => ({ userId: String(610000000000000001n + BigInt(index)), userName: index === 7 ? null : names[index % 10] });
const winner = (index: number, dmStatus: GiveawayWinner['dmStatus'] = null, ticketNumber: number | null = null): GiveawayWinner =>
  ({ id: nextId++, ...member(index), ticketNumber, dmStatus });

function make(number: number, title: string, minutes: number, over: Partial<MockGiveaway>, list: Omit<GiveawayPrize, 'id'>[]): MockGiveaway {
  const prizes = list.map((prize) => ({ id: nextId++, ...prize }));
  const status = over.status ?? 'ended';
  return {
    number, title, kind: 'quick', entryMode: 'button', status, channelId: '300000000000000008',
    endAt: at(minutes), endedAt: status === 'scheduled' ? null : at(minutes), createdAt: at(minutes - DAY * 2),
    dmFailures: prizes.flatMap((prize) => prize.winners).filter((item) => item.dmStatus === 'failed').length,
    messageUrl: `https://discord.com/channels/100000000000000001/300000000000000008/${700000000000000000n + BigInt(number)}`,
    createdById: '000000000000000001', createdByName: '測試管理員', dmWinners: false,
    poolRoleId: null, eligibleRoleId: null, note: null, announceChannelId: null, revealMode: 'all', revealInterval: 10,
    entryCount: null, ticketCount: null, prizes, tickets: [], ...over,
  };
}

function seed(): MockGiveaway[] {
  // Raffle 27: drawn, 60 tickets (three pages), three of them revoked, a holder with several prizes.
  const won: Record<number, string> = { 3: '頭獎', 8: '二獎', 13: '二獎', 21: '三獎', 34: '三獎' };
  const drawn = Array.from({ length: 60 }, (_, index): GiveawayTicket => {
    const ticket = index + 1;
    const holder = member(index % 10);
    return {
      number: ticket, userId: holder.userId, userName: holder.userName, holderName: names[index % 10],
      status: ticket % 20 === 0 ? 'revoked' : 'active', prizeName: won[ticket] ?? null,
    };
  });
  const prizeWinners = (name: string) => drawn.filter((ticket) => ticket.prizeName === name)
    .map((ticket): GiveawayWinner => ({ id: nextId++, userId: ticket.userId, userName: ticket.userName, ticketNumber: ticket.number, dmStatus: ticket.userName ? 'sent' : 'failed' }));
  const featured = [
    make(32, '聖誕禮物抽獎', DAY * 2, { status: 'scheduled', entryCount: 48, eligibleRoleId: '200000000000000004', note: '開獎後請在三天內私訊管理員領取。', dmWinners: true }, [{ name: '聖誕禮物抽獎', slots: 3, winners: [] }]),
    make(31, '跨年號碼牌抽獎', DAY * 7, {
      status: 'scheduled', kind: 'raffle', entryMode: null, ticketCount: 5, announceChannelId: '300000000000000002', revealMode: 'sequential', revealInterval: 15,
      tickets: drawn.slice(0, 5).map((ticket) => ({ ...ticket, prizeName: null })),
    }, [{ name: '頭獎', slots: 1, winners: [] }, { name: '貳獎', slots: 3, winners: [] }]),
    make(30, 'Steam 點數卡', DAY, { status: 'scheduled', entryMode: 'reaction' }, [{ name: 'Steam 點數卡', slots: 2, winners: [] }]),
    make(29, '活動小組感謝禮', -1, { status: 'drawing', entryMode: 'role', poolRoleId: '200000000000000003' }, [{ name: '活動小組感謝禮', slots: 1, winners: [winner(2)] }]),
    make(28, 'Nitro 一個月', -DAY, { entryCount: 26, dmWinners: true }, [{ name: 'Nitro 一個月', slots: 3, winners: [winner(0, 'sent'), winner(4, 'failed'), winner(7)] }]),
    make(27, '週年慶號碼牌抽獎', -DAY * 3, {
      kind: 'raffle', entryMode: null, dmWinners: true, tickets: drawn, ticketCount: drawn.filter((ticket) => ticket.status === 'active').length,
    }, [{ name: '頭獎', slots: 1, winners: prizeWinners('頭獎') }, { name: '二獎', slots: 2, winners: prizeWinners('二獎') }, { name: '三獎', slots: 3, winners: prizeWinners('三獎') }]),
    make(26, '限定桌布', -DAY * 5, { status: 'cancelled', entryCount: 4, channelId: '300000000000000099', messageUrl: null }, [{ name: '限定桌布', slots: 1, winners: [] }]),
    make(25, '沒有人參加的抽獎', -DAY * 6, { entryMode: 'reaction', entryCount: 0 }, [{ name: '沒有人參加的抽獎', slots: 1, winners: [] }]),
  ];
  const older = Array.from({ length: 24 }, (_, index) => {
    const title = `每週小禮物 第 ${24 - index} 週`;
    return make(24 - index, title, -DAY * 7 * (index + 1), { entryCount: 12 + index }, [{ name: title, slots: 1, winners: [winner(index % 10)] }]);
  });
  return [...featured, ...older];
}

const stores = new Map<string, MockGiveaway[]>();
function store(guildId: string) {
  if (!stores.has(guildId)) stores.set(guildId, guildId === '100000000000000001' ? seed() : []);
  return stores.get(guildId)!;
}

function pickWinners(item: MockGiveaway) {
  const active = item.tickets.filter((ticket) => ticket.status === 'active');
  for (const prize of item.prizes) {
    if (prize.winners.length) continue;
    if (item.kind === 'raffle') {
      prize.winners = active.splice(0, prize.slots).map((ticket) => {
        ticket.prizeName = prize.name;
        return { id: nextId++, userId: ticket.userId, userName: ticket.userName, ticketNumber: ticket.number, dmStatus: null };
      });
    } else prize.winners = Array.from({ length: prize.slots }, (_, index) => winner(index));
  }
}
/** The bot draws in the background: finish the draws whose time has come. */
function settle(guildId: string) {
  for (const item of store(guildId)) {
    if (item.status !== 'drawing' || !item.drawnAt || item.drawnAt > Date.now()) continue;
    item.status = 'ended';
    if (item.dmWinners) for (const prize of item.prizes) for (const entry of prize.winners) entry.dmStatus = 'sent';
  }
}

const isOpen = (item: GiveawaySummary) => item.status === 'scheduled' || item.status === 'drawing';
export const mockGiveawayFacts = (guildId: string) => ({ open: store(guildId).filter(isOpen).length, total: store(guildId).length });

function paginate<T>(all: T[], query: URLSearchParams): Page<T> {
  const page = Math.max(1, Number(query.get('page')) || 1);
  return { items: all.slice((page - 1) * GIVEAWAY_PAGE_SIZE, page * GIVEAWAY_PAGE_SIZE), total: all.length, page, pageSize: GIVEAWAY_PAGE_SIZE };
}

function detailOf({ tickets: _tickets, drawnAt: _drawnAt, won: _won, ...detail }: MockGiveaway): GiveawayDetail {
  return detail;
}

/** /giveaway reroll. Ten members took part in every quick giveaway that anyone joined. */
function reroll(item: MockGiveaway, body: Record<string, unknown>): GiveawayRerollResult {
  if (item.status !== 'ended') throw refuse(`抽獎 #${item.number} 目前${GIVEAWAY_STATUS_LABELS[item.status]}，只能重抽已結束的抽獎。`, 409);
  const prize = item.prizes.find((entry) => entry.id === body.prizeId);
  if (!prize) throw refuse('找不到這個獎項，請重新整理後再試。', 409);
  const ids = body.winnerIds as number[];
  const targets = prize.winners.filter((entry) => ids.includes(entry.id));
  if (targets.length !== ids.length || (body.scope === 'prize' && ids.length !== prize.winners.length)) throw refuse('得獎名單剛剛已變更，請重新整理後再試。', 409);
  const wanted = body.scope === 'winner' ? 1 : prize.slots;
  const won = item.won ??= new Set(item.prizes.flatMap((entry) => entry.winners).map((entry) => entry.ticketNumber ?? entry.userId));
  const pool: Omit<GiveawayWinner, 'id'>[] = item.kind === 'raffle'
    ? item.tickets.filter((ticket) => ticket.status === 'active' && ticket.userName && !won.has(ticket.number)).map((ticket) => ({ userId: ticket.userId, userName: ticket.userName, ticketNumber: ticket.number, dmStatus: null }))
    : item.entryCount === 0 ? [] : Array.from({ length: 10 }, (_, index) => ({ ...member(index), ticketNumber: null, dmStatus: null })).filter((entry) => entry.userName && !won.has(entry.userId));
  if (!pool.length) throw refuse('沒有其他符合資格的人可以重抽，得獎名單未變更。', 409);
  const chosen = pool.slice(0, wanted).map((entry): GiveawayWinner => ({ ...entry, id: nextId++, dmStatus: item.dmWinners ? 'sent' : null }));
  if (chosen.length < targets.length && !body.allowFewer) return { status: 'shortage', available: chosen.length };
  prize.winners = [...prize.winners.filter((entry) => !targets.includes(entry)), ...chosen];
  for (const entry of chosen) won.add(entry.ticketNumber ?? entry.userId);
  for (const ticket of item.tickets) {
    if (targets.some((entry) => entry.ticketNumber === ticket.number)) ticket.prizeName = null;
    if (chosen.some((entry) => entry.ticketNumber === ticket.number)) ticket.prizeName = prize.name;
  }
  return { status: 'done', detail: detailOf(item), newWinnerIds: chosen.map((entry) => entry.id), replaced: targets, wanted, announced: true, dmFailed: 0 };
}

/** /giveaway edit. */
function editGiveaway(item: MockGiveaway, body: Record<string, unknown>): GiveawayEditResult {
  if (item.status !== 'scheduled') throw refuse(`抽獎 #${item.number} 已開獎或已取消。`, 409);
  if (item.kind === 'raffle' ? 'winners' in body : 'prizes' in body) throw refuse(item.kind === 'raffle' ? '號碼牌抽獎請修改獎項與名額。' : '這場抽獎只有一個獎品，請修改名稱或中獎人數。');
  const { winners, prizes, ...changes } = body;
  Object.assign(item, changes);
  if (item.kind === 'quick') item.prizes = [{ ...item.prizes[0], name: item.title, slots: (winners as number | undefined) ?? item.prizes[0].slots }];
  else if (prizes) item.prizes = (prizes as { name: string; slots: number }[]).map((prize) => ({ id: nextId++, ...prize, winners: [] }));
  return { detail: detailOf(item), panelUpdated: true };
}

export function mockGiveaway(guildId: string, route: string, parts: string[], body: Record<string, unknown>, query: URLSearchParams): unknown {
  settle(guildId);
  const q = (query.get('q') ?? '').trim().toLowerCase();
  if (route === 'GET /giveaway/giveaways') { // open ones first (soonest end first), then newest number first
    const status = query.get('status');
    const items = store(guildId)
      .filter((item) => (!status || item.status === status) && (!q || item.title.toLowerCase().includes(q) || String(item.number) === q.replace(/^#/, '')))
      .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || (isOpen(a) ? a.endAt.localeCompare(b.endAt) : b.number - a.number))
      .map(({ number, title, kind, entryMode, status, channelId, endAt, endedAt, dmFailures }): GiveawaySummary => ({ number, title, kind, entryMode, status, channelId, endAt, endedAt, dmFailures }));
    return paginate(items, query);
  }
  const giveaway = store(guildId).find((item) => item.number === Number(parts[2]));
  if (!giveaway) throw refuse(`這個伺服器沒有編號 #${parts[2]} 的抽獎。`, 404);
  if (route === 'GET /giveaway/giveaways/:') { // /giveaway info
    return detailOf(giveaway);
  }
  if (route === 'POST /giveaway/giveaways/:/cancel') { // /giveaway cancel
    if (giveaway.status !== 'scheduled') throw refuse(`抽獎 #${giveaway.number} 已開獎或已取消。`, 409);
    Object.assign(giveaway, { status: 'cancelled', endedAt: at(0) });
    return detailOf(giveaway);
  }
  if (route === 'POST /giveaway/giveaways/:/edit') return editGiveaway(giveaway, body);
  if (route === 'POST /giveaway/giveaways/:/reroll') return reroll(giveaway, body);
  if (route === 'POST /giveaway/giveaways/:/draw') { // /giveaway end
    if (giveaway.status !== (body.retry ? 'drawing' : 'scheduled')) {
      throw refuse(body.retry ? `抽獎 #${giveaway.number} 目前${GIVEAWAY_STATUS_LABELS[giveaway.status]}。` : `抽獎 #${giveaway.number} 已開獎或已取消。`, 409);
    }
    if (giveaway.drawnAt) throw refuse(`抽獎 #${giveaway.number} 正在開獎中。`, 409);
    Object.assign(giveaway, { status: 'drawing', endedAt: giveaway.endedAt ?? at(0), drawnAt: Date.now() + DRAW_MS });
    pickWinners(giveaway);
    return { started: true };
  }
  if (route === 'GET /giveaway/giveaways/:/tickets') { // /giveaway tickets, by number
    if (giveaway.kind !== 'raffle') throw refuse(`抽獎 #${giveaway.number} 不是號碼牌抽獎。`);
    return paginate(giveaway.tickets.filter((ticket) => !q || ticket.userId === q
      || (/^#?\d{1,10}$/.test(q) && ticket.number === Number(q.replace('#', '')))
      || giveawayTicket(ticket.number) === q || [ticket.userName, ticket.holderName].some((name) => name?.toLowerCase().includes(q))), query);
  }
  throw new BotApiError(`Mock has no route ${route}`, 404);
}
