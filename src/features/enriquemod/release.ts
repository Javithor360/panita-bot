/** The latest release of the mod on GitHub. */
export const ENRIQUEMOD_REPOSITORY = 'panitacraft/enriquemod';
const LATEST_RELEASE_API = `https://api.github.com/repos/${ENRIQUEMOD_REPOSITORY}/releases/latest`;
/** A release is asked for at most this often; GitHub allows 60 calls an hour without a token. */
const KEEP_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8000;

/** A file of the release that is downloaded from GitHub itself. */
export interface ReleaseFile {
  name: string;
  url: string;
  bytes: number;
}

export interface EnriquemodRelease {
  /** Such as `1.6.0`, without the `v` of the tag. */
  version: string;
  /** The page of the release. */
  page: string;
  publishedAt: Date | null;
  /** The jar players install: the client companion. */
  client: ReleaseFile | null;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** Only links to this repository on GitHub are shown, whatever the answer says. */
const fromRepository = (url: unknown): url is string =>
  typeof url === 'string' && url.startsWith(`https://github.com/${ENRIQUEMOD_REPOSITORY}/`);

/** Reads GitHub's answer; null when it is not a release of the mod. */
export const readRelease = (body: unknown): EnriquemodRelease | null => {
  if (!isObject(body) || typeof body.tag_name !== 'string' || !fromRepository(body.html_url)) return null;
  const version = body.tag_name.replace(/^v/i, '').slice(0, 32);
  if (!version) return null;
  const published = typeof body.published_at === 'string' ? new Date(body.published_at) : null;
  const client = (Array.isArray(body.assets) ? body.assets : [])
    .filter(isObject)
    .find(asset => typeof asset.name === 'string' && /^enriquecraft-client-.*\.jar$/.test(asset.name) && fromRepository(asset.browser_download_url));
  return {
    version,
    page: body.html_url,
    publishedAt: published && !Number.isNaN(published.getTime()) ? published : null,
    client: client
      ? { name: client.name as string, url: client.browser_download_url as string, bytes: typeof client.size === 'number' ? client.size : 0 }
      : null,
  };
};

export interface ReleaseSourceOptions {
  fetch?: typeof fetch;
  now?: () => number;
}

/**
 * The latest release of Enriquemod, asked to GitHub and kept for a few minutes. When GitHub cannot be reached, the release that
 * was last read is given, so a passing outage does not leave the command empty.
 */
export class EnriquemodReleases {
  private kept: { release: EnriquemodRelease; at: number } | null = null;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;

  constructor({ fetch: fetcher = fetch, now = Date.now }: ReleaseSourceOptions = {}) {
    this.fetch = fetcher;
    this.now = now;
  }

  async latest(): Promise<EnriquemodRelease | null> {
    if (this.kept && this.now() - this.kept.at < KEEP_MS) return this.kept.release;
    try {
      const response = await this.fetch(LATEST_RELEASE_API, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'panita-bot' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const release = response.ok ? readRelease(await response.json()) : null;
      if (release) this.kept = { release, at: this.now() };
      return release ?? this.kept?.release ?? null;
    } catch {
      return this.kept?.release ?? null;
    }
  }
}

export const enriquemodReleases = new EnriquemodReleases();
