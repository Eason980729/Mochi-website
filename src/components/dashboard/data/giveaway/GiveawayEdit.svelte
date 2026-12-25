<script lang="ts">
  /** /giveaway edit for one open giveaway. Only the changed fields are sent; the picture stays a command. */
  import { onMount } from 'svelte';
  import { getJson, sendJson } from '../../../../lib/dashboard/client';
  import {
    GIVEAWAY_LIMITS as LIMITS, taipeiInput, taipeiIso, type GiveawayDetail, type GiveawayEditResult,
  } from '../../../../lib/dashboard/data';

  interface Props {
    /** API address of this giveaway. */
    url: string;
    number: number;
    roles: { id: string; name: string }[];
    onsaved: (text: string, warning: boolean) => void;
    oncancel: () => void;
  }
  let { url, number, roles, onsaved, oncancel }: Props = $props();

  type PrizeRow = { key: number; name: string; slots: number | null };
  let nextKey = 0;
  let detail = $state<GiveawayDetail | null>(null);
  let form = $state({ title: '', endAt: '', winners: 1 as number | null, note: '', eligibleRoleId: '' });
  let prizes = $state<PrizeRow[]>([]);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let errors = $state<Record<string, string>>({});
  const id = $props.id();

  onMount(async () => {
    const response = await getJson<GiveawayDetail>(url);
    if (!response.ok) { error = response.message; return; }
    const item = response.data;
    form = { title: item.title, endAt: taipeiInput(item.endAt), winners: item.prizes[0]?.slots ?? 1, note: item.note ?? '', eligibleRoleId: item.eligibleRoleId ?? '' };
    prizes = item.prizes.map(({ name, slots }) => ({ key: nextKey++, name, slots }));
    detail = item;
  });

  const raffle = $derived(detail?.kind === 'raffle');
  const total = $derived(prizes.reduce((sum, prize) => sum + (prize.slots ?? 0), 0));
  /** What differs from the saved giveaway, with the name of each field for the result message. */
  const changes = $derived.by(() => {
    const body: Record<string, unknown> = {};
    const labels: string[] = [];
    if (!detail) return { body, labels };
    if (form.title.trim() !== detail.title) { body.title = form.title.trim(); labels.push('名稱'); }
    if (form.endAt !== taipeiInput(detail.endAt)) { body.endAt = taipeiIso(form.endAt) ?? ''; labels.push('結束時間'); }
    if (!raffle && form.winners !== detail.prizes[0]?.slots) { body.winners = form.winners; labels.push('中獎人數'); }
    if (form.note.trim() !== (detail.note ?? '')) { body.note = form.note.trim() || null; labels.push('說明'); }
    if (form.eligibleRoleId !== (detail.eligibleRoleId ?? '')) { body.eligibleRoleId = form.eligibleRoleId || null; labels.push('可抽獎身分組'); }
    if (raffle) {
      const list = prizes.map(({ name, slots }) => ({ name: name.trim(), slots }));
      if (JSON.stringify(list) !== JSON.stringify(detail.prizes.map(({ name, slots }) => ({ name, slots })))) { body.prizes = list; labels.push('獎項'); }
    }
    return { body, labels };
  });

  function moveUp(index: number) {
    const list = [...prizes];
    [list[index - 1], list[index]] = [list[index], list[index - 1]];
    prizes = list;
  }
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy || changes.labels.length === 0) return;
    const { body, labels } = changes;
    busy = true; error = null; errors = {};
    const response = await sendJson<GiveawayEditResult>('POST', `${url}/edit`, body);
    busy = false;
    if (!response.ok) { error = response.message; errors = response.errors; return; }
    onsaved(`抽獎 #${number} 已更新：${labels.join('、')}。${response.data.panelUpdated ? '' : 'Discord 上的抽獎訊息無法更新，請確認訊息仍存在，而且 Mochi 可以查看該頻道。'}`, !response.data.panelUpdated);
  }
  const input = 'min-h-10 w-full rounded-md border border-control bg-surface px-3';
</script>

{#snippet problem(key: string)}
  {#if errors[key]}<span id={`${id}-${key}`} class="mt-1 block text-danger">{errors[key]}</span>{/if}
{/snippet}

<form class="mt-3 w-full rounded-md border border-line bg-subtle/50 p-4 text-sm" onsubmit={submit} aria-label={`修改抽獎 #${number}`}>
  {#if !detail}
    {#if error}<p class="text-danger" role="alert">{error}</p>{:else}<p class="text-muted" role="status">載入中…</p>{/if}
  {:else}
    <div class="grid gap-4 sm:grid-cols-2">
      <label>
        <span class="mb-1 block text-label">{raffle ? '抽獎名稱' : '獎品名稱'}</span>
        <input type="text" bind:value={form.title} required maxlength={LIMITS.title} class={input} aria-invalid={Boolean(errors.title) || undefined} />
        {@render problem('title')}
      </label>
      <label>
        <span class="mb-1 block text-label">結束時間（台北時間，最多 {LIMITS.days} 天內）</span>
        <input type="datetime-local" bind:value={form.endAt} required class={input} aria-invalid={Boolean(errors.endAt) || undefined} />
        {@render problem('endAt')}
      </label>
      {#if !raffle}
        <label>
          <span class="mb-1 block text-label">中獎人數（1～{LIMITS.winners}）</span>
          <input type="number" bind:value={form.winners} required min="1" max={LIMITS.winners} step="1" class={input} aria-invalid={Boolean(errors.winners) || undefined} />
          {@render problem('winners')}
        </label>
      {/if}
      <label>
        <span class="mb-1 block text-label">可抽獎身分組</span>
        <select bind:value={form.eligibleRoleId} class={input}>
          <option value="">不限</option>
          {#if detail.eligibleRoleId && !roles.some((role) => role.id === detail?.eligibleRoleId)}<option value={detail.eligibleRoleId}>已刪除的身分組</option>{/if}
          {#each roles as role (role.id)}<option value={role.id}>{role.name}</option>{/each}
        </select>
        {@render problem('eligibleRoleId')}
      </label>
      <label class="sm:col-span-2">
        <span class="mb-1 block text-label">說明（最多 {LIMITS.note} 字，留空就不顯示）</span>
        <textarea bind:value={form.note} maxlength={LIMITS.note} rows="2" class={[input, 'py-2']}></textarea>
        {@render problem('note')}
      </label>
    </div>

    {#if raffle}
      <fieldset class="mt-4">
        <legend class="mb-2 text-label">獎項與名額，頭獎在最上面（{prizes.length} / {LIMITS.prizes} 個，名額合計 {total} / {LIMITS.totalSlots}）</legend>
        <ul class="space-y-2">
          {#each prizes as prize, index (prize.key)}
            <li class="flex flex-wrap items-center gap-2">
              <input type="text" bind:value={prize.name} required maxlength={LIMITS.prizeName} aria-label={`第 ${index + 1} 個獎項的名稱`} class="min-h-10 min-w-0 flex-1 basis-40 rounded-md border border-control bg-surface px-3" />
              <input type="number" bind:value={prize.slots} required min="1" max={LIMITS.slots} step="1" aria-label={`第 ${index + 1} 個獎項的名額`} class="min-h-10 w-20 rounded-md border border-control bg-surface px-3" />
              <button type="button" class="min-h-10 rounded-md px-2 hover:bg-subtle disabled:opacity-40" disabled={index === 0} aria-label={`把第 ${index + 1} 個獎項往上移`} onclick={() => moveUp(index)}>上移</button>
              <button type="button" class="min-h-10 rounded-md px-2 text-danger hover:bg-subtle disabled:opacity-40" disabled={prizes.length === 1} aria-label={`移除第 ${index + 1} 個獎項`} onclick={() => (prizes = prizes.filter((item) => item.key !== prize.key))}>移除</button>
            </li>
          {/each}
        </ul>
        {@render problem('prizes')}
        <button type="button" class="mt-2 min-h-10 rounded-md border border-control px-3 hover:bg-subtle disabled:opacity-40" disabled={prizes.length >= LIMITS.prizes}
          onclick={() => (prizes = [...prizes, { key: nextKey++, name: '', slots: 1 }])}>新增獎項</button>
      </fieldset>
    {/if}

    {#if error}<p class="mt-3 text-danger" role="alert">{error}</p>{/if}
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <button type="submit" class="min-h-10 rounded-md bg-button px-4 font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={busy || changes.labels.length === 0}>{busy ? '儲存中…' : '儲存'}</button>
      <button type="button" class="min-h-10 rounded-md px-3 text-muted hover:bg-subtle hover:text-ink disabled:opacity-40" disabled={busy} onclick={oncancel}>返回</button>
      <span class="text-xs text-label">{changes.labels.length ? `將修改：${changes.labels.join('、')}` : '還沒有變更'}。更換獎品圖請用 <code class="font-mono">/giveaway edit</code>。</span>
    </div>
  {/if}
</form>
