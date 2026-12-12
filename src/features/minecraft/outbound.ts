import { PREFIX } from '../../config/constants';
import type { EnabledMember } from '../../lib/api/types';
import type { ChannelMap } from './channels';
import { bareCommand } from './bare';
import type { BridgeLink } from './link';
import type { LinkedMedia } from './linkMedia';
import {
  FEATURE_EMOJIS,
  FEATURE_MEDIA,
  FEATURE_REPLY,
  MAX_CHAT_LENGTH,
  MAX_EMOJIS,
  MAX_MEDIA,
  MAX_REPLY_AUTHOR,
  mediaOf,
  stickersOf,
  withoutControlCharacters,
  type GameChatFrame,
  type GameEmoji,
  type MediaSource,
  type StickerSource,
} from './protocol';
import type { RateLimiter } from './rateLimit';

/** The part of a Discord message the bridge reads. */
export interface BridgeMessage {
  author: { bot: boolean; id: string };
  webhookId: string | null;
  channelId: string;
  /** The text with mentions already written as names. */
  cleanContent: string;
  content: string;
  attachments: { size: number; values(): Iterable<MediaSource> };
  stickers: { size: number; values(): Iterable<StickerSource> };
  /** The message this one replies to, when it is a reply. */
  reference: { messageId?: string | null } | null;
  fetchReference(): Promise<ReplyTarget>;
  inGuild(): boolean;
  react(emoji: string): Promise<unknown>;
}

/** The message a reply answers; the bridge only reads who wrote it. */
export interface ReplyTarget {
  author: { username: string; displayName?: string };
  /** Their nickname in the server; absent for a webhook, whose name is its username. */
  member?: { displayName: string } | null;
}

/** Who wrote a message, as people see them: their nickname in the server, else their name; a webhook is called what it is called. */
const nameOf = (target: ReplyTarget): string =>
  withoutControlCharacters(target.member?.displayName ?? target.author.displayName ?? target.author.username).trim().slice(0, MAX_REPLY_AUTHOR);

/**
 * Whose message a reply answers, for the game; null when it cannot be fetched (deleted, or not visible to the bot). The text of the
 * answered message is not sent: it can be empty, as with a message of the bot that is only an embed, and who it answers is enough.
 */
export const replyOf = async (message: Pick<BridgeMessage, 'reference' | 'fetchReference'>): Promise<GameChatFrame['reply'] | null> => {
  if (!message.reference?.messageId) return null;
  try {
    const author = nameOf(await message.fetchReference());
    return author ? { author } : null;
  } catch {
    return null;
  }
};
const CUSTOM_EMOJI = /<a?:(\w+):\d+>/g;
const CUSTOM_EMOJI_WITH_ID = /<(a?):(\w{2,32}):(\d{17,20})>/g;

/**
 * The custom emojis of a message whose `:name:` is in the line the game gets, each once and at most `MAX_EMOJIS`, for a mod that
 * draws them (`FEATURE_EMOJIS`). The text keeps `:name:`; the mod builds the address of the picture from the id alone, as a GIF when
 * the emoji is animated.
 */
export const emojisOf = (content: string, text: string): GameEmoji[] => {
  const emojis: GameEmoji[] = [];
  for (const [, animated, name, id] of content.matchAll(CUSTOM_EMOJI_WITH_ID)) {
    if (emojis.length === MAX_EMOJIS) break;
    if (!text.includes(`:${name}:`) || emojis.some(known => known.name === name)) continue;
    emojis.push(animated ? { name, id, animated: true } : { name, id });
  }
  return emojis;
};

/**
 * What a message says, as one line of chat: emojis and attachments written out, newlines gone, not too long. The attachments
 * that go as `media` (`inMedia` of them) are not written out, and neither are the stickers that do (`stickersInMedia`).
 */
export const toGameText = (
  message: Pick<BridgeMessage, 'cleanContent'> & { attachments: { size: number }; stickers: { size: number } },
  inMedia = 0,
  stickersInMedia = 0,
): string => {
  const parts = [
    withoutControlCharacters(message.cleanContent.replace(CUSTOM_EMOJI, ':$1:').replace(/\s*\n+\s*/g, ' ')).trim(),
    message.attachments.size > inMedia ? '[adjunto]' : '',
    message.stickers.size > stickersInMedia ? '[sticker]' : '',
  ].filter(Boolean);
  const text = parts.join(' ');
  return text.length <= MAX_CHAT_LENGTH ? text : `${text.slice(0, MAX_CHAT_LENGTH - 1)}…`;
};

export interface OutboundDeps {
  link: Pick<BridgeLink, 'connected' | 'send' | 'features'>;
  channels: ChannelMap;
  directory: { byDiscordId(discordId: string): Promise<EnabledMember | undefined> };
  /** The images among the links of a message, at most as many as there is room for. */
  links: (content: string, room: number) => Promise<LinkedMedia>;
  limiter: Pick<RateLimiter, 'take'>;
  logger: Pick<Console, 'error'>;
}

/**
 * Takes what members write in a bridged channel to the Minecraft server. Only linked members are heard: anyone else gets a ❌
 * on their message and nothing else. Commands (`!`, and a bare `playerlist`), bots and webhooks are never bridged, so a message cannot loop.
 */
export const createOutbound = (deps: OutboundDeps) => async (message: BridgeMessage): Promise<void> => {
  if (message.author.bot || message.webhookId || !message.inGuild() || message.content.startsWith(PREFIX) || bareCommand(message.content)) return;
  const channel = deps.channels.chatChannelOf(message.channelId);
  if (!channel || !deps.link.connected) return;

  // Images go as references only to a mod that can show them; any other mod keeps getting [adjunto] in the text
  const announced = deps.link.features.includes(FEATURE_MEDIA);
  const media = announced ? mediaOf(message.attachments.values()) : [];
  const attachedCount = media.length;
  // A sticker is a picture too: it is an image of its own, which opens like any other, when the mod can show them
  const stickerEntries = announced ? stickersOf(message.stickers.values(), MAX_MEDIA - media.length) : [];
  media.push(...stickerEntries);
  // Links to images are images too, once the ones that were uploaded have had their places
  let cleanContent = message.cleanContent;
  if (announced && message.content.includes('http')) {
    const linked = await deps.links(message.content, MAX_MEDIA - media.length).catch(() => ({ entries: [], consumed: [] }));
    media.push(...linked.entries);
    for (const link of linked.consumed) cleanContent = cleanContent.replace(`<${link}>`, '').replace(link, '');
  }
  const text = toGameText({ ...message, cleanContent }, attachedCount, stickerEntries.length);
  if ((!text && media.length === 0) || !deps.limiter.take(message.author.id)) return;
  const reply = deps.link.features.includes(FEATURE_REPLY) ? await replyOf(message) : null;
  const emojis = deps.link.features.includes(FEATURE_EMOJIS) ? emojisOf(message.content, text) : [];

  try {
    const member = await deps.directory.byDiscordId(message.author.id);
    if (!member) {
      await message.react('❌').catch(() => {});
      return;
    }
    deps.link.send({ type: 'chat', channel, author: { discordId: member.discord_id, ign: member.ign }, text, ...(media.length > 0 ? { media } : {}), ...(reply ? { reply } : {}), ...(emojis.length > 0 ? { emojis } : {}) });
  } catch (error) {
    deps.logger.error('[Minecraft] Could not pass a message to the server:', error);
  }
};
