import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

export const Mark = () => <span className="mark"><svg viewBox="5 5 54 54" aria-hidden="true"><path d="M23 13.5h18a4 4 0 0 1 3.5 2L53 30a4 4 0 0 1 0 4l-8.500 14.500a4 4 0 0 1-3.500 2H23a4 4 0 0 1-3.500-2L11 34a4 4 0 0 1 0-4l8.500-14.500a4 4 0 0 1 3.500-2z" /><path className="eyes" d="M26.5 29v6M37.5 29v6" /></svg><b>OS<i>Bot</i></b></span>;

/** How someone signs in is their picture. */
export const WAYS = { access: 'Cloudflare', google: 'Google', discord: 'Discord', password: 'the password' };
export const Face = ({ way }) => <span className={`face ${way}`}><img alt="" src={{ access: '/sign-in/access.png', google: '/sign-in/google.svg', discord: '/sign-in/discord.svg' }[way] ?? '/icon.svg'} /></span>;

export function Dialog({ title, onClose, wide, children }) {
  const ref = useRef(null); useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className={`settings${wide ? ' wider' : ''}`} onClose={(e) => { if (e.target === ref.current) onClose(); }} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}><div className="inside"><h2>{title}</h2>{children(() => ref.current.close())}</div></dialog>;
}
export function Copy({ text, label = 'Copy' }) {
  const [done, setDone] = useState(''); const code = useRef(null);
  const go = async () => { try { await navigator.clipboard.writeText(text); } catch { getSelection().selectAllChildren(code.current); if (!document.execCommand('copy')) return setDone('Press Ctrl+C'); } setDone('Copied'); }; // the clipboard needs https or localhost
  return <div className="copy"><pre ref={code}>{text}</pre><button type="button" onClick={go}>{done || label}</button></div>;
}
/** A menu that closes when you click elsewhere, scroll or press Escape. It is placed against the
 *  window, so a dialog or panel that scrolls cannot cut it off. */
export function Menu({ label, className = '', summary, children, onOpen }) {
  const ref = useRef(null); const box = useRef(null);
  useEffect(() => {
    const shut = (focus) => { if (!ref.current?.open) return false; ref.current.open = false; if (focus) ref.current.firstChild.focus(); return true; };
    const press = (e) => { if (!ref.current.contains(e.target)) shut(); }; const move = (e) => { if (!box.current.contains(e.target)) shut(); }; const size = () => shut();
    const key = (e) => {
      if (!ref.current.open) return; if (e.key === 'Escape') { e.preventDefault(); return void shut(true); }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); const list = [...box.current.querySelectorAll('button, a')]; const at = list.indexOf(document.activeElement); list[(at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + list.length) % list.length]?.focus();
    };
    addEventListener('pointerdown', press); addEventListener('keydown', key); addEventListener('scroll', move, true); addEventListener('resize', size);
    return () => { removeEventListener('pointerdown', press); removeEventListener('keydown', key); removeEventListener('scroll', move, true); removeEventListener('resize', size); };
  }, []);
  const place = () => {
    if (!ref.current.open) return; const b = ref.current.firstChild.getBoundingClientRect(); const m = box.current; m.style.minWidth = `${Math.max(b.width, 200)}px`; const { width, height } = m.getBoundingClientRect(); const below = innerHeight - b.bottom - 12;
    m.style.left = `${Math.max(8, Math.min(b.left + width > innerWidth - 8 ? b.right - width : b.left, innerWidth - width - 8))}px`;
    m.style.top = `${height > below && b.top > below ? Math.max(8, b.top - height - 6) : b.bottom + 6}px`;
  };
  return <details ref={ref} className={`menu ${className}`} onToggle={() => { place(); onOpen?.(ref.current.open); }} onClick={(e) => { if (e.target.closest('.items button, .items a')) ref.current.open = false; }}><summary aria-label={label}>{summary}</summary><div className="items" ref={box}>{children}</div></details>;
}
const Down = () => <svg className="down" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.500 8l4.500 4.500L14.500 8" /></svg>;
const Tick = () => <svg className="tick" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.500 10.500l3.500 3.500 7.500-8" /></svg>;
/** A dropdown whose choices can explain themselves. options: [value, title, hint, picture] */
export function Choose({ label, value, options, onChange, disabled, className = '' }) {
  const now = options.find((o) => o[0] === value) ?? options[0];
  if (disabled) return <span className={`choice off ${className}`}>{now[1]}</span>;
  return <Menu label={`${label}: ${now[1]}`} className={`choice ${className}`} summary={<>{now[3]}<span>{now[1]}</span><Down /></>}>{options.map(([v, title, hint, pic]) => <button type="button" key={v} aria-current={v === value} onClick={() => v !== value && onChange(v)}>{pic}<span><b>{title}</b>{hint && <small>{hint}</small>}</span>{v === value && <Tick />}</button>)}</Menu>;
}
/** Asks right where you are, instead of in a window of the browser. */
export function Sure({ children, yes, no = 'Keep it', onYes, onNo }) {
  const ref = useRef(null); useEffect(() => { ref.current.scrollIntoView({ block: 'nearest' }); ref.current.querySelector('button:last-child').focus(); }, []);
  return <div className="sure" role="group" ref={ref} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onNo(); } }}><p>{children}</p><div className="acts"><button type="button" className="del" onClick={onYes}>{yes}</button><button type="button" onClick={onNo}>{no}</button></div></div>;
}

/** Start, stop and restart, the same everywhere. onDo gets the word the server knows. */
export function Power({ bot, busy, onDo }) {
  if (bot.status === 'off') return <div className="power"><button className="on" disabled={busy} onClick={() => onDo('start')}><Icon of="start" />Start</button></div>;
  return <div className="power"><button disabled={busy || bot.status === 'starting'} onClick={() => onDo('restart')}><Icon of="restart" />Restart</button><button disabled={busy} onClick={() => onDo('stop')}><Icon of="stop" />Stop</button></div>;
}
/** The frame around every page: where you are on the left, your account below it. */
export function Shell({ head, places, account, banner, children }) {
  return <div className="shell"><aside className="side"><div className="sidehead"><a className="homelink" href="/" title="Your bots" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go('/'); }}><Mark /></a>{head}</div>
    <nav className="sidenav" aria-label="Main">{places.map(({ id, icon, name, count, dot, now, onGo }) => <button key={id} aria-current={now ? 'page' : undefined} onClick={onGo}><Icon of={icon} /><span>{name}</span>{dot && <i className="dot" title={dot} />}{count > 0 && <small>{count}</small>}</button>)}</nav><div className="sidefoot">{account}</div></aside>
    <div className="stage">{banner}{children}</div></div>;
}

/** A page with unsaved work sets nav.check. It returns true when leaving is fine, or asks first and calls back.
 *  Moving around under nav.base, inside the same bot, never asks. */
export const nav = { check: null, base: null };
export const stays = (to) => nav.base && (to === nav.base || to.startsWith(`${nav.base}/`));
export const go = (to, force) => {
  if (!stays(to)) { if (!force && nav.check && !nav.check(() => go(to, true))) return; nav.check = null; nav.base = null; }
  history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate'));
};
/** Corrects the address without a step in the history. */
export const swap = (to) => { history.replaceState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); };
