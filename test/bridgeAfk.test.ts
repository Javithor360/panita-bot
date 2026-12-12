import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readQueryData, type ListedPlayer } from '../src/features/minecraft/protocol';
import { AFK_TAG, BOT_TAG, piecesOf, plainLineOf } from '../src/features/minecraft/render/line';

test('a listed player is AFK only when the mod says so with a true', () => {
  const list = readQueryData('playerlist', {
    max: 20,
    online: [
      { name: 'Javi', nickname: null, afk: true },
      { name: 'Tez', nickname: null, afk: 'yes' },
      { name: 'Bea', nickname: null },
    ],
  });
  assert.ok(list);
  assert.deepEqual(list.online.map(player => player.afk), [true, undefined, undefined]);
});

test('the line of a player who is AFK has a gray mark before the line of the server', () => {
  const player: ListedPlayer = { name: 'Javi', nickname: null, afk: true, display: [{ text: 'Javi', color: '#aaaaaa' }] };

  assert.deepEqual(piecesOf(player), [
    { kind: 'runs', runs: [AFK_TAG] },
    { kind: 'runs', runs: [{ text: 'Javi', color: '#aaaaaa' }] },
  ]);
  assert.equal(AFK_TAG.color, '#aaaaaa');
  assert.equal(plainLineOf(player), '[AFK] Javi');
});

test('the AFK mark comes after the bot mark, and a player who is not AFK has none', () => {
  const bot: ListedPlayer = { name: 'Bot1', nickname: null, bot: true, afk: true, display: [{ text: 'Bot1' }] };
  assert.deepEqual(piecesOf(bot).map(piece => (piece.kind === 'runs' ? piece.runs[0].text : piece.emblem.text)), [BOT_TAG.text, AFK_TAG.text, 'Bot1']);
  assert.equal(plainLineOf({ name: 'Javi', nickname: null }), 'Javi');
});
