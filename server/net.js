import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

// Flows often put user text into URLs. Without this guard a Discord user could
// make the bot read other services on the home network.
const PRIVATE = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) PRIVATE.addSubnet(ip, bits, 'ipv4');
for (const [ip, bits] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE.addSubnet(ip, bits, 'ipv6');

export function isPrivate(ip) {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return PRIVATE.check(mapped[1], 'ipv4');
  if (/^::ffff:/i.test(ip)) return true;
  return PRIVATE.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');
}
const refuse = (host) => new Error(`${host} is on the local network. Turn on "Allow home network" on the block if you meant that.`);

// Checked inside the socket's own DNS lookup, so the address that was approved
// is the address that gets connected to.
const guardedLookup = (host, opts, cb) =>
  dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    if (list.some((a) => isPrivate(a.address))) return cb(refuse(host));
    return opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });

/** Opens a request and resolves with the live response stream. */
export function open(url, { method = 'GET', headers = {}, body, local = false, signal, timeout = 15000 } = {}, hops = 0) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch { return reject(new Error(`"${url}" is not a web address`)); }
    if (!/^https?:$/.test(u.protocol)) return reject(new Error('Only http and https addresses work here'));
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!local && net.isIP(host) && isPrivate(host)) return reject(refuse(host));
    const req = (u.protocol === 'https:' ? https : http).request(u, {
      method, signal, headers: { 'user-agent': 'OSBot', 'accept-encoding': 'identity', ...headers },
      ...(local ? {} : { lookup: guardedLookup }),
    });
    const timer = setTimeout(() => req.destroy(new Error(`${u.host} did not answer in ${timeout / 1000}s`)), timeout);
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    req.on('response', (res) => {
      clearTimeout(timer);
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (hops >= 5) return reject(new Error('Too many redirects'));
        const next = new URL(res.headers.location, u);
        const keep = res.statusCode >= 307;
        const sameHost = next.origin === u.origin;
        const h = sameHost ? headers : {}; // never forward auth headers to another host
        return resolve(open(next.href, { method: keep ? method : 'GET', headers: h, body: keep ? body : undefined, local, signal, timeout }, hops + 1));
      }
      resolve(res);
    });
    req.end(body);
  });
}

export async function download(url, opts = {}) {
  const max = opts.max ?? 10_000_000;
  const res = await open(url, opts);
  const chunks = [];
  let size = 0;
  const timer = setTimeout(() => res.destroy(new Error('Download took too long')), 30000);
  try {
    for await (const c of res) {
      size += c.length;
      if (size > max) { res.destroy(); throw new Error(`Response is larger than ${Math.round(max / 1e6)} MB`); }
      chunks.push(c);
    }
  } finally { clearTimeout(timer); }
  return { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) };
}
