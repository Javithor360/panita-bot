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
import { ModpackService, type BuiltPack } from '../src/features/modpack/service';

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

test('a version is built once, and a newer one replaces it on disk', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'modpack-'));
  try {
    let version = 'v1';
    let exports = 0;
    const api = {
      get: async <T,>(path: string): Promise<T> => {
        if (path === '/v1/instances/{id}') return { id: 'x', source_type: 'custom', current_version_id: version } as T;
        exports++;
        return plan() as T;
      },
    };
    const service = new ModpackService({ api, fetchFile, instanceId: 'x', folder });

    const [first, again] = await Promise.all([service.latest(), service.latest()]);
    assert.equal(first, again);
    await service.latest();
    assert.equal(exports, 1);
    assert.equal(first.fileName, 'Enriquecraft 6 1.4.0.mrpack');
    assert.deepEqual(first.skipped, ['mods/manual.jar']);

    version = 'v2';
    await service.latest();
    assert.equal(exports, 2);
    assert.deepEqual(readdirSync(folder), ['v2-standard.mrpack']);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

const PACK: BuiltPack = { file: 'pack.mrpack', fileName: 'Enriquecraft 6 1.4.0.mrpack', name: 'Enriquecraft 6', version: '1.4.0', bytes: 20 * 1024 * 1024, skipped: ['mods/manual.jar'] };
const quiet = { error: () => {} };

test('the pack is attached only when the server can take it, and a failure still answers', async () => {
  assert.equal((await packOutcome(async () => PACK, 2, quiet)).kind, 'attached');
  assert.equal((await packOutcome(async () => PACK, 0, quiet)).kind, 'too_large');
  assert.equal((await packOutcome(async () => { throw new PackTooLargeError(1); }, 3, quiet)).kind, 'too_large');
  assert.equal((await packOutcome(async () => { throw new Error('API down'); }, 3, quiet)).kind, 'unavailable');
});

test('the answer always links Panita Client and names the manual files with the pack', () => {
  const attached = modpackView({ kind: 'attached', pack: PACK });
  assert.equal(attached.files.length, 1);
  assert.match(attached.embeds[0].data.description ?? '', /mods\/manual\.jar/);
  assert.equal(attached.components[0].toJSON().components.length, 1);
  assert.equal(modpackView({ kind: 'unavailable' }).files.length, 0);
});
