<script lang="ts">
  /** /customer links: review Discord account candidates for unbound customers. */
  import ConfirmDialog from '../ConfirmDialog.svelte';
  import MemberPicker from '../MemberPicker.svelte';
  import { sendJson } from '../../../../lib/dashboard/client';
  import { formatMoney, MATCH_STATUS_LABELS, type ConfirmAllResult, type Customer, type LinkItem, type Member } from '../../../../lib/dashboard/data';

  interface Props {
    guildId: string;
  }
  let { guildId }: Props = $props();

  const api = `/api/guilds/${guildId}/data/customer/links`;
  let items = $state<LinkItem[] | null>(null);
  let loading = $state(false);
  let busy = $state<number | 'all' | null>(null);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  let picked = $state<Record<number, Member | null>>({});
  let confirmAll = $state(false);
  let confirmError = $state<string | null>(null);
  const suggested = $derived((items ?? []).filter((item) => item.suggestedUserId));

  async function refresh() {
    loading = true; message = null;
    const response = await sendJson<LinkItem[]>('POST', `${api}/refresh`);
    loading = false;
    if (response.ok) items = response.data; else message = { kind: 'error', text: response.message };
  }
  const drop = (id: number) => { items = (items ?? []).filter((item) => item.customer.id !== id); };

  async function link(item: LinkItem, member: { id: string; name: string }) {
    busy = item.customer.id; message = null;
    const response = await sendJson<Customer>('POST', `${api}/${item.customer.id}/link`, { userId: member.id });
    busy = null;
    if (!response.ok) { message = { kind: 'error', text: `「${item.customer.name}」綁定失敗：${response.message}` }; return; }
    drop(item.customer.id);
    message = { kind: 'success', text: `已把「${item.customer.name}」綁定到 ${member.name}。` };
  }
  async function skip(item: LinkItem) {
    busy = item.customer.id; message = null;
    const response = await sendJson<object>('POST', `${api}/${item.customer.id}/skip`);
    busy = null;
    if (!response.ok) { message = { kind: 'error', text: response.message }; return; }
    drop(item.customer.id);
    message = { kind: 'success', text: `已跳過「${item.customer.name}」，下次審核時會再出現。` };
  }
  async function runConfirmAll() {
    busy = 'all'; confirmError = null;
    const response = await sendJson<ConfirmAllResult>('POST', `${api}/confirm-all`);
    busy = null;
    if (!response.ok) { confirmError = response.message; return; }
    confirmAll = false;
    items = response.data.items;
    // The bot's own wording for the batch result.
    message = { kind: 'success', text: `已確認 ${response.data.confirmed} 位唯一完全相符的成員。${response.data.conflicts ? `${response.data.conflicts} 位因帳號衝突保留人工處理。` : ''}${response.data.departed ? `${response.data.departed} 位建議的成員已離開伺服器，沒有綁定，保留在清單中。` : ''}` };
  }
</script>

<section class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="links-heading">
  <div class="mb-3 flex flex-wrap items-center gap-3">
    <h2 id="links-heading" class="mr-auto text-lg font-semibold">未綁定客戶的 Discord 帳號審核</h2>
    {#if items?.length}
      <button type="button" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40"
        disabled={busy !== null || suggested.length === 0} onclick={() => { confirmError = null; confirmAll = true; }}>全部確認高可信配對（{suggested.length} 位）</button>
    {/if}
    <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={loading || busy !== null} onclick={refresh}>
      {loading ? '比對中…' : items ? '重新比對' : '開始審核'}</button>
  </div>
  <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/customer links</code>：Mochi 會用目前的成員名單重新比對有訂單、還沒綁定的客戶（最多 100 位，消費高的優先）。只有唯一完全相符的名稱算「高可信」；相似的名稱需要人工選擇，不會自動綁定。</p>
  <p class="mb-3 min-h-6 text-sm" role="status" aria-live="polite">
    {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
  </p>

  {#if items === null}
    <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">按「開始審核」比對未綁定的客戶。</p>
  {:else if items.length === 0}
    <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">目前沒有待處理的未綁定客戶。</p>
  {:else}
    <ul class="divide-y divide-line">
      {#each items as item (item.customer.id)}
        <li class="grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div class="min-w-0">
            <p class="font-semibold break-words">{item.customer.name}</p>
            <p class="text-sm text-muted">{item.customer.orderCount} 筆訂單・{formatMoney(item.customer.totalSpent)}</p>
            <p class="mt-1 text-sm">
              <span class={['rounded-full px-2 text-xs', item.status === 'high_confidence' ? 'bg-tint text-accent' : 'bg-subtle text-muted']}>{MATCH_STATUS_LABELS[item.status]}</span>
              <span class="text-xs text-label">{item.reason}</span>
            </p>
            {#if item.candidates.length}<p class="mt-1 text-xs text-label">候選：{item.candidates.map((member) => `${member.name}（@${member.username}）`).join('、')}</p>{/if}
          </div>
          <div class="space-y-2">
            {#if item.suggestedUserId}
              {@const member = item.candidates.find((candidate) => candidate.id === item.suggestedUserId)}
              <button type="button" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={busy !== null}
                onclick={() => link(item, { id: item.suggestedUserId!, name: member?.name ?? '建議的成員' })}>確認綁定 {member?.name}</button>
            {/if}
            <div class="flex items-end gap-2">
              <div class="min-w-0 flex-1"><MemberPicker {guildId} label="或選擇其他成員" selected={picked[item.customer.id] ?? null} onselect={(member) => (picked[item.customer.id] = member)} /></div>
              <button type="button" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy !== null || !picked[item.customer.id]}
                onclick={() => link(item, picked[item.customer.id]!)}>綁定</button>
            </div>
            <button type="button" class="min-h-10 rounded-md px-3 text-sm text-muted hover:bg-subtle hover:text-ink disabled:opacity-40" disabled={busy !== null} onclick={() => skip(item)}>跳過</button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<ConfirmDialog open={confirmAll} tone="default" title={`全部確認 ${suggested.length} 位高可信配對？`} confirmLabel={`確認 ${suggested.length} 位`}
  busy={busy === 'all'} error={confirmError} oncancel={() => (confirmAll = false)} onconfirm={runConfirmAll}
  lines={['以下客戶會綁定到名稱唯一完全相符的成員。已被其他客戶綁定的帳號會略過，留給人工處理。']}>
  <ul class="mt-2 max-h-48 overflow-auto rounded-md bg-subtle px-4 py-2 text-sm">
    {#each suggested as item (item.customer.id)}
      <li class="py-0.5">{item.customer.name} → {item.candidates.find((member) => member.id === item.suggestedUserId)?.name}</li>
    {/each}
  </ul>
</ConfirmDialog>
