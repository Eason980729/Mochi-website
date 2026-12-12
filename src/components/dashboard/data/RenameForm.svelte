<script lang="ts">
  /**
   * Rename a ticket channel. The bot adds the ticket number itself, so `preview` shows the final
   * name as the command would make it. Discord allows about 2 renames per channel per 10 minutes.
   */
  import { CHANNEL_NAME_MAX } from '../../../lib/dashboard/data';

  interface Props {
    /** For the label, e.g. "#00012". */
    ticket: string;
    current: string;
    preview: (label: string) => string;
    command: string;
    onsubmit: (label: string) => Promise<{ ok: true } | { ok: false; message: string; rateLimited?: boolean }>;
    oncancel: () => void;
  }
  let { ticket, current, preview, command, onsubmit, oncancel }: Props = $props();

  let label = $state('');
  let busy = $state(false);
  let error = $state<{ text: string; rateLimited: boolean } | null>(null);
  const next = $derived(label.trim() ? preview(label) : null);
  const id = $props.id();

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!next || busy) return;
    busy = true; error = null;
    const result = await onsubmit(label);
    busy = false;
    if (!result.ok) error = { text: result.message, rateLimited: Boolean(result.rateLimited) };
  }
</script>

<form class="mt-3 rounded-md border border-line bg-subtle/50 p-3 text-sm" onsubmit={submit}>
  <label for={`${id}-name`} class="mb-1 block font-semibold">重新命名 {ticket} 的頻道</label>
  <p class="mb-2 text-xs text-label">目前：<span class="font-mono">{current}</span>。只要輸入名稱，客服單號會自動加上。</p>
  <div class="flex flex-wrap gap-2">
    <input id={`${id}-name`} type="text" bind:value={label} required maxlength={CHANNEL_NAME_MAX} autocomplete="off"
      aria-describedby={`${id}-preview ${id}-limit`} aria-invalid={Boolean(error) || undefined}
      class="min-h-10 min-w-0 flex-1 rounded-md border border-control bg-surface px-3" />
    <button type="submit" class="min-h-10 rounded-md bg-button px-4 font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={!next || busy}>{busy ? '改名中…' : '改名'}</button>
    <button type="button" class="min-h-10 rounded-md px-3 text-muted hover:bg-subtle hover:text-ink disabled:opacity-40" disabled={busy} onclick={oncancel}>取消</button>
  </div>
  <p id={`${id}-preview`} class="mt-2 min-h-5 text-xs text-muted" aria-live="polite">{#if next}改名後：<span class="font-mono text-ink">{next}</span>{/if}</p>
  {#if error}
    <p class="mt-2 rounded-md border px-3 py-2 text-danger {error.rateLimited ? 'border-danger/40' : 'border-transparent px-0 py-0'}" role="alert">
      {#if error.rateLimited}<strong class="block">改名次數已達 Discord 上限</strong>{/if}{error.text}
    </p>
  {/if}
  <p id={`${id}-limit`} class="mt-2 text-xs text-label">對應指令 <code class="font-mono">{command}</code>。Discord 限制同一個頻道約 10 分鐘內只能改名 2 次。</p>
</form>
