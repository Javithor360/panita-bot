import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildMrpack, type FetchFile, type InstanceExport } from './mrpack';

/** The variant players get: the pack as it was before variants existed. */
export const MODPACK_VARIANT = 'standard';

/** The part of the API client the modpack needs. */
export interface ModpackApi {
  get<T>(path: string, options?: { params?: Record<string, string>; query?: Record<string, string> }): Promise<T>;
}

/** A pack that was built, kept on disk until a newer version is published. */
export interface BuiltPack {
  /** Where the `.mrpack` is. */
  file: string;
  /** The name to send it with, such as `Enriquecraft 6 1.4.0.mrpack`. */
  fileName: string;
  /** The name of the pack and its version, as the launcher shows them. */
  name: string;
  version: string;
  bytes: number;
  /** Manual CurseForge files the player has to add by hand. */
  skipped: string[];
}

interface InstanceInfo {
  id: string;
  source_type: string;
  current_version_id?: string | null;
}

export interface ModpackServiceOptions {
  api: ModpackApi;
  fetchFile: FetchFile;
  /** The UUID of the instance whose pack is offered. */
  instanceId: string;
  /** Folder where the built pack is kept. */
  folder: string;
}

const safeName = (text: string) => text.replace(/[^A-Za-z0-9 ._()-]/g, '').trim() || 'modpack';

/**
 * The `.mrpack` of the latest published version of the official modpack. The API says what the pack holds and the bot assembles it
 * (`docs/bot-mrpack-plan.md` of the API). It is built once per published version and kept on disk; asking again while it is being built
 * waits for the same build.
 */
export class ModpackService {
  private current: { key: string; pack: BuiltPack } | null = null;
  private building: { key: string; pack: Promise<BuiltPack> } | null = null;

  constructor(private readonly options: ModpackServiceOptions) {}

  async latest(): Promise<BuiltPack> {
    const { api, instanceId } = this.options;
    const instance = await api.get<InstanceInfo>('/v1/instances/{id}', { params: { id: instanceId } });
    if (instance.source_type !== 'custom' || !instance.current_version_id) throw new Error('the instance has no published custom version');
    const key = `${instance.current_version_id}-${MODPACK_VARIANT}`;
    if (this.current?.key === key) return this.current.pack;
    if (this.building?.key === key) return this.building.pack;
    const pack = this.build(key).finally(() => {
      if (this.building?.key === key) this.building = null;
    });
    this.building = { key, pack };
    return pack;
  }

  private async build(key: string): Promise<BuiltPack> {
    const { api, fetchFile, instanceId, folder } = this.options;
    const plan = await api.get<InstanceExport>('/v1/bot/instances/{id}/export', { params: { id: instanceId }, query: { variant: MODPACK_VARIANT } });
    const data = await buildMrpack(plan, fetchFile);
    await mkdir(folder, { recursive: true });
    const file = join(folder, `${key}.mrpack`);
    await writeFile(file, data);
    // Only the newest pack is kept
    for (const name of await readdir(folder)) {
      if (name.endsWith('.mrpack') && name !== `${key}.mrpack`) await rm(join(folder, name), { force: true });
    }
    const pack: BuiltPack = {
      file,
      fileName: `${safeName(`${plan.index.name} ${plan.index.versionId}`)}.mrpack`,
      name: plan.index.name,
      version: plan.index.versionId,
      bytes: data.length,
      skipped: plan.skipped.map(entry => entry.path),
    };
    this.current = { key, pack };
    return pack;
  }
}
