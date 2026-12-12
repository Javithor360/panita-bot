import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelMapOf } from '../src/features/minecraft/channels';
import { createOutbound, type BridgeMessage, type OutboundDeps } from '../src/features/minecraft/outbound';
import { STICKER_NAME, stickersOf, toStickerEntry, type BotFrame } from '../src/features/minecraft/protocol';
import { RateLimiter } from '../src/features/minecraft/rateLimit';
import type { EnabledMember } from '../src/lib/api/types';

const GLOBAL = '111111111111111111';
const LINKED: EnabledMember = { discord_id: '222222222222222222', ign: 'Javithor360', minecraft_status: 'premium' };
const STICKER_URL = 'https://cdn.discordapp.com/stickers/123456789012345678.png';

// Stickers

test('a sticker that is a picture becomes an image named Sticker', () => {
  assert.deepEqual(toStickerEntry({ url: STICKER_URL, format: 1 }), {
    url: STICKER_URL,
    name: STICKER_NAME,
    type: 'image/png',
    size: 0,
    width: 320,
    height: 320,
    spoiler: false,
  });
  assert.equal(toStickerEntry({ url: STICKER_URL, format: 2 })?.type, 'image/png');
  assert.equal(toStickerEntry({ url: 'https://cdn.discordapp.com/stickers/123456789012345678.gif', format: 4 })?.type, 'image/gif');
  assert.equal(STICKER_NAME, 'Sticker');
});

test('a Lottie sticker, an unknown format and a picture on another host are not images', () => {
  assert.equal(toStickerEntry({ url: 'https://cdn.discordapp.com/stickers/123456789012345678.json', format: 3 }), null);
  assert.equal(toStickerEntry({ url: STICKER_URL, format: 9 }), null);
  assert.equal(toStickerEntry({ url: 'https://evil.example.com/s.png', format: 1 }), null);
  assert.equal(toStickerEntry({ url: 'http://cdn.discordapp.com/stickers/1.png', format: 1 }), null);
});

test('no more stickers are taken than there is room for', () => {
  const sticker = { url: STICKER_URL, format: 1 };
  assert.equal(stickersOf([sticker, sticker, sticker], 2).length, 2);
  assert.equal(stickersOf([sticker], 0).length, 0);
  assert.equal(stickersOf([{ url: STICKER_URL, format: 3 }, sticker], 4).length, 1);
});

const message = (overrides: Partial<BridgeMessage> = {}): BridgeMessage => ({
  author: { bot: false, id: LINKED.discord_id },
  webhookId: null,
  channelId: GLOBAL,
  content: '',
  cleanContent: '',
  attachments: { size: 0, values: () => [] },
  stickers: { size: 0, values: () => [] },
  reference: null,
  fetchReference: async () => {
    throw new Error('not a reply');
  },
  inGuild: () => true,
  react: async () => {},
  ...overrides,
});

const setup = (features: string[]) => {
  const sent: BotFrame[] = [];
  const outbound = createOutbound({
    link: { connected: true, features, send: frame => (sent.push(frame), true) },
    channels: channelMapOf({ global: GLOBAL }),
    directory: { byDiscordId: async id => (id === LINKED.discord_id ? LINKED : undefined) },
    links: (async () => ({ entries: [], consumed: [] })) as OutboundDeps['links'],
    limiter: new RateLimiter(5, 10_000, () => 0),
    logger: { error: () => {} },
  });
  return { outbound, sent };
};

const stickerMessage = (stickers: Array<{ url: string; format: number }>, content = ''): Partial<BridgeMessage> => ({
  content,
  cleanContent: content,
  stickers: { size: stickers.length, values: () => stickers },
});

test('a sticker goes as an image, and the line has no [sticker] for it, to a mod that shows images', async () => {
  const { outbound, sent } = setup(['media']);

  await outbound(message(stickerMessage([{ url: STICKER_URL, format: 1 }])));

  assert.equal(sent.length, 1);
  const chat = sent[0];
  assert.equal(chat.type, 'chat');
  if (chat.type !== 'chat') return;
  assert.equal(chat.text, '');
  assert.deepEqual(chat.media?.map(entry => [entry.name, entry.url, entry.type]), [[STICKER_NAME, STICKER_URL, 'image/png']]);
});

test('a sticker is the word [sticker] for a mod that does not show images', async () => {
  const { outbound, sent } = setup([]);

  await outbound(message(stickerMessage([{ url: STICKER_URL, format: 1 }], 'mira')));

  assert.deepEqual(sent.map(frame => (frame.type === 'chat' ? [frame.text, frame.media] : null)), [['mira [sticker]', undefined]]);
});

test('a Lottie sticker stays the word [sticker] even for a mod that shows images', async () => {
  const { outbound, sent } = setup(['media']);

  await outbound(message(stickerMessage([{ url: 'https://cdn.discordapp.com/stickers/123456789012345678.json', format: 3 }])));

  assert.deepEqual(sent.map(frame => (frame.type === 'chat' ? [frame.text, frame.media] : null)), [['[sticker]', undefined]]);
});

test('stickers take the places the attachments left, at most four images in all', async () => {
  const { outbound, sent } = setup(['media']);
  const attachment = { url: 'https://cdn.discordapp.com/attachments/1/2/a.png', name: 'a.png', contentType: 'image/png', size: 100, width: 10, height: 10, spoiler: false };
  const sticker = { url: STICKER_URL, format: 1 };

  await outbound(
    message({
      ...stickerMessage([sticker, sticker]),
      attachments: { size: 3, values: () => [attachment, attachment, attachment] },
    }),
  );

  const chat = sent[0];
  assert.equal(chat.type, 'chat');
  if (chat.type !== 'chat') return;
  assert.equal(chat.media?.length, 4);
  assert.deepEqual(chat.media?.map(entry => entry.name), ['a.png', 'a.png', 'a.png', STICKER_NAME]);
  // The sticker that had no place is still said in words
  assert.equal(chat.text, '[sticker]');
});

// Animated emojis

test('an animated emoji of a message says so, and a still one does not', async () => {
  const { outbound, sent } = setup(['emojis']);

  await outbound(message({ content: '<a:dance:998877665544332211> <:pepe:112233445566778899>', cleanContent: '<a:dance:998877665544332211> <:pepe:112233445566778899>' }));

  const chat = sent[0];
  assert.equal(chat.type, 'chat');
  if (chat.type !== 'chat') return;
  assert.deepEqual(chat.emojis, [{ name: 'dance', id: '998877665544332211', animated: true }, { name: 'pepe', id: '112233445566778899' }]);
});
