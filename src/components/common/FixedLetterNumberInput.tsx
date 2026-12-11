import React from 'react';
import {
  FIXED_CLASSIFICATION_CODE,
  FIXED_SCHOOL_LETTER_NAME,
  ROMAN_MONTH_OPTIONS,
  formatFixedLetterNumber,
  getCurrentRunningYear,
  parseFixedLetterNumber
} from '../../utils/letterNumberHelper';
import { AlertCircle, Lock } from 'lucide-react';

interface FixedLetterNumberInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  label?: string;
  variant?: 'light' | 'dark';
  compact?: boolean;
  hideNotice?: boolean;
  emptyAgendaPlaceholder?: boolean;
  year?: number;
  urutLabel?: string;
  urutPlaceholder?: string;
}

export const FixedLetterNumberInput: React.FC<FixedLetterNumberInputProps> = ({
  value,
  onChange,
  label = 'Nomor Surat Resmi',
  variant = 'light',
  compact = false,
  hideNotice = false,
  emptyAgendaPlaceholder = false,
  year,
  urutLabel = 'No. Urut Agenda',
  urutPlaceholder = 'Mis. 001'
}) => {
  const runningYear = year && year >= 2000 ? year : getCurrentRunningYear();
  const parsed = parseFixedLetterNumber(value, runningYear);
  const formattedPreview = formatFixedLetterNumber(
    emptyAgendaPlaceholder ? '' : parsed.nomorUrut,
    parsed.bulanRomawi,
    runningYear
  );

  const handleUrutChange = (nextUrut: string) => {
    const sanitized = nextUrut.replace(/\//g, '');
    onChange(formatFixedLetterNumber(sanitized, parsed.bulanRomawi, runningYear));
  };

  const handleRomanChange = (nextRoman: string) => {
    onChange(
      formatFixedLetterNumber(
        emptyAgendaPlaceholder ? '' : parsed.nomorUrut,
        nextRoman,
        runningYear
      )
    );
  };

  const isDark = variant === 'dark';

  return (
    <div className="space-y-2">
      {label && (
        <label
          className={`block text-xs font-bold ${
            isDark ? 'text-slate-200' : 'text-slate-800'
          }`}
        >
          {label}
        </label>
      )}

      {!hideNotice && (
        <div
          className={`rounded-xl border p-2.5 text-[11px] leading-relaxed flex items-start gap-2 ${
            isDark
              ? 'bg-amber-950/40 border-amber-500/40 text-amber-100'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <AlertCircle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              isDark ? 'text-amber-300' : 'text-amber-700'
            }`}
          />
          <div className="space-y-1 min-w-0">
            <p className="font-bold">
              Perhatian untuk seluruh petugas administrasi:
            </p>
            <p>
              Format penomoran surat bersifat tetap:{' '}
              <span className="font-mono font-bold break-all">
                421.3/&nbsp;&nbsp;&nbsp;/SMPN SATU ATAP TELUK/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/{runningYear}
              </span>
              . Dilarang mengubah kode klasifikasi maupun nama sekolah. Petugas hanya
              mengisi nomor urut agenda dan bulan dalam angka Romawi, sedangkan
              bagian tahun disesuaikan dengan tahun berjalan.
            </p>
          </div>
        </div>
      )}

      {/* Segmented Fixed-Format Control */}
      <div
        className={`rounded-xl border p-2.5 space-y-2 ${
          isDark
            ? 'bg-slate-800/80 border-slate-700'
            : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div
          className={`grid gap-1.5 ${
            compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-5'
          } items-end`}
        >
          {/* 1. Kode Klasifikasi (Locked) */}
          <div className="space-y-1">
            <span
              className={`flex items-center gap-1 text-[10px] font-semibold ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              <Lock className="w-2.5 h-2.5" />
              <span>Klasifikasi (Tetap)</span>
            </span>
            <input
              type="text"
              readOnly
              tabIndex={-1}
              value={FIXED_CLASSIFICATION_CODE}
              aria-label="Kode klasifikasi surat tetap"
              className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-xs font-bold select-none cursor-not-allowed ${
                isDark
                  ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                  : 'bg-slate-200/70 border-slate-300 text-slate-700'
              }`}
            />
          </div>

          {/* 2. Nomor Urut Agenda (Editable) */}
          <div className="space-y-1">
            <label
              className={`block text-[10px] font-bold ${
                isDark ? 'text-sky-300' : 'text-sky-800'
              }`}
            >
              {urutLabel}
            </label>
            <input
              type="text"
              value={emptyAgendaPlaceholder ? '' : parsed.nomorUrut}
              disabled={emptyAgendaPlaceholder}
              onChange={e => handleUrutChange(e.target.value)}
              placeholder={emptyAgendaPlaceholder ? 'Kosong' : urutPlaceholder}
              className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-sky-500 ${
                emptyAgendaPlaceholder
                  ? isDark
                    ? 'bg-slate-900/50 border-slate-700 text-slate-500 cursor-not-allowed'
                    : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                  : isDark
                  ? 'bg-slate-900 border-sky-500/60 text-white placeholder:text-slate-500'
                  : 'bg-white border-sky-400 text-slate-900 placeholder:text-slate-400'
              }`}
            />
          </div>

          {/* 3. Nama Sekolah (Locked) */}
          <div className={compact ? 'sm:col-span-2 space-y-1' : 'sm:col-span-1 space-y-1'}>
            <span
              className={`flex items-center gap-1 text-[10px] font-semibold ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              <Lock className="w-2.5 h-2.5" />
              <span>Nama Sekolah (Tetap)</span>
            </span>
            <input
              type="text"
              readOnly
              tabIndex={-1}
              value={FIXED_SCHOOL_LETTER_NAME}
              aria-label="Nama sekolah tetap pada nomor surat"
              className={`w-full px-2 py-1.5 rounded-lg border font-mono text-[11px] font-bold select-none cursor-not-allowed ${
                isDark
                  ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                  : 'bg-slate-200/70 border-slate-300 text-slate-700'
              }`}
            />
          </div>

          {/* 4. Bulan Romawi (Editable) */}
          <div className="space-y-1">
            <label
              className={`block text-[10px] font-bold ${
                isDark ? 'text-sky-300' : 'text-sky-800'
              }`}
            >
              Bulan (Romawi)
            </label>
            <select
              value={parsed.bulanRomawi}
              onChange={e => handleRomanChange(e.target.value)}
              className={`w-full px-2 py-1.5 rounded-lg border font-mono text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-sky-500 cursor-pointer ${
                isDark
                  ? 'bg-slate-900 border-sky-500/60 text-white'
                  : 'bg-white border-sky-400 text-slate-900'
              }`}
            >
              <option value="">Kosong (      )</option>
              {ROMAN_MONTH_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Tahun Berjalan (Auto-synced / Locked) */}
          <div className="space-y-1">
            <span
              className={`flex items-center gap-1 text-[10px] font-semibold ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              <Lock className="w-2.5 h-2.5" />
              <span>Tahun Berjalan</span>
            </span>
            <input
              type="text"
              readOnly
              tabIndex={-1}
              value={String(runningYear)}
              aria-label="Tahun berjalan otomatis pada nomor surat"
              className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-xs font-bold tabular-nums select-none cursor-not-allowed ${
                isDark
                  ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                  : 'bg-slate-200/70 border-slate-300 text-slate-700'
              }`}
            />
          </div>
        </div>

        {/* Live Monospace Output */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t text-[11px] ${
            isDark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-700'
          }`}
        >
          <span>Format Tercetak:</span>
          <code
            className={`px-2 py-0.5 rounded font-mono font-bold whitespace-pre ${
              isDark ? 'bg-slate-900 text-amber-300' : 'bg-white border border-slate-200 text-slate-900'
            }`}
          >
            {formattedPreview}
          </code>
        </div>
      </div>
    </div>
  );
};
