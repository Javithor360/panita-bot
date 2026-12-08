import { config } from 'dotenv';
import { DEFAULT_AVATAR_CRACKED, DEFAULT_AVATAR_PREMIUM, DEFAULT_AVATAR_SKIN } from '../lib/minecraft';
import { MODERATION_MODES, type ModerationMode } from '../features/ask/moderation';
import { URLS } from './constants';

config();

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`[Config] Missing required environment variable: ${name}`);
  }
  return value;
};

const optional = (name: string): string | undefined => process.env[name] || undefined;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** The API base URL. The service key travels in every request, so only https (or a local server) is accepted. */
const apiUrl = (): string => {
  const raw = optional('PANITA_API_URL') ?? URLS.api;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('[Config] PANITA_API_URL is not a valid URL');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname))) {
    throw new Error('[Config] PANITA_API_URL must use https (http is only allowed for localhost)');
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
};

const SNOWFLAKE = /^\d{17,20}$/;

/** An optional Discord id. */
const optionalId = (name: string): string | undefined => {
  const value = optional(name);
  if (value !== undefined && !SNOWFLAKE.test(value)) throw new Error(`[Config] ${name} must be a Discord id`);
  return value;
};

/** The secret of the Minecraft bridge. Long enough to be a random key, never logged. */
const bridgeKey = (): string | undefined => {
  const value = optional('BRIDGE_KEY');
  if (value !== undefined && value.length < 16) throw new Error('[Config] BRIDGE_KEY must have at least 16 characters');
  return value;
};

/** A head template. It is fetched by Discord, so only http and https are accepted. */
const avatarTemplate = (name: string, fallback: string): string => {
  const value = optional(name) ?? fallback;
  if (!/^https?:\/\//.test(value)) throw new Error(`[Config] ${name} must be an http or https address`);
  return value;
};

const resourcePackUrl = (): string | undefined => {
  const value = optional('MC_RESOURCE_PACK_URL');
  if (value !== undefined && !/^https:\/\//.test(value)) throw new Error('[Config] MC_RESOURCE_PACK_URL must be an https address');
  return value;
};

/** The UUID of Enriquecraft 6 in the API. */
const ENRIQUECRAFT_6_INSTANCE = '3298f695-488b-4ba4-9d27-b3c44412ec0b';

const modpackInstance = (): string => {
  const value = optional('MODPACK_INSTANCE_ID') ?? ENRIQUECRAFT_6_INSTANCE;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error('[Config] MODPACK_INSTANCE_ID must be the UUID of an instance');
  return value;
};

const booleanFlag = (name: string, fallback: boolean): boolean => {
  const value = optional(name);
  return value === undefined ? fallback : ['1', 'true', 'yes', 'si'].includes(value.toLowerCase());
};

/** Minutes between runs of the Minecraft sync. Discord allows about two topic edits every ten minutes. */
const syncMinutes = (): number => Math.max(10, Number(optional('MC_SYNC_MINUTES') ?? 15) || 15);

/** The Cloudinary account of the website, which the quick upload of the gallery stores its photos in. */
export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** Without a gallery channel there is no quick upload, so Cloudinary is only required together with it. */
const cloudinaryConfig = (galleryChannelId: string | undefined): CloudinaryConfig | undefined => {
  const cloudName = optional('CLOUDINARY_CLOUD_NAME');
  const apiKey = optional('CLOUDINARY_API_KEY');
  const apiSecret = optional('CLOUDINARY_API_SECRET');
  if (cloudName && apiKey && apiSecret) return { cloudName, apiKey, apiSecret };
  if (galleryChannelId) {
    throw new Error('[Config] GALLERY_CHANNEL_ID needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET');
  }
  return undefined;
};

/** An integer from the environment within `[min, max]`, or the fallback when it is not set. */
const integerInRange = (name: string, fallback: number, min: number, max: number): number => {
  const raw = optional(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`[Config] ${name} must be an integer between ${min} and ${max}`);
  }
  return value;
};

/** Words the answers of `/ask` must never contain, from a comma-separated list. Kept in the environment so they are not written in the prompt or the repository. */
const wordList = (name: string): string[] =>
  (optional(name) ?? '').split(',').map(word => word.trim().toLowerCase()).filter(Boolean);

/** A comma-separated list of Discord ids; empty when the variable is not set. */
const idList = (name: string): string[] => {
  const ids = (optional(name) ?? '').split(',').map(id => id.trim()).filter(Boolean);
  for (const id of ids) {
    if (!SNOWFLAKE.test(id)) throw new Error(`[Config] ${name} must be a comma-separated list of Discord ids`);
  }
  return [...new Set(ids)];
};

/** How much `/ask` thinks before it answers; `off` sends no reasoning setting at all. */
const REASONING_EFFORTS = ['off', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
type AskReasoningEffort = (typeof REASONING_EFFORTS)[number];

const askReasoningEffort = (): AskReasoningEffort => {
  const value = (optional('ASK_REASONING_EFFORT') ?? 'low').toLowerCase();
  if (!(REASONING_EFFORTS as readonly string[]).includes(value)) {
    throw new Error(`[Config] ASK_REASONING_EFFORT must be one of ${REASONING_EFFORTS.join(', ')}`);
  }
  return value as AskReasoningEffort;
};

/** The effort for the answers about opinions and ratings: `same` leaves it to `ASK_REASONING_EFFORT`. */
const OPINION_EFFORTS = ['same', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
type AskOpinionEffort = (typeof OPINION_EFFORTS)[number];

const askOpinionEffort = (): AskOpinionEffort => {
  const value = (optional('ASK_OPINION_REASONING_EFFORT') ?? 'medium').toLowerCase();
  if (!(OPINION_EFFORTS as readonly string[]).includes(value)) {
    throw new Error(`[Config] ASK_OPINION_REASONING_EFFORT must be one of ${OPINION_EFFORTS.join(', ')}`);
  }
  return value as AskOpinionEffort;
};

/** How strict `/ask` is with what people write: `off`, `severe` (only the worst is refused) or `strict` (what OpenAI flags). */
const askModeration = (): ModerationMode => {
  const value = (optional('ASK_MODERATION') ?? 'severe').toLowerCase();
  if (!(MODERATION_MODES as readonly string[]).includes(value)) {
    throw new Error(`[Config] ASK_MODERATION must be one of ${MODERATION_MODES.join(', ')}`);
  }
  return value as ModerationMode;
};

/** The sampling temperature of the answers of `/ask` (0 to 2), or `undefined` to leave it to the model. */
const askTemperature = (): number | undefined => {
  const raw = optional('ASK_TEMPERATURE');
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 2) throw new Error('[Config] ASK_TEMPERATURE must be a number between 0 and 2');
  return value;
};

const GALLERY_CHANNEL_ID = optionalId('GALLERY_CHANNEL_ID');

/**
 * Validated environment. This is the only module allowed to read `process.env`.
 */
export const env = {
  DISCORD_TOKEN: required('DISCORD_TOKEN'),
  PANITA_API_KEY: required('PANITA_API_KEY'),
  PANITA_API_URL: apiUrl(),
  STAFF_ROLE_ID: required('STAFF_ROLE_ID'),
  DEVELOPER_ID: required('DEVELOPER_ID'),
  ALT_ROLE_ID: required('ALT_ROLE_ID'),
  /** When set, slash commands are registered per-guild and events outside this guild are ignored. */
  GUILD_ID: optional('GUILD_ID'),
  /** Optional override; otherwise resolved from the token's application. */
  CLIENT_ID: optional('CLIENT_ID'),
  PORT: Number(optional('PORT') ?? 3005),
  /** Secret of the Minecraft bridge; without it the bridge is off. */
  BRIDGE_KEY: bridgeKey(),
  /** Discord channel of the global chat of the server, and (later) of its staff chat. */
  MC_CHANNEL_GLOBAL: optionalId('MC_CHANNEL_GLOBAL'),
  MC_CHANNEL_STAFF: optionalId('MC_CHANNEL_STAFF'),
  /** Role given to a linked member when they join the Minecraft server. */
  MC_JOINED_ROLE_ID: optionalId('MC_JOINED_ROLE_ID'),
  /** Folder with the game's fonts for the pictures of `/playerlist` and `/playerinfo`, made by `npm run assets:minecraft`. */
  MC_ASSETS_DIR: optional('MC_ASSETS_DIR') ?? 'data/minecraft-assets',
  /** The game version whose fonts are downloaded when the folder is empty; the latest release when not set. */
  MC_GAME_VERSION: optional('MC_GAME_VERSION'),
  /** A resource pack to take extra fonts from (the rank icons); it is downloaded by the bot, so only http and https are accepted. */
  MC_RESOURCE_PACK_URL: resourcePackUrl(),
  /** The instance whose latest published pack `modpack` sends as an `.mrpack`: Enriquecraft 6 unless another is set. */
  MODPACK_INSTANCE_ID: modpackInstance(),
  /** Where the built `.mrpack` is kept until a newer version is published. */
  MODPACK_DIR: optional('MODPACK_DIR') ?? 'data/modpack',
  MC_AVATAR_PREMIUM: avatarTemplate('MC_AVATAR_PREMIUM', DEFAULT_AVATAR_PREMIUM),
  MC_AVATAR_CRACKED: avatarTemplate('MC_AVATAR_CRACKED', DEFAULT_AVATAR_CRACKED),
  MC_AVATAR_SKIN: avatarTemplate('MC_AVATAR_SKIN', DEFAULT_AVATAR_SKIN),
  /** The topic moved to `config/minecraft-messages.yml`; this only lets the bot say that the variable is no longer read. */
  MC_TOPIC_TEMPLATE_IGNORED: optional('MC_TOPIC_TEMPLATE') !== undefined,
  /** While true the sync only logs what it would change. */
  MC_SYNC_DRY_RUN: booleanFlag('MC_SYNC_DRY_RUN', true),
  MC_SYNC_MINUTES: syncMinutes(),
  /** Public channel (`#comandos`) for a password reset when the member's DMs are closed and they agree to it. Without it that fallback fails. */
  PASSWORD_RESET_CHANNEL_ID: optionalId('PASSWORD_RESET_CHANNEL_ID'),
  /** Channel where a trusted author's photo post can be sent to the gallery with their own 👍. Without it the quick upload is off. */
  GALLERY_CHANNEL_ID,
  CLOUDINARY: cloudinaryConfig(GALLERY_CHANNEL_ID),
  /** General channel where the daily birthday greeting is posted. Without it there is no greeting. */
  BIRTHDAY_CHANNEL_ID: optionalId('BIRTHDAY_CHANNEL_ID'),
  /** Offset from UTC of the day the greeting follows. A fixed offset is enough: UTC-6 has no daylight saving. */
  BIRTHDAY_UTC_OFFSET_HOURS: integerInRange('BIRTHDAY_UTC_OFFSET_HOURS', -6, -12, 14),
  /** Hour (0-23, in that offset) from which the greeting is due. */
  BIRTHDAY_HOUR: integerInRange('BIRTHDAY_HOUR', 10, 0, 23),
  /** Roles every new human member gets when they join, comma-separated. Without them nobody is given a role. */
  DEFAULT_ROLE_IDS: idList('DEFAULT_ROLE_IDS'),
  /** Staff channel where every moderation case and the audit log (deleted and edited messages, joins, leaves, bans, timeouts) are posted. Without it nothing is logged there. */
  MODLOG_CHANNEL_ID: optionalId('MODLOG_CHANNEL_ID'),
  /** Key of the OpenAI project of the bot. Without it `/ask` answers that it is not available. Never logged. */
  OPENAI_API_KEY: optional('OPENAI_API_KEY'),
  OPENAI_MODEL: optional('OPENAI_MODEL') ?? 'gpt-6-luna',
  /** Model that turns a question of `/ask` into lookups of the API. Without it, the same model as the answers. */
  ASK_ROUTER_MODEL: optional('ASK_ROUTER_MODEL'),
  /** Upper bound of the router's answer, hidden reasoning included. */
  ASK_ROUTER_MAX_TOKENS: integerInRange('ASK_ROUTER_MAX_TOKENS', 500, 50, 4000),
  /** How much the model thinks before it answers. A model that does not take the setting is asked without it. */
  ASK_REASONING_EFFORT: askReasoningEffort(),
  /** How much the model thinks for an opinion, a rating or a roast, which need more than a greeting does. `same` uses the one above. */
  ASK_OPINION_REASONING_EFFORT: askOpinionEffort(),
  /** Upper bound of an answer of `/ask`, hidden reasoning included. */
  ASK_MAX_OUTPUT_TOKENS: integerInRange('ASK_MAX_OUTPUT_TOKENS', 4000, 500, 32000),
  /** Seconds the provider has to answer before `/ask` gives up. Thinking takes longer than answering at once. */
  ASK_TIMEOUT_SECONDS: integerInRange('ASK_TIMEOUT_SECONDS', 40, 5, 120),
  /** Sampling temperature, for models that take it (`gpt-6-luna` does not: leave it unset there). Unset by default. */
  ASK_TEMPERATURE: askTemperature(),
  /** How strict the moderation of what members write is: `severe` (default) refuses only the worst, `strict` whatever OpenAI flags, `off` never checks. */
  ASK_MODERATION: askModeration(),
  /** Seconds a member waits between two questions to `/ask`. */
  ASK_COOLDOWN_SECONDS: integerInRange('ASK_COOLDOWN_SECONDS', 20, 0, 3600),
  /** Seconds between two replies in a conversation (a reply to an answer of `/ask`). */
  ASK_REPLY_COOLDOWN_SECONDS: integerInRange('ASK_REPLY_COOLDOWN_SECONDS', 5, 0, 3600),
  /** Questions per member per day, and in total per day. The OpenAI project has its own spending limit on top. */
  ASK_DAILY_LIMIT: integerInRange('ASK_DAILY_LIMIT', 60, 1, 1000),
  ASK_GLOBAL_DAILY_LIMIT: integerInRange('ASK_GLOBAL_DAILY_LIMIT', 1000, 1, 100000),
  /** Words an answer of `/ask` may never contain (a hit replaces the answer). Optional, comma-separated. */
  ASK_BLOCKED_TERMS: wordList('ASK_BLOCKED_TERMS'),
  isProduction: process.env.NODE_ENV === 'production',
} as const;
