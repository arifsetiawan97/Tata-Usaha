import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  Users
} from 'lucide-react';
import { storageService } from '../../services/storageService';
import { formatDateTimeId } from './adminFormatters';

type NavTabTarget =
  | 'capacity'
  | 'data'
  | 'letter_formats'
  | 'trash_backup'
  | 'migration'
  | 'users_audit'
  | 'security'
  | 'profile';

interface AdminSecurityTabProps {
  onNotice: (ok: boolean, text: string) => void;
  onRefreshDashboard: () => Promise<boolean>;
  onNavigateTab?: (tab: NavTabTarget) => void;
}

type SecurityData = NonNullable<
  Awaited<ReturnType<typeof storageService.adminGetSecurityStatus>>['data']
>['security'];

export const AdminSecurityTab: React.FC<AdminSecurityTabProps> = ({
  onNotice,
  onRefreshDashboard,
  onNavigateTab
}) => {
  const [security, setSecurity] = useState<SecurityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [eventFilter, setEventFilter] = useState<'ALL' | 'DENIED' | 'FAILED' | 'SUCCESS'>('ALL');

  const fetchSecurityStatus = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    const res = await storageService.adminGetSecurityStatus();
    if (res.ok && res.data?.security) {
      setSecurity(res.data.security);
      if (manual) {
        onNotice(true, 'Audit keamanan server terbaru berhasil dimuat.');
      }
    } else {
      const msg = res.error || 'Gagal memuat status keamanan data dari server.';
      setErrorMsg(msg);
      if (manual) {
        onNotice(false, msg);
      }
    }
    setLoading(false);
    setRefreshing(false);
  }, [onNotice]);

  useEffect(() => {
    fetchSecurityStatus(false);
  }, [fetchSecurityStatus]);

  const handleManualRefresh = async () => {
    await Promise.all([fetchSecurityStatus(true), onRefreshDashboard()]);
  };

  if (loading && !security) {
    return (
      <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-300 text-xs">
        <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
        <span>Memindai konfigurasi keamanan server &amp; log ancaman terbaru...</span>
      </div>
    );
  }

  if (errorMsg && !security) {
    return (
      <div className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs space-y-3">
        <div className="flex items-center gap-2 font-bold text-sm">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>Tidak Dapat Memuat Data Keamanan</span>
        </div>
        <p className="text-rose-200/90 leading-relaxed">{errorMsg}</p>
        <button
          type="button"
          onClick={() => fetchSecurityStatus(true)}
          className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Coba Muat Ulang</span>
        </button>
      </div>
    );
  }

  if (!security) return null;

  const { overallScore, overallGrade, checks, metrics, recentSecurityEvents, checkedAt } = security;

  const gradeBadgeStyle =
    overallGrade === 'KRITIS'
      ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
      : overallGrade === 'PERLU PERBAIKAN'
      ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
      : overallGrade === 'CUKUP'
      ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
      : 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200';

  const bannerContainerStyle = metrics.hasDefaultAdminCredentials
    ? 'bg-rose-950/50 border-rose-500/50'
    : overallScore >= 85
    ? 'bg-emerald-950/35 border-emerald-500/40'
    : 'bg-amber-950/35 border-amber-500/40';

  const passCount = checks.filter(c => c.status === 'PASS').length;
  const warnCount = checks.filter(c => c.status === 'WARN').length;
  const failCount = checks.filter(c => c.status === 'FAIL').length;

  const filteredEvents = recentSecurityEvents.filter(ev =>
    eventFilter === 'ALL' ? true : ev.status === eventFilter
  );

  return (
    <div className="space-y-5">
      {/* 1. Top Overall Security Readiness Banner */}
      <div className={`p-5 rounded-2xl border space-y-4 ${bannerContainerStyle}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                metrics.hasDefaultAdminCredentials
                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-300'
                  : overallScore >= 85
                  ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300'
                  : 'bg-amber-500/20 border-amber-500/45 text-amber-300'
              }`}
            >
              {metrics.hasDefaultAdminCredentials ? (
                <ShieldAlert className="w-6 h-6" />
              ) : (
                <ShieldCheck className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-white">
                  Audit &amp; Ketahanan Keamanan Data Aplikasi
                </h3>
                <span className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${gradeBadgeStyle}`}>
                  Status: {overallGrade} ({overallScore}%)
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed max-w-3xl">
                {metrics.hasDefaultAdminCredentials ? (
                  <>
                    <strong className="text-rose-300">Peringatan Penting:</strong> Lapisan pertahanan server (enkripsi sandi, pembatalan token, isolasi CORS, dan pembatasan percobaan login) sudah aktif, <strong>tetapi akun Admin masih memakai kredensial bawaan (admin / admin123)</strong>. Jika tidak segera diganti, pihak luar yang menebak sandi default dapat masuk ke Konsol Admin.
                  </>
                ) : overallScore >= 85 ? (
                  <>
                    Seluruh pertahanan inti server aktif ({passCount} dari {checks.length} pemeriksaan berstatus AMAN). Data operator diisolasi per akun, sandi dienkripsi dengan salt acak (scrypt), token lama otomatis hangus saat ganti sandi, dan akses ilegal/hapus langsung oleh non-admin diblokir di server.
                  </>
                ) : (
                  <>
                    Lapisan pertahanan dasar sudah berjalan ({passCount} AMAN, {warnCount} PERHATIAN, {failCount} RISIKO TINGGI). Selesaikan rekomendasi di bawah untuk menutup celah konfigurasi server.
                  </>
                )}
              </p>
              <p className="text-[11px] text-slate-400">
                Pemindaian terakhir: {formatDateTimeId(checkedAt)} · Lolos {passCount}/{checks.length} kontrol keamanan
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Memindai...' : 'Periksa Ulang Keamanan'}</span>
          </button>
        </div>

        {/* Score Bar + Quick Hardening Actions */}
        <div className="space-y-2.5 pt-1">
          <div className="w-full h-2.5 rounded-full bg-slate-950/80 overflow-hidden border border-slate-800">
            <div
              className={`h-full transition-all duration-500 ${
                metrics.hasDefaultAdminCredentials
                  ? 'bg-rose-500'
                  : overallScore >= 85
                  ? 'bg-emerald-500'
                  : 'bg-amber-400'
              }`}
              style={{ width: `${overallScore}%` }}
            />
          </div>

          {onNavigateTab && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {metrics.hasDefaultAdminCredentials && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('profile')}
                  className="px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Ganti Username &amp; Sandi Admin Sekarang</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateTab('profile')}
                className="px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserCog className="w-3.5 h-3.5 text-amber-400" />
                <span>Profil &amp; Sandi Admin</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('users_audit')}
                className="px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-sky-400" />
                <span>Aturan Persetujuan &amp; Akun</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('trash_backup')}
                className="px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5 text-emerald-400" />
                <span>Kelola Cadangan Data</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. Threat & Monitoring Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/80 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Percobaan Login Gagal (24 Jam)</span>
            <Lock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">{metrics.failedLogins24h}</div>
          <div className="text-[11px] text-slate-400">
            Total kejadian gagal tercatat: {metrics.failedTotal}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/80 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Akses / Hapus Ilegal Diblokir</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">{metrics.deniedActionsTotal}</div>
          <div className="text-[11px] text-slate-400">
            {metrics.blockedNonAdminDeletes} hapus non-admin · {metrics.unauthorizedAdminAttempts} akses admin ditolak
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/80 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Pengawasan Akun Operator</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">
            {metrics.approvedUsersCount}{' '}
            <span className="text-xs font-normal text-slate-400">/ {metrics.totalUsersCount} akun</span>
          </div>
          <div className="text-[11px] text-slate-400">
            {metrics.pendingUsersCount} menunggu persetujuan · {metrics.resetRequestedUsersCount} minta reset
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/80 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Snapshot Cadangan &amp; Storage</span>
            <Database className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">
            {metrics.backupCount}{' '}
            <span className="text-xs font-normal text-slate-400">snapshot</span>
          </div>
          <div className="text-[11px] text-slate-400">
            {metrics.cloudPersistent && !metrics.fallbackActive
              ? `Cloud Permanen (${metrics.storageMode})`
              : `Mode ${metrics.storageMode}`}{' '}
            · Terakhir: {metrics.lastBackupAt ? formatDateTimeId(metrics.lastBackupAt) : 'Belum ada'}
          </div>
        </div>
      </div>

      {/* 3. Detailed Security Layers Checklist */}
      <div className="bg-slate-800/45 border border-slate-700/80 rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-white">
              Pemeriksaan Lapisan Keamanan ({checks.length} Kontrol)
            </h4>
            <p className="text-xs text-slate-400">
              Evaluasi langsung terhadap konfigurasi autentikasi, sesi, API, kontrol akses, dan ketahanan data di server.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-bold">
            <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
              {passCount} AMAN
            </span>
            {warnCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300">
                {warnCount} PERHATIAN
              </span>
            )}
            {failCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-300">
                {failCount} RISIKO TINGGI
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {checks.map(chk => {
            const isPass = chk.status === 'PASS';
            const isWarn = chk.status === 'WARN';
            return (
              <div
                key={chk.id}
                className={`p-3.5 rounded-xl border space-y-2 ${
                  isPass
                    ? 'bg-slate-900/75 border-slate-700/80'
                    : isWarn
                    ? 'bg-amber-950/25 border-amber-500/40'
                    : 'bg-rose-950/35 border-rose-500/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {chk.category}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-white">{chk.title}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 shrink-0 ${
                      isPass
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : isWarn
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        : 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                    }`}
                  >
                    {isPass ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : isWarn ? (
                      <AlertTriangle className="w-3 h-3" />
                    ) : (
                      <ShieldAlert className="w-3 h-3" />
                    )}
                    <span>{isPass ? 'AMAN' : isWarn ? 'PERHATIAN' : 'RISIKO TINGGI'}</span>
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{chk.detail}</p>
                <div className="pt-1 border-t border-slate-800/90 text-[11px] text-slate-400 leading-relaxed">
                  <strong className="text-slate-300">Saran:</strong> {chk.recommendation}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Practical Guide to Harden App Security */}
      <div className="bg-slate-800/45 border border-slate-700/80 rounded-2xl p-4 sm:p-5 space-y-3">
        <h4 className="text-sm font-bold text-white">
          Langkah Praktis Meningkatkan Keamanan Aplikasi
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-700/70 space-y-1">
            <div className="font-bold text-amber-300 flex items-center gap-1.5">
              <span>1. Ganti Kredensial Admin Bawaan</span>
              {!metrics.hasDefaultAdminCredentials && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </div>
            <p className="text-slate-300 leading-relaxed">
              Jangan pernah membiarkan username <code className="text-white">admin</code> dan sandi{' '}
              <code className="text-white">admin123</code> aktif di produksi. Gunakan sandi minimal 10+ karakter kombinasi huruf, angka, dan simbol di tab <strong>Profil Admin</strong>.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-700/70 space-y-1">
            <div className="font-bold text-amber-300 flex items-center gap-1.5">
              <span>2. Atur Secrets Server (SESSION_SECRET &amp; ADMIN_PASSCODE)</span>
              {metrics.sessionSecretEnvConfigured && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </div>
            <p className="text-slate-300 leading-relaxed">
              Tambahkan variabel <code className="text-white">SESSION_SECRET</code> (minimal 32 karakter acak) di Environment / Secrets hosting agar tanda tangan cookie &amp; token sesi konsisten di semua instance.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-700/70 space-y-1">
            <div className="font-bold text-amber-300 flex items-center gap-1.5">
              <span>3. Pertahankan Persetujuan Admin &amp; Isolasi Akun</span>
              {metrics.requireAdminApproval && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </div>
            <p className="text-slate-300 leading-relaxed">
              Pastikan aturan <strong>Wajib Persetujuan Admin</strong> tetap aktif di tab <strong>Akun &amp; Audit</strong>, dan berikan kode reset sementara (<code>RST-xxxx</code>) hanya secara langsung kepada pemilik akun yang valid.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-700/70 space-y-1">
            <div className="font-bold text-amber-300 flex items-center gap-1.5">
              <span>4. Simpan Cadangan Berkala &amp; Cloud Permanen</span>
              {metrics.cloudPersistent && !metrics.fallbackActive && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </div>
            <p className="text-slate-300 leading-relaxed">
              Hubungkan Upstash Redis atau Supabase agar data tahan deploy ulang, serta buat/unduh snapshot cadangan rutin di tab <strong>Arsip &amp; Backup</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* 5. Recent Security Events & Threat Log */}
      <div className="bg-slate-800/45 border border-slate-700/80 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-white">
              Catatan Kejadian Keamanan &amp; Blokir Ancaman Terbaru
            </h4>
            <p className="text-xs text-slate-400">
              Menampilkan hingga 20 aktivitas sensitif terbaru (login gagal, permintaan ditolak, ubah sandi, dan pembatasan akses).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'DENIED', 'FAILED', 'SUCCESS'] as const).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setEventFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  eventFilter === st
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                {st === 'ALL' ? 'Semua' : st}
              </button>
            ))}
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400 text-center">
            Belum ada catatan kejadian keamanan untuk filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/90 text-slate-400 text-[11px] uppercase">
                <tr>
                  <th className="px-3 py-2.5">Waktu</th>
                  <th className="px-3 py-2.5">Aktor</th>
                  <th className="px-3 py-2.5">Aksi</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredEvents.map(ev => (
                  <tr key={ev.id} className="hover:bg-slate-900/50">
                    <td className="px-3 py-2 whitespace-nowrap text-slate-400">
                      {formatDateTimeId(ev.timestamp)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="font-semibold text-slate-200">{ev.actor || '-'}</span>
                      <span className="ml-1.5 text-[10px] text-slate-400">({ev.actorRole || '-'})</span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px] text-sky-300">
                      {ev.action}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          ev.status === 'DENIED' || ev.status === 'FAILED'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                        }`}
                      >
                        {ev.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-300 min-w-[240px]">{ev.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
