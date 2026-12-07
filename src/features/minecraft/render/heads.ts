import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { avatarOf, type AvatarTemplates } from '../inbound';
import type { ListedPlayer } from '../protocol';
import { skinAddressOf } from '../../../lib/minecraft';
import type { HeadLoader } from './cards';

export { skinAddressOf };

const NO_UUID = '00000000-0000-0000-0000-000000000000';
const MAX_HEAD_BYTES = 1024 * 1024;
const MAX_SKIN_BYTES = 256 * 1024;
const MAX_PROFILE_BYTES = 64 * 1024;
/** A head that was had is kept for a while; one that was not is tried again soon, since the usual cause is a passing one. */
const HEAD_TTL_MS = 10 * 60 * 1000;
const MISS_TTL_MS = 60 * 1000;
const TEXTURES_HOST = 'textures.minecraft.net';
const TEXTURE_FOLDER = `https://${TEXTURES_HOST}/texture/`;
const SESSION_PROFILE = 'https://sessionserver.mojang.com/session/minecraft/profile/';
/** The game's default Steve skin on Mojang's textures host: the head of a player when nothing else can be had. */
const STEVE_SKIN = `${TEXTURE_FOLDER}31f477eb1a7beee631c2ca64d06f8f68fa93a3386d04452ab27f43acdf1b60cb`;
const MAX_REMEMBERED_SKINS = 5000;

/**
 * The last skin the server showed each player with, by UUID. The server only says the skin of a player who is online, so an
 * offline player's head is drawn with the skin they had the last time the bot saw them. Kept in memory: a restart forgets it.
 */
export class SkinMemory {
  private readonly skins = new Map<string, string>();

  remember(uuid: string, skin: string) {
    // Taken out and put back, so the one seen longest ago is the first forgotten
    this.skins.delete(uuid);
    this.skins.set(uuid, skin);
    if (this.skins.size > MAX_REMEMBERED_SKINS) this.skins.delete(this.skins.keys().next().value as string);
  }

  skinOf(uuid: string): string | undefined {
    return this.skins.get(uuid);
  }
}

export interface HeadLoaderOptions {
  avatars: AvatarTemplates;
  fetchFile: (url: string, maxBytes: number) => Promise<Buffer>;
  now: () => number;
  logger: Pick<Console, 'error'>;
  /** The skins seen before: a player the server gives no skin for is drawn with the one remembered. */
  skins?: SkinMemory;
}

/** The face of a skin, with the layer over it (the hat), as the 8 by 8 picture the card draws. */
export const headOfSkin = async (skin: Buffer): Promise<Image> => {
  const image = await loadImage(skin);
  const canvas = createCanvas(8, 8);
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 8, 8, 8, 8, 0, 0, 8, 8);
  // The old skins are 64 by 32 and have no layer over the face
  if (image.height >= 64) context.drawImage(image, 40, 8, 8, 8, 0, 0, 8, 8);
  return loadImage(canvas.toBuffer('image/png'));
};

/**
 * Loads the head of a player for the pictures. It comes from the avatar template that applies to them. When that cannot be had, which
 * the host of the bot may cause (a head service can refuse a server), it is drawn from their skin straight from Mojang: the hash of the
 * skin the server shows when it says one, else the skin of their account. A player the server gives no skin for, such as one who is
 * offline, has the skin the bot last saw them with. When all of that fails the head is Steve's, so it is never an empty gray square.
 * What failed is logged once, and a head that could not be had is tried again after a minute.
 */
export const createHeadLoader = (options: HeadLoaderOptions): HeadLoader => {
  const kept = new Map<string, { at: number; ttl: number; image: Promise<Image | null> }>();

  const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

  const fromMojang = async (player: ListedPlayer): Promise<Image | null> => {
    let address: string | null = null;
    if (player.skin) {
      address = `${TEXTURE_FOLDER}${player.skin}`;
    } else if (player.premium && player.uuid) {
      const profile = await options.fetchFile(`${SESSION_PROFILE}${player.uuid.replaceAll('-', '')}`, MAX_PROFILE_BYTES);
      address = skinAddressOf(profile.toString('utf8'));
    }
    return address ? headOfSkin(await options.fetchFile(address, MAX_SKIN_BYTES)) : null;
  };

  const load = async (player: ListedPlayer, url: string): Promise<Image | null> => {
    try {
      return await loadImage(await options.fetchFile(url, MAX_HEAD_BYTES));
    } catch (error) {
      options.logger.error(`[Minecraft] The head of ${player.name} could not be had from ${new URL(url).host} (${describe(error)}); trying Mojang's skin.`);
    }
    try {
      const found = await fromMojang(player);
      if (found) return found;
    } catch (error) {
      options.logger.error(`[Minecraft] The head of ${player.name} could not be had from Mojang either (${describe(error)}); drawing Steve.`);
    }
    try {
      return await headOfSkin(await options.fetchFile(STEVE_SKIN, MAX_SKIN_BYTES));
    } catch (error) {
      options.logger.error(`[Minecraft] Not even Steve's head could be had for ${player.name} (${describe(error)}).`);
      return null;
    }
  };

  return seen => {
    const remembered = !seen.skin && seen.uuid ? options.skins?.skinOf(seen.uuid) : undefined;
    if (seen.skin && seen.uuid) options.skins?.remember(seen.uuid, seen.skin);
    const player = remembered ? { ...seen, skin: remembered } : seen;
    const url = avatarOf(options.avatars, {
      uuid: player.uuid ?? NO_UUID,
      name: player.name,
      nickname: player.nickname,
      premium: player.premium ?? false,
      skin: player.skin ?? null,
    });
    const known = kept.get(url);
    if (known && options.now() - known.at < known.ttl) return known.image;
    const image = load(player, url);
    const entry = { at: options.now(), ttl: HEAD_TTL_MS, image };
    kept.set(url, entry);
    void image.then(found => {
      if (!found) entry.ttl = MISS_TTL_MS;
    });
    return image;
  };
};
