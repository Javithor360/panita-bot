/**
 * Minecraft-related external APIs (player heads, skin renders). The only place these URLs live.
 */

export const IGN_PATTERN = /^[A-Za-z0-9_]{3,16}$/;

export const isValidIgn = (ign: string) => IGN_PATTERN.test(ign);

/** Square player head avatar (mc-heads.net). */
export const mcHeadUrl = (ign: string, size = 256) =>
  `https://mc-heads.net/avatar/${encodeURIComponent(ign)}/${size}`;

/** Default head templates of the Minecraft bridge; `{uuid}` (no dashes), `{name}`, `{nickname}` and `{skin}` are replaced. */
export const DEFAULT_AVATAR_PREMIUM = 'https://mc-heads.net/avatar/{uuid}/128';
export const DEFAULT_AVATAR_CRACKED = 'https://mc-heads.net/avatar/MHF_Steve/128';
/** Used when the server says which skin the player wears; `{skin}` is its hash, which mc-heads.net draws like a UUID. */
export const DEFAULT_AVATAR_SKIN = 'https://mc-heads.net/avatar/{skin}/128';

export interface AvatarSubject {
  uuid: string;
  name: string;
  nickname: string | null;
  skin: string | null;
}

/** The head of a player from a template. The names are encoded; the UUID has no dashes; the skin is a hash of hex digits. */
export const avatarFromTemplate = (template: string, { uuid, name, nickname, skin }: AvatarSubject) =>
  template
    .replaceAll('{uuid}', uuid.replaceAll('-', ''))
    .replaceAll('{skin}', skin ?? '')
    .replaceAll('{name}', encodeURIComponent(name))
    .replaceAll('{nickname}', encodeURIComponent(nickname ?? name));

export const SKIN_VIEWS = [
  { label: 'Cuerpo Completo - 3D', value: '3d/full', description: 'Vista 3D del cuerpo completo', emoji: '🧍' },
  { label: 'Busto - 3D', value: '3d/bust', description: 'Vista 3D desde la cintura hacia arriba', emoji: '👤' },
  { label: 'Cabeza - 2D', value: '2d/head', description: 'Vista plana 2D de la cabeza', emoji: '🧑' },
  { label: 'Frente - 2D', value: '2d/front', description: 'Vista plana 2D del frente del jugador', emoji: '🖼️' },
  { label: 'Frente Completo - 2D', value: '2d/frontfull', description: 'Vista plana 2D del frente completo', emoji: '🧍‍♂️' },
] as const;

export type SkinView = (typeof SKIN_VIEWS)[number]['value'];

export const DEFAULT_SKIN_VIEW: SkinView = '3d/full';

export const isSkinView = (value: string): value is SkinView => SKIN_VIEWS.some(v => v.value === value);

const SKIN_RENDER_HOST = 'render.crafty.gg';
const SKIN_HASH = /^[0-9a-f]{64}$/;
const TEXTURES_HOST = 'textures.minecraft.net';
const PROFILE_BY_NAME = 'https://api.mojang.com/users/profiles/minecraft/';
const SESSION_PROFILE = 'https://sessionserver.mojang.com/session/minecraft/profile/';
const MOJANG_TIMEOUT_MS = 2500;

/**
 * Skin render (render.crafty.gg) of a player name or a skin's texture hash. The renderer keeps what it drew for a name for up to two
 * weeks, while a hash names one exact skin, so rendering the hash always shows the skin the player wears now. A timestamp is appended
 * so Discord doesn't serve its own cached image either.
 */
export const skinRenderUrl = (subject: string, view: SkinView = DEFAULT_SKIN_VIEW) =>
  `https://${SKIN_RENDER_HOST}/${view}/${encodeURIComponent(subject)}?t=${Date.now()}`;

/** What a render address of `skinRenderUrl` draws: the name or hash in it, or null for any other address. */
export const skinRenderSubjectOf = (url: string | null | undefined): string | null => {
  if (!url) return null;
  try {
    const address = new URL(url);
    if (address.hostname !== SKIN_RENDER_HOST) return null;
    const subject = decodeURIComponent(address.pathname.split('/')[3] ?? '');
    return SKIN_HASH.test(subject) || isValidIgn(subject) ? subject : null;
  } catch {
    return null;
  }
};

/**
 * The address of the skin in the textures of a profile of Mojang's session server, only when it is on Mojang's textures host. Mojang
 * writes it with `http`, so it is given back with `https`, which the same host serves.
 */
export const skinAddressOf = (profile: string): string | null => {
  try {
    const properties = (JSON.parse(profile) as { properties?: { name?: unknown; value?: unknown }[] }).properties ?? [];
    const textures = properties.find(property => property.name === 'textures');
    if (typeof textures?.value !== 'string') return null;
    const document = JSON.parse(Buffer.from(textures.value, 'base64').toString('utf8')) as { textures?: { SKIN?: { url?: unknown } } };
    const address = document.textures?.SKIN?.url;
    if (typeof address !== 'string') return null;
    const url = new URL(address);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.hostname !== TEXTURES_HOST || url.username || url.port) return null;
    url.protocol = 'https:';
    return url.href;
  } catch {
    return null;
  }
};

const getText = async (url: string): Promise<string | null> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(MOJANG_TIMEOUT_MS) });
  return response.ok && response.status !== 204 ? response.text() : null;
};

/**
 * The texture hash of the skin a Microsoft account wears right now, read from Mojang: the name gives the account, and its profile
 * on the session server says the skin. Null when the name has no account, the account has no skin of its own, or Mojang does not
 * answer in time, so the caller falls back to the name.
 */
export const currentSkinHash = async (ign: string, get: (url: string) => Promise<string | null> = getText): Promise<string | null> => {
  try {
    const account = await get(`${PROFILE_BY_NAME}${encodeURIComponent(ign)}`);
    const id = account ? (JSON.parse(account) as { id?: unknown }).id : undefined;
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id)) return null;
    const profile = await get(`${SESSION_PROFILE}${id}`);
    const address = profile ? skinAddressOf(profile) : null;
    const hash = address ? new URL(address).pathname.split('/').pop() ?? '' : '';
    return SKIN_HASH.test(hash) ? hash : null;
  } catch {
    return null;
  }
};
