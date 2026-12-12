<script lang="ts">
  interface Props {
    page: number;
    pages: number;
    total: number;
    /** What is being paged, for screen readers, e.g. "主播". */
    label: string;
    onchange: (page: number) => void;
  }
  let { page, pages, total, label, onchange }: Props = $props();
</script>

{#if pages > 1}
  <nav aria-label={`${label}分頁`} class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
    <p class="text-muted">共 {total} 筆・第 {page} / {pages} 頁</p>
    <div class="flex gap-2">
      <button type="button" class="min-h-10 rounded-md border border-control px-3 hover:bg-subtle disabled:opacity-40 disabled:hover:bg-transparent"
        disabled={page <= 1} onclick={() => onchange(page - 1)}>上一頁</button>
      <button type="button" class="min-h-10 rounded-md border border-control px-3 hover:bg-subtle disabled:opacity-40 disabled:hover:bg-transparent"
        disabled={page >= pages} onclick={() => onchange(page + 1)}>下一頁</button>
    </div>
  </nav>
{:else if total > 0}
  <p class="mt-4 text-sm text-muted">共 {total} 筆</p>
{/if}
