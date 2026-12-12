import type { BridgeLink } from './link';
import { FEATURE_EMOJI_LIST, MAX_FRAME_BYTES, MAX_GUILD_EMOJIS, type EmojisFrame, type GuildEmoji } from './protocol';

/** A custom emoji of the guild as Discord gives it; most fields can be null. */
export interface GuildEmojiInfo {
  id: string;
  name: string | null;
  animated: boolean | null;
  available: boolean | null;
}

/** The mod takes names of 2 to 32 letters, digits or `_` (the names Discord allows), and ids of 17 to 20 digits. */
const NAME = /^\w{2,32}$/;
const ID = /^\d{17,20}$/;

/**
 * The emojis of the server as the picker lists them: the ones people can use, in alphabetical order, at most `MAX_GUILD_EMOJIS`, and
 * never more than a frame holds (the list is cut from the end).
 */
export const guildEmojisOf = (emojis: Iterable<GuildEmojiInfo>): GuildEmoji[] => {
  const list: GuildEmoji[] = [];
  for (const emoji of emojis) {
    if (emoji.available === false || !emoji.name || !NAME.test(emoji.name) || !ID.test(emoji.id)) continue;
    list.push({ name: emoji.name, id: emoji.id, animated: emoji.animated === true });
  }
  list.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
  if (list.length > MAX_GUILD_EMOJIS) list.length = MAX_GUILD_EMOJIS;
  while (list.length > 0 && Buffer.byteLength(JSON.stringify({ type: 'emojis', emojis: list } satisfies EmojisFrame), 'utf8') > MAX_FRAME_BYTES) list.pop();
  return list;
};

export interface EmojiListDeps {
  link: Pick<BridgeLink, 'connected' | 'features' | 'send'>;
  /** The custom emojis of the server, read each time the list is sent. */
  emojis(): Iterable<GuildEmojiInfo>;
  logger: Pick<Console, 'error'>;
  /** Runs `task` after `ms` milliseconds; a burst of changes is sent once. Defaults to `setTimeout`. */
  later?: (task: () => void, ms: number) => void;
}

/** How long to wait after a change before sending the list, so adding a pack of emojis sends it once. */
const SETTLE_MS = 2000;

/**
 * Keeps the picker of the mod up to date with the emojis of the server: the list goes out when the mod connects and whenever an emoji
 * is added, renamed or deleted. Only a mod that announced the picker (`FEATURE_EMOJI_LIST`) gets it; any other never hears of it.
 */
export const createEmojiList = (deps: EmojiListDeps) => {
  const later = deps.later ?? ((task, ms) => void setTimeout(task, ms).unref());
  let waiting = false;

  /** Sends the list now; false when nobody is connected to get it. */
  const send = (): boolean => {
    if (!deps.link.connected || !deps.link.features.includes(FEATURE_EMOJI_LIST)) return false;
    try {
      return deps.link.send({ type: 'emojis', emojis: guildEmojisOf(deps.emojis()) });
    } catch (error) {
      deps.logger.error('[Minecraft] Could not send the emojis of the server:', error);
      return false;
    }
  };

  /** An emoji of the server changed: the list goes out once things settle. */
  const changed = () => {
    if (waiting) return;
    waiting = true;
    later(() => {
      waiting = false;
      send();
    }, SETTLE_MS);
  };

  return { send, changed };
};

export type EmojiList = ReturnType<typeof createEmojiList>;
