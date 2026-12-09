import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { RoleType } from '../../types';
import {
  FULL_INDO_MONTH_NAMES,
  getLocalTodayStr,
  getTaskClassification,
  isExternalOrOtherTask,
  isTaskInMonth,
  parseTaskMonthYear,
  formatIndonesianDate
} from '../../utils/taskClassification';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
import { computeLibraryMemberRecap, parseBookDateParts } from '../../utils/libraryStatsHelper';
import { isOfficialStudioLetterRecord } from '../../utils/suratResmiHelper';
import {
  ArrowRight,
  Award,
  BookOpen,
  Boxes,
  Building2,
  CalendarDays,
  CheckCircle2,
  FileText,
  FlaskConical,
  Plus,
  Printer,
  ScrollText,
  Shield,
  Sparkles,
  Users
} from 'lucide-react';

interface RoleDashboardViewProps {
  role: RoleType;
}

const ROLE_THEME: Record<
  RoleType,
  {
    primaryHex: string;
    secondaryHex: string;
    accentHex: string;
    softBg: string;
    textAccent: string;
    buttonClass: string;
    label: string;
    icon: React.ElementType;
  }
> = {
  TU: {
    primaryHex: '#0284C7',
    secondaryHex: '#0369A1',
    accentHex: '#D97706',
    softBg: 'bg-sky-50',
    textAccent: 'text-sky-700',
    buttonClass: 'bg-sky-600 hover:bg-sky-700 text-white',
    label: 'Tata Usaha (TU)',
    icon: Building2
  },
  PENJAGA: {
    primaryHex: '#2563EB',
    secondaryHex: '#1D4ED8',
    accentHex: '#D97706',
    softBg: 'bg-blue-50',
    textAccent: 'text-blue-700',
    buttonClass: 'bg-blue-600 hover:bg-blue-700 text-white',
    label: 'Penjaga Sekolah',
    icon: Shield
  },
  SERVICE: {
    primaryHex: '#059669',
    secondaryHex: '#047857',
    accentHex: '#D97706',
    softBg: 'bg-emerald-50',
    textAccent: 'text-emerald-700',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    label: 'Layanan Kebersihan',
    icon: Sparkles
  },
  PERPUS: {
    primaryHex: '#7C3AED',
    secondaryHex: '#6D28D9',
    accentHex: '#0D9488',
    softBg: 'bg-purple-50',
    textAccent: 'text-purple-700',
    buttonClass: 'bg-purple-600 hover:bg-purple-700 text-white',
    label: 'Perpustakaan',
    icon: BookOpen
  },
  LAB_IPA: {
    primaryHex: '#0D9488',
    secondaryHex: '#0F766E',
    accentHex: '#D97706',
    softBg: 'bg-teal-50',
    textAccent: 'text-teal-700',
    buttonClass: 'bg-teal-600 hover:bg-teal-700 text-white',
    label: 'Laboratorium IPA',
    icon: FlaskConical
  }
};

const PALETTE_COLORS = [
  '#0284C7',
  '#7C3AED',
  '#059669',
  '#D97706',
  '#2563EB',
  '#0D9488',
  '#E11D48',
  '#4F46E5'
];

interface DonutSlice {
  label: string;
  value: number;
  color: string;
  sublabel?: string;
}

const InteractiveDonutChart: React.FC<{
  slices: DonutSlice[];
  centerTitle: string;
  centerValue: string | number;
  emptyLabel?: string;
}> = ({ slices, centerTitle, centerValue, emptyLabel = 'Belum ada data tercatat' }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const nonZero = slices.filter(s => s.value > 0);
  const total = nonZero.reduce((sum, s) => sum + s.value, 0);

  const radius = 56;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const arcs = nonZero.map((slice, idx) => {
    const ratio = total > 0 ? slice.value / total : 0;
    const dashLength = ratio * circumference;
    const dashArray = `${Math.max(0, dashLength - 1.5)} ${circumference}`;
    const dashOffset = -cumulativeOffset;
    cumulativeOffset += dashLength;
    return { ...slice, idx, ratio, dashArray, dashOffset };
  });

  const activeSlice = hoveredIdx !== null ? arcs.find(a => a.idx === hoveredIdx) : null;

  if (total === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <div className="w-28 h-28 rounded-full border-[14px] border-slate-100 flex items-center justify-center">
          <span className="text-xl font-extrabold text-slate-400 tabular-nums">0</span>
        </div>
        <p className="text-xs text-slate-500 mt-3">{emptyLabel}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
      <div className="sm:col-span-5 flex justify-center">
        <div className="relative w-40 h-40">
          <svg viewBox="0 0 150 150" className="w-full h-full -rotate-90" role="img" aria-label={centerTitle}>
            <circle
              cx="75"
              cy="75"
              r={radius}
              fill="none"
              stroke="#F1F5F9"
              strokeWidth={strokeWidth}
            />
            {arcs.map(arc => {
              const isHovered = hoveredIdx === arc.idx;
              return (
                <circle
                  key={arc.label}
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={arc.dashArray}
                  strokeDashoffset={arc.dashOffset}
                  strokeLinecap="butt"
                  className="transition-all duration-200 cursor-pointer"
                  style={{
                    opacity: hoveredIdx !== null && !isHovered ? 0.45 : 1
                  }}
                  onMouseEnter={() => setHoveredIdx(arc.idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
            <span className="text-xl font-extrabold text-slate-900 tabular-nums leading-none">
              {activeSlice ? activeSlice.value : centerValue}
            </span>
            <span className="text-[10px] font-semibold text-slate-500 mt-1 line-clamp-2 max-w-[82px]">
              {activeSlice ? activeSlice.label : centerTitle}
            </span>
          </div>
        </div>
      </div>

      <div className="sm:col-span-7 space-y-2">
        {arcs.map(arc => {
          const pct = Math.round(arc.ratio * 100);
          const isHovered = hoveredIdx === arc.idx;
          return (
            <div
              key={arc.label}
              onMouseEnter={() => setHoveredIdx(arc.idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`p-2 rounded-lg border transition-colors cursor-default ${
                isHovered ? 'bg-slate-50 border-slate-300' : 'border-transparent hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: arc.color }}
                  />
                  <span className="font-semibold text-slate-800 truncate">{arc.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="font-bold text-slate-900">{arc.value}</span>
                  <span className="text-[11px] font-medium text-slate-500 w-9 text-right">{pct}%</span>
                </div>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(4, pct)}%`, backgroundColor: arc.color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const RoleDashboardView: React.FC<RoleDashboardViewProps> = ({ role }) => {
  const {
    tasks,
    inventories,
    monthlyReports,
    annualReports,
    archives,
    libraryBooks,
    libraryMembers,
    libraryMemberStats,
    beritaAcaraHistory,
    customCategories,
    setRoleSubTab,
    setActiveNavTab,
    getCategoryLabel
  } = useApp();

  const todayStr = getLocalTodayStr();
  const currentMonth = Number(todayStr.split('-')[1]) || new Date().getMonth() + 1;
  const currentYear = Number(todayStr.split('-')[0]) || new Date().getFullYear();

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [periodScope, setPeriodScope] = useState<'year' | 'month'>('year');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const theme = ROLE_THEME[role];
  const RoleIcon = theme.icon;

  // Scoped datasets for this operational role
  const roleTasks = useMemo(() => tasks.filter(t => t.role === role), [tasks, role]);
  const roleInventories = useMemo(() => inventories.filter(i => i.role === role), [inventories, role]);
  const roleMonthlyReports = useMemo(
    () => monthlyReports.filter(r => r.role === role && r.year === selectedYear),
    [monthlyReports, role, selectedYear]
  );
  const roleAnnualReports = useMemo(
    () => annualReports.filter(r => r.role === role && r.year === selectedYear),
    [annualReports, role, selectedYear]
  );
  const roleArchives = useMemo(() => archives.filter(a => a.role === role), [archives, role]);

  const yearTasks = useMemo(
    () => roleTasks.filter(t => parseTaskMonthYear(t.date)?.year === selectedYear),
    [roleTasks, selectedYear]
  );

  const scopedTasks = useMemo(
    () =>
      periodScope === 'month'
        ? roleTasks.filter(t => isTaskInMonth(t.date, currentMonth, selectedYear))
        : yearTasks,
    [periodScope, roleTasks, yearTasks, currentMonth, selectedYear]
  );

  const completedScopedCount = scopedTasks.filter(t => t.status === 'selesai').length;
  const completionPct =
    scopedTasks.length > 0 ? Math.round((completedScopedCount / scopedTasks.length) * 100) : 0;

  // Monthly 12-bar data for selectedYear
  const monthlySeries = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, idx) => ({
      monthNum: idx + 1,
      shortLabel: SHORT_MONTHS[idx],
      fullLabel: FULL_INDO_MONTH_NAMES[idx],
      pokok: 0,
      tambahan: 0,
      completed: 0,
      surat: 0,
      total: 0
    }));

    yearTasks.forEach(t => {
      const parsed = parseTaskMonthYear(t.date);
      if (!parsed || parsed.month < 1 || parsed.month > 12) return;
      const bucket = months[parsed.month - 1];
      const cls = getTaskClassification(t.role, t.category, t.taskType, customCategories);
      if (cls === 'pokok') bucket.pokok += 1;
      else bucket.tambahan += 1;
      if (t.status === 'selesai') bucket.completed += 1;
      if (t.jenisSurat || t.penerimaSurat) bucket.surat += 1;
      bucket.total += 1;
    });

    return months;
  }, [yearTasks, customCategories]);

  const maxMonthlyTotal = useMemo(
    () => Math.max(1, ...monthlySeries.map(m => m.total)),
    [monthlySeries]
  );

  // Category distribution for Donut Chart
  const categorySlices = useMemo<DonutSlice[]>(() => {
    const counts = new Map<string, number>();
    scopedTasks.forEach(t => {
      const key = t.category || 'lainnya';
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 6);
    const restCount = sorted.slice(6).reduce((s, [, v]) => s + v, 0);

    const result: DonutSlice[] = top.map(([key, value], idx) => ({
      label: getCategoryLabel(key, role),
      value,
      color: PALETTE_COLORS[idx % PALETTE_COLORS.length]
    }));

    if (restCount > 0) {
      result.push({
        label: 'Kategori Lainnya',
        value: restCount,
        color: '#64748B'
      });
    }
    return result;
  }, [scopedTasks, getCategoryLabel, role]);

  // Inventory readiness metrics
  const inventoryStats = useMemo(() => {
    const baik = roleInventories.filter(i => i.kondisi === 'Baik').length;
    const rusakRingan = roleInventories.filter(i => i.kondisi === 'Rusak Ringan').length;
    const rusakBerat = roleInventories.filter(i => i.kondisi === 'Rusak Berat').length;
    const totalUnits = roleInventories.reduce((sum, i) => sum + (Number(i.jumlah) || 0), 0);
    const baikPct = roleInventories.length > 0 ? Math.round((baik / roleInventories.length) * 100) : 100;
    return {
      totalItems: roleInventories.length,
      totalUnits,
      baik,
      rusakRingan,
      rusakBerat,
      baikPct,
      slices: [
        { label: 'Kondisi Baik', value: baik, color: '#16A34A' },
        { label: 'Rusak Ringan', value: rusakRingan, color: '#D97706' },
        { label: 'Rusak Berat', value: rusakBerat, color: '#DC2626' }
      ] as DonutSlice[]
    };
  }, [roleInventories]);

  // Library-specific visual analytics (PERPUS)
  const libraryAnalytics = useMemo(() => {
    const books = Array.isArray(libraryBooks) ? libraryBooks : [];
    const totalJudul = books.length;
    const totalEksemplar = books.reduce((sum, b) => sum + (Number(b.jumlah) || 1), 0);
    const totalTersedia = books.reduce(
      (sum, b) => sum + (b.jumlahTersedia !== undefined ? Number(b.jumlahTersedia) : Number(b.jumlah) || 1),
      0
    );

    let booksBaik = 0;
    let booksRingan = 0;
    let booksBerat = 0;
    const categoryMap = new Map<string, { judul: number; eksemplar: number }>();
    const monthlyProc = Array.from({ length: 12 }, (_, i) => ({
      label: SHORT_MONTHS[i],
      judul: 0,
      eksemplar: 0
    }));

    books.forEach(b => {
      const qty = Number(b.jumlah) || 1;
      const cond = String(b.kondisi || 'Baik').toLowerCase();
      if (cond.includes('berat')) booksBerat += qty;
      else if (cond.includes('ringan')) booksRingan += qty;
      else booksBaik += qty;

      const catName = (b.kategoriBuku || b.kategori || 'Koleksi Umum').trim();
      const prev = categoryMap.get(catName) || { judul: 0, eksemplar: 0 };
      categoryMap.set(catName, { judul: prev.judul + 1, eksemplar: prev.eksemplar + qty });

      const parts = parseBookDateParts(b, selectedYear);
      if (parts && parts.year === selectedYear && parts.month >= 1 && parts.month <= 12) {
        monthlyProc[parts.month - 1].judul += 1;
        monthlyProc[parts.month - 1].eksemplar += qty;
      }
    });

    const bookCategories = Array.from(categoryMap.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.eksemplar - a.eksemplar)
      .slice(0, 6);

    const maxBookCatEksemplar = Math.max(1, ...bookCategories.map(c => c.eksemplar));
    const maxProcEksemplar = Math.max(1, ...monthlyProc.map(m => m.eksemplar));
    const procThisMonth = monthlyProc[currentMonth - 1] || { judul: 0, eksemplar: 0 };

    const memberRecap = computeLibraryMemberRecap(libraryMembers, libraryMemberStats);
    const memberSlices: DonutSlice[] = [
      { label: 'Peserta Didik (Siswa)', value: memberRecap.totalSiswa, color: '#2563EB' },
      { label: 'Guru / Pendidik', value: memberRecap.totalGuru, color: '#7C3AED' },
      { label: 'Tenaga Kependidikan / Staff', value: memberRecap.totalStaff, color: '#059669' }
    ];

    const bookGoodPct =
      totalEksemplar > 0 ? Math.round((booksBaik / totalEksemplar) * 100) : 100;

    return {
      totalJudul,
      totalEksemplar,
      totalTersedia,
      booksBaik,
      booksRingan,
      booksBerat,
      bookGoodPct,
      bookCategories,
      maxBookCatEksemplar,
      monthlyProc,
      maxProcEksemplar,
      procThisMonth,
      memberRecap,
      memberSlices
    };
  }, [libraryBooks, libraryMembers, libraryMemberStats, selectedYear, currentMonth]);

  // Role-specific operational pillar breakdown for non-PERPUS roles
  const domainPillars = useMemo(() => {
    const countCats = (cats: string[]) =>
      scopedTasks.filter(t => cats.includes(t.category)).length;

    if (role === 'TU') {
      return [
        { label: 'Surat Masuk & Disposisi', count: countCats(['surat_masuk']), color: '#0284C7' },
        { label: 'Surat Keluar & Ekspedisi', count: countCats(['surat_keluar']), color: '#2563EB' },
        { label: 'Kepegawaian & SIASN', count: countCats(['kepegawaian']), color: '#7C3AED' },
        { label: 'Kesiswaan, Legalisir & Mutasi', count: countCats(['siswa', 'pelayanan_mutasi', 'legalisir_dokumen']), color: '#059669' },
        { label: 'Keuangan BOS & Dapodik', count: countCats(['keuangan_bos', 'pelaporan_bos', 'dapodik']), color: '#D97706' },
        { label: 'Kearsipan & Layanan Umum', count: countCats(['kearsipan', 'pengarsipan_digital', 'layanan_umum', 'sapras', 'fasilitasi_rapat']), color: '#475569' }
      ];
    }
    if (role === 'PENJAGA') {
      return [
        { label: 'Keamanan & Kontrol Gerbang', count: countCats(['keamanan', 'koordinasi_keamanan', 'pengamanan_ujian']), color: '#2563EB' },
        { label: 'Inspeksi & Ronda Malam', count: countCats(['inspeksi_malam']), color: '#4F46E5' },
        { label: 'Pengawasan Siswa & Parkir', count: countCats(['pengawasan_anak', 'penataan_parkir']), color: '#0284C7' },
        { label: 'Protokoler Tamu & Antar Surat', count: countCats(['protokoler_tamu', 'antar_surat']), color: '#059669' },
        { label: 'Perbaikan Sarpras & Lingkungan', count: countCats(['perbaikan_sapras', 'lingkungan', 'evakuasi_sarpras']), color: '#D97706' },
        { label: 'Tanggap Darurat & Dinas Luar', count: countCats(['tanggap_darurat', 'dinas_luar', 'tugas_lainnya']), color: '#DC2626' }
      ];
    }
    if (role === 'SERVICE') {
      return [
        { label: 'Sanitasi Toilet / Kamar Mandi', count: countCats(['kebersihan_wc']), color: '#0284C7' },
        { label: 'Kebersihan Kantor & Kelas', count: countCats(['kebersihan_kantor', 'persiapan_aula']), color: '#059669' },
        { label: 'Pengelolaan Sampah & TPS', count: countCats(['kebersihan_sampah']), color: '#D97706' },
        { label: 'Halaman, Taman & Drainase', count: countCats(['kebersihan_halaman', 'perawatan_taman', 'pemeliharaan_taman', 'drainase_saluran']), color: '#16A34A' },
        { label: 'Disinfeksi & Sterilisasi Ruang', count: countCats(['sanitasi_disinfeksi', 'sterilisasi_ruang']), color: '#7C3AED' },
        { label: 'Pasokan Air & Penataan Ringan', count: countCats(['penyediaan_air', 'pengecatan_ringan']), color: '#0D9488' }
      ];
    }
    // LAB_IPA
    return [
      { label: 'Persiapan & Peragaan Praktikum', count: countCats(['persiapan_praktikum', 'peragaan_sains', 'jadwal_lab']), color: '#0D9488' },
      { label: 'Pemeliharaan & Perbaikan Alat', count: countCats(['pemeliharaan_alat', 'perbaikan_alat']), color: '#0284C7' },
      { label: 'Kalibrasi & Alat Presisi', count: countCats(['kalibrasi_presisi', 'penataan_spesimen']), color: '#4F46E5' },
      { label: 'Inventaris Bahan & Reagen', count: countCats(['inventaris_bahan', 'pembuatan_reagen']), color: '#D97706' },
      { label: 'Keselamatan K3 & Limbah Lab', count: countCats(['k3_laboratorium', 'pengelolaan_limbah']), color: '#DC2626' }
    ];
  }, [role, scopedTasks]);

  const maxPillarCount = Math.max(1, ...domainPillars.map(p => p.count));

  const letterTasksCount = useMemo(
    () => scopedTasks.filter(t => Boolean(t.jenisSurat || t.penerimaSurat)).length,
    [scopedTasks]
  );
  const externalTasksCount = useMemo(
    () => scopedTasks.filter(t => isExternalOrOtherTask(t.category)).length,
    [scopedTasks]
  );

  const recentTasks = useMemo(
    () =>
      [...roleTasks]
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 5),
    [roleTasks]
  );

  const activeHoveredMonth =
    hoveredMonthIdx !== null ? monthlySeries[hoveredMonthIdx] : monthlySeries[currentMonth - 1];

  return (
    <div className="space-y-5">
      {/* =================================================================== */}
      {/* FILTER & ACTION STRIP                                               */}
      {/* =================================================================== */}
      <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setPeriodScope('year')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                periodScope === 'year'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rekap Tahun {selectedYear}
            </button>
            <button
              type="button"
              onClick={() => setPeriodScope('month')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                periodScope === 'month'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulan {FULL_INDO_MONTH_NAMES[currentMonth - 1]}
            </button>
          </div>

          <select
            aria-label="Pilih Tahun Analitik"
            value={selectedYear}
            onChange={e => setSelectedYear(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 tabular-nums cursor-pointer"
          >
            {[currentYear - 1, currentYear, currentYear + 1].map(y => (
              <option key={y} value={y}>
                Tahun {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setRoleSubTab(role, 'tasks')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${theme.buttonClass}`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Kelola Jurnal Harian</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveNavTab('print_center')}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Pusat Cetak</span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* KPI METRIC CARDS (ROLE-TAILORED, TABULAR NUMERALS)                  */}
      {/* =================================================================== */}
      {role === 'PERPUS' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => setRoleSubTab('PERPUS', 'buku')}
            className="text-left bg-white/95 border border-slate-200 hover:border-purple-300 rounded-2xl p-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Koleksi Buku</span>
              <BookOpen className="w-4 h-4 text-purple-600 shrink-0" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {libraryAnalytics.totalJudul} <span className="text-xs font-semibold text-slate-500">judul</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {libraryAnalytics.totalEksemplar} eksemplar · {libraryAnalytics.bookGoodPct}% kondisi baik
            </p>
          </button>

          <button
            type="button"
            onClick={() => setRoleSubTab('PERPUS', 'anggota')}
            className="text-left bg-white/95 border border-slate-200 hover:border-blue-300 rounded-2xl p-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Anggota Perpustakaan</span>
              <Users className="w-4 h-4 text-blue-600 shrink-0" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {libraryAnalytics.memberRecap.grandTotal} <span className="text-xs font-semibold text-slate-500">orang</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {libraryAnalytics.memberRecap.totalSiswa} siswa · {libraryAnalytics.memberRecap.totalGuru + libraryAnalytics.memberRecap.totalStaff} guru &amp; staf
            </p>
          </button>

          <button
            type="button"
            onClick={() => setRoleSubTab('PERPUS', 'tasks')}
            className="text-left bg-white/95 border border-slate-200 hover:border-emerald-300 rounded-2xl p-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Aktivitas Layanan</span>
              <CalendarDays className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {scopedTasks.length} <span className="text-xs font-semibold text-slate-500">giat</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {completedScopedCount} selesai ({completionPct}%) · {externalTasksCount} dinas luar
            </p>
          </button>

          <button
            type="button"
            onClick={() => setRoleSubTab('PERPUS', 'inventory')}
            className="text-left bg-white/95 border border-slate-200 hover:border-amber-300 rounded-2xl p-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Sarpras Perpustakaan</span>
              <Boxes className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {inventoryStats.totalItems} <span className="text-xs font-semibold text-slate-500">item</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {inventoryStats.totalUnits} unit · {inventoryStats.baikPct}% laik pakai
            </p>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => setRoleSubTab(role, 'tasks')}
            className="text-left bg-white/95 border border-slate-200 hover:border-sky-300 rounded-2xl p-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Aktivitas Terdata</span>
              <CalendarDays className={`w-4 h-4 shrink-0 ${theme.textAccent}`} />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {scopedTasks.length} <span className="text-xs font-semibold text-slate-500">tugas</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {periodScope === 'month'
                ? `Bulan ${FULL_INDO_MONTH_NAMES[currentMonth - 1]} ${selectedYear}`
                : `Sepanjang tahun ${selectedYear}`}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setRoleSubTab(role, 'tasks')}
            className="text-left bg-white/95 border border-slate-200 hover:border-emerald-300 rounded-2xl p-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Tingkat Penyelesaian</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-700 mt-2 tabular-nums">
              {completionPct}%
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {completedScopedCount} dari {scopedTasks.length} pekerjaan tuntas
            </p>
          </button>

          {role === 'TU' ? (() => {
            const beritaAcaraSavedCount = beritaAcaraHistory.filter(
              item => !isOfficialStudioLetterRecord(item)
            ).length;
            return (
              <button
                type="button"
                onClick={() => setRoleSubTab('TU', 'berita_acara')}
                className="text-left bg-white/95 border border-slate-200 hover:border-indigo-300 rounded-2xl p-4 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500">Persuratan &amp; Berita Acara</span>
                  <ScrollText className="w-4 h-4 text-indigo-600 shrink-0" />
                </div>
                <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
                  {letterTasksCount + beritaAcaraSavedCount}
                </p>
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  {letterTasksCount} surat harian · {beritaAcaraSavedCount} berita acara
                </p>
              </button>
            );
          })() : (
            <button
              type="button"
              onClick={() => setRoleSubTab(role, 'monthly')}
              className="text-left bg-white/95 border border-slate-200 hover:border-indigo-300 rounded-2xl p-4 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">Surat &amp; Dinas Luar</span>
                <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
                {letterTasksCount + externalTasksCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                {letterTasksCount} tercatat surat · {externalTasksCount} dinas luar
              </p>
            </button>
          )}

          <button
            type="button"
            onClick={() => setRoleSubTab(role, 'inventory')}
            className="text-left bg-white/95 border border-slate-200 hover:border-amber-300 rounded-2xl p-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Kesiapan Sarpras</span>
              <Boxes className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {inventoryStats.baikPct}% <span className="text-xs font-semibold text-slate-500">baik</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {inventoryStats.totalItems} item ({inventoryStats.totalUnits} unit terdaftar)
            </p>
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* PRIMARY CHARTS: 12-MONTH TREND & CATEGORY DONUT                     */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 12-Month Activity Stacked Bar Chart */}
        <section className="lg:col-span-7 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Grafik Aktivitas Bulanan ({selectedYear})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan Tugas Pokok dan Tugas Tambahan / Dinas Luar per bulan
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: theme.primaryHex }} />
                <span>Pokok</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: theme.accentHex }} />
                <span>Tambahan / Luar</span>
              </span>
            </div>
          </div>

          {yearTasks.length === 0 ? (
            <div className="py-12 text-center">
              <CalendarDays className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                Belum ada catatan tugas di tahun {selectedYear}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Grafik tren bulanan akan terisi otomatis setelah jurnal tugas harian dicatat.
              </p>
              <button
                type="button"
                onClick={() => setRoleSubTab(role, 'tasks')}
                className={`mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${theme.buttonClass}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Catat Tugas Pertama</span>
              </button>
            </div>
          ) : (
            <div className="pt-4 space-y-4">
              {/* Interactive Inspection Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                <span className="font-bold text-slate-900">
                  {activeHoveredMonth.fullLabel} {selectedYear}
                </span>
                <div className="flex flex-wrap items-center gap-3 tabular-nums text-slate-600">
                  <span>
                    Pokok: <strong className="text-slate-900">{activeHoveredMonth.pokok}</strong>
                  </span>
                  <span>
                    Tambahan: <strong className="text-slate-900">{activeHoveredMonth.tambahan}</strong>
                  </span>
                  <span>
                    Selesai: <strong className="text-emerald-700">{activeHoveredMonth.completed}</strong>
                  </span>
                  <span>
                    Total: <strong className="text-slate-900">{activeHoveredMonth.total}</strong>
                  </span>
                </div>
              </div>

              {/* 12-Column Responsive Chart */}
              <div className="grid grid-cols-12 gap-1.5 sm:gap-2 items-end h-44 pt-2 px-1">
                {monthlySeries.map((m, idx) => {
                  const totalH = m.total > 0 ? Math.max(10, Math.round((m.total / maxMonthlyTotal) * 100)) : 4;
                  const pokokPct = m.total > 0 ? Math.round((m.pokok / m.total) * 100) : 0;
                  const isFocused =
                    hoveredMonthIdx !== null ? hoveredMonthIdx === idx : idx + 1 === currentMonth;

                  return (
                    <button
                      key={m.monthNum}
                      type="button"
                      onMouseEnter={() => setHoveredMonthIdx(idx)}
                      onFocus={() => setHoveredMonthIdx(idx)}
                      onMouseLeave={() => setHoveredMonthIdx(null)}
                      onClick={() => setRoleSubTab(role, 'monthly')}
                      className="group flex flex-col items-center h-full justify-end cursor-pointer focus:outline-hidden"
                      title={`${m.fullLabel} ${selectedYear}: ${m.total} tugas (${m.pokok} pokok, ${m.tambahan} tambahan)`}
                    >
                      <span
                        className={`text-[10px] font-bold tabular-nums mb-1 transition-opacity ${
                          isFocused || m.total > 0 ? 'text-slate-700 opacity-100' : 'text-slate-400 opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {m.total}
                      </span>
                      <div
                        className={`w-full max-w-[26px] rounded-t-md overflow-hidden flex flex-col-reverse transition-all ${
                          m.total === 0 ? 'bg-slate-100' : isFocused ? 'ring-2 ring-slate-900/15' : 'opacity-90 hover:opacity-100'
                        }`}
                        style={{ height: `${totalH}%` }}
                      >
                        {m.total > 0 && (
                          <>
                            <div
                              style={{
                                height: `${pokokPct}%`,
                                backgroundColor: theme.primaryHex
                              }}
                            />
                            <div
                              style={{
                                height: `${100 - pokokPct}%`,
                                backgroundColor: theme.accentHex
                              }}
                            />
                          </>
                        )}
                      </div>
                      <span
                        className={`mt-1.5 text-[10px] font-semibold ${
                          isFocused ? 'text-slate-900 font-bold' : 'text-slate-500'
                        }`}
                      >
                        {m.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Category Composition Donut Chart */}
        <section className="lg:col-span-5 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Komposisi Kategori Pekerjaan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodScope === 'month'
                  ? `Sebaran kategori bulan ${FULL_INDO_MONTH_NAMES[currentMonth - 1]} ${selectedYear}`
                  : `Sebaran kategori sepanjang ${selectedYear}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoleSubTab(role, 'tasks')}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Rincian &rarr;
            </button>
          </div>

          <div className="pt-4">
            <InteractiveDonutChart
              slices={categorySlices}
              centerTitle="Total Tugas"
              centerValue={scopedTasks.length}
              emptyLabel="Catat tugas harian untuk melihat grafik distribusi kategori"
            />
          </div>
        </section>
      </div>

      {/* =================================================================== */}
      {/* ROLE-SPECIFIC DEEP ANALYTICS                                        */}
      {/* =================================================================== */}
      {role === 'PERPUS' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* PERPUS Panel A: Grafik Data Buku & Pengadaan */}
          <section className="lg:col-span-7 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Statistik Data Buku Perpustakaan
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Distribusi kategori koleksi, kondisi fisik buku, dan pengadaan bulanan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleSubTab('PERPUS', 'buku')}
                className="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Kelola Buku &rarr;
              </button>
            </div>

            {libraryAnalytics.totalJudul === 0 ? (
              <div className="py-10 text-center">
                <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">Belum ada data buku terdaftar</p>
                <p className="text-xs text-slate-500 mt-1">
                  Tambahkan koleksi buku pada menu Inventaris Buku untuk melihat grafik kategori &amp; kondisi.
                </p>
                <button
                  type="button"
                  onClick={() => setRoleSubTab('PERPUS', 'buku')}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Input Koleksi Buku</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Kondisi Fisik Buku Bar */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800">Kondisi Fisik Eksemplar Buku</span>
                    <div className="flex flex-wrap items-center gap-3 tabular-nums text-[11px] font-semibold">
                      <span className="text-emerald-700">Baik: {libraryAnalytics.booksBaik}</span>
                      <span className="text-amber-700">Rusak Ringan: {libraryAnalytics.booksRingan}</span>
                      <span className="text-rose-700">Rusak Berat: {libraryAnalytics.booksBerat}</span>
                    </div>
                  </div>
                  <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden flex">
                    {libraryAnalytics.booksBaik > 0 && (
                      <div
                        className="bg-emerald-600 h-full transition-all"
                        style={{
                          width: `${(libraryAnalytics.booksBaik / Math.max(1, libraryAnalytics.totalEksemplar)) * 100}%`
                        }}
                      />
                    )}
                    {libraryAnalytics.booksRingan > 0 && (
                      <div
                        className="bg-amber-500 h-full transition-all"
                        style={{
                          width: `${(libraryAnalytics.booksRingan / Math.max(1, libraryAnalytics.totalEksemplar)) * 100}%`
                        }}
                      />
                    )}
                    {libraryAnalytics.booksBerat > 0 && (
                      <div
                        className="bg-rose-600 h-full transition-all"
                        style={{
                          width: `${(libraryAnalytics.booksBerat / Math.max(1, libraryAnalytics.totalEksemplar)) * 100}%`
                        }}
                      />
                    )}
                  </div>
                </div>

                {/* Kategori Buku Horizontal Bar Chart */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Koleksi per Kategori Buku</span>
                    <span>Judul / Eksemplar</span>
                  </div>
                  {libraryAnalytics.bookCategories.map((cat, idx) => {
                    const widthPct = Math.max(
                      6,
                      Math.round((cat.eksemplar / libraryAnalytics.maxBookCatEksemplar) * 100)
                    );
                    const barColor = PALETTE_COLORS[idx % PALETTE_COLORS.length];
                    return (
                      <div key={cat.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-semibold text-slate-800 truncate">{cat.name}</span>
                          <span className="text-slate-600 tabular-nums shrink-0">
                            <strong className="text-slate-900">{cat.judul}</strong> judul ·{' '}
                            <strong className="text-slate-900">{cat.eksemplar}</strong> eks
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Mini 12-Month Procurement Chart */}
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-slate-700">
                      Grafik Pengadaan Buku {selectedYear} (Eksemplar)
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      Bulan ini: <strong className="text-slate-900">{libraryAnalytics.procThisMonth.eksemplar}</strong> eks
                    </span>
                  </div>
                  <div className="grid grid-cols-12 gap-1.5 items-end h-16">
                    {libraryAnalytics.monthlyProc.map((pm, idx) => {
                      const hPct =
                        pm.eksemplar > 0
                          ? Math.max(14, Math.round((pm.eksemplar / libraryAnalytics.maxProcEksemplar) * 100))
                          : 8;
                      return (
                        <div
                          key={pm.label}
                          className="flex flex-col items-center justify-end h-full"
                          title={`${FULL_INDO_MONTH_NAMES[idx]}: ${pm.judul} judul (${pm.eksemplar} eksemplar)`}
                        >
                          <div
                            className={`w-full rounded-t-xs ${
                              pm.eksemplar > 0 ? 'bg-purple-600' : 'bg-slate-100'
                            }`}
                            style={{ height: `${hPct}%` }}
                          />
                          <span className="text-[9px] font-medium text-slate-400 mt-1">{pm.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* PERPUS Panel B: Grafik Data Anggota Perpustakaan */}
          <section className="lg:col-span-5 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Data Anggota Perpustakaan
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Komposisi pemustaka Siswa, Guru &amp; Staff menurut jenis kelamin
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleSubTab('PERPUS', 'anggota')}
                className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Kelola Anggota &rarr;
              </button>
            </div>

            <InteractiveDonutChart
              slices={libraryAnalytics.memberSlices}
              centerTitle="Total Anggota"
              centerValue={libraryAnalytics.memberRecap.grandTotal}
              emptyLabel="Belum ada anggota perpustakaan terdaftar"
            />

            {/* Gender Breakdown Bars */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              {[
                {
                  label: 'Siswa',
                  laki: libraryAnalytics.memberRecap.siswaLaki,
                  perempuan: libraryAnalytics.memberRecap.siswaPerempuan,
                  total: libraryAnalytics.memberRecap.totalSiswa
                },
                {
                  label: 'Guru / Pendidik',
                  laki: libraryAnalytics.memberRecap.guruLaki,
                  perempuan: libraryAnalytics.memberRecap.guruPerempuan,
                  total: libraryAnalytics.memberRecap.totalGuru
                },
                {
                  label: 'Staff / Tendik',
                  laki: libraryAnalytics.memberRecap.staffLaki,
                  perempuan: libraryAnalytics.memberRecap.staffPerempuan,
                  total: libraryAnalytics.memberRecap.totalStaff
                }
              ].map(row => {
                const lPct = row.total > 0 ? Math.round((row.laki / row.total) * 100) : 0;
                const pPct = row.total > 0 ? 100 - lPct : 0;
                return (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{row.label}</span>
                      <span className="text-slate-600 tabular-nums text-[11px]">
                        L: <strong className="text-sky-700">{row.laki}</strong> · P:{' '}
                        <strong className="text-rose-700">{row.perempuan}</strong> · Total:{' '}
                        <strong className="text-slate-900">{row.total}</strong>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                      {row.total > 0 && (
                        <>
                          <div className="bg-sky-600 h-full" style={{ width: `${lPct}%` }} />
                          <div className="bg-rose-500 h-full" style={{ width: `${pPct}%` }} />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 tabular-nums">
                <span>
                  Laki-laki: <strong className="text-slate-800">{libraryAnalytics.memberRecap.totalLaki}</strong> · Perempuan:{' '}
                  <strong className="text-slate-800">{libraryAnalytics.memberRecap.totalPerempuan}</strong>
                </span>
                <span>
                  {libraryAnalytics.memberRecap.tamatCount > 0 || libraryAnalytics.memberRecap.nonaktifCount > 0
                    ? `Alumni/Nonaktif: ${libraryAnalytics.memberRecap.tamatCount + libraryAnalytics.memberRecap.nonaktifCount}`
                    : 'Status aktif terdata'}
                </span>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Role-Specific Pillar Chart (TU / PENJAGA / SERVICE / LAB_IPA) */}
          <section className="lg:col-span-7 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Grafik Kinerja Pilar {theme.label}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Realisasi pekerjaan per bidang tugas operasional ({periodScope === 'month' ? FULL_INDO_MONTH_NAMES[currentMonth - 1] : `Tahun ${selectedYear}`})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleSubTab(role, role === 'TU' ? 'berita_acara' : 'tupoksi')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {role === 'TU' ? 'Berita Acara & Surat →' : 'Kelola Tupoksi →'}
              </button>
            </div>

            <div className="space-y-3">
              {domainPillars.map(pillar => {
                const pct = scopedTasks.length > 0 ? Math.round((pillar.count / scopedTasks.length) * 100) : 0;
                const barWidth = pillar.count > 0 ? Math.max(8, Math.round((pillar.count / maxPillarCount) * 100)) : 0;
                return (
                  <div key={pillar.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-slate-800 truncate">{pillar.label}</span>
                      <span className="tabular-nums text-slate-600 shrink-0">
                        <strong className="text-slate-900">{pillar.count}</strong> giat{' '}
                        <span className="text-slate-400">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      {pillar.count > 0 && (
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${barWidth}%`, backgroundColor: pillar.color }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Inventory Readiness Donut */}
          <section className="lg:col-span-5 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Kondisi Inventaris Sarpras
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kelayakan peralatan &amp; perlengkapan {theme.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleSubTab(role, 'inventory')}
                className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Kelola Sarpras &rarr;
              </button>
            </div>

            <InteractiveDonutChart
              slices={inventoryStats.slices}
              centerTitle="Item Sarpras"
              centerValue={inventoryStats.totalItems}
              emptyLabel="Belum ada item inventaris sarpras tercatat"
            />
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* BOTTOM SECTION: RECENT ACTIVITY & QUICK DOCUMENT ACCESS             */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Daily Tasks */}
        <section className="lg:col-span-7 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Aktivitas Jurnal Terbaru
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                5 catatan tugas operasional paling mutakhir pada layanan {theme.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoleSubTab(role, 'tasks')}
              className="text-xs font-bold text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Semua Jurnal &rarr;
            </button>
          </div>

          {recentTasks.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Belum ada aktivitas jurnal yang dicatat pada layanan ini.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentTasks.map(task => (
                <div key={task.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-bold text-slate-900 truncate">{task.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {formatIndonesianDate(task.date)} · {task.location || '-'}
                      {task.petugas ? ` · ${task.petugas}` : ''}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                      task.status === 'selesai'
                        ? 'text-emerald-700'
                        : task.status === 'dalam_proses'
                        ? 'text-amber-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {task.status === 'selesai'
                      ? 'Selesai'
                      : task.status === 'dalam_proses'
                      ? 'Proses'
                      : 'Tindak Lanjut'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Reporting & Inventory Summary Shortcuts */}
        <section className="lg:col-span-5 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="pb-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Status Laporan &amp; Arsip
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Akses cepat penyusunan dan pencetakan dokumen resmi
              </p>
            </div>
            <RoleIcon className={`w-4 h-4 shrink-0 ${theme.textAccent}`} />
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                {roleMonthlyReports.length}
              </p>
              <p className="text-[11px] font-medium text-slate-500">Lap. Bulanan</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                {roleAnnualReports.length}
              </p>
              <p className="text-[11px] font-medium text-slate-500">Lap. Tahunan</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                {roleArchives.length}
              </p>
              <p className="text-[11px] font-medium text-slate-500">Arsip Resmi</p>
            </div>
          </div>

          {role === 'PERPUS' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700">
                Sarpras Perpustakaan: <strong className="text-slate-900 tabular-nums">{inventoryStats.baik}/{inventoryStats.totalItems}</strong> baik
              </span>
              <button
                type="button"
                onClick={() => setRoleSubTab('PERPUS', 'inventory')}
                className="font-bold text-purple-700 hover:underline cursor-pointer shrink-0"
              >
                Lihat &rarr;
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRoleSubTab(role, 'monthly')}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <FileText className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span className="truncate">Lap. Bulanan</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => setRoleSubTab(role, 'annual')}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <Award className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span className="truncate">Lap. Tahunan</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
