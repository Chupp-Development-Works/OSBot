import { useMemo, useState } from 'react';
import { useEditor } from './context.js';
import { tone } from './api.js';
import { Icon } from './icons.jsx';

const TABS = [['trigger', 'Starts'], ['action', 'Actions'], ['logic', 'Logic']];
const tabOf = (b) => (b.kind === 'data' ? 'logic' : b.kind);

export default function Palette({ onPick, onlyBlocks = false, autoFocus = false }) {
  const { blocks, functions } = useEditor(); const [tab, setTab] = useState(onlyBlocks ? 'action' : 'trigger'); const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean); const out = new Map();
    for (const b of blocks.values()) {
      if (onlyBlocks && b.kind === 'trigger') continue;
      if (words.length ? !words.every((w) => `${b.title} ${b.category} ${b.type}`.toLowerCase().includes(w)) : tabOf(b) !== tab) continue;
      const key = words.length ? `${{ trigger: 'Starts', action: 'Actions', logic: 'Logic', data: 'Logic' }[b.kind]}: ${b.category}` : b.category; if (!out.has(key)) out.set(key, []); out.get(key).push(b);
    }
    const mine = [...functions].filter(([name, x]) => (words.length ? words.every((w) => `${name} ${x.about ?? ''} function`.toLowerCase().includes(w)) : tab === 'logic')).map(([name, x]) => ({ type: `logic.call:${name}`, title: name, help: x.about, kind: 'logic', category: 'Functions' }));
    return [...(mine.length ? [['Your functions', mine]] : []), ...out];
  }, [blocks, functions, tab, q, onlyBlocks]);
  const first = groups[0]?.[1][0];
  return <div className="palette">
    <input type="search" aria-label="Search blocks" placeholder="Search blocks" value={q} autoFocus={autoFocus} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && first) onPick(first.type); }} />
    {!q && <div className="tabs" role="tablist">{TABS.filter(([k]) => !(onlyBlocks && k === 'trigger')).map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}</div>}
    <div className="scroll">
      {groups.map(([name, list]) => <details key={`${tab}${name}`} open={!!q || groups.length < 4 || name === groups[0][0]}><summary>{name}<small>{list.length}</small></summary>
        {list.map((b) => <button key={b.type} className={`pick ${tone(b)}`} draggable onDragStart={(e) => { e.dataTransfer.setData('osbot/block', b.type); e.dataTransfer.effectAllowed = 'copy'; }} onClick={() => onPick(b.type)} title={b.help}><span className="tile"><Icon of={b.category} /></span>{b.title}</button>)}</details>)}
      {!groups.length && <p className="quiet">No block matches "{q}".</p>}
    </div></div>;
}
