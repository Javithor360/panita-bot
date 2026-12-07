import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentSkinHash, skinRenderSubjectOf, skinRenderUrl } from '../src/lib/minecraft';

const ID = '853c80ef3c3749fdaa49938b674adae6';
const HASH = '7fd9ba42a7c81eeea22f1524271ae85a8e045ce0af5a6ae16c6406ae917e68b5';

const profileOf = (address: string) =>
  JSON.stringify({ properties: [{ name: 'textures', value: Buffer.from(JSON.stringify({ textures: { SKIN: { url: address } } })).toString('base64') }] });

const mojang = (answers: Record<string, string | null>) => {
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    if (!(url in answers)) throw new Error('unexpected ' + url);
    return answers[url];
  };
  return { asked, get };
};

test('the current skin of a name is its texture hash, read from the account and its profile', async () => {
  const { asked, get } = mojang({
    'https://api.mojang.com/users/profiles/minecraft/jeb_': JSON.stringify({ id: ID, name: 'jeb_' }),
    // Mojang writes the address with http
    [`https://sessionserver.mojang.com/session/minecraft/profile/${ID}`]: profileOf(`http://textures.minecraft.net/texture/${HASH}`),
  });
  assert.equal(await currentSkinHash('jeb_', get), HASH);
  assert.equal(asked.length, 2);
});

test('a name with no account, a skin off the textures host or a failing Mojang give no hash', async () => {
  assert.equal(await currentSkinHash('nobody', mojang({ 'https://api.mojang.com/users/profiles/minecraft/nobody': null }).get), null);

  const elsewhere = mojang({
    'https://api.mojang.com/users/profiles/minecraft/jeb_': JSON.stringify({ id: ID }),
    [`https://sessionserver.mojang.com/session/minecraft/profile/${ID}`]: profileOf(`https://evil.test/texture/${HASH}`),
  });
  assert.equal(await currentSkinHash('jeb_', elsewhere.get), null);

  assert.equal(await currentSkinHash('jeb_', async () => { throw new Error('timeout'); }), null);
  assert.equal(await currentSkinHash('jeb_', async () => 'not json'), null);
});

test('the subject of a render address is read back, and any other address gives nothing', () => {
  assert.equal(skinRenderSubjectOf(skinRenderUrl(HASH, '2d/head')), HASH);
  assert.equal(skinRenderSubjectOf(skinRenderUrl('jeb_')), 'jeb_');
  assert.equal(skinRenderSubjectOf(`https://evil.test/3d/full/${HASH}`), null);
  assert.equal(skinRenderSubjectOf('https://render.crafty.gg/3d/full/not%20valid'), null);
  assert.equal(skinRenderSubjectOf('not a url'), null);
  assert.equal(skinRenderSubjectOf(undefined), null);
});
