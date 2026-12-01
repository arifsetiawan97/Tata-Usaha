import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { DailyTaskModal } from '../reports/DailyTaskModal';
import { InventoryTable } from '../common/InventoryTable';
import { TaskLog } from '../../types';
import { TaskPresetItem } from '../../data/taskPresets';
import {
  isExternalOrOtherTask,
  formatIndonesianDate,
  isTaskInMonth,
  getLocalTodayStr,
  FULL_INDO_MONTH_NAMES
} from '../../utils/taskClassification';
import { 
  FlaskConical, 
  Microscope, 
  ShieldAlert, 
  Boxes, 
  Plus, 
  BarChart3, 
  MapPin, 
  Calendar, 
  Trash2, 
  Edit, 
  Clock, 
  Tag, 
  ZoomIn, 
  X, 
  Briefcase
} from 'lucide-react';

export const LabIpaView: React.FC = () => {
  const { tasks, deleteTask, deleteMultipleTasks, inventories } = useApp();
  const [activeCategory, setActiveCategory] = useState<string>('semua');
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState<boolean>(false);
  const [singleDeleteTaskId, setSingleDeleteTaskId] = useState<string | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [modalInitialMode, setModalInitialMode] = useState<'template' | 'manual'>('template');
  const [selectedPreset, setSelectedPreset] = useState<TaskPresetItem | null>(null);
  const [editingTask, setEditingTask] = useState<TaskLog | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const todayStr = getLocalTodayStr();
  const currentCalendarMonth = Number(todayStr.split('-')[1]) || (new Date().getMonth() + 1);
  const currentCalendarYear = Number(todayStr.split('-')[0]) || new Date().getFullYear();
  const [journalMonth, setJournalMonth] = useState<number>(currentCalendarMonth);
  const [journalYear, setJournalYear] = useState<number>(currentCalendarYear);
  const [showAllMonths, setShowAllMonths] = useState<boolean>(false);

  const allLabTasks = tasks.filter(t => t.role === 'LAB_IPA');
  const labTasks = showAllMonths
    ? allLabTasks
    : allLabTasks.filter(t => isTaskInMonth(t.date, journalMonth, journalYear));

  const filteredTasks = labTasks.filter(t => {
    if (activeCategory === 'semua') return true;
    if (activeCategory === 'tugas_lainnya') {
      return t.category === 'tugas_lainnya' || t.category === 'dinas_luar';
    }
    return t.category === activeCategory;
  });

  useEffect(() => {
    setSelectedTaskIds([]);
  }, [activeCategory, journalMonth, journalYear, showAllMonths]);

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

  // Calculate Automated Analytics
  const totalTasks = labTasks.length;
  const completedTasks = labTasks.filter(t => t.status === 'selesai').length;
  const inProgressTasks = labTasks.filter(t => t.status === 'dalam_proses').length;

  const praktikumTasks = labTasks.filter(t => t.category === 'persiapan_praktikum').length;
  const pemeliharaanTasks = labTasks.filter(t => t.category === 'pemeliharaan_alat').length;
  const inventarisBahanTasks = labTasks.filter(t => t.category === 'inventaris_bahan').length;
  const k3Tasks = labTasks.filter(t => t.category === 'k3_laboratorium').length;
  const jadwalLabTasks = labTasks.filter(t => t.category === 'jadwal_lab').length;
  const perbaikanTasks = labTasks.filter(t => t.category === 'perbaikan_alat').length;
  const otherTasks = labTasks.filter(t => t.category === 'tugas_lainnya' || t.category === 'dinas_luar').length;

  const labInventories = inventories.filter(i => i.role === 'LAB_IPA');
  const invBaik = labInventories.filter(i => i.kondisi === 'Baik').length;
  const invRate = labInventories.length > 0 ? Math.round((invBaik / labInventories.length) * 100) : 100;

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
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 bg-gradient-to-r from-slate-900 via-teal-950 to-cyan-950 text-white rounded-xl shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <FlaskConical className="w-5 h-5 text-teal-400" />
            <h1 className="text-lg sm:text-xl font-bold">Layanan Operasional Laboratorium IPA</h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-300">
            Penyiapan alat & bahan praktikum fisika/biologi, pencucian alat gelas kimia, kalibrasi mikroskop & neraca, pengelolaan kartu stok reagen B3, serta penerapan standar keselamatan kerja (K3).
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleAddNewWithMode('manual')}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-500 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer"
            title="Catat jurnal tugas harian laboratorium IPA"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Tugas Harian</span>
          </button>

          <button
            type="button"
            onClick={handleOpenTugasLainnya}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer"
            title="Catat Tugas Lainnya / Dinas Luar pada tanggal tertentu (mis. 25, 26) atau minggu ke-1..5"
          >
            <Briefcase className="w-4 h-4" />
            <span>Tugas Lainnya / Dinas Luar</span>
          </button>
        </div>
      </div>

      {/* AUTOMATIC ANALYTICS SECTION */}
      <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-teal-700" />
            <h2 className="font-bold text-slate-900 text-sm sm:text-base">
              Analisis Otomatis Operasional Laboratorium IPA
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded">
            Kalkulasi Real-time
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Sesi Praktikum & Preparasi */}
          <div className="p-4 rounded-lg bg-teal-50/70 border border-teal-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-teal-900">Sesi Praktikum Siswa</span>
              <FlaskConical className="w-4 h-4 text-teal-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-teal-950">{praktikumTasks}</span>
              <span className="text-xs text-teal-700 font-medium">sesi terlaksana</span>
            </div>
            <p className="text-[11px] text-teal-600/90 mt-1">
              Fisika, Biologi sel, & uji nutrisi makanan
            </p>
          </div>

          {/* Card 2: Alat Optik & Kalibrasi */}
          <div className="p-4 rounded-lg bg-cyan-50/70 border border-cyan-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-cyan-900">Alat Optik & Kalibrasi</span>
              <Microscope className="w-4 h-4 text-cyan-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-cyan-950">{pemeliharaanTasks + perbaikanTasks}</span>
              <span className="text-xs text-cyan-700 font-medium">tindakan</span>
            </div>
            <p className="text-[11px] text-cyan-600/90 mt-1">
              Mikroskop, alat gelas & neraca Ohaus
            </p>
          </div>

          {/* Card 3: Standar K3 & Netralisasi Limbah */}
          <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-900">K3 & Penanganan Limbah</span>
              <ShieldAlert className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-amber-950">{k3Tasks}</span>
              <span className="text-xs text-amber-700 font-medium">kegiatan K3</span>
            </div>
            <p className="text-[11px] text-amber-600/90 mt-1">
              Inspeksi APAR, P3K & netralisasi pH limbah
            </p>
          </div>

          {/* Card 4: Kesiapan Sarpras & Reagen */}
          <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-900">Sarpras Laboratorium</span>
              <Boxes className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-emerald-950">{invRate}%</span>
              <span className="text-xs text-emerald-700 font-medium">laik praktikum</span>
            </div>
            <p className="text-[11px] text-emerald-600/90 mt-1">
              {invBaik} dari {labInventories.length} item instrumen siap guna
            </p>
          </div>
        </div>
      </div>

      {/* CATEGORY FILTER BUTTONS */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          type="button"
          onClick={() => setActiveCategory('semua')}
          className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
            activeCategory === 'semua'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Semua Kegiatan ({totalTasks})
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory('persiapan_praktikum')}
          className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
            activeCategory === 'persiapan_praktikum'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Persiapan Praktikum ({praktikumTasks})
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory('pemeliharaan_alat')}
          className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
            activeCategory === 'pemeliharaan_alat'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Pemeliharaan Alat Gelas ({pemeliharaanTasks})
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory('inventaris_bahan')}
          className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
            activeCategory === 'inventaris_bahan'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Bahan Kimia & Reagen ({inventarisBahanTasks})
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory('k3_laboratorium')}
          className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
            activeCategory === 'k3_laboratorium'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          K3 & Limbah Lab ({k3Tasks})
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory('jadwal_lab')}
          className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
            activeCategory === 'jadwal_lab'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Jadwal & Jurnal ({jadwalLabTasks})
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory('perbaikan_alat')}
          className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
            activeCategory === 'perbaikan_alat'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Kalibrasi & Perbaikan ({perbaikanTasks})
        </button>

        <button
          type="button"
          onClick={() => setActiveCategory('tugas_lainnya')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold whitespace-nowrap transition-all ${
            activeCategory === 'tugas_lainnya'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Tugas Lainnya / Dinas Luar ({otherTasks})</span>
        </button>
      </div>

      {/* TASKS LIST HEADER & CONTROLS */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-2">
            {filteredTasks.length > 0 && (
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={handleToggleSelectAllTasks}
                className="w-4 h-4 rounded text-teal-600 border-slate-300 focus:ring-teal-500 cursor-pointer"
                title="Pilih semua tugas pada filter ini"
              />
            )}
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Jurnal Tugas Harian Laboratorium IPA ({filteredTasks.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                {showAllMonths
                  ? `Menampilkan seluruh arsip (${allLabTasks.length} tugas)`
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
                className="px-2.5 py-1.5 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded-lg font-bold cursor-pointer"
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
              <span>{selectedTaskIds.length} tugas lab IPA dipilih</span>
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
                Batal
              </button>
            </div>
          </div>
        )}

        {filteredTasks.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center border border-slate-200">
            <FlaskConical className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-700">
              {showAllMonths
                ? 'Belum ada tugas operasional lab IPA'
                : `Belum ada jurnal harian Lab IPA bulan ${FULL_INDO_MONTH_NAMES[journalMonth - 1]} ${journalYear}`}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {!showAllMonths && allLabTasks.length > 0
                ? 'Memulai bulan baru — jurnal bulan sebelumnya tetap tersimpan aman di Laporan Bulanan & Pusat Cetak.'
                : 'Catat kegiatan operasional laboratorium IPA beserta titik lokasi, jenis surat, dan penerima surat / pelaksana.'}
            </p>
            <button
              type="button"
              onClick={() => handleAddNewWithMode('manual')}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 text-white font-semibold text-xs rounded-lg hover:bg-teal-700 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Tugas Harian</span>
            </button>
          </div>
        ) : (
          filteredTasks.map(task => {
            const isSelected = selectedTaskIds.includes(task.id);
            return (
              <div
                key={task.id}
                className={`bg-white rounded-xl p-4 sm:p-5 border transition-all shadow-2xs hover:shadow-xs flex flex-col md:flex-row md:items-start justify-between gap-4 ${
                  isSelected ? 'border-teal-500 bg-teal-50/20 ring-1 ring-teal-500/30' : 'border-slate-200 hover:border-teal-300'
                }`}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleToggleSelectTask(task.id)}
                    className="w-4 h-4 mt-1 rounded text-teal-600 border-slate-300 focus:ring-teal-500 cursor-pointer shrink-0"
                    title="Pilih tugas ini"
                  />
                  {isExternalOrOtherTask(task.category) ? (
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
                      {(task.jenisSurat || task.penerimaSurat) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {task.jenisSurat && (
                            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold">
                              {task.jenisSurat}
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
                    </div>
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

                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                          {task.category.replace('_', ' ').toUpperCase()}
                        </span>

                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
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

                      <p className="text-xs text-slate-600 leading-relaxed">
                        {task.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-[11.5px] text-slate-500 pt-1 border-t border-slate-100">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{task.date}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{task.timeStart} - {task.timeEnd} WIB</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span className="truncate max-w-[200px]">{task.location}</span>
                        </div>
                        <div className="flex items-center gap-1 font-semibold text-teal-700">
                          <Tag className="w-3.5 h-3.5" />
                          <span>Vol: {task.volumeUnit}</span>
                        </div>
                        {task.jenisSurat && (
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold">
                            {task.jenisSurat}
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
                        <div className="p-2 bg-teal-50/50 rounded-lg text-teal-900 text-[11px] border border-teal-100/80">
                          <span className="font-semibold">Catatan Praktikum & K3:</span> {task.notes}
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
                      className="relative group rounded-lg overflow-hidden border border-slate-200 shadow-2xs hover:ring-2 hover:ring-teal-500 cursor-pointer"
                    >
                      <img 
                        src={task.photoUrl} 
                        alt="Dokumentasi Praktikum Lab" 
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
                      className="p-1.5 text-slate-600 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                      title="Ubah Rincian Tugas"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSingleDeleteTaskId(task.id)}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-scaleUp">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-rose-100 text-rose-600 rounded-lg shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  Konfirmasi Hapus {selectedTaskIds.length} Tugas Sekaligus
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Apakah Anda yakin ingin menghapus <strong>{selectedTaskIds.length} tugas operasional laboratorium</strong> yang dipilih? Data yang telah dihapus tidak dapat dipulihkan.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsBulkDeleteModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Trash2 className="w-4 h-4" />
                <span>Ya, Hapus Pilihan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Delete Confirmation Modal */}
      {singleDeleteTaskId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-5 space-y-3 animate-scaleUp">
            <div className="flex items-center gap-2.5 text-rose-600">
              <Trash2 className="w-5 h-5" />
              <h3 className="text-sm font-bold text-slate-900">Hapus Tugas Laboratorium?</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tugas laboratorium ini akan dihapus dari jurnal operasional dan laporan bulanan.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSingleDeleteTaskId(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteTask(singleDeleteTaskId);
                  setSelectedTaskIds(prev => prev.filter(id => id !== singleDeleteTaskId));
                  setSingleDeleteTaskId(null);
                }}
                className="px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Ya, Hapus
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
              alt="Dokumentasi Pekerjaan Laboratorium IPA" 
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
        }}
        role="LAB_IPA"
        editingTask={editingTask}
        initialMode={modalInitialMode}
        initialPreset={selectedPreset}
      />
    </div>
  );
};
