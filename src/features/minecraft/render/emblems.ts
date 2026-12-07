import { loadImage, type Image } from '@napi-rs/canvas';

/** Loads the picture of an emblem; null when it cannot be had, and the emblem is drawn as its text. */
export type EmblemImageLoader = (url: string) => Promise<Image | null>;

const MAX_EMBLEM_BYTES = 512 * 1024;
/** A picture that was had is kept for a while; one that was not is tried again soon. */
const KEEP_MS = 60 * 60 * 1000;
const MISS_MS = 60 * 1000;
const MAX_KEPT = 200;

export interface EmblemLoaderOptions {
  fetchFile: (url: string, maxBytes: number) => Promise<Buffer>;
  now: () => number;
}

/** The pictures of emblems, by address. The addresses were checked when the answer was read: they are on the website's Cloudinary. */
export const createEmblemLoader = ({ fetchFile, now }: EmblemLoaderOptions): EmblemImageLoader => {
  const kept = new Map<string, { image: Promise<Image | null>; until: number }>();
  return url => {
    const found = kept.get(url);
    if (found && found.until > now()) return found.image;
    const image = fetchFile(url, MAX_EMBLEM_BYTES).then(data => loadImage(data)).catch(() => null);
    kept.set(url, { image, until: now() + KEEP_MS });
    void image.then(loaded => {
      if (!loaded) kept.set(url, { image, until: now() + MISS_MS });
    });
    if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
    return image;
  };
};
