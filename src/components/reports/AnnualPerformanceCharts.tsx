import React, { useMemo, useState } from 'react';
import { BarChart3, PieChart, Activity, Layers } from 'lucide-react';
import { AnnualChartMetrics } from '../../utils/annualChartSvg';

interface AnnualPerformanceChartsProps {
  metrics: AnnualChartMetrics;
}

type ChartFocusMode = 'semua' | 'tren' | 'kategori' | 'layanan';

export const AnnualPerformanceCharts: React.FC<AnnualPerformanceChartsProps> = ({ metrics }) => {
  const [focusMode, setFocusMode] = useState<ChartFocusMode>('semua');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [hoveredBookMonthIdx, setHoveredBookMonthIdx] = useState<number | null>(null);

  const {
    role,
    roleTitle,
    year,
    performance,
    maxMonthlyTasks,
    maxMonthlyBooks,
    categoryBreakdown,
    inventorySummary,
    tuRecap,
    perpusMemberRecap
  } = metrics;

  const yAxisMax = useMemo(() => Math.max(4, Math.ceil(maxMonthlyTasks / 4) * 4), [maxMonthlyTasks]);
  const bookAxisMax = useMemo(() => Math.max(4, Math.ceil(maxMonthlyBooks / 4) * 4), [maxMonthlyBooks]);

  const activeHoverMonth =
    hoveredMonthIdx !== null ? performance.items[hoveredMonthIdx] || null : null;
  const activeHoverBookMonth =
    hoveredBookMonthIdx !== null ? performance.items[hoveredBookMonthIdx] || null : null;

  // Donut calculations for Pokok vs Tambahan
  const totalSplit = performance.totalTupoksi + performance.totalTambahan;
  const pokokSharePct = totalSplit > 0 ? Math.round((performance.totalTupoksi / totalSplit) * 100) : 0;
  const tambahanSharePct = totalSplit > 0 ? 100 - pokokSharePct : 0;
  const donutRadius = 48;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const pokokArc = totalSplit > 0 ? (performance.totalTupoksi / totalSplit) * donutCircumference : 0;
  const tambahanArc = totalSplit > 0 ? (performance.totalTambahan / totalSplit) * donutCircumference : 0;

  // Bar chart geometry
  const svgW = 640;
  const svgH = 248;
  const plotX = 42;
  const plotY = 22;
  const plotW = 582;
  const plotH = 182;
  const slotW = plotW / 12;
  const barW = 20;

  const trendPolylinePoints = useMemo(() => {
    return performance.items
      .map((item, idx) => {
        const cx = plotX + idx * slotW + slotW / 2;
        const pct = Math.min(100, Math.max(0, item.percentage));
        const y = plotY + plotH - (pct / 100) * plotH;
        return `${cx.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [performance.items, slotW]);

  const tuBars = useMemo(() => {
    if (!tuRecap) return [];
    const maxVal = Math.max(
      1,
      tuRecap.suratMasukCount,
      tuRecap.suratKeluarCount,
      tuRecap.guruList.length,
      tuRecap.mutasiList.length,
      tuRecap.ppdbTotalCount
    );
    return [
      { label: 'Surat Masuk', count: tuRecap.suratMasukCount, color: 'bg-sky-600', hex: '#0284c7', pct: (tuRecap.suratMasukCount / maxVal) * 100 },
      { label: 'Surat Keluar', count: tuRecap.suratKeluarCount, color: 'bg-blue-700', hex: '#1d4ed8', pct: (tuRecap.suratKeluarCount / maxVal) * 100 },
      { label: 'Administrasi Guru / PTK', count: tuRecap.guruList.length, color: 'bg-emerald-600', hex: '#059669', pct: (tuRecap.guruList.length / maxVal) * 100 },
      { label: 'Mutasi Siswa', count: tuRecap.mutasiList.length, color: 'bg-amber-600', hex: '#d97706', pct: (tuRecap.mutasiList.length / maxVal) * 100 },
      { label: 'Penerimaan Peserta Didik Baru', count: tuRecap.ppdbTotalCount, color: 'bg-indigo-600', hex: '#4f46e5', pct: (tuRecap.ppdbTotalCount / maxVal) * 100 }
    ];
  }, [tuRecap]);

  const perpusMemberBars = useMemo(() => {
    if (!perpusMemberRecap) return [];
    const maxVal = Math.max(
      1,
      perpusMemberRecap.totalGuru,
      perpusMemberRecap.totalStaff,
      perpusMemberRecap.siswaLaki,
      perpusMemberRecap.siswaPerempuan
    );
    return [
      { label: 'Guru / Pendidik', count: perpusMemberRecap.totalGuru, color: 'bg-emerald-600', pct: (perpusMemberRecap.totalGuru / maxVal) * 100 },
      { label: 'Staff / Tendik', count: perpusMemberRecap.totalStaff, color: 'bg-amber-600', pct: (perpusMemberRecap.totalStaff / maxVal) * 100 },
      { label: 'Siswa Laki-laki', count: perpusMemberRecap.siswaLaki, color: 'bg-sky-600', pct: (perpusMemberRecap.siswaLaki / maxVal) * 100 },
      { label: 'Siswa Perempuan', count: perpusMemberRecap.siswaPerempuan, color: 'bg-rose-600', pct: (perpusMemberRecap.siswaPerempuan / maxVal) * 100 }
    ];
  }, [perpusMemberRecap]);

  const inventoryBars = useMemo(() => {
    const total = Math.max(1, inventorySummary.totalItems);
    return [
      {
        label: 'Kondisi Baik',
        count: inventorySummary.baikItems,
        units: inventorySummary.baikUnits,
        pct: Math.round((inventorySummary.baikItems / total) * 100),
        barClass: 'bg-emerald-600'
      },
      {
        label: 'Rusak Ringan',
        count: inventorySummary.rusakRinganItems,
        units: inventorySummary.rusakRinganUnits,
        pct: Math.round((inventorySummary.rusakRinganItems / total) * 100),
        barClass: 'bg-amber-500'
      },
      {
        label: 'Rusak Berat',
        count: inventorySummary.rusakBeratItems,
        units: inventorySummary.rusakBeratUnits,
        pct: Math.round((inventorySummary.rusakBeratItems / total) * 100),
        barClass: 'bg-rose-600'
      }
    ];
  }, [inventorySummary]);

  const showTren = focusMode === 'semua' || focusMode === 'tren';
  const showKategori = focusMode === 'semua' || focusMode === 'kategori';
  const showLayanan = focusMode === 'semua' || focusMode === 'layanan';

  return (
    <section
      aria-label="Diagram Kinerja Tahunan"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
    >
      {/* Header + Segmented View Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0 mt-0.5">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              Diagram Visualisasi Kinerja Tahunan — {roleTitle}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tahun Anggaran {year} · {performance.totalTasks} agenda tercatat · Rata-rata ketuntasan{' '}
              <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                {performance.averagePercentage.toFixed(1)}%
              </span>
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg self-start lg:self-auto overflow-x-auto max-w-full">
          {(
            [
              { id: 'semua', label: 'Semua Diagram' },
              { id: 'tren', label: 'Tren 12 Bulan' },
              { id: 'kategori', label: 'Proporsi & Kategori' },
              { id: 'layanan', label: 'Sarpras & Layanan' }
            ] as { id: ChartFocusMode; label: string }[]
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFocusMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                focusMode === tab.id
                  ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 1: Main 12-Month Chart + Workload Donut */}
      {(showTren || showKategori) && (
        <div className={`grid grid-cols-1 ${showTren && showKategori ? 'lg:grid-cols-12' : ''} gap-5 items-stretch`}>
          {showTren && (
            <div className={`${showKategori ? 'lg:col-span-8' : ''} border border-slate-200 rounded-xl p-4 bg-slate-50/40 flex flex-col justify-between`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-blue-700" />
                    <span>Grafik Realisasi Tugas Pokok, Tugas Tambahan &amp; Tren Capaian (12 Bulan)</span>
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Arahkan kursor pada batang bulan untuk melihat rincian jumlah kegiatan dan persentase tuntas.
                  </p>
                </div>

                {/* Live Hover Readout */}
                <div className="text-[11px] font-mono tabular-nums text-slate-700 bg-white border border-slate-200 rounded-md px-2.5 py-1 min-h-[26px] flex items-center">
                  {activeHoverMonth ? (
                    <span>
                      <strong className="text-slate-900 font-sans">{activeHoverMonth.monthName}:</strong>{' '}
                      <span className="text-blue-700">{activeHoverMonth.tupoksiCount} Pokok</span> ·{' '}
                      <span className="text-amber-700">{activeHoverMonth.tambahanCount} Tambahan</span> ·{' '}
                      <span className="text-emerald-700 font-bold">{activeHoverMonth.percentage}% tuntas</span>
                    </span>
                  ) : (
                    <span className="text-slate-400 font-sans">Sorot batang bulan untuk detail</span>
                  )}
                </div>
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full min-w-[500px] h-auto select-none"
                  role="img"
                  aria-label={`Grafik batang 12 bulan kinerja ${roleTitle} tahun ${year}`}
                >
                  {/* Grid lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
                    const y = plotY + plotH - ratio * plotH;
                    const tickVal = Math.round(ratio * yAxisMax);
                    return (
                      <g key={ratio}>
                        <line
                          x1={plotX}
                          y1={y}
                          x2={plotX + plotW}
                          y2={y}
                          stroke={ratio === 0 ? '#cbd5e1' : '#e2e8f0'}
                          strokeWidth={1}
                          strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={plotX - 8}
                          y={y + 3.5}
                          textAnchor="end"
                          className="fill-slate-500 text-[10px] font-mono tabular-nums"
                        >
                          {tickVal}
                        </text>
                      </g>
                    );
                  })}

                  {/* Bars for each month */}
                  {performance.items.map((item, idx) => {
                    const cx = plotX + idx * slotW + slotW / 2;
                    const bx = cx - barW / 2;
                    const pokokH = (item.tupoksiCount / yAxisMax) * plotH;
                    const tambahanH = (item.tambahanCount / yAxisMax) * plotH;
                    const pokokY = plotY + plotH - pokokH;
                    const tambahanY = pokokY - tambahanH;
                    const isHovered = hoveredMonthIdx === idx;

                    return (
                      <g
                        key={item.monthIndex}
                        onMouseEnter={() => setHoveredMonthIdx(idx)}
                        onMouseLeave={() => setHoveredMonthIdx(prev => (prev === idx ? null : prev))}
                        className="cursor-pointer"
                      >
                        {/* Hover column highlight */}
                        <rect
                          x={plotX + idx * slotW + 2}
                          y={plotY}
                          width={slotW - 4}
                          height={plotH}
                          rx={4}
                          fill={isHovered ? '#e2e8f0' : 'transparent'}
                          opacity={isHovered ? 0.55 : 0}
                        />

                        {/* Empty slot baseline indicator */}
                        {item.totalTasks === 0 && (
                          <rect
                            x={bx}
                            y={plotY + plotH - 3}
                            width={barW}
                            height={3}
                            rx={1.5}
                            fill="#e2e8f0"
                          />
                        )}

                        {/* Tugas Pokok bar */}
                        {item.tupoksiCount > 0 && (
                          <rect
                            x={bx}
                            y={pokokY}
                            width={barW}
                            height={Math.max(2, pokokH)}
                            rx={2}
                            fill={isHovered ? '#1e40af' : '#1d4ed8'}
                          />
                        )}

                        {/* Tugas Tambahan bar stacked */}
                        {item.tambahanCount > 0 && (
                          <rect
                            x={bx}
                            y={tambahanY}
                            width={barW}
                            height={Math.max(2, tambahanH)}
                            rx={2}
                            fill={isHovered ? '#b45309' : '#d97706'}
                          />
                        )}

                        {/* Value above bar */}
                        {item.totalTasks > 0 && (
                          <text
                            x={cx}
                            y={Math.max(12, tambahanY - 5)}
                            textAnchor="middle"
                            className="fill-slate-800 text-[10px] font-mono font-bold tabular-nums"
                          >
                            {item.totalTasks}
                          </text>
                        )}

                        {/* Month label */}
                        <text
                          x={cx}
                          y={plotY + plotH + 16}
                          textAnchor="middle"
                          className={`text-[10.5px] font-sans ${
                            isHovered ? 'fill-slate-950 font-bold' : 'fill-slate-600 font-medium'
                          }`}
                        >
                          {item.monthName.slice(0, 3)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Completion % trend polyline */}
                  <polyline
                    fill="none"
                    stroke="#059669"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={trendPolylinePoints}
                    pointerEvents="none"
                  />
                  {performance.items.map((item, idx) => {
                    const cx = plotX + idx * slotW + slotW / 2;
                    const pct = Math.min(100, Math.max(0, item.percentage));
                    const cy = plotY + plotH - (pct / 100) * plotH;
                    const isHovered = hoveredMonthIdx === idx;
                    return (
                      <circle
                        key={`pt-${item.monthIndex}`}
                        cx={cx}
                        cy={cy}
                        r={isHovered ? 4.5 : 3}
                        fill="#ffffff"
                        stroke="#059669"
                        strokeWidth={isHovered ? 2.5 : 1.75}
                        pointerEvents="none"
                      />
                    );
                  })}
                </svg>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200 text-[11px] text-slate-600">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
                    <span>Tugas Pokok ({performance.totalTupoksi})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
                    <span>Tugas Tambahan ({performance.totalTambahan})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-0.5 bg-emerald-600 inline-block" />
                    <span>Tren % Ketuntasan (0–100%)</span>
                  </span>
                </div>
                <span className="font-mono text-[10.5px] text-slate-500 tabular-nums">
                  {performance.activeMonthsCount}/12 bulan aktif
                </span>
              </div>
            </div>
          )}

          {showKategori && (
            <div className={`${showTren ? 'lg:col-span-4' : ''} border border-slate-200 rounded-xl p-4 bg-slate-50/40 flex flex-col justify-between space-y-4`}>
              <div>
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <PieChart className="w-3.5 h-3.5 text-amber-600" />
                  <span>Proporsi Beban Kerja &amp; Ketuntasan</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Perbandingan volume Tugas Pokok, Tugas Tambahan, dan rasio penyelesaian.
                </p>
              </div>

              {/* Donut Chart */}
              <div className="flex items-center justify-center gap-5 py-1">
                <svg width="124" height="124" viewBox="0 0 124 124" className="shrink-0">
                  <circle
                    cx="62"
                    cy="62"
                    r={donutRadius}
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="14"
                  />
                  {pokokArc > 0 && (
                    <circle
                      cx="62"
                      cy="62"
                      r={donutRadius}
                      fill="none"
                      stroke="#1d4ed8"
                      strokeWidth="14"
                      strokeDasharray={`${pokokArc.toFixed(2)} ${donutCircumference.toFixed(2)}`}
                      transform="rotate(-90 62 62)"
                    />
                  )}
                  {tambahanArc > 0 && (
                    <circle
                      cx="62"
                      cy="62"
                      r={donutRadius}
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="14"
                      strokeDasharray={`${tambahanArc.toFixed(2)} ${donutCircumference.toFixed(2)}`}
                      strokeDashoffset={(-pokokArc).toFixed(2)}
                      transform="rotate(-90 62 62)"
                    />
                  )}
                  <text
                    x="62"
                    y="59"
                    textAnchor="middle"
                    className="fill-slate-900 text-lg font-bold font-mono tabular-nums"
                  >
                    {performance.averagePercentage.toFixed(0)}%
                  </text>
                  <text
                    x="62"
                    y="75"
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-semibold uppercase tracking-wider"
                  >
                    Tuntas
                  </text>
                </svg>

                <div className="space-y-2.5 text-xs min-w-0">
                  <div>
                    <div className="flex items-center gap-1.5 text-slate-600 text-[11px]">
                      <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 shrink-0" />
                      <span>Tugas Pokok</span>
                    </div>
                    <p className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                      {performance.totalTupoksi}{' '}
                      <span className="text-[11px] font-normal text-slate-500">({pokokSharePct}%)</span>
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5 text-slate-600 text-[11px]">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 shrink-0" />
                      <span>Tugas Tambahan</span>
                    </div>
                    <p className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                      {performance.totalTambahan}{' '}
                      <span className="text-[11px] font-normal text-slate-500">({tambahanSharePct}%)</span>
                    </p>
                  </div>

                  <div className="pt-1 border-t border-slate-200 text-[11px] text-slate-600 font-mono tabular-nums">
                    Selesai: <strong className="text-emerald-700">{performance.totalCompleted}</strong> / {performance.totalTasks}
                  </div>
                </div>
              </div>

              {/* Completion Progress Strip */}
              <div className="space-y-1.5 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">Rasio Penyelesaian Target Tahunan</span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {performance.averagePercentage.toFixed(1)}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, performance.averagePercentage))}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Row 2: Top Activity Categories + Service Specific & Inventory Condition Diagrams */}
      {(showKategori || showLayanan) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {showKategori && (
            <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-indigo-700" />
                  <span>Diagram Distribusi Kategori Kegiatan ({roleTitle})</span>
                </h4>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  Top {categoryBreakdown.length} kategori
                </span>
              </div>

              {categoryBreakdown.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Belum ada catatan kegiatan pada tahun {year}. Diagram kategori terisi otomatis saat jurnal harian dicatat.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {categoryBreakdown.map(cat => (
                    <div key={cat.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800 truncate">{cat.label}</span>
                        <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                          {cat.count} keg ({cat.percentage}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            cat.classification === 'pokok' ? 'bg-blue-700' : 'bg-amber-600'
                          }`}
                          style={{ width: `${Math.max(4, Math.min(100, cat.percentage))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {showLayanan && (
            <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h4 className="text-xs font-bold text-slate-900">
                  {role === 'TU' && tuRecap && tuRecap.totalAllRecords > 0
                    ? `Diagram Rekapitulasi Pembukuan Administrasi TU (${year})`
                    : role === 'PERPUS'
                      ? `Diagram Pertumbuhan Koleksi Buku & Pemustaka (${year})`
                      : `Diagram Kondisi Sarana & Prasarana (${roleTitle})`}
                </h4>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {role === 'TU' && tuRecap && tuRecap.totalAllRecords > 0
                    ? `${tuRecap.totalAllRecords} berkas`
                    : role === 'PERPUS'
                      ? `${performance.totalBooksCopiesAdded} eks masuk`
                      : `${inventorySummary.totalItems} aset (${inventorySummary.totalUnits} unit)`}
                </span>
              </div>

              {/* TU Specific Diagram */}
              {role === 'TU' && tuRecap && tuRecap.totalAllRecords > 0 ? (
                <div className="space-y-3">
                  <div className="space-y-2">
                    {tuBars.map(bar => (
                      <div key={bar.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-800">{bar.label}</span>
                          <span className="font-mono text-[11px] font-bold text-slate-900 tabular-nums">
                            {bar.count} berkas
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${bar.color}`}
                            style={{ width: `${bar.count > 0 ? Math.max(4, bar.pct) : 0}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600 font-mono tabular-nums">
                    <span>Sarpras TU Kondisi Baik</span>
                    <span className="font-bold text-emerald-700">
                      {inventorySummary.baikItems} / {inventorySummary.totalItems} jenis
                    </span>
                  </div>
                </div>
              ) : role === 'PERPUS' ? (
                /* PERPUS Specific Diagram: Monthly Book Additions Bar + Pemustaka Breakdown */
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1.5">
                      <span className="font-semibold">Penambahan Eksemplar Buku per Bulan</span>
                      <span className="font-mono tabular-nums">
                        {activeHoverBookMonth
                          ? `${activeHoverBookMonth.monthName}: +${activeHoverBookMonth.booksCopiesAdded} eks (${activeHoverBookMonth.booksJudulAdded} judul)`
                          : `Total: +${performance.totalBooksCopiesAdded} eks`}
                      </span>
                    </div>
                    <svg viewBox="0 0 420 105" className="w-full h-auto select-none">
                      <line x1="24" y1="80" x2="412" y2="80" stroke="#cbd5e1" strokeWidth="1" />
                      {performance.items.map((it, idx) => {
                        const slot = 388 / 12;
                        const cx = 24 + idx * slot + slot / 2;
                        const h = (it.booksCopiesAdded / bookAxisMax) * 64;
                        const y = 80 - h;
                        return (
                          <g
                            key={it.monthIndex}
                            onMouseEnter={() => setHoveredBookMonthIdx(idx)}
                            onMouseLeave={() => setHoveredBookMonthIdx(prev => (prev === idx ? null : prev))}
                            className="cursor-pointer"
                          >
                            <rect
                              x={cx - 8}
                              y={it.booksCopiesAdded > 0 ? y : 77}
                              width={16}
                              height={it.booksCopiesAdded > 0 ? Math.max(3, h) : 3}
                              rx={2}
                              fill={it.booksCopiesAdded > 0 ? '#059669' : '#e2e8f0'}
                            />
                            {it.booksCopiesAdded > 0 && (
                              <text
                                x={cx}
                                y={Math.max(10, y - 3)}
                                textAnchor="middle"
                                className="fill-slate-800 text-[8.5px] font-mono font-bold tabular-nums"
                              >
                                {it.booksCopiesAdded}
                              </text>
                            )}
                            <text
                              x={cx}
                              y={95}
                              textAnchor="middle"
                              className="fill-slate-500 text-[9px] font-sans"
                            >
                              {it.monthName.slice(0, 3)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {perpusMemberRecap && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                        <span>Komposisi Pemustaka Aktif</span>
                        <span className="font-mono tabular-nums">{perpusMemberRecap.grandTotal} orang</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                        {perpusMemberBars.map(mb => (
                          <div key={mb.label} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-600">{mb.label}</span>
                              <span className="font-mono font-bold text-slate-900 tabular-nums">{mb.count}</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${mb.color}`}
                                style={{ width: `${mb.count > 0 ? Math.max(5, mb.pct) : 0}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Inventory Condition Diagram (PENJAGA, SERVICE, LAB_IPA, or TU fallback) */
                <div className="space-y-3">
                  {inventorySummary.totalItems === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      Belum ada aset inventaris yang terdata untuk layanan {roleTitle}.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2.5">
                        {inventoryBars.map(bar => (
                          <div key={bar.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-800">{bar.label}</span>
                              <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                                {bar.count} jenis · {bar.units} unit ({bar.pct}%)
                              </span>
                            </div>
                            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${bar.barClass}`}
                                style={{ width: `${bar.count > 0 ? Math.max(4, bar.pct) : 0}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600 font-mono tabular-nums">
                        <span>Total Volume Unit Sarpras</span>
                        <span className="font-bold text-slate-900">{inventorySummary.totalUnits} unit terkelola</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

/**
 * Compact, print-safe SVG diagrams rendered inside PrintDocumentView (A4/F4 print & PDF).
 */
export const AnnualPrintDiagrams: React.FC<{ metrics: AnnualChartMetrics }> = ({ metrics }) => {
  const { performance, roleTitle, year, maxMonthlyTasks, categoryBreakdown, inventorySummary, tuRecap, perpusMemberRecap } = metrics;

  const yAxisMax = Math.max(4, Math.ceil(maxMonthlyTasks / 4) * 4);
  const svgW = 820;
  const svgH = 220;
  const plotX = 42;
  const plotY = 34;
  const plotW = 470;
  const plotH = 142;
  const slotW = plotW / 12;
  const barW = 14;

  const trendPts = performance.items
    .map((item, idx) => {
      const cx = plotX + idx * slotW + slotW / 2;
      const pct = Math.min(100, Math.max(0, item.percentage));
      const y = plotY + plotH - (pct / 100) * plotH;
      return `${cx.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const donutR = 34;
  const donutCirc = 2 * Math.PI * donutR;
  const totalSplit = performance.totalTupoksi + performance.totalTambahan;
  const pokokArc = totalSplit > 0 ? (performance.totalTupoksi / totalSplit) * donutCirc : 0;
  const tambahanArc = totalSplit > 0 ? (performance.totalTambahan / totalSplit) * donutCirc : 0;

  const rightBars = useMemo(() => {
    if (tuRecap && tuRecap.totalAllRecords > 0) {
      const maxTu = Math.max(
        1,
        tuRecap.suratMasukCount,
        tuRecap.suratKeluarCount,
        tuRecap.guruList.length,
        tuRecap.mutasiList.length,
        tuRecap.ppdbTotalCount
      );
      return [
        { label: 'Surat Masuk', val: tuRecap.suratMasukCount, pct: (tuRecap.suratMasukCount / maxTu) * 100, color: '#0284c7' },
        { label: 'Surat Keluar', val: tuRecap.suratKeluarCount, pct: (tuRecap.suratKeluarCount / maxTu) * 100, color: '#1d4ed8' },
        { label: 'Adm. Guru/PTK', val: tuRecap.guruList.length, pct: (tuRecap.guruList.length / maxTu) * 100, color: '#059669' },
        { label: 'Mutasi & PPDB', val: tuRecap.mutasiList.length + tuRecap.ppdbTotalCount, pct: ((tuRecap.mutasiList.length + tuRecap.ppdbTotalCount) / maxTu) * 100, color: '#d97706' }
      ];
    }
    if (perpusMemberRecap && perpusMemberRecap.grandTotal > 0) {
      const maxMem = Math.max(1, perpusMemberRecap.totalGuru, perpusMemberRecap.totalStaff, perpusMemberRecap.siswaLaki, perpusMemberRecap.siswaPerempuan);
      return [
        { label: 'Pemustaka Guru', val: perpusMemberRecap.totalGuru, pct: (perpusMemberRecap.totalGuru / maxMem) * 100, color: '#059669' },
        { label: 'Pemustaka Staff', val: perpusMemberRecap.totalStaff, pct: (perpusMemberRecap.totalStaff / maxMem) * 100, color: '#d97706' },
        { label: 'Siswa Laki-laki', val: perpusMemberRecap.siswaLaki, pct: (perpusMemberRecap.siswaLaki / maxMem) * 100, color: '#0284c7' },
        { label: 'Siswa Perempuan', val: perpusMemberRecap.siswaPerempuan, pct: (perpusMemberRecap.siswaPerempuan / maxMem) * 100, color: '#db2777' }
      ];
    }
    if (categoryBreakdown.length > 0) {
      return categoryBreakdown.slice(0, 4).map(c => ({
        label: c.label.length > 22 ? `${c.label.slice(0, 20)}..` : c.label,
        val: c.count,
        pct: c.percentage,
        color: c.classification === 'pokok' ? '#1d4ed8' : '#d97706'
      }));
    }
    const maxInv = Math.max(1, inventorySummary.totalItems);
    return [
      { label: 'Sarpras Baik', val: inventorySummary.baikItems, pct: (inventorySummary.baikItems / maxInv) * 100, color: '#059669' },
      { label: 'Rusak Ringan', val: inventorySummary.rusakRinganItems, pct: (inventorySummary.rusakRinganItems / maxInv) * 100, color: '#d97706' },
      { label: 'Rusak Berat', val: inventorySummary.rusakBeratItems, pct: (inventorySummary.rusakBeratItems / maxInv) * 100, color: '#dc2626' }
    ];
  }, [tuRecap, perpusMemberRecap, categoryBreakdown, inventorySummary]);

  return (
    <div className="my-2 border border-slate-300 rounded-md bg-white p-2 break-inside-avoid print:border-black">
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto block">
        <text x="8" y="16" fontSize="11" fontWeight="700" fill="#0f172a">
          DIAGRAM VISUALISASI KINERJA TAHUNAN — {roleTitle.toUpperCase()} ({year})
        </text>
        <line x1="8" y1="22" x2={svgW - 8} y2="22" stroke="#cbd5e1" strokeWidth="1" />

        {/* Left: 12-Month Stacked Bar + Trend Line */}
        {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
          const y = plotY + plotH - ratio * plotH;
          const val = Math.round(ratio * yAxisMax);
          return (
            <g key={ratio}>
              <line
                x1={plotX}
                y1={y}
                x2={plotX + plotW}
                y2={y}
                stroke={ratio === 0 ? '#94a3b8' : '#e2e8f0'}
                strokeWidth={1}
                strokeDasharray={ratio === 0 ? undefined : '2 2'}
              />
              <text x={plotX - 6} y={y + 3} textAnchor="end" fontSize="8.5" fontFamily="monospace" fill="#475569">
                {val}
              </text>
            </g>
          );
        })}

        {performance.items.map((item, idx) => {
          const cx = plotX + idx * slotW + slotW / 2;
          const bx = cx - barW / 2;
          const pokokH = (item.tupoksiCount / yAxisMax) * plotH;
          const tambahanH = (item.tambahanCount / yAxisMax) * plotH;
          const pokokY = plotY + plotH - pokokH;
          const tambahanY = pokokY - tambahanH;

          return (
            <g key={item.monthIndex}>
              {item.tupoksiCount > 0 && (
                <rect x={bx} y={pokokY} width={barW} height={Math.max(1.5, pokokH)} fill="#1d4ed8" rx="1" />
              )}
              {item.tambahanCount > 0 && (
                <rect x={bx} y={tambahanY} width={barW} height={Math.max(1.5, tambahanH)} fill="#d97706" rx="1" />
              )}
              {item.totalTasks > 0 && (
                <text
                  x={cx}
                  y={Math.max(plotY - 2, tambahanY - 3)}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#0f172a"
                >
                  {item.totalTasks}
                </text>
              )}
              <text x={cx} y={plotY + plotH + 12} textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#334155">
                {item.monthName.slice(0, 3)}
              </text>
            </g>
          );
        })}

        <polyline fill="none" stroke="#059669" strokeWidth="1.8" points={trendPts} />
        {performance.items.map((item, idx) => {
          const cx = plotX + idx * slotW + slotW / 2;
          const pct = Math.min(100, Math.max(0, item.percentage));
          const cy = plotY + plotH - (pct / 100) * plotH;
          return <circle key={`p-${item.monthIndex}`} cx={cx} cy={cy} r="2.4" fill="#ffffff" stroke="#059669" strokeWidth="1.4" />;
        })}

        {/* Legend */}
        <rect x={plotX} y={199} width="9" height="7" fill="#1d4ed8" rx="1" />
        <text x={plotX + 13} y={205} fontSize="8.5" fill="#1e293b">
          Tugas Pokok ({performance.totalTupoksi})
        </text>
        <rect x={plotX + 120} y={199} width="9" height="7" fill="#d97706" rx="1" />
        <text x={plotX + 133} y={205} fontSize="8.5" fill="#1e293b">
          Tugas Tambahan ({performance.totalTambahan})
        </text>
        <line x1={plotX + 255} y1={202.5} x2={plotX + 271} y2={202.5} stroke="#059669" strokeWidth="1.8" />
        <text x={plotX + 275} y={205} fontSize="8.5" fill="#1e293b">
          Tren % Capaian ({performance.averagePercentage.toFixed(1)}%)
        </text>

        {/* Divider */}
        <line x1="528" y1="28" x2="528" y2="210" stroke="#cbd5e1" strokeWidth="1" />

        {/* Right: Donut + Bars */}
        <circle cx="574" cy="72" r={donutR} fill="none" stroke="#e2e8f0" strokeWidth="10" />
        {pokokArc > 0 && (
          <circle
            cx="574"
            cy="72"
            r={donutR}
            fill="none"
            stroke="#1d4ed8"
            strokeWidth="10"
            strokeDasharray={`${pokokArc.toFixed(2)} ${donutCirc.toFixed(2)}`}
            transform="rotate(-90 574 72)"
          />
        )}
        {tambahanArc > 0 && (
          <circle
            cx="574"
            cy="72"
            r={donutR}
            fill="none"
            stroke="#d97706"
            strokeWidth="10"
            strokeDasharray={`${tambahanArc.toFixed(2)} ${donutCirc.toFixed(2)}`}
            strokeDashoffset={(-pokokArc).toFixed(2)}
            transform="rotate(-90 574 72)"
          />
        )}
        <text x="574" y="70" textAnchor="middle" fontSize="11" fontWeight="700" fontFamily="monospace" fill="#0f172a">
          {performance.averagePercentage.toFixed(0)}%
        </text>
        <text x="574" y="81" textAnchor="middle" fontSize="7" fill="#64748b">
          TUNTAS
        </text>

        <text x="622" y="54" fontSize="9" fontWeight="700" fill="#0f172a">
          PROPORSI BEBAN KERJA
        </text>
        <text x="622" y="69" fontSize="8.5" fill="#1d4ed8" fontWeight="600">
          Pokok: {performance.totalTupoksi} ({totalSplit > 0 ? Math.round((performance.totalTupoksi / totalSplit) * 100) : 0}%)
        </text>
        <text x="622" y="83" fontSize="8.5" fill="#b45309" fontWeight="600">
          Tambahan: {performance.totalTambahan} ({totalSplit > 0 ? Math.round((performance.totalTambahan / totalSplit) * 100) : 0}%)
        </text>
        <text x="622" y="97" fontSize="8" fill="#475569">
          Total {performance.totalCompleted}/{performance.totalTasks} agenda selesai
        </text>

        {/* Horizontal Breakdown */}
        {rightBars.map((rb, idx) => {
          const y = 122 + idx * 23;
          const barWidth = rb.val > 0 ? Math.max(6, (Math.min(100, rb.pct) / 100) * 265) : 0;
          return (
            <g key={rb.label}>
              <text x="542" y={y} fontSize="8.2" fontWeight="600" fill="#1e293b">
                {rb.label}
              </text>
              <text x="807" y={y} textAnchor="end" fontSize="8.2" fontWeight="700" fontFamily="monospace" fill="#0f172a">
                {rb.val}
              </text>
              <rect x="542" y={y + 4} width="265" height="5.5" rx="2.5" fill="#f1f5f9" />
              {barWidth > 0 && <rect x="542" y={y + 4} width={barWidth} height="5.5" rx="2.5" fill={rb.color} />}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
