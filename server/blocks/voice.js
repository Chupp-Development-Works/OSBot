import * as P from '../public.js';
import { show } from '../template.js';

const V = (type, title, fields, run, more = {}) => ({ type, kind: 'action', category: 'Voice', title, fields, run, discord: true, intents: ['GuildVoiceStates'], ...more });
const who = { key: 'user', label: 'Member', kind: 'user', default: '{{user.id}}', required: true };
const vc = { key: 'channel', label: 'Voice channel', kind: 'channel', of: 'voice', none: 'The one they are in' };
const theirs = async (c, x) => {
  if (c.channel) return x.channel(c.channel);
  const m = await x.member(x.vars.user?.id); if (!m.voice.channel) throw new Error('They are not in a voice channel'); return m.voice.channel;
};
const inVoice = async (c, x) => { const m = await x.member(c.user); if (!m.voice.channel) throw new Error('They are not in a voice channel'); return m.voice; };
const S = async (x) => x.voice.session((await x.guild()).id);
const queued = (s) => ({ result: s.state() });

export default [
  V('voice.join', 'Join voice', [vc], async (c, x) => { await x.voice.join(await theirs(c, x)); }),
  V('voice.leave', 'Leave voice', [], async (c, x) => { x.voice.leave((await x.guild()).id); }),
  V('voice.play', 'Play audio', [
    { key: 'from', label: 'Address or file name', kind: 'text', required: true, help: 'A direct link to audio (mp3, ogg, a radio stream), an uploaded file, or a file from the bot\'s files folder.' },
    { key: 'title', label: 'Title', kind: 'text' }, { key: 'when', label: 'When', kind: 'select', options: ['add to queue', 'next', 'now'], default: 'add to queue' }, vc],
  async (c, x) => { const s = await x.voice.speakIn(await theirs(c, x)); return { result: await s.put(x.track(c.from, show(c.title), P.user(x.vars.user ?? {})), c.when) }; }, { saveAs: 'track', help: 'Joins first if needed.' }),
  V('voice.say', 'Speak text', [{ key: 'text', label: 'Text', kind: 'area', required: true }, { key: 'voice', label: 'Voice', kind: 'text', default: 'en-us', help: 'An espeak-ng voice, such as en-gb, es or de.' }, { key: 'speed', label: 'Words per minute', kind: 'number', default: 165 }, { key: 'when', label: 'When', kind: 'select', options: ['add to queue', 'next', 'now'], default: 'next' }, vc],
    async (c, x) => { const text = show(c.text).trim().slice(0, 1000); if (!text) throw new Error('There is no text to say'); if (!/^[\w+-]{1,40}$/.test(c.voice)) throw new Error('That is not a voice name'); const s = await x.voice.speakIn(await theirs(c, x)); return { result: await s.put({ kind: 'speech', title: text.slice(0, 80), text, voice: c.voice, speed: Math.min(Math.max(c.speed || 165, 80), 400) }, c.when) }; }, { saveAs: 'track' }),
  V('voice.skip', 'Skip', [], async (c, x) => queued((await S(x)).skip()), { saveAs: 'queue' }),
  V('voice.stop', 'Stop and clear queue', [], async (c, x) => { (await S(x)).stop(); }),
  V('voice.pause', 'Pause', [], async (c, x) => { (await S(x)).pause(); }),
  V('voice.resume', 'Resume', [], async (c, x) => { (await S(x)).resume(); }),
  V('voice.seek', 'Jump to time', [{ key: 'seconds', label: 'Seconds from the start', kind: 'number', required: true }], async (c, x) => { await (await S(x)).seek(c.seconds); }, { help: 'Works for files and links, not live radio.' }),
  V('voice.volume', 'Set volume', [{ key: 'percent', label: 'Percent', kind: 'number', default: 50, required: true }], async (c, x) => { (await S(x)).setVolume(c.percent); }),
  V('voice.loop', 'Loop', [{ key: 'mode', label: 'Loop', kind: 'select', options: ['off', 'track', 'queue'], default: 'track' }], async (c, x) => { (await S(x)).loop = c.mode; }),
  V('voice.shuffle', 'Shuffle queue', [], async (c, x) => queued((await S(x)).shuffle()), { saveAs: 'queue' }),
  V('voice.remove', 'Remove from queue', [{ key: 'position', label: 'Position', kind: 'number', default: 1, required: true }], async (c, x) => ({ result: (await S(x)).remove(c.position) }), { saveAs: 'track' }),
  V('voice.queue', 'Get queue', [], async (c, x) => queued(await S(x)), { saveAs: 'queue', help: '{{queue.now.title}}, {{queue.position}}, {{queue.text}}, {{queue.tracks}}.' }),
  V('voice.where', 'Find member in voice', [who], async (c, x) => { const ch = (await x.member(c.user)).voice.channel; return ch ? { port: 'found', result: { ...P.channel(ch), members: P.list(ch.members, P.member) } } : { port: 'not in voice' }; }, { ports: ['found', 'not in voice'], dryPort: 'found', saveAs: 'voice' }),
  V('voice.members', 'Get people in voice', [{ ...vc, required: true, none: undefined }], async (c, x) => ({ result: P.list((await x.channel(c.channel)).members, P.member) }), { saveAs: 'members' }),
  V('voice.move', 'Move member', [who, { ...vc, label: 'To voice channel', required: true, none: undefined }], async (c, x) => { await (await inVoice(c, x)).setChannel(await x.channel(c.channel)); }),
  V('voice.kick', 'Disconnect member', [who], async (c, x) => { await (await inVoice(c, x)).disconnect(); }),
  V('voice.mute', 'Mute member', [who, { key: 'on', label: 'Muted', kind: 'bool', default: true }], async (c, x) => { await (await inVoice(c, x)).setMute(!!c.on); }),
  V('voice.deafen', 'Deafen member', [who, { key: 'on', label: 'Deafened', kind: 'bool', default: true }], async (c, x) => { await (await inVoice(c, x)).setDeaf(!!c.on); }),
  V('voice.status', 'Set voice channel status', [vc, { key: 'text', label: 'Status', kind: 'text' }], async (c, x) => { await (await theirs(c, x)).setStatus(show(c.text) || null); }),
  V('voice.sound', 'Play soundboard sound', [{ key: 'sound', label: 'Sound name or ID', kind: 'text', required: true }, vc], async (c, x) => {
    const ch = await theirs(c, x); await x.voice.join(ch); const list = await (await x.guild()).soundboardSounds.fetch(); const n = show(c.sound).toLowerCase();
    const s = list.find((y) => y.soundId === n || y.name.toLowerCase() === n); if (!s) throw new Error(`This server has no sound called "${show(c.sound)}"`);
    await ch.sendSoundboardSound(s);
  }),
  V('voice.sounds', 'Get soundboard sounds', [], async (c, x) => ({ result: P.list(await (await x.guild()).soundboardSounds.fetch(), P.sound) }), { saveAs: 'sounds' }),
  V('stage.start', 'Start stage', [{ ...vc, of: 'stage', label: 'Stage channel', required: true, none: undefined }, { key: 'topic', label: 'Topic', kind: 'text', required: true }], async (c, x) => ({ result: P.stage(await (await x.guild()).stageInstances.create(await x.channel(c.channel), { topic: show(c.topic) })) }), { saveAs: 'stage' }),
  V('stage.end', 'End stage', [{ ...vc, of: 'stage', label: 'Stage channel', required: true, none: undefined }], async (c, x) => { await (await x.guild()).stageInstances.delete(await x.channel(c.channel)); }),
  V('stage.speaker', 'Make stage speaker', [who, { key: 'on', label: 'Can speak', kind: 'bool', default: true }], async (c, x) => { await (await inVoice(c, x)).setSuppressed(!c.on); }),
];
