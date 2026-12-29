import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { AudioPlayerStatus, NoSubscriberBehavior, StreamType, VoiceConnectionStatus, createAudioPlayer, createAudioResource, entersState, joinVoiceChannel } from '@discordjs/voice';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { open } from './net.js';
import * as P from './public.js';

const missing = (tool) => (e) => (e.code === 'ENOENT' ? new Error(`${tool} is not installed on this machine, so this cannot play`) : e);

/** Decodes any audio to raw PCM. Returns { stream, stop }. */
async function decode(track, seek = 0) {
  const kids = [];
  const run = (cmd, args) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    p.stdin.on('error', () => {}); // the reader closing early is normal when skipping
    kids.push(p); return p;
  };
  // ffmpeg may only read its pipe (or the one local file), so a crafted
  // playlist cannot make it open other files or addresses.
  const ff = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-protocol_whitelist', track.kind === 'file' ? 'file' : 'pipe', '-i', track.kind === 'file' ? track.path : 'pipe:0', ...(seek ? ['-ss', String(seek)] : []), '-vn', '-f', 's16le', '-ar', '48000', '-ac', '2', 'pipe:1']);
  let err = '';
  ff.stderr.on('data', (d) => { err = (err + d).slice(-500); });
  ff.on('error', (e) => ff.stdout.destroy(missing('ffmpeg')(e)));
  let source;
  const stop = () => { source?.destroy(); for (const k of kids) k.kill('SIGKILL'); };
  try {
    if (track.kind === 'url') {
      source = await open(track.url);
      if (source.statusCode >= 400) throw new Error(`The audio address answered ${source.statusCode}`);
      if (/^text\/html/i.test(source.headers['content-type'] ?? '')) throw new Error('That link opens a web page, not a sound. YouTube and Spotify links do not work, it has to be the audio file itself');
      source.on('error', () => ff.stdin.end());
      source.pipe(ff.stdin);
    } else if (track.kind === 'speech') {
      const say = run('espeak-ng', ['--stdin', '--stdout', '-v', track.voice, '-s', String(track.speed)]);
      say.on('error', (e) => ff.stdout.destroy(missing('espeak-ng')(e)));
      say.stdout.pipe(ff.stdin);
      say.stdin.end(track.text);
    }
    // Wait for real sound, so a broken file never counts as "started".
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('No sound arrived in 20 seconds')), 20_000);
      const done = (f) => (v) => { clearTimeout(t); f(v); };
      ff.stdout.once('readable', done(() => (ff.stdout.readableLength ? ok() : no(new Error('It has no playable sound')))));
      ff.stdout.once('error', done(no)); ff.stdout.once('close', done(() => no(new Error('It has no playable sound'))));
    });
  } catch (e) { stop(); await new Promise((r) => setTimeout(r, 50)); throw err && /no playable/.test(e.message) ? new Error(`It has no playable sound (${err.trim().split('\n').at(-1).slice(0, 150)})`) : e; }
  return { stream: ff.stdout, stop };
}

const pub = (t) => t && { id: t.id, title: t.title, requested_by: t.by ?? null, link: t.url ?? null };

/** One player and queue per server. */
export class Session {
  constructor(guildId, emit) {
    Object.assign(this, { guildId, emit, queue: [], now: null, loop: 'off', volume: 1, nextId: 1, channel: null, connection: null, base: 0, ticket: 0 });
    this.player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
    this.player.on('error', (e) => { this.failed = e.message; });
    this.player.on('stateChange', (was, is) => {
      if (is.status === AudioPlayerStatus.Playing && was.status === AudioPlayerStatus.Buffering && !this.quiet) this.tell('start');
      if (is.status === AudioPlayerStatus.Idle && was.status !== AudioPlayerStatus.Idle) this.finished();
    });
  }
  tell(kind, extra = {}) { this.emit(`voice:${kind}`, { track: pub(this.now), queue_length: this.queue.length, channel: P.channel(this.channel), server: P.server(this.channel?.guild), ...extra }); }
  add(track, when = 'add to queue') {
    if (this.queue.length >= 500) throw new Error('The queue is full (500)');
    track.id = this.nextId++;
    if (when === 'add to queue') this.queue.push(track); else this.queue.unshift(track);
    if (!this.now) this.play(this.queue.shift());
    else if (when === 'now') this.skip();
    return pub(track);
  }
  /** Adds a track, and when it is up right away, waits to see that it really plays. */
  async put(track, when) {
    const out = this.add(track, when);
    if (this.now === track) { await this.loading; if (track.error) throw new Error(track.error); }
    return out;
  }
  play(track, seek = 0) { return this.loading = this.load(track, seek); }
  async load(track, seek) {
    const ticket = ++this.ticket; // a newer play() or stop() cancels this one
    this.source?.stop(); this.source = null; this.now = track; this.failed = null; this.base = seek; this.quiet = seek > 0;
    try {
      const source = await decode(track, seek);
      if (ticket !== this.ticket) return source.stop();
      this.source = source;
      this.resource = createAudioResource(source.stream, { inputType: StreamType.Raw, inlineVolume: true });
      this.resource.volume.setVolume(this.volume);
      this.player.play(this.resource);
    } catch (e) {
      if (ticket !== this.ticket) return;
      this.failed = track.error = e.message; this.finished();
    }
  }
  finished() {
    const track = this.now; if (!track) return;
    const text = this.failed;
    this.source?.stop(); this.source = null; this.resource = null;
    this.tell(text ? 'error' : 'end', text ? { text } : {});
    // A failing track is never looped, or it would fail forever.
    const next = text ? this.queue.shift() : this.loop === 'track' && !this.skipping ? track : (this.loop === 'queue' && this.queue.push(track), this.queue.shift());
    this.skipping = false; this.now = null;
    if (next) this.play(next); else this.tell('empty');
  }
  skip() {
    if (!this.now) throw new Error('Nothing is playing');
    this.skipping = true;
    if (!this.player.stop(true)) { this.ticket++; this.finished(); }
    return this;
  }
  stop() { this.queue = []; this.ticket++; this.now = null; this.source?.stop(); this.source = null; this.player.stop(true); }
  pause() { if (!this.player.pause(true)) throw new Error('Nothing is playing'); }
  resume() { if (!this.player.unpause()) throw new Error('Nothing is paused'); }
  async seek(s) { if (!this.now) throw new Error('Nothing is playing'); if (!(s >= 0)) throw new Error('Pick a time of 0 or more'); await this.play(this.now, s); }
  setVolume(p) { if (!(p >= 0 && p <= 200)) throw new Error('Volume goes from 0 to 200'); this.volume = p / 100; this.resource?.volume.setVolume(this.volume); }
  shuffle() { for (let i = this.queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; } return this; }
  remove(n) { const [t] = this.queue.splice(n - 1, n >= 1 ? 1 : 0); if (!t) throw new Error(`There is no track ${n} in the queue`); return pub(t); }
  state() {
    const position = this.now ? Math.floor(this.base + (this.resource?.playbackDuration ?? 0) / 1000) : 0;
    return { now: pub(this.now), position, paused: this.player.state.status === AudioPlayerStatus.Paused, volume: Math.round(this.volume * 100), loop: this.loop, length: this.queue.length, tracks: this.queue.map(pub), text: this.queue.map((t, i) => `${i + 1}. ${t.title}`).join('\n') || 'The queue is empty' };
  }
}

export class Voice {
  constructor(bot) { this.bot = bot; this.sessions = new Map(); }
  session(guildId) { const s = this.sessions.get(guildId); if (!s) throw new Error('The bot is not in a voice channel here'); return s; }
  async join(channel) {
    if (!channel?.isVoiceBased?.()) throw new Error('That is not a voice channel');
    let s = this.sessions.get(channel.guild.id);
    if (s?.connection && s.channel.id === channel.id && s.connection.state.status === VoiceConnectionStatus.Ready) return s;
    if (!channel.joinable) throw new Error(`The bot may not join ${channel.name}`);
    if (!s) this.sessions.set(channel.guild.id, s = new Session(channel.guild.id, (e, v) => { if (e === 'voice:error') this.bot.log(`Could not play ${v.track?.title}: ${v.text}`); this.bot.internal(e, v); }));
    s.channel = channel;
    // The group keeps two bots in one server from sharing a connection.
    const c = joinVoiceChannel({ channelId: channel.id, guildId: channel.guild.id, group: this.bot.id, adapterCreator: channel.guild.voiceAdapterCreator, selfDeaf: !this.bot.uses('start.speaking') });
    if (c !== s.connection) { s.connection = c; c.subscribe(s.player); this.watch(s, c); }
    try { await entersState(c, VoiceConnectionStatus.Ready, 20_000); } catch {
      const stuck = c.state.status; this.leave(channel.guild.id);
      throw new Error(stuck === VoiceConnectionStatus.Signalling ? 'Discord did not let the bot into the voice channel in 20 seconds. Try again, and check its Connect permission.' : 'Could not reach the voice server in 20 seconds. Check that this machine may send UDP to the internet.');
    }
    this.bot.log(`Joined ${channel.name}`);
    return s;
  }
  /** Joins, and makes sure that people there can hear what comes next. */
  async speakIn(channel) {
    const me = channel.guild?.members.me;
    if (channel.isVoiceBased?.() && me && !channel.permissionsFor(me).has(PermissionFlagsBits.Speak) && channel.type !== ChannelType.GuildStageVoice) throw new Error(`The bot may not speak in ${channel.name}. Give it the Speak permission there.`);
    const s = await this.join(channel);
    if (me?.voice.serverMute) throw new Error('Someone muted the bot in this server. Right-click it in the voice channel and turn off Server Mute.');
    if (channel.type === ChannelType.GuildStageVoice && me?.voice.suppress !== false) await me.voice.setSuppressed(false).catch(() => { throw new Error('The bot is in the audience of this stage. Make it a stage moderator, or invite it to speak.'); });
    // Voice is end-to-end encrypted. The people there first have to exchange keys with
    // the bot, and until then they hear nothing. With nobody there, there is no exchange.
    const sealed = () => { const d = s.connection?.state.networking?.state.dave; return !d || d.protocolVersion === 0 || d.session?.ready; };
    const alone = () => !channel.guild.voiceStates.cache.some((v) => v.channelId === s.channel.id && v.id !== me?.id && !v.member?.user.bot);
    for (const end = Date.now() + 15_000; !sealed() && !alone(); await sleep(50)) {
      if (this.sessions.get(s.guildId) !== s) throw new Error('The bot was disconnected from voice');
      if (Date.now() > end) throw new Error('Discord did not finish the voice encryption in 15 seconds, so nobody would hear the bot. Have it leave and join again.');
    }
    return s;
  }
  watch(s, c) {
    c.on('error', (e) => this.bot.log(`Voice: ${e.message}`));
    c.receiver.speaking.on('start', (id) => this.bot.internal('voice:speaking', { user: P.user(this.bot.client?.users.cache.get(id)) ?? { id, mention: `<@${id}>` }, channel: P.channel(s.channel), server: P.server(s.channel.guild) }));
    c.on(VoiceConnectionStatus.Disconnected, async () => {
      try { // moved to another channel, or really gone?
        await Promise.race([entersState(c, VoiceConnectionStatus.Signalling, 5000), entersState(c, VoiceConnectionStatus.Connecting, 5000)]);
        s.channel = this.bot.client?.channels.cache.get(c.joinConfig.channelId) ?? s.channel;
      } catch { if (s.connection === c) this.leave(s.guildId); }
    });
  }
  leave(guildId) {
    const s = this.sessions.get(guildId); if (!s) return;
    this.sessions.delete(guildId); s.stop();
    if (s.connection && s.connection.state.status !== VoiceConnectionStatus.Destroyed) s.connection.destroy();
  }
  close() { for (const id of [...this.sessions.keys()]) this.leave(id); }
}
