// A small stand-in for Discord: REST plus gateway, so tests drive the real discord.js client.
import http from 'node:http';
import { WebSocketServer } from 'ws';

export const ID = { app: '900000000000000001', guild: '900000000000000002', text: '900000000000000003', voice: '900000000000000004', forum: '900000000000000005', thread: '900000000000000006', category: '900000000000000007', stage: '900000000000000008', role: '900000000000000009', user: '900000000000000010', message: '900000000000000011', event: '900000000000000012', emoji: '900000000000000013', hook: '900000000000000014', sticker: '900000000000000015', rule: '900000000000000016', sound: '900000000000000017', news: '900000000000000018' };
const now = '2026-12-28T09:00:00.000000+00:00'; let next = 910000000000000000n; const fresh = () => String(next++);
export const user = { id: ID.user, username: 'sam', global_name: 'Sam', discriminator: '0', avatar: null };
const bot = { id: ID.app, username: 'osbot', global_name: null, discriminator: '0', avatar: null, bot: true };
export const member = (u = user) => ({ user: u, nick: null, roles: u.bot ? [ID.role] : [], joined_at: now, deaf: false, mute: false, flags: 0, permissions: '8' });
const role = (id, name, position, permissions) => ({ id, name, color: 0, colors: { primary_color: 0, secondary_color: null, tertiary_color: null }, hoist: false, position, permissions, managed: false, mentionable: false, flags: 0 });
const channel = (id, type, name, more = {}) => ({ id, type, name, guild_id: ID.guild, position: 0, permission_overwrites: [], parent_id: null, nsfw: false, ...more });
export const channels = [channel(ID.text, 0, 'general'), channel(ID.voice, 2, 'Lounge', { bitrate: 64000, user_limit: 0 }), channel(ID.forum, 15, 'help', { available_tags: [{ id: '1', name: 'Bug', moderated: false, emoji_id: null, emoji_name: null }] }), channel(ID.category, 4, 'Stuff'), channel(ID.stage, 13, 'Stage', { bitrate: 64000, user_limit: 0 }), channel(ID.news, 5, 'news')];
const thread = (more = {}) => channel(ID.thread, 11, 'a thread', { parent_id: ID.text, owner_id: ID.user, message_count: 0, member_count: 1, thread_metadata: { archived: false, locked: false, auto_archive_duration: 1440, archive_timestamp: now }, ...more });
export const message = (b = {}, ch = ID.text) => ({ id: ID.message, channel_id: ch, guild_id: ID.guild, author: user, member: member(), content: 'hello', timestamp: now, edited_timestamp: null, tts: false, mention_everyone: false, mentions: [], mention_roles: [], attachments: [], embeds: [], pinned: false, type: 0, reactions: [{ emoji: { id: null, name: '👍' }, count: 1, count_details: { burst: 0, normal: 1 }, me: true, me_burst: false, burst_colors: [] }], poll: { question: { text: 'q' }, answers: [{ answer_id: 1, poll_media: { text: 'a' } }], expiry: '2099-01-01T00:00:00+00:00', allow_multiselect: false, layout_type: 1 }, ...b });
const event = { id: ID.event, guild_id: ID.guild, channel_id: null, name: 'Party', scheduled_start_time: now, scheduled_end_time: now, privacy_level: 2, status: 1, entity_type: 3, entity_id: null, entity_metadata: { location: 'x' }, creator_id: ID.user };
const emoji = { id: ID.emoji, name: 'cat', roles: [], require_colons: true, managed: false, animated: false, available: true };
const hook = { id: ID.hook, type: 1, name: 'OSBot', token: 'hooktoken', channel_id: ID.text, guild_id: ID.guild, user: bot };
const invite = { code: 'abc', type: 0, guild: { id: ID.guild, name: 'Test' }, channel: { id: ID.text, name: 'general', type: 0 }, inviter: user, uses: 0, max_uses: 0, max_age: 0, temporary: false, created_at: now };
const rule = { id: ID.rule, guild_id: ID.guild, name: 'r', creator_id: ID.user, event_type: 1, trigger_type: 1, trigger_metadata: { keyword_filter: [] }, actions: [], enabled: true, exempt_roles: [], exempt_channels: [] };
const sticker = { id: ID.sticker, name: 's', tags: '⭐', type: 2, format_type: 1, description: null, guild_id: ID.guild, available: true };
const sound = { sound_id: ID.sound, name: 'Airhorn', volume: 1, emoji_id: null, emoji_name: null, guild_id: ID.guild, available: true };
export const guild = { id: ID.guild, name: 'Test server', icon: null, owner_id: ID.user, member_count: 2, premium_tier: 0, verification_level: 0, default_message_notifications: 0, explicit_content_filter: 0, mfa_level: 0, nsfw_level: 0, features: ['COMMUNITY', 'NEWS'], emojis: [emoji], stickers: [], preferred_locale: 'en-US', system_channel_flags: 0, afk_timeout: 300, joined_at: now, large: false, unavailable: false, premium_progress_bar_enabled: false, soundboard_sounds: [sound],
  roles: [role(ID.guild, '@everyone', 0, '1071698660929'), role(ID.role, 'Mods', 5, '8')], channels, threads: [thread()], members: [member(), member(bot)], voice_states: [{ user_id: ID.user, channel_id: ID.voice, session_id: 's', deaf: false, mute: false, self_deaf: false, self_mute: false, suppress: false }], presences: [], stage_instances: [], guild_scheduled_events: [event] };

export async function fakeDiscord() {
  const calls = []; const existing = []; const sockets = new Set(); let seq = 0; const state = { denyIntents: false };
  const respond = (m, p, b) => {
    const r = (re) => p.match(new RegExp(`^${re}$`)); let x;
    if (r('/channels/\\d+/messages/pins') && m === 'GET') return { items: [{ pinned_at: now, message: message() }], has_more: false }; if (r('/channels/\\d+/polls/\\d+/answers/\\d+')) return { users: [user] }; if (r('/guilds/\\d+/messages/search')) return { doing_deep_historical_index: false, total_results: 1, messages: [[message()]] }; if (r('/channels/\\d+/followers')) return { channel_id: ID.news, webhook_id: ID.hook };
    if (r('/guilds/\\d+/bulk-ban')) return { banned_users: b.user_ids, failed_users: [] }; if (r('/guilds/\\d+/prune')) return { pruned: 3 }; if (r('/guilds/\\d+/roles/member-counts')) return { [ID.role]: 2 }; if (r('/guilds/\\d+/(roles|channels)') && m === 'PATCH') return guild.roles;
    if (r('/guilds/\\d+/threads/active') || r('/channels/\\d+/threads/archived/public')) return { threads: [thread()], members: [], has_more: false }; if (r('/webhooks/\\d+')) return m === 'DELETE' ? null : hook; if (r('/guilds/\\d+/templates')) { const x = { code: 'tpl', name: 't', description: '', usage_count: 0, creator_id: ID.user, creator: user, created_at: now, updated_at: now, source_guild_id: ID.guild, serialized_source_guild: {}, is_dirty: null }; return m === 'GET' ? [x] : x; }
    if (r('/guilds/\\d+/integrations')) return [{ id: '1', name: 'Tw', type: 'twitch', enabled: true, account: { id: '1', name: 'x' } }]; if (r('/guilds/\\d+/welcome-screen')) return { description: 'd', welcome_channels: [] }; if (r('/guilds/\\d+/incident-actions')) return { invites_disabled_until: null, dms_disabled_until: null };
    if (r('/guilds/\\d+/soundboard-sounds') && m === 'POST') return sound; if (r('/guilds/\\d+/soundboard-sounds/\\d+')) return m === 'DELETE' ? null : sound; if (r('/stage-instances/\\d+') && m === 'PATCH') return { id: fresh(), guild_id: ID.guild, channel_id: ID.stage, topic: b.topic, privacy_level: 2 };
    if (r('/applications/\\d+/emojis')) return m === 'GET' ? { items: [emoji] } : { ...emoji, id: fresh() }; if (r('/applications/\\d+/entitlements')) return []; if (r('/guilds/\\d+/scheduled-events/\\d+/users')) return [{ guild_scheduled_event_id: ID.event, user }]; if (r('/guilds/\\d+/auto-moderation/rules') && m === 'GET') return [rule]; if (r('/guilds/\\d+/auto-moderation/rules/\\d+')) return m === 'DELETE' ? null : { ...rule, ...b };
    if (r('/guilds/\\d+/stickers') && m === 'GET') return [sticker]; if (r('/guilds/\\d+/emojis/\\d+') && m === 'PATCH') return { ...emoji, ...b };
    if (r('/gateway/bot')) return { url: `ws://127.0.0.1:${port}`, shards: 1, session_start_limit: { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 1 } };
    if (r('/applications/\\d+(/guilds/\\d+)?/commands')) return m === 'GET' ? existing : b.map((c) => ({ ...c, id: fresh(), application_id: ID.app, version: '1' }));
    if (r('/interactions/\\d+/[^/]+/callback')) return b.type === 4 ? { interaction: { id: '1', type: 2 }, resource: { type: 4, message: message({ ...b.data, author: bot }) } } : null;
    if (r('/webhooks/\\d+/[^/]+(/messages/[^/]+)?')) return m === 'DELETE' ? null : message({ ...b, author: bot });
    if (r('/channels/\\d+/messages/bulk-delete')) return null;
    if (r('/channels/\\d+/messages/\\d+/threads')) return thread({ name: b.name });
    if (r('/channels/\\d+/messages/\\d+(/crosspost)?') || r('/channels/\\d+/polls/\\d+/expire')) return m === 'DELETE' ? null : message(b ?? {});
    if ((x = r('/channels/(\\d+)/messages'))) return m === 'GET' ? [message({ id: String(BigInt(Date.now() - 1420070400000) << 22n) }, x[1])] : message({ ...b, id: fresh(), author: bot, message_reference: undefined }, x[1]);
    if (r('/channels/\\d+/threads')) return thread({ name: b.name, parent_id: ID.forum, message: message({}, ID.thread) });
    if (r('/channels/\\d+/invites')) return invite; if (r('/channels/\\d+/webhooks')) return m === 'GET' ? [] : hook;
    if ((x = r('/channels/(\\d+)'))) return { ...(channels.find((c) => c.id === x[1]) ?? thread()), ...b };
    if (r('/users/@me/channels')) return { id: fresh(), type: 1, recipients: [user] };
    if (r('/users/@me/guilds/\\d+')) return null; if (r('/users/@me')) return { ...bot, ...b }; if (r('/users/\\d+')) return user;
    if (r('/guilds/\\d+/channels')) return m === 'GET' ? channels : channel(fresh(), b.type ?? 0, b.name, { ...b, permission_overwrites: [] });
    if (r('/guilds/\\d+/members/search')) return [member()]; if (r('/guilds/\\d+/members/\\d+/roles/\\d+')) return null; if ((x = r('/guilds/\\d+/members/(\\d+|@me)'))) return m === 'DELETE' ? null : { ...member(x[1] === ID.user ? user : bot), ...b };
    if (r('/guilds/\\d+/bans')) return [{ user, reason: 'spam' }]; if (r('/guilds/\\d+/roles')) return m === 'GET' ? guild.roles : { ...role(fresh(), b.name, 1, '0') }; if (r('/guilds/\\d+/roles/\\d+')) return m === 'DELETE' ? null : guild.roles[1];
    if (r('/guilds/\\d+/invites')) return [invite]; if (r('/guilds/\\d+/webhooks')) return [hook]; if (r('/guilds/\\d+/audit-logs')) return { audit_log_entries: [], users: [], webhooks: [], integrations: [], guild_scheduled_events: [], auto_moderation_rules: [], threads: [], application_commands: [] };
    if (r('/guilds/\\d+/emojis')) return m === 'GET' ? [emoji] : { ...emoji, id: fresh() }; if (r('/guilds/\\d+/stickers')) return sticker; if (r('/guilds/\\d+/soundboard-sounds')) return { items: [sound] };
    if (r('/guilds/\\d+/scheduled-events')) return m === 'GET' ? [event] : event; if (r('/guilds/\\d+/scheduled-events/\\d+')) return m === 'DELETE' ? null : event;
    if (r('/guilds/\\d+/auto-moderation/rules')) return rule; if (r('/stage-instances')) return { id: fresh(), guild_id: ID.guild, channel_id: ID.stage, topic: b.topic, privacy_level: 2 };
    if (r('/guilds/\\d+')) return { ...guild, ...b };
    return null;
  };
  const server = http.createServer(async (req, res) => {
    const parts = []; for await (const c of req) parts.push(c); const raw = Buffer.concat(parts); const u = new URL(req.url, 'http://x'); const p = decodeURIComponent(u.pathname.replace(/^\/v\d+/, ''));
    let b; const type = req.headers['content-type'] ?? '';
    if (type.includes('json')) b = JSON.parse(raw); else if (type.includes('multipart')) { const m = raw.toString('latin1').match(/name="payload_json"\r\n(?:.*\r\n)*?\r\n(.*)\r\n/); b = m ? JSON.parse(Buffer.from(m[1], 'latin1').toString()) : {}; b.__multipart = raw.toString('latin1'); }
    calls.push({ method: req.method, path: p, body: b, query: u.search }); const clean = b && !Array.isArray(b) ? { ...b } : b; if (clean) { delete clean.__multipart; delete clean.attachments; }
    const no = req.method === 'PUT' && p.endsWith('/commands') ? b.flatMap((c, i) => (state.refuse?.includes(c.name) ? [[i, { description: { _errors: [{ code: 'X', message: 'Not allowed' }] } }]] : [])) : [];
    if (no.length) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ code: 50035, message: 'Invalid Form Body', errors: Object.fromEntries(no) })); }
    if (state.deny?.test(`${req.method} ${p}`)) { res.writeHead(403, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ code: 50013, message: 'Missing Permissions' })); }
    const out = respond(req.method, p, clean);
    res.writeHead(out === null ? 204 : 200, out === null ? {} : { 'content-type': 'application/json' }); res.end(out === null ? undefined : JSON.stringify(out));
  });
  const wss = new WebSocketServer({ server });
  const send = (ws, op, d, t) => ws.send(JSON.stringify({ op, d, t: t ?? null, s: op === 0 ? ++seq : null }));
  wss.on('connection', (ws) => {
    sockets.add(ws); ws.on('close', () => sockets.delete(ws)); send(ws, 10, { heartbeat_interval: 45000 });
    ws.on('message', (raw) => {
      const { op, d } = JSON.parse(raw); if (op === 1) return send(ws, 11, null);
      if (op === 2) {
        if (state.denyIntents) return ws.close(4014, 'Disallowed intent(s).'); state.intents = d.intents;
        send(ws, 0, { v: 10, user: bot, session_id: 'x', resume_gateway_url: `ws://127.0.0.1:${port}`, guilds: [{ id: ID.guild, unavailable: true }], application: { id: ID.app, flags: 0 } }, 'READY'); send(ws, 0, guild, 'GUILD_CREATE');
      }
      if (op === 8) send(ws, 0, { guild_id: ID.guild, members: guild.members, chunk_index: 0, chunk_count: 1, nonce: d.nonce, not_found: [], presences: [] }, 'GUILD_MEMBERS_CHUNK');
      if (op === 3) state.presence = d;
      if (op === 4 && state.voice) { // joining, moving or leaving voice
        push('VOICE_STATE_UPDATE', { guild_id: d.guild_id, user_id: ID.app, channel_id: d.channel_id, session_id: 'v', member: member(bot), deaf: false, mute: false, self_deaf: d.self_deaf, self_mute: d.self_mute, suppress: false, ...state.voiceState }); if (d.channel_id) push('VOICE_SERVER_UPDATE', { guild_id: d.guild_id, token: 't', endpoint: state.voice });
      }
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const { port } = server.address();
  const push = (t, d) => { for (const ws of sockets) send(ws, 0, d, t); };
  const interact = (type, data, more = {}) => push('INTERACTION_CREATE', { id: fresh(), application_id: ID.app, type, data, guild_id: ID.guild, channel_id: ID.text, channel: channels[0], member: member(), token: `tok${next}`, version: 1, app_permissions: '8', locale: 'en-US', guild_locale: 'en-US', entitlements: [], authorizing_integration_owners: {}, context: 0, attachment_size_limit: 10485760, ...more });
  return { url: `http://127.0.0.1:${port}`, calls, existing, state, push, interact, close: () => { for (const ws of sockets) ws.terminate(); server.closeAllConnections(); return new Promise((ok) => server.close(ok)); } };
}
export const until = async (fn, what = 'something', ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 15)); } };
/** Builds a page from "a>b>port" wires. */
export const flow = (nodes, wires) => ({ version: 1, pages: [{ id: 'main', name: 'Main', nodes: nodes.map(([id, type, data], i) => ({ id, type, data: data ?? {}, position: { x: 0, y: i * 10 } })), edges: wires.map((w) => { const [s, t, h = 'next'] = w.split('>'); return { id: w, source: s, target: t, sourceHandle: h }; }) }] });
