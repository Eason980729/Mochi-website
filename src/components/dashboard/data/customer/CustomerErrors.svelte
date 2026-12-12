<script lang="ts">
  /** /customer errors and /customer retry. */
  import Pager from '../Pager.svelte';
  import { formatTime, getJson, sendJson } from '../../../../lib/dashboard/client';
  import { formatMoney, PARSE_STATUS_LABELS, type Page, type RetryResult, type ReviewOrder } from '../../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    channels: { id: string; name: string }[];
  }
  let { guildId, channels }: Props = $props();

  const api = `/api/guilds/${guildId}/data/customer`;
  let data = $state<Page<ReviewOrder> | null>(null);
  let loadError = $state<string | null>(null);
  let busy = $state<string | null>(null);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  const channelName = (id: string) => channels.find((channel) => channel.id === id)?.name ?? '已刪除的頻道';

  async function load(page = 1) {
    const response = await getJson<Page<ReviewOrder>>(`${api}/errors?page=${page}`);
    if (response.ok) { data = response.data; loadError = null; } else loadError = response.message;
  }
  void load();

  async function retry(order: ReviewOrder) {
    busy = order.messageId; message = null;
    const response = await sendJson<RetryResult>('POST', `${api}/messages/${order.messageId}/retry`);
    busy = null;
    if (!response.ok) { message = { kind: 'error', text: response.message }; return; }
    const result = response.data;
    message = result.ignored
      ? { kind: 'error', text: '這則訊息不像派單明細，未建立新資料。' }
      : { kind: result.status === 'PARSED' || result.status === 'UNLINKED' ? 'success' : 'error', text: `重新解析完成：${PARSE_STATUS_LABELS[result.status ?? ''] ?? result.status}${result.reason ? `（${result.reason}）` : ''}。` };
    await load(data?.page ?? 1);
  }
</script>

<section class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="errors-heading">
  <h2 id="errors-heading" class="mb-1 text-lg font-semibold">解析錯誤</h2>
  <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/customer errors</code> 和 <code class="font-mono">/customer retry</code>：資料不完整、有歧義或無法辨識的派單訊息，最近更新的在前。先到 Discord 修正訊息，再按「重新解析」。只能重新解析目前派單頻道裡的訊息。</p>
  <p class="mb-3 min-h-6 text-sm" role="status" aria-live="polite">
    {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
  </p>
  {#if loadError}<p class="text-sm text-danger">{loadError}</p>
  {:else if !data}<p class="text-sm text-muted">載入中…</p>
  {:else if data.total === 0}<p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">✅ 目前沒有需要人工確認的派單資料。</p>
  {:else}
    <ul class="divide-y divide-line text-sm">
      {#each data.items as order (order.messageId)}
        <li class="flex flex-wrap items-center gap-3 py-3">
          <div class="min-w-0 flex-1">
            <p><span class="font-semibold">{PARSE_STATUS_LABELS[order.status]}</span>｜{order.customerNameRaw || '未辨識客戶'}｜{order.amount === null ? '未辨識金額' : formatMoney(order.amount)}</p>
            <p class="text-xs text-muted">{order.reason ?? ''}・#{channelName(order.channelId)}・{formatTime(order.updatedAt)}・<a href={order.jumpUrl} target="_blank" rel="noopener noreferrer" class="text-link hover:underline">前往訊息</a></p>
          </div>
          <button type="button" class="min-h-10 rounded-md border border-control px-3 hover:bg-subtle disabled:opacity-40" disabled={busy !== null} onclick={() => retry(order)}>
            {busy === order.messageId ? '解析中…' : '重新解析'}</button>
        </li>
      {/each}
    </ul>
    <Pager page={data.page} pages={Math.ceil(data.total / data.pageSize)} total={data.total} label="解析錯誤" onchange={load} />
  {/if}
</section>
