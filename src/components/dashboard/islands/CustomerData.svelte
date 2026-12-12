<script lang="ts">
  /** 客戶消費統計 (/customer): customers, account review, parse errors, history import and clearing. */
  import Pager from '../data/Pager.svelte';
  import CustomerDetail from '../data/customer/CustomerDetail.svelte';
  import CustomerErrors from '../data/customer/CustomerErrors.svelte';
  import CustomerImport from '../data/customer/CustomerImport.svelte';
  import CustomerLinks from '../data/customer/CustomerLinks.svelte';
  import { getJson } from '../../../lib/dashboard/client';
  import { formatMoney, vipLevel, type Customer, type ImportJob, type Page } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    initial: Page<Customer>;
    initialJob: ImportJob | null;
    channels: { id: string; name: string }[];
    orderChannelId: string | null;
  }
  let { guildId, initial, initialJob, channels, orderChannelId }: Props = $props();

  const views = { customers: '客戶', links: '未綁定審核', errors: '解析錯誤', import: '匯入與清除' } as const;
  type View = keyof typeof views;
  let view = $state<View>('customers');
  let list = $state<Page<Customer>>(initial);
  let query = $state('');
  let listError = $state<string | null>(null);
  let selected = $state<Customer | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function load(page = 1) {
    const response = await getJson<Page<Customer>>(`/api/guilds/${guildId}/data/customer/customers?q=${encodeURIComponent(query.trim())}&page=${page}`);
    if (response.ok) { list = response.data; listError = null; } else listError = response.message;
  }
  function search() {
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 250);
  }
  function switchTo(next: View) {
    view = next;
    selected = null;
    if (next === 'customers') void load(list.page);
  }
</script>

<div role="tablist" aria-label="客戶消費統計" class="mb-4 flex flex-wrap gap-1 border-b border-line">
  {#each Object.entries(views) as [id, label]}
    <button type="button" role="tab" aria-selected={view === id} class={['-mb-px min-h-11 border-b-2 px-4 text-sm', view === id ? 'border-accent font-semibold text-ink' : 'border-transparent text-muted hover:text-ink']}
      onclick={() => switchTo(id as View)}>{label}</button>
  {/each}
</div>

{#if !orderChannelId}
  <p class="mb-4 rounded-md border border-line bg-subtle px-4 py-3 text-sm">尚未設定派單頻道。即時統計和重新解析需要先在「設定」分頁選擇派單頻道（對應 <code class="font-mono">/customer channel</code>）。</p>
{/if}

<div role="tabpanel">
  {#if view === 'customers'}
    {#if selected}
      <CustomerDetail {guildId} customer={selected} onback={() => { selected = null; void load(list.page); }} onchange={(customer) => (selected = customer)} />
    {:else}
      <section class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="customers-heading">
        <div class="mb-3 flex flex-wrap items-center gap-3">
          <h2 id="customers-heading" class="mr-auto text-lg font-semibold">客戶（{list.total.toLocaleString('en-US')} 位）</h2>
          <label class="w-full sm:w-72"><span class="sr-only">搜尋客戶</span>
            <input type="search" bind:value={query} oninput={search} placeholder="搜尋客戶名稱、別名或成員" class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" /></label>
        </div>
        <p class="mb-3 text-xs text-label">依累積消費排序。點客戶可查看紀錄、調整消費、重新綁定、新增別名或合併。</p>
        {#if listError}<p class="text-sm text-danger" role="alert">{listError}</p>{/if}
        {#if list.total === 0}
          <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">{query ? '找不到符合的客戶。' : '目前還沒有客戶資料。可以到「匯入與清除」匯入歷史派單。'}</p>
        {:else}
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="border-b border-line text-label">
                <tr><th scope="col" class="py-2 pr-3 font-normal">客戶</th><th scope="col" class="py-2 pr-3 font-normal">Discord 成員</th>
                  <th scope="col" class="py-2 pr-3 text-right font-normal">訂單</th><th scope="col" class="py-2 pr-3 text-right font-normal">累積消費</th><th scope="col" class="py-2 font-normal">VIP</th></tr>
              </thead>
              <tbody class="divide-y divide-line">
                {#each list.items as customer (customer.id)}
                  <tr class="hover:bg-subtle">
                    <td class="py-2 pr-3"><button type="button" class="min-h-8 text-left font-semibold text-link hover:underline" onclick={() => (selected = customer)}>{customer.name}</button></td>
                    <td class="py-2 pr-3">{#if customer.discordUserId}{customer.memberName ?? '已離開的成員'}{:else}<span class="text-muted">尚未綁定</span>{/if}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{customer.orderCount.toLocaleString('en-US')}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{formatMoney(customer.totalSpent)}</td>
                    <td class="py-2">{vipLevel(customer.totalSpent)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <Pager page={list.page} pages={Math.ceil(list.total / list.pageSize)} total={list.total} label="客戶" onchange={load} />
        {/if}
      </section>
    {/if}
  {:else if view === 'links'}
    <CustomerLinks {guildId} />
  {:else if view === 'errors'}
    <CustomerErrors {guildId} {channels} />
  {:else}
    <CustomerImport {guildId} {channels} {orderChannelId} {initialJob} />
  {/if}
</div>
