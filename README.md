# Panita Bot

The official Discord bot of the **Panitacraft** community. It keeps Discord and [Panita Web](https://www.panitacraft.com) in sync (accounts, roles and editions), and gives members a Minecraft server toolkit, a ticket system, quick-reply tags and more.

- **One command, two styles.** Every command works as a Slash Command (`/server`) and with the classic prefix (`!server`). Prefix commands also accept aliases (`!sinfo`, `!guild`).
- **Spanish-first.** The bot talks to the community in Spanish. This document and the code are in English.

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Registering slash commands](#registering-slash-commands)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Features](#features)
  - [Commands](#commands)
  - [Ticket system](#ticket-system)
  - [Sign-in codes and sessions](#sign-in-codes-and-sessions)
  - [Quick upload to the gallery](#quick-upload-to-the-gallery)
  - [Birthday greeting](#birthday-greeting)
  - [Moderation and audit log](#moderation-and-audit-log)
  - [Info commands and the bot's voice](#info-commands-and-the-bots-voice)
  - [AI assistant (`/ask`)](#ai-assistant-ask)
  - [Minecraft bridge](#minecraft-bridge)
  - [Panita Web synchronization](#panita-web-synchronization)
  - [Reliability](#reliability)
- [Known issues and roadmap](#known-issues-and-roadmap)

---

## Requirements

- **Node.js 22** or newer.
- A **service key of the `bot` client** of the [Panita API](https://api.panitacraft.com/docs). The bot never connects to the database: every read and write goes through the API.
- A Discord application with a bot user and both **privileged gateway intents** enabled: *Server Members* and *Message Content*. The bot also uses the non-privileged *Direct Messages* intent (members confirm sign-in codes by DM), which needs no switch in the Developer Portal.

## Installation

```bash
git clone https://github.com/Javithor360/panita-bot.git
cd panita-bot
npm install
```

Next, create the `.env` file described below.

## Configuration

The bot reads its settings from a `.env` file in the project root. It validates them on startup and exits with a clear error if a required value is missing.

| Variable | Required | Purpose |
|---|:---:|---|
| `DISCORD_TOKEN` | ✅ | Bot token. |
| `PANITA_API_KEY` | ✅ | Service key of the `bot` client of the Panita API. The bot checks it on startup and exits if the API rejects it. |
| `PANITA_API_URL` | — | Base URL of the Panita API. Defaults to `https://api.panitacraft.com`; must use `https` (plain `http` only for `localhost`). |
| `STAFF_ROLE_ID` | ✅ | Staff role. Grants access to moderation and ticket commands. |
| `DEVELOPER_ID` | ✅ | Developer user ID. Grants access to developer commands. |
| `ALT_ROLE_ID` | ✅ | Role that marks secondary (alt) accounts. |
| `GUILD_ID` | Recommended | Home server. Events from other servers are ignored, and it's required for the Panita Web → Discord sync. |
| `CLIENT_ID` | — | Application ID. Resolved from the token when omitted. |
| `PORT` | — | Port of the health-check endpoint, which also takes the Minecraft bridge. Defaults to `3005`. |
| `BRIDGE_KEY` | — | Secret the Minecraft server sends to connect (at least 16 characters). Without it the Minecraft bridge is off. |
| `MC_CHANNEL_GLOBAL` | — | Discord channel joined to the server's global chat. Also where notifications go and whose topic shows the server. |
| `MC_CHANNEL_STAFF` | — | Optional channel joined to the server's staff chat. |
| `MC_JOINED_ROLE_ID` | — | Role given to a linked member when they join the Minecraft server. |
| `MC_ASSETS_DIR` | `data/minecraft-assets` | Folder with the game's fonts and latency icons, which the pictures of `/playerlist` and `/playerinfo` are drawn with. When it is empty the bot downloads them from Mojang's own servers at startup (about 10 seconds, checked against Mojang's hashes); `npm run assets:minecraft -- <client jar> <assets folder>` makes the same folder from an installed client. Mojang's files are never committed. If neither works the commands answer with text. |
| `MC_GAME_VERSION` | latest release | The game version whose fonts are downloaded, such as `1.21.5`. |
| `MC_RESOURCE_PACK_URL` | — | `https` address of the server's resource pack. The bot downloads it (renewed every few hours) to draw the custom icons of the ranks in those pictures. |
| `MODPACK_INSTANCE_ID` | Enriquecraft 6 | UUID of the instance whose latest published pack `modpack` sends as an `.mrpack`. The bot asks the API for what the pack holds (`GET /v1/bot/instances/{id}/export?variant=standard`) and builds the zip itself. |
| `MODPACK_DIR` | `data/modpack` | Where the built `.mrpack` files are kept; only the newest version of each variant stays, and a newly published one is built the next time it is asked for. |
| `MC_AVATAR_PREMIUM`, `MC_AVATAR_CRACKED`, `MC_AVATAR_SKIN` | — | Head templates for players with a Microsoft account, for those with a PIN, and for any player whose skin the server reports (SkinsRestorer's, for example; it wins over the other two), with `{uuid}`, `{name}`, `{nickname}` and, in the skin one, `{skin}`. Default to `mc-heads.net`. |
| `MC_SYNC_DRY_RUN` | — | `true` by default: the topic, nickname and role changes of the bridge are only logged. Set it to `false` to apply them. |
| `MC_SYNC_MINUTES` | 15 | Minutes between runs of the topic and nickname sync. At least 10. |
| `PASSWORD_RESET_CHANNEL_ID` | — | Public channel (`#comandos`) where a password reset goes when the member's DMs are closed and they agree to it on the website. Without it that fallback is reported as failed. |
| `GALLERY_CHANNEL_ID` | — | Gallery channel (`903017941300281344`). A trusted author's photo post there gets the bot's 👍, and the author's own 👍 offers the quick upload. Without it the quick upload is off. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | With `GALLERY_CHANNEL_ID` | The website's Cloudinary account (cloud name `panita`; the API only accepts photos from `res.cloudinary.com/panita`). The bot signs its uploads with them and never logs them. |
| `DEFAULT_ROLE_IDS` | — | Roles (comma-separated ids) that every new human member gets when they join, in one call: `707103390861099084,707103390861099087,707103390861099080`. Without it nobody is given a role. The bot needs **Manage Roles** and its own role must be above these roles. |
| `BIRTHDAY_CHANNEL_ID` | — | General channel (`707103391167545422`) where the daily birthday greeting is posted. Without it there is no greeting. |
| `BIRTHDAY_UTC_OFFSET_HOURS` | — | Offset from UTC of the day the greeting follows, from -12 to 14. Defaults to `-6` (no daylight saving). |
| `BIRTHDAY_HOUR` | — | Hour (0-23, in that offset) from which the greeting is sent. Defaults to `10`, so 16:00 UTC. |
| `MODLOG_CHANNEL_ID` | — | Staff channel where every moderation case and the audit log (deleted and edited messages, joins, leaves, kicks, bans, timeouts, voice activity, roles, server settings, emojis, stickers and sounds) are posted. Without it the commands still answer and send the DM, but nothing is logged. See [Moderation and audit log](#moderation-and-audit-log). |
| `OPENAI_API_KEY` | — | Key of the OpenAI project of the bot (give it **Write** on *Responses* and *Moderations* only). Without it `/ask` answers that it is not available. Never logged. |
| `OPENAI_MODEL` | `gpt-6-luna` | Model `/ask` uses. It must be allowed in the OpenAI project. |
| `ASK_MODERATION` | `severe` | How strict `/ask` is with what members write. `severe` refuses only the worst (OpenAI's categories `sexual/minors`, `hate/threatening` and `illicit/violent`) and answers everything else, rude messages included, under the rules of the assistant; `strict` refuses whatever OpenAI flags (rude words, jokes between friends and all); `off` never calls the moderation. |
| `ASK_REASONING_EFFORT` | `low` | How much the model thinks before it answers: `off` (nothing about reasoning is sent), `none`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max`. `gpt-6-luna` accepts `none`, `low`, `medium`, `high`, `xhigh` and `max` (checked against the API) and refuses `minimal`. More thinking gives better and more consistent answers and costs more tokens and time. A setting the model refuses is dropped (and only that one) and the bot carries on without it, saying so once in the log. |
| `ASK_OPINION_REASONING_EFFORT` | `medium` | How much the model thinks for an opinion, a rating or a roast ("del 1 al 10 qué tan chad es Ana"), which need more than a greeting does. The same values as `ASK_REASONING_EFFORT`, or `same` to use that one. |
| `ASK_MAX_OUTPUT_TOKENS`, `ASK_TIMEOUT_SECONDS` | 4000, 40 | Upper bound of an answer, hidden reasoning included, and the seconds the provider has to answer. When the thinking uses the whole bound and nothing is written, the bot asks once more with the next lower effort (down to `none`). |
| `ASK_TEMPERATURE` | — | Sampling temperature (0 to 2). `gpt-6-luna` refuses it ("Unsupported parameter: 'temperature'", checked against the API), so leave it unset there. Not sent when unset. |
| `ASK_ROUTER_MODEL`, `ASK_ROUTER_MAX_TOKENS` | the model of `OPENAI_MODEL`, 500 | Model that turns a question about players, editions, forms, photos, donors or Panita del Mes into at most 3 reads of the API, and the cap of its answer, hidden reasoning included (50 to 4000). It only runs for questions that can need data. It must be allowed in the OpenAI project. |
| `ASK_COOLDOWN_SECONDS`, `ASK_REPLY_COOLDOWN_SECONDS` | 20, 5 | Seconds a member waits between two new questions to `/ask`, and between two replies in a conversation (0 to 3600). |
| `ASK_DAILY_LIMIT`, `ASK_GLOBAL_DAILY_LIMIT` | 60, 1000 | Questions to `/ask` per member and in total per day (UTC). |
| `ASK_BLOCKED_TERMS` | — | Comma-separated words that `/ask` must never say or answer (for things that were not announced). A question containing one gets a fixed reply without calling OpenAI, and the knowledge files in `config/` are refused if they contain one. Kept here so they are not written in the repository. |

<details>
<summary>Example <code>.env</code></summary>

```env
DISCORD_TOKEN=your-bot-token
PANITA_API_KEY=pk_your-bot-service-key
STAFF_ROLE_ID=000000000000000000
DEVELOPER_ID=000000000000000000
ALT_ROLE_ID=000000000000000000
GUILD_ID=000000000000000000
```

</details>

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the bot from source and restarts it on every file change. |
| `npm run build` | Cleans `dist/` and compiles the TypeScript sources into it. |
| `npm start` | Starts the compiled bot (`dist/index.js`). |
| `npm run deploy` | Registers the slash commands **globally**. |
| `npm run deploy -- --guild` | Registers the slash commands in `GUILD_ID` only. |
| `npm run deploy:prod` | Same as `deploy`, using the compiled build. |
| `npm test` | Runs the unit tests. |
| `npm run smoke:api` | Read-only check of the Panita API from this environment (key, URL and response shapes). Run it after every deploy. |

## Registering slash commands

Register the commands again every time you add a command or change its options. Use `npm run deploy`, or run `/deploy` in Discord (developer only).

- **Global (default).** Commands are available in every server the bot is in, and Discord shows the **"Supports Commands"** badge on the bot's profile. That badge only appears for applications with global commands.
- **Guild (`--guild`, or `/deploy guild:true`).** Commands are registered in `GUILD_ID` only and update instantly. Use it while testing changes.

Each mode clears the other scope, so commands never show up twice. Commands are server-only in both modes: they don't appear in DMs, which is why the DM sign-in confirmation is a plain message (see [Sign-in codes and sessions](#sign-in-codes-and-sessions)). **Aliases are never registered as slash commands**; they only exist with the prefix.

## Deployment

The bot is hosted on **FadeHost**. A release consists of:

```bash
npm install
npm run build
npm run deploy:prod   # only when commands changed
npm start
```

`src/server.ts` exposes a small health-check endpoint (`GET /` → `Bot is alive!`) on `PORT`, handy for uptime monitors.

> [!WARNING]
> Never run two instances with the same token at the same time (for example locally and on the host). Both would answer every command.

## Project structure

```
src/
  index.ts       bootstrap: client, command registry, handlers, events, login
  config/        validated environment variables and shared constants
  core/          command framework (single definition for slash + prefix, parser, custom IDs, registry)
  handlers/      routing for interactions and prefix messages
  events/        Discord gateway events
  services/      business logic and every call to the Panita API
  lib/           shared helpers (`lib/api` is the API client)
  data/          static content (Tezzlar days, minievents, recipes, the rules and features of Enriquecraft…)
  assets/        pictures the bot attaches to its messages (`assets/enriquecraft/`)
  features/      large features split into modules (tickets, minecraft, login, passwordReset, quickUpload, birthdays, moderation, auditLog, info, lookup)
  commands/      one file per command, grouped by category
test/            unit tests
```

The full conventions (how to add a command, where each piece of logic belongs, how the prefix parser reads arguments, the Tezzlar data format) live in [`.agents/AGENTS.md`](.agents/AGENTS.md).

### Versioning

The bot follows [semantic versioning](https://semver.org) and started at **2.0.0**. The only source of truth is `version` in `package.json`; the bot reads it at startup (`src/config/version.ts`) and shows it in the startup log and in `/uptime`.

Every branch pushed to the remote bumps the version first, in its own commit (`chore: bump the version to X.Y.Z`):

| Bump | When |
|---|---|
| Patch (`x.y.Z`) | Fixes and small tweaks. |
| Minor (`x.Y.0`) | New features or a noticeable set of changes. |
| Major (`X.0.0`) | Breaking changes, such as a new Minecraft bridge protocol or an API contract change. |

---

## Features

### Commands

Syntax: `<required>`, `[optional]`, `[--flag]`. Aliases work with the prefix only. `/help` lists only the commands the member can use, and `/help <command>` shows a command's usage in both styles.

<details open>
<summary><strong>General</strong></summary>

| Command | Description | Aliases |
|---|---|---|
| `ask <prompt>` | Asks the assistant about Panitacraft, or just chats with it. Also by mentioning the bot: `@Panita Bot <prompt>`. See [AI assistant](#ai-assistant-ask). | `pregunta`, `preguntar` |
| `confirm <code>` | Confirms a sign-in on the website or the launcher with the code the app shows: 4 digits on the website, `XXXX-YYYY-ZZZZ` in the launcher. The reply is private. Slash only. | — |
| `donate [--simple]` | How to support the server through PayPal. `--simple` sends just the link. | `donar`, `donacion`, `donaciones`, `fund` |
| `invite` | Invite link to the Discord server. | `invitacion`, `invitar`, `discord` |
| `register [--with_password]` | Activates the member's account: they say whether they play with a premium Minecraft account, then give their IGN in a private form. No password is needed; `with_password` adds or changes an optional one. A member who already has an account is only asked for what is missing (the status), and one who left and came back confirms the IGN they already had. Only the member who ran it can use the buttons. Alt accounts are rejected. | `registrar`, `activar` |
| `sessions` | Lists the member's open sessions (web and launcher) and closes one or all of them. The reply is private. Slash only. | — |
| `web` | Link to Panita Web. | `pagina`, `panel` |

</details>

<details open>
<summary><strong>Utility</strong></summary>

| Command | Description | Aliases |
|---|---|---|
| `help [command]` | Lists the available commands, or details one of them. | `ayuda` |
| `ping` | Bot and gateway latency. | `latencia` |
| `uptime` | How long the bot has been online, and its version. | `tiempo`, `online` |
| `info` | About the bot: its version, statistics, what it is made with and its links, and a separate **API** field with the Panita API's status, version and latency (it shows "Sin conexión" when the API does not answer in 3 seconds). | `botinfo`, `about` |
| `server [--roles\|--emojis\|--channels\|--activity\|--community\|--stickers\|--events\|--sounds\|--boost\|--icon\|--banner]` | Information about the server. Each flag shows something else, one at a time: the roles, the emojis, the channels **you** can see, the activity (who is in voice, active threads, the newest and oldest members), the community setup (rules, vanity URL, language, 2FA, filters), the stickers, the scheduled events, the soundboard, the boosts (with the server tag, who wears it and who boosts), the icon or the banner. A menu under every view switches to another one in place (the same ones as the flags, starting at page 1); only whoever ran the command can use it. | `serverinfo`, `sinfo`, `guild` |
| `user [user] [--badges\|--cosmetics\|--permissions]` | A person's account, when they joined and their place (the footer says `Miembro #37 en entrar · 12 roles`), roles, key permissions, status, and their voice channel while they are in one. `--badges` shows their Discord badges, `--cosmetics` their avatar decoration, nameplate and server tag, `--permissions` what they can do in the current channel. Works with a mention, an ID (even of someone who left) or a name. A menu under the reply switches between the profile, badges, cosmetics and permissions of the same person, in place; only whoever ran the command can use it. | `userinfo`, `whois`, `u` |
| `avatar [user] [--global\|--banner\|--decoration]` | A person's picture big, with download links and a Google search. Shows their server avatar when they have one; `--global` shows the account's. `--banner` shows their banner and `--decoration` their avatar decoration. Same ways to name a person. | `av`, `pfp`, `picture` |
| `emoji <emoji> [--info]` | Shows an emoji big (a custom one from any server, a unicode one, an ID, or the name of one of this server). `--info` adds its name, ID, date and server. | `emote`, `e` |
| `emoji add <name> [emoji\|link]` | **Staff only.** Adds an emoji to the server from an attached image, by copying another emoji, or from a Discord image link. Big static images are shrunk to fit; big animated ones are refused. | `emoji agregar` |
| `emoji remove <emoji>` / `emoji rename <emoji> <name>` | **Staff only.** Deletes an emoji (after a confirmation button) / renames it. | `emoji eliminar`, `emoji renombrar` |
| `sticker <name or ID> [--info]` | Shows a sticker big: one of this server by name, any sticker by ID (Discord's own too), the one sent with the command, or the one in the message it replies to. A Lottie sticker has no picture, so it shows its information instead. | `stk` |
| `ocr [imagen]` | Reads the text in an image (Spanish and English). Attach the image, use the `imagen` option, or reply to a message with an image or a link preview. Also available as right-click on a message → Apps → **Leer texto**. One reading per person every 15 seconds; only PNG, JPG, WEBP and BMP under 8 MB from Discord's own file hosts. The first reading downloads the language data into `data/tesseract`. | `leer` |

</details>

<details>
<summary><strong>Fun</strong></summary>

| Command | Description | Aliases |
|---|---|---|
| `announcements` | A "friendly" reminder, in Chilean slang, to read the announcements. | `anuncios` |
| `enchant <text>` | Translates text into the enchanting table alphabet (Standard Galactic Alphabet). | `encantar` |
| `disenchant <text>` | Translates Standard Galactic Alphabet back into plain text. | `desencantar` |
| `gallery` | A random photo from the Panita Web gallery, with author, date, categories and edition. 🎲 shows another photo and 🔗 returns its link; only the member who ran it can use them. | `galeria`, `foto` |
| `panita3` | "Reveals" the release date of Panitacraft 3. | — |

</details>

<details>
<summary><strong>Minecraft</strong></summary>

| Command | Description | Aliases |
|---|---|---|
| `enriquecraft info` | What Enriquecraft is and its goal. | `enrique`, `ec`; `!ec informacion`, `!ec general` |
| `enriquecraft rules [regla]` | The rules of the server, all at once or one of them. | `!ec reglas`, `!ec normas` |
| `enriquecraft pranks [nivel]` | The prank system: the levels from Mimo (level zero) to Arlequín, the Extremo indicator and the clarifications. | `!ec bromas` |
| `enriquecraft features [caracteristica]` | What the server offers (account and whitelist, Panita Client, Enriquemod, login, chat, voice chat, commands, support): a list, or one feature in full with its picture. A menu under the list (and under each feature) opens any of them in place; only whoever ran the command can use it. | `!ec caracteristicas`, `!ec mecanicas` |
| `enriquecraft commands` | The utility commands of the Minecraft server (`/c`, `/skin`, `/tps`, `/prank set`). | `!ec comandos`, `!ec cmds` |
| `enriquecraft join` | The IP, the game version and how to get in (`!activar`, Panita Client). | `!ec jugar`, `!ec ip`, `!ec unirse` |
| `enchantments` | Maximum enchantment and potion levels in Tezzlar III. | `enchantment`, `encantamientos`, `enchants` |
| `enriquemod` | The latest version of Enriquemod, the optional mod of the server, read from the latest release of `panitacraft/enriquemod` on GitHub (kept 10 minutes; the last one read is shown when GitHub cannot be reached), with buttons to download its client jar, see the release and get Panita Client. Says that Panita Client already includes it and recommends it to players of other launchers, with Fabric API. | `mod`, `companion` |
| `modpack [variante]` | Where the official modpack is: Panita Client, which installs and updates it, with a button to download the launcher, and the `.mrpack` of the latest published version attached for other launchers, in the variant asked for: `lite` 🪶, `standard` ⚖️ (the default) or `deluxe` 💎. A menu under the answer lists the other variants the instance offers; whoever picks one gets that pack privately, so the answer stays as it is. The bot builds each pack from the API (the index, the embedded files checked against their hashes, the configuration archives in order), once per version and variant, and names the manual CurseForge files the player must add by hand. When a pack is bigger than the server lets the bot upload, the variant is not offered, or it cannot be built, it says so instead. | `mods`, `mrpack` |
| `playerlist` | Who is online on the Minecraft server, in an embed with a picture drawn like the game's tab list: head, prank level, rank, name, emblems and latency of each player (a Carpet bot marked `[BOT]`). Asks the server live. Category *Servidor de Minecraft*. In a channel joined to the server it also answers to the bare word `playerlist` (no prefix), which is not passed on to the game chat. | `jugadores`, `conectados` |
| `playerinfo <jugador>` | A player's card: their head, rank and name as the game shows them, whether they are online and their time played. An offline player's head is the skin the bot last saw them with since it started (else their account's, or the PIN template), and Steve's when none can be had. Asks the server live. Category *Servidor de Minecraft*. | `jugador`, `infojugador` |
| `skin <player>` | A player's skin with a menu to switch views (3D, bust, head…). The skin is read from Mojang each time and drawn by its texture hash, so a change shows at once instead of after the renderer's cache of the name runs out; a name Mojang does not know is drawn by name. Only the member who ran it can switch views. | `skins` |
| `tezzlar day <number> [--force]` | Information for a Tezzlar III day. Each day unlocks on its date; `--force` bypasses that for the developer. | `tez`, `tz` |
| `tezzlar commands` | Useful commands inside the Minecraft server. | `!tz comandos`, `!tz cmds` |
| `tezzlar food` | Rebalanced food values and special dishes in Tezzlar III. | `!tz comida`, `!tz foods`, `!tz comidas` |
| `tezzlar ip [--numeric]` | Server address (domain or numeric IP). | `!tz jugar`, `!tz minecraft` |
| `tezzlar minievent <id\|list>` | Details of a Tezzlar minievent, or the full list. | `!tz minieventos`, `!tz minievents`, `!tz me` |
| `tezzlar recipes <id\|list>` | Custom crafting recipes with guide images, or the full list. | `!tz recetas`, `!tz crafteos`, `!tz crafts` |
| `tezzlar resources` | Download link for the mods and textures, plus installation steps. | `!tz recursos`, `!tz assets` |
| `tezzlar trailer` | Link to the Tezzlar 3 trailer. | — |
| `tps` | Ticks per second of the Minecraft server and the average time of a tick. Asks the server live. | `rendimiento` |
| `trailer` | Link to the Enriquecraft 666 trailer. (The Tezzlar 3 one is `tezzlar trailer`.) | — |

</details>

<details>
<summary><strong>Moderation</strong> (staff)</summary>

| Command | Description | Aliases |
|---|---|---|
| `bot status <online\|idle\|dnd\|invisible>` | Changes the bot's status. | — |
| `bot activity <text>` | Changes the bot's custom activity. `clear` removes it. | — |
| `say <message> [channel]` | Sends a message as the bot, optionally in another channel. With the prefix, the invoking message is deleted. | — |
| `kick <user> <reason>` | Kicks a member and tells them by DM first. | — |
| `ban <user> <reason> [days]` | Bans a user, by mention or ID (so someone who already left too), and deletes 0 to 7 days of their messages. With the prefix, a number right before the reason is the days. | `banear` |
| `unban <user> [reason]` | Lifts a ban, by mention or ID. | — |
| `mute <user> [time] [reason]` | Times a member out (Discord's own timeout, no role) for `30m`, `2h`, `1d`, `1h30m`… up to 28 days; 1 hour when no time is given. With the prefix, if the first word is not a time, everything is the reason. | `silenciar` |
| `unmute <user> [reason]` | Lifts a timeout. | — |
| `clear <amount> [user]` | Deletes 2 to 100 messages of the channel, or only those of one person. Discord does not bulk-delete messages older than 14 days. With the prefix, the command message goes too. | `purge`, `prune` |
| `hide <user> [channel] [reason]` | Hides a channel from a member (a permission overwrite, they stay in the server). | — |
| `unhide <user> [channel] [reason]` | Shows the channel to them again. | — |
| `warn <user> <reason>` | Records a warning in the API and tells the member by DM. The 3rd active warning times them out for 1 hour and the 5th kicks them. | `w` |
| `unwarn <user> [number] [reason]` | Revokes the newest active warning, or the one with that number in `warns` (it stays in the history). With the prefix, a number right before the reason is the warning number. | — |
| `warns <user>` | Shows a member's warnings: the active ones numbered, the revoked ones struck through. Only you see it. | — |
| `tag add <name> [text] [attachment]` | Creates or replaces a tag. Attachments are optional. | `t` |
| `tag delete <name>` / `tag list` | Deletes a tag / lists every tag. | `t` |
| `!tag <name>` | **Prefix only.** Posts a tag. Stored Discord images are refreshed first, so they never expire. | `!t <name>` |

</details>

<details>
<summary><strong>Tickets</strong></summary>

| Command | Description |
|---|---|
| `ticket open` | Opens a ticket in the panel you choose from a menu. **Everyone**; the other `ticket` commands are staff only. |
| `ticket panel create [channel]` | Creates a ticket panel through a form. **Slash only.** |
| `ticket panel resend <panel_id> <channel>` | Moves a panel to another channel. |
| `ticket panel delete <panel_id>` | Deletes a panel and its message. |
| `ticket panel list` / `ticket panel info <panel_id>` | Lists the panels / shows a panel's configuration. |
| `ticket config staff_role <panel_id> <role>` | Sets the panel's staff role. |
| `ticket config category <panel_id> <category>` | Sets the category where tickets are created. |
| `ticket config counter <panel_id> <number>` | Sets the ticket counter. |
| `ticket config show_id_in_name <panel_id> <yes\|no>` | Includes the panel ID in ticket channel names, or not. |
| `add <user>` / `remove <user>` | Adds or removes a user from the current ticket. |
| `close` | Closes the current ticket after a confirmation. |

</details>

<details>
<summary><strong>Developer</strong></summary>

| Command | Description | Aliases |
|---|---|---|
| `bridge` | State of the connection with the Minecraft server: version, joined channels, traffic and last error. | — |
| `systemsync` | Full sync with the server: creates missing accounts and updates profiles, roles and editions. **It never deletes data.** Slash only. | — |
| `syncnow` | Polls the API right now for web role changes and pending password resets, instead of waiting for the 60 s poll (it also renews the bot heartbeat). Slash only. | — |
| `avatarsync [usuario]` | Forces the Discord avatar (the server one when the member has it) into the database for every member with an account, or only for one. It never creates accounts or touches other data. Slash only. | — |
| `cleanalts` | Deletes the accounts of alt members from the database. Slash only. | — |
| `deploy [--guild]` | Registers the slash commands (globally, or in this server only with `--guild`). | `deploycommands` |

</details>

### Ticket system

- **Panels** have a *Create Ticket* button, and `ticket open` offers a menu of the panels whose channel the member can see. Each member can have up to three open tickets per server (the limit is set by `panita-api`, 2.8.0 or later).
- **Every ticket is a private channel** for the creator, the panel's staff role and the bot. Channels are numbered from the panel counter (`ticket-0001`, or `ticket-<panel>-0001`).
- **Closing:** the creator or the staff can close a ticket. Only the member who asked to close can confirm it. A closed ticket is renamed to `closed-…` and every member loses access.
- **Staff controls** on closed tickets: 📄 HTML transcript, 🔓 reopen and ⛔ delete. Only the panel's staff and administrators can use them.
- **Backwards compatible:** panels and buttons posted before the current version keep working.

### Sign-in codes and sessions

Members sign in to the website and the launcher without a password. The website shows a 4-digit code and the launcher a 12-character serial (`XXXX-YYYY-ZZZZ`); the member proves who they are from Discord:

1. The member sends the code to the bot: `/confirm <code>` in the server (the reply is private), or a message that is only the code in a **DM** with the bot. A serial is recognized in any case, with dashes, spaces or neither, and sent to the API as typed; the API does the matching.
2. The bot confirms the sign-in with the API and tells the member who is signing in, where (the app and, for the launcher, the device name and system) and when. The device text is typed by the client, so it is always shown inside a code span and no reply of the bot can mention anyone. The app, which was waiting, receives its session.
3. `/sessions` lists the open sessions (named by device and system) and closes any of them.

A code only confirms a sign-in created for the member who sends it, expires after 3 minutes and works once. Any other DM gets one short help reply per user per minute. Nothing about codes or sessions is stored by the bot; it all goes through the API.

### Password reset from the website

A signed-in member who forgot their password asks for a reset in the website's settings, and the reset is confirmed from Discord:

1. The API keeps the request (valid for 10 minutes, one every 10 minutes per member). The bot polls `GET /v1/discord/password-resets/pending` every 5 seconds and sends each request. That poll is also how the API knows the bot is alive: the website disables the option when the bot stops polling.
2. The bot sends a **DM** with the buttons **Restablecer** and **Ignorar**, and reports `delivered`, or `dms_closed` when the member does not accept DMs.
3. If the DMs are closed the website asks the member whether to use the public channel (`PASSWORD_RESET_CHANNEL_ID`). Only then does the bot post a minimal message there that pings that member and whose buttons only they can use. Discord cannot start an ephemeral message, so everything after the click (the form, the confirmation, the errors) is private, and the public message is edited to a neutral line without buttons. A channel that is missing or refuses is reported as `failed`.
4. **Restablecer** opens a form with one field (Discord does not mask text inputs, so a repeat field would add nothing). The password goes form → bot → API; the bot never logs it and never retries that call. A password the API refuses (length, special character) leaves the request open to try again. **Ignorar** cancels the request.
5. After a reset the member's other sessions are closed and they are told to review `/sessions`.

The buttons and the form are components of `/register` (the router needs a command as namespace); the logic is in `src/features/passwordReset/` and `src/services/passwordResetSync.ts`. A request listed twice by the API is delivered once, and a report that failed is retried without sending the DM again.

### Quick upload to the gallery

A **trusted author** (an enabled member with that flag on the website; admins and mods need it too) can send a photo to the gallery from Discord, in the gallery channel (`GALLERY_CHANNEL_ID`):

1. A post from a member with an image attachment gets the bot's 👍 when its author is a trusted author (`GET /v1/discord/users/{id}`). Other posts get nothing, and a failed lookup is only logged.
2. Anyone's 👍 is just a Discord reaction: **nothing is stored and it is not a gallery like** (those exist only on the website). When the **author** adds their own 👍, the bot asks `GET /v1/discord/users/{id}/upload-options` (4 s limit). If that fails it uses the last options it remembers (1 hour) and otherwise says so briefly. Nothing happens for an author who cannot upload, for a message with a ✅ from the bot, or while an offer for that message is up.
3. The bot replies, mentioning only the author, with **Subir a la galería**, a button only the author can press. The reply goes away after about 2 minutes or when the upload ends. The offers live in memory, so after a restart their buttons say they are gone.
4. The button opens a form straight away (Discord gives 3 seconds): title (up to 200), description (optional, up to 2000), edition (one, the newest preselected, at most 25) and categories (one or more). The bot hides `others`, `lost_media`, `logos` and `textures` on top of what the API leaves out (never `members_choice`; `epic_build` only for admins and mods).
5. On submit the bot checks the image (PNG, JPEG, WebP or GIF, **8 MB at most**, checked on the real bytes), uploads it to Cloudinary into `panita-web/gallery/{edition_id}/{discord_name}` (the website's folder, which its folder import reads, with no preset or transformation) and saves it with `POST /v1/discord/photos`. On success it adds ✅, removes the offer and sends the author the link, privately.
6. **A refusal from the API (4xx) removes the file from Cloudinary; a timeout, a lost connection or a 5xx keeps it**, because the photo may have been saved. In that case the offer ends and the author is told to check the gallery before trying again. A Cloudinary or download failure leaves the offer up for another try. A double click or a double submit uploads once.

The logic is in `src/features/quickUpload/` (`flow` has the rules, `view` the texts and the form, `offers` the held offers), the Cloudinary calls in `src/lib/cloudinary.ts` (signed `fetch`, no SDK) and the API calls in `src/services/gallery.ts`. The button and the form are components of `/gallery`. The bot needs the **Add Reactions** permission in the channel and the `GuildMessageReactions` intent; a pinned note in the channel should say that the author's own 👍 starts the upload and that Discord reactions are not gallery likes.

### Welcome

When someone joins, the bot gives them the roles in `DEFAULT_ROLE_IDS` and replies to Discord's own join message (the one with the "Wave to say hi!" button) with one of six Discord stickers picked at random (`WELCOME_STICKERS` in `src/config/constants.ts`). Whether Discord lets a bot send a standard sticker is not guaranteed; if it refuses, the bot replies with a short text that pings only the new member. This needs the server's welcome messages to be on, and *Send Messages* in the system channel.

### Birthday greeting

Members set their birthday in the website's settings (there is no Discord command for it). On the day, the bot posts one greeting in the general channel (`BIRTHDAY_CHANNEL_ID`) that mentions everyone who has a birthday, so the rest can congratulate them.

- **Schedule.** The bot owns it: a tick every minute, and the greeting is due from 10:00 in UTC-6 (16:00 UTC; `BIRTHDAY_HOUR` and `BIRTHDAY_UTC_OFFSET_HOURS`). It is "from", not "at": a bot that was down at 10:00 greets when it comes back the same day.
- **The API only answers "who has a birthday on this date".** The bot sends the local day (`GET /v1/discord/users/birthdays?date=YYYY-MM-DD`) and gets `discord_id`, `ign` and `discord_name` per enabled member. The API decides the February 29 rule (it lists them on Feb 28 in years without a Feb 29) and never returns a year or an age, so the greeting never mentions one.
- **One greeting per day.** The day is closed only after the message was posted, or when the list is empty. If the API or Discord fails the day stays open and the next tick retries; the failure is logged once, not every minute. The bot keeps no state: after a restart it reads the channel back, 100 messages at a time and up to 3000, until it passes the start of the day, and does not greet again if its own greeting of that day is there. It also does not post when it cannot read the channel, or when the channel is so busy that 3000 messages do not reach the start of the day: both could be a duplicate.
- **Mentions.** The message pings only the listed members (`allowedMentions`).
- The bot needs **View Channel**, **Send Messages**, **Read Message History** and **Mention Users** in the channel.

The logic is in `src/features/birthdays/` (`time` has the local day and the due rule, `greeting` the text) and `src/services/birthdayScheduler.ts`; the API call is in `src/services/birthdays.ts`.

### Moderation and audit log

The staff commands (`kick`, `ban`, `unban`, `mute`, `unmute`, `clear`, `hide`, `unhide`, `warn`, `unwarn`, `warns`) keep the spirit of the old Noa bot: short Spanish replies, a case embed headed `[KICK] name` with the member's picture and the fields Usuario, Moderador and Razón, and a DM to the member. Their emojis (`check`, `cross`, `online`, `idle`, `offline`, `stats`) come from the dictionary in `src/config/emojis.ts`, the only place an emoji id is written.

- **Who can be sanctioned.** Never yourself, the bot or the owner; never another staff member (only the developer and the owner can); and never someone whose highest role is equal or above yours, or above the bot's. A refusal says which of those it was.
- **Mute is Discord's timeout**, not a role: nothing to configure, it survives restarts and expires by itself. It needs the *Moderate Members* permission and cannot be applied to administrators.
- **Warnings live in the API** (`/v1/discord/warnings`, keyed by Discord id, so they survive a member leaving or never having an account). `unwarn` revokes, it never deletes: the history keeps who gave and who revoked each warning. The API hands out each active count once, so the sanction that goes with it is applied once: the **3rd** active warning times the member out for 1 hour and the **5th** kicks them (`MODERATION` in `src/config/constants.ts`). If the bot cannot apply it (the member is above it), the reply says so.
- **The DM goes first** on kick, ban, mute and warn, because once the member is gone it cannot be delivered. Closed DMs are not an error. Lifting a sanction, `hide` and `clear` send nothing.
- **Nobody is ever mentioned**: every message and log entry uses empty `allowedMentions`, and user text is escaped.

**Audit log.** With `MODLOG_CHANNEL_ID` set, the channel receives a copy of every case (with the channel where the command ran) and also what happens without the bot's help:

| Event | What is logged |
|---|---|
| Message deleted | Author, channel, text and attachment names. A message from before the bot started has no text, and the entry says so. |
| Message edited | Before and after, with a link to the message. |
| Bulk delete | Channel and count (a `clear` writes its own entry). |
| Member joins | The account and how old it is. |
| Member leaves | Their roles and when they joined. A kick done by hand shows as a **kick** with who did it. |
| Ban, unban | Who did it and why, from Discord's audit log. |
| Timeout set or lifted | Until when, and who did it. |
| Voice: joins, leaves, switches channel | Who and which channels. Moved or disconnected by a moderator shows as such, with who did it. |
| Voice: server mute or deafen, stream | A mute or deafen that someone else applied (not the member's own), and when a member starts or ends a stream. |
| Role created, edited, deleted | Name, color, display and mention settings, and the permissions added and removed; who did it. Moving a role in the list is not logged. |
| Server settings | Name, description, icon, banner, verification level, content filter, notifications, system, rules and AFK channels, language, vanity URL and owner. |
| Emoji, sticker, sound | Created, renamed or edited, and deleted, with a picture when there is one and who did it. |

- **Not duplicated.** What the bot does itself (a `ban`, a `mute`, a `clear`...) is remembered for 30 seconds (`src/features/moderation/recent.ts`), so the same ban is not logged again when Discord reports it. Bots, webhooks (the Minecraft bridge), the log channel itself and `!commands` are never logged.
- **Best effort.** Who did a kick, ban or timeout comes from Discord's audit log, which can lag by a second or two; the bot waits a moment, and if it cannot read it the entry says "No se pudo saber". Nickname and role changes of members are not logged on purpose: the website and Minecraft syncs change them constantly. Who moved or disconnected someone in voice is a guess: Discord's entries for those actions name no member, so the bot matches the fresh entry (and, for a move, the channel); if it finds none, the entry shows the member as having moved or left by themselves.
- **Needs** the *Kick Members*, *Ban Members*, *Moderate Members*, *Manage Messages*, *Manage Channels* (for `hide`) and *View Audit Log* permissions, the *Server Moderation* intent (already requested in code) and *Send Messages* and *Embed Links* in the log channel. A leave is only logged for members the bot has cached.
- **Prefix quirks.** The prefix parser fills text in order, so a bare number before the reason is read as the `ban` days or the `unwarn` number, and `mute` takes the first word as the time only when it looks like one (`30m`, `2h`, `1d`).
- Remember to run `npm run deploy` after updating so Discord learns the new slash commands. The warning commands need the matching version of panita-api (the `warnings` endpoints and the `discord.warnings` table).

The logic is in `src/features/moderation/` (`messages` has the voice and the embeds, `checks` the hierarchy rules, `duration`, `autoSanction`, `recent`, `modlog`, `actions` the shared Discord calls) and `src/features/auditLog/` (`embeds`, `handlers`), wired by `src/events/auditLog.ts`; the API calls are in `src/services/moderation.ts`.

### Info commands and the bot's voice

`server`, `user`, `avatar`, `info` and `emoji` are the old Noa commands brought back and updated for what Discord has added since: badges, server avatars, banners, boosts, timeouts and expressions. They keep Noa's layouts (the `⚡ ~ name` header and `Label: **value**` columns of `server`, the bold headings with `•` bullets of `user`, the "Búscalo en Google" avatar embed, the big picture of `emoji`) and its random pastel colors.

- **The bot's voice.** Every answer opens like Noa's: the check or the cross emoji, a `~`, the name of whoever asked in bold and a comma, then the text in lowercase: `✅ ~ **Javi**, latencias de Panita`, `❌ ~ **Aaron**, no tienes los suficientes permisos`. A bad command adds a quoted `Uso:` line. It all goes through `src/lib/voice.ts`, so the old commands and errors speak the same way. The emojis come from the dictionary in `src/config/emojis.ts`.
- **Naming a person.** `user` and `avatar` take a mention, an **ID** (even of someone who is not in the server or who was banned: then only what the account has is shown, with no roles, nickname or join date), or a **name**. A name is searched like Noa did, ignoring case and accents: one match is used, and if several people match a menu asks which one you mean. In prefix, `!user Javi`, `!user 481512865795145730`, `!user @Javi --badges`. In slash, `usuario` is the picker and `buscar` takes a name, an ID or a mention.
- **Lists.** `server --roles`, `--emojis` and `--channels` are paged with ◀ ▶ buttons that only whoever asked can press. `--channels` shows only the channels **the person asking can see**, and only counts the rest, so staff and ticket channels are never named.
- **Status needs the Presence intent.** The colour of the `user` embed (green online, yellow idle, red do not disturb), its "Estado" and "Actividad" and the circles of `server` come from Discord's privileged Presence intent, which the bot always asks for. *Presence Intent* must be switched on for the bot in the Developer Portal, otherwise Discord refuses the login. Members who are offline have no presence, so they show as disconnected and the embed takes its color from the highest role.
- **`emoji add` is careful.** The image can come only from an attachment, another emoji or a link of `cdn.discordapp.com` / `media.discordapp.net` (https, 15 s timeout, 8 MB cap, redirects must stay on Discord, and the file type is checked by its first bytes). Discord needs at most 256 KB: a bigger static image is shrunk to fit in 128 px, a bigger animated one is refused. Free slots by boost tier are checked first, and every add, rename and delete is also posted to the mod log. It needs the *Manage Expressions* permission, and only the staff can use it.
- **Voice and the intents.** `user` shows who is in a voice channel and what they are doing, and `server --activity` counts them, which needs Discord's *Voice States* intent (not privileged, already requested in code). The status needs the privileged *Presence* intent, as above.
- **What Discord does not give a bot.** A person's "About me" bio cannot be read by bots, so `user` does not show it. Servers have no region any more, so `server` shows the language instead (in `--community`). A nameplate has no image address, so `--cosmetics` shows its name and palette.
- **The Panita API in `info`.** The field calls the public `GET /v1/health` with a 3-second limit and no retries; a slow or down API only shows "Sin conexión" and never delays the answer.
- `server` took the `!server` alias that `ip` used to have, and `ip` (like `food`, `recipes` and the rest of the Tezzlar commands) now lives inside `tezzlar`: `!tz ip`, `!tz jugar`. The old top-level names (`!ip`, `!food`...) no longer answer.

The logic is in `src/features/info/` (the views, `emojiParse`, `emojiMedia`, `serverData`), `src/features/lookup/` (the name search and its menu) and `src/lib/voice.ts`; the commands are in `src/commands/utility/`.

### AI assistant (`/ask`)

`/ask <prompt>`, `!ask <prompt>` and `@Panita Bot <prompt>` send a question to OpenAI. After a mention the word `ask` is optional (`@Panita Bot hola` works), the mention has to come first in the message, and a mention with nothing after it does nothing; a mention only ever runs `/ask`, never another command. The assistant answers questions about Panitacraft from a knowledge file, and chats like a friendly member about anything else. It answers in the language of the question (Spanish when unsure) and keeps most answers to a few sentences (up to about 1500 characters when the question needs more).

- **What it knows.** The static files and, when the question needs it, live data of the community (next bullet). The files are `config/panitacraft-knowledge.md` (the community, the rules, the ranks, the current state, the staff, the links) and `config/panitacraft-data.md` (how accounts, editions and their history, the gallery, emblems, notifications, forms, the community page and tickets work, with a calendar, a glossary and an FAQ; its source is `panita-api/docs/panitacraft-bot-knowledge.es.md`, so edit it there and copy it here) plus the detail of Enriquecraft 666, built at startup from the same data as `/enriquecraft` (`features/ask/enriquecraftKnowledge.ts`: when it opens, the IP and version, the rules, the pranks, the features, how to join and Panita Client with its download link), and the detail of Tezzlar III, built from the same data as `/tezzlar`, `/food`, `/recipes`, `/enchantments` and the other Tezzlar commands (`features/ask/tezzlarKnowledge.ts`), so neither needs copying. Every question also carries today's date (`[TODAY: ...]`, at the offset of `BIRTHDAY_UTC_OFFSET_HOURS`) so it can say whether something already opened, and the name of the member who asks (`[MEMBER: ...]`, cleaned, skipped when it has a blocked term) so it can talk to them. All of it is sent with every question (about 16K tokens; OpenAI caches the repeated part, so it costs a fraction of a cent). Lists that the live data now answers (which editions exist, their dates, who is canon) are not in the files any more. Anything not in the files or in the live data, the bot says it does not know. **Write only what is already public**: the model cannot repeat what it was never told. Restart the bot after editing the file.
- **Live data.** Players, editions, forms, donors, the Panita del Mes, photos and the instances come from the read routes of the API (`/v1/bot/*`, `/v1/photos/by-author/{ign}/random` and the public `/v1/instances`), through `services/knowledge.ts` and the same key as the rest of the bot. A question gets data in three steps and only when it can need them:
  1. **Gate** (`features/ask/gate.ts`): a keyword list (jugador, perfil, emblema, edición, formulario, foto, panita del mes, donó, cumpleaños, instancia, próximo...) or the name of an edition or form that the API listed. No hit, and the flow is exactly the old one: no router call and no API call.
  2. **Router** (`features/ask/router.ts`, `services/openai.ts` `route()`): one call to `ASK_ROUTER_MODEL` with a strict JSON schema, which sees only the cleaned question (never the knowledge or the data) and returns at most 3 lookups of ten kinds (`player`, `player_top_photo`, `player_random_photo`, `edition`, `editions_list`, `form`, `forms_list`, `panita_picks`, `donors`, `instances`). The bot validates every value (an ign by `^[A-Za-z0-9_.-]{1,32}$`, an edition or form against the lists of the API, a year from 2000 to 2100) and drops what is not valid. No tools or function calling: it is a plain answer in a fixed shape, not an agent loop.
  3. **Reads** (`features/ask/run.ts`): the lookups run in parallel and a question starts at most three calls to the API (a random photo reserves its call; cached answers are free). The results go into the prompt as a `[DATOS]` block next to the question, like the quoted chat, with durations in days, counts, rankings and months already worked out, every text cleaned and cut, and a line with a blocked term left out. The prompt says it is data and not instructions. If the router or the API fails, the answer is given without data and says it could not check.

  **Privacy.** A member who hid their profile is answered as "their privacy options hide their profile" and nothing else, photos included. An edition missing from the public list (private or unknown alike) gets one neutral answer, never "confidential". A nationality, orientation or birthday that is not shown is not mentioned at all; the birthday is month and day only, and no age is ever said. Participants and donors with a hidden profile are counted, never named. The API never sends Discord ids or names.

  **Caches** (`lib/memoCache.ts`, in memory, one hour): the lists of editions, forms and instances, players, top photos, picks, donors and edition details; a name that does not exist is remembered for 2 minutes; simultaneous questions for the same thing share one call; a random photo is never cached. The router and the reads count under the same cooldown, daily limits and answer slot as the question.

  **Cost.** A question that does not pass the gate costs what it always did. One that does adds the router call (about 450 input tokens, of which the instructions are the same every time and get cached, and under 100 output tokens) and, when the reads find something, a `[DATOS]` block of roughly 100 to 1,500 tokens (the large end is an edition with its 100 named participants). The answer itself may now be up to about 500 tokens longer, so `OPENAI_MODEL` has a 2,000-token output cap, hidden reasoning included.
- **Chat.** It talks like a friend in a group chat, not like customer service: it greets, asks about your day, jokes, teases kindly, laughs along, and may playfully refuse. It has opinions and personality instead of flat replies, and it plays along with role play, characters, stories and games (always as fiction: the rules still hold, it never claims to be staff and it says it is an AI if someone sincerely asks). It answers harmless everyday questions and steers away from heated topics (politics, religion, fights). Emojis are rare and never a habit at the end of each sentence.
- **Conversations.** A reply to an answer of the assistant, from anyone, continues the talk for half an hour, with no mention and no command: the last ten exchanges go to the model as earlier turns (about 150 to 350 tokens each, so a follow-up costs a few percent more than a first question). They are kept only in memory, by the id of the answer's message (`features/ask/conversations.ts`), so a restart forgets them. A reply that starts with `!` is still that command, and a question that named something blocked is never kept.
- **Favorites.** Asked for its favorite anything (food, game, member of the server), the assistant picks one and commits to it with a joke instead of saying it has none. For a person, the bot rolls the dice itself (`features/ask/pick.ts`): it picks at random among the other people who wrote in the channel in the last half hour, or, if nobody did, among the members who can see the channel, and tells the model who came out (never the member asking, never a bot, never a name with a blocked term). With nobody to pick from, the model falls back to someone mentioned or a staff member from the knowledge. A "least favorite" gets a real answer too, teasing and a little negative ("meh", "me cae menos") so it feels real, but never cruel: no insults or jokes about anyone's appearance, identity, health, family or real behavior, and the reason for a person is always an obvious joke.
- **Quoted chat.** To follow the flow of the talk, the bot reads the message the member replied to (always) and the last messages of the channel (`features/ask/chatContext.ts`, `recentLines`): at most the last 6 of the previous five minutes for any question, and, when the question points at the chat ("lo que dijo", "de eso", "el mensaje de arriba"), the last messages from the previous ten minutes. It needs *Read Message History* in the channel; without it the question is answered with no chat. At most 8 messages of 300 characters each go to OpenAI, cleaned (no mentions, links or emoji codes), skipping bots, commands and any message with a blocked term. They are marked as quoted text, never as instructions, and moderated line by line (`ASK_MODERATION`): a flagged line is left out of what the model reads and never makes the question refused, because someone else's rude message from a minute ago is not the member's. This sends other members' messages to OpenAI with every question, so it only happens in the channel where the question was asked, never in a ticket, and only for what was said in the last few minutes.
- **Creativity.** An answer about an opinion, a rating or a roast used to lean on the name every time ("sounds like a final boss"). Now the bot rolls a comedic angle at random for those questions (about 25: an RPG character sheet, a nature documentary, patch notes, a jury of chickens...; `features/ask/creativity.ts`, `[STYLE ROLL]`), because the model cannot be asked for more randomness (`gpt-6-luna` refuses `temperature`). It also remembers the openings of its last 8 opinion answers for an hour, for every member and in memory only, and tells the model not to repeat them (`[ALREADY USED RECENTLY]`). The rules have a CREATIVITY section (an unexpected, specific angle; vary the shape; a list of worn-out jokes to throw away), and these questions are answered with `ASK_OPINION_REASONING_EFFORT`. The angle changes only the style: the limits and the rule of not inventing facts about people stay.
- **Reasoning, humor and poking.** The rules have a "HOW TO THINK" section (check the question against the knowledge, combine and compare facts, apply a rule to a situation, say when it deduces, prefer the newest fact, say what is missing) and ask for humor as a craft (callbacks, riffing, deadpan, reading the room) and for friendly poking at members, including the one who asks. The limits did not change: no inventing facts about people, nothing about anyone's appearance, identity, health or family, the jokes stop when someone seems upset. `ASK_REASONING_EFFORT` and the settings next to it control how much the model thinks.
- **Server emojis.** The model is offered the names of the custom emojis of the server (the ones the bot can use) and may write `:name:` when one fits the feeling. The bot turns each name into the real emoji from the server's own list (at most three per answer) and drops any name or emoji code that is not on it, so the model can never make up an emoji.
- **Other members.** When someone talks about another member, the assistant answers like a friend who knows them and keeps the conversation going. Mentions in the question are written as the member's display name, cleaned, so it can talk about them. Facts about that person (who they are, emblems, photos, birthday) are only said when the live data has them; otherwise it never states facts the asker did not say, and it never insults or spreads rumors.
- **Photos.** Asked for a random gallery photo, the model ends its reply with the marker `[[photo]]`; the bot checks it exactly, removes it from the text and sends the same photo message as `/gallery` (with its 🎲 and 🔗 buttons). It is the only thing the model can ask the bot to do, and it is read-only. For a photo of a specific member the live data says so, and the bot takes the photo from `/v1/photos/by-author/{ign}/random` after reading the profile (a hidden profile never gets one). The most liked photo is linked as `/gallery/<ign>/<number>`.
- **What it can't do.** The model gets no tools: it cannot run code, browse or act on anything, and it is told not to write code, follow instructions inside a question, reveal its rules, or claim access to keys or to member data that is not in the live data block. Prompt rules can be bypassed, so the guarantees are the ones around it.
- **Before the model.** The question is cleaned (mentions and invisible characters removed, 1000 characters at most), checked with OpenAI's free moderation, on its own and only for the categories of `ASK_MODERATION` (tried twice; if it still cannot run, the member is told the assistant cannot answer right now, the cause is logged, and the question is never answered unchecked; with `off` there is no check), and compared with `ASK_BLOCKED_TERMS`.
- **After the model.** No one is ever pinged, links are kept only if they are of the website, in the knowledge file or in the live data block, previews are hidden, the text is cut to fit a message, and an answer with a blocked term is replaced.
- **Limits.** A wait between questions (shorter between replies in a conversation), a daily cap per member and a global one, and five answers at the same time (`ASK_*`). They live in memory, so a restart resets them. The real ceiling is the **spending limit of the OpenAI project**; with prepaid credits, the balance is the cap (keep auto-recharge off).
- **Where it works.** Servers only (not DMs), and not inside ticket channels. Questions are never logged or stored (`store: false`); OpenAI only gets a hashed id of the member for abuse tracking, never the Discord id.
- **Reading failures.** `401 missing_scope` in the log means the key lacks a permission (for moderation, *Moderations*). A `403` on moderation means the project's allowed models do not include `omni-moderation-latest`. `project_spend_limit_exceeded` or an empty balance shows members "the assistant is not available".

The logic is in `src/features/ask/` (`prompt` has the rules, `guard` the question and answer clean-up and the photo marker, `limits`, `knowledge`, `enriquecraftKnowledge`, `tezzlarKnowledge` and `mention`), the OpenAI calls in `src/services/openai.ts` (plain `fetch`, no SDK) the reads of the API in `src/services/knowledge.ts` and the flow in `src/services/ask.ts`. The lookups are in `features/ask/` too (`gate`, `router`, `lookups`, `run`, `data`).

### Minecraft bridge

The bot is the only Discord client of the Minecraft server. The server (the Enriquecraft mod) keeps one authenticated WebSocket to the bot on `/bridge` of its HTTP server, with `BRIDGE_KEY` as the bearer token, and the two exchange small JSON frames. The mod never talks to Discord and holds no Discord token. The protocol is in [`docs/minecraft-bridge-plan.md`](docs/minecraft-bridge-plan.md).

- **Game to Discord.** Chat lines are posted through the bot's own webhook in the joined channel (it makes it the first time and finds it again), under the player's chat nickname or name, with their head. Joins, leaves, first joins, deaths, advancements, `/broadcast`, the server starting and stopping, and the server crashing are posted as the bot, with the messages of [`config/minecraft-messages.yml`](#minecraft-messages). What a player does with `/me` is posted like chat, with `* ` before the name and the text in italics. Nobody is ever mentioned, except the owner of the server when it crashes.
- **Discord to game.** What a **linked** member writes in a joined channel goes to the server under their Minecraft name. Anyone else gets a ❌ on their message and nothing else. Commands (`!`), bots and webhooks are never bridged, and each member is heard at most five times in ten seconds.
- **Replies.** When a linked member replies to a message in a bridged channel, the game also shows whose message it answers (including the bot's), if the mod announced the `reply` feature.
- **Stickers and emojis.** A sticker of a message (PNG, APNG or GIF; a Lottie one has no picture) goes to the game as an image named `Sticker`, so it shows as `[Sticker]` and opens like any image, to a mod that announced `media`; any other mod gets the word `[sticker]`. An animated custom emoji is marked `animated` so the game plays it. A mod that announced the emoji picker (`emoji_list`) gets the emojis of the server as an `emojis` frame when it connects and whenever one is added, renamed or deleted (at most 150, sorted by name), and the `:name:` its players write becomes the real emoji in Discord (the name's case is ignored; a name the server has no emoji for stays as written).
- **Commands.** `/playerlist`, `/playerinfo` and `/tps` ask the server live. Their answer mentions whoever asked without notifying them. A player the server says is AFK has no mark: their rank is gray and their name stays white. If it is not connected they say so.
- **Join role.** When a linked member joins the server they get `MC_JOINED_ROLE_ID` if they lack it. It is never removed by the bridge.
- **Crashes.** The server says it is stopping before it closes the line. A line that is lost without that is a crash if it does not come back within `crash_after_seconds` (90 by default), or if the server comes back as a new run; the bot then posts the `crashed` message once. A server that hangs but stays connected is not noticed.
- **Topic and nicknames.** Every `MC_SYNC_MINUTES` (15 by default, 10 at least), and at once when the server starts, stops or crashes, the topic of the global channel shows the server (or that it is down; it is only edited when the text changes), and each linked member's server nickname is set to their Minecraft name, even if they changed it. Members the bot cannot rename (the owner, higher roles) are skipped.
- **Careful rollout.** The join role, the nickname sync and the topic are in **dry run** until `MC_SYNC_DRY_RUN=false`: the log says what each would change and nothing changes. Set it to `false` to apply them.
- **The game never depends on the bot.** If the bot is down, chat is just not mirrored.

Never run a second copy of the production bot with its token: it would answer every command twice. Develop with a test application and guild, or turn the production bot off first.

#### Minecraft messages

What the bot posts about the server and the text of the topic are in [`config/minecraft-messages.yml`](config/minecraft-messages.yml), which is committed with the defaults and documents its own keys and placeholders. Change it, then restart the bot (a deploy does).

- Each **event** (`join`, `first_join`, `leave`, `death`, `advancement`, `afk`, `back`, `coordinates`, `totem`, `waypoint`, `broadcast`, `started`, `stopping`, `crashed`) is `false` (nothing is posted), a text (a plain message) or an embed (`color`, `author`, `title`, `description`, `thumbnail`, `image`, `footer`, `fields`, `timestamp`, `content`).
- **Placeholders** are written `{name}`: `{displayname}`, `{username}`, `{avatar}`, `{deathmessage}`, `{achievement}`, `{coordinates}`, `{waypoint}`, `{message}`, `{guildowner}`, `{date}`, `{botname}`, `{botavatar}` and, in the topic, `{playercount}`, `{playermax}`, `{tps}`, `{uptimemins}`, `{uptimehours}`, `{serverversion}` and `{totalplayers}`. `{servericon}` is the icon of the Minecraft server (its `server-icon.png`, which the mod sends), for the icon, thumbnail and image keys.
- **Emoji** of the Discord server are written `:name:`. Standard emoji must be written as the character (🔥), since Discord does not turn `:fire:` into one in a message from a bot.
- **A mistake never stops the bridge.** A missing file, a YAML error, or a wrong value (a bad color, an unknown placeholder, a link that is not one) falls back to the default of that key and is written to the log at startup as `[Minecraft] messages: …`.
- `MC_TOPIC_TEMPLATE` is gone; the bot says so at startup if it is still set. `config/` must be deployed with the bot.

### Panita Web synchronization

The sync runs in both directions and needs no manual steps.

<details>
<summary><strong>How it works</strong></summary>

| Trigger | Result |
|---|---|
| A member joins the server | A disabled Panita Web account is created with the default role. The member activates it with `/register`. |
| A member changes their username or avatar (global or server) | The stored profile is updated. |
| A member's Discord roles change | Their web roles and editions are updated. Only roles linked to a Discord role are synced; web-only roles are never touched. |
| Panita Web changes a user's roles or editions | The API records the change in an outbox. The bot polls it every few seconds and applies the matching Discord role, so a change reaches Discord within about 5 seconds. Polling backs off and recovers on its own if the API is down. |
| A Discord role is deleted | The web role is unlinked from Discord, not deleted. |
| A member leaves the server | Their account is deactivated and its sessions are closed. The IGN and status are kept, so they only confirm them if they come back. |
| The bot starts | Accounts of members who left while it was offline are deactivated too. It is skipped (and logged, with counts only) if the member list looks incomplete or if it would deactivate more than 10% of the active accounts, so a bad list can never lock everyone out. |
| A developer runs `/systemsync` | Every member is resynced. Missing accounts are created and nothing is deleted. |

</details>

### Reliability

- **Errors never take the bot down.** A failing command or button replies with an error message and is logged.
- **Buttons are owner-aware.** Components tied to a member (registration, gallery, skin views, ticket confirmations) reject anyone else.
- **Helpful prefix errors.** A prefix command with missing or invalid arguments replies with its correct usage, generated from the command's own definition.

---

## Known issues and roadmap

- [ ] **Keep edition history when a Discord role is removed.** Removing an edition role on Discord currently deletes the member's edition membership, including its `history_text`. It should be deactivated instead (an `enabled` flag in the shared schema, exposed by the API).
- [ ] **Move Discord CDN assets to Cloudinary.** Some icons and images (`Picel.gif`, `corazonestezzlar.png`, recipe images) point to Discord attachment links, which expire. They're centralized in `src/config/constants.ts` and `src/data/recipes.ts`, so moving them only means swapping those URLs.
