// Turns discord.js objects into small plain ones. Flows, the run log and the
// data panel only ever see these, never a live client object.
import { ChannelType } from 'discord.js';
const ts = (d) => (d ? Math.floor(Number(d) / 1000) : null);
const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export const user = (u) => u && drop({ id: u.id, name: u.displayName ?? u.username, username: u.username, mention: `<@${u.id}>`, avatar: u.displayAvatarURL?.({ size: 256 }), bot: u.bot, created: ts(u.createdTimestamp) });
export const member = (m) => m && (m.user ? {
  ...user(m.user), name: m.displayName ?? m.nickname ?? m.user.username, nickname: m.nickname ?? null,
  roles: m.roles?.cache ? [...m.roles.cache.keys()].filter((id) => id !== m.guild.id) : [...(m.roles ?? [])],
  role_names: m.roles?.cache ? m.roles.cache.filter((r) => r.id !== m.guild.id).map((r) => r.name) : [],
  joined: ts(m.joinedTimestamp), boosting: !!m.premiumSinceTimestamp, timed_out_until: ts(m.communicationDisabledUntilTimestamp),
  voice_channel: m.voice?.channelId ?? null, permissions: m.permissions?.toArray?.() ?? [],
} : user(m));
export const channel = (c) => c && drop({ id: c.id, name: c.name ?? 'DM', type: ChannelType[c.type], mention: `<#${c.id}>`, topic: c.topic, category: c.parentId, position: c.rawPosition, nsfw: c.nsfw, archived: c.archived, locked: c.locked, owner: c.ownerId, url: c.url, user_count: c.isVoiceBased?.() ? c.members.size : undefined });
export const role = (r) => r && { id: r.id, name: r.name, mention: `<@&${r.id}>`, color: r.hexColor, position: r.rawPosition, member_count: r.members?.size };
export const server = (g) => g && { id: g.id, name: g.name, members: g.memberCount, owner: g.ownerId, icon: g.iconURL?.({ size: 256 }) ?? null, boosts: g.premiumSubscriptionCount ?? 0, boost_level: g.premiumTier, created: ts(g.createdTimestamp) };
export const file = (a) => a && { id: a.id, name: a.name, url: a.url, size: a.size, type: a.contentType, width: a.width, height: a.height };
/** The first person in the text. Discord's own list has no order, and counts whoever a reply is to. */
const mentioned = (m) => { const all = m.mentions?.users; if (!all?.size) return null; for (const [, id] of (m.content ?? '').matchAll(/<@!?(\d+)>/g)) if (all.has(id)) return user(all.get(id)); return null; };
export const message = (m) => m && drop({ id: m.id, content: m.content ?? '', url: m.url, author: user(m.author), channel_id: m.channelId, files: m.attachments ? [...m.attachments.values()].map(file) : [], reply_to: m.reference?.messageId ?? null, pinned: m.pinned, created: ts(m.createdTimestamp), mentions: m.mentions?.users ? [...m.mentions.users.values()].map(user) : [], mentioned: mentioned(m) });
export const emoji = (e) => e && { id: e.id, name: e.name, mention: e.toString(), url: e.imageURL?.() ?? null, animated: !!e.animated };
export const invite = (i) => i && { code: i.code, url: i.url, uses: i.uses, max_uses: i.maxUses, channel_id: i.channelId, inviter: user(i.inviter), expires: ts(i.expiresTimestamp) };
export const event = (e) => e && { id: e.id, name: e.name, description: e.description, status: e.status, starts: ts(e.scheduledStartTimestamp), ends: ts(e.scheduledEndTimestamp), url: e.url, channel_id: e.channelId, interested: e.userCount };
export const rule = (r) => r && { id: r.id, name: r.name, enabled: r.enabled, trigger: r.triggerType };
export const sound = (s) => s && { id: s.soundId, name: s.name, volume: s.volume, url: s.url };
export const sticker = (s) => s && { id: s.id, name: s.name, description: s.description, url: s.url };
export const stage = (s) => s && { id: s.id, topic: s.topic, channel_id: s.channelId };
export const webhook = (w) => w && { id: w.id, name: w.name, channel_id: w.channelId };
export const voice = (v) => v && { channel_id: v.channelId, muted: !!v.mute, deafened: !!v.deaf, self_muted: !!v.selfMute, self_deafened: !!v.selfDeaf, streaming: !!v.streaming, camera: !!v.selfVideo };
export const entitlement = (e) => e && { id: e.id, sku_id: e.skuId, user_id: e.userId, starts: ts(e.startsTimestamp), ends: ts(e.endsTimestamp) };
export const subscription = (s) => s && { id: s.id, user_id: s.userId, sku_ids: s.skuIds, status: s.status, ends: ts(s.currentPeriodEndTimestamp) };
export const template = (t) => t && { code: t.code, name: t.name, description: t.description, url: t.url, uses: t.usageCount };
export const audit = (a) => a && { id: a.id, action: a.action, reason: a.reason, user_id: a.executorId, target_id: a.targetId, changes: a.changes };
export const list = (c, f) => [...(c?.values?.() ?? c ?? [])].map(f);
