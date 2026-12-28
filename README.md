<img src="docs/icon.svg" width="72" height="72" alt="OSBot icon">

# OSBot

A Discord bot builder that you run yourself. You draw your bot as blocks joined by wires, press **Save**, and the running bot changes right away. There's no code to write.

It's one program: the editor, the bot, its data and its token all stay on your own machine. You can open the editor from anywhere by putting it behind your own Cloudflare login.

![The editor, with a ticket flow and the wires of a test run lit up](docs/editor.png)

## Contents

- [What it does](#what-it-does)
- [Install](#install): [on your computer](#on-your-computer), [on a server](#on-a-server), [make the bot in Discord](#make-the-bot-in-discord), [first steps](#first-steps)
- [Open it from anywhere](#open-it-from-anywhere)
- [Start and stop OSBot](#start-and-stop-osbot)
- [Build a flow](#build-a-flow): [values](#values), [when something fails](#when-something-fails), [test it](#test-it)
- [Blocks](#blocks)
- [Saved data](#saved-data)
- [Voice](#voice)
- [Settings](#settings): [secrets](#secrets), [files](#files), [share a bot](#share-a-bot)
- [Back up or move your bots](#back-up-or-move-your-bots)
- [Update OSBot](#update-osbot)
- [Troubleshooting](#troubleshooting)
- [Work on it locally](#work-on-it-locally)
- [Limits](#limits)
- [License](#license)

## What it does

- Has 240 blocks: 105 ways to start a flow, 105 things to do in Discord, and 30 for logic and data
- Starts a flow from commands, buttons, menus, forms, a schedule, or any event that discord.js knows
- Sends messages, embeds, buttons, menus, forms, polls and layouts
- Manages members, roles, channels, threads, events, emojis and AutoMod
- Joins voice to play audio, keep a queue, and speak text out loud
- Remembers things such as XP and warnings, and shows them in a table that you can edit while the bot runs
- Lights up the wires that a run went through, and shows what went in and out of every block
- Tests a flow without sending anything to Discord
- Answers Discord in time by itself when a flow is slow
- Runs several bots side by side, each in its own folder
- Comes with working examples: XP with a leaderboard, tickets, dice and a voice player

## Install

| | Best for |
| --- | --- |
| [On your computer](#on-your-computer) | Trying it out. The bot is offline when your computer is. |
| [On a server](#on-a-server) | A bot that's always on, such as in a container at home |

### On your computer

This works on Windows, macOS and Linux. You need [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org) 22.13 or newer, which comes with `npm`.

1. Open a terminal. On Windows, that's PowerShell or Terminal.
2. Download OSBot and start it:

   ```sh
   git clone https://github.com/Chupp-Development-Works/OSBot
   cd OSBot
   npm ci
   npm run build
   npm start
   ```

3. The terminal shows **your password**. It's only shown this once, so keep it.
4. Open <http://localhost:3100> and sign in.

Then [make the bot in Discord](#make-the-bot-in-discord). Press Ctrl+C in the terminal to stop OSBot. To start it again, run `npm start` in the same folder.

Without Git, select **Code** at the top of this page, then **Download ZIP**. Unpack it, open a terminal in that folder, and go on from `npm ci`.

To [play audio](#voice), also install [FFmpeg](https://ffmpeg.org/download.html). To speak text, install [eSpeak NG](https://github.com/espeak-ng/espeak-ng). Everything else works without them.

### On a server

This runs OSBot in Docker on a Debian or Ubuntu server, VM or container. FFmpeg and eSpeak NG are included. You need Git and [Docker](https://docs.docker.com/engine/install/), and you run it as root:

```sh
git clone https://github.com/Chupp-Development-Works/OSBot
cd OSBot
bash install/docker.sh
```

It makes a password, prints the address to open, and starts by itself with the server.

**In a Proxmox container,** turn on **Nesting** under **Options**, **Features**, or Docker won't start. Turn on **Start at boot** there too.

### Make the bot in Discord

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and select **New Application**. Make a new one for OSBot, even if you have a bot already. Discord keeps one list of commands for each bot, so two programs can't share one.
2. Open **Bot**, select **Reset Token**, and copy the token. Anyone who has it can control your bot, so don't share it.
3. On the same page, turn on **Message Content Intent**. The XP example needs it.
4. In OSBot, open **Settings**, paste the token, and select **Save settings**.
5. Select **Start bot**. It says **Online** when it's connected.
6. Open **Settings** again and select the **Invite** link to add the bot to your server.

### First steps

1. **Try the examples.** In your server, type `/ping` or `/roll`. If the commands aren't there yet, restart Discord.
2. **Keep commands in one server while you build.** Enter its ID as the **Test server ID** in **Settings**. To copy an ID, turn on **Developer Mode** in Discord's advanced settings, then right-click the server.
3. **Change something.** On the **Basics** page, select the **Reply** block next to `/ping`, change the message, and press **Save**. Run `/ping` again.
4. **Set up tickets.** Run `/ticket panel` in the channel where you want the button.
5. **Remove what you don't need.** Select the page's name to rename it. Leave the name empty to delete the page.

## Open it from anywhere

OSBot can be on the internet behind your own Cloudflare login, without opening a port on your router. Whoever gets into the editor controls your bots, so don't put it online without this.

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up) with a domain on it, and a [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) in your home network. These steps use `bots.example.com`, so put your own address in its place.

**1. Make the login first**

1. In the Cloudflare dashboard, open **Zero Trust**. Go to **Access controls**, then **Applications**, and create a new **Self-hosted** application.
2. Add the public hostname `bots.example.com`. Leave the path empty, so that it covers everything.
3. Add an **Allow** policy that includes only your own email address, and save.
4. Open the application again and copy its **Application Audience (AUD) Tag**.

**2. Tell OSBot**

5. In the `OSBot` folder on your server, open `.env` and add these two lines:

   ```sh
   CF_ACCESS_TEAM=your-team
   CF_ACCESS_AUD=the-tag-you-copied
   ```

   The team is the part before `.cloudflareaccess.com` in your Zero Trust settings.
6. Run `bash install/docker.sh` again.

**3. Add it to your tunnel**

7. In your tunnel's settings, add a public hostname: `bots.example.com`, with the service `http://SERVER-IP:3100`.
8. Open `https://bots.example.com`. Cloudflare asks you to sign in, and then the editor opens.

From then on there's no password. OSBot checks the pass that Cloudflare adds to every request, so opening `http://SERVER-IP:3100` directly no longer lets anyone in. To go back to the password, remove the two lines and run the installer again.

The bot itself doesn't use the tunnel. It connects to Discord from your server, also when Cloudflare is down.

## Start and stop OSBot

On a server, run these in the `OSBot` folder:

| To do this | Run this |
| --- | --- |
| See if it's running | `docker compose ps` |
| Stop it until you start it again | `docker compose stop` |
| Start it again | `docker compose start` |
| See what went wrong | `docker compose logs` |
| See your password | `grep OSBOT_PASSWORD .env` |

After a restart, only bots with **Start this bot when OSBot starts** turned on connect by themselves. It's in **Settings**.

## Build a flow

1. Drag a start from the left, such as **Slash command**, and fill it in on the right.
2. Pull a wire out of its right side and let go in empty space. Pick the next block.
3. Press **Save**. On a running bot, the change works right away.

A block with several ways out, such as **If**, has a wire for each. If two wires leave the same spot, the one that leads higher up runs first.

| Key | What it does |
| --- | --- |
| Ctrl+S | Save |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |
| Ctrl+C, Ctrl+V | Copy and paste blocks, also to another page |
| Ctrl+D | Duplicate |
| Delete | Remove what's selected |
| Shift and drag | Select several blocks |

On a Mac, use Cmd. On a phone, use **Add block** and **Edit block** at the bottom.

Pages keep a big bot tidy. They all run together, and a **Function** on one page can be run from any other.

### Values

Put a value into any field with double braces, such as `Hello {{user.mention}}`. Select a block to see every value it can use, then click one to add it.

![The settings of a block, with the values it can use below](docs/block.png)

Add a filter to change how a value looks:

| Filter | Example | What it does |
| --- | --- | --- |
| `default` | `{{options.sides \| default:6}}` | Used when there's no value |
| `number` | `{{xp \| number}}` | 12000 becomes 12,000 |
| `round` | `{{result \| round:2}}` | Rounds to two decimals |
| `time` | `{{user.joined \| time:R}}` | A Discord time, such as "2 years ago" |
| `plain` | `{{message.content \| plain}}` | Takes the formatting out of what someone wrote |
| `cut` | `{{message.content \| cut:50}}` | The first 50 characters |

There are also `upper`, `lower`, `trim`, `length`, `join`, `first`, `last` and `json`.

### When something fails

Nearly every block has an **if it fails** wire. Join it to something that helps, such as a **Reply** with `{{error.message}}`. Without that wire, the run stops, the person sees "Something went wrong.", and the reason is under **Runs**.

### Test it

Select a start and choose **Test this flow**. It runs with pretend values that you can change. Nothing is sent to Discord and no data is saved. A **Web request** that only reads is really sent.

**Runs** has the last 50, also the real ones. Select one to see the way it went, then select a step to see what went in and came out.

![A test run, with what went into the Create channel block and what came out](docs/run.png)

## Blocks

| Group | What's in it |
| --- | --- |
| Commands | Slash commands with subcommands and options, right-click menus, suggestions while typing, buttons, menus and forms |
| Timers | Every so many minutes, or at set times |
| Events | Messages, reactions, members, channels, roles, voice, scheduled events, payments and more |
| Messages | Send, reply, edit, delete, pin, react, forward, polls, layouts, and sending as someone else |
| Interactions | Forms, changing the clicked message, suggestions, and waiting for a click or a message |
| Members and roles | Give and take roles, time out, kick, ban, nicknames, and searching |
| Channels and threads | Create, change, copy and delete, permissions, invites and forum posts |
| Server and bot | Emojis, stickers, events, AutoMod, the audit log, and the bot's status and profile |
| Logic | If, switch, cooldowns, chance, waiting, loops and functions |
| Data and tools | Saved values, lists, leaderboards, math, text, time and web requests |

To make a subcommand, put a space in the command: `ticket close`.

Buttons and forms find their flow by ID. Give the button the ID `close`, and add a **Button clicked** start with the ID `close`. An ID that ends in `*` matches everything that begins with it: with `vote:*`, a click on `vote:42` gives you `42` as `{{extra}}`.

## Saved data

**Save value**, **Add to number** and the list blocks remember things after a flow ends. Each value belongs to something:

| Belongs to | Example |
| --- | --- |
| `member` | XP, separate in every server |
| `user` | A setting that follows someone to every server |
| `server` | The channel for welcome messages |
| `channel` | A counter for one channel |
| `global` | One value for the whole bot |

The **Data** tab shows everything that's saved, and changes appear there as they happen. Select a value to edit it. If the bot changed it while you were typing, OSBot tells you instead of overwriting it.

## Voice

**Play audio** takes a direct link to an audio file, a radio stream, something a member uploaded, or one of your own [files](#files). It joins the member's voice channel by itself. **Speak text** reads text out loud with eSpeak NG.

YouTube and Spotify links don't work.

Voice uses UDP. If the bot can't connect to voice in 20 seconds, check that your firewall lets UDP out.

## Settings

### Secrets

Keep API keys here, not in a block. Use one as `{{secret.NAME}}`, for example in the headers of a **Web request**. Secrets are hidden in runs and left out when you [share a bot](#share-a-bot).

### Files

Upload sounds and pictures, up to 50 MB each, and use their names in blocks such as **Play audio** and **Attach files**.

### Share a bot

**Export flows** gives you one file with all your pages. It has no token, secrets, files or saved data. **Import flows** adds the pages from such a file to the bot you have open. Look through a flow from someone else before you save it, since it can do whatever your bot can do.

## Back up or move your bots

Stop OSBot, then copy the `data` folder. Every bot is a folder in `data/bots`:

| File | What's in it |
| --- | --- |
| `flow.json` | The pages, blocks and wires |
| `data.db` | Saved data, as a SQLite database |
| `files/` | Your uploads |
| `settings.json` | Name, test server, and whether it starts by itself |
| `secrets.json` | The bot's token and your secrets. Keep it private. |

To delete a bot, stop OSBot and delete its folder.

## Update OSBot

On a server, in the `OSBot` folder:

```sh
git pull
bash install/docker.sh
```

On your computer, stop OSBot first:

```sh
git pull
npm ci
npm run build
npm start
```

Your bots, password and settings stay the same.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| It asks you to turn on an intent | Your blocks listen to something Discord protects. In the Developer Portal, open **Bot**, turn on the ones it names, and start the bot again. |
| "Discord did not accept the token" | Select **Reset Token** in the Developer Portal and paste the new one in **Settings**. |
| Commands don't appear | Restart Discord. Then check **Log** under **Runs**, and that the **Test server ID** is the right server or empty. |
| "Commands are on hold" | This bot has commands from another program. Use a new bot, or replace them in **Settings**. |
| "Something went wrong." in Discord | Open **Runs** and select the run in red. |
| The bot can't give a role | In your server's settings, drag the bot's own role above that role. |
| A form doesn't open | It has to be the first answer, within 2 seconds. Move slow blocks after the form. |
| A button does nothing | Its ID has to be the same as in **Button clicked**. **Log** under **Runs** shows the ID that nothing handles. |
| "ffmpeg is not installed" | [Install it](#on-your-computer), then start OSBot again. |
| "is on the local network" | Links are kept away from your home network. For a **Web request** that you do want to send there, turn on **Allow home network**. |
| "Sign in through Cloudflare" on your own network | That's how [Cloudflare login](#open-it-from-anywhere) works. Use the address you gave it. |
| Cloudflare lets you in, but OSBot doesn't | Compare `CF_ACCESS_TEAM` and `CF_ACCESS_AUD` in `.env` with the application in Zero Trust. |
| You lost the password on your computer | Stop OSBot, delete `data/auth.json`, and start it. You get a new password, and your bots stay. |

## Work on it locally

```sh
npm ci
npm run dev       # the bot and its API, on port 3100
npm run dev:web   # the editor, in a second terminal
npm test
```

The blocks are in `server/blocks`. One entry is enough, because the editor makes the form from its fields:

```js
A('mem.nick', 'Change nickname', 'Members', [who, txt('nick', 'Nickname')],
  async (c, x) => { await (await x.member(c.user)).setNickname(show(c.nick) || null); }),
```

The tests run the real discord.js against a stand-in for Discord. They fail if a Discord block isn't tested, or if discord.js has an event without a start block. The voice tests need FFmpeg.

## Limits

- **Waiting flows end when OSBot stops.** That includes **Wait** and **Wait for a click**.
- **A run stops after 1,000 blocks,** so a loop in the wires can't go on forever.
- **Up to about 2,500 servers for each bot.** After that, Discord wants bots split up, which OSBot doesn't do yet.
- **Runs aren't kept** when OSBot restarts.
- **Not here yet:** recording in voice, flows started by a webhook, collapsible sections and color pickers in layouts, welcome screens, server templates and translated commands.

## License

OSBot doesn't have a license yet.

The logo's lettering is Hanken Grotesk, and the editor uses Atkinson Hyperlegible Next, under the [SIL Open Font License](web/public/fonts/LICENSE.txt).
