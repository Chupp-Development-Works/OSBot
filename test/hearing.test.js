// The whole way: a slash command, the real voice library, real encryption, and a listener who has to hear it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { ID, fakeDiscord, flow, until } from './fake-discord.js';
import { fakeVoice } from './fake-voice.js';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // the stand-in voice server signs its own certificate
const fake = await fakeDiscord(); process.env.DISCORD_API = fake.url; const { createApp } = await import('../server/index.js');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'osbot-h-')); const app = await createApp({ dataDir, env: { OSBOT_PASSWORD: 'x' } }); const bot = app.bots.get('main'); bot.private.token = 'MTIz.abc.def';
fs.mkdirSync(bot.filesDir, { recursive: true }); execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.6', path.join(bot.filesDir, 'beep.mp3')]);
const ends = []; const emit = bot.emit.bind(bot); bot.emit = (t, d) => { if (t === 'run' && d.status !== 'running') ends.push(d); emit(t, d); };
await bot.setFlow(flow([['c', 'start.command', { name: 'beep' }], ['p', 'voice.play', { from: 'beep.mp3' }]], ['c>p'])); await bot.start();
test.after(async () => { await app.close(); await fake.close(); fs.rmSync(dataDir, { recursive: true }); });
const beep = async () => { ends.length = 0; fake.interact(2, { id: '1', name: 'beep', type: 1 }); return until(() => ends[0], 'the run to end', 20_000); };
const server = async (t, opts) => { const v = await fakeVoice({ listener: ID.user, bot: ID.app, channel: ID.voice, ...opts }); fake.state.voice = v.endpoint; t.after(async () => { bot.voice.close(); fake.state.voiceState = null; await v.close(); }); return v; };

for (const [name, opts] of [['with encryption', {}], ['when the keys take a while', { handshake: 1200 }], ['without encryption', { dave: 0 }]]) test(`the listener hears it ${name}`, async (t) => {
  const v = await server(t, opts); const run = await beep(); assert.equal(run.status, 'ok', run.error);
  await until(() => v.heard.loud >= 20, `sound, but heard ${JSON.stringify({ ...v.heard, identify: undefined })}`); assert.equal(v.heard.plain, 0, 'nothing leaves before the keys are ready'); assert.equal(v.heard.unreadable, 0);
});
test('a muted bot says so', async (t) => { await server(t); fake.state.voiceState = { mute: true }; const run = await beep(); assert.equal(run.status, 'failed'); assert.match(run.error, /muted the bot/); });
test('a web page or a missing file fails the block, with the reason', async (t) => {
  await server(t); bot.voice.close(); const web = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<html>'); }); await new Promise((ok) => web.listen(0, '127.0.0.1', ok)); t.after(() => web.close());
  const { Session } = await import('../server/voice.js'); const s = new Session('1', () => {}); t.after(() => s.stop());
  await assert.rejects(s.put({ kind: 'file', path: path.join(dataDir, 'none.mp3'), title: 'none' }), /playable/);
  const real = http.request; http.request = (u, o, f) => real(`http://127.0.0.1:${web.address().port}/`, { ...o, lookup: undefined }, f); t.after(() => { http.request = real; });
  await bot.setFlow(flow([['c', 'start.command', { name: 'beep' }], ['p', 'voice.play', { from: 'http://videos.example/watch' }]], ['c>p'])); assert.match((await beep()).error, /opens a web page/);
});
