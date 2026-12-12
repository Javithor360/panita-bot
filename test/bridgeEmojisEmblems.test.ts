import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emojisOf } from '../src/features/minecraft/outbound';
import { MAX_EMOJIS, parseModFrame, readQueryData, type ListedPlayer } from '../src/features/minecraft/protocol';
import { BOT_TAG, piecesOf, plainLineOf, spacedRuns } from '../src/features/minecraft/render/line';

const PRANK = { id: 'enrique6_prank_1', title: 'Nivel 1', text: '☠', color: '#ffff55', image: 'https://res.cloudinary.com/panita/prank_1.png' };
const STAFF = { id: 'enrique6_staff', title: 'Staff', text: '★', color: '#55ffff' };

test('the custom emojis of a message travel with their ids, once each, only when the line still has them', () => {
  const content = 'hola <:pepe:112233445566778899> <a:dance:998877665544332211> <:pepe:112233445566778899> <:cut:111111111111111111>';
  assert.deepEqual(emojisOf(content, 'hola :pepe: :dance: :pepe: :c…'), [
    { name: 'pepe', id: '112233445566778899' },
    { name: 'dance', id: '998877665544332211', animated: true },
  ]);
});

test('no more emojis travel than the limit', () => {
  const content = Array.from({ length: 30 }, (_, index) => `<:e${index}:1122334455667788${String(index).padStart(2, '0')}>`).join(' ');
  const text = Array.from({ length: 30 }, (_, index) => `:e${index}:`).join(' ');
  assert.equal(emojisOf(content, text).length, MAX_EMOJIS);
});

test('a totem event needs a player and carries the position', () => {
  const player = { uuid: '0f0f0f0f-0f0f-0f0f-0f0f-0f0f0f0f0f0f', name: 'Javi', nickname: null, premium: true, skin: null };
  const text = 'X: 10 Y: 64 Z: -20 (Overworld)';
  assert.deepEqual(parseModFrame(JSON.stringify({ type: 'event', kind: 'totem', player, text })), { ok: true, frame: { type: 'event', kind: 'totem', player, text } });
  assert.deepEqual(parseModFrame(JSON.stringify({ type: 'event', kind: 'totem', text })), { ok: false, reason: 'bad event' });
});

test('a listed player keeps the bot mark and the valid emblems, and drops the rest without failing', () => {
  const list = readQueryData('playerlist', {
    max: 20,
    online: [
      {
        name: 'Javi',
        nickname: null,
        bot: true,
        emblems: {
          prank: PRANK,
          shown: [STAFF, { id: 'BAD ID', title: 'x', text: 'x', color: '#ffffff' }, { ...STAFF, id: 'other', image: 'https://evil.example.com/a.png' }],
        },
      },
      { name: 'Tez', nickname: null, emblems: 'nope' },
    ],
  });
  assert.ok(list);
  assert.equal(list.online[0].bot, true);
  assert.deepEqual(list.online[0].emblems, { prank: PRANK, shown: [STAFF, { ...STAFF, id: 'other' }] });
  assert.equal(list.online[1].bot, undefined);
  assert.equal(list.online[1].emblems, undefined);
});

test('a space goes between the rank and the name when the server put none', () => {
  const player: ListedPlayer = { name: 'Javi', nickname: null };
  assert.deepEqual(spacedRuns([{ text: '[ADMIN]', color: '#ff5555' }, { text: 'Javi' }], player), [
    { text: '[ADMIN]', color: '#ff5555' },
    { text: ' ' },
    { text: 'Javi' },
  ]);
  assert.deepEqual(spacedRuns([{ text: '[VIP]Javi', color: '#55ff55' }], player), [
    { text: '[VIP]', color: '#55ff55' },
    { text: ' ' },
    { text: 'Javi', color: '#55ff55' },
  ]);
  const spaced = [{ text: '[ADMIN] ' }, { text: 'Javi' }];
  assert.deepEqual(spacedRuns(spaced, player), spaced);
  assert.deepEqual(spacedRuns([{ text: 'Javi' }], player), [{ text: 'Javi' }]);
});

test('the line has the prank level, the bot mark, the server line and the emblems, in that order', () => {
  const player: ListedPlayer = { name: 'Bot1', nickname: null, bot: true, display: [{ text: 'Bot1' }], emblems: { prank: PRANK, shown: [STAFF] } };
  assert.deepEqual(piecesOf(player), [
    { kind: 'emblem', emblem: PRANK },
    { kind: 'runs', runs: [BOT_TAG] },
    { kind: 'runs', runs: [{ text: 'Bot1' }] },
    { kind: 'emblem', emblem: STAFF },
  ]);
  assert.equal(plainLineOf(player), '☠ [BOT] Bot1 ★');
});
