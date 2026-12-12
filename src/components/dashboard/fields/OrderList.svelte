<script lang="ts">
  import type { SettingOption } from '../../../lib/dashboard/manifest';

  interface Props {
    label: string;
    /** Items keyed by value; `value` gives the order. */
    items: SettingOption[];
    value: string[];
    describedby?: string;
    onchange: (value: string[]) => void;
  }
  let { label, items, value, describedby, onchange }: Props = $props();
  let announcement = $state('');
  const name = (key: string) => items.find((item) => item.value === key)?.label ?? key;

  function move(index: number, step: -1 | 1) {
    const next = [...value];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onchange(next);
    announcement = `「${name(value[index])}」移到第 ${index + step + 1} 個`;
  }
</script>

{#if value.length === 0}
  <p class="text-sm text-muted">目前沒有項目。</p>
{:else}
  <ol aria-label={label} aria-describedby={describedby} class="space-y-2">
    {#each value as key, index (key)}
      <li class="flex min-h-12 items-center gap-3 rounded-md border border-line px-3">
        <span class="w-6 text-center font-mono text-sm text-label">{index + 1}</span>
        <span class="min-w-0 flex-1 truncate">{name(key)}</span>
        <button type="button" class="grid size-10 place-items-center rounded-md text-muted hover:bg-subtle hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent"
          aria-label={`把「${name(key)}」往上移`} disabled={index === 0} onclick={() => move(index, -1)}>↑</button>
        <button type="button" class="grid size-10 place-items-center rounded-md text-muted hover:bg-subtle hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent"
          aria-label={`把「${name(key)}」往下移`} disabled={index === value.length - 1} onclick={() => move(index, 1)}>↓</button>
      </li>
    {/each}
  </ol>
  <p class="sr-only" aria-live="polite">{announcement}</p>
{/if}
