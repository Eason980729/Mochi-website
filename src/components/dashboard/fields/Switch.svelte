<script lang="ts">
  interface Props { id: string; label: string; checked: boolean; describedby?: string; onchange: (value: boolean) => void }
  let { id, label, checked, describedby, onchange }: Props = $props();
</script>

<button {id} type="button" role="switch" aria-checked={checked} aria-label={label} aria-describedby={describedby}
  class="inline-flex min-h-11 items-center gap-3 rounded-md text-sm" onclick={() => onchange(!checked)}>
  <span class={['relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors',
    checked ? 'border-screen bg-accent' : 'border-control bg-subtle']}>
    <span class={['inline-block size-5 rounded-full bg-surface shadow transition-transform',
      checked ? 'translate-x-5 border-2 border-screen' : 'translate-x-0.5 border border-control']}></span>
  </span>
  <span class="font-semibold">{checked ? '開啟' : '關閉'}</span>
</button>
