<img src="docs/icon.svg" width="72" height="72" alt="OSBot icon">

# OSBot

A Discord bot builder that you run yourself. You draw your bot as blocks joined by wires, press **Save**, and the running bot changes right away. There's no code to write.

It's one program: the editor, the bot, its data and its token all stay on your own machine. You can make as many bots as you like, and choose who may work on them.

![A /hello command, built from an empty page: add a start, pull a wire to a reply, pick a value, save, and watch it run](docs/demo.gif)

## Contents

- [What it does](#what-it-does)
- [Install](#install): [on your computer](#on-your-computer), [on a server](#on-a-server), [make the bot in Discord](#make-the-bot-in-discord), [first steps](#first-steps)
- [Your bots](#your-bots)
- [Sign-in](#sign-in): [people](#people), [Cloudflare](#cloudflare), [Google](#google), [Discord](#discord), [locked out](#locked-out)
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

- Has 282 blocks: 106 ways to start a flow, 143 things to do in Discord, and 33 for logic and data
- Starts a flow from commands, buttons, menus, forms, a schedule, or any event that discord.js knows
- Sends messages, embeds, buttons, menus, forms, polls and layouts
- Manages members, roles, channels, threads, events, emojis and AutoMod
- Joins voice to play audio, keep a queue, and speak text out loud
- Remembers things such as XP and warnings, and shows them in a table that you can edit while the bot runs
- Lights up the wires that a run went through, and shows what went in and out of every block
- Tests a flow without sending anything to Discord
- Answers Discord in time by itself when a flow is slow
- Shows all your bots on one page, to start, stop, restart, copy and delete
- Lets people sign in with Cloudflare, Google, Discord or a password, and you choose who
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
4. In OSBot, open your bot, then **Settings**. Paste the token, and select **Save settings**.
5. Select **Start**. It says **Online** when it's connected.
6. Open **Settings** again and select the **Invite** link to add the bot to your server.

### First steps

1. **Try the examples.** In your server, type `/ping` or `/roll`. If the commands aren't there yet, restart Discord.
2. **Keep commands in one server while you build.** Enter its ID as the **Test server ID** in **Settings**. To copy an ID, turn on **Developer Mode** in Discord's advanced settings, then right-click the server.
3. **Change something.** On the **Basics** page, select the **Reply** block next to `/ping`, change the message, and press **Save**. Run `/ping` again.
4. **Set up tickets.** Run `/ticket panel` in the channel where you want the button.
5. **Remove what you don't need.** Open the arrow on the page's tab to delete it.

## Your bots

The first page shows all your bots, with a small picture of their blocks, whether they're online, and how many flows ran since they started. The list on the left narrows it down to the ones that are online or stopped. Select a bot to open it. The OSBot logo brings you back.

![The page with all your bots](docs/bots.png)

- **New bot** starts with the examples or an empty page. Each one needs [its own bot in Discord](#make-the-bot-in-discord), with its own token.
- **Start**, **Stop** and **Restart** work right on the card, and at the top left when you've opened the bot.
- Under the three dots, **Make a copy** takes the flows and files along. The token, secrets and saved data stay behind.
- **Delete** moves a bot to **Deleted** on the left. You can put it back from there, or delete it for good.

## Sign-in

Your account is at the bottom left, or at the top right on a phone, and its picture shows how you signed in. Select it, then **Sign-in settings**. Each way to sign in has its own switch, and you can use several at once. OSBot won't let you switch off the one you're signed in with until you've signed in another way, so you can't lock yourself out.

![Sign-in settings, with switches for Cloudflare, Google, Discord and a password](docs/sign-in.png)

Whoever gets in controls your bots, so don't put OSBot on the internet with only a password. Put [Cloudflare](#cloudflare) in front of it.

### People

Select your account, then **People**. Add someone's email address, and send them the link you get. They choose a password there, or continue with Google or Discord if you've set those up. OSBot doesn't send emails, so that part is yours.

- A link works once, for a week. For a new one, or when someone forgot their password, select **Invite link** or **Reset password** next to their name.
- **Edit bots** lets someone change, start and stop all bots. **Manage everything** also lets them add people, change how people sign in, and delete bots for good.
- **Remove** signs them out right away.

The main password is the one from the installation or **Sign-in settings**. It works without an email address and can do everything, so keep it to yourself.

Everyone that Cloudflare Access lets in can manage everything, unless they're on this list. Then what you chose here counts. If your address is behind Access, people you invite have to be in your policy there as well.

### Cloudflare

This puts OSBot on the internet behind your own Cloudflare login, without opening a port on your router. You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up) with a domain on it, and a [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) in your home network. These steps use `bots.example.com`, so put your own address in its place.

1. In the Cloudflare dashboard, open **Zero Trust**. Go to **Access controls**, then **Applications**, and create a new **Self-hosted** application for `bots.example.com`. Leave the path empty, so that it covers everything.
2. Add an **Allow** policy that includes only your own email address, and save.
3. In your tunnel's settings, add a public hostname: `bots.example.com`, with the service `http://SERVER-IP:3100`.
4. Open `https://bots.example.com`. Sign in to Cloudflare, and then with your OSBot password once more.
5. In **Sign-in settings**, OSBot says that it found Cloudflare Access. Select **Use it**, then **Save**.
6. Switch **Password** off if you don't want it any more, and save again.

OSBot checks Cloudflare's signature on every request, so someone on your network who goes around Cloudflare still can't get in.

The bots don't use the tunnel. They connect to Discord from your server, also when Cloudflare is down.

### Google

1. Open OSBot at an address that starts with `https://`. Google doesn't accept others.
2. In [Google Cloud](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of the type **Web application**. Add the redirect URI that **Sign-in settings** shows.
3. Copy the client ID and client secret to OSBot. Only the [people](#people) you've added can sign in, so add yourself too.

### Discord

1. In the [Discord Developer Portal](https://discord.com/developers/applications), open an application. Under **OAuth2**, add the redirect that **Sign-in settings** shows.
2. Copy the client ID and client secret to OSBot. Only the [people](#people) you've added can sign in. Use the address of their Discord account, which has to be verified.

### No sign-in

**Nobody has to sign in** switches it all off. Anyone who can open the address can then change your bots, so only use it where something else keeps people out.

### Locked out

Delete `data/sign-in.json` and start OSBot again. On a server, the password in `.env` works again then. On your computer, the terminal shows a new one. That also empties the list of people.

## Start and stop OSBot

On a server, run these in the `OSBot` folder:

| To do this | Run this |
| --- | --- |
| See if it's running | `docker compose ps` |
| Stop it until you start it again | `docker compose stop` |
| Start it again | `docker compose start` |
| See what went wrong | `docker compose logs` |
| See the password it started with | `grep OSBOT_PASSWORD .env` |

After a restart or an update, the bots that were running come back by themselves. Turn on **Always start this bot with OSBot** in **Settings** for one that should start even if you had stopped it.

## Build a flow

A bot has four pages, on the left: **Flow**, **Data**, **Runs** and **Settings**. On a phone they're at the bottom.

1. Drag a start from **Blocks**, such as **Slash command**, and fill it in on the right. The **Blocks** button hides the list when you want more room.
2. Pull a wire out of its right side and let go in empty space. Pick the next block.
3. Press **Save**. On a running bot, the change works right away, and OSBot says how many commands are live in Discord. For a new command, restart Discord with Ctrl+R if you don't see it.

A block with several ways out, such as **If**, has a wire for each. If two wires leave the same spot, the one that leads higher up runs first.

To delete a wire, point at it, or tap it on a phone, and select the **X** in the middle.

| Key | What it does |
| --- | --- |
| Ctrl+S | Save |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |
| Ctrl+C, Ctrl+V | Copy and paste blocks, also to another page |
| Ctrl+D | Duplicate |
| Delete | Remove what's selected |
| Shift and drag | Select several blocks |

On a Mac, use Cmd. On a phone, tap **Blocks** to add one, and tap a block to fill it in.

Channels and roles are listed by name while the bot is online. **From this flow** at the top has the ones your flow already knows, such as where a command was used or a channel it just made. Channels that the bot can't see in Discord aren't in the list.

Pages keep a big bot tidy. The **+** after the tabs adds one. Drag a tab to move it, double-click it to rename it, and open its arrow to duplicate, link to or delete it. Each page has its own address, so you can bookmark it or send it to someone who may work on the bot. They all run together, and a **Function** on one page can be run from any other.

### Values

Put a value into any field with double braces, such as `Hello {{user.mention}}`. Select **Variables** above a field, or type `{{`, to open the library. It has everything the block can use. Search it, or pick a kind on the left, and select one to add it.

![The variables library, next to the settings of a block](docs/block.png)

| You want | Use |
| --- | --- |
| Whoever ran the command | `{{user.mention}}` |
| Who they picked in an option called `target`, of the type **user** | `{{target.mention}}` or `{{target.name}}` |
| Another option, called `reason` | `{{reason}}` |
| The first person mentioned in a message | `{{message.mentioned.mention}}` |
| Something you saved | `{{saved.member.xp}}`, or `user`, `server`, `channel` or `global` instead of `member` |

Options go by the name you gave them, and only the blocks after that command can use them. An option with a name that's taken, such as `user` or `channel`, is `{{options.user}}` instead.

Add a filter to change how a value looks:

| Filter | Example | What it does |
| --- | --- | --- |
| `default` | `{{options.sides \| default:6}}` | Used when there's no value |
| `number` | `{{xp \| number}}` | 12000 becomes 12,000 |
| `round` | `{{result \| round:2}}` | Rounds to two decimals |
| `time` | `{{user.joined \| time:R}}` | A Discord time, such as "2 years ago" |
| `plain` | `{{message.content \| plain}}` | Takes the formatting out of what someone wrote |
| `cut` | `{{message.content \| cut:50}}` | The first 50 characters |

There are also `person` (the first mention in a text), `upper`, `lower`, `trim`, `length`, `join`, `first`, `last` and `json`.

### Build something once

Add a **Function** start and draw what it does. It then shows up under **Logic**, in **Your functions**, and you can drop it into any flow as one block.

- **It asks for** makes a field for each thing. Inside the function, a field called `person` is `{{input.person}}`.
- **Ways out**, such as `yes, no`, gives the block a wire for each. End the function with **Return a value**, and choose which way it leaves.

**Run function later** plans it for later, for example a reminder in two hours. It still happens when OSBot restarts in between, or right after the start if the time has passed.

### Run on a schedule

**On a schedule** runs every day, on certain days, every month, once, or every so many minutes. It shows the next three times below its settings, in your own time. A time that passes while the bot is off is skipped.

### Start from another app

1. Add a **Webhook received** start, and give it a name.
2. Select it, copy its address, and paste it into the other app. Then press **Save**.
3. Let the other app send something once. After that, every part of it is in **Variables**.

It takes a POST with JSON, a form or text, up to 1 MB and 60 times a minute. The bot has to be online. Anyone who has the address can start the flow, so treat it like a password. **Make a new address** stops the old one.

For [Uplight](https://github.com/Chupp-Development-Works/uplight-open-status), paste the address as the webhook on the **Alerts** tab. Then use `{{body.alert.headline}}`, and check `{{body.alert.down}}` with an **If**.

If OSBot is behind Cloudflare Access, other apps can't get past the login. Let only the webhooks through:

1. In **Zero Trust**, go to **Access controls**, then **Applications**, and create another **Self-hosted** application for the same hostname, with the path `hook/*`.
2. Give it one policy with the action **Bypass** that includes **Everyone**.

Everything else stays behind your login.

### When something fails

Nearly every block has an **if it fails** wire. Join it to something that helps, such as a **Reply** with `{{error.message}}`. Without that wire, the run stops, the person sees "Something went wrong.", and the reason is under **Runs**.

### Test it

Select a start and choose **Test this flow**. It runs with pretend values that you can change. Nothing is sent to Discord and no data is saved. A **Web request** that only reads is really sent.

**Runs** has the last 50, also the real ones. Select one to see its steps, then a step to see what went in and came out. **Show on the flow** lights up the way it went.

![A test run, with what went into the Create channel block and what came out](docs/run.png)

## Blocks

| Group | What's in it |
| --- | --- |
| Commands | Slash commands with subcommands and options, right-click menus, suggestions while typing, buttons, menus and forms |
| Timers | Every day, certain days, every month, once, or every so many minutes |
| Web | Webhooks from other apps |
| Events | Messages, reactions, members, channels, roles, voice, scheduled events, payments and more |
| Messages | Send, reply, search, edit, delete, pin, react, forward, polls, layouts, and sending as someone else |
| Interactions | Forms, changing the clicked message, suggestions, and waiting for a click or a message |
| Members and roles | Give and take roles, time out, kick, ban, nicknames, and searching |
| Channels and threads | Create, change, copy and delete, permissions, invites, webhooks and forum posts |
| Server and bot | Server settings, the welcome screen, templates, emojis, stickers, sounds, events, AutoMod, the audit log, and the bot's status and profile |
| Logic | If, if role exists, switch, cooldowns, chance, waiting, loops, your own functions, and planning them for later |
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

The **Data** page shows everything that's saved, and changes appear there as they happen. Select a value to edit it. If the bot changed it while you were typing, OSBot tells you instead of overwriting it.

## Voice

**Play audio** takes a direct link to an audio file, a radio stream, something a member uploaded, or one of your own [files](#files). It joins the member's voice channel by itself. **Speak text** reads text out loud with eSpeak NG.

YouTube and Spotify links don't work. The bot says so when a link opens a web page instead of a sound.

If nothing plays, open **Runs**, then **Failed**. The block that couldn't play gives the reason, such as a missing permission or a bot that was muted in the server.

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

Deleted bots are in `data/deleted`. How people sign in is in `data/sign-in.json`, so keep that private too.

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

Your bots, password and settings stay the same. OSBot looks for new versions once a day. To ask right away, select your account, then **Check for updates**.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| It asks you to turn on an intent | Your blocks listen to something Discord protects. In the Developer Portal, open **Bot**, turn on the ones it names, and start the bot again. |
| "Discord did not accept the token" | Select **Reset Token** in the Developer Portal and paste the new one in **Settings**. |
| Commands don't appear | Press **Save** and check that the bot is **Online**. Then restart Discord with Ctrl+R. **Settings** lists the commands that are live, says why one was left out, and can send them again. |
| "Its commands are on hold" | This bot has commands from another program. Use a new bot, or replace them in **Settings**. |
| "Something went wrong." in Discord | Open **Runs** and select the run in red. |
| A channel isn't in the list | The bot can't see it. In Discord, give the bot's role **View Channel** there. |
| The bot is missing permissions | **Settings** lists them for each server. Open the **Invite** link there and pick the same server again. |
| A command doesn't show in a normal channel | See if **Settings** marks it **Age-restricted**. Discord only offers those in age-restricted channels. Turn it off on the start block. |
| "Something went wrong." | If you can manage the server, the bot tells you why, and only you see it. It's also under **Runs**, then **Failed**. |
| The bot can't give a role | In your server's settings, drag the bot's own role above that role. |
| A form doesn't open | It has to be the first answer, within 2 seconds. Move slow blocks after the form. |
| A button does nothing | Its ID has to be the same as in **Button clicked**. **Log** under **Runs** shows the ID that nothing handles. |
| "ffmpeg is not installed" | [Install it](#on-your-computer), then start OSBot again. |
| "is on the local network" | Links are kept away from your home network. For a **Web request** that you do want to send there, turn on **Allow home network**. |
| "This address isn't behind Cloudflare Access" | Only [Cloudflare](#cloudflare) is switched on. Open OSBot at the address you set up there. |
| Cloudflare lets you in, but OSBot asks for a sign-in | Sign in with your password, open **Sign-in settings**, and select **Use it**. |
| "uses this token already" | Two bots here can't share a token. Make another application in the Developer Portal. |
| You lost the password | See [Locked out](#locked-out). |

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
- **Not here yet:** recording in voice, collapsible sections and color pickers in layouts, and translated commands.

## License

OSBot is under the [GNU Affero General Public License, version 3](LICENSE). You can use, change and share it. If you share your own version, or let others use it over a network, you have to offer them its source code under the same license.

The logo's lettering is Hanken Grotesk, and the editor uses Atkinson Hyperlegible Next, under the [SIL Open Font License](web/public/fonts/LICENSE.txt). The logos of Cloudflare, Google and Discord belong to them, and OSBot isn't affiliated with or endorsed by them.
