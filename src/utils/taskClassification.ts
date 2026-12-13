import { RoleType, TaskCategory, TaskLog } from '../types';

export type TaskTypeClassification = 'pokok' | 'tambahan';

export interface TaskClassificationInfo {
  type: TaskTypeClassification;
  label: string;
  badgeColor: string;
  description: string;
}

export function isExternalOrOtherTask(category?: string): boolean {
  return category === 'dinas_luar' || category === 'tugas_lainnya';
}

export function getTaskClassification(
  role: RoleType, 
  category: TaskCategory, 
  explicitType?: 'pokok' | 'tambahan',
  customCategories?: Array<{ slug: string; name: string; classification: 'pokok' | 'tambahan'; role?: string }>
): TaskTypeClassification {
  if (explicitType === 'pokok' || explicitType === 'tambahan') {
    return explicitType;
  }

  // 0. Universal custom/external tasks default to tugas tambahan
  if (isExternalOrOtherTask(category)) {
    return 'tambahan';
  }

  // 1. Check passed customCategories list
  if (customCategories && customCategories.length > 0) {
    const match = customCategories.find(c => 
      (c.slug === category || c.name.toLowerCase() === String(category).toLowerCase()) && 
      (!c.role || c.role === role)
    );
    if (match) {
      return match.classification;
    }
  }

  // 2. Check localStorage saved custom categories fallback
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem('siops_custom_categories');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const match = parsed.find((c: any) => 
            (c.slug === category || c.name?.toLowerCase() === String(category).toLowerCase()) && 
            (!c.role || c.role === role)
          );
          if (match && (match.classification === 'pokok' || match.classification === 'tambahan')) {
            return match.classification;
          }
        }
      }
    }
  } catch (_) {}
  if (role === 'PENJAGA') {
    // Tugas Pokok Penjaga Sekolah:
    // - Buka & tutup pintu gerbang utama & gedung sekolah (keamanan)
    // - Patroli keamanan gedung & pengecekan kunci malam (keamanan)
    // - Pengendalian pintu gerbang jam belajar mengajar / KBM (keamanan)
    // - Inspeksi & ronda malam pukul 02.00 (inspeksi_malam)
    if (category === 'keamanan' || category === 'inspeksi_malam') {
      return 'pokok';
    }
    // Tugas Tambahan: pengawasan anak, protokoler tamu & parkir, perbaikan sarpras ringan, lingkungan, antar surat, tanggap darurat
    return 'tambahan';
  }

  if (role === 'TU') {
    // Tugas Pokok Tenaga Administrasi Sekolah (TU):
    // - Administrasi kepegawaian GTK (kepegawaian)
    // - Administrasi kesiswaan, mutasi & PIP (siswa)
    // - Pengelolaan agenda persuratan masuk & keluar (surat_masuk, surat_keluar)
    // - Pengelolaan Kearsipan Tata Naskah Dinas (kearsipan)
    // - Administrasi Keuangan BOS & BKU (keuangan_bos)
    // - Inventarisasi Barang Sarpras & KIB (sapras)
    // - Sinkronisasi & Pemutakhiran Dapodik (dapodik)
    if (
      category === 'layanan_umum' ||
      category === 'fasilitasi_rapat' ||
      category === 'pelayanan_mutasi' ||
      category === 'legalisir_dokumen'
    ) {
      return 'tambahan';
    }
    return 'pokok';
  }

  if (role === 'SERVICE') {
    // Tugas Pokok Layanan Kebersihan (Service):
    // - Kebersihan & sanitasi toilet/WC (kebersihan_wc)
    // - Kebersihan ruang kantor & kelas (kebersihan_kantor)
    // - Kebersihan halaman upacara & koridor (kebersihan_halaman)
    // - Pengelolaan & pengangkutan sampah ke TPS (kebersihan_sampah)
    if (
      category === 'kebersihan_wc' || 
      category === 'kebersihan_kantor' || 
      category === 'kebersihan_halaman' || 
      category === 'kebersihan_sampah'
    ) {
      return 'pokok';
    }
    // Tugas Tambahan: perawatan taman pot/bunga, penyediaan air & pompa, sanitasi disinfeksi UKS/musholla
    return 'tambahan';
  }

  if (role === 'PERPUS') {
    // Tugas Pokok Tenaga / Pengelola Perpustakaan:
    // - Pengolahan & klasifikasi buku DDC / barcode (katalogisasi_buku)
    // - Sirkulasi peminjaman & pengembalian buku (sirkulasi_peminjaman)
    // - Inventarisasi koleksi & stock opname (stock_opname)
    // - Perawatan & pelestarian fisik buku (perawatan_buku)
    if (
      category === 'katalogisasi_buku' ||
      category === 'sirkulasi_peminjaman' ||
      category === 'stock_opname' ||
      category === 'perawatan_buku'
    ) {
      return 'pokok';
    }
    // Tugas Tambahan: layanan literasi pojok baca, administrasi bebas pustaka & event
    return 'tambahan';
  }

  if (role === 'LAB_IPA') {
    // Tugas Pokok Laboran IPA:
    // - Penyiapan alat dan bahan praktikum siswa/guru (persiapan_praktikum)
    // - Pembersihan & pemeliharaan instrumen / alat gelas lab (pemeliharaan_alat)
    // - Inventarisasi bahan kimia & kartu stok (inventaris_bahan)
    // - Keselamatan kerja K3 & sterilisasi lab (k3_laboratorium)
    if (
      category === 'persiapan_praktikum' ||
      category === 'pemeliharaan_alat' ||
      category === 'inventaris_bahan' ||
      category === 'k3_laboratorium'
    ) {
      return 'pokok';
    }
    // Tugas Tambahan: penjadwalan ruang lab, perbaikan swakelola alat peraga
    return 'tambahan';
  }

  return 'pokok';
}

export function getClassificationInfo(role: RoleType, category: TaskCategory): TaskClassificationInfo {
  const type = getTaskClassification(role, category);
  if (type === 'pokok') {
    return {
      type: 'pokok',
      label: 'Tugas Pokok (Tupoksi)',
      badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
      description: 'Tugas utama kedinasan sesuai standar pelayanan minimal operasional satuan pendidikan'
    };
  }
  return {
    type: 'tambahan',
    label: 'Tugas Tambahan',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
    description: 'Tugas insidental, penunjang, perbaikan swakelola, atau penugasan khusus pimpinan'
  };
}

/**
 * Standard Tupoksi definitions for each role
 */
export const OFFICIAL_TUPOKSI_DEFINITIONS: Record<RoleType, {
  tupoksiList: string[];
  tugasTambahanList: string[];
}> = {
  TU: {
    tupoksiList: [
      'Pengelolaan Administrasi Kepegawaian GTK, SK Berkala & SKP ASN',
      'Pelayanan Administrasi Kesiswaan, Buku Induk, Mutasi & Bantuan PIP',
      'Pengelolaan Keuangan Sekolah, Rekonsiliasi Buku Kas Umum (BKU) BOS',
      'Registrasi Persuratan Dinas, Buku Agenda Surat Masuk & Surat Keluar',
      'Inventarisasi Sarana Prasarana Sekolah, Kartu Inventaris Ruangan (KIR) & KIB',
      'Pemutakhiran Data Pokok Pendidikan (Dapodikdasmen) & Sinkronisasi Berkala'
    ],
    tugasTambahanList: [
      'Kepanitiaan Pelaksanaan Asesmen Nasional Berbasis Komputer (ANBK)',
      'Kepanitiaan Penerimaan Peserta Didik Baru (PPDB) Satuan Pendidikan',
      'Pelayanan Informasi, Penerimaan Tamu Kedinasan & Penyiapan Rapat Dinas'
    ]
  },
  PENJAGA: {
    tupoksiList: [
      'SOP Pembukaan Pintu Gerbang Utama & Seluruh Akses Gedung Kelas Pagi Hari',
      'SOP Penutupan & Penguncian Gembok Rantai Gerbang serta Ruang Gedung Sore Hari',
      'Pengendalian Pintu Gerbang & Pembatasan Akses Keluar-Masuk Selama Jam KBM',
      'Patroli Keamanan Malam Hari & Pengecekan Kunci/Gembok Seluruh Ruangan Berteralis',
      'Ronda Malam Pukul 02:00 WIB di Area Rawan Belakang Gedung & Gardu Listrik/MCB',
      'Penjagaan Pos Pengamanan Gerbang Utama 24 Jam Bebas Gangguan Kamtibmas'
    ],
    tugasTambahanList: [
      'Pengawasan Kedatangan Siswa & Penyeberangan Jalan Raya Depan Sekolah Pagi Hari',
      'Perbaikan Sarana Prasarana Ringan (Kran Air, Engsel Pintu, Kunci & Lampu LED)',
      'Ekspedisi Pengantaran Surat Dinas Usulan ke Dinas Pendidikan & Instansi Luar',
      'Pembersihan Selokan & Penanganan Genangan Air Hujan di Pintu Masuk Sekolah',
      'Pemangkasan Dahan Pohon Rindang Dekat Bentangan Jaringan Listrik PLN'
    ]
  },
  SERVICE: {
    tupoksiList: [
      'Sanitasi & Desinfeksi Harian Seluruh Toilet/WC Siswa dan Guru (Pagi & Siang)',
      'Pembersihan Menyeluruh & Pengepelan Lantai Ruang Kepala Sekolah, Guru, TU & Lobi',
      'Penyapuan Halaman Upacara, Lapangan Olahraga & Selasar Koridor Depan Kelas',
      'Pengosongan Tempat Sampah Kelas, Pemilahan Sampah & Pengangkutan ke TPS Harian'
    ],
    tugasTambahanList: [
      'Perawatan Taman Depan Lobi, Pembersihan Gulma & Penyiraman Pot Tanaman Hias',
      'Pemeriksaan Pompa Air Jet Pump, Pembersihan Saringan Tandon Puncak & Bak Air',
      'Penyemprotan Disinfektan Ruang UKS & Penyedotan Debu Karpet Musholla Sekolah',
      'Penataan Kursi dan Meja untuk Keperluan Rapat Dinas & Upacara Sekolah'
    ]
  },
  PERPUS: {
    tupoksiList: [
      'Pengolahan & Klasifikasi Bahan Pustaka Berdasarkan DDC dan Perekaman Barcode',
      'Pelayanan Sirkulasi Peminjaman & Pengembalian Buku Pelajaran Serta Koleksi Umum',
      'Penyusunan Buku Induk Inventarisasi dan Stock Opname Berkala Koleksi Buku',
      'Pemeliharaan, Perbaikan Jilid Rusak dan Pelestarian Fisik Bahan Pustaka',
      'Penyusunan Statistik Pengunjung dan Rekapitulasi Pembaca Harian/Bulanan'
    ],
    tugasTambahanList: [
      'Penyelenggaraan Program Literasi Sekolah & Bimbingan Membaca Peserta Didik',
      'Pengembangan Display Buku Baru dan Pojok Literasi Tematik di Lobi Sekolah',
      'Penerbitan Surat Keterangan Bebas Pinjam Perpustakaan Siswa Tingkat Akhir/Mutasi',
      'Penerimaan dan Pengelompokan Sumbangan/Hibah Buku Pengayaan Peserta Didik'
    ]
  },
  LAB_IPA: {
    tupoksiList: [
      'Penyiapan Alat Peraga, Preparat, Reagen dan Bahan Habis Pakai Praktikum Siswa',
      'Pembersihan, Sterilisasi Alat Gelas dan Penyimpanan Kembali Pasca Praktikum',
      'Pengelolaan Kartu Stok Reagen Kimia & Buku Inventarisasi Alat Laboratorium IPA',
      'Penerapan SOP Keselamatan Kerja (K3) Laboratorium & Pengelolaan Limbah Praktikum',
      'Pengecekan Fungsi, Kalibrasi Neraca, Mikroskop dan Alat Ukur Fisika/Biologi'
    ],
    tugasTambahanList: [
      'Penyusunan Jadwal Penggunaan Ruang Laboratorium IPA untuk Kelas 7, 8, dan 9',
      'Pembuatan Larutan Reagen Uji Biologi (Lugol, Biuret, Benedict) & Preparat Sel',
      'Pemeriksaan Kesiapsiagaan Kotak P3K Laboratorium dan Alat Pemadam Api (APAR)',
      'Pendampingan Teknis Praktikum Ekstrakurikuler KIR dan Bimbingan OSN Sains'
    ]
  }
};

const INDO_MONTH_MAP: Record<string, number> = {
  jan: 1, januari: 1,
  feb: 2, februari: 2,
  mar: 3, maret: 3,
  apr: 4, april: 4,
  mei: 5,
  jun: 6, juni: 6,
  jul: 7, juli: 7,
  agu: 8, agustus: 8,
  sep: 9, september: 9,
  okt: 10, oktober: 10, oct: 10,
  nov: 11, november: 11,
  des: 12, desember: 12, dec: 12
};

export interface ParsedTaskDateParts {
  year: number;
  month: number;
  day: number;
}

/**
 * Extracts numeric year, month (1-12), and day (1-31) from all supported date strings:
 * YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, "26 November 2026", ISO strings.
 */
export function parseTaskDateParts(taskDate: string): ParsedTaskDateParts | null {
  if (!taskDate) return null;
  const clean = String(taskDate).split('T')[0].trim().toLowerCase();
  if (!clean) return null;

  // 1. Textual Indonesian month detection (e.g. "26 November 2026" or "1 Oktober 2026")
  for (const [key, mVal] of Object.entries(INDO_MONTH_MAP)) {
    const regex = new RegExp(`\\b${key}\\b`, 'i');
    if (regex.test(clean)) {
      const yearMatch = clean.match(/\b(19\d\d|20\d\d)\b/);
      const yearVal = yearMatch ? parseInt(yearMatch[1], 10) : 2026;
      const beforeMonth = clean.split(regex)[0] || '';
      const dayMatch = beforeMonth.match(/(\d{1,2})\s*$/);
      const fallbackDay = clean.match(/\b(\d{1,2})\b/);
      const dayVal = dayMatch
        ? parseInt(dayMatch[1], 10)
        : fallbackDay
        ? parseInt(fallbackDay[1], 10)
        : 1;
      return {
        year: yearVal,
        month: mVal,
        day: Math.min(31, Math.max(1, dayVal))
      };
    }
  }

  // 2. Delimited numeric dates
  const parts = clean.split(/[-/.]/).map(p => p.trim());
  if (parts.length >= 3) {
    if (parts[0].length === 4) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) {
        return {
          year: y,
          month: m,
          day: !isNaN(d) ? Math.min(31, Math.max(1, d)) : 1
        };
      }
    } else if (parts[2].length === 4) {
      const y = parseInt(parts[2], 10);
      const p0 = parseInt(parts[0], 10);
      const p1 = parseInt(parts[1], 10);
      let m = p1;
      let d = p0;
      if (p0 <= 12 && p1 > 12) {
        m = p0;
        d = p1;
      }
      if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) {
        return {
          year: y,
          month: m,
          day: !isNaN(d) ? Math.min(31, Math.max(1, d)) : 1
        };
      }
    }
  } else if (parts.length === 2) {
    if (parts[0].length === 4) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) return { year: y, month: m, day: 1 };
    } else if (parts[1].length === 4) {
      const m = parseInt(parts[0], 10);
      const y = parseInt(parts[1], 10);
      if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) return { year: y, month: m, day: 1 };
    }
  }

  // 3. Fallback native Date parsing
  try {
    const d = new Date(taskDate);
    if (!isNaN(d.getTime())) {
      return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
    }
  } catch (_) {}

  return null;
}

/**
 * Compares two tasks chronologically ascending (Day 1 -> Last Day of Month),
 * breaking same-day ties by start time then title.
 */
export function compareTaskDatesAsc(a: TaskLog, b: TaskLog): number {
  const pa = parseTaskDateParts(a.date);
  const pb = parseTaskDateParts(b.date);

  if (pa && pb) {
    const keyA = pa.year * 10000 + pa.month * 100 + pa.day;
    const keyB = pb.year * 10000 + pb.month * 100 + pb.day;
    if (keyA !== keyB) return keyA - keyB;
  } else if (pa && !pb) {
    return -1;
  } else if (!pa && pb) {
    return 1;
  } else {
    const cmp = String(a.date || '').localeCompare(String(b.date || ''));
    if (cmp !== 0) return cmp;
  }

  const timeA = String(a.timeStart || '').trim();
  const timeB = String(b.timeStart || '').trim();
  if (timeA !== timeB) {
    if (!timeA) return 1;
    if (!timeB) return -1;
    return timeA.localeCompare(timeB);
  }

  return String(a.id || '').localeCompare(String(b.id || ''));
}

export function sortTasksByDateAsc<T extends TaskLog>(tasks: T[]): T[] {
  return [...tasks].sort(compareTaskDatesAsc);
}

/**
 * Universal date parser that extracts month (1-12) and year from any format:
 * - YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD
 * - DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY
 * - Text dates like "25 September 2026", "1 Oktober 2026"
 * - ISO string "2026-10-01T..."
 */
export function parseTaskMonthYear(taskDate: string): { month: number; year: number } | null {
  const parts = parseTaskDateParts(taskDate);
  return parts ? { month: parts.month, year: parts.year } : null;
}

/**
 * Safe date parsing to avoid UTC timezone off-by-one shifts and format differences
 */
export function isTaskInMonth(taskDate: string, month: number, year: number): boolean {
  const parsed = parseTaskMonthYear(taskDate);
  if (!parsed) return false;
  return parsed.month === month && parsed.year === year;
}

export function isTaskInYear(taskDate: string, year: number): boolean {
  const parsed = parseTaskMonthYear(taskDate);
  if (!parsed) return false;
  return parsed.year === year;
}

/**
 * Returns YYYY-MM-DD string for current local date (avoids UTC midnight offset shift)
 */
export function getLocalTodayStr(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const FULL_INDO_MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export const LETTER_TYPE_OPTIONS = [
  'Surat Keluar',
  'Surat Tugas',
  'Pembuatan SK',
  'Surat Pengantar',
  'Surat Permohonan',
  'Surat Izin',
  'Surat Izin Orang Tua',
  'Surat Sakit',
  'Surat Lainnya'
] as const;

export const IZIN_LETTER_KINDS = [
  'Surat Izin',
  'Surat Sakit',
  'Surat Izin Orang Tua'
] as const;

export const STRUCTURED_OFFICIAL_LETTER_KINDS = [
  'Surat Keluar',
  'Surat Tugas',
  'Pembuatan SK',
  'Surat Pengantar',
  'Surat Permohonan'
] as const;

export function isIzinOrSakitLetterKind(jenisSurat?: string): boolean {
  const clean = (jenisSurat || '').trim();
  return clean === 'Surat Izin' || clean === 'Surat Sakit' || clean === 'Surat Izin Orang Tua';
}

export function isStructuredOfficialLetterKind(jenisSurat?: string): boolean {
  const clean = (jenisSurat || '').trim();
  return (
    clean === 'Surat Keluar' ||
    clean === 'Surat Tugas' ||
    clean === 'Pembuatan SK' ||
    clean === 'Surat Pengantar' ||
    clean === 'Surat Permohonan'
  );
}

export function isLetterKindWithoutNumber(jenisSurat?: string): boolean {
  return (jenisSurat || '').trim() === 'Surat Izin Orang Tua';
}

export function getOfficialLetterCardLabels(jenisSurat?: string): {
  numberLabel: string;
  recipientLabel: string;
  locationLabel: string;
} {
  const clean = (jenisSurat || '').trim();
  if (clean === 'Surat Keluar') {
    return {
      numberLabel: 'Nomor Surat',
      recipientLabel: 'Tujuan / Penerima',
      locationLabel: 'Alamat / Instansi',
    };
  }
  if (clean === 'Pembuatan SK') {
    return {
      numberLabel: 'Nomor SK',
      recipientLabel: 'Yang Ditetapkan',
      locationLabel: 'Unit / Penetapan',
    };
  }
  if (clean === 'Surat Pengantar') {
    return {
      numberLabel: 'Nomor Surat',
      recipientLabel: 'Tujuan Surat',
      locationLabel: 'Alamat / Instansi',
    };
  }
  if (clean === 'Surat Permohonan') {
    return {
      numberLabel: 'Nomor Surat',
      recipientLabel: 'Tujuan Permohonan',
      locationLabel: 'Tempat Kegiatan',
    };
  }
  return {
    numberLabel: 'Nomor Surat',
    recipientLabel: 'Penerima Tugas',
    locationLabel: 'Tempat Tugas',
  };
}

export function formatTaskLetterMetaParts(
  task: Pick<TaskLog, 'jenisSurat' | 'nomorSurat' | 'tanggalSurat' | 'penerimaSurat'>
): string[] {
  const parts: string[] = [];
  const jenis = task.jenisSurat?.trim();
  const nomor = task.nomorSurat?.trim();
  const tgl = task.tanggalSurat?.trim();
  const penerima = task.penerimaSurat?.trim();
  if (jenis) parts.push(`Jenis Surat: ${jenis}`);
  if (nomor) parts.push(`No. Surat: ${nomor}`);
  if (tgl) parts.push(`Tgl Surat: ${formatIndonesianDate(tgl)}`);
  if (penerima) parts.push(`Penerima Surat: ${penerima}`);
  return parts;
}

export function formatTaskLetterSummary(
  task: Pick<TaskLog, 'jenisSurat' | 'nomorSurat' | 'tanggalSurat' | 'penerimaSurat'>
): string {
  const parts: string[] = [];
  const jenis = task.jenisSurat?.trim();
  const nomor = task.nomorSurat?.trim();
  const tgl = task.tanggalSurat?.trim();
  const penerima = task.penerimaSurat?.trim();
  if (jenis) parts.push(jenis);
  if (nomor) parts.push(`No: ${nomor}`);
  if (tgl) parts.push(`Tgl: ${formatIndonesianDate(tgl)}`);
  if (penerima) parts.push(`Penerima Surat: ${penerima}`);
  return parts.join(' • ');
}

/**
 * Formats YYYY-MM-DD (or DD-MM-YYYY) into clean Indonesian date text e.g. "26 November 2026"
 */
export function formatIndonesianDate(dateStr?: string): string {
  if (!dateStr) return '-';
  const clean = String(dateStr).split('T')[0].trim();
  if (!clean) return '-';

  // Already contains a textual month name
  if (/[a-zA-Z]{3,}/.test(clean)) {
    return clean;
  }

  const parts = clean.split(/[-/.]/).map(p => p.trim());
  if (parts.length === 3) {
    let y = 0;
    let m = 0;
    let d = 0;
    if (parts[0].length === 4) {
      y = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      d = parseInt(parts[2], 10);
    } else if (parts[2].length === 4) {
      d = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      y = parseInt(parts[2], 10);
    }
    if (!isNaN(y) && !isNaN(m) && !isNaN(d) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${d} ${FULL_INDO_MONTH_NAMES[m - 1]} ${y}`;
    }
  }

  return clean;
}

const WORKPLACE_LOCATIONS_BY_ROLE: Record<RoleType, string[]> = {
  TU: [
    'Ruang TU (Meja Pelayanan)',
    'Ruang TU (Meja Kepegawaian)',
    'Ruang TU (Meja Kesiswaan)',
    'Ruang TU (Meja BOS/SPJ)',
    'Ruang Kepala Sekolah',
    'Ruang Arsip Surat & Dokumen',
    'Lab Komputer (ANBK / Dapodik)',
    'Lobi Pelayanan Utama Sekolah',
    'Ruang Guru',
    'Gudang Berkas Ijazah'
  ],
  PENJAGA: [
    'Pintu Gerbang Utama Depan',
    'Pos Keamanan Gerbang',
    'Zebra Cross Penyeberangan Jalan',
    'Selasar Gedung Kelas A-B-C',
    'Halaman & Lapangan Upacara',
    'Gardu MCB & Panel Listrik',
    'Area Parkir Kendaraan Guru/Tamu',
    'Pagar Keliling Belakang',
    'Gudang Sarpras Sekolah',
    'Kantin & Selasar Barat'
  ],
  SERVICE: [
    'Toilet Siswa Putra Blok A',
    'Toilet Siswa Putri Blok B',
    'Toilet Guru & Tenaga Kependidikan',
    'Ruang Kepala Sekolah & Tamu',
    'Ruang Guru & Tata Usaha',
    'Selasar Koridor Kelas',
    'Lapangan Upacara & Taman Sekolah',
    'Ruang UKS & Musholla',
    'Tempat Pembuangan Sampah (TPS)',
    'Area Tandon Puncak & Pompa Air'
  ],
  PERPUS: [
    'Meja Layanan Sirkulasi Perpustakaan',
    'Ruang Pengolahan Koleksi Baru',
    'Lorong Rak Buku Teks Pelajaran',
    'Lorong Rak Koleksi Fiksi & Sastra',
    'Area Baca Lesehan & Pojok GLS',
    'Display Rekomendasi Buku Lobi',
    'Ruang Restorasi & Preservasi',
    'Meja Komputer Katalog OPAC',
    'Lemari Buku Referensi & Ensiklopedia',
    'Pojok Literasi Tematik'
  ],
  LAB_IPA: [
    'Ruang Laboratorium IPA',
    'Meja Praktikum Siswa 1-6',
    'Meja Demonstrasi Guru',
    'Ruang Preparasi Laboran',
    'Lemari Alat Optik & Mikroskop',
    'Lemari Khusus Bahan Kimia B3',
    'Wastafel & Rak Pengering Alat Gelas',
    'Dinding APAR & Kotak P3K',
    'Area Bak Filtrasi Netralisasi Limbah',
    'Meja Kalibrasi Neraca Ohaus'
  ]
};

export function getWorkplaceLocationOptions(role: RoleType): string[] {
  return WORKPLACE_LOCATIONS_BY_ROLE[role] || WORKPLACE_LOCATIONS_BY_ROLE.TU;
}

export function getExternalLocationOptions(kabupatenKota?: string): string[] {
  const daerah = kabupatenKota?.trim();
  const base = daerah
    ? [
        `Dinas Pendidikan dan Kebudayaan ${daerah}`,
        `Kantor Bupati / Pemda ${daerah}`,
        `Kantor BKPSDM ${daerah}`
      ]
    : [
        'Dinas Pendidikan dan Kebudayaan',
        'Kantor Bupati / Pemerintah Daerah',
        'Kantor BKPSDM / BKN'
      ];
  return [
    ...base,
    'SMPN / Sekolah Tujuan (Luar Sekolah)',
    'Kantor Camat / Kecamatan',
    'Aula / Gedung Serbaguna Daerah',
    'Kantor Kementerian Agama / Instansi Terkait',
    'Balai Guru Penggerak / LPMP'
  ];
}

