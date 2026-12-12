<script lang="ts">
  /** Search the server's members (the Discord member picker in /customer rebind and links). */
  import { getJson } from '../../../lib/dashboard/client';
  import type { Member } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    label: string;
    /** Members not to offer, e.g. the one already bound. */
    excludeId?: string | null;
    selected: Member | null;
    onselect: (member: Member | null) => void;
  }
  let { guildId, label, excludeId = null, selected, onselect }: Props = $props();

  let query = $state('');
  let results = $state<Member[]>([]);
  let open = $state(false);
  let error = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const id = $props.id();

  function search() {
    clearTimeout(timer);
    open = true;
    timer = setTimeout(async () => {
      const response = await getJson<Member[]>(`/api/guilds/${guildId}/data/customer/members?q=${encodeURIComponent(query.trim())}`);
      if (response.ok) { results = response.data.filter((member) => member.id !== excludeId); error = null; } else error = response.message;
    }, 200);
  }
  function choose(member: Member) {
    onselect(member);
    open = false;
    query = '';
  }
</script>

<div class="relative text-sm">
  <label for={`${id}-q`} class="mb-1 block text-label">{label}</label>
  {#if selected}
    <div class="flex min-h-10 items-center gap-2 rounded-md border border-control bg-surface px-3">
      <span class="font-semibold">{selected.name}</span><span class="text-xs text-label">@{selected.username}</span>
      <button type="button" class="ml-auto min-h-8 rounded px-2 text-muted hover:bg-subtle hover:text-ink" onclick={() => onselect(null)}>更換</button>
    </div>
  {:else}
    <input id={`${id}-q`} type="search" bind:value={query} oninput={search} onfocus={search} autocomplete="off" placeholder="搜尋成員名稱、帳號或 ID"
      role="combobox" aria-expanded={open} aria-controls={`${id}-list`} class="min-h-10 w-full rounded-md border border-control bg-surface px-3"
      onkeydown={(event) => { if (event.key === 'Escape') open = false; }} />
    {#if open}
      <ul id={`${id}-list`} role="listbox" class="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-surface py-1 shadow-lg">
        {#each results as member (member.id)}
          <li role="option" aria-selected="false">
            <button type="button" class="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-subtle" onclick={() => choose(member)}>
              <span>{member.name}</span><span class="text-xs text-label">@{member.username}</span>
            </button>
          </li>
        {:else}
          <li class="px-3 py-2 text-muted">{error ?? '找不到成員。'}</li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>
