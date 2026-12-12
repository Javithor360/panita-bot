import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelMapOf } from '../src/features/minecraft/channels';
import { createEmojiList, guildEmojisOf, type GuildEmojiInfo } from '../src/features/minecraft/emojiList';
import { createInbound } from '../src/features/minecraft/inbound';
import { DEFAULT_MESSAGES } from '../src/features/minecraft/messageConfig';
import { FEATURE_EMOJI_LIST, MAX_FRAME_BYTES, MAX_GUILD_EMOJIS, type BotFrame, type BridgePlayer, type ModFrame } from '../src/features/minecraft/protocol';

const GLOBAL = '111111111111111111';
const JAVI: BridgePlayer = { uuid: 'dd12be42-52a9-4a91-a8a1-11c01849e498', name: 'Javithor360', nickname: null, premium: true, skin: null };

// The emojis of the server

const info = (name: string | null, id: string, animated: boolean | null = false, available: boolean | null = true): GuildEmojiInfo => ({ id, name, animated, available });

test('the list has the emojis people can use, in alphabetical order, with the animated ones marked', () => {
  const list = guildEmojisOf([
    info('pepe', '112233445566778899'),
    info('Dance', '998877665544332211', true),
    info('gone', '111111111111111111', false, false),
    info(null, '222222222222222222'),
    info('x', '333333333333333333'),
    info('bad name', '444444444444444444'),
    info('odd_id', '12'),
  ]);

  assert.deepEqual(list, [
    { name: 'Dance', id: '998877665544332211', animated: true },
    { name: 'pepe', id: '112233445566778899', animated: false },
  ]);
});

test('the list never has more emojis than the limit or than a frame holds', () => {
  const many = Array.from({ length: 300 }, (_, index) => info(`emoji_${String(index).padStart(3, '0')}`, `1122334455667788${String(index).padStart(3, '0')}`.slice(0, 19)));
  const list = guildEmojisOf(many);

  assert.equal(list.length, MAX_GUILD_EMOJIS);
  assert.ok(Buffer.byteLength(JSON.stringify({ type: 'emojis', emojis: list }), 'utf8') <= MAX_FRAME_BYTES);

  const longNames = Array.from({ length: 150 }, (_, index) => info(`${'n'.repeat(28)}${String(index).padStart(4, '0')}`, `1122334455667788${String(index).padStart(3, '0')}`.slice(0, 19)));
  const trimmed = guildEmojisOf(longNames);
  assert.ok(trimmed.length <= MAX_GUILD_EMOJIS);
  assert.ok(Buffer.byteLength(JSON.stringify({ type: 'emojis', emojis: trimmed }), 'utf8') <= MAX_FRAME_BYTES);
});

const emojiList = (options: { connected?: boolean; features?: string[]; emojis?: GuildEmojiInfo[] } = {}) => {
  const sent: BotFrame[] = [];
  const timers: Array<() => void> = [];
  const list = createEmojiList({
    link: { connected: options.connected ?? true, features: options.features ?? [FEATURE_EMOJI_LIST], send: frame => (sent.push(frame), true) },
    emojis: () => options.emojis ?? [info('pepe', '112233445566778899')],
    logger: { error: () => {} },
    later: task => void timers.push(task),
  });
  return { list, sent, timers };
};

test('the list goes to a mod that announced the picker, and to nobody else', () => {
  const picker = emojiList();
  assert.equal(picker.list.send(), true);
  assert.deepEqual(picker.sent, [{ type: 'emojis', emojis: [{ name: 'pepe', id: '112233445566778899', animated: false }] }]);

  const plain = emojiList({ features: ['media'] });
  assert.equal(plain.list.send(), false);
  assert.deepEqual(plain.sent, []);

  const away = emojiList({ connected: false });
  assert.equal(away.list.send(), false);
  assert.deepEqual(away.sent, []);
});

test('a burst of changes sends the list once, and a later change sends it again', () => {
  const { list, sent, timers } = emojiList();

  list.changed();
  list.changed();
  list.changed();
  assert.equal(timers.length, 1);
  assert.deepEqual(sent, []);

  timers.shift()?.();
  assert.equal(sent.length, 1);

  list.changed();
  assert.equal(timers.length, 1);
  timers.shift()?.();
  assert.equal(sent.length, 2);
});

test('a change while the mod has no picker sends nothing', () => {
  const { list, sent, timers } = emojiList({ features: [] });

  list.changed();
  timers.shift()?.();

  assert.deepEqual(sent, []);
});

// Emojis of the server written in the game

const inbound = (features: string[]) => {
  const posted: string[] = [];
  const handle = createInbound({
    link: { features },
    guildEmoji: name => ({ pepe: '<:pepe:112233445566778899>', dance: '<a:dance:998877665544332211>' })[name as 'pepe' | 'dance'],
    channels: channelMapOf({ global: GLOBAL }),
    webhooks: { post: async (_channelId, post) => void posted.push(post.content) },
    messages: DEFAULT_MESSAGES,
    announce: async () => {},
    avatars: { premium: 'https://heads.test/{uuid}', cracked: 'https://heads.test/steve', skin: 'https://heads.test/skin/{skin}' },
    onJoin: async () => {},
    logger: { error: () => {} },
  });
  return async (text: string, emote = false) => {
    handle({ type: 'chat', channel: 'global', player: JAVI, text, emote } satisfies ModFrame);
    await new Promise(resolve => setImmediate(resolve));
    return posted.at(-1);
  };
};

test(':name: of an emoji of the server becomes the emoji in Discord for a mod with the picker', async () => {
  const say = inbound([FEATURE_EMOJI_LIST]);

  assert.equal(await say('hola :pepe: y :dance:'), 'hola <:pepe:112233445566778899> y <a:dance:998877665544332211>');
  assert.equal(await say(':nada: 12:30:45'), ':nada: 12:30:45');
  assert.equal(await say('baila :dance:', true), '*baila <a:dance:998877665544332211>*');
});

test(':name: stays as written for a mod that did not announce the picker', async () => {
  const say = inbound(['emojis']);

  assert.equal(await say('hola :pepe:'), 'hola :pepe:');
});
