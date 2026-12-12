<script lang="ts">
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import Pager from '../data/Pager.svelte';
  import { formatTime, matches, pageOf, sendJson } from '../../../lib/dashboard/client';
  import { REACTION_EMOJI_MAX, REACTION_LABEL_MAX, REACTION_MAX_MAPPINGS, type ReactionPanel } from '../../../lib/dashboard/data';

  interface RoleChoice { id: string; name: string; color: number; manageable: boolean }
  interface Props {
    guildId: string;
    initial: ReactionPanel[];
    channels: { id: string; name: string }[];
    roles: RoleChoice[];
  }
  let { guildId, initial, channels, roles }: Props = $props();

  let panels = $state<ReactionPanel[]>(initial);
  let query = $state('');
  let page = $state(1);
  let busy = $state(false);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  /** Add form per panel, keyed by message ID. Panels are only created with /reaction panel, never here. */
  const blank = () => ({ emoji: '', roleId: '', label: '', errors: {} as Record<string, string> });
  let forms = $state(Object.fromEntries(initial.map((panel) => [panel.messageId, blank()])));
  let confirm = $state<{ title: string; lines: string[]; label: string; run: () => Promise<boolean> } | null>(null);
  let confirmError = $state<string | null>(null);

  const api = `/api/guilds/${guildId}/data/reaction/panels`;
  const channelName = (id: string) => channels.find((channel) => channel.id === id)?.name ?? '已刪除的頻道';
  const role = (id: string) => roles.find((item) => item.id === id);
  const hex = (color: number) => (color ? `#${color.toString(16).padStart(6, '0')}` : 'var(--site-control-border)');
  /** The bot stores the role mention when the label is left empty; show the role name instead. */
  const labelText = (label: string) => label.replace(/<@&(\d+)>/g, (_, id) => `@${role(id)?.name ?? '已刪除的身分組'}`);

  const filtered = $derived(panels.filter((panel) => matches(query, panel.title, panel.description, channelName(panel.channelId), panel.messageId,
    ...panel.mappings.flatMap((mapping) => [mapping.emoji, labelText(mapping.label), role(mapping.roleId)?.name]))));
  const shown = $derived(pageOf(filtered, page, 10));

  async function run(method: 'POST' | 'DELETE', path: string, body: unknown, success: string, formId?: string) {
    busy = true;
    message = null;
    const result = await sendJson<ReactionPanel[]>(method, `${api}${path}`, body);
    busy = false;
    if (result.ok) {
      panels = result.data;
      message = { kind: 'success', text: success };
      if (formId) forms[formId] = blank();
      return true;
    }
    if (formId) forms[formId].errors = result.errors;
    message = { kind: 'error', text: result.message };
    confirmError = result.message;
    return false;
  }

  function add(panel: ReactionPanel) {
    const form = forms[panel.messageId];
    form.errors = {};
    void run('POST', `/${panel.messageId}/mappings`, { emoji: form.emoji, roleId: form.roleId, label: form.label },
      `已在「${panel.title}」新增 ${form.emoji.trim()} 的綁定。`, panel.messageId);
  }
  function askRemove(panel: ReactionPanel, emoji: string) {
    confirmError = null;
    confirm = {
      title: `移除 ${emoji} 的綁定？`, label: '移除綁定',
      lines: [`「${panel.title}」上的 ${emoji} 不會再給予或移除身分組。已經拿到身分組的成員不受影響。`],
      run: () => run('DELETE', `/${panel.messageId}/mappings/${encodeURIComponent(emoji)}`, {}, `已移除 ${emoji} 的綁定。`),
    };
  }
  function askDelete(panel: ReactionPanel) {
    confirmError = null;
    confirm = {
      title: `刪除「${panel.title}」的面板設定？`, label: '刪除面板設定',
      lines: ['所有綁定會一起刪除，之後在這則訊息上加反應不會再給予或移除身分組。', 'Discord 上的面板訊息本身不會被刪除，需要的話請自行刪除。這個操作無法復原。'],
      run: () => run('DELETE', `/${panel.messageId}`, {}, `已刪除「${panel.title}」的面板設定。`),
    };
  }
</script>

<div class="space-y-4">
  <div class="flex flex-wrap items-center gap-3">
    <p class="mr-auto text-sm text-muted">共 {panels.length} 個面板。建立新面板請在頻道裡用 <code class="font-mono">/reaction panel</code>。</p>
    <label class="w-full sm:w-64">
      <span class="sr-only">搜尋面板</span>
      <input type="search" bind:value={query} oninput={() => (page = 1)} placeholder="搜尋標題、頻道、身分組、emoji"
        class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
    </label>
  </div>
  <p class="min-h-6 text-sm" role="status" aria-live="polite">
    {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
  </p>

  {#each shown.items as panel (panel.messageId)}
    {@const form = forms[panel.messageId]}
    {@const full = panel.mappings.length >= REACTION_MAX_MAPPINGS}
    <section class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby={`panel-${panel.messageId}`}>
      <div class="mb-4 flex flex-wrap items-start gap-x-4 gap-y-2">
        <div class="mr-auto min-w-0">
          <h2 id={`panel-${panel.messageId}`} class="text-lg font-semibold">{panel.title}</h2>
          {#if panel.description}<p class="mt-1 text-sm text-muted">{panel.description}</p>{/if}
          <p class="mt-1 text-xs text-label">#{channelName(panel.channelId)}・訊息 ID <span class="font-mono">{panel.messageId}</span>・建立於 {formatTime(panel.createdAt)}</p>
        </div>
        <button type="button" class="min-h-10 rounded-md px-3 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={busy}
          onclick={() => askDelete(panel)}>刪除面板設定</button>
      </div>

      {#if panel.mappings.length}
        <div class="overflow-x-auto rounded-md border border-line">
          <table class="w-full min-w-[28rem] text-sm">
            <caption class="sr-only">「{panel.title}」的綁定</caption>
            <thead class="bg-subtle text-left"><tr>
              <th scope="col" class="w-24 px-3 py-2 font-semibold">Emoji</th>
              <th scope="col" class="px-3 py-2 font-semibold">身分組</th>
              <th scope="col" class="px-3 py-2 font-semibold">顯示文字</th>
              <th scope="col" class="w-20 px-3 py-2"><span class="sr-only">操作</span></th>
            </tr></thead>
            <tbody>
              {#each panel.mappings as mapping (mapping.emoji)}
                {@const item = role(mapping.roleId)}
                <tr class="border-t border-line">
                  <td class="px-3 py-2 font-mono break-all">{mapping.emoji}</td>
                  <td class="px-3 py-2"><span class="inline-flex items-center gap-2"><span class="size-3 rounded-full" style={`background:${hex(item?.color ?? 0)}`} aria-hidden="true"></span>{item?.name ?? '已刪除的身分組'}</span></td>
                  <td class="px-3 py-2 text-muted">{labelText(mapping.label)}</td>
                  <td class="px-3 py-2 text-right">
                    <button type="button" class="min-h-9 rounded-md px-2 text-danger hover:bg-subtle disabled:opacity-40" disabled={busy}
                      aria-label={`移除 ${mapping.emoji} 的綁定`} onclick={() => askRemove(panel, mapping.emoji)}>移除</button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="rounded-md border border-dashed border-line px-3 py-4 text-sm text-muted">這個面板還沒有綁定身分組。</p>
      {/if}

      <form class="mt-4 grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start" onsubmit={(event) => { event.preventDefault(); add(panel); }}>
        <label class="text-sm">
          <span class="mb-1 block text-label">Emoji</span>
          <input type="text" bind:value={form.emoji} maxlength={REACTION_EMOJI_MAX} required placeholder="🎮" aria-invalid={Boolean(form.errors.emoji) || undefined}
            class="min-h-10 w-full rounded-md border border-control bg-surface px-3" />
          {#if form.errors.emoji}<span class="mt-1 block text-danger">{form.errors.emoji}</span>{/if}
        </label>
        <label class="text-sm">
          <span class="mb-1 block text-label">身分組</span>
          <select bind:value={form.roleId} required aria-invalid={Boolean(form.errors.roleId) || undefined}
            class="min-h-10 w-full rounded-md border border-control bg-surface px-3">
            <option value="" disabled>請選擇</option>
            {#each roles as item (item.id)}
              <option value={item.id} disabled={!item.manageable}>{item.name}{item.manageable ? '' : '（Mochi 無法給予）'}</option>
            {/each}
          </select>
          {#if form.errors.roleId}<span class="mt-1 block text-danger">{form.errors.roleId}</span>{/if}
        </label>
        <label class="text-sm">
          <span class="mb-1 block text-label">顯示文字（可留空）</span>
          <input type="text" bind:value={form.label} maxlength={REACTION_LABEL_MAX} placeholder="留空時顯示身分組"
            class="min-h-10 w-full rounded-md border border-control bg-surface px-3" />
          {#if form.errors.label}<span class="mt-1 block text-danger">{form.errors.label}</span>{/if}
        </label>
        <button type="submit" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40 sm:mt-6"
          disabled={busy || (full && !panel.mappings.some((mapping) => mapping.emoji === form.emoji.trim()))}>新增綁定</button>
        <p class="text-xs text-label sm:col-span-4">
          對應指令 <code class="font-mono">/reaction add</code>：Mochi 會在面板加上這個反應並更新面板；同一個 emoji 再新增一次會改成新的身分組。
          {#if full}一則訊息最多 {REACTION_MAX_MAPPINGS} 種反應，這個面板已滿。{/if}
        </p>
      </form>
    </section>
  {:else}
    <p class="rounded-lg border border-dashed border-line bg-surface px-4 py-8 text-center text-muted">
      {panels.length ? `找不到符合「${query}」的面板。` : '還沒有反應身分組面板。請在頻道裡用 /reaction panel 建立。'}
    </p>
  {/each}
  <Pager page={shown.page} pages={shown.pages} total={shown.total} label="面板" onchange={(next) => (page = next)} />
</div>

<ConfirmDialog open={Boolean(confirm)} title={confirm?.title ?? ''} lines={confirm?.lines ?? []} confirmLabel={confirm?.label ?? ''}
  {busy} error={confirmError} oncancel={() => (confirm = null)}
  onconfirm={async () => { if (confirm && (await confirm.run())) confirm = null; }} />
