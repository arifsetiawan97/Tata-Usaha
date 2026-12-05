import React from 'react';
import { useApp } from '../../context/AppContext';
import {
  PrintPaperSize,
  PrintOrientation,
  PrintLayoutMode,
  PrintMarginPreset,
  PrintDensityPreset,
  RoleType
} from '../../types';
import { Printer, X, RotateCcw, Check, FileText, Layers, SlidersHorizontal } from 'lucide-react';

const ROLE_LABELS: Record<RoleType, string> = {
  TU: 'Tata Usaha (TU)',
  PENJAGA: 'Penjaga Sekolah',
  SERVICE: 'Layanan Kebersihan (Service)',
  PERPUS: 'Layanan Perpustakaan',
  LAB_IPA: 'Laboratorium IPA'
};

export const PrintSettingsModal: React.FC = () => {
  const {
    currentRole,
    printSettings,
    updatePrintSettings,
    resetPrintSettings,
    isPrintSettingsOpen,
    setIsPrintSettingsOpen
  } = useApp();

  if (!isPrintSettingsOpen) return null;

  const activeRoleLabel = currentRole ? ROLE_LABELS[currentRole] : 'Semua Layanan Operator';

  const paperOptions: Array<{ id: PrintPaperSize; label: string; sub: string }> = [
    { id: 'A4', label: 'Kertas A4', sub: '210 × 297 mm' },
    { id: 'F4', label: 'F4 / Folio Full', sub: '215 × 330 mm' }
  ];

  const orientationOptions: Array<{ id: PrintOrientation; label: string }> = [
    { id: 'portrait', label: 'Potret (Tegak)' },
    { id: 'landscape', label: 'Lanskap (Mendatar)' }
  ];

  const layoutOptions: Array<{ id: PrintLayoutMode; label: string; desc: string }> = [
    {
      id: 'compact',
      label: 'Padat & Terisi Penuh',
      desc: 'Mengalir berkesinambungan dari atas hingga penuh tanpa ruang kosong.'
    },
    {
      id: 'segmented',
      label: 'Per Lembar Terpisah (Full Kertas)',
      desc: 'Setiap lembar dipaginasi padat mengisi penuh halaman tanpa lembar kosong.'
    }
  ];

  const marginOptions: Array<{ id: PrintMarginPreset; label: string; sub: string }> = [
    { id: 'full_kertas', label: 'Full Kertas', sub: 'Margin 6–8 mm' },
    { id: 'standar_dinas', label: 'Standar Dinas', sub: 'Margin 10–12 mm' }
  ];

  const densityOptions: Array<{ id: PrintDensityPreset; label: string; sub: string }> = [
    { id: 'padat', label: 'Padat (Terisi Penuh)', sub: 'Muat lebih banyak baris' },
    { id: 'standar', label: 'Standar Renggang', sub: 'Spasi tabel normal' }
  ];

  const fontScales = [90, 95, 100, 105];

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4"
      onClick={() => setIsPrintSettingsOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-settings-modal-title"
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2
                id="print-settings-modal-title"
                className="text-sm font-bold text-white truncate"
              >
                Pengaturan Cetak Dokumen Resmi
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Aktif untuk layanan: <strong className="text-white">{activeRoleLabel}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsPrintSettingsOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Tutup pengaturan cetak"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* 1. Mode Tata Letak Cetak */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-slate-900">
              <Layers className="w-3.5 h-3.5 text-indigo-600" />
              <span>1. Format Tata Letak Halaman Cetak</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {layoutOptions.map(opt => {
                const active = printSettings.layoutMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updatePrintSettings({ layoutMode: opt.id })}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs">{opt.label}</span>
                      {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    </div>
                    <p className={`text-[11px] mt-1 leading-snug ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Ukuran Kertas & Orientasi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block font-bold text-slate-900">2. Ukuran Kertas Cetak</label>
              <div className="grid grid-cols-2 gap-2">
                {paperOptions.map(opt => {
                  const active = printSettings.paperSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePrintSettings({ paperSize: opt.id })}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-sky-50 border-sky-600 text-sky-950 ring-1 ring-sky-600'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="font-bold block">{opt.label}</span>
                      <span className="text-[10.5px] font-mono tabular-nums text-slate-500">
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block font-bold text-slate-900">3. Orientasi Halaman</label>
              <div className="grid grid-cols-2 gap-2">
                {orientationOptions.map(opt => {
                  const active = printSettings.orientation === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePrintSettings({ orientation: opt.id })}
                      className={`p-2.5 rounded-xl border text-center font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-sky-50 border-sky-600 text-sky-950 ring-1 ring-sky-600'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Margin, Kepadatan, Skala Font */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <label className="block font-bold text-slate-900">Margin Halaman</label>
              <div className="space-y-1.5">
                {marginOptions.map(opt => {
                  const active = printSettings.marginPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePrintSettings({ marginPreset: opt.id })}
                      className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="font-semibold">{opt.label}</span>
                      <span className={`text-[10px] font-mono tabular-nums ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-slate-900">Kepadatan Baris</label>
              <div className="space-y-1.5">
                {densityOptions.map(opt => {
                  const active = printSettings.density === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePrintSettings({ density: opt.id })}
                      className={`w-full px-3 py-2 rounded-xl border text-left cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="font-semibold block">{opt.label}</span>
                      <span className={`text-[10px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-slate-900">Ukuran Huruf Cetak</label>
              <div className="grid grid-cols-2 gap-1.5">
                {fontScales.map(scale => {
                  const active = (printSettings.fontScale || 95) === scale;
                  return (
                    <button
                      key={scale}
                      type="button"
                      onClick={() => updatePrintSettings({ fontScale: scale })}
                      className={`py-2 px-2.5 rounded-xl border font-mono tabular-nums font-bold cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {scale}%
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-slate-500">
                95% disarankan untuk hasil penuh dan hemat halaman.
              </p>
            </div>
          </div>

          {/* 4. Elemen Dokumen Resmi */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-slate-900">
              <FileText className="w-3.5 h-3.5 text-sky-600" />
              <span>4. Kelengkapan Naskah Resmi</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printSettings.showKopSurat}
                  onChange={e => updatePrintSettings({ showKopSurat: e.target.checked })}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="font-semibold text-slate-800">Tampilkan Kop Surat Sekolah</span>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printSettings.showApprovalSheet}
                  onChange={e => updatePrintSettings({ showApprovalSheet: e.target.checked })}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="font-semibold text-slate-800">Tampilkan Lembar Pengesahan</span>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printSettings.showSignatures}
                  onChange={e => updatePrintSettings({ showSignatures: e.target.checked })}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="font-semibold text-slate-800">Sertakan Kolom Tanda Tangan</span>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printSettings.repeatKopOnAttachments}
                  onChange={e => updatePrintSettings({ repeatKopOnAttachments: e.target.checked })}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="font-semibold text-slate-800">Ulang Kop Penuh di Tiap Lembar Lampiran</span>
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] font-mono tabular-nums text-slate-600">
            {printSettings.paperSize} ·{' '}
            {printSettings.orientation === 'portrait' ? 'Potret' : 'Lanskap'} ·{' '}
            {printSettings.layoutMode === 'compact' ? 'Padat Penuh' : 'Per Lembar Penuh'} ·{' '}
            {printSettings.fontScale}%
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => resetPrintSettings()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPrintSettingsOpen(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-amber-300" />
              <span>Terapkan &amp; Tutup</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
