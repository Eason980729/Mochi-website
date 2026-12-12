import general from '../../data/general.json';

export interface GuildSettings {
  language: string;
  /** IANA time zone, e.g. "Asia/Taipei". */
  timezone: string;
  /** Components V2 Container accent colour shared by every feature, "#RRGGBB". */
  themeColor: string;
  /** Roles authorised by /admin; members with Discord Administrator always count. */
  adminRoleIds: string[];
  logChannelId: string | null;
  logEvents: string[];
}

export const languages = general.languages;
export const defaultSettings = general.defaults as GuildSettings;
export const commonTimezones = general.commonTimezones;
export const logEventGroups = general.logEventGroups;
export const logEvents = logEventGroups.flatMap((group) => group.events.map((event) => event.value));
