import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildMrpack, type FetchFile, type InstanceExport } from './mrpack';

/** The variants of a custom instance, smallest first: each holds everything of the one before it. */
export const VARIANTS = ['lite', 'standard', 'deluxe'] as const;
export type Variant = (typeof VARIANTS)[number];
/** The variant players get when they do not choose: the pack as it was before variants existed. */
export const DEFAULT_VARIANT: Variant = 'standard';

export const isVariant = (value: unknown): value is Variant => (VARIANTS as readonly unknown[]).includes(value);

/** The part of the API client the modpack needs. */
export interface ModpackApi {
  get<T>(path: string, options?: { params?: Record<string, string>; query?: Record<string, string> }): Promise<T>;
}

/** A pack that was built, kept on disk until a newer version is published. */
export interface BuiltPack {
  variant: Variant;
  /** Where the `.mrpack` is. */
  file: string;
  /** The name to send it with, such as `Enriquecraft 6 (Lite) 1.4.0.mrpack`. */
  fileName: string;
  /** The name of the pack and its version, as the launcher shows them. */
  name: string;
  version: string;
  bytes: number;
  /** Manual CurseForge files the player has to add by hand. */
  skipped: string[];
}

/** The instance does not offer the variant asked for. */
export class VariantNotOfferedError extends Error {
  constructor(readonly variant: Variant, readonly offered: Variant[]) {
    super(`the instance does not offer ${variant}`);
  }
}

interface InstanceInfo {
  id: string;
  source_type: string;
  current_version_id?: string | null;
  variants?: unknown[];
}

export interface ModpackServiceOptions {
  api: ModpackApi;
  fetchFile: FetchFile;
  /** The UUID of the instance whose pack is offered. */
  instanceId: string;
  /** Folder where the built packs are kept. */
  folder: string;
}

const safeName = (text: string) => text.replace(/[^A-Za-z0-9 ._()-]/g, '').trim() || 'modpack';

/**
 * The `.mrpack` of the latest published version of the official modpack, in each variant it offers. The API says what a pack holds
 * and the bot assembles it (`docs/bot-mrpack-plan.md` of the API). Each variant is built once per published version and kept on disk;
 * asking again while one is being built waits for the same build.
 */
export class ModpackService {
  private readonly current = new Map<Variant, { key: string; pack: BuiltPack }>();
  private readonly building = new Map<string, Promise<BuiltPack>>();

  constructor(private readonly options: ModpackServiceOptions) {}

  /** The pack of a variant, and every variant the instance offers, for the player to pick another. */
  async latest(variant: Variant): Promise<{ pack: BuiltPack; offered: Variant[] }> {
    const { api, instanceId } = this.options;
    const instance = await api.get<InstanceInfo>('/v1/instances/{id}', { params: { id: instanceId } });
    if (instance.source_type !== 'custom' || !instance.current_version_id) throw new Error('the instance has no published custom version');
    const offered = VARIANTS.filter(known => (instance.variants ?? [DEFAULT_VARIANT]).includes(known));
    if (!offered.includes(variant)) throw new VariantNotOfferedError(variant, offered);

    const key = `${instance.current_version_id}-${variant}`;
    const kept = this.current.get(variant);
    if (kept?.key === key) return { pack: kept.pack, offered };
    let pack = this.building.get(key);
    if (!pack) {
      pack = this.build(key, variant).finally(() => this.building.delete(key));
      this.building.set(key, pack);
    }
    return { pack: await pack, offered };
  }

  private async build(key: string, variant: Variant): Promise<BuiltPack> {
    const { api, fetchFile, instanceId, folder } = this.options;
    const plan = await api.get<InstanceExport>('/v1/bot/instances/{id}/export', { params: { id: instanceId }, query: { variant } });
    const data = await buildMrpack(plan, fetchFile);
    await mkdir(folder, { recursive: true });
    const file = join(folder, `${key}.mrpack`);
    await writeFile(file, data);
    // Only the newest version of each variant is kept
    for (const name of await readdir(folder)) {
      if (name.endsWith(`-${variant}.mrpack`) && name !== `${key}.mrpack`) await rm(join(folder, name), { force: true });
    }
    const pack: BuiltPack = {
      variant,
      file,
      fileName: `${safeName(`${plan.index.name} ${plan.index.versionId}`)}.mrpack`,
      name: plan.index.name,
      version: plan.index.versionId,
      bytes: data.length,
      skipped: plan.skipped.map(entry => entry.path),
    };
    this.current.set(variant, { key, pack });
    return pack;
  }
}
