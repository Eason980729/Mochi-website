<script lang="ts">
  import type { Snippet } from 'svelte';
  /**
   * Second confirmation for dangerous operations. With `typeToConfirm`, the confirm button stays
   * disabled until that exact text is typed (used for clearing data and merging).
   */
  interface Props {
    open: boolean;
    title: string;
    /** What will happen, one paragraph per line. */
    lines: string[];
    confirmLabel: string;
    /** The button that closes the dialog; change it when "取消" could be mistaken for the action. */
    cancelLabel?: string;
    typeToConfirm?: string;
    busy?: boolean;
    /** Shown on the confirm button while busy, e.g. "正在備份…". */
    busyLabel?: string;
    error?: string | null;
    /** "danger" (default) for destructive actions; "default" for a plain confirmation. */
    tone?: 'danger' | 'default';
    /** Extra content under the lines, e.g. a before → after summary. */
    children?: Snippet;
    onconfirm: () => void;
    oncancel: () => void;
  }
  let { open, title, lines, confirmLabel, cancelLabel = '取消', typeToConfirm, busy = false, busyLabel = '處理中…', error = null, tone = 'danger', children, onconfirm, oncancel }: Props = $props();
  let dialog: HTMLDialogElement | undefined = $state();
  let typed = $state('');
  const ready = $derived(!busy && (!typeToConfirm || typed.trim() === typeToConfirm));

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) { typed = ''; dialog.showModal(); }
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} aria-labelledby="confirm-title" oncancel={(event) => { event.preventDefault(); if (!busy) oncancel(); }}
  class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/50">
  <form method="dialog" class="p-5 sm:p-6" onsubmit={(event) => { event.preventDefault(); if (ready) onconfirm(); }}>
    <h2 id="confirm-title" class="mb-3 text-lg font-semibold">{title}</h2>
    <div class="space-y-2 text-sm leading-relaxed text-muted">
      {#each lines as line}<p>{line}</p>{/each}
    </div>
    {@render children?.()}
    {#if typeToConfirm}
      <label class="mt-4 block text-sm">
        <span class="mb-1 block">請輸入 <strong class="font-mono text-ink">{typeToConfirm}</strong> 確認</span>
        <input type="text" bind:value={typed} autocomplete="off" spellcheck="false"
          class="min-h-11 w-full rounded-md border border-control bg-surface px-3 font-mono" />
      </label>
    {/if}
    {#if error}<p class="mt-3 text-sm text-danger" role="alert">{error}</p>{/if}
    <div class="mt-6 flex flex-wrap justify-end gap-2">
      <button type="button" class="min-h-11 rounded-md px-4 text-sm text-muted hover:bg-subtle hover:text-ink disabled:opacity-40"
        disabled={busy} onclick={oncancel}>{cancelLabel}</button>
      <button type="submit" class={['min-h-11 rounded-md px-5 text-sm font-semibold hover:opacity-90 disabled:opacity-40', tone === 'danger' ? 'bg-danger text-surface' : 'bg-button text-button-text']}
        disabled={!ready}>{busy ? busyLabel : confirmLabel}</button>
    </div>
  </form>
</dialog>
