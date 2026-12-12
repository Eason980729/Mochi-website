<script lang="ts">
  import { onMount } from 'svelte';
  import SaveBar from './SaveBar.svelte';
  import { guardUnsaved, patchJson, sameValue } from '../../../lib/dashboard/client';

  type RoleOption = { id: string; name: string; color: number };
  interface Props { guildId: string; initial: string[]; roles: RoleOption[] }
  let { guildId, initial, roles }: Props = $props();

  let saved = $state<string[]>([...initial]);
  let selected = $state<string[]>([...initial]);
  let query = $state('');
  let saving = $state(false);
  let error = $state('');
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);

  const sorted = (ids: string[]) => [...ids].sort();
  const dirty = $derived(!sameValue(sorted(selected), sorted(saved)));
  const visible = $derived(roles.filter((role) => role.name.toLowerCase().includes(query.trim().toLowerCase())));
  const hexColor = (color: number) => (color ? `#${color.toString(16).padStart(6, '0')}` : 'var(--site-control-border)');

  onMount(() => guardUnsaved(() => dirty));

  function toggle(id: string) {
    selected = selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];
    message = null;
  }
  async function save() {
    saving = true;
    message = null;
    const result = await patchJson<{ adminRoleIds: string[] }>(`/api/guilds/${guildId}/settings`, { adminRoleIds: selected });
    saving = false;
    if (result.ok) {
      saved = [...result.data.adminRoleIds];
      selected = [...saved];
      error = '';
      message = { kind: 'success', text: '已儲存。' };
    } else {
      error = result.errors.adminRoleIds ?? '';
      message = { kind: 'error', text: result.message };
    }
  }
  function reset() { selected = [...saved]; error = ''; message = null; }
</script>

<section class="rounded-lg border border-line bg-surface p-5 sm:p-6">
  <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h2 class="mb-1 text-xl">已授權的管理角色</h2>
      <p class="text-sm text-muted">已選 {selected.length} 個身分組</p>
    </div>
    <label class="w-full sm:w-64">
      <span class="sr-only">搜尋身分組</span>
      <input type="search" bind:value={query} placeholder="搜尋身分組"
        class="min-h-11 w-full rounded-md border border-control bg-surface px-3" />
    </label>
  </div>

  {#if roles.length === 0}
    <p class="text-muted">這個伺服器還沒有可以授權的身分組。</p>
  {:else}
    <ul class="grid gap-2 sm:grid-cols-2" aria-label="身分組">
      {#each visible as role (role.id)}
        <li>
          <label class={['flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3',
            selected.includes(role.id) ? 'border-accent bg-tint' : 'border-line hover:bg-subtle']}>
            <input type="checkbox" class="size-4 accent-[var(--site-accent)]" checked={selected.includes(role.id)} onchange={() => toggle(role.id)} />
            <span class="size-3 shrink-0 rounded-full" style={`background:${hexColor(role.color)}`} aria-hidden="true"></span>
            <span class="min-w-0 flex-1 truncate">{role.name}</span>
          </label>
        </li>
      {:else}
        <li class="text-sm text-muted">找不到符合「{query}」的身分組。</li>
      {/each}
    </ul>
  {/if}
  {#if error}<p class="mt-3 text-sm text-danger">{error}</p>{/if}
</section>

<SaveBar {dirty} {saving} {message} onsave={save} onreset={reset} />
