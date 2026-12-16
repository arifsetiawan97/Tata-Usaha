import { InventoryItem, RoleType } from '../types';

export const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const SHORT_MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];

export interface MonthlyInventoryAdditionsBreakdown {
  year: number;
  month: number;
  items: InventoryItem[];
  itemCount: number;
  totalUnits: number;
}

/**
 * Extracts year, month (1-12), and optional day from an InventoryItem.
 * Returns null for legacy items that only carry tahunPengadaan without a specific month or date,
 * so legacy assets are included in the overall inventory without falsely appearing as added in a single month.
 */
export function parseInventoryDateParts(
  item: Pick<InventoryItem, 'tanggalPengadaan' | 'bulanPengadaan' | 'tahunPengadaan'>
): { year: number; month: number; day?: number } | null {
  if (item.tanggalPengadaan) {
    const raw = String(item.tanggalPengadaan).trim();
    const isoMatch = raw.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?/);
    if (isoMatch) {
      const year = parseInt(isoMatch[1], 10);
      const month = parseInt(isoMatch[2], 10);
      const day = isoMatch[3] ? parseInt(isoMatch[3], 10) : undefined;
      if (!isNaN(year) && month >= 1 && month <= 12) {
        return { year, month, day };
      }
    }
    const dmyMatch = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmyMatch) {
      const day = parseInt(dmyMatch[1], 10);
      const month = parseInt(dmyMatch[2], 10);
      const year = parseInt(dmyMatch[3], 10);
      if (!isNaN(year) && month >= 1 && month <= 12) {
        return { year, month, day };
      }
    }
  }

  if (item.bulanPengadaan !== undefined && item.bulanPengadaan !== null && String(item.bulanPengadaan).trim() !== '') {
    const monthNum = Number(item.bulanPengadaan);
    const yearNum = Number(item.tahunPengadaan);
    if (Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12 && Number.isFinite(yearNum) && yearNum >= 1900) {
      return { year: Math.round(yearNum), month: Math.round(monthNum) };
    }
  }

  return null;
}

/**
 * Filters sarpras items added in a specific month and year for a given service role.
 */
export function computeMonthlyInventoryAdditions(
  inventories: InventoryItem[] = [],
  role: RoleType,
  year: number,
  month: number
): MonthlyInventoryAdditionsBreakdown {
  const normRole = String(role || '').trim().toUpperCase();
  const matched = (inventories || []).filter((item) => {
    if (!item || String(item.role || '').trim().toUpperCase() !== normRole) return false;
    const parts = parseInventoryDateParts(item);
    if (!parts) return false;
    return parts.year === year && parts.month === month;
  });

  const itemCount = matched.length;
  const totalUnits = matched.reduce((sum, it) => sum + (Number(it.jumlah) || 1), 0);

  return {
    year,
    month,
    items: matched,
    itemCount,
    totalUnits
  };
}

/**
 * Formats Tanggal, Bulan, Tahun of a Sarpras item cleanly for UI tables and printed documents.
 */
export function formatInventoryDateDisplay(
  item: Pick<InventoryItem, 'tanggalPengadaan' | 'bulanPengadaan' | 'tahunPengadaan'>,
  style: 'short' | 'long' = 'short'
): string {
  const parts = parseInventoryDateParts(item);
  if (parts) {
    const monthLabel = style === 'long'
      ? (MONTH_NAMES[parts.month - 1] || String(parts.month))
      : (SHORT_MONTH_NAMES[parts.month - 1] || String(parts.month));
    if (parts.day && parts.day >= 1 && parts.day <= 31) {
      return `${String(parts.day).padStart(2, '0')} ${monthLabel} ${parts.year}`;
    }
    return `${monthLabel} ${parts.year}`;
  }
  return item.tahunPengadaan ? String(item.tahunPengadaan) : '-';
}
