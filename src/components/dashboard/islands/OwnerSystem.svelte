<script lang="ts">
  /** 系統: /system monitor pages, /system-panel status and removal, /manufacture auth status. */
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import { formatTime, getJson, sendJson } from '../../../lib/dashboard/client';
  import {
    AUTH_STATUS_LABELS, authConfigText, duration, ioLine, numeric, percentBar, sampled, size,
    type AuthSnapshot, type PanelState, type SystemSnapshot, type Usage,
  } from '../../../lib/dashboard/owner';

  interface Props {
    initialSnapshot: SystemSnapshot | null;
    initialError: string | null;
    initialPanel: PanelState | null;
    initialAuth: AuthSnapshot | null;
    authError: string | null;
  }
  let { initialSnapshot, initialError, initialPanel, initialAuth, authError }: Props = $props();

  // ---- monitor ----
  const pages = { host: '主機', process: '程序', docker: 'Docker' } as const;
  let page = $state<keyof typeof pages>('host');
  let snapshot = $state<SystemSnapshot | null>(initialSnapshot);
  let monitorError = $state<string | null>(initialError);
  let refreshing = $state(false);
  let now = $state(Date.now());
  async function refresh() {
    refreshing = true;
    const response = await getJson<SystemSnapshot>('/api/owner/system');
    refreshing = false;
    now = Date.now();
    if (response.ok) { snapshot = response.data; monitorError = null; } else monitorError = response.message;
  }
  const machineRatio = (percent: number | null, count: number | null) => (percent !== null && count ? percent / count : null);

  // ---- fixed panel ----
  let panel = $state<PanelState | null>(initialPanel);
  let panelMessage = $state<string | null>(null);
  let removeOpen = $state(false);
  let removing = $state(false);
  let removeError = $state<string | null>(null);
  async function removePanel() {
    removing = true; removeError = null;
    const response = await sendJson<PanelState>('DELETE', '/api/owner/system/panel');
    removing = false;
    if (!response.ok) { removeError = response.message; return; }
    removeOpen = false;
    panelMessage = response.data.message;
    const status = await getJson<PanelState>('/api/owner/system/panel');
    panel = status.ok ? status.data : response.data;
  }

  // ---- manufacture auth ----
  let auth = $state<AuthSnapshot | null>(initialAuth);
  let authMessage = $state<string | null>(authError);
  let verifying = $state(false);
  async function verify() {
    verifying = true; authMessage = null;
    const response = await sendJson<AuthSnapshot>('POST', '/api/owner/manufacture/auth/verify');
    verifying = false;
    if (response.ok) auth = response.data; else authMessage = response.message;
  }
  const authTime = (value: string | null) => (value ? formatTime(value) : '尚無紀錄');

  const card = 'rounded-lg border border-line bg-surface p-5 sm:p-6';
</script>

{#snippet bar(percent: number | null)}
  {@const value = percentBar(percent)}
  {#if value}
    <span class="flex items-center gap-2">
      <span class="h-2 w-40 max-w-full overflow-hidden rounded-full bg-subtle" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value.value} aria-label="使用率">
        <span class={['block h-full rounded-full', value.level === 'ok' ? 'bg-accent' : value.level === 'warn' ? 'bg-[#F0B232]' : 'bg-danger']} style={`width:${value.value}%`}></span>
      </span>
      <span class="font-semibold tabular-nums">{value.text}</span>
    </span>
  {:else}N/A{/if}
{/snippet}
{#snippet usage(value: Usage)}
  <span class="block tabular-nums">{size(value.used)} / {size(value.total)}</span>{@render bar(value.percent)}
{/snippet}
{#snippet stamp(at: string | null, staleAfter: number)}
  {@const info = sampled(at, staleAfter, now)}
  <p class={['text-xs', info.stale ? 'text-danger' : 'text-label']}>{info.text}</p>
{/snippet}
{#snippet lines(text: string)}{#each text.split('\n') as line}<span class="block">{line}</span>{/each}{/snippet}

<section class="{card} mb-4" aria-labelledby="monitor-heading">
  <div class="mb-3 flex flex-wrap items-center gap-3">
    <h2 id="monitor-heading" class="mr-auto text-lg font-semibold">系統監控</h2>
    <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={refreshing} onclick={refresh}>{refreshing ? '讀取中…' : '重新整理'}</button>
  </div>
  <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/system</code>，只能查看。數字照 bot 的格式；使用率 70% 以下綠色、90% 以下黃色、以上紅色。</p>
  <div role="tablist" aria-label="監控頁面" class="mb-4 flex gap-1 border-b border-line">
    {#each Object.entries(pages) as [id, label]}
      <button type="button" role="tab" aria-selected={page === id} class={['-mb-px min-h-11 border-b-2 px-4 text-sm', page === id ? 'border-accent font-semibold' : 'border-transparent text-muted hover:text-ink']}
        onclick={() => (page = id as keyof typeof pages)}>{label}</button>
    {/each}
  </div>
  {#if monitorError}<p class="text-sm text-danger" role="alert">{monitorError}</p>{/if}
  {#if snapshot}
    {@const host = snapshot.host}
    {@const process = snapshot.process}
    <div role="tabpanel" class="text-sm">
      {#if page === 'host'}
        {@render stamp(host.sampledAt, 6)}
        {#if host.error}<p class="text-danger">⚠ {host.error}</p>{/if}
        <dl class="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-2">
          <div><dt class="font-semibold">CPU · {numeric(host.cpuCount, '', 0)} 邏輯核心</dt><dd>{@render bar(host.cpuPercent)}
            <span class="block">CPU 溫度：{numeric(host.temperature, '°C')}（coretemp）</span>
            <span class="block">Load Average（1 / 5 / 15 分）：{host.load ? host.load.map((value) => numeric(value, '', 2)).join(' / ') : 'N/A'}</span>
            <span class="block">系統運行：{duration(host.uptime)}</span></dd></div>
          <div><dt class="font-semibold">RAM</dt><dd>{@render usage(host.ram)}</dd><dt class="mt-2 font-semibold">Swap</dt><dd>{@render usage(host.swap)}</dd></div>
          {#each host.disks as disk (disk.path)}<div><dt class="font-semibold">磁碟 {disk.path}</dt><dd>{@render usage(disk.usage)}</dd></div>{/each}
          <div><dt class="font-semibold">網路 · {host.network.name}</dt><dd>{ioLine(host.network.io, true)}</dd>
            {#each host.diskIo as disk (disk.name)}<dt class="mt-2 font-semibold">磁碟 I/O · {disk.name}</dt><dd>{ioLine(disk.io)}</dd>{/each}</div>
        </dl>
      {:else if page === 'process'}
        {@render stamp(process.sampledAt, 6)}
        {#if process.error}<p class="text-danger">⚠ {process.error}</p>{/if}
        <dl class="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-2">
          <div><dt class="font-semibold">Python · PID {numeric(process.pid, '', 0)}</dt><dd>
            <span class="block">運行：{duration(process.uptime)}</span>
            <span class="block">CPU：{numeric(process.cpuPercent, '%')}（單核 100%）</span>
            <span class="block">整機比例：</span>{@render bar(machineRatio(process.cpuPercent, host.cpuCount))}
            <span class="block">RSS：{size(process.rss)}</span>
            <span class="block">佔主機 RAM：</span>{@render bar(process.rss !== null && host.ram.total ? (100 * process.rss) / host.ram.total : null)}
            <span class="block">執行緒：{numeric(process.threads, '', 0)} · FD：{numeric(process.fds, '', 0)}</span></dd></div>
          <div><dt class="font-semibold">程序磁碟 I/O</dt><dd>{@render lines(ioLine(process.io, false, true))}</dd>
            <dt class="mt-2 font-semibold">Event Loop 延遲（每秒取樣，最近 60 秒，{snapshot.loopLag.samples} 筆）</dt>
            <dd>目前 {numeric(snapshot.loopLag.latestMs, ' ms')} · p95 {numeric(snapshot.loopLag.p95Ms, ' ms')} · 最大 {numeric(snapshot.loopLag.maxMs, ' ms')}{@render stamp(snapshot.loopLag.sampledAt, 3)}</dd>
            <dt class="mt-2 font-semibold">FFmpeg 子程序</dt>
            <dd>數量：{numeric(process.ffmpeg.count, '', 0)} · RSS 合計：{size(process.ffmpeg.rss)}<span class="block">CPU 合計：{numeric(process.ffmpeg.cpuPercent, '%')}（單核 100%，與 Python 分開）</span></dd></div>
        </dl>
      {:else}
        <div class="grid gap-4 md:grid-cols-2">
          {#each snapshot.containers as container (container.name)}
            <div class="rounded-md border border-line p-4">
              <h3 class="font-mono text-sm font-semibold break-all">{container.name}</h3>
              {@render stamp(container.sampledAt, 15)}
              {#if container.error}<p class="text-danger">⚠ {container.error}</p>{/if}
              <p>狀態：{container.status ?? 'N/A'} · Healthcheck：{container.health ?? 'N/A'}</p>
              <p>重啟：{numeric(container.restarts, '', 0)} · 運行：{duration(container.uptime)}</p>
              <p class="mt-1 font-semibold">CPU：{numeric(container.cpuPercent, '%')}（單核 100%）</p>
              <p>整機比例：</p>{@render bar(machineRatio(container.cpuPercent, host.cpuCount))}
              <p class="mt-1 font-semibold">RAM（Docker CLI 口徑）</p>{@render usage(container.memory)}
              <p class="mt-1"><span class="font-semibold">網路</span>：{ioLine(container.network, true)}</p>
              <p class="mt-1 font-semibold">Block I/O</p>{@render lines(ioLine(container.blockIo, false, true))}
            </div>
          {/each}
        </div>
        <p class="mt-3 text-xs text-label">RAM 分母為 Engine 回傳的 limit；未設獨立上限時通常為主機 RAM。</p>
      {/if}
    </div>
  {/if}
</section>

<div class="grid gap-4 lg:grid-cols-2">
  <section class={card} aria-labelledby="panel-heading">
    <h2 id="panel-heading" class="mb-1 text-lg font-semibold">固定監控面板</h2>
    <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/system-panel</code>。建立面板只能在 Bot 後台用指令。</p>
    {#if panel}
      <p class="rounded-md bg-subtle px-3 py-2 text-sm break-all">{@render lines(panel.message)}</p>
      {#if panelMessage}<p class="mt-2 text-sm text-accent" role="status">{panelMessage}</p>{/if}
      <button type="button" class="mt-3 min-h-10 rounded-md border border-danger/50 px-4 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={!panel.exists}
        onclick={() => { removeError = null; removeOpen = true; }}>移除固定面板…</button>
    {:else}
      <p class="text-sm text-danger">固定監控面板不可用，請檢查監控初始化與設定檔日誌。</p>
    {/if}
  </section>

  <section id="manufacture" class={card} aria-labelledby="auth-heading">
    <h2 id="auth-heading" class="mb-1 text-lg font-semibold">特勤處製造 API 認證狀態</h2>
    <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/manufacture auth status</code>。這是 Mochi 全域的憑證，不屬於單一伺服器；這裡不會顯示憑證內容。</p>
    {#if auth}
      <p class="mb-2 text-sm text-muted">{auth.checkedNow ? '已完成主動驗證。' : '僅讀取目前狀態，未發送驗證請求。'}</p>
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt class="text-label">目前狀態</dt><dd class="font-semibold">{AUTH_STATUS_LABELS[auth.status]}</dd>
        <dt class="text-label">最近驗證結果</dt><dd>{auth.lastResult ? AUTH_STATUS_LABELS[auth.lastResult] : '尚無紀錄'}</dd>
        <dt class="text-label">最後驗證時間</dt><dd>{authTime(auth.lastCheckedAt)}</dd>
        <dt class="text-label">最後成功時間</dt><dd>{authTime(auth.lastSuccessAt)}</dd>
        <dt class="text-label">目前 API 來源</dt><dd>{auth.source === 'AUTHENTICATED' ? '登入 API' : '尚無成功來源'}</dd>
        <dt class="text-label">設定檔狀態</dt><dd>{authConfigText(auth.configuration)}</dd>
      </dl>
    {/if}
    {#if authMessage}<p class="mt-2 text-sm text-danger" role="alert">{authMessage}</p>{/if}
    <button type="button" class="mt-3 min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={verifying} onclick={verify}>
      {verifying ? '驗證中…' : '立即驗證'}</button>
    <p class="mt-1 text-xs text-label">向登入推薦 API 發一次驗證請求，只更新驗證結果，不會改變憑證。</p>
  </section>
</div>

<ConfirmDialog open={removeOpen} title="移除固定監控面板？" confirmLabel="移除面板" busy={removing} busyLabel="移除中…" error={removeError}
  lines={['會停用固定監控面板，並刪除 Bot 後台頻道裡的面板訊息。之後要再用，請在 Bot 後台執行 /system-panel 建立。']}
  oncancel={() => (removeOpen = false)} onconfirm={removePanel} />
