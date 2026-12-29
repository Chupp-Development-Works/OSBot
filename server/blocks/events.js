// One start block per gateway event. test/coverage.test.js compares this list
// with discord.js's own Events enum, so a new event there fails the tests here.
import * as P from '../public.js';

// event, title, category, intents, gives, mapper
const ctxOf = (x) => ({ server: P.server(x?.guild), channel: P.channel(x?.channel) });
const mem = (m) => ({ member: P.member(m), user: P.user(m?.user ?? m), server: P.server(m?.guild) });
const msg = (m) => ({ message: P.message(m), ...ctxOf(m), user: P.user(m.author), member: P.member(m.member) });
const pair = (f) => (a, b) => ({ before: f(a), after: f(b) });
const react = (r, u) => ({ emoji: P.emoji(r.emoji), count: r.count, message: P.message(r.message), ...ctxOf(r.message), ...(u ? { user: P.user(u) } : {}) });
const thread = (t) => ({ thread: P.channel(t), channel: P.channel(t), server: P.server(t.guild) });
const ev = (e, u) => ({ event: P.event(e), server: P.server(e?.guild), ...(u ? { user: P.user(u) } : {}) });
const one = (key, f) => (x) => ({ [key]: f(x), server: P.server(x?.guild) });

export const EVENTS = [
  ['messageCreate', 'Message sent', 'Messages', ['GuildMessages', 'DirectMessages', 'MessageContent'], ['message', 'user', 'member', 'channel', 'server'], msg],
  ['messageUpdate', 'Message edited', 'Messages', ['GuildMessages', 'DirectMessages', 'MessageContent'], ['before', 'message', 'user', 'member', 'channel', 'server'], (a, b) => ({ before: P.message(a), ...msg(b) })],
  ['messageDelete', 'Message deleted', 'Messages', ['GuildMessages', 'DirectMessages', 'MessageContent'], ['message', 'user', 'channel', 'server'], msg],
  ['messageDeleteBulk', 'Messages bulk deleted', 'Messages', ['GuildMessages'], ['messages', 'count', 'channel', 'server'], (c, ch) => ({ messages: P.list(c, P.message), count: c.size, channel: P.channel(ch), server: P.server(ch.guild) })],
  ['messageReactionAdd', 'Reaction added', 'Messages', ['GuildMessageReactions', 'DirectMessageReactions'], ['emoji', 'count', 'message', 'user', 'channel', 'server'], react],
  ['messageReactionRemove', 'Reaction removed', 'Messages', ['GuildMessageReactions', 'DirectMessageReactions'], ['emoji', 'count', 'message', 'user', 'channel', 'server'], react],
  ['messageReactionRemoveAll', 'All reactions cleared', 'Messages', ['GuildMessageReactions', 'DirectMessageReactions'], ['message', 'channel', 'server'], (m) => ({ message: P.message(m), ...ctxOf(m) })],
  ['messageReactionRemoveEmoji', 'One emoji cleared', 'Messages', ['GuildMessageReactions', 'DirectMessageReactions'], ['emoji', 'message', 'channel', 'server'], (r) => react(r)],
  ['messagePollVoteAdd', 'Poll vote added', 'Messages', ['GuildMessagePolls', 'DirectMessagePolls'], ['answer', 'user_id', 'message', 'channel', 'server'], (a, id) => ({ answer: { id: a.id, text: a.text, votes: a.voteCount }, user_id: id, message: P.message(a.poll?.message), ...ctxOf(a.poll?.message) })],
  ['messagePollVoteRemove', 'Poll vote removed', 'Messages', ['GuildMessagePolls', 'DirectMessagePolls'], ['answer', 'user_id', 'message', 'channel', 'server'], (a, id) => ({ answer: { id: a.id, text: a.text, votes: a.voteCount }, user_id: id, message: P.message(a.poll?.message), ...ctxOf(a.poll?.message) })],
  ['typingStart', 'Someone starts typing', 'Messages', ['GuildMessageTyping', 'DirectMessageTyping'], ['user', 'member', 'channel', 'server'], (t) => ({ user: P.user(t.user), member: P.member(t.member), channel: P.channel(t.channel), server: P.server(t.guild) })],
  ['channelPinsUpdate', 'Pins changed', 'Messages', [], ['channel', 'server'], (c) => ({ channel: P.channel(c), server: P.server(c.guild) })],

  ['guildMemberAdd', 'Member joined', 'Members', ['GuildMembers'], ['member', 'user', 'server'], mem],
  ['guildMemberRemove', 'Member left', 'Members', ['GuildMembers'], ['member', 'user', 'server'], mem],
  ['guildMemberUpdate', 'Member changed', 'Members', ['GuildMembers'], ['before', 'member', 'user', 'server', 'roles_added', 'roles_removed'], (a, b) => {
    const was = P.member(a)?.roles ?? []; const now = P.member(b).roles;
    return { before: P.member(a), ...mem(b), roles_added: now.filter((r) => !was.includes(r)), roles_removed: was.filter((r) => !now.includes(r)) };
  }],
  ['guildMemberAvailable', 'Member became available', 'Members', ['GuildMembers'], ['member', 'user', 'server'], mem],
  ['guildMembersChunk', 'Member list received', 'Members', ['GuildMembers'], ['count', 'server'], (c, g) => ({ count: c.size, server: P.server(g) })],
  ['guildBanAdd', 'Member banned', 'Members', ['GuildModeration'], ['user', 'reason', 'server'], (b) => ({ user: P.user(b.user), reason: b.reason ?? null, server: P.server(b.guild) })],
  ['guildBanRemove', 'Member unbanned', 'Members', ['GuildModeration'], ['user', 'reason', 'server'], (b) => ({ user: P.user(b.user), reason: b.reason ?? null, server: P.server(b.guild) })],
  ['presenceUpdate', 'Status or activity changed', 'Members', ['GuildPresences', 'GuildMembers'], ['before', 'after', 'member', 'user', 'activities', 'server'], (a, b) => ({ before: a?.status ?? 'offline', after: b.status, activities: b.activities.map((x) => ({ name: x.name, state: x.state, details: x.details })), member: P.member(b.member), user: P.user(b.user) ?? { id: b.userId, mention: `<@${b.userId}>` }, server: P.server(b.guild) })],
  ['userUpdate', 'User profile changed', 'Members', ['GuildMembers'], ['before', 'user'], (a, b) => ({ before: P.user(a), user: P.user(b) })],

  ['channelCreate', 'Channel created', 'Channels', [], ['channel', 'server'], (c) => ({ channel: P.channel(c), server: P.server(c.guild) })],
  ['channelDelete', 'Channel deleted', 'Channels', [], ['channel', 'server'], (c) => ({ channel: P.channel(c), server: P.server(c.guild) })],
  ['channelUpdate', 'Channel changed', 'Channels', [], ['before', 'channel', 'server'], (a, b) => ({ before: P.channel(a), channel: P.channel(b), server: P.server(b.guild) })],
  ['channelInfo', 'Channel info received', 'Channels', [], ['channels', 'server'], (c, g) => ({ channels: P.list(c, P.channel), server: P.server(g) })],
  ['webhooksUpdate', 'Webhooks changed', 'Channels', ['GuildWebhooks'], ['channel', 'server'], (c) => ({ channel: P.channel(c), server: P.server(c.guild) })],
  ['threadCreate', 'Thread created', 'Channels', [], ['thread', 'is_new', 'channel', 'server'], (t, fresh) => ({ ...thread(t), is_new: fresh })],
  ['threadDelete', 'Thread deleted', 'Channels', [], ['thread', 'channel', 'server'], thread],
  ['threadUpdate', 'Thread changed', 'Channels', [], ['before', 'thread', 'channel', 'server'], (a, b) => ({ before: P.channel(a), ...thread(b) })],
  ['threadListSync', 'Threads became visible', 'Channels', [], ['threads', 'server'], (c, g) => ({ threads: P.list(c, P.channel), server: P.server(g) })],
  ['threadMemberUpdate', 'Bot thread membership changed', 'Channels', [], ['thread', 'channel', 'server'], (_, b) => thread(b.thread)],
  ['threadMembersUpdate', 'Thread members changed', 'Channels', ['GuildMembers'], ['added', 'removed', 'thread', 'channel', 'server'], (a, r, t) => ({ added: [...a.keys()], removed: [...r.keys()], ...thread(t) })],

  ['roleCreate', 'Role created', 'Server', [], ['role', 'server'], one('role', P.role)],
  ['roleDelete', 'Role deleted', 'Server', [], ['role', 'server'], one('role', P.role)],
  ['roleUpdate', 'Role changed', 'Server', [], ['before', 'role', 'server'], (a, b) => ({ before: P.role(a), role: P.role(b), server: P.server(b.guild) })],
  ['guildUpdate', 'Server settings changed', 'Server', [], ['before', 'server'], (a, b) => ({ before: P.server(a), server: P.server(b) })],
  ['guildCreate', 'Bot added to a server', 'Server', [], ['server'], (g) => ({ server: P.server(g) })],
  ['guildDelete', 'Bot removed from a server', 'Server', [], ['server'], (g) => ({ server: P.server(g) })],
  ['guildAvailable', 'Server came online', 'Server', [], ['server'], (g) => ({ server: P.server(g) })],
  ['guildUnavailable', 'Server had an outage', 'Server', [], ['server'], (g) => ({ server: P.server(g) })],
  ['guildIntegrationsUpdate', 'Integrations changed', 'Server', ['GuildIntegrations'], ['server'], (g) => ({ server: P.server(g) })],
  ['guildAuditLogEntryCreate', 'Audit log entry', 'Server', ['GuildModeration'], ['entry', 'server'], (a, g) => ({ entry: P.audit(a), server: P.server(g) })],
  ['emojiCreate', 'Emoji added', 'Server', ['GuildExpressions'], ['emoji', 'server'], one('emoji', P.emoji)],
  ['emojiDelete', 'Emoji removed', 'Server', ['GuildExpressions'], ['emoji', 'server'], one('emoji', P.emoji)],
  ['emojiUpdate', 'Emoji changed', 'Server', ['GuildExpressions'], ['before', 'emoji', 'server'], (a, b) => ({ before: P.emoji(a), emoji: P.emoji(b), server: P.server(b.guild) })],
  ['stickerCreate', 'Sticker added', 'Server', ['GuildExpressions'], ['sticker', 'server'], one('sticker', P.sticker)],
  ['stickerDelete', 'Sticker removed', 'Server', ['GuildExpressions'], ['sticker', 'server'], one('sticker', P.sticker)],
  ['stickerUpdate', 'Sticker changed', 'Server', ['GuildExpressions'], ['before', 'sticker', 'server'], (a, b) => ({ before: P.sticker(a), sticker: P.sticker(b), server: P.server(b.guild) })],
  ['inviteCreate', 'Invite created', 'Server', ['GuildInvites'], ['invite', 'channel', 'server'], (i) => ({ invite: P.invite(i), channel: P.channel(i.channel), server: P.server(i.guild) })],
  ['inviteDelete', 'Invite deleted', 'Server', ['GuildInvites'], ['invite', 'channel', 'server'], (i) => ({ invite: P.invite(i), channel: P.channel(i.channel), server: P.server(i.guild) })],
  ['autoModerationActionExecution', 'AutoMod took action', 'Server', ['AutoModerationExecution'], ['content', 'matched', 'rule_id', 'user', 'channel', 'server'], (a) => ({ content: a.content, matched: a.matchedKeyword, rule_id: a.ruleId, user: P.user(a.user) ?? { id: a.userId, mention: `<@${a.userId}>` }, channel: P.channel(a.channel), server: P.server(a.guild) })],
  ['autoModerationRuleCreate', 'AutoMod rule created', 'Server', ['AutoModerationConfiguration'], ['rule', 'server'], one('rule', P.rule)],
  ['autoModerationRuleDelete', 'AutoMod rule deleted', 'Server', ['AutoModerationConfiguration'], ['rule', 'server'], one('rule', P.rule)],
  ['autoModerationRuleUpdate', 'AutoMod rule changed', 'Server', ['AutoModerationConfiguration'], ['before', 'rule', 'server'], (a, b) => ({ before: P.rule(a), rule: P.rule(b), server: P.server(b.guild) })],
  ['applicationCommandPermissionsUpdate', 'Command permissions changed', 'Server', [], ['command_id', 'permissions', 'server'], (d) => ({ command_id: d.id, permissions: d.permissions, server: { id: d.guildId } })],

  ['guildScheduledEventCreate', 'Event scheduled', 'Events', ['GuildScheduledEvents'], ['event', 'server'], (e) => ev(e)],
  ['guildScheduledEventUpdate', 'Event changed', 'Events', ['GuildScheduledEvents'], ['before', 'event', 'server'], (a, b) => ({ before: P.event(a), ...ev(b) })],
  ['guildScheduledEventDelete', 'Event cancelled', 'Events', ['GuildScheduledEvents'], ['event', 'server'], (e) => ev(e)],
  ['guildScheduledEventUserAdd', 'Someone is interested', 'Events', ['GuildScheduledEvents'], ['event', 'user', 'server'], ev],
  ['guildScheduledEventUserRemove', 'Someone lost interest', 'Events', ['GuildScheduledEvents'], ['event', 'user', 'server'], ev],

  ['voiceStateUpdate', 'Voice state changed', 'Voice', ['GuildVoiceStates'], ['action', 'before', 'after', 'member', 'user', 'channel', 'server'], (a, b) => ({
    action: a.channelId === b.channelId ? 'changed' : !a.channelId ? 'joined' : !b.channelId ? 'left' : 'moved',
    before: P.voice(a), after: P.voice(b), member: P.member(b.member), user: P.user(b.member?.user) ?? { id: b.id, mention: `<@${b.id}>` }, channel: P.channel(b.channel ?? a.channel), server: P.server(b.guild) })],
  ['voiceChannelEffectSend', 'Voice effect or soundboard used', 'Voice', ['GuildVoiceStates'], ['emoji', 'sound_id', 'user', 'channel', 'server'], (e) => ({ emoji: P.emoji(e.emoji), sound_id: e.soundId ?? null, user: { id: e.userId, mention: `<@${e.userId}>` }, channel: P.channel(e.channel), server: P.server(e.guild) })],
  ['voiceChannelStatusUpdate', 'Voice channel status changed', 'Voice', [], ['before', 'status', 'channel', 'server'], (a, b) => ({ before: a?.status ?? null, status: b.status ?? null, channel: P.channel(b), server: P.server(b.guild) })],
  ['voiceChannelStartTimeUpdate', 'Voice call started or ended', 'Voice', [], ['channel', 'server'], (_, b) => ({ channel: P.channel(b), server: P.server(b.guild) })],
  ['voiceServerUpdate', 'Voice server changed', 'Voice', ['GuildVoiceStates'], ['server'], (d) => ({ server: P.server(d.guild) })],
  ['stageInstanceCreate', 'Stage started', 'Voice', [], ['stage', 'channel', 'server'], (s) => ({ stage: P.stage(s), ...ctxOf(s) })],
  ['stageInstanceUpdate', 'Stage changed', 'Voice', [], ['before', 'stage', 'channel', 'server'], (a, b) => ({ before: P.stage(a), stage: P.stage(b), ...ctxOf(b) })],
  ['stageInstanceDelete', 'Stage ended', 'Voice', [], ['stage', 'channel', 'server'], (s) => ({ stage: P.stage(s), ...ctxOf(s) })],
  ['guildSoundboardSoundCreate', 'Soundboard sound added', 'Voice', ['GuildExpressions'], ['sound', 'server'], one('sound', P.sound)],
  ['guildSoundboardSoundDelete', 'Soundboard sound removed', 'Voice', ['GuildExpressions'], ['sound', 'server'], one('sound', P.sound)],
  ['guildSoundboardSoundUpdate', 'Soundboard sound changed', 'Voice', ['GuildExpressions'], ['before', 'sound', 'server'], (a, b) => ({ before: P.sound(a), sound: P.sound(b), server: P.server(b.guild) })],
  ['guildSoundboardSoundsUpdate', 'Soundboard updated', 'Voice', ['GuildExpressions'], ['sounds', 'server'], (c, g) => ({ sounds: P.list(c, P.sound), server: P.server(g) })],
  ['soundboardSounds', 'Soundboard list received', 'Voice', ['GuildExpressions'], ['sounds', 'server'], (c, g) => ({ sounds: P.list(c, P.sound), server: P.server(g) })],

  ['entitlementCreate', 'Purchase started', 'Payments', [], ['entitlement'], (e) => ({ entitlement: P.entitlement(e) })],
  ['entitlementUpdate', 'Purchase changed', 'Payments', [], ['before', 'entitlement'], (a, b) => ({ before: P.entitlement(a), entitlement: P.entitlement(b) })],
  ['entitlementDelete', 'Purchase removed', 'Payments', [], ['entitlement'], (e) => ({ entitlement: P.entitlement(e) })],
  ['subscriptionCreate', 'Subscription created', 'Payments', [], ['subscription'], (s) => ({ subscription: P.subscription(s) })],
  ['subscriptionUpdate', 'Subscription changed', 'Payments', [], ['before', 'subscription'], (a, b) => ({ before: P.subscription(a), subscription: P.subscription(b) })],
  ['subscriptionDelete', 'Subscription deleted', 'Payments', [], ['subscription'], (s) => ({ subscription: P.subscription(s) })],

  ['clientReady', 'Bot started', 'Bot', [], ['bot', 'server_count'], (c) => ({ bot: P.user(c.user), server_count: c.guilds.cache.size })],
  ['interactionCreate', 'Any interaction', 'Bot', [], ['kind', 'custom_id', 'command', 'user', 'member', 'channel', 'server'], (i) => ({ kind: i.type, custom_id: i.customId ?? null, command: i.commandName ?? null, user: P.user(i.user), member: P.member(i.member), channel: P.channel(i.channel), server: P.server(i.guild) })],
  ['error', 'Bot error', 'Bot', [], ['text'], (e) => ({ text: e.message })],
  ['warn', 'Bot warning', 'Bot', [], ['text'], (text) => ({ text })],
  ['debug', 'Debug line', 'Bot', [], ['text'], (text) => ({ text })],
  ['cacheSweep', 'Cache swept', 'Bot', [], ['text'], (text) => ({ text })],
  ['invalidated', 'Session invalidated', 'Bot', [], [], () => ({})],
  ['shardReady', 'Connection ready', 'Bot', [], ['shard'], (shard) => ({ shard })],
  ['shardReconnecting', 'Reconnecting', 'Bot', [], ['shard'], (shard) => ({ shard })],
  ['shardResume', 'Connection resumed', 'Bot', [], ['shard', 'replayed'], (shard, replayed) => ({ shard, replayed })],
  ['shardDisconnect', 'Connection closed', 'Bot', [], ['code', 'shard'], (c, shard) => ({ code: c.code, shard })],
  ['shardError', 'Connection error', 'Bot', [], ['text', 'shard'], (e, shard) => ({ text: e.message, shard })],
];

export const PRIVILEGED = ['GuildMembers', 'GuildPresences', 'MessageContent'];

export default EVENTS.map(([event, title, category, intents, gives, map]) => ({
  type: `on.${event}`, kind: 'trigger', category, title, event, intents, gives, map,
  fields: [
    ...(event === 'messageCreate' ? [
      { key: 'match', label: 'Only when the message', kind: 'select', options: ['is anything', 'contains', 'starts with', 'is exactly', 'mentions the bot'], default: 'is anything' },
      { key: 'text', label: 'Text', kind: 'text', show: { match: ['contains', 'starts with', 'is exactly'] } }] : []),
    ...(event === 'voiceStateUpdate' ? [{ key: 'action', label: 'Only when someone', kind: 'select', options: ['does anything', 'joined', 'left', 'moved'], default: 'does anything' }] : []),
    ...(/Reaction(Add|Remove)$/.test(event) ? [{ key: 'emoji', label: 'Only this emoji', kind: 'text', help: 'Name or the emoji itself. Empty means any.' }, { key: 'message', label: 'Only this message ID', kind: 'text' }] : []),
    ...(gives.includes('channel') ? [{ key: 'channel', label: 'Only in channel', kind: 'channel', none: 'Everywhere', help: 'A category counts for every channel in it.' }] : []),
    ...(gives.includes('user') ? [{ key: 'bots', label: 'Also react to bots', kind: 'bool', default: false }] : []),
  ],
  accepts(cfg, vars, me) {
    if (cfg.channel && vars.channel?.id !== cfg.channel && vars.channel?.name !== cfg.channel && vars.channel?.category !== cfg.channel) return false;
    // Its own messages are always skipped, otherwise "message sent -> send message" never ends.
    if (vars.user && vars.user.id === me) return false;
    if (vars.user?.bot && !cfg.bots) return false;
    if (event === 'voiceStateUpdate' && cfg.action !== 'does anything' && cfg.action && cfg.action !== vars.action) return false;
    if (cfg.emoji && ![vars.emoji?.name, vars.emoji?.id, vars.emoji?.mention].includes(cfg.emoji)) return false;
    if (cfg.message && vars.message?.id !== cfg.message) return false;
    if (event === 'messageCreate' && cfg.match && cfg.match !== 'is anything') {
      const said = vars.message.content.toLowerCase(); const want = String(cfg.text ?? '').toLowerCase();
      if (cfg.match === 'mentions the bot') return vars.message.mentions.some((u) => u.id === me);
      if (!want) return false;
      return cfg.match === 'contains' ? said.includes(want) : cfg.match === 'starts with' ? said.startsWith(want) : said === want;
    }
    return true;
  },
}));
