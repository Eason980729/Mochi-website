/**
 * Mock of the bot API for /ticket-v2 (客服單). Kept apart from ticket v1 on purpose: the two
 * features share no data (spec §6). Server-side only.
 */
import { BotApiError } from './botApiError';
import {
  normalizeName, ticketV2ChannelName, TICKET_PAGE_SIZE, TICKET_V2_MAX_BUTTONS, TICKET_V2_MAX_FIELDS,
  type Page, type RenameResult, type TicketV2, type TicketV2Button, type TicketV2Buttons, type TicketV2Mode, type TicketV2RoleResult, type TicketV2Style,
} from './data';
import { mockCsv, mockDiscordOutage, mockRename, mockRenamedAt } from './mockDiscord';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const refuse = (reason: string, status = 400) => new BotApiError(reason, status, reason);

interface Store {
  panelPosted: boolean;
  buttons: TicketV2Button[];
  tickets: (TicketV2 & { buttonId: number | null })[];
}
let nextId = 100;

const owners = [
  { id: '600000000000000001', name: 'hana' }, { id: '600000000000000002', name: 'kuro' },
  { id: '600000000000000003', name: 'yuki' }, { id: '600000000000000005', name: null },
];

function seed(guildId: string): Store {
  if (guildId !== '100000000000000001') return { panelPosted: false, buttons: [], tickets: [] };
  const buttons: TicketV2Button[] = [
    { id: 1, name: '購買諮詢', mode: 'form', style: 'primary', fields: [{ id: 1, name: '想購買的方案' }, { id: 2, name: '付款方式' }, { id: 3, name: '遊戲 ID' }], roleIds: ['200000000000000001'] },
    { id: 2, name: '售後服務', mode: 'direct', style: 'secondary', fields: [], roleIds: ['200000000000000002'] },
    { id: 3, name: '合作洽談', mode: 'form', style: 'success', fields: [{ id: 4, name: '合作內容' }], roleIds: [] },
  ];
  // 1–3 are open; #3's channel was deleted by hand, so it cannot be closed.
  const tickets = Array.from({ length: 31 }, (_, index) => {
    const number = index + 1;
    const button = buttons[index % buttons.length];
    const owner = owners[index % owners.length];
    const open = number <= 3;
    const formData = button.mode === 'form' ? Object.fromEntries(button.fields.map((field, i) => [field.name, ['進階方案', '轉帳', 'mochi#1234', '聯名活動'][(index + i) % 4]])) : {};
    return {
      number, buttonId: button.id, buttonName: button.name, mode: button.mode, formData,
      channelId: `72000000000000${String(number).padStart(4, '0')}`,
      channelName: open && number !== 3 ? ticketV2ChannelName(button.name, number) : null,
      ownerId: owner.id, ownerName: owner.name, status: open ? 'open' : 'closed',
      createdAt: ago(60 * (5 * number + 1)), closedAt: open ? null : ago(60 * 5 * number), closedByName: open ? null : '版主小明', hasCsv: !open,
    } satisfies Store['tickets'][number];
  });
  // #1 was renamed twice in the last few minutes, so a third rename hits Discord's limit.
  mockRenamedAt(tickets[0].channelId, [4, 2]);
  // #2's first rename finds Discord unreachable (503); a retry works.
  mockDiscordOutage(tickets[1].channelId);
  return { panelPosted: true, buttons, tickets };
}

const stores = new Map<string, Store>();
const store = (guildId: string) => {
  if (!stores.has(guildId)) stores.set(guildId, seed(guildId));
  return stores.get(guildId)!;
};

export function mockTicketV2Facts(guildId: string) {
  return { buttons: store(guildId).buttons.length };
}

const buttonsData = (data: Store): TicketV2Buttons => ({ panelPosted: data.panelPosted, buttons: data.buttons });
const ticketNumber = (raw: string) => (/^#?\d{1,9}$/.test(raw.trim()) ? Number(raw.trim().replace('#', '')) : null);
const publicTicket = ({ buttonId: _buttonId, ...ticket }: Store['tickets'][number]): TicketV2 => ticket;

function findButton(data: Store, raw: string) {
  const button = data.buttons.find((item) => item.id === Number(raw));
  if (!button) throw refuse('找不到指定的新版客服按鈕。', 404);
  return button;
}
function findTicket(data: Store, raw: string) {
  const number = ticketNumber(raw);
  const ticket = number === null ? undefined : data.tickets.find((item) => item.number === number);
  if (!ticket) throw refuse('找不到指定的新版客服單。', 404);
  return ticket;
}

/** The sync summary /ticket-v2 role-add and role-remove report. */
function syncSummary(data: Store, buttonId: number, added: boolean) {
  const open = data.tickets.filter((ticket) => ticket.buttonId === buttonId && ticket.status === 'open');
  if (!open.length) return '目前沒有需要同步的開啟中客服單。';
  const missing = open.filter((ticket) => !ticket.channelName).length;
  return added
    ? `已同步現有開啟中客服單：${open.length - missing} 張新增權限、0 張原本可見、${missing} 張同步失敗或頻道不存在。`
    : `已同步現有開啟中客服單：${open.length - missing} 張移除權限、0 張原本沒有單獨權限、${missing} 張同步失敗或頻道不存在。`;
}

export function mockTicketV2(guildId: string, actorName: string, route: string, parts: string[], body: Record<string, unknown>, query: URLSearchParams): unknown {
  const data = store(guildId);
  switch (route) {
    case 'GET /ticket-v2/buttons':
      return buttonsData(data);
    case 'POST /ticket-v2/buttons': { // /ticket-v2 button-add
      const name = normalizeName(String(body.name));
      if (data.buttons.some((button) => button.name === name)) throw refuse('同一伺服器不能有重複按鈕名稱。', 409);
      if (data.buttons.length >= TICKET_V2_MAX_BUTTONS) throw refuse(`面板最多只能設定 ${TICKET_V2_MAX_BUTTONS} 顆按鈕，或此名稱已存在。`, 409);
      data.buttons.push({ id: nextId++, name, mode: body.mode as TicketV2Mode, style: (body.style as TicketV2Style) ?? 'secondary', fields: [], roleIds: [] });
      return buttonsData(data);
    }
    case 'POST /ticket-v2/buttons/:/style': // /ticket-v2 button-style
      findButton(data, parts[2]).style = body.style as TicketV2Style;
      return buttonsData(data);
    case 'DELETE /ticket-v2/buttons/:': { // /ticket-v2 button-remove: its fields and roles go too
      const button = findButton(data, parts[2]);
      data.buttons = data.buttons.filter((item) => item !== button);
      return buttonsData(data);
    }
    case 'POST /ticket-v2/buttons/:/fields': { // /ticket-v2 field-add
      const button = findButton(data, parts[2]);
      const name = normalizeName(String(body.name));
      if (button.mode !== 'form') throw refuse('只有表單開單按鈕可以新增欄位。');
      if (button.fields.length >= TICKET_V2_MAX_FIELDS) throw refuse(`每顆按鈕最多只能設定 ${TICKET_V2_MAX_FIELDS} 個表單欄位。`, 409);
      if (button.fields.some((field) => field.name === name)) throw refuse('同一顆按鈕不能有重複欄位名稱。', 409);
      button.fields.push({ id: nextId++, name });
      return buttonsData(data);
    }
    case 'DELETE /ticket-v2/buttons/:/fields/:': { // /ticket-v2 field-remove
      const button = findButton(data, parts[2]);
      if (!button.fields.some((field) => field.id === Number(parts[4]))) throw refuse('找不到指定的表單欄位。', 404);
      button.fields = button.fields.filter((field) => field.id !== Number(parts[4]));
      return buttonsData(data);
    }
    case 'POST /ticket-v2/buttons/:/roles': { // /ticket-v2 role-add, then sync open tickets
      const button = findButton(data, parts[2]);
      const roleId = String(body.roleId);
      if (!button.roleIds.includes(roleId)) button.roleIds.push(roleId);
      return { data: buttonsData(data), message: syncSummary(data, button.id, true) } satisfies TicketV2RoleResult;
    }
    case 'DELETE /ticket-v2/buttons/:/roles/:': { // /ticket-v2 role-remove, then sync open tickets
      const button = findButton(data, parts[2]);
      if (!button.roleIds.includes(parts[4])) throw refuse('這個按鈕尚未設定該身分組。', 404);
      button.roleIds = button.roleIds.filter((id) => id !== parts[4]);
      return { data: buttonsData(data), message: syncSummary(data, button.id, false) } satisfies TicketV2RoleResult;
    }
    case 'GET /ticket-v2/tickets': { // every ticket, newest first (列出全部); /ticket-v2 csv looks up by number or user
      const q = query.get('q')?.trim().toLowerCase() ?? '';
      const status = query.get('status');
      const number = ticketNumber(q);
      const items = data.tickets
        .filter((ticket) => !status || ticket.status === status)
        .filter((ticket) => !q || ticket.number === number || ticket.ownerId === q
          || (ticket.ownerName ?? '').toLowerCase().includes(q) || ticket.buttonName.toLowerCase().includes(q))
        .sort((a, b) => b.number - a.number)
        .map(publicTicket);
      const page = Math.max(1, Number(query.get('page')) || 1);
      return { items: items.slice((page - 1) * TICKET_PAGE_SIZE, page * TICKET_PAGE_SIZE), total: items.length, page, pageSize: TICKET_PAGE_SIZE } satisfies Page<TicketV2>;
    }
    case 'POST /ticket-v2/tickets/:/rename': { // /ticket-v2 rename (run in that ticket's channel)
      const ticket = findTicket(data, parts[2]);
      if (ticket.status !== 'open' || !ticket.channelName) throw refuse('這張新版客服單不是開啟中，或頻道已不存在。');
      const label = normalizeName(String(body.name ?? ''));
      if (!label) throw refuse('請輸入有效的頻道名稱。');
      const channelName = ticketV2ChannelName(label, ticket.number);
      mockRename(ticket.channelId);
      ticket.channelName = channelName;
      return { ticket: publicTicket(ticket), channelName } satisfies RenameResult<TicketV2>;
    }
    case 'POST /ticket-v2/tickets/:/close': { // /ticket-v2 close → 確認關閉: CSV backup, mark closed, delete channel
      const ticket = findTicket(data, parts[2]);
      if (ticket.status !== 'open') throw refuse('這張新版客服單不是開啟狀態。', 409);
      if (!ticket.channelName) throw refuse('新版客服單頻道不存在，無法產生完整 CSV。', 409);
      Object.assign(ticket, { status: 'closed', closedAt: new Date().toISOString(), closedByName: actorName, channelName: null, hasCsv: true });
      return publicTicket(ticket);
    }
  }
  throw new BotApiError(`Mock has no route ${route}`, 404);
}

/** /ticket-v2 csv: the backup made when the ticket was closed (form answers first). */
export function mockTicketV2Csv(guildId: string, raw: string) {
  const ticket = findTicket(store(guildId), raw);
  if (!ticket.hasCsv) throw refuse('這張新版客服單尚未產生 CSV，或檔案不存在。', 404);
  const id = String(ticket.number).padStart(5, '0');
  const owner = ticket.ownerName ?? '已離開的成員';
  return {
    filename: `ticket_v2_${id}.csv`,
    body: mockCsv(['ticket_number', 'button_name', 'form_field', 'form_value', 'sender_type', 'sender_name', 'message', 'attachments', 'time'], [
      ...Object.entries(ticket.formData).map(([field, value]) => [id, ticket.buttonName, field, value, '開單資訊', owner, '', '', '']),
      [id, ticket.buttonName, '', '', '客戶', owner, '你好，想詢問方案內容', '', '2026-12-10 20:02:13'],
      [id, ticket.buttonName, '', '', '客服', '版主小明', '您好，我來協助您', '', '2026-12-10 20:05:40'],
    ]),
  };
}
