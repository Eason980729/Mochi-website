/** Helpers for the dashboard's JSON API routes (/api/guilds/...), called by the islands. */
import type { APIContext } from 'astro';
import { BotApiError, getBotApi } from './botApi';

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export const fail = (status: number, message: string, errors?: Record<string, string>) => json({ error: message, errors }, status);

/**
 * The one answer for an API path that does not exist, and for owner APIs called by anyone else:
 * byte-for-byte the same, so owner routes cannot be told apart from missing ones.
 */
export const notFound = () => json({ error: 'Not found' }, 404);

/** Same-origin JSON writes only: blocks cross-site form posts on top of the SameSite cookie. */
export async function readJsonBody(context: APIContext): Promise<unknown | Response> {
  const origin = context.request.headers.get('origin');
  if (!origin || origin !== context.url.origin) return fail(403, '請求來源不正確。');
  if (!context.request.headers.get('content-type')?.includes('application/json')) return fail(415, '請以 JSON 送出。');
  try {
    return await context.request.json();
  } catch {
    return fail(400, '資料格式不正確。');
  }
}

/** The signed-in user, and only if the bot lists this guild for them; otherwise an error Response. */
export async function requireGuild(context: APIContext): Promise<{ userId: string; guildId: string } | Response> {
  const user = context.locals.user;
  if (!user) return fail(401, '請重新登入。');
  const guildId = context.params.guildId ?? '';
  const guilds = await getBotApi().getUserGuilds(user.id);
  if (!guilds.some((guild) => guild.id === guildId)) return fail(404, '找不到這個伺服器，或你沒有權限。');
  return { userId: user.id, guildId };
}

const waitText = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const rest = Math.ceil(seconds % 60);
  return minutes ? `${minutes} 分${rest ? ` ${rest} 秒` : '鐘'}` : `${rest} 秒`;
};

export function botError(error: unknown) {
  if (error instanceof BotApiError) {
    // Discord rate limit (e.g. renaming a channel): say how long to wait.
    if (error.status === 429) {
      const wait = error.retryAfter ? `請在 ${waitText(error.retryAfter)}後再試。` : '請稍後再試。';
      return json({ error: `${error.reason ?? 'Discord 暫時限制了這個操作。'}${wait}`, retryAfter: error.retryAfter ?? null }, 429);
    }
    // The bot refused with its command's own explanation (e.g. "這個場次已經不是進行中。").
    if (error.reason && error.status && error.status < 500) return fail(error.status === 403 ? 403 : error.status === 404 ? 404 : 400, error.reason);
    if (error.reason && error.status === 503) return fail(503, error.reason);
    if (error.status === 403) return fail(403, '你沒有權限變更這項設定。');
    if (error.status === 404) return fail(404, '找不到這個項目。');
    if (error.status === 400 || error.status === 422) return fail(400, 'Mochi 拒絕了這個設定，請檢查內容。');
  }
  console.error('Bot API request failed', error);
  return fail(502, '暫時無法連線到 Mochi，請稍後再試。');
}
