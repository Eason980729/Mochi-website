<script lang="ts">
  /** 客服單 v1 (/ticket) records. Independent of ticket-v2: its own API paths and data. */
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import Pager from '../data/Pager.svelte';
  import RenameForm from '../data/RenameForm.svelte';
  import { downloadFile, formatTime, getJson, sendJson, ticketId } from '../../../lib/dashboard/client';
  import { ticketV1ChannelName, type Page, type RenameResult, type TicketV1 } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    initial: Page<TicketV1>;
    /** manage: open tickets with actions; data: every ticket, to look up and download. */
    mode: 'manage' | 'data';
    manageUrl: string;
  }
  let { guildId, initial, mode, manageUrl }: Props = $props();

  const api = `/api/guilds/${guildId}/data/ticket/tickets`;
  let result = $state<Page<TicketV1>>(initial);
  let query = $state('');
  let status = $state(mode === 'manage' ? 'open' : '');
  let loading = $state(false);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  let renaming = $state<number | null>(null);
  let closing = $state<TicketV1 | null>(null);
  let closeBusy = $state(false);
  let closeError = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function load(page = result.page): Promise<void> {
    loading = true;
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set('q', query.trim());
    if (status) params.set('status', status);
    const response = await getJson<Page<TicketV1>>(`${api}?${params}`);
    loading = false;
    if (response.ok && page > 1 && response.data.items.length === 0) return load(page - 1); // the last one here was just closed
    if (response.ok) result = response.data; else message = { kind: 'error', text: response.message };
  }
  const search = () => { clearTimeout(timer); timer = setTimeout(() => load(1), 250); };
  const replace = (ticket: TicketV1) => { result.items = result.items.map((item) => (item.number === ticket.number ? ticket : item)); };

  async function rename(ticket: TicketV1, label: string) {
    const response = await sendJson<RenameResult<TicketV1>>('POST', `${api}/${ticket.number}/rename`, { name: label });
    if (!response.ok) return { ok: false as const, message: response.errors.name ?? response.message, rateLimited: response.rateLimited };
    replace(response.data.ticket);
    renaming = null;
    message = { kind: 'success', text: `客服單 ${ticketId(ticket.number)} 的頻道已改名為「${response.data.channelName}」。` };
    return { ok: true as const };
  }

  async function close() {
    if (!closing) return;
    const ticket = closing;
    closeBusy = true; closeError = null;
    const response = await sendJson<TicketV1>('POST', `${api}/${ticket.number}/close`);
    closeBusy = false;
    if (!response.ok && response.status === 409) {
      // Someone closed it first (in Discord or another tab): show the bot's message and refresh.
      closing = null;
      await load();
      message = { kind: 'error', text: response.message };
      return;
    }
    if (!response.ok) { closeError = response.message; return; }
    closing = null;
    void load();
    message = { kind: 'success', text: `客服單 ${ticketId(ticket.number)} 已備份為 CSV，頻道已刪除。` };
  }

  async function download(ticket: TicketV1) {
    message = null;
    const response = await downloadFile(`${api}/${ticket.number}/csv`);
    if (!response.ok) message = { kind: 'error', text: response.message };
  }
</script>

<section aria-labelledby="tickets-v1-heading" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
  <div class="mb-4 flex flex-wrap items-center gap-3">
    <h2 id="tickets-v1-heading" class="mr-auto text-lg font-semibold">{mode === 'manage' ? '開啟中的客服單' : '客服單紀錄'}</h2>
    {#if mode === 'data'}<label>
      <span class="sr-only">狀態</span>
      <select bind:value={status} onchange={() => load(1)} class="min-h-10 rounded-md border border-control bg-surface px-3 text-sm">
        <option value="">全部狀態</option><option value="open">開啟中</option><option value="closed">已關閉</option>
      </select>
    </label>{/if}
    <label class="w-full sm:w-64">
      <span class="sr-only">搜尋客服單</span>
      <input type="search" bind:value={query} oninput={search} maxlength="50" placeholder="編號、成員名稱或 ID、客服需求"
        class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
    </label>
  </div>
  <p class="mb-2 min-h-6 text-sm" role="status" aria-live="polite">
    {#if loading}<span class="text-muted">搜尋中…</span>
    {:else if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
  </p>

  <ul class="divide-y divide-line">
    {#each result.items as ticket (ticket.number)}
      <li class="py-3">
        <div class="flex flex-wrap items-start gap-x-4 gap-y-2">
          <div class="mr-auto min-w-0">
            <p class="flex flex-wrap items-center gap-2">
              <span class="font-mono font-semibold">{ticketId(ticket.number)}</span>
              <span class={['rounded-full px-2 text-xs', ticket.status === 'open' ? 'bg-tint text-accent' : 'bg-subtle text-muted']}>{ticket.status === 'open' ? '開啟中' : '已關閉'}</span>
              <span class="text-sm">{ticket.ownerName ?? '已離開的成員'}</span>
              <span class="font-mono text-xs text-label">{ticket.ownerId}</span>
            </p>
            <p class="text-sm text-muted">客服需求：{ticket.requirement || '未記錄需求'}</p>
            <p class="text-xs text-label">
              開單 {formatTime(ticket.createdAt)}
              {#if ticket.status === 'open'}・頻道 {#if ticket.channelName}<span class="font-mono">#{ticket.channelName}</span>{:else}<span class="text-danger">已不存在</span>{/if}
              {:else}・{ticket.closedByName ?? '—'} 關閉於 {formatTime(ticket.closedAt)}{/if}
            </p>
          </div>
          <div class="flex flex-wrap gap-1">
            {#if ticket.status === 'open' && mode === 'data'}
              <a class="inline-flex min-h-10 items-center px-2 text-sm text-link hover:underline" href={manageUrl}>前往管理</a>
            {:else if ticket.status === 'open'}
              <button type="button" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={!ticket.channelName}
                aria-expanded={renaming === ticket.number} onclick={() => (renaming = renaming === ticket.number ? null : ticket.number)}>重新命名</button>
              <button type="button" class="min-h-10 rounded-md px-3 text-sm text-danger hover:bg-subtle" onclick={() => { closeError = null; closing = ticket; }}>關閉</button>
            {:else if ticket.hasCsv}
              <button type="button" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle" onclick={() => download(ticket)}>下載 CSV</button>
            {:else}
              <span class="px-2 py-2 text-xs text-label">沒有 CSV</span>
            {/if}
          </div>
        </div>
        {#if renaming === ticket.number && ticket.channelName}
          <RenameForm ticket={ticketId(ticket.number)} current={ticket.channelName} command="/ticket rename"
            preview={(label) => ticketV1ChannelName(ticket.number, label)} onsubmit={(label) => rename(ticket, label)} oncancel={() => (renaming = null)} />
        {/if}
      </li>
    {:else}
      <li class="py-6 text-center text-muted">{query || (mode === 'data' && status) ? '找不到符合條件的客服單。' : mode === 'manage' ? '目前沒有開啟中的客服單。' : '還沒有客服單。'}</li>
    {/each}
  </ul>
  <Pager page={result.page} pages={Math.ceil(result.total / result.pageSize)} total={result.total} label="客服單" onchange={(next) => load(next)} />
  <p class="mt-3 text-xs text-label">{#if mode === 'manage'}關閉＝<code class="font-mono">/ticket close</code>，會先備份 CSV，之後可在「資料」分頁下載。{:else}CSV＝<code class="font-mono">/ticket csv</code>，在關閉時備份。{/if}開單表單與面板只能在 Discord 裡操作。</p>
</section>

<ConfirmDialog open={Boolean(closing)} title={`關閉客服單 ${closing ? ticketId(closing.number) : ''}？`} confirmLabel="備份並關閉"
  lines={[
    `會先備份 CSV，然後刪除頻道${closing?.channelName ? ` #${closing.channelName}` : ''}，無法復原。`,
    `開單者：${closing?.ownerName ?? '已離開的成員'}；客服需求：${closing?.requirement || '未記錄需求'}。`,
    '關閉後可以在「資料」分頁下載 CSV。對應指令 /ticket close。',
  ]}
  busy={closeBusy} busyLabel="正在備份對話紀錄…" error={closeError} oncancel={() => (closing = null)} onconfirm={close} />
