import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
  VerticalAlign,
  ImageRun
} from 'docx';
import JSZip from 'jszip';
import { AdminLetterFormatTemplate, SchoolConfig } from '../types';
import { imageSourceToPngBytes } from './docxExport';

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

export interface OfficialLetterData {
  jenisSurat: OfficialLetterKind;
  templateFormatId?: string;
  nomorSurat: string;
  kosongkanNomorUrut?: boolean;
  dasar: string;
  judulTugas: string; // "Untuk" pada Surat Tugas / Perihal / Jenis yang Dikirim pada Pengantar & Permohonan
  penerimaSurat: string; // "Kepada" pada Surat Tugas (ringkasan) / Tujuan / Penerima Surat
  penerimaList?: string[]; // Daftar penerima tugas (bisa 1, 2, 3, 4, dst. untuk Surat Tugas)
  tempatTugas: string; // "Tempat Tujuan" pada Surat Tugas
  alamatTujuan?: string; // Alamat tujuan pada Surat Pengantar / Permohonan
  banyaknya?: string; // Banyaknya berkas pada Surat Pengantar
  lampiran?: string; // Lampiran pada Surat Permohonan / Lainnya
  tanggalMulai: string; // YYYY-MM-DD
  tanggalSelesai?: string; // Opsional tanggal selesai (untuk rentang hari Surat Izin)
  waktu: string; // e.g. "08.00 WIB s/d selesai" atau "-"
  keterangan: string; // Keterangan / "Untuk" / Isi Permohonan / Isi Pengantar
  pembuatSurat: string; // Pembuat surat (otomatis masuk ke Jurnal Tugas Harian)
  ditetapkanDi: string;
  tanggalPenetapan: string; // YYYY-MM-DD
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
    introParagraph:
      'Bersama ini kami kirimkan dengan hormat dokumen / berkas administrasi satuan pendidikan sebagai berikut:',
    closingParagraph:
      'Demikian surat pengantar ini kami sampaikan untuk dapat diterima dan dipergunakan sebagaimana mestinya. Atas perhatian dan kerja samanya diucapkan terima kasih.',
    defaultLampiran: '1 (Satu) Berkas',
    keteranganLabel: 'Keterangan Pengiriman',
    jabatanPenandaTangan: 'Kepala sekolah'
  },
  {
    id: 'surat_permohonan',
    label: 'Surat Permohonan',
    heading: 'SURAT PERMOHONAN',
    nomorPrefix: '421.3',
    layoutMode: 'naskah_resmi',
    introParagraph:
      'Dengan hormat, dalam rangka mendukung kelancaran kegiatan operasional dan pelayanan di {{nama_sekolah}}, bersama ini kami mengajukan permohonan sebagai berikut:',
    closingParagraph:
      'Demikian surat permohonan ini kami ajukan, besar harapan kami agar permohonan ini dapat dikabulkan. Atas perhatian dan bantuannya kami ucapkan terima kasih.',
    defaultLampiran: '-',
    keteranganLabel: 'Isi / Uraian Permohonan',
    jabatanPenandaTangan: 'Kepala sekolah'
  },
  {
    id: 'surat_lainnya',
    label: 'Surat Lainnya',
    heading: 'SURAT KETERANGAN RESMI',
    nomorPrefix: '421.3',
    layoutMode: 'naskah_resmi',
    introParagraph:
      'Yang bertanda tangan di bawah ini Kepala {{nama_sekolah}} menerangkan bahwa:',
    closingParagraph:
      'Demikian surat resmi ini dibuat untuk dapat dipergunakan sebagaimana mestinya.',
    defaultLampiran: '-',
    keteranganLabel: 'Isi / Keterangan Surat',
    jabatanPenandaTangan: 'Kepala sekolah'
  }
];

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

/**
 * Format YYYY-MM-DD -> "03 Desember 2026"
 */
export function formatTanggalIndoFull(dateStr: string): string {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateStr || '-';
  const [y, m, d] = parts;
  const dd = String(d).padStart(2, '0');
  const monthName = BULAN_INDO[m - 1] || '';
  return `${dd} ${monthName} ${y}`.trim();
}

/**
 * Format YYYY-MM-DD -> "Kamis, 03 Desember 2026"
 */
export function formatHariTanggalIndoFull(dateStr: string): string {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateStr || '-';
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const hari = HARI_INDO[dt.getDay()] || '';
  return `${hari}, ${formatTanggalIndoFull(dateStr)}`;
}

/**
 * Format tanggal Surat Izin sesuai contoh PDF:
 * - Rentang dalam bulan sama -> "Kamis-Sabtu / 08-10 Oktober 2026"
 * - Rentang beda bulan/tahun -> "Kamis-Senin / 29 Oktober - 02 November 2026"
 * - 1 hari -> "Kamis / 08 Oktober 2026"
 */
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

/**
 * Mengembalikan baris tampilan penerima tugas:
 * - Jika 1 orang -> ["Khoiriyah, S,Hum."]
 * - Jika >= 2 orang -> ["1. Nama Pertama", "2. Nama Kedua", ...]
 */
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

// Full A4 DXA Dimensions (210mm x 297mm = 11906 x 16838 twips)
const A4_WIDTH_DXA = 11906;
const A4_HEIGHT_DXA = 16838;
const MARGIN_TOP_DXA = 907; // ~1.6 cm
const MARGIN_BOTTOM_DXA = 907;
const MARGIN_LEFT_DXA = 1020; // ~1.8 cm
const MARGIN_RIGHT_DXA = 1020;
const CONTENT_WIDTH_DXA = A4_WIDTH_DXA - MARGIN_LEFT_DXA - MARGIN_RIGHT_DXA; // 9866 DXA
const LETTER_FONT = 'Arial';

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'auto'
};

const BORDERS_NONE = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER
};

export function resolveDisplayNomorSurat(data: OfficialLetterData): string {
  const raw = String(data.nomorSurat || '').trim();
  if (!data.kosongkanNomorUrut) return raw;
  // Replace leading "/ xxx /" segment or keep blank spacing like "421.3 /     / SMP SATU ATAP TELUK / XII / 2026"
  return raw.replace(/^([^/]+\/)\s*[^/]*\s*(\/.*)$/, '$1     $2');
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

async function createLetterKopTable(data: OfficialLetterData, schoolConfig: SchoolConfig): Promise<Table> {
  const leftSrc = data.kop.logoKiri || schoolConfig.logoKopKiri || schoolConfig.logoKabupatenUrl;
  const rightSrc = data.kop.logoKanan || schoolConfig.logoKopKanan || schoolConfig.logoSekolahUrl;

  const [leftPng, rightPng] = await Promise.all([
    imageSourceToPngBytes(leftSrc, 'left', { maxW: 160, maxH: 160 }),
    imageSourceToPngBytes(rightSrc, 'right', { maxW: 160, maxH: 160 })
  ]);

  const kopWidths = [1250, CONTENT_WIDTH_DXA - 2500, 1250];
  const kopBottomBorder = { style: BorderStyle.DOUBLE, size: 18, color: '000000' };

  const centerParagraphs: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 230, after: 10 },
      children: [new TextRun({ text: data.kop.pemerintahDaerah.toUpperCase(), font: LETTER_FONT, size: 26 })] // 13pt
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 230, after: 10 },
      children: [new TextRun({ text: data.kop.dinasPendidikan.toUpperCase(), font: LETTER_FONT, size: 26 })] // 13pt
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 240, after: 15 },
      children: [new TextRun({ text: data.kop.namaSekolah.toUpperCase(), font: LETTER_FONT, size: 32, bold: true })] // 16pt bold
    }),
    ...(data.kop.kecamatan.trim()
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { line: 230, after: 15 },
            children: [new TextRun({ text: data.kop.kecamatan.toUpperCase(), font: LETTER_FONT, size: 24 })] // 12pt
          })
        ]
      : []),
    ...(data.kop.alamatBaris.trim()
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { line: 210, after: 50 },
            children: [new TextRun({ text: data.kop.alamatBaris, font: LETTER_FONT, size: 17 })] // 8.5pt
          })
        ]
      : [])
  ];

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    borders: {
      top: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
      bottom: kopBottomBorder
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: kopWidths[0], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: kopBottomBorder },
            margins: { top: 20, bottom: 90, left: 20, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: leftPng
                  ? [
                      new ImageRun({
                        data: leftPng.data,
                        transformation: { width: 66, height: 66 },
                        type: 'png'
                      })
                    ]
                  : [new TextRun({ text: '', font: LETTER_FONT, size: 18 })]
              })
            ]
          }),
          new TableCell({
            width: { size: kopWidths[1], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: kopBottomBorder },
            margins: { top: 20, bottom: 90, left: 40, right: 40 },
            children: centerParagraphs
          }),
          new TableCell({
            width: { size: kopWidths[2], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: kopBottomBorder },
            margins: { top: 20, bottom: 90, left: 40, right: 20 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: rightPng
                  ? [
                      new ImageRun({
                        data: rightPng.data,
                        transformation: { width: 66, height: 66 },
                        type: 'png'
                      })
                    ]
                  : [new TextRun({ text: '', font: LETTER_FONT, size: 18 })]
              })
            ]
          })
        ]
      })
    ]
  });
}

function createKeyValueRowsTable(
  entries: Array<{ label: string; value: string | string[] }>,
  labelWidthDxa: number = 2500
): Table {
  const colonWidthDxa = 260;
  const valWidthDxa = CONTENT_WIDTH_DXA - labelWidthDxa - colonWidthDxa;

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: entries.map(entry => {
      const valueLines = Array.isArray(entry.value)
        ? entry.value.length > 0
          ? entry.value
          : ['-']
        : [entry.value || '-'];

      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: labelWidthDxa, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 55, bottom: 55, left: 0, right: 40 },
            children: [
              new Paragraph({
                spacing: { line: 276, after: 0 },
                children: [new TextRun({ text: entry.label, font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: colonWidthDxa, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 55, bottom: 55, left: 0, right: 20 },
            children: [
              new Paragraph({
                spacing: { line: 276, after: 0 },
                children: [new TextRun({ text: ':', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: valWidthDxa, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 55, bottom: 55, left: 20, right: 0 },
            children: valueLines.map(
              (lineText, idx) =>
                new Paragraph({
                  spacing: { line: 276, after: idx < valueLines.length - 1 ? 40 : 0 },
                  children: [new TextRun({ text: lineText || '-', font: LETTER_FONT, size: 22 })]
                })
            )
          })
        ]
      });
    })
  });
}

function createSignatoryTable(data: OfficialLetterData): Table {
  const leftSpacerWidth = Math.round(CONTENT_WIDTH_DXA * 0.56); // ~56%
  const rightColWidth = CONTENT_WIDTH_DXA - leftSpacerWidth;
  const rightLabelWidth = 1550;
  const rightColonWidth = 220;
  const rightValueWidth = rightColWidth - rightLabelWidth - rightColonWidth;

  const innerMetaTable = new Table({
    width: { size: rightColWidth, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: rightLabelWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 20 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: 'Ditetapkan di', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: rightColonWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 10 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: ':', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: rightValueWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 10, right: 0 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: data.ditetapkanDi || '-', font: LETTER_FONT, size: 22 })]
              })
            ]
          })
        ]
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: rightLabelWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 20 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: 'Pada Tanggal', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: rightColonWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 10 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: ':', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: rightValueWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 10, right: 0 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: formatTanggalIndoFull(data.tanggalPenetapan),
                    font: LETTER_FONT,
                    size: 22
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });

  const cleanNip = String(data.nipKepalaSekolah || '').trim();
  const formattedNip = cleanNip
    ? /^NIP/i.test(cleanNip)
      ? cleanNip
      : `NIP ${cleanNip}`
    : '';

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: leftSpacerWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            children: [new Paragraph({ children: [] })]
          }),
          new TableCell({
            width: { size: rightColWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            children: [
              innerMetaTable,
              new Paragraph({
                spacing: { before: 320, after: 950 },
                children: [
                  new TextRun({
                    text: data.jabatanPenandaTangan || 'Kepala sekolah',
                    font: LETTER_FONT,
                    size: 22
                  })
                ]
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: data.namaKepalaSekolah || '-',
                    font: LETTER_FONT,
                    size: 22
                  })
                ]
              }),
              ...(formattedNip
                ? [
                    new Paragraph({
                      spacing: { after: 0 },
                      children: [
                        new TextRun({
                          text: formattedNip,
                          font: LETTER_FONT,
                          size: 22
                        })
                      ]
                    })
                  ]
                : [])
            ]
          })
        ]
      })
    ]
  });
}

function createSuratPengantarBorderedTable(data: OfficialLetterData): Table {
  const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
  const tableBorders = {
    top: cellBorder,
    bottom: cellBorder,
    left: cellBorder,
    right: cellBorder,
    insideHorizontal: cellBorder,
    insideVertical: cellBorder
  };
  const colWidths = [700, 4466, 2000, 2700]; // total 9866 DXA

  const makeHeaderCell = (text: string, width: number) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: tableBorders,
      margins: { top: 80, bottom: 80, left: 80, right: 80 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 0 },
          children: [new TextRun({ text, font: LETTER_FONT, size: 22, bold: true })]
        })
      ]
    });

  const makeBodyCell = (text: string, width: number, align: typeof AlignmentType.CENTER | typeof AlignmentType.LEFT) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: tableBorders,
      margins: { top: 90, bottom: 90, left: 90, right: 90 },
      verticalAlign: VerticalAlign.TOP,
      children: [
        new Paragraph({
          alignment: align,
          spacing: { line: 276, after: 0 },
          children: [new TextRun({ text: text || '-', font: LETTER_FONT, size: 22 })]
        })
      ]
    });

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    borders: tableBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          makeHeaderCell('No', colWidths[0]),
          makeHeaderCell('Jenis Surat / Berkas yang Dikirim', colWidths[1]),
          makeHeaderCell('Banyaknya', colWidths[2]),
          makeHeaderCell('Keterangan', colWidths[3])
        ]
      }),
      new TableRow({
        cantSplit: true,
        children: [
          makeBodyCell('1.', colWidths[0], AlignmentType.CENTER),
          makeBodyCell(data.judulTugas || '-', colWidths[1], AlignmentType.LEFT),
          makeBodyCell(data.banyaknya || '1 (Satu) Berkas', colWidths[2], AlignmentType.CENTER),
          makeBodyCell(data.keterangan || '-', colWidths[3], AlignmentType.LEFT)
        ]
      })
    ]
  });
}

export async function downloadOfficialLetterDocx(
  data: OfficialLetterData,
  schoolConfig: SchoolConfig,
  formatTemplate?: AdminLetterFormatTemplate
): Promise<void> {
  const kopTable = await createLetterKopTable(data, schoolConfig);
  const displayNomor = resolveDisplayNomorSurat(data);
  const schoolNameUpper = (data.kop.namaSekolah || schoolConfig.namaSekolah || 'SEKOLAH').toUpperCase();

  const resolvedLayout =
    formatTemplate?.layoutMode ||
    (data.jenisSurat === 'Surat Tugas' || data.jenisSurat === 'Surat Izin'
      ? 'tugas_izin'
      : data.jenisSurat === 'Surat Pengantar'
      ? 'pengantar_tabel'
      : 'naskah_resmi');

  const headingTitle =
    formatTemplate?.heading?.trim() ||
    (data.jenisSurat === 'Surat Tugas'
      ? 'SURAT TUGAS'
      : data.jenisSurat === 'Surat Izin'
      ? 'SURAT IZIN'
      : data.jenisSurat === 'Surat Pengantar'
      ? 'SURAT PENGANTAR'
      : data.jenisSurat === 'Surat Permohonan'
      ? 'SURAT PERMOHONAN'
      : data.jenisSurat === 'Surat Sakit'
      ? 'SURAT KETERANGAN SAKIT'
      : String(data.jenisSurat || 'SURAT RESMI').toUpperCase());

  const bodyChildren: Array<Paragraph | Table> = [
    kopTable,
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 40 },
      children: [
        new TextRun({
          text: headingTitle,
          font: LETTER_FONT,
          size: 24,
          bold: true,
          underline: {}
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 380 },
      children: [
        new TextRun({
          text: `Nomor : ${displayNomor}`,
          font: LETTER_FONT,
          size: 22
        })
      ]
    })
  ];

  const recipientLines = formatRecipientDisplayLines(data.penerimaList, data.penerimaSurat);

  if (resolvedLayout === 'tugas_izin' && data.jenisSurat === 'Surat Tugas') {
    const sub1 = interpolateLetterText(
      formatTemplate?.subHeadingLine1 || `KEPALA ${schoolNameUpper}`,
      data,
      schoolNameUpper
    ).toUpperCase();
    const sub2 = formatTemplate?.subHeadingLine2 || 'MENUGASKAN:';

    bodyChildren.push(
      createKeyValueRowsTable([{ label: 'Dasar', value: data.dasar || '-' }], 1150),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 420, after: 100 },
        children: [new TextRun({ text: sub1, font: LETTER_FONT, size: 22, bold: true })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 360 },
        children: [new TextRun({ text: sub2, font: LETTER_FONT, size: 22, bold: true })]
      }),
      createKeyValueRowsTable(
        [
          { label: 'Kepada', value: recipientLines.length > 0 ? recipientLines : ['-'] },
          { label: 'Untuk', value: data.judulTugas || '-' },
          { label: 'Tempat Tujuan', value: data.tempatTugas || '-' },
          { label: 'Pada Hari / Tanggal', value: formatHariTanggalIndoFull(data.tanggalMulai) },
          { label: 'Waktu', value: data.waktu || '08.00 WIB s/d selesai' }
        ],
        2550
      )
    );
  } else if (resolvedLayout === 'tugas_izin') {
    const sub1 = interpolateLetterText(
      formatTemplate?.subHeadingLine1 || `KEPALA ${schoolNameUpper}`,
      data,
      schoolNameUpper
    ).toUpperCase();
    const sub2 = formatTemplate?.subHeadingLine2 || 'MEMBERI IZIN:';

    bodyChildren.push(
      createKeyValueRowsTable([{ label: 'Dasar', value: data.dasar || '-' }], 1150),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 420, after: 100 },
        children: [new TextRun({ text: sub1, font: LETTER_FONT, size: 22, bold: true })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 360 },
        children: [new TextRun({ text: sub2, font: LETTER_FONT, size: 22, bold: true })]
      }),
      createKeyValueRowsTable(
        [
          { label: 'Kepada', value: recipientLines.length > 0 ? recipientLines : ['-'] },
          { label: 'Untuk', value: data.keterangan || data.judulTugas || 'Tidak hadir' },
          {
            label: 'Pada Tanggal',
            value: formatSuratIzinTanggalDisplay(data.tanggalMulai, data.tanggalSelesai)
          },
          { label: 'Waktu', value: data.waktu || '-' }
        ],
        2550
      )
    );
  } else if (resolvedLayout === 'pengantar_tabel') {
    const intro = interpolateLetterText(
      formatTemplate?.introParagraph ||
        'Bersama ini kami kirimkan dengan hormat dokumen / berkas administrasi satuan pendidikan sebagai berikut:',
      data,
      schoolConfig.namaSekolah || 'Sekolah'
    );
    const closing = interpolateLetterText(
      formatTemplate?.closingParagraph ||
        'Demikian surat pengantar ini kami sampaikan untuk dapat diterima dan dipergunakan sebagaimana mestinya.',
      data,
      schoolConfig.namaSekolah || 'Sekolah'
    );

    bodyChildren.push(
      new Paragraph({
        spacing: { after: 40, line: 276 },
        children: [new TextRun({ text: 'Kepada Yth.', font: LETTER_FONT, size: 22 })]
      }),
      new Paragraph({
        spacing: { after: 40, line: 276 },
        children: [new TextRun({ text: data.penerimaSurat || '-', font: LETTER_FONT, size: 22, bold: true })]
      }),
      new Paragraph({
        spacing: { after: 220, line: 276 },
        children: [
          new TextRun({
            text: data.alamatTujuan || data.tempatTugas ? `di ${data.alamatTujuan || data.tempatTugas}` : 'di Tempat',
            font: LETTER_FONT,
            size: 22
          })
        ]
      }),
      new Paragraph({
        spacing: { after: 200, line: 276 },
        children: [new TextRun({ text: intro, font: LETTER_FONT, size: 22 })]
      }),
      createSuratPengantarBorderedTable(data),
      new Paragraph({
        spacing: { before: 240, after: 140, line: 276 },
        children: [new TextRun({ text: closing, font: LETTER_FONT, size: 22 })]
      })
    );
  } else {
    // naskah_resmi: Surat Permohonan, Surat Sakit, Surat Lainnya, & Custom Admin Kinds
    const intro = interpolateLetterText(
      formatTemplate?.introParagraph ||
        `Yang bertanda tangan di bawah ini Kepala ${data.kop.namaSekolah || schoolConfig.namaSekolah || 'Sekolah'} menerangkan bahwa:`,
      data,
      schoolConfig.namaSekolah || 'Sekolah'
    );
    const closing = interpolateLetterText(
      formatTemplate?.closingParagraph ||
        'Demikian surat resmi ini dibuat untuk dapat dipergunakan sebagaimana mestinya.',
      data,
      schoolConfig.namaSekolah || 'Sekolah'
    );
    const ketLabel = formatTemplate?.keteranganLabel || 'Keterangan';

    if (data.jenisSurat === 'Surat Permohonan' || data.lampiran) {
      bodyChildren.push(
        createKeyValueRowsTable(
          [
            { label: 'Lampiran', value: data.lampiran || '-' },
            { label: 'Perihal', value: data.judulTugas || data.jenisSurat },
            { label: 'Kepada Yth.', value: data.penerimaSurat || '-' }
          ],
          1800
        ),
        new Paragraph({ spacing: { after: 160 }, children: [] })
      );
    }

    bodyChildren.push(
      new Paragraph({
        spacing: { before: 60, after: 180, line: 276 },
        children: [new TextRun({ text: intro, font: LETTER_FONT, size: 22 })]
      }),
      createKeyValueRowsTable(
        [
          { label: 'Nama / Tujuan Surat', value: data.penerimaSurat || '-' },
          ...(data.judulTugas ? [{ label: 'Perihal / Judul', value: data.judulTugas }] : []),
          { label: 'Pembuat / Pengusul Surat', value: data.pembuatSurat || '-' },
          { label: 'Pada Hari / Tanggal', value: formatHariTanggalIndoFull(data.tanggalMulai) },
          { label: ketLabel, value: data.keterangan || '-' }
        ],
        2700
      ),
      new Paragraph({
        spacing: { before: 240, after: 160, line: 276 },
        children: [new TextRun({ text: closing, font: LETTER_FONT, size: 22 })]
      })
    );
  }

  bodyChildren.push(
    new Paragraph({ spacing: { before: 420 }, children: [] }),
    createSignatoryTable(data)
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: A4_WIDTH_DXA,
              height: A4_HEIGHT_DXA
            },
            margin: {
              top: MARGIN_TOP_DXA,
              right: MARGIN_RIGHT_DXA,
              bottom: MARGIN_BOTTOM_DXA,
              left: MARGIN_LEFT_DXA
            }
          }
        },
        children: bodyChildren
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  const plainRecipients = joinRecipientsPlain(data.penerimaList, data.penerimaSurat);
  const safeRecipient = (plainRecipients || 'Dokumen').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);
  const filename = `${String(data.jenisSurat).replace(/\s+/g, '_')}_${safeRecipient}_${data.tanggalMulai || 'A4'}.docx`;
  triggerBlobDownload(blob, filename);
}

/**
 * Generates a starter custom .docx template pre-filled with {{tag}} placeholders
 * matching the official A4 PDF layout so users can edit it in Word and re-upload.
 */
export async function downloadStarterTemplateDocx(schoolConfig: SchoolConfig): Promise<void> {
  const starterData: OfficialLetterData = {
    jenisSurat: 'Surat Tugas',
    nomorSurat: '{{nomor_surat}}',
    dasar: '{{dasar}}',
    judulTugas: '{{judul_tugas}}',
    penerimaSurat: '{{penerima}}',
    tempatTugas: '{{tempat_tugas}}',
    tanggalMulai: '',
    waktu: '{{waktu}}',
    keterangan: '{{keterangan}}',
    pembuatSurat: '{{pembuat_surat}}',
    ditetapkanDi: '{{ditetapkan_di}}',
    tanggalPenetapan: '',
    jabatanPenandaTangan: 'Kepala sekolah',
    namaKepalaSekolah: '{{kepala_sekolah}}',
    nipKepalaSekolah: '{{nip_kepsek}}',
    kop: {
      pemerintahDaerah: schoolConfig.pemerintahDaerah || 'PEMERINTAHAN KABUPATEN BATANG HARI',
      dinasPendidikan: schoolConfig.dinasPendidikan || 'DINAS PENDIDIKAN DAN KEBUDAYAAN',
      namaSekolah: schoolConfig.namaSekolah || 'SMP NEGERI SATU ATAP TELUK',
      kecamatan: 'KECAMATAN PEMAYUNG',
      alamatBaris: 'RT.15 Desa Teluk, Kec. Pemayung, Kab. Batang Hari, NSS: 20.1.10.01.06.008, NPSN: 10.506.082, Pos:36657'
    }
  };

  const kopTable = await createLetterKopTable(starterData, schoolConfig);
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: A4_WIDTH_DXA, height: A4_HEIGHT_DXA },
            margin: {
              top: MARGIN_TOP_DXA,
              right: MARGIN_RIGHT_DXA,
              bottom: MARGIN_BOTTOM_DXA,
              left: MARGIN_LEFT_DXA
            }
          }
        },
        children: [
          kopTable,
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 240, after: 40 },
            children: [new TextRun({ text: '{{judul_surat}}', font: LETTER_FONT, size: 24, bold: true, underline: {} })]
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 420 },
            children: [new TextRun({ text: 'Nomor : {{nomor_surat}}', font: LETTER_FONT, size: 22 })]
          }),
          createKeyValueRowsTable([{ label: 'Dasar', value: '{{dasar}}' }], 1150),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 420, after: 100 },
            children: [
              new TextRun({
                text: `KEPALA ${(schoolConfig.namaSekolah || 'SMP NEGERI SATU ATAP TELUK').toUpperCase()}`,
                font: LETTER_FONT,
                size: 22,
                bold: true
              })
            ]
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 360 },
            children: [new TextRun({ text: 'MENUGASKAN:', font: LETTER_FONT, size: 22, bold: true })]
          }),
          createKeyValueRowsTable(
            [
              { label: 'Kepada', value: '{{penerima}}' },
              { label: 'Untuk', value: '{{judul_tugas}}' },
              { label: 'Tempat Tujuan', value: '{{tempat_tugas}}' },
              { label: 'Pada Hari / Tanggal', value: '{{hari_tanggal}}' },
              { label: 'Waktu', value: '{{waktu}}' }
            ],
            2550
          ),
          new Paragraph({ spacing: { before: 420 }, children: [] }),
          createSignatoryTable({
            ...starterData,
            tanggalPenetapan: '{{tanggal_tetap}}'
          })
        ]
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, 'Template_Surat_A4_Dengan_Tag.docx');
}

function replacePlaceholdersInXmlString(
  xmlStr: string,
  replacements: Record<string, string>
): string {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
  if (xmlDoc.getElementsByTagName('parsererror').length > 0) {
    return xmlStr;
  }

  const paragraphs = Array.from(xmlDoc.getElementsByTagName('w:p'));
  for (const p of paragraphs) {
    const tNodes = Array.from(p.getElementsByTagName('w:t'));
    if (tNodes.length === 0) continue;

    let combined = tNodes.map(n => n.textContent || '').join('');
    if (!combined.includes('{{')) continue;

    // Iteratively replace {{key}} even when split across multiple <w:t> elements
    const tagRegex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
    let match: RegExpExecArray | null;
    const matches: Array<{ start: number; end: number; replacement: string }> = [];
    while ((match = tagRegex.exec(combined)) !== null) {
      const key = match[1].toLowerCase();
      if (Object.prototype.hasOwnProperty.call(replacements, key)) {
        matches.push({
          start: match.index,
          end: match.index + match[0].length,
          replacement: replacements[key]
        });
      }
    }

    if (matches.length === 0) continue;

    // Apply from end to start so earlier indices remain valid
    for (let i = matches.length - 1; i >= 0; i--) {
      const m = matches[i];
      let cursor = 0;
      let inserted = false;

      for (const tNode of tNodes) {
        const text = tNode.textContent || '';
        const nodeStart = cursor;
        const nodeEnd = cursor + text.length;
        cursor = nodeEnd;

        if (nodeEnd <= m.start || nodeStart >= m.end) {
          continue;
        }

        const localStart = Math.max(0, m.start - nodeStart);
        const localEnd = Math.min(text.length, m.end - nodeStart);
        const before = text.slice(0, localStart);
        const after = text.slice(localEnd);

        if (!inserted) {
          tNode.textContent = `${before}${m.replacement}${after}`;
          tNode.setAttribute('xml:space', 'preserve');
          inserted = true;
        } else {
          tNode.textContent = `${before}${after}`;
        }
      }

      combined = tNodes.map(n => n.textContent || '').join('');
    }
  }

  return new XMLSerializer().serializeToString(xmlDoc);
}

/**
 * Fills a user-uploaded .docx template (stored as base64 DataURL) with current letter data
 * while keeping 100% of the uploaded Word file's exact styling, tables, and logos.
 */
export async function fillUploadedDocxAndDownload(
  templateBase64DataUrl: string,
  data: OfficialLetterData,
  formatTemplate?: AdminLetterFormatTemplate
): Promise<void> {
  const base64Part = templateBase64DataUrl.includes(',')
    ? templateBase64DataUrl.split(',')[1]
    : templateBase64DataUrl;
  const binaryStr = atob(base64Part);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  const zip = await JSZip.loadAsync(bytes);
  const displayNomor = resolveDisplayNomorSurat(data);
  const hariTanggal =
    data.jenisSurat === 'Surat Izin'
      ? formatSuratIzinTanggalDisplay(data.tanggalMulai, data.tanggalSelesai)
      : formatHariTanggalIndoFull(data.tanggalMulai);
  const tanggalTetap = formatTanggalIndoFull(data.tanggalPenetapan);
  const recipientLines = formatRecipientDisplayLines(data.penerimaList, data.penerimaSurat);
  const formattedRecipients = recipientLines.length > 0 ? recipientLines.join('; ') : '-';
  const plainRecipients = joinRecipientsPlain(data.penerimaList, data.penerimaSurat);
  const judulSurat =
    formatTemplate?.heading?.trim() ||
    (data.jenisSurat === 'Surat Tugas'
      ? 'SURAT TUGAS'
      : data.jenisSurat === 'Surat Izin'
      ? 'SURAT IZIN'
      : data.jenisSurat === 'Surat Pengantar'
      ? 'SURAT PENGANTAR'
      : data.jenisSurat === 'Surat Permohonan'
      ? 'SURAT PERMOHONAN'
      : data.jenisSurat === 'Surat Sakit'
      ? 'SURAT KETERANGAN SAKIT'
      : String(data.jenisSurat || 'SURAT RESMI').toUpperCase());

  const replacements: Record<string, string> = {
    judul_surat: judulSurat,
    jenis_surat: data.jenisSurat,
    nomor_surat: displayNomor,
    nomor: displayNomor,
    dasar: data.dasar || '-',
    kepada: formattedRecipients,
    penerima: formattedRecipients,
    penerima_surat: formattedRecipients,
    penerima_tugas: formattedRecipients,
    untuk: (data.jenisSurat === 'Surat Izin' ? data.keterangan || data.judulTugas : data.judulTugas) || '-',
    judul_tugas: (data.jenisSurat === 'Surat Izin' ? data.keterangan || data.judulTugas : data.judulTugas) || '-',
    perihal: data.judulTugas || data.keterangan || '-',
    tempat_tujuan: data.tempatTugas || data.alamatTujuan || '-',
    tempat_tugas: data.tempatTugas || data.alamatTujuan || '-',
    tempat: data.tempatTugas || data.alamatTujuan || '-',
    alamat_tujuan: data.alamatTujuan || data.tempatTugas || 'di Tempat',
    banyaknya: data.banyaknya || '1 (Satu) Berkas',
    lampiran: data.lampiran || '-',
    hari_tanggal: hariTanggal,
    tanggal: hariTanggal,
    waktu: data.waktu || (data.jenisSurat === 'Surat Izin' ? '-' : '08.00 WIB s/d selesai'),
    keterangan: data.keterangan || '-',
    pembuka: interpolateLetterText(formatTemplate?.introParagraph, data, data.kop.namaSekolah),
    penutup: interpolateLetterText(formatTemplate?.closingParagraph, data, data.kop.namaSekolah),
    pembuat_surat: data.pembuatSurat || '-',
    ditetapkan_di: data.ditetapkanDi || 'Teluk',
    tanggal_tetap: tanggalTetap,
    pada_tanggal: tanggalTetap,
    kepala_sekolah: data.namaKepalaSekolah || '-',
    nip_kepsek: data.nipKepalaSekolah || '-',
    nama_sekolah: data.kop.namaSekolah || ''
  };

  const xmlTargets = Object.keys(zip.files).filter(
    name => /^word\/(document|header\d+|footer\d+)\.xml$/i.test(name)
  );

  for (const xmlPath of xmlTargets) {
    const fileObj = zip.file(xmlPath);
    if (!fileObj) continue;
    const rawXml = await fileObj.async('string');
    const updatedXml = replacePlaceholdersInXmlString(rawXml, replacements);
    zip.file(xmlPath, updatedXml);
  }

  const outBlob = await zip.generateAsync({ type: 'blob' });
  const safeRecipient = (plainRecipients || 'Dokumen').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);
  const filename = `${String(data.jenisSurat).replace(/\s+/g, '_')}_${safeRecipient}_${data.tanggalMulai || 'A4'}.docx`;
  triggerBlobDownload(outBlob, filename);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
