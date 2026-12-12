/**
 * Mock of the bot API for /ticket (客服單 v1). Kept apart from ticket-v2 on purpose: the two
 * features share no data (spec §6). Server-side only.
 */
import { BotApiError } from './botApiError';
import { normalizeName, ticketV1ChannelName, TICKET_PAGE_SIZE, type Page, type RenameResult, type TicketV1 } from './data';
import { mockCsv, mockDiscordOutage, mockRename, mockRenamedAt } from './mockDiscord';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const refuse = (reason: string, status = 400) => new BotApiError(reason, status, reason);
/** Tickets someone closes in Discord just before the dashboard's close arrives (channel IDs). */
const closingElsewhere = new Set<string>();

const owners = [
  { id: '600000000000000001', name: 'hana' }, { id: '600000000000000002', name: 'kuro' },
  { id: '600000000000000003', name: 'yuki' }, { id: '600000000000000004', name: null },
];
const requirements = ['代打排位上鑽石', '帶練新角色', '考核打手', '金幣代刷', '詢問價格'];

function seed(guildId: string): TicketV1[] {
  if (guildId !== '100000000000000001') return [];
  // 1–4 are open (#4's channel was deleted by hand, so it cannot be closed); the rest are closed.
  const tickets = Array.from({ length: 42 }, (_, index): TicketV1 => {
    const number = index + 1;
    const owner = owners[index % owners.length];
    const open = number <= 4;
    return {
      number, channelId: `71000000000000${String(number).padStart(4, '0')}`,
      channelName: open && number !== 4 ? `客服單#${String(number).padStart(5, '0')}` : null,
      ownerId: owner.id, ownerName: owner.name, requirement: requirements[index % requirements.length],
      status: open ? 'open' : 'closed', createdAt: ago(60 * (6 * number + 2)), closedAt: open ? null : ago(60 * 6 * number),
      closedByName: open ? null : '測試管理員', hasCsv: !open && number !== 9,
    };
  });
  // #2 was renamed twice in the last few minutes, so a third rename hits Discord's limit.
  mockRenamedAt(tickets[1].channelId, [3, 1]);
  tickets[1].channelName = ticketV1ChannelName(2, '鑽石代打');
  // #3: the first rename finds Discord unreachable (503), and another admin closes it in Discord
  // just before the dashboard's close arrives (409).
  mockDiscordOutage(tickets[2].channelId);
  closingElsewhere.add(tickets[2].channelId);
  return tickets;
}

const stores = new Map<string, TicketV1[]>();
const store = (guildId: string) => {
  if (!stores.has(guildId)) stores.set(guildId, seed(guildId));
  return stores.get(guildId)!;
};

export function mockTicketV1Facts(guildId: string) {
  return { openTickets: store(guildId).filter((ticket) => ticket.status === 'open').length };
}

/** "#00012", "12" or "00012" → 12, like the bot's normalize_ticket_number. */
const ticketNumber = (raw: string) => (/^#?\d{1,9}$/.test(raw.trim()) ? Number(raw.trim().replace('#', '')) : null);

function find(guildId: string, raw: string) {
  const number = ticketNumber(raw);
  const ticket = number === null ? undefined : store(guildId).find((item) => item.number === number);
  if (!ticket) throw refuse('找不到指定的客服單。', 404);
  return ticket;
}

export function mockTicketV1(guildId: string, actorName: string, route: string, parts: string[], body: Record<string, unknown>, query: URLSearchParams): unknown {
  const tickets = store(guildId);
  switch (route) {
    case 'GET /ticket/tickets': { // every ticket, newest first (列出全部); /ticket csv looks up by number or user
      const q = query.get('q')?.trim().toLowerCase() ?? '';
      const status = query.get('status');
      const number = ticketNumber(q);
      const items = tickets
        .filter((ticket) => !status || ticket.status === status)
        .filter((ticket) => !q || ticket.number === number || ticket.ownerId === q
          || (ticket.ownerName ?? '').toLowerCase().includes(q) || (ticket.requirement ?? '').toLowerCase().includes(q))
        .sort((a, b) => b.number - a.number);
      return paginate(items, query);
    }
    case 'POST /ticket/tickets/:/rename': { // /ticket rename (run in that ticket's channel)
      const ticket = find(guildId, parts[2]);
      if (ticket.status !== 'open' || !ticket.channelName) throw refuse('這張客服單不是開啟中，或頻道已不存在。');
      const label = normalizeName(String(body.name ?? ''));
      if (!label) throw refuse('請輸入有效的頻道名稱。');
      const channelName = ticketV1ChannelName(ticket.number, label);
      mockRename(ticket.channelId);
      ticket.channelName = channelName;
      return { ticket, channelName } satisfies RenameResult<TicketV1>;
    }
    case 'POST /ticket/tickets/:/close': { // /ticket close → 確認關閉: CSV backup, mark closed, delete channel
      const ticket = find(guildId, parts[2]);
      if (closingElsewhere.delete(ticket.channelId)) {
        Object.assign(ticket, { status: 'closed', closedAt: new Date().toISOString(), closedByName: '另一位管理員', channelName: null, hasCsv: true });
      }
      if (ticket.status !== 'open') throw refuse('這張客服單已經被關閉。', 409);
      if (!ticket.channelName) throw refuse('客服單頻道不存在，無法產生完整 CSV。', 404);
      Object.assign(ticket, { status: 'closed', closedAt: new Date().toISOString(), closedByName: actorName, channelName: null, hasCsv: true });
      return ticket;
    }
  }
  throw new BotApiError(`Mock has no route ${route}`, 404);
}

/** /ticket csv: the backup made when the ticket was closed. */
export function mockTicketV1Csv(guildId: string, raw: string) {
  const ticket = find(guildId, raw);
  if (!ticket.hasCsv) throw refuse('這張客服單尚未產生 CSV，或檔案不存在。', 404);
  const id = String(ticket.number).padStart(5, '0');
  const owner = ticket.ownerName ?? '已離開的成員';
  return {
    filename: `ticket_${id}.csv`,
    body: mockCsv(['ticket_number', 'service_type', 'sender_type', 'sender_name', 'message', 'attachments', 'time'], [
      [id, '客服單', '系統', 'Mochi', `客服需求：${ticket.requirement}`, '', '2026-12-10 20:01:00'],
      [id, '客服單', '客戶', owner, '你好，想詢問一下價格', '', '2026-12-10 20:02:13'],
      [id, '客服單', '客服', '版主小明', '您好，請稍等，我幫您確認', '', '2026-12-10 20:05:40'],
    ]),
  };
}

function paginate<T>(items: T[], query: URLSearchParams): Page<T> {
  const page = Math.max(1, Number(query.get('page')) || 1);
  return { items: items.slice((page - 1) * TICKET_PAGE_SIZE, page * TICKET_PAGE_SIZE), total: items.length, page, pageSize: TICKET_PAGE_SIZE };
}
