// Real ffmpeg, real player, no Discord voice server: queue and playback logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { Session } from '../server/voice.js';
import { until } from './fake-discord.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osbot-v-')); test.after(() => fs.rmSync(dir, { recursive: true }));
const tone = (name, s) => { const f = path.join(dir, name); execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${s}`, f]); return f; };
const short = tone('short.mp3', 0.5); const long = tone('long.ogg', 30); const track = (p) => ({ kind: 'file', path: p, title: path.basename(p) });
/** Stands in for a ready connection, so the player really sends packets. */
const session = (t) => { const log = []; const s = new Session('1', (e, v) => log.push([e, v.track?.title, v.text])); const packets = []; const c = { state: { status: 'ready' }, prepareAudioPacket: (b) => packets.push(b), dispatchAudio: () => true, setSpeaking() {}, onSubscriptionRemoved() {} }; s.player.subscribe(c); t.after(() => s.stop()); return { s, log, packets }; };

test('plays a queue in order and reports it', async (t) => { const { s, log, packets } = session(t); s.add(track(short)); s.add({ ...track(short), title: 'second' }); await until(() => log.some((l) => l[0] === 'voice:empty'), 'queue end', 8000); assert.deepEqual(log.map((l) => l.slice(0, 2)), [['voice:start', 'short.mp3'], ['voice:end', 'short.mp3'], ['voice:start', 'second'], ['voice:end', 'second'], ['voice:empty', undefined]]); assert.ok(packets.length > 30, `${packets.length} packets`); });
test('skip, pause, seek, volume, remove', async (t) => {
  const { s, log } = session(t); s.add(track(long)); await until(() => log.length); s.add({ ...track(long), title: 'b' }); s.add({ ...track(long), title: 'c' }); s.add({ ...track(long), title: 'now!' }, 'next'); assert.deepEqual(s.state().tracks.map((x) => x.title), ['now!', 'b', 'c']);
  s.skip(); await until(() => s.now?.title === 'now!' && log.at(-1)[0] === 'voice:start'); assert.equal(s.remove(2).title, 'c'); assert.throws(() => s.remove(9)); s.pause(); assert.ok(s.state().paused); s.resume(); s.setVolume(30); assert.equal(s.resource.volume.volume, 0.3); assert.throws(() => s.setVolume(500));
  const starts = log.filter((l) => l[0] === 'voice:start').length; await s.seek(20); await until(() => s.player.state.status === 'playing'); assert.ok(s.state().position >= 20); assert.equal(s.now.title, 'now!'); assert.equal(log.filter((l) => l[0] === 'voice:start').length, starts); assert.ok(!log.some((l) => l[0] === 'voice:error'), JSON.stringify(log));
  s.stop(); assert.equal(s.now, null); assert.throws(() => s.skip(), /Nothing/);
});
test('a broken file reports why and moves on, even when looping', async (t) => { const f = path.join(dir, 'bad.mp3'); fs.writeFileSync(f, 'not audio'); const { s, log } = session(t); s.loop = 'track'; s.add(track(f)); await until(() => log.some((l) => l[0] === 'voice:empty')); assert.equal(log[0][0], 'voice:error'); assert.ok(log[0][2]); assert.equal(log.length, 2); });
test('audio links cannot reach the home network', async (t) => { const srv = http.createServer((q, r) => fs.createReadStream(short).pipe(r)); await new Promise((ok) => srv.listen(0, ok)); t.after(() => srv.close()); const { s, log } = session(t); s.add({ kind: 'url', url: `http://127.0.0.1:${srv.address().port}/`, title: 'x' }); await until(() => log.length); assert.match(log[0][2], /local network/); });
test('speech without espeak-ng says so', { skip: fs.existsSync('/usr/bin/espeak-ng') }, async (t) => { const { s, log } = session(t); s.add({ kind: 'speech', title: 'hi', text: 'hi', voice: 'en-us', speed: 165 }); await until(() => log.length); assert.match(log[0][2], /espeak-ng is not installed/); });
test('speech', { skip: !fs.existsSync('/usr/bin/espeak-ng') }, async (t) => { const { s, log, packets } = session(t); s.add({ kind: 'speech', title: 'hi', text: 'hello there', voice: 'en-us', speed: 165 }); await until(() => log.some((l) => l[0] === 'voice:empty')); assert.equal(log[0][0], 'voice:start'); assert.ok(packets.length > 20); });
