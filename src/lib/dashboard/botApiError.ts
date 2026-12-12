/** A failed bot API call. Server-side only. */
export class BotApiError extends Error {
  /**
   * @param status HTTP status the bot answered with.
   * @param reason The bot's own explanation for a refused request (the same text its slash command
   *   would show, e.g. "這個平台與網址已經在開台通知清單中。"), safe to show to the operator.
   */
  constructor(message: string, readonly status?: number, readonly reason?: string) {
    super(message);
    this.name = 'BotApiError';
  }
}
