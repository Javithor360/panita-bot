import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { CATEGORIES, COLORS, URLS } from '../../config/constants';
import { env } from '../../config/env';
import { defineCommand } from '../../core/command';

const link = (label: string, url: string) => new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url);

/**
 * Where the official modpack is: in Panita Client, which installs and updates it by itself, and, for other launchers, the latest
 * `.mrpack` (`MODPACK_MRPACK_URL`). Without that address only the launcher is offered.
 */
export const modpackView = (mrpackUrl: string | undefined) => {
  const embed = new EmbedBuilder()
    .setColor(COLORS.green)
    .setTitle('📦 Modpack oficial de Enriquecraft')
    .setDescription(
      'El modpack oficial está en **Panita Client**: el launcher lo instala y lo mantiene actualizado por ti, así que es la forma recomendada de jugar.'
        + (mrpackUrl
          ? '\n\n¿Usas otro launcher (Prism, Modrinth App, ATLauncher...)? Descarga el archivo **.mrpack** de la última versión e impórtalo en tu launcher.'
          : ''),
    );
  const buttons = [link('Descargar Panita Client', URLS.launcherDownload)];
  if (mrpackUrl) buttons.push(link('Descargar .mrpack', mrpackUrl));
  return { embeds: [embed], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)] };
};

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('modpack')
    .setDescription('Muestra dónde conseguir el modpack oficial de Enriquecraft.'),
  meta: {
    category: CATEGORIES.minecraft,
    description: 'Indica que el modpack oficial está en Panita Client y da un botón para descargar el .mrpack de la última versión, para otros launchers.',
    aliases: ['mods', 'mrpack'],
  },
  async run(ctx) {
    await ctx.reply(modpackView(env.MODPACK_MRPACK_URL));
  },
});
