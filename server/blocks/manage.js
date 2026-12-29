// Less common server work: everything discord.js can do that the other files leave out.
import { AutoModerationActionType, AutoModerationRuleTriggerType, SortOrderType } from 'discord.js';
import * as P from '../public.js';
import { show } from '../template.js';

const A = (type, title, category, fields, run, more = {}) => ({ type, kind: 'action', category, title, fields, run, discord: true, ...more });
const txt = (key, label, more) => ({ key, label, kind: 'text', ...more }); const num = (key, label, more) => ({ key, label, kind: 'number', ...more }); const need = { required: true };
const chan = { key: 'channel', label: 'Channel', kind: 'channel', default: '{{channel.id}}', required: true }; const msgs = { ...chan, of: 'message' };
const msgId = txt('message', 'Message', { default: '{{message.id}}', required: true }); const role = { key: 'role', label: 'Role', kind: 'role', required: true };
const reason = txt('reason', 'Reason'); const why = (c) => (c.reason ? show(c.reason).slice(0, 512) : undefined);
const eventId = txt('event', 'Event ID', { required: true, default: '{{event.id}}' });
const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));
const most = (n, top) => Math.min(Math.max(n || 1, 1), top);
const when = (v) => { const n = Number(v?.unix ?? v); const d = Number.isFinite(n) && v !== '' ? new Date(n * 1000) : new Date(show(v)); if (isNaN(d)) throw new Error(`"${show(v)}" is not a time`); return d; };
const lines = (v) => (Array.isArray(v) ? v.map((x) => show(x?.id ?? x)) : show(v).split(/[\n,]+/)).map((s) => s.trim()).filter(Boolean);
const emojiId = (v) => show(v).match(/\d{15,}/)?.[0] ?? show(v);
const sharp = (r, what, id) => { if (!r) throw new Error(`There is no ${what} "${show(id)}"`); return r; };

export default [
  A('msg.pins', 'Get pinned messages', 'Messages', [msgs], async (c, x) => ({ result: (await (await x.channel(c.channel)).messages.fetchPins()).items.map((i) => P.message(i.message)) }), { saveAs: 'messages' }),
  A('msg.voters', 'Get poll votes', 'Messages', [msgs, msgId], async (c, x) => {
    const m = await x.message(c.channel, c.message); if (!m.poll) throw new Error('That message is not a poll');
    const out = []; for (const a of m.poll.answers.values()) out.push({ answer: a.text, votes: a.voteCount, users: P.list(await a.fetchVoters({ limit: 100 }), P.user) }); return { result: out };
  }, { saveAs: 'votes' }),
  A('msg.search', 'Search messages', 'Messages', [txt('text', 'Contains'), { key: 'user', label: 'From', kind: 'user' }, { ...msgs, default: '', required: false, label: 'Only in', none: 'Any channel' }, num('limit', 'How many', { default: 10 })], async (c, x) => {
    if (!c.text && !c.user && !c.channel) throw new Error('Fill in at least one thing to look for');
    return { result: P.list((await (await x.guild()).searchMessages({ ...given({ content: show(c.text) }), ...(c.user ? { authorIds: [x.idOf(c.user)] } : {}), ...(c.channel ? { channelIds: [(await x.channel(c.channel)).id] } : {}), limit: most(c.limit, 25) })).messages, P.message) };
  }, { saveAs: 'messages', intents: ['MessageContent'], help: 'The newest first, 25 at most.' }),
  A('msg.embeds', 'Hide link previews', 'Messages', [msgs, msgId], async (c, x) => { await (await x.message(c.channel, c.message)).suppressEmbeds(true); }),
  A('msg.follow', 'Follow announcement channel', 'Messages', [{ ...chan, of: 'message', label: 'Announcement channel', default: '' }, { ...msgs, key: 'to', label: 'Post in' }, reason], async (c, x) => { const ch = await x.channel(c.channel); if (!ch.addFollower) throw new Error('That is not an announcement channel'); await ch.addFollower((await x.channel(c.to)).id, why(c)); }),

  A('user.get', 'Get user', 'Members', [{ key: 'user', label: 'User', kind: 'user', default: '{{user.id}}', required: true }], async (c, x) => { const u = await x.client.users.fetch(x.idOf(c.user), { force: true }); return { result: { ...P.user(u), banner: u.bannerURL({ size: 1024 }) ?? null, color: u.hexAccentColor ?? null } }; }, { saveAs: 'found', help: 'Works for people outside the server too.' }),
  A('mem.banMany', 'Ban many', 'Members', [{ key: 'users', label: 'User IDs, one per line', kind: 'area', required: true }, num('days', 'Delete how many days of messages', { default: 0 }), reason], async (c, x) => { const ids = lines(c.users).map((u) => x.idOf(u)); if (ids.length > 200) throw new Error('Discord takes 200 people at a time'); const r = await (await x.guild()).members.bulkBan(ids, { reason: why(c), deleteMessageSeconds: Math.min(Math.max(c.days || 0, 0), 7) * 86400 }); return { result: { banned: [...r.bannedUsers], failed: [...r.failedUsers] } }; }, { saveAs: 'result' }),
  A('mem.prune', 'Remove inactive members', 'Members', [num('days', 'Not seen for days', { default: 30, required: true }), { key: 'count', label: 'Do', kind: 'select', options: ['only count them', 'remove them'], default: 'only count them' }, reason], async (c, x) => ({ result: await (await x.guild()).members.prune({ days: most(c.days, 30), dry: c.count !== 'remove them', reason: why(c) }) }), { saveAs: 'pruned', help: 'Only people without a role.' }),

  A('role.list', 'Get all roles', 'Roles', [], async (c, x) => { const g = await x.guild(); const n = await g.roles.fetchMemberCounts(); return { result: P.list((await g.roles.fetch()).sort((a, b) => b.position - a.position), (r) => ({ ...P.role(r), member_count: n.get(r.id) ?? 0 })) }; }, { saveAs: 'roles' }),
  A('role.move', 'Move role', 'Roles', [role, num('position', 'Position, 1 is the lowest', need), reason], async (c, x) => { await (await x.role(c.role)).setPosition(c.position, { reason: why(c) }); }),
  A('role.permissions', 'Set role permissions', 'Roles', [role, txt('permissions', 'Permissions', { required: true, help: 'Discord names such as ManageMessages, separated by commas.' }), { key: 'to', label: 'Do', kind: 'select', options: ['add', 'remove', 'replace all'], default: 'add' }, reason], async (c, x) => {
    const r = await x.role(c.role); const names = show(c.permissions).split(/[\s,]+/).filter(Boolean); try { await r.setPermissions(c.to === 'add' ? r.permissions.add(names) : c.to === 'remove' ? r.permissions.remove(names) : names, why(c)); } catch (e) { if (e.code === 'BitFieldInvalid') throw new Error(`One of these is not a Discord permission: ${names.join(', ')}`); throw e; }
  }),

  A('chan.move', 'Move channel', 'Channels', [chan, num('position', 'Position, 0 is the top', need), reason], async (c, x) => { await (await x.channel(c.channel)).setPosition(c.position, { reason: why(c) }); }),
  A('hook.create', 'Create webhook', 'Channels', [msgs, txt('name', 'Name', need), txt('avatar', 'Avatar address or file'), reason], async (c, x) => { const w = await (await x.channel(c.channel)).createWebhook({ name: show(c.name), ...(c.avatar ? { avatar: (await x.attachment(c.avatar)).attachment } : {}), reason: why(c) }); return { result: { ...P.webhook(w), url: w.url } }; }, { saveAs: 'webhook', help: 'Anyone with {{webhook.url}} can post there, so keep it private.' }),
  A('hook.delete', 'Delete webhook', 'Channels', [txt('webhook', 'Webhook ID', need), reason], async (c, x) => { await x.client.deleteWebhook(emojiId(c.webhook), { reason: why(c) }); }),
  A('thread.list', 'Get open threads', 'Threads', [], async (c, x) => ({ result: P.list((await (await x.guild()).channels.fetchActiveThreads()).threads, P.channel) }), { saveAs: 'threads' }),
  A('thread.archived', 'Get archived threads', 'Threads', [{ ...chan, label: 'In channel' }, num('limit', 'How many', { default: 25 })], async (c, x) => { const ch = await x.channel(c.channel); if (!ch.threads) throw new Error('That channel has no threads'); return { result: P.list((await ch.threads.fetchArchived({ limit: most(c.limit, 100) })).threads, P.channel) }; }, { saveAs: 'threads' }),
  A('thread.tags', 'Set post tags', 'Threads', [{ ...chan, of: 'thread', label: 'Forum post' }, txt('tags', 'Tags, separated by commas', { help: 'Empty removes them all.' }), reason], async (c, x) => {
    const t = await x.channel(c.channel); const all = t.parent?.availableTags; if (!all) throw new Error('That is not a forum post');
    await t.setAppliedTags(lines(c.tags).map((n) => sharp(all.find((y) => y.id === n || y.name.toLowerCase() === n.toLowerCase()), 'tag', n).id), why(c));
  }),
  A('forum.sort', 'Change forum', 'Threads', [{ ...chan, of: 'forum', label: 'Forum', default: '' }, txt('tags', 'Tags, separated by commas', { help: 'Tags that are already there stay as they are.' }), { key: 'sort', label: 'Sort by', kind: 'select', options: ['leave as is', 'latest activity', 'newest'], default: 'leave as is' }, reason], async (c, x) => {
    const f = await x.channel(c.channel); if (!f.availableTags) throw new Error('That channel is not a forum');
    if (c.tags) await f.setAvailableTags(lines(c.tags).map((n) => f.availableTags.find((t) => t.name.toLowerCase() === n.toLowerCase()) ?? { name: n }), why(c));
    if (c.sort !== 'leave as is') await f.setDefaultSortOrder(c.sort === 'newest' ? SortOrderType.CreationDate : SortOrderType.LatestActivity, why(c));
  }),

  A('emoji.edit', 'Rename emoji', 'Server', [txt('emoji', 'Emoji', need), txt('name', 'New name', need), reason], async (c, x) => ({ result: P.emoji(await (await x.guild()).emojis.edit(emojiId(c.emoji), { name: show(c.name), reason: why(c) })) }), { saveAs: 'emoji' }),
  A('sticker.list', 'Get stickers', 'Server', [], async (c, x) => ({ result: P.list(await (await x.guild()).stickers.fetch(), P.sticker) }), { saveAs: 'stickers' }),
  A('sticker.edit', 'Change sticker', 'Server', [txt('sticker', 'Sticker ID', need), txt('name', 'New name'), txt('description', 'Description'), txt('tags', 'Related emoji'), reason], async (c, x) => ({ result: P.sticker(await (await x.guild()).stickers.edit(show(c.sticker), { ...given({ name: c.name, description: c.description, tags: c.tags }), reason: why(c) })) }), { saveAs: 'sticker' }),
  A('sound.create', 'Add soundboard sound', 'Server', [txt('name', 'Name', need), txt('file', 'Address or file name', { required: true, help: 'An mp3 or ogg, 512 KB and 5.2 seconds at most.' }), num('volume', 'Volume in percent', { default: 100 }), txt('emoji', 'Emoji'), reason], async (c, x) => {
    const f = await x.attachment(c.file); return { result: P.sound(await (await x.guild()).soundboardSounds.create({ name: show(c.name), file: f.attachment, contentType: /\.ogg$/i.test(f.name) ? 'audio/ogg' : 'audio/mpeg', volume: Math.min(Math.max(c.volume ?? 100, 0), 100) / 100, ...(c.emoji ? { emojiName: show(c.emoji) } : {}), reason: why(c) })) };
  }, { saveAs: 'sound' }),
  A('sound.delete', 'Delete soundboard sound', 'Server', [txt('sound', 'Sound name or ID', need), reason], async (c, x) => { const g = await x.guild(); const n = show(c.sound).toLowerCase(); const s = sharp((await g.soundboardSounds.fetch()).find((y) => y.soundId === n || y.name.toLowerCase() === n), 'sound', c.sound); await g.soundboardSounds.delete(s.soundId, why(c)); }),
  A('event.edit', 'Change event', 'Server', [eventId, txt('name', 'New name'), { key: 'description', label: 'Description', kind: 'area' }, txt('starts', 'Starts'), txt('ends', 'Ends'), txt('image', 'Cover address or file'), reason], async (c, x) => ({ result: P.event(await (await x.guild()).scheduledEvents.edit(show(c.event), { ...given({ name: c.name, description: c.description }), ...(c.starts ? { scheduledStartTime: when(c.starts) } : {}), ...(c.ends ? { scheduledEndTime: when(c.ends) } : {}), ...(c.image ? { image: (await x.attachment(c.image)).attachment } : {}), reason: why(c) })) }), { saveAs: 'event' }),
  A('event.people', 'Get who is interested', 'Server', [eventId], async (c, x) => ({ result: P.list(await (await x.guild()).scheduledEvents.fetchSubscribers(show(c.event), { limit: 100 }), (s) => P.user(s.user)) }), { saveAs: 'members' }),
  A('automod.list', 'Get AutoMod rules', 'Server', [], async (c, x) => ({ result: P.list(await (await x.guild()).autoModerationRules.fetch(), P.rule) }), { saveAs: 'rules' }),
  A('automod.edit', 'Change AutoMod rule', 'Server', [txt('rule', 'Rule name or ID', need), { key: 'state', label: 'Turn it', kind: 'select', options: ['leave as is', 'on', 'off'], default: 'leave as is' }, { key: 'add', label: 'Block these words too, one per line', kind: 'area' }, { key: 'remove', label: 'Stop blocking, one per line', kind: 'area' }, num('timeout', 'Also time out for minutes', { help: 'Only for word and mention rules.' }), reason], async (c, x) => {
    const n = show(c.rule); const r = sharp((await (await x.guild()).autoModerationRules.fetch()).find((y) => y.id === n || y.name.toLowerCase() === n.toLowerCase()), 'AutoMod rule', n); const add = lines(c.add); const gone = new Set(lines(c.remove)); const out = { reason: why(c) };
    if (c.state !== 'leave as is') out.enabled = c.state === 'on';
    if (add.length || gone.size) { if (r.triggerType !== AutoModerationRuleTriggerType.Keyword) throw new Error('Only a word rule has a word list'); out.triggerMetadata = { ...r.triggerMetadata, keywordFilter: [...new Set([...r.triggerMetadata.keywordFilter, ...add])].filter((w) => !gone.has(w)) }; }
    if (c.timeout) out.actions = [...r.actions.filter((a) => a.type !== AutoModerationActionType.Timeout), { type: AutoModerationActionType.Timeout, metadata: { durationSeconds: Math.min(c.timeout, 40320) * 60 } }].map((a) => ({ type: a.type, metadata: { ...given({ channel: a.metadata?.channelId, durationSeconds: a.metadata?.durationSeconds ?? undefined, customMessage: a.metadata?.customMessage ?? undefined }) } }));
    return { result: P.rule(await r.edit(out)) };
  }, { saveAs: 'rule' }),
  A('srv.welcome', 'Set welcome screen', 'Server', [{ key: 'on', label: 'Show it', kind: 'bool', default: true }, txt('text', 'Server description'), { key: 'channels', label: 'Channels', kind: 'list', item: [{ key: 'channel', label: 'Channel', kind: 'channel' }, txt('description', 'What to do there'), txt('emoji', 'Emoji')] }], async (c, x) => {
    if (c.channels.length > 5) throw new Error('A welcome screen has room for 5 channels');
    await (await x.guild()).editWelcomeScreen({ enabled: c.on, ...(c.text ? { description: show(c.text) } : {}), ...(c.channels.length ? { welcomeChannels: await Promise.all(c.channels.map(async (w) => ({ channel: (await x.channel(w.channel)).id, description: show(w.description), ...(w.emoji ? { emoji: show(w.emoji) } : {}) }))) } : {}) });
  }, { help: 'For community servers.' }),
  A('srv.pause', 'Pause invites and DMs', 'Server', [num('invites', 'Stop invites for hours', { default: 1, help: '0 lets them through again. 24 at most.' }), num('dms', 'Stop DMs between members for hours', { default: 0 })], async (c, x) => { const till = (h) => (h > 0 ? new Date(Date.now() + Math.min(h, 24) * 36e5) : null); await (await x.guild()).setIncidentActions({ invitesDisabledUntil: till(c.invites), dmsDisabledUntil: till(c.dms) }); }, { help: 'For a raid.' }),
  A('srv.newTemplate', 'Create server template', 'Server', [txt('name', 'Name', need), txt('description', 'Description')], async (c, x) => ({ result: P.template(await (await x.guild()).createTemplate(show(c.name), show(c.description))) }), { saveAs: 'template' }),
  A('srv.templates', 'Get server templates', 'Server', [], async (c, x) => ({ result: P.list(await (await x.guild()).fetchTemplates(), P.template) }), { saveAs: 'templates' }),
  A('srv.integrations', 'Get integrations', 'Server', [], async (c, x) => ({ result: P.list(await (await x.guild()).fetchIntegrations(), (i) => ({ id: i.id, name: i.name, type: i.type, enabled: i.enabled })) }), { saveAs: 'integrations' }),

  A('stage.topic', 'Change stage topic', 'Voice', [{ ...chan, of: 'stage', label: 'Stage channel', default: '' }, txt('topic', 'Topic', need)], async (c, x) => ({ result: P.stage(await (await x.guild()).stageInstances.edit((await x.channel(c.channel)).id, { topic: show(c.topic) })) }), { saveAs: 'stage' }),
  A('bot.here', "Change the bot's look in this server", 'Bot', [txt('nick', 'Nickname', { help: 'Empty resets it.' }), txt('avatar', 'Avatar address or file'), txt('banner', 'Banner address or file'), { key: 'bio', label: 'About me', kind: 'area' }], async (c, x) => { await (await x.guild()).members.editMe({ nick: show(c.nick) || null, ...(c.avatar ? { avatar: (await x.attachment(c.avatar)).attachment } : {}), ...(c.banner ? { banner: (await x.attachment(c.banner)).attachment } : {}), ...(c.bio ? { bio: show(c.bio) } : {}) }); }),
  A('bot.emojis', "Get the bot's own emojis", 'Bot', [], async (c, x) => ({ result: P.list(await x.client.application.emojis.fetch(), P.emoji) }), { saveAs: 'emojis', help: 'They work in every server.' }),
  A('bot.addEmoji', "Add to the bot's own emojis", 'Bot', [txt('name', 'Name', need), txt('image', 'Image address or file', need)], async (c, x) => ({ result: P.emoji(await x.client.application.emojis.create({ name: show(c.name), attachment: (await x.attachment(c.image)).attachment })) }), { saveAs: 'emoji' }),
  A('bot.purchases', 'Get purchases', 'Bot', [{ key: 'user', label: 'Of', kind: 'user', default: '{{user.id}}' }], async (c, x) => ({ result: P.list(await x.client.application.entitlements.fetch({ ...(c.user ? { user: x.idOf(c.user) } : {}), excludeEnded: true, excludeDeleted: true }), P.entitlement) }), { saveAs: 'purchases' }),
  A('bot.consume', 'Use up a purchase', 'Bot', [txt('purchase', 'Purchase ID', need)], async (c, x) => { await x.client.application.entitlements.consume(show(c.purchase)); }, { help: 'For things people can buy again.' }),
];
