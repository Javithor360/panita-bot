import {
  ChannelType,
  MessageFlags,
  MessageType,
  OverwriteType,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
  type TextChannel,
} from 'discord.js';
import * as discordTranscripts from 'discord-html-transcripts';
import { COLORS } from '../../config/constants';
import { button, modal, select, type ComponentHandler } from '../../core/command';
import { UserError } from '../../core/errors';
import { ApiError } from '../../lib/api';
import {
  createPanel,
  createTicket,
  findOpenTicketByCreator,
  findTicketByChannel,
  getPanel,
  nextTicketNumber,
  PanelExistsError,
  PANEL_ID_PATTERN,
  setTicketStatus,
  TICKET_STATUS,
} from '../../services/tickets';
import { createTicketFlow } from './create';
import { ticketOfInteraction } from './context';
import {
  buildCloseConfirm,
  buildClosedControls,
  buildWelcomeMessage,
  statusEmbed,
} from './embeds';
import { sendPanel } from './panel';
import { buildTicketOverwrites, canManageTicket, TICKET_MEMBER_OVERWRITE } from './permissions';
import { fail, ok, whoOf } from '../../lib/voice';

const CHANNEL_DELETE_DELAY_MS = 3000;
const PIN_NOTICE_CLEANUP_DELAY_MS = 1000;

const cachedGuildOf = <T extends ButtonInteraction | StringSelectMenuInteraction>(interaction: T) => {
  if (!interaction.inCachedGuild()) throw new UserError('Esta acción solo funciona dentro del servidor.');
  return interaction;
};

const ticketChannelOf = (interaction: ButtonInteraction) => {
  const channel = interaction.channel;
  if (channel?.type !== ChannelType.GuildText) throw new UserError('Esta acción solo funciona en un canal de ticket.');
  return channel;
};

/** Pinning posts a "X pinned a message" notice; remove it to keep the ticket clean. */
const removePinNotice = (channel: TextChannel) =>
  setTimeout(async () => {
    const recent = await channel.messages.fetch({ limit: 5 }).catch(() => null);
    const notice = recent?.find(m => m.type === MessageType.ChannelPinnedMessage);
    await notice?.delete().catch(() => {});
  }, PIN_NOTICE_CLEANUP_DELAY_MS);

const NOT_ALLOWED_CLOSE = 'Solo el creador del ticket o un staff puede cerrarlo.';
const NOT_ALLOWED_STAFF = 'Solo el equipo de soporte puede usar estos controles.';

/** Guard: the ticket's creator or its panel staff. */
const creatorOrStaff = async (interaction: ButtonInteraction) => {
  if (!interaction.inCachedGuild()) return fail(whoOf(interaction), NOT_ALLOWED_CLOSE);
  const ticket = await ticketOfInteraction(interaction);
  if (!ticket) return null; // the handler reports the invalid ticket
  const allowed = interaction.user.id === ticket.creator_id || canManageTicket(interaction.member, ticket.panel);
  return allowed ? null : fail(whoOf(interaction), NOT_ALLOWED_CLOSE);
};

/** Guard: panel staff or administrators only (closed-ticket controls). */
const staffOnly = async (interaction: ButtonInteraction) => {
  if (!interaction.inCachedGuild()) return fail(whoOf(interaction), NOT_ALLOWED_STAFF);
  const ticket = await ticketOfInteraction(interaction);
  if (!ticket) return null;
  return canManageTicket(interaction.member, ticket.panel) ? null : fail(whoOf(interaction), NOT_ALLOWED_STAFF);
};

/** Creates the ticket and reports the outcome by editing the reply of an already acknowledged interaction. */
const openTicket = async (interaction: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>, panelId: string) => {
  try {
    const result = await createTicketFlow(
      { panelId, guildId: interaction.guildId, creatorId: interaction.user.id },
      {
        findOpenTicketByCreator,
        getPanel,
        nextTicketNumber,
        createTicket,
        findTicketByChannel,
        deleteChannel: channelId => interaction.guild.channels.delete(channelId),
        createChannel: panel => {
          const number = panel.ticket_counter.toString().padStart(4, '0');
          return interaction.guild.channels.create({
            name: panel.show_panel_id_in_name ? `ticket-${panel.id}-${number}` : `ticket-${number}`,
            type: ChannelType.GuildText,
            parent: panel.category_id ?? undefined,
            permissionOverwrites: buildTicketOverwrites({
              guildId: interaction.guildId,
              creatorId: interaction.user.id,
              botId: interaction.client.user.id,
              staffRoleId: panel.staff_role_id,
            }),
          });
        },
      },
    );

    if (result.status === 'panel_not_found') return interaction.editReply(fail(whoOf(interaction), 'No se encontró el panel de tickets.'));
    if (result.status === 'already_open') {
      const where = result.channelId ? `, como <#${result.channelId}>` : '';
      return interaction.editReply(`Ya alcanzaste el máximo de tickets abiertos, para abrir uno nuevo primero debes cerrar alguno${where}.`);
    }

    const channel = interaction.guild.channels.cache.get(result.channelId);
    if (channel?.type === ChannelType.GuildText) {
      const welcome = await channel.send(buildWelcomeMessage(interaction.user.id, result.panel.staff_role_id));
      await welcome.pin();
      removePinNotice(channel);
    }

    await interaction.editReply(ok(whoOf(interaction), `Tu ticket ha sido creado: <#${result.channelId}>`));
  } catch (error) {
    console.error('[Tickets] Failed to create ticket channel:', error);
    await interaction.editReply(
      error instanceof ApiError && error.transient ? fail(whoOf(interaction), 'el servicio no está disponible en este momento, inténtalo de nuevo en unos segundos.') : fail(whoOf(interaction), 'hubo un error al crear tu canal de ticket.'),
    );
  }
};

const createTicketChannel = button({
  async run(rawInteraction, [panelId]) {
    const interaction = cachedGuildOf(rawInteraction);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await openTicket(interaction, panelId);
  },
});

/** The panel menu of `ticket open`; removing it first stops a second choice while the ticket is created. */
const pickPanel = select({
  async run(rawInteraction) {
    const interaction = cachedGuildOf(rawInteraction);
    await interaction.update({ content: 'Creando tu ticket...', components: [] });
    await openTicket(interaction, interaction.values[0]);
  },
});

const closePrompt = button({
  guard: creatorOrStaff,
  async run(interaction) {
    const ticket = await ticketOfInteraction(interaction);
    if (!ticket || ticket.status === TICKET_STATUS.closed) {
      return interaction.reply({ content: fail(whoOf(interaction), 'este ticket ya está cerrado o es inválido.'), flags: MessageFlags.Ephemeral });
    }
    await interaction.reply(buildCloseConfirm(interaction.user.id));
  },
});

const closeConfirm = button({
  guard: creatorOrStaff,
  async run(interaction) {
    await interaction.deferUpdate();
    const ticket = await ticketOfInteraction(interaction);
    if (!ticket) return;

    await setTicketStatus(ticket.id, TICKET_STATUS.closed);

    const channel = ticketChannelOf(interaction);
    // Not awaited: channel renames are heavily rate limited by Discord
    channel.setName(channel.name.replace(/^ticket-/, 'closed-')).catch(console.error);

    // Remove the creator and any user added with /add (member overwrites), except the bot
    for (const [id, overwrite] of channel.permissionOverwrites.cache) {
      if (overwrite.type === OverwriteType.Member && id !== interaction.client.user.id) {
        channel.permissionOverwrites.delete(id).catch(() => {});
      }
    }

    await interaction.message.delete().catch(() => {});
    await channel.send({ embeds: [statusEmbed(`Ticket cerrado por <@${interaction.user.id}>`, COLORS.warning)] });
    await channel.send(buildClosedControls());
  },
});

const closeCancel = button({
  guard: creatorOrStaff,
  async run(interaction) {
    await interaction.deferUpdate();
    await interaction.message.delete().catch(() => {});
  },
});

const reopen = button({
  guard: staffOnly,
  async run(interaction) {
    await interaction.deferUpdate();
    const ticket = await ticketOfInteraction(interaction);
    if (!ticket) return;

    await setTicketStatus(ticket.id, TICKET_STATUS.open);

    const channel = ticketChannelOf(interaction);
    channel.setName(channel.name.replace(/^closed-/, 'ticket-')).catch(console.error);
    await channel.permissionOverwrites.edit(ticket.creator_id, TICKET_MEMBER_OVERWRITE).catch(console.error);

    await interaction.message.delete().catch(() => {});
    await channel.send({ embeds: [statusEmbed(`Ticket reabierto por <@${interaction.user.id}>`, COLORS.success)] });
  },
});

const deleteChannel = button({
  guard: staffOnly,
  async run(interaction) {
    const channel = ticketChannelOf(interaction);
    await interaction.reply('Eliminando canal en unos segundos...');
    setTimeout(() => channel.delete().catch(() => {}), CHANNEL_DELETE_DELAY_MS);
  },
});

const transcript = button({
  guard: staffOnly,
  async run(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = ticketChannelOf(interaction);

    try {
      const attachment = await discordTranscripts.createTranscript(channel, {
        limit: -1,
        returnType: discordTranscripts.ExportReturnType.Attachment,
        filename: `${channel.name}-transcripcion.html`,
        saveImages: true,
        poweredBy: false,
      });
      await interaction.editReply({ content: 'Aquí tienes la transcripción del ticket:', files: [attachment] });
    } catch (error) {
      console.error('[Tickets] Error generating transcript:', error);
      await interaction.editReply(fail(whoOf(interaction), 'Hubo un error al generar la transcripción.'));
    }
  },
});

const panelModal = modal({
  async run(interaction, [targetChannelId]) {
    await interaction.deferReply();
    if (!interaction.inCachedGuild()) return interaction.editReply(fail(whoOf(interaction), 'No se puede crear el panel fuera del servidor.'));

    const id = interaction.fields.getTextInputValue('indole').trim().toLowerCase();
    const title = interaction.fields.getTextInputValue('title');
    const description = interaction.fields.getTextInputValue('description') || 'Para crear un ticket, pulsa el botón de abajo.';

    if (!PANEL_ID_PATTERN.test(id)) {
      return interaction.editReply(fail(whoOf(interaction), 'El identificador solo puede contener letras minúsculas, números, `-` y `_` (máx. 32 caracteres).'));
    }
    if (await getPanel(id)) {
      return interaction.editReply(fail(whoOf(interaction), `Ya existe un panel con la índole/ID **${id}**. Por favor elige otro o elimínalo primero.`));
    }

    const channel = interaction.guild.channels.cache.get(targetChannelId) ?? interaction.channel;
    if (!channel?.isTextBased()) return interaction.editReply(fail(whoOf(interaction), 'No se puede crear el panel en ese canal.'));

    const message = await sendPanel(channel, { id, title, description });
    try {
      await createPanel({ id, guildId: interaction.guildId, channelId: channel.id, messageId: message.id, title, description });
    } catch (error) {
      await message.delete().catch(() => {});
      // Someone created the same id between the check above and now
      if (error instanceof PanelExistsError) {
        return interaction.editReply(fail(whoOf(interaction), `Ya existe un panel con la índole/ID **${id}**. Por favor elige otro o elimínalo primero.`));
      }
      throw error;
    }

    await interaction.editReply(ok(whoOf(interaction), `Panel creado con éxito! ID del panel: \`${id}\``));
  },
});

export const ticketComponents: Record<string, ComponentHandler> = {
  create: createTicketChannel,
  pick: pickPanel,
  closePrompt,
  closeConfirm,
  closeCancel,
  reopen,
  delete: deleteChannel,
  transcript,
  panelModal,
};

/** Custom IDs used before the `ticket:<action>` scheme; ticket panels and controls posted long ago still use them. */
const LEGACY_ACTIONS: Record<string, string> = {
  btn_ticket_close_prompt: 'closePrompt',
  btn_ticket_close_confirm: 'closeConfirm',
  btn_ticket_close_cancel: 'closeCancel',
  btn_ticket_transcript: 'transcript',
  btn_ticket_reopen: 'reopen',
  btn_ticket_delete: 'delete',
};

export const legacyTicketCustomId = (customId: string) => {
  const create = customId.match(/^btn_ticket_create_(.+)$/);
  if (create) return { action: 'create', args: [create[1]] };
  const action = LEGACY_ACTIONS[customId];
  return action ? { action, args: [] } : null;
};
