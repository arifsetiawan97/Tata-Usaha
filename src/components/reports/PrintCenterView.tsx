import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { RoleType } from '../../types';
import { KopSurat } from '../common/KopSurat';
import { OfficialApprovalSheet } from '../common/OfficialApprovalSheet';
import { FixedLetterNumberInput } from '../common/FixedLetterNumberInput';
import { ROLE_OPERATIONAL_SPECS } from '../../data/roleOperationalSpecs';
import {
  computeLibraryMemberRecap,
  computeMonthlyBookAdditions
} from '../../utils/libraryStatsHelper';
import { computeMonthlyTuAdminRecap } from '../../utils/tuStatsHelper';
import { computeMonthlyInventoryAdditions, formatInventoryDateDisplay } from '../../utils/inventoryStatsHelper';
import { TuAdminReportSection } from './TuAdminReportSection';
import {
  formatFixedLetterNumber,
  getCurrentRunningYear,
  toRomanMonthNumber
} from '../../utils/letterNumberHelper';
import {
  getTaskClassification,
  isTaskInMonth,
  isTaskInYear,
  isExternalOrOtherTask,
  formatIndonesianDate,
  sortTasksByDateAsc
} from '../../utils/taskClassification';
import {
  Printer,
  Calendar,
  Award,
  Boxes,
  FileSpreadsheet,
  SlidersHorizontal,
  RotateCcw,
  FileText,
  ExternalLink,
  Search
} from 'lucide-react';

type ReportKind = 'monthly' | 'annual' | 'inventory' | 'other';
type OtherDocKind =
  | 'daily_journal'
  | 'tupoksi_list'
  | 'kpi_capaian'
  | 'archive_register'
  | 'library_members'
  | 'library_books'
  | 'berita_acara'
  | 'tu_correspondence'
  | 'penjaga_security'
  | 'service_sanitation'
  | 'lab_k3';

const getAvailableOtherDocOptions = (
  role: RoleType
): Array<{ value: OtherDocKind; label: string }> => {
  const roleSpecific: Record<RoleType, Array<{ value: OtherDocKind; label: string }>> = {
    PERPUS: [
      { value: 'library_members', label: 'Inventaris & Rekap Anggota Perpustakaan' },
      { value: 'library_books', label: 'Inventaris Koleksi Buku Perpustakaan' }
    ],
    TU: [
      { value: 'berita_acara', label: 'Rekap Berita Acara & Persuratan TU' },
      { value: 'tu_correspondence', label: 'Buku Agenda Persuratan & Kearsipan TU' }
    ],
    PENJAGA: [
      { value: 'penjaga_security', label: 'Log Patroli Keamanan, Gerbang & Inspeksi Malam' }
    ],
    SERVICE: [
      { value: 'service_sanitation', label: 'Checklist Kebersihan & Sanitasi Lingkungan' }
    ],
    LAB_IPA: [
      { value: 'lab_k3', label: 'Log Praktikum, Kalibrasi & Keselamatan K3 Lab' }
    ]
  };

  return [
    { value: 'daily_journal', label: 'Jurnal Tugas Harian (Periode)' },
    ...(roleSpecific[role] || []),
    { value: 'tupoksi_list', label: 'Daftar Uraian Tupoksi Resmi' },
    { value: 'kpi_capaian', label: 'Rekap Indikator Kinerja Utama (KPI)' },
    { value: 'archive_register', label: 'Register Arsip Dokumen Resmi' }
  ];
};

interface PrintCenterViewProps {
  onOpenFullDocument?: (
    reportType: 'monthly' | 'annual',
    reportData: any,
    options?: { autoPrint?: boolean }
  ) => void;
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

const ROLE_LABELS: Record<RoleType, string> = {
  TU: 'Tata Usaha (TU)',
  PENJAGA: 'Penjaga Sekolah',
  SERVICE: 'Layanan Kebersihan (Service)',
  PERPUS: 'Layanan Perpustakaan',
  LAB_IPA: 'Laboratorium IPA'
};

const formatDateShort = (raw?: string) => {
  if (!raw) return '-';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

const formatStatusLabel = (status?: string) => {
  const s = (status || '').toLowerCase();
  if (s === 'selesai') return 'Selesai';
  if (s === 'dalam_proses' || s === 'proses') return 'Dalam Proses';
  if (s === 'perlu_tindak_lanjut' || s === 'pending') return 'Perlu Tindak Lanjut';
  if (s === 'baik') return 'Baik';
  if (s === 'rusak_ringan' || s === 'rusak ringan') return 'Rusak Ringan';
  if (s === 'rusak_berat' || s === 'rusak berat') return 'Rusak Berat';
  return status || '-';
};

export const PrintCenterView: React.FC<PrintCenterViewProps> = ({ onOpenFullDocument }) => {
  const {
    currentRole,
    effectiveSchoolConfig: schoolConfig,
    tasks,
    inventories,
    tupoksiDefinitions,
    monthlyReports,
    annualReports,
    generateMonthlyReportFromTasks,
    generateAnnualReportFromMonthly,
    beritaAcaraHistory,
    libraryBooks,
    libraryMembers,
    libraryMemberStats,
    tuAdminRecords,
    archives,
    getCategoryLabel,
    customCategories,
    syncStatus,
    isOfflineCacheMode,
    serverStorageMode,
    storageBackendInfo,
    isAdminAuthenticated,
    printSettings,
    updatePrintSettings,
    setIsPrintSettingsOpen
  } = useApp();

  const effectiveRole: RoleType = currentRole || 'TU';
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  // Active Report Selection
  const [selectedKind, setSelectedKind] = useState<ReportKind>('monthly');
  const [otherDocKind, setOtherDocKind] = useState<OtherDocKind>('daily_journal');

  const availableOtherDocOptions = useMemo(
    () => getAvailableOtherDocOptions(effectiveRole),
    [effectiveRole]
  );

  useEffect(() => {
    const isAllowed = availableOtherDocOptions.some(opt => opt.value === otherDocKind);
    if (!isAllowed) {
      setOtherDocKind('daily_journal');
    }
  }, [availableOtherDocOptions, otherDocKind]);

  // Parameter / Filter State
  const [filterMonth, setFilterMonth] = useState<number>(currentMonth);
  const [filterYear, setFilterYear] = useState<number>(currentYear);
  const [filterClassification, setFilterClassification] = useState<'all' | 'pokok' | 'tambahan'>('all');
  const [filterTaskStatus, setFilterTaskStatus] = useState<
    'all' | 'selesai' | 'dalam_proses' | 'perlu_tindak_lanjut'
  >('all');
  const [filterInventoryCondition, setFilterInventoryCondition] = useState<
    'all' | 'baik' | 'rusak_ringan' | 'rusak_berat'
  >('all');
  const [filterMemberType, setFilterMemberType] = useState<'all' | 'SISWA' | 'GURU' | 'STAFF'>('all');
  const [filterMemberStatus, setFilterMemberStatus] = useState<'all' | 'aktif' | 'nonaktif' | 'tamat'>('all');
  const [filterArchiveStatus, setFilterArchiveStatus] = useState<
    'all' | 'draft' | 'diajukan' | 'disetujui_kasubag' | 'disahkan_kepsek'
  >('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');

  // Print Presentation Options
  const placeName = [schoolConfig.kabupatenKota, schoolConfig.desaKecamatan].filter(Boolean)[0] || '';
  const defaultDocDate = `${placeName ? `${placeName}, ` : ''}${now.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })}`;
  const [docDate, setDocDate] = useState<string>(defaultDocDate);
  const [customDocNumber, setCustomDocNumber] = useState<string>('');
  const showLetterhead = printSettings.showKopSurat;
  const setShowLetterhead = (checked: boolean) => updatePrintSettings({ showKopSurat: checked });
  const showApprovalSheet = printSettings.showApprovalSheet;
  const setShowApprovalSheet = (checked: boolean) => updatePrintSettings({ showApprovalSheet: checked });

  const roleTasks = useMemo(
    () => tasks.filter(t => (t.role || '').toUpperCase() === effectiveRole),
    [tasks, effectiveRole]
  );

  const roleInventories = useMemo(
    () => inventories.filter(i => (i.role || '').toUpperCase() === effectiveRole),
    [inventories, effectiveRole]
  );

  const roleTupoksi = tupoksiDefinitions[effectiveRole] || {
    tupoksiList: [],
    tugasTambahanList: []
  };

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1, currentYear + 1]);
    roleTasks.forEach(t => {
      const m = String(t.date || '').match(/(20\d{2})/);
      if (m) years.add(Number(m[1]));
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [roleTasks, currentYear]);

  // Filtered Datasets per Report Kind (diurutkan tanggal 1 s.d. akhir bulan)
  const filteredMonthlyTasks = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    const list = roleTasks.filter(t => {
      if (!isTaskInMonth(t.date, filterMonth, filterYear)) return false;
      const cls = getTaskClassification(effectiveRole, t.category, t.taskType, customCategories);
      if (filterClassification !== 'all' && cls !== filterClassification) return false;
      if (filterTaskStatus !== 'all' && (t.status || '').toLowerCase() !== filterTaskStatus) return false;
      if (q) {
        const hay = `${t.title} ${t.description || ''} ${t.location || ''} ${t.petugas || ''} ${t.jenisSurat || ''} ${t.nomorSurat || ''} ${t.tanggalSurat || ''} ${t.penerimaSurat || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortTasksByDateAsc(list);
  }, [
    roleTasks,
    filterMonth,
    filterYear,
    effectiveRole,
    customCategories,
    filterClassification,
    filterTaskStatus,
    searchKeyword
  ]);

  const filteredAnnualTasks = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    const list = roleTasks.filter(t => {
      if (!isTaskInYear(t.date, filterYear)) return false;
      const cls = getTaskClassification(effectiveRole, t.category, t.taskType, customCategories);
      if (filterClassification !== 'all' && cls !== filterClassification) return false;
      if (filterTaskStatus !== 'all' && (t.status || '').toLowerCase() !== filterTaskStatus) return false;
      if (q) {
        const hay = `${t.title} ${t.description || ''} ${t.location || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortTasksByDateAsc(list);
  }, [
    roleTasks,
    filterYear,
    effectiveRole,
    customCategories,
    filterClassification,
    filterTaskStatus,
    searchKeyword
  ]);

  const annualMonthlyRecap = useMemo(() => {
    return MONTH_NAMES.map((monthName, idx) => {
      const mNum = idx + 1;
      const mTasks = filteredAnnualTasks.filter(t => isTaskInMonth(t.date, mNum, filterYear));
      const completed = mTasks.filter(t => t.status === 'selesai').length;
      const pokok = mTasks.filter(
        t => getTaskClassification(effectiveRole, t.category, t.taskType, customCategories) === 'pokok'
      ).length;
      const tambahan = mTasks.length - pokok;
      const pct = mTasks.length > 0 ? Math.round((completed / mTasks.length) * 100) : 0;
      return { monthName, total: mTasks.length, completed, pokok, tambahan, pct };
    });
  }, [filteredAnnualTasks, filterYear, effectiveRole, customCategories]);

  const filteredInventories = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return roleInventories.filter(item => {
      const condNorm = (item.kondisi || '').toLowerCase().replace(/\s+/g, '_');
      if (filterInventoryCondition !== 'all' && condNorm !== filterInventoryCondition) return false;
      if (q) {
        const hay = `${item.namaBarang} ${item.kodeBarang} ${item.lokasiPenyimpanan || ''} ${item.keterangan || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roleInventories, filterInventoryCondition, searchKeyword]);

  const libraryMemberRecap = useMemo(
    () => computeLibraryMemberRecap(libraryMembers || [], libraryMemberStats),
    [libraryMembers, libraryMemberStats]
  );

  const tuRecap = useMemo(() => {
    if (effectiveRole !== 'TU') return null;
    return computeMonthlyTuAdminRecap(
      tuAdminRecords,
      filterYear,
      selectedKind === 'monthly' ? filterMonth : undefined
    );
  }, [effectiveRole, tuAdminRecords, filterYear, selectedKind, filterMonth]);

  const monthlyBookAdditions = useMemo(() => {
    if (effectiveRole !== 'PERPUS' || selectedKind !== 'monthly') return null;
    return computeMonthlyBookAdditions(libraryBooks || [], filterYear, filterMonth);
  }, [effectiveRole, selectedKind, libraryBooks, filterYear, filterMonth]);

  const monthlyInventoryAdditions = useMemo(() => {
    if (selectedKind !== 'monthly') return null;
    return computeMonthlyInventoryAdditions(inventories || [], effectiveRole, filterYear, filterMonth);
  }, [selectedKind, inventories, effectiveRole, filterYear, filterMonth]);

  const isTaskBasedOtherDoc =
    otherDocKind === 'daily_journal' ||
    otherDocKind === 'tu_correspondence' ||
    otherDocKind === 'penjaga_security' ||
    otherDocKind === 'service_sanitation' ||
    otherDocKind === 'lab_k3';

  const filteredOtherRows = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();

    if (
      otherDocKind === 'daily_journal' ||
      otherDocKind === 'tu_correspondence' ||
      otherDocKind === 'penjaga_security' ||
      otherDocKind === 'service_sanitation' ||
      otherDocKind === 'lab_k3'
    ) {
      const categoryFilters: Record<string, string[] | null> = {
        daily_journal: null,
        tu_correspondence: [
          'surat_masuk',
          'surat_keluar',
          'kearsipan',
          'layanan_umum',
          'pelayanan_mutasi',
          'legalisir_dokumen',
          'pengarsipan_digital'
        ],
        penjaga_security: [
          'keamanan',
          'inspeksi_malam',
          'tanggap_darurat',
          'protokoler_tamu',
          'pengawasan_anak',
          'pengamanan_ujian',
          'koordinasi_keamanan',
          'penataan_parkir'
        ],
        service_sanitation: [
          'kebersihan_wc',
          'kebersihan_kantor',
          'kebersihan_halaman',
          'kebersihan_sampah',
          'sanitasi_disinfeksi',
          'perawatan_taman',
          'pemeliharaan_taman',
          'penyediaan_air',
          'drainase_saluran',
          'sterilisasi_ruang'
        ],
        lab_k3: [
          'persiapan_praktikum',
          'pemeliharaan_alat',
          'inventaris_bahan',
          'k3_laboratorium',
          'kalibrasi_presisi',
          'pengelolaan_limbah',
          'pembuatan_reagen',
          'perbaikan_alat',
          'jadwal_lab',
          'peragaan_sains',
          'penataan_spesimen'
        ]
      };
      const allowedCats = categoryFilters[otherDocKind];
      const list = roleTasks.filter(t => {
        if (allowedCats && !allowedCats.includes(String(t.category || ''))) return false;
        if (filterMonth === 0) {
          if (!isTaskInYear(t.date, filterYear)) return false;
        } else if (!isTaskInMonth(t.date, filterMonth, filterYear)) {
          return false;
        }
        if (filterTaskStatus !== 'all' && (t.status || '').toLowerCase() !== filterTaskStatus) return false;
        if (q) {
          const hay = `${t.title} ${t.description || ''} ${t.location || ''} ${t.petugas || ''} ${t.jenisSurat || ''} ${t.nomorSurat || ''} ${t.tanggalSurat || ''} ${t.penerimaSurat || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return sortTasksByDateAsc(list);
    }

    if (otherDocKind === 'library_members') {
      return (libraryMembers || []).filter(m => {
        const rawType = (m.tipeAnggota || 'SISWA').trim().toUpperCase();
        const normType = rawType.includes('GURU')
          ? 'GURU'
          : rawType.includes('STAF') || rawType.includes('TENDIK')
          ? 'STAFF'
          : 'SISWA';
        if (filterMemberType !== 'all' && normType !== filterMemberType) return false;

        const rawStatus = (m.status || 'aktif').trim().toLowerCase();
        const normStatus = rawStatus === 'alumni' ? 'tamat' : rawStatus;
        if (filterMemberStatus !== 'all' && normStatus !== filterMemberStatus) return false;

        if (q) {
          const hay = `${m.nomorAnggota || ''} ${m.nama || ''} ${m.kelasAtauJabatan || ''} ${m.nomorIdentitas || ''} ${m.keterangan || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    if (otherDocKind === 'berita_acara') {
      return (beritaAcaraHistory || []).filter(item => {
        if (!q) return true;
        return `${item.templateTitle || ''} ${item.nomorSurat || ''} ${item.ringkasan || ''} ${item.formValues?.pihakPertamaNama || ''} ${item.formValues?.pihakKeduaNama || ''}`
          .toLowerCase()
          .includes(q);
      });
    }

    if (otherDocKind === 'library_books') {
      return (libraryBooks || []).filter(book => {
        const condNorm = (book.kondisi || '').toLowerCase().replace(/\s+/g, '_');
        if (filterInventoryCondition !== 'all' && condNorm !== filterInventoryCondition) return false;
        if (q) {
          return `${book.judul} ${book.penulis} ${book.kodeBuku} ${book.lokasiRak}`
            .toLowerCase()
            .includes(q);
        }
        return true;
      });
    }

    if (otherDocKind === 'kpi_capaian') {
      const kpis = ROLE_OPERATIONAL_SPECS[effectiveRole]?.operationalKPIs || [];
      return kpis.filter(k => {
        if (!q) return true;
        return `${k.code} ${k.name} ${k.target} ${k.realization}`.toLowerCase().includes(q);
      });
    }

    if (otherDocKind === 'archive_register') {
      return (archives || []).filter(doc => {
        if ((doc.role || '').toUpperCase() !== effectiveRole) return false;
        if (filterArchiveStatus !== 'all' && doc.approvalStatus !== filterArchiveStatus) return false;
        if (q) {
          const hay = `${doc.regNumber} ${doc.title} ${doc.nomorSurat} ${doc.period} ${doc.operatorName || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    // tupoksi_list
    const combined = [
      ...(roleTupoksi.tupoksiList || []).map((text, idx) => ({
        id: `pokok-${idx}`,
        type: 'Tugas Pokok',
        text
      })),
      ...(roleTupoksi.tugasTambahanList || []).map((text, idx) => ({
        id: `tambahan-${idx}`,
        type: 'Tugas Tambahan',
        text
      }))
    ];
    return combined.filter(item => {
      if (filterClassification === 'pokok' && item.type !== 'Tugas Pokok') return false;
      if (filterClassification === 'tambahan' && item.type !== 'Tugas Tambahan') return false;
      if (q && !item.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [
    otherDocKind,
    roleTasks,
    filterMonth,
    filterYear,
    filterTaskStatus,
    searchKeyword,
    libraryMembers,
    filterMemberType,
    filterMemberStatus,
    beritaAcaraHistory,
    libraryBooks,
    filterInventoryCondition,
    effectiveRole,
    archives,
    filterArchiveStatus,
    roleTupoksi,
    filterClassification
  ]);

  const handleResetFilters = () => {
    setFilterMonth(currentMonth);
    setFilterYear(currentYear);
    setFilterClassification('all');
    setFilterTaskStatus('all');
    setFilterInventoryCondition('all');
    setFilterMemberType('all');
    setFilterMemberStatus('all');
    setFilterArchiveStatus('all');
    setSearchKeyword('');
    setCustomDocNumber('');
    setDocDate(defaultDocDate);
    setShowLetterhead(true);
    setShowApprovalSheet(true);
  };

  const handlePrintNow = () => {
    window.print();
  };

  const handleOpenA4Document = () => {
    if (!onOpenFullDocument) return;
    if (selectedKind === 'monthly') {
      const existing = monthlyReports.find(
        r => r.role === effectiveRole && r.month === filterMonth && r.year === filterYear
      );
      const data = existing || generateMonthlyReportFromTasks(effectiveRole, filterMonth, filterYear);
      onOpenFullDocument('monthly', data);
      return;
    }
    if (selectedKind === 'annual') {
      const existing = annualReports.find(
        r => r.role === effectiveRole && r.year === filterYear
      );
      const data = existing || generateAnnualReportFromMonthly(effectiveRole, filterYear);
      onOpenFullDocument('annual', data);
    }
  };

  const otherMetaSummary: Record<RoleType, string> = {
    PERPUS: 'Anggota · Buku · Jurnal · KPI',
    TU: 'Berita Acara · Agenda Surat · KPI',
    PENJAGA: 'Patroli Keamanan · Jurnal · KPI',
    SERVICE: 'Checklist Sanitasi · Jurnal · KPI',
    LAB_IPA: 'Log K3 & Praktikum · Jurnal · KPI'
  };

  const reportCards: Array<{
    id: ReportKind;
    title: string;
    subtitle: string;
    meta: string;
    icon: React.ElementType;
  }> = [
    {
      id: 'monthly',
      title: 'Laporan Bulanan',
      subtitle: 'Realisasi tugas pokok & tambahan per bulan',
      meta: `${MONTH_NAMES[filterMonth - 1]} ${filterYear} · ${filteredMonthlyTasks.length} tugas`,
      icon: Calendar
    },
    {
      id: 'annual',
      title: 'Laporan Tahunan',
      subtitle: 'Rekapitulasi kinerja 12 bulan & ketercapaian',
      meta: `Tahun ${filterYear} · ${filteredAnnualTasks.length} tugas`,
      icon: Award
    },
    {
      id: 'inventory',
      title: 'Laporan Inventaris',
      subtitle: 'Daftar sarpras, jumlah & kondisi barang',
      meta: `${ROLE_LABELS[effectiveRole]} · ${filteredInventories.length} item`,
      icon: Boxes
    },
    {
      id: 'other',
      title: 'Laporan Lainnya',
      subtitle: 'Dokumen khusus layanan, anggota, KPI & arsip',
      meta: otherMetaSummary[effectiveRole],
      icon: FileSpreadsheet
    }
  ];

  // Resolved Document Title, Number & Row Count for the Preview
  const activeDocumentTitle =
    selectedKind === 'monthly'
      ? `LAPORAN PELAKSANAAN TUGAS BULANAN ${ROLE_LABELS[effectiveRole].toUpperCase()}`
      : selectedKind === 'annual'
      ? `LAPORAN REKAPITULASI KINERJA TAHUNAN ${ROLE_LABELS[effectiveRole].toUpperCase()}`
      : selectedKind === 'inventory'
      ? `DAFTAR INVENTARIS SARANA PRASARANA (${ROLE_LABELS[effectiveRole].toUpperCase()})`
      : otherDocKind === 'daily_journal'
      ? `JURNAL KEGIATAN HARIAN ${ROLE_LABELS[effectiveRole].toUpperCase()}`
      : otherDocKind === 'library_members'
      ? 'DAFTAR INVENTARIS & REKAPITULASI ANGGOTA PERPUSTAKAAN'
      : otherDocKind === 'library_books'
      ? 'DAFTAR INVENTARIS KOLEKSI BUKU PERPUSTAKAAN'
      : otherDocKind === 'berita_acara'
      ? 'REKAPITULASI BERITA ACARA & PERSURATAN TATA USAHA'
      : otherDocKind === 'tu_correspondence'
      ? 'BUKU AGENDA PERSURATAN & KEARSIPAN TATA USAHA'
      : otherDocKind === 'penjaga_security'
      ? 'LOG PATROLI KEAMANAN, GERBANG & INSPEKSI MALAM'
      : otherDocKind === 'service_sanitation'
      ? 'CHECKLIST KEBERSIHAN, SANITASI & PEMELIHARAAN LINGKUNGAN'
      : otherDocKind === 'lab_k3'
      ? 'LOG PRAKTIKUM, KALIBRASI & KESELAMATAN K3 LABORATORIUM IPA'
      : otherDocKind === 'kpi_capaian'
      ? `REKAP INDIKATOR KINERJA UTAMA (KPI) ${ROLE_LABELS[effectiveRole].toUpperCase()}`
      : otherDocKind === 'archive_register'
      ? `REGISTER ARSIP DOKUMEN RESMI ${ROLE_LABELS[effectiveRole].toUpperCase()}`
      : `DAFTAR URAIAN TUGAS POKOK & TUGAS TAMBAHAN (${ROLE_LABELS[effectiveRole].toUpperCase()})`;

  const otherDocNumberCode: Record<OtherDocKind, string> = {
    daily_journal: 'JURNAL-OPS',
    tupoksi_list: 'TUPOKSI',
    kpi_capaian: 'REKAP-KPI',
    archive_register: 'REG-ARSIP',
    library_members: 'INV-ANGGOTA-PUS',
    library_books: 'INV-BUKU-PUS',
    berita_acara: 'REKAP-BA-TU',
    tu_correspondence: 'AGENDA-SURAT-TU',
    penjaga_security: 'LOG-PAM-SEK',
    service_sanitation: 'LOG-SANITASI',
    lab_k3: 'LOG-K3-LAB'
  };

  const defaultAutoNumber = formatFixedLetterNumber(
    '',
    toRomanMonthNumber(selectedKind === 'monthly' ? filterMonth : 12),
    getCurrentRunningYear()
  );

  const resolvedDocNumber = customDocNumber.trim() || defaultAutoNumber;

  const hasLibraryAggregateFallback =
    selectedKind === 'other' &&
    otherDocKind === 'library_members' &&
    filteredOtherRows.length === 0 &&
    !libraryMemberRecap.isEmpty &&
    filterMemberType === 'all' &&
    filterMemberStatus === 'all' &&
    !searchKeyword.trim();

  const activePreviewRowCount =
    selectedKind === 'monthly'
      ? filteredMonthlyTasks.length
      : selectedKind === 'annual'
      ? annualMonthlyRecap.length
      : selectedKind === 'inventory'
      ? filteredInventories.length
      : hasLibraryAggregateFallback
      ? 3
      : filteredOtherRows.length;

  const hasTuAdminDataForKind =
    (selectedKind === 'monthly' || selectedKind === 'annual') &&
    effectiveRole === 'TU' &&
    (tuRecap?.totalAllRecords || 0) > 0;

  const isPerpusMonthly = selectedKind === 'monthly' && effectiveRole === 'PERPUS';

  const isEmptyDataset = hasTuAdminDataForKind || isPerpusMonthly
    ? false
    : selectedKind === 'annual'
    ? filteredAnnualTasks.length === 0
    : hasLibraryAggregateFallback
    ? false
    : activePreviewRowCount === 0;

  return (
    <div className="space-y-5 print:space-y-0">
      {/* ================================================================= */}
      {/* 1. PAGE HEADER BAR (Hidden on Print)                              */}
      {/* ================================================================= */}
      <section className="no-print bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">Pusat Cetak</span>
            <span aria-hidden="true">·</span>
            <span>{ROLE_LABELS[effectiveRole]}</span>
            {(isAdminAuthenticated || isOfflineCacheMode || storageBackendInfo.fallbackActive || serverStorageMode === 'vercel-ephemeral') && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    isOfflineCacheMode || syncStatus === 'offline' || serverStorageMode === 'offline'
                      ? 'text-rose-700 font-medium'
                      : storageBackendInfo.fallbackActive || serverStorageMode === 'vercel-ephemeral'
                      ? 'text-amber-700 font-medium'
                      : 'text-emerald-700 font-medium'
                  }
                >
                  {syncStatus === 'saving'
                    ? 'Menyimpan...'
                    : isOfflineCacheMode || syncStatus === 'offline' || serverStorageMode === 'offline'
                    ? 'Mode Baca Offline (Cache)'
                    : storageBackendInfo.fallbackActive || serverStorageMode === 'vercel-ephemeral'
                    ? 'Penyimpanan Sementara (/tmp)'
                    : 'Data Tersinkronisasi'}
                </span>
              </>
            )}
          </div>
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
            Pusat Cetak Laporan & Dokumen Resmi
          </h1>
          <p className="text-xs text-slate-600">
            Pilih jenis laporan, sesuaikan filter periode atau status, tinjau pratinjau dokumen, lalu cetak langsung dalam format A4 rapi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsPrintSettingsOpen(true)}
            className="whitespace-nowrap shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer transition-colors"
            title="Atur kertas A4/F4, mode cetak, margin, dan pengesahan"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-700" />
            <span>Pengaturan Cetak</span>
          </button>
          {(selectedKind === 'monthly' || selectedKind === 'annual') && onOpenFullDocument && (
            <button
              type="button"
              onClick={handleOpenA4Document}
              className="whitespace-nowrap shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-600" />
              <span>Ekspor PDF / Word {printSettings.paperSize}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePrintNow}
            className="whitespace-nowrap shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition-colors"
          >
            <Printer className="w-4 h-4 text-amber-300" />
            <span>Cetak / Print</span>
          </button>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 2. REPORT TYPE SELECTION CARDS (Hidden on Print)                  */}
      {/* ================================================================= */}
      <section aria-label="Pilihan Jenis Laporan" className="no-print grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {reportCards.map(card => {
          const Icon = card.icon;
          const isSelected = selectedKind === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setSelectedKind(card.id)}
              aria-pressed={isSelected}
              className={`text-left rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'bg-white border-sky-600 ring-2 ring-sky-600/15'
                  : 'bg-white/95 border-slate-200 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isSelected ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap ${
                      isSelected ? 'text-sky-700' : 'text-slate-400'
                    }`}
                  >
                    {isSelected ? 'Dipilih' : 'Pilih'}
                  </span>
                </div>

                <div>
                  <h2 className="text-sm font-bold text-slate-900">{card.title}</h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{card.subtitle}</p>
                </div>
              </div>

              <p className="text-[11px] font-mono tabular-nums text-slate-500 pt-2 border-t border-slate-100 truncate">
                {card.meta}
              </p>
            </button>
          );
        })}
      </section>

      {/* ================================================================= */}
      {/* 3. PARAMETER/FILTER PANEL + LIVE PRINT PREVIEW SPLIT              */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start print:block print:m-0 print:p-0">
        {/* LEFT COLUMN: Filter & Parameter Settings (Hidden on Print) */}
        <aside className="no-print lg:col-span-4 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-sky-600" />
              <h2 className="text-sm font-bold text-slate-900">Pengaturan & Filter</h2>
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>

          {/* Sub-type selector for Laporan Lainnya */}
          {selectedKind === 'other' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Jenis Dokumen Tambahan
              </label>
              <select
                value={otherDocKind}
                onChange={e => setOtherDocKind(e.target.value as OtherDocKind)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              >
                {availableOtherDocOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Month & Year Period Selectors */}
          {(selectedKind === 'monthly' ||
            (selectedKind === 'other' && isTaskBasedOtherDoc)) && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Periode Bulan</label>
                <select
                  value={filterMonth}
                  onChange={e => setFilterMonth(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                >
                  {selectedKind === 'other' && <option value={0}>Semua Bulan</option>}
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Tahun</label>
                <select
                  value={filterYear}
                  onChange={e => setFilterYear(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                >
                  {availableYears.map(y => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {selectedKind === 'annual' && (
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Tahun Laporan</label>
              <select
                value={filterYear}
                onChange={e => setFilterYear(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              >
                {availableYears.map(y => (
                  <option key={y} value={y}>
                    Tahun {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Library Member Category & Status Filters */}
          {selectedKind === 'other' && otherDocKind === 'library_members' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Kategori Anggota</label>
                <select
                  value={filterMemberType}
                  onChange={e =>
                    setFilterMemberType(e.target.value as 'all' | 'SISWA' | 'GURU' | 'STAFF')
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                >
                  <option value="all">Semua Kategori</option>
                  <option value="SISWA">Siswa / Peserta Didik</option>
                  <option value="GURU">Guru / Pendidik</option>
                  <option value="STAFF">Staf / Tendik</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Status Keanggotaan</label>
                <select
                  value={filterMemberStatus}
                  onChange={e =>
                    setFilterMemberStatus(e.target.value as 'all' | 'aktif' | 'nonaktif' | 'tamat')
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                >
                  <option value="all">Semua Status</option>
                  <option value="aktif">Aktif</option>
                  <option value="nonaktif">Nonaktif</option>
                  <option value="tamat">Tamat / Alumni</option>
                </select>
              </div>
            </div>
          )}

          {/* Archive Status Filter */}
          {selectedKind === 'other' && otherDocKind === 'archive_register' && (
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Status Pengesahan Arsip</label>
              <select
                value={filterArchiveStatus}
                onChange={e =>
                  setFilterArchiveStatus(
                    e.target.value as
                      | 'all'
                      | 'draft'
                      | 'diajukan'
                      | 'disetujui_kasubag'
                      | 'disahkan_kepsek'
                  )
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              >
                <option value="all">Semua Status Arsip</option>
                <option value="disahkan_kepsek">Disahkan Kepala Sekolah</option>
                <option value="disetujui_kasubag">Disetujui Kasubag / Koordinator</option>
                <option value="diajukan">Diajukan</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          )}

          {/* Classification & Status Filters for Monthly / Annual / Tupoksi / Operational Logs */}
          {(selectedKind === 'monthly' ||
            selectedKind === 'annual' ||
            (selectedKind === 'other' && otherDocKind === 'tupoksi_list')) && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Kategori Klasifikasi Tugas
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'pokok', label: 'Pokok' },
                    { id: 'tambahan', label: 'Tambahan' }
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilterClassification(opt.id)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      filterClassification === opt.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(selectedKind === 'monthly' ||
            selectedKind === 'annual' ||
            (selectedKind === 'other' && isTaskBasedOtherDoc)) && (
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                Status Pelaksanaan
              </label>
              <select
                value={filterTaskStatus}
                onChange={e =>
                  setFilterTaskStatus(
                    e.target.value as 'all' | 'selesai' | 'dalam_proses' | 'perlu_tindak_lanjut'
                  )
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              >
                <option value="all">Semua Status</option>
                <option value="selesai">Selesai</option>
                <option value="dalam_proses">Dalam Proses</option>
                <option value="perlu_tindak_lanjut">Perlu Tindak Lanjut</option>
              </select>
            </div>
          )}

          {/* Inventory / Library Condition Filter */}
          {(selectedKind === 'inventory' ||
            (selectedKind === 'other' && otherDocKind === 'library_books')) && (
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                Filter Kondisi Barang
              </label>
              <select
                value={filterInventoryCondition}
                onChange={e =>
                  setFilterInventoryCondition(
                    e.target.value as 'all' | 'baik' | 'rusak_ringan' | 'rusak_berat'
                  )
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              >
                <option value="all">Semua Kondisi</option>
                <option value="baik">Baik</option>
                <option value="rusak_ringan">Rusak Ringan</option>
                <option value="rusak_berat">Rusak Berat</option>
              </select>
            </div>
          )}

          {/* Quick Keyword Filter */}
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700">
              Filter Kata Kunci
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchKeyword}
                onChange={e => setSearchKeyword(e.target.value)}
                placeholder="Cari uraian, nama barang, lokasi..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          {/* Document Number & Date */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <FixedLetterNumberInput
              compact
              value={resolvedDocNumber}
              onChange={val => setCustomDocNumber(val)}
              label="Nomor Dokumen / Surat"
            />

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                Tempat & Tanggal Pengesahan
              </label>
              <input
                type="text"
                value={docDate}
                onChange={e => setDocDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLetterhead}
                  onChange={e => setShowLetterhead(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Sertakan Kop Surat Resmi Sekolah</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showApprovalSheet}
                  onChange={e => setShowApprovalSheet(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Sertakan Lembar Pengesahan TTD</span>
              </label>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Kertas &amp; Kepadatan</span>
                <button
                  type="button"
                  onClick={() => setIsPrintSettingsOpen(true)}
                  className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  Ubah Lengkap
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updatePrintSettings({ paperSize: 'A4' })}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                    printSettings.paperSize === 'A4'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Kertas A4
                </button>
                <button
                  type="button"
                  onClick={() => updatePrintSettings({ paperSize: 'F4' })}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                    printSettings.paperSize === 'F4'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  F4 Full Kertas
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handlePrintNow}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Laporan Sekarang</span>
            </button>
          </div>
        </aside>

        {/* RIGHT COLUMN: Live Compact Preview & Clean Printable Area */}
        <section
          aria-label="Pratinjau Dokumen Cetak"
          className="lg:col-span-8 print-page-container print:w-full print:m-0 print:p-0"
        >
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-7 shadow-xs print:border-0 print:shadow-none print:rounded-none print:p-0">
            {/* Preview Toolbar Bar (Hidden on Print) */}
            <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-200">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <FileText className="w-4 h-4 text-sky-600" />
                <span className="font-bold text-slate-900">Pratinjau Cetak</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-mono">{activePreviewRowCount} baris</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  {printSettings.paperSize === 'F4' ? 'F4 Full' : 'A4'} ·{' '}
                  {printSettings.orientation === 'portrait' ? 'Potret' : 'Lanskap'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPrintSettingsOpen(true)}
                  className="whitespace-nowrap shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-sky-700" />
                  <span>Pengaturan Cetak</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintNow}
                  className="whitespace-nowrap shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-300" />
                  <span>Cetak</span>
                </button>
              </div>
            </div>

            {/* PRINTABLE REPORT DOCUMENT SHEET */}
            <div className="print-page text-slate-900 space-y-5 print:space-y-3">
              {showLetterhead && <KopSurat config={schoolConfig} isPrintVersion={true} />}

              {/* Document Title & Metadata */}
              <div className="text-center space-y-1 border-b border-slate-300 print:border-black pb-3">
                <h2 className="text-sm sm:text-base font-extrabold tracking-wide text-slate-950 uppercase">
                  {activeDocumentTitle}
                </h2>
                <p className="text-xs font-mono text-slate-700 print:text-black">
                  Nomor: {resolvedDocNumber}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-600 print:text-black pt-0.5">
                  <span>Bidang: {ROLE_LABELS[effectiveRole]}</span>
                  <span>·</span>
                  <span>
                    Periode:{' '}
                    {selectedKind === 'monthly'
                      ? `${MONTH_NAMES[filterMonth - 1]} ${filterYear}`
                      : selectedKind === 'annual'
                      ? `Tahun ${filterYear}`
                      : selectedKind === 'other' && isTaskBasedOtherDoc
                      ? filterMonth === 0
                        ? `Tahun ${filterYear}`
                        : `${MONTH_NAMES[filterMonth - 1]} ${filterYear}`
                      : `Per ${docDate}`}
                  </span>
                </div>
              </div>

              {/* Compact Tabular Summary */}
              {selectedKind === 'monthly' && (
                <div className="grid grid-cols-3 border border-slate-300 print:border-black divide-x divide-slate-300 print:divide-black text-center text-xs">
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Total Tugas</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {filteredMonthlyTasks.length}
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Tugas Selesai</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {filteredMonthlyTasks.filter(t => t.status === 'selesai').length}
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Capaian</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {filteredMonthlyTasks.length > 0
                        ? `${Math.round(
                            (filteredMonthlyTasks.filter(t => t.status === 'selesai').length /
                              filteredMonthlyTasks.length) *
                              100
                          )}%`
                        : '0%'}
                    </p>
                  </div>
                </div>
              )}

              {selectedKind === 'annual' && (
                <div className="grid grid-cols-3 border border-slate-300 print:border-black divide-x divide-slate-300 print:divide-black text-center text-xs">
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">
                      Total Kegiatan ({filterYear})
                    </p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {filteredAnnualTasks.length}
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Terealisasi Selesai</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {filteredAnnualTasks.filter(t => t.status === 'selesai').length}
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Rata-rata Capaian</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {filteredAnnualTasks.length > 0
                        ? `${Math.round(
                            (filteredAnnualTasks.filter(t => t.status === 'selesai').length /
                              filteredAnnualTasks.length) *
                              100
                          )}%`
                        : '0%'}
                    </p>
                  </div>
                </div>
              )}

              {selectedKind === 'inventory' && (
                <div className="grid grid-cols-3 border border-slate-300 print:border-black divide-x divide-slate-300 print:divide-black text-center text-xs">
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Jenis Barang</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {filteredInventories.length}
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Total Unit</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {filteredInventories.reduce((acc, i) => acc + (Number(i.jumlah) || 0), 0)}
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Kondisi Baik</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {
                        filteredInventories.filter(
                          i => (i.kondisi || '').toLowerCase() === 'baik'
                        ).length
                      }
                    </p>
                  </div>
                </div>
              )}

              {selectedKind === 'other' && otherDocKind === 'library_members' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-300 print:border-black divide-y sm:divide-y-0 sm:divide-x divide-slate-300 print:divide-black text-center text-xs">
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Siswa (L / P)</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {libraryMemberRecap.totalSiswa}{' '}
                      <span className="text-[11px] font-normal text-slate-600 print:text-black">
                        ({libraryMemberRecap.siswaLaki}/{libraryMemberRecap.siswaPerempuan})
                      </span>
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Guru / Pendidik</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {libraryMemberRecap.totalGuru}{' '}
                      <span className="text-[11px] font-normal text-slate-600 print:text-black">
                        ({libraryMemberRecap.guruLaki}/{libraryMemberRecap.guruPerempuan})
                      </span>
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Staf / Tendik</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {libraryMemberRecap.totalStaff}{' '}
                      <span className="text-[11px] font-normal text-slate-600 print:text-black">
                        ({libraryMemberRecap.staffLaki}/{libraryMemberRecap.staffPerempuan})
                      </span>
                    </p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500 print:text-black">Total Anggota Aktif</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-950">
                      {libraryMemberRecap.grandTotal}
                    </p>
                  </div>
                </div>
              )}

              {/* Empty State (Visible on Screen when 0 matching records) */}
              {isEmptyDataset ? (
                <div className="py-10 px-4 text-center border border-dashed border-slate-300 rounded-xl space-y-2.5">
                  <p className="text-sm font-bold text-slate-800">
                    Tidak ada data yang sesuai dengan filter saat ini
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Coba ubah periode bulan/tahun, status pelaksanaan, atau hapus kata kunci pencarian pada panel pengaturan.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Filter</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto print:overflow-visible">
                  {/* TABLE 1: MONTHLY REPORT */}
                  {selectedKind === 'monthly' && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left whitespace-nowrap">
                            Tanggal
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Uraian Tugas / Kegiatan
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Pelaksana / Penerima Surat
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Klasifikasi
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Lokasi
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMonthlyTasks.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="border border-slate-300 print:border-black px-3 py-4 text-center text-slate-500 italic">
                              Belum ada data rincian tugas operasional tercatat pada bulan {MONTH_NAMES[filterMonth - 1]} {filterYear}.
                            </td>
                          </tr>
                        ) : (
                          filteredMonthlyTasks.map((task, idx) => {
                            const cls = getTaskClassification(
                              effectiveRole,
                              task.category,
                              task.taskType,
                              customCategories
                            );
                            const isExternal = isExternalOrOtherTask(task.category);
                            return (
                              <tr key={task.id} className="hover:bg-slate-50/70">
                                <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                                  {isExternal ? formatIndonesianDate(task.date) : formatDateShort(task.date)}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                  <p className="font-semibold text-slate-900 print:text-black">
                                    {task.title}
                                  </p>
                                  {(task.jenisSurat || task.nomorSurat || task.tanggalSurat || task.penerimaSurat) && (
                                    <p className="text-[10.5px] font-semibold text-indigo-900 print:text-black mt-0.5">
                                      {[
                                        task.jenisSurat ? `Jenis Surat: ${task.jenisSurat}` : '',
                                        task.nomorSurat ? `No. Surat: ${task.nomorSurat}` : '',
                                        task.tanggalSurat ? `Tgl Surat: ${formatIndonesianDate(task.tanggalSurat)}` : '',
                                        task.penerimaSurat ? `Penerima Surat: ${task.penerimaSurat}` : ''
                                      ].filter(Boolean).join(' · ')}
                                    </p>
                                  )}
                                  {!isExternal && task.description && (
                                    <p className="text-[11px] text-slate-600 print:text-black mt-0.5">
                                      {task.description}
                                    </p>
                                  )}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                  <span className="font-medium text-slate-900 print:text-black block">
                                    {task.petugas || '-'}
                                  </span>
                                  {task.penerimaSurat && (
                                    <span className="text-[10px] text-slate-600 print:text-black block">
                                      Penerima Surat: {task.penerimaSurat}
                                    </span>
                                  )}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 whitespace-nowrap">
                                  {isExternal
                                    ? 'Dinas Luar / Lainnya'
                                    : `${cls === 'pokok' ? 'Tugas Pokok' : 'Tugas Tambahan'} (${getCategoryLabel(task.category, effectiveRole)})`}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                  {task.location || '-'}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center font-semibold whitespace-nowrap">
                                  {isExternal ? '-' : formatStatusLabel(task.status)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  )}

                  {selectedKind === 'monthly' && effectiveRole === 'PERPUS' && monthlyBookAdditions && (
                    <div className="mt-5 pt-3 border-t border-slate-300 print:border-black space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase text-slate-900 print:text-black">
                          PENAMBAHAN BUKU PERPUSTAKAAN BULAN {MONTH_NAMES[filterMonth - 1].toUpperCase()} {filterYear}
                        </h4>
                        <span className="text-[11px] font-mono tabular-nums text-slate-600 print:text-black">
                          {monthlyBookAdditions.judulCount > 0
                            ? `${monthlyBookAdditions.judulCount} Judul · ${monthlyBookAdditions.eksemplarCount} Eksemplar`
                            : '0 Penambahan Buku'}
                        </span>
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                            <th className="border border-slate-300 print:border-black px-2 py-1.5 text-center w-10">No</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left">Judul Bahan Pustaka</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left">Pengarang / Penerbit</th>
                            <th className="border border-slate-300 print:border-black px-2 py-1.5 text-center">Kelas</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left">DDC &amp; Kategori</th>
                            <th className="border border-slate-300 print:border-black px-2 py-1.5 text-center">Tgl Masuk</th>
                            <th className="border border-slate-300 print:border-black px-2 py-1.5 text-center">Jumlah</th>
                          </tr>
                        </thead>
                        <tbody>
                          {monthlyBookAdditions.books.length > 0 ? (
                            monthlyBookAdditions.books.map((b, idx) => (
                              <tr key={b.id || idx}>
                                <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold text-slate-900 print:text-black">
                                  {b.judul}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                  {b.pengarang || b.penulis || '-'} {b.penerbit ? `(${b.penerbit})` : ''}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center">
                                  {b.kelas || '-'}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                  <span className="font-mono text-[11px]">{b.ddcKlasifikasi || b.ddc || '-'}</span> ·{' '}
                                  <span>{b.statusBuku || b.kategori || 'Buku Teks'}</span>
                                </td>
                                <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                                  {b.tanggalMasuk || '-'}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-bold font-mono tabular-nums">
                                  {b.jumlah || 1} eks
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={7} className="border border-slate-300 print:border-black px-3 py-2.5 text-center italic text-slate-600 print:text-black">
                                Tidak ada penambahan buku pada bulan {MONTH_NAMES[filterMonth - 1]} {filterYear}.
                              </td>
                            </tr>
                          )}
                        </tbody>
                        {monthlyBookAdditions.books.length > 0 && (
                          <tfoot>
                            <tr className="bg-slate-100 print:bg-slate-200 font-bold text-slate-900">
                              <td colSpan={6} className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right uppercase text-[11px]">
                                Total Penambahan Buku Bulan Ini:
                              </td>
                              <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                                {monthlyBookAdditions.eksemplarCount} eks
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  )}

                  {selectedKind === 'monthly' && effectiveRole === 'TU' && tuRecap && tuRecap.totalAllRecords > 0 && (
                    <TuAdminReportSection
                      recap={tuRecap}
                      periodLabel={`${MONTH_NAMES[filterMonth - 1]} ${filterYear}`}
                      variant="print"
                      sectionPrefix="IV."
                    />
                  )}

                  {selectedKind === 'monthly' && monthlyInventoryAdditions && monthlyInventoryAdditions.items.length > 0 && (
                    <div className="mt-5 pt-3 border-t border-slate-300 print:border-black space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase text-slate-900 print:text-black">
                          PENAMBAHAN SARPRAS MASUK BULAN {MONTH_NAMES[filterMonth - 1].toUpperCase()} {filterYear}
                        </h4>
                        <span className="text-[11px] font-mono tabular-nums text-slate-700 print:text-black font-semibold">
                          {monthlyInventoryAdditions.itemCount} Jenis · {monthlyInventoryAdditions.totalUnits} Unit Masuk
                        </span>
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                            <th className="border border-slate-300 print:border-black px-2 py-1.5 text-center w-10">No</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left whitespace-nowrap">Kode Barang</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left">Nama Sarpras / Alat</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center whitespace-nowrap">Tgl/Bln/Thn Masuk</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right">Jumlah</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center">Kondisi</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left">Lokasi / Ruang</th>
                          </tr>
                        </thead>
                        <tbody>
                          {monthlyInventoryAdditions.items.map((item, idx) => (
                            <tr key={item.id || idx}>
                              <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">{idx + 1}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">{item.kodeBarang || '-'}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">{item.namaBarang}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center font-mono tabular-nums whitespace-nowrap">{formatInventoryDateDisplay(item)}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{item.jumlah} {item.satuan || 'Unit'}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center whitespace-nowrap">{item.kondisi}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5">{item.lokasiPenyimpanan || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {selectedKind === 'monthly' && (
                    <div className="mt-5 pt-3 border-t border-slate-300 print:border-black space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase text-slate-900 print:text-black">
                          DAFTAR SARPRAS KESELURUHAN ({ROLE_LABELS[effectiveRole].toUpperCase()})
                        </h4>
                        <span className="text-[11px] font-mono tabular-nums text-slate-600 print:text-black">
                          {roleInventories.length} Item Terdaftar
                        </span>
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                            <th className="border border-slate-300 print:border-black px-2 py-1.5 text-center w-10">No</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left whitespace-nowrap">Kode Barang</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left">Nama Sarpras / Alat</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center whitespace-nowrap">Tgl/Bln/Thn</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right">Jumlah</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center">Kondisi</th>
                            <th className="border border-slate-300 print:border-black px-2.5 py-1.5 text-left">Lokasi / Ruang</th>
                          </tr>
                        </thead>
                        <tbody>
                          {roleInventories.length > 0 ? (
                            roleInventories.map((item, idx) => (
                              <tr key={item.id || idx}>
                                <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">{idx + 1}</td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">{item.kodeBarang || '-'}</td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">{item.namaBarang}</td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center font-mono tabular-nums whitespace-nowrap">{formatInventoryDateDisplay(item)}</td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{item.jumlah} {item.satuan || 'Unit'}</td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center whitespace-nowrap">{item.kondisi}</td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5">{item.lokasiPenyimpanan || '-'}</td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={7} className="border border-slate-300 print:border-black px-3 py-2.5 text-center italic text-slate-600 print:text-black">
                                Belum ada data sarpras tercatat pada unit layanan ini.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* TABLE 2: ANNUAL REPORT (12-Month Breakdown) */}
                  {selectedKind === 'annual' && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Bulan
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                            Tugas Pokok
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                            Tugas Tambahan
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                            Total Kegiatan
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                            Selesai
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                            Capaian (%)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {annualMonthlyRecap.map((row, idx) => (
                          <tr key={row.monthName} className="hover:bg-slate-50/70">
                            <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">
                              {row.monthName} {filterYear}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {row.pokok}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {row.tambahan}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold">
                              {row.total}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {row.completed}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums font-bold">
                              {row.pct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {selectedKind === 'annual' && effectiveRole === 'TU' && tuRecap && tuRecap.totalAllRecords > 0 && (
                    <TuAdminReportSection
                      recap={tuRecap}
                      periodLabel={`Tahun ${filterYear}`}
                      variant="print"
                      sectionPrefix="IV."
                    />
                  )}

                  {/* TABLE 3: INVENTORY REPORT */}
                  {selectedKind === 'inventory' && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left whitespace-nowrap">
                            Kode Barang
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Nama Sarpras / Alat
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                            Jumlah
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center">
                            Kondisi
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Lokasi / Ruang
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center whitespace-nowrap">
                            Tgl / Bln / Thn
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Keterangan
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredInventories.map((item, idx) => (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                              {item.kodeBarang || '-'}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">
                              {item.namaBarang}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                              {item.jumlah} {item.satuan || 'unit'}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center whitespace-nowrap">
                              {formatStatusLabel(item.kondisi)}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              {item.lokasiPenyimpanan || '-'}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center font-mono tabular-nums whitespace-nowrap">
                              {formatInventoryDateDisplay(item)}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              {item.keterangan || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {/* TABLE 4: OTHER REPORTS */}
                  {selectedKind === 'other' && isTaskBasedOtherDoc && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Tanggal
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Waktu
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Kategori &amp; Uraian Kegiatan
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Pelaksana / Penerima Surat
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Lokasi
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(filteredOtherRows as any[]).map((task, idx) => {
                          const isExternal = isExternalOrOtherTask(task.category);
                          return (
                            <tr key={task.id}>
                              <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                                {isExternal ? formatIndonesianDate(task.date) : formatDateShort(task.date)}
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                                {isExternal
                                  ? '-'
                                  : task.timeStart
                                    ? `${task.timeStart}${task.timeEnd ? ` - ${task.timeEnd}` : ''}`
                                    : '-'}
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                <p className="font-semibold">{task.title}</p>
                                {(task.jenisSurat || task.nomorSurat || task.tanggalSurat || task.penerimaSurat) && (
                                  <p className="text-[10.5px] font-semibold text-indigo-900 print:text-black mt-0.5">
                                    {[
                                      task.jenisSurat ? `Jenis Surat: ${task.jenisSurat}` : '',
                                      task.nomorSurat ? `No. Surat: ${task.nomorSurat}` : '',
                                      task.tanggalSurat ? `Tgl Surat: ${formatIndonesianDate(task.tanggalSurat)}` : '',
                                      task.penerimaSurat ? `Penerima Surat: ${task.penerimaSurat}` : ''
                                    ].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                                {!isExternal && (
                                  <p className="text-[11px] text-slate-500 print:text-black">
                                    {getCategoryLabel(task.category, effectiveRole)}
                                  </p>
                                )}
                                {!isExternal && task.description && (
                                  <p className="text-[11px] text-slate-600 print:text-black mt-0.5">
                                    {task.description}
                                  </p>
                                )}
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-medium">
                                <span className="block">{task.petugas || '-'}</span>
                                {task.penerimaSurat && (
                                  <span className="text-[10px] text-slate-600 print:text-black block">
                                    Penerima Surat: {task.penerimaSurat}
                                  </span>
                                )}
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                {task.location || '-'}
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center whitespace-nowrap">
                                {isExternal ? '-' : formatStatusLabel(task.status)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}

                  {selectedKind === 'other' && otherDocKind === 'library_members' && (
                    <div className="space-y-4">
                      {hasLibraryAggregateFallback ? (
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                              <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                                No
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                                Kategori Keanggotaan
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                                Laki-laki (L)
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                                Perempuan (P)
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                                Jumlah Total
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">1</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">Siswa / Peserta Didik</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">{libraryMemberRecap.siswaLaki}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">{libraryMemberRecap.siswaPerempuan}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums font-bold">{libraryMemberRecap.totalSiswa}</td>
                            </tr>
                            <tr>
                              <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">2</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">Guru / Pendidik</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">{libraryMemberRecap.guruLaki}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">{libraryMemberRecap.guruPerempuan}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums font-bold">{libraryMemberRecap.totalGuru}</td>
                            </tr>
                            <tr>
                              <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">3</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">Staf / Tenaga Kependidikan</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">{libraryMemberRecap.staffLaki}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">{libraryMemberRecap.staffPerempuan}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums font-bold">{libraryMemberRecap.totalStaff}</td>
                            </tr>
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 print:bg-slate-100 font-bold">
                              <td colSpan={2} className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                                TOTAL ANGGOTA AKTIF
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-2 text-right font-mono tabular-nums">{libraryMemberRecap.totalLaki}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-2 text-right font-mono tabular-nums">{libraryMemberRecap.totalPerempuan}</td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-2 text-right font-mono tabular-nums">{libraryMemberRecap.grandTotal}</td>
                            </tr>
                          </tfoot>
                        </table>
                      ) : (
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                              <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                                No
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left whitespace-nowrap">
                                No. Anggota
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                                Nama Lengkap
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center">
                                L/P
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                                Kategori &amp; Kelas/Jabatan
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                                Tgl Daftar
                              </th>
                              <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center">
                                Status
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {(filteredOtherRows as any[]).map((member, idx) => (
                              <tr key={member.id || idx}>
                                <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                                  {member.nomorAnggota || '-'}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                  <p className="font-semibold">{member.nama}</p>
                                  {member.nomorIdentitas && (
                                    <p className="text-[11px] font-mono text-slate-500 print:text-black">
                                      ID: {member.nomorIdentitas}
                                    </p>
                                  )}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center font-mono">
                                  {member.jenisKelamin || '-'}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                  <span className="font-semibold uppercase">
                                    {member.tipeAnggota || 'SISWA'}
                                  </span>
                                  {member.kelasAtauJabatan ? ` — ${member.kelasAtauJabatan}` : ''}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                                  {formatDateShort(member.tanggalTerdaftar || member.tanggalBergabung)}
                                </td>
                                <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center capitalize whitespace-nowrap">
                                  {member.status || 'aktif'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}

                  {selectedKind === 'other' && otherDocKind === 'tupoksi_list' && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left w-36">
                            Jenis Tugas
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Uraian Tugas Pokok &amp; Tugas Tambahan
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(filteredOtherRows as Array<{ id: string; type: string; text: string }>).map(
                          (item, idx) => (
                            <tr key={item.id}>
                              <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold whitespace-nowrap">
                                {item.type}
                              </td>
                              <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                                {item.text}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  )}

                  {selectedKind === 'other' && otherDocKind === 'kpi_capaian' && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left whitespace-nowrap">
                            Kode KPI
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Indikator Kinerja Layanan
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Target
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Realisasi
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(filteredOtherRows as any[]).map((kpi, idx) => (
                          <tr key={kpi.code || idx}>
                            <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono whitespace-nowrap">
                              {kpi.code}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">
                              {kpi.name}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              {kpi.target}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              {kpi.realization}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center font-semibold whitespace-nowrap">
                              {kpi.status === 'tercapai' ? 'Tercapai' : 'Dalam Proses'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {selectedKind === 'other' && otherDocKind === 'archive_register' && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left whitespace-nowrap">
                            No. Registrasi
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Nomor Surat &amp; Judul Arsip
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Periode
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Tgl Arsip
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(filteredOtherRows as any[]).map((doc, idx) => (
                          <tr key={doc.id || idx}>
                            <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono whitespace-nowrap">
                              {doc.regNumber || '-'}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              <p className="font-semibold">{doc.title}</p>
                              <p className="text-[11px] font-mono text-slate-600 print:text-black">
                                {doc.nomorSurat || '-'}
                              </p>
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              {doc.period || '-'}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                              {formatDateShort(doc.dateArchived)}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center whitespace-nowrap">
                              {doc.approvalStatus === 'disahkan_kepsek'
                                ? 'Disahkan Kepsek'
                                : doc.approvalStatus === 'disetujui_kasubag'
                                ? 'Disetujui Kasubag'
                                : doc.approvalStatus === 'diajukan'
                                ? 'Diajukan'
                                : 'Draft'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {selectedKind === 'other' && otherDocKind === 'berita_acara' && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Nomor Surat
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Judul Naskah / Berita Acara
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Tanggal
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Para Pihak
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(filteredOtherRows as any[]).map((item, idx) => (
                          <tr key={item.id || idx}>
                            <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono">
                              {item.nomorSurat || '-'}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-semibold">
                              {item.templateTitle || 'Berita Acara TU'}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                              {formatDateShort(item.tanggalSurat || item.createdAt)}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              {[item.formValues?.pihakPertamaNama, item.formValues?.pihakKeduaNama]
                                .filter(Boolean)
                                .join(' / ') ||
                                item.ringkasan ||
                                '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {selectedKind === 'other' && otherDocKind === 'library_books' && (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 print:bg-slate-200 text-slate-900">
                          <th className="border border-slate-300 print:border-black px-2 py-2 text-center w-10">
                            No
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left whitespace-nowrap">
                            Kode Buku
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Judul &amp; Penulis
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-right">
                            Eks.
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-center">
                            Kondisi
                          </th>
                          <th className="border border-slate-300 print:border-black px-2.5 py-2 text-left">
                            Rak
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(filteredOtherRows as any[]).map((book, idx) => (
                          <tr key={book.id || idx}>
                            <td className="border border-slate-300 print:border-black px-2 py-1.5 text-center font-mono tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 font-mono tabular-nums">
                              {book.kodeBuku || '-'}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              <p className="font-semibold">{book.judul}</p>
                              <p className="text-[11px] text-slate-600 print:text-black">
                                {book.penulis} ({book.tahunTerbit})
                              </p>
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {book.jumlah}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5 text-center">
                              {formatStatusLabel(book.kondisi)}
                            </td>
                            <td className="border border-slate-300 print:border-black px-2.5 py-1.5">
                              {book.lokasiRak || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* Official Approval Sheet */}
              {showApprovalSheet && (
                <div className="print-keep-together pt-3">
                  <OfficialApprovalSheet
                    config={schoolConfig}
                    role={effectiveRole}
                    manualDate={docDate}
                    onDateChange={val => setDocDate(val)}
                    isPrintVersion={true}
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
