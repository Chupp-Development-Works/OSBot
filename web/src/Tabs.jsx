import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { Menu, Sure } from './ui.jsx';

const slug = (name) => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'page';
/** What each page is called in the address. Two pages with one name get -2, -3 and so on. */
export function slugs(pages) { const used = new Set(); return new Map(pages.map((p) => { const s = slug(p.name); let out = s; for (let n = 2; used.has(out); n++) out = `${s}-${n}`; used.add(out); return [p.id, out]; })); }

function Rename({ name, onDone }) {
  const [v, setV] = useState(name); const over = useRef(false); const end = (keep) => { if (over.current) return; over.current = true; onDone(keep && v.trim() ? v.trim() : null); };
  return <form onSubmit={(e) => { e.preventDefault(); end(true); }}><input autoFocus aria-label="Page name" maxLength={60} autoComplete="off" size={Math.max(6, v.length)} value={v} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} onBlur={() => end(true)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } }} /></form>;
}

/** The pages of a bot. marks: page id to { changed, bad }. */
export default function Tabs({ pages, current, marks, naming, onNaming, onOpen, onAdd, onRename, onMove, onCopy, onLink, onDelete }) {
  const [drag, setDrag] = useState(null); const [spot, setSpot] = useState(null); const [asking, setAsking] = useState(null); const row = useRef(null);
  useEffect(() => { row.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [current, pages.length, naming]);
  const at = pages.findIndex((p) => p.id === current); const going = pages.find((p) => p.id === asking);
  /** Where a page would land: the number of tabs left of the pointer. */
  const place = (x) => [...row.current.querySelectorAll('.tab')].filter((t) => { const r = t.getBoundingClientRect(); return x > r.x + r.width / 2; }).length;
  return <nav className="pages" aria-label="Pages"><div className="tabs-row" ref={row} onWheel={(e) => { if (!e.deltaX) row.current.scrollLeft += e.deltaY; }}
    onDragOver={(e) => { if (drag) { e.preventDefault(); setSpot(place(e.clientX)); } }} onDrop={(e) => { if (!drag) return; e.preventDefault(); const from = pages.findIndex((p) => p.id === drag); const to = place(e.clientX); onMove(drag, to > from ? to - 1 : to); setDrag(null); setSpot(null); }}>
    {pages.map((p, i) => { const m = marks.get(p.id) ?? {}; const now = p.id === current;
      return <div key={p.id} className={`tab${drag === p.id ? ' held' : ''}${drag && spot === i ? ' before' : ''}${drag && spot === pages.length && i === pages.length - 1 ? ' after' : ''}`} aria-current={now} draggable={naming !== p.id} onDragStart={(e) => { e.dataTransfer.setData('osbot/page', p.id); e.dataTransfer.effectAllowed = 'move'; setDrag(p.id); }} onDragEnd={() => { setDrag(null); setSpot(null); }}>
        {naming === p.id ? <Rename name={p.name} onDone={(n) => { onNaming(null); if (n && n !== p.name) onRename(p.id, n); }} />
          : <button className="name" onClick={() => onOpen(p.id)} onDoubleClick={() => onNaming(p.id)}><span>{p.name}</span>{m.bad > 0 && <i className="flag" title={`${m.bad} ${m.bad === 1 ? 'block needs' : 'blocks need'} fixing`}>!</i>}{m.changed && <i className="dot" title="Changed since you last saved" />}</button>}
        {now && naming !== p.id && <Menu label={`Page ${p.name}`} summary={<Icon of="down" />}><button onClick={() => onNaming(p.id)}><Icon of="rename" /><span>Rename</span></button><button onClick={() => onCopy(p.id)}><Icon of="copy" /><span>Duplicate</span></button><button onClick={() => onLink(p.id)}><Icon of="link" /><span>Copy link to page</span></button>
          {pages.length > 1 && <><hr />{at > 0 && <button onClick={() => onMove(p.id, at - 1)}><Icon of="left" /><span>Move left</span></button>}{at < pages.length - 1 && <button onClick={() => onMove(p.id, at + 1)}><Icon of="right" /><span>Move right</span></button>}<button className="danger" onClick={() => (p.nodes.length ? setAsking(p.id) : onDelete(p.id))}><Icon of="deleted" /><span>Delete</span></button></>}</Menu>}</div>; })}</div>
    <button className="newpage" aria-label="New page" title="New page" onClick={onAdd}><Icon of="plus" /></button>
    {going && <div className="askpage"><Sure yes="Delete page" onNo={() => setAsking(null)} onYes={() => { setAsking(null); onDelete(going.id); }}>Delete {going.name} and its {going.nodes.length} {going.nodes.length === 1 ? 'block' : 'blocks'}?</Sure></div>}</nav>;
}
