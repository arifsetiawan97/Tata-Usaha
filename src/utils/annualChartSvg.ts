import {
  InventoryItem,
  LibraryBookItem,
  LibraryMemberItem,
  LibraryMemberStats,
  MonthlyReport,
  RoleType,
  TaskLog,
  TuAdminRecord
} from '../types';
import { AnnualPerformanceSummary, calculateAnnualPerformanceSummary } from './annualPerformanceHelper';
import { computeLibraryMemberRecap } from './libraryStatsHelper';
import { computeMonthlyTuAdminRecap } from './tuStatsHelper';
import { getTaskClassification, isTaskInYear } from './taskClassification';

export interface CategoryDistributionItem {
  key: string;
  label: string;
  count: number;
  percentage: number;
  classification: 'pokok' | 'tambahan';
}

export interface InventoryConditionSummary {
  totalItems: number;
  totalUnits: number;
  baikItems: number;
  rusakRinganItems: number;
  rusakBeratItems: number;
  baikUnits: number;
  rusakRinganUnits: number;
  rusakBeratUnits: number;
}

export interface AnnualChartMetrics {
  role: RoleType;
  roleTitle: string;
  year: number;
  performance: AnnualPerformanceSummary;
  maxMonthlyTasks: number;
  maxMonthlyBooks: number;
  categoryBreakdown: CategoryDistributionItem[];
  inventorySummary: InventoryConditionSummary;
  tuRecap: ReturnType<typeof computeMonthlyTuAdminRecap> | null;
  perpusMemberRecap: ReturnType<typeof computeLibraryMemberRecap> | null;
}

const ROLE_LABELS: Record<RoleType, string> = {
  TU: 'Tata Usaha',
  PENJAGA: 'Penjaga Sekolah',
  SERVICE: 'Layanan Kebersihan (Service)',
  PERPUS: 'Layanan Perpustakaan',
  LAB_IPA: 'Laboratorium IPA'
};

const CATEGORY_DISPLAY_NAMES: Record<string, string> = {
  kepegawaian: 'Kepegawaian & PTK',
  siswa: 'Kesiswaan',
  sapras: 'Sarana & Prasarana',
  surat_masuk: 'Surat Masuk',
  surat_keluar: 'Surat Keluar',
  keuangan_bos: 'Keuangan / BOS',
  kearsipan: 'Kearsipan Surat',
  dapodik: 'Dapodik & Data Pokok',
  layanan_umum: 'Layanan Umum TU',
  pelaporan_bos: 'Pelaporan BOS',
  pengarsipan_digital: 'Arsip Digital',
  pelayanan_mutasi: 'Mutasi Siswa',
  fasilitasi_rapat: 'Fasilitasi Rapat',
  legalisir_dokumen: 'Legalisir Dokumen',
  keamanan: 'Keamanan & Patroli',
  perbaikan_sapras: 'Perbaikan Sarpras',
  lingkungan: 'Kebersihan Lingkungan',
  pengawasan_anak: 'Pengawasan Siswa',
  antar_surat: 'Antar / Jemput Surat',
  inspeksi_malam: 'Inspeksi Malam',
  tanggap_darurat: 'Tanggap Darurat',
  protokoler_tamu: 'Protokoler Tamu',
  pendampingan_kegiatan: 'Pendampingan Acara',
  pengamanan_ujian: 'Pengamanan Ujian',
  koordinasi_keamanan: 'Koordinasi Keamanan',
  penataan_parkir: 'Penataan Parkir',
  evakuasi_sarpras: 'Pengamanan Aset',
  kebersihan_kantor: 'Kebersihan Ruang Kantor',
  kebersihan_wc: 'Sanitasi Toilet / WC',
  kebersihan_sampah: 'Pengelolaan Sampah',
  sanitasi_disinfeksi: 'Sanitasi & Disinfeksi',
  kebersihan_halaman: 'Kebersihan Halaman',
  perawatan_taman: 'Perawatan Taman',
  penyediaan_air: 'Penyediaan Air Bersih',
  pemeliharaan_taman: 'Pemeliharaan Taman',
  drainase_saluran: 'Drainase & Saluran',
  persiapan_aula: 'Persiapan Ruang / Aula',
  sterilisasi_ruang: 'Sterilisasi Ruangan',
  pengecatan_ringan: 'Perawatan & Cat Ringan',
  katalogisasi_buku: 'Katalogisasi & OPAC',
  sirkulasi_peminjaman: 'Sirkulasi Peminjaman',
  layanan_literasi: 'Layanan Literasi',
  perawatan_buku: 'Perawatan Koleksi Buku',
  stock_opname: 'Stock Opname Koleksi',
  administrasi_perpus: 'Administrasi Perpus',
  pengolahan_label: 'Pelabelan & Barcode',
  promosi_literasi: 'Promosi Gerakan Literasi',
  layanan_referensi: 'Layanan Referensi',
  penyiangan_weeding: 'Penyiangan Koleksi',
  kerjasama_perpustakaan: 'Kerjasama Perpustakaan',
  persiapan_praktikum: 'Persiapan Praktikum',
  pemeliharaan_alat: 'Pemeliharaan Alat Lab',
  inventaris_bahan: 'Inventarisasi Bahan Kimia',
  k3_laboratorium: 'Keselamatan Kerja K3 Lab',
  jadwal_lab: 'Penjadwalan Lab IPA',
  perbaikan_alat: 'Perbaikan Alat Praktikum',
  pengelolaan_limbah: 'Pengelolaan Limbah Lab',
  kalibrasi_presisi: 'Kalibrasi Instrumen',
  pembuatan_reagen: 'Pembuatan Reagen',
  peragaan_sains: 'Peragaan Sains',
  penataan_spesimen: 'Penataan Spesimen',
  tugas_lainnya: 'Tugas Tambahan Lainnya',
  dinas_luar: 'Dinas Luar Sekolah'
};

export function formatCategoryLabel(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'Kegiatan Lainnya';
  if (CATEGORY_DISPLAY_NAMES[clean]) return CATEGORY_DISPLAY_NAMES[clean];
  return clean
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeAnnualChartMetrics(params: {
  role: RoleType;
  year: number;
  tasks: TaskLog[];
  inventories: InventoryItem[];
  monthlyReports?: MonthlyReport[];
  libraryBooks?: LibraryBookItem[];
  libraryMembers?: LibraryMemberItem[];
  libraryMemberStats?: Partial<LibraryMemberStats>;
  tuAdminRecords?: TuAdminRecord[];
  performanceOverride?: AnnualPerformanceSummary;
}): AnnualChartMetrics {
  const {
    role,
    year,
    tasks = [],
    inventories = [],
    monthlyReports = [],
    libraryBooks = [],
    libraryMembers = [],
    libraryMemberStats,
    tuAdminRecords = [],
    performanceOverride
  } = params;

  const performance =
    performanceOverride ||
    calculateAnnualPerformanceSummary(tasks, role, year, {
      monthlyReports,
      libraryBooks,
      libraryMembers
    });

  const roleTasksYear = (tasks || []).filter(
    t => t && t.role && t.role.toUpperCase() === role.toUpperCase() && isTaskInYear(t.date, year)
  );

  const catMap = new Map<string, { count: number; classification: 'pokok' | 'tambahan' }>();
  for (const t of roleTasksYear) {
    const key = String(t.category || 'tugas_lainnya').trim() || 'tugas_lainnya';
    const cls = getTaskClassification(role, t.category, t.taskType);
    const prev = catMap.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      catMap.set(key, { count: 1, classification: cls });
    }
  }

  const totalCatTasks = roleTasksYear.length;
  const categoryBreakdown: CategoryDistributionItem[] = Array.from(catMap.entries())
    .map(([key, info]) => ({
      key,
      label: formatCategoryLabel(key),
      count: info.count,
      percentage: totalCatTasks > 0 ? Math.round((info.count / totalCatTasks) * 1000) / 10 : 0,
      classification: info.classification
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const roleInv = (inventories || []).filter(
    i => i && i.role && i.role.toUpperCase() === role.toUpperCase()
  );
  const inventorySummary: InventoryConditionSummary = {
    totalItems: roleInv.length,
    totalUnits: roleInv.reduce((s, i) => s + (Number(i.jumlah) || 0), 0),
    baikItems: roleInv.filter(i => i.kondisi === 'Baik').length,
    rusakRinganItems: roleInv.filter(i => i.kondisi === 'Rusak Ringan').length,
    rusakBeratItems: roleInv.filter(i => i.kondisi === 'Rusak Berat').length,
    baikUnits: roleInv.filter(i => i.kondisi === 'Baik').reduce((s, i) => s + (Number(i.jumlah) || 0), 0),
    rusakRinganUnits: roleInv.filter(i => i.kondisi === 'Rusak Ringan').reduce((s, i) => s + (Number(i.jumlah) || 0), 0),
    rusakBeratUnits: roleInv.filter(i => i.kondisi === 'Rusak Berat').reduce((s, i) => s + (Number(i.jumlah) || 0), 0)
  };

  const maxMonthlyTasks = Math.max(
    1,
    ...performance.items.map(it => it.totalTasks)
  );
  const maxMonthlyBooks = Math.max(
    1,
    ...performance.items.map(it => it.booksCopiesAdded)
  );

  const tuRecap = role === 'TU' ? computeMonthlyTuAdminRecap(tuAdminRecords, year) : null;
  const perpusMemberRecap = role === 'PERPUS' ? computeLibraryMemberRecap(libraryMembers, libraryMemberStats) : null;

  return {
    role,
    roleTitle: ROLE_LABELS[role] || role,
    year,
    performance,
    maxMonthlyTasks,
    maxMonthlyBooks,
    categoryBreakdown,
    inventorySummary,
    tuRecap,
    perpusMemberRecap
  };
}

/**
 * Generates a crisp standalone SVG chart string for print/HTML/PNG-for-DOCX exports.
 * Left panel: 12-Month Grouped/Stacked Bar Chart (Tugas Pokok vs Tugas Tambahan) + % Completion Trend Line.
 * Right panel: Donut Chart (Pokok vs Tambahan + Average Rate) + Service/Category/Inventory Snapshot Bars.
 */
export function buildAnnualMainChartSvg(metrics: AnnualChartMetrics): string {
  const { performance, roleTitle, year, maxMonthlyTasks, categoryBreakdown, inventorySummary } = metrics;
  const width = 840;
  const height = 290;

  // Left chart geometry
  const barChartX = 46;
  const barChartY = 46;
  const barChartW = 474;
  const barChartH = 182;
  const slotW = barChartW / 12;
  const barW = 14;
  const yMax = Math.max(4, Math.ceil(maxMonthlyTasks / 4) * 4);

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const gridLinesSvg = gridTicks
    .map(ratio => {
      const y = barChartY + barChartH - ratio * barChartH;
      const val = Math.round(ratio * yMax);
      return `
        <line x1="${barChartX}" y1="${y.toFixed(1)}" x2="${barChartX + barChartW}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="${ratio === 0 ? '0' : '3 3'}" />
        <text x="${barChartX - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="9" fill="#64748b">${val}</text>
      `;
    })
    .join('');

  const pctPoints: string[] = [];
  const barsSvg = performance.items
    .map((item, idx) => {
      const cx = barChartX + idx * slotW + slotW / 2;
      const bx = cx - barW / 2;
      const pokokH = (item.tupoksiCount / yMax) * barChartH;
      const tambahanH = (item.tambahanCount / yMax) * barChartH;
      const pokokY = barChartY + barChartH - pokokH;
      const tambahanY = pokokY - tambahanH;

      const pctY = barChartY + barChartH - (Math.min(100, Math.max(0, item.percentage)) / 100) * barChartH;
      pctPoints.push(`${cx.toFixed(1)},${pctY.toFixed(1)}`);

      const shortMonth = item.monthName.slice(0, 3);
      return `
        ${item.tupoksiCount > 0 ? `<rect x="${bx.toFixed(1)}" y="${pokokY.toFixed(1)}" width="${barW}" height="${Math.max(1.5, pokokH).toFixed(1)}" fill="#1d4ed8" rx="1.5" />` : ''}
        ${item.tambahanCount > 0 ? `<rect x="${bx.toFixed(1)}" y="${tambahanY.toFixed(1)}" width="${barW}" height="${Math.max(1.5, tambahanH).toFixed(1)}" fill="#d97706" rx="1.5" />` : ''}
        ${item.totalTasks > 0 ? `<text x="${cx.toFixed(1)}" y="${Math.max(barChartY - 4, tambahanY - 4).toFixed(1)}" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="8.5" font-weight="700" fill="#1e293b">${item.totalTasks}</text>` : ''}
        <text x="${cx.toFixed(1)}" y="${barChartY + barChartH + 13}" text-anchor="middle" font-family="sans-serif" font-size="9" font-weight="600" fill="#334155">${shortMonth}</text>
      `;
    })
    .join('');

  const trendLineSvg = `
    <polyline fill="none" stroke="#059669" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pctPoints.join(' ')}" />
    ${performance.items
      .map((item, idx) => {
        const cx = barChartX + idx * slotW + slotW / 2;
        const pctY = barChartY + barChartH - (Math.min(100, Math.max(0, item.percentage)) / 100) * barChartH;
        return `<circle cx="${cx.toFixed(1)}" cy="${pctY.toFixed(1)}" r="2.8" fill="#ffffff" stroke="#059669" stroke-width="1.6" />`;
      })
      .join('')}
  `;

  // Right panel: Donut Ring (Pokok vs Tambahan) + Mini Horizontal Breakdown
  const donutCx = 610;
  const donutCy = 110;
  const donutR = 40;
  const donutCirc = 2 * Math.PI * donutR;
  const totalSplit = Math.max(1, performance.totalTupoksi + performance.totalTambahan);
  const pokokDash = performance.totalTupoksi + performance.totalTambahan > 0
    ? (performance.totalTupoksi / totalSplit) * donutCirc
    : 0;
  const tambahanDash = performance.totalTupoksi + performance.totalTambahan > 0
    ? (performance.totalTambahan / totalSplit) * donutCirc
    : 0;

  const top3 = categoryBreakdown.slice(0, 3);
  const maxCat = Math.max(1, ...top3.map(c => c.count));
  const topCatsSvg =
    top3.length > 0
      ? top3
          .map((cat, idx) => {
            const y = 186 + idx * 28;
            const barMaxW = 148;
            const fillW = Math.max(4, (cat.count / maxCat) * barMaxW);
            const barColor = cat.classification === 'pokok' ? '#1d4ed8' : '#d97706';
            const cleanLabel = cat.label.length > 23 ? `${cat.label.slice(0, 21)}..` : cat.label;
            return `
              <text x="556" y="${y}" font-family="sans-serif" font-size="8.5" font-weight="600" fill="#334155">${escapeXml(cleanLabel)}</text>
              <text x="820" y="${y}" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="8.5" font-weight="700" fill="#0f172a">${cat.count} (${cat.percentage}%)</text>
              <rect x="556" y="${y + 4}" width="264" height="6" rx="3" fill="#f1f5f9" />
              <rect x="556" y="${y + 4}" width="${((fillW / barMaxW) * 264).toFixed(1)}" height="6" rx="3" fill="${barColor}" />
            `;
          })
          .join('')
      : `
        <text x="556" y="196" font-family="sans-serif" font-size="9" fill="#64748b">Kondisi Sarpras Terdata: ${inventorySummary.totalItems} jenis (${inventorySummary.baikItems} Baik)</text>
        <rect x="556" y="206" width="264" height="7" rx="3.5" fill="#e2e8f0" />
        <rect x="556" y="206" width="${inventorySummary.totalItems > 0 ? ((inventorySummary.baikItems / inventorySummary.totalItems) * 264).toFixed(1) : '0'}" height="7" rx="3.5" fill="#059669" />
      `;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" style="background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;display:block;">
    <rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff" rx="8" />
    <!-- Header -->
    <text x="16" y="22" font-family="sans-serif" font-size="11.5" font-weight="700" fill="#0f172a">DIAGRAM KINERJA OPERASIONAL 12 BULAN — ${escapeXml(roleTitle.toUpperCase())} (${year})</text>
    <line x1="16" y1="31" x2="${width - 16}" y2="31" stroke="#e2e8f0" stroke-width="1" />

    <!-- Left Panel: Monthly Bars + Completion Trend -->
    ${gridLinesSvg}
    ${barsSvg}
    ${trendLineSvg}

    <!-- Left Legend -->
    <rect x="46" y="258" width="10" height="8" rx="1.5" fill="#1d4ed8" />
    <text x="60" y="265" font-family="sans-serif" font-size="9" fill="#334155">Tugas Pokok (${performance.totalTupoksi})</text>
    <rect x="168" y="258" width="10" height="8" rx="1.5" fill="#d97706" />
    <text x="182" y="265" font-family="sans-serif" font-size="9" fill="#334155">Tugas Tambahan (${performance.totalTambahan})</text>
    <line x1="305" y1="262" x2="321" y2="262" stroke="#059669" stroke-width="2" />
    <circle cx="313" cy="262" r="2.5" fill="#ffffff" stroke="#059669" stroke-width="1.5" />
    <text x="326" y="265" font-family="sans-serif" font-size="9" fill="#334155">Tren % Capaian (Rata-rata ${performance.averagePercentage.toFixed(1)}%)</text>

    <!-- Vertical Separator -->
    <line x1="538" y1="40" x2="538" y2="274" stroke="#e2e8f0" stroke-width="1" />

    <!-- Right Panel: Donut Split -->
    <text x="556" y="50" font-family="sans-serif" font-size="10" font-weight="700" fill="#0f172a">PROPORSI BEBAN &amp; KATEGORI</text>
    <circle cx="${donutCx}" cy="${donutCy}" r="${donutR}" fill="none" stroke="#e2e8f0" stroke-width="13" />
    ${pokokDash > 0 ? `<circle cx="${donutCx}" cy="${donutCy}" r="${donutR}" fill="none" stroke="#1d4ed8" stroke-width="13" stroke-dasharray="${pokokDash.toFixed(2)} ${donutCirc.toFixed(2)}" transform="rotate(-90 ${donutCx} ${donutCy})" />` : ''}
    ${tambahanDash > 0 ? `<circle cx="${donutCx}" cy="${donutCy}" r="${donutR}" fill="none" stroke="#d97706" stroke-width="13" stroke-dasharray="${tambahanDash.toFixed(2)} ${donutCirc.toFixed(2)}" stroke-dashoffset="${(-pokokDash).toFixed(2)}" transform="rotate(-90 ${donutCx} ${donutCy})" />` : ''}
    <text x="${donutCx}" y="${donutCy - 2}" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="13" font-weight="700" fill="#0f172a">${performance.averagePercentage.toFixed(0)}%</text>
    <text x="${donutCx}" y="${donutCy + 11}" text-anchor="middle" font-family="sans-serif" font-size="7.5" fill="#64748b">TUNTAS</text>

    <!-- Donut Legend Details -->
    <rect x="668" y="76" width="9" height="9" rx="1.5" fill="#1d4ed8" />
    <text x="681" y="84" font-family="sans-serif" font-size="9" font-weight="600" fill="#1e293b">Pokok: ${performance.totalTupoksi} (${totalSplit > 0 && performance.totalTasks > 0 ? Math.round((performance.totalTupoksi / totalSplit) * 100) : 0}%)</text>
    <rect x="668" y="96" width="9" height="9" rx="1.5" fill="#d97706" />
    <text x="681" y="104" font-family="sans-serif" font-size="9" font-weight="600" fill="#1e293b">Tambahan: ${performance.totalTambahan} (${totalSplit > 0 && performance.totalTasks > 0 ? Math.round((performance.totalTambahan / totalSplit) * 100) : 0}%)</text>
    <rect x="668" y="116" width="9" height="9" rx="1.5" fill="#059669" />
    <text x="681" y="124" font-family="sans-serif" font-size="9" font-weight="600" fill="#1e293b">Sarpras Baik: ${inventorySummary.baikItems}/${inventorySummary.totalItems}</text>
    <text x="668" y="142" font-family="sans-serif" font-size="8.5" fill="#64748b">Total ${performance.totalTasks} agenda (${performance.totalCompleted} selesai)</text>

    <!-- Top Categories -->
    <text x="556" y="170" font-family="sans-serif" font-size="9" font-weight="700" fill="#475569">DISTRIBUSI KATEGORI UTAMA</text>
    ${topCatsSvg}
  </svg>`;
}

/**
 * Generates clean HTML table-based horizontal bar diagrams compatible with Microsoft Word (.doc).
 */
export function buildWordHtmlCharts(metrics: AnnualChartMetrics): string {
  const { performance, roleTitle, year, maxMonthlyTasks, categoryBreakdown, inventorySummary, tuRecap, perpusMemberRecap } = metrics;

  const monthlyBarRows = performance.items
    .map(item => {
      const pokokPct = maxMonthlyTasks > 0 ? Math.round((item.tupoksiCount / maxMonthlyTasks) * 100) : 0;
      const tambahanPct = maxMonthlyTasks > 0 ? Math.round((item.tambahanCount / maxMonthlyTasks) * 100) : 0;
      return `
        <tr>
          <td style="width: 72px; font-weight: bold; font-size: 8pt; padding: 2pt 4pt; border: 1px solid #cbd5e1;">${item.monthName}</td>
          <td style="padding: 2pt 6pt; border: 1px solid #cbd5e1; width: 65%;">
            <table style="width: 100%; border-collapse: collapse; margin: 0;">
              <tr>
                ${pokokPct > 0 ? `<td style="width: ${pokokPct}%; background: #1d4ed8; height: 9pt; font-size: 6pt; color: #ffffff;"></td>` : ''}
                ${tambahanPct > 0 ? `<td style="width: ${tambahanPct}%; background: #d97706; height: 9pt; font-size: 6pt; color: #ffffff;"></td>` : ''}
                <td style="background: #f1f5f9; height: 9pt;"></td>
              </tr>
            </table>
          </td>
          <td style="width: 85px; text-align: center; font-family: monospace; font-size: 8pt; padding: 2pt 4pt; border: 1px solid #cbd5e1;">
            ${item.tupoksiCount}P + ${item.tambahanCount}T = <b>${item.totalTasks}</b>
          </td>
          <td style="width: 50px; text-align: center; font-family: monospace; font-weight: bold; color: #15803d; font-size: 8pt; padding: 2pt 4pt; border: 1px solid #cbd5e1;">
            ${item.percentage}%
          </td>
        </tr>
      `;
    })
    .join('');

  const topCatRows =
    categoryBreakdown.length > 0
      ? categoryBreakdown
          .map(
            cat => `
          <tr>
            <td style="font-size: 8pt; padding: 2pt 5pt; border: 1px solid #cbd5e1;">${escapeXml(cat.label)}</td>
            <td style="width: 45%; padding: 2pt 6pt; border: 1px solid #cbd5e1;">
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <td style="width: ${Math.max(4, Math.round(cat.percentage))}%; background: ${cat.classification === 'pokok' ? '#1d4ed8' : '#d97706'}; height: 8pt;"></td>
                  <td style="background: #f1f5f9; height: 8pt;"></td>
                </tr>
              </table>
            </td>
            <td style="width: 75px; text-align: right; font-family: monospace; font-size: 8pt; padding: 2pt 5pt; border: 1px solid #cbd5e1;">
              <b>${cat.count}</b> (${cat.percentage}%)
            </td>
          </tr>
        `
          )
          .join('')
      : '';

  let serviceSpecialBlock = '';
  if (tuRecap && tuRecap.totalAllRecords > 0) {
    const maxTu = Math.max(
      1,
      tuRecap.suratMasukCount,
      tuRecap.suratKeluarCount,
      tuRecap.guruList.length,
      tuRecap.mutasiList.length,
      tuRecap.ppdbTotalCount
    );
    const tuBars = [
      { label: 'Surat Masuk', count: tuRecap.suratMasukCount, color: '#0284c7' },
      { label: 'Surat Keluar', count: tuRecap.suratKeluarCount, color: '#1d4ed8' },
      { label: 'Administrasi Guru / PTK', count: tuRecap.guruList.length, color: '#059669' },
      { label: 'Mutasi Siswa', count: tuRecap.mutasiList.length, color: '#d97706' },
      { label: 'Penerimaan Peserta Didik Baru (PPDB)', count: tuRecap.ppdbTotalCount, color: '#4f46e5' }
    ];
    serviceSpecialBlock = `
      <div style="font-weight: bold; font-size: 9pt; margin-top: 6pt; margin-bottom: 3pt; color: #0f172a;">
        Diagram Rekapitulasi Layanan Administrasi TU (${year}):
      </div>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 6pt;">
        ${tuBars
          .map(
            b => `
          <tr>
            <td style="width: 34%; font-size: 8pt; padding: 2pt 5pt; border: 1px solid #cbd5e1;">${b.label}</td>
            <td style="width: 52%; padding: 2pt 6pt; border: 1px solid #cbd5e1;">
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  ${b.count > 0 ? `<td style="width: ${Math.max(4, Math.round((b.count / maxTu) * 100))}%; background: ${b.color}; height: 8pt;"></td>` : ''}
                  <td style="background: #f1f5f9; height: 8pt;"></td>
                </tr>
              </table>
            </td>
            <td style="width: 14%; text-align: right; font-family: monospace; font-weight: bold; font-size: 8pt; padding: 2pt 5pt; border: 1px solid #cbd5e1;">${b.count} berkas</td>
          </tr>
        `
          )
          .join('')}
      </table>
    `;
  } else if (perpusMemberRecap && perpusMemberRecap.grandTotal > 0) {
    const maxMem = Math.max(
      1,
      perpusMemberRecap.totalGuru,
      perpusMemberRecap.totalStaff,
      perpusMemberRecap.siswaLaki,
      perpusMemberRecap.siswaPerempuan
    );
    const memBars = [
      { label: 'Pendidik / Guru', count: perpusMemberRecap.totalGuru, color: '#059669' },
      { label: 'Tenaga Kependidikan / Staff', count: perpusMemberRecap.totalStaff, color: '#d97706' },
      { label: 'Siswa Laki-laki', count: perpusMemberRecap.siswaLaki, color: '#0284c7' },
      { label: 'Siswa Perempuan', count: perpusMemberRecap.siswaPerempuan, color: '#db2777' }
    ];
    serviceSpecialBlock = `
      <div style="font-weight: bold; font-size: 9pt; margin-top: 6pt; margin-bottom: 3pt; color: #0f172a;">
        Diagram Komposisi Pemustaka Perpustakaan (${year} — Total ${perpusMemberRecap.grandTotal} Orang):
      </div>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 6pt;">
        ${memBars
          .map(
            b => `
          <tr>
            <td style="width: 34%; font-size: 8pt; padding: 2pt 5pt; border: 1px solid #cbd5e1;">${b.label}</td>
            <td style="width: 52%; padding: 2pt 6pt; border: 1px solid #cbd5e1;">
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  ${b.count > 0 ? `<td style="width: ${Math.max(4, Math.round((b.count / maxMem) * 100))}%; background: ${b.color}; height: 8pt;"></td>` : ''}
                  <td style="background: #f1f5f9; height: 8pt;"></td>
                </tr>
              </table>
            </td>
            <td style="width: 14%; text-align: right; font-family: monospace; font-weight: bold; font-size: 8pt; padding: 2pt 5pt; border: 1px solid #cbd5e1;">${b.count} org</td>
          </tr>
        `
          )
          .join('')}
      </table>
    `;
  }

  return `
    <div style="margin: 8pt 0; padding: 8pt; border: 1px solid #94a3b8; background: #f8fafc;">
      <div style="font-weight: bold; font-size: 9.5pt; color: #0f172a; margin-bottom: 4pt;">
        DIAGRAM VISUALISASI KINERJA TAHUNAN — ${escapeXml(roleTitle.toUpperCase())} (${year})
      </div>
      <div style="font-size: 8pt; color: #475569; margin-bottom: 5pt;">
        Legenda: <span style="color: #1d4ed8; font-weight: bold;">■ Tugas Pokok (${performance.totalTupoksi})</span> &nbsp;|&nbsp;
        <span style="color: #d97706; font-weight: bold;">■ Tugas Tambahan (${performance.totalTambahan})</span> &nbsp;|&nbsp;
        Rata-rata Ketuntasan: <b>${performance.averagePercentage.toFixed(1)}%</b> &nbsp;|&nbsp;
        Sarpras Baik: <b>${inventorySummary.baikItems}/${inventorySummary.totalItems}</b> item
      </div>
      <table style="width: 100%; border-collapse: collapse; background: #ffffff; margin-bottom: 6pt;">
        <thead>
          <tr style="background: #e2e8f0;">
            <th style="font-size: 8pt; padding: 3pt 4pt; border: 1px solid #cbd5e1; text-align: left;">Bulan</th>
            <th style="font-size: 8pt; padding: 3pt 6pt; border: 1px solid #cbd5e1; text-align: left;">Grafik Batang Realisasi Kegiatan</th>
            <th style="font-size: 8pt; padding: 3pt 4pt; border: 1px solid #cbd5e1; text-align: center;">Rincian</th>
            <th style="font-size: 8pt; padding: 3pt 4pt; border: 1px solid #cbd5e1; text-align: center;">Capaian</th>
          </tr>
        </thead>
        <tbody>
          ${monthlyBarRows}
        </tbody>
      </table>
      ${topCatRows ? `
        <div style="font-weight: bold; font-size: 8.5pt; margin-bottom: 3pt; color: #0f172a;">
          Diagram Distribusi Kategori Kegiatan Utama:
        </div>
        <table style="width: 100%; border-collapse: collapse; background: #ffffff;">
          <tbody>${topCatRows}</tbody>
        </table>
      ` : ''}
      ${serviceSpecialBlock}
    </div>
  `;
}

/**
 * Converts an SVG string to PNG bytes via browser offscreen Canvas (for .docx ImageRun embedding).
 */
export async function renderSvgStringToPngBytes(
  svgMarkup: string,
  targetWidth = 1680,
  targetHeight = 580
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  return new Promise(resolve => {
    try {
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetWidth, targetHeight);
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
          canvas.toBlob(
            blob => {
              URL.revokeObjectURL(url);
              if (!blob) {
                resolve(null);
                return;
              }
              blob.arrayBuffer().then(buf => resolve(new Uint8Array(buf))).catch(() => resolve(null));
            },
            'image/png',
            0.95
          );
        } catch {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}
