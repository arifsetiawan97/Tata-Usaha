import type {
  Document,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  AlignmentType as DocxAlignmentType
} from 'docx';

type DocxModule = typeof import('docx');
let docxModuleCache: DocxModule | null = null;
async function loadDocx(): Promise<DocxModule> {
  if (!docxModuleCache) {
    docxModuleCache = await import('docx');
  }
  return docxModuleCache;
}
import {
  SchoolConfig,
  MonthlyReport,
  AnnualReport,
  RoleType,
  TaskLog,
  InventoryItem,
  TupoksiDefinitionsMap,
  LibraryBookItem,
  LibraryMemberItem,
  LibraryMemberStats,
  TuAdminRecord
} from '../types';
import {
  isTaskInMonth,
  isTaskInYear,
  getTaskClassification,
  isExternalOrOtherTask,
  formatIndonesianDate,
  sortTasksByDateAsc,
  OFFICIAL_TUPOKSI_DEFINITIONS
} from './taskClassification';
import { calculateAnnualPerformanceSummary } from './annualPerformanceHelper';
import {
  buildAnnualMainChartSvg,
  computeAnnualChartMetrics,
  renderSvgStringToPngBytes
} from './annualChartSvg';
import {
  computeLibraryMemberRecap,
  computeMonthlyBookAdditions,
  computeMonthlyMemberAdditions
} from './libraryStatsHelper';
import {
  computeMonthlyTuAdminRecap,
  formatGuruStatusLabel,
  formatPpdbStatusLabel
} from './tuStatsHelper';
import { ROLE_OPERATIONAL_SPECS } from '../data/roleOperationalSpecs';
import {
  formatFixedLetterNumber,
  getCurrentRunningYear,
  toRomanMonthNumber
} from './letterNumberHelper';
import {
  computeMonthlyInventoryAdditions,
  formatInventoryDateDisplay
} from './inventoryStatsHelper';
import {
  formatOfficialNameWithDegree,
  formatOfficialNipOrPppk
} from './formatters';

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

// A4 Standard (11906 x 16838 twips / DXA)
// Margin Resmi Dinas: Top 3 cm (1701), Left 4 cm (2268), Bottom 3 cm (1701), Right 3 cm (1701)
export const PAGE_WIDTH_DXA = 11906;
export const PAGE_HEIGHT_DXA = 16838;
export const MARGIN_TOP_DXA = 1701;    // 3.0 cm
export const MARGIN_LEFT_DXA = 2268;   // 4.0 cm
export const MARGIN_BOTTOM_DXA = 1701; // 3.0 cm
export const MARGIN_RIGHT_DXA = 1701;  // 3.0 cm

// Printable content width = 11906 - (2268 + 1701) = 7937 DXA
export const CONTENT_WIDTH_DXA = PAGE_WIDTH_DXA - (MARGIN_LEFT_DXA + MARGIN_RIGHT_DXA); // 7937

export const FONT_FAMILY = 'Times New Roman';

// Line spacing 1.15 (line: 276) and after 6 pt (after: 120)
const STANDARD_PARAGRAPH_SPACING = {
  line: 276,
  after: 120
};

const COMPACT_PARAGRAPH_SPACING = {
  line: 260,
  after: 60
};

function getDocxBorders(BorderStyle: DocxModule['BorderStyle']) {
  const thinBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '334155'
  };

  const tableBordersAll = {
    top: thinBorder,
    bottom: thinBorder,
    left: thinBorder,
    right: thinBorder,
    insideHorizontal: thinBorder,
    insideVertical: thinBorder
  };

  const noBorder = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'auto'
  };

  const tableBordersNone = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
    insideHorizontal: noBorder,
    insideVertical: noBorder
  };

  return { thinBorder, tableBordersAll, noBorder, tableBordersNone };
}

export interface OfficialDocxParams {
  reportType: 'monthly' | 'annual';
  reportData: MonthlyReport | AnnualReport;
  schoolConfig: SchoolConfig;
  tasks: TaskLog[];
  inventories: InventoryItem[];
  tupoksiDefinitions?: TupoksiDefinitionsMap;
  manualDate?: string;
  nomorSurat?: string;
  monthlyReports?: MonthlyReport[];
  libraryBooks?: LibraryBookItem[];
  libraryMembers?: LibraryMemberItem[];
  libraryMemberStats?: LibraryMemberStats;
  tuAdminRecords?: TuAdminRecord[];
}

export interface LibraryMemberDocxParams {
  schoolConfig: SchoolConfig;
  libraryMembers: LibraryMemberItem[];
  memberStats?: LibraryMemberStats;
  nomorDokumen?: string;
  manualDate?: string;
  includeFullList?: boolean;
  additionMonth?: number | 'all';
  additionYear?: number;
}

export interface LibraryBooksDocxParams {
  schoolConfig: SchoolConfig;
  books: LibraryBookItem[];
  docTitle?: string;
  docSubtitle?: string;
  nomorSurat?: string;
  manualDate?: string;
}

export interface InventoryKirDocxParams {
  schoolConfig: SchoolConfig;
  role: RoleType;
  roleTitle: string;
  inventories: InventoryItem[];
  manualDate?: string;
}

type DocxAlignment = (typeof DocxAlignmentType)[keyof typeof DocxAlignmentType];

/**
 * Default SVG logos matching KopSurat.tsx for crisp fallback in .docx
 */
const DEFAULT_LEFT_LOGO_SVG = `<svg viewBox="0 0 120 140" width="120" height="140" xmlns="http://www.w3.org/2000/svg">
  <path d="M60 4 C95 4, 114 15, 114 42 C114 85, 78 122, 60 136 C42 122, 6 85, 6 42 C6 15, 25 4, 60 4 Z" fill="#1e3a8a" stroke="#d97706" stroke-width="4"/>
  <path d="M60 10 C90 10, 107 19, 107 43 C107 81, 75 115, 60 128 C45 115, 13 81, 13 43 C13 19, 30 10, 60 10 Z" fill="none" stroke="#fef08a" stroke-width="1.5"/>
  <polygon points="60,18 63,27 72,27 65,33 67,42 60,37 53,42 55,33 48,27 57,27" fill="#fde047"/>
  <polygon points="60,50 38,84 82,84" fill="#22c55e"/>
  <path d="M28 112 Q60 106 92 112 L88 122 Q60 116 32 122 Z" fill="#b91c1c"/>
  <text x="60" y="119" text-anchor="middle" font-size="8" font-weight="bold" fill="#ffffff" font-family="Arial, sans-serif">PEMDA</text>
</svg>`;

const DEFAULT_RIGHT_LOGO_SVG = `<svg viewBox="0 0 120 140" width="120" height="140" xmlns="http://www.w3.org/2000/svg">
  <polygon points="60,6 112,44 92,126 28,126 8,44" fill="#0284c7" stroke="#fbbf24" stroke-width="4"/>
  <polygon points="60,13 105,47 87,120 33,120 15,47" fill="none" stroke="#ffffff" stroke-width="1.5"/>
  <path d="M60 46 C42 46, 26 62, 28 88 C38 82, 48 80, 60 84 C72 80, 82 82, 92 88 C94 62, 78 46, 60 46 Z" fill="#f59e0b"/>
  <path d="M60 28 C64 36, 68 40, 68 46 C68 50, 64 54, 60 54 C56 54, 52 50, 52 46 C52 40, 56 36, 60 28 Z" fill="#ef4444"/>
  <path d="M60 88 C48 82, 34 84, 26 94 L26 98 C34 88, 48 86, 60 92 C72 86, 86 88, 94 98 L94 94 C86 84, 72 82, 60 88 Z" fill="#ffffff"/>
  <text x="60" y="122" text-anchor="middle" font-size="7.5" font-weight="bold" fill="#ffffff" font-family="Arial, sans-serif">TUT WURI</text>
</svg>`;

/**
 * Convert any browser image source (data URL, blob URL, http URL, or SVG string) to PNG Uint8Array
 * so docx ImageRun embeds crisp logos & signature images reliably.
 */
export async function imageSourceToPngBytes(
  src?: string,
  fallbackKind?: 'left' | 'right',
  targetSize: { maxW: number; maxH: number } = { maxW: 150, maxH: 150 }
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  let effectiveSrc = (src || '').trim();
  if (!effectiveSrc && fallbackKind) {
    const svgText = fallbackKind === 'left' ? DEFAULT_LEFT_LOGO_SVG : DEFAULT_RIGHT_LOGO_SVG;
    effectiveSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
  }

  if (!effectiveSrc) return null;

  let blobObjectUrl = '';
  try {
    const loadViaImgTag = (targetUrl: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const imageEl = new Image();
        if (!targetUrl.startsWith('data:') && !targetUrl.startsWith('blob:')) {
          imageEl.crossOrigin = 'anonymous';
        }
        imageEl.onload = () => resolve(imageEl);
        imageEl.onerror = (err) => reject(err);
        imageEl.src = targetUrl;
      });

    let img: HTMLImageElement;
    try {
      img = await loadViaImgTag(effectiveSrc);
    } catch (imgErr) {
      if (/^https?:\/\//i.test(effectiveSrc)) {
        const resp = await fetch(effectiveSrc, { mode: 'cors' });
        if (!resp.ok) throw imgErr;
        const fetchedBlob = await resp.blob();
        blobObjectUrl = URL.createObjectURL(fetchedBlob);
        img = await loadViaImgTag(blobObjectUrl);
      } else {
        throw imgErr;
      }
    }

    const natW = img.naturalWidth || img.width || 120;
    const natH = img.naturalHeight || img.height || 120;
    const scale = Math.min(targetSize.maxW / natW, targetSize.maxH / natH, 2);
    const renderW = Math.max(24, Math.round(natW * scale));
    const renderH = Math.max(24, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = renderW * 2;
    canvas.height = renderH * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    );
    if (!pngBlob) return null;

    const buffer = await pngBlob.arrayBuffer();
    const displayScale = Math.min(62 / natW, 68 / natH);
    return {
      data: new Uint8Array(buffer),
      width: Math.max(32, Math.round(natW * displayScale)),
      height: Math.max(32, Math.round(natH * displayScale))
    };
  } catch {
    // Jika gagal memuat logo custom URL karena CORS, fallback ke logo default jika diminta
    if (src && fallbackKind) {
      return imageSourceToPngBytes(undefined, fallbackKind, targetSize);
    }
    return null;
  } finally {
    if (blobObjectUrl) {
      URL.revokeObjectURL(blobObjectUrl);
    }
  }
}

/**
 * Download a generated docx document as a native .docx file in the browser
 */
export async function downloadDocxFile(doc: Document, filename: string): Promise<void> {
  const { Packer } = await loadDocx();
  const blob = await Packer.toBlob(doc);
  const cleanFilename = filename.endsWith('.docx') ? filename : `${filename}.docx`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = cleanFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Creates 3-Column Official Kop Surat Table matching KopSurat.tsx 1:1
 * [Logo Kiri | Teks Instansi Sekolah | Logo Kanan] + Double Bottom Border
 */
export async function createKopSuratTable(config: SchoolConfig): Promise<Table> {
  const {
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
  } = await loadDocx();
  const { noBorder } = getDocxBorders(BorderStyle);
  const leftSrc = config.logoKopKiri || config.logoKabupatenUrl;
  const rightSrc = config.logoKopKanan || config.logoSekolahUrl;

  const [leftPng, rightPng] = await Promise.all([
    imageSourceToPngBytes(leftSrc, 'left', { maxW: 160, maxH: 180 }),
    imageSourceToPngBytes(rightSrc, 'right', { maxW: 160, maxH: 180 })
  ]);

  const pemda = (config.pemerintahDaerah || '').trim().toUpperCase();
  const dinas = (config.dinasPendidikan || '').trim().toUpperCase();
  const sekolah = (config.namaSekolah || 'SATUAN PENDIDIKAN').trim().toUpperCase();

  const alamatLine = [
    config.alamat,
    config.desaKecamatan,
    config.kabupatenKota,
    config.provinsi
  ]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .join(', ') + (config.kodePos?.trim() ? ` Kode Pos ${config.kodePos.trim()}` : '');

  const kontakLine = [
    config.telepon?.trim() ? `Telp: ${config.telepon.trim()}` : '',
    config.email?.trim() ? `Email: ${config.email.trim()}` : '',
    config.website?.trim() ? `Website: ${config.website.trim()}` : ''
  ]
    .filter(Boolean)
    .join(' | ');

  const identitasLine = [
    config.npsn?.trim() ? `NPSN: ${config.npsn.trim()}` : '',
    config.nss?.trim() ? `NSS: ${config.nss.trim()}` : ''
  ]
    .filter(Boolean)
    .join(' · ');

  const centerParagraphs: Paragraph[] = [];
  if (pemda) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { line: 240, after: 20 },
        children: [new TextRun({ text: pemda, font: FONT_FAMILY, size: 24, bold: true })] // 12pt bold
      })
    );
  }
  if (dinas) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { line: 240, after: 20 },
        children: [new TextRun({ text: dinas, font: FONT_FAMILY, size: 24, bold: true })] // 12pt bold
      })
    );
  }
  centerParagraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 250, after: 30 },
      children: [new TextRun({ text: sekolah, font: FONT_FAMILY, size: 32, bold: true })] // 16pt bold
    })
  );
  if (alamatLine) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { line: 220, after: 15 },
        children: [new TextRun({ text: alamatLine, font: FONT_FAMILY, size: 19, italics: true })]
      })
    );
  }
  if (kontakLine) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { line: 220, after: 15 },
        children: [new TextRun({ text: kontakLine, font: FONT_FAMILY, size: 18 })]
      })
    );
  }
  if (identitasLine) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { line: 220, after: 40 },
        children: [new TextRun({ text: identitasLine, font: FONT_FAMILY, size: 18, bold: true })]
      })
    );
  }

  // 3 columns: 1050 + 5837 + 1050 = 7937 DXA
  const kopWidths = [1050, 5837, 1050];
  const kopRowBottomBorder = (() => {
    switch (config.kopBorderStyle) {
      case 'double':
        return { style: BorderStyle.DOUBLE, size: 14, color: '000000' };
      case 'solid_thick':
        return { style: BorderStyle.SINGLE, size: 24, color: '000000' };
      case 'solid_thin':
        return { style: BorderStyle.SINGLE, size: 8, color: '000000' };
      case 'dashed':
        return { style: BorderStyle.DASHED, size: 12, color: '000000' };
      case 'double_thick':
      default:
        return { style: BorderStyle.DOUBLE, size: 20, color: '000000' };
    }
  })();

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    borders: {
      top: noBorder,
      left: noBorder,
      right: noBorder,
      insideHorizontal: noBorder,
      insideVertical: noBorder,
      bottom: kopRowBottomBorder
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: kopWidths[0], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: noBorder, left: noBorder, right: noBorder, bottom: kopRowBottomBorder },
            margins: { top: 40, bottom: 100, left: 20, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { line: 240, after: 0 },
                children: leftPng
                  ? [
                      new ImageRun({
                        data: leftPng.data,
                        transformation: { width: leftPng.width, height: leftPng.height },
                        type: 'png'
                      })
                    ]
                  : [new TextRun({ text: 'PEMDA', font: FONT_FAMILY, size: 18, bold: true })]
              })
            ]
          }),
          new TableCell({
            width: { size: kopWidths[1], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: noBorder, left: noBorder, right: noBorder, bottom: kopRowBottomBorder },
            margins: { top: 20, bottom: 100, left: 60, right: 60 },
            children: centerParagraphs
          }),
          new TableCell({
            width: { size: kopWidths[2], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: noBorder, left: noBorder, right: noBorder, bottom: kopRowBottomBorder },
            margins: { top: 40, bottom: 100, left: 40, right: 20 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { line: 240, after: 0 },
                children: rightPng
                  ? [
                      new ImageRun({
                        data: rightPng.data,
                        transformation: { width: rightPng.width, height: rightPng.height },
                        type: 'png'
                      })
                    ]
                  : [new TextRun({ text: 'TUT WURI', font: FONT_FAMILY, size: 18, bold: true })]
              })
            ]
          })
        ]
      })
    ]
  });
}

/**
 * Helper: Sub-judul / Section Heading (14 pt Bold, underline border bottom)
 */
function createSectionHeader(title: string): Paragraph {
  const { Paragraph, BorderStyle, TextRun } = docxModuleCache!;
  return new Paragraph({
    spacing: { before: 160, after: 120, line: 276 },
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: 6,
        color: '000000',
        space: 3
      }
    },
    children: [
      new TextRun({
        text: title,
        font: FONT_FAMILY,
        size: 28, // 14 pt bold
        bold: true
      })
    ]
  });
}

function createBodyParagraph(
  text: string,
  options: {
    align?: DocxAlignment;
    bold?: boolean;
    italics?: boolean;
    size?: number;
    indentFirstLine?: number;
  } = {}
): Paragraph {
  const { AlignmentType, Paragraph, TextRun } = docxModuleCache!;
  const { align = AlignmentType.LEFT, bold = false, italics = false, size = 24, indentFirstLine } = options;
  return new Paragraph({
    alignment: align,
    spacing: STANDARD_PARAGRAPH_SPACING,
    ...(indentFirstLine ? { indent: { firstLine: indentFirstLine } } : {}),
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size,
        bold,
        italics
      })
    ]
  });
}

function createHeaderCell(text: string, widthDxa: number, align?: DocxAlignment): TableCell {
  const { AlignmentType, TableCell, WidthType, VerticalAlign, ShadingType, Paragraph, TextRun } = docxModuleCache!;
  const resolvedAlign = align ?? AlignmentType.CENTER;
  return new TableCell({
    width: { size: widthDxa, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    shading: { fill: 'F1F5F9', type: ShadingType.CLEAR },
    margins: { top: 90, bottom: 90, left: 80, right: 80 },
    children: [
      new Paragraph({
        alignment: resolvedAlign,
        spacing: COMPACT_PARAGRAPH_SPACING,
        children: [
          new TextRun({
            text,
            font: FONT_FAMILY,
            size: 20, // 10 pt bold agar muat rapi pada tabel banyak kolom A4
            bold: true
          })
        ]
      })
    ]
  });
}

function createBodyCell(
  text: string,
  widthDxa: number,
  options: {
    align?: DocxAlignment;
    bold?: boolean;
    size?: number;
    italics?: boolean;
    fill?: string;
    color?: string;
    columnSpan?: number;
    subtext?: string;
  } = {}
): TableCell {
  const { AlignmentType, Paragraph, TextRun, TableCell, WidthType, VerticalAlign, ShadingType } = docxModuleCache!;
  const {
    align = AlignmentType.LEFT,
    bold = false,
    size = 20,
    italics = false,
    fill,
    color,
    columnSpan,
    subtext
  } = options;

  const paragraphs: Paragraph[] = [
    new Paragraph({
      alignment: align,
      spacing: subtext ? { line: 240, after: 20 } : COMPACT_PARAGRAPH_SPACING,
      children: [
        new TextRun({
          text,
          font: FONT_FAMILY,
          size,
          bold,
          italics,
          ...(color ? { color } : {})
        })
      ]
    })
  ];

  if (subtext) {
    paragraphs.push(
      new Paragraph({
        alignment: align,
        spacing: { line: 230, after: 20 },
        children: [
          new TextRun({
            text: subtext,
            font: FONT_FAMILY,
            size: Math.max(17, size - 2),
            color: '475569'
          })
        ]
      })
    );
  }

  return new TableCell({
    width: { size: widthDxa, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    ...(columnSpan ? { columnSpan } : {}),
    ...(fill ? { shading: { fill, type: ShadingType.CLEAR } } : {}),
    margins: { top: 75, bottom: 75, left: 80, right: 80 },
    children: paragraphs
  });
}

/**
 * Helper Lembar Pengesahan Resmi untuk `.docx`
 * Mendukung 2 kolom (Kepala Sekolah & Petugas) atau 3 kolom (Kepala Sekolah, Kasubag TU, Petugas)
 * serta penyisipan tanda tangan gambar/scan bila tersedia, serta pembersihan NIP/PPPK otomatis.
 */
async function createOfficialSignatureBlockDocx(params: {
  schoolConfig: SchoolConfig;
  role: RoleType;
  operatorTitle: string;
  docDate: string;
  forceTwoCol?: boolean;
}): Promise<Table> {
  const {
    Paragraph,
    AlignmentType,
    ImageRun,
    TableCell,
    WidthType,
    VerticalAlign,
    TextRun,
    Table,
    TableRow,
    BorderStyle
  } = await loadDocx();
  const { tableBordersNone } = getDocxBorders(BorderStyle);
  const { schoolConfig, role, operatorTitle, docDate, forceTwoCol = false } = params;

  type DocxSigLayout = '2_col' | '2_col_wakasek' | '3_col_wakasek' | '3_col' | '4_col_hierarchy';
  let layoutMode: DocxSigLayout = '2_col';
  try {
    if (!forceTwoCol) {
      const savedLayout = localStorage.getItem('siops_signature_layout');
      if (savedLayout && ['2_col', '2_col_wakasek', '3_col_wakasek', '3_col', '4_col_hierarchy'].includes(savedLayout)) {
        layoutMode = savedLayout as DocxSigLayout;
      }
    }
  } catch {
    // ignore storage errors
  }

  const rawKepsekNama = schoolConfig.kepalaSekolah?.nama || '';
  const isDummyKepsek = !rawKepsekNama || /rahmat(\s*hidayat)?/i.test(rawKepsekNama) || !rawKepsekNama.trim();
  const kepsekName = isDummyKepsek ? '( .................................................. )' : formatOfficialNameWithDegree(rawKepsekNama);
  const isDummyKepsekNip = !schoolConfig.kepalaSekolah?.nip || /19740510\s*199802\s*1\s*003/.test(schoolConfig.kepalaSekolah.nip);
  const kepsekNip = isDummyKepsek || isDummyKepsekNip
    ? formatOfficialNipOrPppk('', { defaultPrefix: 'NIP', placeholderDots: true })
    : formatOfficialNipOrPppk(schoolConfig.kepalaSekolah.nip, { defaultPrefix: 'NIP', placeholderDots: true });

  const rawWakasekNama = schoolConfig.wakilKepalaSekolah?.nama || '';
  const isDummyWakasek = !rawWakasekNama || !rawWakasekNama.trim();
  const wakasekName = isDummyWakasek ? '( .................................................. )' : formatOfficialNameWithDegree(rawWakasekNama);
  const wakasekNip = isDummyWakasek || !schoolConfig.wakilKepalaSekolah?.nip?.trim()
    ? formatOfficialNipOrPppk('', { defaultPrefix: 'NIP', placeholderDots: true })
    : formatOfficialNipOrPppk(schoolConfig.wakilKepalaSekolah.nip, { defaultPrefix: 'NIP', placeholderDots: true });

  const operator = schoolConfig.operatorProfiles?.[role] || { nama: '', nip: '', jabatan: operatorTitle };
  const rawOperatorNama = operator?.nama || '';
  const isDummyOperator = !rawOperatorNama || /nurul(\s*hidayat|\s*hidayati)?/i.test(rawOperatorNama) || /rahmat(\s*hidayat)?/i.test(rawOperatorNama) || !rawOperatorNama.trim();
  const operatorName = isDummyOperator ? '( .................................................. )' : formatOfficialNameWithDegree(rawOperatorNama);
  const isDummyOperatorNip = !operator?.nip || /19920815\s*202321\s*2\s*024/.test(operator.nip);
  const operatorNip = isDummyOperator || isDummyOperatorNip
    ? formatOfficialNipOrPppk('', { defaultPrefix: 'NIPPK', placeholderDots: true })
    : formatOfficialNipOrPppk(operator.nip, { defaultPrefix: 'NIPPK', placeholderDots: true });

  // Kasubag TU for 3-col / 4-col layout
  const tuProfile = schoolConfig.operatorProfiles?.TU;
  const rawTuNama = tuProfile?.nama || '';
  const isDummyTu = !rawTuNama || /nurul|rahmat/i.test(rawTuNama);
  const kasubagName = isDummyTu ? '( .................................................. )' : formatOfficialNameWithDegree(rawTuNama);
  const kasubagNip = isDummyTu
    ? formatOfficialNipOrPppk('', { defaultPrefix: 'NIP', placeholderDots: true })
    : formatOfficialNipOrPppk(tuProfile?.nip, { defaultPrefix: 'NIP', placeholderDots: true });

  const kepsekSigImg = null;
  const opSigImg = null;

  const makeSignatureCell = (cellConfig: {
    widthDxa: number;
    topLine: string;
    roleLine: string;
    nameText: string;
    nipText: string;
    sigImg?: { data: Uint8Array; width: number; height: number } | null;
    isDummy: boolean;
  }): TableCell => {
    const sigParagraph = cellConfig.sigImg
      ? new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 80, after: 80, line: 240 },
          children: [
            new ImageRun({
              data: cellConfig.sigImg.data,
              transformation: { width: Math.min(110, cellConfig.sigImg.width * 1.4), height: Math.min(48, cellConfig.sigImg.height * 0.9) },
              type: 'png'
            })
          ]
        })
      : new Paragraph({ spacing: { before: 820, after: 40 }, children: [] });

    return new TableCell({
      width: { size: cellConfig.widthDxa, type: WidthType.DXA },
      verticalAlign: VerticalAlign.TOP,
      margins: { top: 80, bottom: 80, left: 60, right: 60 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { line: 240, after: 20 },
          children: [new TextRun({ text: cellConfig.topLine, font: FONT_FAMILY, size: 22 })]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { line: 240, after: 40 },
          children: [new TextRun({ text: cellConfig.roleLine, font: FONT_FAMILY, size: 22, bold: true })]
        }),
        sigParagraph,
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { line: 240, after: 20 },
          children: [
            new TextRun({
              text: cellConfig.nameText,
              font: FONT_FAMILY,
              size: 22,
              bold: true,
              ...(cellConfig.isDummy ? {} : { underline: {} })
            })
          ]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { line: 240, after: 0 },
          children: [new TextRun({ text: cellConfig.nipText, font: FONT_FAMILY, size: 20 })]
        })
      ]
    });
  };

  if (layoutMode === '3_col' || layoutMode === '3_col_wakasek') {
    const signW3 = [2645, 2646, 2646]; // sum = 7937
    const centerCell =
      layoutMode === '3_col_wakasek'
        ? makeSignatureCell({
            widthDxa: signW3[1],
            topLine: 'Wakil Kepala Sekolah,',
            roleLine: schoolConfig.wakilKepalaSekolah?.jabatan || 'Wakil Kepala Sekolah',
            nameText: wakasekName,
            nipText: wakasekNip,
            isDummy: isDummyWakasek
          })
        : makeSignatureCell({
            widthDxa: signW3[1],
            topLine: 'Diperiksa / Diverifikasi,',
            roleLine: 'Kasubag / Koordinator TU',
            nameText: kasubagName,
            nipText: kasubagNip,
            isDummy: isDummyTu
          });

    return new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersNone,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            makeSignatureCell({
              widthDxa: signW3[0],
              topLine: 'Mengetahui / Mengesahkan,',
              roleLine: schoolConfig.kepalaSekolah?.jabatan || 'Kepala Satuan Pendidikan',
              nameText: kepsekName,
              nipText: kepsekNip,
              sigImg: kepsekSigImg,
              isDummy: isDummyKepsek
            }),
            centerCell,
            makeSignatureCell({
              widthDxa: signW3[2],
              topLine: docDate,
              roleLine: operator?.jabatan || operatorTitle,
              nameText: operatorName,
              nipText: operatorNip,
              sigImg: opSigImg,
              isDummy: isDummyOperator
            })
          ]
        })
      ]
    });
  }

  const signW2 = [3968, 3969]; // sum = 7937

  if (layoutMode === '4_col_hierarchy') {
    return new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersNone,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            makeSignatureCell({
              widthDxa: signW2[0],
              topLine: 'Mengetahui / Mengesahkan,',
              roleLine: schoolConfig.kepalaSekolah?.jabatan || 'Kepala Satuan Pendidikan',
              nameText: kepsekName,
              nipText: kepsekNip,
              sigImg: kepsekSigImg,
              isDummy: isDummyKepsek
            }),
            makeSignatureCell({
              widthDxa: signW2[1],
              topLine: `${docDate}\nWakil Kepala Sekolah,`,
              roleLine: schoolConfig.wakilKepalaSekolah?.jabatan || 'Wakil Kepala Sekolah',
              nameText: wakasekName,
              nipText: wakasekNip,
              isDummy: isDummyWakasek
            })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            makeSignatureCell({
              widthDxa: signW2[0],
              topLine: 'Menyetujui,',
              roleLine: 'Kasubag Tata Usaha',
              nameText: kasubagName,
              nipText: kasubagNip,
              isDummy: isDummyTu
            }),
            makeSignatureCell({
              widthDxa: signW2[1],
              topLine: 'Yang Membuat Laporan,',
              roleLine: operator?.jabatan || operatorTitle,
              nameText: operatorName,
              nipText: operatorNip,
              sigImg: opSigImg,
              isDummy: isDummyOperator
            })
          ]
        })
      ]
    });
  }

  if (layoutMode === '2_col_wakasek') {
    return new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersNone,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            makeSignatureCell({
              widthDxa: signW2[0],
              topLine: 'Mengetahui / Mengesahkan,',
              roleLine: schoolConfig.kepalaSekolah?.jabatan || 'Kepala Satuan Pendidikan',
              nameText: kepsekName,
              nipText: kepsekNip,
              sigImg: kepsekSigImg,
              isDummy: isDummyKepsek
            }),
            makeSignatureCell({
              widthDxa: signW2[1],
              topLine: `${docDate}\nWakil Kepala Sekolah,`,
              roleLine: schoolConfig.wakilKepalaSekolah?.jabatan || 'Wakil Kepala Sekolah',
              nameText: wakasekName,
              nipText: wakasekNip,
              isDummy: isDummyWakasek
            })
          ]
        })
      ]
    });
  }

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    borders: tableBordersNone,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          makeSignatureCell({
            widthDxa: signW2[0],
            topLine: 'Mengetahui / Mengesahkan,',
            roleLine: schoolConfig.kepalaSekolah?.jabatan || 'Kepala Satuan Pendidikan',
            nameText: kepsekName,
            nipText: kepsekNip,
            sigImg: kepsekSigImg,
            isDummy: isDummyKepsek
          }),
          makeSignatureCell({
            widthDxa: signW2[1],
            topLine: docDate,
            roleLine: operator?.jabatan || operatorTitle,
            nameText: operatorName,
            nipText: operatorNip,
            sigImg: opSigImg,
            isDummy: isDummyOperator
          })
        ]
      })
    ]
  });
}

function buildStandardDocxDocument(docChildren: (Paragraph | Table)[]): Document {
  const { Document } = docxModuleCache!;
  return new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: PAGE_WIDTH_DXA,
              height: PAGE_HEIGHT_DXA
            },
            margin: {
              top: MARGIN_TOP_DXA,       // 3 cm
              left: MARGIN_LEFT_DXA,     // 4 cm
              bottom: MARGIN_BOTTOM_DXA, // 3 cm
              right: MARGIN_RIGHT_DXA    // 3 cm
            }
          }
        },
        children: docChildren
      }
    ]
  });
}

/**
 * 1. GENERATOR RESMI DOCX UNTUK LAPOR BULANAN & LAPOR TAHUNAN (RENDER 1:1 AKURAT DENGAN ANTAMUKA WEB)
 */
export async function createOfficialDocumentDocx(params: OfficialDocxParams): Promise<Document> {
  const {
    Paragraph,
    AlignmentType,
    TextRun,
    Table,
    WidthType,
    TableRow,
    TableCell,
    ShadingType,
    BorderStyle,
    ImageRun
  } = await loadDocx();
  const { tableBordersAll } = getDocxBorders(BorderStyle);
  const {
    reportType,
    reportData,
    schoolConfig,
    tasks,
    inventories,
    tupoksiDefinitions,
    manualDate,
    nomorSurat,
    monthlyReports = [],
    libraryBooks = [],
    libraryMembers = [],
    libraryMemberStats,
    tuAdminRecords = []
  } = params;

  const isMonthly = reportType === 'monthly';
  const monthlyData = isMonthly ? (reportData as MonthlyReport) : null;
  const annualData = !isMonthly ? (reportData as AnnualReport) : null;

  const role: RoleType = reportData.role || 'TU';
  const roleTitle =
    role === 'TU' ? 'Tata Usaha (TU)' :
    role === 'PENJAGA' ? 'Penjaga Sekolah' :
    role === 'SERVICE' ? 'Layanan Kebersihan (Service)' :
    role === 'PERPUS' ? 'Layanan Perpustakaan' : 'Laboratorium IPA';

  const operator = schoolConfig.operatorProfiles?.[role] || {
    nama: '',
    nip: '',
    jabatan: `Operator Layanan Operasional ${roleTitle}`
  };

  const isPerpus = role === 'PERPUS';

  // Strict role isolation & chronological sort (day 1 -> end of month)
  const relevantTasks = sortTasksByDateAsc(
    tasks.filter(t => {
      if (!t.role || t.role.trim().toUpperCase() !== role.trim().toUpperCase()) return false;
      return isMonthly
        ? isTaskInMonth(t.date, monthlyData?.month || 9, monthlyData?.year || 2026)
        : isTaskInYear(t.date, annualData?.year || 2026);
    })
  );

  const roleInventories = inventories.filter(
    inv => inv.role && inv.role.trim().toUpperCase() === role.trim().toUpperCase()
  );

  const tupoksiTasks = relevantTasks.filter(t => getTaskClassification(role, t.category, t.taskType) === 'pokok');
  const tambahanTasks = relevantTasks.filter(t => getTaskClassification(role, t.category, t.taskType) === 'tambahan');
  const tupoksiCompleted = tupoksiTasks.filter(t => t.status === 'selesai');
  const tambahanCompleted = tambahanTasks.filter(t => t.status === 'selesai');
  const completedCount = relevantTasks.filter(t => t.status === 'selesai').length;
  const completionRate = relevantTasks.length > 0 ? Math.round((completedCount / relevantTasks.length) * 100) : 100;

  const roleTupoksiList = tupoksiDefinitions?.[role]?.tupoksiList || OFFICIAL_TUPOKSI_DEFINITIONS[role]?.tupoksiList || [];
  const roleTambahanList = tupoksiDefinitions?.[role]?.tugasTambahanList || OFFICIAL_TUPOKSI_DEFINITIONS[role]?.tugasTambahanList || [];

  // Identitas Pelaksana
  const rawOperatorNama = operator?.nama || '';
  const isDummyOperator = !rawOperatorNama || /nurul(\s*hidayat|\s*hidayati)?/i.test(rawOperatorNama) || /rahmat(\s*hidayat)?/i.test(rawOperatorNama) || !rawOperatorNama.trim();
  const displayOperatorNama = isDummyOperator ? '( .................................................. )' : formatOfficialNameWithDegree(rawOperatorNama);
  const isDummyOperatorNip = !operator?.nip || /19920815\s*202321\s*2\s*024/.test(operator.nip);
  const displayOperatorNip = isDummyOperator || isDummyOperatorNip
    ? formatOfficialNipOrPppk('', { defaultPrefix: 'NIPPK', placeholderDots: true })
    : formatOfficialNipOrPppk(operator.nip, { defaultPrefix: 'NIPPK', placeholderDots: true });

  const targetMonth = monthlyData?.month || 9;
  const targetYear = isMonthly ? (monthlyData?.year || 2026) : (annualData?.year || 2026);

  const monthlyInventoryAdditions = isMonthly
    ? computeMonthlyInventoryAdditions(inventories, role, targetYear, targetMonth)
    : null;

  const periodLabel = isMonthly
    ? `Bulan ${MONTH_NAMES[targetMonth - 1]} Tahun ${targetYear}`
    : `Tahun Anggaran ${targetYear}`;

  const rawNoSurat = (nomorSurat || reportData.nomorSurat || '').trim();
  const noSurat = (rawNoSurat && !/^800\/LAP-/i.test(rawNoSurat))
    ? rawNoSurat
    : formatFixedLetterNumber('', toRomanMonthNumber(isMonthly ? targetMonth : 12), getCurrentRunningYear());

  const placeName = [schoolConfig.kabupatenKota, schoolConfig.desaKecamatan].filter(Boolean)[0] || '';
  const defaultDateText = isMonthly
    ? `${MONTH_NAMES[targetMonth - 1]} ${targetYear}`
    : `31 Desember ${targetYear}`;
  const docDate = (manualDate || reportData.manualDocDate || '').trim() ||
    (placeName ? `${placeName}, ${defaultDateText}` : defaultDateText);

  const tuMonthlyRecap = role === 'TU'
    ? computeMonthlyTuAdminRecap(tuAdminRecords, targetYear, isMonthly ? targetMonth : undefined)
    : null;
  const hasTuExtra = Boolean(role === 'TU' && tuMonthlyRecap && tuMonthlyRecap.totalAllRecords > 0);

  const docChildren: (Paragraph | Table)[] = [];

  // 1. KOP SURAT RESMI 3 KOLOM DENGAN LOGO KIRI & KANAN
  docChildren.push(await createKopSuratTable(schoolConfig));

  // 2. JUDUL UTAMA (16 pt Bold) & SUB-JUDUL (14 pt Bold)
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, before: 140, after: 40 },
      children: [
        new TextRun({
          text: isMonthly
            ? 'LAPORAN BULANAN KINERJA OPERATOR LAYANAN OPERASIONAL'
            : 'LAPORAN TAHUNAN KINERJA OPERATOR LAYANAN OPERASIONAL',
          font: FONT_FAMILY,
          size: 32, // 16 pt Bold
          bold: true
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, after: 40 },
      children: [
        new TextRun({
          text: `BIDANG: ${roleTitle.toUpperCase()}`,
          font: FONT_FAMILY,
          size: 28, // 14 pt Bold
          bold: true
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, after: 40 },
      children: [
        new TextRun({
          text: `Periode: ${periodLabel}`,
          font: FONT_FAMILY,
          size: 24, // 12 pt
          bold: true
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: STANDARD_PARAGRAPH_SPACING,
      children: [
        new TextRun({
          text: `Nomor: ${noSurat}`,
          font: FONT_FAMILY,
          size: 24, // 12 pt
          italics: true
        })
      ]
    })
  );

  // 3. IDENTITAS PELAKSANA TUGAS (Exact 4-row box matching PrintDocumentView UI)
  const idWidths = [2400, 250, 5287]; // sum = 7937 DXA
  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersAll,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('Nama Petugas Pelaksana', idWidths[0], { bold: true, size: 24, fill: 'F8FAFC' }),
            createBodyCell(':', idWidths[1], { align: AlignmentType.CENTER, size: 24, fill: 'F8FAFC' }),
            createBodyCell(displayOperatorNama, idWidths[2], { bold: true, size: 24, fill: 'F8FAFC' })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('NIP / NIPPK', idWidths[0], { bold: true, size: 24, fill: 'F8FAFC' }),
            createBodyCell(':', idWidths[1], { align: AlignmentType.CENTER, size: 24, fill: 'F8FAFC' }),
            createBodyCell(displayOperatorNip, idWidths[2], { size: 24, fill: 'F8FAFC' })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('Jabatan / Satuan Tugas', idWidths[0], { bold: true, size: 24, fill: 'F8FAFC' }),
            createBodyCell(':', idWidths[1], { align: AlignmentType.CENTER, size: 24, fill: 'F8FAFC' }),
            createBodyCell(operator.jabatan || roleTitle, idWidths[2], { size: 24, fill: 'F8FAFC' })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('Unit Kerja / Sekolah', idWidths[0], { bold: true, size: 24, fill: 'F8FAFC' }),
            createBodyCell(':', idWidths[1], { align: AlignmentType.CENTER, size: 24, fill: 'F8FAFC' }),
            createBodyCell(schoolConfig.namaSekolah || '-', idWidths[2], { size: 24, fill: 'F8FAFC' })
          ]
        })
      ]
    })
  );

  // 4. SECTION I: RINGKASAN EKSEKUTIF KINERJA & CAPAIAN TARGET OPERASIONAL (1:1 dengan UI)
  docChildren.push(
    createSectionHeader(`I. RINGKASAN EKSEKUTIF KINERJA & CAPAIAN TARGET OPERASIONAL (${roleTitle.toUpperCase()})`)
  );

  if (reportData.summary) {
    docChildren.push(
      createBodyParagraph(reportData.summary, {
        align: AlignmentType.JUSTIFIED,
        size: 24,
        indentFirstLine: 420
      })
    );
  }

  const achievements = isMonthly ? (monthlyData?.achievements || []) : (annualData?.annualMilestones || []);
  docChildren.push(
    createBodyParagraph(`Rincian Capaian Indikator Kinerja yang Terlaksana (${roleTitle}):`, {
      bold: true,
      size: 24
    })
  );
  achievements.forEach((item, idx) => {
    docChildren.push(
      new Paragraph({
        spacing: { line: 276, after: 80 },
        indent: { left: 360, hanging: 240 },
        children: [new TextRun({ text: `${idx + 1}. ${item}`, font: FONT_FAMILY, size: 24 })]
      })
    );
  });

  // Kendala & Solusi (2 Columns matching UI)
  const obstacles = (isMonthly ? monthlyData?.obstacles : annualData?.obstacles) || [];
  const solutions = (isMonthly ? monthlyData?.solutions : annualData?.solutions) || [];
  if (obstacles.length > 0 || solutions.length > 0) {
    const twoColW = [3968, 3969]; // sum = 7937 DXA
    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: twoColW[0], type: WidthType.DXA },
                margins: { top: 80, bottom: 80, left: 100, right: 100 },
                shading: { fill: 'F8FAFC', type: ShadingType.CLEAR },
                children: [
                  new Paragraph({
                    spacing: { line: 260, after: 60 },
                    children: [new TextRun({ text: 'Kendala / Hambatan di Lapangan:', font: FONT_FAMILY, size: 22, bold: true })]
                  }),
                  ...(obstacles.length > 0
                    ? obstacles.map(
                        (obs) =>
                          new Paragraph({
                            spacing: { line: 260, after: 40 },
                            indent: { left: 220, hanging: 160 },
                            children: [new TextRun({ text: `• ${obs}`, font: FONT_FAMILY, size: 21 })]
                          })
                      )
                    : [
                        new Paragraph({
                          spacing: { line: 260, after: 40 },
                          children: [new TextRun({ text: '• Tidak ada kendala berarti.', font: FONT_FAMILY, size: 21 })]
                        })
                      ])
                ]
              }),
              new TableCell({
                width: { size: twoColW[1], type: WidthType.DXA },
                margins: { top: 80, bottom: 80, left: 100, right: 100 },
                shading: { fill: 'F8FAFC', type: ShadingType.CLEAR },
                children: [
                  new Paragraph({
                    spacing: { line: 260, after: 60 },
                    children: [new TextRun({ text: 'Solusi & Upaya Pemecahan Masalah:', font: FONT_FAMILY, size: 22, bold: true })]
                  }),
                  ...(solutions.length > 0
                    ? solutions.map(
                        (sol) =>
                          new Paragraph({
                            spacing: { line: 260, after: 40 },
                            indent: { left: 220, hanging: 160 },
                            children: [new TextRun({ text: `• ${sol}`, font: FONT_FAMILY, size: 21 })]
                          })
                      )
                    : [
                        new Paragraph({
                          spacing: { line: 260, after: 40 },
                          children: [new TextRun({ text: '• Koordinasi rutin berjalan optimal.', font: FONT_FAMILY, size: 21 })]
                        })
                      ])
                ]
              })
            ]
          })
        ]
      })
    );
  }

  if (!isMonthly && annualData?.strategicRecommendations && annualData.strategicRecommendations.length > 0) {
    docChildren.push(
      new Paragraph({
        spacing: { before: 100, after: 60, line: 276 },
        children: [
          new TextRun({
            text: 'Rekomendasi Rencana Strategis & Kebutuhan Operasional:',
            font: FONT_FAMILY,
            size: 24,
            bold: true
          })
        ]
      })
    );
    annualData.strategicRecommendations.forEach((rec) => {
      docChildren.push(
        new Paragraph({
          spacing: { line: 276, after: 60 },
          indent: { left: 320, hanging: 180 },
          children: [new TextRun({ text: `• ${rec}`, font: FONT_FAMILY, size: 24 })]
        })
      );
    });
  }

  // 5. SECTION II: STANDAR TUGAS POKOK (TUPOKSI) & TUGAS TAMBAHAN (2-Column Grid Box matching UI)
  docChildren.push(
    createSectionHeader('II. STANDAR TUGAS POKOK (TUPOKSI) DAN TUGAS TAMBAHAN LAYANAN OPERASIONAL')
  );
  const tupColW = [3968, 3969]; // sum = 7937 DXA
  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersAll,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: tupColW[0], type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              shading: { fill: 'F8FAFC', type: ShadingType.CLEAR },
              children: [
                new Paragraph({
                  spacing: { line: 260, after: 60 },
                  children: [
                    new TextRun({
                      text: `A. Tugas Pokok (Tupoksi Standar) (${tupoksiCompleted.length}/${tupoksiTasks.length} Tuntas):`,
                      font: FONT_FAMILY,
                      size: 21,
                      bold: true
                    })
                  ]
                }),
                ...roleTupoksiList.map(
                  (item) =>
                    new Paragraph({
                      spacing: { line: 250, after: 40 },
                      indent: { left: 220, hanging: 150 },
                      children: [new TextRun({ text: `• ${item}`, font: FONT_FAMILY, size: 20 })]
                    })
                )
              ]
            }),
            new TableCell({
              width: { size: tupColW[1], type: WidthType.DXA },
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              shading: { fill: 'F8FAFC', type: ShadingType.CLEAR },
              children: [
                new Paragraph({
                  spacing: { line: 260, after: 60 },
                  children: [
                    new TextRun({
                      text: `B. Tugas Tambahan & Insidental (${tambahanCompleted.length}/${tambahanTasks.length} Tuntas):`,
                      font: FONT_FAMILY,
                      size: 21,
                      bold: true
                    })
                  ]
                }),
                ...roleTambahanList.map(
                  (item) =>
                    new Paragraph({
                      spacing: { line: 250, after: 40 },
                      indent: { left: 220, hanging: 150 },
                      children: [new TextRun({ text: `• ${item}`, font: FONT_FAMILY, size: 20 })]
                    })
                )
              ]
            })
          ]
        })
      ]
    })
  );

  // 6. MATRIKS TARGET OPERASIONAL & INDIKATOR KINERJA KUNCI (KPI) - Persis 6 Kolom Web UI
  docChildren.push(
    createSectionHeader(`MATRIKS TARGET OPERASIONAL & INDIKATOR KINERJA KUNCI (KPI) - ${roleTitle.toUpperCase()}`)
  );

  const kpiItems =
    isMonthly && monthlyData?.customKPIs && monthlyData.customKPIs.length > 0
      ? monthlyData.customKPIs
      : ROLE_OPERATIONAL_SPECS[role]?.operationalKPIs || [];

  // Widths: Kode: 880, Indikator: 2357, Target: 1400, Realisasi: 1650, Satuan: 850, Status: 800 = 7937
  const kpiWidths = [880, 2357, 1400, 1650, 850, 800];
  const kpiRows: TableRow[] = [
    new TableRow({
      cantSplit: true,
      tableHeader: true,
      children: [
        createHeaderCell('Kode', kpiWidths[0]),
        createHeaderCell('Indikator Kinerja Kunci (KPI)', kpiWidths[1], AlignmentType.LEFT),
        createHeaderCell('Target Kerja', kpiWidths[2], AlignmentType.LEFT),
        createHeaderCell('Realisasi Lapangan', kpiWidths[3], AlignmentType.LEFT),
        createHeaderCell('Satuan', kpiWidths[4]),
        createHeaderCell('Status', kpiWidths[5])
      ]
    })
  ];

  kpiItems.forEach((kpi, idx) => {
    kpiRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          createBodyCell(kpi.code || `KPI-0${idx + 1}`, kpiWidths[0], { align: AlignmentType.CENTER, bold: true, size: 19 }),
          createBodyCell(kpi.name, kpiWidths[1], { bold: true, size: 20 }),
          createBodyCell(kpi.target, kpiWidths[2], { size: 19 }),
          createBodyCell(kpi.realization, kpiWidths[3], { bold: true, size: 19 }),
          createBodyCell(kpi.unit || '-', kpiWidths[4], { align: AlignmentType.CENTER, size: 19 }),
          createBodyCell(kpi.status === 'tercapai' ? 'Tercapai' : 'Proses', kpiWidths[5], {
            align: AlignmentType.CENTER,
            bold: true,
            size: 19,
            color: kpi.status === 'tercapai' ? '15803D' : 'B45309'
          })
        ]
      })
    );
  });

  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersAll,
      rows: kpiRows
    })
  );

  // 7. KHUSUS PERPUSTAKAAN: DATA REKAPITULASI ANGGOTA & PENAMBAHAN ANGGOTA BARU BULAN INI
  if (isPerpus) {
    const memberRecap = computeLibraryMemberRecap(libraryMembers, libraryMemberStats);
    const guruL = memberRecap.guruLaki;
    const guruP = memberRecap.guruPerempuan;
    const totalGuru = memberRecap.totalGuru;

    const staffL = memberRecap.staffLaki;
    const staffP = memberRecap.staffPerempuan;
    const totalStaff = memberRecap.totalStaff;

    const siswaL = memberRecap.siswaLaki;
    const siswaP = memberRecap.siswaPerempuan;
    const totalAnggotaPerpus = memberRecap.grandTotal;

    docChildren.push(createSectionHeader('III. DATA REKAPITULASI ANGGOTA PERPUSTAKAAN (PEMUSTAKA SEKOLAH)'));

    const memW = [1600, 1737, 1500, 1500, 1600]; // sum = 7937 DXA
    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: [
          new TableRow({
            cantSplit: true,
            tableHeader: true,
            children: [
              createHeaderCell('Guru (Pendidik)', memW[0]),
              createHeaderCell('Tenaga Kependidikan (Staff/TU)', memW[1]),
              createHeaderCell('Siswa Laki-laki', memW[2]),
              createHeaderCell('Siswa Perempuan', memW[3]),
              createHeaderCell('Total Seluruh Anggota', memW[4])
            ]
          }),
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell(`${totalGuru} orang`, memW[0], { align: AlignmentType.CENTER, bold: true, subtext: `(L: ${guruL}, P: ${guruP})` }),
              createBodyCell(`${totalStaff} orang`, memW[1], { align: AlignmentType.CENTER, bold: true, subtext: `(L: ${staffL}, P: ${staffP})` }),
              createBodyCell(`${siswaL} orang`, memW[2], { align: AlignmentType.CENTER, bold: true }),
              createBodyCell(`${siswaP} orang`, memW[3], { align: AlignmentType.CENTER, bold: true }),
              createBodyCell(`${totalAnggotaPerpus} orang`, memW[4], { align: AlignmentType.CENTER, bold: true, fill: 'EFF6FF', color: '1E3A8A' })
            ]
          })
        ]
      })
    );

    // Tambahan Anggota Baru pada Bulan Berjalan (untuk auditor/admin cek penambahan bulanan)
    const monthlyAddBreakdown = isMonthly
      ? computeMonthlyMemberAdditions(libraryMembers, targetYear, targetMonth)
      : null;

    const addedThisMonth = isMonthly
      ? (monthlyAddBreakdown?.members || [])
      : libraryMembers.filter(m => {
          const raw = (m.tanggalBergabung || m.tanggalTerdaftar || '').trim();
          return raw.startsWith(String(targetYear));
        });

    if (addedThisMonth.length > 0 || isMonthly) {
      const annualAddL = addedThisMonth.filter(m => (m.jenisKelamin || 'L') !== 'P').length;
      const annualAddP = addedThisMonth.filter(m => m.jenisKelamin === 'P').length;
      docChildren.push(
        createBodyParagraph(
          isMonthly
            ? `Rekapitulasi Penambahan Anggota Baru Bulan ${MONTH_NAMES[targetMonth - 1]} ${targetYear} (${addedThisMonth.length} Orang — Pendidik L:${monthlyAddBreakdown?.guruLaki || 0}/P:${monthlyAddBreakdown?.guruPerempuan || 0}, Tendik L:${monthlyAddBreakdown?.staffLaki || 0}/P:${monthlyAddBreakdown?.staffPerempuan || 0}, Siswa L:${monthlyAddBreakdown?.siswaLaki || 0}/P:${monthlyAddBreakdown?.siswaPerempuan || 0}):`
            : `Rekapitulasi Penambahan Anggota Baru Tahun ${targetYear} (${addedThisMonth.length} Orang — L:${annualAddL}, P:${annualAddP}):`,
          { bold: true, size: 22 }
        )
      );

      // Widths: No: 420, NoAng: 1200, Nama: 2217, Kategori: 1200, Kelas/Jab: 1300, L/P: 500, Tgl: 1100 = 7937
      const newMemW = [420, 1200, 2217, 1200, 1300, 500, 1100];
      const newMemRows: TableRow[] = [
        new TableRow({
          cantSplit: true,
          tableHeader: true,
          children: [
            createHeaderCell('No', newMemW[0]),
            createHeaderCell('No. Anggota', newMemW[1]),
            createHeaderCell('Nama Lengkap', newMemW[2], AlignmentType.LEFT),
            createHeaderCell('Kategori', newMemW[3]),
            createHeaderCell('Kelas / Jabatan', newMemW[4]),
            createHeaderCell('L/P', newMemW[5]),
            createHeaderCell('Tgl Terdaftar', newMemW[6])
          ]
        })
      ];

      if (addedThisMonth.length > 0) {
        addedThisMonth.forEach((m, idx) => {
          const typeLabel = m.tipeAnggota === 'GURU' ? 'Pendidik' : m.tipeAnggota === 'STAFF' ? 'Tendik' : 'Siswa';
          newMemRows.push(
            new TableRow({
              cantSplit: true,
              children: [
                createBodyCell(String(idx + 1), newMemW[0], { align: AlignmentType.CENTER, size: 19 }),
                createBodyCell(m.nomorAnggota || '-', newMemW[1], { align: AlignmentType.CENTER, size: 18 }),
                createBodyCell(m.nama, newMemW[2], { bold: true, size: 20 }),
                createBodyCell(typeLabel, newMemW[3], { align: AlignmentType.CENTER, size: 19 }),
                createBodyCell(m.kelasAtauJabatan || '-', newMemW[4], { size: 19 }),
                createBodyCell(m.jenisKelamin || 'L', newMemW[5], { align: AlignmentType.CENTER, bold: true, size: 19 }),
                createBodyCell(m.tanggalBergabung || m.tanggalTerdaftar || '-', newMemW[6], { align: AlignmentType.CENTER, size: 19 })
              ]
            })
          );
        });
      } else {
        newMemRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell(
                `Tidak terdapat penambahan anggota baru pada bulan ${MONTH_NAMES[targetMonth - 1]} ${targetYear}.`,
                CONTENT_WIDTH_DXA,
                { align: AlignmentType.CENTER, italics: true, columnSpan: 7, size: 20 }
              )
            ]
          })
        );
      }

      docChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          borders: tableBordersAll,
          rows: newMemRows
        })
      );
    }
  }

  // 8. REKAPITULASI KINERJA: TAHUNAN (MATRIKS 12 BULAN) vs BULANAN (RINCIAN TUGAS HARIAN 8 KOLOM)
  const taskSectionPrefix = isPerpus ? 'IV.' : 'III.';
  if (!isMonthly) {
    // ANNUAL REPORT -> 12-MONTH RECAP TABLE (EXACT 1:1 WITH UI!)
    const annualPerf = calculateAnnualPerformanceSummary(tasks, role, targetYear, {
      monthlyReports,
      libraryBooks,
      libraryMembers
    });
    docChildren.push(
      createSectionHeader(
        `${taskSectionPrefix} REKAPITULASI & PERSENTASE KINERJA OPERASIONAL PER BULAN (TUGAS POKOK & TUGAS TAMBAHAN)`
      )
    );
    docChildren.push(
      createBodyParagraph(
        `Rekapitulasi volume realisasi tugas kedinasan per bulan Tahun Anggaran ${targetYear} menurut bagian Tugas Pokok dan Tugas Tambahan beserta persentase capaian operasional:`,
        { italics: true, size: 22 }
      )
    );

    const annualChartMetrics = computeAnnualChartMetrics({
      role,
      year: targetYear,
      tasks,
      inventories,
      monthlyReports,
      libraryBooks,
      libraryMembers,
      libraryMemberStats,
      tuAdminRecords,
      performanceOverride: annualPerf
    });
    const chartPngBytes = await renderSvgStringToPngBytes(
      buildAnnualMainChartSvg(annualChartMetrics),
      1680,
      580
    );
    if (chartPngBytes) {
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 80, after: 120 },
          children: [
            new ImageRun({
              data: chartPngBytes,
              transformation: { width: 520, height: 180 },
              type: 'png'
            })
          ]
        })
      );
    }

    // 7 cols: No(380) + Bulan(950) + Pokok(2357) + Tambahan(2150) + Kegiatan(700) + Tuntas(650) + Capaian(750) = 7937
    const annW = [380, 950, 2357, 2150, 700, 650, 750];
    const annRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        tableHeader: true,
        children: [
          createHeaderCell('No', annW[0]),
          createHeaderCell('Bulan', annW[1], AlignmentType.LEFT),
          createHeaderCell('Realisasi Tugas Pokok & Volume Hasil', annW[2], AlignmentType.LEFT),
          createHeaderCell('Realisasi Tugas Tambahan & Volume Hasil', annW[3], AlignmentType.LEFT),
          createHeaderCell('Kegiatan', annW[4]),
          createHeaderCell('Tuntas', annW[5]),
          createHeaderCell('Capaian', annW[6])
        ]
      })
    ];

    annualPerf.items.forEach((item, idx) => {
      annRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell(String(idx + 1), annW[0], { align: AlignmentType.CENTER, size: 19 }),
            createBodyCell(item.monthName, annW[1], { bold: true, size: 19 }),
            createBodyCell(item.tupoksiSummary, annW[2], { size: 18 }),
            createBodyCell(item.tambahanSummary, annW[3], { size: 18 }),
            createBodyCell(String(item.totalTasks), annW[4], { align: AlignmentType.CENTER, size: 19 }),
            createBodyCell(String(item.completedTasks), annW[5], { align: AlignmentType.CENTER, bold: true, size: 19, color: '15803D' }),
            createBodyCell(`${item.percentage}%`, annW[6], { align: AlignmentType.CENTER, bold: true, size: 19, color: '15803D' })
          ]
        })
      );
    });

    // TOTAL TAHUNAN ROW (proper columnSpan: 2)
    annRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          createBodyCell('TOTAL TAHUNAN', annW[0] + annW[1], {
            align: AlignmentType.CENTER,
            bold: true,
            fill: 'E2E8F0',
            columnSpan: 2,
            size: 19
          }),
          createBodyCell(`Total ${annualPerf.totalTupoksi} Kegiatan Tugas Pokok Terlaksana`, annW[2], {
            bold: true,
            fill: 'E2E8F0',
            size: 18
          }),
          createBodyCell(`Total ${annualPerf.totalTambahan} Kegiatan Tugas Tambahan Terlaksana`, annW[3], {
            bold: true,
            fill: 'E2E8F0',
            size: 18
          }),
          createBodyCell(String(annualPerf.totalTasks), annW[4], {
            align: AlignmentType.CENTER,
            bold: true,
            fill: 'E2E8F0',
            size: 19
          }),
          createBodyCell(String(annualPerf.totalCompleted), annW[5], {
            align: AlignmentType.CENTER,
            bold: true,
            fill: 'E2E8F0',
            size: 19,
            color: '15803D'
          }),
          createBodyCell(`${annualPerf.averagePercentage.toFixed(1)}%`, annW[6], {
            align: AlignmentType.CENTER,
            bold: true,
            fill: 'E2E8F0',
            size: 19,
            color: '15803D'
          })
        ]
      })
    );

    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: annRows
      })
    );
  } else {
    // MONTHLY REPORT -> 8-COLUMN DAILY TASK TABLE MATCHING UI EXACTLY
    docChildren.push(
      createSectionHeader(
        `${taskSectionPrefix} REKAPITULASI RINCIAN TUGAS HARIAN OPERASIONAL YANG DILAKSANAKAN (${relevantTasks.length} TUGAS)`
      )
    );

    // 8 cols: No(380) + Tanggal(920) + Klasifikasi(850) + Uraian(2437) + Lokasi(950) + Waktu(900) + Volume(750) + Status(750) = 7937 DXA
    const taskWidths = [380, 920, 850, 2437, 950, 900, 750, 750];
    const taskRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        tableHeader: true,
        children: [
          createHeaderCell('No', taskWidths[0]),
          createHeaderCell('Tanggal', taskWidths[1]),
          createHeaderCell('Klasifikasi', taskWidths[2]),
          createHeaderCell('Uraian Tugas Kedinasan', taskWidths[3], AlignmentType.LEFT),
          createHeaderCell('Lokasi', taskWidths[4]),
          createHeaderCell('Waktu', taskWidths[5]),
          createHeaderCell('Volume', taskWidths[6]),
          createHeaderCell('Status', taskWidths[7])
        ]
      })
    ];

    if (relevantTasks.length > 0) {
      relevantTasks.forEach((t, idx) => {
        const isPokok = getTaskClassification(role, t.category, t.taskType) === 'pokok';
        const isExternal = isExternalOrOtherTask(t.category);
        taskRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell(String(idx + 1), taskWidths[0], { align: AlignmentType.CENTER, size: 19 }),
              createBodyCell(isExternal ? formatIndonesianDate(t.date) : (t.date || '-'), taskWidths[1], { align: AlignmentType.CENTER, size: 18 }),
              createBodyCell(isExternal ? 'Dinas Luar / Lainnya' : isPokok ? 'Tugas Pokok' : 'Tugas Tambahan', taskWidths[2], {
                align: AlignmentType.CENTER,
                bold: true,
                size: 18,
                color: isPokok ? '1E40AF' : 'B45309'
              }),
              createBodyCell(t.title, taskWidths[3], {
                bold: true,
                size: 19,
                subtext: isExternal
                  ? [
                      t.jenisSurat ? `Jenis Surat: ${t.jenisSurat}` : '',
                      t.nomorSurat ? `No. Surat: ${t.nomorSurat}` : '',
                      t.tanggalSurat ? `Tgl Surat: ${formatIndonesianDate(t.tanggalSurat)}` : '',
                      t.penerimaSurat ? `Penerima Surat: ${t.penerimaSurat}` : '',
                      t.petugas ? `Pelaksana / Pembuat Surat: ${t.petugas}` : '',
                      t.notes ? `Ket: ${t.notes}` : ''
                    ].filter(Boolean).join(' · ') || undefined
                  : [
                      t.jenisSurat ? `Jenis Surat: ${t.jenisSurat}` : '',
                      t.nomorSurat ? `No. Surat: ${t.nomorSurat}` : '',
                      t.tanggalSurat ? `Tgl Surat: ${formatIndonesianDate(t.tanggalSurat)}` : '',
                      t.penerimaSurat ? `Penerima Surat: ${t.penerimaSurat}` : '',
                      t.petugas ? `Pelaksana / Pembuat Surat: ${t.petugas}` : '',
                      t.description,
                      t.notes ? `Ket: ${t.notes}` : ''
                    ].filter(Boolean).join(' — ') || undefined
              }),
              createBodyCell(t.location || '-', taskWidths[4], { size: 18 }),
              createBodyCell(isExternal || (!t.timeStart && !t.timeEnd) ? '-' : `${t.timeStart}${t.timeEnd ? ` - ${t.timeEnd}` : ''}`, taskWidths[5], { align: AlignmentType.CENTER, size: 18 }),
              createBodyCell(isExternal || !t.volumeUnit ? '-' : t.volumeUnit, taskWidths[6], { align: AlignmentType.CENTER, size: 18 }),
              createBodyCell(isExternal ? '-' : (t.status === 'selesai' ? 'Tuntas 100%' : 'Terlaksana'), taskWidths[7], {
                align: AlignmentType.CENTER,
                bold: !isExternal,
                size: 18,
                color: isExternal ? '64748B' : t.status === 'selesai' ? '15803D' : 'B45309'
              })
            ]
          })
        );
      });

      // Summary Row using clean columnSpan (no dummy cells!)
      taskRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('TOTAL REKAPITULASI', taskWidths[0] + taskWidths[1] + taskWidths[2], {
              align: AlignmentType.CENTER,
              bold: true,
              fill: 'E2E8F0',
              columnSpan: 3,
              size: 19
            }),
            createBodyCell(
              `${relevantTasks.length} Tugas Operasional (${tupoksiTasks.length} Tugas Pokok / ${tambahanTasks.length} Tugas Tambahan)`,
              taskWidths[3] + taskWidths[4] + taskWidths[5] + taskWidths[6],
              {
                bold: true,
                fill: 'E2E8F0',
                columnSpan: 4,
                size: 19
              }
            ),
            createBodyCell(`${completedCount}/${relevantTasks.length} Tuntas (${completionRate}%)`, taskWidths[7], {
              align: AlignmentType.CENTER,
              bold: true,
              fill: 'E2E8F0',
              color: '15803D',
              size: 18
            })
          ]
        })
      );
    } else {
      taskRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('Belum ada data rincian tugas operasional untuk periode ini.', CONTENT_WIDTH_DXA, {
              align: AlignmentType.CENTER,
              italics: true,
              columnSpan: 8,
              size: 20
            })
          ]
        })
      );
    }

    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: taskRows
      })
    );
  }

  // 9. KHUSUS PERPUSTAKAAN: KOLEKSI BUKU BARU (BULANAN) ATAU KATALOG KOLEKSI (TAHUNAN)
  if (isPerpus) {
    const perpusBooks = isMonthly && monthlyData
      ? computeMonthlyBookAdditions(libraryBooks, targetYear, targetMonth).books
      : libraryBooks;

    docChildren.push(
      createSectionHeader(
        isMonthly
          ? `LAMPIRAN PENAMBAHAN BUKU BARU BULAN ${MONTH_NAMES[targetMonth - 1].toUpperCase()} ${targetYear}`
          : `LAMPIRAN KATALOG KOLEKSI BUKU PERPUSTAKAAN TERDATA (${libraryBooks.length} JUDUL)`
      )
    );

    // 7 cols: No(400) + Judul(2387) + Pengarang(1650) + Kelas(800) + DDC(800) + Tgl/Tahun(900) + Eks(1000) = 7937
    const bookW = [400, 2387, 1650, 800, 800, 900, 1000];
    const bookRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        tableHeader: true,
        children: [
          createHeaderCell('No', bookW[0]),
          createHeaderCell('Judul Bahan Pustaka', bookW[1], AlignmentType.LEFT),
          createHeaderCell('Pengarang / Penerbit', bookW[2]),
          createHeaderCell('Kelas', bookW[3]),
          createHeaderCell('DDC / Kategori', bookW[4]),
          createHeaderCell(isMonthly ? 'Tgl Masuk' : 'Tahun Beli', bookW[5]),
          createHeaderCell('Jml (Eks)', bookW[6])
        ]
      })
    ];

    if (perpusBooks.length > 0) {
      perpusBooks.forEach((b, idx) => {
        bookRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell(String(idx + 1), bookW[0], { align: AlignmentType.CENTER, size: 19 }),
              createBodyCell(b.judul, bookW[1], { bold: true, size: 19 }),
              createBodyCell(`${b.pengarang || b.penulis || '-'} ${b.penerbit ? `(${b.penerbit})` : ''}`, bookW[2], { size: 18 }),
              createBodyCell(b.kelas || '-', bookW[3], { align: AlignmentType.CENTER, size: 18 }),
              createBodyCell(`${b.ddcKlasifikasi || b.ddc || '-'} / ${b.statusBuku || b.kategori || 'Umum'}`, bookW[4], { align: AlignmentType.CENTER, size: 18 }),
              createBodyCell(isMonthly ? (b.tanggalMasuk || '-') : String(b.tahunBeli || b.tahunPengadaan || '-'), bookW[5], { align: AlignmentType.CENTER, size: 18 }),
              createBodyCell(`${b.jumlah || 1} eks`, bookW[6], { align: AlignmentType.CENTER, bold: true, size: 19 })
            ]
          })
        );
      });
    } else {
      bookRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell(
              isMonthly
                ? `Tidak ada penambahan buku pada bulan ${MONTH_NAMES[targetMonth - 1]} ${targetYear}.`
                : 'Belum ada data buku yang terdaftar.',
              CONTENT_WIDTH_DXA,
              { align: AlignmentType.CENTER, italics: true, columnSpan: 7, size: 19 }
            )
          ]
        })
      );
    }

    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: bookRows
      })
    );
  }

  // 9B. KHUSUS TATA USAHA: REKAPITULASI PEMBUKUAN & ADMINISTRASI TU
  if (hasTuExtra && tuMonthlyRecap) {
    docChildren.push(
      createSectionHeader(`IV. REKAPITULASI PEMBUKUAN & ADMINISTRASI TATA USAHA (${periodLabel.toUpperCase()})`)
    );

    // Ringkasan 4 Modul (4 cols: 450 + 2650 + 850 + 3987 = 7937 DXA)
    const tuSumW = [450, 2650, 850, 3987];
    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: [
          new TableRow({
            cantSplit: true,
            tableHeader: true,
            children: [
              createHeaderCell('No', tuSumW[0]),
              createHeaderCell('Bidang Pembukuan / Administrasi TU', tuSumW[1], AlignmentType.LEFT),
              createHeaderCell('Jumlah', tuSumW[2]),
              createHeaderCell('Rincian Rekapitulasi', tuSumW[3], AlignmentType.LEFT)
            ]
          }),
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell('1', tuSumW[0], { align: AlignmentType.CENTER, size: 19 }),
              createBodyCell('Pembukuan Surat Masuk & Keluar', tuSumW[1], { bold: true, size: 19 }),
              createBodyCell(String(tuMonthlyRecap.suratList.length), tuSumW[2], { align: AlignmentType.CENTER, bold: true, size: 19 }),
              createBodyCell(`Surat Masuk: ${tuMonthlyRecap.suratMasukCount} · Surat Keluar: ${tuMonthlyRecap.suratKeluarCount}`, tuSumW[3], { size: 19 })
            ]
          }),
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell('2', tuSumW[0], { align: AlignmentType.CENTER, size: 19 }),
              createBodyCell('Pencatatan Administrasi Guru (Sertifikasi & PTK)', tuSumW[1], { bold: true, size: 19 }),
              createBodyCell(String(tuMonthlyRecap.guruList.length), tuSumW[2], { align: AlignmentType.CENTER, bold: true, size: 19 }),
              createBodyCell(`Lengkap: ${tuMonthlyRecap.guruLengkapCount} · Proses/Kurang: ${tuMonthlyRecap.guruProsesCount}`, tuSumW[3], { size: 19 })
            ]
          }),
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell('3', tuSumW[0], { align: AlignmentType.CENTER, size: 19 }),
              createBodyCell('Mutasi Siswa (Masuk & Keluar)', tuSumW[1], { bold: true, size: 19 }),
              createBodyCell(String(tuMonthlyRecap.mutasiList.length), tuSumW[2], { align: AlignmentType.CENTER, bold: true, size: 19 }),
              createBodyCell(`Masuk: ${tuMonthlyRecap.mutasiMasukCount} (L:${tuMonthlyRecap.mutasiMasukL}/P:${tuMonthlyRecap.mutasiMasukP}) · Keluar: ${tuMonthlyRecap.mutasiKeluarCount} (L:${tuMonthlyRecap.mutasiKeluarL}/P:${tuMonthlyRecap.mutasiKeluarP})`, tuSumW[3], { size: 19 })
            ]
          }),
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell('4', tuSumW[0], { align: AlignmentType.CENTER, size: 19 }),
              createBodyCell('Pencatatan PPDB', tuSumW[1], { bold: true, size: 19 }),
              createBodyCell(String(tuMonthlyRecap.ppdbTotalCount), tuSumW[2], { align: AlignmentType.CENTER, bold: true, size: 19 }),
              createBodyCell(`Pendaftar: ${tuMonthlyRecap.ppdbTotalCount} (L:${tuMonthlyRecap.ppdbLaki}/P:${tuMonthlyRecap.ppdbPerempuan}) · Diterima/Terverifikasi: ${tuMonthlyRecap.ppdbDiterimaCount}`, tuSumW[3], { size: 19 })
            ]
          })
        ]
      })
    );

    if (tuMonthlyRecap.suratList.length > 0) {
      docChildren.push(
        createBodyParagraph(`A. Buku Agenda Surat Masuk & Keluar (${tuMonthlyRecap.suratList.length} Surat)`, { bold: true, size: 22 })
      );
      // 6 cols: 400 + 1050 + 1050 + 1350 + 1750 + 2337 = 7937 DXA
      const suratW = [400, 1050, 1050, 1350, 1750, 2337];
      docChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          borders: tableBordersAll,
          rows: [
            new TableRow({
              cantSplit: true,
              tableHeader: true,
              children: [
                createHeaderCell('No', suratW[0]),
                createHeaderCell('Tanggal', suratW[1]),
                createHeaderCell('Jenis / Agenda', suratW[2]),
                createHeaderCell('Nomor Surat', suratW[3], AlignmentType.LEFT),
                createHeaderCell('Asal / Tujuan', suratW[4], AlignmentType.LEFT),
                createHeaderCell('Perihal & Disposisi', suratW[5], AlignmentType.LEFT)
              ]
            }),
            ...tuMonthlyRecap.suratList.map((s, idx) =>
              new TableRow({
                cantSplit: true,
                children: [
                  createBodyCell(String(idx + 1), suratW[0], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(formatIndonesianDate(s.tanggal), suratW[1], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(`${(s.jenisAgendaSurat || 'masuk') === 'masuk' ? 'Masuk' : 'Keluar'}${s.nomorAgenda ? ` (#${s.nomorAgenda})` : ''}`, suratW[2], { bold: true, size: 18 }),
                  createBodyCell(s.nomorSurat || '-', suratW[3], { size: 18 }),
                  createBodyCell(s.asalAtauTujuan || '-', suratW[4], { size: 18 }),
                  createBodyCell(s.perihal || '-', suratW[5], { bold: true, size: 18, subtext: s.disposisi || undefined })
                ]
              })
            )
          ]
        })
      );
    }

    if (tuMonthlyRecap.guruList.length > 0) {
      docChildren.push(
        createBodyParagraph(`B. Pencatatan Administrasi Guru & Berkas Sertifikasi (${tuMonthlyRecap.guruList.length} Berkas)`, { bold: true, size: 22 })
      );
      // 6 cols: 400 + 1050 + 1750 + 1350 + 2150 + 1237 = 7937 DXA
      const guruW = [400, 1050, 1750, 1350, 2150, 1237];
      docChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          borders: tableBordersAll,
          rows: [
            new TableRow({
              cantSplit: true,
              tableHeader: true,
              children: [
                createHeaderCell('No', guruW[0]),
                createHeaderCell('Tanggal', guruW[1]),
                createHeaderCell('Nama Guru / PTK', guruW[2], AlignmentType.LEFT),
                createHeaderCell('NIP / NUPTK', guruW[3], AlignmentType.LEFT),
                createHeaderCell('Jenis Berkas & Periode', guruW[4], AlignmentType.LEFT),
                createHeaderCell('Kelengkapan', guruW[5])
              ]
            }),
            ...tuMonthlyRecap.guruList.map((g, idx) =>
              new TableRow({
                cantSplit: true,
                children: [
                  createBodyCell(String(idx + 1), guruW[0], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(formatIndonesianDate(g.tanggal), guruW[1], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(g.namaGuru || '-', guruW[2], { bold: true, size: 18 }),
                  createBodyCell(g.nipGuru || '-', guruW[3], { size: 18 }),
                  createBodyCell(`${g.jenisBerkasGuru || 'Berkas Sertifikasi'}${g.periodeBerkas ? ` · ${g.periodeBerkas}` : ''}`, guruW[4], { size: 18 }),
                  createBodyCell(formatGuruStatusLabel(g.statusBerkasGuru), guruW[5], { align: AlignmentType.CENTER, bold: true, size: 18 })
                ]
              })
            )
          ]
        })
      );
    }

    if (tuMonthlyRecap.mutasiList.length > 0) {
      docChildren.push(
        createBodyParagraph(`C. Buku Mutasi Siswa Masuk & Keluar (${tuMonthlyRecap.mutasiList.length} Siswa)`, { bold: true, size: 22 })
      );
      // 7 cols: 380 + 980 + 720 + 1800 + 820 + 1650 + 1587 = 7937 DXA
      const mutW = [380, 980, 720, 1800, 820, 1650, 1587];
      docChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          borders: tableBordersAll,
          rows: [
            new TableRow({
              cantSplit: true,
              tableHeader: true,
              children: [
                createHeaderCell('No', mutW[0]),
                createHeaderCell('Tanggal', mutW[1]),
                createHeaderCell('Jenis', mutW[2]),
                createHeaderCell('Nama Siswa & NISN', mutW[3], AlignmentType.LEFT),
                createHeaderCell('L/P · Kls', mutW[4]),
                createHeaderCell('Asal / Tujuan Sekolah', mutW[5], AlignmentType.LEFT),
                createHeaderCell('No. Surat & Alasan', mutW[6], AlignmentType.LEFT)
              ]
            }),
            ...tuMonthlyRecap.mutasiList.map((m, idx) =>
              new TableRow({
                cantSplit: true,
                children: [
                  createBodyCell(String(idx + 1), mutW[0], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(formatIndonesianDate(m.tanggal), mutW[1], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell((m.jenisMutasi || 'masuk') === 'masuk' ? 'Masuk' : 'Keluar', mutW[2], { align: AlignmentType.CENTER, bold: true, size: 18 }),
                  createBodyCell(m.namaSiswa || '-', mutW[3], { bold: true, size: 18, subtext: m.nisNisn || undefined }),
                  createBodyCell(`${m.jenisKelamin || 'L'} · ${m.kelas || '-'}`, mutW[4], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(m.sekolahAsalTujuan || '-', mutW[5], { size: 18 }),
                  createBodyCell(`${m.nomorSuratMutasi || '-'}${m.alasanMutasi ? ` · ${m.alasanMutasi}` : ''}`, mutW[6], { size: 18 })
                ]
              })
            )
          ]
        })
      );
    }

    if (tuMonthlyRecap.ppdbList.length > 0) {
      docChildren.push(
        createBodyParagraph(`D. Pencatatan PPDB (${tuMonthlyRecap.ppdbTotalCount} Peserta)`, { bold: true, size: 22 })
      );
      // 7 cols: 380 + 980 + 1050 + 1850 + 480 + 1850 + 1347 = 7937 DXA
      const ppdbW = [380, 980, 1050, 1850, 480, 1850, 1347];
      docChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          borders: tableBordersAll,
          rows: [
            new TableRow({
              cantSplit: true,
              tableHeader: true,
              children: [
                createHeaderCell('No', ppdbW[0]),
                createHeaderCell('Tanggal', ppdbW[1]),
                createHeaderCell('No. Daftar', ppdbW[2], AlignmentType.LEFT),
                createHeaderCell('Calon Siswa & NISN', ppdbW[3], AlignmentType.LEFT),
                createHeaderCell('L/P', ppdbW[4]),
                createHeaderCell('Asal Sekolah & Jalur', ppdbW[5], AlignmentType.LEFT),
                createHeaderCell('Status', ppdbW[6])
              ]
            }),
            ...tuMonthlyRecap.ppdbList.map((p, idx) =>
              new TableRow({
                cantSplit: true,
                children: [
                  createBodyCell(String(idx + 1), ppdbW[0], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(formatIndonesianDate(p.tanggal), ppdbW[1], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(p.nomorPendaftaran || '-', ppdbW[2], { size: 18 }),
                  createBodyCell(p.namaCalonSiswa || '-', ppdbW[3], { bold: true, size: 18, subtext: p.nisnNik || undefined }),
                  createBodyCell(p.jenisKelamin || 'L', ppdbW[4], { align: AlignmentType.CENTER, size: 18 }),
                  createBodyCell(`${p.asalSekolahPpdb || '-'} (${p.jalurPendaftaran || 'Zonasi'})`, ppdbW[5], { size: 18 }),
                  createBodyCell(formatPpdbStatusLabel(p.statusPpdb), ppdbW[6], { align: AlignmentType.CENTER, bold: true, size: 18 })
                ]
              })
            )
          ]
        })
      );
    }
  }

  // 10. PENAMBAHAN SARANA PRASARANA BULAN BERJALAN (JIKA ADA) & DAFTAR SARANA KESELURUHAN
  // Widths (7 cols): No(380) + Kode(1050) + Nama(2257) + Lokasi(1400) + Tgl/Bln/Thn(1100) + Jumlah(850) + Kondisi(900) = 7937
  const sarW = [380, 1050, 2257, 1400, 1100, 850, 900];

  if (isMonthly && monthlyInventoryAdditions && monthlyInventoryAdditions.items.length > 0) {
    docChildren.push(
      createSectionHeader(
        `PENAMBAHAN SARANA & PRASARANA MASUK BULAN ${MONTH_NAMES[targetMonth - 1].toUpperCase()} ${targetYear} (${monthlyInventoryAdditions.itemCount} Jenis / ${monthlyInventoryAdditions.totalUnits} Unit)`
      )
    );
    const addSarRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        tableHeader: true,
        children: [
          createHeaderCell('No', sarW[0]),
          createHeaderCell('Kode Barang', sarW[1]),
          createHeaderCell('Nama Sarana / Prasarana', sarW[2], AlignmentType.LEFT),
          createHeaderCell('Lokasi / Ruang', sarW[3]),
          createHeaderCell('Tgl / Bln / Thn', sarW[4]),
          createHeaderCell('Jumlah', sarW[5]),
          createHeaderCell('Kondisi', sarW[6])
        ]
      }),
      ...monthlyInventoryAdditions.items.map(
        (inv, idx) =>
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell(String(idx + 1), sarW[0], { align: AlignmentType.CENTER, size: 18, fill: 'F0FDF4' }),
              createBodyCell(inv.kodeBarang || '-', sarW[1], { align: AlignmentType.CENTER, size: 18, fill: 'F0FDF4' }),
              createBodyCell(inv.namaBarang, sarW[2], { bold: true, size: 19, subtext: inv.merkModel || undefined, fill: 'F0FDF4' }),
              createBodyCell(inv.lokasiPenyimpanan || '-', sarW[3], { size: 18, fill: 'F0FDF4' }),
              createBodyCell(formatInventoryDateDisplay(inv), sarW[4], { align: AlignmentType.CENTER, bold: true, size: 18, fill: 'F0FDF4' }),
              createBodyCell(`+${inv.jumlah} ${inv.satuan || 'Unit'}`, sarW[5], { align: AlignmentType.CENTER, bold: true, size: 18, color: '065F46', fill: 'F0FDF4' }),
              createBodyCell(inv.kondisi || 'Baik', sarW[6], { align: AlignmentType.CENTER, bold: true, size: 18, fill: 'F0FDF4' })
            ]
          })
      )
    ];

    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: addSarRows
      })
    );
  }

  const sarprasSecNumber = isPerpus || hasTuExtra ? 'V.' : 'IV.';
  docChildren.push(
    createSectionHeader(`${sarprasSecNumber} DAFTAR SARANA & PRASARANA KESELURUHAN (${roleTitle.toUpperCase()})`)
  );

  const sarRows: TableRow[] = [
    new TableRow({
      cantSplit: true,
      tableHeader: true,
      children: [
        createHeaderCell('No', sarW[0]),
        createHeaderCell('Kode Barang', sarW[1]),
        createHeaderCell('Nama Sarana / Prasarana', sarW[2], AlignmentType.LEFT),
        createHeaderCell('Lokasi / Ruang', sarW[3]),
        createHeaderCell('Tgl / Bln / Thn', sarW[4]),
        createHeaderCell('Jumlah', sarW[5]),
        createHeaderCell('Kondisi', sarW[6])
      ]
    })
  ];

  if (roleInventories.length > 0) {
    roleInventories.forEach((inv, idx) => {
      sarRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell(String(idx + 1), sarW[0], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(inv.kodeBarang || '-', sarW[1], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(inv.namaBarang, sarW[2], { bold: true, size: 19, subtext: inv.merkModel || undefined }),
            createBodyCell(inv.lokasiPenyimpanan || '-', sarW[3], { size: 18 }),
            createBodyCell(formatInventoryDateDisplay(inv), sarW[4], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(`${inv.jumlah} ${inv.satuan || 'Unit'}`, sarW[5], { align: AlignmentType.CENTER, bold: true, size: 18 }),
            createBodyCell(inv.kondisi || 'Baik', sarW[6], { align: AlignmentType.CENTER, bold: true, size: 18 })
          ]
        })
      );
    });
  } else {
    sarRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          createBodyCell(
            `Data sarana prasarana operasional unit ${roleTitle} terdata dalam kondisi baik dan terpelihara.`,
            CONTENT_WIDTH_DXA,
            { align: AlignmentType.CENTER, italics: true, columnSpan: 7, size: 19 }
          )
        ]
      })
    );
  }

  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersAll,
      rows: sarRows
    })
  );

  // 11. PERNYATAAN & BLOK TANDA TANGAN PENGESAHAN
  docChildren.push(
    createBodyParagraph(
      `Laporan kinerja ${isMonthly ? `Bulan ${MONTH_NAMES[targetMonth - 1]} Tahun ${targetYear}` : `Tahun Anggaran ${targetYear}`} ini telah diperiksa, diverifikasi, dan disahkan secara berjenjang oleh Kepala Sekolah dan Pengelola Layanan sesuai ketentuan Tata Naskah Dinas di lingkungan ${schoolConfig.namaSekolah}.`,
      { align: AlignmentType.JUSTIFIED, size: 22 }
    )
  );

  const operatorRoleLabel = role === 'PERPUS' ? 'Pengelola Perpustakaan' : `Operator ${roleTitle}`;
  docChildren.push(
    await createOfficialSignatureBlockDocx({
      schoolConfig,
      role,
      operatorTitle: operatorRoleLabel,
      docDate
    })
  );

  return buildStandardDocxDocument(docChildren);
}

/**
 * 2. GENERATOR RESMI DOCX UNTUK REKAPITULASI ANGGOTA PERPUSTAKAAN (1:1 DENGAN MODAL CETAK WEB UI)
 */
export async function createLibraryMemberReportDocx(params: LibraryMemberDocxParams): Promise<Document> {
  const {
    Paragraph,
    AlignmentType,
    TextRun,
    Table,
    WidthType,
    TableRow,
    BorderStyle
  } = await loadDocx();
  const { tableBordersAll } = getDocxBorders(BorderStyle);
  const {
    schoolConfig,
    libraryMembers,
    memberStats,
    nomorDokumen,
    manualDate,
    includeFullList = true,
    additionMonth = 'all',
    additionYear = new Date().getFullYear()
  } = params;

  const currentYear = new Date().getFullYear();
  const defaultNoDokumen = nomorDokumen || `421.2/028/REKAP-ANGGOTA/${schoolConfig.npsn || '20202819'}/${currentYear}`;
  const defaultDate = manualDate && manualDate.trim()
    ? manualDate.trim()
    : `${schoolConfig.kabupatenKota || 'Batang Hari'}, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`;

  const memberRecap = computeLibraryMemberRecap(libraryMembers, memberStats);
  const guruL = memberRecap.guruLaki;
  const guruP = memberRecap.guruPerempuan;
  const totalGuru = memberRecap.totalGuru;

  const staffL = memberRecap.staffLaki;
  const staffP = memberRecap.staffPerempuan;
  const totalStaff = memberRecap.totalStaff;

  const siswaL = memberRecap.siswaLaki;
  const siswaP = memberRecap.siswaPerempuan;
  const totalSiswa = memberRecap.totalSiswa;
  const grandTotal = memberRecap.grandTotal;

  const docChildren: (Paragraph | Table)[] = [];

  // 1. Kop Surat 3 Kolom dengan Logo Kiri & Kanan
  docChildren.push(await createKopSuratTable(schoolConfig));

  // 2. Judul Utama (16pt Bold) & Nomor Dokumen
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, before: 140, after: 40 },
      children: [
        new TextRun({
          text: 'LAPORAN REKAPITULASI JUMLAH & DATA ANGGOTA PERPUSTAKAAN SEKOLAH',
          font: FONT_FAMILY,
          size: 32, // 16 pt Bold
          bold: true,
          underline: {}
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, after: 40 },
      children: [
        new TextRun({
          text: `Nomor: ${defaultNoDokumen}`,
          font: FONT_FAMILY,
          size: 24,
          bold: true
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: STANDARD_PARAGRAPH_SPACING,
      children: [
        new TextRun({
          text: `Tahun Ajaran ${currentYear} / ${currentYear + 1}`,
          font: FONT_FAMILY,
          size: 24,
          italics: true
        })
      ]
    })
  );

  // 3. BAGIAN I: MATRIKS PEMUSTAKA PERPUSTAKAAN (6 Kolom Persis Web UI Modal)
  docChildren.push(createSectionHeader('I. REKAPITULASI JUMLAH ANGGOTA PEMUSTAKA SEKOLAH'));

  // Widths: No(450) + Klasifikasi(2787) + L(1150) + P(1150) + Total(1400) + Rasio(1000) = 7937 DXA
  const matW = [450, 2787, 1150, 1150, 1400, 1000];
  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersAll,
      rows: [
        new TableRow({
          cantSplit: true,
          tableHeader: true,
          children: [
            createHeaderCell('No', matW[0]),
            createHeaderCell('Klasifikasi Pemustaka', matW[1], AlignmentType.LEFT),
            createHeaderCell('Laki-laki (L)', matW[2]),
            createHeaderCell('Perempuan (P)', matW[3]),
            createHeaderCell('Total Anggota', matW[4]),
            createHeaderCell('Rasio', matW[5])
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('1', matW[0], { align: AlignmentType.CENTER, bold: true }),
            createBodyCell('Pendidik (Guru Sekolah)', matW[1], { bold: true }),
            createBodyCell(`${guruL} orang`, matW[2], { align: AlignmentType.CENTER }),
            createBodyCell(`${guruP} orang`, matW[3], { align: AlignmentType.CENTER }),
            createBodyCell(`${totalGuru} orang`, matW[4], { align: AlignmentType.CENTER, bold: true }),
            createBodyCell(`${grandTotal > 0 ? ((totalGuru / grandTotal) * 100).toFixed(1) : '0.0'}%`, matW[5], { align: AlignmentType.CENTER })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('2', matW[0], { align: AlignmentType.CENTER, bold: true }),
            createBodyCell('Tenaga Kependidikan (Staff / TU)', matW[1], { bold: true }),
            createBodyCell(`${staffL} orang`, matW[2], { align: AlignmentType.CENTER }),
            createBodyCell(`${staffP} orang`, matW[3], { align: AlignmentType.CENTER }),
            createBodyCell(`${totalStaff} orang`, matW[4], { align: AlignmentType.CENTER, bold: true }),
            createBodyCell(`${grandTotal > 0 ? ((totalStaff / grandTotal) * 100).toFixed(1) : '0.0'}%`, matW[5], { align: AlignmentType.CENTER })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('3', matW[0], { align: AlignmentType.CENTER, bold: true }),
            createBodyCell('Peserta Didik (Siswa / Siswi)', matW[1], { bold: true }),
            createBodyCell(`${siswaL} orang`, matW[2], { align: AlignmentType.CENTER }),
            createBodyCell(`${siswaP} orang`, matW[3], { align: AlignmentType.CENTER }),
            createBodyCell(`${totalSiswa} orang`, matW[4], { align: AlignmentType.CENTER, bold: true }),
            createBodyCell(`${grandTotal > 0 ? ((totalSiswa / grandTotal) * 100).toFixed(1) : '0.0'}%`, matW[5], { align: AlignmentType.CENTER })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell('TOTAL KESELURUHAN PEMUSTAKA TERDAFTAR:', matW[0] + matW[1] + matW[2] + matW[3], {
              align: AlignmentType.RIGHT,
              bold: true,
              fill: 'F1F5F9',
              columnSpan: 4
            }),
            createBodyCell(`${grandTotal} Orang`, matW[4], {
              align: AlignmentType.CENTER,
              bold: true,
              fill: 'EFF6FF',
              color: '1E3A8A'
            }),
            createBodyCell('100%', matW[5], {
              align: AlignmentType.CENTER,
              bold: true,
              fill: 'EFF6FF',
              color: '1E3A8A'
            })
          ]
        })
      ]
    })
  );

  // 4. BAGIAN II: REKAPITULASI PENAMBAHAN ANGGOTA BARU BULAN TERPILIH (Jika Filter Bulan Dipilih)
  const hasMonthFilter = additionMonth !== 'all' && typeof additionMonth === 'number';
  if (hasMonthFilter) {
    const mAdd = computeMonthlyMemberAdditions(libraryMembers, additionYear, additionMonth as number);
    const addedInMonth = mAdd.members;
    const monthLabel = `${MONTH_NAMES[additionMonth - 1]} ${additionYear}`;

    docChildren.push(
      createSectionHeader(`II. REKAPITULASI PENAMBAHAN ANGGOTA BARU BULAN ${monthLabel.toUpperCase()}`)
    );
    docChildren.push(
      createBodyParagraph(
        `Ringkasan Penambahan Bulan ${monthLabel}: ${mAdd.total} Anggota Baru (Pendidik/Guru: ${mAdd.guruTotal} org [L:${mAdd.guruLaki}, P:${mAdd.guruPerempuan}] · Tendik/Staff: ${mAdd.staffTotal} org [L:${mAdd.staffLaki}, P:${mAdd.staffPerempuan}] · Siswa: ${mAdd.siswaTotal} org [L:${mAdd.siswaLaki}, P:${mAdd.siswaPerempuan}]).`,
        { bold: true, size: 22 }
      )
    );

    // 7 cols: No(380) + NoAnggota(1100) + Nama(2057) + Kategori(1100) + Kelas/Jabatan(1200) + L/P(500) + TglDaftar(1600) = 7937
    const addW = [380, 1100, 2057, 1100, 1200, 500, 1600];
    const addRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        tableHeader: true,
        children: [
          createHeaderCell('No', addW[0]),
          createHeaderCell('No. Anggota', addW[1]),
          createHeaderCell('Nama Lengkap Pemustaka Baru', addW[2], AlignmentType.LEFT),
          createHeaderCell('Kategori', addW[3]),
          createHeaderCell('Kelas / Jabatan', addW[4]),
          createHeaderCell('L/P', addW[5]),
          createHeaderCell('Tgl Terdaftar & Identitas', addW[6])
        ]
      })
    ];

    if (addedInMonth.length > 0) {
      addedInMonth.forEach((m, idx) => {
        const typeLabel = m.tipeAnggota === 'GURU' ? 'Pendidik' : m.tipeAnggota === 'STAFF' ? 'Tendik' : 'Siswa';
        addRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              createBodyCell(String(idx + 1), addW[0], { align: AlignmentType.CENTER, size: 19 }),
              createBodyCell(m.nomorAnggota || '-', addW[1], { align: AlignmentType.CENTER, size: 18 }),
              createBodyCell(m.nama, addW[2], { bold: true, size: 20 }),
              createBodyCell(typeLabel, addW[3], { align: AlignmentType.CENTER, size: 19 }),
              createBodyCell(m.kelasAtauJabatan || '-', addW[4], { size: 19 }),
              createBodyCell(m.jenisKelamin || 'L', addW[5], { align: AlignmentType.CENTER, bold: true, size: 19 }),
              createBodyCell(
                m.tanggalBergabung || m.tanggalTerdaftar || '-',
                addW[6],
                { align: AlignmentType.CENTER, size: 18, subtext: m.nomorIdentitas || undefined }
              )
            ]
          })
        );
      });
    } else {
      addRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell(
              `Pada bulan ${monthLabel} tidak terdapat pendaftaran / penambahan anggota perpustakaan baru.`,
              CONTENT_WIDTH_DXA,
              { align: AlignmentType.CENTER, italics: true, columnSpan: 7, size: 20 }
            )
          ]
        })
      );
    }

    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: addRows
      })
    );
  }

  // 5. DAFTAR KESELURUHAN ANGGOTA PERPUSTAKAAN (8 Kolom Persis Web UI)
  if (includeFullList && libraryMembers.length > 0) {
    const secRoman = hasMonthFilter ? 'III.' : 'II.';
    docChildren.push(
      createSectionHeader(`${secRoman} DAFTAR KESELURUHAN ANGGOTA PERPUSTAKAAN SEKOLAH (${libraryMembers.length} PEMUSTAKA)`)
    );

    // 8 cols: No(360) + NoAng(950) + Nama(1827) + Kat(1100) + Kelas(1050) + L/P(450) + Identitas(1300) + Status(900) = 7937 DXA
    const listW = [360, 950, 1827, 1100, 1050, 450, 1300, 900];
    const listRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        tableHeader: true,
        children: [
          createHeaderCell('No', listW[0]),
          createHeaderCell('No. Anggota', listW[1]),
          createHeaderCell('Nama Pemustaka', listW[2], AlignmentType.LEFT),
          createHeaderCell('Kategori', listW[3]),
          createHeaderCell('Kelas / Jabatan', listW[4]),
          createHeaderCell('L/P', listW[5]),
          createHeaderCell('No. Identitas', listW[6]),
          createHeaderCell('Status', listW[7])
        ]
      })
    ];

    libraryMembers.forEach((m, idx) => {
      const typeLabel = m.tipeAnggota === 'GURU' ? 'Pendidik' : m.tipeAnggota === 'STAFF' ? 'Tendik' : 'Siswa';
      const statusLower = (m.status || 'aktif').toLowerCase();
      const statusLabel = statusLower === 'aktif' ? 'Aktif' : statusLower === 'tamat' || statusLower === 'alumni' ? 'Alumni' : 'Nonaktif';
      listRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell(String(idx + 1), listW[0], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(m.nomorAnggota || '-', listW[1], { align: AlignmentType.CENTER, size: 17 }),
            createBodyCell(m.nama, listW[2], { bold: true, size: 19 }),
            createBodyCell(typeLabel, listW[3], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(m.kelasAtauJabatan || '-', listW[4], { size: 18 }),
            createBodyCell(m.jenisKelamin || 'L', listW[5], { align: AlignmentType.CENTER, bold: true, size: 18 }),
            createBodyCell(m.nomorIdentitas || '-', listW[6], { size: 17 }),
            createBodyCell(statusLabel, listW[7], {
              align: AlignmentType.CENTER,
              bold: true,
              size: 18,
              color: statusLower === 'aktif' ? '15803D' : '64748B'
            })
          ]
        })
      );
    });

    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        borders: tableBordersAll,
        rows: listRows
      })
    );
  }

  docChildren.push(
    createBodyParagraph(
      'Demikian laporan rekapitulasi data keanggotaan perpustakaan sekolah ini disusun dan disahkan dengan sebenar-benarnya sebagai wujud tertib administrasi dan keterbukaan layanan pemustaka di lingkungan satuan pendidikan.',
      { align: AlignmentType.JUSTIFIED, size: 24, indentFirstLine: 420 }
    )
  );

  // 6. TANDA TANGAN PENGESAHAN (Kepala Sekolah Kiri, Pengelola Kanan, NIP/PPPK bersih)
  docChildren.push(
    await createOfficialSignatureBlockDocx({
      schoolConfig,
      role: 'PERPUS',
      operatorTitle: 'Pengelola Perpustakaan',
      docDate: defaultDate,
      forceTwoCol: true
    })
  );

  return buildStandardDocxDocument(docChildren);
}

/**
 * 3. GENERATOR RESMI DOCX UNTUK DOKUMEN PENDATAAN & PENGADAAN BUKU PERPUSTAKAAN
 */
export async function createLibraryBooksDocx(params: LibraryBooksDocxParams): Promise<Document> {
  const {
    Paragraph,
    AlignmentType,
    TextRun,
    Table,
    WidthType,
    TableRow,
    BorderStyle
  } = await loadDocx();
  const { tableBordersAll } = getDocxBorders(BorderStyle);
  const {
    schoolConfig,
    books,
    docTitle = 'KATALOG LENGKAP BUKU INVENTARIS PERPUSTAKAAN SEKOLAH',
    docSubtitle,
    nomorSurat,
    manualDate
  } = params;

  const currentYear = new Date().getFullYear();
  const defaultNoSurat = nomorSurat || `421.2/BA-BUKU/${schoolConfig.npsn || '20202819'}/${currentYear}`;
  const defaultDate = manualDate && manualDate.trim()
    ? manualDate.trim()
    : `${schoolConfig.kabupatenKota || 'Batang Hari'}, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`;

  const totalCopies = books.reduce((sum, b) => sum + (Number(b.jumlah) || 1), 0);
  const totalValue = books.reduce((sum, b) => sum + ((Number(b.hargaSatuan) || 0) * (Number(b.jumlah) || 1)), 0);

  const docChildren: (Paragraph | Table)[] = [];

  // Kop Surat 3 Kolom dengan Logo Kiri & Kanan
  docChildren.push(await createKopSuratTable(schoolConfig));

  // Judul Dokumen (16 pt Bold) & Sub-judul (14 pt Bold)
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, before: 140, after: 40 },
      children: [
        new TextRun({
          text: docTitle.toUpperCase(),
          font: FONT_FAMILY,
          size: 32, // 16 pt Bold
          bold: true
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, after: 40 },
      children: [
        new TextRun({
          text: docSubtitle || `Total: ${books.length} Judul Bahan Pustaka (${totalCopies} Eksemplar)`,
          font: FONT_FAMILY,
          size: 28, // 14 pt
          bold: true
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: STANDARD_PARAGRAPH_SPACING,
      children: [
        new TextRun({
          text: `Nomor: ${defaultNoSurat}`,
          font: FONT_FAMILY,
          size: 24,
          italics: true
        })
      ]
    })
  );

  // Widths sum = 7937 DXA: No(380) + Kode(900) + Judul(2257) + Kelas(750) + DDC(700) + Tahun/Sumber(1150) + Jml(650) + Nilai(1150)
  const bookW = [380, 900, 2257, 750, 700, 1150, 650, 1150];
  const bookRows: TableRow[] = [
    new TableRow({
      cantSplit: true,
      tableHeader: true,
      children: [
        createHeaderCell('No', bookW[0]),
        createHeaderCell('Kode Buku', bookW[1]),
        createHeaderCell('Judul & Penulis', bookW[2], AlignmentType.LEFT),
        createHeaderCell('Kelas', bookW[3]),
        createHeaderCell('DDC', bookW[4]),
        createHeaderCell('Thn / Sumber', bookW[5]),
        createHeaderCell('Jml', bookW[6]),
        createHeaderCell('Total Nilai', bookW[7], AlignmentType.RIGHT)
      ]
    })
  ];

  if (books.length > 0) {
    books.forEach((b, idx) => {
      const subtotal = (Number(b.hargaSatuan) || 0) * (Number(b.jumlah) || 1);
      bookRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell(String(idx + 1), bookW[0], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(b.kodeBuku || '-', bookW[1], { align: AlignmentType.CENTER, size: 18, bold: true }),
            createBodyCell(b.judul, bookW[2], { bold: true, size: 19, subtext: `Penulis: ${b.penulis || b.pengarang || '-'}` }),
            createBodyCell(b.kelas || '-', bookW[3], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(b.ddcKlasifikasi || b.ddc || '-', bookW[4], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(`${b.tahunPengadaan || b.tahunBeli || b.tahunTerbit || '-'}`, bookW[5], {
              align: AlignmentType.CENTER,
              size: 18,
              subtext: b.sumberPengadaan || 'BOS Reguler'
            }),
            createBodyCell(`${b.jumlah || 1}`, bookW[6], { align: AlignmentType.CENTER, bold: true, size: 19 }),
            createBodyCell(subtotal > 0 ? `Rp ${subtotal.toLocaleString('id-ID')}` : '-', bookW[7], {
              align: AlignmentType.RIGHT,
              size: 18
            })
          ]
        })
      );
    });

    // Summary row using proper columnSpan (no dummy 0-width cells)
    bookRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          createBodyCell('TOTAL KESELURUHAN:', bookW[0] + bookW[1] + bookW[2] + bookW[3] + bookW[4] + bookW[5], {
            align: AlignmentType.RIGHT,
            bold: true,
            fill: 'F1F5F9',
            columnSpan: 6,
            size: 19
          }),
          createBodyCell(`${totalCopies} eks`, bookW[6], {
            align: AlignmentType.CENTER,
            bold: true,
            fill: 'F1F5F9',
            size: 19
          }),
          createBodyCell(`Rp ${totalValue.toLocaleString('id-ID')}`, bookW[7], {
            align: AlignmentType.RIGHT,
            bold: true,
            fill: 'F1F5F9',
            size: 19
          })
        ]
      })
    );
  } else {
    bookRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          createBodyCell('Belum ada data buku yang terdaftar.', CONTENT_WIDTH_DXA, {
            align: AlignmentType.CENTER,
            italics: true,
            columnSpan: 8,
            size: 20
          })
        ]
      })
    );
  }

  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersAll,
      rows: bookRows
    })
  );

  docChildren.push(
    createBodyParagraph(
      'Seluruh koleksi buku sebagaimana tercantum di atas telah diperiksa dalam kondisi Baik, telah dicatat dalam Buku Induk Inventaris Perpustakaan, distempel resmi kepemilikan sekolah, serta siap dipergunakan untuk menunjang kegiatan pembelajaran siswa dan pendidik.',
      { align: AlignmentType.JUSTIFIED, size: 24, indentFirstLine: 420 }
    )
  );

  docChildren.push(
    await createOfficialSignatureBlockDocx({
      schoolConfig,
      role: 'PERPUS',
      operatorTitle: 'Pengelola Perpustakaan',
      docDate: defaultDate,
      forceTwoCol: true
    })
  );

  return buildStandardDocxDocument(docChildren);
}

/**
 * 4. GENERATOR RESMI DOCX UNTUK BUKU INDUK INVENTARIS SARPRAS KERJA (KIR) — SERAGAM UNTUK SEMUA 5 LAYANAN
 */
export async function createInventoryKirDocx(params: InventoryKirDocxParams): Promise<Document> {
  const {
    Paragraph,
    AlignmentType,
    TextRun,
    Table,
    WidthType,
    TableRow,
    BorderStyle
  } = await loadDocx();
  const { tableBordersAll } = getDocxBorders(BorderStyle);
  const { schoolConfig, role, roleTitle, inventories, manualDate } = params;
  const roleInventories = inventories.filter(i => i.role && i.role.trim().toUpperCase() === role.trim().toUpperCase());

  const defaultDate = manualDate && manualDate.trim()
    ? manualDate.trim()
    : `${[schoolConfig.kabupatenKota, schoolConfig.desaKecamatan].filter(Boolean)[0] || 'Sekolah'}, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`;

  const totalUnits = roleInventories.reduce((s, i) => s + (Number(i.jumlah) || 1), 0);
  const countBaik = roleInventories.filter(i => i.kondisi === 'Baik').length;
  const countRusakRingan = roleInventories.filter(i => i.kondisi === 'Rusak Ringan').length;
  const countRusakBerat = roleInventories.filter(i => i.kondisi === 'Rusak Berat').length;

  const docChildren: (Paragraph | Table)[] = [];

  docChildren.push(await createKopSuratTable(schoolConfig));

  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, before: 140, after: 40 },
      children: [
        new TextRun({
          text: 'BUKU INDUK INVENTARIS SARANA PRASARANA KERJA (KIR)',
          font: FONT_FAMILY,
          size: 32, // 16 pt bold
          bold: true,
          underline: {}
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 276, after: 40 },
      children: [
        new TextRun({
          text: `UNIT KERJA: ${roleTitle.toUpperCase()}`,
          font: FONT_FAMILY,
          size: 28, // 14 pt bold
          bold: true
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: STANDARD_PARAGRAPH_SPACING,
      children: [
        new TextRun({
          text: `Satuan Pendidikan: ${schoolConfig.namaSekolah} · Tanggal Cetak: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`,
          font: FONT_FAMILY,
          size: 22,
          italics: true
        })
      ]
    })
  );

  // 8 cols summing to 7937 DXA: No(360) + Kode(950) + Nama(1977) + Kategori(900) + Jumlah(750) + Kondisi(800) + Lokasi(1100) + Tgl/Bln/Thn(1100)
  const kirW = [360, 950, 1977, 900, 750, 800, 1100, 1100];
  const kirRows: TableRow[] = [
    new TableRow({
      cantSplit: true,
      tableHeader: true,
      children: [
        createHeaderCell('No', kirW[0]),
        createHeaderCell('Kode Barang', kirW[1]),
        createHeaderCell('Nama Barang & Merk / Tipe', kirW[2], AlignmentType.LEFT),
        createHeaderCell('Kategori', kirW[3]),
        createHeaderCell('Jumlah', kirW[4]),
        createHeaderCell('Kondisi', kirW[5]),
        createHeaderCell('Lokasi Simpan', kirW[6]),
        createHeaderCell('Tgl / Bln / Thn', kirW[7])
      ]
    })
  ];

  if (roleInventories.length > 0) {
    roleInventories.forEach((it, idx) => {
      kirRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            createBodyCell(String(idx + 1), kirW[0], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(it.kodeBarang || '-', kirW[1], { align: AlignmentType.CENTER, size: 18 }),
            createBodyCell(it.namaBarang, kirW[2], { bold: true, size: 19, subtext: it.merkModel || undefined }),
            createBodyCell(it.kategori || '-', kirW[3], { size: 18 }),
            createBodyCell(`${it.jumlah} ${it.satuan || 'Unit'}`, kirW[4], { align: AlignmentType.CENTER, bold: true, size: 18 }),
            createBodyCell(it.kondisi || 'Baik', kirW[5], { align: AlignmentType.CENTER, bold: true, size: 18 }),
            createBodyCell(it.lokasiPenyimpanan || '-', kirW[6], { size: 18 }),
            createBodyCell(formatInventoryDateDisplay(it), kirW[7], { align: AlignmentType.CENTER, size: 18 })
          ]
        })
      );
    });

    kirRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          createBodyCell(
            `TOTAL ASET TERDATA: ${roleInventories.length} Jenis Barang`,
            kirW[0] + kirW[1] + kirW[2] + kirW[3],
            { align: AlignmentType.CENTER, bold: true, fill: 'F1F5F9', columnSpan: 4, size: 19 }
          ),
          createBodyCell(`${totalUnits} Unit`, kirW[4], {
            align: AlignmentType.CENTER,
            bold: true,
            fill: 'F1F5F9',
            size: 19,
            color: '1E3A8A'
          }),
          createBodyCell(
            `Baik: ${countBaik} · Rusak Ringan: ${countRusakRingan} · Rusak Berat: ${countRusakBerat}`,
            kirW[5] + kirW[6] + kirW[7],
            { align: AlignmentType.CENTER, fill: 'F1F5F9', columnSpan: 3, size: 18 }
          )
        ]
      })
    );
  } else {
    kirRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          createBodyCell('Belum ada data barang inventaris yang tercatat untuk unit kerja ini.', CONTENT_WIDTH_DXA, {
            align: AlignmentType.CENTER,
            italics: true,
            columnSpan: 8,
            size: 20
          })
        ]
      })
    );
  }

  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      borders: tableBordersAll,
      rows: kirRows
    })
  );

  docChildren.push(
    createBodyParagraph(
      'Demikian Buku Induk Inventaris Sarana Prasarana Kerja (KIR) ini disusun dan diverifikasi sesuai kondisi fisik barang di unit layanan untuk dapat dipergunakan sebagaimana mestinya.',
      { align: AlignmentType.JUSTIFIED, size: 22, indentFirstLine: 360 }
    )
  );

  docChildren.push(
    await createOfficialSignatureBlockDocx({
      schoolConfig,
      role,
      operatorTitle: 'Petugas / Penanggung Jawab Sarpras',
      docDate: defaultDate,
      forceTwoCol: true
    })
  );

  return buildStandardDocxDocument(docChildren);
}
