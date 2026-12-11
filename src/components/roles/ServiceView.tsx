import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { DailyTaskModal } from '../reports/DailyTaskModal';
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
  Sparkles,
  Trash2,
  Plus,
  CheckCircle2,
  Clock,
  AlertCircle,
  MapPin,
  Calendar,
  Edit,
  Camera,
  X,
  Briefcase
} from 'lucide-react';

export const ServiceView: React.FC = () => {
  const { tasks, deleteTask, deleteMultipleTasks } = useApp();
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState<boolean>(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [modalInitialMode, setModalInitialMode] = useState<'template' | 'manual'>('manual');
  const [selectedPreset, setSelectedPreset] = useState<TaskPresetItem | null>(null);
  const [editingTask, setEditingTask] = useState<TaskLog | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const todayStr = getLocalTodayStr();
  const currentCalendarMonth = Number(todayStr.split('-')[1]) || (new Date().getMonth() + 1);
  const currentCalendarYear = Number(todayStr.split('-')[0]) || new Date().getFullYear();
  const [journalMonth, setJournalMonth] = useState<number>(currentCalendarMonth);
  const [journalYear, setJournalYear] = useState<number>(currentCalendarYear);
  const [showAllMonths, setShowAllMonths] = useState<boolean>(false);

  const allServiceTasks = tasks.filter(t => t.role === 'SERVICE');
  const serviceTasks = showAllMonths
    ? allServiceTasks
    : allServiceTasks.filter(t => isTaskInMonth(t.date, journalMonth, journalYear));

  const filteredTasks = serviceTasks;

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

  const completedTasks = serviceTasks.filter(t => t.status === 'selesai').length;
  const inProgressTasks = serviceTasks.filter(t => t.status === 'dalam_proses').length;

  const handleEdit = (task: TaskLog) => {
    setEditingTask(task);
    setSelectedPreset(null);
    setModalInitialMode('manual');
    setIsTaskModalOpen(true);
  };

  const handleAddNewWithMode = (mode: 'template' | 'manual') => {
    setEditingTask(null);
    setSelectedPreset(null);
    setModalInitialMode(mode);
    setIsTaskModalOpen(true);
  };

  const handleOpenTugasLainnya = () => {
    setEditingTask(null);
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
      {/* Action Buttons Bar: Tambah Tugas Harian & Tugas Lainnya / Dinas Luar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 text-white rounded-xl shadow-sm">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-emerald-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-bold">
            Input Jurnal Tugas Harian Layanan Kebersihan
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleAddNewWithMode('manual')}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Catat jurnal tugas harian layanan kebersihan"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Tugas Harian</span>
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
                className="w-4 h-4 rounded text-emerald-600 border-slate-300 focus:ring-emerald-500 cursor-pointer"
                title="Pilih semua catatan tugas harian"
              />
            )}
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Catatan Tugas Harian ({filteredTasks.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                {showAllMonths
                  ? `Menampilkan seluruh arsip (${allServiceTasks.length} tugas)`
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
                className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-bold cursor-pointer"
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
          <div className="text-center py-10 bg-white rounded-xl border border-dashed border-slate-300">
            <Sparkles className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-60" />
            <p className="text-xs sm:text-sm text-slate-700 font-semibold">
              {showAllMonths
                ? 'Belum ada catatan tugas harian Layanan Kebersihan.'
                : `Belum ada catatan tugas harian Layanan Kebersihan untuk bulan ${FULL_INDO_MONTH_NAMES[journalMonth - 1]} ${journalYear}.`}
            </p>
            {!showAllMonths && allServiceTasks.length > 0 && (
              <p className="text-[11px] text-slate-500 mt-1 max-w-md mx-auto">
                Memulai bulan baru — catatan bulan sebelumnya tetap tersimpan aman di Laporan Bulanan &amp; Pusat Cetak.
              </p>
            )}
            <div className="mt-3 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => handleAddNewWithMode('manual')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg shadow-xs cursor-pointer"
              >
                + Tambah Tugas Harian
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredTasks.map(task => {
              const isSelected = selectedTaskIds.includes(task.id);
              const isExternal = isExternalOrOtherTask(task.category);
              return (
                <div
                  key={task.id}
                  className={`p-4 rounded-xl border transition-all shadow-xs flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                    isSelected ? 'bg-emerald-50/60 border-emerald-400 ring-1 ring-emerald-400' : isExternal ? 'bg-amber-50/30 border-amber-200 hover:border-amber-300' : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start gap-3 flex-1">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleSelectTask(task.id)}
                      className="mt-1 w-4 h-4 rounded text-emerald-600 border-slate-300 focus:ring-emerald-500 cursor-pointer shrink-0"
                      title="Pilih tugas ini"
                    />
                    {isExternal ? (
                      isIzinOrSakitLetterKind(task.jenisSurat) ? (
                        <div className="space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-amber-900 flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-amber-700" />
                              {formatIndonesianDate(task.date)}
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
                          {task.photoUrl && (
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() => setPreviewPhotoUrl(task.photoUrl || null)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-semibold text-[10.5px] hover:bg-emerald-100 cursor-pointer transition-colors"
                              >
                                <Camera className="w-3 h-3 text-emerald-600" />
                                <span>Foto Dokumentasi HP ✓</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ) : isStructuredOfficialLetterKind(task.jenisSurat) ? (
                        (() => {
                          const labels = getOfficialLetterCardLabels(task.jenisSurat);
                          return (
                            <div className="space-y-1.5 flex-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-semibold text-amber-900 flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5 text-amber-700" />
                                  {formatIndonesianDate(task.date)}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold text-[11px]">
                                  {task.jenisSurat}
                                </span>
                              </div>
                              <h4 className="text-sm font-bold text-slate-900">{task.title}</h4>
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
                              {task.photoUrl && (
                                <div className="pt-1">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewPhotoUrl(task.photoUrl || null)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-semibold text-[10.5px] hover:bg-emerald-100 cursor-pointer transition-colors"
                                  >
                                    <Camera className="w-3 h-3 text-emerald-600" />
                                    <span>Foto Dokumentasi HP ✓</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })()
                      ) : (
                      <div className="space-y-1 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                          <span className="font-semibold text-amber-900 flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-amber-700" />
                            {formatIndonesianDate(task.date)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-800 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-amber-700" />
                            Lokasi: {task.location || '-'}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900">
                          {task.title}
                        </h4>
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
                        {task.photoUrl && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setPreviewPhotoUrl(task.photoUrl || null)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-semibold text-[10.5px] hover:bg-emerald-100 cursor-pointer transition-colors"
                            >
                              <Camera className="w-3 h-3 text-emerald-600" />
                              <span>Foto Dokumentasi HP ✓</span>
                            </button>
                          </div>
                        )}
                      </div>
                      )
                    ) : isIzinOrSakitLetterKind(task.jenisSurat) ? (
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-emerald-900 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {task.date}
                          </span>
                          <span className="bg-indigo-100 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded font-bold text-[11px]">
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
                        {task.photoUrl && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setPreviewPhotoUrl(task.photoUrl || null)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-semibold text-[10.5px] hover:bg-emerald-100 cursor-pointer transition-colors"
                            >
                              <Camera className="w-3 h-3 text-emerald-600" />
                              <span>Foto Dokumentasi HP ✓</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : isStructuredOfficialLetterKind(task.jenisSurat) ? (
                      (() => {
                        const labels = getOfficialLetterCardLabels(task.jenisSurat);
                        return (
                          <div className="space-y-1.5 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-emerald-900 flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                {task.date}
                              </span>
                              <span className="bg-indigo-100 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded font-bold text-[11px]">
                                {task.jenisSurat}
                              </span>
                            </div>
                            <h4 className="text-sm font-bold text-slate-900">{task.title}</h4>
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
                            {task.photoUrl && (
                              <div className="pt-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewPhotoUrl(task.photoUrl || null)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-semibold text-[10.5px] hover:bg-emerald-100 cursor-pointer transition-colors"
                                >
                                  <Camera className="w-3 h-3 text-emerald-600" />
                                  <span>Foto Dokumentasi HP ✓</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span className="font-semibold text-emerald-900 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {task.date}
                          </span>
                          {(task.timeStart || task.timeEnd) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {task.timeStart}{task.timeEnd ? ` - ${task.timeEnd}` : ''} WIB
                              </span>
                            </>
                          )}
                          {task.location && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3" />
                                {task.location}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold px-1.5 py-0.5 rounded text-[10px] ${
                            task.taskType === 'tambahan'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {task.taskType === 'tambahan' ? 'Tugas Tambahan' : 'Tugas Pokok'}
                          </span>
                        </div>

                        <h4 className="text-sm font-bold text-slate-900">
                          {task.title}
                        </h4>

                        {task.description && (
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {task.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                          {task.jenisSurat && (
                            <span className="bg-indigo-100 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded font-bold">
                              {task.jenisSurat}
                            </span>
                          )}
                          {task.nomorSurat && (
                            <span className="bg-slate-100 text-slate-900 border border-slate-300 px-2 py-0.5 rounded font-mono font-bold">
                              No: {task.nomorSurat}
                            </span>
                          )}
                          {task.tanggalSurat && (
                            <span className="bg-sky-50 text-sky-900 border border-sky-200 px-2 py-0.5 rounded font-semibold">
                              Tgl Surat: {formatIndonesianDate(task.tanggalSurat)}
                            </span>
                          )}
                          {task.penerimaSurat && (
                            <span className="bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded font-semibold">
                              Penerima Surat: {task.penerimaSurat}
                            </span>
                          )}
                          {task.volumeUnit && (
                            <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium">
                              Volume: {task.volumeUnit}
                            </span>
                          )}
                          {task.petugas && (
                            <span className="text-slate-600 font-medium">
                              Pelaksana / Pembuat Surat: {task.petugas}
                            </span>
                          )}
                          {task.notes && (
                            <span className="italic text-slate-500">
                              ({task.notes})
                            </span>
                          )}

                          {task.photoUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewPhotoUrl(task.photoUrl || null)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-semibold text-[10.5px] hover:bg-emerald-100 cursor-pointer transition-colors"
                            >
                              <Camera className="w-3 h-3 text-emerald-600" />
                              <span>Foto Dokumentasi HP ✓</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0">
                    {!isExternal && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold ${
                        task.status === 'selesai'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : task.status === 'dalam_proses'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}>
                        {task.status === 'selesai' && <CheckCircle2 className="w-3 h-3" />}
                        {task.status === 'dalam_proses' && <Clock className="w-3 h-3" />}
                        {task.status === 'perlu_tindak_lanjut' && <AlertCircle className="w-3 h-3" />}
                        {task.status === 'selesai' ? 'Selesai' : task.status === 'dalam_proses' ? 'Proses' : 'Tindak Lanjut'}
                      </span>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleEdit(task)}
                        className="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        title="Edit Tugas"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteTask(task.id);
                          setSelectedTaskIds(prev => prev.filter(id => id !== task.id));
                        }}
                        className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        title="Hapus Tugas"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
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
              Hapus {selectedTaskIds.length} Tugas Layanan Kebersihan Terpilih?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-6">
              Data tugas harian yang dihapus akan dikeluarkan dari rekapitulasi laporan bulanan dan tahunan secara permanen.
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

      {/* Task Modal */}
      {isTaskModalOpen && (
        <DailyTaskModal
          isOpen={isTaskModalOpen}
          onClose={() => { setIsTaskModalOpen(false); setEditingTask(null); setSelectedPreset(null); }}
          role="SERVICE"
          editingTask={editingTask}
          initialMode={modalInitialMode}
          initialPreset={selectedPreset}
        />
      )}

      {/* Photo Preview Modal */}
      {previewPhotoUrl && (
        <div
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 cursor-pointer"
        >
          <div className="relative max-w-xl max-h-[85vh] bg-slate-950 rounded-xl overflow-hidden shadow-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-black text-white rounded-full z-10"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewPhotoUrl}
              alt="Foto Bukti Dokumentasi"
              className="w-full h-auto max-h-[80vh] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
