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
  Building2, 
  Users, 
  GraduationCap, 
  Boxes, 
  Inbox, 
  SendHorizontal, 
  Plus, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  BarChart3, 
  Sparkles,
  MapPin,
  Calendar,
  Trash2,
  Edit,
  FileCheck2,
  PieChart,
  DollarSign,
  Archive,
  Database,
  Briefcase,
  Camera,
  X,
  ScrollText
} from 'lucide-react';

export const TUView: React.FC = () => {
  const { tasks, deleteTask, deleteMultipleTasks, inventories, setRoleSubTab } = useApp();
  const [activeCategory, setActiveCategory] = useState<string>('semua');
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState<boolean>(false);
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

  const allTuTasks = tasks.filter(t => t.role === 'TU');
  const tuTasks = showAllMonths
    ? allTuTasks
    : allTuTasks.filter(t => isTaskInMonth(t.date, journalMonth, journalYear));

  const filteredTasks = tuTasks.filter(t => {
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
  const totalTasks = tuTasks.length;
  const completedTasks = tuTasks.filter(t => t.status === 'selesai').length;
  const inProgressTasks = tuTasks.filter(t => t.status === 'dalam_proses').length;

  const kepegawaianTasks = tuTasks.filter(t => t.category === 'kepegawaian').length;
  const siswaTasks = tuTasks.filter(t => t.category === 'siswa').length;
  const saprasTasks = tuTasks.filter(t => t.category === 'sapras').length;
  const suratMasukTasks = tuTasks.filter(t => t.category === 'surat_masuk').length;
  const suratKeluarTasks = tuTasks.filter(t => t.category === 'surat_keluar').length;
  const keuanganTasks = tuTasks.filter(t => t.category === 'keuangan_bos').length;
  const kearsipanTasks = tuTasks.filter(t => t.category === 'kearsipan').length;
  const dapodikTasks = tuTasks.filter(t => t.category === 'dapodik').length;
  const layananUmumTasks = tuTasks.filter(t => t.category === 'layanan_umum').length;
  const otherTasks = tuTasks.filter(t => t.category === 'tugas_lainnya' || t.category === 'dinas_luar').length;

  const tuInventories = inventories.filter(i => i.role === 'TU');
  const invBaik = tuInventories.filter(i => i.kondisi === 'Baik').length;
  const invRate = tuInventories.length > 0 ? Math.round((invBaik / tuInventories.length) * 100) : 100;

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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 bg-gradient-to-r from-slate-900 via-sky-950 to-blue-950 text-white rounded-xl shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Building2 className="w-5 h-5 text-sky-400" />
            <h1 className="text-lg sm:text-xl font-bold">Layanan Operasional Tata Usaha (TU)</h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-300">
            Administrasi perkantoran (kepegawaian, kesiswaan, keuangan BOS), kearsipan, Dapodik, inventarisasi sapras, serta persuratan dinas.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setRoleSubTab('TU', 'berita_acara')}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Buat Berita Acara & Surat Resmi TU (Surat Pengantar Berobat, Rapat Sekolah & Orang Tua, Kelulusan, BAST, dll.)"
          >
            <ScrollText className="w-4 h-4" />
            <span>Berita Acara &amp; Surat TU</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddNewWithMode('manual')}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-500 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Catat jurnal tugas harian tata usaha"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Tugas Harian</span>
          </button>

          <button
            type="button"
            onClick={handleOpenTugasLainnya}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-orange-500 hover:bg-orange-400 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-lg transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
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
            <BarChart3 className="w-5 h-5 text-sky-700" />
            <h2 className="font-bold text-slate-900 text-sm sm:text-base">
              Analisis Otomatis Kinerja Tata Usaha
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded">
            Kalkulasi Real-time
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Persuratan & Disposisi */}
          <div className="p-4 rounded-lg bg-sky-50/60 border border-sky-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-900">Tata Kelola Persuratan</span>
              <FileCheck2 className="w-4 h-4 text-sky-600" />
            </div>
            <p className="text-2xl font-extrabold text-sky-950 mt-1">
              {suratMasukTasks + suratKeluarTasks} Dokumen
            </p>
            <p className="text-[11px] text-sky-800 mt-1">
              {suratMasukTasks} Surat Masuk · {suratKeluarTasks} Surat Keluar
            </p>
          </div>

          {/* Card 2: Layanan Siswa & Keuangan BOS */}
          <div className="p-4 rounded-lg bg-emerald-50/60 border border-emerald-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-900">Kesiswaan & Keuangan</span>
              <GraduationCap className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-950 mt-1">
              {siswaTasks + keuanganTasks} Agenda
            </p>
            <p className="text-[11px] text-emerald-800 mt-1">
              {siswaTasks} Layanan Siswa · {keuanganTasks} SPJ/BKU BOS
            </p>
          </div>

          {/* Card 3: Kepegawaian & Dapodik */}
          <div className="p-4 rounded-lg bg-indigo-50/60 border border-indigo-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-900">Kepegawaian & Dapodik</span>
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-extrabold text-indigo-950 mt-1">
              {kepegawaianTasks + dapodikTasks} Berkas
            </p>
            <p className="text-[11px] text-indigo-800 mt-1">
              {kepegawaianTasks} ASN/GTK · {dapodikTasks} Validasi Dapodik
            </p>
          </div>

          {/* Card 4: Kelaikan Aset & Kearsipan */}
          <div className="p-4 rounded-lg bg-violet-50/60 border border-violet-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-violet-900">Aset Sapras & Arsip</span>
              <PieChart className="w-4 h-4 text-violet-600" />
            </div>
            <p className="text-2xl font-extrabold text-violet-950 mt-1">{invRate}%</p>
            <p className="text-[11px] text-violet-800 mt-1">
              {invBaik} dari {tuInventories.length} TIK baik · {kearsipanTasks} arsip odner
            </p>
          </div>
        </div>

        {/* Narrative Automated Insight */}
        <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-slate-900">
              Evaluasi Sistem Administrasi Otomatis:
            </p>
            <p className="text-slate-600 leading-relaxed">
              Arsip surat dinas dan penerbitan nomor surat keluar berjalan dengan tertib sesuai tata naskah dinas. Rekonsiliasi BKU BOS dan pemutakhiran data Dapodik telah terintegrasi dengan pencatatan pelaksana dan penerima surat tugas harian.
            </p>
          </div>
        </div>
      </div>

      {/* Submenu Tabs Filter (Expanded categories) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 text-xs">
        <button
          onClick={() => setActiveCategory('semua')}
          className={`px-3.5 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'semua'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          Semua Agenda TU ({tuTasks.length})
        </button>

        <button
          onClick={() => setActiveCategory('kepegawaian')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'kepegawaian'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Kepegawaian ({kepegawaianTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('siswa')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'siswa'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <GraduationCap className="w-3.5 h-3.5" />
          <span>Kesiswaan ({siswaTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('keuangan_bos')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'keuangan_bos'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <DollarSign className="w-3.5 h-3.5" />
          <span>Keuangan BOS ({keuanganTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('sapras')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'sapras'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          <span>Sapras & Aset ({saprasTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('surat_masuk')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'surat_masuk'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Inbox className="w-3.5 h-3.5" />
          <span>Surat Masuk ({suratMasukTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('surat_keluar')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'surat_keluar'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <SendHorizontal className="w-3.5 h-3.5" />
          <span>Surat Keluar ({suratKeluarTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('dapodik')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'dapodik'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          <span>Dapodik ({dapodikTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('kearsipan')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'kearsipan'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Archive className="w-3.5 h-3.5" />
          <span>Kearsipan ({kearsipanTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('layanan_umum')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'layanan_umum'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Layanan Umum ({layananUmumTasks})</span>
        </button>

        <button
          onClick={() => setActiveCategory('tugas_lainnya')}
          className={`flex items-center gap-1.5 px-3 py-1.5 font-bold rounded-lg transition-colors whitespace-nowrap ${
            activeCategory === 'tugas_lainnya'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Tugas Lainnya / Dinas Luar ({otherTasks})</span>
        </button>
      </div>

      {/* Task List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-2">
            {filteredTasks.length > 0 && (
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={handleToggleSelectAllTasks}
                className="w-4 h-4 rounded text-sky-600 border-slate-300 focus:ring-sky-500 cursor-pointer"
                title="Pilih semua tugas pada filter ini"
              />
            )}
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Jurnal Tugas Harian Tata Usaha ({filteredTasks.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                {showAllMonths
                  ? `Menampilkan seluruh arsip (${allTuTasks.length} tugas)`
                  : `Periode Aktif: ${FULL_INDO_MONTH_NAMES[journalMonth - 1]} ${journalYear} · ${completedTasks} tuntas · ${inProgressTasks} proses`}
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
                className="px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg font-bold cursor-pointer"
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
              <span>{selectedTaskIds.length} tugas harian TU dipilih</span>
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
            <Building2 className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-60" />
            <p className="text-xs sm:text-sm text-slate-700 font-semibold">
              {showAllMonths
                ? 'Belum ada data tugas untuk kategori administrasi ini.'
                : `Belum ada jurnal harian TU untuk bulan ${FULL_INDO_MONTH_NAMES[journalMonth - 1]} ${journalYear}.`}
            </p>
            {!showAllMonths && allTuTasks.length > 0 && (
              <p className="text-[11px] text-slate-500 mt-1 max-w-md mx-auto">
                Memulai bulan baru — jurnal bulan sebelumnya tetap tersimpan aman di Laporan Bulanan &amp; Pusat Cetak.
              </p>
            )}
            <div className="mt-3 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => handleAddNewWithMode('manual')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg shadow-xs cursor-pointer"
              >
                + Catat Tugas Harian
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
                    isSelected ? 'bg-sky-50/60 border-sky-400 ring-1 ring-sky-400' : isExternal ? 'bg-amber-50/30 border-amber-200 hover:border-amber-300' : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start gap-3 flex-1">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleSelectTask(task.id)}
                      className="mt-1 w-4 h-4 rounded text-sky-600 border-slate-300 focus:ring-sky-500 cursor-pointer shrink-0"
                      title="Pilih tugas ini"
                    />
                    {isExternal ? (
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
                    ) : (
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span className="font-semibold text-sky-900 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {task.date}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {task.timeStart} - {task.timeEnd} WIB
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {task.location}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700 uppercase text-[10px] bg-slate-100 px-1.5 py-0.5 rounded">
                            {task.category.replace('_', ' ')}
                          </span>
                        </div>

                        <h4 className="text-sm font-bold text-slate-900">
                          {task.title}
                        </h4>

                        <p className="text-xs text-slate-600 leading-relaxed">
                          {task.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                          {task.jenisSurat && (
                            <span className="bg-indigo-100 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded font-bold">
                              {task.jenisSurat}
                            </span>
                          )}
                          {task.penerimaSurat && (
                            <span className="bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded font-semibold">
                              Penerima Surat: {task.penerimaSurat}
                            </span>
                          )}
                          <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium">
                            Volume: {task.volumeUnit}
                          </span>
                          <span className="text-slate-600 font-medium">
                            Pelaksana / Pembuat Surat: {task.petugas}
                          </span>
                          {task.notes && (
                            <span className="italic text-slate-500">
                              ({task.notes})
                            </span>
                          )}

                          {/* Photo Attached Indicator / Thumbnail */}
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
                        className="p-1.5 text-slate-500 hover:text-sky-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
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
              Hapus {selectedTaskIds.length} Tugas Harian TU Terpilih?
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

      {/* Inventory Section for TU */}
      <div className="mt-8 pt-6 border-t border-slate-200">
        <InventoryTable role="TU" />
      </div>

      {/* Task Modal */}
      {isTaskModalOpen && (
        <DailyTaskModal
          isOpen={isTaskModalOpen}
          onClose={() => { setIsTaskModalOpen(false); setEditingTask(null); setSelectedPreset(null); }}
          role="TU"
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
