<script lang="ts">
  import { announceFeatureToggle, patchJson } from '../../../lib/dashboard/client';

  interface Props { guildId: string; featureId: string; featureName: string; enabled: boolean }
  let { guildId, featureId, featureName, enabled: initial }: Props = $props();

  let enabled = $state(initial);
  let saving = $state(false);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);

  async function toggle() {
    if (saving) return;
    const next = !enabled;
    saving = true;
    message = null;
    const result = await patchJson<{ enabled: boolean }>(`/api/guilds/${guildId}/features/${featureId}`, { enabled: next });
    saving = false;
    if (result.ok) {
      enabled = result.data.enabled;
      announceFeatureToggle(featureId, enabled);
      message = { kind: 'success', text: enabled ? `已啟用${featureName}` : `已停用${featureName}` };
    } else {
      message = { kind: 'error', text: result.message };
    }
  }
</script>

<div class="flex flex-wrap items-center gap-x-5 gap-y-3">
  <button type="button" role="switch" aria-checked={enabled} aria-label={`啟用${featureName}`} disabled={saving} onclick={toggle}
    class={['relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border-2 transition-colors disabled:cursor-wait',
      enabled ? 'border-screen bg-accent' : 'border-control bg-subtle']}>
    <span class={['inline-block size-5 rounded-full bg-surface shadow transition-transform', enabled ? 'translate-x-7 border-2 border-screen' : 'translate-x-1 border border-control']}></span>
  </button>
  <div>
    <p class="font-semibold">{enabled ? '已啟用' : '未啟用'}</p>
    <p class="text-sm text-muted">{enabled ? `成員可以使用${featureName}。` : `${featureName}目前不會回應指令或送出訊息。`}</p>
  </div>
  <p class="min-h-5 w-full text-sm" role="status" aria-live="polite">
    {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
  </p>
</div>
