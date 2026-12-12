/**
 * Guild-wide settings (the dashboard's 權限 page). The bot only speaks Traditional Chinese and
 * runs on Asia/Taipei, and each feature keeps its own colour, so permissions are all there is.
 */
export interface GuildSettings {
  /** Roles authorised by /admin; members with Discord Administrator always count. */
  adminRoleIds: string[];
}

export const defaultSettings: GuildSettings = { adminRoleIds: [] };
