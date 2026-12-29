// The fields that need more than a text box: functions, webhooks and schedules.
import { useEffect, useMemo, useState } from 'react';
import { DAYS, next } from '../../server/when.js';
import { api, enc, exitsOf, homesOf } from './api.js';
import { useEditor } from './context.js';
import { Copy, Sure } from './ui.jsx';

export const FunctionPick = ({ id, value, onChange }) => { const { functions, show } = useEditor(); const at = functions.get(value);
  return <><select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)}><option value="" disabled>{functions.size ? 'Pick a function' : 'There are no functions yet'}</option>{value && !at && <option>{value}</option>}{[...functions.keys()].map((n) => <option key={n}>{n}</option>)}</select>{!functions.size && <small>Add a "Function" start first. It is under Starts.</small>}{at?.about && <small>{at.about}</small>}{at && <button type="button" className="add" onClick={() => show(at.page, at.id)}>Go to function</button>}</>; };

export function ExitPick({ id, value, onChange, at }) {
  const exits = [...new Set(homesOf(at.page, at.node).flatMap((n) => exitsOf(n.data.f)))];
  return <><select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)}><option value="">{exits.length ? 'Pick a way out' : 'Just end'}</option>{value && !exits.includes(value) && <option>{value}</option>}{exits.map((x) => <option key={x}>{x}</option>)}</select>{!exits.length && <small>To choose between ways out, such as yes and no, fill them in on the Function start.</small>}</>;
}
export const DayPick = ({ value, onChange, label }) => <div className="days" role="group" aria-label={label}>{[...DAYS.slice(1), DAYS[0]].map((d) => <button key={d} type="button" aria-pressed={value.includes(d)} onClick={() => onChange(value.includes(d) ? value.filter((x) => x !== d) : DAYS.filter((x) => x === d || value.includes(x)))}>{d}</button>)}</div>;
const ZONES = Intl.supportedValuesOf?.('timeZone') ?? []; const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const ZonePick = ({ id, value, onChange }) => <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)}><option value="">The server's own</option>{HERE && <option value={HERE}>{HERE.replace(/_/g, ' ')} (yours)</option>}{[...new Set(['UTC', ...ZONES, ...(value ? [value] : [])])].filter((z) => z !== HERE).map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</select>;

/** The next times a schedule runs, so a mistake shows before it matters. */
export function NextRuns({ def, f }) {
  const out = useMemo(() => { const c = Object.fromEntries(def.fields.map((x) => [x.key, f[x.key] ?? x.default])); try { const l = []; let from = Date.now(); for (let i = 0; i < 3; i++) { const d = next(c, from); if (!d) break; l.push(d); from = d.getTime(); } return { l }; } catch (e) { return { bad: e.message }; } }, [def, f]);
  const say = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  if (out.bad) return <p className="bad">{out.bad}</p>; if (!out.l.length) return <p className="warn">{f.mode === 'once' ? 'That time has passed.' : 'This never comes up in the next year.'}</p>;
  return <div className="next"><b>Next, in your time{!f.zone && f.mode && f.mode !== 'every' ? ' if the server uses the same' : ''}</b>{out.l.map((d) => <span key={+d}>{say.format(d)}</span>)}</div>;
}
/** A webhook's address, and what it got last. */
export function Hook({ name }) {
  const { botId, hookBeat } = useEditor(); const [h, setH] = useState(null); const [error, setError] = useState(''); const [asking, setAsking] = useState(false);
  const load = (body = {}) => api('POST', `bots/${botId}/hooks/${enc(name)}`, body).then((x) => { setH(x); setError(''); }, (e) => setError(e.message));
  useEffect(() => { const t = setTimeout(load, 350); return () => clearTimeout(t); }, [name, botId, hookBeat]); // eslint-disable-line
  if (error) return <p className="bad">{error}</p>; if (!h) return null;
  return <section className="hook"><h3>Its address</h3><Copy text={location.origin + h.path} /><p className="quiet">Paste it into the other app, and save this flow. Anyone who has the address can start it, so treat it like a password.</p><p className="quiet">Behind Cloudflare Access? Let /hook through first. The README has the steps.</p>
    {h.last ? <details><summary>What it got last, {new Date(h.last.at).toLocaleTimeString()}</summary><pre>{JSON.stringify(h.last.body, null, 2)}</pre></details> : <p className="quiet">Nothing has come in yet.</p>}
    {asking ? <Sure yes="Make a new address" onNo={() => setAsking(false)} onYes={() => { setAsking(false); load({ renew: true }); }}>The old address stops working right away.</Sure> : <button type="button" className="add" onClick={() => setAsking(true)}>Make a new address</button>}</section>;
}
