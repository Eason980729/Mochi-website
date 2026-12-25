<script lang="ts">
  /**
   * 陪玩評分 (/rating) management: the invite text (/rating invite_text) and removing a review
   * (/rating remove), found through its companion. Registering and inviting stay commands.
   */
  import ConfirmDialog from '../data/ConfirmDialog.svelte';
  import InviteText from '../data/rating/InviteText.svelte';
  import ReviewItem from '../data/rating/ReviewItem.svelte';
  import Pager from '../data/Pager.svelte';
  import { formatTime, getJson, sendJson } from '../../../lib/dashboard/client';
  import {
    formatRating, RATING_PANEL_PROBLEMS, type Page, type RatingCompanion, type RatingCompanionReviews,
    type RatingInviteText, type RatingRemoveResult, type RatingReview,
  } from '../../../lib/dashboard/data';

  interface Props { guildId: string; initial: Page<RatingCompanion>; inviteText: RatingInviteText }
  let { guildId, initial, inviteText }: Props = $props();

  const api = `/api/guilds/${guildId}/data/rating`;
  let list = $state<Page<RatingCompanion>>(initial);
  let query = $state('');
  let loading = $state(false);
  let error = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Only the latest request may update what is shown. */
  let listRequest = 0;
  let reviewRequest = 0;

  let selected = $state<RatingCompanion | null>(null);
  let reviews = $state<RatingCompanionReviews | null>(null);
  let reviewsError = $state<string | null>(null);
  let message = $state<{ kind: 'success' | 'error'; text: string } | null>(null);

  let confirm = $state<{ review: RatingReview; companion: RatingCompanion } | null>(null);
  let confirmError = $state<string | null>(null);
  let busy = $state(false);
  let status: HTMLElement | undefined = $state();

  const nameOf = (name: string | null) => name ?? '已不在伺服器';

  async function load(page = 1) {
    clearTimeout(timer);
    const request = ++listRequest;
    loading = true;
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set('q', query.trim());
    const response = await getJson<Page<RatingCompanion>>(`${api}/companions?${params}`);
    if (request !== listRequest) return;
    loading = false;
    if (response.ok) { list = response.data; error = null; } else error = response.message;
  }
  function search() {
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 250);
  }

  async function loadReviews(page = 1): Promise<void> {
    if (!selected) return;
    const request = ++reviewRequest;
    const response = await getJson<RatingCompanionReviews>(`${api}/companions/${selected.userId}/reviews?page=${page}`);
    if (request !== reviewRequest) return;
    if (!response.ok) { reviewsError = response.message; return; }
    if (page > 1 && response.data.items.length === 0) return loadReviews(page - 1); // the last one here was just removed
    reviews = response.data;
    selected = response.data.companion;
    reviewsError = null;
  }
  function open(companion: RatingCompanion) {
    selected = companion;
    reviews = null;
    reviewsError = null;
    message = null;
    void loadReviews(1);
  }
  function back() {
    reviewRequest += 1;
    selected = null;
    void load(list.page);
  }

  async function remove() {
    if (!confirm) return;
    const { review } = confirm;
    busy = true; confirmError = null; message = null;
    const response = await sendJson<RatingRemoveResult>('DELETE', `${api}/reviews/${review.id}`);
    busy = false;
    if (!response.ok) { confirmError = response.message; void loadReviews(reviews?.page); return; }
    confirm = null;
    const problem = RATING_PANEL_PROBLEMS[response.data.panel];
    message = { kind: problem ? 'error' : 'success', text: `已刪除評價 ID ${review.id}，評分已重新計算。${problem ?? ''}` };
    void loadReviews(reviews?.page);
    status?.scrollIntoView({ block: 'center' }); // the removed review can be far below the result
  }

  const lines = $derived(confirm ? [
    `陪玩 ${nameOf(confirm.companion.userName)} 的評價 ID ${confirm.review.id}：${formatRating(confirm.review.score)} 分，${formatTime(confirm.review.createdAt)}。`,
    confirm.review.comment ? `評語：「${confirm.review.comment}」` : '沒有留下評語。',
    '刪除後會重新計算平均分數與排行榜，並更新名片貼文上的評分面板。',
    '刪除後無法復原，客戶也不能用同一張邀請重新評分。',
  ] : []);
  const button = 'min-h-10 rounded-md border border-control px-3 text-sm hover:bg-subtle disabled:opacity-40';
</script>

<InviteText url={`${api}/invite-text`} initial={inviteText} />

<section aria-labelledby="remove-heading" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
  <h2 id="remove-heading" class="mb-1 text-lg font-semibold">刪除評價</h2>
  {#if selected}
    <button type="button" class="mb-2 min-h-10 rounded-md px-2 text-sm text-link hover:bg-subtle" onclick={back}>← 選擇其他陪玩</button>
    <h3 class="font-semibold break-words">{nameOf(selected.userName)} <span class="font-mono text-xs font-normal text-label">{selected.userId}</span></h3>
    <p class="mb-2 text-sm text-muted">總評分 {formatRating(selected.score)}・{selected.reviews.toLocaleString('en-US')} 則評價</p>
    <p bind:this={status} class="mb-2 min-h-6 text-sm" role="status" aria-live="polite">
      {#if message}<span class={message.kind === 'error' ? 'text-danger' : 'text-accent'}>{message.text}</span>{/if}
    </p>
    {#if reviewsError}<p class="mb-2 text-sm text-danger" role="alert">{reviewsError}</p>{/if}
    {#if !reviews}{#if !reviewsError}<p class="text-sm text-muted">載入中…</p>{/if}
    {:else if reviews.total === 0}<p class="text-sm text-muted">沒有評價。</p>
    {:else}
      <p class="mb-3 text-xs text-label">管理員可以看到匿名評價的實際評分者，請不要對外透露。</p>
      <ul class="divide-y divide-line">
        {#each reviews.items as review (review.id)}
          <ReviewItem {review}>
            {#snippet action()}
              <button type="button" class={[button, 'text-danger']} aria-label={`刪除評價 ID ${review.id}`}
                onclick={() => { confirmError = null; confirm = { review, companion: selected! }; }}>刪除</button>
            {/snippet}
          </ReviewItem>
        {/each}
      </ul>
      <Pager page={reviews.page} pages={Math.ceil(reviews.total / reviews.pageSize)} total={reviews.total} label="評價" onchange={(page) => loadReviews(page)} />
    {/if}
  {:else}
    <p class="mb-3 text-sm text-muted">先選擇陪玩，再刪除不當的評價。</p>
    <label class="block sm:w-64">
      <span class="sr-only">搜尋陪玩</span>
      <input type="search" bind:value={query} oninput={search} maxlength="50" placeholder="搜尋成員名稱或使用者 ID"
        class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
    </label>
    <p class="my-2 min-h-6 text-sm" role="status" aria-live="polite">
      {#if loading}<span class="text-muted">載入中…</span>{:else if error}<span class="text-danger">{error}</span>{/if}
    </p>
    {#if list.total === 0}
      <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">{query.trim() ? '沒有符合條件的陪玩。' : '還沒有登記任何陪玩。'}</p>
    {:else}
      <ul class="divide-y divide-line">
        {#each list.items as companion (companion.userId)}
          <li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
            <div class="mr-auto min-w-0">
              <p class="font-semibold break-words">{nameOf(companion.userName)}{#if !companion.active}<span class="ml-2 rounded-full bg-subtle px-2 text-xs font-normal text-muted">已解除登記</span>{/if}</p>
              <p class="text-sm text-muted">總評分 {formatRating(companion.score)}・{companion.reviews.toLocaleString('en-US')} 則評價</p>
            </div>
            <button type="button" class={button} disabled={companion.reviews === 0} aria-label={`選擇評價：${nameOf(companion.userName)}`} onclick={() => open(companion)}>選擇評價</button>
          </li>
        {/each}
      </ul>
      <Pager page={list.page} pages={Math.ceil(list.total / list.pageSize)} total={list.total} label="陪玩" onchange={(page) => load(page)} />
    {/if}
  {/if}
</section>

<ConfirmDialog open={Boolean(confirm)} title="確定要刪除這則評價嗎？" confirmLabel="刪除評價" busyLabel="正在刪除…"
  {lines} {busy} error={confirmError} onconfirm={remove} oncancel={() => (confirm = null)} />

<p class="mt-3 text-xs text-label">登記陪玩與發出邀請請使用 <code class="font-mono">/rating</code> 指令。</p>
