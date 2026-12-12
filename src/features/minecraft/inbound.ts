import { avatarFromTemplate } from '../../lib/minecraft';
import type { ChannelMap } from './channels';
import type { BridgeLink } from './link';
import { mentionsIn } from './mentions';
import type { EventName, MessageConfig } from './messageConfig';
import { FEATURE_EMOJI_LIST, type BridgePlayer, type ChatFrame, type EventFrame, type ModFrame } from './protocol';
import { displayNameOf, emoteNameOf } from './render';
import { resolveEmojis } from './template';
import type { PostedMessage } from './webhook';

export interface AvatarTemplates {
  premium: string;
  cracked: string;
  /** For a player the server says the skin of; it wins over the other two. */
  skin: string;
}

export interface InboundDeps {
  channels: ChannelMap;
  webhooks: { post(channelId: string, message: PostedMessage): Promise<void> };
  messages: MessageConfig;
  /** The mod that is connected: whether it announced the emoji picker decides whether `:name:` becomes an emoji. */
  link: Pick<BridgeLink, 'features'>;
  /** The emoji of the Discord server with that name, as Discord writes it (`<:name:id>`); undefined when there is none. */
  guildEmoji(name: string): string | undefined;
  /** Posts what happened to the server in the main channel. */
  announce(kind: EventName, frame: EventFrame): Promise<void>;
  avatars: AvatarTemplates;
  /** A player joined; gives the role to the member they are. */
  onJoin(player: BridgePlayer): Promise<void>;
  logger: Pick<Console, 'error'>;
}

/** The head of a player: their skin when the server says which, else the template for how they log in. */
export const avatarOf = (avatars: AvatarTemplates, player: BridgePlayer) =>
  avatarFromTemplate(player.skin ? avatars.skin : player.premium ? avatars.premium : avatars.cracked, {
    uuid: player.uuid,
    name: player.name,
    nickname: player.nickname,
    skin: player.skin,
  });

/** What a player does with `/me` is shown in italics, as Discord shows an action. */
const emoteText = (text: string) => `*${text.replaceAll('*', '\\*')}*`;

/**
 * Handles what the Minecraft server tells the bot: chat lines become webhook messages with the player's name and head, and
 * events become the messages of the config. A failure while posting is logged and never reaches the bridge.
 */
export const createInbound = (deps: InboundDeps) => {
  const chat = async (frame: ChatFrame) => {
    const channelId = deps.channels.discordIdOf(frame.channel);
    if (!channelId) return;
    // The mod lists members only for a player who may mention; their `@name` becomes a mention that notifies exactly them
    const { text: mentioned, users } = mentionsIn(frame.text, frame.mentions ?? []);
    // A player of a mod with the picker writes `:name:` for an emoji of this server; any other `:word:` stays as written
    const text = deps.link.features.includes(FEATURE_EMOJI_LIST) ? resolveEmojis(mentioned, deps.guildEmoji) : mentioned;
    await deps.webhooks.post(channelId, {
      username: frame.emote ? emoteNameOf(deps.messages, frame.player) : displayNameOf(frame.player),
      avatarUrl: avatarOf(deps.avatars, frame.player),
      content: frame.emote ? emoteText(text) : text,
      ...(users.length > 0 ? { mentionUsers: users } : {}),
    });
  };

  /** What happens at a join does not depend on the notification: a role is given even if the message can not be posted. */
  const event = async (frame: EventFrame) => {
    const tasks = [deps.announce(frame.kind, frame)];
    if ((frame.kind === 'join' || frame.kind === 'first_join') && frame.player) tasks.push(deps.onJoin(frame.player));
    const results = await Promise.allSettled(tasks);
    for (const result of results) {
      if (result.status === 'rejected') deps.logger.error('[Minecraft] Could not handle an event of the server:', result.reason);
    }
  };

  return (frame: ModFrame): void => {
    const work = frame.type === 'chat' ? chat(frame) : frame.type === 'event' ? event(frame) : null;
    work?.catch(error => deps.logger.error('[Minecraft] Could not pass a frame of the server to Discord:', error));
  };
};
