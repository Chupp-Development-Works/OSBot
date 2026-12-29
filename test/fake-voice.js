// A small stand-in for a Discord voice server, with the real end-to-end encryption (DAVE):
// it plays the voice gateway, the UDP side, and one listener who has to be able to hear the bot.
import crypto from 'node:crypto';
import dgram from 'node:dgram';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { WebSocketServer } from 'ws';
import OpusScript from 'opusscript';

const require = createRequire(import.meta.url); const Davey = createRequire(require.resolve('@discordjs/voice'))('@snazzah/davey');
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; }; const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }; const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
/** MLS writes a length in 1, 2 or 4 bytes. */
const vec = (b) => Buffer.concat([b.length < 64 ? Buffer.from([b.length]) : b.length < 16384 ? u16(b.length | 0x4000) : u32((b.length | 0x80000000) >>> 0), b]);

/** handshake: ms before the listener lets the bot in, as on a slow connection. dave: 0 turns encryption off. */
export async function fakeVoice({ handshake = 0, dave = 1, listener, bot, channel }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osbot-tls-')); const key = path.join(dir, 'k'); const cert = path.join(dir, 'c');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }); fs.rmSync(dir, { recursive: true }); const wss = new WebSocketServer({ server }); const udp = dgram.createSocket('udp4');
  const heard = { packets: 0, plain: 0, loud: 0, peak: 0, unreadable: 0, ready: false }; const secret = crypto.randomBytes(32); const opus = new OpusScript(48000, 2);
  const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }); const pub = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-65); const sender = Buffer.concat([vec(pub), u16(1), vec(Buffer.from('discord'))]);
  const them = dave ? new Davey.DAVESession(dave, listener, channel) : null; them?.setExternalSender(sender);
  udp.on('message', (m, from) => {
    if (m.length === 74 && m.readUInt16BE(0) === 1) { const r = Buffer.alloc(74); r.writeUInt16BE(2, 0); r.writeUInt16BE(70, 2); m.copy(r, 4, 4, 8); r.write('127.0.0.1', 8); r.writeUInt16BE(from.port, 72); return udp.send(r, from.port, from.address); }
    if (m.length < 33 || m[0] !== 0x80) return; // keep-alive
    const nonce = Buffer.alloc(12); m.copy(nonce, 0, m.length - 4); const d = crypto.createDecipheriv('aes-256-gcm', secret, nonce); d.setAAD(m.subarray(0, 12)); d.setAuthTag(m.subarray(m.length - 20, m.length - 4)); let p = Buffer.concat([d.update(m.subarray(12, m.length - 20)), d.final()]);
    if (p.equals(Buffer.from([0xf8, 0xff, 0xfe]))) return; // silence
    heard.packets++; const sealed = p.length > 2 && p.readUInt16BE(p.length - 2) === 0xfafa;
    if (dave) { if (!sealed) { heard.plain++; return; } try { p = them.decrypt(bot, Davey.MediaType.AUDIO, p); } catch { heard.unreadable++; return; } }
    const pcm = Buffer.from(opus.decode(p)); let top = 0; for (let i = 0; i + 1 < pcm.length; i += 2) top = Math.max(top, Math.abs(pcm.readInt16LE(i))); heard.peak = Math.max(heard.peak, top); if (top > 500) heard.loud++;
  });
  await new Promise((ok) => udp.bind(0, '127.0.0.1', ok));
  wss.on('connection', (ws) => {
    let seq = 0; const send = (op, d) => ws.readyState === 1 && ws.send(JSON.stringify({ op, d, seq: ++seq })); const bin = (op, b) => ws.readyState === 1 && ws.send(Buffer.concat([u16(++seq), Buffer.from([op]), b]));
    send(8, { v: 8, heartbeat_interval: 20000 });
    ws.on('message', (raw, binary) => {
      if (!binary) { const { op, d } = JSON.parse(raw);
        if (op === 3) return send(6, { t: d.t }); if (op === 0) { heard.identify = d; return send(2, { ssrc: 7, ip: '127.0.0.1', port: udp.address().port, modes: ['aead_aes256_gcm_rtpsize'] }); }
        if (op === 1) { send(4, { mode: d.data.mode, secret_key: [...secret], dave_protocol_version: dave }); send(11, { user_ids: [listener] }); if (dave) bin(25, sender); }
        if (op === 5) heard.speaking = d.speaking; return; }
      if (raw[0] !== 26 || !dave) return; // the bot's key package: ask the listener to add the bot
      const pack = Buffer.from(raw.subarray(1));
      setTimeout(() => {
        const content = Buffer.concat([vec(u64(channel)), u64(0), Buffer.from([2]), u32(0), vec(Buffer.alloc(0)), Buffer.from([2]), u16(1), pack]); // group, epoch 0, external sender 0, Add
        const tbs = Buffer.concat([u16(1), u16(1), content]); const sig = crypto.sign('sha256', Buffer.concat([vec(Buffer.from('MLS 1.0 FramedContentTBS')), vec(tbs)]), pair.privateKey);
        const { commit, welcome } = them.processProposals(0, vec(Buffer.concat([u16(1), u16(1), content, vec(sig)])), [bot, listener]);
        them.processCommit(commit); bin(30, Buffer.concat([u16(0), welcome])); heard.ready = true;
      }, handshake);
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { heard, endpoint: `localhost:${server.address().port}`, close: () => { for (const c of wss.clients) c.terminate(); udp.close(); server.closeAllConnections(); return new Promise((ok) => server.close(ok)); } };
}
