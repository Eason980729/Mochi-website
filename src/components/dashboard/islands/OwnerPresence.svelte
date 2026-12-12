<script lang="ts">
  /** 狀態 (/presence): online status, rotation, status entries and the fixed panel. */
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import { formatTime, getJson, sendJson } from '../../../lib/dashboard/client';
  import {
    ACTIVITY_LABELS, ACTIVITY_TYPES, formatInterval, PRESENCE_INTERVAL_MAX, PRESENCE_INTERVAL_MIN, PRESENCE_MAX_ENTRIES, PRESENCE_STATUS_COLORS,
    PRESENCE_STATUS_LABELS, PRESENCE_STATUSES, PRESENCE_TEXT_MAX, PRESENCE_VARIABLES, renderPresence, validatePresenceEntry,
    type ActivityType, type PanelState, type PresenceEntry, type PresenceState, type PresenceStatus,
  } from '../../../lib/dashboard/owner';

  interface Props {
    initial: PresenceState;
    initialPanel: PanelState;
  }
  let { initial, initialPanel }: Props = $props();

  const api = '/api/owner/presence';
  let presence = $state<PresenceState>(initial);
  let busy = $state(false);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  const current = $derived(presence.entries.find((entry) => entry.id === presence.currentId) ?? null);
  const activeCount = $derived(presence.entries.filter((entry) => entry.enabled).length);

  async function write(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body: unknown, success: string) {
    busy = true; message = null;
    const response = await sendJson<PresenceState>(method, `${api}${path}`, body);
    busy = false;
    if (!response.ok) {
      const text = Object.values(response.errors)[0] ?? response.message;
      message = { kind: 'error', text };
      return { ok: false as const, error: text };
    }
    presence = response.data;
    message = { kind: 'success', text: success };
    return { ok: true as const, error: null };
  }
  async function reload() {
    const response = await getJson<PresenceState>(api);
    if (response.ok) presence = response.data;
  }

  // ---- status and rotation ----
  const setStatus = (status: PresenceStatus) => write('PUT', '/status', { status }, `已更新在線狀態：${PRESENCE_STATUS_LABELS[status]}`);
  let rotation = $state({ enabled: initial.rotationEnabled, interval: String(initial.intervalSeconds), error: '' });
  async function saveRotation(event: SubmitEvent) {
    event.preventDefault();
    const interval = /^\d+$/.test(rotation.interval.trim()) ? Number(rotation.interval.trim()) : NaN;
    if (!Number.isInteger(interval) || interval < PRESENCE_INTERVAL_MIN || interval > PRESENCE_INTERVAL_MAX) {
      rotation.error = `輪播間隔需介於 ${PRESENCE_INTERVAL_MIN} 到 ${PRESENCE_INTERVAL_MAX} 秒之間。`;
      return;
    }
    rotation.error = '';
    const result = await write('PUT', '/rotation', { enabled: rotation.enabled, interval }, '已更新輪播設定。');
    if (!result.ok) rotation.error = result.error;
  }
  const rotationDirty = $derived(rotation.enabled !== presence.rotationEnabled || rotation.interval.trim() !== String(presence.intervalSeconds));

  // ---- entries ----
  interface EntryForm { type: ActivityType; text: string; url: string; error: string }
  const blank = (): EntryForm => ({ type: 'custom', text: '', url: '', error: '' });
  let addForm = $state<EntryForm>(blank());
  let editing = $state<number | null>(null);
  let editForm = $state<EntryForm>(blank());
  let removeTarget = $state<PresenceEntry | null>(null);
  let removeError = $state<string | null>(null);

  async function submitAdd(event: SubmitEvent) {
    event.preventDefault();
    const checked = validatePresenceEntry(addForm.type, addForm.text, addForm.url);
    if ('error' in checked) { addForm.error = checked.error; return; }
    const result = await write('POST', '/entries', { type: addForm.type, text: addForm.text, url: addForm.url || null }, `已新增狀態：${ACTIVITY_LABELS[checked.type]} ${checked.text}`);
    addForm = result.ok ? blank() : { ...addForm, error: result.error };
  }
  function startEdit(entry: PresenceEntry) {
    editing = entry.id;
    editForm = { type: entry.type, text: entry.text, url: entry.url ?? '', error: '' };
  }
  async function submitEdit(event: SubmitEvent, entry: PresenceEntry) {
    event.preventDefault();
    const checked = validatePresenceEntry(editForm.type, editForm.text, editForm.url);
    if ('error' in checked) { editForm.error = checked.error; return; }
    const result = await write('PATCH', `/entries/${entry.id}`, { type: editForm.type, text: editForm.text, url: editForm.url || null }, '已更新狀態。');
    if (result.ok) editing = null; else editForm.error = result.error;
  }
  const toggleEntry = (entry: PresenceEntry) =>
    write('PATCH', `/entries/${entry.id}`, { enabled: !entry.enabled }, entry.enabled ? `已停用「${entry.text}」。` : `已啟用「${entry.text}」。`);
  const show = (entry: PresenceEntry) => write('POST', `/entries/${entry.id}/show`, {}, `已切換到「${entry.text}」。`);
  const next = () => write('POST', '/next', {}, '已切換到下一則狀態。');
  async function removeEntry() {
    if (!removeTarget) return;
    const target = removeTarget;
    const result = await write('DELETE', `/entries/${target.id}`, {}, `已刪除狀態「${target.text}」。`);
    if (result.ok) removeTarget = null; else removeError = result.error;
  }
  const insert = (form: EntryForm, name: string) => { form.text = `${form.text}{${name}}`.slice(0, PRESENCE_TEXT_MAX); };

  // ---- fixed panel ----
  let panel = $state<PanelState>(initialPanel);
  let panelOpen = $state(false);
  let panelBusy = $state(false);
  let panelError = $state<string | null>(null);
  let panelMessage = $state<string | null>(null);
  async function removePanel() {
    panelBusy = true; panelError = null;
    const response = await sendJson<PanelState>('DELETE', `${api}/panel`);
    panelBusy = false;
    if (!response.ok) { panelError = response.message; return; }
    panelOpen = false;
    panelMessage = response.data.message;
    const status = await getJson<PanelState>(`${api}/panel`);
    panel = status.ok ? status.data : response.data;
  }

  const card = 'rounded-lg border border-line bg-surface p-5 sm:p-6';
  const input = 'min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm';
</script>

{#snippet entryFields(form: EntryForm, idPrefix: string)}
  <div class="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
    <label class="text-sm"><span class="mb-1 block text-label">活動類型</span>
      <select bind:value={form.type} class={input}>{#each ACTIVITY_TYPES as type}<option value={type}>{ACTIVITY_LABELS[type]}</option>{/each}</select></label>
    <label class="text-sm"><span class="mb-1 block text-label">狀態文字（{form.text.trim().length} / {PRESENCE_TEXT_MAX}）</span>
      <input id={`${idPrefix}-text`} type="text" bind:value={form.text} maxlength={PRESENCE_TEXT_MAX} required class={input} /></label>
  </div>
  <div class="mt-2 flex flex-wrap items-center gap-1 text-xs">
    <span class="text-label">插入變數：</span>
    {#each Object.entries(PRESENCE_VARIABLES) as [name, description]}
      <button type="button" class="min-h-8 rounded border border-line px-2 font-mono hover:bg-subtle" title={description} onclick={() => insert(form, name)}>{`{${name}}`}</button>
    {/each}
  </div>
  {#if form.type === 'streaming'}
    <label class="mt-3 block text-sm"><span class="mb-1 block text-label">直播網址（限 Twitch / YouTube 的 https 網址）</span>
      <input type="url" bind:value={form.url} placeholder="https://www.twitch.tv/…" class={input} /></label>
  {/if}
  {#if form.text.trim()}
    <p class="mt-2 text-sm"><span class="text-label">預覽：</span>{form.type === 'custom' ? '' : `${ACTIVITY_LABELS[form.type]} `}<strong>{renderPresence(form.text.trim(), presence.context)}</strong></p>
  {/if}
  {#if form.error}<p class="mt-2 text-sm text-danger" role="alert">{form.error}</p>{/if}
{/snippet}

<p class="mb-4 min-h-6 text-sm" role="status" aria-live="polite">
  {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
</p>

<div class="mb-4 grid gap-4 lg:grid-cols-2">
  <section class={card} aria-labelledby="now-heading">
    <h2 id="now-heading" class="mb-3 text-lg font-semibold">目前狀態</h2>
    <p class="flex items-center gap-2 text-sm"><span class="size-3 rounded-full" style={`background:${PRESENCE_STATUS_COLORS[presence.status]}`}></span><strong>{PRESENCE_STATUS_LABELS[presence.status]}</strong></p>
    <p class="mt-1 text-sm">{#if current}{current.type === 'custom' ? '' : `${ACTIVITY_LABELS[current.type]} `}<strong>{presence.rendered ?? current.text}</strong>{:else}<span class="text-muted">沒有顯示中的活動</span>{/if}</p>
    <p class="mt-1 text-sm text-muted">
      {#if !presence.rotationEnabled}輪播關閉 · 間隔 {formatInterval(presence.intervalSeconds)}
      {:else if !presence.rotating}輪播開啟 · 需要 2 則以上啟用中的狀態
      {:else}輪播中 · 每 {formatInterval(presence.intervalSeconds)}{#if presence.nextSwitchAt}・下次切換 {formatTime(presence.nextSwitchAt)}{/if}{/if}
    </p>
    {#if presence.lastError}<p class="mt-1 text-sm text-danger">最近一次套用失敗（{presence.lastError}），下個週期會重試</p>{/if}
    <div class="mt-3 flex gap-2">
      <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy || activeCount === 0} onclick={next}>下一則</button>
      <button type="button" class="min-h-10 rounded-md px-3 text-sm text-muted hover:bg-subtle" onclick={reload}>重新讀取</button>
    </div>

    <h3 class="mt-5 mb-2 font-semibold">在線狀態</h3>
    <p class="mb-2 text-xs text-label">對應指令 <code class="font-mono">/presence status</code>，選了就會套用。</p>
    <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="在線狀態">
      {#each PRESENCE_STATUSES as status}
        <button type="button" role="radio" aria-checked={presence.status === status} disabled={busy}
          class={['flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm disabled:opacity-60', presence.status === status ? 'border-accent bg-tint font-semibold' : 'border-control hover:bg-subtle']}
          onclick={() => presence.status !== status && setStatus(status)}>
          <span class="size-2.5 rounded-full" style={`background:${PRESENCE_STATUS_COLORS[status]}`}></span>{PRESENCE_STATUS_LABELS[status]}</button>
      {/each}
    </div>
  </section>

  <section class={card} aria-labelledby="rotation-heading">
    <h2 id="rotation-heading" class="mb-1 text-lg font-semibold">輪播</h2>
    <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/presence rotation</code>。需要 2 則以上啟用中的狀態才會輪播。</p>
    <form onsubmit={saveRotation} class="space-y-3">
      <label class="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" bind:checked={rotation.enabled} />開啟輪播</label>
      <label class="block text-sm"><span class="mb-1 block text-label">輪播間隔（秒，{PRESENCE_INTERVAL_MIN}–{PRESENCE_INTERVAL_MAX}）</span>
        <input type="text" inputmode="numeric" bind:value={rotation.interval} aria-invalid={Boolean(rotation.error) || undefined} class="{input} sm:w-48" /></label>
      {#if /^\d+$/.test(rotation.interval.trim())}<p class="text-xs text-label">＝ {formatInterval(Number(rotation.interval.trim()))}</p>{/if}
      {#if rotation.error}<p class="text-sm text-danger" role="alert">{rotation.error}</p>{/if}
      <button type="submit" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={busy || !rotationDirty}>儲存輪播設定</button>
    </form>

    <h3 class="mt-6 mb-1 font-semibold">狀態固定面板</h3>
    <p class="mb-2 text-xs text-label">對應指令 <code class="font-mono">/presence panel</code>。建立面板只能在 Bot 後台用指令。</p>
    <p class="rounded-md bg-subtle px-3 py-2 text-sm break-all">{panel.message}</p>
    {#if panelMessage}<p class="mt-2 text-sm text-accent" role="status">{panelMessage}</p>{/if}
    <button type="button" class="mt-2 min-h-10 rounded-md border border-danger/50 px-4 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={!panel.exists}
      onclick={() => { panelError = null; panelOpen = true; }}>移除固定面板…</button>
  </section>
</div>

<section class={card} aria-labelledby="entries-heading">
  <h2 id="entries-heading" class="mb-1 text-lg font-semibold">狀態項目（{activeCount} 則啟用 / 共 {presence.entries.length} 則，最多 {PRESENCE_MAX_ENTRIES} 則）</h2>
  <p class="mb-3 text-xs text-label">對應指令 <code class="font-mono">/presence add</code>、<code class="font-mono">edit</code>、<code class="font-mono">remove</code>；「立即顯示」是狀態固定面板上的按鈕。變數會在顯示時代入。</p>
  {#if presence.entries.length === 0}
    <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">還沒有任何狀態，先在下面新增第一則吧。</p>
  {:else}
    <ol class="divide-y divide-line">
      {#each presence.entries as entry, index (entry.id)}
        <li class="py-3">
          {#if editing === entry.id}
            <form onsubmit={(event) => submitEdit(event, entry)} class="rounded-md border border-line p-3">
              {@render entryFields(editForm, `edit-${entry.id}`)}
              <div class="mt-3 flex gap-2">
                <button type="submit" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={busy}>儲存</button>
                <button type="button" class="min-h-10 rounded-md px-3 text-sm text-muted hover:bg-subtle" onclick={() => (editing = null)}>取消</button>
              </div>
            </form>
          {:else}
            <div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
              <div class={['min-w-0 flex-1 text-sm break-words', !entry.enabled && 'text-muted']}>
                <p><span class="text-label">{index + 1}.</span> [{ACTIVITY_LABELS[entry.type]}] <strong class="break-words">{entry.text}</strong>
                  {#if entry.id === presence.currentId}<span class="ml-1 rounded-full bg-tint px-2 text-xs text-accent">顯示中</span>{/if}
                  {#if !entry.enabled}<span class="ml-1 rounded-full bg-subtle px-2 text-xs">停用</span>{/if}</p>
                {#if renderPresence(entry.text, presence.context) !== entry.text}<p class="text-xs text-label">預覽：{renderPresence(entry.text, presence.context)}</p>{/if}
                {#if entry.url}<p class="text-xs break-all text-label">{entry.url}</p>{/if}
              </div>
              <div class="flex flex-wrap gap-1">
                <button type="button" class="min-h-9 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy || !entry.enabled || entry.id === presence.currentId}
                  title={entry.enabled ? undefined : '這則狀態已停用，請先啟用再顯示。'} onclick={() => show(entry)}>立即顯示</button>
                <button type="button" class="min-h-9 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={() => startEdit(entry)}>編輯</button>
                <button type="button" class="min-h-9 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={() => toggleEntry(entry)}>{entry.enabled ? '停用' : '啟用'}</button>
                <button type="button" class="min-h-9 rounded-md px-3 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={() => { removeError = null; removeTarget = entry; }}>刪除</button>
              </div>
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}

  <h3 class="mt-6 mb-2 font-semibold">新增狀態</h3>
  {#if presence.entries.length >= PRESENCE_MAX_ENTRIES}
    <p class="text-sm text-muted">最多只能設定 {PRESENCE_MAX_ENTRIES} 則狀態。</p>
  {:else}
    <form onsubmit={submitAdd} class="rounded-md border border-line p-3">
      {@render entryFields(addForm, 'add')}
      <button type="submit" class="mt-3 min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={busy}>新增狀態</button>
    </form>
  {/if}
  <details class="mt-4 text-sm">
    <summary class="cursor-pointer text-link">動態變數說明（/presence help）</summary>
    <dl class="mt-2 grid grid-cols-[auto_1fr_auto] gap-x-4 gap-y-1">
      {#each Object.entries(PRESENCE_VARIABLES) as [name, description]}
        <dt class="font-mono">{`{${name}}`}</dt><dd>{description}</dd><dd class="text-label">目前：{presence.context[name] ?? 'N/A'}</dd>
      {/each}
    </dl>
    <p class="mt-2 text-xs text-label">不認得的變數會原樣顯示；代入後超過 {PRESENCE_TEXT_MAX} 字會截斷。</p>
  </details>
</section>

<ConfirmDialog open={Boolean(removeTarget)} title="刪除這則狀態？" confirmLabel="刪除" {busy} error={removeError}
  lines={removeTarget ? [`[${ACTIVITY_LABELS[removeTarget.type]}] ${removeTarget.text}`] : []}
  oncancel={() => (removeTarget = null)} onconfirm={removeEntry} />

<ConfirmDialog open={panelOpen} title="移除狀態固定面板？" confirmLabel="移除面板" busy={panelBusy} busyLabel="移除中…" error={panelError}
  lines={['會刪除 Bot 後台頻道裡的狀態面板訊息。之後要再用，請在 Bot 後台執行 /presence panel 建立。']}
  oncancel={() => (panelOpen = false)} onconfirm={removePanel} />
