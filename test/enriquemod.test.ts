import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enriquemodView } from '../src/commands/minecraft/enriquemod';
import { EnriquemodReleases, readRelease } from '../src/features/enriquemod/release';

const BODY = {
  tag_name: 'v1.6.0',
  html_url: 'https://github.com/panitacraft/enriquemod/releases/tag/v1.6.0',
  published_at: '2026-12-04T19:55:19Z',
  assets: [
    { name: 'enriquecraft-server-1.6.0.jar', size: 1660370, browser_download_url: 'https://github.com/panitacraft/enriquemod/releases/download/v1.6.0/enriquecraft-server-1.6.0.jar' },
    { name: 'enriquecraft-client-1.6.0.jar', size: 315651, browser_download_url: 'https://github.com/panitacraft/enriquemod/releases/download/v1.6.0/enriquecraft-client-1.6.0.jar' },
  ],
};

const answer = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

test('a release gives its version, its page and the client jar', () => {
  const release = readRelease(BODY);
  assert.equal(release?.version, '1.6.0');
  assert.equal(release?.client?.name, 'enriquecraft-client-1.6.0.jar');
  assert.equal(release?.publishedAt?.toISOString(), '2026-12-04T19:55:19.000Z');
});

test('links outside the repository are never taken', () => {
  assert.equal(readRelease({ ...BODY, html_url: 'https://evil.example.com/x' }), null);
  const release = readRelease({ ...BODY, assets: [{ ...BODY.assets[1], browser_download_url: 'https://evil.example.com/a.jar' }] });
  assert.equal(release?.client, null);
});

test('the release is kept for a while, and the last one is given when GitHub fails', async () => {
  let calls = 0;
  let now = 0;
  let fail = false;
  const releases = new EnriquemodReleases({
    fetch: (async () => {
      calls++;
      if (fail) throw new Error('offline');
      return { ok: true, json: async () => BODY };
    }) as unknown as typeof fetch,
    now: () => now,
  });
  await releases.latest();
  await releases.latest();
  assert.equal(calls, 1);
  now = 11 * 60 * 1000;
  fail = true;
  assert.equal((await releases.latest())?.version, '1.6.0');
  assert.equal(calls, 2);
  assert.equal(await new EnriquemodReleases({ fetch: answer({}, false) }).latest(), null);
});

test('the answer offers the jar, GitHub and Panita Client, and recommends the mod with other launchers', () => {
  const view = enriquemodView(readRelease(BODY));
  assert.match(view.embeds[0].data.title ?? '', /v1\.6\.0/);
  assert.match(view.embeds[0].data.description ?? '', /otro launcher/);
  assert.deepEqual(view.components[0].toJSON().components.map(button => ('label' in button ? button.label : '')), ['Descargar v1.6.0', 'Ver en GitHub', 'Panita Client']);
  assert.deepEqual(enriquemodView(null).components[0].toJSON().components.map(button => ('label' in button ? button.label : '')), ['Ver versiones', 'Panita Client']);
});
