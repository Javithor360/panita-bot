import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readQueryData, type ListedPlayer } from '../src/features/minecraft/protocol';
import { BOT_TAG, afkRuns, piecesOf, plainLineOf } from '../src/features/minecraft/render/line';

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

test('a player who is AFK has no mark, a gray rank and a white name', () => {
  const player: ListedPlayer = {
    name: 'Fabian_CR02',
    nickname: null,
    afk: true,
    display: [{ text: '[MIEMBRO] ', color: '#aaaaaa' }, { text: 'Fabian_CR02', color: '#aaaaaa' }],
  };

  assert.deepEqual(piecesOf(player), [
    { kind: 'runs', runs: [{ text: '[MIEMBRO] ', color: '#aaaaaa' }, { text: 'Fabian_CR02', color: '#ffffff' }] },
  ]);
  assert.equal(plainLineOf(player), '[MIEMBRO] Fabian_CR02');
});

test('the name of a player who is AFK is found inside a run that holds the rank too, and a suffix is kept', () => {
  const player: ListedPlayer = { name: 'Javi', nickname: 'Javito', afk: true, display: [{ text: '[ADMIN] Javito', color: '#aaaaaa' }, { text: ' ★', color: '#aaaaaa' }] };
  assert.deepEqual(afkRuns(player.display ?? [], player), [
    { text: '[ADMIN] ', color: '#aaaaaa' },
    { text: 'Javito', color: '#ffffff' },
    { text: ' ★', color: '#aaaaaa' },
  ]);
  assert.deepEqual(afkRuns([{ text: 'Other', color: '#aaaaaa' }], player), [{ text: 'Other', color: '#aaaaaa' }]);
});

test('a bot who is AFK keeps its mark first, and a player who is not AFK keeps the colors of the server', () => {
  const bot: ListedPlayer = { name: 'Bot1', nickname: null, bot: true, afk: true, display: [{ text: 'Bot1' }] };
  assert.deepEqual(piecesOf(bot).map(piece => (piece.kind === 'runs' ? piece.runs[0].text : piece.emblem.text)), [BOT_TAG.text, 'Bot1']);
  const plain: ListedPlayer = { name: 'Javi', nickname: null, display: [{ text: 'Javi', color: '#55ff55' }] };
  assert.deepEqual(piecesOf(plain), [{ kind: 'runs', runs: [{ text: 'Javi', color: '#55ff55' }] }]);
  assert.equal(plainLineOf({ name: 'Javi', nickname: null }), 'Javi');
});
