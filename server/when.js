// When a schedule runs. No dependencies, because the editor uses it too, to show the next time.
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const RANGE = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
const clocks = new Map();
/** The date and time on a clock in that time zone. */
export function clock(d, zone) {
  if (!clocks.has(zone ?? '')) { try { clocks.set(zone ?? '', new Intl.DateTimeFormat('en-US', { ...(zone ? { timeZone: zone } : {}), hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short' })); } catch { throw new Error(`"${zone}" is not a time zone`); } }
  const p = Object.fromEntries(clocks.get(zone ?? '').formatToParts(d).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, weekday: DAYS.indexOf(p.weekday) };
}
/** Checks a cron line once, and returns a test for a clock(). */
function cron(expr) {
  const parts = String(expr).trim().split(/\s+/);
  if (parts.length !== 5) throw new Error('A schedule needs five parts: minute hour day month weekday');
  const sets = parts.map((part, i) => new Set(part.split(',').flatMap((piece) => {
    const m = piece.match(/^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/); if (!m) throw new Error(`"${piece}" is not a valid schedule part`);
    const step = Number(m[3] ?? 1); const lo = m[1] === undefined ? RANGE[i][0] : Number(m[1]); const hi = m[1] === undefined ? RANGE[i][1] : m[2] !== undefined ? Number(m[2]) : m[3] ? RANGE[i][1] : lo;
    if (step < 1 || lo < RANGE[i][0] || hi > RANGE[i][1] || lo > hi) throw new Error(`"${piece}" is out of range`);
    const out = []; for (let v = lo; v <= hi; v += step) out.push(i === 4 ? v % 7 : v); return out; // Sunday is 0 or 7
  })));
  const free = [parts[2].startsWith('*'), parts[4].startsWith('*')];
  return (c) => { const a = sets[2].has(c.day); const b = sets[4].has(c.weekday); return sets[0].has(c.minute) && sets[1].has(c.hour) && sets[3].has(c.month) && (!free[0] && !free[1] ? a || b : a && b); }; // standard cron rule
}
export const cronMatches = (expr, d, zone) => cron(expr)(clock(d, zone));

const times = (v) => { const l = String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const m = s.match(/^(\d{1,2})[:.](\d{2})$/); if (!m || m[1] > 23 || m[2] > 59) throw new Error(`"${s}" is not a time. Write it like 9:00 or 18:30`); return m[1] * 60 + Number(m[2]); }); if (!l.length) throw new Error('Fill in a time'); return new Set(l); };
/** Turns a schedule's settings into a test for (clock, minutes since 1970). Throws when a setting is wrong. */
export function schedule(c) {
  if (c.mode === 'every') { const n = Number(c.every); if (!(n >= 1)) throw new Error('The shortest repeat is 1 minute'); return (_, m) => m % Math.round(n) === 0; }
  clock(new Date(), c.zone || undefined);
  if (c.mode === 'at set times') return cron(c.cron);
  if (c.mode === 'once') { const m = String(c.date ?? '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); if (!m) throw new Error('Pick a date and time'); const [y, mo, d, h, mi] = m.slice(1).map(Number); return (k) => k.year === y && k.month === mo && k.day === d && k.hour === h && k.minute === mi; }
  const at = times(c.time); const now = (k) => at.has(k.hour * 60 + k.minute);
  if (c.mode === 'daily') return now;
  if (c.mode === 'weekly') { const days = new Set((c.days ?? []).map((d) => DAYS.indexOf(d))); if (!days.size) throw new Error('Pick at least one day'); return (k) => days.has(k.weekday) && now(k); }
  // The 31st is the last day in a shorter month, so it never skips one.
  const day = Number(c.day); if (!(day >= 1 && day <= 31)) throw new Error('Pick a day from 1 to 31');
  return (k) => k.day === Math.min(day, new Date(Date.UTC(k.year, k.month, 0)).getUTCDate()) && now(k);
}
export function next(c, from = Date.now()) {
  const test = schedule(c); const start = Math.floor(from / 6e4) + 1;
  if (c.mode === 'every') { const n = Math.round(Number(c.every)); return new Date(Math.ceil(start / n) * n * 6e4); }
  for (let hour = Math.floor(start / 60); hour < start / 60 + 24 * 370; hour++) { const k = clock(new Date(hour * 36e5), c.zone || undefined); const off = k.minute; for (let m = 0; m < 60; m++) { const at = hour * 60 + m; if (at < start) continue; const t = off + m; if (test(t < 60 ? { ...k, minute: t } : clock(new Date(at * 6e4), c.zone || undefined), at)) return new Date(at * 6e4); } }
  return null;
}
