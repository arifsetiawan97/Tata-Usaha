import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { storageService } from '../../services/storageService';
import {
  deleteSupabaseFiles,
  triggerAttachmentDownload,
  uploadFileToSupabase
} from '../../services/supabaseStorageService';
import { RoleType, MonthlyReport, OperationalKPI, TuAdminModuleType } from '../../types';
import { InventoryTable } from '../common/InventoryTable';
import { FullScreenFormModal } from '../common/FullScreenFormModal';
import { 
  getTaskClassification, 
  getClassificationInfo, 
  isTaskInMonth, 
  isExternalOrOtherTask,
  formatIndonesianDate,
  sortTasksByDateAsc,
  OFFICIAL_TUPOKSI_DEFINITIONS 
} from '../../utils/taskClassification';
import { ROLE_OPERATIONAL_SPECS } from '../../data/roleOperationalSpecs';
import {
  computeLibraryMemberRecap,
  computeMonthlyBookAdditions,
  computeMonthlyMemberAdditions
} from '../../utils/libraryStatsHelper';
import { computeMonthlyTuAdminRecap } from '../../utils/tuStatsHelper';
import { computeMonthlyInventoryAdditions, formatInventoryDateDisplay } from '../../utils/inventoryStatsHelper';
import { TuAdminReportSection } from './TuAdminReportSection';
import { 
  FileText, 
  Printer, 
  RefreshCw, 
  Calendar, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  Plus, 
  Trash2, 
  Save, 
  Download,
  Share2,
  Sparkles,
  FileCheck2,
  Upload,
  Layers,
  Archive,
  Loader2,
  Brain,
  Wand2,
  Target,
  BookmarkCheck,
  CheckSquare,
  ShieldCheck,
  Shield,
  Sliders,
  Eye,
  BookOpen,
  Users,
  GraduationCap,
  Briefcase,
  Edit3,
  Check,
  X,
  RotateCcw,
  Paperclip
} from 'lucide-react';
import { SecretAiGeneratorModal } from '../common/SecretAiGeneratorModal';
import { generateOfficialDocumentWord, downloadWordBlob } from '../../utils/wordExport';
import { generateOfficialDocumentHtml } from '../../utils/htmlExport';

interface MonthlyReportViewProps {
  onOpenPrint: (reportType: 'monthly' | 'annual', data: any, options?: { autoPrint?: boolean }) => void;
  initialRole?: RoleType;
  lockRole?: boolean;
}

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const OFFICIAL_MONTHLY_TEMPLATES: Record<RoleType, {
  summary: string;
  achievements: string[];
  obstacles: string[];
  solutions: string[];
}> = {
  TU: {
    summary: ROLE_OPERATIONAL_SPECS.TU.getExecutiveSummaryMonthly('September', 2026, { total: 28, completed: 28, rate: 100 }),
    achievements: ROLE_OPERATIONAL_SPECS.TU.monthlyAchievements,
    obstacles: ROLE_OPERATIONAL_SPECS.TU.fieldObstacles.map(o => o.obstacle),
    solutions: ROLE_OPERATIONAL_SPECS.TU.fieldObstacles.map(o => o.solution)
  },
  PENJAGA: {
    summary: ROLE_OPERATIONAL_SPECS.PENJAGA.getExecutiveSummaryMonthly('September', 2026, { total: 26, completed: 26, rate: 100 }),
    achievements: ROLE_OPERATIONAL_SPECS.PENJAGA.monthlyAchievements,
    obstacles: ROLE_OPERATIONAL_SPECS.PENJAGA.fieldObstacles.map(o => o.obstacle),
    solutions: ROLE_OPERATIONAL_SPECS.PENJAGA.fieldObstacles.map(o => o.solution)
  },
  SERVICE: {
    summary: ROLE_OPERATIONAL_SPECS.SERVICE.getExecutiveSummaryMonthly('September', 2026, { total: 25, completed: 25, rate: 100 }),
    achievements: ROLE_OPERATIONAL_SPECS.SERVICE.monthlyAchievements,
    obstacles: ROLE_OPERATIONAL_SPECS.SERVICE.fieldObstacles.map(o => o.obstacle),
    solutions: ROLE_OPERATIONAL_SPECS.SERVICE.fieldObstacles.map(o => o.solution)
  },
  PERPUS: {
    summary: ROLE_OPERATIONAL_SPECS.PERPUS.getExecutiveSummaryMonthly('September', 2026, { total: 24, completed: 24, rate: 100 }),
    achievements: ROLE_OPERATIONAL_SPECS.PERPUS.monthlyAchievements,
    obstacles: ROLE_OPERATIONAL_SPECS.PERPUS.fieldObstacles.map(o => o.obstacle),
    solutions: ROLE_OPERATIONAL_SPECS.PERPUS.fieldObstacles.map(o => o.solution)
  },
  LAB_IPA: {
    summary: ROLE_OPERATIONAL_SPECS.LAB_IPA.getExecutiveSummaryMonthly('September', 2026, { total: 22, completed: 22, rate: 100 }),
    achievements: ROLE_OPERATIONAL_SPECS.LAB_IPA.monthlyAchievements,
    obstacles: ROLE_OPERATIONAL_SPECS.LAB_IPA.fieldObstacles.map(o => o.obstacle),
    solutions: ROLE_OPERATIONAL_SPECS.LAB_IPA.fieldObstacles.map(o => o.solution)
  }
};

export const PERPUS_KPI_PRESETS: { id: string; label: string; desc: string; kpis: OperationalKPI[] }[] = [
  {
    id: 'standar_snp',
    label: 'Standar Nasional (SNP / Permendikbud)',
    desc: 'Standar reguler sirkulasi, pengolahan DDC, GLS, preservasi buku, & stock opname',
    kpis: [
      {
        code: 'KPI-PUS-01',
        name: 'Sirkulasi Peminjaman & Pengembalian Bahan Pustaka',
        target: '100% Layanan Tuntas Tepat Waktu',
        realization: '100% Tercapai (Layanan Tertib & Bebas Komplain)',
        unit: 'Transaksi Peminjaman',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-02',
        name: 'Katalogisasi DDC & Pelabelan Barcode Koleksi Baru',
        target: '100% Bahan Pustaka Masuk Terregistrasi',
        realization: '100% Terinput ke Buku Induk & Barcode Aktif',
        unit: 'Eksemplar Buku',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-03',
        name: 'Pendampingan Gerakan Literasi Sekolah (GLS 15 Menit)',
        target: 'Minimal 20 Sesi / Bulan di Rombel Kelas',
        realization: 'Terlaksana 20+ Sesi Aktif Bersama Wali Kelas',
        unit: 'Sesi Pendampingan',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-04',
        name: 'Restorasi, Penjilidan & Preservasi Koleksi Rusak',
        target: '100% Buku Rusak Ringan Tertangani',
        realization: '100% Diperbaiki dengan Lem Jilid & Sampul Mika',
        unit: 'Buku Direstorasi',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-05',
        name: 'Stock Opname Fisik & Layanan Bebas Pustaka',
        target: 'Verifikasi Berkala & Tertib Administrasi',
        realization: 'Terselenggara Sesuai Standar Akreditasi Perpus',
        unit: 'Laporan Opname',
        status: 'tercapai'
      }
    ]
  },
  {
    id: 'fokus_pengadaan_restorasi',
    label: 'Fokus Pengadaan, Registrasi & Restorasi',
    desc: 'Penyesuaian prioritas penambahan buku baru, sinkronisasi tanggal/tahun beli & preservasi koleksi',
    kpis: [
      {
        code: 'KPI-PUS-01',
        name: 'Registrasi Buku Masuk & Validasi Tanggal Beli',
        target: '100% Buku Masuk Tercatat Tanggal & Tahun Beli',
        realization: '100% Sinkron Tercatat di Buku Induk & Sistem',
        unit: 'Eksemplar',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-02',
        name: 'Klasifikasi DDC, Nomor Panggil & Barcode Koleksi Baru',
        target: '100% Koleksi Siap Pajang Sesuai DDC & Berlabel',
        realization: '100% Terlabel Rapi & Barcode Terverifikasi',
        unit: 'Eksemplar',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-03',
        name: 'Restorasi Fisik, Pengeleman Jilid & Sampul Mika Plastik',
        target: 'Minimal 25 Eksemplar Buku Direparasi Per Bulan',
        realization: '32 Eksemplar Buku Tuntas Direparasi Prima',
        unit: 'Buku Direparasi',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-04',
        name: 'Penyiangan (Weeding) Bahan Pustaka Rusak Berat / Usang',
        target: 'Evaluasi & Berita Acara Penyiangan Periodik',
        realization: 'Tersusun Berita Acara Penyiangan Koleksi Usang',
        unit: 'Berita Acara',
        status: 'tercapai'
      }
    ]
  },
  {
    id: 'fokus_gls_pemustaka',
    label: 'Fokus Layanan Pemustaka & Gerakan Literasi (GLS)',
    desc: 'Penyesuaian prioritas sirkulasi cepat, kunjungan pemustaka, pojok baca & duta baca',
    kpis: [
      {
        code: 'KPI-PUS-01',
        name: 'Sirkulasi Cepat & Layanan Peminjaman Kilat',
        target: '< 2 Menit Per Transaksi Bebas Antrean Loket',
        realization: 'Rata-rata 1.1 Menit Per Pemustaka Terlayani',
        unit: 'Menit/Transaksi',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-02',
        name: 'Tingkat Kunjungan Pemustaka (Guru, Tendik, Siswa)',
        target: 'Rata-rata > 65 Pemustaka Hadir Membaca Per Hari',
        realization: 'Tercapai Rata-rata 74 Pemustaka Per Hari',
        unit: 'Pemustaka/Hari',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-03',
        name: 'Gerakan Literasi Sekolah (GLS 15 Menit) & Mading Perpus',
        target: '100% Rombel Kelas Aktif Membaca & Mading Terbit',
        realization: '100% Rombel Terfasilitasi & Mading Edisi Baru',
        unit: 'Sesi / Edisi',
        status: 'tercapai'
      },
      {
        code: 'KPI-PUS-04',
        name: 'Penyediaan Koleksi Pojok Baca Kelas & Duta Literasi',
        target: 'Rotasi 50 Buku Pengayaan ke Seluruh Rombel Kelas',
        realization: '100% Buku Pojok Baca Terdistribusi Rapi',
        unit: 'Buku / Kelas',
        status: 'tercapai'
      }
    ]
  }
];

export const MonthlyReportView: React.FC<MonthlyReportViewProps> = ({ 
  onOpenPrint,
  initialRole,
  lockRole = false 
}) => {
  const { 
    currentRole, 
    tasks, 
    monthlyReports, 
    saveMonthlyReport, 
    generateMonthlyReportFromTasks,
    schoolConfig,
    archiveReport,
    inventories,
    tupoksiDefinitions,
    setRoleSubTab,
    lastAddedTaskMonthYear,
    setIsPrintSettingsOpen,
    setActiveNavTab,
    libraryBooks,
    libraryMembers,
    libraryMemberStats,
    tuAdminRecords,
    effectiveSchoolConfig
  } = useApp();
  const activeSchoolConfig = effectiveSchoolConfig || schoolConfig;

  const [selectedRole, setSelectedRole] = useState<RoleType>(initialRole || currentRole || 'TU');

  useEffect(() => {
    if (currentRole) {
      setSelectedRole(currentRole);
    } else if (initialRole) {
      setSelectedRole(initialRole);
    }
  }, [initialRole, currentRole]);

  const effectiveRole = currentRole || selectedRole;
  const isLocked = lockRole || !!currentRole;
  const roleTitle = 
    effectiveRole === 'TU' ? 'Tata Usaha' : 
    effectiveRole === 'PENJAGA' ? 'Penjaga Sekolah' : 
    effectiveRole === 'SERVICE' ? 'Layanan Kebersihan (Service)' :
    effectiveRole === 'PERPUS' ? 'Layanan Perpustakaan' : 'Laboratorium IPA';

  const allRoleTasks = tasks.filter(t => t.role.toUpperCase() === effectiveRole.toUpperCase());

  // Auto-detect initial month based on:
  // 1. lastAddedTaskMonthYear
  // 2. Or the latest month with tasks for this role
  // 3. Or current month (e.g. 10 for October)
  const [selectedMonth, setSelectedMonth] = useState<number>(() => {
    if (lastAddedTaskMonthYear) return lastAddedTaskMonthYear.month;
    for (let m = 12; m >= 1; m--) {
      if (allRoleTasks.some(t => isTaskInMonth(t.date, m, 2026))) {
        return m;
      }
    }
    return new Date().getMonth() + 1;
  });

  const [selectedYear, setSelectedYear] = useState<number>(() => {
    if (lastAddedTaskMonthYear) return lastAddedTaskMonthYear.year;
    return 2026;
  });

  const [isAllMonthsView, setIsAllMonthsView] = useState<boolean>(false);

  // Listen for lastAddedTaskMonthYear changes to auto-focus the new task's month
  useEffect(() => {
    if (lastAddedTaskMonthYear) {
      setSelectedMonth(lastAddedTaskMonthYear.month);
      setSelectedYear(lastAddedTaskMonthYear.year);
      setIsAllMonthsView(false);
    }
  }, [lastAddedTaskMonthYear]);

  // Task counts for all 12 months for this role
  const monthTaskCounts: Record<number, number> = {};
  for (let m = 1; m <= 12; m++) {
    monthTaskCounts[m] = allRoleTasks.filter(t => isTaskInMonth(t.date, m, selectedYear)).length;
  }

  // Other months with tasks if current month is empty
  const otherMonthsWithTasks = Object.entries(monthTaskCounts)
    .map(([mStr, count]) => ({ month: parseInt(mStr, 10), count }))
    .filter(item => item.count > 0 && item.month !== selectedMonth);

  // Task counts for all 3 roles in this month (for quick-switching badges)
  const penjagaMonthTasksCount = tasks.filter(t => t.role.toUpperCase() === 'PENJAGA' && isTaskInMonth(t.date, selectedMonth, selectedYear)).length;
  const tuMonthTasksCount = tasks.filter(t => t.role.toUpperCase() === 'TU' && isTaskInMonth(t.date, selectedMonth, selectedYear)).length;
  const serviceMonthTasksCount = tasks.filter(t => t.role.toUpperCase() === 'SERVICE' && isTaskInMonth(t.date, selectedMonth, selectedYear)).length;

  // Fetch or dynamically generate monthly report
  const activeReport = monthlyReports.find(
    r => r.role === effectiveRole && r.month === selectedMonth && r.year === selectedYear
  ) || generateMonthlyReportFromTasks(effectiveRole, selectedMonth, selectedYear);

  const [reportState, setReportState] = useState<MonthlyReport>(activeReport);
  const [newAchievement, setNewAchievement] = useState('');
  const [newObstacle, setNewObstacle] = useState('');
  const [newSolution, setNewSolution] = useState('');
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSecretAiOpen, setIsSecretAiOpen] = useState(false);
  const hasUnsavedChangesRef = useRef(false);
  const lastReportContextKeyRef = useRef(`${effectiveRole}:${selectedYear}:${selectedMonth}`);

  const markDirty = () => {
    hasUnsavedChangesRef.current = true;
  };
  const clearDirty = () => {
    hasUnsavedChangesRef.current = false;
  };

  // Synchronize report state on role/month/year change or server update when not actively editing
  useEffect(() => {
    const contextKey = `${effectiveRole}:${selectedYear}:${selectedMonth}`;
    const isContextSwitch = lastReportContextKeyRef.current !== contextKey;
    if (isContextSwitch) {
      lastReportContextKeyRef.current = contextKey;
      hasUnsavedChangesRef.current = false;
    } else if (hasUnsavedChangesRef.current) {
      return;
    }
    const rep = monthlyReports.find(
      r => r.role === effectiveRole && r.month === selectedMonth && r.year === selectedYear
    ) || generateMonthlyReportFromTasks(effectiveRole, selectedMonth, selectedYear);
    setReportState(rep);
  }, [effectiveRole, selectedMonth, selectedYear, monthlyReports]);

  const [taskFilterTab, setTaskFilterTab] = useState<'all' | 'pokok' | 'tambahan'>('all');

  // Tasks in this month for this role sorted chronologically from day 1 to last day of month
  const monthTasks = sortTasksByDateAsc(
    isAllMonthsView
      ? allRoleTasks
      : allRoleTasks.filter(t => isTaskInMonth(t.date, selectedMonth, selectedYear))
  );

  // Segregate Tasks into Tugas Pokok (Tupoksi) vs Tugas Tambahan (honoring t.taskType)
  const tupoksiTasks = monthTasks.filter(t => getTaskClassification(effectiveRole, t.category, t.taskType) === 'pokok');
  const tambahanTasks = monthTasks.filter(t => getTaskClassification(effectiveRole, t.category, t.taskType) === 'tambahan');

  const completedCount = monthTasks.filter(t => t.status === 'selesai').length;
  const tupoksiCompleted = tupoksiTasks.filter(t => t.status === 'selesai').length;
  const tambahanCompleted = tambahanTasks.filter(t => t.status === 'selesai').length;

  const tupoksiRate = tupoksiTasks.length > 0 ? Math.round((tupoksiCompleted / tupoksiTasks.length) * 100) : 100;
  const tambahanRate = tambahanTasks.length > 0 ? Math.round((tambahanCompleted / tambahanTasks.length) * 100) : 100;
  const totalRate = monthTasks.length > 0 ? Math.round((completedCount / monthTasks.length) * 100) : 100;

  // Khusus Perpustakaan: Rekapitulasi Pemustaka (L/P Akurat), Penambahan Anggota & Buku Masuk Bulan Berjalan
  const isPerpus = effectiveRole === 'PERPUS';
  const isTuRole = effectiveRole === 'TU';

  const tuMonthlyRecap = useMemo(() => {
    if (!isTuRole) return null;
    return computeMonthlyTuAdminRecap(
      tuAdminRecords,
      selectedYear,
      isAllMonthsView ? undefined : selectedMonth
    );
  }, [isTuRole, tuAdminRecords, selectedYear, isAllMonthsView, selectedMonth]);

  const monthlyBookStats = useMemo(() => {
    if (!isPerpus) {
      return { books: [], judulCount: 0, eksemplarCount: 0, totalNilai: 0 };
    }
    return computeMonthlyBookAdditions(libraryBooks, selectedYear, selectedMonth);
  }, [libraryBooks, isPerpus, selectedYear, selectedMonth]);

  const monthlyNewBooks = monthlyBookStats.books;
  const totalNewCopies = monthlyBookStats.eksemplarCount;

  const monthlyInventoryAdditions = useMemo(() => {
    if (isAllMonthsView) {
      return { year: selectedYear, month: selectedMonth, items: [], itemCount: 0, totalUnits: 0 };
    }
    return computeMonthlyInventoryAdditions(inventories, effectiveRole, selectedYear, selectedMonth);
  }, [inventories, effectiveRole, selectedYear, selectedMonth, isAllMonthsView]);

  const monthlyMemberAdditions = useMemo(() => {
    if (!isPerpus) {
      return {
        members: [],
        total: 0,
        guruLaki: 0,
        guruPerempuan: 0,
        guruTotal: 0,
        staffLaki: 0,
        staffPerempuan: 0,
        staffTotal: 0,
        siswaLaki: 0,
        siswaPerempuan: 0,
        siswaTotal: 0
      };
    }
    return computeMonthlyMemberAdditions(libraryMembers, selectedYear, selectedMonth);
  }, [libraryMembers, isPerpus, selectedYear, selectedMonth]);

  // SINKRONISASI AKURAT JUMLAH LAKI-LAKI & PEREMPUAN PENDIDIK, TENDIK, & SISWA DENGAN REKAP ANGGOTA
  const memberRecap = useMemo(
    () => computeLibraryMemberRecap(libraryMembers, libraryMemberStats),
    [libraryMembers, libraryMemberStats]
  );

  const guruLaki = memberRecap.guruLaki;
  const guruPerempuan = memberRecap.guruPerempuan;
  const totalGuru = memberRecap.totalGuru;

  const staffLaki = memberRecap.staffLaki;
  const staffPerempuan = memberRecap.staffPerempuan;
  const totalStaff = memberRecap.totalStaff;

  const siswaLaki = memberRecap.siswaLaki;
  const siswaPerempuan = memberRecap.siswaPerempuan;
  const totalSiswa = memberRecap.totalSiswa;
  const totalAnggotaPerpus = memberRecap.grandTotal;

  // KPI Management States
  const [isEditKpiModalOpen, setIsEditKpiModalOpen] = useState(false);
  const [editingKpis, setEditingKpis] = useState<OperationalKPI[]>([]);
  const [activeKpiPresetId, setActiveKpiPresetId] = useState<string>('standar_snp');

  // Effective KPIs for display
  const effectiveKpis: OperationalKPI[] = useMemo(() => {
    if (reportState.customKPIs && reportState.customKPIs.length > 0) {
      return reportState.customKPIs;
    }
    return ROLE_OPERATIONAL_SPECS[effectiveRole]?.operationalKPIs || [];
  }, [reportState.customKPIs, effectiveRole]);

  const handleOpenEditKpi = () => {
    setEditingKpis(JSON.parse(JSON.stringify(effectiveKpis)));
    setIsEditKpiModalOpen(true);
  };

  const handleApplyPreset = (presetId: string) => {
    const found = PERPUS_KPI_PRESETS.find(p => p.id === presetId);
    if (found) {
      setActiveKpiPresetId(presetId);
      setEditingKpis(JSON.parse(JSON.stringify(found.kpis)));
    }
  };

  const handleSaveKpiChanges = () => {
    const updated: MonthlyReport = {
      ...reportState,
      customKPIs: editingKpis
    };
    clearDirty();
    setReportState(updated);
    saveMonthlyReport(updated);
    setIsEditKpiModalOpen(false);
    showNotification('✅ Matriks Indikator Kinerja Kunci (KPI) tersimpan permanen!');
  };

  const handleResetKpisToDefault = () => {
    const defaultKpis = ROLE_OPERATIONAL_SPECS[effectiveRole]?.operationalKPIs || [];
    setEditingKpis(JSON.parse(JSON.stringify(defaultKpis)));
  };

  const handleAddKpiRow = () => {
    const nextIdx = editingKpis.length + 1;
    const prefix = effectiveRole === 'PERPUS' ? 'KPI-PUS' : effectiveRole === 'TU' ? 'KPI-TU' : 'KPI-OP';
    setEditingKpis(prev => [
      ...prev,
      {
        code: `${prefix}-${String(nextIdx).padStart(2, '0')}`,
        name: 'Indikator Baru Layanan',
        target: '100% Tercapai Sesuai Standar',
        realization: '100% Terlaksana Prima',
        unit: 'Kegiatan',
        status: 'tercapai'
      }
    ]);
  };

  const handleRemoveKpiRow = (idx: number) => {
    setEditingKpis(prev => prev.filter((_, i) => i !== idx));
  };

  // GENERATOR RINGKASAN EKSEKUTIF BERDASARKAN KEGIATAN BULAN INI (TUGAS POKOK & TAMBAHAN)
  const handleGenerateFromMonthActivities = () => {
    const completedTupoksi = tupoksiTasks.filter(t => t.status === 'selesai');
    const completedTambahan = tambahanTasks.filter(t => t.status === 'selesai');
    const monthName = MONTH_NAMES[selectedMonth - 1];

    let summaryText = '';
    if (effectiveRole === 'PERPUS') {
      if (monthTasks.length === 0) {
        summaryText = `Sepanjang bulan ${monthName} ${selectedYear}, unit Layanan Perpustakaan Sekolah siap melaksanakan agenda operasional, pemeliharaan koleksi, dan pembinaan literasi pemustaka sesuai kalender pendidikan.`;
      } else {
        const pokokStr = completedTupoksi.length > 0 
          ? completedTupoksi.slice(0, 3).map(t => t.title).join(', ') 
          : 'pelayanan sirkulasi peminjaman buku dan katalogisasi bahan pustaka';
        const tambahanStr = completedTambahan.length > 0
          ? ` Disamping tugas pokok, unit perpustakaan juga berhasil menuntaskan tugas tambahan di lapangan berupa ${completedTambahan.slice(0, 2).map(t => t.title).join(', ')}.`
          : '';
        const bukuStr = monthlyNewBooks.length > 0
          ? ` Pada bulan ini juga tercatat penambahan koleksi buku baru sebanyak ${monthlyNewBooks.length} judul (${totalNewCopies} eksemplar) yang telah selesai diregistrasi ke buku induk.`
          : '';
        const memberAddStr = monthlyMemberAdditions.total > 0
          ? ` Penambahan pemustaka baru bulan ini tercatat ${monthlyMemberAdditions.total} orang (Pendidik L:${monthlyMemberAdditions.guruLaki}/P:${monthlyMemberAdditions.guruPerempuan}, Tendik L:${monthlyMemberAdditions.staffLaki}/P:${monthlyMemberAdditions.staffPerempuan}, Siswa L:${monthlyMemberAdditions.siswaLaki}/P:${monthlyMemberAdditions.siswaPerempuan}).`
          : '';

        summaryText = `Sepanjang bulan ${monthName} ${selectedYear}, Layanan Operasional Perpustakaan Sekolah telah menyelesaikan ${completedCount} dari ${monthTasks.length} agenda kegiatan (${totalRate}% capaian target kinerja). Pelaksanaan tugas pokok (tupoksi) yang telah dituntaskan mencakup ${pokokStr}.${tambahanStr}${bukuStr}${memberAddStr} Seluruh pelayanan pemustaka bagi ${totalAnggotaPerpus} anggota (Pendidik ${totalGuru} [L:${guruLaki}/P:${guruPerempuan}], Tendik ${totalStaff} [L:${staffLaki}/P:${staffPerempuan}], dan Siswa ${totalSiswa} [L:${siswaLaki}/P:${siswaPerempuan}]) berlangsung tertib, aman, dan akuntabel sesuai standar perpustakaan sekolah.`;
      }
    } else {
      const pokokStr = completedTupoksi.length > 0 ? completedTupoksi.slice(0, 3).map(t => t.title).join(', ') : 'tugas pokok operasional rutin';
      const tambahanStr = completedTambahan.length > 0 ? ` serta tugas tambahan berupa ${completedTambahan.slice(0, 2).map(t => t.title).join(', ')}` : '';
      const tuExtraStr = isTuRole && tuMonthlyRecap && tuMonthlyRecap.totalAllRecords > 0
        ? ` Selain itu, telah dibukukan administrasi Tata Usaha sebanyak ${tuMonthlyRecap.suratList.length} surat (Masuk: ${tuMonthlyRecap.suratMasukCount}, Keluar: ${tuMonthlyRecap.suratKeluarCount}), ${tuMonthlyRecap.guruList.length} berkas administrasi guru, ${tuMonthlyRecap.mutasiList.length} mutasi siswa (Masuk: ${tuMonthlyRecap.mutasiMasukCount}, Keluar: ${tuMonthlyRecap.mutasiKeluarCount}), dan ${tuMonthlyRecap.ppdbTotalCount} pencatatan PPDB.`
        : '';
      summaryText = `Kinerja Layanan Operasional ${roleTitle} pada bulan ${monthName} ${selectedYear} telah menuntaskan ${completedCount} dari ${monthTasks.length} kegiatan (${totalRate}% capaian SPM). Fokus pelaksanaan mencakup ${pokokStr}${tambahanStr} dengan hasil memuaskan dan memenuhi standar operasional sekolah.${tuExtraStr}`;
    }

    // Dynamic Achievements
    const dynamicAchievements: string[] = [];
    if (completedTupoksi.length > 0) {
      dynamicAchievements.push(`Realisasi ${completedTupoksi.length} Tugas Pokok (Tupoksi): ${completedTupoksi.slice(0, 4).map(t => t.title).join('; ')}`);
    }
    if (completedTambahan.length > 0) {
      dynamicAchievements.push(`Penyelesaian ${completedTambahan.length} Tugas Tambahan: ${completedTambahan.slice(0, 3).map(t => t.title).join('; ')}`);
    }
    if (isTuRole && tuMonthlyRecap && tuMonthlyRecap.totalAllRecords > 0) {
      if (tuMonthlyRecap.suratList.length > 0) {
        dynamicAchievements.push(`Pembukuan ${tuMonthlyRecap.suratList.length} agenda surat (Surat Masuk: ${tuMonthlyRecap.suratMasukCount}, Surat Keluar: ${tuMonthlyRecap.suratKeluarCount})`);
      }
      if (tuMonthlyRecap.guruList.length > 0) {
        dynamicAchievements.push(`Pencatatan ${tuMonthlyRecap.guruList.length} berkas administrasi guru & sertifikasi (${tuMonthlyRecap.guruLengkapCount} berkas lengkap)`);
      }
      if (tuMonthlyRecap.mutasiList.length > 0) {
        dynamicAchievements.push(`Pencatatan ${tuMonthlyRecap.mutasiList.length} mutasi siswa (Masuk: ${tuMonthlyRecap.mutasiMasukCount}, Keluar: ${tuMonthlyRecap.mutasiKeluarCount})`);
      }
      if (tuMonthlyRecap.ppdbTotalCount > 0) {
        dynamicAchievements.push(`Pencatatan PPDB sebanyak ${tuMonthlyRecap.ppdbTotalCount} calon siswa (Diterima/Terverifikasi: ${tuMonthlyRecap.ppdbDiterimaCount})`);
      }
    }
    if (isPerpus && monthlyNewBooks.length > 0) {
      dynamicAchievements.push(`Inventarisasi & registrasi penambahan ${monthlyNewBooks.length} judul (${totalNewCopies} eksemplar) buku baru periode ${monthName} ${selectedYear}`);
    }
    if (isPerpus && monthlyMemberAdditions.total > 0) {
      dynamicAchievements.push(`Penambahan ${monthlyMemberAdditions.total} anggota perpustakaan baru bulan ${monthName} ${selectedYear} (Pendidik L:${monthlyMemberAdditions.guruLaki}/P:${monthlyMemberAdditions.guruPerempuan}, Tendik L:${monthlyMemberAdditions.staffLaki}/P:${monthlyMemberAdditions.staffPerempuan}, Siswa L:${monthlyMemberAdditions.siswaLaki}/P:${monthlyMemberAdditions.siswaPerempuan})`);
    }
    if (isPerpus) {
      dynamicAchievements.push(`Pelayanan pemustaka sekolah (${totalAnggotaPerpus} anggota terdaftar: Guru ${totalGuru} [L:${guruLaki}/P:${guruPerempuan}], Tendik ${totalStaff} [L:${staffLaki}/P:${staffPerempuan}], Siswa ${totalSiswa} [L:${siswaLaki}/P:${siswaPerempuan}])`);
    }

    const updated: MonthlyReport = {
      ...reportState,
      summary: summaryText,
      achievements: dynamicAchievements.length > 0 ? dynamicAchievements : reportState.achievements
    };
    clearDirty();
    setReportState(updated);
    saveMonthlyReport(updated);
    showNotification('✨ Ringkasan eksekutif & capaian disusun dari kegiatan bulan ini dan tersimpan permanen!');
  };

  const filteredDisplayTasks = monthTasks.filter(t => {
    if (taskFilterTab === 'all') return true;
    return getTaskClassification(effectiveRole, t.category, t.taskType) === taskFilterTab;
  });

  const showNotification = (msg: string) => {
    setNoticeMessage(msg);
    setTimeout(() => setNoticeMessage(null), 4000);
  };

  // ANALISIS CERDAS OTOMATIS (AI / DATA SYNTHESIS)
  const handleSmartAnalysis = async () => {
    setIsAnalyzing(true);
    try {
      const res = await storageService.callGemini('analyze-monthly', {
        role: effectiveRole,
        month: selectedMonth,
        year: selectedYear,
        tasks: monthTasks,
        schoolConfig: activeSchoolConfig,
        inventories: inventories.filter(i => i.role === effectiveRole)
      });

      if (res.ok && res.data) {
        const json = res.data;
        if (json.success && json.data) {
          const { summary, achievements, obstacles, solutions } = json.data;
          const currentRep = monthlyReports.find(
            r => r.role === effectiveRole && r.month === selectedMonth && r.year === selectedYear
          ) || reportState;

          const updated: MonthlyReport = {
            ...currentRep,
            summary: summary || currentRep.summary,
            achievements: Array.isArray(achievements) && achievements.length > 0 ? achievements : currentRep.achievements,
            obstacles: Array.isArray(obstacles) && obstacles.length > 0 ? obstacles : currentRep.obstacles,
            solutions: Array.isArray(solutions) && solutions.length > 0 ? solutions : currentRep.solutions
          };
          clearDirty();
          setReportState(updated);
          saveMonthlyReport(updated);
          showNotification(json.isAi 
            ? '✨ Analisis cerdas AI disintesis & tersimpan permanen ke laporan bulanan!' 
            : '✨ Analisis cerdas otomatis tersinkron & tersimpan permanen ke laporan bulanan!');
        }
      } else {
        showNotification(res.error || 'Gagal menghubungi layanan analisis cerdas.');
      }
    } catch (err) {
      console.error(err);
      showNotification('Terjadi kesalahan saat memproses analisis cerdas.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleMonthYearChange = (m: number, y: number) => {
    clearDirty();
    setSelectedMonth(m);
    setSelectedYear(y);
    const rep = monthlyReports.find(
      r => r.role === effectiveRole && r.month === m && r.year === y
    ) || generateMonthlyReportFromTasks(effectiveRole, m, y);
    setReportState(rep);
  };

  const handleSyncFromTasks = () => {
    clearDirty();
    const fresh = generateMonthlyReportFromTasks(effectiveRole, selectedMonth, selectedYear);
    setReportState(fresh);
    saveMonthlyReport(fresh);
    showNotification('Data disinkronkan kembali & tersimpan permanen dari catatan tugas harian!');
  };

  const handleLoadOfficialTemplate = () => {
    const tpl = OFFICIAL_MONTHLY_TEMPLATES[effectiveRole];
    if (tpl) {
      markDirty();
      setReportState(prev => ({
        ...prev,
        summary: tpl.summary,
        achievements: [...tpl.achievements],
        obstacles: [...tpl.obstacles],
        solutions: [...tpl.solutions]
      }));
      showNotification(`Template resmi standar ${roleTitle} berhasil diterapkan! Klik Simpan Laporan untuk menyimpan permanen.`);
    }
  };

  const handleSave = () => {
    clearDirty();
    saveMonthlyReport(reportState);
    showNotification('Laporan bulanan tersimpan permanen untuk akun Anda!');
  };

  const [isUploadingLampiran, setIsUploadingLampiran] = useState(false);
  const [lampiranUploadError, setLampiranUploadError] = useState<string | null>(null);

  const handleUploadMonthlyLampiran = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLampiranUploadError(null);
    setIsUploadingLampiran(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'pelaporan', {
        maxWidth: 1000,
        quality: 0.75
      });
      if (!uploaded.ok || !uploaded.url) {
        setLampiranUploadError(
          uploaded.error ||
            'Gagal mengunggah lampiran laporan bulanan ke Supabase Storage. Isi laporan Anda tetap aman dan tidak hilang.'
        );
        return;
      }
      const updated: MonthlyReport = {
        ...reportState,
        lampiranUrl: uploaded.url,
        lampiranName: file.name,
        lampiranMimeType: uploaded.mimeType || file.type || 'application/pdf'
      };
      clearDirty();
      setReportState(updated);
      saveMonthlyReport(updated);
      showNotification(`Lampiran "${file.name}" diunggah ke Supabase Storage (pelaporan/) & tersimpan!`);
    } catch (err: any) {
      setLampiranUploadError(
        err?.message ||
          'Gagal mengunggah lampiran laporan bulanan ke Supabase Storage. Isi laporan Anda tetap aman dan tidak hilang.'
      );
    } finally {
      setIsUploadingLampiran(false);
    }
  };

  const handleRemoveMonthlyLampiran = () => {
    setLampiranUploadError(null);
    const updated: MonthlyReport = {
      ...reportState,
      lampiranUrl: '',
      lampiranName: '',
      lampiranMimeType: ''
    };
    clearDirty();
    setReportState(updated);
    saveMonthlyReport(updated);
    showNotification('Lampiran dokumen laporan bulanan dilepas dan dibersihkan.');
  };

  const handleExportTemplateJson = () => {
    const blob = new Blob([JSON.stringify(reportState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Template_Laporan_Bulanan_${effectiveRole}_Bulan_${selectedMonth}_${selectedYear}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification('Template laporan berhasil diekspor!');
  };

  const handleImportTemplateJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string);
          markDirty();
          setReportState(prev => ({
            ...prev,
            summary: parsed.summary || prev.summary,
            achievements: Array.isArray(parsed.achievements) ? parsed.achievements : prev.achievements,
            obstacles: Array.isArray(parsed.obstacles) ? parsed.obstacles : prev.obstacles,
            solutions: Array.isArray(parsed.solutions) ? parsed.solutions : prev.solutions,
            manualDocDate: parsed.manualDocDate || prev.manualDocDate
          }));
          showNotification('Template laporan berhasil diimpor! Klik Simpan Laporan untuk menyimpan permanen.');
        } catch (err) {
          showNotification('Gagal membaca file JSON template!');
        }
      };
      reader.readAsText(file);
    }
  };

  const addAchievement = () => {
    if (!newAchievement.trim()) return;
    markDirty();
    setReportState(prev => ({ ...prev, achievements: [...prev.achievements, newAchievement.trim()] }));
    setNewAchievement('');
  };

  const removeAchievement = (index: number) => {
    markDirty();
    setReportState(prev => ({ ...prev, achievements: prev.achievements.filter((_, i) => i !== index) }));
  };

  const addObstacle = () => {
    if (!newObstacle.trim()) return;
    markDirty();
    setReportState(prev => ({ ...prev, obstacles: [...prev.obstacles, newObstacle.trim()] }));
    setNewObstacle('');
  };

  const removeObstacle = (index: number) => {
    markDirty();
    setReportState(prev => ({ ...prev, obstacles: prev.obstacles.filter((_, i) => i !== index) }));
  };

  const addSolution = () => {
    if (!newSolution.trim()) return;
    markDirty();
    setReportState(prev => ({ ...prev, solutions: [...prev.solutions, newSolution.trim()] }));
    setNewSolution('');
  };

  const removeSolution = (index: number) => {
    markDirty();
    setReportState(prev => ({ ...prev, solutions: prev.solutions.filter((_, i) => i !== index) }));
  };

  // Unduh dokumen Lapor Bulanan dalam format Microsoft Word (.doc)
  const handleDownloadWord = () => {
    try {
      const docHtml = generateOfficialDocumentWord({
        reportType: 'monthly',
        reportData: reportState,
        schoolConfig: activeSchoolConfig,
        tasks: tasks.filter(t => t.role && t.role.trim().toUpperCase() === effectiveRole.trim().toUpperCase()),
        inventories: inventories.filter(i => i.role && i.role.trim().toUpperCase() === effectiveRole.trim().toUpperCase()),
        tupoksiDefinitions,
        libraryBooks: effectiveRole === 'PERPUS' ? libraryBooks : [],
        libraryMembers: effectiveRole === 'PERPUS' ? libraryMembers : [],
        libraryMemberStats: effectiveRole === 'PERPUS' ? libraryMemberStats : undefined,
        tuAdminRecords: effectiveRole === 'TU' ? tuAdminRecords : []
      });
      const filename = `Laporan_Bulanan_${effectiveRole}_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.doc`;
      downloadWordBlob(docHtml, filename);
      showNotification('Dokumen Laporan Bulanan (.doc) resmi berhasil diunduh!');
    } catch (err) {
      console.error('Download Word error:', err);
    }
  };

  // Unduh dokumen Lapor Bulanan format asli Microsoft Word (.docx) berstandar resmi (Top 3cm, Left 4cm, Bottom 3cm, Right 3cm)
  const handleDownloadDocx = async () => {
    try {
      showNotification('Sedang menyusun dokumen asli Microsoft Word (.docx)...');
      const { createOfficialDocumentDocx, downloadDocxFile } = await import('../../utils/docxExport');
      const doc = await createOfficialDocumentDocx({
        reportType: 'monthly',
        reportData: reportState,
        schoolConfig: activeSchoolConfig,
        tasks: tasks.filter(t => t.role && t.role.trim().toUpperCase() === effectiveRole.trim().toUpperCase()),
        inventories: inventories.filter(i => i.role && i.role.trim().toUpperCase() === effectiveRole.trim().toUpperCase()),
        tupoksiDefinitions,
        libraryBooks: effectiveRole === 'PERPUS' ? libraryBooks : [],
        libraryMembers: effectiveRole === 'PERPUS' ? libraryMembers : [],
        libraryMemberStats: effectiveRole === 'PERPUS' ? libraryMemberStats : undefined,
        tuAdminRecords: effectiveRole === 'TU' ? tuAdminRecords : []
      });
      const filename = `Laporan_Bulanan_${effectiveRole}_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.docx`;
      await downloadDocxFile(doc, filename);
      showNotification('Dokumen asli Microsoft Word (.docx) berstandar dinas berhasil diunduh!');
    } catch (err) {
      console.error('Download DOCX error:', err);
      showNotification('Gagal mengunduh dokumen .docx');
    }
  };

  // Unduh dokumen Lapor Bulanan format HTML mandiri
  const handleDownloadHtml = () => {
    try {
      const fullHtml = generateOfficialDocumentHtml({
        reportType: 'monthly',
        reportData: reportState,
        schoolConfig: activeSchoolConfig,
        tasks: tasks.filter(t => t.role && t.role.trim().toUpperCase() === effectiveRole.trim().toUpperCase()),
        inventories: inventories.filter(i => i.role && i.role.trim().toUpperCase() === effectiveRole.trim().toUpperCase()),
        tupoksiDefinitions,
        libraryBooks: effectiveRole === 'PERPUS' ? libraryBooks : [],
        libraryMembers: effectiveRole === 'PERPUS' ? libraryMembers : [],
        libraryMemberStats: effectiveRole === 'PERPUS' ? libraryMemberStats : undefined,
        tuAdminRecords: effectiveRole === 'TU' ? tuAdminRecords : []
      });
      const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Laporan_Bulanan_${effectiveRole}_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.html`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showNotification('Dokumen HTML resmi Laporan Bulanan berhasil diunduh!');
    } catch (err) {
      console.error('Download HTML error:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 bg-white border border-slate-200 rounded-xl shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-700" />
            <h1 className="text-base sm:text-lg font-bold text-slate-900">
              Laporan Bulanan Kinerja: {roleTitle}
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Dihasilkan secara otomatis dari kompilasi tugas harian dan dilengkapi inventaris kerja dinas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month Selector with task count */}
          <select
            value={isAllMonthsView ? 'all' : selectedMonth}
            onChange={(e) => {
              if (e.target.value === 'all') {
                setIsAllMonthsView(true);
              } else {
                setIsAllMonthsView(false);
                handleMonthYearChange(parseInt(e.target.value, 10), selectedYear);
              }
            }}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-blue-500"
          >
            <option value="all">Semua Bulan ({allRoleTasks.length} tugas)</option>
            {MONTH_NAMES.map((name, idx) => {
              const mVal = idx + 1;
              const count = monthTaskCounts[mVal] || 0;
              return (
                <option key={idx} value={mVal}>
                  Bulan {name} {count > 0 ? `(${count} tugas)` : ''}
                </option>
              );
            })}
          </select>

          {/* Year Selector */}
          <select
            value={selectedYear}
            onChange={(e) => handleMonthYearChange(selectedMonth, parseInt(e.target.value))}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-blue-500"
          >
            <option value={2025}>2025</option>
            <option value={2026}>2026</option>
            <option value={2027}>2027</option>
          </select>

          {/* Smart Analysis AI Button */}
          <button
            type="button"
            onClick={handleSmartAnalysis}
            disabled={isAnalyzing}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 active:scale-95 rounded-lg transition-all shadow-md cursor-pointer disabled:opacity-50"
            title="Buatkan analisis cerdas otomatis pada ringkasan, capaian, kendala, dan solusi"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-200" />
                <span>Menganalisis Kinerja...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-yellow-300 animate-pulse" />
                <span>Analisis Cerdas Otomatis</span>
              </>
            )}
          </button>

          {/* Fitur Kecerdasan Tersembunyi (Akses Khusus: ARIF SETIAWAN) */}
          <button
            type="button"
            onClick={() => setIsSecretAiOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-black text-amber-950 bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 border border-amber-500/40 active:scale-95 rounded-lg transition-all shadow-md cursor-pointer"
            title="Kecerdasan Tersembunyi: Generate Instan Lapor Bulanan & Rekap Tugas Operasional (Otorisasi: ARIF SETIAWAN)"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-900 animate-bounce" />
            <span>⚡ Lapor Bulanan Instan (Kecerdasan Tersembunyi)</span>
          </button>

          {/* Template Button */}
          <button
            type="button"
            onClick={handleLoadOfficialTemplate}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors border border-amber-200 cursor-pointer"
            title="Muat templat uraian resmi standar kedinasan"
          >
            <Wand2 className="w-3.5 h-3.5 text-amber-600" />
            <span>Template Standar</span>
          </button>

          {/* Sync Button */}
          <button
            type="button"
            onClick={handleSyncFromTasks}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors border border-slate-200 cursor-pointer"
            title="Kalkulasi ulang dari data tugas harian"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sinkron Tugas</span>
          </button>

          {/* Save Button */}
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Simpan</span>
          </button>

          {/* Pengaturan Cetak */}
          <button
            type="button"
            onClick={() => setIsPrintSettingsOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            title="Buka Pengaturan Cetak (Kertas A4/F4, Padat/Per Lembar, Margin, Kop)"
          >
            <Sliders className="w-3.5 h-3.5 text-sky-700" />
            <span>Pengaturan Cetak</span>
          </button>

          {/* Direct Print Document (1-Click) */}
          <button
            type="button"
            onClick={() => onOpenPrint('monthly', reportState, { autoPrint: true })}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 rounded-lg transition-colors shadow-xs cursor-pointer"
            title="Langsung cetak dokumen resmi ke printer (dialog cetak otomatis terbuka)"
          >
            <Printer className="w-3.5 h-3.5 text-white" />
            <span>Cetak Langsung</span>
          </button>

          {/* Open Print Document Preview */}
          <button
            type="button"
            onClick={() => onOpenPrint('monthly', reportState)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-xs cursor-pointer"
            title="Buka pratinjau lengkap dengan Kop, Tanda Tangan & Unduh PDF"
          >
            <Eye className="w-3.5 h-3.5 text-sky-400" />
            <span>Pratinjau / Pengesahan</span>
          </button>

          {/* Unduh Word (.doc) Langsung */}
          <button
            type="button"
            onClick={handleDownloadWord}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-600 rounded-lg transition-colors shadow-xs border border-blue-500 cursor-pointer"
            title="Download Laporan Bulanan ini langsung dalam format Microsoft Word (.doc)"
          >
            <FileText className="w-3.5 h-3.5 text-blue-200" />
            <span>Unduh (.doc)</span>
          </button>

          {/* Unduh Native Microsoft Word (.docx) */}
          <button
            type="button"
            onClick={handleDownloadDocx}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-600 rounded-lg transition-colors shadow-xs border border-indigo-400 cursor-pointer ring-1 ring-indigo-300/50"
            title="Download Laporan Bulanan ini dalam format dokumen asli Microsoft Word (.docx) Standar Dinas (A4, 3-4-3-3 cm, TNR)"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-indigo-200" />
            <span>Unduh (.docx)</span>
          </button>

          {/* Unduh HTML Mandiri */}
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors shadow-xs border border-emerald-400 cursor-pointer"
            title="Download Laporan Bulanan ini sebagai dokumen HTML standar cetak"
          >
            <Download className="w-3.5 h-3.5 text-emerald-100" />
            <span>Unduh HTML</span>
          </button>

          {/* Archive Report */}
          <button
            type="button"
            onClick={() => {
              const doc = archiveReport('monthly', reportState);
              showNotification(`Laporan ${doc.title} berhasil diarsipkan ke Lemari Arsip Pemeriksaan (No. Reg: ${doc.regNumber})`);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors border border-amber-300 shadow-2xs cursor-pointer"
            title="Arsipkan laporan ini untuk keperluan pemeriksaan / audit"
          >
            <Archive className="w-3.5 h-3.5 text-amber-700" />
            <span>Arsipkan</span>
          </button>
        </div>
      </div>

      {noticeMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{noticeMessage}</span>
        </div>
      )}

      {/* Quick Import / Export Template Helper */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-blue-900">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-blue-700" />
          <span className="font-semibold">Templat & Impor Otomatis Laporan Bulanan:</span>
        </div>

        <div className="flex items-center gap-2">
          <label className="cursor-pointer flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-blue-50 border border-blue-300 rounded text-blue-800 text-[11px] font-medium transition-colors shadow-2xs">
            <Upload className="w-3 h-3 text-blue-600" />
            <span>Impor Template JSON</span>
            <input 
              type="file" 
              accept=".json" 
              onChange={handleImportTemplateJson} 
              className="hidden" 
            />
          </label>

          <button
            type="button"
            onClick={handleExportTemplateJson}
            className="flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-blue-50 border border-blue-300 rounded text-blue-800 text-[11px] font-medium transition-colors shadow-2xs cursor-pointer"
          >
            <Download className="w-3 h-3 text-blue-600" />
            <span>Ekspor Template JSON</span>
          </button>
        </div>
      </div>

      {/* Overview Stat Cards with Tupoksi & Tugas Tambahan Segregation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Akumulasi */}
        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Tugas Terlaksana</span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">
            {completedCount} <span className="text-sm font-normal text-slate-500">/ {monthTasks.length} tugas</span>
          </p>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2.5 overflow-hidden">
            <div 
              className="bg-blue-600 h-1.5 rounded-full transition-all" 
              style={{ width: `${totalRate}%` }}
            />
          </div>
          <p className="text-[10.5px] text-slate-500 mt-1.5">
            Capaian SPM Bulan Ini: <strong className="text-blue-700">{totalRate}%</strong>
          </p>
        </div>

        {/* Card 2: Tugas Pokok (Tupoksi) */}
        <div className="p-4 bg-gradient-to-br from-blue-50/70 to-indigo-50/50 border border-blue-200 rounded-xl shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-900 flex items-center gap-1">
              <Target className="w-3.5 h-3.5 text-blue-600" />
              <span>Tugas Pokok (Tupoksi)</span>
            </span>
            <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded border border-blue-300">
              Utama
            </span>
          </div>
          <p className="text-2xl font-extrabold text-blue-950 mt-1">
            {tupoksiCompleted} <span className="text-sm font-normal text-blue-700">/ {tupoksiTasks.length} tugas</span>
          </p>
          <div className="w-full bg-blue-200/60 rounded-full h-1.5 mt-2.5 overflow-hidden">
            <div 
              className="bg-blue-700 h-1.5 rounded-full transition-all" 
              style={{ width: `${tupoksiRate}%` }}
            />
          </div>
          <p className="text-[10.5px] text-blue-800 mt-1.5">
            Tingkat Penyelesaian: <strong>{tupoksiRate}% Tuntas</strong>
          </p>
        </div>

        {/* Card 3: Tugas Tambahan */}
        <div className="p-4 bg-gradient-to-br from-amber-50/70 to-orange-50/50 border border-amber-200 rounded-xl shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900 flex items-center gap-1">
              <BookmarkCheck className="w-3.5 h-3.5 text-amber-600" />
              <span>Tugas Tambahan</span>
            </span>
            <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded border border-amber-300">
              Insidental
            </span>
          </div>
          <p className="text-2xl font-extrabold text-amber-950 mt-1">
            {tambahanCompleted} <span className="text-sm font-normal text-amber-700">/ {tambahanTasks.length} tugas</span>
          </p>
          <div className="w-full bg-amber-200/60 rounded-full h-1.5 mt-2.5 overflow-hidden">
            <div 
              className="bg-amber-600 h-1.5 rounded-full transition-all" 
              style={{ width: `${tambahanRate}%` }}
            />
          </div>
          <p className="text-[10.5px] text-amber-800 mt-1.5">
            Tingkat Penyelesaian: <strong>{tambahanRate}% Tuntas</strong>
          </p>
        </div>

        {/* Card 4: Status Validasi Dokumen */}
        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Status Validasi Dokumen</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
              {reportState.approvalStatus.replace('_', ' ')}
            </span>
          </div>
          <p className="text-[10.5px] text-slate-500 mt-2">
            Lembar Pengesahan: NIP / NIPPK Siap
          </p>
        </div>
      </div>

      {/* KHUSUS PERPUSTAKAAN: DATA ANGGOTA PEMUSTAKA (GURU, STAFF, SISWA) */}
      {isPerpus && (
        <div className="p-5 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl shadow-md border border-blue-700/50 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold tracking-tight">
                  Data Jumlah Anggota Perpustakaan (Pemustaka)
                </h3>
                <p className="text-[11px] text-blue-200">
                  Rekapitulasi keanggotaan aktif periode {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/10 rounded-full text-xs font-semibold border border-white/15">
              <span>Total Pemustaka:</span>
              <strong className="text-yellow-300 font-mono text-sm">{totalAnggotaPerpus.toLocaleString('id-ID')}</strong>
              <span>orang</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="p-3 bg-white/5 rounded-xl border border-white/10">
              <div className="text-[11px] text-blue-200 font-medium flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Guru (Pendidik)</span>
                </span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-500/30 font-mono">
                  L: {guruLaki} · P: {guruPerempuan}
                </span>
              </div>
              <div className="text-xl font-bold mt-1 text-white">
                {totalGuru} <span className="text-xs font-normal text-blue-200">orang</span>
              </div>
              <p className="text-[10px] text-slate-300 mt-0.5">
                Laki-laki: {guruLaki} · Perempuan: {guruPerempuan}
              </p>
            </div>

            <div className="p-3 bg-white/5 rounded-xl border border-white/10">
              <div className="text-[11px] text-blue-200 font-medium flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-amber-400" />
                  <span>Staff (Tendik / TU)</span>
                </span>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/30 font-mono">
                  L: {staffLaki} · P: {staffPerempuan}
                </span>
              </div>
              <div className="text-xl font-bold mt-1 text-white">
                {totalStaff} <span className="text-xs font-normal text-blue-200">orang</span>
              </div>
              <p className="text-[10px] text-slate-300 mt-0.5">
                Laki-laki: {staffLaki} · Perempuan: {staffPerempuan}
              </p>
            </div>

            <div className="p-3 bg-white/5 rounded-xl border border-white/10">
              <div className="text-[11px] text-blue-200 font-medium flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-sky-400" />
                <span>Siswa Laki-laki</span>
              </div>
              <div className="text-xl font-bold mt-1 text-white">
                {siswaLaki} <span className="text-xs font-normal text-blue-200">orang</span>
              </div>
              <p className="text-[10px] text-slate-300 mt-0.5">
                Pemustaka Siswa (L)
              </p>
            </div>

            <div className="p-3 bg-white/5 rounded-xl border border-white/10">
              <div className="text-[11px] text-blue-200 font-medium flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-pink-400" />
                <span>Siswa Perempuan</span>
              </div>
              <div className="text-xl font-bold mt-1 text-white">
                {siswaPerempuan} <span className="text-xs font-normal text-blue-200">orang</span>
              </div>
              <p className="text-[10px] text-slate-300 mt-0.5">
                Pemustaka Siswa (P)
              </p>
            </div>
          </div>

          {/* Pencatatan Otomatis Penambahan Buku & Anggota Baru Bulan Berjalan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
            <div className="p-3 bg-white/10 rounded-xl border border-white/15 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Buku Baru Masuk ({MONTH_NAMES[selectedMonth - 1]} {selectedYear})</span>
                </div>
                <p className="text-[10.5px] text-blue-100 mt-0.5">
                  Tercatat otomatis dari katalog buku induk perpustakaan bulan berjalan.
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-black text-white font-mono">+{monthlyNewBooks.length} Judul</div>
                <div className="text-[10.5px] text-emerald-300 font-mono font-bold">+{totalNewCopies} Eksemplar</div>
              </div>
            </div>

            <div className="p-3 bg-white/10 rounded-xl border border-white/15 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>Anggota Baru Masuk ({MONTH_NAMES[selectedMonth - 1]} {selectedYear})</span>
                </div>
                <p className="text-[10.5px] text-blue-100 mt-0.5 font-mono">
                  Pendidik (L:{monthlyMemberAdditions.guruLaki}/P:{monthlyMemberAdditions.guruPerempuan}) · Tendik (L:{monthlyMemberAdditions.staffLaki}/P:{monthlyMemberAdditions.staffPerempuan}) · Siswa (L:{monthlyMemberAdditions.siswaLaki}/P:{monthlyMemberAdditions.siswaPerempuan})
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-black text-white font-mono">+{monthlyMemberAdditions.total}</div>
                <div className="text-[10.5px] text-amber-300 font-semibold">Pemustaka</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Date Setting & Lembar Pengesahan Signature Options */}
      <div className="p-4 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div>
          <label className="block text-xs font-semibold text-slate-800 mb-0.5">
            Format Tanggal Manual & Lembar Pengesahan:
          </label>
          <p className="text-[11px] text-slate-500">
            Dapat diubah bebas sesuai tanggal pelaporan resmi. Menggunakan format tanda tangan basah resmi pada lembar pengesahan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={reportState.manualDocDate}
            onChange={(e) => {
              markDirty();
              setReportState(prev => ({ ...prev, manualDocDate: e.target.value }));
            }}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-semibold w-full sm:w-64 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
            placeholder="Contoh: Tempat, 30 September 2026"
          />
          <button
            type="button"
            onClick={() => onOpenPrint('monthly', reportState)}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 shadow-2xs cursor-pointer transition-colors"
            title="Buka Lembar Pengesahan & Pengaturan Tanda Tangan"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Pilihan Tanda Tangan</span>
          </button>
        </div>
      </div>

      {/* BANNER ANALISIS CERDAS OTOMATIS */}
      <div className="bg-gradient-to-r from-indigo-900 via-purple-900 to-slate-900 text-white p-4 sm:p-5 rounded-2xl shadow-md border border-indigo-700/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center shrink-0 text-purple-300">
            <Brain className="w-5 h-5 text-yellow-300 animate-pulse" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black tracking-wide text-yellow-300 uppercase">
                Fitur Analisis Cerdas Otomatis
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/30 text-purple-200 border border-purple-400/40 font-semibold">
                AI & Logika Kinerja Satdik
              </span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed max-w-2xl">
              Sistem akan membedah seluruh catatan tugas harian bulan ini ({monthTasks.length} tugas), menghitung capaian SPM, merumuskan <strong>ringkasan eksekutif</strong>, memetakan <strong>daftar capaian prestasi</strong>, mendeteksi <strong>kendala lapangan</strong>, serta merumuskan <strong>solusi dan mitigasi masalah</strong> secara otomatis.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSmartAnalysis}
          disabled={isAnalyzing}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-400 active:scale-95 text-slate-950 text-xs font-black rounded-xl transition-all shadow-lg cursor-pointer shrink-0 disabled:opacity-50"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
              <span>Memproses Analisis Otomatis...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-slate-950" />
              <span>Jalankan Analisis Cerdas Otomatis</span>
            </>
          )}
        </button>
      </div>

      {/* ========================================================
          I. RINGKASAN EKSEKUTIF KINERJA & CAPAIAN TARGET OPERASIONAL
          ======================================================== */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-6 bg-blue-600 rounded-full inline-block"></span>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 uppercase tracking-tight">
                I. Ringkasan Eksekutif Kinerja & Capaian Target Operasional
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                Disesuaikan khusus untuk portal akun: <span className="font-bold text-blue-700">{roleTitle}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              {monthTasks.length} Agenda Tercatat
            </span>
            <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              {totalRate}% Capaian Target
            </span>
            <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
              Standar SPM: Terpenuhi ✓
            </span>
          </div>
        </div>

        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-1.5">
            <label className="block text-xs font-bold text-slate-800">
              Uraian Narasi Ringkasan Eksekutif Bulanan:
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateFromMonthActivities}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer shadow-2xs"
                title="Susun narasi ringkasan eksekutif & capaian dari tugas pokok dan tugas tambahan yang terlaksana bulan ini"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>✨ Susun dari Kegiatan Bulan Ini (Pokok & Tambahan)</span>
              </button>
              <span className="text-[11px] text-slate-400 font-medium hidden md:inline">Dapat diedit bebas</span>
            </div>
          </div>
          <textarea
            rows={3}
            value={reportState.summary}
            onChange={(e) => {
              markDirty();
              setReportState(prev => ({ ...prev, summary: e.target.value }));
            }}
            className="w-full p-3 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500 leading-relaxed font-sans"
            placeholder="Ketik uraian ringkasan eksekutif kinerja bulanan..."
          />
        </div>

        {/* ========================================================
            INDIKATOR KINERJA KUNCI (KPI) & TARGET OPERASIONAL
            ======================================================== */}
        <div className="pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1.5">
              <Target className="w-4 h-4 text-indigo-600" />
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-tight">
                Matriks Target Operasional & Indikator Kinerja Kunci (KPI) - {roleTitle}
              </h4>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {isPerpus && (
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 px-1.5">Pilihan Cepat:</span>
                  {PERPUS_KPI_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const updated: MonthlyReport = {
                          ...reportState,
                          customKPIs: JSON.parse(JSON.stringify(preset.kpis))
                        };
                        clearDirty();
                        setReportState(updated);
                        saveMonthlyReport(updated);
                        showNotification(`Preset Matriks KPI "${preset.label}" diterapkan & tersimpan permanen!`);
                      }}
                      className="px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:text-indigo-700 hover:bg-white rounded transition-colors"
                      title={preset.desc}
                    >
                      {preset.id === 'standar_snp' ? 'SNP Standar' : preset.id === 'fokus_pengadaan_restorasi' ? 'Pengadaan & Restorasi' : 'GLS & Pemustaka'}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={handleOpenEditKpi}
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer shadow-2xs"
                title="Sesuaikan atau ubah target, realisasi, dan indikator KPI sesuai kondisi di lapangan"
              >
                <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Edit / Sesuaikan KPI</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {effectiveKpis.map((kpi, idx) => (
              <div key={idx} className="p-3 bg-slate-50/80 rounded-lg border border-slate-200 flex flex-col justify-between hover:bg-slate-50 transition-colors">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                      {kpi.code}
                    </span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 ${
                      kpi.status === 'tercapai' 
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200' 
                        : 'text-amber-700 bg-amber-50 border-amber-200'
                    }`}>
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{kpi.status === 'tercapai' ? 'Tercapai' : 'Proses'}</span>
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-900 leading-tight mb-2">
                    {kpi.name}
                  </p>
                </div>
                <div className="text-[11px] space-y-1 pt-1.5 border-t border-slate-200 text-slate-600">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-slate-500">Target:</span>
                    <span className="font-semibold text-slate-800 text-right">{kpi.target}</span>
                  </div>
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-slate-500">Realisasi:</span>
                    <span className="font-semibold text-emerald-700 text-right">{kpi.realization}</span>
                  </div>
                  <div className="flex items-start justify-between gap-1 text-[10px] text-slate-400">
                    <span>Satuan:</span>
                    <span className="font-mono text-slate-600">{kpi.unit}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ========================================================
            II. RINCIAN CAPAIAN INDIKATOR KINERJA YANG TERLAKSANA
            ======================================================== */}
        <div className="pt-4 border-t border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-tight">
                II. Rincian Capaian Indikator Kinerja yang Terlaksana ({roleTitle})
              </h4>
              <p className="text-[11px] text-slate-500">
                Poin bukti keberhasilan pelaksanaan kegiatan operasional yang terlaksana sepanjang periode
              </p>
            </div>
            {/* Quick preset buttons */}
            <button
              type="button"
              onClick={() => {
                markDirty();
                const specItems = ROLE_OPERATIONAL_SPECS[effectiveRole]?.monthlyAchievements || [];
                setReportState(prev => {
                  const merged = Array.from(new Set([...prev.achievements, ...specItems]));
                  return { ...prev, achievements: merged };
                });
                showNotification(`Poin indikator capaian standar ${roleTitle} berhasil disisipkan!`);
              }}
              className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-md border border-indigo-200 flex items-center gap-1 cursor-pointer shrink-0"
              title="Sisipkan seluruh poin capaian standar resmi untuk bidang ini"
            >
              <Sparkles className="w-3 h-3 text-indigo-600" />
              <span>Muat Capaian Standar {roleTitle}</span>
            </button>
          </div>

          <div className="space-y-2 mb-3">
            {reportState.achievements.map((item, idx) => (
              <div key={idx} className="flex items-start gap-2 bg-slate-50/80 p-2.5 rounded-lg border border-slate-200 text-xs">
                <span className="font-bold text-blue-900 shrink-0 w-5">{idx + 1}.</span>
                <span className="text-slate-800 flex-1 leading-relaxed">{item}</span>
                <button
                  type="button"
                  onClick={() => removeAchievement(idx)}
                  className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer transition-colors"
                  title="Hapus butir capaian ini"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              placeholder={`Ketik capaian indikator baru untuk ${roleTitle}...`}
              value={newAchievement}
              onChange={(e) => setNewAchievement(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAchievement(); } }}
              className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={addAchievement}
              className="px-3.5 py-1.5 text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white rounded-lg shadow-2xs cursor-pointer active:scale-95 transition-all"
            >
              Tambah
            </button>
          </div>
        </div>

        {/* ========================================================
            III. KENDALA / HAMBATAN DI LAPANGAN & SOLUSI
            ======================================================== */}
        <div className="pt-4 border-t border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-tight">
                III. Kendala / Hambatan di Lapangan & Upaya Pemecahan Masalah (Solusi)
              </h4>
              <p className="text-[11px] text-slate-500">
                Identifikasi hambatan operasional nyata di lapangan dan rencana mitigasi perbaikan ({roleTitle})
              </p>
            </div>
            {/* Quick preset buttons */}
            <button
              type="button"
              onClick={() => {
                markDirty();
                const specObstacles = ROLE_OPERATIONAL_SPECS[effectiveRole]?.fieldObstacles || [];
                const obsTexts = specObstacles.map(o => o.obstacle);
                const solTexts = specObstacles.map(o => o.solution);
                setReportState(prev => ({
                  ...prev,
                  obstacles: Array.from(new Set([...prev.obstacles, ...obsTexts])),
                  solutions: Array.from(new Set([...prev.solutions, ...solTexts]))
                }));
                showNotification(`Kendala dan solusi khas ${roleTitle} berhasil disisipkan!`);
              }}
              className="text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-md border border-amber-300 flex items-center gap-1 cursor-pointer shrink-0"
              title="Sisipkan paket kendala lapangan dan solusi khas untuk bidang ini"
            >
              <AlertTriangle className="w-3 h-3 text-amber-600" />
              <span>Muat Kendala Khas {roleTitle}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {/* Kendala */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-amber-900">
                Daftar Kendala / Hambatan di Lapangan:
              </label>
              <div className="space-y-2">
                {reportState.obstacles.map((obs, idx) => (
                  <div key={idx} className="flex items-start gap-2 bg-amber-50/70 p-2.5 rounded-lg border border-amber-200 text-xs">
                    <span className="font-bold text-amber-900 shrink-0">•</span>
                    <span className="text-slate-800 flex-1 leading-relaxed">{obs}</span>
                    <button
                      type="button"
                      onClick={() => removeObstacle(idx)}
                      className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                      title="Hapus kendala ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  placeholder={`Tambah kendala lapangan (${roleTitle})...`}
                  value={newObstacle}
                  onChange={(e) => setNewObstacle(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addObstacle(); } }}
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={addObstacle}
                  className="px-3 py-1.5 text-xs font-medium bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg border border-amber-300 cursor-pointer"
                >
                  Tambah
                </button>
              </div>
            </div>

            {/* Solusi */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-emerald-900">
                Solusi & Upaya Pemecahan Masalah:
              </label>
              <div className="space-y-2">
                {reportState.solutions.map((sol, idx) => (
                  <div key={idx} className="flex items-start gap-2 bg-emerald-50/70 p-2.5 rounded-lg border border-emerald-200 text-xs">
                    <span className="font-bold text-emerald-900 shrink-0">•</span>
                    <span className="text-slate-800 flex-1 leading-relaxed">{sol}</span>
                    <button
                      type="button"
                      onClick={() => removeSolution(idx)}
                      className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                      title="Hapus solusi ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  placeholder={`Tambah solusi penanganan (${roleTitle})...`}
                  value={newSolution}
                  onChange={(e) => setNewSolution(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSolution(); } }}
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={addSolution}
                  className="px-3 py-1.5 text-xs font-medium bg-emerald-100 hover:bg-emerald-200 text-emerald-900 rounded-lg border border-emerald-300 cursor-pointer"
                >
                  Tambah
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PANDUAN STANDAR TUPOKSI & TUGAS TAMBAHAN KEDINASAN */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Pedoman Standar Tugas Pokok (Tupoksi) & Tugas Tambahan {roleTitle}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRoleSubTab(effectiveRole, 'tupoksi');
                setActiveNavTab('tupoksi');
              }}
              className="flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg transition-colors cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Kelola & Edit Butir Tugas</span>
            </button>
            <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-md hidden sm:inline">
              Standar Operasional Minimal Satdik
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Kolom 1: Tugas Pokok (Tupoksi) */}
          <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-blue-600" />
                <span>Daftar Tugas Pokok (Tupoksi Standar Kedinasan)</span>
              </span>
              <span className="text-[10px] font-extrabold bg-blue-600 text-white px-2 py-0.5 rounded-full">
                {tupoksiTasks.length} tugas terlaksana
              </span>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {(tupoksiDefinitions[effectiveRole]?.tupoksiList || OFFICIAL_TUPOKSI_DEFINITIONS[effectiveRole].tupoksiList).map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckSquare className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <span className="leading-snug">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Kolom 2: Tugas Tambahan */}
          <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <BookmarkCheck className="w-4 h-4 text-amber-600" />
                <span>Daftar Tugas Tambahan & Insidental</span>
              </span>
              <span className="text-[10px] font-extrabold bg-amber-600 text-white px-2 py-0.5 rounded-full">
                {tambahanTasks.length} tugas terlaksana
              </span>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {(tupoksiDefinitions[effectiveRole]?.tugasTambahanList || OFFICIAL_TUPOKSI_DEFINITIONS[effectiveRole].tugasTambahanList).map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <Plus className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span className="leading-snug">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* REKAPITULASI RINCIAN TUGAS HARIAN OPERASIONAL YANG DILAKSANAKAN */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-blue-700" />
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Rekapitulasi Rincian Tugas Harian Operasional yang Dilaksanakan
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Kompilasi lengkap seluruh kegiatan harian bulan {MONTH_NAMES[selectedMonth - 1]} {selectedYear} ({monthTasks.length} tugas total)
            </p>
          </div>

          {/* Filter Sub-Tabs */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs font-semibold shrink-0 overflow-x-auto">
            <button
              type="button"
              onClick={() => setTaskFilterTab('all')}
              className={`px-3 py-1.5 rounded-md transition-all whitespace-nowrap cursor-pointer ${
                taskFilterTab === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua ({monthTasks.length})
            </button>
            <button
              type="button"
              onClick={() => setTaskFilterTab('pokok')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-md transition-all whitespace-nowrap cursor-pointer ${
                taskFilterTab === 'pokok'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-blue-800 hover:text-blue-950'
              }`}
            >
              <Target className="w-3 h-3" />
              <span>Tupoksi ({tupoksiTasks.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTaskFilterTab('tambahan')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-md transition-all whitespace-nowrap cursor-pointer ${
                taskFilterTab === 'tambahan'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-amber-800 hover:text-amber-950'
              }`}
            >
              <BookmarkCheck className="w-3 h-3" />
              <span>Tambahan ({tambahanTasks.length})</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead>
              <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold">
                <th className="py-2.5 px-3 text-center w-10">No</th>
                <th className="py-2.5 px-3 w-24">Tanggal</th>
                <th className="py-2.5 px-3 w-32">Klasifikasi Tugas</th>
                <th className="py-2.5 px-3">Uraian Pekerjaan / Kegiatan Kedinasan</th>
                <th className="py-2.5 px-3">Pelaksana / Penerima Surat</th>
                <th className="py-2.5 px-3">Lokasi</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">Waktu</th>
                <th className="py-2.5 px-3">Volume</th>
                <th className="py-2.5 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDisplayTasks.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 px-4 text-center">
                    <div className="max-w-lg mx-auto space-y-3">
                      <p className="text-slate-600 font-semibold text-xs">
                        Belum ada catatan tugas harian operasional yang terdaftar untuk periode Bulan {MONTH_NAMES[selectedMonth - 1]} {selectedYear}.
                      </p>
                      {otherMonthsWithTasks.length > 0 && (
                        <div className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-xl space-y-2">
                          <p className="text-xs text-blue-950 font-bold">
                            💡 Data tugas operasional {roleTitle} ditemukan pada periode berikut:
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {otherMonthsWithTasks.map(item => (
                              <button
                                key={item.month}
                                type="button"
                                onClick={() => {
                                  setIsAllMonthsView(false);
                                  setSelectedMonth(item.month);
                                }}
                                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer transition-transform active:scale-95"
                              >
                                Buka Bulan {MONTH_NAMES[item.month - 1]} ({item.count} tugas)
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setIsAllMonthsView(true)}
                              className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer shadow-2xs"
                            >
                              Tampilkan Semua Bulan ({allRoleTasks.length} tugas)
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredDisplayTasks.map((t, idx) => {
                  const classification = getTaskClassification(effectiveRole, t.category, t.taskType);
                  const isPokok = classification === 'pokok';
                  const isExternal = isExternalOrOtherTask(t.category);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 text-center font-mono text-slate-500 text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 font-medium whitespace-nowrap">
                        {isExternal ? formatIndonesianDate(t.date) : t.date}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                          isPokok 
                            ? 'bg-blue-50 text-blue-800 border-blue-200' 
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {isPokok ? <Target className="w-3 h-3 text-blue-600" /> : <BookmarkCheck className="w-3 h-3 text-amber-600" />}
                          <span>{isExternal ? 'Dinas Luar / Lainnya' : isPokok ? 'Tugas Pokok' : 'Tugas Tambahan'}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-slate-900 block leading-snug">{t.title}</span>
                        {(t.jenisSurat || t.nomorSurat || t.tanggalSurat || t.penerimaSurat) && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {t.jenisSurat && (
                              <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-200">
                                {t.jenisSurat}
                              </span>
                            )}
                            {t.nomorSurat && (
                              <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-900 border border-slate-300">
                                No: {t.nomorSurat}
                              </span>
                            )}
                            {t.tanggalSurat && (
                              <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-900 border border-sky-200">
                                Tgl Surat: {formatIndonesianDate(t.tanggalSurat)}
                              </span>
                            )}
                            {t.penerimaSurat && (
                              <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-950 border border-amber-200">
                                Penerima Surat: <strong className="font-bold">{t.penerimaSurat}</strong>
                              </span>
                            )}
                          </div>
                        )}
                        {!isExternal && t.description && (
                          <span className="text-[11px] text-slate-600 block mt-0.5 leading-relaxed">{t.description}</span>
                        )}
                        {t.notes && (
                          <span className="text-[10.5px] text-slate-500 italic block mt-0.5">Catatan: {t.notes}</span>
                        )}
                        {t.photoUrl && (
                          <span className="text-[10px] text-blue-600 font-semibold inline-block mt-0.5">📷 Lampiran foto bukti tersedia</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 font-medium">
                        <span className="block">{t.petugas || '-'}</span>
                        {t.penerimaSurat && (
                          <span className="block text-[10.5px] font-semibold text-indigo-800 mt-0.5">
                            Penerima Surat: {t.penerimaSurat}
                          </span>
                        )}
                        {t.petugas && (
                          <span className={`text-[10px] font-semibold ${isExternal ? 'text-amber-700' : 'text-slate-500'}`}>
                            Pelaksana / Pembuat Surat
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 font-medium">{t.location || '-'}</td>
                      <td className="py-2.5 px-3 text-center text-slate-600 whitespace-nowrap font-mono text-[11px]">
                        {isExternal || (!t.timeStart && !t.timeEnd) ? '-' : `${t.timeStart} - ${t.timeEnd} WIB`}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 font-semibold">{isExternal || !t.volumeUnit ? '-' : t.volumeUnit}</td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {isExternal ? (
                          <span className="text-slate-400 font-mono text-[11px]">-</span>
                        ) : (
                          <span className={`inline-block px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${
                            t.status === 'selesai' 
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}>
                            {t.status === 'selesai' ? 'Selesai 100%' : 'Dalam Proses'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredDisplayTasks.length > 0 && (
              <tfoot className="bg-slate-100 font-bold text-slate-800 border-t-2 border-slate-300">
                <tr>
                  <td colSpan={2} className="py-2.5 px-3 text-center text-xs">
                    TOTAL
                  </td>
                  <td className="py-2.5 px-3 text-xs">
                    <span className="text-blue-900">{tupoksiTasks.length} Pokok</span> · <span className="text-amber-900">{tambahanTasks.length} Tambahan</span>
                  </td>
                  <td colSpan={5} className="py-2.5 px-3 text-xs">
                    Rekapitulasi {monthTasks.length} Catatan Tugas Harian Terlaksana ({completedCount} tuntas)
                  </td>
                  <td className="py-2.5 px-3 text-center text-xs text-emerald-700">
                    {totalRate}% Selesai
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* KHUSUS PERPUSTAKAAN: PENAMBAHAN BUKU BARU BERKALA BULAN INI */}
      {isPerpus && (
        <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  IV. Penambahan Buku Baru & Pengadaan Koleksi Bulan {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
                </h3>
                <p className="text-xs text-slate-500">
                  Laporan berkala penambahan buku baru yang masuk / dibeli sekolah pada bulan berjalan siap cetak
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-3 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-lg">
                {monthlyNewBooks.length} Judul Masuk
              </span>
              <span className="px-3 py-1 bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold rounded-lg">
                {totalNewCopies} Total Eksemplar
              </span>
            </div>
          </div>

          {monthlyNewBooks.length === 0 ? (
            <div className="p-6 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-center space-y-1">
              <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-1" />
              <p className="text-xs font-bold text-slate-700">
                Tidak Ada Penambahan Buku Baru pada Bulan {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
              </p>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                Pada bulan ini tidak terdapat transaksi pengadaan buku baru. Seluruh koleksi buku perpustakaan terpelihara dengan baik.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-center w-10">No</th>
                    <th className="py-2.5 px-3">Judul Buku</th>
                    <th className="py-2.5 px-3">Pengarang / Penerbit</th>
                    <th className="py-2.5 px-3">Kelas</th>
                    <th className="py-2.5 px-3">DDC Klasifikasi</th>
                    <th className="py-2.5 px-3">Status / Kategori</th>
                    <th className="py-2.5 px-3">Tanggal Beli</th>
                    <th className="py-2.5 px-3">Sumber Pengadaan</th>
                    <th className="py-2.5 px-3 text-center">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyNewBooks.map((b, idx) => (
                    <tr key={b.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-3 text-center font-mono text-slate-500 text-[11px]">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-slate-900 block">{b.judul}</span>
                        {b.nomorInventaris && (
                          <span className="text-[10px] font-mono text-slate-500">No. Inv: {b.nomorInventaris}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        <span>{b.pengarang || '-'}</span>
                        {b.penerbit && <span className="block text-[10.5px] text-slate-500">{b.penerbit}</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 font-semibold">{b.kelas || '-'}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-blue-700 font-medium">{b.ddcKlasifikasi || '-'}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 text-slate-800 border border-slate-200">
                          {b.statusBuku || b.kategori || 'umum'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {b.tanggalMasuk || b.tahunBeli || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 text-[11px]">{b.sumberPengadaan || 'Dana BOS'}</td>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-900 font-mono">
                        {b.jumlah} eks
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-100 font-bold text-slate-800 border-t-2 border-slate-300">
                  <tr>
                    <td colSpan={8} className="py-2.5 px-3 text-right text-xs uppercase">
                      Total Penambahan Koleksi Bulan Ini:
                    </td>
                    <td className="py-2.5 px-3 text-center text-xs font-mono text-blue-900">
                      {totalNewCopies} eks
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* KHUSUS TATA USAHA: REKAPITULASI PEMBUKUAN & ADMINISTRASI TU */}
      {isTuRole && tuMonthlyRecap && (
        <TuAdminReportSection
          recap={tuMonthlyRecap}
          periodLabel={isAllMonthsView ? `Tahun ${selectedYear}` : `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`}
          variant="screen"
          onNavigateModule={(mod: TuAdminModuleType) => {
            setRoleSubTab(effectiveRole, mod);
            setActiveNavTab('dashboard');
          }}
        />
      )}

      {/* PENAMBAHAN SARPRAS BULAN BERJALAN (JIKA ADA) & DATA SARPRAS KESELURUHAN */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-5">
        {!isAllMonthsView && monthlyInventoryAdditions.items.length > 0 && (
          <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-200 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-emerald-950">
                  Penambahan Sarpras Masuk Bulan {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
                </h3>
                <p className="text-xs text-emerald-800">
                  Menampilkan barang sarana prasarana baru yang masuk / ditambahkan pada bulan {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 bg-white text-emerald-900 border border-emerald-300 text-xs font-bold rounded-lg">
                  {monthlyInventoryAdditions.itemCount} Jenis Masuk
                </span>
                <span className="px-2.5 py-1 bg-emerald-700 text-white text-xs font-bold rounded-lg">
                  {monthlyInventoryAdditions.totalUnits} Total Unit
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border border-emerald-200 rounded-lg bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-emerald-100/80 text-emerald-950 font-bold border-b border-emerald-200">
                  <tr>
                    <th className="py-2 px-2.5 text-center w-9">No</th>
                    <th className="py-2 px-2.5">Kode Barang</th>
                    <th className="py-2 px-3">Nama Barang &amp; Merk</th>
                    <th className="py-2 px-2.5">Kategori</th>
                    <th className="py-2 px-2.5 text-center whitespace-nowrap">Tgl / Bln / Thn</th>
                    <th className="py-2 px-2.5 text-center">Jumlah</th>
                    <th className="py-2 px-2.5 text-center">Kondisi</th>
                    <th className="py-2 px-2.5">Lokasi Simpan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyInventoryAdditions.items.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-emerald-50/40">
                      <td className="py-2 px-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-2 px-2.5 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">{item.kodeBarang}</td>
                      <td className="py-2 px-3">
                        <span className="font-semibold text-slate-900 block">{item.namaBarang}</span>
                        {item.merkModel && <span className="text-[10.5px] text-slate-500 block">{item.merkModel}</span>}
                      </td>
                      <td className="py-2 px-2.5 text-slate-700">{item.kategori}</td>
                      <td className="py-2 px-2.5 text-center font-mono text-[11px] text-emerald-900 font-semibold whitespace-nowrap">
                        {formatInventoryDateDisplay(item)}
                      </td>
                      <td className="py-2 px-2.5 text-center font-bold text-slate-900 whitespace-nowrap">
                        {item.jumlah} {item.satuan}
                      </td>
                      <td className="py-2 px-2.5 text-center whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {item.kondisi}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-slate-700">{item.lokasiPenyimpanan}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Data Sarpras Keseluruhan ({roleTitle})
              </h3>
              <p className="text-xs text-slate-500">
                {!isAllMonthsView && monthlyInventoryAdditions.items.length === 0
                  ? `Tidak ada penambahan sarpras baru pada bulan ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear} · Menampilkan seluruh aset terdaftar`
                  : 'Otomatis terlampir lengkap dalam berkas cetak, HTML, dan Word'}
              </p>
            </div>
          </div>
          <InventoryTable role={effectiveRole} title={`Daftar Sarpras Keseluruhan (${roleTitle})`} />
        </div>
      </div>

      {/* Lampiran Dokumen Pendukung / Scan PDF Laporan Bulanan (Supabase Storage: pelaporan/) */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <Paperclip className="w-4 h-4 text-indigo-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Lampiran Dokumen Resmi / Scan Laporan Bulanan (PDF / Gambar)
              </h3>
              <p className="text-xs text-slate-500">
                Unggah scan pengesahan kepala sekolah, rekap presensi, atau lampiran pendukung ke Supabase Storage (pelaporan/)
              </p>
            </div>
          </div>
          <label
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              isUploadingLampiran
                ? 'bg-slate-100 border-slate-300 text-slate-500 cursor-wait'
                : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-800'
            }`}
          >
            {isUploadingLampiran ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
            ) : (
              <Upload className="w-3.5 h-3.5 text-indigo-600" />
            )}
            <span>
              {isUploadingLampiran
                ? 'Mengunggah ke Supabase...'
                : reportState.lampiranUrl
                ? 'Ganti Lampiran'
                : 'Unggah PDF / Gambar'}
            </span>
            <input
              type="file"
              accept=".pdf,image/*"
              disabled={isUploadingLampiran}
              onChange={handleUploadMonthlyLampiran}
              className="hidden"
            />
          </label>
        </div>

        {lampiranUploadError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-800">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Gagal mengunggah lampiran laporan bulanan</p>
              <p>{lampiranUploadError}</p>
            </div>
          </div>
        )}

        {reportState.lampiranUrl ? (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {(reportState.lampiranMimeType?.startsWith('image/') ||
                reportState.lampiranUrl.startsWith('data:image/')) ? (
                <img
                  src={reportState.lampiranUrl}
                  alt={reportState.lampiranName || 'Lampiran laporan bulanan'}
                  className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
                  <FileText className="w-6 h-6 text-indigo-600" />
                </div>
              )}
              <div className="min-w-0 text-xs">
                <div className="font-bold text-slate-900 truncate">
                  {reportState.lampiranName || `Lampiran Laporan Bulan ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`}
                </div>
                <div className="text-[11px] text-slate-500">
                  {reportState.lampiranUrl.startsWith('data:')
                    ? 'Format Arsip Lama (Base64) · Tetap didukung penuh'
                    : 'Tersimpan aman di Supabase Storage (siops-attachments/pelaporan)'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  triggerAttachmentDownload(
                    reportState.lampiranUrl!,
                    reportState.lampiranName || `lampiran_bulanan_${effectiveRole}_${selectedYear}_${selectedMonth}`
                  )
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Lihat / Unduh</span>
              </button>
              <button
                type="button"
                onClick={handleRemoveMonthlyLampiran}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic">
            Belum ada file PDF atau scan gambar yang dilampirkan untuk periode ini.
          </p>
        )}
      </div>

      {/* MODAL EDIT MATRIKS TARGET OPERASIONAL & INDIKATOR KINERJA KUNCI (KPI) */}
      {isEditKpiModalOpen && (
        <FullScreenFormModal
          isOpen={isEditKpiModalOpen}
          onClose={() => setIsEditKpiModalOpen(false)}
          title="Edit & Sesuaikan Matriks Target Operasional & KPI"
          subtitle={`Bidang: ${roleTitle} · Periode ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`}
          headerClassName="bg-gradient-to-r from-indigo-900 to-slate-900 text-white border-b border-indigo-950"
          icon={
            <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
              <Target className="w-4 h-4" />
            </div>
          }
          headerExtra={
            isPerpus ? (
              <div className="px-4 sm:px-6 lg:px-8 py-3 bg-indigo-50/70 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Pilih Preset Standar Cepat:</span>
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {PERPUS_KPI_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset.id)}
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                        activeKpiPresetId === preset.id
                          ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs'
                          : 'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : undefined
          }
          bodyClassName="bg-slate-50/60"
          footer={
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleResetKpisToDefault}
                className="flex items-center gap-1 px-3 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors cursor-pointer"
                title="Kembalikan indikator ke pengaturan standar awal"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                <span>Reset ke Standar Bawaan</span>
              </button>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setIsEditKpiModalOpen(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveKpiChanges}
                  className="flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 rounded-xl shadow-sm transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan Perubahan Matriks KPI</span>
                </button>
              </div>
            </div>
          }
        >
          <div className="w-full space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold px-1">
              <span>Daftar Indikator Kinerja Kunci ({editingKpis.length} indikator)</span>
              <span>Target &amp; Realisasi Lapangan</span>
            </div>

              {editingKpis.map((kpi, idx) => (
                <div 
                  key={idx} 
                  className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs space-y-2.5 hover:border-indigo-300 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        type="text"
                        value={kpi.code}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingKpis(prev => prev.map((k, i) => i === idx ? { ...k, code: val } : k));
                        }}
                        className="w-24 px-2 py-1 text-xs font-mono font-bold bg-slate-100 border border-slate-300 rounded text-indigo-800 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                        placeholder="Kode KPI"
                      />
                      <input
                        type="text"
                        value={kpi.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingKpis(prev => prev.map((k, i) => i === idx ? { ...k, name: val } : k));
                        }}
                        className="flex-1 px-2.5 py-1 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                        placeholder="Nama Indikator Kinerja Kunci (KPI)"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKpis(prev => prev.map((k, i) => i === idx ? {
                            ...k,
                            status: k.status === 'tercapai' ? 'dalam_proses' : 'tercapai'
                          } : k));
                        }}
                        className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                          kpi.status === 'tercapai'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{kpi.status === 'tercapai' ? 'Tercapai' : 'Proses'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveKpiRow(idx)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Hapus Indikator Ini"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                        Target Kerja:
                      </label>
                      <input
                        type="text"
                        value={kpi.target}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingKpis(prev => prev.map((k, i) => i === idx ? { ...k, target: val } : k));
                        }}
                        className="w-full px-2 py-1 text-xs bg-slate-50 border border-slate-300 rounded text-slate-800 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                        placeholder="Target kerja"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                        Realisasi Lapangan:
                      </label>
                      <input
                        type="text"
                        value={kpi.realization}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingKpis(prev => prev.map((k, i) => i === idx ? { ...k, realization: val } : k));
                        }}
                        className="w-full px-2 py-1 text-xs bg-slate-50 border border-slate-300 rounded text-slate-800 font-semibold focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                        placeholder="Realisasi lapangan"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                        Satuan / Frekuensi:
                      </label>
                      <input
                        type="text"
                        value={kpi.unit}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingKpis(prev => prev.map((k, i) => i === idx ? { ...k, unit: val } : k));
                        }}
                        className="w-full px-2 py-1 text-xs bg-slate-50 border border-slate-300 rounded text-slate-700 font-mono focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                        placeholder="Satuan (misal: Eksemplar, Trx, Sesi)"
                      />
                    </div>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={handleAddKpiRow}
                className="w-full py-2.5 border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-white hover:bg-indigo-50/50 rounded-xl text-xs font-bold text-indigo-700 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Indikator KPI Baru</span>
              </button>
          </div>
        </FullScreenFormModal>
      )}

      {/* Secret AI Generator Modal (Otorisasi: ARIF SETIAWAN) */}
      {isSecretAiOpen && (
        <SecretAiGeneratorModal
          isOpen={isSecretAiOpen}
          onClose={() => setIsSecretAiOpen(false)}
          defaultRole={effectiveRole}
          onOpenReport={(m, y, r) => {
            handleMonthYearChange(m, y);
          }}
        />
      )}
    </div>
  );
};
