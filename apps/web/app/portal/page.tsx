'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Camera, Settings, Images, History, ArrowUpRight, RefreshCw, LogOut } from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import AdminBoothDrawer from '../../components/AdminBoothDrawer';
import { getCurrentUser, getBoothHistory, logoutUser, User, BoothSessionHistoryItem } from '../../lib/api';

export default function StaffPortal() {
  const { language } = useLanguage();
  const id = language === 'id';
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [history, setHistory] = useState<BoothSessionHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const loadUser = useCallback(async () => {
    setLoading(true); setAuthError(false);
    try { setUser(await getCurrentUser()); }
    catch { setAuthError(true); setUser(null); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { loadUser(); }, [loadUser]);
  const staff = user && ['ADMIN', 'ORGANIZER'].includes(user.role || '');
  const loadHistory = useCallback(async () => {
    setHistoryLoading(true); setHistoryError(false);
    try { setHistory(await getBoothHistory()); }
    catch { setHistoryError(true); }
    finally { setHistoryLoading(false); }
  }, []);
  useEffect(() => { if (staff) loadHistory(); }, [staff, loadHistory]);

  return <div className="staff-portal">
    <header className="staff-header">
      <Link href="/" className="nav-wordmark">CAM.<span>POWERPLAY 3.0</span></Link>
      <div className="staff-header-actions"><LanguageSwitcher /><Link href="/photobooth" className="studio-button">{id ? 'Buka booth' : 'Open booth'}<ArrowUpRight size={16} /></Link></div>
    </header>
    <main className="staff-main">
      <span className="pp-eyebrow">POWERPLAY 3.0 / {id ? 'AREA PANITIA' : 'STAFF AREA'}</span>
      <h1>{id ? 'Portal panitia.' : 'Staff portal.'}</h1>
      {loading ? <p role="status">{id ? 'Memeriksa akun…' : 'Checking your account…'}</p> : !staff ?
        <section className="staff-status">
          <h2>{id ? 'Masuk dengan akun panitia' : 'Sign in with a staff account'}</h2>
          <p>{authError ? (id ? 'Sesi belum tersedia atau layanan tidak dapat dihubungi.' : 'No active session, or the service could not be reached.') : (id ? 'Akun ini belum memiliki akses admin atau organizer.' : 'This account does not have admin or organizer access.')}</p>
          <Link href="/login?redirect=/portal" className="studio-button">{id ? 'Masuk ke portal' : 'Sign in to portal'}<ArrowUpRight size={16} /></Link>
          <button onClick={loadUser} className="staff-text-button">{id ? 'Periksa lagi' : 'Check again'}</button>
        </section> : <>
          <div className="staff-welcome"><p>{id ? 'Halo' : 'Hello'}, <strong>{user.name}</strong>. <span className="staff-role">{user.role === 'ADMIN' ? 'Admin' : 'Organizer'}</span></p>
            <button disabled={loggingOut} className="staff-text-button" onClick={async () => {
              setLoggingOut(true); setLogoutError(false);
              try { await logoutUser(); setUser(null); }
              catch { setLogoutError(true); }
              finally { setLoggingOut(false); }
            }}><LogOut size={15} />{id ? 'Keluar' : 'Sign out'}</button>
          </div>
          {logoutError && <p role="alert">{id ? 'Gagal keluar. Coba lagi.' : 'Sign out failed. Try again.'}</p>}
          <section className="staff-tools" aria-label={id ? 'Pengelolaan event' : 'Event management'}>
            <Link href="/organizer" className="staff-tool"><Images /><span>01 / EVENT</span><h2>{id ? 'Kelola dokumentasi' : 'Manage event photos'}</h2><p>{id ? 'Kelola acara, unggah foto tim media, pantau pemrosesan, dan buka rekap pengambilan foto.' : 'Manage events, upload media team photos, track processing, and view photo retrieval records.'}</p><strong>{id ? 'Buka pengelolaan acara' : 'Open event management'} ↗</strong></Link>
            {user.role === 'ADMIN' && <button onClick={() => setDrawer(true)} className="staff-tool"><Settings /><span>02 / BOOTH</span><h2>{id ? 'Pengaturan operator' : 'Operator settings'}</h2><p>{id ? 'Atur mode sesi, durasi, kamera dan printer. Pengaturan perangkat memerlukan bridge lokal yang aktif.' : 'Configure session mode, timing, camera and printer. Hardware settings require the local bridge.'}</p><strong>{id ? 'Buka pengaturan' : 'Open settings'} ↗</strong></button>}
            <Link href="/photobooth" className="staff-tool"><Camera /><span>{user.role === 'ADMIN' ? '03' : '02'} / TERMINAL</span><h2>{id ? 'Jalankan photobooth' : 'Launch photobooth'}</h2><p>{id ? 'Buka layar peserta untuk sesi foto dan pengambilan hasil lewat QR di ponsel.' : 'Open the participant terminal for photo sessions and QR retrieval on a phone.'}</p><strong>{id ? 'Buka terminal' : 'Open terminal'} ↗</strong></Link>
          </section>
          <section className="staff-history" aria-labelledby="staff-history-title">
            <div className="staff-section-header"><h2 id="staff-history-title"><History size={21} />{id ? 'Riwayat sesi booth' : 'Booth session history'}</h2><button className="staff-text-button" onClick={loadHistory} disabled={historyLoading}><RefreshCw size={16} />{id ? 'Muat ulang' : 'Refresh'}</button></div>
            <p>{id ? 'Maksimal 100 sesi terbaru yang dapat diakses akun ini. Jumlah cetak adalah catatan sistem, bukan konfirmasi hasil printer.' : 'Up to 100 latest sessions accessible to this account. Print counts are system records, not confirmation of physical output.'}</p>
            {historyLoading ? <p role="status">{id ? 'Memuat riwayat…' : 'Loading history…'}</p> : historyError ? <p role="alert">{id ? 'Riwayat gagal dimuat. Periksa koneksi lalu muat ulang.' : 'History could not be loaded. Check the connection and refresh.'}</p> : !history.length ? <p>{id ? 'Belum ada sesi booth yang dapat ditampilkan.' : 'No booth sessions to display yet.'}</p> :
              <div className="staff-table-scroll"><table><thead><tr><th>{id ? 'Waktu' : 'Time'}</th><th>Event</th><th>{id ? 'Sesi' : 'Session'}</th><th>{id ? 'Status QR' : 'QR status'}</th><th>{id ? 'Catatan cetak' : 'Print records'}</th></tr></thead><tbody>{history.map(item => <tr key={item.id}><td>{new Date(item.createdAt).toLocaleString(id ? 'id-ID' : 'en-GB')}</td><td>{item.event.title}</td><td>{item.sessionId}</td><td>{item.isUnlocked ? (id ? 'Data terisi' : 'Details submitted') : (id ? 'Belum dibuka' : 'Locked')}</td><td>{item.printCount}</td></tr>)}</tbody></table></div>}
          </section>
        </>}
    </main>
    {user?.role === 'ADMIN' && <AdminBoothDrawer isOpen={drawer} onClose={() => setDrawer(false)} />}
  </div>;
}
