require('dotenv').config();
const { Client, GatewayIntentBits, Events, ButtonBuilder, ButtonStyle, ActionRowBuilder, EmbedBuilder } = require('discord.js');
const Database = require('better-sqlite3');
const db = new Database('./data.db');

// Init DB
db.exec(`
  CREATE TABLE IF NOT EXISTS trials (
    discord_id TEXT PRIMARY KEY,
    server_id TEXT,
    claimed_at INTEGER,
    expires_at INTEGER,
    active INTEGER DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS members (
    discord_id TEXT PRIMARY KEY,
    joined_at INTEGER,
    role TEXT DEFAULT 'member'
  );
`);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ]
});

const GUILD_ID        = process.env.GUILD_ID;
const BOT_TOKEN       = process.env.BOT_TOKEN;
const IRLHOST_API_KEY = process.env.IRLHOST_API_KEY;
const IRLHOST_API     = 'https://api.irlhost.gg';

// Role IDs
const ROLES = {
  member:     process.env.ROLE_MEMBER,
  subscriber: process.env.ROLE_SUBSCRIBER,
  trial:      process.env.ROLE_TRIAL,
  affiliate:  process.env.ROLE_AFFILIATE,
  moderator:  process.env.ROLE_MODERATOR,
};

// Max concurrent trials
const MAX_CONCURRENT_TRIALS = 10;
const TRIAL_DURATION_MS     = 60 * 60 * 1000; // 1 hour
const MIN_ACCOUNT_AGE_DAYS  = 7;

// ─── Member join ─────────────────────────────────────────────────────────────
client.on(Events.GuildMemberAdd, async member => {
  if (member.guild.id !== GUILD_ID) return;

  // Save to DB
  db.prepare('INSERT OR IGNORE INTO members (discord_id, joined_at) VALUES (?, ?)').run(
    member.id, Date.now()
  );

  // Auto-assign Member role
  if (ROLES.member) {
    await member.roles.add(ROLES.member).catch(() => {});
  }

  // Send welcome DM
  const accountAgeDays = (Date.now() - member.user.createdTimestamp) / (1000 * 60 * 60 * 24);
  const canClaim = accountAgeDays >= MIN_ACCOUNT_AGE_DAYS;

  const embed = new EmbedBuilder()
    .setColor(0x00ff88)
    .setTitle('Welcome to IRLHost.gg 🎥')
    .setDescription([
      'The cloud SRT relay built for IRL streamers.',
      '',
      '**Plans from €12/month + VAT — no hardware required.**',
      '',
      canClaim
        ? '👇 **Claim your free 1-hour trial server below — no signup needed.**'
        : `⏳ Your Discord account needs to be at least **${MIN_ACCOUNT_AGE_DAYS} days old** to claim a free trial.\nSign up at **https://irlhost.gg** to get started.`,
    ].join('\n'))
    .addFields(
      { name: '📖 Setup guides', value: 'https://irlhost.gg/blog', inline: true },
      { name: '🌐 Dashboard', value: 'https://irlhost.gg/dashboard', inline: true },
    )
    .setFooter({ text: 'IRLHost.gg — Built for IRL creators' });

  const row = canClaim ? new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('claim_trial')
      .setLabel('🎁 Claim Free 1-Hour Trial')
      .setStyle(ButtonStyle.Success)
  ) : null;

  try {
    await member.send({ embeds: [embed], components: row ? [row] : [] });
  } catch {
    // DMs disabled — silently ignore
  }
});

// ─── Button interactions ──────────────────────────────────────────────────────
client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isButton()) return;

  if (interaction.customId === 'claim_trial') {
    await interaction.deferReply({ ephemeral: true });

    const userId     = interaction.user.id;
    const accountAge = (Date.now() - interaction.user.createdTimestamp) / (1000 * 60 * 60 * 24);

    // Account age check
    if (accountAge < MIN_ACCOUNT_AGE_DAYS) {
      return interaction.editReply({ content: `❌ Your Discord account must be at least **${MIN_ACCOUNT_AGE_DAYS} days old** to claim a trial.` });
    }

    // Already claimed?
    const existing = db.prepare('SELECT * FROM trials WHERE discord_id = ?').get(userId);
    if (existing) {
      if (existing.active && existing.expires_at > Date.now()) {
        const remaining = Math.ceil((existing.expires_at - Date.now()) / 60000);
        return interaction.editReply({ content: `⏳ You already have an active trial server! It expires in **${remaining} minutes**.` });
      } else {
        return interaction.editReply({ content: `ℹ️ You've already used your free trial.\nSign up at **https://irlhost.gg** to keep streaming — plans from **€12/month**.` });
      }
    }

    // Concurrent cap
    const activeCt = db.prepare('SELECT COUNT(*) as n FROM trials WHERE active = 1 AND expires_at > ?').get(Date.now()).n;
    if (activeCt >= MAX_CONCURRENT_TRIALS) {
      return interaction.editReply({ content: `⚠️ All trial slots are currently in use. Try again in a bit, or sign up at **https://irlhost.gg**.` });
    }

    // Create server via IRLHost API
    let server;
    try {
      const res = await fetch(`${IRLHOST_API}/api/bot/servers`, {
        method: 'POST',
        headers: {
          'Authorization': `Bot ${IRLHOST_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ userId, plan: 'trial', duration: 60 })
      });
      server = await res.json();
      if (!server || !server.id) throw new Error('No server returned');
    } catch (err) {
      console.error('Trial create failed:', err);
      return interaction.editReply({ content: `❌ Something went wrong creating your trial. Please try again or contact support@irlhost.gg.` });
    }

    const expiresAt = Date.now() + TRIAL_DURATION_MS;

    db.prepare('INSERT INTO trials (discord_id, server_id, claimed_at, expires_at, active) VALUES (?, ?, ?, ?, 1)')
      .run(userId, server.id, Date.now(), expiresAt);

    // Assign Trial role
    try {
      const guild  = await client.guilds.fetch(GUILD_ID);
      const member = await guild.members.fetch(userId);
      if (ROLES.trial) await member.roles.add(ROLES.trial);
    } catch {}

    // DM credentials
    const credEmbed = new EmbedBuilder()
      .setColor(0x00ff88)
      .setTitle('🎁 Your Free Trial Server is Ready!')
      .setDescription('You have **1 hour** to test IRLHost. Point your encoder at the details below.')
      .addFields(
        { name: 'Server address', value: `\`${server.host || server.ip}\``, inline: false },
        { name: 'Port', value: `\`${server.port || 5000}\``, inline: true },
        { name: 'Stream key', value: `\`${server.streamKey}\``, inline: true },
      )
      .addFields({ name: '📖 Setup guide', value: 'https://irlhost.gg/blog/how-to-start-irl-streaming-twitch-2026' })
      .setFooter({ text: `Trial expires at ${new Date(expiresAt).toUTCString()}` });

    try {
      await interaction.user.send({ embeds: [credEmbed] });
    } catch {}

    await interaction.editReply({ content: `✅ **Trial server created!** Check your DMs for the connection details. You have 1 hour — enjoy! 🎥` });

    // Schedule expiry
    setTimeout(() => expireTrial(userId, server.id), TRIAL_DURATION_MS);

    // 5-min warning
    setTimeout(async () => {
      try {
        const user = await client.users.fetch(userId);
        await user.send(`⏰ **5 minutes left on your IRLHost trial!** Sign up at https://irlhost.gg to keep streaming — plans from **€12/month + VAT**.`);
      } catch {}
    }, TRIAL_DURATION_MS - 5 * 60 * 1000);
  }
});

// ─── Expire trial ─────────────────────────────────────────────────────────────
async function expireTrial(userId, serverId) {
  try {
    await fetch(`${IRLHOST_API}/api/bot/servers/${serverId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bot ${IRLHOST_API_KEY}` }
    });
  } catch (err) {
    console.error('Trial delete failed:', err);
  }

  db.prepare('UPDATE trials SET active = 0 WHERE discord_id = ?').run(userId);

  // Remove Trial role
  try {
    const guild  = await client.guilds.fetch(GUILD_ID);
    const member = await guild.members.fetch(userId);
    if (ROLES.trial) await member.roles.remove(ROLES.trial);
  } catch {}

  // Expiry DM
  try {
    const user = await client.users.fetch(userId);
    await user.send(`🔴 **Your IRLHost trial has ended.**\nSign up at https://irlhost.gg — plans from **€12/month + VAT**. No hardware required.`);
  } catch {}
}

// ─── On ready ────────────────────────────────────────────────────────────────
client.once(Events.ClientReady, () => {
  console.log(`✅ IRLHost bot ready as ${client.user.tag}`);

  // Resume active trials on restart
  const active = db.prepare('SELECT * FROM trials WHERE active = 1 AND expires_at > ?').all(Date.now());
  for (const trial of active) {
    const remaining = trial.expires_at - Date.now();
    setTimeout(() => expireTrial(trial.discord_id, trial.server_id), remaining);
    if (remaining > 5 * 60 * 1000) {
      setTimeout(async () => {
        try {
          const user = await client.users.fetch(trial.discord_id);
          await user.send(`⏰ **5 minutes left on your IRLHost trial!** Sign up at https://irlhost.gg to keep streaming.`);
        } catch {}
      }, remaining - 5 * 60 * 1000);
    }
  }
  console.log(`Resumed ${active.length} active trial(s)`);
});

client.login(BOT_TOKEN);
