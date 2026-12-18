import React, { Suspense, lazy } from 'react';
import { useApp, RoleSubTab } from '../../context/AppContext';
import { RoleType } from '../../types';
import {
  Shield,
  Building2,
  Sparkles,
  BookOpen,
  FlaskConical,
  CalendarDays,
  CheckSquare,
  FileText,
  Award,
  Boxes,
  Users,
  ScrollText,
  Database,
  LayoutDashboard,
  FileSignature,
  SlidersHorizontal,
  Mail,
  GraduationCap,
  ArrowLeftRight,
  UserCheck
} from 'lucide-react';
import { SkeletonLoader } from '../common/SkeletonLoader';

const RoleDashboardView = lazy(() =>
  import('./RoleDashboardView').then(m => ({ default: m.RoleDashboardView }))
);
const PenjagaView = lazy(() => import('./PenjagaView').then(m => ({ default: m.PenjagaView })));
const TUView = lazy(() => import('./TUView').then(m => ({ default: m.TUView })));
const ServiceView = lazy(() => import('./ServiceView').then(m => ({ default: m.ServiceView })));
const PerpusView = lazy(() => import('./PerpusView').then(m => ({ default: m.PerpusView })));
const LabIpaView = lazy(() => import('./LabIpaView').then(m => ({ default: m.LabIpaView })));
const TupoksiManagerView = lazy(() =>
  import('./TupoksiManagerView').then(m => ({ default: m.TupoksiManagerView }))
);
const MonthlyReportView = lazy(() =>
  import('../reports/MonthlyReportView').then(m => ({ default: m.MonthlyReportView }))
);
const AnnualReportView = lazy(() =>
  import('../reports/AnnualReportView').then(m => ({ default: m.AnnualReportView }))
);
const InventoryTable = lazy(() =>
  import('../common/InventoryTable').then(m => ({ default: m.InventoryTable }))
);
const LibraryBookManager = lazy(() =>
  import('../perpus/LibraryBookManager').then(m => ({ default: m.LibraryBookManager }))
);
const LibraryMemberManager = lazy(() =>
  import('../perpus/LibraryMemberManager').then(m => ({ default: m.LibraryMemberManager }))
);
const BeritaAcaraManager = lazy(() =>
  import('./BeritaAcaraManager').then(m => ({ default: m.BeritaAcaraManager }))
);
const SuratResmiManager = lazy(() =>
  import('./SuratResmiManager').then(m => ({ default: m.SuratResmiManager }))
);
const TuAdministrationManager = lazy(() =>
  import('./TuAdministrationManager').then(m => ({ default: m.TuAdministrationManager }))
);

interface RoleWorkspaceViewProps {
  role: RoleType;
  onOpenPrint: (
    reportType: 'monthly' | 'annual',
    data: any,
    options?: { autoPrint?: boolean }
  ) => void;
}

const ACTIVE_TAB_META: Record<
  RoleSubTab,
  { title: string; description: string; icon: React.ElementType }
> = {
  overview: {
    title: 'Dasbor & Analitik Layanan',
    description: 'Ringkasan visual kinerja, grafik aktivitas bulanan, distribusi kategori, dan data utama layanan secara real-time.',
    icon: LayoutDashboard
  },
  tasks: {
    title: 'Jurnal Tugas Harian',
    description: 'Catat pelaksanaan tugas operasional harian dan pantau progres penyelesaian pekerjaan.',
    icon: CalendarDays
  },
  buat_surat: {
    title: 'Buat Surat Resmi (Full A4)',
    description:
      'Susun, unggah format, cetak Full A4, atau unduh Word Surat Tugas, SK, Surat Pengantar, Permohonan, Surat Izin, dan Surat Sakit yang otomatis tercatat ke Jurnal Tugas Harian.',
    icon: FileSignature
  },
  tupoksi: {
    title: 'Tugas Pokok & Tambahan',
    description: 'Kelola butir uraian tugas pokok serta tugas tambahan resmi operator sekolah.',
    icon: CheckSquare
  },
  monthly: {
    title: 'Laporan Bulanan Resmi',
    description:
      'Susun, tinjau, dan cetak dokumen laporan bulanan lengkap dengan kop surat dan lembar pengesahan.',
    icon: FileText
  },
  annual: {
    title: 'Laporan Tahunan Resmi',
    description: 'Rekapitulasi kinerja tahunan operator beserta dokumen pengesahan akhir tahun.',
    icon: Award
  },
  inventory: {
    title: 'Inventaris Sarpras & Peralatan',
    description: 'Pencatatan kondisi, jumlah, dan kelayakan sarana prasarana operasional.',
    icon: Boxes
  },
  berita_acara: {
    title: 'Berita Acara & Persuratan TU',
    description:
      'Buat dan kelola naskah dinas serta berita acara serah terima standar satuan pendidikan.',
    icon: ScrollText
  },
  buku: {
    title: 'Inventaris Buku Perpustakaan',
    description: 'Pendataan koleksi buku, kategori DDC, dan rekap pengadaan bulanan perpustakaan.',
    icon: BookOpen
  },
  anggota: {
    title: 'Data Anggota Perpustakaan',
    description: 'Kelola statistik keanggotaan siswa, pendidik, dan tenaga kependidikan.',
    icon: Users
  },
  surat_agenda: {
    title: 'Pembukuan Surat Masuk & Keluar',
    description: 'Pencatatan agenda surat masuk dan surat keluar yang otomatis terkompilasi ke Laporan Bulanan siap cetak.',
    icon: Mail
  },
  admin_guru: {
    title: 'Pencatatan Administrasi Guru',
    description: 'Pendataan berkas sertifikasi (TPG/PPG), kepegawaian PTK, KGB, dan kelengkapan dokumen guru yang otomatis masuk ke Laporan Bulanan.',
    icon: GraduationCap
  },
  mutasi_siswa: {
    title: 'Buku Mutasi Siswa (Masuk & Keluar)',
    description: 'Pencatatan siswa masuk dan siswa keluar per periode yang otomatis terlaporkan pada Laporan Bulanan siap cetak.',
    icon: ArrowLeftRight
  },
  ppdb: {
    title: 'Pencatatan PPDB',
    description: 'Pendataan calon peserta didik baru per jalur pendaftaran & status berkas yang otomatis tercatat di Laporan Bulanan.',
    icon: UserCheck
  }
};

export const RoleWorkspaceView: React.FC<RoleWorkspaceViewProps> = ({ role, onOpenPrint }) => {
  const {
    roleSubTabs,
    setRoleSubTab,
    inventories,
    syncStatus,
    isOfflineCacheMode,
    serverStorageMode,
    storageBackendInfo,
    isAdminAuthenticated,
    setIsPrintSettingsOpen,
    printSettings
  } = useApp();

  const currentSubTab = roleSubTabs[role] || 'overview';
  const roleInventories = inventories.filter(i => i.role === role);

  const roleMeta = {
    PENJAGA: {
      title: 'Penjaga Sekolah',
      icon: Shield,
      accentBadge: 'bg-blue-50 text-blue-800 border-blue-200',
      iconWrap: 'bg-blue-600 text-white'
    },
    TU: {
      title: 'Tata Usaha (TU)',
      icon: Building2,
      accentBadge: 'bg-sky-50 text-sky-800 border-sky-200',
      iconWrap: 'bg-sky-600 text-white'
    },
    SERVICE: {
      title: 'Layanan Kebersihan (Service)',
      icon: Sparkles,
      accentBadge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      iconWrap: 'bg-emerald-600 text-white'
    },
    PERPUS: {
      title: 'Layanan Perpustakaan',
      icon: BookOpen,
      accentBadge: 'bg-purple-50 text-purple-800 border-purple-200',
      iconWrap: 'bg-purple-600 text-white'
    },
    LAB_IPA: {
      title: 'Laboratorium IPA',
      icon: FlaskConical,
      accentBadge: 'bg-teal-50 text-teal-800 border-teal-200',
      iconWrap: 'bg-teal-600 text-white'
    }
  }[role];

  const activeSection = ACTIVE_TAB_META[currentSubTab] || ACTIVE_TAB_META.overview;
  const ActiveSectionIcon = activeSection.icon;
  const RoleIcon = roleMeta.icon;

  return (
    <div className="space-y-5">
      {/* =================================================================== */}
      {/* ACTIVE PAGE HEADER CARD (Clean & Non-Duplicative with Sidebar)      */}
      {/* =================================================================== */}
      <section className="no-print bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3.5 min-w-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl ${roleMeta.iconWrap} flex items-center justify-center shrink-0 shadow-xs`}
            >
              <ActiveSectionIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${roleMeta.accentBadge}`}
                >
                  <RoleIcon className="w-3 h-3" />
                  <span>{roleMeta.title}</span>
                </span>
                {(isAdminAuthenticated || isOfflineCacheMode || storageBackendInfo.fallbackActive || serverStorageMode === 'vercel-ephemeral') && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
                      syncStatus === 'saving' || storageBackendInfo.fallbackActive || serverStorageMode === 'vercel-ephemeral'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : isOfflineCacheMode || syncStatus === 'offline' || serverStorageMode === 'offline'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    <Database className="w-3 h-3" />
                    <span>
                      {syncStatus === 'saving'
                        ? 'Menyimpan...'
                        : isOfflineCacheMode || syncStatus === 'offline' || serverStorageMode === 'offline'
                        ? 'Mode Baca Offline (Cache)'
                        : storageBackendInfo.fallbackActive || serverStorageMode === 'vercel-ephemeral'
                        ? 'Sementara (/tmp)'
                        : 'Data Tersinkronisasi'}
                    </span>
                  </span>
                )}
              </div>

              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                {activeSection.title}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                {activeSection.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsPrintSettingsOpen(true)}
            className="whitespace-nowrap shrink-0 self-start inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
            title="Atur kertas A4/F4, format padat atau per lembar, margin, dan pengesahan"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-700 shrink-0" />
            <span>Pengaturan Cetak</span>
            <span className="font-mono text-[10px] text-slate-500">
              ({printSettings.paperSize})
            </span>
          </button>
        </div>
      </section>

      {/* =================================================================== */}
      {/* DYNAMIC MAIN SECTION CONTENT (Cards & Lists)                        */}
      {/* =================================================================== */}
      <div className="transition-all">
        <Suspense fallback={<SkeletonLoader variant="workspace" theme="light" />}>
          {currentSubTab === 'overview' && <RoleDashboardView role={role} />}

          {currentSubTab === 'tasks' && (
            <div>
              {role === 'PENJAGA' && <PenjagaView />}
              {role === 'TU' && <TUView />}
              {role === 'SERVICE' && <ServiceView />}
              {role === 'PERPUS' && <PerpusView />}
              {role === 'LAB_IPA' && <LabIpaView />}
            </div>
          )}

          {currentSubTab === 'tupoksi' && <TupoksiManagerView initialRole={role} />}

          {currentSubTab === 'monthly' && (
            <MonthlyReportView initialRole={role} lockRole={true} onOpenPrint={onOpenPrint} />
          )}

          {currentSubTab === 'annual' && (
            <AnnualReportView initialRole={role} lockRole={true} onOpenPrint={onOpenPrint} />
          )}

          {currentSubTab === 'inventory' && (
            <div className="bg-white/95 backdrop-blur-md p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <Boxes className="w-5 h-5 text-indigo-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Daftar Sarana Prasarana &amp; Alat Operasional ({roleMeta.title})
                  </h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {roleInventories.length} item terdaftar
                </span>
              </div>
              <InventoryTable role={role} />
            </div>
          )}

          {currentSubTab === 'buku' && <LibraryBookManager />}

          {currentSubTab === 'anggota' && <LibraryMemberManager />}

          {currentSubTab === 'berita_acara' && role === 'TU' && <BeritaAcaraManager />}

          {(currentSubTab === 'surat_agenda' ||
            currentSubTab === 'admin_guru' ||
            currentSubTab === 'mutasi_siswa' ||
            currentSubTab === 'ppdb') &&
            (role === 'TU' || role === 'PERPUS') && (
              <TuAdministrationManager
                activeModule={currentSubTab}
                activeRole={role}
                onChangeModule={mod => setRoleSubTab(role, mod)}
              />
            )}

          {currentSubTab === 'buat_surat' && <SuratResmiManager role={role} />}
        </Suspense>
      </div>
    </div>
  );
};
