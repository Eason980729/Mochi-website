<script lang="ts">
  /**
   * 抽獎系統 (/giveaway) management: open giveaways with /giveaway edit, end and cancel, and ended
   * ones with /giveaway reroll. Records are on the data tab. Unrelated to /lottery.
   */
  import { onDestroy } from 'svelte';
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import GiveawayEdit from '../data/giveaway/GiveawayEdit.svelte';
  import GiveawayReroll from '../data/giveaway/GiveawayReroll.svelte';
  import Pager from '../data/Pager.svelte';
  import { formatTime, getJson, sendJson } from '../../../lib/dashboard/client';
  import {
    GIVEAWAY_ENTRY_LABELS, GIVEAWAY_STATUS_LABELS, type GiveawayDetail, type GiveawaySummary, type Page,
  } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    /** Each status is its own list: a stuck draw must not hide behind a page of running giveaways. */
    initialDrawing: Page<GiveawaySummary>;
    initialScheduled: Page<GiveawaySummary>;
    initialEnded: Page<GiveawaySummary>;
    channels: { id: string; name: string }[];
    roles: { id: string; name: string }[];
    dataUrl: string;
  }
  let { guildId, initialDrawing, initialScheduled, initialEnded, channels, roles, dataUrl }: Props = $props();

  const api = `/api/guilds/${guildId}/data/giveaway/giveaways`;
  let drawing = $state<Page<GiveawaySummary>>(initialDrawing);
  let scheduled = $state<Page<GiveawaySummary>>(initialScheduled);
  let message = $state<{ kind: 'success' | 'error'; text: string; number?: number } | null>(null);
  let busy = $state(false);
  let confirm = $state<{ action: 'cancel' | 'draw'; item: GiveawayDetail } | null>(null);
  let confirmError = $state<string | null>(null);
  let listRequest = 0;
  /** The giveaway whose edit form or reroll panel is open. */
  let editing = $state<number | null>(null);
  let rerolling = $state<number | null>(null);

  const ENDED_SHOWN = 5;
  let ended = $state<Page<GiveawaySummary>>(initialEnded);
  let endedAll = $state(false);
  let endedError = $state<string | null>(null);
  let endedRequest = 0;

  /** The bot draws in the background: each started draw is followed for a while, then left alone. */
  const POLL_MS = 3000;
  const POLL_LIMIT = 40;
  let watching = $state<number[]>([]);
  let alive = true;
  onDestroy(() => { alive = false; });

  const items = $derived([...drawing.items, ...scheduled.items]);
  const kindLabel = (item: GiveawaySummary) => (item.kind === 'raffle' ? '號碼牌抽獎' : item.entryMode ? GIVEAWAY_ENTRY_LABELS[item.entryMode] : '抽獎');
  const channelName = (id: string) => { const name = channels.find((channel) => channel.id === id)?.name; return name ? `#${name}` : '已刪除的頻道'; };

  /** False when either list could not be read. */
  async function load(page = scheduled.page): Promise<boolean> {
    const request = ++listRequest;
    const [first, second] = await Promise.all([
      getJson<Page<GiveawaySummary>>(`${api}?status=drawing&page=1`),
      getJson<Page<GiveawaySummary>>(`${api}?status=scheduled&page=${page}`),
    ]);
    if (request !== listRequest) return true;
    if (!first.ok || !second.ok) {
      message = { kind: 'error', text: !first.ok ? first.message : !second.ok ? second.message : '' };
      return false;
    }
    if (page > 1 && second.data.items.length === 0) return load(page - 1); // the last one here was just closed
    drawing = first.data;
    scheduled = second.data;
    return true;
  }
  async function loadEnded(page = ended.page) {
    const request = ++endedRequest;
    const response = await getJson<Page<GiveawaySummary>>(`${api}?status=ended&page=${page}`);
    if (request !== endedRequest) return;
    if (response.ok) { ended = response.data; endedError = null; } else endedError = response.message;
  }
  async function refresh() {
    busy = true; message = null;
    await Promise.all([load(), loadEnded()]);
    busy = false;
  }

  async function watch(number: number) {
    watching = [...watching, number];
    for (let left = POLL_LIMIT; left > 0; left -= 1) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      if (!alive) return;
      const response = await getJson<GiveawayDetail>(`${api}/${number}`);
      if (!alive) return;
      if (!response.ok || response.data.status === 'scheduled' || response.data.status === 'drawing') continue;
      watching = watching.filter((item) => item !== number);
      message = response.data.status === 'ended'
        ? { kind: 'success', text: `抽獎 #${number} 開獎完成。`, number } : { kind: 'success', text: `抽獎 #${number} 已取消。` };
      void load();
      void loadEnded();
      return;
    }
    watching = watching.filter((item) => item !== number);
    message = { kind: 'success', text: `抽獎 #${number} 還在開獎。完成後 Mochi 會私訊通知你，也可以稍後重新整理。` };
    void load();
  }

  /** Reads the giveaway first, so the confirmation shows who takes part right now. */
  async function ask(action: 'cancel' | 'draw', item: GiveawaySummary) {
    busy = true; message = null; confirmError = null;
    const response = await getJson<GiveawayDetail>(`${api}/${item.number}`);
    busy = false;
    if (!response.ok) { message = { kind: 'error', text: response.message }; return; }
    if (response.data.status !== 'scheduled') {
      message = { kind: 'error', text: `抽獎 #${item.number} 已開獎或已取消。` };
      void load();
      return;
    }
    editing = null;
    confirm = { action, item: response.data };
  }
  async function draw(number: number, retry: boolean) {
    busy = true; message = null; confirmError = null;
    const response = await sendJson<{ started: true }>('POST', `${api}/${number}/draw`, { retry });
    busy = false;
    if (!response.ok) {
      if (confirm) confirmError = response.message; else message = { kind: 'error', text: response.message };
      void load();
      return;
    }
    confirm = null;
    message = { kind: 'success', text: `抽獎 #${number} 開始開獎，完成後 Mochi 會私訊通知你。` };
    void watch(number);
    void load();
  }
  async function cancelGiveaway(number: number) {
    busy = true; confirmError = null;
    const response = await sendJson<GiveawayDetail>('POST', `${api}/${number}/cancel`);
    busy = false;
    if (!response.ok) { confirmError = response.message; void load(); return; }
    confirm = null;
    message = { kind: 'success', text: `抽獎 #${number} 已取消。` };
    void load();
  }
  function onconfirm() {
    if (!confirm) return;
    if (confirm.action === 'draw') void draw(confirm.item.number, false); else void cancelGiveaway(confirm.item.number);
  }

  const lines = $derived.by(() => {
    if (!confirm) return [];
    const { item, action } = confirm;
    return [
      `抽獎 #${item.number}「${item.title}」`,
      [item.entryCount !== null && `目前 ${item.entryCount.toLocaleString('en-US')} 人參加`, item.ticketCount !== null && `已發 ${item.ticketCount.toLocaleString('en-US')} 張號碼牌`,
        `預定開獎 ${formatTime(item.endAt)}`].filter(Boolean).join('；') + '。',
      action === 'draw' ? '開獎後無法復原，也不能再參加或發號碼牌。Mochi 會在 Discord 公布結果。' : '取消後無法復原，也不會抽出得獎者。',
    ];
  });
  const button = 'min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40';
</script>

<section aria-labelledby="open-giveaways" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
  <div class="mb-2 flex flex-wrap items-center gap-3">
    <h2 id="open-giveaways" class="mr-auto text-lg font-semibold">進行中的抽獎</h2>
    <button type="button" class={button} disabled={busy} onclick={refresh}>重新整理</button>
  </div>
  <p class="mb-2 min-h-6 text-sm" role="status" aria-live="polite">
    {#if message}
      <span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>
      {#if message.number}<a class="ml-1 text-link hover:underline" href={`${dataUrl}#${message.number}`}>查看得獎名單</a>{/if}
    {/if}
  </p>
  {#if items.length === 0}
    <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">目前沒有進行中的抽獎。可以在頻道裡用 <code class="font-mono">/giveaway button</code> 建立。</p>
  {:else}
    <ul class="divide-y divide-line">
      {#each items as item (item.number)}
        <li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div class="mr-auto min-w-0">
            <p class="flex flex-wrap items-center gap-2">
              <a class="min-w-0 font-semibold break-words text-link hover:underline" href={`${dataUrl}#${item.number}`}>#{item.number} {item.title}</a>
              <span class="rounded-full bg-tint px-2 text-xs text-accent">{GIVEAWAY_STATUS_LABELS[item.status]}</span>
            </p>
            <p class="mt-1 text-sm text-muted">{kindLabel(item)}・{channelName(item.channelId)}・{item.status === 'scheduled' ? '結束' : '預定結束'} {formatTime(item.endAt)}</p>
          </div>
          {#if watching.includes(item.number)}
            <span class="text-sm text-muted">正在開獎…</span>
          {:else if item.status === 'drawing'}
            <button type="button" class={button} disabled={busy} aria-label={`重試開獎 #${item.number}`} onclick={() => draw(item.number, true)}>重試開獎</button>
          {:else}
            <div class="flex flex-wrap gap-2">
              <button type="button" class={button} disabled={busy} aria-expanded={editing === item.number} aria-label={`修改 #${item.number}`} onclick={() => (editing = editing === item.number ? null : item.number)}>修改</button>
              <button type="button" class={button} disabled={busy} aria-label={`提前開獎 #${item.number}`} onclick={() => ask('draw', item)}>提前開獎</button>
              <button type="button" class={[button, 'text-danger']} disabled={busy} aria-label={`取消抽獎 #${item.number}`} onclick={() => ask('cancel', item)}>取消抽獎</button>
            </div>
            {#if editing === item.number}
              <GiveawayEdit url={`${api}/${item.number}`} number={item.number} {roles} oncancel={() => (editing = null)}
                onsaved={(text, warning) => { editing = null; message = { kind: warning ? 'error' : 'success', text }; void load(); }} />
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
    {#if scheduled.total > scheduled.pageSize}
      <Pager page={scheduled.page} pages={Math.ceil(scheduled.total / scheduled.pageSize)} total={scheduled.total} label="進行中的抽獎" onchange={(page) => load(page)} />
    {/if}
  {/if}
  {#if drawing.items.length > 0}
    <p class="mt-3 text-xs text-label">開獎失敗時 Mochi 會自動重試。如果一直停在「開獎中」，可以按「重試開獎」。</p>
  {/if}
</section>

<section aria-labelledby="ended-giveaways" class="mt-6 rounded-lg border border-line bg-surface p-5 sm:p-6">
  <h2 id="ended-giveaways" class="mb-1 text-lg font-semibold">最近結束</h2>
  <p class="mb-2 text-sm text-muted">得獎者放棄或聯絡不到時，可以在這裡重抽。</p>
  {#if endedError}<p class="mb-2 text-sm text-danger" role="alert">{endedError}</p>{/if}
  {#if ended.total === 0}
    <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">還沒有已結束的抽獎。</p>
  {:else}
    <ul class="divide-y divide-line">
      {#each endedAll ? ended.items : ended.items.slice(0, ENDED_SHOWN) as item (item.number)}
        <li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div class="mr-auto min-w-0">
            <p class="flex flex-wrap items-center gap-2">
              <a class="min-w-0 font-semibold break-words text-link hover:underline" href={`${dataUrl}#${item.number}`}>#{item.number} {item.title}</a>
              {#if item.dmFailures > 0}<span class="text-xs text-danger">私訊失敗 {item.dmFailures} 人</span>{/if}
            </p>
            <p class="mt-1 text-sm text-muted">{kindLabel(item)}・{channelName(item.channelId)}・開獎 {formatTime(item.endedAt)}</p>
          </div>
          <button type="button" class={button} aria-expanded={rerolling === item.number} aria-label={`重抽 #${item.number}`} onclick={() => (rerolling = rerolling === item.number ? null : item.number)}>重抽</button>
          {#if rerolling === item.number}<GiveawayReroll url={`${api}/${item.number}`} number={item.number} onclose={() => { rerolling = null; void loadEnded(); }} />{/if}
        </li>
      {/each}
    </ul>
    {#if !endedAll && ended.total > ENDED_SHOWN}
      <button type="button" class={[button, 'mt-2']} onclick={() => (endedAll = true)}>顯示更多</button>
    {:else if ended.total > ended.pageSize}
      <Pager page={ended.page} pages={Math.ceil(ended.total / ended.pageSize)} total={ended.total} label="已結束的抽獎" onchange={(page) => { rerolling = null; void loadEnded(page); }} />
    {/if}
  {/if}
</section>

<ConfirmDialog open={Boolean(confirm)} title={confirm?.action === 'cancel' ? '確定要取消抽獎嗎？' : '確定要提前開獎嗎？'}
  confirmLabel={confirm?.action === 'cancel' ? '取消抽獎' : '立即開獎'} cancelLabel="返回" busyLabel={confirm?.action === 'cancel' ? '正在取消…' : '正在開始…'}
  {lines} {busy} error={confirmError} {onconfirm} oncancel={() => (confirm = null)} />

<p class="mt-3 text-xs text-label">建立、更換獎品圖與發放號碼牌請使用 <code class="font-mono">/giveaway</code> 指令，<a class="text-link hover:underline" href="/docs/commands/giveaway">查看指令參考</a>。</p>
