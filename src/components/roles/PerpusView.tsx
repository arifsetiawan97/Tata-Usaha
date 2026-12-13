import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { DailyTaskModal, JenisSuratChoice } from '../reports/DailyTaskModal';
import { TaskLog } from '../../types';
import { TaskPresetItem } from '../../data/taskPresets';
import {
  isExternalOrOtherTask,
  formatIndonesianDate,
  isTaskInMonth,
  getLocalTodayStr,
  FULL_INDO_MONTH_NAMES,
  isIzinOrSakitLetterKind,
  isStructuredOfficialLetterKind,
  isLetterKindWithoutNumber,
  getOfficialLetterCardLabels
} from '../../utils/taskClassification';
import {
  BookOpen,
  Plus,
  Clock,
  MapPin,
  Calendar,
  Trash2,
  Edit,
  Tag,
  ZoomIn,
  X,
  Briefcase,
  ArrowLeftRight,
  FileSignature,
  CheckCircle2
} from 'lucide-react';

export const PerpusView: React.FC = () => {
  const {
    tasks,
    tuAdminRecords,
    deleteTask,
    deleteMultipleTasks,
    setRoleSubTab
  } = useApp();
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState<boolean>(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [modalInitialMode, setModalInitialMode] = useState<'template' | 'manual'>('manual');
  const [selectedPreset, setSelectedPreset] = useState<TaskPresetItem | null>(null);
  const [modalInitialJenisSurat, setModalInitialJenisSurat] = useState<JenisSuratChoice>('');
  const [editingTask, setEditingTask] = useState<TaskLog | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const todayStr = getLocalTodayStr();
  const currentCalendarMonth = Number(todayStr.split('-')[1]) || (new Date().getMonth() + 1);
  const currentCalendarYear = Number(todayStr.split('-')[0]) || new Date().getFullYear();
  const [journalMonth, setJournalMonth] = useState<number>(currentCalendarMonth);
  const [journalYear, setJournalYear] = useState<number>(currentCalendarYear);
  const [showAllMonths, setShowAllMonths] = useState<boolean>(false);

  const allPerpusTasks = tasks.filter(t => t.role === 'PERPUS');
  const perpusTasks = showAllMonths
    ? allPerpusTasks
    : allPerpusTasks.filter(t => isTaskInMonth(t.date, journalMonth, journalYear));

  const filteredTasks = perpusTasks;

  useEffect(() => {
    setSelectedTaskIds([]);
  }, [journalMonth, journalYear, showAllMonths]);

  const allFilteredSelected =
    filteredTasks.length > 0 && filteredTasks.every(t => selectedTaskIds.includes(t.id));

  const handleToggleSelectAllTasks = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredTasks.map(t => t.id));
      setSelectedTaskIds(prev => prev.filter(id => !filteredSet.has(id)));
    } else {
      setSelectedTaskIds(prev => Array.from(new Set([...prev, ...filteredTasks.map(t => t.id)])));
    }
  };

  const handleToggleSelectTask = (id: string) => {
    setSelectedTaskIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDelete = () => {
    if (selectedTaskIds.length === 0) return;
    deleteMultipleTasks(selectedTaskIds);
    setSelectedTaskIds([]);
    setIsBulkDeleteModalOpen(false);
  };

  const completedTasks = perpusTasks.filter(t => t.status === 'selesai').length;
  const inProgressTasks = perpusTasks.filter(t => t.status === 'dalam_proses').length;

  const handleEdit = (task: TaskLog) => {
    setEditingTask(task);
    setSelectedPreset(null);
    setModalInitialJenisSurat('');
    setModalInitialMode('manual');
    setIsTaskModalOpen(true);
  };

  const handleAddNewWithMode = (mode: 'template' | 'manual') => {
    setEditingTask(null);
    setSelectedPreset(null);
    setModalInitialJenisSurat('');
    setModalInitialMode(mode);
    setIsTaskModalOpen(true);
  };

  const handleOpenSuratKeluar = () => {
    setEditingTask(null);
    setSelectedPreset(null);
    setModalInitialJenisSurat('Surat Keluar');
    setModalInitialMode('manual');
    setIsTaskModalOpen(true);
  };

  const handleOpenTugasLainnya = () => {
    setEditingTask(null);
    setModalInitialJenisSurat('');
    setSelectedPreset({
      category: 'dinas_luar',
      title: '',
      description: '',
      location: '',
      volumeUnit: '',
      timeStart: '',
      timeEnd: '',
      notes: '',
    });
    setModalInitialMode('manual');
    setIsTaskModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Action Buttons Bar: Tambah Tugas Harian, Surat Keluar & Tugas Lainnya / Dinas Luar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-gradient-to-r from-slate-900 via-purple-950 to-indigo-950 text-white rounded-xl shadow-sm">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-purple-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-bold">
            Input Jurnal Tugas Harian Perpustakaan
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleAddNewWithMode('manual')}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-purple-600 hover:bg-purple-500 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Catat jurnal tugas harian perpustakaan"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Tugas Harian</span>
          </button>

          <button
            type="button"
            onClick={handleOpenSuratKeluar}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-indigo-500 hover:bg-indigo-400 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Buat surat keluar pada jurnal harian dan masukkan otomatis ke pencatatan surat masuk & surat keluar TU"
          >
            <FileSignature className="w-4 h-4" />
            <span>+ Surat Keluar</span>
          </button>

          <button
            type="button"
            onClick={() => setRoleSubTab('PERPUS', 'surat_agenda')}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Terima rekap surat keluar, administrasi guru, mutasi & PPDB dari TU ke Jurnal atau kirim catatan surat Anda ke TU"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>Kirim/Terima Data TU</span>
          </button>

          <button
            type="button"
            onClick={handleOpenTugasLainnya}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Catat Tugas Lainnya / Dinas Luar pada tanggal tertentu (mis. 25, 26) atau minggu ke-1..5"
          >
            <Briefcase className="w-4 h-4" />
            <span>Tugas Lainnya / Dinas Luar</span>
          </button>
        </div>
      </div>

      {/* Catatan Tugas Harian */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-2">
            {filteredTasks.length > 0 && (
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={handleToggleSelectAllTasks}
                className="w-4 h-4 rounded text-purple-600 border-slate-300 focus:ring-purple-500 cursor-pointer"
                title="Pilih semua catatan tugas harian"
              />
            )}
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Catatan Tugas Harian ({filteredTasks.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                {showAllMonths
                  ? `Menampilkan seluruh arsip (${allPerpusTasks.length} tugas)`
                  : `Periode Aktif: ${FULL_INDO_MONTH_NAMES[journalMonth - 1]} ${journalYear} · ${completedTasks} selesai · ${inProgressTasks} dalam proses`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select
              value={journalMonth}
              disabled={showAllMonths}
              onChange={(e) => setJournalMonth(Number(e.target.value))}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800 disabled:opacity-50"
            >
              {FULL_INDO_MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx + 1}>{name}</option>
              ))}
            </select>
            <select
              value={journalYear}
              disabled={showAllMonths}
              onChange={(e) => setJournalYear(Number(e.target.value))}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800 disabled:opacity-50"
            >
              {[currentCalendarYear - 1, currentCalendarYear, currentCalendarYear + 1].map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            {(journalMonth !== currentCalendarMonth || journalYear !== currentCalendarYear || showAllMonths) && (
              <button
                type="button"
                onClick={() => {
                  setShowAllMonths(false);
                  setJournalMonth(currentCalendarMonth);
                  setJournalYear(currentCalendarYear);
                }}
                className="px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-lg font-bold cursor-pointer"
              >
                Bulan Ini
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAllMonths(prev => !prev)}
              className={`px-2.5 py-1.5 rounded-lg font-semibold border cursor-pointer transition-colors ${
                showAllMonths
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {showAllMonths ? 'Kembali ke Bulan Aktif' : 'Arsip Semua'}
            </button>
          </div>
        </div>

        {/* Bulk Selection Action Bar */}
        {selectedTaskIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-rose-50 border border-rose-200 rounded-xl animate-fadeIn">
            <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
              <span className="w-2 h-2 rounded-full bg-rose-600"></span>
              <span>{selectedTaskIds.length} catatan tugas harian dipilih</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsBulkDeleteModalOpen(true)}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Pilihan ({selectedTaskIds.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedTaskIds([])}
                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                Batal Pilihan
              </button>
            </div>
          </div>
        )}

        {filteredTasks.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center border border-slate-200">
            <BookOpen className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-700">
              {showAllMonths
                ? 'Belum ada catatan tugas harian perpustakaan'
                : `Belum ada catatan tugas harian perpustakaan bulan ${FULL_INDO_MONTH_NAMES[journalMonth - 1]} ${journalYear}`}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {!showAllMonths && allPerpusTasks.length > 0
                ? 'Memulai bulan baru — catatan bulan sebelumnya tetap tersimpan aman di Laporan Bulanan & Pusat Cetak.'
                : 'Catat kegiatan harian perpustakaan beserta lokasi, jenis surat, dan penerima surat / pelaksana.'}
            </p>
            <button
              type="button"
              onClick={() => handleAddNewWithMode('manual')}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-purple-600 text-white font-semibold text-xs rounded-lg hover:bg-purple-700 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Tugas Harian</span>
            </button>
          </div>
        ) : (
          filteredTasks.map(task => {
            const isSelected = selectedTaskIds.includes(task.id);
            return (
              <div
                key={task.id}
                className={`rounded-xl p-4 sm:p-5 border transition-all shadow-2xs hover:shadow-xs flex flex-col md:flex-row md:items-start justify-between gap-4 ${
                  isSelected ? 'bg-purple-50/60 border-purple-400 ring-1 ring-purple-400' : 'bg-white border-slate-200 hover:border-purple-300'
                }`}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleToggleSelectTask(task.id)}
                    className="mt-1 w-4 h-4 rounded text-purple-600 border-slate-300 focus:ring-purple-500 cursor-pointer shrink-0"
                    title="Pilih tugas ini"
                  />
                  {isExternalOrOtherTask(task.category) ? (
                    isIzinOrSakitLetterKind(task.jenisSurat) ? (
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-amber-900 flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-amber-700" />
                            <span>{formatIndonesianDate(task.date)}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold text-[11px]">
                            {task.jenisSurat}
                          </span>
                          {isLetterKindWithoutNumber(task.jenisSurat) && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-medium text-[10px]">
                              Tanpa No. Surat
                            </span>
                          )}
                        </div>
                        <div className="space-y-0.5 text-xs text-slate-700">
                          {!isLetterKindWithoutNumber(task.jenisSurat) && task.nomorSurat && (
                            <p><span className="font-semibold text-slate-900">Nomor Surat:</span> <span className="font-mono font-bold text-indigo-900">{task.nomorSurat}</span></p>
                          )}
                          {task.tanggalSurat && (
                            <p><span className="font-semibold text-slate-900">Tanggal Surat:</span> {formatIndonesianDate(task.tanggalSurat)}</p>
                          )}
                          <p><span className="font-semibold text-slate-900">{task.jenisSurat === 'Surat Izin Orang Tua' ? 'Petugas / Pencatat:' : 'Pembuat Surat:'}</span> {task.petugas || '-'}</p>
                          <p><span className="font-semibold text-slate-900">{task.jenisSurat === 'Surat Izin Orang Tua' ? 'Siswa / Orang Tua:' : 'Penerima Surat:'}</span> {task.penerimaSurat || '-'}</p>
                          <p><span className="font-semibold text-slate-900">Keterangan:</span> {task.notes || task.description || '-'}</p>
                        </div>
                      </div>
                    ) : isStructuredOfficialLetterKind(task.jenisSurat) ? (
                      (() => {
                        const labels = getOfficialLetterCardLabels(task.jenisSurat);
                        return (
                          <div className="space-y-1.5 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-amber-900 flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-amber-700" />
                                <span>{formatIndonesianDate(task.date)}</span>
                              </span>
                              <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold text-[11px]">
                                {task.jenisSurat}
                              </span>
                            </div>
                            <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                              {task.title}
                            </h3>
                            <div className="space-y-0.5 text-xs text-slate-700">
                              {task.nomorSurat && (
                                <p><span className="font-semibold text-slate-900">{labels.numberLabel}:</span> <span className="font-mono font-bold text-indigo-900">{task.nomorSurat}</span></p>
                              )}
                              {task.tanggalSurat && (
                                <p><span className="font-semibold text-slate-900">Tanggal Surat:</span> {formatIndonesianDate(task.tanggalSurat)}</p>
                              )}
                              <p><span className="font-semibold text-slate-900">Pembuat Surat:</span> {task.petugas || '-'}</p>
                              <p><span className="font-semibold text-slate-900">{labels.recipientLabel}:</span> {task.penerimaSurat || '-'}</p>
                              <p><span className="font-semibold text-slate-900">{labels.locationLabel}:</span> {task.location || '-'}</p>
                              {task.notes && (
                                <p><span className="font-semibold text-slate-900">Keterangan:</span> {task.notes}</p>
                              )}
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                        <span className="font-semibold text-amber-900 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-amber-700" />
                          <span>{formatIndonesianDate(task.date)}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-800 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-amber-700" />
                          <span>Lokasi: {task.location || '-'}</span>
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                        {task.title}
                      </h3>
                      {(task.jenisSurat || (!isLetterKindWithoutNumber(task.jenisSurat) && task.nomorSurat) || task.tanggalSurat || task.penerimaSurat) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {task.jenisSurat && (
                            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold">
                              {task.jenisSurat}
                            </span>
                          )}
                          {!isLetterKindWithoutNumber(task.jenisSurat) && task.nomorSurat && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-900 border border-slate-300 font-mono font-bold">
                              No: {task.nomorSurat}
                            </span>
                          )}
                          {task.tanggalSurat && (
                            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200 font-semibold">
                              Tgl Surat: {formatIndonesianDate(task.tanggalSurat)}
                            </span>
                          )}
                          {task.penerimaSurat && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-200 font-semibold">
                              Penerima Surat: <span className="font-bold">{task.penerimaSurat}</span>
                            </span>
                          )}
                        </div>
                      )}
                      {task.petugas && (
                        <p className="text-[11px] font-medium text-amber-900">
                          Pelaksana / Pembuat Surat: <span className="font-bold">{task.petugas}</span>
                        </p>
                      )}
                      {task.notes && (
                        <p className="text-[11px] text-slate-600">
                          Keterangan: {task.notes}
                        </p>
                      )}
                    </div>
                    )
                  ) : isIzinOrSakitLetterKind(task.jenisSurat) ? (
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-purple-900 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-purple-600" />
                          <span>{task.date}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold text-[11px]">
                          {task.jenisSurat}
                        </span>
                        {isLetterKindWithoutNumber(task.jenisSurat) && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-medium text-[10px]">
                            Tanpa No. Surat
                          </span>
                        )}
                        <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                          task.status === 'selesai'
                            ? 'bg-emerald-100 text-emerald-800'
                            : task.status === 'dalam_proses'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}>
                          {task.status === 'selesai' ? '✓ Selesai 100%' : task.status === 'dalam_proses' ? '⏳ Dalam Proses' : '⚠️ Tindak Lanjut'}
                        </span>
                      </div>
                      <div className="space-y-0.5 text-xs text-slate-700">
                        {!isLetterKindWithoutNumber(task.jenisSurat) && task.nomorSurat && (
                          <p><span className="font-semibold text-slate-900">Nomor Surat:</span> <span className="font-mono font-bold text-indigo-900">{task.nomorSurat}</span></p>
                        )}
                        {task.tanggalSurat && (
                          <p><span className="font-semibold text-slate-900">Tanggal Surat:</span> {formatIndonesianDate(task.tanggalSurat)}</p>
                        )}
                        <p><span className="font-semibold text-slate-900">{task.jenisSurat === 'Surat Izin Orang Tua' ? 'Petugas / Pencatat:' : 'Pembuat Surat:'}</span> {task.petugas || '-'}</p>
                        <p><span className="font-semibold text-slate-900">{task.jenisSurat === 'Surat Izin Orang Tua' ? 'Siswa / Orang Tua:' : 'Penerima Surat:'}</span> {task.penerimaSurat || '-'}</p>
                        <p><span className="font-semibold text-slate-900">Keterangan:</span> {task.notes || task.description || '-'}</p>
                      </div>
                    </div>
                  ) : isStructuredOfficialLetterKind(task.jenisSurat) ? (
                    (() => {
                      const labels = getOfficialLetterCardLabels(task.jenisSurat);
                      const isSyncedToTuAgenda = tuAdminRecords.some(
                        (r) =>
                          r.moduleType === 'surat_agenda' &&
                          (r.id === task.sourceTuAdminId || r.linkedTaskId === task.id)
                      );
                      return (
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-purple-900 flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-purple-600" />
                              <span>{task.date}</span>
                            </span>
                            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold text-[11px]">
                              {task.jenisSurat}
                            </span>
                            {isSyncedToTuAgenda && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10.5px]">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>Masuk Agenda Surat TU</span>
                              </span>
                            )}
                            <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                              task.status === 'selesai'
                                ? 'bg-emerald-100 text-emerald-800'
                                : task.status === 'dalam_proses'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}>
                              {task.status === 'selesai' ? '✓ Selesai 100%' : task.status === 'dalam_proses' ? '⏳ Dalam Proses' : '⚠️ Tindak Lanjut'}
                            </span>
                          </div>
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                            {task.title}
                          </h3>
                          <div className="space-y-0.5 text-xs text-slate-700">
                            {task.nomorSurat && (
                              <p><span className="font-semibold text-slate-900">{labels.numberLabel}:</span> <span className="font-mono font-bold text-indigo-900">{task.nomorSurat}</span></p>
                            )}
                            {task.tanggalSurat && (
                              <p><span className="font-semibold text-slate-900">Tanggal Surat:</span> {formatIndonesianDate(task.tanggalSurat)}</p>
                            )}
                            <p><span className="font-semibold text-slate-900">Pembuat Surat:</span> {task.petugas || '-'}</p>
                            <p><span className="font-semibold text-slate-900">{labels.recipientLabel}:</span> {task.penerimaSurat || '-'}</p>
                            <p><span className="font-semibold text-slate-900">{labels.locationLabel}:</span> {task.location || '-'}</p>
                            {task.notes && (
                              <p><span className="font-semibold text-slate-900">Keterangan:</span> {task.notes}</p>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                          task.taskType === 'pokok'
                            ? 'bg-blue-100 text-blue-800 border border-blue-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}>
                          {task.taskType === 'pokok' ? '⭐ Tugas Pokok' : '📌 Tugas Tambahan'}
                        </span>

                        <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                          task.status === 'selesai'
                            ? 'bg-emerald-100 text-emerald-800'
                            : task.status === 'dalam_proses'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}>
                          {task.status === 'selesai' ? '✓ Selesai 100%' : task.status === 'dalam_proses' ? '⏳ Dalam Proses' : '⚠️ Tindak Lanjut'}
                        </span>
                      </div>

                      <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                        {task.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-[11.5px] text-slate-500 pt-1 border-t border-slate-100">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{task.date}</span>
                        </div>
                        {(task.timeStart || task.timeEnd) && (
                          <div className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span>{task.timeStart}{task.timeEnd ? ` - ${task.timeEnd}` : ''} WIB</span>
                          </div>
                        )}
                        {task.location && (
                          <div className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            <span className="truncate max-w-[200px]">{task.location}</span>
                          </div>
                        )}
                        {task.volumeUnit && (
                          <div className="flex items-center gap-1 font-semibold text-purple-700">
                            <Tag className="w-3.5 h-3.5" />
                            <span>Vol: {task.volumeUnit}</span>
                          </div>
                        )}
                        {task.jenisSurat && (
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold">
                            {task.jenisSurat}
                          </span>
                        )}
                        {task.nomorSurat && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-900 border border-slate-300 font-mono font-bold">
                            No: {task.nomorSurat}
                          </span>
                        )}
                        {task.tanggalSurat && (
                          <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200 font-semibold">
                            Tgl Surat: {formatIndonesianDate(task.tanggalSurat)}
                          </span>
                        )}
                        {task.penerimaSurat && (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-semibold">
                            Penerima Surat: {task.penerimaSurat}
                          </span>
                        )}
                        {task.petugas && (
                          <div className="flex items-center gap-1 font-medium text-slate-600">
                            <span>Pelaksana / Pembuat Surat: {task.petugas}</span>
                          </div>
                        )}
                      </div>

                      {task.notes && (
                        <div className="p-2 bg-purple-50/50 rounded-lg text-purple-900 text-[11px] border border-purple-100/80">
                          <span className="font-semibold">Catatan Pelaksanaan:</span> {task.notes}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Photo & Actions */}
                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                  {task.photoUrl ? (
                    <button
                      type="button"
                      onClick={() => setPreviewPhotoUrl(task.photoUrl || null)}
                      className="relative group rounded-lg overflow-hidden border border-slate-200 shadow-2xs hover:ring-2 hover:ring-purple-500 cursor-pointer"
                    >
                      <img
                        src={task.photoUrl}
                        alt="Bukti Dokumentasi"
                        className="w-20 h-16 sm:w-24 sm:h-20 object-cover"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white text-[10px] font-bold">
                        <ZoomIn className="w-4 h-4 mr-1" /> Lihat
                      </div>
                    </button>
                  ) : !isExternalOrOtherTask(task.category) ? (
                    <span className="text-[10.5px] text-slate-400 italic bg-slate-50 px-2 py-1 rounded">
                      Tanpa foto
                    </span>
                  ) : null}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleEdit(task)}
                      className="p-1.5 text-slate-600 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                      title="Ubah Rincian Tugas"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteTask(task.id);
                        setSelectedTaskIds(prev => prev.filter(id => id !== task.id));
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Hapus Tugas"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bulk Delete Confirmation Modal */}
      {isBulkDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-fadeIn">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 mb-2">
              Hapus {selectedTaskIds.length} Tugas Perpustakaan Terpilih?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-6">
              Data tugas harian perpustakaan yang dihapus akan dikeluarkan dari rekapitulasi laporan bulanan dan tahunan secara permanen.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsBulkDeleteModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Trash2 className="w-4 h-4" />
                <span>Ya, Hapus {selectedTaskIds.length} Tugas</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Preview Modal */}
      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-fadeIn"
          onClick={() => setPreviewPhotoUrl(null)}
        >
          <div className="relative max-w-2xl w-full bg-slate-900 rounded-2xl overflow-hidden p-2" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              className="absolute top-4 right-4 z-10 p-1.5 bg-black/60 hover:bg-black text-white rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewPhotoUrl}
              alt="Dokumentasi Pekerjaan Perpustakaan"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}

      {/* Daily Task Add/Edit Modal */}
      <DailyTaskModal
        isOpen={isTaskModalOpen}
        onClose={() => {
          setIsTaskModalOpen(false);
          setEditingTask(null);
          setSelectedPreset(null);
          setModalInitialJenisSurat('');
        }}
        role="PERPUS"
        editingTask={editingTask}
        initialMode={modalInitialMode}
        initialPreset={selectedPreset}
        initialJenisSurat={modalInitialJenisSurat}
      />
    </div>
  );
};
