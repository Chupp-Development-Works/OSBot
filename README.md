# OSBot

A self-hosted Discord bot builder. You draw a bot as blocks joined by wires, press Save, and the running bot changes on the spot. The editor, the bot, its data and its token all stay on your machine.

![A ticket flow in the editor, with the wires of a test run lit up](docs/editor.png)

## Start it

```sh
docker compose up -d
docker compose logs osbot   # shows your password, once
```

Without Docker you need Node 22.13 or newer. Audio also needs `ffmpeg`, and "Speak text" needs `espeak-ng`.

```sh
npm ci && npm run build && npm start
```

Open http://localhost:3100, go to Settings, paste the token from the [Discord Developer Portal](https://discord.com/developers/applications), and press Start bot. Settings also lists the intents your blocks need switched on in the portal, and gives you the invite link. Set a test server ID while you build, so commands stay in one server.

The first bot comes with working examples: `/ping`, `/roll`, XP with a leaderboard, tickets, and voice.

## Put it on the internet through Cloudflare

Anyone who gets into the editor controls your bots, so put Cloudflare Access in front.

1. In Cloudflare Zero Trust, create a tunnel. Give it a public hostname that points to `http://osbot:3100`.
2. Under Access, add a self-hosted application for that hostname with a policy that allows only your email.
3. Copy `.env.example` to `.env`. Fill in the tunnel token, `CF_ACCESS_TEAM` (the `name` in `name.cloudflareaccess.com`) and `CF_ACCESS_AUD` (the application's audience tag).
4. Run `docker compose --profile cloudflare up -d`.

OSBot checks the signature on every Access pass itself, so reaching the port some other way gets nobody in. No router ports need opening. The bot connects out to Discord directly; voice also needs outgoing UDP.

## How it works

- **Starts** begin a flow: a command, a button, a schedule, or any discord.js event.
- **Actions** do something in Discord. **Logic** branches, loops, waits and saves data.
- `{{user.mention}}` puts a value into any field. Selecting a block lists the values available there. Filters work too: `{{xp | number}}`, `{{message.content | plain}}`, `{{options.sides | default:6}}`.
- "If it fails" is a wire like any other. Without one, the run stops and the reason shows under Runs.
- "Test this flow" runs it with pretend values. Nothing is sent to Discord or saved.
- The Data tab shows saved values live, and edits go through the running bot, so neither side overwrites the other.

Each bot is one folder in `data/bots`: `flow.json`, `data.db`, `files/`, `settings.json` and `secrets.json`. Copy the folder and you have moved the bot. `secrets.json` holds the token, so leave it out when sharing; Export in Settings does that for you.

## Adding a block

Blocks live in `server/blocks`. One entry is enough; the editor builds its form from `fields`.

```js
A('mem.nick', 'Change nickname', 'Members', [who, txt('nick', 'Nickname')],
  async (c, x) => { await (await x.member(c.user)).setNickname(show(c.nick) || null); }),
```

`npm test` runs every Discord block through the real discord.js client against a stand-in Discord server, and fails if a block has no test or discord.js gains an event that has no start block.

For development, run `npm run dev` and `npm run dev:web` side by side.

## Not here yet

- Recording and listening in voice (it needs a consent step first)
- Newer message parts: collapsible sections, overflow menus, the color picker
- Welcome screen, onboarding and server templates
- A start block for incoming webhooks
- Translated commands, and sharding for bots in more than 2,500 servers
- YouTube and Spotify links. "Play audio" takes direct audio links, radio streams and files.
