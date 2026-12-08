import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { CATEGORIES, COLORS, URLS } from '../../config/constants';
import { defineCommand } from '../../core/command';
import { enriquemodReleases, ENRIQUEMOD_REPOSITORY, type EnriquemodRelease } from '../../features/enriquemod/release';
import { discordTimestamp } from '../../lib/format';

const RELEASES_PAGE = `https://github.com/${ENRIQUEMOD_REPOSITORY}/releases/latest`;
const FABRIC_API = 'https://modrinth.com/mod/fabric-api';

const link = (label: string, url: string) => new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url);
const kilobytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The latest Enriquemod, who needs it and where to get it; without a release from GitHub, the page of the releases. */
export const enriquemodView = (release: EnriquemodRelease | null) => {
  const lines = [
    'El mod oficial del servidor, de uso opcional: interfaces gráficas con estilo propio, imágenes en el chat y partes del ecosistema de Panitacraft dentro de la partida. Sin él puedes jugar igual; con él, el servidor se ve y se siente mejor.',
    `**¿Usas Panita Client?** Ya lo tienes: viene incluido en el modpack oficial y se actualiza solo.`,
    `**¿Usas otro launcher?** Te recomendamos instalarlo para una experiencia mejorada dentro del servidor: pon el jar en la carpeta \`mods\` de tu instancia de Fabric, junto a [Fabric API](${FABRIC_API}).`,
  ];
  const embed = new EmbedBuilder().setColor(COLORS.green).setDescription(lines.join('\n\n'));
  if (release) {
    embed.setTitle(`🧩 Enriquemod v${release.version}`).setURL(release.page);
    const facts = [`**Versión:** \`${release.version}\``];
    if (release.publishedAt) facts.push(`**Publicada:** ${discordTimestamp(release.publishedAt, 'D')}`);
    if (release.client) facts.push(`**Archivo:** \`${release.client.name}\` (${kilobytes(release.client.bytes)})`);
    embed.addFields({ name: 'Última versión', value: facts.join('\n') });
  } else {
    embed.setTitle('🧩 Enriquemod').addFields({ name: 'Última versión', value: 'No se pudo consultar GitHub ahora mismo; la encontrarás en la página de versiones.' });
  }
  const buttons = release?.client
    ? [link(`Descargar v${release.version}`, release.client.url), link('Ver en GitHub', release.page)]
    : [link('Ver versiones', release?.page ?? RELEASES_PAGE)];
  buttons.push(link('Panita Client', URLS.launcherDownload));
  return { embeds: [embed], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)] };
};

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('enriquemod')
    .setDescription('Muestra la última versión de Enriquemod, el mod oficial del servidor.'),
  meta: {
    category: CATEGORIES.minecraft,
    description:
      'La última versión de Enriquemod según GitHub, con el botón para descargarla. Viene incluido en Panita Client; con otro launcher se recomienda instalarlo para una mejor experiencia en el servidor.',
    aliases: ['mod', 'companion'],
  },
  async run(ctx) {
    await ctx.reply(enriquemodView(await enriquemodReleases.latest()));
  },
});
