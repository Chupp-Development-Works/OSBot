import { useEffect, useMemo, useRef, useState } from 'react';
import { api, enc, get } from './api.js';
import { useEditor } from './context.js';
import { Icon } from './icons.jsx';
import { libraryAt, low } from './values.js';

const LOOKS = [['', 'As it is'], ['upper', 'CAPITALS'], ['lower', 'small letters'], ['number', '12000 as 12,000'], ['round', 'Whole number'], ['length', 'How many, or how long'], ['time:R', 'Time as "2 hours ago"'], ['time:F', 'Time as a full date'], ['cut:100', 'First 100 characters'], ['plain', 'Without formatting or pings'], ['person', 'The person mentioned in a text'], ['default:nothing', 'Say "nothing" when empty']];
const shorten = (v) => { const s = v === null || v === undefined || v === '' ? '' : Array.isArray(v) ? v.map((x) => x?.name ?? x).join(', ') : typeof v === 'object' ? v.name ?? '' : String(v); return s.length > 60 ? `${s.slice(0, 60)}…` : s; };

/** Every value a block can use, next to its form. onPick gets the whole {{tag}}. */
export default function Library({ page, node, into, onPick, onClose }) {
  const { blocks, trace, botId, secrets, pages, hookBeat } = useEditor(); const [kept, setKept] = useState([]); const [heard, setHeard] = useState({}); const [cat, setCat] = useState('all'); const [q, setQ] = useState(''); const [look, setLook] = useState(''); const [done, setDone] = useState(''); const box = useRef(null);
  useEffect(() => { get(`bots/${botId}/data`).then(setKept, () => {}); box.current?.focus(); }, [botId]);
  const hooks = page.nodes.filter((n) => n.data.block === 'start.webhook' && n.data.f.name).map((n) => n.data.f.name).join('\n');
  useEffect(() => { for (const name of hooks ? hooks.split('\n') : []) api('POST', `bots/${botId}/hooks/${enc(name)}`, {}).then((h) => h.last && setHeard((x) => ({ ...x, [name]: h.last })), () => {}); }, [hooks, botId, hookBeat]);
  const cats = useMemo(() => libraryAt({ page, nodeId: node.id, blocks, trace, kept, secrets, pages, heard }), [page, node.id, blocks, trace, kept, secrets, pages, heard]);
  const words = q.trim().toLowerCase().replace(/[{}]/g, '').split(/\s+/).filter(Boolean); const fits = (c, g, i) => words.every((w) => `${c.title} ${g.title} ${i.label} ${i.path} ${i.also ?? ''}`.toLowerCase().includes(w));
  const shown = cats.filter((c) => words.length || cat === 'all' || c.id === cat).map((c) => ({ ...c, groups: c.groups.map((g) => ({ ...g, items: g.items.filter((i) => fits(c, g, i)) })).filter((g) => g.items.length) })).filter((c) => c.groups.length || (!words.length && c.tip));
  const pick = (i) => { const tag = `{{${i.path}${look ? ` | ${look}` : ''}}}`; setDone(onPick(tag) ? `Added ${low(i.label)}` : `Copied ${tag}`); };
  return <section className="library" aria-label="Variables" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
    <header><h2>Variables</h2><button className="x" aria-label="Close variables" onClick={onClose}><Icon of="close" /></button></header>
    <div className="libtop"><input ref={box} type="search" aria-label="Find a variable" placeholder="Find a variable, such as mentioned" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.closest('.library').querySelector('.var')?.click(); }} />
      <label>Show it<select value={look} onChange={(e) => setLook(e.target.value)}>{LOOKS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label></div>
    <div className="libbody"><nav aria-label="Kinds">{[{ id: 'all', title: 'All', icon: 'all' }, ...cats].map((c) => <button key={c.id} aria-current={!words.length && cat === c.id} onClick={() => { setCat(c.id); setQ(''); }}><Icon of={c.icon} />{c.title}</button>)}</nav>
      <div className="liblist">{shown.map((c) => <div key={c.id}><h3>{c.title}</h3>{c.tip && <p className="quiet">{c.tip}</p>}{c.groups.map((g) => <div key={g.id} className="vars">{g.title && <h4>{g.title}</h4>}{g.items.map((i) => <button key={i.path} type="button" className="var" onClick={() => pick(i)}><b>{i.label}</b>{shorten(i.example) && <span>{shorten(i.example)}</span>}<code>{`{{${i.path}}}`}</code></button>)}</div>)}</div>)}
        {!shown.length && <p className="hollow">Nothing here is called "{q}".</p>}</div></div>
    <footer role="status">{done || (into ? <>Goes into <b>{into}</b></> : 'Click in a field first, or a pick is copied for you.')}</footer></section>;
}
