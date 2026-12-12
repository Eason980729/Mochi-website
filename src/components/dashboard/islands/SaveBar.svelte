<script lang="ts">
  interface Props {
    dirty: boolean;
    saving: boolean;
    message?: { kind: 'success' | 'error'; text: string } | null;
    onsave: () => void;
    onreset: () => void;
  }
  let { dirty, saving, message = null, onsave, onreset }: Props = $props();
</script>

<!-- Sticks to the bottom of the viewport while there is something to save or report. -->
{#if dirty || saving || message}
<div class="sticky bottom-0 z-10 -mx-4 mt-8 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
  <div class="flex flex-wrap items-center gap-3">
    <p class="mr-auto min-h-6 text-sm" role="status" aria-live="polite">
      {#if message}
        <span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>
      {:else if dirty}
        <span class="text-muted">有尚未儲存的變更</span>
      {/if}
    </p>
    <button type="button" class="min-h-11 rounded-md px-4 text-sm text-muted hover:bg-subtle hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent"
      disabled={!dirty || saving} onclick={onreset}>復原</button>
    <button type="button" class="min-h-11 rounded-md bg-button px-5 text-sm font-semibold text-button-text hover:opacity-90 disabled:opacity-40"
      disabled={!dirty || saving} onclick={onsave}>{saving ? '儲存中…' : '儲存變更'}</button>
  </div>
</div>
{/if}
