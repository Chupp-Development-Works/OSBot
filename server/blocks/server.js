import { ActivityType, AutoModerationActionType, AutoModerationRuleEventType, AutoModerationRuleTriggerType, ChannelType, GuildScheduledEventEntityType, GuildScheduledEventPrivacyLevel, GuildScheduledEventStatus, OverwriteType, PermissionFlagsBits } from 'discord.js';
import * as P from '../public.js';
import { show } from '../template.js';

const A = (type, title, category, fields, run, more = {}) => ({ type, kind: 'action', category, title, fields, run, discord: true, ...more });
const who = { key: 'user', label: 'Member', kind: 'user', default: '{{user.id}}', required: true };
const chan = { key: 'channel', label: 'Channel', kind: 'channel', default: '{{channel.id}}', required: true };
const thread = { ...chan, of: 'thread', label: 'Thread' };
const role = { key: 'role', label: 'Role', kind: 'role', required: true };
const reason = { key: 'reason', label: 'Reason', kind: 'text' };
const why = (c) => (c.reason ? show(c.reason).slice(0, 512) : undefined);
const txt = (key, label, more) => ({ key, label, kind: 'text', ...more });
const need = { required: true };
const TYPES = { text: ChannelType.GuildText, voice: ChannelType.GuildVoice, category: ChannelType.GuildCategory, announcement: ChannelType.GuildAnnouncement, stage: ChannelType.GuildStageVoice, forum: ChannelType.GuildForum, media: ChannelType.GuildMedia };
const ARCHIVE = { '1 hour': 60, '1 day': 1440, '3 days': 4320, '1 week': 10080 };
const archive = { key: 'archive', label: 'Hide after', kind: 'select', options: Object.keys(ARCHIVE), default: '1 day' };
/** Unix seconds, a time object from "Date and time", or an ISO date. */
const when = (v) => { const n = Number(v?.unix ?? v); const d = Number.isFinite(n) && v !== '' ? new Date(n * 1000) : new Date(show(v)); if (isNaN(d)) throw new Error(`"${show(v)}" is not a time`); return d; };
const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));
const perms = (v) => show(v).split(/[\s,]+/).filter(Boolean).map((p) => { if (!(p in PermissionFlagsBits)) throw new Error(`"${p}" is not a Discord permission`); return p; });

const KEEP = 'leave as is'; const three = (key, label) => ({ key, label, kind: 'select', options: [KEEP, 'yes', 'no'], default: KEEP }); const said = (v) => (v === KEEP ? undefined : v === 'yes');
const VERIFY = ['nothing', 'a verified email', '5 minutes on Discord', '10 minutes in the server', 'a verified phone'];
const RANDOM = { key: 'random', label: 'Random color', kind: 'bool', default: false };
/** Any hue, but never so pale or dark that the name is hard to read. */
const anyColor = () => { const h = Math.random() * 360; const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.6 - 0.32 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return (f(0) << 16) | (f(8) << 8) | f(4); };
const painted = (c) => (c.random || c.color ? { colors: { primaryColor: c.random ? anyColor() : c.color } } : {});

export default [
  A('mem.addRole', 'Give role', 'Members', [who, role, reason], async (c, x) => { await (await x.member(c.user)).roles.add(await x.role(c.role), why(c)); }),
  A('mem.removeRole', 'Take role', 'Members', [who, role, reason], async (c, x) => { await (await x.member(c.user)).roles.remove(await x.role(c.role), why(c)); }),
  A('mem.toggleRole', 'Toggle role', 'Members', [who, role, reason], async (c, x) => { const m = await x.member(c.user); const r = await x.role(c.role); const has = m.roles.cache.has(r.id); await m.roles[has ? 'remove' : 'add'](r, why(c)); return { port: has ? 'taken' : 'given' }; }, { ports: ['given', 'taken'], dryPort: 'given' }),
  A('mem.timeout', 'Time out', 'Members', [who, { key: 'minutes', label: 'Minutes', kind: 'number', default: 10, required: true, help: '0 ends a timeout. The most is 40320 (28 days).' }, reason], async (c, x) => { await (await x.member(c.user)).timeout(c.minutes > 0 ? c.minutes * 6e4 : null, why(c)); }),
  A('mem.kick', 'Kick', 'Members', [who, reason], async (c, x) => { await (await x.member(c.user)).kick(why(c)); }),
  A('mem.ban', 'Ban', 'Members', [who, reason, { key: 'days', label: 'Delete how many days of messages', kind: 'number', default: 0 }], async (c, x) => { await (await x.guild()).members.ban(x.idOf(c.user), { reason: why(c), deleteMessageSeconds: Math.min(Math.max(c.days || 0, 0), 7) * 86400 }); }),
  A('mem.unban', 'Unban', 'Members', [{ ...who, label: 'User ID', default: '' }, reason], async (c, x) => { await (await x.guild()).members.unban(x.idOf(c.user), why(c)); }),
  A('mem.nick', 'Change nickname', 'Members', [who, txt('nick', 'Nickname', { help: 'Empty resets it.' }), reason], async (c, x) => { await (await x.member(c.user)).setNickname(show(c.nick) || null, why(c)); }),
  A('mem.get', 'Get member', 'Members', [who], async (c, x) => ({ result: P.member(await x.member(c.user)) }), { saveAs: 'found' }),
  A('mem.search', 'Find members by name', 'Members', [txt('query', 'Name starts with', need), { key: 'limit', label: 'How many', kind: 'number', default: 10 }], async (c, x) => ({ result: P.list(await (await x.guild()).members.search({ query: show(c.query), limit: Math.min(c.limit || 10, 100) }), P.member) }), { saveAs: 'members' }),
  A('mem.withRole', 'Get members with a role', 'Members', [role], async (c, x) => { const g = await x.guild(); await g.members.fetch(); return { result: P.list((await x.role(c.role)).members, P.member) }; }, { saveAs: 'members', intents: ['GuildMembers'] }),
  A('mem.bans', 'Get bans', 'Members', [], async (c, x) => ({ result: P.list(await (await x.guild()).bans.fetch({ limit: 1000 }), (b) => ({ user: P.user(b.user), reason: b.reason ?? null })) }), { saveAs: 'bans' }),

  A('role.create', 'Create role', 'Roles', [txt('name', 'Name', need), RANDOM, { key: 'color', label: 'Color', kind: 'color', show: { random: [false] } }, { key: 'hoist', label: 'Show separately', kind: 'bool' }, { key: 'mentionable', label: 'Anyone can mention it', kind: 'bool' }, txt('permissions', 'Permissions', { help: 'Discord names such as ManageMessages, separated by commas.' }), reason], async (c, x) => ({ result: P.role(await (await x.guild()).roles.create({ name: show(c.name), hoist: !!c.hoist, mentionable: !!c.mentionable, permissions: perms(c.permissions), ...painted(c), reason: why(c) })) }), { saveAs: 'role' }),
  A('role.edit', 'Change role', 'Roles', [role, txt('name', 'New name'), RANDOM, { key: 'color', label: 'Color', kind: 'color', show: { random: [false] } }, three('hoist', 'Show separately'), three('mentionable', 'Anyone can mention it'), txt('icon', 'Icon address, file or emoji', { help: 'Needs server boosts.' }), reason], async (c, x) => ({ result: P.role(await (await x.role(c.role)).edit({ ...given({ name: c.name, hoist: said(c.hoist), mentionable: said(c.mentionable) }), ...painted(c), ...(c.icon ? (/^\p{Extended_Pictographic}/u.test(show(c.icon)) ? { unicodeEmoji: show(c.icon) } : { icon: (await x.attachment(c.icon)).attachment }) : {}), reason: why(c) })) }), { saveAs: 'role' }),
  A('role.delete', 'Delete role', 'Roles', [role, reason], async (c, x) => { await (await x.role(c.role)).delete(why(c)); }),
  A('role.get', 'Get role', 'Roles', [role], async (c, x) => ({ result: P.role(await x.role(c.role)) }), { saveAs: 'role' }),

  A('chan.create', 'Create channel', 'Channels', [txt('name', 'Name', need), { key: 'type', label: 'Type', kind: 'select', options: Object.keys(TYPES), default: 'text' }, { key: 'category', label: 'In category', kind: 'channel', of: 'category' }, txt('topic', 'Topic'), { key: 'access', label: 'Private to', kind: 'list', help: 'Leave empty for a normal channel. Otherwise only these people and roles (and the bot) can see it.', item: [{ key: 'type', label: 'Kind', kind: 'select', options: ['member', 'role'], default: 'member' }, txt('id', 'Who')] }, reason], async (c, x) => {
    const g = await x.guild(); const view = ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'Connect', 'Speak'];
    const access = await Promise.all(c.access.map(async (a) => ({ type: a.type === 'role' ? OverwriteType.Role : OverwriteType.Member, id: a.type === 'role' ? (await x.role(a.id)).id : x.idOf(a.id), allow: view })));
    const topic = ['text', 'announcement', 'forum', 'media'].includes(c.type) && c.topic ? { topic: show(c.topic) } : {};
    return { result: P.channel(await g.channels.create({ name: show(c.name), type: TYPES[c.type], ...topic, ...(c.category ? { parent: (await x.channel(c.category)).id } : {}), reason: why(c), ...(access.length ? { permissionOverwrites: [{ type: OverwriteType.Role, id: g.id, deny: ['ViewChannel'] }, { type: OverwriteType.Member, id: x.client.user.id, allow: view }, ...access] } : {}) })) };
  }, { saveAs: 'new_channel' }),
  A('chan.edit', 'Change channel', 'Channels', [chan, txt('name', 'New name'), txt('topic', 'Topic'), { key: 'slowmode', label: 'Slow mode (seconds)', kind: 'number' }, { key: 'category', label: 'Move to category', kind: 'channel', of: 'category' }, { key: 'limit', label: 'Voice user limit', kind: 'number' }, reason], async (c, x) => ({ result: P.channel(await (await x.channel(c.channel)).edit({ ...given({ name: c.name, topic: c.topic, rateLimitPerUser: c.slowmode, userLimit: c.limit }), ...(c.category ? { parent: (await x.channel(c.category)).id } : {}), reason: why(c) })) }), { saveAs: 'changed' }),
  A('chan.delete', 'Delete channel', 'Channels', [chan, reason], async (c, x) => { await (await x.channel(c.channel)).delete(why(c)); }),
  A('chan.clone', 'Copy channel', 'Channels', [chan, txt('name', 'Name')], async (c, x) => ({ result: P.channel(await (await x.channel(c.channel)).clone(given({ name: c.name }))) }), { saveAs: 'new_channel' }),
  A('chan.permission', 'Set channel permission', 'Channels', [chan, { key: 'type', label: 'For a', kind: 'select', options: ['role', 'member', 'everyone'], default: 'role' }, txt('id', 'Which one', { show: { type: ['role', 'member'] } }), txt('permissions', 'Permissions', { required: true, default: 'ViewChannel, SendMessages' }), { key: 'to', label: 'Set to', kind: 'select', options: ['allow', 'deny', 'default'], default: 'allow' }, reason], async (c, x) => {
    const target = c.type === 'everyone' ? (await x.guild()).id : c.type === 'role' ? (await x.role(c.id)).id : x.idOf(c.id);
    await (await x.channel(c.channel)).permissionOverwrites.edit(target, Object.fromEntries(perms(c.permissions).map((p) => [p, { allow: true, deny: false, default: null }[c.to]])), { reason: why(c), type: c.type === 'member' ? OverwriteType.Member : OverwriteType.Role });
  }),
  A('chan.get', 'Get channel', 'Channels', [chan], async (c, x) => ({ result: P.channel(await x.channel(c.channel)) }), { saveAs: 'found' }),
  A('chan.list', 'Get all channels', 'Channels', [], async (c, x) => ({ result: P.list((await (await x.guild()).channels.fetch()).filter(Boolean), P.channel) }), { saveAs: 'channels' }),
  A('chan.invite', 'Create invite', 'Channels', [chan, { key: 'hours', label: 'Valid for hours', kind: 'number', default: 24, help: '0 never expires.' }, { key: 'uses', label: 'Maximum uses', kind: 'number', default: 0 }, reason], async (c, x) => ({ result: P.invite(await (await x.channel(c.channel)).createInvite({ maxAge: Math.round((c.hours || 0) * 3600), maxUses: c.uses || 0, unique: true, reason: why(c) })) }), { saveAs: 'invite' }),
  A('chan.invites', 'Get invites', 'Channels', [], async (c, x) => ({ result: P.list(await (await x.guild()).invites.fetch(), P.invite) }), { saveAs: 'invites' }),
  A('chan.deleteInvite', 'Delete invite', 'Channels', [txt('code', 'Code', need)], async (c, x) => { await (await x.guild()).invites.delete(show(c.code).split('/').at(-1)); }),

  A('thread.create', 'Create thread', 'Threads', [chan, txt('name', 'Name', need), txt('message', 'Start from message ID'), { key: 'private', label: 'Private', kind: 'bool' }, archive, reason], async (c, x) => {
    const base = { name: show(c.name).slice(0, 100), autoArchiveDuration: ARCHIVE[c.archive], reason: why(c) };
    const t = c.message ? await (await x.message(c.channel, c.message)).startThread(base) : await (await x.channel(c.channel)).threads.create({ ...base, type: c.private ? ChannelType.PrivateThread : ChannelType.PublicThread });
    return { result: P.channel(t) };
  }, { saveAs: 'thread' }),
  A('thread.post', 'Create forum post', 'Threads', [{ ...chan, of: 'forum', label: 'Forum', default: '' }, txt('name', 'Title', need), { key: 'content', label: 'Message', kind: 'area', required: true }, txt('tags', 'Tags, separated by commas'), archive], async (c, x) => {
    const f = await x.channel(c.channel); if (!f.availableTags) throw new Error('That channel is not a forum');
    const tags = show(c.tags).split(',').map((s) => s.trim()).filter(Boolean).map((n) => { const t = f.availableTags.find((y) => y.id === n || y.name.toLowerCase() === n.toLowerCase()); if (!t) throw new Error(`The forum has no tag "${n}"`); return t.id; });
    return { result: P.channel(await f.threads.create({ name: show(c.name).slice(0, 100), message: { content: show(c.content), allowedMentions: { parse: ['users'] } }, appliedTags: tags, autoArchiveDuration: ARCHIVE[c.archive] })) };
  }, { saveAs: 'thread' }),
  A('thread.edit', 'Change thread', 'Threads', [thread, txt('name', 'New name'), { key: 'state', label: 'State', kind: 'select', options: ['leave as is', 'archive', 'reopen', 'lock', 'unlock', 'archive and lock'], default: 'leave as is' }, { key: 'slowmode', label: 'Slow mode (seconds)', kind: 'number' }, { ...archive, options: [KEEP, ...Object.keys(ARCHIVE)], default: KEEP }, reason], async (c, x) => {
    const t = await x.channel(c.channel); if (!t.isThread()) throw new Error('That channel is not a thread');
    const state = { archive: { archived: true }, reopen: { archived: false }, lock: { locked: true }, unlock: { locked: false }, 'archive and lock': { archived: true, locked: true } }[c.state] ?? {};
    await t.edit({ ...given({ name: c.name, rateLimitPerUser: c.slowmode, autoArchiveDuration: ARCHIVE[c.archive] }), ...state, reason: why(c) });
  }),
  A('thread.add', 'Add to thread', 'Threads', [thread, who], async (c, x) => { await (await x.channel(c.channel)).members.add(x.idOf(c.user)); }),
  A('thread.remove', 'Remove from thread', 'Threads', [thread, who], async (c, x) => { await (await x.channel(c.channel)).members.remove(x.idOf(c.user)); }),
  A('thread.join', 'Bot joins thread', 'Threads', [thread], async (c, x) => { await (await x.channel(c.channel)).join(); }),
  A('thread.leave', 'Bot leaves thread', 'Threads', [thread], async (c, x) => { await (await x.channel(c.channel)).leave(); }),

  A('srv.get', 'Get server', 'Server', [], async (c, x) => ({ result: P.server(await x.guild()) }), { saveAs: 'info' }),
  A('srv.edit', 'Change server', 'Server', [txt('name', 'New name'), txt('icon', 'Icon address or file'), txt('banner', 'Banner address or file'), txt('description', 'Description'), { key: 'verify', label: 'New members need', kind: 'select', options: [KEEP, ...VERIFY], default: KEEP }, { key: 'notify', label: 'Notifications by default', kind: 'select', options: [KEEP, 'all messages', 'only mentions'], default: KEEP }, { key: 'filter', label: 'Check pictures and videos', kind: 'select', options: [KEEP, 'nobody', 'people without a role', 'everyone'], default: KEEP }, { key: 'system', label: 'Channel for system messages', kind: 'channel', of: 'message' }, { key: 'rules', label: 'Rules channel', kind: 'channel', of: 'message' }, { key: 'afk', label: 'AFK channel', kind: 'channel', of: 'voice' }, reason], async (c, x) => {
    const at = async (v) => (v ? (await x.channel(v)).id : undefined); const pick = (v, l) => (v === KEEP ? undefined : l.indexOf(v)); const pic = async (v) => (v ? (await x.attachment(v)).attachment : undefined);
    await (await x.guild()).edit({ ...given({ name: c.name, description: c.description, verificationLevel: pick(c.verify, VERIFY), defaultMessageNotifications: pick(c.notify, ['all messages', 'only mentions']), explicitContentFilter: pick(c.filter, ['nobody', 'people without a role', 'everyone']), systemChannel: await at(c.system), rulesChannel: await at(c.rules), afkChannel: await at(c.afk), icon: await pic(c.icon), banner: await pic(c.banner) }), reason: why(c) });
  }),
  A('srv.audit', 'Get audit log', 'Server', [{ key: 'limit', label: 'How many', kind: 'number', default: 10 }], async (c, x) => ({ result: P.list((await (await x.guild()).fetchAuditLogs({ limit: Math.min(c.limit || 10, 100) })).entries, P.audit) }), { saveAs: 'entries' }),
  A('srv.leave', 'Bot leaves server', 'Server', [], async (c, x) => { await (await x.guild()).leave(); }),
  A('emoji.create', 'Add emoji', 'Server', [txt('name', 'Name', need), txt('image', 'Image address or file', need), reason], async (c, x) => ({ result: P.emoji(await (await x.guild()).emojis.create({ name: show(c.name), attachment: (await x.attachment(c.image)).attachment, reason: why(c) })) }), { saveAs: 'emoji' }),
  A('emoji.list', 'Get emojis', 'Server', [], async (c, x) => ({ result: P.list(await (await x.guild()).emojis.fetch(), P.emoji) }), { saveAs: 'emojis' }),
  A('emoji.delete', 'Delete emoji', 'Server', [txt('emoji', 'Emoji ID', need), reason], async (c, x) => { await (await x.guild()).emojis.delete(show(c.emoji).match(/\d{15,}/)?.[0] ?? show(c.emoji), why(c)); }),
  A('sticker.create', 'Add sticker', 'Server', [txt('name', 'Name', need), txt('image', 'Image address or file', need), txt('tags', 'Related emoji', { default: '⭐', required: true }), txt('description', 'Description')], async (c, x) => ({ result: P.sticker(await (await x.guild()).stickers.create({ name: show(c.name), file: await x.attachment(c.image), tags: show(c.tags), description: show(c.description) || null })) }), { saveAs: 'sticker' }),
  A('sticker.delete', 'Delete sticker', 'Server', [txt('sticker', 'Sticker ID', need)], async (c, x) => { await (await x.guild()).stickers.delete(show(c.sticker)); }),
  A('hook.list', 'Get webhooks', 'Server', [], async (c, x) => ({ result: P.list(await (await x.guild()).fetchWebhooks(), P.webhook) }), { saveAs: 'webhooks' }),
  A('event.create', 'Schedule event', 'Server', [txt('name', 'Name', need), { key: 'description', label: 'Description', kind: 'area' }, txt('starts', 'Starts', { required: true, help: 'From a "Date and time" block, or 2027-01-31T19:00.' }), txt('ends', 'Ends', { help: 'Needed when it is not in a voice channel.' }), { key: 'channel', label: 'Voice channel', kind: 'channel', of: 'voice' }, txt('place', 'Or a place')], async (c, x) => {
    const ch = c.channel ? await x.channel(c.channel) : null;
    if (!ch && (!c.place || !c.ends)) throw new Error('Pick a voice channel, or give both a place and an end time');
    return { result: P.event(await (await x.guild()).scheduledEvents.create({ name: show(c.name), description: show(c.description), scheduledStartTime: when(c.starts), ...(c.ends ? { scheduledEndTime: when(c.ends) } : {}), privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly, ...(ch ? { entityType: ch.type === ChannelType.GuildStageVoice ? GuildScheduledEventEntityType.StageInstance : GuildScheduledEventEntityType.Voice, channel: ch.id } : { entityType: GuildScheduledEventEntityType.External, entityMetadata: { location: show(c.place) } }) })) };
  }, { saveAs: 'event' }),
  A('event.status', 'Start, end or cancel event', 'Server', [txt('event', 'Event ID', { required: true, default: '{{event.id}}' }), { key: 'to', label: 'Do', kind: 'select', options: ['start', 'end', 'cancel'], default: 'start' }], async (c, x) => { const e = await (await x.guild()).scheduledEvents.fetch(show(c.event)); await e.setStatus({ start: GuildScheduledEventStatus.Active, end: GuildScheduledEventStatus.Completed, cancel: GuildScheduledEventStatus.Canceled }[c.to]); }),
  A('event.delete', 'Delete event', 'Server', [txt('event', 'Event ID', { required: true, default: '{{event.id}}' })], async (c, x) => { await (await x.guild()).scheduledEvents.delete(show(c.event)); }),
  A('event.list', 'Get events', 'Server', [], async (c, x) => ({ result: P.list(await (await x.guild()).scheduledEvents.fetch(), P.event) }), { saveAs: 'events' }),
  A('automod.create', 'Add AutoMod word rule', 'Server', [txt('name', 'Name', need), { key: 'words', label: 'Blocked words, one per line', kind: 'area', required: true }, { key: 'log', label: 'Alert in channel', kind: 'channel', of: 'message' }], async (c, x) => ({ result: P.rule(await (await x.guild()).autoModerationRules.create({ name: show(c.name), enabled: true, eventType: AutoModerationRuleEventType.MessageSend, triggerType: AutoModerationRuleTriggerType.Keyword, triggerMetadata: { keywordFilter: show(c.words).split('\n').map((s) => s.trim()).filter(Boolean) }, actions: [{ type: AutoModerationActionType.BlockMessage }, ...(c.log ? [{ type: AutoModerationActionType.SendAlertMessage, metadata: { channel: (await x.channel(c.log)).id } }] : [])] })) }), { saveAs: 'rule' }),
  A('automod.delete', 'Delete AutoMod rule', 'Server', [txt('rule', 'Rule ID', need)], async (c, x) => { await (await x.guild()).autoModerationRules.delete(show(c.rule)); }),

  A('bot.presence', 'Set bot status', 'Bot', [{ key: 'status', label: 'Status', kind: 'select', options: ['online', 'idle', 'dnd', 'invisible'], default: 'online' }, { key: 'type', label: 'Activity', kind: 'select', options: ['Playing', 'Watching', 'Listening', 'Competing', 'Custom'], default: 'Playing' }, txt('text', 'Text')], async (c, x) => { x.client.user.setPresence({ status: c.status, activities: c.text ? [c.type === 'Custom' ? { name: 'Custom', state: show(c.text), type: ActivityType.Custom } : { name: show(c.text), type: ActivityType[c.type] }] : [] }); }),
  A('bot.profile', 'Change bot profile', 'Bot', [txt('name', 'New username'), txt('avatar', 'Avatar address or file')], async (c, x) => { await x.client.user.edit({ ...given({ username: c.name }), ...(c.avatar ? { avatar: (await x.attachment(c.avatar)).attachment } : {}) }); }, { help: 'Discord allows only a few changes an hour.' }),
  A('bot.servers', "Get the bot's servers", 'Bot', [], async (c, x) => ({ result: P.list(x.client.guilds.cache, P.server) }), { saveAs: 'servers' }),
];
