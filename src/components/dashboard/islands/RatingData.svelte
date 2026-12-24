<script lang="ts">
  /**
   * 陪玩評分 (/rating, read-only): every companion with their averages and rank, and one companion's
   * reviews. Registering, inviting and removing reviews stay commands (spec §6).
   */
  import Pager from '../data/Pager.svelte';
  import { formatTime, getJson } from '../../../lib/dashboard/client';
  import { formatRating, RATING_MIN_RANK_REVIEWS, type Page, type RatingCompanion, type RatingCompanionReviews } from '../../../lib/dashboard/data';

  interface Props { guildId: string; initial: Page<RatingCompanion> }
  let { guildId, initial }: Props = $props();

  const api = `/api/guilds/${guildId}/data/rating/companions`;
  let list = $state<Page<RatingCompanion>>(initial);
  let query = $state('');
  let status = $state('');
  let loading = $state(false);
  let error = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Only the latest request may update what is shown. */
  let listRequest = 0;
  let reviewRequest = 0;

  let selected = $state<RatingCompanion | null>(null);
  let reviews = $state<RatingCompanionReviews | null>(null);
  let reviewsLoading = $state(false);
  let reviewsError = $state<string | null>(null);

  const criteria = [['skill', '技術水平'], ['attitude', '服務態度'], ['interaction', '局內互動']] as const;

  async function load(page = 1) {
    clearTimeout(timer);
    const request = ++listRequest;
    loading = true;
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set('q', query.trim());
    if (status) params.set('status', status);
    const response = await getJson<Page<RatingCompanion>>(`${api}?${params}`);
    if (request !== listRequest) return;
    loading = false;
    if (response.ok) { list = response.data; error = null; } else error = response.message;
  }
  function search() {
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 250);
  }

  async function loadReviews(page = 1) {
    if (!selected) return;
    const request = ++reviewRequest;
    reviewsLoading = true;
    const response = await getJson<RatingCompanionReviews>(`${api}/${selected.userId}/reviews?page=${page}`);
    if (request !== reviewRequest) return;
    reviewsLoading = false;
    if (response.ok) { reviews = response.data; selected = response.data.companion; reviewsError = null; } else reviewsError = response.message;
  }
  function open(companion: RatingCompanion) {
    selected = companion;
    reviews = null;
    reviewsError = null;
    void loadReviews(1);
  }
  function back() {
    reviewRequest += 1;
    selected = null;
    void load(list.page);
  }
</script>

{#snippet inactive()}<span class="rounded-full bg-subtle px-2 text-xs text-muted">已解除登記</span>{/snippet}

{#if selected}
  <button type="button" class="mb-3 min-h-10 rounded-md px-2 text-sm text-link hover:bg-subtle" onclick={back}>← 返回陪玩列表</button>

  <section class="mb-4 rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="companion-name">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 id="companion-name" class="min-w-0 text-xl font-semibold break-words">{selected.userName ?? '已不在伺服器'}</h2>
      {#if !selected.active}{@render inactive()}{/if}
      <a class="text-sm text-link hover:underline" href={selected.cardUrl} target="_blank" rel="noreferrer">前往名片貼文</a>
    </div>
    <p class="mb-4 font-mono text-xs text-label">{selected.userId}</p>
    <dl class="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
      <div><dt class="text-label">總評分</dt><dd class="text-lg font-semibold">{formatRating(selected.score)}</dd></div>
      {#each criteria as [key, label] (key)}<div><dt class="text-label">{label}</dt><dd class="text-lg">{formatRating(selected[key])}</dd></div>{/each}
      <div><dt class="text-label">評價數</dt><dd class="text-lg">{selected.reviews.toLocaleString('en-US')}</dd></div>
      <div><dt class="text-label">排行榜</dt><dd class="text-lg">{selected.rank === null ? '未列入' : `第 ${selected.rank} 名`}</dd></div>
    </dl>
  </section>

  <section class="rounded-lg border border-line bg-surface p-5 sm:p-6" aria-labelledby="reviews-heading">
    <h3 id="reviews-heading" class="mb-3 font-semibold">評價</h3>
    {#if reviewsError}<p class="mb-2 text-sm text-danger" role="alert">{reviewsError}</p>{/if}
    {#if !reviews}{#if reviewsLoading}<p class="text-sm text-muted" role="status">載入中…</p>{/if}
    {:else if reviews.total === 0}<p class="text-sm text-muted">還沒有評價。</p>
    {:else}
      <p class="mb-3 text-xs text-label">管理員可以看到匿名評價的實際評分者，請不要對外透露。名片面板上只會顯示「匿名」。</p>
      <ul class="divide-y divide-line" aria-busy={reviewsLoading}>
        {#each reviews.items as review (review.id)}
          <li class="py-3 first:pt-0 last:pb-0">
            <p class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span class="text-lg font-semibold">{formatRating(review.score)}</span>
              <span class="text-sm text-muted">{criteria.map(([key, label]) => `${label} ${review[key]}`).join('・')}</span>
            </p>
            {#if review.comment}<p class="mt-1 break-words whitespace-pre-line">{review.comment}</p>
            {:else}<p class="mt-1 text-sm text-muted">沒有留下評語</p>{/if}
            <p class="mt-1 text-xs break-words text-label">
              {#if review.anonymous}匿名（實際：{review.reviewerName ?? '已不在伺服器'}）{:else}{review.reviewerName ?? '已不在伺服器'}{/if}
              <span class="font-mono">{review.reviewerId}</span>・{formatTime(review.createdAt)}・評價 ID {review.id}
            </p>
          </li>
        {/each}
      </ul>
      <Pager page={reviews.page} pages={Math.ceil(reviews.total / reviews.pageSize)} total={reviews.total} label="評價" onchange={(page) => loadReviews(page)} />
    {/if}
  </section>
{:else}
  <section aria-labelledby="rating-heading" class="rounded-lg border border-line bg-surface p-5 sm:p-6">
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h2 id="rating-heading" class="mr-auto text-lg font-semibold">陪玩列表</h2>
      <label>
        <span class="sr-only">狀態</span>
        <select bind:value={status} onchange={() => load(1)} class="min-h-10 rounded-md border border-control bg-surface px-3 text-sm">
          <option value="">全部狀態</option>
          <option value="active">登記中</option>
          <option value="inactive">已解除登記</option>
        </select>
      </label>
      <label class="w-full sm:w-64">
        <span class="sr-only">搜尋陪玩</span>
        <input type="search" bind:value={query} oninput={search} maxlength="50" placeholder="搜尋成員名稱或使用者 ID"
          class="min-h-10 w-full rounded-md border border-control bg-surface px-3 text-sm" />
      </label>
    </div>
    <p class="mb-3 text-xs text-label">依排行榜名次排列；評價少於 {RATING_MIN_RANK_REVIEWS} 則的陪玩不列入排行，排在後面。點名稱可查看評價。</p>
    <p class="mb-2 min-h-6 text-sm" role="status" aria-live="polite">
      {#if loading}<span class="text-muted">載入中…</span>{:else if error}<span class="text-danger">{error}</span>{/if}
    </p>
    {#if list.total === 0}
      <p class="rounded-md border border-dashed border-line px-4 py-6 text-center text-muted">{query.trim() || status ? '沒有符合條件的陪玩。' : '還沒有登記任何陪玩。'}</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="w-full min-w-[36rem] text-left text-sm">
          <caption class="sr-only">陪玩列表</caption>
          <thead class="border-b border-line text-label">
            <tr>
              <th scope="col" class="py-2 pr-3 font-normal">名次</th>
              <th scope="col" class="py-2 pr-3 font-normal">陪玩</th>
              <th scope="col" class="py-2 pr-3 text-right font-normal">總評分</th>
              {#each criteria as [key, label] (key)}<th scope="col" class="py-2 pr-3 text-right font-normal whitespace-nowrap">{label}</th>{/each}
              <th scope="col" class="py-2 text-right font-normal">評價數</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            {#each list.items as companion (companion.userId)}
              <tr class="align-top">
                <td class="py-2 pr-3">{companion.rank ?? '—'}</td>
                <td class="py-2 pr-3">
                  <button type="button" class="text-left font-semibold break-words text-link hover:underline" onclick={() => open(companion)}>{companion.userName ?? '已不在伺服器'}</button>
                  {#if !companion.active}{@render inactive()}{/if}
                  <span class="block font-mono text-xs text-label">{companion.userId}</span>
                </td>
                <td class="py-2 pr-3 text-right font-semibold">{formatRating(companion.score)}</td>
                {#each criteria as [key] (key)}<td class="py-2 pr-3 text-right">{formatRating(companion[key])}</td>{/each}
                <td class="py-2 text-right">{companion.reviews.toLocaleString('en-US')}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={Math.ceil(list.total / list.pageSize)} total={list.total} label="陪玩" onchange={(page) => load(page)} />
    {/if}
  </section>
{/if}

<p class="mt-3 text-xs text-label">登記陪玩、發出邀請與刪除評價請使用 <code class="font-mono">/rating</code> 指令。</p>
