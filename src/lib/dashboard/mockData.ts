/**
 * Mock of the bot API's data endpoints (spec §7, stage 5). Each write does what its slash command
 * does in the bot, including the refusals, so the dashboard can be tried before the bot API exists.
 * Kept in memory until the dev server restarts. Server-side only.
 */
import { BotApiError } from './botApiError';
import type {
  LiveData, LiveStreamer, LotteryData, LotteryPool, LotteryRecord, LotterySession, Page, ReactionPanel, WalletBalance, WalletHistory,
  WalletTransaction, WeaponCode,
} from './data';
import { LOTTERY_RECORD_PAGE_SIZE, REACTION_MAX_MAPPINGS, WALLET_PAGE_SIZE, WEAPON_PAGE_SIZE } from './data';
import { mockTicketV1, mockTicketV1Csv } from './mockTicketV1';
import { mockTicketV2, mockTicketV2Csv, mockTicketV2Facts } from './mockTicketV2';
import { mockCustomer } from './mockCustomer';
import { mockGiveaway, mockGiveawayFacts } from './mockGiveaway';
import { mockRating, mockRatingFacts } from './mockRating';

interface MockStore {
  reaction: ReactionPanel[];
  live: LiveData;
  lottery: { pools: Omit<LotteryPool, 'activeSessions'>[]; sessions: (LotterySession & { poolId: number | null })[]; records: (LotteryRecord & { sessionId: number })[] };
  weapon: WeaponCode[];
  /** Wallet ledger per member (oldest first); balances follow from it. Independent of customer. */
  wallet: { members: { userId: string; userName: string | null }[]; transactions: (WalletTransaction & { userId: string })[] };
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
let nextId = 1000;

const weaponNames = ['K416', 'M4A1', 'AKM', 'MP5', 'Vector', 'M870', 'PKM', 'SR-25', 'AWM', 'G18'];
const weaponTypes = ['步槍', '步槍', '步槍', '衝鋒槍', '衝鋒槍', '霰彈槍', '輕機槍', '精準射手步槍', '狙擊步槍', '手槍'];
const modes = ['烽火地帶', '全面戰場'];

function seed(guildId: string): MockStore {
  if (guildId !== '100000000000000001') {
    return { reaction: [], live: { channelId: null, streamers: [] }, lottery: { pools: [], sessions: [], records: [] }, weapon: [], wallet: { members: [], transactions: [] } };
  }
  return {
    reaction: [
      {
        messageId: '400000000000000001', channelId: '300000000000000003', title: '遊戲身分', description: '選擇你常玩的遊戲。', createdAt: ago(60 * 24 * 3),
        mappings: [
          { emoji: '🎮', roleId: '200000000000000005', label: '遊戲夥伴' },
          { emoji: '📣', roleId: '200000000000000003', label: '活動通知' },
          { emoji: '🟢', roleId: '200000000000000004', label: '<@&200000000000000004>' },
        ],
      },
      {
        messageId: '400000000000000002', channelId: '300000000000000008', title: '通知設定', description: '', createdAt: ago(60 * 24 * 10),
        mappings: [
          { emoji: '🔔', roleId: '200000000000000003', label: '所有公告' },
          { emoji: '<:mochi:500000000000000001>', roleId: '200000000000000004', label: 'Mochi 粉絲' },
        ],
      },
    ],
    live: {
      channelId: null,
      streamers: [
        { id: 1, platform: 'YouTube', name: 'Mochi 頻道', url: 'https://www.youtube.com/@mochi/live', isLive: true, lastTitle: '週五夜晚雜談', lastLiveUrl: 'https://www.youtube.com/watch?v=mochi1', lastError: '', lastCheckedAt: ago(3) },
        { id: 2, platform: 'Twitch', name: 'mochi_live', url: 'https://www.twitch.tv/mochi_live', isLive: false, lastTitle: '', lastLiveUrl: '', lastError: '', lastCheckedAt: ago(4) },
        { id: 3, platform: 'TikTok', name: '麻糬', url: 'https://www.tiktok.com/@mochi/live', isLive: false, lastTitle: '', lastLiveUrl: '', lastError: '平台暫時限制查詢', lastCheckedAt: ago(8) },
      ],
    },
    lottery: {
      pools: [
        { id: 1, name: '週年慶抽獎', createdAt: ago(60 * 24 * 5), prizes: [{ id: 1, name: 'Nitro 1 個月', weight: 1 }, { id: 2, name: '專屬身分組', weight: 5 }, { id: 3, name: '感謝參加', weight: 20 }] },
        { id: 2, name: '每週小抽', createdAt: ago(60 * 24 * 20), prizes: [{ id: 4, name: '100 金幣', weight: 10 }] },
      ],
      sessions: [
        { id: 7, poolId: 1, poolName: '週年慶抽獎', channelId: '300000000000000002', drawsTotal: 100, drawsRemaining: 63, status: 'active', createdAt: ago(60 * 5), endedAt: null },
        { id: 6, poolId: 2, poolName: '每週小抽', channelId: '300000000000000008', drawsTotal: 20, drawsRemaining: 0, status: 'ended', createdAt: ago(60 * 24 * 7), endedAt: ago(60 * 24 * 6) },
        { id: 5, poolId: 2, poolName: '每週小抽', channelId: '300000000000000008', drawsTotal: 20, drawsRemaining: 12, status: 'stopped', createdAt: ago(60 * 24 * 14), endedAt: ago(60 * 24 * 13) },
      ],
      records: Array.from({ length: 37 }, (_, index) => ({
        id: index + 1, sessionId: 7, userName: ['hana', 'kuro', 'yuki', 'ren'][index % 4],
        prizeName: ['感謝參加', '專屬身分組', '感謝參加', 'Nitro 1 個月'][index % 4], createdAt: ago(60 * 5 - index * 4),
      })),
    },
    weapon: Array.from({ length: 46 }, (_, index) => ({
      id: index + 1, userName: ['hana', 'kuro', 'yuki'][index % 3], weaponType: weaponTypes[index % 10],
      weaponName: weaponNames[index % 10], modeName: modes[index % 2], code: `6H${(1000 + index * 37).toString(36).toUpperCase()}`,
      fullCode: `${weaponNames[index % 10]}-${modes[index % 2]}-6H${(1000 + index * 37).toString(36).toUpperCase()}`,
      description: index % 3 === 0 ? '近距離手感穩，適合衝點。' : '', createdAt: ago(60 * index * 7),
    })),
    wallet: seedWallet(),
  };
}

/**
 * About 30 members (two pages of balances), two of whom have left the server (userName null), some
 * with equal balances, one with more than a page of records; notes are sometimes empty and one
 * operator has left too (operatorName null).
 */
function seedWallet(): MockStore['wallet'] {
  const names = ['hana', 'kuro', 'yuki', 'ren', '小麻糬', 'sora', 'mika', 'taro', '阿凱', 'nana'];
  const members = Array.from({ length: 30 }, (_, index) => ({
    userId: String(600000000000000001n + BigInt(index)),
    userName: index === 7 || index === 19 ? null : `${names[index % 10]}${index >= 10 ? index : ''}`,
  }));
  const operators = [
    { operatorId: '000000000000000001', operatorName: '測試管理員' },
    { operatorId: '600000000000000099', operatorName: null },
  ];
  const notes = ['首次儲值', '', '活動獎勵', '', '兌換商品', '補償'];
  const transactions: (WalletTransaction & { userId: string })[] = [];
  let id = 1;
  members.forEach((member, index) => {
    // Member 0 has 40 records (two pages); a few members end on equal balances.
    const count = index === 0 ? 40 : 1 + (index % 4);
    let balance = 0;
    for (let step = 0; step < count; step += 1) {
      const add = step === 0 || step % 3 !== 2;
      const amount = index === 3 || index === 4 ? 5000 : 500 * (1 + ((index * 7 + step * 3) % 40));
      const delta = add ? amount : -Math.min(amount, balance);
      if (delta === 0) continue;
      balance += delta;
      transactions.push({
        id: id++, userId: member.userId, delta, balanceAfter: balance, ...operators[(index + step) % 5 === 4 ? 1 : 0],
        note: notes[(index + step) % notes.length], createdAt: ago(60 * 24 * 30 - index * 200 - step * 90),
      });
    }
  });
  return { members, transactions };
}

function walletBalances(data: MockStore): WalletBalance[] {
  return data.wallet.members.map(({ userId, userName }) => {
    const rows = data.wallet.transactions.filter((row) => row.userId === userId);
    const last = rows.at(-1);
    return { userId, userName, balance: last?.balanceAfter ?? 0, transactions: rows.length, updatedAt: last?.createdAt ?? null };
  }).filter((row) => row.transactions > 0);
}

const stores = new Map<string, MockStore>();
const store = (guildId: string) => {
  if (!stores.has(guildId)) stores.set(guildId, seed(guildId));
  return stores.get(guildId)!;
};

/** The live channel is a setting (/live channel); the data endpoints report the current one. */
export function mockSetLiveChannel(guildId: string, channelId: string | null) {
  store(guildId).live.channelId = channelId;
}

/** The bot refusing a request, with the same explanation its command would give. */
const refuse = (reason: string, status = 400) => new BotApiError(reason, status, reason);
const notFound = (reason: string) => refuse(reason, 404);

/** Overview facts that come from the data (reaction panels, live streamers, lottery pools). */
export function mockDataFacts(guildId: string) {
  const data = store(guildId);
  return {
    reaction: { panels: data.reaction.length, mappings: data.reaction.reduce((sum, panel) => sum + panel.mappings.length, 0) },
    live: { streamers: data.live.streamers.length },
    lottery: { pools: data.lottery.pools.length, activeSessions: data.lottery.sessions.filter((session) => session.status === 'active').length },
    'ticket-v2': mockTicketV2Facts(guildId),
    giveaway: mockGiveawayFacts(guildId),
    rating: mockRatingFacts(guildId),
    wallet: { members: walletBalances(data).length, transactions: data.wallet.transactions.length },
  };
}

function lotteryData(data: MockStore): LotteryData {
  const { pools, sessions } = data.lottery;
  return {
    pools: pools.map((pool) => ({ ...pool, activeSessions: sessions.filter((item) => item.poolId === pool.id && item.status === 'active').length })),
    sessions: sessions.map(({ poolId: _poolId, ...session }) => session).sort((a, b) => b.id - a.id),
  };
}

/** Same as the bot's normalize_live_url for the cases the dashboard needs: trimmed, no trailing slash. */
const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, '');

type Body = Record<string, unknown>;

const routeOf = (method: string, path: string) => {
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  // Most record IDs are numeric. Customer import jobs use a UUID; reaction mappings use an emoji.
  const ids = parts[0] === 'customer' && parts[1] === 'import' ? /^[0-9a-f]{32}$/ : /^\d+$/;
  return { parts, route: `${method} /${parts.map((part, index) => ((index === 2 && ids.test(part)) || index === 4 ? ':' : part)).join('/')}` };
};

/** `actorName` is who did it, for "closed by" fields. */
export function mockData(guildId: string, method: string, path: string, body: Body, query: URLSearchParams, actorName = '測試管理員'): unknown {
  const data = store(guildId);
  const { parts, route } = routeOf(method, path);
  // The two ticket features keep their own, separate data.
  if (parts[0] === 'ticket') return mockTicketV1(guildId, actorName, route, parts, body, query);
  if (parts[0] === 'ticket-v2') return mockTicketV2(guildId, actorName, route, parts, body, query);
  if (parts[0] === 'giveaway') return mockGiveaway(guildId, route, parts, body, query);
  if (parts[0] === 'rating') return mockRating(guildId, route, parts, body, query);
  if (parts[0] === 'customer') return mockCustomer(guildId, actorName, route, parts, body, query);

  switch (route) {
    // ---- reaction ----
    case 'GET /reaction/panels':
      return data.reaction;
    case 'POST /reaction/panels/:/mappings': { // /reaction add
      const panel = data.reaction.find((item) => item.messageId === parts[2]);
      if (!panel) throw notFound('請使用 /reaction panel 建立面板後，再綁定身分組。');
      const emoji = String(body.emoji).trim();
      const existing = panel.mappings.find((item) => item.emoji === emoji);
      if (!existing && panel.mappings.length >= REACTION_MAX_MAPPINGS) throw refuse('請確認 emoji 格式正確，或機器人可以使用該自訂 emoji。');
      const mapping = { emoji, roleId: String(body.roleId), label: String(body.label ?? '').trim() || `<@&${body.roleId}>` };
      if (existing) Object.assign(existing, mapping); else panel.mappings.push(mapping);
      return data.reaction;
    }
    case 'DELETE /reaction/panels/:/mappings/:': { // /reaction remove
      const panel = data.reaction.find((item) => item.messageId === parts[2]);
      const index = panel?.mappings.findIndex((item) => item.emoji === parts[4]) ?? -1;
      if (!panel || index < 0) throw notFound('這個 emoji 尚未綁定身分組。');
      panel.mappings.splice(index, 1);
      return data.reaction;
    }
    case 'DELETE /reaction/panels/:': { // /reaction delete
      const index = data.reaction.findIndex((item) => item.messageId === parts[2]);
      if (index < 0) throw notFound('找不到這個反應身分組面板。');
      data.reaction.splice(index, 1);
      return data.reaction;
    }

    // ---- live ----
    case 'GET /live/streamers':
      return data.live;
    case 'POST /live/streamers': { // /live add
      const url = normalizeUrl(String(body.url));
      if (data.live.streamers.some((item) => item.platform === body.platform && item.url === url)) throw refuse('這個平台與網址已經在開台通知清單中。', 409);
      data.live.streamers.push({
        id: nextId++, platform: body.platform as LiveStreamer['platform'], name: String(body.name).trim(), url,
        isLive: false, lastTitle: '', lastLiveUrl: '', lastError: '', lastCheckedAt: null,
      });
      return data.live;
    }
    case 'DELETE /live/streamers/:': { // /live remove
      const index = data.live.streamers.findIndex((item) => item.id === Number(parts[2]));
      if (index < 0) throw notFound('請使用 /live list 確認主播 ID。');
      data.live.streamers.splice(index, 1);
      return data.live;
    }
    case 'POST /live/streamers/:/check': { // /live test
      const streamer = data.live.streamers.find((item) => item.id === Number(parts[2]));
      if (!streamer) throw notFound('請使用 /live list 確認主播 ID。');
      if (streamer.platform === 'TikTok') throw refuse('目前被平台限流，請稍後再試。原本的直播狀態不會被覆蓋。', 503);
      streamer.lastCheckedAt = new Date().toISOString();
      streamer.lastError = '';
      return { data: data.live, message: `${streamer.name} 目前狀態：${streamer.isLive ? '直播中' : '未直播'}` };
    }
    case 'POST /live/streamers/:/notify': { // /live notify
      const streamer = data.live.streamers.find((item) => item.id === Number(parts[2]));
      if (!streamer || !data.live.channelId) throw notFound('請先使用 /live channel 設定頻道，並用 /live list 確認主播 ID。');
      streamer.lastCheckedAt = new Date().toISOString();
      if (!streamer.isLive) throw refuse(`${streamer.name} 目前不是直播中。`);
      return { data: data.live, message: `已補發 ${streamer.name} 的開台通知。` };
    }

    // ---- lottery ----
    case 'GET /lottery':
      return lotteryData(data);
    case 'POST /lottery/pools': { // /lottery pool create
      const name = String(body.name).trim();
      if (data.lottery.pools.some((pool) => pool.name === name)) throw refuse('抽獎池已存在，請改用其他名稱。', 409);
      data.lottery.pools.push({ id: nextId++, name, createdAt: new Date().toISOString(), prizes: [] });
      return lotteryData(data);
    }
    case 'DELETE /lottery/pools/:': { // /lottery pool delete
      const id = Number(parts[2]);
      const index = data.lottery.pools.findIndex((pool) => pool.id === id);
      if (index < 0) throw notFound('找不到抽獎池。');
      if (data.lottery.sessions.some((session) => session.poolId === id && session.status === 'active')) throw refuse('這個抽獎池仍有進行中的公開場次。', 409);
      data.lottery.pools.splice(index, 1);
      data.lottery.sessions.forEach((session) => { if (session.poolId === id) session.poolId = null; });
      return lotteryData(data);
    }
    case 'POST /lottery/pools/:/prizes': { // /lottery pool manage → 新增獎項
      const pool = data.lottery.pools.find((item) => item.id === Number(parts[2]));
      if (!pool) throw notFound('找不到抽獎池。');
      pool.prizes.push({ id: nextId++, name: String(body.name).trim(), weight: Number(body.weight) });
      return lotteryData(data);
    }
    case 'DELETE /lottery/pools/:/prizes/:': { // /lottery pool manage → 移除獎項
      const pool = data.lottery.pools.find((item) => item.id === Number(parts[2]));
      const index = pool?.prizes.findIndex((item) => item.id === Number(parts[4])) ?? -1;
      if (!pool || index < 0) throw notFound('找不到這個獎項。');
      pool.prizes.splice(index, 1);
      return lotteryData(data);
    }
    case 'GET /lottery/sessions/:/records': { // /lottery records (every record, paged)
      const id = Number(parts[2]);
      if (!data.lottery.sessions.some((session) => session.id === id)) throw notFound('找不到場次。');
      const all = data.lottery.records.filter((record) => record.sessionId === id).sort((a, b) => b.id - a.id).map(({ sessionId: _s, ...record }) => record);
      return paginate(all, query, LOTTERY_RECORD_PAGE_SIZE);
    }
    case 'POST /lottery/sessions/:/stop': { // /lottery stop
      const session = data.lottery.sessions.find((item) => item.id === Number(parts[2]));
      if (!session) throw notFound('找不到場次。');
      if (session.status !== 'active') throw refuse('這個場次已經不是進行中。', 409);
      session.status = 'stopped';
      session.endedAt = new Date().toISOString();
      return lotteryData(data);
    }

    // ---- weapon ----
    case 'GET /weapon/codes': { // /weapon search, every code, paged
      const q = (query.get('q') ?? '').trim().toLowerCase();
      const type = query.get('type') ?? '';
      const items = data.weapon
        .filter((code) => (!q || code.weaponName.toLowerCase().includes(q)) && (!type || code.weaponType === type))
        .sort((a, b) => b.id - a.id);
      return paginate(items, query, WEAPON_PAGE_SIZE);
    }

    // ---- wallet (read-only) ----
    case 'GET /wallet/balances': { // every member with records, highest balance first, then by user ID
      const q = (query.get('q') ?? '').trim().toLowerCase();
      const items = walletBalances(data)
        .filter((row) => !q || row.userId === q || (row.userName ?? '').toLowerCase().includes(q))
        .sort((a, b) => b.balance - a.balance || (BigInt(a.userId) < BigInt(b.userId) ? -1 : 1));
      return paginate(items, query, WALLET_PAGE_SIZE);
    }
    case 'GET /wallet/members/:/transactions': { // /wallet history, newest first; no records → balance 0
      const userId = parts[2];
      const rows = data.wallet.transactions.filter((row) => row.userId === userId).reverse();
      const userName = data.wallet.members.find((member) => member.userId === userId)?.userName ?? null;
      const page = paginate(rows.map(({ userId: _, ...row }) => row), query, WALLET_PAGE_SIZE);
      return { userId, userName, balance: rows[0]?.balanceAfter ?? 0, ...page } satisfies WalletHistory;
    }
  }
  throw new BotApiError(`Mock has no route ${route}`, 404);
}

/** File downloads (the CSV backups /ticket csv and /ticket-v2 csv send). */
export function mockDataFile(guildId: string, path: string) {
  const { parts, route } = routeOf('GET', path);
  if (route === 'GET /ticket/tickets/:/csv') return mockTicketV1Csv(guildId, parts[2]);
  if (route === 'GET /ticket-v2/tickets/:/csv') return mockTicketV2Csv(guildId, parts[2]);
  throw new BotApiError(`Mock has no file ${route}`, 404);
}

function paginate<T>(items: T[], query: URLSearchParams, pageSize: number): Page<T> {
  const page = Math.max(1, Number(query.get('page')) || 1);
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize };
}
