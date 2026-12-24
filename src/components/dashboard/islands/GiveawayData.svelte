<script lang="ts">
  /**
   * 抽獎系統 (/giveaway): every giveaway, one giveaway's details, winners and tickets, plus cancelling
   * and drawing early. Creating, editing and rerolling stay commands (spec §6). Unrelated to /lottery.
   */
  import { onDestroy } from 'svelte';
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import Pager from '../data/Pager.svelte';
  import { formatTime, getJson, sendJson } from '../../../lib/dashboard/client';
  import {
    GIVEAWAY_ENTRY_LABELS, GIVEAWAY_STATUS_LABELS, giveawayTicket,
    type GiveawayDetail, type GiveawaySummary, type GiveawayTicket, type GiveawayWinner, type Page,
  } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    initial: Page<GiveawaySummary>;
    channels: { id: string; name: string }[];
    roles: { id: string; name: string }[];
  }
  let { guildId, initial, channels, roles }: Props = $props();

  const api = `/api/guilds/${guildId}/data/giveaway/giveaways`;
  let list = $state<Page<GiveawaySummary>>(initial);
  let query = $state('');
  let status = $state('');
  let loading = $state(false);
  let error = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Only the latest request may update what is shown. */
  let listRequest = 0;
  let detailRequest = 0;
  let ticketRequest = 0;

  let selected = $state<GiveawaySummary | null>(null);
  let detail = $state<GiveawayDetail | null>(null);
  let detailError = $state<string | null>(null);
  let tickets = $state<Page<GiveawayTicket> | null>(null);
  let ticketsError = $state<string | null>(null);
  let ticketQuery = $state('');

  let action = $state<'cancel' | 'draw' | null>(null);
  let busy = $state(false);
  let actionError = $state<string | null>(null);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  /** The bot draws in the background; the page asks for the result for a while, then stops. */
  const POLL_MS = 3000;
  const POLL_LIMIT = 40;
  let watching = $state(false);
  let poll: ReturnType<typeof setTimeout> | undefined;

  const kindLabel = (item: GiveawaySummary) => (item.kind === 'raffle' ? '號碼牌抽獎' : item.entryMode ? GIVEAWAY_ENTRY_LABELS[item.entryMode] : '抽獎');
  const channelName = (id: string) => { const name = channels.find((channel) => channel.id === id)?.name; return name ? `#${name}` : '已刪除的頻道'; };
  const roleName = (id: string) => (id === guildId ? '所有人' : roles.find((role) => role.id === id)?.name ?? '已刪除的身分組');
  const dmLabel = (winner: GiveawayWinner) => (winner.dmStatus === 'sent' ? '私訊已送達' : winner.dmStatus === 'failed' ? '私訊失敗' : '尚未私訊');
  const badge = (value: GiveawaySummary['status']) => (value === 'scheduled' || value === 'drawing' ? 'bg-tint text-accent' : 'bg-subtle text-muted');

  async function load(page = 1) {
    clearTimeout(timer);
    const request = ++listRequest;
    loading = true;
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set('q', query.trim());
    if (status) params.set('status', status);
    const response = await getJson<Page<GiveawaySummary>>(`${api}?${params}`);
    if (request !== listRequest) return;
    loading = false;
    if (response.ok) { list = response.data; error = null; } else error = response.message;
  }
  function search() {
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 250);
  }

  async function loadTickets(page = 1) {
    if (!selected) return;
    clearTimeout(timer);
    const request = ++ticketRequest;
    const params = new URLSearchParams({ page: String(page) });
    if (ticketQuery.trim()) params.set('q', ticketQuery.trim());
    const response = await getJson<Page<GiveawayTicket>>(`${api}/${selected.number}/tickets?${params}`);
    if (request !== ticketRequest) return;
    if (response.ok) { tickets = response.data; ticketsError = null; } else ticketsError = response.message;
  }
  function searchTickets() {
    clearTimeout(timer);
    timer = setTimeout(() => loadTickets(1), 250);
  }

  async function open(item: GiveawaySummary) {
    selected = item;
    detail = null; detailError = null;
    tickets = null; ticketsError = null; ticketQuery = '';
    ticketRequest += 1;
    message = null;
    stopWatching();
    if (item.kind === 'raffle') void loadTickets(1);
    await loadDetail();
  }
  /** Reads the open giveaway again. False when it failed or something newer replaced it. */
  async function loadDetail() {
    if (!selected) return false;
    const request = ++detailRequest;
    const response = await getJson<GiveawayDetail>(`${api}/${selected.number}`);
    if (request !== detailRequest) return false;
    if (response.ok) { detail = response.data; detailError = null; } else if (!detail) detailError = response.message;
    else message = { kind: 'error', text: response.message };
    return response.ok;
  }

  function stopWatching() {
    clearTimeout(poll);
    watching = false;
  }
  function watchDraw(left = POLL_LIMIT) {
    clearTimeout(poll);
    watching = left > 0;
    if (!watching) {
      message = { kind: 'success', text: '還在開獎。完成後 Mochi 會私訊通知你，也可以稍後重新整理。' };
      return;
    }
    poll = setTimeout(async () => {
      const number = selected?.number;
      const ok = await loadDetail();
      if (!watching || selected?.number !== number) return;
      if (ok && detail && detail.status !== 'scheduled' && detail.status !== 'drawing') {
        stopWatching();
        message = { kind: 'success', text: detail.status === 'ended' ? '開獎完成。' : '這場抽獎已取消。' };
        if (detail.kind === 'raffle') void loadTickets(tickets?.page ?? 1);
      } else watchDraw(left - 1);
    }, POLL_MS);
  }
  onDestroy(stopWatching);

  async function refresh() {
    busy = true; message = null;
    if (await loadDetail() && selected?.kind === 'raffle') void loadTickets(tickets?.page ?? 1);
    busy = false;
  }
  /** Reads the latest numbers first, so the confirmation shows who takes part right now. */
  async function ask(next: 'cancel' | 'draw') {
    await refresh();
    if (!detail || message) return;
    if (detail.status !== 'scheduled') { message = { kind: 'error', text: `抽獎 #${detail.number} 已開獎或已取消。` }; return; }
    actionError = null;
    action = next;
  }
  async function cancelGiveaway() {
    if (!detail) return;
    busy = true; actionError = null;
    const response = await sendJson<GiveawayDetail>('POST', `${api}/${detail.number}/cancel`);
    busy = false;
    if (!response.ok) { actionError = response.message; void loadDetail(); return; }
    detailRequest += 1;
    detail = response.data;
    action = null;
    message = { kind: 'success', text: `抽獎 #${detail.number} 已取消。` };
  }
  async function draw(retry: boolean) {
    if (!detail) return;
    const { number } = detail;
    busy = true; actionError = null; message = null;
    const response = await sendJson<{ started: true }>('POST', `${api}/${number}/draw`, { retry });
    busy = false;
    if (selected?.number !== number) return; // went back while a retry was being sent
    if (!response.ok) {
      if (action) actionError = response.message; else message = { kind: 'error', text: response.message };
      void loadDetail();
      return;
    }
    action = null;
    message = { kind: 'success', text: `抽獎 #${number} 開始開獎，完成後 Mochi 會私訊通知你。` };
    watchDraw();
  }
  const facts = (item: GiveawayDetail) => [
    `抽獎 #${item.number}「${item.title}」`,
    [item.entryCount !== null && `目前 ${item.entryCount.toLocaleString('en-US')} 人參加`, item.ticketCount !== null && `已發 ${item.ticketCount.toLocaleString('en-US')} 張號碼牌`,
      `預定開獎 ${formatTime(item.endAt)}`].filter(Boolean).join('；') + '。',
  ];
  function back() {
    stopWatching();
    detailRequest += 1;
    ticketRequest += 1;
    selected = null;
    void load(list.page);
  }
</script>

{#snippet member(userId: string, name: string | null, fallback: string | null = null)}
  <span class={['font-semibold break-words', name === null && 'text-muted']}>{name ?? (fallback ? `${fallback}（已不在伺服器）` : '已不在伺服器')}</span>
  <span class="block font-mono text-xs text-label">{userId}</span>
{/snippet}

{#snippet row(label: string, value: string)}
  <div><dt class="text-label">{label}</dt><dd class="break-words">{value}</dd></div>
{/snippet}

{#if selected}
  {@const current = detail ?? selected}
  <button type="button" class="mb-3 min-h-10 rounded-md px-2 text-sm text-link hover:bg-subtle" onclick={back}>← 返回抽獎列表</button>

  <section class="mb-4 rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="giveaway-title">
    <div class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 id="giveaway-title" class="min-w-0 text-xl font-semibold break-words">#{current.number} {current.title}</h2>
      <span class={['rounded-full px-2 text-xs', badge(current.status)]}>{GIVEAWAY_STATUS_LABELS[current.status]}</span>
      {#if detail && !watching}
        <div class="flex flex-wrap gap-2 sm:ml-auto">
          {#if detail.status === 'scheduled'}
            <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={() => ask('draw')}>提前開獎</button>
            <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={() => ask('cancel')}>取消抽獎</button>
          {:else if detail.status === 'drawing'}
            <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={refresh}>重新整理</button>
            <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={() => draw(true)}>重試開獎</button>
          {/if}
        </div>
      {/if}
    </div>
    <p class={['text-sm', message && 'mb-4']} role="status" aria-live="polite">
      {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
    </p>
    {#if detailError}<p class="text-sm text-danger" role="alert">{detailError}</p>
    {:else if !detail}<p class="text-sm text-muted" role="status">載入中…</p>
    {:else}
      <dl class="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {@render row('類型', kindLabel(detail))}
        <div>
          <dt class="text-label">頻道</dt>
          <dd>{channelName(detail.channelId)}{#if detail.messageUrl}・<a class="text-link hover:underline" href={detail.messageUrl} target="_blank" rel="noreferrer">前往訊息</a>{/if}</dd>
        </div>
        {@render row('結束時間', formatTime(detail.endAt))}
        {#if detail.endedAt}{@render row(detail.status === 'cancelled' ? '取消時間' : '實際開獎', formatTime(detail.endedAt))}{/if}
        {@render row('建立者', detail.createdByName ?? `已不在伺服器（${detail.createdById}）`)}
        {@render row('私訊通知得獎者', detail.dmWinners ? '是' : '否')}
        {#if detail.poolRoleId}{@render row('抽籤身分組', roleName(detail.poolRoleId))}{/if}
        {#if detail.eligibleRoleId}{@render row('可抽獎身分組', roleName(detail.eligibleRoleId))}{/if}
        {#if detail.announceChannelId}{@render row('號碼牌公告頻道', channelName(detail.announceChannelId))}{/if}
        {#if detail.kind === 'raffle'}{@render row('公布方式', detail.revealMode === 'sequential' ? `依序公布（間隔 ${detail.revealInterval} 秒）` : '一次全部公布')}{/if}
        {#if detail.entryCount !== null}{@render row('參加人數', `${detail.entryCount.toLocaleString('en-US')} 人`)}{/if}
        {#if detail.ticketCount !== null}{@render row('有效號碼牌', `${detail.ticketCount.toLocaleString('en-US')} 張`)}{/if}
        {#if detail.note}<div class="sm:col-span-2 lg:col-span-3"><dt class="text-label">說明</dt><dd class="break-words whitespace-pre-line">{detail.note}</dd></div>{/if}
      </dl>
    {/if}
  </section>

  {#if detail}
    {@const drawn = detail.status === 'ended' || detail.status === 'drawing'}
    <section class="mb-4 rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="giveaway-prizes">
      <h3 id="giveaway-prizes" class="mb-3 font-semibold">{drawn ? '得獎名單' : '獎項'}</h3>
      {#if detail.status === 'drawing'}<p class="mb-3 text-sm text-muted">正在開獎，名單可能還沒有在 Discord 公布。Mochi 開獎失敗時會自動重試；如果一直停在這裡，可以按「重試開獎」。</p>{/if}
      <ul class="divide-y divide-line">
        {#each detail.prizes as prize, index (index)}
          <li class="py-3 first:pt-0 last:pb-0">
            <p class="break-words"><span class="font-semibold">{prize.name}</span> <span class="text-sm text-muted">{prize.slots} 名</span></p>
            {#if drawn}
              {#if prize.winners.length === 0}<p class="mt-1 text-sm text-muted">從缺</p>
              {:else}
                <ul class="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                  {#each prize.winners as winner, position (position)}
                    <li class="flex items-start gap-3 rounded-md border border-line px-3 py-2">
                      {#if winner.ticketNumber !== null}<span class="font-mono text-accent">{giveawayTicket(winner.ticketNumber)}</span>{/if}
                      <span class="mr-auto min-w-0">{@render member(winner.userId, winner.userName)}</span>
                      {#if detail.dmWinners}<span class={['shrink-0 text-xs', winner.dmStatus === 'failed' ? 'text-danger' : 'text-muted']}>{dmLabel(winner)}</span>{/if}
                    </li>
                  {/each}
                </ul>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if selected.kind === 'raffle'}
    <section class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="giveaway-tickets">
      <div class="mb-3 flex flex-wrap items-center gap-3">
        <h3 id="giveaway-tickets" class="mr-auto font-semibold">號碼牌</h3>
        <label class="w-full sm:w-72">
          <span class="sr-only">搜尋號碼牌</span>
          <input type="search" bind:value={ticketQuery} oninput={searchTickets} maxlength="50" placeholder="搜尋號碼、成員名稱或使用者 ID"
            class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
        </label>
      </div>
      {#if ticketsError}<p class="mb-2 text-sm text-danger" role="alert">{ticketsError}</p>{/if}
      {#if !tickets}{#if !ticketsError}<p class="text-sm text-muted" role="status">載入中…</p>{/if}
      {:else if tickets.total === 0}<p class="text-sm text-muted">{ticketQuery.trim() ? '找不到符合的號碼牌。' : '目前沒有任何號碼牌。'}</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="w-full min-w-[28rem] text-left text-sm">
            <caption class="sr-only">號碼牌</caption>
            <thead class="border-b border-line text-label">
              <tr>
                <th scope="col" class="py-2 pr-3 font-normal">號碼</th>
                <th scope="col" class="py-2 pr-3 font-normal">持有者</th>
                <th scope="col" class="py-2 pr-3 font-normal">狀態</th>
                <th scope="col" class="py-2 font-normal">中獎</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              {#each tickets.items as ticket (ticket.number)}
                <tr class="align-top">
                  <td class={['py-2 pr-3 font-mono', ticket.status === 'revoked' && 'text-muted line-through']}>{giveawayTicket(ticket.number)}</td>
                  <td class="py-2 pr-3">{@render member(ticket.userId, ticket.userName, ticket.holderName)}</td>
                  <td class={['py-2 pr-3 whitespace-nowrap', ticket.status === 'revoked' && 'text-muted']}>{ticket.status === 'revoked' ? '已收回' : '有效'}</td>
                  <td class="py-2 break-words">{#if ticket.prizeName}<span class="text-accent">{ticket.prizeName}</span>{:else}<span class="text-muted">—</span>{/if}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <Pager page={tickets.page} pages={Math.ceil(tickets.total / tickets.pageSize)} total={tickets.total} label="號碼牌" onchange={(page) => loadTickets(page)} />
      {/if}
    </section>
  {/if}
{:else}
  <section aria-labelledby="giveaway-heading" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h2 id="giveaway-heading" class="mr-auto text-lg font-semibold">抽獎列表</h2>
      <label>
        <span class="sr-only">狀態</span>
        <select bind:value={status} onchange={() => load(1)} class="min-h-10 rounded-md border border-control bg-surface px-3 text-sm">
          <option value="">全部狀態</option>
          {#each Object.entries(GIVEAWAY_STATUS_LABELS) as [value, label] (value)}<option {value}>{label}</option>{/each}
        </select>
      </label>
      <label class="w-full sm:w-64">
        <span class="sr-only">搜尋抽獎</span>
        <input type="search" bind:value={query} oninput={search} maxlength="50" placeholder="搜尋編號或名稱"
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
      </label>
    </div>
    <p class="mb-3 text-xs text-label">進行中的抽獎排在最前面。點抽獎可查看詳情、得獎名單與號碼牌。隨機取數不會保存，所以不在這裡。</p>
    <p class="mb-2 min-h-6 text-sm" role="status" aria-live="polite">
      {#if loading}<span class="text-muted">載入中…</span>{:else if error}<span class="text-danger">{error}</span>{/if}
    </p>
    {#if list.total === 0}
      <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">{query.trim() || status ? '沒有符合條件的抽獎。' : '還沒有任何抽獎。'}</p>
    {:else}
      <ul class="divide-y divide-line">
        {#each list.items as item (item.number)}
          <li>
            <button type="button" class="block w-full rounded-md px-2 py-3 text-left hover:bg-subtle" onclick={() => open(item)}>
              <span class="flex flex-wrap items-center gap-2">
                <span class="min-w-0 font-semibold break-words text-link">#{item.number} {item.title}</span>
                <span class={['rounded-full px-2 text-xs', badge(item.status)]}>{GIVEAWAY_STATUS_LABELS[item.status]}</span>
                {#if item.dmFailures > 0}<span class="text-xs text-danger">私訊失敗 {item.dmFailures} 人</span>{/if}
              </span>
              <span class="mt-1 block text-sm text-muted">{kindLabel(item)}・{channelName(item.channelId)}・{item.status === 'scheduled' ? '結束' : '預定結束'} {formatTime(item.endAt)}</span>
            </button>
          </li>
        {/each}
      </ul>
      <Pager page={list.page} pages={Math.ceil(list.total / list.pageSize)} total={list.total} label="抽獎" onchange={(page) => load(page)} />
    {/if}
  </section>
{/if}

<ConfirmDialog open={action === 'draw'} title="確定要提前開獎嗎？" confirmLabel="立即開獎" cancelLabel="返回" busyLabel="正在開始…"
  lines={detail ? [...facts(detail), '開獎後無法復原，也不能再參加或發號碼牌。Mochi 會在 Discord 公布結果。'] : []}
  {busy} error={actionError} onconfirm={() => draw(false)} oncancel={() => (action = null)} />
<ConfirmDialog open={action === 'cancel'} title="確定要取消抽獎嗎？" confirmLabel="取消抽獎" cancelLabel="返回" busyLabel="正在取消…"
  lines={detail ? [...facts(detail), '取消後無法復原，也不會抽出得獎者。'] : []}
  {busy} error={actionError} onconfirm={cancelGiveaway} oncancel={() => (action = null)} />

<p class="mt-3 text-xs text-label">建立、修改、重抽與發放號碼牌請使用 <code class="font-mono">/giveaway</code> 指令，<a class="text-link hover:underline" href="/docs/commands/giveaway">查看指令參考</a>。</p>
