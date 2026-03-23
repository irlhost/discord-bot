# IRLHost Discord Bot

Handles member onboarding, free trial provisioning, and role management for the IRLHost Discord server.

## Features
- Auto-assigns `Member` role on join
- Welcome DM with "Claim Free Trial" button
- Creates a 1-hour trial SRT server via IRLHost API
- 7-day account age requirement (anti-abuse)
- Max 10 concurrent trials
- 5-minute expiry warning
- Auto-deletes server + removes Trial role on expiry
- Resumes active trials on restart

## Setup

```bash
npm install
cp .env.example .env
# Fill in .env values
npm start
```

## Deploy (Raspberry Pi / Sliplane)

```bash
npm install --production
node bot.js
# Or with PM2:
pm2 start bot.js --name irlhost-discord-bot
```

## Env vars

| Variable | Description |
|---|---|
| `BOT_TOKEN` | Discord bot token |
| `GUILD_ID` | IRLHost Discord server ID |
| `IRLHOST_API_KEY` | IRLHost bot API key |
| `ROLE_*` | Role IDs (copy from Discord) |

## Notes
- `ROLE_MEMBER` — create a basic "Member" role and add its ID
- Trial data stored in `data.db` (SQLite, created automatically)
