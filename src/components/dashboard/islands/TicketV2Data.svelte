<script lang="ts">
  /** 客服單 (/ticket-v2): panel buttons and ticket records. Independent of ticket v1. */
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import Pager from '../data/Pager.svelte';
  import RenameForm from '../data/RenameForm.svelte';
  import { downloadFile, formatTime, getJson, sendJson, ticketId } from '../../../lib/dashboard/client';
  import {
    TICKET_V2_BUTTON_NAME_MAX, TICKET_V2_FIELD_NAME_MAX, TICKET_V2_MAX_BUTTONS, TICKET_V2_MAX_FIELDS, TICKET_V2_MODES, TICKET_V2_STYLES,
    ticketV2ChannelName, type Page, type RenameResult, type TicketV2, type TicketV2Button, type TicketV2Buttons, type TicketV2RoleResult, type TicketV2Style,
  } from '../../../lib/dashboard/data';

  interface Props {
    guildId: string;
    /** Only on the manage tab. */
    initialButtons: TicketV2Buttons | null;
    initialTickets: Page<TicketV2>;
    roles: { id: string; name: string; color: number }[];
    /** manage: open tickets with actions; data: every ticket, to look up and download. */
    mode: 'manage' | 'data';
    manageUrl: string;
  }
  let { guildId, initialButtons, initialTickets, roles, mode, manageUrl }: Props = $props();

  const api = `/api/guilds/${guildId}/data/ticket-v2`;
  let view = $state<'buttons' | 'tickets'>(mode === 'manage' ? 'buttons' : 'tickets');
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);
  let busy = $state(false);
  let confirm = $state<{ title: string; lines: string[]; label: string; busyLabel?: string; run: () => Promise<boolean> } | null>(null);
  let confirmError = $state<string | null>(null);

  // ---- buttons ----
  let panel = $state<TicketV2Buttons>(initialButtons ?? { panelPosted: false, buttons: [] });
  let addForm = $state({ name: '', mode: 'direct', style: 'secondary', errors: {} as Record<string, string> });
  let fieldInputs = $state<Record<number, string>>({});
  let roleInputs = $state<Record<number, string>>({});
  const roleName = (id: string) => roles.find((role) => role.id === id)?.name ?? '已刪除的身分組';
  const hex = (id: string) => { const color = roles.find((role) => role.id === id)?.color ?? 0; return color ? `#${color.toString(16).padStart(6, '0')}` : 'var(--site-control-border)'; };
  const swatch: Record<TicketV2Style, string> = { primary: '#5865F2', secondary: '#4E5058', success: '#248046', danger: '#DA373C' };

  async function write<T>(method: 'POST' | 'DELETE', path: string, body: unknown, apply: (data: T) => string) {
    busy = true; message = null; confirmError = null;
    const response = await sendJson<T>(method, `${api}${path}`, body);
    busy = false;
    if (response.ok) { message = { kind: 'success', text: apply(response.data) }; return { ok: true as const, errors: {} }; }
    message = { kind: 'error', text: response.message };
    confirmError = response.message;
    return { ok: false as const, errors: response.errors };
  }
  const setButtons = (text: string) => (data: TicketV2Buttons) => { panel = data; return text; };
  const setRoles = (data: TicketV2RoleResult) => { panel = data.data; return data.message; };

  async function addButton(event: SubmitEvent) {
    event.preventDefault();
    const name = addForm.name.trim();
    const result = await write('POST', '/buttons', { name: addForm.name, mode: addForm.mode, style: addForm.style },
      setButtons(`已新增按鈕「${name}」（${TICKET_V2_MODES[addForm.mode as keyof typeof TICKET_V2_MODES]}）。`));
    addForm.errors = result.errors;
    if (result.ok) addForm.name = '';
  }
  function changeStyle(button: TicketV2Button, style: string) {
    void write('POST', `/buttons/${button.id}/style`, { style }, setButtons(`「${button.name}」已改為${TICKET_V2_STYLES[style as TicketV2Style]}。`));
  }
  async function addField(button: TicketV2Button) {
    const name = (fieldInputs[button.id] ?? '').trim();
    if ((await write('POST', `/buttons/${button.id}/fields`, { name }, setButtons(`「${button.name}」已新增欄位「${name}」。`))).ok) fieldInputs[button.id] = '';
  }
  async function addRole(button: TicketV2Button) {
    const roleId = roleInputs[button.id];
    if (roleId && (await write('POST', `/buttons/${button.id}/roles`, { roleId }, (data: TicketV2RoleResult) => `${roleName(roleId)} 已可查看「${button.name}」開出的客服單。${setRoles(data)}`)).ok) roleInputs[button.id] = '';
  }
  function ask(title: string, lines: string[], label: string, run: () => Promise<{ ok: boolean }>) {
    confirmError = null;
    confirm = { title, lines, label, run: async () => (await run()).ok };
  }

  // ---- tickets ----
  let tickets = $state<Page<TicketV2>>(initialTickets);
  let query = $state('');
  let status = $state(mode === 'manage' ? 'open' : '');
  let loading = $state(false);
  let renaming = $state<number | null>(null);
  let expanded = $state<number | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function load(page = tickets.page): Promise<void> {
    loading = true;
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set('q', query.trim());
    if (status) params.set('status', status);
    const response = await getJson<Page<TicketV2>>(`${api}/tickets?${params}`);
    loading = false;
    if (response.ok && page > 1 && response.data.items.length === 0) return load(page - 1); // the last one here was just closed
    if (response.ok) tickets = response.data; else message = { kind: 'error', text: response.message };
  }
  const search = () => { clearTimeout(timer); timer = setTimeout(() => load(1), 250); };
  const replace = (ticket: TicketV2) => { tickets.items = tickets.items.map((item) => (item.number === ticket.number ? ticket : item)); };

  async function rename(ticket: TicketV2, label: string) {
    const response = await sendJson<RenameResult<TicketV2>>('POST', `${api}/tickets/${ticket.number}/rename`, { name: label });
    if (!response.ok) return { ok: false as const, message: response.errors.name ?? response.message, rateLimited: response.rateLimited };
    replace(response.data.ticket);
    renaming = null;
    message = { kind: 'success', text: `客服單 ${ticketId(ticket.number)} 的頻道已改名為「${response.data.channelName}」。` };
    return { ok: true as const };
  }
  function askClose(ticket: TicketV2) {
    confirmError = null;
    confirm = {
      title: `關閉客服單 ${ticketId(ticket.number)}？`, label: '備份並關閉', busyLabel: '正在備份對話紀錄…',
      lines: [
        `會先備份 CSV，然後刪除頻道${ticket.channelName ? ` #${ticket.channelName}` : ''}，無法復原。`,
        `開單者：${ticket.ownerName ?? '已離開的成員'}；類型：${ticket.buttonName}。`,
        '關閉後可以在「資料」分頁下載 CSV。對應指令 /ticket-v2 close。',
      ],
      run: async () => {
        const result = await write('POST', `/tickets/${ticket.number}/close`, {}, () => `客服單 ${ticketId(ticket.number)} 已備份為 CSV，頻道已刪除。`);
        if (result.ok) void load();
        return result.ok;
      },
    };
  }
  async function download(ticket: TicketV2) {
    message = null;
    const response = await downloadFile(`${api}/tickets/${ticket.number}/csv`);
    if (!response.ok) message = { kind: 'error', text: response.message };
  }

  const tabClass = (active: boolean) => ['min-h-10 rounded-md px-4 text-sm', active ? 'bg-surface font-semibold text-ink shadow-sm' : 'text-muted hover:text-ink'];
</script>

{#if mode === 'manage'}<div class="mb-4 inline-flex rounded-lg bg-subtle p-1" role="tablist" aria-label="客服單管理">
  <button type="button" role="tab" id="tab-buttons" aria-selected={view === 'buttons'} aria-controls="panel-buttons" class={tabClass(view === 'buttons')} onclick={() => (view = 'buttons')}>面板按鈕</button>
  <button type="button" role="tab" id="tab-tickets" aria-selected={view === 'tickets'} aria-controls="panel-tickets" class={tabClass(view === 'tickets')} onclick={() => (view = 'tickets')}>開啟中的客服單</button>
</div>{/if}
<p class="mb-3 min-h-6 text-sm" role="status" aria-live="polite">
  {#if loading}<span class="text-muted">搜尋中…</span>
  {:else if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
</p>

{#if view === 'buttons'}
  <div id="panel-buttons" role="tabpanel" aria-labelledby="tab-buttons" class="space-y-4">
    {#if !panel.panelPosted}
      <p class="rounded-md border border-line bg-subtle px-4 py-3 text-sm">尚未建立客服面板：按鈕會先存起來，請在頻道裡用 <code class="font-mono">/ticket-v2 panel</code> 發送面板。</p>
    {/if}
    <section aria-labelledby="add-button" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
      <h2 id="add-button" class="mb-1 text-lg font-semibold">新增按鈕</h2>
      <p class="mb-4 text-sm text-muted">對應指令 <code class="font-mono">/ticket-v2 button-add</code>。目前 {panel.buttons.length} / {TICKET_V2_MAX_BUTTONS} 個，Mochi 會更新面板。</p>
      <form class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_8rem_auto] sm:items-start" onsubmit={addButton}>
        <label class="text-sm">
          <span class="mb-1 block text-label">按鈕名稱</span>
          <input type="text" bind:value={addForm.name} required maxlength={TICKET_V2_BUTTON_NAME_MAX} aria-invalid={Boolean(addForm.errors.name) || undefined}
            class="min-h-10 w-full rounded-md border border-control bg-surface px-3" />
          {#if addForm.errors.name}<span class="mt-1 block text-danger">{addForm.errors.name}</span>{/if}
        </label>
        <label class="text-sm">
          <span class="mb-1 block text-label">開單方式</span>
          <select bind:value={addForm.mode} class="min-h-10 w-full rounded-md border border-control bg-surface px-3">
            {#each Object.entries(TICKET_V2_MODES) as [value, label]}<option {value}>{label}</option>{/each}
          </select>
        </label>
        <label class="text-sm">
          <span class="mb-1 block text-label">顏色</span>
          <select bind:value={addForm.style} class="min-h-10 w-full rounded-md border border-control bg-surface px-3">
            {#each Object.entries(TICKET_V2_STYLES) as [value, label]}<option {value}>{label}</option>{/each}
          </select>
        </label>
        <button type="submit" class="min-h-10 rounded-md bg-button px-4 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40 sm:mt-6"
          disabled={busy || panel.buttons.length >= TICKET_V2_MAX_BUTTONS}>新增</button>
      </form>
      <p class="mt-2 text-xs text-label">按鈕名稱不能重複，建立後不能改名或改開單方式（沒有對應指令），也沒有調整順序的指令。</p>
    </section>

    {#each panel.buttons as button (button.id)}
      {@const full = button.fields.length >= TICKET_V2_MAX_FIELDS}
      <article class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby={`button-${button.id}`}>
        <div class="mb-4 flex flex-wrap items-center gap-3">
          <span class="size-4 rounded" style={`background:${swatch[button.style]}`} aria-hidden="true"></span>
          <h3 id={`button-${button.id}`} class="text-lg font-semibold">{button.name}</h3>
          <span class="rounded border border-line px-1.5 text-xs text-label">{TICKET_V2_MODES[button.mode]}</span>
          <label class="ml-auto flex items-center gap-2 text-sm">
            <span class="text-label">顏色</span>
            <select value={button.style} disabled={busy} onchange={(event) => changeStyle(button, event.currentTarget.value)}
              class="min-h-10 rounded-md border border-control bg-surface px-3" title="/ticket-v2 button-style">
              {#each Object.entries(TICKET_V2_STYLES) as [value, label]}<option {value}>{label}</option>{/each}
            </select>
          </label>
          <button type="button" class="min-h-10 rounded-md px-3 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={busy}
            onclick={() => ask(`刪除按鈕「${button.name}」？`, ['按鈕會從面板移除，它的表單欄位和客服身分組設定會一起刪除，無法復原。', '已經開啟的客服單不受影響。對應指令 /ticket-v2 button-remove。'], '刪除按鈕',
              () => write('DELETE', `/buttons/${button.id}`, {}, setButtons(`已刪除按鈕「${button.name}」。`)))}>刪除按鈕</button>
        </div>

        <div class="grid gap-5 md:grid-cols-2">
          {#if button.mode === 'form'}
            <div>
              <h4 class="mb-2 text-sm font-semibold">表單欄位 <span class="font-normal text-label">{button.fields.length} / {TICKET_V2_MAX_FIELDS}</span></h4>
              {#if button.fields.length}
                <ul class="mb-2 divide-y divide-line rounded-md border border-line text-sm">
                  {#each button.fields as field (field.id)}
                    <li class="flex items-center gap-2 px-3 py-1.5">
                      <span class="min-w-0 flex-1 break-words">{field.name}</span>
                      <button type="button" class="min-h-9 rounded-md px-2 text-danger hover:bg-subtle disabled:opacity-40" disabled={busy} aria-label={`移除欄位「${field.name}」`}
                        onclick={() => ask(`移除欄位「${field.name}」？`, [`之後用「${button.name}」開單時不會再問這一欄。已開啟的客服單不受影響。`], '移除欄位',
                          () => write('DELETE', `/buttons/${button.id}/fields/${field.id}`, {}, setButtons(`已移除欄位「${field.name}」。`)))}>移除</button>
                    </li>
                  {/each}
                </ul>
              {:else}
                <p class="mb-2 rounded-md border border-dashed border-line px-3 py-2 text-sm text-muted">還沒有欄位。</p>
              {/if}
              <form class="flex gap-2" onsubmit={(event) => { event.preventDefault(); void addField(button); }}>
                <label class="min-w-0 flex-1"><span class="sr-only">新欄位名稱</span>
                  <input type="text" bind:value={fieldInputs[button.id]} required maxlength={TICKET_V2_FIELD_NAME_MAX} placeholder={full ? '欄位已滿' : '新欄位名稱'} disabled={full}
                    class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm disabled:opacity-50" /></label>
                <button type="submit" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy || full}>新增欄位</button>
              </form>
              <p class="mt-1 text-xs text-label"><code class="font-mono">/ticket-v2 field-add</code>，每個欄位最多 {TICKET_V2_FIELD_NAME_MAX} 字。</p>
            </div>
          {:else}
            <p class="text-sm text-muted">直接開單的按鈕沒有表單欄位。</p>
          {/if}

          <div>
            <h4 class="mb-2 text-sm font-semibold">客服身分組</h4>
            {#if button.roleIds.length}
              <ul class="mb-2 flex flex-wrap gap-2">
                {#each button.roleIds as roleId (roleId)}
                  <li class="inline-flex items-center gap-1.5 rounded-full border border-line py-0.5 pr-1 pl-2.5 text-sm">
                    <span class="size-2.5 rounded-full" style={`background:${hex(roleId)}`} aria-hidden="true"></span>{roleName(roleId)}
                    <button type="button" class="grid size-7 place-items-center rounded-full text-muted hover:bg-subtle hover:text-danger disabled:opacity-40" disabled={busy}
                      aria-label={`移除 ${roleName(roleId)}`}
                      onclick={() => ask(`移除 ${roleName(roleId)}？`, [`${roleName(roleId)} 之後看不到「${button.name}」開出的客服單，開啟中的客服單也會移除它的權限。`], '移除身分組',
                        () => write('DELETE', `/buttons/${button.id}/roles/${roleId}`, {}, (data: TicketV2RoleResult) => `${roleName(roleId)} 已從「${button.name}」移除。${setRoles(data)}`))}>×</button>
                  </li>
                {/each}
              </ul>
            {:else}
              <p class="mb-2 text-sm text-muted">還沒有客服身分組，只有管理員看得到這類客服單。</p>
            {/if}
            <form class="flex gap-2" onsubmit={(event) => { event.preventDefault(); void addRole(button); }}>
              <label class="min-w-0 flex-1"><span class="sr-only">要加入的身分組</span>
                <select bind:value={roleInputs[button.id]} required class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm">
                  <option value="" selected disabled>選擇身分組</option>
                  {#each roles.filter((role) => !button.roleIds.includes(role.id)) as role (role.id)}<option value={role.id}>{role.name}</option>{/each}
                </select></label>
              <button type="submit" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={busy || !roleInputs[button.id]}>加入</button>
            </form>
            <p class="mt-1 text-xs text-label"><code class="font-mono">/ticket-v2 role-add</code>、<code class="font-mono">role-remove</code>：會同步到開啟中的這類客服單。</p>
          </div>
        </div>
      </article>
    {:else}
      <p class="rounded-lg border border-dashed border-line bg-surface px-4 py-8 text-center text-muted">還沒有按鈕，成員無法開單。</p>
    {/each}
  </div>
{:else}
  <section id="panel-tickets" role={mode === 'manage' ? 'tabpanel' : undefined} aria-labelledby={mode === 'manage' ? 'tab-tickets' : 'tickets-heading'} class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <div class="mb-4 flex flex-wrap items-center gap-3">
      <h2 id="tickets-heading" class="mr-auto text-lg font-semibold">{mode === 'manage' ? '開啟中的客服單' : '客服單紀錄'}</h2>
      {#if mode === 'data'}<label><span class="sr-only">狀態</span>
        <select bind:value={status} onchange={() => load(1)} class="min-h-10 rounded-md border border-control bg-surface px-3 text-sm">
          <option value="">全部狀態</option><option value="open">開啟中</option><option value="closed">已關閉</option>
        </select></label>{/if}
      <label class="w-full sm:w-64"><span class="sr-only">搜尋客服單</span>
        <input type="search" bind:value={query} oninput={search} maxlength="50" placeholder="編號、成員名稱或 ID、按鈕"
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" /></label>
    </div>
    <ul class="divide-y divide-line">
      {#each tickets.items as ticket (ticket.number)}
        {@const answers = Object.entries(ticket.formData)}
        <li class="py-3">
          <div class="flex flex-wrap items-start gap-x-4 gap-y-2">
            <div class="mr-auto min-w-0">
              <p class="flex flex-wrap items-center gap-2">
                <span class="font-mono font-semibold">{ticketId(ticket.number)}</span>
                <span class={['rounded-full px-2 text-xs', ticket.status === 'open' ? 'bg-tint text-accent' : 'bg-subtle text-muted']}>{ticket.status === 'open' ? '開啟中' : '已關閉'}</span>
                <span class="rounded border border-line px-1.5 text-xs text-label">{ticket.buttonName}</span>
                <span class="text-sm">{ticket.ownerName ?? '已離開的成員'}</span>
                <span class="font-mono text-xs text-label">{ticket.ownerId}</span>
              </p>
              <p class="text-xs text-label">
                開單 {formatTime(ticket.createdAt)}
                {#if ticket.status === 'open'}・頻道 {#if ticket.channelName}<span class="font-mono">#{ticket.channelName}</span>{:else}<span class="text-danger">已不存在</span>{/if}
                {:else}・{ticket.closedByName ?? '—'} 關閉於 {formatTime(ticket.closedAt)}{/if}
              </p>
              {#if answers.length}
                <button type="button" class="mt-1 text-xs text-link underline underline-offset-2" aria-expanded={expanded === ticket.number}
                  onclick={() => (expanded = expanded === ticket.number ? null : ticket.number)}>{expanded === ticket.number ? '收起表單內容' : `表單內容（${answers.length}）`}</button>
                {#if expanded === ticket.number}
                  <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-subtle px-3 py-2 text-sm">
                    {#each answers as [field, value]}<dt class="text-label">{field}</dt><dd class="break-words">{value || '—'}</dd>{/each}
                  </dl>
                {/if}
              {/if}
            </div>
            <div class="flex flex-wrap gap-1">
              {#if ticket.status === 'open' && mode === 'data'}
                <a class="inline-flex min-h-10 items-center px-2 text-sm text-link hover:underline" href={manageUrl}>前往管理</a>
              {:else if ticket.status === 'open'}
                <button type="button" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40" disabled={!ticket.channelName}
                  aria-expanded={renaming === ticket.number} onclick={() => (renaming = renaming === ticket.number ? null : ticket.number)}>重新命名</button>
                <button type="button" class="min-h-10 rounded-md px-3 text-sm text-danger hover:bg-subtle disabled:opacity-40" disabled={busy} onclick={() => askClose(ticket)}>關閉</button>
              {:else if ticket.hasCsv}
                <button type="button" class="min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle" onclick={() => download(ticket)}>下載 CSV</button>
              {:else}
                <span class="px-2 py-2 text-xs text-label">沒有 CSV</span>
              {/if}
            </div>
          </div>
          {#if renaming === ticket.number && ticket.channelName}
            <RenameForm ticket={ticketId(ticket.number)} current={ticket.channelName} command="/ticket-v2 rename"
              preview={(label) => ticketV2ChannelName(label, ticket.number)} onsubmit={(label) => rename(ticket, label)} oncancel={() => (renaming = null)} />
          {/if}
        </li>
      {:else}
        <li class="py-6 text-center text-muted">{query || (mode === 'data' && status) ? '找不到符合條件的客服單。' : mode === 'manage' ? '目前沒有開啟中的客服單。' : '還沒有客服單。'}</li>
      {/each}
    </ul>
    <Pager page={tickets.page} pages={Math.ceil(tickets.total / tickets.pageSize)} total={tickets.total} label="客服單" onchange={(next) => load(next)} />
    <p class="mt-3 text-xs text-label">{#if mode === 'manage'}關閉＝<code class="font-mono">/ticket-v2 close</code>，會先備份 CSV，之後可在「資料」分頁下載。{:else}CSV＝<code class="font-mono">/ticket-v2 csv</code>，在關閉時備份。{/if}這裡的客服單和客服單 v1 完全分開。</p>
  </section>
{/if}

<ConfirmDialog open={Boolean(confirm)} title={confirm?.title ?? ''} lines={confirm?.lines ?? []} confirmLabel={confirm?.label ?? ''}
  busyLabel={confirm?.busyLabel} {busy} error={confirmError} oncancel={() => (confirm = null)}
  onconfirm={async () => { if (confirm && (await confirm.run())) confirm = null; }} />
