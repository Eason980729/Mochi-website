<script lang="ts">
  /** /rating invite_text: the server's text on rating invites. Empty or the default text goes back to the default. */
  import { guardUnsaved, sendJson } from '../../../../lib/dashboard/client';
  import { RATING_INVITE_MAX, RATING_PLACEHOLDERS, type RatingInviteText } from '../../../../lib/dashboard/data';

  interface Props { url: string; initial: RatingInviteText }
  let { url, initial }: Props = $props();

  let saved = $state<RatingInviteText>(initial);
  let body = $state(initial.body ?? initial.default);
  let busy = $state(false);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  const id = $props.id();

  const current = $derived(saved.body ?? saved.default);
  const text = $derived(body.trim() || saved.default);
  const dirty = $derived(text !== current);
  const preview = $derived(text.replaceAll(RATING_PLACEHOLDERS.customer, '@客戶').replaceAll(RATING_PLACEHOLDERS.companions, '@陪玩一、@陪玩二'));
  $effect(() => guardUnsaved(() => dirty));

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !dirty) return;
    busy = true; message = null;
    const response = await sendJson<RatingInviteText>('POST', url, { body: text === saved.default ? null : text });
    busy = false;
    if (!response.ok) { message = { kind: 'error', text: response.errors.body ?? response.message }; return; }
    saved = response.data;
    body = saved.body ?? saved.default;
    message = { kind: 'success', text: saved.body === null ? '已恢復預設文字。' : '已更新邀請文字。' };
  }
</script>

<section aria-labelledby={`${id}-heading`} class="mb-6 rounded-lg border border-line bg-surface p-5 sm:p-6">
  <div class="mb-1 flex flex-wrap items-center gap-3">
    <h2 id={`${id}-heading`} class="text-lg font-semibold">邀請文字</h2>
    <span class="rounded-full bg-subtle px-2 text-xs text-muted">{saved.body === null ? '使用預設文字' : '已自訂'}</span>
  </div>
  <p class="mb-3 text-sm text-muted">客戶收到評分邀請時看到的說明，整個伺服器共用。新的邀請會使用這段文字；尚未完成的邀請會在下次更新時套用。</p>
  <form onsubmit={submit} class="text-sm">
    <label class="block">
      <span class="mb-1 block text-label">說明文字（最多 {RATING_INVITE_MAX} 字，清空就恢復預設）</span>
      <textarea bind:value={body} maxlength={RATING_INVITE_MAX} rows="4" aria-describedby={`${id}-help`}
        class="w-full rounded-md border border-control bg-surface px-3 py-2 text-base"></textarea>
    </label>
    <p id={`${id}-help`} class="mt-1 text-xs text-label">
      <code class="font-mono">{RATING_PLACEHOLDERS.customer}</code> 會換成客戶，<code class="font-mono">{RATING_PLACEHOLDERS.companions}</code> 會換成這次的陪玩。
    </p>
    {#if !text.includes(RATING_PLACEHOLDERS.customer)}
      <p class="mt-2 text-danger">文字裡沒有 <code class="font-mono">{RATING_PLACEHOLDERS.customer}</code>，發出邀請時不會通知客戶。</p>
    {/if}
    <div class="mt-3 rounded-md border border-line bg-subtle/50 px-3 py-2">
      <p class="mb-1 text-xs text-label">文字預覽（不會顯示 Discord 的粗體等格式）</p>
      <p class="break-words whitespace-pre-line">{preview}</p>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <button type="submit" class="min-h-10 rounded-md bg-button px-4 font-semibold text-button-text hover:opacity-90 disabled:opacity-40" disabled={busy || !dirty}>{busy ? '儲存中…' : '儲存'}</button>
      <button type="button" class="min-h-10 rounded-md px-3 text-muted hover:bg-subtle hover:text-ink disabled:opacity-40" disabled={busy || text === saved.default}
        onclick={() => { body = saved.default; message = null; }}>填入預設文字</button>
      <span role="status" aria-live="polite">{#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{:else if dirty}<span class="text-label">尚未儲存</span>{/if}</span>
    </div>
  </form>
</section>
