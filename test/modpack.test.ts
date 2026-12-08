import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { modpackView, packOutcome } from '../src/commands/minecraft/modpack';
import { buildMrpack, normalizePath, PackTooLargeError, uploadLimitOf, type InstanceExport } from '../src/features/modpack/mrpack';
import { ModpackService, VariantNotOfferedError, type BuiltPack, type Variant } from '../src/features/modpack/service';

const hash = (algorithm: string, data: Uint8Array) => createHash(algorithm).update(data).digest('hex');

const DEFAULTS = Buffer.from(zipSync({ 'config/a.toml': strToU8('a = 1'), 'config/shared.toml': strToU8('defaults'), '../evil.txt': strToU8('x') }));
const ENFORCED = Buffer.from(zipSync({ 'config/shared.toml': strToU8('enforced'), 'mods/own.jar': strToU8('from the archive') }));
const JAR = Buffer.from('the embedded jar');

const plan = (overrides: Partial<InstanceExport> = {}): InstanceExport => ({
  status: 'published',
  target: 'client',
  variant: 'standard',
  index: { formatVersion: 1, game: 'minecraft', versionId: '1.4.0', name: 'Enriquecraft 6', summary: '', files: [], dependencies: { minecraft: '26.3', 'fabric-loader': '0.19.5' } },
  embed: [{ path: 'mods/own.jar', url: 'https://files/own.jar', hashes: { sha512: hash('sha512', JAR) }, size: JAR.length }],
  archives: [
    { mode: 'defaults', url: 'https://files/defaults.zip', sha256: hash('sha256', DEFAULTS), size: DEFAULTS.length },
    { mode: 'enforced', url: 'https://files/enforced.zip', sha256: hash('sha256', ENFORCED), size: ENFORCED.length },
  ],
  skipped: [{ path: 'mods/manual.jar', reason: 'manual_download' }],
  ...overrides,
});

const FILES: Record<string, Buffer> = { 'https://files/own.jar': JAR, 'https://files/defaults.zip': DEFAULTS, 'https://files/enforced.zip': ENFORCED };
const fetchFile = async (url: string) => {
  const found = FILES[url];
  if (!found) throw new Error(`404 ${url}`);
  return found;
};

test('the pack has the index, the archives unpacked in order and the embedded files over them', async () => {
  const entries = unzipSync(await buildMrpack(plan(), fetchFile));

  assert.equal(JSON.parse(strFromU8(entries['modrinth.index.json'])).versionId, '1.4.0');
  assert.equal(strFromU8(entries['overrides/config/a.toml']), 'a = 1');
  assert.equal(strFromU8(entries['overrides/config/shared.toml']), 'enforced');
  assert.equal(strFromU8(entries['overrides/mods/own.jar']), 'the embedded jar');
  assert.ok(!Object.keys(entries).some(name => name.includes('evil')), 'a path that leaves the game folder is dropped');
});

test('a file that does not match its hashes fails the whole pack', async () => {
  const wrong = plan({ embed: [{ path: 'mods/own.jar', url: 'https://files/own.jar', hashes: { sha512: 'a'.repeat(128) }, size: JAR.length }] });
  await assert.rejects(buildMrpack(wrong, fetchFile), /does not match/);
  const noHash = plan({ embed: [{ path: 'mods/own.jar', url: 'https://files/own.jar', hashes: {}, size: JAR.length }] });
  await assert.rejects(buildMrpack(noHash, fetchFile), /does not match/);
  const badArchive = plan({ archives: [{ mode: 'defaults', url: 'https://files/defaults.zip', sha256: '0'.repeat(64), size: DEFAULTS.length }] });
  await assert.rejects(buildMrpack(badArchive, fetchFile), /archive/);
});

test('a pack that cannot fit in any server is not downloaded', async () => {
  const huge = plan({ embed: [{ path: 'mods/huge.jar', url: 'https://files/huge.jar', hashes: { sha1: 'a'.repeat(40) }, size: 200 * 1024 * 1024 }] });
  await assert.rejects(buildMrpack(huge, fetchFile), PackTooLargeError);
});

test('paths stay inside the game folder', () => {
  assert.equal(normalizePath('./config\\a.toml'), 'config/a.toml');
  assert.equal(normalizePath('../a'), null);
  assert.equal(normalizePath('C:/a'), null);
  assert.equal(normalizePath('config//a'), null);
});

test('the upload limit follows the boost level of the server', () => {
  assert.equal(uploadLimitOf(0), 10 * 1024 * 1024);
  assert.equal(uploadLimitOf(2), 50 * 1024 * 1024);
  assert.equal(uploadLimitOf(3), 100 * 1024 * 1024);
});

test('each variant is built once per version, the instance says which exist, and a newer version replaces them on disk', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'modpack-'));
  try {
    let version = 'v1';
    const asked: string[] = [];
    const api = {
      get: async <T,>(path: string, options?: { query?: Record<string, string> }): Promise<T> => {
        if (path === '/v1/instances/{id}') return { id: 'x', source_type: 'custom', current_version_id: version, variants: ['lite', 'standard'] } as T;
        asked.push(options?.query?.variant ?? '');
        return plan() as T;
      },
    };
    const service = new ModpackService({ api, fetchFile, instanceId: 'x', folder });

    const [first, again] = await Promise.all([service.latest('standard'), service.latest('standard')]);
    assert.equal(first.pack, again.pack);
    assert.deepEqual(first.offered, ['lite', 'standard']);
    await service.latest('standard');
    await service.latest('lite');
    assert.deepEqual(asked, ['standard', 'lite']);
    await assert.rejects(service.latest('deluxe'), (error: unknown) => error instanceof VariantNotOfferedError && error.offered.join() === 'lite,standard');

    version = 'v2';
    await service.latest('lite');
    assert.deepEqual(readdirSync(folder).sort(), ['v1-standard.mrpack', 'v2-lite.mrpack']);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

const PACK: BuiltPack = { variant: 'deluxe', file: 'pack.mrpack', fileName: 'Enriquecraft 6 (Deluxe) 1.4.0.mrpack', name: 'Enriquecraft 6 (Deluxe)', version: '1.4.0', bytes: 20 * 1024 * 1024, skipped: ['mods/manual.jar'] };
const ALL: Variant[] = ['lite', 'standard', 'deluxe'];
const quiet = { error: () => {} };
const latest = (pack: BuiltPack) => async () => ({ pack, offered: ALL });

test('the pack is attached only when the server can take it, and a failure still answers', async () => {
  assert.equal((await packOutcome(latest(PACK), 'deluxe', 2, quiet)).kind, 'attached');
  assert.equal((await packOutcome(latest(PACK), 'deluxe', 0, quiet)).kind, 'too_large');
  assert.equal((await packOutcome(async () => { throw new PackTooLargeError(1); }, 'lite', 3, quiet)).kind, 'too_large');
  assert.deepEqual(await packOutcome(async () => { throw new VariantNotOfferedError('deluxe', ['standard']); }, 'deluxe', 3, quiet),
    { kind: 'not_offered', variant: 'deluxe', offered: ['standard'] });
  assert.equal((await packOutcome(async () => { throw new Error('API down'); }, 'lite', 3, quiet)).kind, 'unavailable');
});

const menuOf = (view: ReturnType<typeof modpackView>) => view.components[1]?.toJSON().components[0] as { options: { value: string; default?: boolean }[] } | undefined;

test('the answer names the variant, the manual files and offers the other variants in a menu', () => {
  const attached = modpackView({ kind: 'attached', pack: PACK, offered: ALL });
  assert.equal(attached.files.length, 1);
  assert.match(attached.embeds[0].data.title ?? '', /Deluxe/);
  assert.match(attached.embeds[0].data.description ?? '', /mods\/manual\.jar/);
  assert.deepEqual(menuOf(attached)?.options.map(option => [option.value, option.default ?? false]), [['lite', false], ['standard', false], ['deluxe', true]]);
});

test('without other variants there is no menu, and without the pack nothing is attached', () => {
  assert.equal(menuOf(modpackView({ kind: 'attached', pack: { ...PACK, variant: 'standard' }, offered: ['standard'] })), undefined);
  assert.equal(modpackView({ kind: 'unavailable', variant: 'lite', offered: [] }).files.length, 0);
  assert.ok(menuOf(modpackView({ kind: 'not_offered', variant: 'deluxe', offered: ['lite', 'standard'] })));
});
