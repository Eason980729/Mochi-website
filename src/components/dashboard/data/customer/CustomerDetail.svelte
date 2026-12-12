<script lang="ts">
  /** One customer: what /customer query shows, plus adjust, rebind, alias and merge. */
  import ConfirmDialog from '../ConfirmDialog.svelte';
  import MemberPicker from '../MemberPicker.svelte';
  import Pager from '../Pager.svelte';
  import { formatTime, getJson, sendJson } from '../../../../lib/dashboard/client';
  import {
    ADJUSTMENT_LABELS, adjustedBalance, CUSTOMER_ALIAS_MAX, CUSTOMER_REASON_MAX, formatMoney, normalizeCustomerName, vipLevel,
    type AdjustmentOperation, type AdjustmentResult, type Customer, type CustomerActivity, type Member, type Page, type RebindResult,
  } from '../../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    customer: Customer;
    onchange: (customer: Customer) => void;
    onback: () => void;
  }
  let { guildId, customer, onchange, onback }: Props = $props();

  const api = `/api/guilds/${guildId}/data/customer/customers`;
  let current = $state<Customer>(customer);
  let activities = $state<Page<CustomerActivity> | null>(null);
  let activityError = $state<string | null>(null);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  let busy = $state(false);
  const otherAliases = $derived(current.aliases.filter((alias) => normalizeCustomerName(alias) !== normalizeCustomerName(current.name)));

  async function loadActivities(page = 1) {
    const response = await getJson<Page<CustomerActivity>>(`${api}/${current.id}/activities?page=${page}`);
    if (response.ok) { activities = response.data; activityError = null; } else activityError = response.message;
  }
  void loadActivities();
  function update(next: Customer, text: string) {
    current = next;
    onchange(next);
    message = { kind: 'success', text };
    void loadActivities(1);
  }

  // ---- adjust (/customer adjust) ----
  let adjust = $state({ operation: 'add' as AdjustmentOperation, amount: '', reason: '', errors: {} as Record<string, string> });
  let adjustPreview = $state<{ before: number; after: number; amount: number } | null>(null);
  let adjustError = $state<string | null>(null);
  /** Check with the latest total before asking: show 調整前 → 調整後 as the bot will compute it. */
  async function previewAdjust(event: SubmitEvent) {
    event.preventDefault();
    adjust.errors = {};
    // Whole numbers only, as the command's integer option; no commas or decimals.
    const amount = /^\d+$/.test(adjust.amount.trim()) ? Number(adjust.amount.trim()) : NaN;
    if (Number.isNaN(amount)) { adjust.errors = { amount: '請輸入不含逗號或小數點的整數。' }; return; }
    if (adjust.reason.trim().length > CUSTOMER_REASON_MAX) { adjust.errors = { reason: `備註不可超過 ${CUSTOMER_REASON_MAX} 個字` }; return; }
    const fresh = await getJson<Customer>(`${api}/${current.id}`);
    if (!fresh.ok) { message = { kind: 'error', text: fresh.message }; return; }
    current = fresh.data;
    const result = adjustedBalance(current.totalSpent, adjust.operation, amount);
    if ('error' in result) { adjust.errors = { amount: result.error }; return; }
    adjustError = null;
    adjustPreview = { before: current.totalSpent, after: result.after, amount };
  }
  async function submitAdjust() {
    if (!adjustPreview) return;
    busy = true; adjustError = null;
    const response = await sendJson<AdjustmentResult>('POST', `${api}/${current.id}/adjust`, { operation: adjust.operation, amount: adjustPreview.amount, reason: adjust.reason });
    busy = false;
    if (!response.ok) { adjustError = Object.values(response.errors)[0] ?? response.message; return; }
    const result = response.data;
    adjustPreview = null;
    adjust = { operation: adjust.operation, amount: '', reason: '', errors: {} };
    update(result.customer, `已${ADJUSTMENT_LABELS[result.operation]} ${formatMoney(result.operationAmount)}：調整前 ${formatMoney(result.balanceBefore)} → 調整後 ${formatMoney(result.balanceAfter)}（${vipLevel(result.balanceAfter)}）。`);
  }

  // ---- rebind (/customer rebind) ----
  let newMember = $state<Member | null>(null);
  let rebindOpen = $state(false);
  let rebindError = $state<string | null>(null);
  async function submitRebind() {
    if (!newMember) return;
    busy = true; rebindError = null;
    const response = await sendJson<RebindResult>('POST', `${api}/${current.id}/rebind`, { userId: newMember.id });
    busy = false;
    if (!response.ok) { rebindError = response.message; return; }
    rebindOpen = false;
    const name = newMember.name;
    newMember = null;
    update(response.data.customer, `已重新綁定：${response.data.previousName ?? (response.data.previousUserId ? '已離開的成員' : '尚未綁定')} → ${name}。原有訂單、別名、消費與 VIP 資料均已保留。`);
  }

  // ---- alias (/customer alias) ----
  let alias = $state('');
  let aliasError = $state<string | null>(null);
  async function submitAlias(event: SubmitEvent) {
    event.preventDefault();
    busy = true; aliasError = null;
    const value = alias.trim();
    const response = await sendJson<Customer>('POST', `${api}/${current.id}/aliases`, { alias });
    busy = false;
    if (!response.ok) { aliasError = response.errors.alias ?? response.message; return; }
    alias = '';
    update(response.data, `已新增別名「${value}」→ ${response.data.name}。`);
  }

  // ---- merge (/customer merge): this customer is the target that stays ----
  let mergeQuery = $state('');
  let mergeResults = $state<Customer[]>([]);
  let source = $state<Customer | null>(null);
  let mergeOpen = $state(false);
  let mergeError = $state<string | null>(null);
  let mergeTimer: ReturnType<typeof setTimeout> | undefined;
  function searchSource() {
    clearTimeout(mergeTimer);
    mergeTimer = setTimeout(async () => {
      if (!mergeQuery.trim()) { mergeResults = []; return; }
      const response = await getJson<Page<Customer>>(`${api}?q=${encodeURIComponent(mergeQuery.trim())}`);
      if (response.ok) mergeResults = response.data.items.filter((item) => item.id !== current.id).slice(0, 8);
    }, 200);
  }
  const conflict = $derived(Boolean(source && current.discordUserId && source.discordUserId && current.discordUserId !== source.discordUserId));
  const movedAliases = $derived(source ? source.aliases.filter((item) => !current.aliases.some((own) => normalizeCustomerName(own) === normalizeCustomerName(item))) : []);
  const keptMember = $derived(current.discordUserId ? (current.memberName ?? '目前綁定的成員') : source?.discordUserId ? (source.memberName ?? '來源客戶綁定的成員') : '尚未綁定');
  async function submitMerge() {
    if (!source) return;
    busy = true; mergeError = null;
    const merged = source;
    const response = await sendJson<Customer>('POST', `${api}/${current.id}/merge`, { sourceId: merged.id });
    busy = false;
    if (!response.ok) { mergeError = response.message; return; }
    mergeOpen = false;
    source = null; mergeQuery = ''; mergeResults = [];
    update(response.data, `已把「${merged.name}」合併到「${response.data.name}」；訂單與別名均已保留。`);
  }

  const card = 'rounded-lg border border-line bg-surface p-5';
  const input = 'min-h-10 w-full rounded-md border border-control bg-surface px-3';
</script>

<button type="button" class="mb-3 min-h-10 rounded-md px-2 text-sm text-link hover:bg-subtle" onclick={onback}>← 返回客戶清單</button>

<section class="{card} mb-4 sm:p-6" aria-labelledby="customer-name">
  <div class="flex flex-wrap items-start gap-x-6 gap-y-3">
    <div class="mr-auto min-w-0">
      <h2 id="customer-name" class="text-xl font-semibold break-words">{current.name}</h2>
      {#if otherAliases.length}<p class="mt-1 text-sm text-muted">別名：{otherAliases.join('、')}</p>{/if}
      <p class="mt-1 text-sm">Discord 成員：{#if current.discordUserId}{current.memberName ?? '已離開的成員'} <span class="font-mono text-xs text-label">{current.discordUserId}</span>{:else}<span class="text-muted">尚未綁定</span>{/if}</p>
    </div>
    <dl class="grid grid-cols-3 gap-6 text-sm">
      <div><dt class="text-label">累積消費</dt><dd class="text-lg font-semibold">{formatMoney(current.totalSpent)}</dd></div>
      <div><dt class="text-label">訂單數</dt><dd class="text-lg font-semibold">{current.orderCount.toLocaleString('en-US')}</dd></div>
      <div><dt class="text-label">VIP 等級</dt><dd class="text-lg font-semibold">{vipLevel(current.totalSpent)}</dd></div>
    </dl>
  </div>
</section>

<p class="mb-3 min-h-6 text-sm" role="status" aria-live="polite">
  {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
</p>

<div class="grid gap-4 lg:grid-cols-2">
  <section class={card} aria-labelledby="adjust-heading">
    <h3 id="adjust-heading" class="mb-1 font-semibold">調整累積消費</h3>
    <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/customer adjust</code>。送出前會顯示調整前後的金額。</p>
    <form class="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]" onsubmit={previewAdjust}>
      <label class="text-sm"><span class="mb-1 block text-label">方式</span>
        <select bind:value={adjust.operation} class={input}>
          {#each Object.entries(ADJUSTMENT_LABELS) as [value, label]}<option {value}>{label}</option>{/each}
        </select></label>
      <label class="text-sm"><span class="mb-1 block text-label">金額（整數）</span>
        <input type="text" inputmode="numeric" autocomplete="off" bind:value={adjust.amount} required aria-invalid={Boolean(adjust.errors.amount) || undefined} class={input} />
        {#if adjust.errors.amount}<span class="mt-1 block text-danger">{adjust.errors.amount}</span>{/if}</label>
      <label class="text-sm sm:col-span-2"><span class="mb-1 block text-label">原因或備註（選填，最多 {CUSTOMER_REASON_MAX} 字）</span>
        <textarea bind:value={adjust.reason} rows="2" maxlength={CUSTOMER_REASON_MAX} class="{input} py-2"></textarea>
        {#if adjust.errors.reason}<span class="mt-1 block text-danger">{adjust.errors.reason}</span>{/if}</label>
      <div class="sm:col-span-2"><button type="submit" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={busy}>檢查調整</button></div>
    </form>
  </section>

  <section class={card} aria-labelledby="rebind-heading">
    <h3 id="rebind-heading" class="mb-1 font-semibold">{current.discordUserId ? '重新綁定 Discord 成員' : '綁定 Discord 成員'}</h3>
    <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/customer rebind</code>。一個 Discord 帳號只能綁定一位客戶。</p>
    <MemberPicker {guildId} label="要綁定的成員" excludeId={current.discordUserId} selected={newMember} onselect={(member) => (newMember = member)} />
    <button type="button" class="mt-3 min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={!newMember || busy}
      onclick={() => { rebindError = null; rebindOpen = true; }}>重新綁定</button>

    <h3 class="mt-6 mb-1 font-semibold">新增別名</h3>
    <p class="mb-2 text-xs text-label">對應指令 <code class="font-mono">/customer alias</code>。派單裡出現這個名稱時會算到這位客戶。</p>
    <form class="flex gap-2" onsubmit={submitAlias}>
      <label class="min-w-0 flex-1"><span class="sr-only">別名</span>
        <input type="text" bind:value={alias} required maxlength={CUSTOMER_ALIAS_MAX} aria-invalid={Boolean(aliasError) || undefined} class="{input} text-sm" /></label>
      <button type="submit" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy}>新增</button>
    </form>
    {#if aliasError}<p class="mt-1 text-sm text-danger" role="alert">{aliasError}</p>{/if}
  </section>

  <section class="{card} lg:col-span-2" aria-labelledby="merge-heading">
    <h3 id="merge-heading" class="mb-1 font-semibold">合併重複客戶</h3>
    <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/customer merge</code>：保留「{current.name}」，把另一位客戶的訂單、調整紀錄和別名併進來，然後刪除那位客戶。</p>
    <div class="relative max-w-md">
      <label class="text-sm"><span class="mb-1 block text-label">要併入的客戶</span>
        <input type="search" bind:value={mergeQuery} oninput={searchSource} placeholder="搜尋客戶名稱或別名" class="{input} text-sm" /></label>
      {#if mergeResults.length && !source}
        <ul class="absolute z-20 mt-1 w-full rounded-md border border-line bg-surface py-1 text-sm shadow-lg">
          {#each mergeResults as item (item.id)}
            <li><button type="button" class="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-subtle" onclick={() => { source = item; mergeResults = []; }}>
              <span class="min-w-0 flex-1 truncate">{item.name}</span><span class="text-xs text-label">{item.orderCount} 筆・{formatMoney(item.totalSpent)}</span></button></li>
          {/each}
        </ul>
      {/if}
    </div>
    {#if source}
      <div class="mt-3 rounded-md border border-line p-3 text-sm">
        <p>將「<strong>{source.name}</strong>」併入「<strong>{current.name}</strong>」：{source.orderCount} 筆訂單、{source.adjustmentCount} 筆調整紀錄、{movedAliases.length} 個名稱，累積消費 {formatMoney(current.totalSpent)} → {formatMoney(current.totalSpent + source.totalSpent)}。</p>
        {#if conflict}<p class="mt-1 text-danger">兩個客戶綁定不同 Discord 帳號，無法合併。</p>{/if}
        <div class="mt-2 flex gap-2">
          <button type="button" class="min-h-10 rounded-md bg-danger px-4 text-sm font-semibold text-surface hover:opacity-90 disabled:opacity-40" disabled={busy || conflict}
            onclick={() => { mergeError = null; mergeOpen = true; }}>合併…</button>
          <button type="button" class="min-h-10 rounded-md px-3 text-sm text-muted hover:bg-subtle" onclick={() => (source = null)}>重新選擇</button>
        </div>
      </div>
    {/if}
  </section>
</div>

<section class="{card} mt-4" aria-labelledby="activity-heading">
  <h3 id="activity-heading" class="mb-3 font-semibold">訂單與調整紀錄</h3>
  {#if activityError}<p class="text-sm text-danger">{activityError}</p>
  {:else if !activities}<p class="text-sm text-muted">載入中…</p>
  {:else if activities.total === 0}<p class="text-sm text-muted">目前沒有有效訂單。</p>
  {:else}
    <ul class="divide-y divide-line text-sm">
      {#each activities.items as item (`${item.type}-${item.id}`)}
        <li class="py-2">
          {#if item.type === 'order'}
            <a href={item.jumpUrl} target="_blank" rel="noopener noreferrer" class="text-link underline-offset-2 hover:underline">{formatTime(item.occurredAt)}｜{formatMoney(item.amount ?? 0)}｜{item.item || '未填品項'}</a>
            {#if item.note}<span class="block text-xs text-muted">備註：{item.note}</span>{/if}
          {:else}
            <span class="font-semibold">{formatTime(item.occurredAt)}｜手動{ADJUSTMENT_LABELS[item.operation ?? 'add']} {formatMoney(item.operationAmount ?? 0)}</span>
            <span class="block text-xs text-muted">調整後累積：{formatMoney(item.balanceAfter ?? 0)}｜操作者：{item.actorName}{#if item.reason}｜備註：{item.reason}{/if}</span>
          {/if}
        </li>
      {/each}
    </ul>
    <Pager page={activities.page} pages={Math.ceil(activities.total / activities.pageSize)} total={activities.total} label="訂單與調整紀錄" onchange={(page) => loadActivities(page)} />
  {/if}
</section>

<ConfirmDialog open={Boolean(adjustPreview)} tone="default" title={`確認調整「${current.name}」的累積消費？`} confirmLabel="確認調整"
  lines={[]} {busy} error={adjustError} oncancel={() => (adjustPreview = null)} onconfirm={submitAdjust}>
  {#if adjustPreview}
    <dl class="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md bg-subtle px-4 py-3 text-sm">
      <dt class="text-label">操作</dt><dd>{ADJUSTMENT_LABELS[adjust.operation]} {formatMoney(adjustPreview.amount)}</dd>
      <dt class="text-label">金額</dt><dd class="font-semibold">{formatMoney(adjustPreview.before)} → {formatMoney(adjustPreview.after)}</dd>
      <dt class="text-label">VIP 等級</dt><dd>{vipLevel(adjustPreview.before)} → {vipLevel(adjustPreview.after)}</dd>
      <dt class="text-label">原因</dt><dd class="break-words">{adjust.reason.trim() || '（未填）'}</dd>
    </dl>
    <p class="mt-2 text-xs text-label">調整前金額是剛剛讀到的最新值；若送出前有新的訂單，bot 會以當下金額計算，結果會顯示在頁面上。</p>
  {/if}
</ConfirmDialog>

<ConfirmDialog open={rebindOpen} tone="default" title={`重新綁定「${current.name}」？`} confirmLabel="重新綁定" {busy} error={rebindError}
  lines={[`原綁定：${current.discordUserId ? (current.memberName ?? '已離開的成員') : '尚未綁定'} → 新綁定：${newMember?.name ?? ''}`, '原有訂單、別名、消費與 VIP 資料均會保留。']}
  oncancel={() => (rebindOpen = false)} onconfirm={submitRebind} />

<ConfirmDialog open={mergeOpen} title={`把「${source?.name ?? ''}」合併到「${current.name}」？`} confirmLabel="合併客戶" {busy} busyLabel="合併中…" error={mergeError}
  typeToConfirm={source?.name}
  lines={source ? [
    `會把「${source.name}」的 ${source.orderCount} 筆訂單、${source.adjustmentCount} 筆調整紀錄、${movedAliases.length} 個名稱（${movedAliases.join('、') || '無'}）移到「${current.name}」，然後刪除「${source.name}」。`,
    `合併後累積消費 ${formatMoney(current.totalSpent)} → ${formatMoney(current.totalSpent + source.totalSpent)}，訂單數 ${current.orderCount} → ${current.orderCount + source.orderCount}。Discord 綁定保留：${keptMember}。`,
    '合併無法復原。',
  ] : []}
  oncancel={() => (mergeOpen = false)} onconfirm={submitMerge} />
