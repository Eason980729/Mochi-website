<script lang="ts">
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import Pager from '../data/Pager.svelte';
  import { formatTime, getJson, matches, pageOf, sendJson } from '../../../lib/dashboard/client';
  import {
    LOTTERY_POOL_NAME_MAX, LOTTERY_PRIZE_NAME_MAX, LOTTERY_WEIGHT_MAX,
    type LotteryData, type LotteryPool, type LotteryRecord, type LotterySession, type Page,
  } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    initial: LotteryData;
    channels: { id: string; name: string }[];
    /** manage: pools, prizes and running sessions; data: every session and its draw records. */
    mode: 'manage' | 'data';
    manageUrl: string;
  }
  let { guildId, initial, channels, mode, manageUrl }: Props = $props();

  let data = $state<LotteryData>(initial);
  let busy = $state(false);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  let poolName = $state('');
  let poolErrors = $state<Record<string, string>>({});
  const blank = () => ({ name: '', weight: 1, errors: {} as Record<string, string> });
  let prizeForms = $state<Record<number, ReturnType<typeof blank>>>(Object.fromEntries(initial.pools.map((pool) => [pool.id, blank()])));
  let poolQuery = $state('');
  let poolPage = $state(1);
  let sessionQuery = $state('');
  let sessionStatus = $state(mode === 'manage' ? 'active' : '');
  let sessionPage = $state(1);
  /** Records of the session that is open, loaded a page at a time (/lottery records). */
  let records = $state<{ sessionId: number; page: Page<LotteryRecord> | null; error: string | null } | null>(null);
  let confirm = $state<{ title: string; lines: string[]; label: string; run: () => Promise<boolean> } | null>(null);
  let confirmError = $state<string | null>(null);

  const api = `/api/guilds/${guildId}/data/lottery`;
  const statusLabel = { active: '進行中', ended: '已抽完', stopped: '已停止' } as const;
  const channelName = (id: string) => channels.find((channel) => channel.id === id)?.name ?? '已刪除的頻道';
  const pools = $derived(pageOf(data.pools.filter((pool) => matches(poolQuery, pool.name, ...pool.prizes.map((prize) => prize.name))), poolPage, 8));
  const sessions = $derived(pageOf(data.sessions.filter((session) => (!sessionStatus || session.status === sessionStatus)
    && matches(sessionQuery, session.id, session.poolName, channelName(session.channelId))), sessionPage, 10));
  const chance = (pool: LotteryPool, weight: number) => {
    const total = pool.prizes.reduce((sum, prize) => sum + prize.weight, 0);
    return total ? `${((weight / total) * 100).toFixed(weight / total < 0.01 ? 2 : 1)}%` : '—';
  };

  async function run(method: 'POST' | 'DELETE', path: string, body: unknown, success: string) {
    busy = true; message = null;
    const result = await sendJson<LotteryData>(method, `${api}${path}`, body);
    busy = false;
    if (result.ok) {
      data = result.data;
      for (const pool of data.pools) prizeForms[pool.id] ??= blank();
      message = { kind: 'success', text: success };
      return { ok: true as const, errors: {} };
    }
    message = { kind: 'error', text: result.message };
    confirmError = result.message;
    return { ok: false as const, errors: result.errors };
  }

  async function createPool(event: SubmitEvent) {
    event.preventDefault();
    const name = poolName.trim();
    const result = await run('POST', '/pools', { name }, `已建立抽獎池「${name}」。`);
    poolErrors = result.errors;
    if (result.ok) poolName = '';
  }
  async function addPrize(pool: LotteryPool) {
    const form = prizeForms[pool.id];
    const result = await run('POST', `/pools/${pool.id}/prizes`, { name: form.name, weight: Number(form.weight) }, `已在「${pool.name}」新增獎項「${form.name.trim()}」。`);
    if (result.ok) prizeForms[pool.id] = blank(); else form.errors = result.errors;
  }
  function ask(title: string, lines: string[], label: string, path: string, method: 'POST' | 'DELETE', success: string) {
    confirmError = null;
    confirm = { title, lines, label, run: async () => (await run(method, path, {}, success)).ok };
  }
  async function openRecords(session: LotterySession, page = 1) {
    if (records?.sessionId === session.id && page === 1 && records.page) { records = null; return; }
    records = { sessionId: session.id, page: records?.sessionId === session.id ? records.page : null, error: null };
    const result = await getJson<Page<LotteryRecord>>(`${api}/sessions/${session.id}/records?page=${page}`);
    records = result.ok ? { sessionId: session.id, page: result.data, error: null } : { sessionId: session.id, page: null, error: result.message };
  }
</script>

<p class="mb-4 min-h-6 text-sm" role="status" aria-live="polite">
  {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
</p>

<div class="space-y-6">
  {#if mode === 'manage'}<section aria-labelledby="pools-heading" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <div class="mb-4 flex flex-wrap items-center gap-3">
      <h2 id="pools-heading" class="mr-auto text-lg font-semibold">抽獎池</h2>
      <label class="w-full sm:w-56">
        <span class="sr-only">搜尋抽獎池</span>
        <input type="search" bind:value={poolQuery} oninput={() => (poolPage = 1)} placeholder="搜尋抽獎池或獎項"
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
      </label>
    </div>
    <form class="mb-5 flex flex-wrap items-start gap-3" onsubmit={createPool}>
      <label class="min-w-0 flex-1 text-sm">
        <span class="mb-1 block text-label">新抽獎池名稱（<code class="font-mono">/lottery pool create</code>）</span>
        <input type="text" bind:value={poolName} required maxlength={LOTTERY_POOL_NAME_MAX} aria-invalid={Boolean(poolErrors.name) || undefined}
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3" />
        {#if poolErrors.name}<span class="mt-1 block text-danger">{poolErrors.name}</span>{/if}
      </label>
      <button type="submit" class="mt-6 min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={busy}>建立</button>
    </form>

    <div class="space-y-4">
      {#each pools.items as pool (pool.id)}
        {@const form = prizeForms[pool.id]}
        <article class="rounded-md border border-line p-4" aria-labelledby={`pool-${pool.id}`}>
          <div class="mb-3 flex flex-wrap items-start gap-x-4 gap-y-2">
            <div class="mr-auto">
              <h3 id={`pool-${pool.id}`} class="font-semibold">{pool.name}</h3>
              <p class="text-xs text-label">建立於 {formatTime(pool.createdAt)}{#if pool.activeSessions}・<span class="text-accent">{pool.activeSessions} 個場次進行中</span>{/if}</p>
            </div>
            <button type="button" class="min-h-10 rounded-md px-3 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={busy || pool.activeSessions > 0}
              title={pool.activeSessions ? '這個抽獎池仍有進行中的公開場次，無法刪除' : '/lottery pool delete'}
              onclick={() => ask(`刪除抽獎池「${pool.name}」？`, ['抽獎池和它的所有獎項會被刪除，無法復原。', '已結束場次的紀錄會保留。'], '刪除抽獎池', `/pools/${pool.id}`, 'DELETE', `已刪除抽獎池「${pool.name}」。`)}>刪除抽獎池</button>
          </div>
          {#if pool.prizes.length}
            <ul class="mb-3 divide-y divide-line rounded-md border border-line text-sm">
              {#each pool.prizes as prize (prize.id)}
                <li class="flex items-center gap-3 px-3 py-2">
                  <span class="min-w-0 flex-1 break-words">{prize.name}</span>
                  <span class="text-xs text-label">權重 {prize.weight}・約 {chance(pool, prize.weight)}</span>
                  <button type="button" class="min-h-9 rounded-md px-2 text-danger hover:bg-subtle disabled:opacity-40" disabled={busy}
                    aria-label={`移除獎項「${prize.name}」`}
                    onclick={() => ask(`移除獎項「${prize.name}」？`, ['之後開始的場次不會再抽到這個獎項；進行中的場次不受影響。'], '移除獎項', `/pools/${pool.id}/prizes/${prize.id}`, 'DELETE', `已移除獎項「${prize.name}」。`)}>移除</button>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="mb-3 rounded-md border border-dashed border-line px-3 py-3 text-sm text-muted">還沒有獎項。</p>
          {/if}
          <form class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_auto] sm:items-start" onsubmit={(event) => { event.preventDefault(); void addPrize(pool); }}>
            <label class="text-sm">
              <span class="mb-1 block text-label">獎項名稱</span>
              <input type="text" bind:value={form.name} required maxlength={LOTTERY_PRIZE_NAME_MAX} aria-invalid={Boolean(form.errors.name) || undefined}
                class="min-h-10 w-full rounded-md border border-control bg-surface px-3" />
              {#if form.errors.name}<span class="mt-1 block text-danger">{form.errors.name}</span>{/if}
            </label>
            <label class="text-sm">
              <span class="mb-1 block text-label">權重</span>
              <input type="number" bind:value={form.weight} required min="1" max={LOTTERY_WEIGHT_MAX} step="1" aria-invalid={Boolean(form.errors.weight) || undefined}
                class="min-h-10 w-full rounded-md border border-control bg-surface px-3" />
              {#if form.errors.weight}<span class="mt-1 block text-danger">{form.errors.weight}</span>{/if}
            </label>
            <button type="submit" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40 sm:mt-6" disabled={busy}>新增獎項</button>
          </form>
        </article>
      {:else}
        <p class="py-4 text-center text-muted">{data.pools.length ? `找不到符合「${poolQuery}」的抽獎池。` : '還沒有抽獎池。'}</p>
      {/each}
    </div>
    <Pager page={pools.page} pages={pools.pages} total={pools.total} label="抽獎池" onchange={(next) => (poolPage = next)} />
    <p class="mt-3 text-xs text-label">獎項對應 <code class="font-mono">/lottery pool manage</code>（只能新增或移除，沒有修改權重）。發布抽獎請在頻道裡用 <code class="font-mono">/lottery start</code>。</p>
  </section>{/if}

  <section aria-labelledby="sessions-heading" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <div class="mb-4 flex flex-wrap items-center gap-3">
      <h2 id="sessions-heading" class="mr-auto text-lg font-semibold">{mode === 'manage' ? '進行中的場次' : '抽獎場次'}</h2>
      {#if mode === 'data'}<label>
        <span class="sr-only">狀態</span>
        <select bind:value={sessionStatus} onchange={() => (sessionPage = 1)} class="min-h-10 rounded-md border border-control bg-surface px-3 text-sm">
          <option value="">全部狀態</option>
          {#each Object.entries(statusLabel) as [value, label]}<option {value}>{label}</option>{/each}
        </select>
      </label>{/if}
      <label class="w-full sm:w-48">
        <span class="sr-only">搜尋場次</span>
        <input type="search" bind:value={sessionQuery} oninput={() => (sessionPage = 1)} placeholder="搜尋編號、抽獎池、頻道"
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
      </label>
    </div>
    <ul class="divide-y divide-line">
      {#each sessions.items as session (session.id)}
        <li class="py-3">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div class="mr-auto min-w-0">
              <p class="flex flex-wrap items-center gap-2">
                <span class="font-semibold">#{session.id} {session.poolName}</span>
                <span class={['rounded-full px-2 text-xs', session.status === 'active' ? 'bg-tint text-accent' : 'bg-subtle text-muted']}>{statusLabel[session.status]}</span>
              </p>
              <p class="text-sm text-muted">#{channelName(session.channelId)}・已抽 {session.drawsTotal - session.drawsRemaining} / {session.drawsTotal}</p>
              <p class="text-xs text-label">開始 {formatTime(session.createdAt)}{#if session.endedAt}・結束 {formatTime(session.endedAt)}{/if}</p>
            </div>
            <div class="flex gap-1">
              {#if mode === 'data'}<button type="button" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle" aria-expanded={records?.sessionId === session.id}
                onclick={() => openRecords(session)}>{records?.sessionId === session.id ? '收起紀錄' : '抽獎紀錄'}</button>{/if}
              {#if session.status === 'active' && mode === 'data'}
                <a class="inline-flex min-h-10 items-center px-2 text-sm text-link hover:underline" href={manageUrl}>前往管理</a>
              {:else if session.status === 'active'}
                <button type="button" class="min-h-10 rounded-md px-3 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={busy}
                  onclick={() => ask(`停止場次 #${session.id}？`, [`「${session.poolName}」還剩 ${session.drawsRemaining} 抽，停止後成員就不能再抽，無法重新開始。`, '對應指令 /lottery stop，Mochi 會更新場次訊息。'], '停止場次', `/sessions/${session.id}/stop`, 'POST', `已停止場次 #${session.id}。`)}>停止</button>
              {/if}
            </div>
          </div>
          {#if records?.sessionId === session.id}
            <div class="mt-3 rounded-md border border-line p-3">
              {#if records.error}<p class="text-sm text-danger">{records.error}</p>
              {:else if !records.page}<p class="text-sm text-muted">載入中…</p>
              {:else if records.page.total === 0}<p class="text-sm text-muted">這個場次還沒有人抽獎。</p>
              {:else}
                <table class="w-full text-sm">
                  <caption class="sr-only">場次 #{session.id} 的抽獎紀錄</caption>
                  <thead class="text-left text-label"><tr><th scope="col" class="py-1 font-normal">成員</th><th scope="col" class="py-1 font-normal">獎項</th><th scope="col" class="py-1 font-normal">時間</th></tr></thead>
                  <tbody>
                    {#each records.page.items as record (record.id)}
                      <tr class="border-t border-line"><td class="py-1.5">{record.userName}</td><td class="py-1.5">{record.prizeName}</td><td class="py-1.5 text-muted">{formatTime(record.createdAt)}</td></tr>
                    {/each}
                  </tbody>
                </table>
                <Pager page={records.page.page} pages={Math.ceil(records.page.total / records.page.pageSize)} total={records.page.total} label="抽獎紀錄"
                  onchange={(next) => openRecords(session, next)} />
              {/if}
            </div>
          {/if}
        </li>
      {:else}
        <li class="py-6 text-center text-muted">{mode === 'manage' ? (sessionQuery ? '沒有符合條件的場次。' : '目前沒有進行中的場次。') : data.sessions.length ? '沒有符合條件的場次。' : '還沒有抽獎場次。'}</li>
      {/each}
    </ul>
    <Pager page={sessions.page} pages={sessions.pages} total={sessions.total} label="場次" onchange={(next) => (sessionPage = next)} />
  </section>
</div>

<ConfirmDialog open={Boolean(confirm)} title={confirm?.title ?? ''} lines={confirm?.lines ?? []} confirmLabel={confirm?.label ?? ''}
  {busy} error={confirmError} oncancel={() => (confirm = null)}
  onconfirm={async () => { if (confirm && (await confirm.run())) confirm = null; }} />
