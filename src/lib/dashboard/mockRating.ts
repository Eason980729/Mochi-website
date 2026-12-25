/** Mock of the bot API's /rating endpoints (spec §7). Server-side only. */
import { BotApiError } from './botApiError';
import { RATING_MIN_RANK_REVIEWS, RATING_PAGE_SIZE, type Page, type RatingCompanion, type RatingCompanionReviews, type RatingInviteText, type RatingRemoveResult, type RatingReview } from './data';

interface MockCompanion { userId: string; userName: string | null; active: boolean; reviews: RatingReview[] }

const names = ['hana', 'kuro', 'yuki', 'ren', '小麻糬', 'sora', 'mika', 'taro', '阿凱', 'nana'];
const comments = ['技術很好，下次還會再約！', '', '很有耐心，\n全程都有溝通。', '準時上線。', ''];
/** Half-up to one decimal from whole-number sums, like the bot. */
const average = (sum: number, count: number) => (count ? Math.floor((sum * 10) / count + 0.5) / 10 : null);

/** 30 companions (two pages): most ranked, some with fewer than 3 reviews or none, one who left, three unregistered. */
function seed(): MockCompanion[] {
  let id = 0;
  return Array.from({ length: 30 }, (_, index) => ({
    userId: String(620000000000000001n + BigInt(index)),
    userName: index === 7 ? null : `${names[index % 10]}${index >= 10 ? index : ''}`,
    active: index < 27,
    reviews: Array.from({ length: index === 0 ? 40 : index % 6 }, (_, step): RatingReview => {
      const [skill, attitude, interaction] = [5 - ((index + step) % 3), 5 - (step % 2), 5 - ((index * step) % 4)];
      const reviewer = (index + step) % 9;
      return {
        id: ++id, reviewerId: String(630000000000000001n + BigInt(reviewer)), reviewerName: reviewer === 8 ? null : `客戶 ${names[reviewer]}`,
        anonymous: step % 3 === 1, skill, attitude, interaction, score: average(skill + attitude + interaction, 3)!,
        comment: comments[(index + step) % comments.length], createdAt: new Date(Date.now() - (index * 300 + (40 - step) * 700) * 60_000).toISOString(),
      };
    }).reverse(),
  }));
}

const stores = new Map<string, MockCompanion[]>();
function store(guildId: string) {
  if (!stores.has(guildId)) stores.set(guildId, guildId === '100000000000000001' ? seed() : []);
  return stores.get(guildId)!;
}

/** Ranked companions first (exact average, then review count), then other registered ones, then unregistered ones. */
function companions(guildId: string): RatingCompanion[] {
  const rows = store(guildId).map(({ userId, userName, active, reviews }) => {
    const sum = (key: 'skill' | 'attitude' | 'interaction') => reviews.reduce((total, review) => total + review[key], 0);
    const [skill, attitude, interaction, count] = [sum('skill'), sum('attitude'), sum('interaction'), reviews.length];
    return {
      exact: count ? (skill + attitude + interaction) / count : 0,
      item: {
        userId, userName, active, rank: null as number | null, reviews: count, score: average(skill + attitude + interaction, 3 * count),
        skill: average(skill, count), attitude: average(attitude, count), interaction: average(interaction, count),
        cardUrl: `https://discord.com/channels/${guildId}/${BigInt(userId) + 20000000000000000n}`,
      },
    };
  });
  const ranked = rows.filter(({ item }) => item.active && item.reviews >= RATING_MIN_RANK_REVIEWS)
    .sort((a, b) => b.exact - a.exact || b.item.reviews - a.item.reviews);
  ranked.forEach(({ item }, index) => { item.rank = index + 1; });
  const rest = rows.filter(({ item }) => item.rank === null);
  return [...ranked, ...rest.filter(({ item }) => item.active), ...rest.filter(({ item }) => !item.active)].map(({ item }) => item);
}

export const mockRatingFacts = (guildId: string) => ({
  companions: store(guildId).filter((item) => item.active).length,
  reviews: store(guildId).reduce((sum, item) => sum + item.reviews.length, 0),
});

function paginate<T>(all: T[], query: URLSearchParams): Page<T> {
  const page = Math.max(1, Number(query.get('page')) || 1);
  return { items: all.slice((page - 1) * RATING_PAGE_SIZE, page * RATING_PAGE_SIZE), total: all.length, page, pageSize: RATING_PAGE_SIZE };
}

const DEFAULT_INVITE = '{客戶} 請為以下陪玩評分，每位陪玩分開評分。';
const inviteTexts = new Map<string, string>();

export function mockRating(guildId: string, route: string, parts: string[], body: Record<string, unknown>, query: URLSearchParams): unknown {
  if (route === 'GET /rating/companions') {
    const q = (query.get('q') ?? '').trim().toLowerCase();
    const status = query.get('status');
    return paginate(companions(guildId).filter((item) => (!status || item.active === (status === 'active'))
      && (!q || item.userId === q || (item.userName ?? '').toLowerCase().includes(q))), query);
  }
  if (route === 'GET /rating/companions/:/reviews') { // /rating view, newest first
    const companion = companions(guildId).find((item) => item.userId === parts[2]);
    if (!companion) throw new BotApiError('Not a companion', 404, '這位成員不是登記的陪玩。');
    const { reviews } = store(guildId).find((item) => item.userId === parts[2])!;
    return { companion, ...paginate(reviews, query) } satisfies RatingCompanionReviews;
  }
  if (route === 'DELETE /rating/reviews/:') { // /rating remove; the third companion's card post is gone
    const all = store(guildId);
    const index = all.findIndex((item) => item.reviews.some((review) => review.id === Number(parts[2])));
    if (index < 0) throw new BotApiError('No such review', 404, `找不到評價 ID ${parts[2]}，或它已經被刪除。`);
    all[index].reviews = all[index].reviews.filter((review) => review.id !== Number(parts[2]));
    return { panel: index === 2 ? 'thread_missing' : 'updated' } satisfies RatingRemoveResult;
  }
  if (route === 'POST /rating/invite-text') { // /rating invite_text: the default text is stored as "none"
    if (body.body && body.body !== DEFAULT_INVITE) inviteTexts.set(guildId, body.body as string); else inviteTexts.delete(guildId);
  }
  if (parts[1] === 'invite-text') return { body: inviteTexts.get(guildId) ?? null, default: DEFAULT_INVITE } satisfies RatingInviteText;
  throw new BotApiError(`Mock has no route ${route}`, 404);
}
