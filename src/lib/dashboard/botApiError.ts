import type { ScopeResult } from './owner';

export const BOT_UNAVAILABLE = '無法連線到 Mochi';

/** A failed bot API call. Server-side only. */
export class BotApiError extends Error {
  /**
   * @param status HTTP status the bot answered with, or 503 when unreachable.
   * @param reason The bot's explanation for a refused request, safe to show to the operator.
   * @param retryAfter Seconds to wait when the bot reports a conflict or rate limit.
   * @param savedScope The scope already persisted before a rate-limited sync.
   */
  constructor(
    message: string,
    readonly status?: number,
    readonly reason?: string,
    readonly retryAfter?: number,
    readonly savedScope?: ScopeResult,
  ) {
    super(message);
    this.name = 'BotApiError';
  }
}

export const isBotUnavailable = (cause: unknown) =>
  cause instanceof BotApiError && (cause.status === 401 || cause.status === 503);
