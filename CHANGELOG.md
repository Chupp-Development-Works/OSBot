# Changes

## 0.7.0

- Every page has an address of its own, such as `/bots/main/flow/tickets`. Refresh, Back and links go to the right one.
- New page tabs: drag them into order, double-click to rename, and duplicate, link to, move or delete a page from the arrow. A dot marks a page with unsaved changes, and a red mark one with a block that needs fixing.

## 0.6.1

- **If role exists**: checks for a role by name, which can hold variables, and leaves by true or false.
- **Variables** says so when a block isn't joined to a start yet, so it has no command values to show.

## 0.6.0

- **Webhook received**: other apps can start a flow by posting to an address of its own. Whatever they send shows up in **Variables**.
- **On a schedule** has every day, certain days, every month and once, with a time zone. It shows the next times it runs.
- **Function** can ask for things and have several ways out, such as yes and no. Each one becomes a block of its own under **Logic**.
- **Run function later** plans a run, for example for a reminder. It still happens when OSBot restarts in between. **Cancel a planned run** takes it back.
- A command's option is a value by its own name: an option called `lynchar` is `{{lynchar.name}}`, only in that command. The longer forms still work.
- "Every so many minutes" keeps its rhythm after a save or a restart.
- After something too large was refused, the next request could hang for a few seconds.

## 0.5.0

- **Variables** opens a library next to the form. Search it, or pick a kind: command, people, messages, channels, results, saved data. Typing `{{` in a field opens it too.
- A command's values are named after it. In `/lynch` you can use `{{lynch.name}}` and `{{lynch.mention}}` for whoever was picked, and only blocks after `/lynch` list them. `{{options...}}` still works.
- **First person mentioned** in a message, as `{{message.mentioned.mention}}`. The `person` filter gets the first mention out of any text.
- Saved data works in any field, such as `{{saved.member.xp}}`, without a **Get value** block. So do `{{bot.name}}` and `{{now}}`.
- **Create role** and **Change role** can use a random color.

## 0.4.0

- The invite link now asks for everything your blocks need. Before, polls, pins, events, voice status, the audit log and new emoji were refused by Discord. Settings lists what the bot is missing in each server: open the invite link again to add it.
- When a command fails, people who can manage the server see the reason. Everyone else still sees "Something went wrong."
- Errors about permissions name the one that's missing.
- Settings marks commands that are age-restricted or also work in DMs.
- 38 new blocks: search messages, poll votes, role order and permissions, webhooks, archived threads, forum tags, soundboard sounds, AutoMod changes, the welcome screen, pausing invites, server templates, purchases and more.
- **Change server**, **Change role** and **Change thread** can set more.

## 0.3.3

- A new logo: a nut with eyes.

## 0.3.2

- Point at a wire, or tap it on a phone, to get an X that deletes it.

## 0.3.1

- **Play audio** and **Speak text** wait until people in the channel can hear the bot. Before, the start of a sound was lost while Discord set up its encryption, and a short one was lost completely.
- They fail with the reason when a sound can't play, instead of carrying on in silence. That includes links to web pages such as YouTube, a missing Speak permission, and a bot that someone muted.
- On a stage, the bot becomes a speaker by itself if it may.

## 0.3.0

- A new look for the whole manager, with a menu on the left. On a phone it's at the bottom.
- Data, Runs and Settings each have a page of their own, so the flow has more room.
- **Restart**, next to **Start** and **Stop**, on every bot's card and inside the bot.
- Bot cards show how many flows ran since the start, and how many failed.
- Blocks have icons, and there are buttons for undo and redo.
- A run shows every step with what went in and came out. You can look at only the failed ones.

## 0.2.3

- Bots that were running come back by themselves after an update or a restart.
- After each save, OSBot says how many commands are live in Discord. Settings lists them, and can send them again.
- One command that Discord doesn't accept no longer holds back the others, and you see which one it is and why.
- Capital letters in a command's name work. Discord shows them in lower case.

## 0.2.2

- Pick channels, roles and people by name, grouped by server and category. Each block only lists what fits it.
- Channels that the bot can't see are left out.

## 0.2.1

- Naming a page, deleting things and leaving with unsaved changes are now asked in OSBot itself, not in pop-ups from your browser.
- The Back button no longer drops unsaved changes.
- New dropdowns for your account, your bots and what people may do.

## 0.2.0

- Your bots have a page of their own. Start, stop, copy and delete them there, and put deleted ones back.
- Sign in with Cloudflare, Google, Discord or a password. Each has its own switch in Sign-in settings.
- Invite people by email address, and choose who manages everything.
- Your account is at the top right, with a picture of how you signed in.
- OSBot tells you when there's a new version.

## 0.1.0

- The first version.
