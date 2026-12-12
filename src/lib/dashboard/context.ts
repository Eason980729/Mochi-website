import type { AstroGlobal } from 'astro';
import { BotApiError, getBotApi, type Guild } from './botApi';
import { features, type Feature } from './manifest';
import type { SessionUser } from './session';

export interface GuildFeatureView extends Feature {
  enabled: boolean;
}

export interface GuildContext {
  user: SessionUser;
  guild: Guild;
  /** Manifest features this guild may use (Global + bound), in manifest order. */
  features: GuildFeatureView[];
  owner: boolean;
}

/**
 * Everything a /dashboard/[guildId] page needs. Returns null when the guild is not one the bot
 * reports for this user (no access, bot not in it, or unknown): the page answers 404 (NOT_FOUND)
 * so guild IDs cannot be probed.
 */
export async function loadGuildContext(Astro: AstroGlobal): Promise<GuildContext | null> {
  const user = Astro.locals.user;
  const guildId = Astro.params.guildId;
  if (!user || !guildId) return null;
  const api = getBotApi();
  try {
    const [guilds, access] = await Promise.all([api.getUserGuilds(user.id), api.getUserAccess(user.id)]);
    const guild = guilds.find((item) => item.id === guildId);
    if (!guild) return null;
    const states = new Map((await api.getGuildFeatures(user.id, guild.id)).map((state) => [state.id, state.enabled]));
    return {
      user,
      guild,
      owner: access.owner,
      features: features
        .filter((feature) => feature.scope !== 'owner' && states.has(feature.id))
        .map((feature) => ({ ...feature, enabled: states.get(feature.id) ?? false })),
    };
  } catch (error) {
    if (error instanceof BotApiError && (error.status === 403 || error.status === 404)) return null;
    throw error;
  }
}

/** Dashboard 404, rendered in place with `return Astro.rewrite(NOT_FOUND)`. */
export const NOT_FOUND = '/dashboard/not-found';
