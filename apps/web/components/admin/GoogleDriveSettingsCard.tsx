'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  ExternalLink,
  HardDrive,
  KeyRound,
  Link2,
  RefreshCw,
  Save,
  ShieldCheck,
  Unplug,
  AlertCircle,
} from 'lucide-react';
import {
  disconnectGDrive,
  GDriveStatusSummary,
  startGDriveOAuth,
  testGDriveConnection,
  triggerGDriveSync,
  updateGDriveConfig,
} from '../../lib/api';

interface GoogleDriveSettingsCardProps {
  gdriveStatus: GDriveStatusSummary | null;
  onStatusChange: (next: GDriveStatusSummary) => void;
  isId: boolean;
}

export default function GoogleDriveSettingsCard({
  gdriveStatus,
  onStatusChange,
  isId,
}: GoogleDriveSettingsCardProps) {
  const [authTab, setAuthTab] = useState<'api_key' | 'oauth2' | 'service_account'>('api_key');
  const [enabled, setEnabled] = useState(true);
  const [rootFolderId, setRootFolderId] = useState('');
  const [publicLink, setPublicLink] = useState(true);
  const [pruneOriginalPhotos, setPruneOriginalPhotos] = useState(true);
  const [apiKey, setApiKey] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [serviceAccountJson, setServiceAccountJson] = useState('');
  const [guardMinDiskGb, setGuardMinDiskGb] = useState(6);
  const [guardMaxCpuPct, setGuardMaxCpuPct] = useState(80);
  const [guardMaxRamPct, setGuardMaxRamPct] = useState(82);
  const [guardMinRamMb, setGuardMinRamMb] = useState(1200);
  const [guardMaxVideoMb, setGuardMaxVideoMb] = useState(350);

  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; msg: string } | null>(null);
  const hasHydratedRef = useRef(false);
  const isDirtyRef = useRef(false);

  useEffect(() => {
    if (!gdriveStatus) return;
    if (hasHydratedRef.current && isDirtyRef.current) return;
    hasHydratedRef.current = true;
    setEnabled(Boolean(gdriveStatus.enabled));
    setRootFolderId(gdriveStatus.rootFolderId || '');
    setPublicLink(Boolean(gdriveStatus.publicLink));
    setPruneOriginalPhotos(Boolean(gdriveStatus.pruneOriginalPhotos));
    if (gdriveStatus.clientId) setClientId(gdriveStatus.clientId);
    if (gdriveStatus.videoAiGuard) {
      setGuardMinDiskGb(gdriveStatus.videoAiGuard.minDiskFreeGb ?? 6);
      setGuardMaxCpuPct(gdriveStatus.videoAiGuard.maxCpuPercent ?? 80);
      setGuardMaxRamPct(gdriveStatus.videoAiGuard.maxRamPercent ?? 82);
      setGuardMinRamMb(gdriveStatus.videoAiGuard.minRamFreeMb ?? 1200);
      setGuardMaxVideoMb(gdriveStatus.videoAiGuard.maxVideoFileMb ?? 350);
    }
    if (gdriveStatus.authMode === 'service_account') {
      setAuthTab('service_account');
    } else if (gdriveStatus.authMode === 'oauth2') {
      setAuthTab('oauth2');
    } else if (gdriveStatus.readAuthMode === 'api_key') {
      setAuthTab('api_key');
    }
  }, [gdriveStatus]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('gdrive');
    const err = params.get('gdrive_error');
    const email = params.get('gdrive_email');
    if (connected === 'connected') {
      setNotice({
        ok: true,
        msg: isId
          ? `Google Drive berhasil terhubung${email ? ` (${email})` : ''}! Sinkronisasi otomatis sedang berjalan.`
          : `Google Drive connected${email ? ` (${email})` : ''}! Auto-sync is running.`,
      });
      params.delete('gdrive');
      params.delete('gdrive_email');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}#gdrive`;
      window.history.replaceState({}, '', nextUrl);
    } else if (err) {
      setNotice({ ok: false, msg: err });
      params.delete('gdrive_error');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}#gdrive`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [isId]);

  const handleSaveConfig = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const payload: Parameters<typeof updateGDriveConfig>[0] = {
        enabled,
        rootFolderId,
        publicLink,
        pruneOriginalPhotos,
        clientId,
        videoAiGuard: {
          minDiskFreeGb: guardMinDiskGb,
          maxCpuPercent: guardMaxCpuPct,
          maxRamPercent: guardMaxRamPct,
          minRamFreeMb: guardMinRamMb,
          maxVideoFileMb: guardMaxVideoMb,
        },
      };
      if (apiKey.trim()) payload.apiKey = apiKey.trim();
      if (clientSecret.trim()) payload.clientSecret = clientSecret.trim();
      if (authTab === 'service_account' && serviceAccountJson.trim()) {
        payload.serviceAccountJson = serviceAccountJson.trim();
      }
      const res = await updateGDriveConfig(payload);
      isDirtyRef.current = false;
      onStatusChange(res.gdrive);
      setApiKey('');
      setClientSecret('');
      setServiceAccountJson('');
      setNotice({
        ok: true,
        msg: res.message || (isId ? 'Pengaturan Google Drive disimpan.' : 'Google Drive settings saved.'),
      });
    } catch (err: any) {
      setNotice({ ok: false, msg: err?.message || 'Gagal menyimpan pengaturan Google Drive.' });
    } finally {
      setSaving(false);
    }
  };

  const handleConnectOAuth = async () => {
    setConnecting(true);
    setNotice(null);
    try {
      const returnUrl =
        typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
      const res = await startGDriveOAuth({
        clientId: clientId.trim() || undefined,
        clientSecret: clientSecret.trim() || undefined,
        rootFolderId,
        returnUrl,
      });
      if (res.authUrl) {
        window.location.href = res.authUrl;
      }
    } catch (err: any) {
      setNotice({ ok: false, msg: err?.message || 'Gagal memulai koneksi Google Drive.' });
      setConnecting(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setNotice(null);
    try {
      const res = await testGDriveConnection();
      onStatusChange(res.gdrive);
      const t = res.test;
      const quotaText =
        t.storageQuota && t.storageQuota.limitBytes > 0
          ? ` · Terpakai ${(t.storageQuota.usageBytes / (1024 ** 3)).toFixed(2)} GB / ${(
              t.storageQuota.limitBytes /
              (1024 ** 3)
            ).toFixed(0)} GB`
          : '';
      const folderText = t.rootFolderName ? ` · Folder: "${t.rootFolderName}"` : '';
      setNotice({
        ok: true,
        msg: `Koneksi Google Drive aktif (${t.email || t.authMode})${folderText}${quotaText}.`,
      });
    } catch (err: any) {
      setNotice({ ok: false, msg: err?.message || 'Uji koneksi Google Drive gagal.' });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await triggerGDriveSync();
      onStatusChange(res.gdrive);
      setNotice({
        ok: true,
        msg: isId
          ? `Sinkronisasi berjalan (${res.result?.immediateBatch?.uploaded || 0} terunggah langsung, ${res.gdrive.counts.pending} dalam antrean).`
          : `Sync triggered (${res.result?.immediateBatch?.uploaded || 0} uploaded immediately, ${res.gdrive.counts.pending} queued).`,
      });
    } catch (err: any) {
      setNotice({ ok: false, msg: err?.message || 'Gagal sinkronisasi Google Drive.' });
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setNotice(null);
    try {
      const res = await disconnectGDrive();
      isDirtyRef.current = false;
      onStatusChange(res.gdrive);
      setNotice({ ok: true, msg: res.message });
    } catch (err: any) {
      setNotice({ ok: false, msg: err?.message || 'Gagal memutus koneksi.' });
    } finally {
      setDisconnecting(false);
    }
  };

  const callbackUri = gdriveStatus?.oauthCallbackUrl || 'http://localhost:4000/api/system/gdrive/oauth/callback';

  const handleCopyUri = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(callbackUri).catch(() => {});
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    }
  };

  return (
    <section
      id="gdrive"
      className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-5 sm:p-6 shadow-sm space-y-4 scroll-mt-24"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <HardDrive className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display font-black text-[#1E2D4D] text-base">
              {isId ? 'Google Drive Full-Size & Auto-Sync' : 'Google Drive Full-Size Auto-Offload'}
            </h2>
            <p className="text-[11px] font-semibold text-[#5C6573] leading-relaxed">
              {isId
                ? 'Setelah AI deteksi wajah selesai, foto asli resolusi penuh diunggah ke Google Drive & tombol Unduh tamu langsung diarahkan ke file HD.'
                : 'After AI face detection completes, originals offload to Drive so guests download full-resolution files while server disk stays light.'}
            </p>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase border shrink-0 ${
            gdriveStatus?.configured || gdriveStatus?.canScanDrive
              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
              : 'bg-amber-50 text-amber-800 border-amber-300'
          }`}
        >
          {gdriveStatus?.configured
            ? gdriveStatus.authMode === 'oauth2'
              ? `Terhubung · OAuth2`
              : `Terhubung · Service Account`
            : gdriveStatus?.canScanDrive
            ? `Siap Scan · API Key`
            : isId
            ? 'Belum Terhubung'
            : 'Unconfigured'}
        </span>
      </div>

      {gdriveStatus?.connectedEmail && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
          <div className="flex items-center gap-2 text-emerald-900 font-bold">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Akun aktif: {gdriveStatus.connectedEmail}</span>
          </div>
          {gdriveStatus.rootFolderUrl && (
            <a
              href={gdriveStatus.rootFolderUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-800 underline hover:text-emerald-950"
            >
              <span>Buka Folder Drive</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {/* Sync Counters */}
      {gdriveStatus && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
          <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/70">
            <div className="text-[10px] font-bold text-emerald-800 uppercase">Di Drive</div>
            <div className="text-lg font-black text-emerald-700">{gdriveStatus.counts.uploaded}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/12">
            <div className="text-[10px] font-bold text-[#5C6573] uppercase">Antrean</div>
            <div className="text-lg font-black text-[#425D9A]">
              {gdriveStatus.counts.pending + gdriveStatus.counts.uploading + gdriveStatus.counts.waitingFaceDetection}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/12">
            <div className="text-[10px] font-bold text-[#5C6573] uppercase">Lokal Saja</div>
            <div className="text-lg font-black text-amber-700">{gdriveStatus.counts.unqueuedDone}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/12">
            <div className="text-[10px] font-bold text-[#5C6573] uppercase">Gagal</div>
            <div className="text-lg font-black text-[#D12730]">{gdriveStatus.counts.failed}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/12 col-span-2 sm:col-span-1">
            <div className="text-[10px] font-bold text-[#5C6573] uppercase">Hemat Disk</div>
            <div className="text-lg font-black text-[#1E2D4D]">
              {(gdriveStatus.storageSaved.bytesFreed / (1024 * 1024)).toFixed(1)} MB
            </div>
          </div>
        </div>
      )}

      {/* Folder & Policy Controls */}
      <div className="space-y-3 pt-1">
        <div>
          <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
            Folder Root Google Drive (ID atau Link Folder)
          </label>
          <input
            type="text"
            value={rootFolderId}
            onChange={(e) => { isDirtyRef.current = true; setRootFolderId(e.target.value); }}
            placeholder="Tempel link https://drive.google.com/drive/folders/... atau ID folder"
            className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/14 bg-white text-xs font-semibold text-[#1E2D4D] focus:outline-none focus:border-[#84254F]"
          />
          <p className="text-[10px] text-[#5C6573] mt-1">
            Kosongkan untuk otomatis membuat subfolder per acara di root Google Drive Anda.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => { isDirtyRef.current = true; setEnabled((v) => !v); }}
            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
              enabled ? 'bg-emerald-50/70 border-emerald-400 text-emerald-950' : 'bg-[#FAF7F0] border-[#2B2B2B]/15 text-[#5C6573]'
            }`}
          >
            <div className="text-[11px] font-black">Auto-Sync: {enabled ? 'AKTIF' : 'OFF'}</div>
            <div className="text-[10px] opacity-80">Upload otomatis setelah AI selesai</div>
          </button>

          <button
            type="button"
            onClick={() => { isDirtyRef.current = true; setPublicLink((v) => !v); }}
            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
              publicLink ? 'bg-emerald-50/70 border-emerald-400 text-emerald-950' : 'bg-[#FAF7F0] border-[#2B2B2B]/15 text-[#5C6573]'
            }`}
          >
            <div className="text-[11px] font-black">Link Publik: {publicLink ? 'ON' : 'OFF'}</div>
            <div className="text-[10px] opacity-80">Tamu bisa buka Full-Size langsung</div>
          </button>

          <button
            type="button"
            onClick={() => { isDirtyRef.current = true; setPruneOriginalPhotos((v) => !v); }}
            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
              pruneOriginalPhotos ? 'bg-emerald-50/70 border-emerald-400 text-emerald-950' : 'bg-[#FAF7F0] border-[#2B2B2B]/15 text-[#5C6573]'
            }`}
          >
            <div className="text-[11px] font-black">Hapus Asli Lokal: {pruneOriginalPhotos ? 'ON' : 'OFF'}</div>
            <div className="text-[10px] opacity-80">Hemat storage VPS setelah terunggah</div>
          </button>
        </div>
      </div>

      {/* Auth Method Tabs */}
      <div className="rounded-xl border border-[#2B2B2B]/12 bg-[#FAF7F0]/70 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAuthTab('api_key')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              authTab === 'api_key'
                ? 'bg-[#84254F] text-white'
                : 'bg-white text-[#1E2D4D] border border-[#2B2B2B]/15 hover:bg-gray-50'
            }`}
          >
            <KeyRound className="w-3 h-3" />
            <span>API Key (Scan Folder · Bebas Beda Akun)</span>
          </button>
          <button
            type="button"
            onClick={() => setAuthTab('oauth2')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
              authTab === 'oauth2'
                ? 'bg-[#84254F] text-white'
                : 'bg-white text-[#1E2D4D] border border-[#2B2B2B]/15 hover:bg-gray-50'
            }`}
          >
            OAuth2 (Scan + Auto-Upload)
          </button>
          <button
            type="button"
            onClick={() => setAuthTab('service_account')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
              authTab === 'service_account'
                ? 'bg-[#84254F] text-white'
                : 'bg-white text-[#1E2D4D] border border-[#2B2B2B]/15 hover:bg-gray-50'
            }`}
          >
            Service Account JSON
          </button>
        </div>

        {authTab === 'api_key' ? (
          <div className="space-y-2.5">
            <div>
              <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
                Google Drive API Key{' '}
                {gdriveStatus?.hasApiKey && (
                  <span className="text-emerald-700 font-bold">(Tersimpan &amp; Siap Scan)</span>
                )}
              </label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => { isDirtyRef.current = true; setApiKey(e.target.value); }}
                placeholder={
                  gdriveStatus?.hasApiKey
                    ? '•••••••••••••••• (kosongkan jika tidak diubah)'
                    : 'AIzaSy...'
                }
                className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/14 bg-white text-xs font-mono text-[#1E2D4D]"
              />
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-[#2B2B2B]/12 text-[10.5px] text-[#5C6573] leading-relaxed space-y-1">
              <div className="font-black text-[#1E2D4D]">Cara buat (1 menit · bebas akun Google mana saja):</div>
              <ol className="list-decimal list-inside space-y-0.5">
                <li>Buka <strong>console.cloud.google.com</strong> (boleh pakai akun Google berbeda dari login web).</li>
                <li>Aktifkan <strong>Google Drive API</strong> di menu <em>APIs &amp; Services → Library</em>.</li>
                <li>Buat <strong>API Key</strong> di <em>Credentials → Create Credentials → API Key</em>, lalu tempel di atas &amp; klik <strong>Simpan Drive</strong>.</li>
              </ol>
              <p className="text-[10px] text-emerald-800 font-semibold pt-0.5">
                Dengan API Key, sistem bisa memindai folder Google Drive milik akun fotografer mana pun (termasuk semua subfolder) asalkan folder diset &ldquo;Siapa saja yang memiliki link (Pelihat)&rdquo;.
              </p>
            </div>
          </div>
        ) : authTab === 'oauth2' ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">Google OAuth Client ID</label>
                <input
                  type="text"
                  value={clientId}
                  onChange={(e) => { isDirtyRef.current = true; setClientId(e.target.value); }}
                  placeholder="922993970082-xxx.apps.googleusercontent.com"
                  className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/14 bg-white text-xs font-mono text-[#1E2D4D]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
                  Google OAuth Client Secret{' '}
                  {gdriveStatus?.hasClientSecret && (
                    <span className="text-emerald-700 font-bold">(Tersimpan)</span>
                  )}
                </label>
                <input
                  type="password"
                  value={clientSecret}
                  onChange={(e) => { isDirtyRef.current = true; setClientSecret(e.target.value); }}
                  placeholder={
                    gdriveStatus?.hasClientSecret ? '•••••••• (kosongkan jika tetap)' : 'GOCSPX-...'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/14 bg-white text-xs font-mono text-[#1E2D4D]"
                />
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-white border border-[#2B2B2B]/12 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#5C6573]">
                  Authorized Redirect URI (Google Cloud Console)
                </span>
                <button
                  type="button"
                  onClick={handleCopyUri}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF7F0] hover:bg-[#F0E9DC] border border-[#2B2B2B]/15 text-[10px] font-black text-[#1E2D4D] cursor-pointer"
                >
                  {copiedUri ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedUri ? 'Disalin' : 'Salin URI'}</span>
                </button>
              </div>
              <code className="block text-[11px] font-mono text-[#84254F] break-all select-all">
                {callbackUri}
              </code>
              <p className="text-[10px] text-[#5C6573] leading-relaxed">
                Tambahkan URI di atas pada <strong>Authorized redirect URIs</strong> di Google Cloud Console &amp; pastikan <strong>Google Drive API</strong> sudah aktif, lalu klik tombol Hubungkan di bawah.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleConnectOAuth()}
              disabled={connecting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#84254F] hover:bg-[#6E1D41] text-white font-black text-xs shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                {connecting
                  ? 'Mengarahkan ke Google…'
                  : gdriveStatus?.hasRefreshToken
                  ? 'Hubungkan Ulang Akun Google Drive (OAuth2)'
                  : 'Hubungkan Google Drive Sekarang (OAuth2)'}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <label className="block text-[11px] font-black text-[#1E2D4D]">
              JSON Kunci Service Account{' '}
              {gdriveStatus?.hasServiceAccount && <span className="text-emerald-700">(Tersimpan)</span>}
            </label>
            <textarea
              rows={4}
              value={serviceAccountJson}
              onChange={(e) => { isDirtyRef.current = true; setServiceAccountJson(e.target.value); }}
              placeholder='{"type": "service_account", "client_email": "...", "private_key": "-----BEGIN PRIVATE KEY-----..."}'
              className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/14 bg-white text-[11px] font-mono text-[#1E2D4D]"
            />
            <p className="text-[10px] text-[#5C6573]">
              Untuk Google Drive pribadi (non-Workspace Shared Drive), gunakan mode <strong>OAuth2</strong> karena Service Account tidak memiliki kuota penyimpanan pribadi.
            </p>
          </div>
        )}
      </div>

      {/* Video AI Resource Security Guard Thresholds */}
      <div className="rounded-xl border border-[#2B2B2B]/12 bg-[#FAF7F0]/60 p-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[#84254F] shrink-0" />
          <div>
            <div className="text-[11px] font-black text-[#1E2D4D]">
              Guard Keamanan Resource untuk AI Scan Video (Storage, CPU &amp; RAM)
            </div>
            <div className="text-[10px] text-[#5C6573]">
              Foto selalu diprioritaskan penuh lebih dulu. AI video otomatis ditunda/dibatasi jika melewati batas aman di bawah.
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <label className="block">
            <span className="block text-[10px] font-bold text-[#5C6573] mb-0.5">Min Disk (GB)</span>
            <input
              type="number"
              min={2}
              max={100}
              value={guardMinDiskGb}
              onChange={(e) => { isDirtyRef.current = true; setGuardMinDiskGb(Number(e.target.value) || 6); }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#2B2B2B]/14 bg-white text-xs font-mono font-bold text-[#1E2D4D]"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold text-[#5C6573] mb-0.5">Max CPU (%)</span>
            <input
              type="number"
              min={35}
              max={95}
              value={guardMaxCpuPct}
              onChange={(e) => { isDirtyRef.current = true; setGuardMaxCpuPct(Number(e.target.value) || 80); }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#2B2B2B]/14 bg-white text-xs font-mono font-bold text-[#1E2D4D]"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold text-[#5C6573] mb-0.5">Max RAM (%)</span>
            <input
              type="number"
              min={45}
              max={95}
              value={guardMaxRamPct}
              onChange={(e) => { isDirtyRef.current = true; setGuardMaxRamPct(Number(e.target.value) || 82); }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#2B2B2B]/14 bg-white text-xs font-mono font-bold text-[#1E2D4D]"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold text-[#5C6573] mb-0.5">Min RAM (MB)</span>
            <input
              type="number"
              min={512}
              max={8192}
              step={128}
              value={guardMinRamMb}
              onChange={(e) => { isDirtyRef.current = true; setGuardMinRamMb(Number(e.target.value) || 1200); }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#2B2B2B]/14 bg-white text-xs font-mono font-bold text-[#1E2D4D]"
            />
          </label>
          <label className="block col-span-2 sm:col-span-1">
            <span className="block text-[10px] font-bold text-[#5C6573] mb-0.5">Max Video (MB)</span>
            <input
              type="number"
              min={25}
              max={2048}
              step={25}
              value={guardMaxVideoMb}
              onChange={(e) => { isDirtyRef.current = true; setGuardMaxVideoMb(Number(e.target.value) || 350); }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#2B2B2B]/14 bg-white text-xs font-mono font-bold text-[#1E2D4D]"
            />
          </label>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => void handleSaveConfig()}
          disabled={saving}
          className="py-2.5 px-3 rounded-xl border border-[#2B2B2B]/14 bg-[#1E2D4D] hover:bg-[#16223A] text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Menyimpan…' : 'Simpan Drive'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleTest()}
          disabled={testing || (!gdriveStatus?.configured && !gdriveStatus?.canScanDrive)}
          className="py-2.5 px-3 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
          <span>{testing ? 'Menguji…' : 'Uji Koneksi'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleSyncNow()}
          disabled={syncing || !gdriveStatus?.configured}
          className="py-2.5 px-3 rounded-xl border border-emerald-600/30 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Menyinkronkan…' : 'Sinkronkan Sekarang'}</span>
        </button>
      </div>

      {(gdriveStatus?.configured || gdriveStatus?.canScanDrive) && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void handleDisconnect()}
            disabled={disconnecting}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:text-rose-900 cursor-pointer disabled:opacity-50"
          >
            <Unplug className="w-3 h-3" />
            <span>{disconnecting ? 'Memutus…' : 'Putuskan Koneksi Google Drive'}</span>
          </button>
        </div>
      )}

      {notice && (
        <div
          className={`p-3 rounded-xl text-xs font-bold border flex items-start gap-2 ${
            notice.ok
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          {notice.ok ? (
            <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span>{notice.msg}</span>
        </div>
      )}
    </section>
  );
}
