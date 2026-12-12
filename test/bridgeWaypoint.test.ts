import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MESSAGES, parseMessageConfig } from '../src/features/minecraft/messageConfig';
import { BOT_FEATURES, EVENT_KINDS, FEATURE_WAYPOINT, parseModFrame, type BridgePlayer, type EventFrame } from '../src/features/minecraft/protocol';
import { renderEvent } from '../src/features/minecraft/render';

const JAVI: BridgePlayer = { uuid: 'dd12be42-52a9-4a91-a8a1-11c01849e498', name: 'Javithor360', nickname: null, premium: true, skin: null };

test('the bot offers the waypoint event and the mod may send it', () => {
  assert.ok(BOT_FEATURES.includes(FEATURE_WAYPOINT));
  assert.ok((EVENT_KINDS as readonly string[]).includes('waypoint'));
});

test('a waypoint event needs a player and carries the name and position', () => {
  const text = 'Base - X: 10 Y: 64 Z: -20 (Overworld)';
  assert.deepEqual(parseModFrame(JSON.stringify({ type: 'event', kind: 'waypoint', player: JAVI, text })), {
    ok: true,
    frame: { type: 'event', kind: 'waypoint', player: JAVI, text },
  });
  assert.deepEqual(parseModFrame(JSON.stringify({ type: 'event', kind: 'waypoint', text })), { ok: false, reason: 'bad event' });
});

const context = {
  botName: 'Panita Bot',
  botAvatar: 'https://bot.test/avatar.png',
  serverIcon: null,
  emoji: () => undefined,
  now: new Date('2026-12-11T12:00:00Z'),
  avatarOf: (player: BridgePlayer) => `https://heads.test/${player.name}`,
};

test('a waypoint is posted with who shared it and what and where it is', () => {
  const frame: EventFrame = { type: 'event', kind: 'waypoint', player: JAVI, text: 'Base - X: 10 Y: 64 Z: -20 (Overworld)' };

  const message = renderEvent(DEFAULT_MESSAGES, 'waypoint', frame, context);

  assert.ok(message);
  const embed = message.embeds[0].toJSON();
  assert.equal(embed.author?.name, 'Javithor360 comparte un punto del mapa');
  assert.equal(embed.author?.icon_url, 'https://heads.test/Javithor360');
  assert.equal(embed.description, 'Base - X: 10 Y: 64 Z: -20 (Overworld)');
});

test('a waypoint without its text posts nothing, and the message can be turned off or changed in the file', () => {
  assert.equal(renderEvent(DEFAULT_MESSAGES, 'waypoint', { type: 'event', kind: 'waypoint', player: JAVI }, context), null);

  const off = parseMessageConfig('events:\n  waypoint: false\n');
  assert.deepEqual(off.warnings, []);
  assert.equal(off.config.events.waypoint, false);

  const changed = parseMessageConfig('events:\n  waypoint: "{displayname}: {waypoint}"\n');
  assert.deepEqual(changed.warnings, []);
  assert.equal(changed.config.events.waypoint, '{displayname}: {waypoint}');
  assert.equal(parseMessageConfig('events:\n  waypoint: "{coordinates}"\n').warnings.length, 1);
});
