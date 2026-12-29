import { useMemo, useState } from 'react';
import { useEditor } from './context.js';
import { refsAt } from './api.js';
import { Menu } from './ui.jsx';

const FITS = { message: ['GuildText', 'GuildAnnouncement', 'GuildVoice', 'GuildStageVoice', 'PublicThread', 'PrivateThread', 'AnnouncementThread'], voice: ['GuildVoice', 'GuildStageVoice'], stage: ['GuildStageVoice'], category: ['GuildCategory'], forum: ['GuildForum', 'GuildMedia'], thread: ['PublicThread', 'PrivateThread', 'AnnouncementThread'] };
const DRAW = { GuildVoice: 'M3.500 8v4h2.700l3.800 3.200V4.800L6.200 8zM13 7.500c1.300 1.400 1.300 3.600 0 5M15.300 5.500c2.300 2.500 2.300 6.500 0 9', GuildStageVoice: 'M10 12.500a2.500 2.500 0 0 0 2.500-2.500V6a2.500 2.500 0 0 0-5 0v4a2.500 2.500 0 0 0 2.500 2.500zM5 10a5 5 0 0 0 10 0M10 15v2.500', GuildCategory: 'M3 5.500h5l1.500 2H17v8H3z', GuildForum: 'M3.500 4h13v9H9l-3.500 3v-3h-2zM6.500 7h7M6.500 10h4.500', GuildAnnouncement: 'M3.500 8.500v3l9.500 3.500V5zM13 8c1.500.3 1.500 3.700 0 4M6 12.500l.8 3.500h2', thread: 'M4 4v7a3 3 0 0 0 3 3h9M12.500 10.500 16 14l-3.500 3.500', user: 'M10 9.500a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 16.500c.5-3 3-4.500 6-4.500s5.500 1.500 6 4.500', flow: 'M3 6h3.500c5 0 2 8 7 8H17M3 6h.01M17 14h.01', text: 'M7.500 3.500 6 16.500M14 3.500l-1.500 13M3.500 7.500H17M3 12.500h13.500' };
DRAW.GuildMedia = DRAW.GuildForum; for (const t of FITS.thread) DRAW[t] = DRAW.thread;
const Icon = ({ of, color }) => <svg className="icon" style={color ? { color } : undefined} viewBox="0 0 20 20" aria-hidden="true">{of === 'role' ? <circle cx="10" cy="10" r="5" fill="currentColor" stroke="none" /> : <path d={DRAW[of] ?? DRAW.text} />}</svg>;
const WORD = { channel: 'channel', role: 'role', user: 'person' };

/** Picks a channel, role or person by name. What gets stored is an ID or a {{value}}. */
export default function Place({ id, field, value, onChange, page, nodeId }) {
  const { places, blocks, reloadPlaces } = useEditor(); const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const { kind } = field; const now = value ?? field.default ?? '';
  const refs = useMemo(() => refsAt(page, nodeId, blocks, kind), [page, nodeId, blocks, kind]);
  const lists = useMemo(() => places.map((g) => {
    if (kind === 'role') return { ...g, groups: [{ title: '', items: g.roles.map((r) => ({ ...r, type: 'role' })) }] }; if (kind !== 'channel') return { ...g, groups: [] };
    const fits = FITS[field.of]; const ok = (c) => !fits || fits.includes(c.type); const cats = g.channels.filter((c) => c.type === 'GuildCategory'); const threadIn = (c) => g.channels.filter((t) => t.in === c.id && FITS.thread.includes(t.type)); const inside = (cat) => g.channels.filter((c) => c.in === cat && c.type !== 'GuildCategory' && !FITS.thread.includes(c.type)).flatMap((c) => [c, ...threadIn(c)]).filter(ok);
    if (field.of === 'category') return { ...g, groups: [{ title: '', items: cats }] };
    return { ...g, groups: [{ title: '', items: inside(null) }, ...cats.map((c) => ({ title: c.name, items: [...(fits ? [] : [c]), ...inside(c.id)] }))].filter((x) => x.items.length) };
  }), [places, kind, field.of]);
  const all = lists.flatMap((g) => g.groups.flatMap((x) => x.items.map((i) => ({ ...i, server: g.name })))); const elsewhere = kind === 'channel' ? places.flatMap((g) => g.channels.map((c) => ({ ...c, server: g.name }))) : []; const hit = all.find((x) => x.id === now) ?? elsewhere.find((x) => x.id === now); const ref = refs.find((r) => r.value === now);
  const want = q.trim().toLowerCase().replace(/^[#@]/, ''); const has = (s) => !want || s.toLowerCase().includes(want);
  const pick = (v) => { onChange(v); setQ(''); }; const typed = q.trim(); const direct = /^\d{15,21}$/.test(typed) || typed.includes('{{');
  const face = hit ? <><Icon of={hit.type} color={hit.color} /><span>{hit.name}</span>{places.length > 1 && <small>{hit.server}</small>}</> : ref || now === '{{channel.id}}' || now === '{{user.id}}' ? <><Icon of="flow" /><span>{ref?.title ?? (now === '{{user.id}}' ? 'Whoever did it' : 'Where it happened')}</span></> : now ? <><Icon of={kind === 'role' ? 'role' : kind} /><span>{now}</span></> : <span className="unset">{field.required ? `Pick a ${WORD[kind]}` : field.none ?? 'Not set'}</span>;
  const row = (x, more) => <button type="button" key={x.id ?? x.value} aria-current={(x.id ?? x.value) === now} onClick={() => pick(x.id ?? x.value)}>{more}</button>; const shown = lists.map((g) => ({ ...g, groups: g.groups.map((c) => ({ ...c, items: c.items.filter((i) => has(i.name) || has(c.title)) })).filter((c) => c.items.length) })).filter((g) => g.groups.length); const known = refs.filter((r) => has(r.title) || has(r.value));
  const custom = direct || (typed && kind !== 'user' && !shown.length && !known.length);
  return <div className="place" id={id} ref={(el) => { if (el) el.use = pick; }}><Menu label={field.label} className="choice" onOpen={(o) => { setOpen(o); setQ(''); if (o && kind !== 'user') reloadPlaces(); }} summary={<>{face}<svg className="down" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.500 8l4.500 4.500L14.500 8" /></svg></>}>{open && <>
    <input type="search" autoFocus aria-label={`Find a ${WORD[kind]}`} placeholder={kind === 'user' ? 'Paste a user ID' : `Search ${kind}s, or paste an ID`} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.parentElement.querySelector('.found button')?.click(); } }} />
    <div className="found">{!want && !field.required && <button type="button" aria-current={!now} onClick={() => pick('')}><span className="unset">{field.none ?? 'Not set'}</span></button>}
      {known.length > 0 && <><h4>From this flow</h4>{known.map((r) => row(r, <><Icon of="flow" /><span><b>{r.title}</b><small>{r.hint}</small></span></>))}</>}
      {shown.map((g) => <div key={g.id}><h4 className="server">{g.icon && <img src={g.icon} alt="" />}{g.name}</h4>{g.groups.map((c) => <div key={c.title}>{c.title && <h5>{c.title}</h5>}{c.items.map((i) => row(i, <><Icon of={i.type} color={i.color} /><span>{i.name}</span></>))}</div>)}</div>)}
      {custom && <button type="button" onClick={() => pick(typed)}><Icon of="flow" /><span><b>Use "{typed}"</b>{!direct && <small>{places.length ? `No ${WORD[kind]} has this name now` : 'Found by name when the bot runs'}</small>}</span></button>}
      {!shown.length && !known.length && !custom && <p className="quiet">{kind === 'user' ? 'Right-click someone in Discord and choose Copy User ID.' : !places.length ? 'Start the bot to list these by name.' : want ? `Nothing is called "${typed}".` : `There is no ${field.of && field.of !== 'message' ? `${field.of === 'voice' ? 'voice channel' : field.of === 'stage' ? 'stage channel' : field.of}` : WORD[kind]} here yet.`}</p>}
      {kind === 'channel' && !want && places.some((g) => g.hidden) && <p className="quiet"><small>{places.reduce((n, g) => n + g.hidden, 0)} channels are left out, because the bot can't see them in Discord.</small></p>}</div></>}</Menu></div>;
}
