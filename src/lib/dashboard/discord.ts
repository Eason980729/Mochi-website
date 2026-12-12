/** Discord OAuth2 (identify guilds) and CDN helpers for the dashboard. */
import { DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET } from 'astro:env/server';
import type { SessionUser } from './session';

const API = 'https://discord.com/api/v10';
const CDN = 'https://cdn.discordapp.com';

export const oauthConfigured = () => Boolean(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET);
export const redirectUri = (origin: string) => `${origin}/api/auth/callback`;

export function authorizeUrl(origin: string, state: string) {
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID ?? '',
    response_type: 'code',
    redirect_uri: redirectUri(origin),
    scope: 'identify guilds',
    state,
    prompt: 'none',
  }).toString();
  return url;
}

/** Exchanges the OAuth code and reads the Discord profile; the token itself is not kept. */
export async function fetchUserFromCode(origin: string, code: string): Promise<SessionUser> {
  const tokenResponse = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: DISCORD_CLIENT_ID ?? '',
      client_secret: DISCORD_CLIENT_SECRET ?? '',
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(origin),
    }),
  });
  if (!tokenResponse.ok) throw new Error(`Discord token exchange failed (${tokenResponse.status})`);
  const token = await tokenResponse.json() as { access_token: string; token_type: string };
  const userResponse = await fetch(`${API}/users/@me`, {
    headers: { Authorization: `${token.token_type} ${token.access_token}` },
  });
  if (!userResponse.ok) throw new Error(`Discord profile request failed (${userResponse.status})`);
  const user = await userResponse.json() as { id: string; username: string; global_name?: string | null; avatar: string | null };
  return { id: user.id, name: user.global_name || user.username, avatar: user.avatar };
}

export function avatarUrl(user: SessionUser, size = 64) {
  if (user.avatar) return `${CDN}/avatars/${user.id}/${user.avatar}.png?size=${size}`;
  const index = /^\d+$/.test(user.id) ? Number((BigInt(user.id) >> 22n) % 6n) : 0;
  return `${CDN}/embed/avatars/${index}.png`;
}

export function guildIconUrl(guild: { id: string; icon: string | null }, size = 96) {
  return guild.icon ? `${CDN}/icons/${guild.id}/${guild.icon}.png?size=${size}` : null;
}

/** Up to two characters for a guild without an icon, like Discord's own initials badge. */
export function guildInitials(name: string) {
  const words = name.trim().split(/\s+/);
  if (words.length > 1 && /^[\x20-\x7e]+$/.test(name)) return words.slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  return Array.from(name.trim()).slice(0, 2).join('');
}
