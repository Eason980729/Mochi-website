<script lang="ts">
  import { onMount } from 'svelte';
  import SaveBar from './SaveBar.svelte';
  import { guardUnsaved, patchJson, sameValue } from '../../../lib/dashboard/client';

  type Logs = { logChannelId: string | null; logEvents: string[] };
  type ChannelGroup = { label: string | null; channels: { id: string; name: string }[] };
  type EventGroup = { label: string; events: { value: string; label: string }[] };
  interface Props { guildId: string; initial: Logs; channelGroups: ChannelGroup[]; eventGroups: EventGroup[] }
  let { guildId, initial, channelGroups, eventGroups }: Props = $props();

  const normalize = (logs: Logs) => ({ logChannelId: logs.logChannelId, logEvents: [...logs.logEvents].sort() });
  let saved = $state<Logs>(normalize(initial));
  let channel = $state(initial.logChannelId ?? '');
  let events = $state<string[]>([...initial.logEvents]);
  let saving = $state(false);
  let errors = $state<Record<string, string>>({});
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);

  const current = $derived(normalize({ logChannelId: channel || null, logEvents: events }));
  const dirty = $derived(!sameValue(current, saved));

  onMount(() => guardUnsaved(() => dirty));

  function toggleEvent(value: string) {
    events = events.includes(value) ? events.filter((item) => item !== value) : [...events, value];
    message = null;
  }
  function setGroup(group: EventGroup, on: boolean) {
    const values = group.events.map((event) => event.value);
    events = on ? [...new Set([...events, ...values])] : events.filter((item) => !values.includes(item));
    message = null;
  }
  async function save() {
    if (current.logEvents.length && !current.logChannelId) {
      errors = { logChannelId: '要記錄事件，請先選擇日誌頻道。' };
      message = { kind: 'error', text: '有些設定需要修正。' };
      return;
    }
    saving = true;
    message = null;
    const result = await patchJson<Logs>(`/api/guilds/${guildId}/settings`, current);
    saving = false;
    if (result.ok) {
      saved = normalize(result.data);
      channel = saved.logChannelId ?? '';
      events = [...saved.logEvents];
      errors = {};
      message = { kind: 'success', text: '已儲存。' };
    } else {
      errors = result.errors;
      message = { kind: 'error', text: result.message };
    }
  }
  function reset() {
    channel = saved.logChannelId ?? '';
    events = [...saved.logEvents];
    errors = {};
    message = null;
  }
</script>

<div class="space-y-6">
  <section class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <h2 class="mb-1 text-xl">日誌頻道</h2>
    <p class="mb-4 text-sm text-muted">Mochi 會把下方勾選的事件記錄到這個頻道。請確認 Mochi 在該頻道有發送訊息的權限。</p>
    <label class="mb-1 block text-sm font-semibold" for="log-channel">頻道</label>
    <select id="log-channel" bind:value={channel} onchange={() => { message = null; errors = { ...errors, logChannelId: '' }; }}
      aria-invalid={Boolean(errors.logChannelId)} class="min-h-11 w-full max-w-sm rounded-md border border-control bg-surface px-3">
      <option value="">不記錄（未選擇）</option>
      {#each channelGroups as group}
        {#if group.label}
          <optgroup label={group.label}>{#each group.channels as item}<option value={item.id}># {item.name}</option>{/each}</optgroup>
        {:else}
          {#each group.channels as item}<option value={item.id}># {item.name}</option>{/each}
        {/if}
      {/each}
    </select>
    {#if errors.logChannelId}<p class="mt-1 text-sm text-danger">{errors.logChannelId}</p>{/if}
  </section>

  <section class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <h2 class="mb-1 text-xl">要記錄的事件</h2>
    <p class="mb-4 text-sm text-muted">已選 {events.length} 項</p>
    <div class="grid gap-6 md:grid-cols-2">
      {#each eventGroups as group}
        {@const all = group.events.every((event) => events.includes(event.value))}
        <fieldset>
          <div class="mb-2 flex items-center justify-between gap-2">
            <legend class="text-sm font-semibold">{group.label}</legend>
            <button type="button" class="min-h-9 rounded px-2 text-xs text-link hover:bg-subtle" onclick={() => setGroup(group, !all)}>
              {all ? '全部取消' : '全選'}<span class="sr-only">（{group.label}）</span>
            </button>
          </div>
          <ul class="space-y-1">
            {#each group.events as event}
              <li>
                <label class="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-subtle">
                  <input type="checkbox" class="size-4 accent-[var(--site-accent)]" checked={events.includes(event.value)} onchange={() => toggleEvent(event.value)} />
                  <span>{event.label}</span>
                </label>
              </li>
            {/each}
          </ul>
        </fieldset>
      {/each}
    </div>
    {#if errors.logEvents}<p class="mt-3 text-sm text-danger">{errors.logEvents}</p>{/if}
  </section>
</div>

<SaveBar {dirty} {saving} {message} onsave={save} onreset={reset} />
