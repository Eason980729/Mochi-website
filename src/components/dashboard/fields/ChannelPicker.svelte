<script lang="ts">
  import { groupByCategory, type ChannelOption } from '../../../lib/dashboard/settings';

  interface Props {
    label: string;
    channels: ChannelOption[];
    value: string[];
    /** Channels that cannot be picked here, with the reason shown next to them. */
    disabled?: Record<string, string>;
    describedby?: string;
    onchange: (value: string[]) => void;
  }
  let { label, channels, value, disabled = {}, describedby, onchange }: Props = $props();
  let query = $state('');
  const visible = $derived(channels.filter((channel) => channel.name.toLowerCase().includes(query.trim().toLowerCase())));
  const groups = $derived(groupByCategory(visible));

  function toggle(id: string) {
    onchange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  }
</script>

<fieldset aria-describedby={describedby}>
  <legend class="sr-only">{label}</legend>
  <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
    <p class="text-sm text-muted">已選 {value.length} 個頻道</p>
    <label class="w-full sm:w-56">
      <span class="sr-only">搜尋{label}</span>
      <input type="search" bind:value={query} placeholder="搜尋頻道" class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
    </label>
  </div>
  {#each groups as group (group.category)}
    {#if group.category}<p class="mb-1 mt-3 text-xs font-semibold text-label">{group.category}</p>{/if}
    <ul class="grid gap-2 sm:grid-cols-2">
      {#each group.channels as channel (channel.id)}
        {@const reason = disabled[channel.id]}
        <li>
          <label class={['flex min-h-11 items-center gap-3 rounded-md border px-3',
            reason ? 'cursor-not-allowed border-line opacity-60' : 'cursor-pointer',
            !reason && value.includes(channel.id) ? 'border-accent bg-tint' : !reason ? 'border-line hover:bg-subtle' : '']}>
            <input type="checkbox" class="size-4 accent-[var(--site-accent)]" checked={value.includes(channel.id)}
              disabled={Boolean(reason) && !value.includes(channel.id)} onchange={() => toggle(channel.id)} />
            <span class="min-w-0 flex-1 truncate">#{channel.name}</span>
            {#if reason}<span class="shrink-0 text-xs text-label">{reason}</span>{/if}
          </label>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="text-sm text-muted">{channels.length ? `找不到符合「${query}」的頻道。` : '這個伺服器沒有文字頻道。'}</p>
  {/each}
</fieldset>
