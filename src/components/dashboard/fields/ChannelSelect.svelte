<script lang="ts">
  import { groupByCategory, type ChannelOption } from '../../../lib/dashboard/settings';

  interface Props {
    id: string;
    channels: ChannelOption[];
    value: string | null;
    required?: boolean;
    describedby?: string;
    invalid?: boolean;
    onchange: (value: string | null) => void;
  }
  let { id, channels, value, required = false, describedby, invalid = false, onchange }: Props = $props();
  const groups = $derived(groupByCategory(channels));
  // A saved channel that no longer exists still shows, so nothing changes silently.
  const missing = $derived(value !== null && !channels.some((channel) => channel.id === value));
</script>

<select {id} aria-describedby={describedby} aria-invalid={invalid || undefined}
  class="min-h-11 w-full max-w-md rounded-md border border-control bg-surface px-3"
  value={value ?? ''} onchange={(event) => onchange(event.currentTarget.value || null)}>
  {#if required}
    {#if value === null}<option value="" disabled>請選擇頻道</option>{/if}
  {:else}
    <option value="">（不設定）</option>
  {/if}
  {#if missing}<option value={value}>#已刪除的頻道</option>{/if}
  {#each groups as group (group.category)}
    {#if group.category}
      <optgroup label={group.category}>
        {#each group.channels as channel (channel.id)}<option value={channel.id}>#{channel.name}</option>{/each}
      </optgroup>
    {:else}
      {#each group.channels as channel (channel.id)}<option value={channel.id}>#{channel.name}</option>{/each}
    {/if}
  {/each}
</select>
