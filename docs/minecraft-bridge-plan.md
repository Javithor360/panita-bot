# Minecraft bridge: the bot's side (master plan)

Status: proposal, 2026-10-12. Not started. This is the master document of the Discord to Minecraft integration. It defines the protocol both sides speak (section 4) and the work in this repository. The mod's work is in `Enriquecraft/docs/discord-bridge-plan.md` (a local file of that repository) and the small API changes are in `panita-api/docs/minecraft-bridge-api-plan.md`.

## 1. Context and reason

The Minecraft server (the Enriquecraft mod) must be joined to Discord: chat in both directions, notifications, a live channel topic, commands such as `/playerlist` and `/tps`, and the sync of the roles and nicknames of linked members. DiscordSRV does this for Paper servers with its own bot.

We first considered a Discord client inside the mod using this bot's token. It was rejected: two programs would answer the same slash commands (this bot answers "Este comando ya no existe" to any command it does not own), `npm run deploy` would delete the mod's commands, and the integration would not show in `/help` or in the deploy. The decision is a **single Discord client: this bot**. The mod never talks to Discord and holds no Discord token. It opens one authenticated connection to the bot and they exchange small JSON messages.

What this gives us:

- New commands are ordinary commands of the `Minecraft` category: in `/help`, slash and prefix from one definition, in the normal deploy. Nothing to coordinate.
- One identity, one set of permissions, one place for Discord rate limits.
- The game never depends on Discord or on this bot: if the bot is down, the server plays on and chat is simply not mirrored.

The cost is that the bridge works only while the bot is up and reachable by the mod (sections 5 and 12).

## 2. What the bot gains

| Piece | Summary |
|---|---|
| Bridge server | A WebSocket endpoint (`/bridge`) on the existing HTTP server. One authenticated connection from the mod. |
| Chat to the game | Messages in a bridged channel, written by **linked** members, are sent to the mod under their IGN. |
| Chat to Discord | Game chat is posted through the bot's own webhook, with the player's nickname (or IGN) and head. |
| Notifications | Join, leave, death, advancement, first join, broadcast, server start and stop, as the bot (embeds). |
| Commands | `/playerlist`, `/playerinfo`, `/tps` (and later ones) in the `Servidor de Minecraft` category, answered live by the mod. |
| Ten-minute job | Channel topic and nickname set to the IGN. Dry run first. |
| Role at join | A linked member who joins the server gets the "joined the server" role. |

## 3. Facts about the current code that shape this plan

- Commands are one `defineCommand` per file in `src/commands/<category>/`; the registry loads them, `/help` groups them by `meta.category`, slash and prefix come from the same definition, and `npm run deploy` registers them. `ip.ts` is the model of a Minecraft command (`CATEGORIES.minecraft`).
- `src/server.ts` is an express keep-alive on `env.PORT`; it ignores the `http.Server` that `listen` returns. That server can take WebSocket upgrades.
- `ws` 8.21 is installed as a dependency of discord.js but is not declared in `package.json` (**dependency approval needed**: declare `ws` and `@types/ws`; no new code is downloaded).
- `src/config/env.ts` is the only reader of `process.env`; `lib/minecraft.ts` is the only home of head and skin URLs; `config/constants.ts` holds URLs, colors and categories.
- API access exists only in `services/` through `lib/api`. The API has no bulk list of enabled users with their IGN (`enabled-ids` returns ids only): see the API plan.
- `messageCreate` already ignores bot authors (webhooks included) and unknown `!` commands, so the bridge does not disturb it. The prefix is `!`.
- `webSync` is the pattern for background loops: injected dependencies, backoff, tests with fakes. The ten-minute job follows it.
- Repo rules (`.agents/AGENTS.md`): no co-author or "Generated with" lines, conventional subjects only, each commit passes `npx tsc --noEmit` and `npm test`, the bot never touches the database, no request bodies or keys in logs, texts in Spanish.

## 4. The protocol (version 1)

Shared by both sides; the mod plan only points here.

### 4.1 Connection

- The mod connects to `wss://<bot host>/bridge` (plain `ws://` only for localhost). Header `Authorization: Bearer <BRIDGE_KEY>`. The bot checks it with a constant-time comparison **before** upgrading and answers `401` otherwise.
- One mod at a time: a new valid connection closes the old one with code `4000 replaced`.
- The bot pings every 30 s and drops a connection that does not pong in 150 s (a server busy generating terrain can stall for a minute; the mod also sends an unsolicited pong every 30 s). The mod reconnects with backoff (1 s doubling to 60 s, with jitter) and treats 90 s without a ping as dead.
- Frames are UTF-8 JSON text, at most 16 KiB. Every frame has `type`. Unknown types and unknown fields are ignored (so a later version can add them); a malformed frame closes the connection with `4003`.

### 4.2 Frames

Mod to bot:

| `type` | Fields |
|---|---|
| `hello` | `protocol` (1), `modVersion`, `minecraftVersion`, `startedAt` (ISO), `maxPlayers`, optional `icon` (server icon, base64 PNG), optional `features` (strings, see 4.4). Sent first. |
| `chat` | `channel` (chat channel id, lowercase), `player`, `text` (at most 256 characters, plain), `emote` (boolean), optional `mentions` (see 4.3). |
| `event` | `kind` (`join`, `first_join`, `leave`, `death`, `advancement`, `afk`, `back`, `coordinates`, `totem`, `waypoint`, `broadcast`, `started`, `stopping`), `player` (not for `broadcast`, `started`, `stopping`), `text` (the game's own English text for `death` and `advancement`, the message for `broadcast`, the position for `coordinates` and `totem` such as `X: 10 Y: 64 Z: -20 (Overworld)`, the name and position of a shared waypoint for `waypoint` such as `Base - X: 10 Y: 64 Z: -20 (Overworld)`), `key` (the game's translation key, so a later version can translate). |
| `reply` | `id`, `ok`; with `ok: true` a `data` object, otherwise `error` (a code). |

`player` is `{ uuid, name, nickname (or null), premium (boolean), skin (optional) }`. `skin` is the hash (64 lowercase hex characters) of the skin the server shows the player with, which is the one SkinsRestorer gave them when they chose one; the mod sends the hash and never an address. The bot validates it and, when it is missing or not a hash, drops it and still accepts the frame. The head is drawn from the skin when there is one, else `premium` selects the head template.

Bot to mod:

| `type` | Fields |
|---|---|
| `welcome` | `protocol` (1), `channels` (the chat channels the bot bridges), optional `features` (strings, see 4.4). The mod sends `chat` only for these. |
| `chat` | `channel`, `author` (`{ discordId, ign }`), `text`, optional `media` (see 4.4), optional `reply`, optional `emojis`. Already checked: the author is linked and active. |
| `query` | `id`, `what` (`playerlist`, `tps`, `status`, `playerinfo`), and for `playerinfo` a `player` with the Minecraft name asked about. |
| `error` | `code` (`protocol`, `rate`, `frame`), `message`. Sent before closing. |
| `emojis` | `emojis`: the custom emojis of the Discord server, `[{ name, id, animated }]` (see 4.5). Only to a mod that announced `emoji_list`. |

Answers of a `query` (`reply.data`): `playerlist` is `{ online: [{ name, nickname }], max }`; `tps` is `{ tps, mspt }`; `status` is `{ online, max, tps, mspt, uptimeSeconds, version }` and, from the messages config (`minecraft-messages-plan.md`), an optional `totalPlayers`. The bot waits 5 s and then tells the member the server did not answer.

**Players in the answers (additive; a mod that does not know them leaves them out).** Each entry of `playerlist.online` may also carry `uuid`, `premium`, `skin` (as in 4.2), `ping` (milliseconds) and `display`: the line the server shows for the player, as up to 16 runs `{ t, c?, f?, b?, i?, u?, s?, o? }` (the text, a `#rrggbb` color, a font id such as `panita:ranks` left out for the default font, and `true` for each mark that is on). The bot never receives a game text component: it draws the runs. `playerinfo` answers `{ found: false }` for a name the server does not know, and otherwise the same fields as a player plus `found: true`, `online` and, when the server has a record, `playtimeSeconds`; a player who is not online has only their name as `display` and no `ping`. Every field is checked by `readQueryData`; one that is not valid is left out and the player is kept.

**Emblems and bots in the answers (additive, added 2026-12-07).** A player may also carry `bot: true` (a Carpet bot, which has no rank: the bot draws `[BOT]` in gray bold before its line) and `emblems: { prank?, shown }`: the prank level the game shows before the name and the emblems the player shows after it (at most 3, in order, without empty places). Each emblem is `{ id, title, text, color, image? }`: one or two characters and a `#rrggbb` color, which is how a player who sees only text sees it, and the https address of its picture on `res.cloudinary.com`. `/playerlist` and `/playerinfo` draw the line as the game's chat does: the prank level, `[BOT]`, the line of the server, then the emblems; an emblem is its picture, scaled to the height of a head, or its text when the picture cannot be had. An emblem that is not valid is left out, and a picture on any other host is not fetched. When the line of the server has no space between the rank prefix and the name, the bot puts one in.

**The pictures.** `/playerlist` and `/playerinfo` draw the runs with the game's own fonts (`src/features/minecraft/render`): the bitmap, space, unihex and reference providers of the font definitions, read from the game's files (`MC_ASSETS_DIR`, never committed: the bot downloads them from Mojang's own hosts when the folder is empty, taking the client jar and the asset store files by their hashes, or `npm run assets:minecraft` copies them from an installed client) and, first, from the server's resource pack (`MC_RESOURCE_PACK_URL`, downloaded and renewed every six hours) so custom icons in a font of the pack are drawn. Heads come from the avatar templates. Without the game's files the commands answer with an embed of text. The answers of the three commands mention the member who asked, written in the message with an empty `allowedMentions` so nobody is notified; in a channel joined to the server, a message that is only `playerlist` runs `!playerlist` and is not bridged to the game chat.

Close codes: `4000` replaced, `4002` protocol mismatch (the mod then stays disconnected and says so in `/discord status`), `4003` invalid frame.

### 4.3 Delivery rules

- Best effort, at most once, no acknowledgements. A game line is not replayed by the bot; the mod keeps at most 100 frames for at most 60 s while it reconnects, then drops them. Discord messages are never buffered: while the mod is away they are not delivered.
- Mentions are never live by default, in either direction (`allowedMentions: { parse: [] }` on Discord; the mod treats Discord text as plain text). The one exception is the optional feature `mentions`, below.
- Limits: the bot accepts at most 20 frames per second from the mod; Discord to game is limited to 5 messages per 10 s per member.

**Mentions (optional feature `mentions`, added 2026-11-23).** The bot lists `mentions` in `welcome.features`; the mod sends the field below only to a bot that did. A Minecraft player who holds the permission `enriquecraft.discord.mention` can ping a linked member by writing `@<Minecraft name>`. The mod resolves the name from the link list (never a role, `@everyone`, or an account the list does not hold), keeps the text as written and adds `mentions: [{ name, discordId }]` to the `chat` frame, at most 5 entries and each member once; a player without the permission, or a bot that did not offer the feature, gets the plain line. The bot replaces each `@name` of the text with `<@discordId>` (ignoring case; not inside a longer word or name, and not after a `@` or a letter, as in an address), posts the message with `allowedMentions: { parse: [], users: [...] }` naming exactly the ids it replaced, and leaves every other `@` as plain text. An entry that is not a Minecraft name with a Discord id of 17 to 20 digits is dropped, which never fails the line.

**Custom emojis (optional feature `emojis`, added 2026-12-07).** The mod lists `emojis` in `hello.features` when it draws custom emojis. The text keeps writing each one as `:name:`, and the bot adds `emojis: [{ name, id }]` to the chat frame: the custom emojis of the message (animated ones too) whose `:name:` is still in the text after it was cut, each once, at most 20. The mod builds the address of the picture from the id alone (Discord's own CDN), so the bot never chooses where a player's game looks; a mod that did not announce the feature gets the text as before.

**Update for mod 1.8.0 (2026-12-11).** All of it is additive: the protocol version stays 1 and a side that does not know a field ignores it.

- **AFK in the answers.** A player of `playerlist` or `playerinfo` may carry `afk: true` (only then; the field is left out otherwise). The mod already gives their `display` line in the AFK color; the bot draws a gray `[AFK]` before the line, after the prank level and the `[BOT]` mark, in the picture and in the text answer.
- **Waypoints (optional feature `waypoint`).** The bot lists `waypoint` in `welcome.features`; the mod then sends a `waypoint` event, with the player and, as `text`, the name and position of a waypoint the player shared in chat from Xaero's map (`Base - X: 10 Y: 64 Z: -20 (Overworld)`). The bot posts it with the `waypoint` message of `config/minecraft-messages.yml` (placeholder `{waypoint}`). A mod that gets a bot without the feature sends the line as chat.
- **Animated emojis.** An entry of `emojis` in a chat frame is `{ name, id, animated: true }` when the emoji is animated (`<a:name:id>`); a still one has no `animated`. The mod builds the address from the id alone, as a GIF for an animated one.
- **Stickers.** With the `media` feature, a sticker of a message is a `media` entry like an attachment: `name` is `Sticker`, `type` is `image/png` (PNG and APNG, shown as the first frame) or `image/gif`, `size` is `0` (unknown), `width` and `height` are `320`, on the host of the sticker (`cdn.discordapp.com` or `media.discordapp.net`). Stickers take the places attachments left, never more than four images in all; a Lottie sticker has no picture, and any sticker that had no place, or any sticker for a mod without `media`, stays the word `[sticker]` in the text. A message of only a sticker has an empty `text`.
- **The emojis of the server (optional feature `emoji_list`).** The mod lists `emoji_list` in `hello.features` when it has its emoji picker. The bot then sends `{ type: "emojis", emojis: [{ name, id, animated }] }` right after the welcome and again whenever an emoji of the server is added, renamed or deleted (a burst of changes is sent once, after 2 seconds). The list is the whole list, not a change: it replaces what the mod had. It holds the emojis people can use, sorted by name, with names of 2 to 32 letters, digits or `_`, at most 150 and never more than a frame holds. The picker puts `:name:` in the message, and the bot turns each `:name:` of a game line for which the server has an emoji into `<:name:id>` or `<a:name:id>` (case ignored; any other `:word:` stays as written), only for a mod that announced `emoji_list`.

**Totems (optional feature `totem`, added 2026-12-07).** The bot lists `totem` in `welcome.features`; the mod then sends a `totem` event, with the player and their position as `text`, when a totem of undying saves a player. It is posted like `coordinates`, with the `totem` message of `config/minecraft-messages.yml`.

**Replies (optional feature `reply`).** The mod lists `reply` in `hello.features` when it shows what a reply answers. For a Discord message that replies to another, the bot then adds `reply: { author }` to the chat frame: the name of whoever wrote the answered message (their nickname in the server, the name of the webhook when it was a player of the game, or the bot's own name; at most 80 characters). What the answered message said is not sent, so a reply to a message that is only an embed or an attachment works too. A message that cannot be fetched adds no `reply`. The mod shows a line before the message saying `(responde a <name>)`; a `reply` that is not that shape is left out and the message is still shown.

### 4.4 Media (optional feature `media`, added 2026-10-18)

Images travel as references, never as bytes, over the same frames; the protocol version stays 1 and every field here is optional and ignored by a side that does not know it. Design and phases: the mod plan `docs/discord-media-plan.md` of the Enriquecraft repository.

**Negotiation.** The mod lists the features it can show in `hello.features` and the bot lists the ones it offers in `welcome.features`. There are two strings. `media`: in `hello` it means the mod can show `media` entries; in `welcome` it means the bot sends them. `media_upload`: only in `welcome`, the bot has the upload endpoint below. The bot sends `media` entries only to a mod that announced `media`; to any other mod it keeps converting attachments to `[adjunto]` in `text`, as in 6.2. The mod offers screenshot sharing only when `welcome.features` has `media_upload`. `afk` and `coordinates`: only in `welcome`; the bot handles the events of those kinds, and the mod sends them only to a bot that listed them. Unknown strings are ignored on both sides.

**The `media` entry** (bot to mod, in `chat.media`, one to four entries):

| Field | Rule |
|---|---|
| `url` | `https`, at most 1024 characters, host exactly `cdn.discordapp.com` or `media.discordapp.net`, or a subdomain of `klipy.com`, `tenor.com` or `giphy.com` (written `*.klipy.com` in the lists; the bare domain is not an image host). The mod checks it again against its own list (`discord.mediaHosts`). |
| `name` | The file name as Discord shows it, without a `SPOILER_` prefix, plain text, control characters removed, at most 100 characters. |
| `type` | `image/png`, `image/jpeg`, `image/webp` or `image/gif`. |
| `size` | Bytes, at most 8,388,608 (8 MiB). |
| `width`, `height` | Integers, or `null` when Discord does not say. |
| `spoiler` | Boolean. A spoiler is never previewed. |

When a message has attachments, the ones of an allowed type and size (the first four) go to `media` and leave `text`; any other attachment stays `[adjunto]` in `text`. `text` may then be empty, which is only valid when `media` has an entry. The mod checks each entry on its own: an invalid one is dropped and counted, the others are still shown. Discord attachment addresses are signed and expire after about a day, so a link in the game chat stops working after that; nothing refreshes it.

**Images pasted as links.** After the attachments, links in the text of a message that stand for images fill the remaining places (never more than four in all) and leave the text. A direct link to an image (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`) on an allowed host is an entry as it stands, with `size` 0 (unknown) and no dimensions. A link to a page of `klipy.com`, `tenor.com` or `giphy.com` is not an image: the bot reads the page (these hosts only, `https`, redirects only between them, at most 1 MiB and 4 seconds, never an error) and takes its `og:image` that is on an allowed host, preferring a GIF, then PNG or JPEG, then WebP. A direct link to an attachment of Discord (`cdn.discordapp.com` or `media.discordapp.net`, path `/attachments/`) is first sent to Discord's `attachments/refresh-urls` endpoint, since Discord serves an attachment only with a current signature and a link pasted without one, or an old one, is dead as written; the fresh address replaces it when Discord gives one on the same hosts, and the link is used as it was when not. A link that cannot be resolved stays in the text. This only happens for a mod that announced the `media` feature.

**Screenshots from the game (pass-through upload).** The mod sends the bytes over HTTPS, since a frame is limited to 16 KiB. The bot keeps nothing on disk.
- `POST https://<bot host>/bridge/media`, header `Authorization: Bearer <BRIDGE_KEY>`, checked in constant time before the body is read (`401` otherwise). Body `multipart/form-data` with a part `meta` (JSON: `player` as in 4.2, `channel` a bridged chat channel id, `caption` plain text of at most 200 characters) and a part `file` (`image/png`, `image/jpeg` or `image/webp`, at most 2 MiB; the bot checks the type by the first bytes, not by what the header says). Exactly these two parts; the file name of a part is ignored. The bot adds `media_upload` to its `welcome` features when the bridge is on.
- The bot posts the image through the channel's webhook, as for game chat (`username`, `avatarURL`, caption as content, `allowedMentions` empty). The mod then shows the returned address in the Minecraft chat too, so every share is in both places; there is no share to the game chat alone, which would need a private channel only to host the image.
- Answer `200` `{ url, type, size, width, height, messageId }`, with the address of the posted attachment. Errors are `{ error }` with a code: `400 bad_request`, `401 auth`, `404 channel`, `413 too_large`, `415 type`, `429 rate` (the bot limits each player to 3 images per minute and everyone to 20), `503 unavailable`.
- `DELETE https://<bot host>/bridge/media/<messageId>` with the same header and `X-Player-Uuid`: the bot deletes that message if its own upload endpoint created it for that player, remembered in memory for 24 hours (the life of the address); `204`, or `404` otherwise.

## 5. Where the bot and the mod connect (transport)

The server runs locally for now and may later move to a VPS (HolyGG, Contabo); the bot runs on FadeHosting. The mod connects **out** to the bot, so the Minecraft host needs no open port. What must hold is that the bot's host forwards WebSocket upgrades on its public address. This is unknown today, so it is the gate of phase B1.

If it does not, the fallback is the API relay (phase F, last, only for that case): the same frames travel as batches through the API (`panita-api/docs/minecraft-bridge-api-plan.md`, part 2) with a few seconds of latency. Both sides hide the transport behind a small interface (`BridgeLink` here, `BridgeTransport` in the mod), so the relay is a replacement of one class and changes nothing else.

## 6. Design

```
src/features/minecraft/
  protocol.ts      frame types and the validators (hand written type guards, no new dependency)
  link.ts          BridgeLink: the interface the rest uses (send, request, onFrame, state)
  server.ts        WebSocket implementation of BridgeLink: auth, one connection, ping, limits, request/answer with timeout
  inbound.ts       frames from the mod: chat to webhook, events to notifications, the role at join
  outbound.ts      Discord messages to frames: linked check, conversion, rate limit
  webhook.ts       the bot's own webhook per channel: find or create, send, recreate when deleted
  render.ts        the messages for the events, from the config; announcer.ts posts them; crashWatch.ts tells a crash from a stop
  messageConfig.ts reads `config/minecraft-messages.yml` (see `minecraft-messages-plan.md`)
  sync.ts          the ten-minute job: pure planning of topic, nicknames and roles, then applying (dry run)
  messages.ts      Spanish texts
src/events/bridgeMessage.ts   thin: delegates to features/minecraft/outbound
src/commands/minecraft/playerlist.ts, playerinfo.ts, tps.ts
```

### 6.1 Configuration (`config/env.ts`, `constants.ts`)

All optional: without `BRIDGE_KEY` the feature is off and the log says so once.

| Variable | Purpose |
|---|---|
| `BRIDGE_KEY` | The shared secret of the connection. Long and random. |
| `MC_CHANNEL_GLOBAL` | Discord channel id of the global chat. First value: `1559056568794742864`. |
| `MC_CHANNEL_STAFF` | Optional channel for the staff chat. |
| `MC_JOINED_ROLE_ID` | Role given to a linked member when they join the server. First value: `1559056709094342688`. |
| `MC_AVATAR_PREMIUM`, `MC_AVATAR_CRACKED`, `MC_AVATAR_SKIN` | Head URL templates with `{uuid}`, `{name}`, `{nickname}` and (for the skin one) `{skin}`. `MC_AVATAR_SKIN` is used when the server says which skin the player wears and wins over the other two. Defaults in `lib/minecraft.ts`: `https://mc-heads.net/avatar/{uuid}/128`, a fixed Steve head and `https://mc-heads.net/avatar/{skin}/128`. |
| `MC_SYNC_DRY_RUN` | `true` by default: the job only logs what it would change. |
| `MC_SYNC_MINUTES` | Interval of the job, 15 by default, at least 10. |

The bot's `.env.example` and README are updated in the same commits.

### 6.2 Discord to game

`bridgeMessage` ignores: bot and webhook authors, DMs, other guilds, channels that are not bridged, messages that start with `!` (they are commands), empty messages. For the rest, in order: the bridge must be connected; the author must be linked and active (`GET /v1/discord/users/{id}` through `services/users`, cached 60 s); the rate limit; then the text is converted (mentions resolved to names, custom emojis to `:name:`, attachments and stickers to `[adjunto]` and `[sticker]`, newlines to spaces, at most 256 characters) and sent as `chat`. When the mod announced the `media` feature (4.4), the attachments of an allowed type and size leave the text and go in `media` instead, and a message with only such attachments is sent with an empty `text`. An author who is not linked gets a ❌ reaction on the message and nothing else.

### 6.3 Game to Discord

`chat` goes through the channel's webhook: `username` is the nickname or IGN, `avatarURL` from the template, `allowedMentions` empty, content at most 2000 characters; an emote is shown in italics. The bot finds a webhook it owns with its name in the channel or creates one (needs Manage Webhooks), and creates a new one if Discord says it was deleted. `event` frames become embeds posted by the bot, with the player's head as author icon. `death` and `advancement` use the game's English text for now (open question 4).

### 6.4 Commands

`/playerlist` (alias `jugadores`) and `/tps` are `everyone`, category Minecraft, thin: send the `query`, render the embed. If the bridge is down they answer with a `UserError` ("El servidor de Minecraft no está conectado en este momento."). A developer-only `/bridge` shows the connection state, the bridged channels and the last frames, for diagnosis. They are added to the `/help` text and the README tables.

### 6.5 The ten-minute job

At ready and then every `MC_SYNC_MINUTES` (never under 10), `sync.ts` builds a plan and applies it:

1. **Topic.** Asks the mod for `status` and renders the topic of `config/minecraft-messages.yml`; when the bridge is down the topic says so. It edits only when the text changed (Discord allows about two edits per ten minutes).
2. **Nicknames.** For every enabled linked member (from the new bulk endpoint of the API), the guild nickname must equal the IGN; others are corrected, even if they changed it. Members the bot cannot change (the owner, higher roles) are skipped and counted.

The role is not part of the job. When a `join` or `first_join` event arrives, the bot finds the linked member of that IGN in its list of enabled users (kept in memory, refreshed by the job and on a miss) and adds the role if they lack it. It is never removed by the bridge, and it is granted again only at a later join, so it does not fight an admin who removed the edition on the web.

Dry run logs "would set nickname of X to Y" and "would add the role to Z" and changes nothing; The plan is a pure function (members, enabled users, roster, config in; actions out) and is tested. The role is an edition role: the existing web sync turns it into the website edition, which is intended.

## 7. Implementation phases

Every phase is one or more commits (conventional subject, no attribution), each passing `npx tsc --noEmit` and `npm test`.

**B0. Approvals and test environment.**
- The owner approves declaring `ws` and `@types/ws`, and the API changes of the API plan.
- A **test Discord application and guild** for development. Running a second copy of the production bot with its token would answer everything twice, so development never uses the production token. Production keeps one application.
- Generate `BRIDGE_KEY` for the test setup.

**B1. Connection.** `ws` dependency, `protocol.ts`, `link.ts`, `server.ts`, `env` entries, the `/bridge` upgrade in `server.ts`, `/bridge` (developer) command. Tests with a real `ws` client in the same process: auth accepted and refused, replacement, ping timeout, oversized and malformed frames, request timeout. **Gate:** deploy this phase to FadeHosting and connect the mod from the local machine. If the host does not forward WebSocket upgrades, go to F before anything else.

**B2. Game to Discord.** `webhook.ts`, `notifications.ts`, `inbound.ts`, `messages.ts`. Tests: webhook reuse and recreation, embed contents, text limits, no live mention.

**B3. Discord to game.** `outbound.ts`, `events/bridgeMessage.ts`. Tests: the filter (bots, webhooks, prefix, channels), the linked check and its cache, the rate limit, the text conversion.

**B4. Commands.** `playerlist`, `tps`, help and README. Tests: the pure formatting of the answers.

**B5. Ten-minute job.** The API's bulk endpoint, `sync.ts`. Tests: the planner (nickname equal, different, unchangeable; role present or missing; dry run) and the topic text.

**F. API relay fallback (only if B1's gate fails).** `RelayLink` in this repository polling the API; see the API plan.

**BM1. Media from Discord.** `media` and `features` in `protocol.ts` (validated as `readPlayer` does for `skin`: an invalid entry is dropped, not the frame); `bridgeMessage` puts the allowed attachments in `media` when the mod announced the feature and keeps `[adjunto]` otherwise. Tests: each rule of 4.4, an empty `text` only with media, an old mod that did not announce the feature, a spoiler, more than four attachments.

**BM2. Screenshots from the game.** The upload and delete endpoints next to the bridge upgrade in `server.ts`, the webhook post with a file, the in-memory table of shares. Tests with a real HTTP client: auth, type by content, size, pace, the webhook post, delete by the right and the wrong player.

**B6. Docs and deploy.** `README.md` (variables, commands, the bridge), `.agents/AGENTS.md` (the architecture block gets `features/minecraft`), `npm run deploy` for the new commands, and a live check in the test guild and then in `#live-server-test`.

## 8. Tests

Pure functions and the bridge server with an in-process `ws` client; no test needs Discord. Manual, in the test guild with a local mod: connect, wrong key, replace, kill the mod, chat both ways, a linked and an unlinked member, an `@everyone` in game, every event kind, `/playerlist` and `/tps` with the mod up and down, topic, dry run, then live.

## 9. Security

- `BRIDGE_KEY` is a secret: only in the environment, compared in constant time, never logged. A wrong key is logged as a count, not a value. Rotating it is a change in both places.
- Everything from the mod is untrusted input: validated, size-limited, never executed as a command, never able to mention anyone.
- Everything from Discord is plain text for the game; the bot only forwards members it has verified through the API.
- Media: the bot never downloads or stores an image. A `media` entry only carries a Discord CDN address that both sides check against a fixed host list, so neither the mod, a player nor a Discord member can make the game or its clients request another host. The upload endpoint uses the same key as the bridge, checks the type by content, caps size and pace, holds the bytes in memory only, and trusts the file name, the caption and the player data no further than their shape.

## 10. Risks

| Risk | Mitigation |
|---|---|
| The host does not forward WebSocket upgrades | Gate in B1, then the API relay (F). |
| The bot is offline | The game is unaffected; chat is not mirrored; commands say the server is not connected. |
| The nickname job renames people by mistake | Dry run first, then live; skips what the bot cannot change. |
| Webhook or topic rate limits | discord.js queues; the topic is edited only on change and not more than every 10 minutes. |
| The role comes back after an admin removed the edition on the web | Accepted: it is re-added only the next time the player joins. |

## 11. Out of scope

Storing or re-hosting images, re-encoding images that come from Discord, and item or inventory renders (see the mod plan, section 9). Also out of scope:

Translating death and advancement texts to Spanish, AFK notifications, running game commands from Discord, a Discord to staff-chat mapping before the global one works, and any change to the role and edition sync.

## 12. Decisions of the owner (2026-10-12)

1. An unlinked member who writes in the bridged channel gets a ❌ reaction and nothing else.
2. The role is granted at join events, not by a periodic roster.
3. Death and advancement lines are in English at first.
4. The staff chat is bridged later, once the global channel works.
4a. While the bridge is developed the production bot is turned off by the owner, and the production token and guild may be used for live checks, carefully (dry run, then one member).

## 13. Decisions of the owner (2026-10-18, media)

1. Images live on the Discord CDN only; the bot stores nothing.
2. Discord photos in the game come first (BM1 and the mod's M1), screenshot sharing after (BM2).
3. The companion previews images from the CDN host in the hover, with a client setting to turn it off.
