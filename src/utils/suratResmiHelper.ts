import { AdminLetterFormatTemplate, OfficialLetterPaperSize } from '../types';
import {
  formatFixedLetterNumber,
  getCurrentRunningYear,
  parseFixedLetterNumber
} from './letterNumberHelper';

export type OfficialLetterKind =
  | 'Surat Tugas'
  | 'Surat Izin'
  | 'Surat Sakit'
  | 'Surat Pengantar'
  | 'Surat Permohonan'
  | 'Surat Lainnya'
  | (string & {});

export interface OfficialLetterKopLines {
  pemerintahDaerah: string;
  dinasPendidikan: string;
  namaSekolah: string;
  kecamatan: string;
  alamatBaris: string;
  logoKiri?: string;
  logoKanan?: string;
}

export interface PengantarPersonItem {
  nama: string;
  nip?: string;
  unitKerja?: string;
}

export interface PermohonanPesertaRow {
  nama: string;
  lakiLaki: number;
  perempuan: number;
}

export interface OfficialLetterData {
  jenisSurat: OfficialLetterKind;
  templateFormatId?: string;
  paperSize?: OfficialLetterPaperSize;
  nomorSurat: string;
  kosongkanNomorUrut?: boolean;
  dasar: string;
  judulTugas: string;
  penerimaSurat: string;
  penerimaList?: string[];
  pengantarPeople?: PengantarPersonItem[];
  tempatTugas: string;
  alamatTujuan?: string;
  banyaknya?: string;
  lampiran?: string;
  permohonanTujuanKegiatan?: string;
  permohonanPesertaRows?: PermohonanPesertaRow[];
  permohonanModaTransportasi?: string;
  permohonanPenutupTambahan?: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  waktu: string;
  keterangan: string;
  pembuatSurat: string;
  ditetapkanDi: string;
  tanggalPenetapan: string;
  jabatanPenandaTangan: string;
  namaKepalaSekolah: string;
  nipKepalaSekolah: string;
  kop: OfficialLetterKopLines;
}

export const DEFAULT_ADMIN_LETTER_TEMPLATES: AdminLetterFormatTemplate[] = [
  {
    id: 'surat_tugas',
    label: 'Surat Tugas',
    heading: 'SURAT TUGAS',
    nomorPrefix: '421.3',
    layoutMode: 'tugas_izin',
    defaultPaperSize: 'A4',
    subHeadingLine1: 'KEPALA {{NAMA_SEKOLAH}}',
    subHeadingLine2: 'MENUGASKAN:',
    defaultDasar: 'Berdasarkan undangan , Nomor: , Maka:',
    defaultWaktu: '08.00 WIB s/d selesai',
    keteranganLabel: 'Untuk / Judul Tugas',
    jabatanPenandaTangan: 'Kepala sekolah'
  },
  {
    id: 'surat_izin',
    label: 'Surat Izin',
    heading: 'SURAT IZIN',
    nomorPrefix: '421.3',
    layoutMode: 'tugas_izin',
    defaultPaperSize: 'A4',
    subHeadingLine1: 'KEPALA {{NAMA_SEKOLAH}}',
    subHeadingLine2: 'MEMBERI IZIN:',
    defaultDasar: 'Berdasarkan Surat Permohonan Izin , maka:',
    defaultWaktu: '-',
    keteranganLabel: 'Untuk / Alasan Izin',
    jabatanPenandaTangan: 'Kepala sekolah'
  },
  {
    id: 'surat_sakit',
    label: 'Surat Sakit',
    heading: 'SURAT KETERANGAN SAKIT',
    nomorPrefix: '421.3',
    layoutMode: 'naskah_resmi',
    defaultPaperSize: 'A4',
    introParagraph:
      'Yang bertanda tangan di bawah ini Kepala {{nama_sekolah}} menerangkan dengan sesungguhnya bahwa:',
    closingParagraph:
      'Demikian surat keterangan sakit ini dibuat agar dapat dipergunakan sebagaimana mestinya.',
    keteranganLabel: 'Keterangan Sakit',
    jabatanPenandaTangan: 'Kepala sekolah'
  },
  {
    id: 'surat_pengantar',
    label: 'Surat Pengantar',
    heading: 'SURAT PENGANTAR',
    nomorPrefix: '421.3',
    layoutMode: 'pengantar_tabel',
    defaultPaperSize: 'F4',
    introParagraph: '',
    closingParagraph: 'Bersama ini kami sampaikan untuk dapat diproses sebagaimana mestinya, dan terima kasih',
    defaultLampiran: '1 (satu) berkas',
    keteranganLabel: 'Keterangan Pengiriman',
    jabatanPenandaTangan: 'KEPALA {{NAMA_SEKOLAH}}'
  },
  {
    id: 'surat_permohonan',
    label: 'Surat Permohonan',
    heading: 'SURAT PERMOHONAN',
    nomorPrefix: '421.3',
    layoutMode: 'naskah_resmi',
    defaultPaperSize: 'A4',
    introParagraph:
      'Dalam rangka menunjang kegiatan belajar mengajar serta memperluas wawasan sejarah dan budaya bagi peserta didik, kami dari pihak {{nama_sekolah}} bermaksud mengadakan kegiatan pembelajaran di luar kelas. Sehubungan dengan hal tersebut, kami mengajukan permohonan izin pelaksanaan kegiatan yang akan diselenggarakan pada:',
    closingParagraph:
      'Demikian surat permohonan ini kami sampaikan. Atas perhatian, dukungan, dan izin yang diberikan, kami ucapkan terima kasih.',
    defaultLampiran: 'Dua lembar',
    defaultWaktu: '07.00 S/d Selesai',
    keteranganLabel: 'Paragraf Tambahan / Pertimbangan',
    jabatanPenandaTangan: 'Kepala Sekolah'
  },
  {
    id: 'surat_lainnya',
    label: 'Surat Lainnya',
    heading: 'SURAT KETERANGAN RESMI',
    nomorPrefix: '421.3',
    layoutMode: 'naskah_resmi',
    defaultPaperSize: 'A4',
    introParagraph:
      'Yang bertanda tangan di bawah ini Kepala {{nama_sekolah}} menerangkan bahwa:',
    closingParagraph:
      'Demikian surat resmi ini dibuat untuk dapat dipergunakan sebagaimana mestinya.',
    defaultLampiran: '-',
    keteranganLabel: 'Isi / Keterangan Surat',
    jabatanPenandaTangan: 'Kepala sekolah'
  }
];

export function shouldRecommendF4Paper(data: Partial<OfficialLetterData>): boolean {
  if ((data.pengantarPeople || []).filter(p => p.nama.trim()).length >= 4) return true;
  if ((data.penerimaList || []).filter(s => s.trim()).length >= 5) return true;
  if ((data.permohonanPesertaRows || []).length >= 5) return true;
  const textLen =
    String(data.judulTugas || '').length +
    String(data.keterangan || '').length +
    String(data.permohonanPenutupTambahan || '').length;
  return textLen > 520;
}

export function resolveEffectiveLetterTemplates(
  adminTemplates?: AdminLetterFormatTemplate[]
): AdminLetterFormatTemplate[] {
  const customList = Array.isArray(adminTemplates) ? adminTemplates : [];
  const byId = new Map<string, AdminLetterFormatTemplate>();
  for (const item of customList) {
    if (item && item.id) byId.set(item.id, item);
  }

  const mergedDefaults = DEFAULT_ADMIN_LETTER_TEMPLATES.map(def => {
    const override = byId.get(def.id);
    if (!override) return def;
    return {
      ...def,
      ...override,
      label: override.label?.trim() || def.label,
      heading: override.heading?.trim() || def.heading
    };
  });

  const defaultIds = new Set(DEFAULT_ADMIN_LETTER_TEMPLATES.map(d => d.id));
  const extraCustom = customList.filter(item => item && item.id && !defaultIds.has(item.id));
  return [...mergedDefaults, ...extraCustom];
}

export function isOfficialStudioLetterRecord(rec: {
  templateId?: string;
  formValues?: Record<string, any>;
}): boolean {
  const tid = String(rec?.templateId || '');
  if (rec?.formValues?.isOfficialLetterStudio) return true;
  return (
    tid === 'surat_tugas_resmi' ||
    tid === 'surat_izin_resmi' ||
    tid === 'surat_sakit_resmi' ||
    tid === 'surat_pengantar_resmi' ||
    tid === 'surat_permohonan_resmi' ||
    tid === 'surat_lainnya_resmi' ||
    tid.startsWith('surat_resmi_')
  );
}

const HARI_INDO = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function toRomanMonth(month1To12: number): string {
  const idx = Math.max(0, Math.min(11, (Number(month1To12) || 1) - 1));
  return ROMAN_MONTHS[idx] || 'XII';
}

export function formatTanggalIndoFull(dateStr: string): string {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateStr || '-';
  const [y, m, d] = parts;
  const dd = String(d).padStart(2, '0');
  const monthName = BULAN_INDO[m - 1] || '';
  return `${dd} ${monthName} ${y}`.trim();
}

export function formatHariTanggalIndoFull(dateStr: string): string {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateStr || '-';
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const hari = HARI_INDO[dt.getDay()] || '';
  return `${hari}, ${formatTanggalIndoFull(dateStr)}`;
}

export function formatSuratIzinTanggalDisplay(tanggalMulai: string, tanggalSelesai?: string): string {
  const p1 = String(tanggalMulai || '').split('-').map(Number);
  if (p1.length !== 3 || !p1[0] || !p1[1] || !p1[2]) return tanggalMulai || '-';
  const [y1, m1, d1] = p1;
  const h1 = HARI_INDO[new Date(y1, m1 - 1, d1).getDay()] || '';
  const dd1 = String(d1).padStart(2, '0');
  const bln1 = BULAN_INDO[m1 - 1] || '';

  const cleanEnd = String(tanggalSelesai || '').trim();
  if (!cleanEnd || cleanEnd === tanggalMulai) {
    return `${h1} / ${dd1} ${bln1} ${y1}`;
  }

  const p2 = cleanEnd.split('-').map(Number);
  if (p2.length !== 3 || !p2[0] || !p2[1] || !p2[2]) {
    return `${h1} / ${dd1} ${bln1} ${y1}`;
  }
  const [y2, m2, d2] = p2;
  const h2 = HARI_INDO[new Date(y2, m2 - 1, d2).getDay()] || '';
  const dd2 = String(d2).padStart(2, '0');
  const bln2 = BULAN_INDO[m2 - 1] || '';

  if (y1 === y2 && m1 === m2) {
    return `${h1}-${h2} / ${dd1}-${dd2} ${bln1} ${y1}`;
  }
  if (y1 === y2) {
    return `${h1}-${h2} / ${dd1} ${bln1} - ${dd2} ${bln2} ${y1}`;
  }
  return `${h1}-${h2} / ${dd1} ${bln1} ${y1} - ${dd2} ${bln2} ${y2}`;
}

export function formatRecipientDisplayLines(
  penerimaList?: string[],
  fallbackPenerima?: string
): string[] {
  const cleaned = (penerimaList || []).map(s => s.trim()).filter(Boolean);
  if (cleaned.length > 1) {
    return cleaned.map((nama, idx) => `${idx + 1}. ${nama}`);
  }
  if (cleaned.length === 1) {
    return [cleaned[0]];
  }
  const fallback = String(fallbackPenerima || '').trim();
  return fallback ? [fallback] : [];
}

export function joinRecipientsPlain(
  penerimaList?: string[],
  fallbackPenerima?: string
): string {
  const cleaned = (penerimaList || []).map(s => s.trim()).filter(Boolean);
  if (cleaned.length > 0) return cleaned.join(', ');
  return String(fallbackPenerima || '').trim();
}

export function resolveDisplayNomorSurat(data: OfficialLetterData): string {
  const parsed = parseFixedLetterNumber(data.nomorSurat);
  const nomorUrut = data.kosongkanNomorUrut ? '' : parsed.nomorUrut;
  return formatFixedLetterNumber(nomorUrut, parsed.bulanRomawi, getCurrentRunningYear());
}

export function interpolateLetterText(
  templateText: string | undefined,
  data: OfficialLetterData,
  schoolNameFallback: string
): string {
  const raw = String(templateText || '');
  if (!raw) return '';
  const schoolName = data.kop?.namaSekolah || schoolNameFallback || 'SMP NEGERI SATU ATAP TELUK';
  const map: Record<string, string> = {
    nama_sekolah: schoolName,
    NAMA_SEKOLAH: schoolName.toUpperCase(),
    kepala_sekolah: data.namaKepalaSekolah || '-',
    nip_kepsek: data.nipKepalaSekolah || '-',
    nomor_surat: resolveDisplayNomorSurat(data),
    penerima: joinRecipientsPlain(data.penerimaList, data.penerimaSurat) || '-',
    pembuat_surat: data.pembuatSurat || '-',
    perihal: data.judulTugas || data.keterangan || '-',
    judul_tugas: data.judulTugas || '-',
    keterangan: data.keterangan || '-',
    alamat_tujuan: data.alamatTujuan || data.tempatTugas || '-',
    banyaknya: data.banyaknya || '1 (Satu) Berkas',
    lampiran: data.lampiran || '-',
    hari_tanggal: formatHariTanggalIndoFull(data.tanggalMulai),
    tanggal_tetap: formatTanggalIndoFull(data.tanggalPenetapan),
    ditetapkan_di: data.ditetapkanDi || 'Teluk'
  };
  return raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    if (Object.prototype.hasOwnProperty.call(map, key)) return map[key];
    const lower = key.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(map, lower)) return map[lower];
    return `{{${key}}}`;
  });
}
