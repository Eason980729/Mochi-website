<script lang="ts">
  import Pager from '../data/Pager.svelte';
  import { formatTime, getJson } from '../../../lib/dashboard/client';
  import { WEAPON_TYPES, type Page, type WeaponCode } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    initial: Page<WeaponCode>;
  }
  let { guildId, initial }: Props = $props();

  let result = $state<Page<WeaponCode>>(initial);
  let query = $state('');
  let type = $state('');
  let loading = $state(false);
  let error = $state<string | null>(null);
  let copied = $state<number | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Read-only, like /weapon search: the bot pages the list, filtered by weapon name and type. */
  async function load(page = 1) {
    loading = true;
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set('q', query.trim());
    if (type) params.set('type', type);
    const response = await getJson<Page<WeaponCode>>(`/api/guilds/${guildId}/data/weapon/codes?${params}`);
    loading = false;
    if (response.ok) { result = response.data; error = null; } else error = response.message;
  }
  function search() {
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 250);
  }
  async function copy(code: WeaponCode) {
    try {
      await navigator.clipboard.writeText(code.fullCode);
      copied = code.id;
      setTimeout(() => { if (copied === code.id) copied = null; }, 2000);
    } catch { error = '無法複製，請手動選取代碼。'; }
  }
</script>

<section aria-labelledby="weapon-heading" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
  <div class="mb-4 flex flex-wrap items-center gap-3">
    <h2 id="weapon-heading" class="mr-auto text-lg font-semibold">成員分享的改槍碼</h2>
    <label>
      <span class="sr-only">槍種</span>
      <select bind:value={type} onchange={() => load(1)} class="min-h-10 rounded-md border border-control bg-surface px-3 text-sm">
        <option value="">全部槍種</option>
        {#each WEAPON_TYPES as item}<option value={item}>{item}</option>{/each}
      </select>
    </label>
    <label class="w-full sm:w-56">
      <span class="sr-only">搜尋槍名</span>
      <input type="search" bind:value={query} oninput={search} maxlength="50" placeholder="搜尋槍名，例如 K416"
        class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
    </label>
  </div>
  <p class="mb-2 min-h-6 text-sm" role="status" aria-live="polite">
    {#if loading}<span class="text-muted">搜尋中…</span>{:else if error}<span class="text-danger">{error}</span>{/if}
  </p>
  <div class="overflow-x-auto rounded-md border border-line">
    <table class="w-full min-w-[40rem] text-sm">
      <caption class="sr-only">改槍碼清單</caption>
      <thead class="bg-subtle text-left"><tr>
        <th scope="col" class="px-3 py-2 font-semibold">槍名</th>
        <th scope="col" class="px-3 py-2 font-semibold">槍種・模式</th>
        <th scope="col" class="px-3 py-2 font-semibold">代碼</th>
        <th scope="col" class="px-3 py-2 font-semibold">分享者</th>
      </tr></thead>
      <tbody>
        {#each result.items as code (code.id)}
          <tr class="border-t border-line align-top">
            <td class="px-3 py-2"><span class="font-semibold">{code.weaponName}</span>{#if code.description}<span class="block text-xs text-muted">{code.description}</span>{/if}</td>
            <td class="px-3 py-2 text-muted">{code.weaponType}・{code.modeName}</td>
            <td class="px-3 py-2">
              <span class="font-mono break-all">{code.code}</span>
              <button type="button" class="ml-2 min-h-8 rounded px-2 text-xs text-link hover:bg-subtle" onclick={() => copy(code)}
                aria-label={`複製 ${code.weaponName} 的完整代碼`}>{copied === code.id ? '已複製' : '複製'}</button>
            </td>
            <td class="px-3 py-2 text-muted">{code.userName}<span class="block text-xs text-label">{formatTime(code.createdAt)}</span></td>
          </tr>
        {:else}
          <tr><td colspan="4" class="px-3 py-6 text-center text-muted">{query || type ? '找不到符合條件的改槍碼。' : '還沒有成員分享改槍碼。'}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
  <Pager page={result.page} pages={Math.ceil(result.total / result.pageSize)} total={result.total} label="改槍碼" onchange={(next) => load(next)} />
  <p class="mt-3 text-xs text-label">對應指令 <code class="font-mono">/weapon search</code>。改槍碼由成員用 <code class="font-mono">/weapon share</code> 分享，bot 沒有刪除指令，後台也不提供刪除。</p>
</section>
