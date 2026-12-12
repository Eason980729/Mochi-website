<script lang="ts">
  /** 功能綁定 (/scope): which guilds each Optional / Custom command is synced to. */
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import { getJson, sendJson } from '../../../lib/dashboard/client';
  import {
    SCOPE_ORDER, SCOPE_POLICIES, waitText,
    type ScopeAction, type ScopeOverview, type ScopeResult, type ScopeTarget,
  } from '../../../lib/dashboard/owner';

  interface Props {
    initial: ScopeOverview;
    /** Dashboard names of the features, by command (e.g. ai → AI 聊天). */
    names: Record<string, string>;
  }
  let { initial, names }: Props = $props();

  const api = '/api/owner/scope';
  let overview = $state<ScopeOverview>(initial);
  let openId = $state<string | null>(null);
  let draft = $state<string[]>([]);
  let confirm = $state<{ action: ScopeAction; guildIds: string[]; title: string; lines: string[]; label: string } | null>(null);
  let busy = $state(false);
  let confirmError = $state<string | null>(null);
  let result = $state<{ identifier: string; kind: 'success' | 'warning' | 'error'; lines: string[] } | null>(null);

  const guildName = (id: string) => overview.guilds.find((guild) => guild.id === id)?.name ?? null;
  const label = (id: string) => (guildName(id) ? `${guildName(id)}（${id}）` : `${id}（Bot 已不在）`);
  const summary = (target: ScopeTarget) => {
    const policy = SCOPE_POLICIES[target.category];
    if (!policy.bindable) return target.category === 'global' ? '所有伺服器' : '只在 Bot 後台';
    if (!target.guildIds.length) return '未綁定';
    return policy.maxGuilds === 1 ? (guildName(target.guildIds[0]) ?? `${target.guildIds[0]}（Bot 已不在）`) : `${target.guildIds.length} 個伺服器`;
  };
  const grouped = $derived(SCOPE_ORDER.map((category) => ({
    category, targets: overview.targets.filter((target) => target.category === category).sort((a, b) => a.identifier.localeCompare(b.identifier)),
  })));

  function open(target: ScopeTarget) {
    if (openId === target.identifier) { openId = null; return; }
    openId = target.identifier;
    draft = [...target.guildIds];
    if (result?.identifier !== target.identifier) result = null;
  }
  function toggle(target: ScopeTarget, id: string, checked: boolean) {
    if (SCOPE_POLICIES[target.category].maxGuilds === 1) draft = checked ? [id] : [];
    else draft = checked ? [...draft, id] : draft.filter((item) => item !== id);
  }

  /** The command action that matches the change: only additions → 追加, only removals → 移除, otherwise 設定. */
  function save(target: ScopeTarget) {
    const added = draft.filter((id) => !target.guildIds.includes(id));
    const removed = target.guildIds.filter((id) => !draft.includes(id));
    const custom = SCOPE_POLICIES[target.category].maxGuilds === 1;
    const action: ScopeAction = custom || (added.length && removed.length) ? 'set' : added.length ? 'add' : 'remove';
    const guildIds = action === 'set' ? draft : action === 'add' ? added : removed;
    confirm = {
      action, guildIds, label: '儲存並同步',
      title: `更新 ${target.displayName} 的綁定？`,
      lines: [
        ...(added.length ? [`新增：${added.map(label).join('、')}`] : []),
        ...(removed.length ? [`移除：${removed.map(label).join('、')}（這些伺服器將看不到 ${target.displayName}）`] : []),
        '儲存後會立即同步斜線指令。Discord 有每日同步次數限制，請確認一次改完再儲存。',
      ],
    };
    confirmError = null;
  }
  function clearAll(target: ScopeTarget) {
    confirm = {
      action: 'clear', guildIds: [], label: '解除全部並同步',
      title: `解除 ${target.displayName} 的全部綁定？`,
      lines: [`會移除 ${target.guildIds.length} 個伺服器的綁定：${target.guildIds.map(label).join('、')}。這些伺服器將看不到 ${target.displayName}。`, '儲存後會立即同步斜線指令。'],
    };
    confirmError = null;
  }

  async function run() {
    const target = overview.targets.find((item) => item.identifier === openId);
    if (!confirm || !target) return;
    busy = true; confirmError = null;
    const response = await sendJson<ScopeResult>('PUT', `${api}/${target.identifier}`, { action: confirm.action, guildIds: confirm.guildIds });
    busy = false;
    const data = response.ok ? response.data : response.savedScope;
    if (!response.ok && !data) {
      confirmError = Object.values(response.errors)[0] ?? response.message;
      return;
    }
    if (!data) return;
    confirm = null;
    overview.targets = overview.targets.map((item) => (item.identifier === data.target.identifier ? data.target : item));
    draft = [...data.target.guildIds];
    const bound = data.target.guildIds.length ? data.target.guildIds.map(label).join('、') : '尚未綁定';
    if (data.unchanged) { result = { identifier: target.identifier, kind: 'success', lines: [`${target.displayName} 範圍沒有變更：${bound}`] }; return; }
    const sync = data.sync;
    const lines = [`已設定 ${target.displayName}：${bound}`];
    let kind: 'success' | 'warning' | 'error' = 'success';
    if (!response.ok && response.rateLimited) {
      kind = 'error';
      lines.push(response.message);
    } else if (!response.ok || sync?.error) {
      // 502: the global sync failed for another reason (Discord unreachable, an HTTP error).
      kind = 'error';
      lines.push(`設定已寫入，但同步失敗${sync?.error ? `：${sync.error}` : ''}。請重啟 bot 或稍後再試。`);
    } else if (sync?.rateLimited) {
      kind = 'error';
      lines.push(`設定已寫入，但 Discord 限制了斜線指令的同步次數，指令清單還沒更新。${sync.retryAfter ? `請在 ${waitText(sync.retryAfter)}後` : '請稍後'}按「重新同步」，或重啟 bot。`);
    } else if (sync) {
      lines.push(`全域同步 root command：${sync.rootCommands}`);
    }
    if (sync?.failedGuilds.length) {
      if (kind === 'success') kind = 'warning';
      lines.push('部分伺服器同步失敗：', ...sync.failedGuilds.slice(0, 10).map((item) => `${label(item.guildId)}｜${item.rateLimited ? `Discord 限流${item.retryAfter ? `，${waitText(item.retryAfter)}後可再試` : ''}` : item.error}`));
    }
    const skipped = sync?.skippedGuilds ?? [];
    if (skipped.length) {
      if (kind === 'success') kind = 'warning';
      lines.push(`以下 ${skipped.length} 個伺服器沒有嘗試同步，指令清單還沒更新：`, ...skipped.slice(0, 10).map(label),
        ...(skipped.length > 10 ? [`…還有 ${skipped.length - 10} 個`] : []));
    }
    result = { identifier: target.identifier, kind, lines };
  }

  async function reload() {
    const response = await getJson<ScopeOverview>(api);
    if (response.ok) overview = response.data;
  }
</script>

<div class="mb-6 rounded-lg border border-line bg-subtle px-4 py-3 text-sm" role="note">
  <p class="font-semibold">每次儲存都會同步斜線指令</p>
  <p class="text-muted">Discord 對同步斜線指令有每日次數限制，請把一個功能要綁的伺服器一次改完再儲存。被限制時設定仍會寫入，但指令清單要等限制解除後重新同步才會更新。</p>
</div>

{#each grouped as group (group.category)}
  <section class="mb-6" aria-labelledby={`scope-${group.category}`}>
    <h2 id={`scope-${group.category}`} class="mb-1 text-lg font-semibold">{SCOPE_POLICIES[group.category].label}</h2>
    <p class="mb-2 text-xs text-label">
      {group.category === 'global' ? '所有伺服器都能用，只能查看。' : group.category === 'owner' ? '只在 Bot 後台給擁有者用，只能查看。'
        : group.category === 'optional' ? '可以綁定多個伺服器。' : '最多綁定 1 個伺服器。'}
    </p>
    <ul class="divide-y divide-line rounded-lg border border-line bg-surface">
      {#each group.targets as target (target.identifier)}
        {@const bindable = SCOPE_POLICIES[target.category].bindable}
        {@const custom = SCOPE_POLICIES[target.category].maxGuilds === 1}
        <li>
          <button type="button" class="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left hover:bg-subtle disabled:cursor-default disabled:hover:bg-transparent"
            aria-expanded={bindable ? openId === target.identifier : undefined} disabled={!bindable} onclick={() => open(target)}>
            <span class="font-mono text-sm font-semibold">{target.displayName}</span>
            {#if names[target.identifier]}<span class="text-sm text-muted">{names[target.identifier]}</span>{/if}
            <span class="ml-auto text-sm">{summary(target)}</span>
            {#if target.guildIds.some((id) => !guildName(id))}<span class="rounded-full bg-tint px-2 text-xs text-danger">有 Bot 已離開的伺服器</span>{/if}
          </button>
          {#if bindable && openId === target.identifier}
            <div class="border-t border-line px-4 py-4">
              <p class="mb-3 text-xs text-label">模組 <code class="font-mono">{target.module}</code>・對應指令 <code class="font-mono">/scope feature:{target.identifier}</code></p>
              <fieldset>
                <legend class="mb-2 text-sm font-semibold">{custom ? '選擇要綁定的伺服器（最多 1 個）' : '勾選要綁定的伺服器'}</legend>
                <ul class="grid gap-1 sm:grid-cols-2">
                  {#each overview.guilds as guild (guild.id)}
                    <li><label class="flex min-h-10 items-center gap-2 rounded-md px-2 hover:bg-subtle">
                      <input type={custom ? 'radio' : 'checkbox'} name={`scope-${target.identifier}`} checked={draft.includes(guild.id)}
                        onchange={(event) => toggle(target, guild.id, event.currentTarget.checked)} />
                      <span>{guild.name}</span><span class="text-xs text-label">{guild.memberCount === null ? '人數未知' : `${guild.memberCount} 人`}・{guild.id}</span>
                    </label></li>
                  {/each}
                  {#each target.guildIds.filter((id) => !guildName(id)) as id (id)}
                    <li><label class="flex min-h-10 items-center gap-2 rounded-md px-2 hover:bg-subtle">
                      <input type="checkbox" checked={draft.includes(id)} onchange={(event) => toggle(target, id, event.currentTarget.checked)} />
                      <span class="font-mono text-sm">{id}</span><span class="text-xs text-danger">Bot 已不在，請取消勾選後儲存</span>
                    </label></li>
                  {/each}
                </ul>
              </fieldset>
              {#if custom}<button type="button" class="mt-1 min-h-9 rounded-md px-2 text-sm text-muted hover:bg-subtle" onclick={() => (draft = [])}>清除選擇</button>{/if}
              <div class="mt-3 flex flex-wrap gap-2">
                <button type="button" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40"
                  disabled={busy || (draft.length === target.guildIds.length && draft.every((id) => target.guildIds.includes(id)))} onclick={() => save(target)}>儲存…</button>
                {#if result?.identifier === target.identifier && result.kind === 'error' && result.lines.some((line) => line.startsWith('設定已寫入'))}
                  <button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy}
                    onclick={() => { confirm = { action: 'set', guildIds: target.guildIds, label: '重新同步', title: `重新同步 ${target.displayName}？`, lines: ['用目前的綁定再執行一次 /scope 設定，重新同步斜線指令。'] }; confirmError = null; }}>重新同步…</button>
                {/if}
                {#if target.guildIds.length}
                  <button type="button" class="min-h-10 rounded-md px-4 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={() => clearAll(target)}>解除全部…</button>
                {/if}
              </div>
              {#if result?.identifier === target.identifier}
                <div role="status" class={['mt-3 rounded-md px-3 py-2 text-sm', result.kind === 'success' ? 'bg-tint' : 'border border-danger/40']}>
                  {#each result.lines as line}<p class={result.kind === 'error' && line.startsWith('設定已寫入') ? 'font-semibold text-danger' : ''}>{line}</p>{/each}
                </div>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/each}

<button type="button" class="min-h-10 rounded-md border border-control px-4 text-sm hover:bg-subtle" onclick={reload}>重新讀取</button>

<ConfirmDialog open={Boolean(confirm)} tone={confirm?.action === 'clear' ? 'danger' : 'default'} title={confirm?.title ?? ''} lines={confirm?.lines ?? []}
  confirmLabel={confirm?.label ?? ''} {busy} busyLabel="同步中…" error={confirmError} oncancel={() => (confirm = null)} onconfirm={run} />
