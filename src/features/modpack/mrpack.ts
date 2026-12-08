import { createHash } from 'node:crypto';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';

/** One file the launcher downloads itself, as `modrinth.index.json` lists it. */
export interface IndexFile {
  path: string;
  hashes: { sha1: string; sha512: string };
  env?: { client: string; server: string };
  downloads: string[];
  fileSize: number;
}

/** What the API gives to assemble an `.mrpack` (`InstanceExport` of the API's contract). */
export interface InstanceExport {
  status: 'draft' | 'published';
  target: 'client' | 'server';
  variant: string | null;
  index: {
    formatVersion: 1;
    game: 'minecraft';
    versionId: string;
    name: string;
    summary: string;
    files: IndexFile[];
    dependencies: Record<string, string>;
  };
  /** Files the format cannot link to: they go inside the zip, under `overrides/`. */
  embed: { path: string; url: string; hashes: { sha1?: string; sha512?: string }; size: number }[];
  /** Configuration zips to unpack into `overrides/`, in order: a later one wins a path an earlier one has. */
  archives: { mode: 'defaults' | 'enforced'; url: string; sha256: string; size: number }[];
  /** Manual CurseForge files the player has to add by hand. */
  skipped: { path: string; reason: string }[];
}

/** Downloads a file, refusing one bigger than the limit. */
export type FetchFile = (url: string, maxBytes: number) => Promise<Buffer>;

/** The largest pack the bot builds: the most a Discord server lets it upload (a server at boost level 3). */
export const MAX_PACK_BYTES = 100 * 1024 * 1024;

/** The pack is bigger than any server can take, so it is not built. */
export class PackTooLargeError extends Error {
  constructor(readonly bytes: number) {
    super(`the pack would be at least ${bytes} bytes`);
  }
}

/**
 * A path inside the game folder, or null when it could leave it (`..`, an absolute path, a drive letter) or is empty. The same
 * rule the website follows, so both build the same pack.
 */
export const normalizePath = (raw: string): string | null => {
  const path = raw.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  if (!path || /^[A-Za-z]:/.test(path)) return null;
  if (path.split('/').some(part => part === '..' || part === '')) return null;
  return path;
};

const hex = (algorithm: string, data: Uint8Array) => createHash(algorithm).update(data).digest('hex');

/** Whether the bytes are the file the API described: its strongest hash must match, and it must have one. */
export const matchesHashes = (data: Uint8Array, hashes: { sha1?: string; sha512?: string }): boolean => {
  if (hashes.sha512) return hex('sha512', data) === hashes.sha512.toLowerCase();
  if (hashes.sha1) return hex('sha1', data) === hashes.sha1.toLowerCase();
  return false;
};

/**
 * Builds the `.mrpack` as the website does: `modrinth.index.json`, the configuration archives unpacked into `overrides/` in their
 * order, and the embedded files over them, each checked against its hashes. Any file that does not download or does not match
 * fails the whole pack, so a broken one is never sent.
 */
export const buildMrpack = async (plan: InstanceExport, fetchFile: FetchFile): Promise<Buffer> => {
  const least = plan.embed.reduce((sum, file) => sum + file.size, 0);
  if (least > MAX_PACK_BYTES) throw new PackTooLargeError(least);

  const overrides = new Map<string, Uint8Array>();
  for (const archive of plan.archives) {
    const data = await fetchFile(archive.url, MAX_PACK_BYTES);
    if (hex('sha256', data) !== archive.sha256.toLowerCase()) throw new Error(`the ${archive.mode} archive does not match its hash`);
    for (const [name, content] of Object.entries(unzipSync(data))) {
      const path = normalizePath(name);
      // A folder of the zip has no content of its own
      if (path && !name.endsWith('/')) overrides.set(path, content);
    }
  }

  const files: Zippable = { 'modrinth.index.json': [strToU8(JSON.stringify(plan.index)), { level: 6 }] };
  let total = 0;
  for (const file of plan.embed) {
    const path = normalizePath(file.path);
    if (!path) continue;
    const data = await fetchFile(file.url, Math.max(file.size, 1));
    if (!matchesHashes(data, file.hashes)) throw new Error(`${path} does not match its hashes`);
    total += data.length;
    if (total > MAX_PACK_BYTES) throw new PackTooLargeError(total);
    // An embedded file is the pack's own: it wins a path the configuration also has. Jars are compressed already
    overrides.delete(path);
    files[`overrides/${path}`] = [data, { level: 0 }];
  }
  for (const [path, content] of overrides) files[`overrides/${path}`] = [content, { level: 6 }];

  const zip = Buffer.from(zipSync(files));
  if (zip.length > MAX_PACK_BYTES) throw new PackTooLargeError(zip.length);
  return zip;
};

/** The most a Discord server lets a bot upload in one file, by its boost level. */
export const uploadLimitOf = (boostTier: number): number => (boostTier >= 3 ? 100 : boostTier === 2 ? 50 : 10) * 1024 * 1024;
