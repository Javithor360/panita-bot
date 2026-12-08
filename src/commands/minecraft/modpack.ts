import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { CATEGORIES, COLORS, URLS } from '../../config/constants';
import { defineCommand, select } from '../../core/command';
import { encodeCustomId } from '../../core/customId';
import { modpack } from '../../features/modpack';
import { PackTooLargeError, uploadLimitOf } from '../../features/modpack/mrpack';
import { DEFAULT_VARIANT, isVariant, VARIANTS, VariantNotOfferedError, type BuiltPack, type Variant } from '../../features/modpack/service';

/** The most manual files named in the answer; the rest are counted. */
const MAX_NAMED_SKIPPED = 10;

/** How each variant is presented: a picture that says its weight at a glance, and what it is for. */
export const VARIANT_LOOK: Record<Variant, { label: string; emoji: string; color: number; blurb: string; hint: string }> = {
  lite: {
    label: 'Lite',
    emoji: '🪶',
    color: 0x7dd3fc,
    blurb: 'Ligera como una pluma: solo lo necesario para entrar al servidor, más los resource packs y la configuración. Ideal para PCs modestos.',
    hint: 'Lo justo para entrar. Ideal para PCs modestos.',
  },
  standard: {
    label: 'Standard',
    emoji: '⚖️',
    color: COLORS.green,
    blurb: 'El equilibrio: el pack completo de siempre, con los mods opcionales. Es la recomendada.',
    hint: 'El pack completo de siempre. La recomendada.',
  },
  deluxe: {
    label: 'Deluxe',
    emoji: '💎',
    color: 0xc084fc,
    blurb: 'La experiencia de lujo: todo lo de Standard más mods visuales, resource packs y shaders. Pide un buen equipo.',
    hint: 'Standard + mods visuales y shaders. Pide buen equipo.',
  },
};

/** What happened to the `.mrpack` of a variant, for the answer. `offered` is empty when the instance could not be read. */
export type PackOutcome =
  | { kind: 'attached'; pack: BuiltPack; offered: Variant[] }
  | { kind: 'too_large'; variant: Variant; offered: Variant[] }
  | { kind: 'not_offered'; variant: Variant; offered: Variant[] }
  | { kind: 'unavailable'; variant: Variant; offered: Variant[] };

/** The menu goes to whoever reads the answer: each one who picks a variant gets it privately. */
const MENU_ID = encodeCustomId({ namespace: 'modpack', action: 'variant' });

const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
const titleOf = (variant: Variant) => `${VARIANT_LOOK[variant].emoji} ${VARIANT_LOOK[variant].label}`;

const variantMenu = (offered: Variant[], current: Variant) =>
  new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(MENU_ID)
      .setPlaceholder('📦 ¿Otra variante? Elige y te la mando en privado')
      .addOptions(
        offered.map(variant =>
          new StringSelectMenuOptionBuilder()
            .setValue(variant)
            .setLabel(VARIANT_LOOK[variant].label)
            .setEmoji(VARIANT_LOOK[variant].emoji)
            .setDescription(VARIANT_LOOK[variant].hint)
            .setDefault(variant === current),
        ),
      ),
  );

/** The answer: Panita Client first, then the `.mrpack` of the variant for other launchers, or why it is not attached, and the menu. */
export const modpackView = (outcome: PackOutcome) => {
  const variant = outcome.kind === 'attached' ? outcome.pack.variant : outcome.variant;
  const look = VARIANT_LOOK[variant];
  const lines = ['El modpack oficial está en **Panita Client**: el launcher lo instala y lo mantiene actualizado por ti, así que es la forma recomendada de jugar.'];
  if (outcome.kind === 'attached') {
    const { pack } = outcome;
    lines.push(`¿Usas otro launcher (Prism, Modrinth App, ATLauncher...)? Aquí tienes el **.mrpack** de la variante **${titleOf(variant)}** de la última versión (**${pack.version}**, ${megabytes(pack.bytes)}): impórtalo en tu launcher.`);
    lines.push(`> ${look.blurb}`);
    if (pack.skipped.length > 0) {
      const named = pack.skipped.slice(0, MAX_NAMED_SKIPPED).map(path => `• \`${path}\``);
      if (pack.skipped.length > MAX_NAMED_SKIPPED) named.push(`• …y ${pack.skipped.length - MAX_NAMED_SKIPPED} más`);
      lines.push(`Estos archivos no pueden ir en el pack porque su autor solo permite descargarlos a mano desde CurseForge; añádelos tú a la misma ruta:\n${named.join('\n')}`);
    }
  } else if (outcome.kind === 'too_large') {
    lines.push(`El **.mrpack** de **${titleOf(variant)}** pesa más de lo que este servidor de Discord permite subir, así que para otros launchers tendrás que pedírselo al staff${outcome.offered.length > 1 ? ' o probar otra variante' : ''}.`);
  } else if (outcome.kind === 'not_offered') {
    lines.push(`Esta versión del modpack no tiene la variante **${titleOf(variant)}**. Elige una de las que sí tiene en el menú.`);
  } else {
    lines.push('Ahora mismo no se pudo preparar el **.mrpack** para otros launchers; inténtalo de nuevo más tarde.');
  }
  const embed = new EmbedBuilder()
    .setColor(look.color)
    .setTitle(`📦 Modpack oficial de Enriquecraft · ${titleOf(variant)}`)
    .setDescription(lines.join('\n\n'));
  const components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setLabel('Descargar Panita Client').setStyle(ButtonStyle.Link).setURL(URLS.launcherDownload),
    ),
  ];
  // A menu with only the variant on screen would offer nothing
  if (outcome.offered.some(other => other !== variant)) components.push(variantMenu(outcome.offered, variant));
  const files = outcome.kind === 'attached' ? [new AttachmentBuilder(outcome.pack.file, { name: outcome.pack.fileName })] : [];
  return { embeds: [embed], components, files };
};

/** The `.mrpack` of the variant when it can be sent to a server at this boost level. */
export const packOutcome = async (
  latest: (variant: Variant) => Promise<{ pack: BuiltPack; offered: Variant[] }>,
  variant: Variant,
  boostTier: number,
  logger: Pick<Console, 'error'>,
): Promise<PackOutcome> => {
  try {
    const { pack, offered } = await latest(variant);
    return pack.bytes <= uploadLimitOf(boostTier) ? { kind: 'attached', pack, offered } : { kind: 'too_large', variant, offered };
  } catch (error) {
    if (error instanceof VariantNotOfferedError) return { kind: 'not_offered', variant, offered: error.offered };
    if (error instanceof PackTooLargeError) return { kind: 'too_large', variant, offered: [] };
    logger.error(`[Modpack] Could not build the ${variant} .mrpack:`, error);
    return { kind: 'unavailable', variant, offered: [] };
  }
};

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('modpack')
    .setDescription('Muestra dónde conseguir el modpack oficial de Enriquecraft.')
    .addStringOption(option =>
      option
        .setName('variante')
        .setDescription('Lite, Standard o Deluxe; sin ella, Standard.')
        .setRequired(false)
        .addChoices(...VARIANTS.map(variant => ({ name: `${VARIANT_LOOK[variant].emoji} ${VARIANT_LOOK[variant].label}`, value: variant }))),
    ),
  meta: {
    category: CATEGORIES.minecraft,
    description:
      'Indica que el modpack oficial está en Panita Client y adjunta el .mrpack de la última versión para otros launchers, en la variante que elijas '
      + '(`lite`, `standard` o `deluxe`; sin ella, `standard`). Un menú en la respuesta deja a cualquiera pedir otra variante en privado.',
    aliases: ['mods', 'mrpack'],
  },
  async run(ctx) {
    const chosen = ctx.options.getString('variante');
    const variant = isVariant(chosen) ? chosen : DEFAULT_VARIANT;
    // Building a new version downloads its files, longer than a slash command can wait
    await ctx.defer();
    await ctx.reply(modpackView(await packOutcome(next => modpack.latest(next), variant, ctx.guild.premiumTier, console)));
  },
  components: {
    variant: select({
      async run(interaction) {
        const picked = interaction.values[0];
        const variant = isVariant(picked) ? picked : DEFAULT_VARIANT;
        // Private, so the public answer stays as it was and each player gets the variant they picked
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const boostTier = interaction.guild?.premiumTier ?? 0;
        await interaction.editReply(modpackView(await packOutcome(next => modpack.latest(next), variant, boostTier, console)));
      },
    }),
  },
});
