<script lang="ts">
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import Pager from '../data/Pager.svelte';
  import { formatTime, matches, pageOf, sendJson } from '../../../lib/dashboard/client';
  import { LIVE_NAME_MAX, LIVE_PLATFORMS, LIVE_URL_MAX, type LiveActionResult, type LiveData, type LiveStreamer } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    initial: LiveData;
    channels: { id: string; name: string }[];
    settingsUrl: string;
  }
  let { guildId, initial, channels, settingsUrl }: Props = $props();

  let data = $state<LiveData>(initial);
  let query = $state('');
  let page = $state(1);
  /** Streamer ID (or "add") while its request runs. */
  let pending = $state<number | 'add' | null>(null);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  let form = $state({ platform: 'YouTube', name: '', url: '' });
  let errors = $state<Record<string, string>>({});
  let confirm = $state<LiveStreamer | null>(null);
  let confirmError = $state<string | null>(null);

  const api = `/api/guilds/${guildId}/data/live/streamers`;
  const channelName = $derived(data.channelId ? `#${channels.find((channel) => channel.id === data.channelId)?.name ?? '已刪除的頻道'}` : null);
  const filtered = $derived(data.streamers.filter((item) => matches(query, item.name, item.platform, item.url, item.lastTitle)));
  const shown = $derived(pageOf(filtered, page, 15));

  async function add(event: SubmitEvent) {
    event.preventDefault();
    pending = 'add'; message = null; errors = {};
    const result = await sendJson<LiveData>('POST', api, form);
    pending = null;
    if (result.ok) {
      data = result.data;
      message = { kind: 'success', text: `已新增「${form.name.trim()}」。` };
      form = { platform: form.platform, name: '', url: '' };
    } else {
      errors = result.errors;
      message = { kind: 'error', text: result.message };
    }
  }

  /** /live test or /live notify: the bot checks the platform, so this can take a few seconds. */
  async function act(streamer: LiveStreamer, action: 'check' | 'notify') {
    pending = streamer.id; message = null;
    const result = await sendJson<LiveActionResult>('POST', `${api}/${streamer.id}/${action}`);
    pending = null;
    if (result.ok) {
      data = result.data.data;
      message = { kind: 'success', text: result.data.message };
    } else {
      message = { kind: 'error', text: result.message };
    }
  }

  async function remove() {
    if (!confirm) return;
    const streamer = confirm;
    pending = streamer.id; confirmError = null;
    const result = await sendJson<LiveData>('DELETE', `${api}/${streamer.id}`);
    pending = null;
    if (result.ok) {
      data = result.data;
      message = { kind: 'success', text: `已移除「${streamer.name}」。` };
      confirm = null;
    } else {
      confirmError = result.message;
    }
  }
</script>

<div class="space-y-6">
  <section aria-labelledby="live-add" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <h2 id="live-add" class="mb-1 text-lg font-semibold">新增主播</h2>
    <p class="mb-4 text-sm text-muted">
      對應指令 <code class="font-mono">/live add</code>。通知會發到
      {#if channelName}<strong class="text-ink">{channelName}</strong>{:else}<span class="text-danger">尚未設定的通知頻道</span>，請先到<a href={settingsUrl} class="text-link underline underline-offset-2">設定</a>選擇{/if}。
    </p>
    <form class="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-start" onsubmit={add}>
      <label class="text-sm">
        <span class="mb-1 block text-label">平台</span>
        <select bind:value={form.platform} class="min-h-10 w-full rounded-md border border-control bg-surface px-3">
          {#each LIVE_PLATFORMS as platform}<option value={platform}>{platform}</option>{/each}
        </select>
      </label>
      <label class="text-sm">
        <span class="mb-1 block text-label">主播名稱</span>
        <input type="text" bind:value={form.name} required maxlength={LIVE_NAME_MAX} aria-invalid={Boolean(errors.name) || undefined}
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3" />
        {#if errors.name}<span class="mt-1 block text-danger">{errors.name}</span>{/if}
      </label>
      <label class="text-sm">
        <span class="mb-1 block text-label">直播頁或頻道網址</span>
        <input type="url" bind:value={form.url} required maxlength={LIVE_URL_MAX} placeholder="https://www.youtube.com/@頻道/live"
          aria-invalid={Boolean(errors.url) || undefined} class="min-h-10 w-full rounded-md border border-control bg-surface px-3" />
        {#if errors.url}<span class="mt-1 block text-danger">{errors.url}</span>{/if}
      </label>
      <button type="submit" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40 sm:mt-6"
        disabled={pending !== null}>{pending === 'add' ? '新增中…' : '新增'}</button>
    </form>
  </section>

  <section aria-labelledby="live-list" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h2 id="live-list" class="mr-auto text-lg font-semibold">主播清單</h2>
      <label class="w-full sm:w-64">
        <span class="sr-only">搜尋主播</span>
        <input type="search" bind:value={query} oninput={() => (page = 1)} placeholder="搜尋名稱、平台、網址"
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
      </label>
    </div>
    <p class="mb-3 min-h-6 text-sm" role="status" aria-live="polite">
      {#if pending !== null && pending !== 'add'}<span class="text-muted">Mochi 正在檢查直播平台…</span>
      {:else if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
    </p>
    <ul class="divide-y divide-line">
      {#each shown.items as streamer (streamer.id)}
        <li class="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
          <div class="mr-auto min-w-0">
            <p class="flex flex-wrap items-center gap-2">
              <span class="font-semibold">{streamer.name}</span>
              <span class="rounded border border-line px-1.5 text-xs text-label">{streamer.platform}</span>
              <span class={['rounded-full px-2 text-xs', streamer.isLive ? 'bg-tint text-accent' : 'bg-subtle text-muted']}>{streamer.isLive ? '直播中' : '未直播'}</span>
            </p>
            <a href={streamer.url} target="_blank" rel="noopener noreferrer" class="block truncate text-sm text-link underline underline-offset-2">{streamer.url}</a>
            {#if streamer.isLive && streamer.lastTitle}<p class="text-sm text-muted">{streamer.lastTitle}</p>{/if}
            <p class="text-xs text-label">上次檢查：{formatTime(streamer.lastCheckedAt)}{#if streamer.lastError}<span class="text-danger">・{streamer.lastError}</span>{/if}</p>
          </div>
          <div class="flex flex-wrap gap-1">
            <button type="button" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={pending !== null}
              onclick={() => act(streamer, 'check')} title="/live test">{pending === streamer.id ? '檢查中…' : '立即檢查'}</button>
            <button type="button" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={pending !== null || !data.channelId}
              onclick={() => act(streamer, 'notify')} title="/live notify：直播中才會發送">補發通知</button>
            <button type="button" class="min-h-10 rounded-md px-3 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={pending !== null}
              onclick={() => { confirmError = null; confirm = streamer; }}>移除</button>
          </div>
        </li>
      {:else}
        <li class="py-6 text-center text-muted">{data.streamers.length ? `找不到符合「${query}」的主播。` : '還沒有加入主播。'}</li>
      {/each}
    </ul>
    <Pager page={shown.page} pages={shown.pages} total={shown.total} label="主播" onchange={(next) => (page = next)} />
    <p class="mt-3 text-xs text-label">立即檢查＝<code class="font-mono">/live test</code>；補發通知＝<code class="font-mono">/live notify</code>，只有直播中才會發到通知頻道。</p>
  </section>
</div>

<ConfirmDialog open={Boolean(confirm)} title={`移除「${confirm?.name ?? ''}」？`} confirmLabel="移除主播"
  lines={['之後不會再檢查這位主播，也不會發送開台通知。對應指令 /live remove。']}
  busy={pending !== null} error={confirmError} oncancel={() => (confirm = null)} onconfirm={remove} />
