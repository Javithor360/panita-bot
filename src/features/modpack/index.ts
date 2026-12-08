import { env } from '../../config/env';
import { api } from '../../lib/api';
import { downloadFile } from '../minecraft/render/provider';
import { ModpackService } from './service';

/** The official modpack, built from the API's export of its latest published version. */
export const modpack = new ModpackService({
  api,
  fetchFile: (url, maxBytes) => downloadFile(url, maxBytes),
  instanceId: env.MODPACK_INSTANCE_ID,
  folder: env.MODPACK_DIR,
});
