import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';

const { REVIEW_CHANNEL_ID, CITIZEN_ROLE_ID, STAFF_ROLE_ID } = process.env;

export const setupApplyCommand = new SlashCommandBuilder()
  .setName('setup-apply')
  .setDescription('Posts the Citizenship Application button in this channel')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function handleCitizenship(interaction) {
  try {
    // 1. Slash Command: /setup-apply
    if (interaction.isChatInputCommand() && interaction.commandName === 'setup-apply') {
      const panelEmbed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setTitle('Citizenship Application')
        .setDescription(
          'Click the button below to fill out your whitelist/citizenship form.\n\n' +
            '**Required Details:**\n' +
            '• Discord Name\n' +
            '• In-Game Name\n' +
            '• Steam Profile Link'
        );

      const applyButton = new ButtonBuilder()
        .setCustomId('open_citizen_modal')
        .setLabel('Apply for Citizenship')
        .setStyle(ButtonStyle.Primary);

      const row = new ActionRowBuilder().addComponents(applyButton);

      await interaction.channel.send({
        embeds: [panelEmbed],
        components: [row],
      });

      await interaction.reply({
        content: 'Application panel posted!',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    // 2. Open the Application Modal Form (3 fields)
    if (interaction.isButton() && interaction.customId === 'open_citizen_modal') {
      const modal = new ModalBuilder()
        .setCustomId('citizen_application_modal')
        .setTitle('Citizenship Application');

      const discordNameInput = new TextInputBuilder()
        .setCustomId('discord_name')
        .setLabel('Name (Discord)')
        .setPlaceholder('e.g., koko#0001 or @koko')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const inGameNameInput = new TextInputBuilder()
        .setCustomId('ingame_name')
        .setLabel('Name (In-Game)')
        .setPlaceholder('e.g., Juan Dela Cruz')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const steamLinkInput = new TextInputBuilder()
        .setCustomId('steam_link')
        .setLabel('Steam Profile Link')
        .setPlaceholder('https://steamcommunity.com/id/yourprofile')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      modal.addComponents(
        new ActionRowBuilder().addComponents(discordNameInput),
        new ActionRowBuilder().addComponents(inGameNameInput),
        new ActionRowBuilder().addComponents(steamLinkInput)
      );

      await interaction.showModal(modal);
      return true;
    }

    // 3. Handle Form Submission -> Send to Review Channel with Vouch, Approve, Deny
    if (interaction.isModalSubmit() && interaction.customId === 'citizen_application_modal') {
      const discordName = interaction.fields.getTextInputValue('discord_name');
      const inGameName = interaction.fields.getTextInputValue('ingame_name');
      const steamLink = interaction.fields.getTextInputValue('steam_link');

      const reviewChannel = await interaction.guild.channels.fetch(REVIEW_CHANNEL_ID);
      if (!reviewChannel || !reviewChannel.isTextBased()) {
        await interaction.reply({
          content: 'Review channel is not configured properly. Please contact an admin.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      const appEmbed = new EmbedBuilder()
        .setColor(0xfee75c)
        .setTitle('New Citizenship Application')
        .setThumbnail(interaction.user.displayAvatarURL())
        .addFields(
          { name: 'Applicant Account', value: `${interaction.user} (\`${interaction.user.id}\`)`, inline: false },
          { name: 'Name (Discord)', value: discordName, inline: true },
          { name: 'Name (In-Game)', value: inGameName, inline: true },
          { name: 'Steam Profile Link', value: steamLink, inline: false },
          { name: 'Vouched By (0)', value: 'None yet', inline: false }
        )
        .setFooter({ text: 'Status: Pending Review' })
        .setTimestamp();

      const actionButtons = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`vouch_app_${interaction.user.id}`)
          .setLabel('Vouch')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`approve_app_${interaction.user.id}`)
          .setLabel('Approve')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`deny_app_${interaction.user.id}`)
          .setLabel('Deny')
          .setStyle(ButtonStyle.Danger)
      );

      await reviewChannel.send({
        embeds: [appEmbed],
        components: [actionButtons],
      });

      await interaction.reply({
        content: 'Your application has been submitted! Please wait for citizens to vouch and staff to review it.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    // 4. Handle Citizen Vouch Button
    if (interaction.isButton() && interaction.customId.startsWith('vouch_app_')) {
      const applicantId = interaction.customId.replace('vouch_app_', '');

      if (interaction.user.id === applicantId) {
        await interaction.reply({
          content: 'You cannot vouch for your own application.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      const isCitizen = CITIZEN_ROLE_ID && interaction.member.roles.cache.has(CITIZEN_ROLE_ID);
      if (!isCitizen) {
        await interaction.reply({
          content: 'Only members with the **Citizen** role can vouch for applications.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      const originalEmbed = EmbedBuilder.from(interaction.message.embeds[0]);
      const fields = [...(originalEmbed.data.fields || [])];
      const vouchFieldIndex = fields.findIndex((f) => f.name.startsWith('Vouched By'));

      const currentValue = vouchFieldIndex !== -1 ? fields[vouchFieldIndex].value : 'None yet';
      const existingVouches =
        currentValue === 'None yet' ? [] : currentValue.split(', ').filter(Boolean);

      const userMention = `<@${interaction.user.id}>`;
      if (existingVouches.includes(userMention)) {
        await interaction.reply({
          content: 'You have already vouched for this application.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      existingVouches.push(userMention);

      const updatedField = {
        name: `Vouched By (${existingVouches.length})`,
        value: existingVouches.join(', '),
        inline: false,
      };

      if (vouchFieldIndex !== -1) {
        fields[vouchFieldIndex] = updatedField;
      } else {
        fields.push(updatedField);
      }

      originalEmbed.setFields(fields);

      await interaction.update({
        embeds: [originalEmbed],
      });
      return true;
    }

    // 5. Handle Approve / Deny Buttons (Staff / Admin Only)
    if (
      interaction.isButton() &&
      (interaction.customId.startsWith('approve_app_') ||
        interaction.customId.startsWith('deny_app_'))
    ) {
      const hasStaffRole = STAFF_ROLE_ID && interaction.member.roles.cache.has(STAFF_ROLE_ID);
      const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasStaffRole && !isAdmin) {
        await interaction.reply({
          content: 'You do not have permission to approve or deny applications.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      const isApprove = interaction.customId.startsWith('approve_app_');
      const applicantId = interaction.customId.replace(isApprove ? 'approve_app_' : 'deny_app_', '');

      const originalEmbed = EmbedBuilder.from(interaction.message.embeds[0]);

      if (isApprove) {
        const targetMember = await interaction.guild.members.fetch(applicantId).catch(() => null);

        if (!targetMember) {
          await interaction.reply({
            content: 'Could not find that user in the server anymore.',
            flags: MessageFlags.Ephemeral,
          });
          return true;
        }

        await targetMember.roles.add(CITIZEN_ROLE_ID);

        originalEmbed
          .setColor(0x57f287)
          .setFooter({ text: `Approved by ${interaction.user.tag}` })
          .setTimestamp();

        await interaction.update({
          embeds: [originalEmbed],
          components: [],
        });

        await targetMember
          .send(`Your citizenship application in **${interaction.guild.name}** has been **approved**! You now have the Citizen role.`)
          .catch(() => null);
      } else {
        originalEmbed
          .setColor(0xed4245)
          .setFooter({ text: `Denied by ${interaction.user.tag}` })
          .setTimestamp();

        await interaction.update({
          embeds: [originalEmbed],
          components: [],
        });

        const targetMember = await interaction.guild.members.fetch(applicantId).catch(() => null);
        if (targetMember) {
          await targetMember
            .send(`Your citizenship application in **${interaction.guild.name}** was **denied**. Please reach out to staff if you have questions.`)
            .catch(() => null);
        }
      }
      return true;
    }

    return false;
  } catch (error) {
    console.error('Interaction error:', error);
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: 'Something went wrong while processing that action. Check the terminal logs.',
        flags: MessageFlags.Ephemeral,
      }).catch(() => null);
    }
    return true;
  }
}
