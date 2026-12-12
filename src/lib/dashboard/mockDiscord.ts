/**
 * Discord behaviour the mock bot API needs to imitate. Server-side only.
 */
import { BotApiError, DISCORD_UNAVAILABLE } from './botApiError';
import { CHANNEL_RENAME_LIMIT } from './data';

/** Recent renames per channel ID (epoch ms). */
const renames = new Map<string, number[]>();
/** Channels whose next rename finds Discord unreachable (one attempt each). */
const outages = new Set<string>();

/**
 * Discord lets a channel be renamed about twice per 10 minutes. The real bot API must not wait the
 * limit out (discord.py would sleep): it answers 429 with retry_after so the dashboard can say so.
 */
export function mockRename(channelId: string, now = Date.now()) {
  // The bot answers 503 when the request to Discord gets no HTTP response (connection, TLS, timeout).
  if (outages.delete(channelId)) throw new BotApiError('Discord unreachable', 503, DISCORD_UNAVAILABLE);
  const windowMs = CHANNEL_RENAME_LIMIT.windowSeconds * 1000;
  const recent = (renames.get(channelId) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= CHANNEL_RENAME_LIMIT.count) {
    const retryAfter = Math.ceil((recent[0] + windowMs - now) / 1000);
    throw new BotApiError('Discord rate limit', 429, 'Discord 限制同一個頻道 10 分鐘內只能改名 2 次。', retryAfter);
  }
  renames.set(channelId, [...recent, now]);
}

/** Seed renames that already happened, e.g. to try the rate limit right away. */
export function mockRenamedAt(channelId: string, minutesAgo: number[]) {
  renames.set(channelId, minutesAgo.map((minutes) => Date.now() - minutes * 60_000));
}

/** Make the next rename of this channel fail as if Discord could not be reached; a retry works. */
export function mockDiscordOutage(channelId: string) {
  outages.add(channelId);
}

/** A CSV like the bot's (utf-8-sig, one row per message). */
export function mockCsv(header: string[], rows: string[][]) {
  const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return `﻿${[header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
