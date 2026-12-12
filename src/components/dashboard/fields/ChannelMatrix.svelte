<script lang="ts">
  import { groupByCategory, type ChannelOption, type MatrixValue } from '../../../lib/dashboard/settings';

  interface Props {
    label: string;
    channels: ChannelOption[];
    columns: { key: string; label: string }[];
    value: MatrixValue;
    /** Rows forced fully on, with the reason (e.g. natural-conversation channels). Stored values are kept. */
    forced?: Record<string, string>;
    /** Rows that cannot change, with the reason (e.g. blocked channels). They show the stored values. */
    locked?: Record<string, string>;
    describedby?: string;
    onchange: (value: MatrixValue) => void;
  }
  let { label, channels, columns, value, forced = {}, locked = {}, describedby, onchange }: Props = $props();
  let query = $state('');
  let checkedOnly = $state(false);

  const isOn = (id: string) => columns.some((column) => value[id]?.[column.key]) || Boolean(forced[id]);
  const visible = $derived(channels.filter((channel) =>
    channel.name.toLowerCase().includes(query.trim().toLowerCase()) && (!checkedOnly || isOn(channel.id))));
  const groups = $derived(groupByCategory(visible));
  const counts = $derived(Object.fromEntries(columns.map((column) =>
    [column.key, channels.filter((channel) => value[channel.id]?.[column.key] || forced[channel.id]).length])));

  function set(id: string, column: string, checked: boolean) {
    const row = { ...Object.fromEntries(columns.map((item) => [item.key, false])), ...value[id], [column]: checked };
    onchange({ ...value, [id]: row });
  }
</script>

<div aria-describedby={describedby} role="group" aria-label={label}>
  <div class="mb-3 flex flex-wrap items-center gap-3">
    <p class="mr-auto text-sm text-muted">{columns.map((column) => `${column.label} ${counts[column.key]} 個`).join('・')}</p>
    <label class="flex min-h-10 items-center gap-2 text-sm">
      <input type="checkbox" class="size-4 accent-[var(--site-accent)]" bind:checked={checkedOnly} />只顯示已勾選
    </label>
    <label class="w-full sm:w-56">
      <span class="sr-only">搜尋頻道</span>
      <input type="search" bind:value={query} placeholder="搜尋頻道" class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
    </label>
  </div>
  <div class="overflow-x-auto rounded-md border border-line">
    <table class="w-full min-w-[22rem] text-sm">
      <caption class="sr-only">{label}：每個頻道的 {columns.map((column) => column.label).join('、')}</caption>
      <thead class="bg-subtle text-left">
        <tr>
          <th scope="col" class="px-3 py-2 font-semibold">頻道</th>
          {#each columns as column (column.key)}<th scope="col" class="w-24 px-3 py-2 text-center font-semibold">{column.label}</th>{/each}
        </tr>
      </thead>
      {#each groups as group (group.category)}
        <tbody class="border-t border-line">
          {#if group.category}
            <tr><th scope="rowgroup" colspan={columns.length + 1} class="bg-bg px-3 py-1.5 text-left text-xs font-semibold text-label">{group.category}</th></tr>
          {/if}
          {#each group.channels as channel (channel.id)}
            {@const reason = locked[channel.id] ?? forced[channel.id]}
            {@const on = !locked[channel.id] && Boolean(forced[channel.id])}
            <tr class="border-t border-line first:border-t-0">
              <th scope="row" class="px-3 py-2 text-left font-normal">
                <span class="block truncate">#{channel.name}</span>
                {#if reason}<span class="block text-xs text-label">{reason}</span>{/if}
              </th>
              {#each columns as column (column.key)}
                <td class="px-3 py-2 text-center">
                  <label class="inline-grid size-10 cursor-pointer place-items-center rounded-md hover:bg-subtle has-[:disabled]:cursor-not-allowed has-[:disabled]:hover:bg-transparent">
                    <span class="sr-only">#{channel.name} {column.label}</span>
                    <input type="checkbox" class="size-4 accent-[var(--site-accent)]"
                      checked={on || value[channel.id]?.[column.key] === true} disabled={Boolean(reason)}
                      onchange={(event) => set(channel.id, column.key, event.currentTarget.checked)} />
                  </label>
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      {:else}
        <tbody><tr><td colspan={columns.length + 1} class="px-3 py-4 text-muted">{checkedOnly ? '沒有已勾選的頻道。' : `找不到符合「${query}」的頻道。`}</td></tr></tbody>
      {/each}
    </table>
  </div>
</div>
