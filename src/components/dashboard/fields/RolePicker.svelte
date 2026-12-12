<script lang="ts">
  import type { RoleOption } from '../../../lib/dashboard/settings';

  interface Props {
    label: string;
    roles: RoleOption[];
    value: string[];
    /** Chosen roles that cannot be unchecked, with the reason (e.g. the command can only add). */
    locked?: Record<string, string>;
    describedby?: string;
    onchange: (value: string[]) => void;
  }
  let { label, roles, value, locked = {}, describedby, onchange }: Props = $props();
  let query = $state('');
  const visible = $derived(roles.filter((role) => role.name.toLowerCase().includes(query.trim().toLowerCase())));
  const hexColor = (color: number) => (color ? `#${color.toString(16).padStart(6, '0')}` : 'var(--site-control-border)');

  function toggle(id: string) {
    if (locked[id]) return;
    onchange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  }
</script>

<fieldset aria-describedby={describedby}>
  <legend class="sr-only">{label}</legend>
  <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
    <p class="text-sm text-muted">已選 {value.length} 個身分組</p>
    <label class="w-full sm:w-56">
      <span class="sr-only">搜尋{label}</span>
      <input type="search" bind:value={query} placeholder="搜尋身分組" class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
    </label>
  </div>
  {#if roles.length === 0}
    <p class="text-sm text-muted">這個伺服器還沒有可以選擇的身分組。</p>
  {:else}
    <ul class="grid gap-2 sm:grid-cols-2">
      {#each visible as role (role.id)}
        {@const reason = locked[role.id]}
        <li>
          <label class={['flex min-h-11 items-center gap-3 rounded-md border px-3',
            value.includes(role.id) ? 'border-accent bg-tint' : 'border-line hover:bg-subtle',
            reason ? 'cursor-not-allowed' : 'cursor-pointer']}>
            <input type="checkbox" class="size-4 accent-[var(--site-accent)]" checked={value.includes(role.id)} disabled={Boolean(reason)}
              onchange={() => toggle(role.id)} />
            <span class="size-3 shrink-0 rounded-full" style={`background:${hexColor(role.color)}`} aria-hidden="true"></span>
            <span class="min-w-0 flex-1 truncate">{role.name}</span>
            {#if reason}<span class="shrink-0 text-xs text-label">{reason}</span>{/if}
          </label>
        </li>
      {:else}
        <li class="text-sm text-muted">找不到符合「{query}」的身分組。</li>
      {/each}
    </ul>
  {/if}
</fieldset>
