<script lang="ts">
  import { onMount } from 'svelte';
  import SaveBar from './SaveBar.svelte';
  import ChannelSelect from '../fields/ChannelSelect.svelte';
  import ChannelPicker from '../fields/ChannelPicker.svelte';
  import ChannelMatrix from '../fields/ChannelMatrix.svelte';
  import RolePicker from '../fields/RolePicker.svelte';
  import Switch from '../fields/Switch.svelte';
  import { guardUnsaved, patchJson, sameValue } from '../../../lib/dashboard/client';
  import type { Setting } from '../../../lib/dashboard/manifest';
  import {
    normalizeMatrix, optionSetFor,
    type ChannelOption, type MatrixValue, type ModuleOptions, type ModuleValues, type RoleOption,
  } from '../../../lib/dashboard/settings';

  interface Props {
    guildId: string;
    featureId: string;
    settings: Setting[];
    initial: ModuleValues;
    channels: ChannelOption[];
    roles: RoleOption[];
    options: ModuleOptions;
  }
  let { guildId, featureId, settings, initial, channels, roles, options }: Props = $props();

  // Props and $state are proxies, which structuredClone refuses: copy a snapshot as plain JSON.
  const clone = <T,>(value: T): T => JSON.parse(JSON.stringify($state.snapshot(value)));
  let saved = $state<ModuleValues>(clone(initial));
  let values = $state<ModuleValues>(clone(initial));
  let errors = $state<Record<string, string>>({});
  let saving = $state(false);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);

  /** Comparable form of a value: set-like lists sorted, matrices without empty rows. */
  function comparable(setting: Setting, value: unknown) {
    if (setting.type === 'channels' || setting.type === 'roles') return [...((value as string[]) ?? [])].sort();
    if (setting.type === 'channelMatrix') return normalizeMatrix((value as MatrixValue) ?? {}, setting.columns ?? []);
    if (setting.type === 'text' || setting.type === 'textarea') return String(value ?? '').trim();
    return value ?? null;
  }
  const editable = $derived(settings.filter((setting) => !setting.readonly));
  const changedKeys = $derived(editable
    .filter((setting) => !sameValue(comparable(setting, values[setting.key]), comparable(setting, saved[setting.key])))
    .map((setting) => setting.key));
  const dirty = $derived(changedKeys.length > 0);
  const channelName = (id: unknown) => channels.find((channel) => channel.id === id)?.name;

  onMount(() => guardUnsaved(() => dirty));

  function update(setting: Setting, value: unknown) {
    values[setting.key] = value;
    // A dependent select (thinking mode) starts again from its default for the new parent value.
    for (const child of settings.filter((item) => item.dependsOn === setting.key)) {
      const set = optionSetFor(child, values, options);
      values[child.key] = set.default ?? set.options[0]?.value ?? null;
    }
    delete errors[setting.key];
    message = null;
  }

  /** Channels another setting holds that this one may not pick (e.g. blocked channels for natural conversation). */
  function conflicts(setting: Setting): Record<string, string> {
    if (!setting.conflictsWith) return {};
    const other = settings.find((item) => item.key === setting.conflictsWith);
    return Object.fromEntries(((values[setting.conflictsWith] as string[]) ?? []).map((id) => [id, other?.label ?? '']));
  }
  function forcedRows(setting: Setting): Record<string, string> {
    if (!setting.forcedBy) return {};
    const other = settings.find((item) => item.key === setting.forcedBy);
    return Object.fromEntries(((values[setting.forcedBy] as string[]) ?? []).map((id) => [id, `${other?.label ?? ''}：強制開啟`]));
  }

  /** Matrix rows that cannot change: channels in the lockedBy setting both as saved and as edited. */
  function lockedRows(setting: Setting): Record<string, string> {
    if (!setting.lockedBy) return {};
    const key = setting.lockedBy;
    const edited = new Set((values[key] as string[]) ?? []);
    const label = settings.find((item) => item.key === key)?.label ?? '';
    return Object.fromEntries(((saved[key] as string[]) ?? []).filter((id) => edited.has(id)).map((id) => [id, `${label}：無法變更`]));
  }
  /** addOnly lists: saved items cannot be removed (items added since the last save still can). */
  function lockedItems(setting: Setting): Record<string, string> {
    if (!setting.addOnly) return {};
    return Object.fromEntries(((saved[setting.key] as string[]) ?? []).map((id) => [id, '無法移除']));
  }

  async function save() {
    saving = true;
    message = null;
    const patch = Object.fromEntries(changedKeys.map((key) => [key, values[key]]));
    const result = await patchJson<{ values: ModuleValues; configured: boolean | null }>(`/api/guilds/${guildId}/modules/${featureId}`, patch);
    saving = false;
    if (result.ok) {
      saved = clone(result.data.values);
      values = clone(result.data.values);
      errors = {};
      message = { kind: 'success', text: '已儲存。' };
      document.dispatchEvent(new CustomEvent('mochi:feature-setup', { detail: { id: featureId, configured: result.data.configured } }));
    } else {
      errors = result.errors;
      message = { kind: 'error', text: result.message };
    }
  }
  function reset() {
    values = clone(saved);
    errors = {};
    message = null;
  }
</script>

<div class="space-y-4">
  {#each settings as setting (setting.key)}
    {@const id = `setting-${setting.key}`}
    {@const describedby = `${id}-help${errors[setting.key] ? ` ${id}-error` : ''}`}
    {@const value = values[setting.key]}
    <section class={['rounded-lg border bg-surface p-5 sm:p-6', errors[setting.key] ? 'border-danger' : 'border-line']} aria-labelledby={`${id}-label`}>
      <div class="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 class="text-lg font-semibold" id={`${id}-label`}>
          {#if ['channel', 'select', 'text', 'textarea', 'number'].includes(setting.type) && !setting.readonly}
            <label for={id}>{setting.label}</label>
          {:else}
            {setting.label}
          {/if}
        </h2>
        {#if changedKeys.includes(setting.key)}<span class="text-xs text-accent">已變更</span>{/if}
      </div>
      <div id={`${id}-help`} class="mb-4 space-y-1 text-sm text-muted">
        {#if setting.description}<p>{setting.description}</p>{/if}
        {#if setting.command}<p class="text-xs text-label">{setting.readonly ? '只能用指令變更：' : '對應指令：'}<code class="font-mono">{setting.command}</code></p>{/if}
      </div>

      {#if setting.readonly}
        <p class="flex min-h-11 items-center rounded-md border border-dashed border-line px-3 text-sm">
          {#if setting.type === 'channel'}
            {value ? `#${channelName(value) ?? '已刪除的頻道'}` : '尚未設定'}
          {:else if setting.type === 'boolean'}
            {value ? '開啟' : '關閉'}
          {:else}
            {String(value ?? '尚未設定')}
          {/if}
        </p>
      {:else if setting.type === 'boolean'}
        <Switch {id} label={setting.label} checked={Boolean(value)} {describedby} onchange={(next) => update(setting, next)} />
      {:else if setting.type === 'channel'}
        <ChannelSelect {id} {channels} value={(value as string | null) ?? null} required={setting.required} {describedby}
          invalid={Boolean(errors[setting.key])} onchange={(next) => update(setting, next)} />
      {:else if setting.type === 'channels'}
        <ChannelPicker label={setting.label} {channels} value={(value as string[]) ?? []} disabled={conflicts(setting)} {describedby}
          onchange={(next) => update(setting, next)} />
      {:else if setting.type === 'roles'}
        <RolePicker label={setting.label} {roles} value={(value as string[]) ?? []} locked={lockedItems(setting)} {describedby}
          onchange={(next) => update(setting, next)} />
      {:else if setting.type === 'channelMatrix'}
        <ChannelMatrix label={setting.label} {channels} columns={setting.columns ?? []} value={(value as MatrixValue) ?? {}}
          forced={forcedRows(setting)} locked={lockedRows(setting)} {describedby} onchange={(next) => update(setting, next)} />
      {:else if setting.type === 'select'}
        {@const set = optionSetFor(setting, values, options)}
        {@const chosen = set.options.find((option) => option.value === value)}
        <select {id} aria-describedby={describedby} aria-invalid={Boolean(errors[setting.key]) || undefined}
          class="min-h-11 w-full max-w-md rounded-md border border-control bg-surface px-3"
          value={(value as string) ?? ''} onchange={(event) => update(setting, event.currentTarget.value || null)}>
          {#if !setting.required}<option value="">（不設定）</option>{:else if !chosen}<option value="" disabled>請選擇</option>{/if}
          {#each set.options as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
        </select>
        {#if chosen?.description}<p class="mt-2 text-xs text-muted">{chosen.description}</p>{/if}
        {#if set.options.length === 0}<p class="mt-2 text-sm text-muted">Mochi 目前沒有提供可選的項目。</p>{/if}
      {:else if setting.type === 'textarea' || setting.type === 'text'}
        {@const length = String(value ?? '').trim().length}
        {#if setting.type === 'textarea'}
          <textarea {id} rows="4" aria-describedby={`${describedby} ${id}-count`} aria-invalid={Boolean(errors[setting.key]) || undefined}
            class="w-full rounded-md border border-control bg-surface px-3 py-2 leading-relaxed"
            value={String(value ?? '')} oninput={(event) => update(setting, event.currentTarget.value)}></textarea>
        {:else}
          <input {id} type="text" aria-describedby={`${describedby} ${id}-count`} aria-invalid={Boolean(errors[setting.key]) || undefined}
            class="min-h-11 w-full rounded-md border border-control bg-surface px-3"
            value={String(value ?? '')} oninput={(event) => update(setting, event.currentTarget.value)} />
        {/if}
        {#if setting.maxLength}
          <p id={`${id}-count`} class={['mt-1 text-right text-xs', length > setting.maxLength ? 'text-danger' : 'text-label']}>{length} / {setting.maxLength}</p>
        {/if}
      {:else}
        <p class="text-sm text-muted">這個項目目前無法從後台設定。</p>
      {/if}

      {#if errors[setting.key]}<p id={`${id}-error`} class="mt-3 text-sm text-danger">{errors[setting.key]}</p>{/if}
    </section>
  {/each}
  {#if errors._}<p class="text-sm text-danger">{errors._}</p>{/if}
</div>

<SaveBar {dirty} {saving} {message} onsave={save} onreset={reset} />
