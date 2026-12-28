import crypto from 'node:crypto';
import path from 'node:path';
import { readJson, writeJson } from './store.js';

const DAY = 86400_000;
const same = (a, b) => { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const hash = (password, salt) => crypto.scryptSync(password, salt, 32).toString('hex');

/** Two ways in. With CF_ACCESS_TEAM and CF_ACCESS_AUD set, every request must
 *  carry a valid Cloudflare Access pass and there is no password at all, so
 *  reaching the port directly gets nobody in. Otherwise there is a password. */
export class Auth {
  constructor(dir, env = process.env) {
    this.file = path.join(dir, 'auth.json');
    this.team = env.CF_ACCESS_TEAM?.replace(/^https?:\/\//, '').replace(/\.cloudflareaccess\.com.*$/, '').trim();
    this.aud = env.CF_ACCESS_AUD?.trim();
    if (!!this.team !== !!this.aud) throw new Error('Set both CF_ACCESS_TEAM and CF_ACCESS_AUD, or neither');
    this.mode = this.team ? 'access' : 'password';
    this.keys = new Map(); this.fetched = 0; this.tries = new Map();
    const saved = readJson(this.file, null) ?? {};
    this.key = saved.key ?? crypto.randomBytes(32).toString('hex');
    if (this.mode === 'password') {
      const given = env.OSBOT_PASSWORD;
      if (given) { this.salt = 'env'; this.hash = hash(given, crypto.createHash('sha256').update(this.key).digest()); this.saltBytes = crypto.createHash('sha256').update(this.key).digest(); } else {
        if (!saved.hash) { this.fresh = crypto.randomBytes(12).toString('base64url'); saved.salt = crypto.randomBytes(16).toString('hex'); saved.hash = hash(this.fresh, saved.salt); }
        this.saltBytes = saved.salt; this.hash = saved.hash;
      }
    }
    writeJson(this.file, { ...saved, key: this.key }, 0o600);
  }
  // Changing the password changes the signing key, which signs everyone out.
  sign(exp) { return crypto.createHmac('sha256', this.key + this.hash).update(String(exp)).digest('base64url'); }
  login(password, ip) {
    const now = Date.now(); const t = this.tries.get(ip);
    if (this.tries.size > 5000) this.tries.clear();
    const slot = t && t.until > now ? t : { n: 0, until: now + 15 * 60_000 };
    if (slot.n >= 8) throw Object.assign(new Error('Too many tries. Wait 15 minutes.'), { status: 429 });
    slot.n++; this.tries.set(ip, slot);
    if (typeof password !== 'string' || password.length > 500 || !same(hash(password, this.saltBytes), this.hash)) throw Object.assign(new Error('Wrong password'), { status: 401 });
    this.tries.delete(ip);
    const exp = now + 30 * DAY; return `${exp}.${this.sign(exp)}`;
  }
  async check(req) {
    if (this.mode === 'access') return this.access(req.headers['cf-access-jwt-assertion']);
    const m = (req.headers.cookie ?? '').match(/(?:^|;\s*)osbot=(\d+)\.([\w-]+)/);
    return m && Number(m[1]) > Date.now() && same(this.sign(m[1]), m[2]) ? { name: 'Owner' } : null;
  }
  async loadKeys() {
    if (Date.now() - this.fetched < 60_000) return; // at most once a minute, even for junk key ids
    this.fetched = Date.now();
    const r = await fetch(`https://${this.team}.cloudflareaccess.com/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`Cloudflare Access answered ${r.status}`);
    this.setKeys((await r.json()).keys);
  }
  setKeys(list) { this.keys = new Map(list.map((k) => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })])); }
  async access(token) {
    try {
      const [h, p, s, extra] = String(token ?? '').split('.'); if (!s || extra !== undefined) return null;
      const head = JSON.parse(Buffer.from(h, 'base64url')); if (head.alg !== 'RS256') return null;
      if (!this.keys.has(head.kid)) await this.loadKeys();
      const key = this.keys.get(head.kid); if (!key) return null;
      if (!crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'))) return null;
      const c = JSON.parse(Buffer.from(p, 'base64url')); const now = Date.now() / 1000;
      if (![].concat(c.aud).includes(this.aud) || c.iss !== `https://${this.team}.cloudflareaccess.com` || !(c.exp > now) || (c.nbf && c.nbf > now + 60)) return null;
      return { name: c.email ?? 'Owner' };
    } catch (e) { console.error('Cloudflare Access check failed:', e.message); return null; }
  }
}
