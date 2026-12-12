<script lang="ts">
  /** /customer import-history (preview first, with progress) and /customer clear-data. */
  import { onDestroy } from 'svelte';
  import ConfirmDialog from '../ConfirmDialog.svelte';
  import { formatTime, getJson, sendJson } from '../../../../lib/dashboard/client';
  import { formatMoney, IMPORT_SUMMARY_FIELDS, type ClearPreview, type ClearResult, type ImportJob } from '../../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    channels: { id: string; name: string }[];
    orderChannelId: string | null;
    initialJob: ImportJob | null;
  }
  let { guildId, channels, orderChannelId, initialJob }: Props = $props();

  const api = `/api/guilds/${guildId}/data/customer`;
  const channelName = (id: string) => channels.find((channel) => channel.id === id)?.name ?? '已刪除的頻道';
  const POLL_MS = 1500;

  // ---- import ----
  let importChannel = $state(orderChannelId ?? channels[0]?.id ?? '');
  let job = $state<ImportJob | null>(initialJob);
  let importError = $state<string | null>(null);
  let starting = $state(false);
  let confirmImport = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const running = $derived(job?.status === 'running');
  /** A finished preview of the selected channel unlocks the real import. */
  const previewed = $derived(job?.status === 'done' && job.dryRun && job.channelId === importChannel);

  async function poll() {
    clearTimeout(timer);
    if (!job || job.status !== 'running') return;
    const response = await getJson<ImportJob>(`${api}/import/${job.id}`);
    if (response.ok) job = response.data; else importError = response.message;
    if (job?.status === 'running') timer = setTimeout(poll, POLL_MS);
  }
  if (initialJob?.status === 'running') timer = setTimeout(poll, POLL_MS);
  onDestroy(() => clearTimeout(timer));

  async function start(dryRun: boolean) {
    starting = true; importError = null;
    const response = await sendJson<ImportJob>('POST', `${api}/import`, { channelId: importChannel, dryRun });
    starting = false;
    confirmImport = false;
    if (!response.ok) { importError = Object.values(response.errors)[0] ?? response.message; return; }
    job = response.data;
    timer = setTimeout(poll, POLL_MS);
  }

  // ---- clear ----
  let clearChannel = $state(orderChannelId ?? channels[0]?.id ?? '');
  let preview = $state<ClearPreview | null>(null);
  let clearOpen = $state(false);
  let clearBusy = $state(false);
  let clearError = $state<string | null>(null);
  let clearMessage = $state<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  async function previewClear() {
    clearMessage = null; clearError = null;
    const response = await getJson<ClearPreview>(`${api}/clear-preview?channelId=${clearChannel}`);
    if (!response.ok) { clearMessage = { kind: 'error', text: response.message }; return; }
    if (response.data.orders === 0) { clearMessage = { kind: 'info', text: `📭 #${channelName(clearChannel)} 沒有可清除的資料。` }; return; }
    preview = response.data;
    clearOpen = true;
  }
  async function runClear() {
    if (!preview) return;
    clearBusy = true; clearError = null;
    const response = await sendJson<ClearResult>('POST', `${api}/clear`, { channelId: preview.channelId });
    clearBusy = false;
    if (!response.ok) { clearError = response.message; return; }
    clearOpen = false;
    const result = response.data;
    clearMessage = { kind: 'success', text: `已清除 #${channelName(result.channelId)}：刪除訂單 ${result.orders.toLocaleString('en-US')} 筆、移除統計金額 ${formatMoney(result.activeAmount)}、清理客戶資料 ${result.customersRemoved.toLocaleString('en-US')} 位。` };
    preview = null;
  }

  const card = 'rounded-lg border border-line bg-surface p-5 sm:p-6';
  const select = 'min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm sm:w-72';
</script>

<section class="{card} mb-4" aria-labelledby="import-heading">
  <h2 id="import-heading" class="mb-1 text-lg font-semibold">匯入歷史派單訊息</h2>
  <p class="mb-4 text-sm text-muted">對應指令 <code class="font-mono">/customer import-history</code>。Mochi 會從頻道最早的訊息讀到最新，解析派單明細；已匯入的訊息會略過或更新，不會重複計算。請先「只預覽」確認結果，再正式匯入。頻道很大時可能要花幾分鐘，可以離開頁面，回來時會顯示目前進度。</p>
  <div class="flex flex-wrap items-end gap-3">
    <label class="text-sm"><span class="mb-1 block text-label">頻道</span>
      <select bind:value={importChannel} class={select} disabled={running}>
        {#each channels as channel (channel.id)}<option value={channel.id}>#{channel.name}{channel.id === orderChannelId ? '（派單頻道）' : ''}</option>{/each}
      </select></label>
    <button type="button" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={running || starting || !importChannel} onclick={() => start(true)}>只預覽</button>
    <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={running || starting || !previewed}
      title={previewed ? undefined : '請先預覽這個頻道'} onclick={() => (confirmImport = true)}>正式匯入…</button>
  </div>
  {#if !previewed && !running}<p class="mt-2 text-xs text-label">正式匯入會在這個頻道預覽完成後開放。</p>{/if}
  {#if importError}<p class="mt-3 text-sm text-danger" role="alert">{importError}</p>{/if}

  {#if job}
    <div class="mt-5 rounded-md border border-line p-4" role="status" aria-live="polite">
      <p class="mb-2 text-sm font-semibold">
        #{channelName(job.channelId)}・{job.dryRun ? '預覽模式（未寫入）' : '正式匯入'}・
        {job.status === 'running' ? '進行中' : job.status === 'done' ? '已完成' : '失敗'}
        <span class="font-normal text-label">（{formatTime(job.startedAt)} 開始{job.finishedAt ? `，${formatTime(job.finishedAt)} 結束` : ''}）</span>
      </p>
      {#if job.status === 'running'}
        <div class="h-2 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-label="匯入進度" aria-valuetext={`已掃描 ${job.messagesScanned} 則訊息`}>
          <div class="h-full w-1/3 animate-[progress_1.4s_ease-in-out_infinite] rounded-full bg-accent motion-reduce:animate-none motion-reduce:w-full motion-reduce:opacity-50"></div>
        </div>
        <p class="mt-2 text-sm">已掃描 {job.messagesScanned.toLocaleString('en-US')} 則訊息，找到 {job.candidateMessages.toLocaleString('en-US')} 則候選派單。頻道總數要讀完才知道。</p>
      {:else if job.status === 'failed'}
        <p class="text-sm text-danger">{job.error}</p>
      {:else if job.summary}
        <dl class="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-5">
          {#each IMPORT_SUMMARY_FIELDS as [label, key, money]}
            {@const value = job.summary[key] as number}
            <div><dt class="text-label">{label}</dt><dd class="font-semibold">{money ? formatMoney(value) : value.toLocaleString('en-US')}</dd></div>
          {/each}
        </dl>
        {#if job.dryRun}<p class="mt-3 text-sm text-muted">預覽模式不會寫入任何資料；確認數字沒問題後再按「正式匯入」。</p>{/if}
      {/if}
    </div>
  {/if}
</section>

<section class="{card} border-danger/40" aria-labelledby="clear-heading">
  <h2 id="clear-heading" class="mb-1 text-lg font-semibold text-danger">清除頻道資料</h2>
  <p class="mb-4 text-sm text-muted">對應指令 <code class="font-mono">/customer clear-data</code>。這會永久刪除指定頻道的所有訂單，不區分歷史匯入、即時新增或編輯。刪除後沒有其他訂單的客戶、Discord 綁定、別名及配對候選也會一併移除。派單頻道設定與 Discord 原訊息會保留，可於完成後重新匯入。</p>
  <div class="flex flex-wrap items-end gap-3">
    <label class="text-sm"><span class="mb-1 block text-label">頻道</span>
      <select bind:value={clearChannel} class={select}>
        {#each channels as channel (channel.id)}<option value={channel.id}>#{channel.name}{channel.id === orderChannelId ? '（派單頻道）' : ''}</option>{/each}
      </select></label>
    <button type="button" class="min-h-10 rounded-md bg-danger px-4 text-sm font-semibold text-surface hover:opacity-90 disabled:opacity-40" disabled={!clearChannel} onclick={previewClear}>清除資料…</button>
  </div>
  <p class="mt-3 min-h-6 text-sm" role="status" aria-live="polite">
    {#if clearMessage}<span class={clearMessage.kind === 'error' ? 'text-danger' : clearMessage.kind === 'success' ? 'text-accent' : 'text-muted'}>{clearMessage.text}</span>{/if}
  </p>
</section>

<ConfirmDialog open={confirmImport} tone="default" title={`正式匯入 #${channelName(importChannel)}？`} confirmLabel="開始匯入" busy={starting} busyLabel="開始中…"
  lines={[
    '會把解析成功的派單寫入客戶統計；已匯入的訊息會略過或更新。完成後會重新比對未綁定的客戶。',
    job?.summary && job.dryRun ? `剛才的預覽：候選派單 ${job.summary.candidateMessages.toLocaleString('en-US')} 則、成功解析 ${job.summary.parsed.toLocaleString('en-US')} 則、金額 ${formatMoney(job.summary.totalAmountImported)}。` : '',
  ].filter(Boolean)}
  oncancel={() => (confirmImport = false)} onconfirm={() => start(false)} />

<ConfirmDialog open={clearOpen} title={`清除 #${preview ? channelName(preview.channelId) : ''} 的客戶資料？`} confirmLabel="確認清除全部資料" busy={clearBusy} busyLabel="清除中…" error={clearError}
  typeToConfirm={preview ? channelName(preview.channelId) : undefined}
  lines={preview ? [
    `將刪除訂單 ${preview.orders.toLocaleString('en-US')} 筆、目前統計金額 ${formatMoney(preview.activeAmount)}、受影響客戶 ${preview.affectedCustomers.toLocaleString('en-US')} 位。`,
    '刪除後沒有其他訂單的客戶，連同 Discord 綁定、別名、手動調整紀錄與配對候選都會一併移除。',
    '這個動作無法復原。',
  ] : []}
  oncancel={() => (clearOpen = false)} onconfirm={runClear} />

<style>
  @keyframes -global-progress {
    from { transform: translateX(-100%); }
    to { transform: translateX(300%); }
  }
</style>
