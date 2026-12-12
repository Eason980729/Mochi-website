/**
 * Mock of the bot API for /customer (客戶消費統計). Each operation follows the bot's command and
 * repository rules (services/customer_stats), refusals included. Server-side only.
 */
import { BotApiError } from './botApiError';
import {
  adjustedBalance, CUSTOMER_PAGE_SIZE, displayCustomerName, normalizeCustomerName,
  type AdjustmentOperation, type AdjustmentResult, type ClearPreview, type ClearResult, type ConfirmAllResult, type Customer,
  type CustomerActivity, type ImportJob, type ImportSummary, type LinkItem, type MatchStatus, type Member, type Page,
  type RebindResult, type RetryResult, type ReviewOrder,
} from './data';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const refuse = (reason: string, status = 400) => new BotApiError(reason, status, reason);
const GUILD = '100000000000000001';
const ORDER_CHANNEL = '300000000000000012';
const OLD_CHANNEL = '300000000000000011';
const ACTIVITY_PAGE = 20;
/** How long a mock history import takes. */
const IMPORT_MS = 8000;

type OrderStatus = 'PARSED' | 'UNLINKED' | 'PARTIAL' | 'AMBIGUOUS' | 'INVALID';
interface Order {
  id: number; customerId: number | null; channelId: string; messageId: string; amount: number | null;
  item: string | null; note: string | null; status: OrderStatus; customerNameRaw: string | null; reason: string | null;
  createdAt: string; updatedAt: string;
}
interface Adjustment {
  id: number; customerId: number; operation: AdjustmentOperation; operationAmount: number; delta: number;
  balanceBefore: number; balanceAfter: number; actorName: string; reason: string | null; createdAt: string;
}
interface Row { id: number; name: string; aliases: string[]; discordUserId: string | null }
interface Store {
  orderChannelId: string | null;
  members: Member[];
  /** Members who left the guild but are still in the cached member list (get_member finds no one). */
  departed: Set<string>;
  customers: Row[];
  orders: Order[];
  adjustments: Adjustment[];
  job: (ImportJob & { appliedAt?: number; startedMs: number }) | null;
}
let nextId = 5000;

function seed(guildId: string): Store {
  const empty: Store = { orderChannelId: null, members: [], departed: new Set(), customers: [], orders: [], adjustments: [], job: null };
  if (guildId !== GUILD) return empty;
  const named: Member[] = [
    { id: '610000000000000001', name: '小明', username: 'xiaoming' }, { id: '610000000000000002', name: '阿凱', username: 'akai' },
    { id: '610000000000000003', name: 'Hana', username: 'hana_tw' }, { id: '610000000000000004', name: 'Kuro', username: 'kuro' },
    { id: '610000000000000005', name: 'Yuki', username: 'yuki' }, { id: '610000000000000006', name: '小美', username: 'xiaomei' },
    { id: '610000000000000007', name: '小美', username: 'mei_2' }, { id: '610000000000000008', name: 'Ren', username: 'ren' },
    { id: '610000000000000009', name: 'Jason Lin', username: 'jasonlin' },
  ];
  const surnames = ['王', '李', '張', '陳', '林', '黃', '吳', '劉', '蔡', '楊', '許', '鄭'];
  const given = ['子豪', '怡君', '冠宇', '雅婷', '承恩', '欣妤', '柏翰', '詩涵', '宇軒', '佩珊', '俊傑', '思穎', '家豪', '宛儒', '志明', '春嬌', '品妍', '浩然', '芷若', '孟哲', '語彤', '書豪', '心怡', '彥廷'];
  const generated: Member[] = given.map((name, index) => ({ id: `62000000000000${String(index + 1).padStart(4, '0')}`, name: `${surnames[index % surnames.length]}${name}`, username: `user${index + 1}` }));
  const members = [...named, ...generated];

  const customers: Row[] = generated.map((member, index) => ({ id: index + 1, name: member.name, aliases: [member.name], discordUserId: member.id }));
  // Unlinked customers for the review: exact username matches, a duplicate display name, a near
  // match, nobody, and "Ren", whose exact match is already bound to "Ren 本帳" (a conflict).
  const unlinked = ['akai', 'hana_tw', '小美', 'Jasonlin', 'yukii', 'nobody123', 'Ren'];
  unlinked.forEach((name, index) => customers.push({ id: 100 + index, name, aliases: [name], discordUserId: null }));
  customers.push({ id: 120, name: 'Ren 本帳', aliases: ['Ren 本帳', 'ren main'], discordUserId: '610000000000000008' });
  customers.push({ id: 121, name: '小明', aliases: ['小明', '明明'], discordUserId: '610000000000000001' });
  customers.push({ id: 122, name: '小明 (舊)', aliases: ['小明 (舊)'], discordUserId: null }); // duplicate to merge into 小明
  customers[0].aliases.push('老王');

  const items = ['排位代打', '帶練', '金幣', '考核', '陪玩'];
  const orders: Order[] = [];
  let message = 1;
  for (const customer of customers) {
    const count = customer.name === 'nobody123' ? 1 : 2 + (customer.id % 5);
    for (let index = 0; index < count; index += 1) {
      const minutes = 60 * 24 * (3 + ((customer.id * 7 + index * 11) % 120));
      orders.push({
        id: nextId++, customerId: customer.id, channelId: index === 0 && customer.id % 4 === 0 ? OLD_CHANNEL : ORDER_CHANNEL,
        messageId: `81000000000${String(message++).padStart(7, '0')}`, amount: 300 + ((customer.id * 977 + index * 613) % 46) * 100,
        item: items[(customer.id + index) % items.length], note: index === 1 ? '加急' : null,
        status: customer.discordUserId ? 'PARSED' : 'UNLINKED', customerNameRaw: customer.name, reason: null, createdAt: ago(minutes), updatedAt: ago(minutes),
      });
    }
  }
  const reasons: [OrderStatus, string][] = [['PARTIAL', '找不到金額欄位'], ['AMBIGUOUS', '同時出現兩個客戶名稱'], ['INVALID', '格式無法辨識'], ['PARTIAL', '缺少客戶名稱']];
  for (let index = 0; index < 18; index += 1) {
    const [status, reason] = reasons[index % reasons.length];
    orders.push({
      id: nextId++, customerId: null, channelId: ORDER_CHANNEL, messageId: `82000000000${String(index + 1).padStart(7, '0')}`,
      amount: status === 'PARTIAL' && index % 8 === 0 ? null : 500 + index * 100, item: null, note: null, status,
      customerNameRaw: status === 'PARTIAL' && reason === '缺少客戶名稱' ? null : `客戶${index + 1}`, reason, createdAt: ago(60 * (index + 2)), updatedAt: ago(60 * (index + 1)),
    });
  }
  const adjustments: Adjustment[] = [];
  const first = customers[0];
  const before = orders.filter((order) => order.customerId === first.id).reduce((sum, order) => sum + (order.amount ?? 0), 0);
  adjustments.push({ id: nextId++, customerId: first.id, operation: 'add', operationAmount: 1500, delta: 1500, balanceBefore: before, balanceAfter: before + 1500, actorName: '測試管理員', reason: '補登現金交易', createdAt: ago(60 * 30) });
  // Hana (the high-confidence match for "hana_tw") has just left: 全部確認 must not link her.
  const departed = new Set(['610000000000000003']);
  return { orderChannelId: ORDER_CHANNEL, members, departed, customers, orders, adjustments, job: null };
}

const stores = new Map<string, Store>();
const store = (guildId: string) => {
  if (!stores.has(guildId)) stores.set(guildId, seed(guildId));
  return stores.get(guildId)!;
};

/** The order channel is a setting (/customer channel); the data endpoints use the current one. */
export function mockSetCustomerChannel(guildId: string, channelId: string | null) {
  store(guildId).orderChannelId = channelId;
}

const valid = (order: Order) => order.status === 'PARSED' || order.status === 'UNLINKED';
const memberName = (data: Store, id: string | null) => (id ? data.members.find((member) => member.id === id)?.name ?? null : null);

/** get_customer_summary: valid orders plus every adjustment. */
function summary(data: Store, row: Row): Customer {
  const orders = data.orders.filter((order) => order.customerId === row.id && valid(order));
  const adjustments = data.adjustments.filter((item) => item.customerId === row.id);
  return {
    id: row.id, name: row.name, aliases: row.aliases, discordUserId: row.discordUserId, memberName: memberName(data, row.discordUserId),
    orderCount: orders.length, adjustmentCount: adjustments.length,
    totalSpent: orders.reduce((sum, order) => sum + (order.amount ?? 0), 0) + adjustments.reduce((sum, item) => sum + item.delta, 0),
  };
}
function findCustomer(data: Store, raw: string) {
  const row = data.customers.find((item) => item.id === Number(raw));
  if (!row) throw refuse('找不到客戶', 404);
  return row;
}
function paginate<T>(items: T[], query: URLSearchParams, size: number): Page<T> {
  const page = Math.max(1, Number(query.get('page')) || 1);
  return { items: items.slice((page - 1) * size, page * size), total: items.length, page, pageSize: size };
}

/** link_customer: a Discord account can belong to one customer; UNLINKED orders become PARSED. */
function link(data: Store, row: Row, userId: string) {
  if (data.customers.some((item) => item.id !== row.id && item.discordUserId === userId)) {
    throw refuse('這個 Discord 帳號已綁定其他客戶；請先確認是否應使用 /customer merge，系統不會自動覆蓋', 409);
  }
  row.discordUserId = userId;
  for (const order of data.orders) if (order.customerId === row.id && order.status === 'UNLINKED') order.status = 'PARSED';
}

/** match_customer_to_members: unique exact name → high confidence; similar (≥ 0.85) → low. */
function match(data: Store, row: Row): Omit<LinkItem, 'customer'> {
  const names = new Set(row.aliases.map(normalizeCustomerName));
  const namesOf = (member: Member) => [member.name, member.username].map(normalizeCustomerName);
  const exact = data.members.filter((member) => namesOf(member).some((name) => names.has(name)));
  if (exact.length === 1) return { status: 'high_confidence', candidates: exact, suggestedUserId: exact[0].id, reason: '唯一的正規化名稱完全相符' };
  if (exact.length > 1) return { status: 'ambiguous', candidates: exact, suggestedUserId: null, reason: '多個伺服器成員名稱完全相符' };
  const scored = data.members.map((member) => ({ member, score: Math.max(...[...names].flatMap((name) => namesOf(member).map((other) => similarity(name, other)))) }))
    .filter((item) => item.score >= 0.85);
  if (scored.length) {
    const best = Math.max(...scored.map((item) => item.score));
    return { status: 'low_confidence', candidates: scored.filter((item) => item.score === best).map((item) => item.member), suggestedUserId: null, reason: '僅字串相似，必須人工選擇，不會自動綁定' };
  }
  return { status: 'none' as MatchStatus, candidates: [], suggestedUserId: null, reason: '沒有名稱候選' };
}
function similarity(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return (a.length + b.length - dp[a.length][b.length]) / (a.length + b.length || 1);
}
/** list_unlinked_customers: unbound customers with orders, biggest spenders first, at most 100. */
const reviewItems = (data: Store): LinkItem[] => data.customers
  .map((row) => ({ row, customer: summary(data, row) }))
  .filter(({ row, customer }) => !row.discordUserId && customer.orderCount > 0)
  .sort((a, b) => b.customer.totalSpent - a.customer.totalSpent || a.customer.name.localeCompare(b.customer.name))
  .slice(0, 100)
  .map(({ row, customer }) => ({ customer, ...match(data, row) }));

/** preview_channel_clear */
function clearPreview(data: Store, channelId: string): ClearPreview {
  const orders = data.orders.filter((order) => order.channelId === channelId);
  const affected = new Set(orders.flatMap((order) => (order.customerId === null ? [] : [order.customerId])));
  const removable = [...affected].filter((id) => !data.orders.some((order) => order.customerId === id && order.channelId !== channelId));
  return {
    channelId, orders: orders.length, affectedCustomers: affected.size,
    activeAmount: orders.filter(valid).reduce((sum, order) => sum + (order.amount ?? 0), 0)
      + data.adjustments.filter((item) => removable.includes(item.customerId)).reduce((sum, item) => sum + item.delta, 0),
  };
}

/** The job's state now: progress grows with time; when it ends, a real import writes its orders. */
function jobState(data: Store): ImportJob | null {
  const job = data.job;
  if (!job) return null;
  const progress = Math.min(1, (Date.now() - job.startedMs) / IMPORT_MS);
  const total = { scanned: 1240, candidates: 862 };
  job.messagesScanned = Math.round(total.scanned * progress);
  job.candidateMessages = Math.round(total.candidates * progress);
  if (progress >= 1 && job.status === 'running') {
    const fresh = data.orders.filter((order) => order.channelId === job.channelId).length === 0;
    const created = job.dryRun ? 0 : fresh ? 840 : 2;
    const result: ImportSummary = {
      dryRun: job.dryRun, messagesScanned: total.scanned, candidateMessages: total.candidates, parsed: 812, partial: 21, ambiguous: 11, invalid: 18,
      ordersImported: created, ordersUpdated: job.dryRun ? 0 : 3, duplicateOrders: job.dryRun ? 0 : 862 - 50 - created - 3,
      customersDiscovered: 2, linkedCustomers: 0, unlinkedCustomers: 0, ambiguousMatches: 0, totalAmountImported: job.dryRun ? 1_284_500 : created * 1500, unexpectedErrors: 0,
    };
    if (!job.dryRun) {
      // Two customers the import found; they still need a Discord account.
      for (const name of ['新客戶甲', '新客戶乙']) {
        if (data.customers.some((row) => row.name === name)) continue;
        const row = { id: nextId++, name, aliases: [name], discordUserId: null };
        data.customers.push(row);
        data.orders.push({ id: nextId++, customerId: row.id, channelId: job.channelId, messageId: `83000000000${String(nextId).padStart(7, '0')}`, amount: 1500, item: '帶練', note: null, status: 'UNLINKED', customerNameRaw: name, reason: null, createdAt: ago(60), updatedAt: ago(1) });
      }
      result.linkedCustomers = data.customers.filter((row) => row.discordUserId).length;
      result.unlinkedCustomers = data.customers.length - result.linkedCustomers;
      result.ambiguousMatches = reviewItems(data).filter((item) => item.status === 'ambiguous').length;
    }
    Object.assign(job, { status: 'done', finishedAt: new Date().toISOString(), summary: result });
  }
  const { startedMs: _startedMs, appliedAt: _appliedAt, ...state } = job;
  return state;
}

export function mockCustomerFacts(guildId: string) {
  return { customers: store(guildId).customers.length };
}

export function mockCustomer(guildId: string, actorName: string, route: string, parts: string[], body: Record<string, unknown>, query: URLSearchParams): unknown {
  const data = store(guildId);
  switch (route) {
    case 'GET /customer/customers': { // every customer, biggest spenders first (列出全部; /customer query finds one)
      const q = normalizeCustomerName(query.get('q') ?? '');
      const items = data.customers.map((row) => summary(data, row))
        .filter((customer) => !q || customer.discordUserId === q || customer.aliases.some((alias) => normalizeCustomerName(alias).includes(q))
          || normalizeCustomerName(customer.name).includes(q) || normalizeCustomerName(customer.memberName ?? '').includes(q))
        .sort((a, b) => b.totalSpent - a.totalSpent || a.name.localeCompare(b.name));
      return paginate(items, query, CUSTOMER_PAGE_SIZE);
    }
    case 'GET /customer/customers/:':
      return summary(data, findCustomer(data, parts[2]));
    case 'GET /customer/customers/:/activities': { // /customer query → 展開: orders and adjustments, newest first
      const row = findCustomer(data, parts[2]);
      const activities: CustomerActivity[] = [
        ...data.orders.filter((order) => order.customerId === row.id && valid(order)).map((order) => ({
          type: 'order' as const, id: order.id, occurredAt: order.createdAt, amount: order.amount ?? 0, item: order.item, note: order.note,
          jumpUrl: `https://discord.com/channels/${guildId}/${order.channelId}/${order.messageId}`,
        })),
        ...data.adjustments.filter((item) => item.customerId === row.id).map((item) => ({
          type: 'adjustment' as const, id: item.id, occurredAt: item.createdAt, operation: item.operation, operationAmount: item.operationAmount,
          balanceAfter: item.balanceAfter, actorName: item.actorName, reason: item.reason,
        })),
      ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      return paginate(activities, query, ACTIVITY_PAGE);
    }
    case 'POST /customer/customers/:/adjust': { // /customer adjust
      const row = findCustomer(data, parts[2]);
      const operation = body.operation as AdjustmentOperation;
      const amount = Number(body.amount);
      const before = summary(data, row).totalSpent;
      const result = adjustedBalance(before, operation, amount);
      if ('error' in result) throw refuse(result.error);
      const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim() : null;
      data.adjustments.push({ id: nextId++, customerId: row.id, operation, operationAmount: amount, delta: result.after - before, balanceBefore: before, balanceAfter: result.after, actorName, reason, createdAt: new Date().toISOString() });
      return { customer: summary(data, row), operation, operationAmount: amount, balanceBefore: before, balanceAfter: result.after } satisfies AdjustmentResult;
    }
    case 'POST /customer/customers/:/rebind': { // /customer rebind
      const row = findCustomer(data, parts[2]);
      const userId = String(body.userId);
      if (row.discordUserId === userId) throw refuse('這位客戶已綁定該 Discord 成員，不需要重綁', 409);
      const previousUserId = row.discordUserId;
      link(data, row, userId);
      return { customer: summary(data, row), previousUserId, previousName: memberName(data, previousUserId) } satisfies RebindResult;
    }
    case 'POST /customer/customers/:/aliases': { // /customer alias
      const row = findCustomer(data, parts[2]);
      const raw = displayCustomerName(String(body.alias));
      const owner = data.customers.find((item) => item.aliases.some((alias) => normalizeCustomerName(alias) === normalizeCustomerName(raw)));
      if (owner && owner !== row) throw refuse('這個 alias 已屬於其他客戶', 409);
      row.aliases = [...row.aliases.filter((alias) => normalizeCustomerName(alias) !== normalizeCustomerName(raw)), raw];
      return summary(data, row);
    }
    case 'POST /customer/customers/:/merge': { // /customer merge: keep this customer (target), fold the source in
      const target = findCustomer(data, parts[2]);
      if (Number(body.sourceId) === target.id) throw refuse('不能合併同一個客戶');
      const source = data.customers.find((item) => item.id === Number(body.sourceId));
      if (!source) throw refuse('找不到來源或目標客戶', 404);
      if (target.discordUserId && source.discordUserId && target.discordUserId !== source.discordUserId) throw refuse('兩個客戶綁定不同 Discord 帳號，無法合併', 409);
      const have = new Set(target.aliases.map(normalizeCustomerName));
      target.aliases.push(...source.aliases.filter((alias) => !have.has(normalizeCustomerName(alias))));
      for (const order of data.orders) if (order.customerId === source.id) order.customerId = target.id;
      for (const item of data.adjustments) if (item.customerId === source.id) item.customerId = target.id;
      target.discordUserId = target.discordUserId ?? source.discordUserId;
      if (target.discordUserId) for (const order of data.orders) if (order.customerId === target.id && order.status === 'UNLINKED') order.status = 'PARSED';
      data.customers = data.customers.filter((item) => item !== source);
      return summary(data, target);
    }
    case 'GET /customer/members': { // the member picker (Discord's own picker in the command)
      const q = (query.get('q') ?? '').trim().toLowerCase();
      return data.members.filter((member) => !q || member.id === q || member.name.toLowerCase().includes(q) || member.username.toLowerCase().includes(q)).slice(0, 25);
    }
    case 'POST /customer/links/refresh': // /customer links: refresh_match_candidates, then the review list
      return reviewItems(data);
    case 'POST /customer/links/confirm-all': { // 「全部確認高可信配對」
      let confirmed = 0;
      let conflicts = 0;
      let departed = 0;
      for (const item of reviewItems(data)) {
        if (!item.suggestedUserId) continue;
        // guild.get_member re-checks the suggestion first; members who left stay in the list.
        if (data.departed.has(item.suggestedUserId)) { departed += 1; continue; }
        try { link(data, findCustomer(data, String(item.customer.id)), item.suggestedUserId); confirmed += 1; } catch { conflicts += 1; }
      }
      // Items that could not be confirmed stay for manual review, as in the command.
      const items = reviewItems(data);
      // The next refresh no longer offers members who left.
      data.members = data.members.filter((member) => !data.departed.has(member.id));
      return { confirmed, conflicts, departed, items } satisfies ConfirmAllResult;
    }
    case 'POST /customer/links/:/link': { // 確認 or the member menu
      const row = findCustomer(data, parts[2]);
      link(data, row, String(body.userId));
      return summary(data, row);
    }
    case 'POST /customer/links/:/skip': // 跳過: pending candidates become skipped (the next review lists the customer again)
      findCustomer(data, parts[2]);
      return {};
    case 'GET /customer/errors': { // /customer errors (every one, paged; the command shows 15)
      const items: ReviewOrder[] = data.orders.filter((order) => !valid(order))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((order) => ({
          messageId: order.messageId, channelId: order.channelId, status: order.status as ReviewOrder['status'], customerNameRaw: order.customerNameRaw,
          amount: order.amount, reason: order.reason, updatedAt: order.updatedAt, jumpUrl: `https://discord.com/channels/${guildId}/${order.channelId}/${order.messageId}`,
        }));
      return paginate(items, query, CUSTOMER_PAGE_SIZE);
    }
    case 'POST /customer/messages/:/retry': { // /customer retry
      if (!data.orderChannelId) throw refuse('請先確認 `/customer channel` 設定。', 409);
      if (parts[2] === '820000000000000999') return { ignored: true, status: null, reason: '這則訊息不像派單明細，未建立新資料。' } satisfies RetryResult;
      const order = data.orders.find((item) => item.messageId === parts[2] && item.channelId === data.orderChannelId);
      if (!order) throw refuse('訊息已刪除或機器人無權讀取。', 404);
      // The mock re-parses the first error successfully; the others keep their problem.
      if (!valid(order) && order.messageId.endsWith('0000001')) {
        Object.assign(order, { status: 'PARSED', reason: '重新解析後格式正確', updatedAt: new Date().toISOString() });
      } else {
        order.updatedAt = new Date().toISOString();
      }
      return { ignored: false, status: order.status, reason: order.reason ?? '已解析' } satisfies RetryResult;
    }
    case 'GET /customer/import':
      return jobState(data);
    case 'GET /customer/import/:': {
      const job = jobState(data);
      if (!job || job.id !== parts[2]) throw refuse('找不到這次匯入。', 404);
      return job;
    }
    case 'POST /customer/import': { // /customer import-history, run as a job (spec §9)
      const running = jobState(data);
      if (running?.status === 'running') throw new BotApiError('import running', 409, '已經有一個歷史匯入正在進行，完成後才能再開始。');
      data.job = {
        id: crypto.randomUUID().replaceAll('-', ''), channelId: String(body.channelId), dryRun: body.dryRun === true, status: 'running', startedAt: new Date().toISOString(),
        startedMs: Date.now(), finishedAt: null, messagesScanned: 0, candidateMessages: 0, summary: null, error: null,
      };
      return jobState(data);
    }
    case 'GET /customer/clear-preview':
      return clearPreview(data, query.get('channelId') ?? '');
    case 'POST /customer/clear': { // /customer clear-data → 確認清除全部資料
      const channelId = String(body.channelId);
      if (jobState(data)?.status === 'running' && data.job?.channelId === channelId) throw refuse('這個頻道正在匯入歷史訊息，請等匯入完成後再清除。', 409);
      const preview = clearPreview(data, channelId);
      if (preview.orders === 0) throw refuse('這個頻道目前沒有客戶訂單資料。', 409);
      data.orders = data.orders.filter((order) => order.channelId !== channelId);
      // Every customer left without orders goes, with its binding, aliases and adjustments.
      const before = data.customers.length;
      data.customers = data.customers.filter((row) => data.orders.some((order) => order.customerId === row.id));
      data.adjustments = data.adjustments.filter((item) => data.customers.some((row) => row.id === item.customerId));
      return { ...preview, customersRemoved: before - data.customers.length } satisfies ClearResult;
    }
  }
  throw new BotApiError(`Mock has no route ${route}`, 404);
}
