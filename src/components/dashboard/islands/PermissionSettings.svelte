<script lang="ts">
  import { onMount } from 'svelte';
  import SaveBar from './SaveBar.svelte';
  import RolePicker from '../fields/RolePicker.svelte';
  import { guardUnsaved, patchJson, sameValue } from '../../../lib/dashboard/client';
  import type { RoleOption } from '../../../lib/dashboard/settings';

  interface Props { guildId: string; initial: string[]; roles: RoleOption[] }
  let { guildId, initial, roles }: Props = $props();

  let saved = $state<string[]>([...initial]);
  let selected = $state<string[]>([...initial]);
  let saving = $state(false);
  let error = $state('');
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);

  const sorted = (ids: string[]) => [...ids].sort();
  const dirty = $derived(!sameValue(sorted(selected), sorted(saved)));

  onMount(() => guardUnsaved(() => dirty));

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

<section class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="admin-roles-heading">
  <h2 id="admin-roles-heading" class="mb-4 text-xl">已授權的管理角色</h2>
  <RolePicker label="已授權的管理角色" {roles} value={selected} describedby={error ? 'admin-roles-error' : undefined}
    onchange={(next) => { selected = next; message = null; }} />
  {#if error}<p id="admin-roles-error" class="mt-3 text-sm text-danger">{error}</p>{/if}
</section>

<SaveBar {dirty} {saving} {message} onsave={save} onreset={reset} />
