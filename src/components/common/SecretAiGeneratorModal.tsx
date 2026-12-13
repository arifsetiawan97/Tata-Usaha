import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { RoleType, TaskCategory, TaskLog, TuAdminRecord } from '../../types';
import { 
  Lock, 
  Unlock, 
  Sparkles, 
  ShieldAlert, 
  CheckCircle2, 
  Clock, 
  Calendar, 
  Play, 
  RefreshCw, 
  FileText, 
  Check, 
  Plus, 
  Trash2, 
  Settings2, 
  AlertCircle, 
  X, 
  Shuffle, 
  Building2, 
  Shield, 
  BookOpen, 
  FlaskConical,
  Info,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  Ban,
  CalendarDays,
  SlidersHorizontal,
  Copy,
  Users,
  Mail
} from 'lucide-react';
import { 
  buildMonthCalendarDays, 
  checkIndonesianHoliday, 
  DayCalendarInfo 
} from '../../utils/holidayHelper';
import { 
  isExternalOrOtherTask,
  getWorkplaceLocationOptions,
  getExternalLocationOptions
} from '../../utils/taskClassification';
import {
  randomizeTaskTimeWindow,
  previewRandomizedTimes,
  TimeRandomMode
} from '../../utils/timeRandomizer';
import {
  FIXED_CLASSIFICATION_CODE,
  FIXED_SCHOOL_LETTER_NAME,
  toRomanMonthNumber,
  incrementLetterSequence,
  buildSequentialFixedLetterNumber,
  suggestNextOutgoingSequence
} from '../../utils/letterNumberHelper';

interface SecretAiGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultRole?: RoleType;
  onOpenReport?: (month: number, year: number, role: RoleType) => void;
}

export type ScheduleMode = 'every_workday' | 'specific_days' | 'weekly_rotation' | 'specific_dates' | 'specific_weeks';

export interface EditableTaskTemplate {
  id: string;
  enabled: boolean;
  title: string;
  description?: string;
  taskType: 'pokok' | 'tambahan';
  category: TaskCategory;
  location: string;
  volumeUnit: string;
  // Waktu dasar & Pengacakan
  baseTimeStart: string; // HH:MM
  baseTimeEnd: string;   // HH:MM
  isTimeRandomized: boolean; // acak otomatis
  jitterMinutes: number; // toleransi acak (+/- menit)
  timeRandomMode?: TimeRandomMode; // 'around' (sekitar jam dasar ± mnt) | 'within' (tetap di dalam rentang jam)
  // Pengaturan Jadwal Hari Kerja Mingguan / Tanggal / Minggu
  scheduleMode: ScheduleMode;
  specificDays?: number[]; // 1: Sen, 2: Sel, 3: Rab, 4: Kam, 5: Jum, 6: Sab
  weeklyRotation?: Record<number, number[]>; // weekNumber (1..5) -> array of dayOfWeek (1..6)
  specificDates?: number[]; // tanggal spesifik dlm bulan (1..31), misal [25, 26]
  specificWeeks?: number[]; // minggu ke- (1..5), misal [1, 2]
  overrideDay?: boolean; // jika true, menggantikan tugas rutin di tanggal tersebut (mis. Dinas Luar seharian)
  executorName?: string; // Nama pelaksana / pembuat surat tugas
  jenisSurat?: string; // Surat Tugas, Surat Izin, atau Surat Lainnya
  penerimaSurat?: string; // Penerima surat (atas nama)
  notes?: string;
  letterBatchMeta?: {
    jenisAgendaSurat: 'masuk' | 'keluar';
    taskType: 'pokok' | 'tambahan';
    startSequence: string;
    sequenceOffset: number;
    manualNomorSurat?: string;
    nomorAgenda?: string;
    asalAtauTujuan: string;
    perihal: string;
    disposisi?: string;
  };
}

interface TuLetterRowDraft {
  nomorSuratManual: string;
  asalAtauTujuan: string;
  perihal: string;
  disposisi: string;
  executorName: string;
}

interface TuLetterBatchGroup {
  id: string;
  jenisAgendaSurat: 'keluar' | 'masuk';
  taskType: 'pokok' | 'tambahan';
  dayOfMonth: number;
  count: number;
  startSequence: string;
  defaultAsalAtauTujuan: string;
  defaultPerihal: string;
  rows: TuLetterRowDraft[];
}

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DAY_LABELS = [
  { day: 1, name: 'Senin', short: 'Sen' },
  { day: 2, name: 'Selasa', short: 'Sel' },
  { day: 3, name: 'Rabu', short: 'Rab' },
  { day: 4, name: 'Kamis', short: 'Kam' },
  { day: 5, name: 'Jumat', short: 'Jum' },
  { day: 6, name: 'Sabtu', short: 'Sab' }
];

// Presets bawaan per role dengan dukungan penjadwalan mingguan berjenjang
const DEFAULT_TEMPLATES_BY_ROLE: Record<RoleType, EditableTaskTemplate[]> = {
  PENJAGA: [
    {
      id: 'pj-1',
      enabled: true,
      title: 'Membuka pintu gerbang utama dan seluruh akses sekolah',
      taskType: 'pokok',
      category: 'keamanan',
      location: 'Gerbang Utama & Gedung Satdik',
      volumeUnit: '4 pintu gedung/kelas',
      baseTimeStart: '07:00',
      baseTimeEnd: '07:15',
      isTimeRandomized: true,
      jitterMinutes: 8,
      scheduleMode: 'every_workday',
      notes: 'Pintu gerbang dan seluruh akses ruang belajar dibuka tepat waktu sebelum jam masuk siswa.'
    },
    {
      id: 'pj-2',
      enabled: true,
      title: 'Patroli keamanan lingkungan sekolah, penataan parkir, dan pemeriksaan tamu dinas',
      taskType: 'pokok',
      category: 'keamanan',
      location: 'Lingkungan Sekolah & Pos Jaga',
      volumeUnit: '1 kawasan sekolah & buku tamu',
      baseTimeStart: '09:30',
      baseTimeEnd: '10:45',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'every_workday',
      notes: 'Situasi aman terkendali, tamu dinas tercatat rapi di buku ekspedisi tamu.'
    },
    {
      id: 'pj-3',
      enabled: true,
      title: 'Pemeriksaan rutin instalasi kran air tandon, saklar listrik, dan pemeliharaan sarpras',
      taskType: 'tambahan',
      category: 'perbaikan_sapras',
      location: 'Selasar Gedung & Area Tandon Air',
      volumeUnit: '8 titik sarpras sekolah',
      baseTimeStart: '13:00',
      baseTimeEnd: '14:00',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'specific_days',
      specificDays: [2, 4, 6], // Selasa, Kamis, Sabtu
      notes: 'Instalasi listrik dan kran air berfungsi normal tanpa kebocoran.'
    },
    {
      id: 'pj-4',
      enabled: true,
      title: 'Menutup, mengunci pintu gerbang utama, dan mematikan seluruh saklar listrik gedung',
      taskType: 'pokok',
      category: 'keamanan',
      location: 'Gerbang Utama & Seluruh Gedung',
      volumeUnit: '4 pintu gedung & 1 gerbang utama',
      baseTimeStart: '16:00',
      baseTimeEnd: '16:30',
      isTimeRandomized: true,
      jitterMinutes: 12,
      scheduleMode: 'every_workday',
      notes: 'Seluruh akses ruangan terkunci rapat, lampu teras dinyalakan, dan gerbang digembok aman.'
    }
  ],
  TU: [
    {
      id: 'tu-1',
      enabled: true,
      title: 'Pencatatan buku agenda surat masuk dinas dan pengajuan lembar disposisi kepala sekolah',
      taskType: 'pokok',
      category: 'surat_masuk',
      location: 'Ruang Tata Usaha (Meja Agenda)',
      volumeUnit: '5 berkas surat dinas',
      baseTimeStart: '08:00',
      baseTimeEnd: '09:15',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'every_workday',
      notes: 'Surat masuk dinas telah diagendakan dan didisposisikan kepada pimpinan/wakil.'
    },
    {
      id: 'tu-2',
      enabled: true,
      title: 'Pelayanan administrasi kesiswaan, legalisir dokumen, dan penerbitan surat keterangan aktif',
      taskType: 'pokok',
      category: 'siswa',
      location: 'Loket Pelayanan Tata Usaha',
      volumeUnit: '8 lembar layanan kesiswaan',
      baseTimeStart: '09:30',
      baseTimeEnd: '11:30',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'every_workday',
      notes: 'Pelayanan administrasi siswa dan orang tua berlangsung tertib dan tuntas.'
    },
    {
      id: 'tu-3',
      enabled: true,
      title: 'Verifikasi berkas kepegawaian PTK, pembaruan absensi digital SIASN, dan arsip berkas',
      taskType: 'pokok',
      category: 'kepegawaian',
      location: 'Ruang TU (Subbag Kepegawaian)',
      volumeUnit: '4 berkas PTK / ASN',
      baseTimeStart: '13:00',
      baseTimeEnd: '14:30',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'weekly_rotation',
      weeklyRotation: {
        1: [1, 3], // Minggu 1: Senin, Rabu
        2: [2, 4], // Minggu 2: Selasa, Kamis
        3: [1, 3], // Minggu 3: Senin, Rabu
        4: [2, 4], // Minggu 4: Selasa, Kamis
        5: [1, 3]  // Minggu 5: Senin, Rabu
      },
      notes: 'Data berkas telah diverifikasi dan diunggah ke arsip digital kepegawaian.'
    },
    {
      id: 'tu-4',
      enabled: true,
      title: 'Pengarsipan surat keluar, penomoran kode klasifikasi dinas, dan pengiriman ekspedisi',
      taskType: 'tambahan',
      category: 'surat_keluar',
      location: 'Ruang Arsip Tata Usaha',
      volumeUnit: '2 nomor surat dinas keluar',
      baseTimeStart: '14:45',
      baseTimeEnd: '15:45',
      isTimeRandomized: true,
      jitterMinutes: 8,
      scheduleMode: 'every_workday',
      notes: 'Surat keluar tercatat di Buku Ekspedisi dan tembusan tersimpan rapi.'
    }
  ],
  SERVICE: [
    {
      id: 'srv-1',
      enabled: true,
      title: 'Pembersihan dan sanitasi ruang kelas, ruang guru, lorong selasar, dan meja kerja',
      taskType: 'pokok',
      category: 'kebersihan_kantor',
      location: 'Ruang Kelas & Kantor Guru',
      volumeUnit: '6 ruang belajar & selasar',
      baseTimeStart: '06:30',
      baseTimeEnd: '07:45',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'every_workday',
      notes: 'Ruang kelas dan kantor bersih, wangi, serta siap digunakan untuk kegiatan pembelajaran.'
    },
    {
      id: 'srv-2',
      enabled: true,
      title: 'Pembersihan total, penyikatan lantai, disinfeksi, dan pengisian air toilet siswa & guru',
      taskType: 'pokok',
      category: 'kebersihan_wc',
      location: 'Kamar Mandi & Toilet Satdik',
      volumeUnit: '4 bilik toilet guru & siswa',
      baseTimeStart: '09:30',
      baseTimeEnd: '10:45',
      isTimeRandomized: true,
      jitterMinutes: 8,
      scheduleMode: 'every_workday',
      notes: 'Toilet disikat bersih dengan karbol wangi, saluran air lancar tanpa sumbatan.'
    },
    {
      id: 'srv-3',
      enabled: true,
      title: 'Pengumpulan sampah terpilah dari ruang kelas, pemilahan organik, dan pembuangan ke TPS',
      taskType: 'pokok',
      category: 'kebersihan_sampah',
      location: 'Tempat Pembuangan Sementara (TPS)',
      volumeUnit: '8 kantong sampah terpilah',
      baseTimeStart: '11:45',
      baseTimeEnd: '12:45',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'every_workday',
      notes: 'Sampah dipilah antara organik dan anorganik serta dipindahkan ke TPS luar sekolah.'
    },
    {
      id: 'srv-4',
      enabled: true,
      title: 'Penyiraman tanaman hias, pembersihan halaman upacara, dan penataan taman sekolah',
      taskType: 'tambahan',
      category: 'perawatan_taman',
      location: 'Halaman Utama & Taman Sekolah',
      volumeUnit: '1 area taman & lapangan',
      baseTimeStart: '14:30',
      baseTimeEnd: '15:45',
      isTimeRandomized: true,
      jitterMinutes: 12,
      scheduleMode: 'specific_days',
      specificDays: [1, 3, 5], // Senin, Rabu, Jumat
      notes: 'Tanaman disiram merata, dedaunan kering dibersihkan dari area lapangan.'
    }
  ],
  PERPUS: [
    {
      id: 'prs-1',
      enabled: true,
      title: 'Pelayanan sirkulasi peminjaman, pengembalian buku teks, dan pemeriksaan fisik koleksi',
      taskType: 'pokok',
      category: 'sirkulasi_peminjaman',
      location: 'Meja Sirkulasi Perpustakaan',
      volumeUnit: '35 transaksi pemustaka',
      baseTimeStart: '08:30',
      baseTimeEnd: '11:30',
      isTimeRandomized: true,
      jitterMinutes: 12,
      scheduleMode: 'every_workday',
      notes: 'Transaksi sirkulasi tercatat di buku peminjaman dan database barcode perpustakaan.'
    },
    {
      id: 'prs-2',
      enabled: true,
      title: 'Pengolahan bahan pustaka baru, penentuan klasifikasi DDC, pencetakan barcode, dan label',
      taskType: 'pokok',
      category: 'katalogisasi_buku',
      location: 'Ruang Pengolahan Bahan Pustaka',
      volumeUnit: '25 eksemplar buku baru',
      baseTimeStart: '10:00',
      baseTimeEnd: '11:45',
      isTimeRandomized: true,
      jitterMinutes: 10,
      // Sesuai contoh pengguna: Minggu 1: Sen & Kam; Minggu 2: Rab & Sab, dst.
      scheduleMode: 'weekly_rotation',
      weeklyRotation: {
        1: [1, 4], // Minggu I: Senin & Kamis
        2: [3, 6], // Minggu II: Rabu & Sabtu
        3: [1, 4], // Minggu III: Senin & Kamis
        4: [3, 6], // Minggu IV: Rabu & Sabtu
        5: [1, 4]  // Minggu V: Senin & Kamis
      },
      notes: 'Buku telah diregistrasi ke Buku Induk Inventaris dan berstempel kepemilikan sekolah.'
    },
    {
      id: 'prs-3',
      enabled: true,
      title: 'Pendampingan jam literasi siswa, bimbingan resume bacaan, dan penataan kembali rak buku',
      taskType: 'tambahan',
      category: 'layanan_literasi',
      location: 'Ruang Baca Utama Perpustakaan',
      volumeUnit: '2 rombel (64 peserta didik)',
      baseTimeStart: '13:00',
      baseTimeEnd: '14:15',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'specific_days',
      specificDays: [2, 5], // Selasa & Jumat
      notes: 'Siswa aktif membaca buku non-pelajaran dan resume bacaan terkumpul rapi.'
    },
    {
      id: 'prs-4',
      enabled: true,
      title: 'Restorasi, perbaikan cover buku ensiklopedia, dan kebersihan lingkungan ruang baca',
      taskType: 'pokok',
      category: 'perawatan_buku',
      location: 'Meja Restorasi & Rak Koleksi',
      volumeUnit: '12 buku referensi diperbaiki',
      baseTimeStart: '14:30',
      baseTimeEnd: '15:30',
      isTimeRandomized: true,
      jitterMinutes: 8,
      scheduleMode: 'weekly_rotation',
      weeklyRotation: {
        1: [3, 5], // Minggu 1: Rabu, Jumat
        2: [1, 4], // Minggu 2: Senin, Kamis
        3: [3, 5], // Minggu 3: Rabu, Jumat
        4: [1, 4], // Minggu 4: Senin, Kamis
        5: [3, 5]  // Minggu 5: Rabu, Jumat
      },
      notes: 'Koleksi buku rusak ringan telah dilaminasi ulang dan siap dipinjamkan kembali.'
    }
  ],
  LAB_IPA: [
    {
      id: 'ipa-1',
      enabled: true,
      title: 'Penyiapan alat mikroskop cahaya, preparat basah jaringan tumbuhan, dan lembar kerja',
      taskType: 'pokok',
      category: 'persiapan_praktikum',
      location: 'Ruang Laboratorium IPA',
      volumeUnit: '12 unit mikroskop & preparat',
      baseTimeStart: '07:30',
      baseTimeEnd: '08:45',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'every_workday',
      notes: 'Seluruh mikroskop berfungsi dengan fokus pencahayaan jernih.'
    },
    {
      id: 'ipa-2',
      enabled: true,
      title: 'Pendampingan praktikum siswa, pemantauan K3 laboratorium, dan keselamatan kerja',
      taskType: 'pokok',
      category: 'k3_laboratorium',
      location: 'Meja Praktikum Siswa Lab IPA',
      volumeUnit: '1 sesi kelas (32 siswa)',
      baseTimeStart: '09:00',
      baseTimeEnd: '11:00',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'specific_days',
      specificDays: [1, 2, 4], // Senin, Selasa, Kamis
      notes: 'Kegiatan praktikum berjalan lancar tanpa insiden kecelakaan kerja atau kerusakan alat.'
    },
    {
      id: 'ipa-3',
      enabled: true,
      title: 'Pembersihan alat gelas (glassware), sterilisasi neraca, dan pengembalian ke rak simpan',
      taskType: 'pokok',
      category: 'pemeliharaan_alat',
      location: 'Ruang Preparasi Laboratorium',
      volumeUnit: '30 alat gelas praktikum',
      baseTimeStart: '11:30',
      baseTimeEnd: '12:45',
      isTimeRandomized: true,
      jitterMinutes: 8,
      scheduleMode: 'every_workday',
      notes: 'Alat gelas dicuci bersih dengan aquades dan disimpan di lemari kaca tertutup.'
    },
    {
      id: 'ipa-4',
      enabled: true,
      title: 'Pemeriksaan stok reagen bahan kimia, kalibrasi alat ukur, dan pencatatan buku inventaris',
      taskType: 'tambahan',
      category: 'inventaris_bahan',
      location: 'Lemari Bahan Kimia Khusus B3',
      volumeUnit: '10 botol reagen bahan kimia',
      baseTimeStart: '13:30',
      baseTimeEnd: '14:45',
      isTimeRandomized: true,
      jitterMinutes: 10,
      scheduleMode: 'weekly_rotation',
      weeklyRotation: {
        1: [5], // Jumat
        2: [5], // Jumat
        3: [5], // Jumat
        4: [5], // Jumat
        5: [5]  // Jumat
      },
      notes: 'Bahan kimia tersimpan sesuai standar MSDS dengan label peringatan jelas.'
    }
  ]
};

export const SecretAiGeneratorModal: React.FC<SecretAiGeneratorModalProps> = ({
  isOpen,
  onClose,
  defaultRole,
  onOpenReport
}) => {
  const { 
    currentRole, 
    currentUser,
    isAdminAuthenticated,
    effectiveSchoolConfig: schoolConfig, 
    tasks, 
    importTasks, 
    deleteMultipleTasks, 
    tuAdminRecords,
    importTuAdminRecords,
    tupoksiDefinitions,
    customCategories,
    saveMonthlyReport, 
    generateMonthlyReportFromTasks,
    setActiveNavTab
  } = useApp();

  // Jika akun layanan terdaftar login (mis. PENJAGA), hanya layanan tersebut yang tersedia
  const restrictedRole: RoleType | null = useMemo(() => {
    if (currentUser?.role) return currentUser.role;
    if (!isAdminAuthenticated && currentRole) return currentRole;
    return null;
  }, [currentUser?.role, isAdminAuthenticated, currentRole]);

  const initialEffectiveRole: RoleType = restrictedRole || defaultRole || currentRole || 'PENJAGA';

  // Authentication State
  const [passcodeInput, setPasscodeInput] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Configuration State
  const [targetRole, setTargetRole] = useState<RoleType>(initialEffectiveRole);
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [workdayMode, setWorkdayMode] = useState<'senin-sabtu' | 'senin-jumat'>('senin-sabtu');
  const [overwriteMode, setOverwriteMode] = useState<'overwrite' | 'append'>('overwrite');
  const [syncToReport, setSyncToReport] = useState<boolean>(true);

  // Locked dates state (Set of date strings 'YYYY-MM-DD' locked by user or holidays)
  const [lockedDates, setLockedDates] = useState<Set<string>>(new Set());
  const [showCalendarView, setShowCalendarView] = useState<boolean>(true);
  const [expandedScheduleTaskId, setExpandedScheduleTaskId] = useState<string | null>(null);

  // Task templates being edited by user
  const [taskTemplates, setTaskTemplates] = useState<EditableTaskTemplate[]>(() => {
    return JSON.parse(JSON.stringify(DEFAULT_TEMPLATES_BY_ROLE[initialEffectiveRole] || DEFAULT_TEMPLATES_BY_ROLE.PENJAGA));
  });

  // Quick Multi-Task/Surat Same-Date Batch Entry (misal: tgl 28 buat 3 surat sekaligus)
  const [showSameDateBatch, setShowSameDateBatch] = useState<boolean>(false);
  const [batchDate, setBatchDate] = useState<number>(28);
  const [batchKind, setBatchKind] = useState<'tempat_kerja' | 'dinas_luar'>('tempat_kerja');
  const [batchOverrideDay, setBatchOverrideDay] = useState<boolean>(false);
  const [batchRows, setBatchRows] = useState<Array<{ title: string; location: string; executorName: string; jenisSurat: string; penerimaSurat: string }>>([
    { title: '', location: '', executorName: '', jenisSurat: '', penerimaSurat: '' },
    { title: '', location: '', executorName: '', jenisSurat: '', penerimaSurat: '' },
    { title: '', location: '', executorName: '', jenisSurat: '', penerimaSurat: '' },
  ]);

  const activeRoleOperatorName = schoolConfig.operatorProfiles?.[targetRole]?.nama || 'Petugas Layanan Operasional';

  // Pendataan Sekaligus Surat Masuk & Surat Keluar Khusus Layanan TU (Nomor Tetap Berkelanjutan)
  const createTuLetterRows = (count: number, executorFallback: string, existingRows: TuLetterRowDraft[] = []): TuLetterRowDraft[] => {
    const safeCount = Math.max(1, Math.min(30, Math.round(count || 1)));
    return Array.from({ length: safeCount }, (_, i) => (
      existingRows[i] || {
        nomorSuratManual: '',
        asalAtauTujuan: '',
        perihal: '',
        disposisi: '',
        executorName: executorFallback
      }
    ));
  };

  const roleLetterDuty = useMemo(() => {
    const roleDefs = tupoksiDefinitions?.[targetRole] || { tupoksiList: [], tugasTambahanList: [] };
    const pokokMatches = (roleDefs.tupoksiList || []).filter(item => /surat/i.test(item));
    const tambahanMatches = (roleDefs.tugasTambahanList || []).filter(item => /surat/i.test(item));
    const customMatches = (customCategories || []).filter(
      c => c.role === targetRole && /surat/i.test(`${c.name || ''} ${c.slug || ''}`)
    );
    const hasCustomPokok = customMatches.some(c => c.classification === 'pokok');
    const hasCustomTambahan = customMatches.some(c => c.classification === 'tambahan');
    const hasLetterTemplate = taskTemplates.some(
      t => t.category === 'surat_masuk' || t.category === 'surat_keluar' || t.category === 'antar_surat' || /surat/i.test(t.title || '')
    );

    const hasPokok = targetRole === 'TU' || pokokMatches.length > 0 || hasCustomPokok;
    const hasTambahan = tambahanMatches.length > 0 || hasCustomTambahan || targetRole === 'PENJAGA' || targetRole === 'PERPUS';
    const enabled = hasPokok || hasTambahan || hasLetterTemplate;

    const defaultTaskType: 'pokok' | 'tambahan' =
      targetRole === 'TU'
        ? 'pokok'
        : (pokokMatches.length > 0 || hasCustomPokok) && tambahanMatches.length === 0 && !hasCustomTambahan
        ? 'pokok'
        : 'tambahan';

    const matchedLabels = Array.from(new Set([
      ...pokokMatches,
      ...tambahanMatches,
      ...customMatches.map(c => c.name)
    ])).slice(0, 3);

    return {
      enabled,
      hasPokok,
      hasTambahan,
      defaultTaskType,
      matchedLabels
    };
  }, [targetRole, tupoksiDefinitions, customCategories, taskTemplates]);

  const [showTuLetterBatch, setShowTuLetterBatch] = useState<boolean>(false);
  const [isSavingTuBatchDirect, setIsSavingTuBatchDirect] = useState<boolean>(false);
  const [tuLetterGroups, setTuLetterGroups] = useState<TuLetterBatchGroup[]>(() => [
    {
      id: 'tul-grp-1',
      jenisAgendaSurat: 'keluar',
      taskType: initialEffectiveRole === 'TU' ? 'pokok' : 'tambahan',
      dayOfMonth: 2,
      count: 2,
      startSequence: '112',
      defaultAsalAtauTujuan: '',
      defaultPerihal: '',
      rows: createTuLetterRows(2, 'Petugas Layanan Operasional')
    }
  ]);

  const workplaceLocationOptions = useMemo(() => getWorkplaceLocationOptions(targetRole), [targetRole]);
  const externalLocationOptions = useMemo(
    () => getExternalLocationOptions(schoolConfig.kabupatenKota),
    [schoolConfig.kabupatenKota]
  );

  // Sinkronkan targetRole & template saat modal dibuka atau akun aktif berubah
  useEffect(() => {
    if (!isOpen) return;
    const allowedRole: RoleType = restrictedRole || defaultRole || currentRole || 'PENJAGA';
    setTargetRole(prev => {
      if (restrictedRole && prev !== restrictedRole) {
        setTaskTemplates(JSON.parse(JSON.stringify(DEFAULT_TEMPLATES_BY_ROLE[restrictedRole] || [])));
        return restrictedRole;
      }
      if (!restrictedRole && prev !== allowedRole) {
        setTaskTemplates(JSON.parse(JSON.stringify(DEFAULT_TEMPLATES_BY_ROLE[allowedRole] || [])));
        return allowedRole;
      }
      return prev;
    });
  }, [isOpen, restrictedRole, defaultRole, currentRole]);

  // Switch role template helper (blocked if restricted to registered account role)
  const handleSwitchRole = (newRole: RoleType) => {
    if (restrictedRole && newRole !== restrictedRole) return;
    setTargetRole(newRole);
    setTaskTemplates(JSON.parse(JSON.stringify(DEFAULT_TEMPLATES_BY_ROLE[newRole] || [])));
    setShowTuLetterBatch(false);
    const nextDefs = tupoksiDefinitions?.[newRole] || { tupoksiList: [], tugasTambahanList: [] };
    const nextHasPokok = newRole === 'TU' || (nextDefs.tupoksiList || []).some(i => /surat/i.test(i));
    const nextHasTambahan = (nextDefs.tugasTambahanList || []).some(i => /surat/i.test(i)) || newRole === 'PENJAGA' || newRole === 'PERPUS';
    const nextDefaultType: 'pokok' | 'tambahan' = newRole === 'TU' || (nextHasPokok && !nextHasTambahan) ? 'pokok' : 'tambahan';
    setTuLetterGroups(prev => prev.map(g => ({ ...g, taskType: nextDefaultType })));
  };

  // Execution & Result state
  const [isGenerating, setIsGenerating] = useState(false);
  const [modalNotice, setModalNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const showModalNotice = (text: string, ok = true) => {
    setModalNotice({ ok, text });
    setTimeout(() => setModalNotice(null), 5000);
  };
  const [generationSummary, setGenerationSummary] = useState<{
    totalDays: number;
    totalTasks: number;
    monthName: string;
    year: number;
    roleName: string;
    holidayCount: number;
    lockedCount: number;
  } | null>(null);

  // Verifikasi Kode Rahasia (Wajib: "ARIF SETIAWAN")
  const handleVerifyPasscode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = passcodeInput.trim().toUpperCase();
    
    if (cleanCode === 'ARIF SETIAWAN') {
      setIsUnlocked(true);
      setAuthError(null);
    } else {
      setAuthError('Akses Ditolak: Kode tersembunyi tidak sesuai! Pastikan memasukkan nama otorisasi yang valid.');
    }
  };

  // Toggle template enabled
  const toggleTemplate = (id: string) => {
    setTaskTemplates(prev => prev.map(t => t.id === id ? { ...t, enabled: !t.enabled } : t));
  };

  // Update specific field in template
  const updateTemplateField = (id: string, field: keyof EditableTaskTemplate, val: any) => {
    setTaskTemplates(prev => prev.map(t => t.id === id ? { ...t, [field]: val } : t));
  };

  // Toggle day in specificDays
  const handleToggleSpecificDay = (templateId: string, dayNum: number) => {
    setTaskTemplates(prev => prev.map(t => {
      if (t.id !== templateId) return t;
      const current = t.specificDays || [1, 2, 3, 4, 5, 6];
      const next = current.includes(dayNum) 
        ? current.filter(d => d !== dayNum) 
        : [...current, dayNum].sort((a, b) => a - b);
      return { ...t, specificDays: next.length > 0 ? next : [dayNum] };
    }));
  };

  // Toggle day in weeklyRotation for a specific week
  const handleToggleWeeklyRotationDay = (templateId: string, weekNum: number, dayNum: number) => {
    setTaskTemplates(prev => prev.map(t => {
      if (t.id !== templateId) return t;
      const currentRotation = t.weeklyRotation || { 1: [1, 4], 2: [3, 6], 3: [1, 4], 4: [3, 6], 5: [1, 4] };
      const currentDays = currentRotation[weekNum] || [];
      const nextDays = currentDays.includes(dayNum)
        ? currentDays.filter(d => d !== dayNum)
        : [...currentDays, dayNum].sort((a, b) => a - b);
      return {
        ...t,
        weeklyRotation: {
          ...currentRotation,
          [weekNum]: nextDays.length > 0 ? nextDays : [dayNum]
        }
      };
    }));
  };

  // Apply quick preset to weekly rotation
  const handleApplyRotationPreset = (templateId: string, presetType: 'sen_kam_rab_sab' | 'sen_jum' | 'sel_kam') => {
    setTaskTemplates(prev => prev.map(t => {
      if (t.id !== templateId) return t;
      let newRotation: Record<number, number[]>;
      if (presetType === 'sen_kam_rab_sab') {
        newRotation = {
          1: [1, 4], // Minggu 1: Senin, Kamis
          2: [3, 6], // Minggu 2: Rabu, Sabtu
          3: [1, 4], // Minggu 3: Senin, Kamis
          4: [3, 6], // Minggu 4: Rabu, Sabtu
          5: [1, 4]  // Minggu 5: Senin, Kamis
        };
      } else if (presetType === 'sen_jum') {
        newRotation = {
          1: [1, 5],
          2: [1, 5],
          3: [1, 5],
          4: [1, 5],
          5: [1, 5]
        };
      } else {
        newRotation = {
          1: [2, 4],
          2: [2, 4],
          3: [2, 4],
          4: [2, 4],
          5: [2, 4]
        };
      }
      return {
        ...t,
        scheduleMode: 'weekly_rotation',
        weeklyRotation: newRotation
      };
    }));
  };

  // Toggle day number in specificDates (e.g. tanggal 25, 26)
  const handleToggleSpecificDateNumber = (templateId: string, dayNumber: number) => {
    setTaskTemplates(prev => prev.map(t => {
      if (t.id !== templateId) return t;
      const current = t.specificDates || [];
      const next = current.includes(dayNumber)
        ? current.filter(d => d !== dayNumber)
        : [...current, dayNumber].sort((a, b) => a - b);
      return { ...t, specificDates: next };
    }));
  };

  // Toggle week number (1..5) in specificWeeks
  const handleToggleSpecificWeek = (templateId: string, weekNum: number) => {
    setTaskTemplates(prev => prev.map(t => {
      if (t.id !== templateId) return t;
      const current = t.specificWeeks || [1];
      const next = current.includes(weekNum)
        ? current.filter(w => w !== weekNum)
        : [...current, weekNum].sort((a, b) => a - b);
      return { ...t, specificWeeks: next.length > 0 ? next : [weekNum] };
    }));
  };

  // Add new custom task
  const handleAddCustomTask = () => {
    const defaultCat: TaskCategory =
      targetRole === 'PENJAGA' ? 'keamanan' :
      targetRole === 'TU' ? 'layanan_umum' :
      targetRole === 'SERVICE' ? 'kebersihan_kantor' :
      targetRole === 'PERPUS' ? 'sirkulasi_peminjaman' : 'persiapan_praktikum';

    const newT: EditableTaskTemplate = {
      id: `custom-${Date.now()}`,
      enabled: true,
      title: 'Kegiatan operasional harian baru',
      description: '',
      taskType: 'pokok',
      category: defaultCat,
      location: 'Lingkungan Sekolah',
      volumeUnit: '1 kegiatan operasional',
      baseTimeStart: '08:00',
      baseTimeEnd: '09:00',
      isTimeRandomized: true,
      jitterMinutes: 8,
      scheduleMode: 'every_workday',
      notes: 'Terlaksana dengan baik sesuai instruksi kepala sekolah.'
    };
    setTaskTemplates(prev => [...prev, newT]);
  };

  // Add new Tugas Lainnya / Dinas Luar (tanggal 25, 26 atau minggu ke-1 dst.)
  const handleAddDinasLuarTask = () => {
    const newId = `dinas-luar-${Date.now()}`;
    const newT: EditableTaskTemplate = {
      id: newId,
      enabled: true,
      title: '',
      description: '',
      taskType: 'tambahan',
      category: 'dinas_luar',
      location: '',
      volumeUnit: '',
      baseTimeStart: '',
      baseTimeEnd: '',
      isTimeRandomized: false,
      jitterMinutes: 5,
      scheduleMode: 'specific_dates',
      specificDates: [25, 26],
      specificWeeks: [1],
      specificDays: [1, 2, 3, 4, 5, 6],
      overrideDay: true,
      notes: ''
    };
    setTaskTemplates(prev => [...prev, newT]);
    setExpandedScheduleTaskId(newId);
  };

  // Duplicate template (memudahkan pembuatan cepat di tanggal yang sama)
  const handleDuplicateTemplate = (tpl: EditableTaskTemplate) => {
    const cloned: EditableTaskTemplate = {
      ...JSON.parse(JSON.stringify(tpl)),
      id: `dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      enabled: true,
    };
    setTaskTemplates(prev => {
      const idx = prev.findIndex(x => x.id === tpl.id);
      if (idx === -1) return [...prev, cloned];
      const next = [...prev];
      next.splice(idx + 1, 0, cloned);
      return next;
    });
    showModalNotice('Baris tugas berhasil diduplikasi. Silakan bedakan judul surat, lokasi, dan nama pelaksananya.', true);
  };

  // Batch add multiple tasks/surat on the same date (e.g., 3 surat on tanggal 28)
  const handleApplySameDateBatch = () => {
    const validRows = batchRows.filter(r => r.title.trim().length > 0);
    if (validRows.length === 0) {
      showModalNotice('Isi minimal 1 judul surat/kegiatan pada daftar buat cepat.', false);
      return;
    }
    const isExternalBatch = batchKind === 'dinas_luar';
    const defaultCat: TaskCategory = isExternalBatch
      ? 'dinas_luar'
      : targetRole === 'TU'
      ? 'surat_keluar'
      : targetRole === 'PENJAGA'
      ? 'antar_surat'
      : targetRole === 'SERVICE'
      ? 'kebersihan_kantor'
      : targetRole === 'PERPUS'
      ? 'administrasi_perpus'
      : 'jadwal_lab';
    const fallbackLoc = isExternalBatch ? '-' : (workplaceLocationOptions[0] || 'Lingkungan Sekolah');

    const nowBase = Date.now();
    const created: EditableTaskTemplate[] = validRows.map((row, i) => ({
      id: `batch-${nowBase}-${i}`,
      enabled: true,
      title: row.title.trim(),
      description: isExternalBatch || targetRole === 'PERPUS' ? '' : `Pembuatan / pelaksanaan: ${row.title.trim()}`,
      taskType: isExternalBatch ? 'tambahan' : 'pokok',
      category: defaultCat,
      location: row.location.trim() || fallbackLoc,
      volumeUnit: isExternalBatch ? '' : '1 berkas / kegiatan',
      baseTimeStart: isExternalBatch ? '' : '08:30',
      baseTimeEnd: isExternalBatch ? '' : '10:00',
      isTimeRandomized: !isExternalBatch,
      jitterMinutes: 8,
      scheduleMode: 'specific_dates',
      specificDates: [batchDate],
      specificDays: [1, 2, 3, 4, 5, 6],
      overrideDay: batchOverrideDay,
      executorName: row.executorName.trim() || activeRoleOperatorName,
      jenisSurat: row.jenisSurat.trim(),
      penerimaSurat: row.penerimaSurat.trim(),
      notes: '',
    }));

    setTaskTemplates(prev => [...prev, ...created]);
    setBatchRows([
      { title: '', location: '', executorName: '', jenisSurat: '', penerimaSurat: '' },
      { title: '', location: '', executorName: '', jenisSurat: '', penerimaSurat: '' },
      { title: '', location: '', executorName: '', jenisSurat: '', penerimaSurat: '' },
    ]);
    setShowSameDateBatch(false);
    showModalNotice(`Berhasil menambahkan ${created.length} tugas/surat sekaligus untuk Tanggal ${batchDate}.`, true);
  };

  // Helper slot waktu bertahap agar beberapa surat di 1 tanggal tidak bertabrakan jamnya
  const getStaggeredTimeWindow = (offset: number): { start: string; end: string } => {
    const slots = [
      { start: '08:10', end: '08:40' },
      { start: '09:05', end: '09:35' },
      { start: '10:15', end: '10:45' },
      { start: '11:20', end: '11:50' },
      { start: '13:15', end: '13:45' },
      { start: '14:15', end: '14:45' }
    ];
    return slots[offset % slots.length];
  };

  const suggestNextSequenceForActiveRole = (targetJenis: 'keluar' | 'masuk'): string => {
    if (targetJenis === 'keluar') {
      let maxSeq = Number(suggestNextOutgoingSequence(tuAdminRecords)) - 1;
      for (const t of tasks || []) {
        if (t.role !== targetRole) continue;
        const combined = `${t.notes || ''} ${t.title || ''} ${t.volumeUnit || ''}`;
        const matches = combined.matchAll(/421\.3\/(\d+)\//g);
        for (const m of matches) {
          const n = Number(m[1]);
          if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
        }
      }
      return String(Math.max(0, maxSeq) + 1);
    }
    const existingMasukCount = (tuAdminRecords || []).filter(
      r => r.moduleType === 'surat_agenda' && (r.jenisAgendaSurat || 'masuk') === 'masuk'
    ).length + (tasks || []).filter(t => t.role === targetRole && t.category === 'surat_masuk').length;
    return String(existingMasukCount + 1).padStart(3, '0');
  };

  const getSuggestedNextSeqForGroup = (groupIndex: number, targetJenis: 'keluar' | 'masuk'): string => {
    for (let i = groupIndex - 1; i >= 0; i--) {
      const g = tuLetterGroups[i];
      if (g && g.jenisAgendaSurat === targetJenis && g.startSequence.trim()) {
        return incrementLetterSequence(g.startSequence, g.count);
      }
    }
    return suggestNextSequenceForActiveRole(targetJenis);
  };

  const handleOpenTuLetterBatch = () => {
    const nextOpening = !showTuLetterBatch;
    if (nextOpening) {
      const suggested = suggestNextSequenceForActiveRole('keluar');
      setTuLetterGroups(prev => prev.map((g, idx) => {
        const isUntouchedDraft = !g.defaultPerihal.trim() && !g.defaultAsalAtauTujuan.trim() && g.rows.every(r => !r.perihal.trim() && !r.asalAtauTujuan.trim());
        return {
          ...g,
          taskType: isUntouchedDraft ? roleLetterDuty.defaultTaskType : (g.taskType || roleLetterDuty.defaultTaskType),
          ...(idx === 0 && isUntouchedDraft
            ? { startSequence: suggested !== '1' ? suggested : g.startSequence }
            : {}),
          rows: g.rows.map(r => ({
            ...r,
            executorName: !r.executorName || r.executorName === 'Petugas Layanan Operasional' ? activeRoleOperatorName : r.executorName
          }))
        };
      }));
    }
    setShowTuLetterBatch(nextOpening);
  };

  const handleAddTuLetterGroup = () => {
    setTuLetterGroups(prev => {
      const last = prev[prev.length - 1];
      const nextJenis: 'keluar' | 'masuk' = last?.jenisAgendaSurat || 'keluar';
      const maxDays = new Date(selectedYear, selectedMonth, 0).getDate();
      const nextDay = last ? Math.min(maxDays, last.dayOfMonth + 6) : 2;
      const nextSeq = last?.startSequence?.trim()
        ? incrementLetterSequence(last.startSequence, last.count)
        : suggestNextSequenceForActiveRole(nextJenis);
      return [
        ...prev,
        {
          id: `tul-grp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          jenisAgendaSurat: nextJenis,
          taskType: last?.taskType || roleLetterDuty.defaultTaskType,
          dayOfMonth: nextDay,
          count: 2,
          startSequence: nextSeq,
          defaultAsalAtauTujuan: '',
          defaultPerihal: '',
          rows: createTuLetterRows(2, activeRoleOperatorName)
        }
      ];
    });
  };

  const handleUpdateTuLetterGroup = (groupId: string, updater: (g: TuLetterBatchGroup) => TuLetterBatchGroup) => {
    setTuLetterGroups(prev => prev.map(g => (g.id === groupId ? updater(g) : g)));
  };

  const handleRemoveTuLetterGroup = (groupId: string) => {
    setTuLetterGroups(prev => (prev.length > 1 ? prev.filter(g => g.id !== groupId) : prev));
  };

  const handleApplyGroupDefaultsToRows = (groupId: string) => {
    setTuLetterGroups(prev => prev.map(g => {
      if (g.id !== groupId) return g;
      return {
        ...g,
        rows: g.rows.map(r => ({
          ...r,
          asalAtauTujuan: g.defaultAsalAtauTujuan.trim() || r.asalAtauTujuan,
          perihal: g.defaultPerihal.trim() || r.perihal
        }))
      };
    }));
  };

  const validateTuLetterGroups = (): string | null => {
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    for (let i = 0; i < tuLetterGroups.length; i++) {
      const g = tuLetterGroups[i];
      if (g.dayOfMonth < 1 || g.dayOfMonth > daysInMonth) {
        return `Tanggal pada Kelompok #${i + 1} melebihi jumlah hari di bulan ${MONTH_NAMES[selectedMonth - 1]} (${daysInMonth} hari).`;
      }
      if (g.jenisAgendaSurat === 'keluar' && !g.startSequence.trim()) {
        return `Isi Nomor Urut Awal untuk Surat Keluar pada Kelompok #${i + 1} (contoh: 20 atau 112) agar penomoran berkelanjutan otomatis.`;
      }
    }
    return null;
  };

  const totalTuBatchLetters = useMemo(
    () => tuLetterGroups.reduce((acc, g) => acc + g.rows.length, 0),
    [tuLetterGroups]
  );

  const getLetterLocationForRole = (role: RoleType, isKeluar: boolean): string => {
    switch (role) {
      case 'TU':
        return isKeluar ? 'Ruang Arsip & Layanan TU' : 'Ruang Tata Usaha (Meja Agenda)';
      case 'PENJAGA':
        return isKeluar ? 'Pos Jaga & Ekspedisi Surat Dinas' : 'Pos Penjaga Sekolah';
      case 'PERPUS':
        return 'Meja Layanan Perpustakaan';
      case 'LAB_IPA':
        return 'Ruang Laboratorium IPA';
      default:
        return 'Lingkungan Operasional Sekolah';
    }
  };

  const getLetterCategoryForRole = (role: RoleType, isKeluar: boolean): TaskCategory => {
    if (role === 'PENJAGA' && isKeluar) return 'antar_surat';
    return isKeluar ? 'surat_keluar' : 'surat_masuk';
  };

  // Masukkan seluruh kelompok Surat Masuk/Keluar ke antrean template Cepat AI
  const handleAddTuLettersToQueue = () => {
    const err = validateTuLetterGroups();
    if (err) {
      showModalNotice(err, false);
      return;
    }

    const baseTime = Date.now();
    const createdTemplates: EditableTaskTemplate[] = [];
    let masukAgendaCounter = (tuAdminRecords || []).filter(
      r => r.moduleType === 'surat_agenda' && (r.jenisAgendaSurat || 'masuk') === 'masuk'
    ).length + 1;
    let keluarAgendaCounter = (tuAdminRecords || []).filter(
      r => r.moduleType === 'surat_agenda' && r.jenisAgendaSurat === 'keluar'
    ).length + 1;

    tuLetterGroups.forEach((group, gIdx) => {
      const isKeluar = group.jenisAgendaSurat === 'keluar';
      const resolvedTaskType = group.taskType || roleLetterDuty.defaultTaskType;
      const letterLocation = getLetterLocationForRole(targetRole, isKeluar);
      const letterCategory = getLetterCategoryForRole(targetRole, isKeluar);

      group.rows.forEach((row, rIdx) => {
        const slot = getStaggeredTimeWindow(rIdx);
        const nomorSurat = isKeluar
          ? buildSequentialFixedLetterNumber(group.startSequence, rIdx, selectedMonth, selectedYear)
          : (row.nomorSuratManual.trim() || `SM-${String(masukAgendaCounter).padStart(3, '0')}/${toRomanMonthNumber(selectedMonth)}/${selectedYear}`);

        const nomorAgenda = isKeluar
          ? (incrementLetterSequence(group.startSequence, rIdx) || String(keluarAgendaCounter++).padStart(3, '0'))
          : (group.startSequence.trim()
              ? incrementLetterSequence(group.startSequence, rIdx)
              : String(masukAgendaCounter++).padStart(3, '0'));

        const asalAtauTujuan = row.asalAtauTujuan.trim() || group.defaultAsalAtauTujuan.trim() || (isKeluar ? 'Instansi / Pihak Terkait' : 'Instansi Pengirim');
        const perihal = row.perihal.trim() || group.defaultPerihal.trim() || (isKeluar ? `Surat Keluar Dinas (${nomorSurat})` : `Surat Masuk Dinas (${nomorSurat})`);
        const executor = row.executorName.trim() || activeRoleOperatorName;

        createdTemplates.push({
          id: `ops-surat-${baseTime}-${gIdx}-${rIdx}`,
          enabled: true,
          title: `${isKeluar ? 'Surat Keluar' : 'Surat Masuk'} (${nomorSurat}) - ${perihal}`,
          description: targetRole === 'PERPUS'
            ? ''
            : `${isKeluar ? 'Pembuatan & registrasi nomor surat keluar dinas' : 'Penerimaan, pencatatan agenda & disposisi surat masuk'}: No. Surat ${nomorSurat} | ${isKeluar ? 'Tujuan' : 'Asal'}: ${asalAtauTujuan} | Perihal: ${perihal}${row.disposisi.trim() ? ` | Disposisi: ${row.disposisi.trim()}` : ''}`,
          taskType: resolvedTaskType,
          category: letterCategory,
          location: letterLocation,
          volumeUnit: `1 surat ${isKeluar ? 'keluar' : 'masuk'} (${nomorSurat})`,
          baseTimeStart: slot.start,
          baseTimeEnd: slot.end,
          isTimeRandomized: true,
          jitterMinutes: 8,
          timeRandomMode: 'around',
          scheduleMode: 'specific_dates',
          specificDates: [group.dayOfMonth],
          executorName: executor,
          penerimaSurat: isKeluar ? asalAtauTujuan : '',
          jenisSurat: 'Surat Lainnya',
          notes: `No. Surat: ${nomorSurat} · ${isKeluar ? 'Tujuan' : 'Asal'}: ${asalAtauTujuan}`,
          letterBatchMeta: {
            jenisAgendaSurat: group.jenisAgendaSurat,
            taskType: resolvedTaskType,
            startSequence: group.startSequence,
            sequenceOffset: rIdx,
            manualNomorSurat: isKeluar ? undefined : nomorSurat,
            nomorAgenda,
            asalAtauTujuan,
            perihal,
            disposisi: row.disposisi.trim()
          }
        });
      });
    });

    setTaskTemplates(prev => [...prev, ...createdTemplates]);
    setShowTuLetterBatch(false);
    showModalNotice(
      targetRole === 'TU'
        ? `Berhasil memasukkan ${createdTemplates.length} surat berkelanjutan ke daftar generate Cepat AI (otomatis masuk Jurnal & Buku Agenda Surat saat Generate).`
        : `Berhasil memasukkan ${createdTemplates.length} surat berkelanjutan ke daftar generate Cepat AI (${targetRole}).`,
      true
    );
  };

  // Simpan langsung seluruh Surat Masuk/Keluar ke Jurnal Tugas Harian (dan Buku Agenda TU jika TU) sekarang
  const handleSaveTuLettersDirectNow = async () => {
    const err = validateTuLetterGroups();
    if (err) {
      showModalNotice(err, false);
      return;
    }

    setIsSavingTuBatchDirect(true);
    try {
      const mmStr = String(selectedMonth).padStart(2, '0');
      const taskPayloads: (Omit<TaskLog, 'id'> & { id?: string })[] = [];
      const agendaPayloads: (Omit<TuAdminRecord, 'id'> & { id?: string })[] = [];
      const usedTimeKeysByDate: Record<string, Set<string>> = {};
      const prevTimeKeyByDate: Record<string, string> = {};
      const batchStamp = Date.now();

      let masukAgendaCounter = (tuAdminRecords || []).filter(
        r => r.moduleType === 'surat_agenda' && (r.jenisAgendaSurat || 'masuk') === 'masuk'
      ).length + 1;
      let keluarAgendaCounter = (tuAdminRecords || []).filter(
        r => r.moduleType === 'surat_agenda' && r.jenisAgendaSurat === 'keluar'
      ).length + 1;

      tuLetterGroups.forEach((group, gIdx) => {
        const isKeluar = group.jenisAgendaSurat === 'keluar';
        const resolvedTaskType = group.taskType || roleLetterDuty.defaultTaskType;
        const letterLocation = getLetterLocationForRole(targetRole, isKeluar);
        const letterCategory = getLetterCategoryForRole(targetRole, isKeluar);
        const ddStr = String(group.dayOfMonth).padStart(2, '0');
        const dateStr = `${selectedYear}-${mmStr}-${ddStr}`;
        if (!usedTimeKeysByDate[dateStr]) usedTimeKeysByDate[dateStr] = new Set<string>();

        group.rows.forEach((row, rIdx) => {
          const slot = getStaggeredTimeWindow(rIdx);
          const randomized = randomizeTaskTimeWindow(slot.start, slot.end, {
            jitterMinutes: 8,
            mode: 'around',
            previousKey: prevTimeKeyByDate[dateStr],
            usedKeys: usedTimeKeysByDate[dateStr]
          });
          prevTimeKeyByDate[dateStr] = randomized.key;

          const nomorSurat = isKeluar
            ? buildSequentialFixedLetterNumber(group.startSequence, rIdx, selectedMonth, selectedYear)
            : (row.nomorSuratManual.trim() || `SM-${String(masukAgendaCounter).padStart(3, '0')}/${toRomanMonthNumber(selectedMonth)}/${selectedYear}`);

          const nomorAgenda = isKeluar
            ? (incrementLetterSequence(group.startSequence, rIdx) || String(keluarAgendaCounter++).padStart(3, '0'))
            : (group.startSequence.trim()
                ? incrementLetterSequence(group.startSequence, rIdx)
                : String(masukAgendaCounter++).padStart(3, '0'));

          const asalAtauTujuan = row.asalAtauTujuan.trim() || group.defaultAsalAtauTujuan.trim() || (isKeluar ? 'Instansi / Pihak Terkait' : 'Instansi Pengirim');
          const perihal = row.perihal.trim() || group.defaultPerihal.trim() || (isKeluar ? `Surat Keluar Dinas (${nomorSurat})` : `Surat Masuk Dinas (${nomorSurat})`);
          const executor = row.executorName.trim() || activeRoleOperatorName;

          const randTag = Math.random().toString(36).slice(2, 6);
          const canLinkAgenda = targetRole === 'TU' || targetRole === 'PERPUS';
          const taskId = `tsk-ai-${batchStamp}-${gIdx}-${rIdx}-${randTag}`;
          const tuId = canLinkAgenda ? `tuadm-ai-${batchStamp}-${gIdx}-${rIdx}-${randTag}` : undefined;

          taskPayloads.push({
            id: taskId,
            role: targetRole,
            date: dateStr,
            category: letterCategory,
            taskType: resolvedTaskType,
            title: `${isKeluar ? 'Surat Keluar' : 'Surat Masuk'} (${nomorSurat}) - ${perihal}`,
            description: targetRole === 'PERPUS'
              ? ''
              : `${isKeluar ? 'Pembuatan & registrasi surat keluar dinas' : 'Pencatatan agenda surat masuk'}: No. Surat ${nomorSurat} | ${isKeluar ? 'Tujuan' : 'Asal'}: ${asalAtauTujuan} | Perihal: ${perihal}${row.disposisi.trim() ? ` | Disposisi: ${row.disposisi.trim()}` : ''}`,
            location: letterLocation,
            timeStart: randomized.startStr,
            timeEnd: randomized.endStr,
            status: 'selesai',
            volumeUnit: `1 surat ${isKeluar ? 'keluar' : 'masuk'} (${nomorSurat})`,
            petugas: executor,
            jenisSurat: isKeluar ? 'Surat Keluar' : 'Surat Lainnya',
            nomorSurat,
            tanggalSurat: dateStr,
            penerimaSurat: isKeluar ? asalAtauTujuan : '',
            notes: `No. Surat: ${nomorSurat} · ${isKeluar ? 'Tujuan' : 'Asal'}: ${asalAtauTujuan}`,
            ...(tuId ? { sourceTuAdminId: tuId } : {})
          });

          if (canLinkAgenda && tuId) {
            agendaPayloads.push({
              id: tuId,
              role: 'TU',
              sourceRole: targetRole,
              sourceLabel:
                targetRole === 'PERPUS'
                  ? 'Layanan Perpustakaan (Cepat AI)'
                  : 'Tata Usaha (Cepat AI)',
              linkedTaskId: taskId,
              moduleType: 'surat_agenda',
              tanggal: dateStr,
              tanggalSurat: dateStr,
              jenisAgendaSurat: group.jenisAgendaSurat,
              nomorAgenda,
              nomorSurat,
              asalAtauTujuan,
              perihal,
              disposisi: row.disposisi.trim(),
              statusAgenda: 'terarsip',
              petugas: executor,
              keterangan: `Dibuat sekaligus via Cepat AI ${targetRole === 'PERPUS' ? 'Perpustakaan' : 'TU'} (${MONTH_NAMES[selectedMonth - 1]} ${selectedYear})`
            });
          }
        });
      });

      importTasks(taskPayloads);
      if ((targetRole === 'TU' || targetRole === 'PERPUS') && agendaPayloads.length > 0) {
        const agendaRes = await importTuAdminRecords(agendaPayloads);
        if (agendaRes.ok) {
          setShowTuLetterBatch(false);
          showModalNotice(
            targetRole === 'PERPUS'
              ? `Berhasil menyimpan ${agendaPayloads.length} surat ke Jurnal Tugas Perpustakaan & otomatis terekap ke Pembukuan Layanan TU!`
              : `Berhasil menyimpan langsung ${agendaPayloads.length} surat beserta nomor berurutan ke Pembukuan Surat & Jurnal Tugas Harian!`,
            true
          );
        } else {
          showModalNotice(agendaRes.message || 'Jurnal tugas tersimpan, namun gagal menyimpan ke Pembukuan Surat.', false);
        }
      } else {
        setShowTuLetterBatch(false);
        showModalNotice(
          `Berhasil menyimpan langsung ${taskPayloads.length} surat beserta nomor berurutan ke Jurnal Tugas & Lapor Bulanan!`,
          true
        );
      }
    } finally {
      setIsSavingTuBatchDirect(false);
    }
  };

  // Delete template
  const handleDeleteTemplate = (id: string) => {
    setTaskTemplates(prev => prev.filter(t => t.id !== id));
  };

  // Reset to default templates
  const handleResetToDefault = () => {
    setTaskTemplates(JSON.parse(JSON.stringify(DEFAULT_TEMPLATES_BY_ROLE[targetRole] || [])));
  };

  // Build calendar days using the holidayHelper
  const monthCalendarDays = useMemo(() => {
    return buildMonthCalendarDays(selectedYear, selectedMonth, workdayMode, lockedDates);
  }, [selectedYear, selectedMonth, workdayMode, lockedDates]);

  // Active workdays (ready to generate tasks)
  const activeWorkdays = useMemo(() => {
    return monthCalendarDays.filter(d => d.isActiveWorkday);
  }, [monthCalendarDays]);

  // Statistics of the month
  const calendarStats = useMemo(() => {
    let active = 0;
    let sundays = 0;
    let holidays = 0;
    let locked = 0;

    monthCalendarDays.forEach(d => {
      if (d.isActiveWorkday) active++;
      else if (d.isSunday) sundays++;
      else if (d.isNationalHoliday) holidays++;
      else if (d.isUserLocked) locked++;
    });

    return { active, sundays, holidays, locked };
  }, [monthCalendarDays]);

  // Toggle lock on a specific date
  const handleToggleLockDate = (dateStr: string) => {
    setLockedDates(prev => {
      const next = new Set(prev);
      if (next.has(dateStr)) {
        next.delete(dateStr);
      } else {
        next.add(dateStr);
      }
      return next;
    });
  };

  // Quick Action: Kunci Tanggal Libur Awal Puasa / Idul Fitri yang ada di bulan ini
  const handleLockRamadanHolidays = () => {
    const toLock: string[] = [];
    monthCalendarDays.forEach(d => {
      const holiday = checkIndonesianHoliday(d.dateStr);
      if (holiday && (holiday.type === 'puasa_ramadhan' || holiday.name.toLowerCase().includes('puasa') || holiday.name.toLowerCase().includes('idul fitri'))) {
        toLock.push(d.dateStr);
      }
    });

    if (toLock.length === 0) {
      // Jika tidak ada data spesifik, tawarkan penguncian 3 hari pertama puasa
      const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
      // Kunci 3 hari tanggal awal (contoh: tgl 1, 2, 3) jika dipilih pengguna
      const sampleLock = [`${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`, `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-02`];
      setLockedDates(prev => {
        const next = new Set(prev);
        sampleLock.forEach(s => next.add(s));
        return next;
      });
      showModalNotice('Berhasil mengunci tanggal libur khusus awal Ramadhan/puasa pada awal bulan.', true);
    } else {
      setLockedDates(prev => {
        const next = new Set(prev);
        toLock.forEach(d => next.add(d));
        return next;
      });
      showModalNotice(`Berhasil mengunci ${toLock.length} tanggal libur puasa/Idul Fitri di bulan ${MONTH_NAMES[selectedMonth - 1]}.`, true);
    }
  };

  // Quick Action: Buka semua kunci tanggal
  const handleUnlockAll = () => {
    setLockedDates(new Set());
  };

  // EXECUTE GENERATION DENGAN JADWAL HARI & PENGECUALIAN LIBUR RESMI
  const handleExecuteGeneration = async () => {
    const enabledTemplates = taskTemplates.filter(t => t.enabled);
    if (enabledTemplates.length === 0) {
      showModalNotice('Pilih minimal satu tugas operasional untuk digenerate.', false);
      return;
    }

    const hasSpecificDateTemplates = enabledTemplates.some(t => t.scheduleMode === 'specific_dates' && (t.specificDates?.length || 0) > 0);
    if (activeWorkdays.length === 0 && !hasSpecificDateTemplates) {
      showModalNotice('Tidak ada hari kerja aktif yang tersedia di bulan ini karena seluruh tanggal merupakan hari libur/terkunci.', false);
      return;
    }

    setIsGenerating(true);

    try {
      // 1. If overwrite mode: find and remove existing tasks for targetRole in selectedMonth & year
      if (overwriteMode === 'overwrite') {
        const existingTaskIds = tasks.filter(t => {
          if (t.role.toUpperCase() !== targetRole.toUpperCase()) return false;
          const [yStr, mStr] = t.date.split('-');
          return Number(yStr) === selectedYear && Number(mStr) === selectedMonth;
        }).map(t => t.id);

        if (existingTaskIds.length > 0) {
          await deleteMultipleTasks(existingTaskIds);
        }
      }

      // 2. Build synthesized task logs
      const operatorProfile = schoolConfig.operatorProfiles?.[targetRole];
      const petugasName = operatorProfile?.nama || 'Petugas Layanan Operasional';

      const generatedTasks: (Omit<TaskLog, 'id'> & { id?: string })[] = [];
      const generatedTuLetterRecords: (Omit<TuAdminRecord, 'id'> & { id?: string })[] = [];
      const genStamp = Date.now();
      let perpusExtraKeluarCounter = (tuAdminRecords || []).filter(
        r => r.moduleType === 'surat_agenda' && r.jenisAgendaSurat === 'keluar'
      ).length + 1;
      const activeDaySet = new Set(activeWorkdays.map(d => d.dateStr));
      const prevTimeKeyByTemplate: Record<string, string> = {};
      const usedTimeKeysByTemplate: Record<string, Set<string>> = {};

      // Evaluasi seluruh hari dalam bulan untuk mendukung tanggal tertentu (mis. 25, 26) & minggu ke-1 dst.
      monthCalendarDays.forEach((dayInfo) => {
        const isRegularActiveDay = activeDaySet.has(dayInfo.dateStr);

        // Cek apakah ada tugas Dinas Luar / Tugas Lainnya yang menggantikan tugas rutin pada tanggal ini
        const matchingOverrideTemplates = enabledTemplates.filter(tpl => {
          if (!tpl.overrideDay) return false;
          if (tpl.scheduleMode === 'specific_dates') {
            return (tpl.specificDates || []).includes(dayInfo.dayNumber);
          }
          if (tpl.scheduleMode === 'specific_weeks') {
            const weeks = tpl.specificWeeks || [1];
            const days = tpl.specificDays || [1, 2, 3, 4, 5, 6];
            return isRegularActiveDay && weeks.includes(dayInfo.weekOfMonth) && days.includes(dayInfo.dayOfWeek);
          }
          return false;
        });

        const hasDayOverride = matchingOverrideTemplates.length > 0;

        enabledTemplates.forEach((tpl) => {
          const isSpecialSchedule = tpl.scheduleMode === 'specific_dates' || tpl.scheduleMode === 'specific_weeks';
          // Jika tanggal ini ditandai Dinas Luar Penuh (overrideDay), lewati tugas rutin harian, namun tetap izinkan semua entri jadwal tanggal/minggu khusus
          if (hasDayOverride && !tpl.overrideDay && !isSpecialSchedule) {
            return;
          }

          let shouldExecute = false;

          if (tpl.scheduleMode === 'specific_dates') {
            // Tanggal spesifik (mis. tgl 25, 26) — tetap hormati tanggal yang dikunci manual jika bukan override
            const selectedDates = tpl.specificDates || [];
            shouldExecute = selectedDates.includes(dayInfo.dayNumber) && !dayInfo.isUserLocked;
          } else if (tpl.scheduleMode === 'specific_weeks') {
            // Minggu ke-1, ke-2, dst. + pilihan hari (hanya pada hari kerja aktif)
            if (isRegularActiveDay) {
              const allowedWeeks = tpl.specificWeeks || [1];
              const allowedDays = tpl.specificDays || [1, 2, 3, 4, 5, 6];
              shouldExecute = allowedWeeks.includes(dayInfo.weekOfMonth) && allowedDays.includes(dayInfo.dayOfWeek);
            }
          } else if (isRegularActiveDay) {
            if (tpl.scheduleMode === 'every_workday') {
              shouldExecute = true;
            } else if (tpl.scheduleMode === 'specific_days') {
              const allowedDays = tpl.specificDays || [1, 2, 3, 4, 5, 6];
              shouldExecute = allowedDays.includes(dayInfo.dayOfWeek);
            } else if (tpl.scheduleMode === 'weekly_rotation') {
              const rotation = tpl.weeklyRotation || { 
                1: [1, 4], 
                2: [3, 6], 
                3: [1, 4], 
                4: [3, 6], 
                5: [1, 4] 
              };
              const allowedDays = rotation[dayInfo.weekOfMonth] || rotation[1] || [1, 4];
              shouldExecute = allowedDays.includes(dayInfo.dayOfWeek);
            }
          }

          if (!shouldExecute) return;

          const isExternal = isExternalOrOtherTask(tpl.category);

          const resolvedExecutor = tpl.executorName?.trim() || petugasName;
          const resolvedJenisSurat = tpl.jenisSurat?.trim() || '';
          const resolvedPenerimaSurat = tpl.penerimaSurat?.trim() || '';

          if (isExternal) {
            generatedTasks.push({
              role: targetRole,
              date: dayInfo.dateStr,
              category: tpl.category,
              taskType: 'tambahan',
              title: tpl.title.trim() || 'Kegiatan Dinas Luar',
              description: '',
              location: tpl.location.trim() || '-',
              timeStart: '',
              timeEnd: '',
              status: 'selesai',
              volumeUnit: '',
              petugas: resolvedExecutor,
              jenisSurat: resolvedJenisSurat,
              penerimaSurat: resolvedPenerimaSurat,
              notes: ''
            });
            return;
          }

          let timeStart = tpl.baseTimeStart;
          let timeEnd = tpl.baseTimeEnd;

          if (tpl.isTimeRandomized) {
            if (!usedTimeKeysByTemplate[tpl.id]) {
              usedTimeKeysByTemplate[tpl.id] = new Set<string>();
            }
            const randomized = randomizeTaskTimeWindow(tpl.baseTimeStart, tpl.baseTimeEnd, {
              jitterMinutes: tpl.jitterMinutes || 8,
              mode: tpl.timeRandomMode || 'around',
              previousKey: prevTimeKeyByTemplate[tpl.id],
              usedKeys: usedTimeKeysByTemplate[tpl.id]
            });
            timeStart = randomized.startStr;
            timeEnd = randomized.endStr;
            prevTimeKeyByTemplate[tpl.id] = randomized.key;
          }

          const resolvedDescription =
            targetRole === 'PERPUS'
              ? ''
              : tpl.description?.trim()
              ? tpl.description.trim()
              : `Melaksanakan kegiatan ${tpl.title.toLowerCase()} pada area ${tpl.location} dengan target output ${tpl.volumeUnit}. Kondisi terlaksana aman, tertib, dan terdokumentasi resmi.`;

          let finalTitle = tpl.title;
          let finalDescription = resolvedDescription;
          let finalVolumeUnit = tpl.volumeUnit;
          let finalNotes = tpl.notes?.trim() || 'Pekerjaan tuntas tepat waktu sesuai target naskah dinas.';
          let generatedNomorSurat = '';
          let generatedTanggalSurat = '';
          let finalJenisSurat = resolvedJenisSurat;
          const randTag = Math.random().toString(36).slice(2, 6);
          const taskId = `tsk-gen-${genStamp}-${generatedTasks.length}-${randTag}`;
          let linkedTuId: string | undefined;

          if (tpl.letterBatchMeta) {
            const meta = tpl.letterBatchMeta;
            const isKeluar = meta.jenisAgendaSurat === 'keluar';
            const dynamicNomorSurat = isKeluar
              ? buildSequentialFixedLetterNumber(meta.startSequence, meta.sequenceOffset, selectedMonth, selectedYear)
              : (meta.manualNomorSurat || '-');

            generatedNomorSurat = dynamicNomorSurat;
            generatedTanggalSurat = dayInfo.dateStr;
            if (!finalJenisSurat && isKeluar) {
              finalJenisSurat = 'Surat Keluar';
            }
            finalTitle = `${isKeluar ? 'Surat Keluar' : 'Surat Masuk'} (${dynamicNomorSurat}) - ${meta.perihal}`;
            finalDescription = targetRole === 'PERPUS'
              ? ''
              : `${isKeluar ? 'Pembuatan & registrasi nomor surat keluar dinas' : 'Pencatatan agenda surat masuk'}: No. Surat ${dynamicNomorSurat} | ${isKeluar ? 'Tujuan' : 'Asal'}: ${meta.asalAtauTujuan} | Perihal: ${meta.perihal}${meta.disposisi ? ` | Disposisi: ${meta.disposisi}` : ''}`;
            finalVolumeUnit = `1 surat ${isKeluar ? 'keluar' : 'masuk'} (${dynamicNomorSurat})`;
            finalNotes = `No. Surat: ${dynamicNomorSurat} · ${isKeluar ? 'Tujuan' : 'Asal'}: ${meta.asalAtauTujuan}`;

            if (targetRole === 'TU' || targetRole === 'PERPUS') {
              linkedTuId = `tuadm-gen-${genStamp}-${generatedTuLetterRecords.length}-${randTag}`;
              generatedTuLetterRecords.push({
                id: linkedTuId,
                role: 'TU',
                sourceRole: targetRole,
                sourceLabel:
                  targetRole === 'PERPUS'
                    ? 'Layanan Perpustakaan (Cepat AI)'
                    : 'Tata Usaha (Cepat AI)',
                linkedTaskId: taskId,
                moduleType: 'surat_agenda',
                tanggal: dayInfo.dateStr,
                tanggalSurat: dayInfo.dateStr,
                jenisAgendaSurat: meta.jenisAgendaSurat,
                nomorAgenda: meta.nomorAgenda || incrementLetterSequence(meta.startSequence, meta.sequenceOffset) || '001',
                nomorSurat: dynamicNomorSurat,
                asalAtauTujuan: meta.asalAtauTujuan,
                perihal: meta.perihal,
                disposisi: meta.disposisi || '',
                statusAgenda: 'terarsip',
                petugas: resolvedExecutor,
                keterangan: `Dibuat otomatis via Cepat AI ${targetRole === 'PERPUS' ? 'Perpustakaan' : 'TU'} (${MONTH_NAMES[selectedMonth - 1]} ${selectedYear})`
              });
            }
          } else if (
            targetRole === 'PERPUS' &&
            (finalJenisSurat === 'Surat Keluar' || tpl.category === 'surat_keluar')
          ) {
            linkedTuId = `tuadm-gen-${genStamp}-${generatedTuLetterRecords.length}-${randTag}`;
            generatedTanggalSurat = dayInfo.dateStr;
            const agendaNo = String(perpusExtraKeluarCounter++).padStart(3, '0');
            if (!finalJenisSurat) {
              finalJenisSurat = 'Surat Keluar';
            }
            generatedTuLetterRecords.push({
              id: linkedTuId,
              role: 'TU',
              sourceRole: 'PERPUS',
              sourceLabel: 'Layanan Perpustakaan (Jurnal Harian)',
              linkedTaskId: taskId,
              moduleType: 'surat_agenda',
              tanggal: dayInfo.dateStr,
              tanggalSurat: dayInfo.dateStr,
              jenisAgendaSurat: 'keluar',
              nomorAgenda: agendaNo,
              nomorSurat: generatedNomorSurat || '-',
              asalAtauTujuan: resolvedPenerimaSurat || tpl.location || 'Pihak / Instansi Terkait',
              perihal: finalTitle,
              disposisi: '',
              statusAgenda: 'terarsip',
              petugas: resolvedExecutor,
              keterangan: finalNotes
            });
          }

          generatedTasks.push({
            id: taskId,
            role: targetRole,
            date: dayInfo.dateStr,
            category: tpl.category,
            taskType: tpl.taskType,
            title: finalTitle,
            description: finalDescription,
            location: tpl.location,
            timeStart,
            timeEnd,
            status: 'selesai',
            volumeUnit: finalVolumeUnit,
            petugas: resolvedExecutor,
            jenisSurat: finalJenisSurat,
            nomorSurat: generatedNomorSurat,
            tanggalSurat: generatedTanggalSurat,
            penerimaSurat: resolvedPenerimaSurat,
            notes: finalNotes,
            ...(linkedTuId ? { sourceTuAdminId: linkedTuId } : {})
          });
        });
      });

      if (generatedTasks.length === 0) {
        showModalNotice('Tidak ada tugas yang cocok dengan jadwal tanggal/minggu yang dipilih pada bulan ini.', false);
        setIsGenerating(false);
        return;
      }

      // 3. Batch import tasks into AppContext (auto-syncs to Lapor Bulanan)
      importTasks(generatedTasks);
      if ((targetRole === 'TU' || targetRole === 'PERPUS') && generatedTuLetterRecords.length > 0) {
        await importTuAdminRecords(generatedTuLetterRecords);
      }

      // 4. If sync to monthly report: auto generate & save monthly report
      if (syncToReport) {
        setTimeout(() => {
          try {
            const freshReport = generateMonthlyReportFromTasks(targetRole, selectedMonth, selectedYear, true);
            freshReport.approvalStatus = 'disahkan_kepsek';
            saveMonthlyReport(freshReport);
          } catch (e) {
            console.error('Error auto-syncing monthly report:', e);
          }
        }, 250);
      }

      const roleLabels: Record<RoleType, string> = {
        TU: 'Tata Usaha (TU)',
        PENJAGA: 'Penjaga Sekolah',
        SERVICE: 'Layanan Kebersihan (Service)',
        PERPUS: 'Perpustakaan',
        LAB_IPA: 'Laboratorium IPA'
      };

      setGenerationSummary({
        totalDays: activeWorkdays.length,
        totalTasks: generatedTasks.length,
        monthName: MONTH_NAMES[selectedMonth - 1],
        year: selectedYear,
        roleName: roleLabels[targetRole],
        holidayCount: calendarStats.holidays,
        lockedCount: calendarStats.locked
      });

    } catch (err: any) {
      showModalNotice('Gagal membuat laporan: ' + err.message, false);
    } finally {
      setIsGenerating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden relative">
        
        {/* ===================================================================
            FASE 1: VERIFIKASI KODE TERSEMBUNYI (ARIF SETIAWAN)
            =================================================================== */}
        {!isUnlocked ? (
          <div className="p-6 sm:p-10 flex flex-col items-center justify-center text-center max-w-lg mx-auto my-auto">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-amber-500 to-indigo-600 flex items-center justify-center text-white shadow-xl shadow-indigo-500/20 mb-6">
              <Lock className="w-10 h-10 animate-pulse" />
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Otorisasi Fitur Tersembunyi</span>
            </div>

            <h2 className="text-2xl font-black text-slate-900 tracking-tight">
              Kecerdasan Tersembunyi
            </h2>
            <p className="text-slate-600 text-xs sm:text-sm mt-1.5 leading-relaxed">
              Fitur cerdas ini digunakan sewaktu-waktu untuk membuat laporan bulanan dadakan atau secara instan pada semua layanan dengan penyesuaian kalender libur nasional dan rotasi hari kerja realistis. Masukkan kode otorisasi resmi untuk melanjutkan.
            </p>

            <form onSubmit={handleVerifyPasscode} className="w-full mt-6 space-y-4">
              <div>
                <input
                  type="text"
                  autoFocus
                  value={passcodeInput}
                  onChange={(e) => {
                    setPasscodeInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder="Ketik kode tersembunyi di sini..."
                  className="w-full text-center tracking-widest uppercase font-bold text-base sm:text-lg px-4 py-3.5 bg-slate-50 border-2 border-slate-300 rounded-2xl focus:outline-hidden focus:border-indigo-600 focus:bg-white transition-all shadow-inner"
                />
              </div>

              {authError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center gap-2 text-left animate-shake">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
                  <span className="font-semibold">{authError}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-1/3 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-3 px-4 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-bold rounded-2xl text-xs sm:text-sm shadow-lg shadow-indigo-600/25 transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Buka Akses Cerdas</span>
                </button>
              </div>
            </form>
          </div>
        ) : generationSummary ? (
          /* ===================================================================
             FASE 3: RINGKASAN HASIL GENERASI SUKSES
             =================================================================== */
          <div className="p-6 sm:p-10 flex flex-col items-center justify-center text-center max-w-lg mx-auto my-auto space-y-5 animate-in zoom-in-95 duration-200">
            <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center border-4 border-emerald-200 shadow-xl shadow-emerald-500/10">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div>
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold uppercase tracking-wider">
                Berhasil Dibuat Secara Instan!
              </span>
              <h3 className="text-2xl font-black text-slate-900 mt-2">
                Lapor Bulanan Siap Dicetak
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Kecerdasan tersembunyi telah berhasil menyusun seluruh rincian tugas operasional dan menyinkronkan Laporan Bulanan resmi.
              </p>
            </div>

            <div className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500">Layanan Operasional:</span>
                <span className="font-bold text-slate-900">{generationSummary.roleName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500">Periode Pelaksanaan:</span>
                <span className="font-bold text-indigo-700">
                  {generationSummary.monthName} {generationSummary.year}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500">Hari Kerja Aktif:</span>
                <span className="font-bold text-emerald-700">{generationSummary.totalDays} Hari Kerja</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500">Libur Nasional / Terkunci Dikecualikan:</span>
                <span className="font-bold text-rose-700">
                  {generationSummary.holidayCount + generationSummary.lockedCount} Hari Libur (Tidak Ada Log)
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Total Tugas Terjadwal:</span>
                <span className="font-bold text-blue-700">{generationSummary.totalTasks} Tugas Operasional</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 w-full pt-2">
              <button
                type="button"
                onClick={() => {
                  setGenerationSummary(null);
                  onClose();
                  if (onOpenReport) {
                    onOpenReport(selectedMonth, selectedYear, targetRole);
                  } else {
                    setActiveNavTab('monthly');
                  }
                }}
                className="w-full sm:flex-1 px-5 py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 transition cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Buka Lapor Bulanan ({generationSummary.monthName})</span>
              </button>
              <button
                type="button"
                onClick={() => setGenerationSummary(null)}
                className="w-full sm:w-auto px-5 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs sm:text-sm transition cursor-pointer"
              >
                Kembali ke Konfigurasi
              </button>
            </div>
          </div>
        ) : (
          /* ===================================================================
             FASE 2: PANEL KECERDASAN TERSEMBUNYI (KONFIGURASI LENGKAP)
             =================================================================== */
          <>
            {/* Modal Header */}
            <div className="shrink-0 px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-400 to-indigo-500 flex items-center justify-center shadow">
                  <Sparkles className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm sm:text-base text-white">Generator Cerdas Laporan Bulanan Instan</h3>
                    <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold rounded-full">
                      Kecerdasan Aktif
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Otorisasi Terverifikasi: <strong>ARIF SETIAWAN</strong> · Otomatisasi Logbook Harian & Rekap Lapor Bulanan Realistis
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: Scrollable */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6 text-slate-800">
              {modalNotice && (
                <div className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                  modalNotice.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}>
                  <span>{modalNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setModalNotice(null)}
                    className="text-current opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              
              {/* 1. Pilih Akun / Layanan Operasional (Dibatasi sesuai akun yang didaftarkan) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-blue-600" />
                    <span>
                      {restrictedRole
                        ? '1. Layanan Operasional Akun Terdaftar:'
                        : '1. Pilih Akun / Layanan Operasional:'}
                    </span>
                  </label>
                  {restrictedRole && (
                    <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                      Terkunci sesuai akun layanan terdaftar
                    </span>
                  )}
                </div>
                <div className={`grid gap-2 ${restrictedRole ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-5'}`}>
                  {[
                    { role: 'PENJAGA' as RoleType, label: 'Penjaga Sekolah', icon: Shield },
                    { role: 'TU' as RoleType, label: 'Tata Usaha', icon: Building2 },
                    { role: 'SERVICE' as RoleType, label: 'Kebersihan', icon: Sparkles },
                    { role: 'PERPUS' as RoleType, label: 'Perpustakaan', icon: BookOpen },
                    { role: 'LAB_IPA' as RoleType, label: 'Lab IPA', icon: FlaskConical }
                  ]
                    .filter((item) => !restrictedRole || item.role === restrictedRole)
                    .map((item) => {
                      const Icon = item.icon;
                      const isSelected = targetRole === item.role;
                      return (
                        <button
                          key={item.role}
                          type="button"
                          onClick={() => handleSwitchRole(item.role)}
                          className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between cursor-pointer ${
                            isSelected
                              ? 'bg-blue-50/90 border-blue-600 ring-2 ring-blue-500/20 shadow-xs'
                              : 'bg-slate-50 border-slate-200 hover:border-slate-300 hover:bg-slate-100/70 text-slate-600'
                          }`}
                        >
                          <Icon className={`w-5 h-5 mb-2 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
                          <div>
                            <span className={`block text-xs font-bold ${isSelected ? 'text-blue-950' : 'text-slate-700'}`}>
                              {item.label}
                            </span>
                            <span className="text-[10px] text-slate-400 block font-mono">
                              {item.role}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* 2. Pengaturan Periode & Kalender Hari Libur Nasional & Tanggal Terkunci */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Bulan Laporan</span>
                    </label>
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                    >
                      {MONTH_NAMES.map((name, idx) => (
                        <option key={idx + 1} value={idx + 1}>
                          Bulan {idx + 1} - {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Tahun Anggaran</span>
                    </label>
                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                    >
                      {[2024, 2025, 2026, 2027, 2028].map((y) => (
                        <option key={y} value={y}>
                          Tahun {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <Settings2 className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Sistem Hari Kerja</span>
                    </label>
                    <select
                      value={workdayMode}
                      onChange={(e) => setWorkdayMode(e.target.value as any)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="senin-sabtu">Senin s/d Sabtu (6 Hari Kerja)</option>
                      <option value="senin-jumat">Senin s/d Jumat (5 Hari Kerja)</option>
                    </select>
                  </div>
                </div>

                {/* Sub-panel Kalender Nasional & Tanggal Terkunci (Libur Puasa / Hari Kerja) */}
                <div className="pt-3 border-t border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-rose-600" />
                      <span className="text-xs font-bold text-slate-800">
                        Kalender Nasional & Tanggal Libur/Terkunci ({MONTH_NAMES[selectedMonth - 1]} {selectedYear})
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={handleLockRamadanHolidays}
                        className="px-2.5 py-1 text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 rounded-lg flex items-center gap-1 transition cursor-pointer"
                        title="Kunci hari libur khusus puasa ramadhan / idul fitri"
                      >
                        <Lock className="w-3 h-3 text-amber-700" />
                        <span>Kunci Libur Puasa / Hari Raya</span>
                      </button>

                      {lockedDates.size > 0 && (
                        <button
                          type="button"
                          onClick={handleUnlockAll}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center gap-1 transition cursor-pointer"
                        >
                          <Unlock className="w-3 h-3 text-slate-500" />
                          <span>Buka Semua ({lockedDates.size})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowCalendarView(!showCalendarView)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <span>{showCalendarView ? 'Sembunyikan Kalender' : 'Tampilkan Kalender'}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showCalendarView ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {/* Summary badges */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold mb-3">
                    <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-300 rounded-lg flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                      <span>Hari Kerja Aktif: <strong>{calendarStats.active} hari</strong> (Dibuatkan Log Tugas)</span>
                    </span>
                    <span className="px-2.5 py-1 bg-slate-100 text-slate-700 border border-slate-300 rounded-lg flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                      <span>Hari Minggu: <strong>{calendarStats.sundays} hari</strong></span>
                    </span>
                    {calendarStats.holidays > 0 && (
                      <span className="px-2.5 py-1 bg-rose-50 text-rose-800 border border-rose-300 rounded-lg flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-rose-600"></span>
                        <span>Libur Nasional: <strong>{calendarStats.holidays} hari</strong></span>
                      </span>
                    )}
                    {calendarStats.locked > 0 && (
                      <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-300 rounded-lg flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-amber-600" />
                        <span>Terkunci Pengguna: <strong>{calendarStats.locked} hari</strong></span>
                      </span>
                    )}
                  </div>

                  {/* Interactive Date Grid */}
                  {showCalendarView && (
                    <div className="bg-white border border-slate-200 rounded-xl p-3">
                      <p className="text-[10.5px] text-slate-500 mb-2">
                        💡 <strong>Petunjuk:</strong> Klik pada kartu tanggal untuk <strong>MENGUNCI (LOCK)</strong> atau <strong>MEMBUKA (UNLOCK)</strong>. Sistem otomatis tidak akan membuat tugas harian pada tanggal merah, hari Minggu, dan tanggal yang dikunci.
                      </p>

                      <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-7 gap-1.5 max-h-56 overflow-y-auto p-1">
                        {monthCalendarDays.map((d) => {
                          const isClickable = !d.isSunday && !d.isNationalHoliday;
                          return (
                            <button
                              key={d.dateStr}
                              type="button"
                              onClick={() => isClickable && handleToggleLockDate(d.dateStr)}
                              disabled={!isClickable}
                              className={`p-2 rounded-xl text-left border transition relative flex flex-col justify-between ${
                                d.isSunday
                                  ? 'bg-slate-100 border-slate-200 text-slate-400 opacity-60 cursor-not-allowed'
                                  : d.isNationalHoliday
                                  ? 'bg-rose-50 border-rose-200 text-rose-800 cursor-not-allowed'
                                  : d.isUserLocked
                                  ? 'bg-amber-100 border-amber-400 text-amber-950 font-bold ring-2 ring-amber-400/40 cursor-pointer'
                                  : 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400 text-emerald-950 cursor-pointer'
                              }`}
                              title={
                                d.isNationalHoliday 
                                  ? `Libur Nasional: ${d.holidayName}` 
                                  : d.isSunday 
                                  ? 'Hari Minggu (Libur)' 
                                  : d.isUserLocked 
                                  ? 'Dikunci (Klik untuk membuka)' 
                                  : 'Hari Kerja Aktif (Klik untuk mengunci)'
                              }
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs">{d.dayNumber}</span>
                                <span className="text-[9.5px] font-semibold uppercase">{d.dayName.substring(0, 3)}</span>
                              </div>

                              <div className="mt-1">
                                {d.isSunday ? (
                                  <span className="text-[9px] text-slate-500 font-mono">Minggu</span>
                                ) : d.isNationalHoliday ? (
                                  <span className="text-[9px] font-bold text-rose-700 truncate block">
                                    {d.holidayName || 'Libur'}
                                  </span>
                                ) : d.isUserLocked ? (
                                  <span className="text-[9px] text-amber-800 font-bold flex items-center gap-0.5">
                                    <Lock className="w-2.5 h-2.5" />
                                    <span>Terkunci</span>
                                  </span>
                                ) : (
                                  <span className="text-[9px] text-emerald-700 font-semibold flex items-center gap-0.5">
                                    <Check className="w-2.5 h-2.5" />
                                    <span>Kerja</span>
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Pengaturan Rincian Tugas Operasional & Penjadwalan Waktu Hari */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Shuffle className="w-3.5 h-3.5 text-blue-600" />
                      <span>2. Rincian Tugas Operasional & Pengaturan Waktu Hari:</span>
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Sesuaikan tugas, jam buka/tutup, pengacakan otomatis, dan rotasi hari kerja (misal: Senin & Kamis pada Minggu I, Rabu & Sabtu pada Minggu II).
                    </p>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleResetToDefault}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1 transition cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Muat Preset Standar</span>
                    </button>
                    {roleLetterDuty.enabled && (
                      <button
                        type="button"
                        onClick={handleOpenTuLetterBatch}
                        className={`px-3 py-1 text-[11px] font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition cursor-pointer border ${
                          showTuLetterBatch
                            ? 'bg-sky-700 text-white border-sky-800'
                            : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
                        }`}
                        title="Buat & catat sekaligus beberapa Surat Masuk / Surat Keluar beda tanggal dengan penomoran otomatis berkelanjutan"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Surat Masuk / Keluar Sekaligus</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowSameDateBatch(prev => !prev)}
                      className={`px-3 py-1 text-[11px] font-bold rounded-lg flex items-center gap-1 shadow-xs transition cursor-pointer border ${
                        showSameDateBatch
                          ? 'bg-indigo-700 text-white border-indigo-800'
                          : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-indigo-300'
                      }`}
                      title="Buat cepat beberapa surat atau kegiatan pada 1 tanggal yang sama (mis. tgl 28 sebanyak 3 surat)"
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>Buat Cepat Banyak Tugas / Surat (1 Tanggal)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddDinasLuarTask}
                      className="px-3 py-1 text-[11px] font-bold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg flex items-center gap-1 shadow-xs transition cursor-pointer"
                      title="Tambah tugas luar / dinas luar pada tanggal 25, 26 atau minggu ke-1 dst. dengan keterangan bebas"
                    >
                      <Plus className="w-3.5 h-3.5 text-amber-700" />
                      <span>Tugas Lainnya / Dinas Luar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddCustomTask}
                      className="px-3 py-1 text-[11px] font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1 shadow-xs transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Tugas</span>
                    </button>
                  </div>
                </div>

                {/* Datalists Lokasi Kontekstual */}
                <datalist id="ai-gen-workplace-locs">
                  {workplaceLocationOptions.map(loc => (
                    <option key={loc} value={loc} />
                  ))}
                </datalist>
                <datalist id="ai-gen-external-locs">
                  {externalLocationOptions.map(loc => (
                    <option key={loc} value={loc} />
                  ))}
                </datalist>

                {/* Panel Pendataan Sekaligus Surat Masuk & Surat Keluar (untuk Layanan dgn Tupoksi / Tugas Tambahan Surat) */}
                {roleLetterDuty.enabled && showTuLetterBatch && (
                  <div className="mb-4 p-4 bg-sky-50/80 border-2 border-sky-300 rounded-2xl space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs sm:text-sm font-extrabold text-sky-950 flex items-center gap-1.5">
                          <Mail className="w-4 h-4 text-sky-700" />
                          <span>Pendataan Sekaligus Pembuatan &amp; Agenda Surat — {targetRole} ({MONTH_NAMES[selectedMonth - 1]} {selectedYear})</span>
                        </h4>
                        <p className="text-[11px] text-sky-900/80 mt-0.5">
                          Format nomor surat keluar terkunci otomatis:{' '}
                          <code className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-sky-200 text-slate-900">
                            {FIXED_CLASSIFICATION_CODE}/   /{FIXED_SCHOOL_LETTER_NAME}/{toRomanMonthNumber(selectedMonth)}/{selectedYear}
                          </code>
                          {' '}— isi <strong>Nomor Urut Awal</strong> &amp; <strong>Jumlah Surat</strong> per tanggal, sistem otomatis melanjutkan nomor berurutan.
                        </p>
                        {roleLetterDuty.matchedLabels.length > 0 && (
                          <p className="text-[10.5px] text-sky-800 mt-1">
                            Tupoksi/Tugas surat terdeteksi: <strong>{roleLetterDuty.matchedLabels.join(' · ')}</strong>
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowTuLetterBatch(false)}
                        className="text-slate-500 hover:text-slate-800 p-1 rounded cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-3">
                      {tuLetterGroups.map((group, gIdx) => {
                        const isKeluar = group.jenisAgendaSurat === 'keluar';
                        const daysInSelectedMonth = new Date(selectedYear, selectedMonth, 0).getDate();
                        const romanMonth = toRomanMonthNumber(selectedMonth);
                        const suggestedContinuation = gIdx > 0 ? getSuggestedNextSeqForGroup(gIdx, group.jenisAgendaSurat) : '';

                        return (
                          <div key={group.id} className="bg-white border border-sky-200 rounded-xl p-3 space-y-2.5 shadow-2xs">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                              <span className="text-xs font-extrabold text-sky-900 flex items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800">Kelompok #{gIdx + 1}</span>
                                <span>
                                  Tgl {group.dayOfMonth} {MONTH_NAMES[selectedMonth - 1]} {selectedYear} · {group.count} {isKeluar ? 'Surat Keluar' : 'Surat Masuk'} ({(group.taskType || roleLetterDuty.defaultTaskType) === 'pokok' ? 'Tupoksi Pokok' : 'Tugas Tambahan'})
                                </span>
                              </span>
                              {tuLetterGroups.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTuLetterGroup(group.id)}
                                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Hapus Kelompok</span>
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
                              <div>
                                <label className="block text-[10.5px] font-bold text-slate-700 mb-1">Jenis Surat:</label>
                                <select
                                  value={group.jenisAgendaSurat}
                                  onChange={(e) => {
                                    const nextJenis = e.target.value as 'keluar' | 'masuk';
                                    const autoSeq = gIdx > 0
                                      ? getSuggestedNextSeqForGroup(gIdx, nextJenis)
                                      : suggestNextSequenceForActiveRole(nextJenis);
                                    handleUpdateTuLetterGroup(group.id, g => ({
                                      ...g,
                                      jenisAgendaSurat: nextJenis,
                                      startSequence: autoSeq
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg font-bold text-slate-900"
                                >
                                  <option value="keluar">Surat Keluar (No. Tetap Sekolah)</option>
                                  <option value="masuk">Surat Masuk (Agenda Masuk)</option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10.5px] font-bold text-slate-700 mb-1">Klasifikasi Tugas:</label>
                                <select
                                  value={group.taskType || roleLetterDuty.defaultTaskType}
                                  onChange={(e) => {
                                    const nextType = e.target.value as 'pokok' | 'tambahan';
                                    handleUpdateTuLetterGroup(group.id, g => ({ ...g, taskType: nextType }));
                                  }}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg font-bold text-slate-900"
                                >
                                  <option value="pokok">Tugas Pokok (Tupoksi)</option>
                                  <option value="tambahan">Tugas Tambahan</option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10.5px] font-bold text-slate-700 mb-1">Tanggal Surat:</label>
                                <select
                                  value={group.dayOfMonth}
                                  onChange={(e) => {
                                    const d = Number(e.target.value);
                                    handleUpdateTuLetterGroup(group.id, g => ({ ...g, dayOfMonth: d }));
                                  }}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg font-bold text-slate-900"
                                >
                                  {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map(d => (
                                    <option key={d} value={d}>Tanggal {d} {MONTH_NAMES[selectedMonth - 1]}</option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10.5px] font-bold text-slate-700 mb-1">Jumlah Surat:</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={group.count}
                                  onChange={(e) => {
                                    const nextCount = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                                    handleUpdateTuLetterGroup(group.id, g => ({
                                      ...g,
                                      count: nextCount,
                                      rows: createTuLetterRows(nextCount, activeRoleOperatorName, g.rows)
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg font-bold text-slate-900"
                                />
                              </div>

                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[10.5px] font-bold text-sky-900">
                                    {isKeluar ? 'Nomor Urut Awal:' : 'No. Agenda Awal:'}
                                  </label>
                                  {gIdx > 0 && suggestedContinuation && suggestedContinuation !== group.startSequence && (
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateTuLetterGroup(group.id, g => ({ ...g, startSequence: suggestedContinuation }))}
                                      className="text-[10px] font-bold text-sky-700 hover:underline cursor-pointer"
                                    >
                                      Lanjutkan ({suggestedContinuation})
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  value={group.startSequence}
                                  onChange={(e) => {
                                    const val = e.target.value.replace(/\//g, '');
                                    handleUpdateTuLetterGroup(group.id, g => ({ ...g, startSequence: val }));
                                  }}
                                  placeholder={isKeluar ? 'Mis. 20 atau 112' : 'Mis. 001'}
                                  className="w-full px-2.5 py-1.5 bg-white border border-sky-400 rounded-lg font-mono font-bold text-slate-900 focus:ring-2 focus:ring-sky-500"
                                />
                              </div>
                            </div>

                            {isKeluar && (
                              <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono">
                                <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                                <span className="font-bold text-slate-700">{FIXED_CLASSIFICATION_CODE}</span>
                                <span className="text-slate-400">/</span>
                                <span className="px-1.5 py-0.5 bg-sky-100 text-sky-900 font-extrabold rounded">
                                  {group.startSequence.trim()
                                    ? (group.count > 1
                                        ? `${group.startSequence.trim()} s.d. ${incrementLetterSequence(group.startSequence, group.count - 1)}`
                                        : group.startSequence.trim())
                                    : '   '}
                                </span>
                                <span className="text-slate-400">/</span>
                                <span className="font-bold text-slate-700">{FIXED_SCHOOL_LETTER_NAME}</span>
                                <span className="text-slate-400">/</span>
                                <span className="px-1.5 py-0.5 bg-sky-100 text-sky-900 font-extrabold rounded">{romanMonth}</span>
                                <span className="text-slate-400">/</span>
                                <span className="font-bold text-slate-700">{selectedYear}</span>
                              </div>
                            )}

                            {/* Isi cepat massal tujuan/asal & perihal */}
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-50/80 p-2 rounded-lg border border-slate-200/80 text-xs">
                              <div className="sm:col-span-4">
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  {isKeluar ? 'Tujuan Umum (Opsional isi semua):' : 'Asal Umum (Opsional isi semua):'}
                                </label>
                                <input
                                  type="text"
                                  value={group.defaultAsalAtauTujuan}
                                  onChange={(e) => handleUpdateTuLetterGroup(group.id, g => ({ ...g, defaultAsalAtauTujuan: e.target.value }))}
                                  placeholder={isKeluar ? 'Contoh: Dinas Pendidikan / Wali Murid' : 'Contoh: Dinas Pendidikan Kab. Batang Hari'}
                                  className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-[11px]"
                                />
                              </div>
                              <div className="sm:col-span-5">
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Perihal Umum (Opsional isi semua):
                                </label>
                                <input
                                  type="text"
                                  value={group.defaultPerihal}
                                  onChange={(e) => handleUpdateTuLetterGroup(group.id, g => ({ ...g, defaultPerihal: e.target.value }))}
                                  placeholder="Contoh: Surat Keterangan / Undangan Rapat..."
                                  className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-[11px]"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <button
                                  type="button"
                                  onClick={() => handleApplyGroupDefaultsToRows(group.id)}
                                  className="w-full px-2.5 py-1.5 bg-white hover:bg-sky-50 text-sky-800 border border-sky-300 rounded text-[11px] font-bold cursor-pointer"
                                >
                                  Terapkan ke {group.count} Baris
                                </button>
                              </div>
                            </div>

                            {/* Rincian per nomor surat berurutan */}
                            <div className="space-y-1.5">
                              {group.rows.map((row, rIdx) => {
                                const computedNoSurat = isKeluar
                                  ? buildSequentialFixedLetterNumber(group.startSequence, rIdx, selectedMonth, selectedYear)
                                  : row.nomorSuratManual;
                                const computedAgenda = incrementLetterSequence(group.startSequence, rIdx);

                                return (
                                  <div key={rIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center bg-slate-50 p-1.5 rounded-lg border border-slate-200 text-xs">
                                    <div className="sm:col-span-4 flex items-center gap-1.5 min-w-0">
                                      <span className="px-1.5 py-0.5 bg-sky-600 text-white rounded text-[10px] font-bold shrink-0">
                                        #{rIdx + 1}
                                      </span>
                                      {isKeluar ? (
                                        <code className="text-[10.5px] font-mono font-bold text-slate-900 truncate" title={computedNoSurat}>
                                          {computedNoSurat}
                                        </code>
                                      ) : (
                                        <input
                                          type="text"
                                          value={computedNoSurat}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            handleUpdateTuLetterGroup(group.id, g => ({
                                              ...g,
                                              rows: g.rows.map((it, idx) => idx === rIdx ? { ...it, nomorSuratManual: val } : it)
                                            }));
                                          }}
                                          placeholder={`No. Surat Masuk (Agenda #${computedAgenda || rIdx + 1})`}
                                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-mono text-[11px]"
                                        />
                                      )}
                                    </div>
                                    <input
                                      type="text"
                                      value={row.asalAtauTujuan}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        handleUpdateTuLetterGroup(group.id, g => ({
                                          ...g,
                                          rows: g.rows.map((it, idx) => idx === rIdx ? { ...it, asalAtauTujuan: val } : it)
                                        }));
                                      }}
                                      placeholder={isKeluar ? 'Tujuan surat...' : 'Asal / pengirim surat...'}
                                      className="sm:col-span-3 px-2 py-1 bg-white border border-slate-200 rounded text-[11px]"
                                    />
                                    <input
                                      type="text"
                                      value={row.perihal}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        handleUpdateTuLetterGroup(group.id, g => ({
                                          ...g,
                                          rows: g.rows.map((it, idx) => idx === rIdx ? { ...it, perihal: val } : it)
                                        }));
                                      }}
                                      placeholder="Perihal surat..."
                                      className="sm:col-span-3 px-2 py-1 bg-white border border-slate-200 rounded text-[11px]"
                                    />
                                    <input
                                      type="text"
                                      value={row.executorName}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        handleUpdateTuLetterGroup(group.id, g => ({
                                          ...g,
                                          rows: g.rows.map((it, idx) => idx === rIdx ? { ...it, executorName: val } : it)
                                        }));
                                      }}
                                      placeholder="Pelaksana..."
                                      className="sm:col-span-2 px-2 py-1 bg-white border border-slate-200 rounded text-[11px]"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleAddTuLetterGroup}
                        className="px-3 py-1.5 text-xs font-bold text-sky-900 bg-white hover:bg-sky-100 border border-sky-300 rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ Tambah Tanggal / Kelompok Surat Lain</span>
                      </button>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleAddTuLettersToQueue}
                          className="px-3.5 py-1.5 text-xs font-bold text-sky-900 bg-sky-100 hover:bg-sky-200 border border-sky-300 rounded-lg cursor-pointer"
                        >
                          Masukkan ke Antrean Cepat AI ({totalTuBatchLetters} Surat)
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveTuLettersDirectNow}
                          disabled={isSavingTuBatchDirect}
                          className="px-4 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-lg shadow-xs cursor-pointer"
                        >
                          {isSavingTuBatchDirect
                            ? 'Menyimpan...'
                            : `Simpan Langsung ${totalTuBatchLetters} Surat Sekarang`}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Panel Buat Cepat Banyak Surat/Tugas di 1 Tanggal (mis. Tgl 28 x 3 Surat) */}
                {showSameDateBatch && (
                  <div className="mb-4 p-4 bg-indigo-50/70 border-2 border-indigo-200 rounded-2xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                          <CalendarDays className="w-4 h-4 text-indigo-600" />
                          <span>Buat Cepat Banyak Surat / Tugas di 1 Tanggal (Misal Tanggal 28 × 3 Surat)</span>
                        </h4>
                        <p className="text-[11px] text-indigo-800/80">
                          Pilih tanggal 1 kali, lalu isi beberapa baris yang dibedakan judul surat/kegiatan, tempat lokasi, dan nama yang menjalankan tugas.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowSameDateBatch(false)}
                        className="text-slate-500 hover:text-slate-800 p-1 rounded cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div>
                        <label className="block text-[10.5px] font-bold text-indigo-950 mb-1">
                          Tanggal Pelaksanaan:
                        </label>
                        <select
                          value={batchDate}
                          onChange={(e) => setBatchDate(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white border border-indigo-300 rounded-lg font-bold text-slate-900"
                        >
                          {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                            <option key={d} value={d}>Tanggal {d} {MONTH_NAMES[selectedMonth - 1]}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-indigo-950 mb-1">
                          Jenis &amp; Penyesuaian Lokasi:
                        </label>
                        <select
                          value={batchKind}
                          onChange={(e) => setBatchKind(e.target.value as 'tempat_kerja' | 'dinas_luar')}
                          className="w-full px-2.5 py-1.5 bg-white border border-indigo-300 rounded-lg font-semibold text-slate-900"
                        >
                          <option value="tempat_kerja">Pembuatan Surat / Tugas di Tempat Kerja</option>
                          <option value="dinas_luar">Dinas Luar / Tugas Lainnya (Luar Sekolah)</option>
                        </select>
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-indigo-950 bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 cursor-pointer w-full">
                          <input
                            type="checkbox"
                            checked={batchOverrideDay}
                            onChange={(e) => setBatchOverrideDay(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-indigo-600"
                          />
                          <span>Gantikan tugas rutin tgl ini</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {batchRows.map((row, rIdx) => (
                        <div key={rIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded-xl border border-indigo-100">
                          <span className="sm:col-span-1 text-[11px] font-bold text-indigo-700 text-center">
                            #{rIdx + 1}
                          </span>
                          <select
                            value={row.jenisSurat}
                            onChange={(e) => setBatchRows(prev => prev.map((it, idx) => idx === rIdx ? { ...it, jenisSurat: e.target.value } : it))}
                            className="sm:col-span-2 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold"
                          >
                            <option value="">Jenis Surat (Opt)</option>
                            <option value="Surat Keluar">Surat Keluar</option>
                            <option value="Surat Tugas">Surat Tugas</option>
                            <option value="Pembuatan SK">Pembuatan SK</option>
                            <option value="Surat Pengantar">Surat Pengantar</option>
                            <option value="Surat Permohonan">Surat Permohonan</option>
                            <option value="Surat Izin">Surat Izin</option>
                            <option value="Surat Izin Orang Tua">Surat Izin Orang Tua</option>
                            <option value="Surat Sakit">Surat Sakit</option>
                            <option value="Surat Lainnya">Surat Lainnya</option>
                          </select>
                          <input
                            type="text"
                            value={row.title}
                            onChange={(e) => setBatchRows(prev => prev.map((it, idx) => idx === rIdx ? { ...it, title: e.target.value } : it))}
                            placeholder={`Judul surat / kegiatan ke-${rIdx + 1}...`}
                            className="sm:col-span-3 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium"
                          />
                          <input
                            type="text"
                            value={row.penerimaSurat}
                            onChange={(e) => setBatchRows(prev => prev.map((it, idx) => idx === rIdx ? { ...it, penerimaSurat: e.target.value } : it))}
                            placeholder="Penerima surat (mis. Zubaidi, S.Ag.)"
                            className="sm:col-span-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                          <input
                            type="text"
                            list={batchKind === 'dinas_luar' ? 'ai-gen-external-locs' : 'ai-gen-workplace-locs'}
                            value={row.location}
                            onChange={(e) => setBatchRows(prev => prev.map((it, idx) => idx === rIdx ? { ...it, location: e.target.value } : it))}
                            placeholder={batchKind === 'dinas_luar' ? 'Lokasi dinas luar...' : 'Lokasi tempat kerja...'}
                            className="sm:col-span-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                          <input
                            type="text"
                            value={row.executorName}
                            onChange={(e) => setBatchRows(prev => prev.map((it, idx) => idx === rIdx ? { ...it, executorName: e.target.value } : it))}
                            placeholder={`Pelaksana (${activeRoleOperatorName})`}
                            className="sm:col-span-1 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setBatchRows(prev => prev.length > 1 ? prev.filter((_, idx) => idx !== rIdx) : prev)}
                            className="sm:col-span-1 p-1.5 text-slate-400 hover:text-rose-600 rounded flex justify-center cursor-pointer"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setBatchRows(prev => [...prev, { title: '', location: '', executorName: '', jenisSurat: '', penerimaSurat: '' }])}
                        className="px-3 py-1.5 text-xs font-bold text-indigo-800 bg-white hover:bg-indigo-100 border border-indigo-300 rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah 1 Baris Lagi</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleApplySameDateBatch}
                        className="px-4 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs cursor-pointer"
                      >
                        Tambahkan {batchRows.filter(r => r.title.trim()).length || batchRows.length} Surat/Tugas ke Tgl {batchDate}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  {taskTemplates.map((tpl, index) => {
                    const isScheduleExpanded = expandedScheduleTaskId === tpl.id;
                    const isExternal = isExternalOrOtherTask(tpl.category);
                    const rotation = tpl.weeklyRotation || { 
                      1: [1, 4], 
                      2: [3, 6], 
                      3: [1, 4], 
                      4: [3, 6], 
                      5: [1, 4] 
                    };
                    const specific = tpl.specificDays || [1, 2, 3, 4, 5, 6];

                    return (
                      <div 
                        key={tpl.id}
                        className={`p-4 rounded-2xl border transition-all ${
                          tpl.enabled 
                            ? isExternal ? 'bg-amber-50/40 border-amber-300 shadow-xs' : 'bg-white border-slate-300 shadow-xs' 
                            : 'bg-slate-50/70 border-slate-200 opacity-60'
                        }`}
                      >
                        {/* Header bar tugas */}
                        <div className="flex items-start justify-between gap-3 mb-2.5">
                          <div className="flex items-center gap-2.5 flex-1">
                            <input
                              type="checkbox"
                              checked={tpl.enabled}
                              onChange={() => toggleTemplate(tpl.id)}
                              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <span className="w-6 h-6 rounded-full bg-slate-100 font-bold text-slate-700 text-xs flex items-center justify-center shrink-0">
                              {index + 1}
                            </span>
                            <input
                              type="text"
                              value={tpl.title}
                              onChange={(e) => updateTemplateField(tpl.id, 'title', e.target.value)}
                              placeholder={isExternal ? 'Nama kegiatan (misal: Pendampingan Pramuka LT II Tahun 2026)...' : 'Judul rincian tugas...'}
                              className="flex-1 px-3 py-1.5 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                            />
                          </div>

                          <div className="flex items-center gap-1.5">
                            {isExternal ? (
                              <span className="px-2 py-1 bg-amber-100 border border-amber-300 rounded-lg text-[10px] font-bold text-amber-900">
                                📌 Dinas Luar / Lainnya
                              </span>
                            ) : (
                              <select
                                value={tpl.taskType}
                                onChange={(e) => updateTemplateField(tpl.id, 'taskType', e.target.value)}
                                className="px-2 py-1 bg-slate-100 border border-slate-300 rounded-lg text-[10px] font-bold text-slate-700"
                              >
                                <option value="pokok">Tupoksi Pokok</option>
                                <option value="tambahan">Tugas Tambahan</option>
                              </select>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDuplicateTemplate(tpl)}
                              className="p-1 text-slate-400 hover:text-indigo-600 rounded transition cursor-pointer"
                              title="Duplikat baris ini untuk membuat surat/kegiatan lain di tanggal yang sama"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteTemplate(tpl.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                              title="Hapus tugas"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {isExternal ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-amber-200/70 text-xs">
                            <div>
                              <label className="text-[10px] font-semibold text-amber-900 block mb-0.5">
                                Tempat / Lokasi Dinas Luar:
                              </label>
                              <input
                                type="text"
                                list="ai-gen-external-locs"
                                value={tpl.location}
                                onChange={(e) => updateTemplateField(tpl.id, 'location', e.target.value)}
                                placeholder="Contoh: SMPN 17 Batang Hari"
                                className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-[11px] font-medium text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-semibold text-amber-900 flex items-center gap-1 mb-0.5">
                                <Users className="w-3 h-3" />
                                <span>Nama Yang Menjalankan Tugas / Pelaksana:</span>
                              </label>
                              <input
                                type="text"
                                value={tpl.executorName ?? ''}
                                onChange={(e) => updateTemplateField(tpl.id, 'executorName', e.target.value)}
                                placeholder={`Default: ${activeRoleOperatorName}`}
                                className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-[11px] font-medium text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-semibold text-amber-900 block mb-0.5">
                                Jenis Surat (Opsional):
                              </label>
                              <input
                                type="text"
                                list="ai-gen-letter-types"
                                value={tpl.jenisSurat ?? ''}
                                onChange={(e) => updateTemplateField(tpl.id, 'jenisSurat', e.target.value)}
                                placeholder="Surat Tugas / Surat Izin / Surat Lainnya..."
                                className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-[11px] font-medium text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-semibold text-amber-900 block mb-0.5">
                                Penerima Surat (Atas Nama):
                              </label>
                              <input
                                type="text"
                                value={tpl.penerimaSurat ?? ''}
                                onChange={(e) => updateTemplateField(tpl.id, 'penerimaSurat', e.target.value)}
                                placeholder="Contoh: Zubaidi, S.Ag."
                                className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-[11px] font-medium text-slate-900"
                              />
                            </div>
                          </div>
                        ) : (
                          <>
                            {/* Detail Lokasi, Volume, dan Jam Dasar */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs pt-1 border-t border-slate-100">
                              {/* Lokasi & Area */}
                              <div>
                                <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">Lokasi Pelaksanaan (Tempat Kerja)</label>
                                <input
                                  type="text"
                                  list="ai-gen-workplace-locs"
                                  value={tpl.location}
                                  onChange={(e) => updateTemplateField(tpl.id, 'location', e.target.value)}
                                  className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px]"
                                />
                              </div>

                              {/* Volume Target */}
                              <div>
                                <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">Target & Satuan Volume</label>
                                <input
                                  type="text"
                                  value={tpl.volumeUnit}
                                  onChange={(e) => updateTemplateField(tpl.id, 'volumeUnit', e.target.value)}
                                  className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-medium"
                                />
                              </div>

                              {/* Pengaturan Jam & Pengacakan Otomatis */}
                              <div className="bg-blue-50/60 p-2 rounded-xl border border-blue-200/60 space-y-1.5">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-bold text-blue-900 flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-blue-600" />
                                    <span>Jam Pelaksanaan</span>
                                  </span>
                                  <label className="flex items-center gap-1 text-[9.5px] font-bold text-indigo-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={tpl.isTimeRandomized}
                                      onChange={(e) => updateTemplateField(tpl.id, 'isTimeRandomized', e.target.checked)}
                                      className="w-3 h-3 rounded text-indigo-600"
                                    />
                                    <span>Acak Jam Otomatis</span>
                                  </label>
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <input
                                    type="time"
                                    value={tpl.baseTimeStart}
                                    onChange={(e) => updateTemplateField(tpl.id, 'baseTimeStart', e.target.value)}
                                    className="w-20 px-1.5 py-0.5 bg-white border border-blue-300 rounded font-mono text-[11px] font-bold"
                                  />
                                  <span className="text-slate-400 text-xs">-</span>
                                  <input
                                    type="time"
                                    value={tpl.baseTimeEnd}
                                    onChange={(e) => updateTemplateField(tpl.id, 'baseTimeEnd', e.target.value)}
                                    className="w-20 px-1.5 py-0.5 bg-white border border-blue-300 rounded font-mono text-[11px] font-bold"
                                  />
                                  {tpl.isTimeRandomized && (
                                    <select
                                      value={tpl.jitterMinutes || 8}
                                      onChange={(e) => updateTemplateField(tpl.id, 'jitterMinutes', Number(e.target.value))}
                                      className="ml-auto px-1.5 py-0.5 bg-white border border-indigo-200 rounded text-[9.5px] font-bold text-indigo-700 cursor-pointer"
                                      title="Batas variasi menit acak per hari"
                                    >
                                      <option value={5}>± 5 mnt</option>
                                      <option value={8}>± 8 mnt</option>
                                      <option value={10}>± 10 mnt</option>
                                      <option value={15}>± 15 mnt</option>
                                      <option value={20}>± 20 mnt</option>
                                    </select>
                                  )}
                                </div>

                                {tpl.isTimeRandomized && (
                                  <div className="pt-1 border-t border-blue-200/50 space-y-1">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[9.5px] font-semibold text-slate-600">Pola Acak:</span>
                                      <select
                                        value={tpl.timeRandomMode || 'around'}
                                        onChange={(e) => updateTemplateField(tpl.id, 'timeRandomMode', e.target.value as TimeRandomMode)}
                                        className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-[9.5px] font-semibold text-slate-700 cursor-pointer"
                                        title="Pilih apakah jam boleh bergeser di sekitar jam dasar (± menit) atau selalu tetap di dalam rentang jam mulai-selesai"
                                      >
                                        <option value="around">Sekitar Jam (± menit)</option>
                                        <option value="within">Di Dalam Rentang Jam</option>
                                      </select>
                                    </div>
                                    <p className="text-[9.5px] text-indigo-700 font-mono leading-tight truncate" title="Simulasi jam berbeda-beda setiap hari dalam sebulan">
                                      Contoh:{' '}
                                      {previewRandomizedTimes(
                                        tpl.baseTimeStart,
                                        tpl.baseTimeEnd,
                                        tpl.id,
                                        tpl.jitterMinutes || 8,
                                        tpl.timeRandomMode || 'around',
                                        3
                                      )
                                        .map((s) => `${s.startStr}–${s.endStr}`)
                                        .join(' · ')}
                                    </p>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Pelaksana, Uraian Deskripsi & Keterangan Bebas */}
                            <div className={`grid grid-cols-1 ${targetRole === 'PERPUS' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-2 text-xs pt-2 mt-2 border-t border-slate-100`}>
                              <div>
                                <label className="text-[10px] font-semibold text-slate-500 flex items-center gap-1 mb-0.5">
                                  <Users className="w-3 h-3" />
                                  <span>Pelaksana / Pembuat Surat</span>
                                </label>
                                <input
                                  type="text"
                                  value={tpl.executorName ?? ''}
                                  onChange={(e) => updateTemplateField(tpl.id, 'executorName', e.target.value)}
                                  className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-medium"
                                  placeholder={`Default: ${activeRoleOperatorName}`}
                                />
                              </div>
                              {targetRole !== 'PERPUS' && (
                                <div>
                                  <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                                    Uraian Tugas / Deskripsi Bebas (Opsional)
                                  </label>
                                  <input
                                    type="text"
                                    value={tpl.description || ''}
                                    onChange={(e) => updateTemplateField(tpl.id, 'description', e.target.value)}
                                    className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px]"
                                    placeholder="Deskripsi tugas sesuai keinginan pengguna..."
                                  />
                                </div>
                              )}
                              <div>
                                <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                                  Keterangan / Catatan Tambahan
                                </label>
                                <input
                                  type="text"
                                  value={tpl.notes || ''}
                                  onChange={(e) => updateTemplateField(tpl.id, 'notes', e.target.value)}
                                  className="w-full px-2.5 py-1 bg-amber-50/40 border border-amber-200 rounded-lg text-[11px] font-medium text-slate-800"
                                  placeholder="Tulis keterangan sesuai keinginan pengguna..."
                                />
                              </div>
                            </div>
                            {/* Jenis Surat & Penerima Surat (Opsional) */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-2 mt-2 border-t border-slate-100">
                              <div>
                                <label className="text-[10px] font-semibold text-indigo-700 block mb-0.5">
                                  Jenis Surat (Opsional: Surat Tugas / Surat Izin / Lainnya)
                                </label>
                                <input
                                  type="text"
                                  list="ai-gen-letter-types"
                                  value={tpl.jenisSurat ?? ''}
                                  onChange={(e) => updateTemplateField(tpl.id, 'jenisSurat', e.target.value)}
                                  className="w-full px-2.5 py-1 bg-indigo-50/40 border border-indigo-200 rounded-lg text-[11px] font-medium"
                                  placeholder="Kosongkan jika tugas biasa, atau pilih Surat Tugas / Izin..."
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-indigo-700 block mb-0.5">
                                  Penerima Surat (Atas Nama)
                                </label>
                                <input
                                  type="text"
                                  value={tpl.penerimaSurat ?? ''}
                                  onChange={(e) => updateTemplateField(tpl.id, 'penerimaSurat', e.target.value)}
                                  className="w-full px-2.5 py-1 bg-indigo-50/40 border border-indigo-200 rounded-lg text-[11px] font-medium"
                                  placeholder="Contoh: Zubaidi, S.Ag."
                                />
                              </div>
                            </div>
                          </>
                        )}
                        <datalist id="ai-gen-letter-types">
                          <option value="Surat Keluar" />
                          <option value="Surat Tugas" />
                          <option value="Pembuatan SK" />
                          <option value="Surat Pengantar" />
                          <option value="Surat Permohonan" />
                          <option value="Surat Izin" />
                          <option value="Surat Izin Orang Tua" />
                          <option value="Surat Sakit" />
                          <option value="Surat Lainnya" />
                        </datalist>

                        {/* Pengaturan Jadwal Waktu Hari (Setiap Hari / Hari Tertentu / Tanggal / Minggu / Rotasi) */}
                        <div className="mt-2.5 pt-2 border-t border-slate-100">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10.5px] font-bold text-slate-700 flex items-center gap-1">
                                <SlidersHorizontal className="w-3 h-3 text-indigo-600" />
                                <span>Jadwal:</span>
                              </span>
                              <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                {[
                                  { mode: 'every_workday' as ScheduleMode, label: 'Setiap Hari Kerja' },
                                  { mode: 'specific_days' as ScheduleMode, label: 'Hari Tertentu' },
                                  { mode: 'specific_dates' as ScheduleMode, label: 'Tanggal Tertentu (mis. 25,26)' },
                                  { mode: 'specific_weeks' as ScheduleMode, label: 'Minggu ke-1 s/d 5' },
                                  { mode: 'weekly_rotation' as ScheduleMode, label: 'Rotasi Mingguan' }
                                ].map((sm) => (
                                  <button
                                    key={sm.mode}
                                    type="button"
                                    onClick={() => {
                                      updateTemplateField(tpl.id, 'scheduleMode', sm.mode);
                                      setExpandedScheduleTaskId(tpl.id);
                                    }}
                                    className={`px-2 py-0.5 rounded-md font-bold transition cursor-pointer ${
                                      tpl.scheduleMode === sm.mode
                                        ? 'bg-indigo-600 text-white shadow-2xs'
                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {sm.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setExpandedScheduleTaskId(isScheduleExpanded ? null : tpl.id)}
                              className="text-[10px] text-indigo-600 hover:text-indigo-800 font-bold underline flex items-center gap-0.5 cursor-pointer"
                            >
                              <span>{isScheduleExpanded ? 'Tutup Detail Jadwal' : 'Atur Tanggal / Minggu'}</span>
                              <ChevronDown className={`w-3 h-3 transition-transform ${isScheduleExpanded ? 'rotate-180' : ''}`} />
                            </button>
                          </div>

                          {/* Tampilan Ringkas Hari / Tanggal / Minggu Aktif */}
                          {!isScheduleExpanded && (
                            <div className="mt-1 text-[10px] text-slate-500 font-medium">
                              {tpl.scheduleMode === 'every_workday' && (
                                <span className="text-emerald-700">✓ Dilaksanakan pada seluruh hari kerja aktif ({workdayMode === 'senin-sabtu' ? 'Senin - Sabtu' : 'Senin - Jumat'}).</span>
                              )}
                              {tpl.scheduleMode === 'specific_days' && (
                                <span>
                                  Hari tetap: <strong>{DAY_LABELS.filter(d => specific.includes(d.day)).map(d => d.name).join(', ')}</strong>
                                </span>
                              )}
                              {tpl.scheduleMode === 'specific_dates' && (
                                <span className="text-amber-800 font-semibold">
                                  Tanggal dipilih: {(tpl.specificDates && tpl.specificDates.length > 0) ? tpl.specificDates.map(d => `Tgl ${d}`).join(', ') : 'Belum memilih tanggal'}
                                  {tpl.overrideDay ? ' · (Dinas Luar Penuh: menggantikan tugas rutin di tanggal tersebut)' : ''}
                                </span>
                              )}
                              {tpl.scheduleMode === 'specific_weeks' && (
                                <span className="text-indigo-800 font-semibold">
                                  Minggu ke-{(tpl.specificWeeks && tpl.specificWeeks.length > 0 ? tpl.specificWeeks : [1]).join(', ')} · Hari: {DAY_LABELS.filter(d => specific.includes(d.day)).map(d => d.short).join(', ')}
                                  {tpl.overrideDay ? ' · (Menggantikan tugas rutin)' : ''}
                                </span>
                              )}
                              {tpl.scheduleMode === 'weekly_rotation' && (
                                <span className="text-indigo-800">
                                  Rotasi Mingguan: M1 ({DAY_LABELS.filter(d => (rotation[1] || []).includes(d.day)).map(d => d.short).join(',')}), M2 ({DAY_LABELS.filter(d => (rotation[2] || []).includes(d.day)).map(d => d.short).join(',')}), M3 ({DAY_LABELS.filter(d => (rotation[3] || []).includes(d.day)).map(d => d.short).join(',')}), M4 ({DAY_LABELS.filter(d => (rotation[4] || []).includes(d.day)).map(d => d.short).join(',')})
                                </span>
                              )}
                            </div>
                          )}

                          {/* Detail Penjadwalan Expanded */}
                          {isScheduleExpanded && (
                            <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 text-xs">
                              {tpl.scheduleMode === 'every_workday' && (
                                <p className="text-[11px] text-slate-600">
                                  Tugas ini akan dijalankan pada <strong>seluruh hari kerja aktif</strong> dalam bulan berjalan ({workdayMode === 'senin-sabtu' ? 'Senin s/d Sabtu' : 'Senin s/d Jumat'}), kecuali hari Minggu, libur nasional, dan tanggal yang dikunci.
                                </p>
                              )}

                              {tpl.scheduleMode === 'specific_days' && (
                                <div>
                                  <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                                    Pilih Hari Pelaksanaan Tetap (Berlaku Setiap Minggu):
                                  </label>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {DAY_LABELS.map((d) => {
                                      const isChecked = specific.includes(d.day);
                                      return (
                                        <button
                                          key={d.day}
                                          type="button"
                                          onClick={() => handleToggleSpecificDay(tpl.id, d.day)}
                                          className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                            isChecked
                                              ? 'bg-indigo-600 text-white border-indigo-700'
                                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                          }`}
                                        >
                                          {d.name}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {tpl.scheduleMode === 'specific_dates' && (
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label className="text-[10.5px] font-bold text-slate-800">
                                      Pilih Tanggal Pelaksanaan (misal Tanggal 25, 26 untuk Tugas Luar / Dinas Luar):
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => updateTemplateField(tpl.id, 'specificDates', [])}
                                      className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                                    >
                                      Kosongkan Tanggal
                                    </button>
                                  </div>
                                  <div className="grid grid-cols-7 gap-1 bg-white p-2 rounded-lg border border-slate-200">
                                    {monthCalendarDays.map((d) => {
                                      const isPicked = (tpl.specificDates || []).includes(d.dayNumber);
                                      return (
                                        <button
                                          key={d.dateStr}
                                          type="button"
                                          onClick={() => handleToggleSpecificDateNumber(tpl.id, d.dayNumber)}
                                          className={`py-1 px-1 rounded text-center text-[10.5px] font-bold border transition cursor-pointer ${
                                            isPicked
                                              ? 'bg-amber-500 text-white border-amber-600 shadow-2xs'
                                              : d.isSunday || d.isNationalHoliday
                                              ? 'bg-rose-50/70 text-rose-700 border-rose-200 hover:bg-rose-100'
                                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                          }`}
                                          title={`${d.dayNumber} ${MONTH_NAMES[selectedMonth - 1]} (${d.dayName})`}
                                        >
                                          <span className="block leading-tight">{d.dayNumber}</span>
                                          <span className="block text-[8.5px] font-normal opacity-80">{d.dayName.slice(0, 3)}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                  <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={!!tpl.overrideDay}
                                      onChange={(e) => updateTemplateField(tpl.id, 'overrideDay', e.target.checked)}
                                      className="w-3.5 h-3.5 rounded text-amber-600"
                                    />
                                    <span>Jadikan Dinas Luar Penuh (gantikan tugas rutin harian pada tanggal yang dipilih)</span>
                                  </label>
                                </div>
                              )}

                              {tpl.scheduleMode === 'specific_weeks' && (
                                <div className="space-y-2.5">
                                  <div>
                                    <label className="block text-[10.5px] font-bold text-slate-800 mb-1">
                                      Pilih Minggu ke- (Minggu ke-1 dan seterusnya):
                                    </label>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {[
                                        { week: 1, label: 'Minggu ke-1' },
                                        { week: 2, label: 'Minggu ke-2' },
                                        { week: 3, label: 'Minggu ke-3' },
                                        { week: 4, label: 'Minggu ke-4' },
                                        { week: 5, label: 'Minggu ke-5' }
                                      ].map((w) => {
                                        const isPicked = (tpl.specificWeeks || [1]).includes(w.week);
                                        return (
                                          <button
                                            key={w.week}
                                            type="button"
                                            onClick={() => handleToggleSpecificWeek(tpl.id, w.week)}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                              isPicked
                                                ? 'bg-indigo-600 text-white border-indigo-700'
                                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                            }`}
                                          >
                                            {w.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div>
                                    <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                                      Pilih Hari Kerja pada Minggu Terpilih:
                                    </label>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {DAY_LABELS.map((d) => {
                                        const isChecked = specific.includes(d.day);
                                        return (
                                          <button
                                            key={d.day}
                                            type="button"
                                            onClick={() => handleToggleSpecificDay(tpl.id, d.day)}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                              isChecked
                                                ? 'bg-emerald-600 text-white border-emerald-700'
                                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                            }`}
                                          >
                                            {d.name}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={!!tpl.overrideDay}
                                      onChange={(e) => updateTemplateField(tpl.id, 'overrideDay', e.target.checked)}
                                      className="w-3.5 h-3.5 rounded text-amber-600"
                                    />
                                    <span>Jadikan Dinas Luar Penuh (gantikan tugas rutin pada hari & minggu terpilih)</span>
                                  </label>
                                </div>
                              )}

                              {tpl.scheduleMode === 'weekly_rotation' && (
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="text-[10.5px] font-bold text-slate-800">
                                      Atur Hari Pelaksanaan per Minggu (Realita Kerja Dinas):
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleApplyRotationPreset(tpl.id, 'sen_kam_rab_sab')}
                                        className="px-2 py-0.5 text-[10px] font-bold bg-indigo-100 hover:bg-indigo-200 text-indigo-900 rounded"
                                        title="Minggu 1 & 3: Sen, Kam. Minggu 2 & 4: Rab, Sab"
                                      >
                                        Preset Sen-Kam & Rab-Sab
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleApplyRotationPreset(tpl.id, 'sen_jum')}
                                        className="px-2 py-0.5 text-[10px] font-bold bg-slate-200 hover:bg-slate-300 text-slate-800 rounded"
                                      >
                                        Senin & Jumat
                                      </button>
                                    </div>
                                  </div>

                                  <div className="space-y-1.5 bg-white p-2.5 border border-slate-200 rounded-lg">
                                    {[
                                      { week: 1, label: 'Minggu I (Tgl 1 - 7)' },
                                      { week: 2, label: 'Minggu II (Tgl 8 - 14)' },
                                      { week: 3, label: 'Minggu III (Tgl 15 - 21)' },
                                      { week: 4, label: 'Minggu IV (Tgl 22 - 28)' },
                                      { week: 5, label: 'Minggu V (Tgl 29 - Akhir)' }
                                    ].map((w) => {
                                      const activeWeekDays = rotation[w.week] || [];
                                      return (
                                        <div key={w.week} className="flex flex-wrap items-center justify-between gap-2 py-1 border-b last:border-0 border-slate-100 text-[11px]">
                                          <span className="font-bold text-slate-700 w-44">{w.label}:</span>
                                          <div className="flex items-center gap-1 flex-wrap">
                                            {DAY_LABELS.map((d) => {
                                              const isChecked = activeWeekDays.includes(d.day);
                                              return (
                                                <button
                                                  key={d.day}
                                                  type="button"
                                                  onClick={() => handleToggleWeeklyRotationDay(tpl.id, w.week, d.day)}
                                                  className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border transition cursor-pointer ${
                                                    isChecked
                                                      ? 'bg-indigo-600 text-white border-indigo-700'
                                                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                                  }`}
                                                >
                                                  {d.short}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 4. Opsi Eksekusi & Integrasi Laporan Bulanan */}
              <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-3">
                <span className="text-xs font-bold text-indigo-950 uppercase tracking-wider block">
                  3. Opsi Penyusunan Laporan & Sinkronisasi Dokumen:
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex items-start gap-2.5 p-3 bg-white rounded-xl border border-indigo-100 cursor-pointer shadow-2xs">
                    <input
                      type="radio"
                      name="overwriteMode"
                      checked={overwriteMode === 'overwrite'}
                      onChange={() => setOverwriteMode('overwrite')}
                      className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <span className="font-bold text-slate-900 block">Timpa Jurnal Bulan Ini (Direkomendasikan)</span>
                      <span className="text-[11px] text-slate-500">
                        Menghapus data lama bulan {MONTH_NAMES[selectedMonth - 1]} {selectedYear} untuk peran ini dan menggantinya dengan jurnal bersih terstruktur.
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 bg-white rounded-xl border border-indigo-100 cursor-pointer shadow-2xs">
                    <input
                      type="radio"
                      name="overwriteMode"
                      checked={overwriteMode === 'append'}
                      onChange={() => setOverwriteMode('append')}
                      className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <span className="font-bold text-slate-900 block">Tambahkan ke Jurnal yang Ada</span>
                      <span className="text-[11px] text-slate-500">
                        Mempertahankan jurnal lama dan menambahkan tugas operasional baru.
                      </span>
                    </div>
                  </label>
                </div>

                <div className="pt-2 border-t border-indigo-100 flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-indigo-950">
                    <input
                      type="checkbox"
                      checked={syncToReport}
                      onChange={(e) => setSyncToReport(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Otomatis Sinkronkan & Sahkan Laporan Bulanan (Approval Status: Disahkan Kepala Sekolah)</span>
                  </label>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="shrink-0 px-6 py-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Total akan digenerate: <strong>{activeWorkdays.length} hari kerja</strong> · Peran: <strong>{targetRole}</strong>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={handleExecuteGeneration}
                  disabled={isGenerating}
                  className="px-5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-700 hover:from-blue-700 hover:to-indigo-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-blue-600/20 transition cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Sedang Menyusun Laporan...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-white" />
                      <span>Generate Laporan Bulanan Instan</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
