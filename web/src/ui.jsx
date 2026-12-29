import { useEffect, useRef, useState } from 'react';

export const Mark = () => <span className="mark"><svg viewBox="8 6 48 48" aria-hidden="true"><path d="M33 11.5a19 19 0 1 1-9.2 35.6L13 50.5l3.4-10.8A19 19 0 0 1 33 11.5z" /><path className="eyes" d="M26.5 27.5v6.5M39.5 27.5v6.5" /></svg><b>OS<i>Bot</i></b></span>;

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
/** A menu that closes when you click elsewhere or press Escape. */
export function Menu({ label, className = '', summary, children }) {
  const ref = useRef(null);
  useEffect(() => { const f = (e) => { if (ref.current?.open && (e.key === 'Escape' || (e.type === 'pointerdown' && !ref.current.contains(e.target)))) ref.current.open = false; }; addEventListener('pointerdown', f); addEventListener('keydown', f); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', f); }; }, []);
  return <details ref={ref} className={`menu ${className}`} onClick={(e) => { if (e.target.closest('.items button, .items a')) ref.current.open = false; }}><summary aria-label={label}>{summary}</summary><div className="items">{children}</div></details>;
}
export const go = (to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); };
