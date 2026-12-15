<script lang="ts">
  /**
   * 錢包儲值 (read-only): every member's balance, and one member's /wallet history.
   * Top-ups and deductions stay commands (spec §6), so there is no write control here.
   */
  import Pager from '../data/Pager.svelte';
  import { formatTime, getJson } from '../../../lib/dashboard/client';
  import { formatWalletAmount, type Page, type WalletBalance, type WalletHistory } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    initial: Page<WalletBalance>;
  }
  let { guildId, initial }: Props = $props();

  const api = `/api/guilds/${guildId}/data/wallet`;
  let list = $state<Page<WalletBalance>>(initial);
  let query = $state('');
  let loading = $state(false);
  let error = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  let selected = $state<WalletBalance | null>(null);
  let history = $state<WalletHistory | null>(null);
  let historyError = $state<string | null>(null);

  async function load(page = 1) {
    loading = true;
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set('q', query.trim());
    const response = await getJson<Page<WalletBalance>>(`${api}/balances?${params}`);
    loading = false;
    if (response.ok) { list = response.data; error = null; } else error = response.message;
  }
  function search() {
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 250);
  }

  async function loadHistory(page = 1) {
    if (!selected) return;
    const response = await getJson<WalletHistory>(`${api}/members/${selected.userId}/transactions?page=${page}`);
    if (response.ok) { history = response.data; historyError = null; } else historyError = response.message;
  }
  function open(member: WalletBalance) {
    selected = member;
    history = null;
    historyError = null;
    void loadHistory(1);
  }
  function back() {
    selected = null;
    history = null;
    void load(list.page);
  }

  const memberName = (name: string | null) => name ?? '已不在伺服器';
</script>

{#if selected}
  <button type="button" class="mb-3 min-h-10 rounded-md px-2 text-sm text-link hover:bg-subtle" onclick={back}>← 返回餘額列表</button>

  <section class="mb-4 rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="wallet-member">
    <div class="flex flex-wrap items-start gap-x-6 gap-y-3">
      <div class="mr-auto min-w-0">
        <h2 id="wallet-member" class="text-xl font-semibold break-words">
          {#if (history?.userName ?? selected.userName) === null}<span class="text-muted">已不在伺服器</span>{:else}{history?.userName ?? selected.userName}{/if}
        </h2>
        <p class="mt-1 font-mono text-xs text-label">{selected.userId}</p>
      </div>
      <dl class="grid grid-cols-2 gap-6 text-sm">
        <div><dt class="text-label">目前餘額</dt><dd class="text-lg font-semibold tabular-nums">{formatWalletAmount(history?.balance ?? selected.balance)}</dd></div>
        <div><dt class="text-label">異動筆數</dt><dd class="text-lg font-semibold tabular-nums">{formatWalletAmount(history?.total ?? selected.transactions)}</dd></div>
      </dl>
    </div>
  </section>

  <section class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="wallet-history-heading">
    <h3 id="wallet-history-heading" class="mb-3 font-semibold">異動紀錄</h3>
    {#if historyError}<p class="text-sm text-danger" role="alert">{historyError}</p>
    {:else if !history}<p class="text-sm text-muted">載入中…</p>
    {:else if history.total === 0}<p class="text-sm text-muted">這位成員沒有錢包紀錄。</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="w-full min-w-[40rem] text-left text-sm">
          <caption class="sr-only">異動紀錄</caption>
          <thead class="border-b border-line text-label">
            <tr>
              <th scope="col" class="py-2 pr-3 font-normal">時間</th>
              <th scope="col" class="py-2 pr-3 font-normal">類型</th>
              <th scope="col" class="py-2 pr-3 text-right font-normal">金額</th>
              <th scope="col" class="py-2 pr-3 text-right font-normal">異動後餘額</th>
              <th scope="col" class="py-2 pr-3 font-normal">操作人</th>
              <th scope="col" class="py-2 font-normal">備註</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            {#each history.items as item (item.id)}
              <tr class="align-top">
                <td class="py-2 pr-3 whitespace-nowrap text-muted">{formatTime(item.createdAt)}</td>
                <td class="py-2 pr-3 whitespace-nowrap {item.delta >= 0 ? 'text-accent' : 'text-danger'}">{item.delta >= 0 ? '增加' : '扣除'}</td>
                <td class="py-2 pr-3 text-right tabular-nums">{formatWalletAmount(Math.abs(item.delta))}</td>
                <td class="py-2 pr-3 text-right tabular-nums">{formatWalletAmount(item.balanceAfter)}</td>
                <td class="py-2 pr-3">{#if item.operatorName}{item.operatorName}{:else}<span class="font-mono text-xs text-label">{item.operatorId}</span>{/if}</td>
                <td class="py-2 break-words">{#if item.note}{item.note}{:else}<span class="text-muted">無</span>{/if}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <Pager page={history.page} pages={Math.ceil(history.total / history.pageSize)} total={history.total} label="異動紀錄" onchange={(page) => loadHistory(page)} />
    {/if}
  </section>
{:else}
  <section aria-labelledby="wallet-heading" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h2 id="wallet-heading" class="mr-auto text-lg font-semibold">成員餘額（{list.total.toLocaleString('en-US')} 位）</h2>
      <label class="w-full sm:w-72">
        <span class="sr-only">搜尋成員</span>
        <input type="search" bind:value={query} oninput={search} maxlength="50" placeholder="搜尋成員名稱或使用者 ID"
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
      </label>
    </div>
    <p class="mb-3 text-xs text-label">依餘額由高到低排序。點成員可查看完整異動紀錄。</p>
    <p class="mb-2 min-h-6 text-sm" role="status" aria-live="polite">
      {#if loading}<span class="text-muted">搜尋中…</span>{:else if error}<span class="text-danger">{error}</span>{/if}
    </p>
    {#if list.total === 0}
      <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">{query ? '找不到符合的成員。' : '還沒有成員有錢包紀錄。'}</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="w-full min-w-[36rem] text-left text-sm">
          <caption class="sr-only">成員餘額</caption>
          <thead class="border-b border-line text-label">
            <tr>
              <th scope="col" class="py-2 pr-3 font-normal">成員</th>
              <th scope="col" class="py-2 pr-3 text-right font-normal">餘額</th>
              <th scope="col" class="py-2 pr-3 text-right font-normal">異動筆數</th>
              <th scope="col" class="py-2 font-normal">最後異動</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            {#each list.items as member (member.userId)}
              <tr class="hover:bg-subtle">
                <td class="py-2 pr-3">
                  <button type="button" class="min-h-8 text-left hover:underline" onclick={() => open(member)}
                    aria-label={`查看 ${memberName(member.userName)}（${member.userId}）的異動紀錄`}>
                    <span class="font-semibold {member.userName === null ? 'text-muted' : 'text-link'}">{memberName(member.userName)}</span>
                    <span class="block font-mono text-xs text-label">{member.userId}</span>
                  </button>
                </td>
                <td class="py-2 pr-3 text-right tabular-nums">{formatWalletAmount(member.balance)}</td>
                <td class="py-2 pr-3 text-right tabular-nums">{formatWalletAmount(member.transactions)}</td>
                <td class="py-2 whitespace-nowrap text-muted">{formatTime(member.updatedAt)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={Math.ceil(list.total / list.pageSize)} total={list.total} label="成員餘額" onchange={(page) => load(page)} />
    {/if}
  </section>
{/if}

<p class="mt-3 text-xs text-label">儲值與扣款請使用 <code class="font-mono">/wallet add</code>、<code class="font-mono">/wallet deduct</code></p>
