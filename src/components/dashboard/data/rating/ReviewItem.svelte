<script lang="ts">
  /** One review as /rating view shows it to admins: anonymous reviewers are named. */
  import type { Snippet } from 'svelte';
  import { formatTime } from '../../../../lib/dashboard/client';
  import { formatRating, RATING_CRITERIA, type RatingReview } from '../../../../lib/dashboard/data';

  interface Props { review: RatingReview; action?: Snippet }
  let { review, action }: Props = $props();
</script>

<li class="flex flex-wrap items-start gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
  <div class="min-w-0 flex-1 basis-60">
    <p class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span class="text-lg font-semibold">{formatRating(review.score)}</span>
      <span class="text-sm text-muted">{RATING_CRITERIA.map(([key, label]) => `${label} ${review[key]}`).join('・')}</span>
    </p>
    {#if review.comment}<p class="mt-1 break-words whitespace-pre-line">{review.comment}</p>
    {:else}<p class="mt-1 text-sm text-muted">沒有留下評語</p>{/if}
    <p class="mt-1 text-xs break-words text-label">
      {#if review.anonymous}匿名（實際：{review.reviewerName ?? '已不在伺服器'}）{:else}{review.reviewerName ?? '已不在伺服器'}{/if}
      <span class="font-mono">{review.reviewerId}</span>・{formatTime(review.createdAt)}・評價 ID {review.id}
    </p>
  </div>
  {@render action?.()}
</li>
