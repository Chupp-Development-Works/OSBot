// What each block needs in Discord, so the invite link asks for enough and errors can say what's missing.
import { PermissionFlagsBits as F, PermissionsBitField } from 'discord.js';

const BASE = ['ViewChannel', 'SendMessages', 'SendMessagesInThreads', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'AddReactions', 'UseExternalEmojis'];
const NEEDS = {
  ManageMessages: 'msg.purge msg.delete msg.unreact msg.publish msg.embeds', PinMessages: 'msg.pin msg.unpin', SendPolls: 'msg.poll', ManageWebhooks: 'msg.webhook msg.follow hook.list hook.create hook.delete on.webhooksUpdate',
  ManageRoles: 'mem.addRole mem.removeRole mem.toggleRole role.create role.edit role.delete role.move role.permissions chan.permission', ModerateMembers: 'mem.timeout', KickMembers: 'mem.kick mem.prune', BanMembers: 'mem.ban mem.unban mem.bans mem.banMany on.guildBanAdd on.guildBanRemove', ManageNicknames: 'mem.nick', ChangeNickname: 'bot.here',
  ManageChannels: 'forum.sort chan.create chan.edit chan.delete chan.clone chan.move chan.permission forum.sort stage.start stage.end stage.topic on.inviteCreate on.inviteDelete', CreateInstantInvite: 'chan.invite', ManageGuild: 'chan.invites chan.deleteInvite srv.edit srv.welcome srv.pause srv.templates srv.newTemplate srv.integrations mem.prune mem.banMany automod.create automod.delete automod.list automod.edit on.autoModerationActionExecution on.autoModerationRuleCreate on.autoModerationRuleDelete on.autoModerationRuleUpdate',
  ViewAuditLog: 'srv.audit on.guildAuditLogEntryCreate', CreatePublicThreads: 'thread.create thread.post', CreatePrivateThreads: 'thread.create', ManageThreads: 'thread.edit thread.tags thread.remove thread.archived',
  ManageGuildExpressions: 'emoji.delete emoji.edit sticker.delete sticker.edit sound.delete', CreateGuildExpressions: 'emoji.create sticker.create sound.create', CreateEvents: 'event.create', ManageEvents: 'event.create event.status event.delete event.edit',
  Connect: 'voice.join voice.play voice.say voice.sound', Speak: 'voice.join voice.play voice.say voice.sound', UseSoundboard: 'voice.sound', UseExternalSounds: 'voice.sound', SetVoiceChannelStatus: 'voice.status', MoveMembers: 'voice.move voice.kick', MuteMembers: 'voice.mute stage.start stage.end stage.topic stage.speaker', DeafenMembers: 'voice.deafen', RequestToSpeak: 'stage.speaker',
};
const BY_BLOCK = new Map(); for (const [name, types] of Object.entries(NEEDS)) for (const t of types.split(' ')) BY_BLOCK.set(t, [...(BY_BLOCK.get(t) ?? []), name]);
// Discord's own words, where they differ from the name in its API.
const SAYS = { ManageGuild: 'Manage Server', ModerateMembers: 'Time out members', ManageGuildExpressions: 'Manage Expressions', CreateGuildExpressions: 'Create Expressions', SendPolls: 'Create Polls', CreateInstantInvite: 'Create Invite', UseSoundboard: 'Use Soundboard', ViewChannel: 'View Channels', SendMessagesInThreads: 'Send Messages in Threads' };
export const say = (names) => names.map((n) => SAYS[n] ?? n.replace(/([a-z])([A-Z])/g, '$1 $2'));

export const typesWithNeeds = [...BY_BLOCK.keys()];
export const needs = (type) => BY_BLOCK.get(type) ?? [];
export const needed = (types) => [...new Set([...BASE, ...[...types].flatMap(needs)])];
/** The number an invite link takes. */
export const bits = (names) => String(names.reduce((n, p) => n | F[p], 0n));
export const lacking = (member, names) => (member ? names.filter((n) => !member.permissions.has(PermissionsBitField.Flags[n])) : []);

/** Discord's bare "Missing Permissions", in words that say what to do. */
export function explain(e, type, me) {
  if (e.code === 50013) {
    const names = needs(type); const gone = lacking(me, names);
    if (gone.length) return `The bot is missing a permission in this server: ${say(gone).join(', ')}. Invite it again from Settings to add it.`;
    if (/^(role|mem)\./.test(type)) return "Discord doesn't let the bot do this. In the server's settings, under Roles, drag the bot's role above that role or person. Nobody can change the owner.";
    return `Discord doesn't let the bot do this here. Check what it may do in this channel${names.length ? `: ${say(names).join(', ')}` : ''}.`;
  }
  if (e.code === 50001) return "The bot can't see that channel or server. Give it View Channel there.";
  if (e.code === 50007) return "Discord didn't deliver the DM. That person doesn't take messages from this bot.";
  return e.message;
}
