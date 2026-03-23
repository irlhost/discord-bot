# AGENTS.md — IRLHost Discord Bot

## ⚠️ Security — Read Before Working

This repo is **public on GitHub**. Never commit real credentials.

- All secrets go in `.env` (gitignored)
- `.env.example` contains only placeholder values — keep it that way
- Never hardcode tokens, API keys, or passwords in bot.js or any other file
- If you accidentally commit a real token: rotate it immediately

## Credentials (local only, never commit)

- `BOT_TOKEN` — Discord bot token (get from Discord Developer Portal)
- `IRLHOST_API_KEY` — IRLHost Bot API key (see TOOLS.md in main workspace)
- `GUILD_ID` — IRLHost Discord server ID

## What This Bot Does

- Assigns roles based on IRLHost subscription status (member, subscriber, trial, affiliate)
- Exposes stream server info to Discord members via slash commands
- Talks to the IRLHost API using `Authorization: Bot <key>` header

## Development

- `node bot.js` to run locally
- Copy `.env.example` to `.env` and fill in real values
- Deploy: see deployment notes in main workspace
