'use client';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from './LanguageProvider';
import { useDialogFocus } from './useDialogFocus';
import { infoPages, InfoSlug } from '../lib/info-pages';
import { API_BASE } from '../lib/api';
import BoothFramePicker from './BoothFramePicker';
import { BoothStyleId } from '../lib/photobooth/designs';

export default function BoothTerminalGuard({ children, styleId, onStyleChange, onExit, onPanelChange, exitBlocked = false }: {
  children: React.ReactNode; styleId: BoothStyleId; onStyleChange: (id: BoothStyleId) => void; onExit: () => void; onPanelChange: (open: boolean) => void; exitBlocked?: boolean;
}) {
  const { language } = useLanguage();
  const [panel, setPanel] = useState<InfoSlug | 'frames' | 'exit' | null>(null);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null); const allowedExit = useRef(false);
  const close = () => { if (!busy) { setPanel(null); setPassword(''); setError(''); } };
  useDialogFocus(Boolean(panel), ref, close);
  useEffect(() => { onPanelChange(Boolean(panel)); }, [panel, onPanelChange]);
  useEffect(() => {
    // Keep application back navigation at the terminal. Native/OS exit is handled by Electron.
    const route = window.location.pathname + window.location.search;
    window.history.pushState({ boothTerminal: true }, '', route);
    const back = () => {
      if (allowedExit.current) return;
      window.history.pushState({ boothTerminal: true }, '', route);
      setPanel('exit');
    };
    const unload = (event: BeforeUnloadEvent) => { if (!allowedExit.current) { event.preventDefault(); event.returnValue = ''; } };
    const showExit = () => setPanel('exit');
    window.addEventListener('popstate', back); window.addEventListener('beforeunload', unload);
    window.addEventListener('booth:request-exit', showExit);
    const unsubscribe = (window as any).kioskBridge?.onAdminPrompt?.(showExit);
    return () => { window.removeEventListener('popstate', back); window.removeEventListener('beforeunload', unload); window.removeEventListener('booth:request-exit', showExit); unsubscribe?.(); };
  }, []);
  const authorize = async (event: React.FormEvent) => {
    event.preventDefault(); if (busy || exitBlocked) return; setBusy(true); setError('');
    try {
      const bridge = (window as any).kioskBridge;
      if (bridge?.requestAdminExit) {
        const result = await bridge.requestAdminExit({ email, password });
        if (!result?.success) throw new Error(result?.error || 'Verifikasi gagal / Verification failed');
      } else {
        const response = await fetch(`${API_BASE}/api/booth/terminal/authorize-exit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
        const result = await response.json();
        if (!response.ok || result.authorized !== true) throw new Error(result.error || 'Verifikasi gagal / Verification failed');
        allowedExit.current = true; setPassword(''); onExit(); window.location.assign('/');
      }
    } catch (error) { setError(error instanceof Error ? error.message : 'Verifikasi gagal / Verification failed'); }
    finally { setPassword(''); setBusy(false); }
  };
  const content = panel && panel !== 'frames' && panel !== 'exit' ? infoPages[panel][language] : null;
  return <div className="booth-terminal-root" onAuxClickCapture={event => { if ((event.target as Element).closest('a')) event.preventDefault(); }} onContextMenu={event => { if ((event.target as Element).closest('a')) event.preventDefault(); }} onClickCapture={event => {
    const anchor = (event.target as Element).closest('a'); if (!anchor) return;
    event.preventDefault(); event.stopPropagation();
    const url = new URL(anchor.href, window.location.href);
    if (url.pathname === '/ui') setPanel('frames');
    else if (['/help','/terms','/privacy','/cookies'].includes(url.pathname)) setPanel(url.pathname.slice(1) as InfoSlug);
    else setPanel('exit');
  }}>
    {children}
    {panel && <div className="booth-terminal-overlay"><div ref={ref} role="dialog" aria-modal="true" aria-labelledby="terminal-panel-title" className={`booth-terminal-panel ${panel === 'exit' ? 'booth-exit-panel' : ''}`}>
      <header><h2 id="terminal-panel-title">{content?.title || (panel === 'frames' ? (language === 'id' ? 'Pilih bingkai favorit' : 'Choose your frame') : (language === 'id' ? 'Keluar dari terminal' : 'Exit terminal'))}</h2><button type="button" aria-label={language === 'id' ? 'Kembali ke booth' : 'Back to booth'} onClick={close} disabled={busy}>{language === 'id' ? 'Kembali ke booth' : 'Back to booth'} ×</button></header>
      <div className="booth-terminal-content">
        {content && <><p>{content.summary}</p>{content.sections.map(section => <section key={section.id}><h3>{section.title}</h3>{section.paragraphs.map(text => <p key={text}>{text}</p>)}</section>)}</>}
        {panel === 'frames' && <BoothFramePicker value={styleId} onChange={onStyleChange} />}
        {panel === 'exit' && <form onSubmit={authorize}>{exitBlocked && <p role="status">{language === 'id' ? 'Tunggu penyimpanan foto selesai sebelum keluar.' : 'Wait until photo saving finishes before exiting.'}</p>}<p>{language === 'id' ? 'Khusus petugas. Masukkan akun admin dan kata sandinya untuk meninggalkan booth.' : 'Staff only. Enter the admin account and password to leave the booth.'}</p><label>Email admin<input autoComplete="off" type="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} /></label><label>{language === 'id' ? 'Kata sandi admin' : 'Admin password'}<input type="password" autoComplete="off" value={password} onChange={event => setPassword(event.target.value)} required maxLength={1024} /></label>{error && <p role="alert">{error}</p>}<button type="submit" className="pp-primary" disabled={busy || exitBlocked}>{busy ? (language === 'id' ? 'Memverifikasi…' : 'Verifying…') : (language === 'id' ? 'Verifikasi & keluar' : 'Verify & exit')}</button></form>}
      </div>
    </div></div>}
  </div>;
}
