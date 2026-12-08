import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { CATEGORIES, COLORS, URLS } from '../../config/constants';
import { defineCommand } from '../../core/command';
import { modpack } from '../../features/modpack';
import { PackTooLargeError, uploadLimitOf } from '../../features/modpack/mrpack';
import type { BuiltPack } from '../../features/modpack/service';

/** The most manual files named in the answer; the rest are counted. */
const MAX_NAMED_SKIPPED = 10;

/** What happened to the `.mrpack`, for the answer. */
export type PackOutcome =
  | { kind: 'attached'; pack: BuiltPack }
  | { kind: 'too_large'; pack?: BuiltPack }
  | { kind: 'unavailable' };

const launcherButton = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setLabel('Descargar Panita Client').setStyle(ButtonStyle.Link).setURL(URLS.launcherDownload),
  );

const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** The answer: Panita Client first, then the `.mrpack` for other launchers, or why it is not attached. */
export const modpackView = (outcome: PackOutcome) => {
  const lines = ['El modpack oficial está en **Panita Client**: el launcher lo instala y lo mantiene actualizado por ti, así que es la forma recomendada de jugar.'];
  if (outcome.kind === 'attached') {
    const { pack } = outcome;
    lines.push(`¿Usas otro launcher (Prism, Modrinth App, ATLauncher...)? Aquí tienes el **.mrpack** de la última versión (**${pack.version}**, ${megabytes(pack.bytes)}): impórtalo en tu launcher.`);
    if (pack.skipped.length > 0) {
      const named = pack.skipped.slice(0, MAX_NAMED_SKIPPED).map(path => `• \`${path}\``);
      if (pack.skipped.length > MAX_NAMED_SKIPPED) named.push(`• …y ${pack.skipped.length - MAX_NAMED_SKIPPED} más`);
      lines.push(`Estos archivos no pueden ir en el pack porque su autor solo permite descargarlos a mano desde CurseForge; añádelos tú a la misma ruta:\n${named.join('\n')}`);
    }
  } else if (outcome.kind === 'too_large') {
    lines.push('El **.mrpack** pesa más de lo que este servidor de Discord permite subir, así que para otros launchers tendrás que pedírselo al staff.');
  } else {
    lines.push('Ahora mismo no se pudo preparar el **.mrpack** para otros launchers; inténtalo de nuevo más tarde.');
  }
  const embed = new EmbedBuilder().setColor(COLORS.green).setTitle('📦 Modpack oficial de Enriquecraft').setDescription(lines.join('\n\n'));
  const files = outcome.kind === 'attached' ? [new AttachmentBuilder(outcome.pack.file, { name: outcome.pack.fileName })] : [];
  return { embeds: [embed], components: [launcherButton()], files };
};

/** The `.mrpack` when it can be sent to a server at this boost level. */
export const packOutcome = async (latest: () => Promise<BuiltPack>, boostTier: number, logger: Pick<Console, 'error'>): Promise<PackOutcome> => {
  try {
    const pack = await latest();
    return pack.bytes <= uploadLimitOf(boostTier) ? { kind: 'attached', pack } : { kind: 'too_large', pack };
  } catch (error) {
    if (error instanceof PackTooLargeError) return { kind: 'too_large' };
    logger.error('[Modpack] Could not build the .mrpack:', error);
    return { kind: 'unavailable' };
  }
};

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('modpack')
    .setDescription('Muestra dónde conseguir el modpack oficial de Enriquecraft.'),
  meta: {
    category: CATEGORIES.minecraft,
    description: 'Indica que el modpack oficial está en Panita Client y adjunta el .mrpack de la última versión, para otros launchers.',
    aliases: ['mods', 'mrpack'],
  },
  async run(ctx) {
    // Building a new version downloads its files, longer than a slash command can wait
    await ctx.defer();
    await ctx.reply(modpackView(await packOutcome(() => modpack.latest(), ctx.guild.premiumTier, console)));
  },
});
