<script lang="ts">
  /**
   * /giveaway reroll for one ended giveaway: replace one winner, or draw a whole prize again.
   * The winners on screen are sent along, so a list that changed meanwhile is refused, not rerolled.
   */
  import { onMount } from 'svelte';
  import ConfirmDialog from '../ConfirmDialog.svelte';
  import { getJson, sendJson } from '../../../../lib/dashboard/client';
  import {
    giveawayTicket, type GiveawayDetail, type GiveawayPrize, type GiveawayRerollResult, type GiveawayWinner,
  } from '../../../../lib/dashboard/data';

  interface Props {
    /** API address of this giveaway. */
    url: string;
    number: number;
    onclose: () => void;
  }
  let { url, number, onclose }: Props = $props();

  let detail = $state<GiveawayDetail | null>(null);
  let message = $state<{ kind: 'success' | 'warning' | 'error'; lines: string[] } | null>(null);
  let fresh = $state<number[]>([]);
  let busy = $state(false);
  let confirm = $state<{ prize: GiveawayPrize; winner: GiveawayWinner | null; available: number | null } | null>(null);
  let confirmError = $state<string | null>(null);

  const label = (winner: Pick<GiveawayWinner, 'userId' | 'userName' | 'ticketNumber'>) =>
    `${winner.ticketNumber !== null ? `${giveawayTicket(winner.ticketNumber)} ` : ''}${winner.userName ?? `已不在伺服器（${winner.userId}）`}`;

  async function load() {
    const response = await getJson<GiveawayDetail>(url);
    if (response.ok) detail = response.data; else message = { kind: 'error', lines: [response.message] };
  }
  onMount(load);
  async function reload() {
    busy = true; message = null; fresh = [];
    await load();
    busy = false;
  }

  function ask(prize: GiveawayPrize, winner: GiveawayWinner | null) {
    confirmError = null;
    message = null;
    confirm = { prize, winner, available: null };
  }
  async function reroll() {
    if (!confirm) return;
    const { prize, winner, available } = confirm;
    busy = true; confirmError = null;
    const response = await sendJson<GiveawayRerollResult>('POST', `${url}/reroll`, {
      prizeId: prize.id, scope: winner ? 'winner' : 'prize',
      winnerIds: winner ? [winner.id] : prize.winners.map((item) => item.id), allowFewer: available !== null,
    });
    busy = false;
    if (!response.ok) {
      confirm = null;
      message = { kind: 'error', lines: [response.message] };
      void load(); // the list may have changed
      return;
    }
    const result = response.data;
    if (result.status === 'shortage') { confirm = { prize, winner, available: result.available }; return; }
    confirm = null;
    if (result.status === 'running') {
      message = { kind: 'warning', lines: ['重抽還在進行，可能正在公布結果或私訊得獎者。請先不要再重抽，稍後按「重新載入」查看名單；如果過幾分鐘名單仍然沒變，才需要再試一次。'] };
      return;
    }
    detail = result.detail;
    fresh = result.newWinnerIds;
    const winners = result.detail.prizes.flatMap((item) => item.winners).filter((item) => result.newWinnerIds.includes(item.id));
    const problems = [
      winners.length < result.wanted && `名額不足：應抽 ${result.wanted} 名，實抽 ${winners.length} 名。`,
      !result.announced && '結果無法完整公布在 Discord，請確認頻道仍存在，而且 Mochi 可以發送訊息。',
      result.dmFailed > 0 && `有 ${result.dmFailed} 位新得獎者無法收到私訊。`,
    ].filter((line): line is string => Boolean(line));
    message = { kind: problems.length ? 'warning' : 'success', lines: [
      `「${prize.name}」重抽完成。新得獎者：${winners.map(label).join('、')}。${result.replaced.length ? `被取代：${result.replaced.map(label).join('、')}。` : ''}`, ...problems,
    ] };
  }

  const lines = $derived.by(() => {
    if (!confirm || !detail) return [];
    const { prize, winner, available } = confirm;
    const replaced = winner ? 1 : prize.winners.length;
    if (available !== null) return [`將取代目前 ${replaced} 位得獎者，但只能抽出 ${available} 位新得獎者，得獎人數會減少。`, '得獎名單尚未變更，要繼續重抽嗎？'];
    return [
      `抽獎 #${number}「${detail.title}」，獎項「${prize.name}」`,
      winner ? `${label(winner)} 會被取代，重新抽出 1 位。`
        : replaced ? `目前 ${replaced} 位得獎者全部會被取代，重新抽出 ${prize.slots} 位。` : `目前從缺，會抽出 ${prize.slots} 位。`,
      detail.kind === 'raffle' ? '曾經中獎的號碼不會再被抽中。' : '曾經得獎的人不會再被抽中。',
      `重抽後無法復原。Mochi 會在 Discord 公布結果${detail.dmWinners ? '，並私訊新得獎者' : ''}。`,
    ];
  });
</script>

<section class="mt-3 w-full rounded-md border border-line bg-subtle/50 p-4 text-sm" aria-label={`重抽抽獎 #${number}`}>
  <div role="status" aria-live="polite">
    {#if message}
      <div class={['mb-3 space-y-1', message.kind === 'success' ? 'text-accent' : message.kind === 'error' ? 'text-danger' : '']}>
        {#each message.lines as line}<p class="break-words">{line}</p>{/each}
      </div>
    {/if}
  </div>
  {#if !detail}
    {#if !message}<p class="text-muted">載入中…</p>{/if}
  {:else}
    <ul class="divide-y divide-line">
      {#each detail.prizes as prize (prize.id)}
        <li class="py-3 first:pt-0">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p class="mr-auto min-w-0 break-words"><span class="font-semibold">{prize.name}</span> <span class="text-muted">{prize.slots} 名</span></p>
            <button type="button" class="min-h-10 rounded-md border border-control bg-surface px-3 hover:bg-subtle disabled:opacity-40" disabled={busy}
              aria-label={`重抽整個獎項「${prize.name}」`} onclick={() => ask(prize, null)}>重抽整個獎項</button>
          </div>
          {#if prize.winners.length === 0}<p class="mt-1 text-muted">從缺</p>
          {:else}
            <ul class="mt-2 grid gap-2 lg:grid-cols-2">
              {#each prize.winners as winner (winner.id)}
                <li class="flex items-center gap-3 rounded-md border border-line bg-surface px-3 py-1.5">
                  {#if winner.ticketNumber !== null}<span class="font-mono text-accent">{giveawayTicket(winner.ticketNumber)}</span>{/if}
                  <span class={['mr-auto min-w-0 break-words', winner.userName === null && 'text-muted']}>{winner.userName ?? '已不在伺服器'}
                    {#if fresh.includes(winner.id)}<span class="ml-1 rounded-full bg-tint px-2 text-xs text-accent">新得獎</span>{/if}
                    {#if winner.dmStatus === 'failed'}<span class="ml-1 text-xs text-danger">私訊失敗</span>{/if}
                  </span>
                  <button type="button" class="min-h-10 shrink-0 rounded-md px-2 text-link hover:bg-subtle disabled:opacity-40" disabled={busy}
                    aria-label={`重抽 ${label(winner)}`} onclick={() => ask(prize, winner)}>重抽</button>
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <div class="mt-2 flex flex-wrap gap-2">
    <button type="button" class="min-h-10 rounded-md px-3 text-muted hover:bg-subtle hover:text-ink disabled:opacity-40" disabled={busy} onclick={reload}>重新載入</button>
    <button type="button" class="min-h-10 rounded-md px-3 text-muted hover:bg-subtle hover:text-ink disabled:opacity-40" disabled={busy} onclick={onclose}>收起</button>
  </div>
</section>

<ConfirmDialog open={Boolean(confirm)} title={confirm?.available != null ? '符合資格的人數不足' : '確定要重抽嗎？'}
  confirmLabel={confirm?.available != null ? '仍要重抽' : '重抽'} cancelLabel="返回" busyLabel="正在重抽…"
  {lines} {busy} error={confirmError} onconfirm={reroll} oncancel={() => (confirm = null)} />
