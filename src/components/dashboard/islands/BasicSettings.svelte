<script lang="ts">
  import { onMount } from 'svelte';
  import SaveBar from './SaveBar.svelte';
  import { guardUnsaved, patchJson, sameValue } from '../../../lib/dashboard/client';

  type Basic = { language: string; timezone: string; themeColor: string };
  interface Props {
    guildId: string;
    initial: Basic;
    languages: { value: string; label: string }[];
    commonTimezones: string[];
    allTimezones: string[];
  }
  let { guildId, initial, languages, commonTimezones, allTimezones }: Props = $props();

  const presets = ['#6FCF9B', '#1B6E4C', '#3B82C4', '#8B5CC4', '#E06C9F', '#E0A23B', '#C0563F', '#20212F'];
  let saved = $state<Basic>({ ...initial });
  let form = $state<Basic>({ ...initial });
  let hex = $state(initial.themeColor);
  let saving = $state(false);
  let errors = $state<Record<string, string>>({});
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);

  const dirty = $derived(!sameValue(form, saved));
  const otherTimezones = $derived(allTimezones.filter((zone) => !commonTimezones.includes(zone)));
  const now = new Date();
  const localTime = $derived.by(() => {
    try {
      return new Intl.DateTimeFormat('zh-TW', { timeZone: form.timezone, dateStyle: 'medium', timeStyle: 'short' }).format(now);
    } catch {
      return '';
    }
  });

  onMount(() => guardUnsaved(() => dirty));

  function setColor(value: string) {
    form.themeColor = value.toUpperCase();
    hex = form.themeColor;
    errors = { ...errors, themeColor: '' };
  }
  function onHexInput() {
    const value = hex.startsWith('#') ? hex : `#${hex}`;
    if (/^#[0-9a-f]{6}$/i.test(value)) setColor(value);
    else errors = { ...errors, themeColor: '請輸入 #RRGGBB 格式，例如 #6FCF9B。' };
  }
  function changed() { message = null; }

  async function save() {
    saving = true;
    message = null;
    const patch = Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== saved[key as keyof Basic]));
    const result = await patchJson<Basic>(`/api/guilds/${guildId}/settings`, patch);
    saving = false;
    if (result.ok) {
      saved = { language: result.data.language, timezone: result.data.timezone, themeColor: result.data.themeColor };
      form = { ...saved };
      hex = saved.themeColor;
      errors = {};
      message = { kind: 'success', text: '已儲存。' };
    } else {
      errors = result.errors;
      message = { kind: 'error', text: result.message };
    }
  }
  function reset() {
    form = { ...saved };
    hex = saved.themeColor;
    errors = {};
    message = null;
  }
</script>

<div class="space-y-6">
  <section class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <h2 class="mb-1 text-xl">語言</h2>
    <p class="mb-4 text-sm text-muted">Mochi 在這個伺服器回覆訊息時使用的語言。</p>
    <label class="mb-1 block text-sm font-semibold" for="language">回覆語言</label>
    <select id="language" bind:value={form.language} onchange={changed}
      class="min-h-11 w-full max-w-sm rounded-md border border-control bg-surface px-3">
      {#each languages as option}<option value={option.value}>{option.label}</option>{/each}
    </select>
    {#if errors.language}<p class="mt-1 text-sm text-danger">{errors.language}</p>{/if}
  </section>

  <section class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <h2 class="mb-1 text-xl">時區</h2>
    <p class="mb-4 text-sm text-muted">排程、每日發送與紀錄中的時間都依這個時區顯示。</p>
    <label class="mb-1 block text-sm font-semibold" for="timezone">伺服器時區</label>
    <select id="timezone" bind:value={form.timezone} onchange={changed}
      class="min-h-11 w-full max-w-sm rounded-md border border-control bg-surface px-3">
      <optgroup label="常用">{#each commonTimezones as zone}<option value={zone}>{zone}</option>{/each}</optgroup>
      <optgroup label="全部">{#each otherTimezones as zone}<option value={zone}>{zone}</option>{/each}</optgroup>
    </select>
    {#if localTime}<p class="mt-2 text-sm text-muted">這個時區現在是 {localTime}</p>{/if}
    {#if errors.timezone}<p class="mt-1 text-sm text-danger">{errors.timezone}</p>{/if}
  </section>

  <section class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <h2 class="mb-1 text-xl">主題色</h2>
    <p class="mb-4 text-sm text-muted">Mochi 訊息卡片左側的邊條顏色，所有功能共用。</p>
    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <fieldset>
          <legend class="mb-2 text-sm font-semibold">預設顏色</legend>
          <div class="flex flex-wrap gap-2">
            {#each presets as color}
              <button type="button" class={['size-9 rounded-full border-2', form.themeColor === color ? 'border-ink ring-2 ring-ink ring-offset-2 ring-offset-surface' : 'border-line']}
                style={`background:${color}`} aria-label={color} aria-pressed={form.themeColor === color}
                onclick={() => { setColor(color); changed(); }}></button>
            {/each}
          </div>
        </fieldset>
        <label class="mb-1 mt-4 block text-sm font-semibold" for="theme-hex">自訂顏色</label>
        <div class="flex items-center gap-2">
          <input type="color" value={form.themeColor} aria-label="選擇顏色"
            oninput={(event) => { setColor(event.currentTarget.value); changed(); }}
            class="h-11 w-14 cursor-pointer rounded-md border border-control bg-surface p-1" />
          <input id="theme-hex" type="text" bind:value={hex} oninput={() => { onHexInput(); changed(); }} maxlength="7" spellcheck="false"
            aria-invalid={Boolean(errors.themeColor)} aria-describedby="theme-hex-error"
            class="min-h-11 w-32 rounded-md border border-control bg-surface px-3 font-mono uppercase" />
        </div>
        <p id="theme-hex-error" class="mt-1 min-h-5 text-sm text-danger">{errors.themeColor ?? ''}</p>
      </div>

      <div aria-hidden="true">
        <p class="mb-2 text-sm font-semibold">預覽</p>
        <div class="rounded-lg bg-[#313338] p-4 text-[#DBDEE1]">
          <div class="flex gap-3">
            <img src="/mochi-avatar.png" width="40" height="40" alt="" class="size-10 rounded-full bg-[#1E1F22]" />
            <div class="min-w-0 flex-1">
              <p class="mb-1 text-sm"><span class="font-semibold text-white">Mochi</span> <span class="ml-1 rounded bg-[#5865F2] px-1 text-[10px] font-semibold text-white">APP</span></p>
              <div class="overflow-hidden rounded-md border border-[#3F4147] bg-[#393A41]" style={`border-left: 4px solid ${form.themeColor}`}>
                <div class="p-3">
                  <p class="mb-1 font-semibold text-white">歡迎加入！</p>
                  <p class="text-sm">很高興見到你，記得先看看公告頻道喔。</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</div>

<SaveBar {dirty} {saving} {message} onsave={save} onreset={reset} />
