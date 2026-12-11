export const FIXED_CLASSIFICATION_CODE = '421.3';
export const FIXED_SCHOOL_LETTER_NAME = 'SMPN SATU ATAP TELUK';

export const ROMAN_MONTH_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'I', label: 'I (Januari)' },
  { value: 'II', label: 'II (Februari)' },
  { value: 'III', label: 'III (Maret)' },
  { value: 'IV', label: 'IV (April)' },
  { value: 'V', label: 'V (Mei)' },
  { value: 'VI', label: 'VI (Juni)' },
  { value: 'VII', label: 'VII (Juli)' },
  { value: 'VIII', label: 'VIII (Agustus)' },
  { value: 'IX', label: 'IX (September)' },
  { value: 'X', label: 'X (Oktober)' },
  { value: 'XI', label: 'XI (November)' },
  { value: 'XII', label: 'XII (Desember)' }
];

const VALID_ROMAN_SET = new Set(ROMAN_MONTH_OPTIONS.map(o => o.value));

export function getCurrentRunningYear(): number {
  return new Date().getFullYear();
}

export function toRomanMonthNumber(month1To12: number): string {
  const idx = Math.max(0, Math.min(11, (Number(month1To12) || 1) - 1));
  return ROMAN_MONTH_OPTIONS[idx]?.value || 'I';
}

export function getRunningMonthYearFromDate(dateStr?: string): {
  romanMonth: string;
  year: number;
  monthNumber: number;
} {
  if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const [y, m] = dateStr.slice(0, 10).split('-').map(Number);
    if (Number.isInteger(y) && y >= 2000 && Number.isInteger(m) && m >= 1 && m <= 12) {
      return {
        romanMonth: toRomanMonthNumber(m),
        year: y,
        monthNumber: m
      };
    }
  }
  const now = new Date();
  const m = now.getMonth() + 1;
  return {
    romanMonth: toRomanMonthNumber(m),
    year: now.getFullYear(),
    monthNumber: m
  };
}

export function normalizeRomanMonth(raw?: string): string {
  const trimmed = String(raw || '').trim().toUpperCase();
  if (!trimmed) return '';
  if (VALID_ROMAN_SET.has(trimmed)) return trimmed;
  const num = Number(trimmed);
  if (Number.isInteger(num) && num >= 1 && num <= 12) {
    return ROMAN_MONTH_OPTIONS[num - 1].value;
  }
  return '';
}

export interface ParsedFixedLetterNumber {
  nomorUrut: string;
  bulanRomawi: string;
  tahun: number;
}

export function formatFixedLetterNumber(
  nomorUrut?: string,
  bulanRomawi?: string,
  tahun?: number
): string {
  const cleanUrut = String(nomorUrut || '').trim();
  const cleanRoman = normalizeRomanMonth(bulanRomawi);
  const yearVal = Number.isFinite(tahun) && (tahun as number) >= 2000 ? Number(tahun) : getCurrentRunningYear();
  return `${FIXED_CLASSIFICATION_CODE}/${cleanUrut || '   '}/${FIXED_SCHOOL_LETTER_NAME}/${cleanRoman || '      '}/${yearVal}`;
}

export function getFixedLetterTemplatePlaceholder(tahun?: number): string {
  return formatFixedLetterNumber('', '', tahun ?? getCurrentRunningYear());
}

export function parseFixedLetterNumber(raw?: string, fallbackYear?: number): ParsedFixedLetterNumber {
  const runningYear = fallbackYear && fallbackYear >= 2000 ? fallbackYear : getCurrentRunningYear();
  const text = String(raw || '').trim();
  if (!text) {
    return { nomorUrut: '', bulanRomawi: '', tahun: runningYear };
  }

  const parts = text.split('/').map(p => p.trim());
  if (
    parts.length >= 5 &&
    parts[0] === FIXED_CLASSIFICATION_CODE &&
    /smpn\s+satu\s+atap\s+teluk/i.test(parts[2])
  ) {
    const parsedYear = Number(parts[4]);
    return {
      nomorUrut: parts[1] || '',
      bulanRomawi: normalizeRomanMonth(parts[3]),
      tahun: Number.isInteger(parsedYear) && parsedYear >= 2000 ? parsedYear : runningYear
    };
  }

  // Fallback for legacy strings: preserve numeric sequence & roman month if present
  let fallbackUrut = '';
  let fallbackRoman = '';
  if (parts.length >= 2 && /^\d{1,5}$/.test(parts[1])) {
    fallbackUrut = parts[1];
  }
  for (const seg of parts) {
    const roman = normalizeRomanMonth(seg);
    if (roman) {
      fallbackRoman = roman;
      break;
    }
  }
  return {
    nomorUrut: fallbackUrut,
    bulanRomawi: fallbackRoman,
    tahun: runningYear
  };
}

export function isStrictFixedLetterNumber(raw?: string): boolean {
  const text = String(raw || '');
  const parts = text.split('/');
  if (parts.length !== 5) return false;
  if (parts[0].trim() !== FIXED_CLASSIFICATION_CODE) return false;
  if (parts[2].trim() !== FIXED_SCHOOL_LETTER_NAME) return false;
  const romanPart = parts[3].trim();
  if (romanPart !== '' && !VALID_ROMAN_SET.has(romanPart)) return false;
  return /^\d{4}$/.test(parts[4].trim());
}

export function enforceFixedLetterNumber(raw?: string, fallbackMonth?: number): string {
  const parsed = parseFixedLetterNumber(raw);
  const roman = parsed.bulanRomawi || (fallbackMonth ? toRomanMonthNumber(fallbackMonth) : '');
  return formatFixedLetterNumber(parsed.nomorUrut, roman, getCurrentRunningYear());
}

export function incrementLetterSequence(startSequence?: string, offset = 0): string {
  const raw = String(startSequence || '').trim();
  if (!raw) return '';
  if (offset <= 0) return raw;

  // Pure numeric sequence (e.g. "20", "112", or zero-padded "008")
  if (/^\d+$/.test(raw)) {
    const nextVal = Number(raw) + offset;
    if (raw.length > 1 && raw.startsWith('0')) {
      return String(nextVal).padStart(raw.length, '0');
    }
    return String(nextVal);
  }

  // Trailing numeric sequence (e.g. "112A" no -> "A-012")
  const trailingMatch = raw.match(/^(.*?)(\d+)$/);
  if (trailingMatch) {
    const [, prefix, digits] = trailingMatch;
    const nextVal = Number(digits) + offset;
    const padded = digits.length > 1 && digits.startsWith('0')
      ? String(nextVal).padStart(digits.length, '0')
      : String(nextVal);
    return `${prefix}${padded}`;
  }

  return `${raw}-${offset + 1}`;
}

export function buildSequentialFixedLetterNumber(
  startSequence: string | undefined,
  offset: number,
  month1To12: number,
  year: number
): string {
  const seq = incrementLetterSequence(startSequence, offset);
  const roman = toRomanMonthNumber(month1To12);
  return formatFixedLetterNumber(seq, roman, year);
}

export function suggestNextOutgoingSequence(
  records: Array<{ moduleType?: string; jenisAgendaSurat?: string; nomorSurat?: string }> = []
): string {
  let maxSeq = 0;
  for (const r of records || []) {
    if (r?.moduleType !== 'surat_agenda') continue;
    if (r?.jenisAgendaSurat && r.jenisAgendaSurat !== 'keluar') continue;
    const parsed = parseFixedLetterNumber(r?.nomorSurat);
    const numMatch = String(parsed.nomorUrut || '').match(/\d+/);
    if (numMatch) {
      const n = Number(numMatch[0]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return String(maxSeq + 1);
}

