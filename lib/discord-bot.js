'use strict';
// Interactive Discord panel. Buttons + a file-upload modal let the crew flip the
// join note, upload a new script, and refresh the live status from Discord.
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  LabelBuilder,
  FileUploadBuilder,
  AttachmentBuilder,
} = require('discord.js');
const config = require('./config');
const activity = require('./activity');

let client = null;
let loginPromise = null;
let cachedChannel = null;

function token() {
  return process.env.DISCORD_BOT_TOKEN || config.get().botToken || '';
}

function isActive() {
  return !!client && client.isReady();
}

function baseUrl() {
  return String(config.get().adminBaseUrl || 'https://rojotoolss.lol').replace(/\/+$/, '');
}

function previewOf(note) {
  let s = String(note || '').replace(/```/g, 'ˋˋˋ');
  if (s.length > 700) s = s.slice(0, 700) + '\n…';
  if (!s.trim()) s = '(empty note)';
  return '```' + (/^\s*js:/.test(s) ? 'js' : '') + '\n' + s.replace(/^\s*js:/, '') + '\n```';
}

function panelMessage() {
  const s = config.get();
  const on = !!s.joinNoteEnabled;
  const meta = config.noteMeta(s.joinNoteOn);
  const updated = s.updatedAt ? `<t:${Math.floor(s.updatedAt / 1000)}:R>` : 'never';
  const embed = new EmbedBuilder()
    .setTitle('🎛️ Join Note Control')
    .setColor(on ? 0x3fb950 : 0xf85149)
    .setDescription('Control what every RoWorkspace client runs when a board opens.')
    .addFields(
      { name: 'Status', value: on ? '🟢 **ON**' : '🔴 **OFF**', inline: true },
      { name: 'ON note', value: `${meta.kind} • ${meta.length.toLocaleString('en-US')} chars`, inline: true },
      { name: 'Rotate', value: s.joinNoteRotate ? 'Every fetch' : 'Off', inline: true },
      { name: 'Served now', value: config.joinNoteLabel().slice(0, 1024), inline: false },
      { name: 'Updated', value: updated, inline: true },
      { name: 'Preview', value: previewOf(s.joinNoteOn), inline: false },
    )
    .setFooter({ text: 'rojotoolss.lol/admin123 • live bot panel' })
    .setTimestamp();

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('joinnote:on').setLabel('Turn ON').setStyle(ButtonStyle.Success).setDisabled(on),
    new ButtonBuilder().setCustomId('joinnote:off').setLabel('Turn OFF').setStyle(ButtonStyle.Danger).setDisabled(!on),
    new ButtonBuilder().setCustomId('joinnote:refresh').setLabel('Refresh').setStyle(ButtonStyle.Secondary),
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('joinnote:upload').setLabel('Upload note').setStyle(ButtonStyle.Primary).setEmoji('📤'),
    new ButtonBuilder().setCustomId('joinnote:show').setLabel('Show current').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('joinnote:reset').setLabel('Reset default').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setLabel('Web panel').setStyle(ButtonStyle.Link).setURL(baseUrl() + '/admin123'),
  );
  return { embeds: [embed], components: [row1, row2] };
}

async function channelFromWebhook() {
  const raw = String(config.get().panelWebhook || '').trim();
  const m = /webhooks\/(\d+)\/([^/?#]+)/.exec(raw);
  if (!m) return '';
  try {
    const r = await fetch(`https://discord.com/api/v10/webhooks/${m[1]}/${m[2]}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return '';
    const j = await r.json();
    return j.channel_id || '';
  } catch {
    return '';
  }
}

async function getChannel() {
  if (cachedChannel) return cachedChannel;
  let id = process.env.PANEL_CHANNEL_ID || config.get().panelChannelId || '';
  let ch = id ? await client.channels.fetch(id).catch(() => null) : null;
  if (!ch) {
    id = await channelFromWebhook();
    if (!id) {
      console.warn('[bot] no panel channel id (set PANEL_CHANNEL_ID or keep the panel webhook configured)');
      return null;
    }
    ch = await client.channels.fetch(id).catch(() => null);
  }
  if (!ch) {
    console.warn('[bot] cannot see the panel channel. Invite the bot and give it View Channel + Send Messages.');
    return null;
  }
  if (ch.isForum && ch.isForum()) {
    try {
      const thread = await ch.threads.create({ name: 'Join Note Control', message: panelMessage() });
      config.setPanelChannelId(thread.id);
      config.setPanelMessageId(thread.id);
      cachedChannel = thread;
      console.log('[bot] created forum thread', thread.id);
      return thread;
    } catch (err) {
      console.warn('[bot] could not create the forum panel thread:', err.message);
      return null;
    }
  }
  if (!ch.isTextBased()) {
    console.warn('[bot] panel channel is not a text channel:', id, 'type', ch.type);
    return null;
  }
  cachedChannel = ch;
  return ch;
}

async function syncPanel() {
  if (!client || !client.isReady()) return false;
  const channel = await getChannel();
  if (!channel) return false;
  const payload = panelMessage();
  const id = config.get().panelMessageId;
  if (id) {
    try {
      const msg = await channel.messages.fetch(id);
      if (msg) {
        await msg.edit(payload);
        return true;
      }
    } catch {}
  }
  try {
    const msg = await channel.send(payload);
    config.setPanelMessageId(msg.id);
    return true;
  } catch (err) {
    console.error('[bot] could not post panel:', err.message);
    return false;
  }
}

function logAdmin(title) {
  activity.push({ type: 'admin', status: 'info', title, detail: 'Discord panel' });
}

async function handleButton(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[1];

  if (action === 'on' || action === 'off') {
    await interaction.deferReply({ ephemeral: true });
    config.setJoinNoteEnabled(action === 'on');
    logAdmin(`Join note turned ${action.toUpperCase()}`);
    await syncPanel();
    await interaction.editReply({ content: `Join note is now **${action.toUpperCase()}**.` });
    return;
  }

  if (action === 'refresh') {
    await interaction.deferReply({ ephemeral: true });
    await syncPanel();
    await interaction.editReply({ content: 'Panel refreshed.' });
    return;
  }

  if (action === 'show') {
    const note = config.activeJoinNote() || '(empty note)';
    const script = /^\s*js:/.test(note);
    await interaction.reply({
      content: `**Current ${config.get().joinNoteEnabled ? 'ON' : 'OFF'} note** — ${note.length.toLocaleString('en-US')} chars`,
      files: [new AttachmentBuilder(Buffer.from(note, 'utf8'), { name: script ? 'join-note.js' : 'join-note.txt' })],
      ephemeral: true,
    });
    return;
  }

  if (action === 'reset' && parts[2] === 'yes') {
    await interaction.deferUpdate();
    config.resetNotes();
    logAdmin('Join note reset to default');
    await syncPanel();
    await interaction.editReply({ content: '✅ Reset to the built-in default.', components: [] });
    return;
  }

  if (action === 'reset' && parts[2] === 'no') {
    await interaction.update({ content: 'Cancelled.', components: [] });
    return;
  }

  if (action === 'reset') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('joinnote:reset:yes').setLabel('Reset it').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('joinnote:reset:no').setLabel('Cancel').setStyle(ButtonStyle.Secondary),
    );
    await interaction.reply({
      content: 'Reset the ON note to the built-in default? This replaces the uploaded script.',
      components: [row],
      ephemeral: true,
    });
    return;
  }

  if (action === 'upload') {
    const file = new FileUploadBuilder()
      .setCustomId('note-file')
      .setMinValues(1)
      .setMaxValues(1)
      .setRequired(true);
    const label = new LabelBuilder()
      .setLabel('Join note file')
      .setDescription('Drop a .js or .txt file. A .js file is treated as a script.')
      .setFileUploadComponent(file);
    const modal = new ModalBuilder()
      .setCustomId('joinnote:upload')
      .setTitle('Upload join note')
      .addLabelComponents(label);
    await interaction.showModal(modal);
  }
}

async function handleUpload(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const files = interaction.fields.getUploadedFiles('note-file', true);
  const file = files && files.first ? files.first() : null;
  if (!file) {
    await interaction.editReply({ content: 'No file was uploaded.' });
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    await interaction.editReply({ content: 'That file is too big. Keep the join note under 2 MB.' });
    return;
  }
  let text;
  try {
    const r = await fetch(file.url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    text = await r.text();
  } catch (err) {
    await interaction.editReply({ content: 'Could not download the file: ' + err.message });
    return;
  }
  text = String(text || '').trim();
  if (!text) {
    await interaction.editReply({ content: 'That file is empty.' });
    return;
  }
  const isScript = /\.js$/i.test(file.name || '') || /^\s*js:/.test(text) || /^\s*(?:\/\/|\/\*|\(function|var\s)/.test(text);
  if (isScript && !/^\s*js:/.test(text)) text = 'js:' + text;
  config.setNotes({ joinNoteOn: text });
  activity.push({
    type: 'admin',
    status: 'success',
    title: 'Join note uploaded',
    detail: `${file.name} • ${text.length.toLocaleString('en-US')} chars`,
  });
  await syncPanel();
  await interaction.editReply({
    content: `✅ Saved **${file.name}** (${text.length.toLocaleString('en-US')} chars). The join note is **${config.get().joinNoteEnabled ? 'ON' : 'OFF'}**.`,
  });
}

async function onInteraction(interaction) {
  try {
    if (interaction.isButton() && interaction.customId.startsWith('joinnote:')) {
      await handleButton(interaction);
      return;
    }
    if (interaction.isModalSubmit() && interaction.customId === 'joinnote:upload') {
      await handleUpload(interaction);
    }
  } catch (err) {
    console.error('[bot] interaction failed:', err.message);
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: 'Something went wrong: ' + err.message });
      } else {
        await interaction.reply({ content: 'Something went wrong: ' + err.message, ephemeral: true });
      }
    } catch {}
  }
}

function start() {
  if (loginPromise) return loginPromise;
  const t = token();
  if (!t) {
    console.log('[bot] DISCORD_BOT_TOKEN not set; interactive panel is off (webhook fallback still works)');
    return null;
  }
  client = new Client({ intents: [GatewayIntentBits.Guilds] });
  client.once('clientReady', async (c) => {
    console.log(`[bot] logged in as ${c.user.tag}`);
    try { await syncPanel(); } catch (err) { console.error('[bot] panel:', err.message); }
  });
  client.on('guildCreate', async (guild) => {
    console.log(`[bot] joined guild ${guild.name}`);
    cachedChannel = null;
    try { await syncPanel(); } catch (err) { console.error('[bot] panel:', err.message); }
  });
  client.on('interactionCreate', onInteraction);
  client.on('error', (err) => console.error('[bot]', err.message));
  loginPromise = client.login(t).catch((err) => {
    console.error('[bot] login failed:', err.message);
    try { require('./discord').syncPanel(true); } catch {}
    return null;
  });
  return loginPromise;
}

module.exports = { start, syncPanel, isActive, panelMessage };
