import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  deleteSupabaseFiles,
  triggerAttachmentDownload,
  uploadFileToSupabase
} from '../../services/supabaseStorageService';
import { RoleType, TaskLog, TuAdminModuleType, TuAdminRecord } from '../../types';
import {
  buildAutoTaskPayloadForTuRecord,
  computeMonthlyTuAdminRecap,
  formatGuruStatusLabel,
  formatPpdbStatusLabel,
  isTuRecordInPeriod,
  sortTuRecordsByDateAsc
} from '../../utils/tuStatsHelper';
import {
  FULL_INDO_MONTH_NAMES,
  formatIndonesianDate,
  getLocalTodayStr
} from '../../utils/taskClassification';
import { randomizeTaskTimeWindow } from '../../utils/timeRandomizer';
import { FixedLetterNumberInput } from '../common/FixedLetterNumberInput';
import { FullScreenFormModal } from '../common/FullScreenFormModal';
import {
  enforceFixedLetterNumber,
  formatFixedLetterNumber,
  getCurrentRunningYear,
  parseFixedLetterNumber,
  toRomanMonthNumber
} from '../../utils/letterNumberHelper';
import {
  BookMarked,
  CalendarPlus,
  CheckCircle2,
  Edit3,
  FileText,
  GraduationCap,
  Mail,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
  ArrowLeftRight,
  Paperclip,
  Upload,
  Download,
  Loader2,
  AlertCircle
} from 'lucide-react';

interface TuAdministrationManagerProps {
  activeModule: TuAdminModuleType;
  activeRole?: 'TU' | 'PERPUS';
  onChangeModule?: (next: TuAdminModuleType) => void;
}

const GURU_ADMIN_TYPES = [
  'Berkas Sertifikasi / TPG',
  'Surat Perintah Tugas (SPT) Kolektif Guru & PTK',
  'Surat Keputusan (SK) Kolektif Sekolah / Panitia',
  'SK Pembagian Tugas Mengajar',
  'Surat Keterangan Kolektif Guru & PTK',
  'Usulan NRG / NUPTK / PPG',
  'Kenaikan Gaji Berkala (KGB)',
  'Usulan Kenaikan Pangkat / Golongan',
  'Verifikasi Data Dapodik & GTK',
  'Berkas Cuti / Izin / Penugasan',
  'Administrasi Penilaian Kinerja (PKG / SKP)',
  'Daftar Hadir / Rekap Presensi Guru & PTK',
  'Usulan Tunjangan / Bantuan / Penghargaan PTK'
];

const DEFAULT_KOLEKTIF_GURU_LABEL = 'Kolektif Satu Sekolah (Semua Guru & PTK)';
const DEFAULT_KOLEKTIF_NIP_LABEL = 'Semua PTK / Kolektif';

const isKolektifGuruRecord = (rec?: Partial<TuAdminRecord> | null): boolean =>
  Boolean(rec?.isKolektifSekolah) ||
  /kolektif|semua guru|seluruh ptk|satu sekolah/i.test(rec?.namaGuru || '');

const PPDB_JALUR_OPTIONS: NonNullable<TuAdminRecord['jalurPendaftaran']>[] = [
  'Zonasi / Domisili',
  'Afirmasi',
  'Prestasi',
  'Perpindahan Tugas Orang Tua',
  'Reguler'
];

export const TuAdministrationManager: React.FC<TuAdministrationManagerProps> = ({
  activeModule,
  activeRole = 'TU',
  onChangeModule
}) => {
  const {
    tuAdminRecords,
    saveTuAdminRecord,
    deleteTuAdminRecord,
    deleteMultipleTuAdminRecords,
    tasks,
    addTask,
    importTasks,
    updateTask,
    currentUser,
    effectiveSchoolConfig,
    setRoleSubTab,
    setActiveNavTab
  } = useApp();

  const isPerpusMode = activeRole === 'PERPUS';

  const todayStr = getLocalTodayStr();
  const [defaultYear, defaultMonth] = todayStr.split('-').map(Number);

  const [selectedMonth, setSelectedMonth] = useState<number>(defaultMonth || new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear || new Date().getFullYear());
  const [showAllMonths, setShowAllMonths] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [subFilter, setSubFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'TU' | 'PERPUS' | 'unsynced'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const operatorName =
    currentUser?.namaLengkap?.trim() ||
    effectiveSchoolConfig.operatorProfiles?.[activeRole]?.nama?.trim() ||
    (isPerpusMode ? 'Petugas Layanan Perpustakaan' : 'Operator Tata Usaha');

  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingRecord, setEditingRecord] = useState<TuAdminRecord | null>(null);
  const [recordToJournal, setRecordToJournal] = useState<boolean>(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState<boolean>(false);
  const [isUploadingLampiran, setIsUploadingLampiran] = useState<boolean>(false);
  const [lampiranUploadError, setLampiranUploadError] = useState<string | null>(null);
  const tempLampiranUrlsRef = useRef<Set<string>>(new Set());
  const storageFolder = isPerpusMode ? 'perpustakaan' : 'tata-usaha';

  // Unified form state across the 4 TU administration books
  const [formState, setFormState] = useState<Partial<TuAdminRecord>>({});

  const showLocalNotice = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    setTimeout(() => setNotice(null), 4500);
  };

  const monthRecap = useMemo(
    () =>
      computeMonthlyTuAdminRecap(
        tuAdminRecords,
        selectedYear,
        showAllMonths ? undefined : selectedMonth
      ),
    [tuAdminRecords, selectedYear, selectedMonth, showAllMonths]
  );

  const moduleCounts = useMemo(
    () => ({
      surat_agenda: tuAdminRecords.filter(r => r.moduleType === 'surat_agenda').length,
      admin_guru: tuAdminRecords.filter(r => r.moduleType === 'admin_guru').length,
      mutasi_siswa: tuAdminRecords.filter(r => r.moduleType === 'mutasi_siswa').length,
      ppdb: tuAdminRecords.filter(r => r.moduleType === 'ppdb').length
    }),
    [tuAdminRecords]
  );

  const syncedToMyJournalIds = useMemo(() => {
    const idSet = new Set<string>();
    const roleTaskIds = new Set<string>();
    for (const t of tasks || []) {
      if (t.role !== activeRole) continue;
      roleTaskIds.add(t.id);
      if (t.sourceTuAdminId) {
        idSet.add(t.sourceTuAdminId);
      }
    }
    for (const r of tuAdminRecords || []) {
      if (r.linkedTaskId && roleTaskIds.has(r.linkedTaskId)) {
        idSet.add(r.id);
      }
    }
    return idSet;
  }, [tasks, tuAdminRecords, activeRole]);

  const filteredRecords = useMemo(() => {
    const byModule = (tuAdminRecords || []).filter(r => r.moduleType === activeModule);
    const byPeriod = showAllMonths
      ? byModule.filter(r => isTuRecordInPeriod(r, selectedYear))
      : byModule.filter(r => isTuRecordInPeriod(r, selectedYear, selectedMonth));

    const bySub = byPeriod.filter(r => {
      if (sourceFilter === 'TU' && r.sourceRole === 'PERPUS') return false;
      if (sourceFilter === 'PERPUS' && r.sourceRole !== 'PERPUS') return false;
      if (sourceFilter === 'unsynced' && syncedToMyJournalIds.has(r.id)) return false;

      if (subFilter === 'all') return true;
      if (activeModule === 'surat_agenda') {
        return (r.jenisAgendaSurat || 'masuk') === subFilter;
      }
      if (activeModule === 'admin_guru') {
        if (subFilter === 'kolektif') {
          return isKolektifGuruRecord(r);
        }
        return (r.statusBerkasGuru || 'lengkap') === subFilter;
      }
      if (activeModule === 'mutasi_siswa') {
        return (r.jenisMutasi || 'masuk') === subFilter;
      }
      if (activeModule === 'ppdb') {
        return (r.statusPpdb || 'proses_seleksi') === subFilter;
      }
      return true;
    });

    const q = searchQuery.trim().toLowerCase();
    const bySearch = !q
      ? bySub
      : bySub.filter(r =>
          [
            r.tanggal,
            r.nomorAgenda,
            r.nomorSurat,
            r.asalAtauTujuan,
            r.perihal,
            r.disposisi,
            r.namaGuru,
            r.nipGuru,
            r.jenisBerkasGuru,
            r.periodeBerkas,
            r.namaSiswa,
            r.nisNisn,
            r.kelas,
            r.sekolahAsalTujuan,
            r.nomorSuratMutasi,
            r.alasanMutasi,
            r.nomorPendaftaran,
            r.namaCalonSiswa,
            r.nisnNik,
            r.asalSekolahPpdb,
            r.jalurPendaftaran,
            r.namaOrangTua,
            r.keterangan,
            r.sourceLabel
          ]
            .filter(Boolean)
            .some(v => String(v).toLowerCase().includes(q))
        );

    return sortTuRecordsByDateAsc(bySearch);
  }, [tuAdminRecords, activeModule, selectedYear, selectedMonth, showAllMonths, subFilter, sourceFilter, syncedToMyJournalIds, searchQuery]);

  const handleSwitchModule = (mod: TuAdminModuleType) => {
    setSelectedIds([]);
    setSubFilter('all');
    setSearchQuery('');
    if (onChangeModule) {
      onChangeModule(mod);
    } else {
      setRoleSubTab(activeRole, mod);
    }
  };

  const openCreateModal = () => {
    const seqNum = String(
      tuAdminRecords.filter(r => r.moduleType === activeModule).length + 1
    ).padStart(3, '0');
    const yearMonthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
    const defaultDate = todayStr.startsWith(yearMonthPrefix) ? todayStr : `${yearMonthPrefix}-01`;

    setEditingRecord(null);
    setRecordToJournal(true);

    if (activeModule === 'surat_agenda') {
      const initJenis = subFilter === 'keluar' ? 'keluar' : 'masuk';
      setFormState({
        moduleType: 'surat_agenda',
        tanggal: defaultDate,
        jenisAgendaSurat: initJenis,
        nomorAgenda: seqNum,
        nomorSurat:
          initJenis === 'keluar'
            ? formatFixedLetterNumber('', toRomanMonthNumber(selectedMonth || defaultMonth || 1), selectedYear || getCurrentRunningYear())
            : '',
        tanggalSurat: defaultDate,
        asalAtauTujuan: '',
        perihal: '',
        disposisi: '',
        statusAgenda: 'terarsip',
        petugas: operatorName,
        keterangan: ''
      });
    } else if (activeModule === 'admin_guru') {
      setFormState({
        moduleType: 'admin_guru',
        tanggal: defaultDate,
        isKolektifSekolah: false,
        namaGuru: '',
        nipGuru: '',
        jenisBerkasGuru: 'Berkas Sertifikasi / TPG',
        periodeBerkas: `${FULL_INDO_MONTH_NAMES[(selectedMonth || 1) - 1]} ${selectedYear}`,
        nomorDokumenGuru: '',
        statusBerkasGuru: 'lengkap',
        petugas: operatorName,
        keterangan: ''
      });
    } else if (activeModule === 'mutasi_siswa') {
      const initMutasi = subFilter === 'keluar' ? 'keluar' : 'masuk';
      setFormState({
        moduleType: 'mutasi_siswa',
        tanggal: defaultDate,
        jenisMutasi: initMutasi,
        namaSiswa: '',
        nisNisn: '',
        jenisKelamin: 'L',
        kelas: 'VII',
        sekolahAsalTujuan: '',
        nomorSuratMutasi:
          initMutasi === 'keluar'
            ? formatFixedLetterNumber('', toRomanMonthNumber(selectedMonth || defaultMonth || 1), getCurrentRunningYear())
            : '',
        alasanMutasi: '',
        petugas: operatorName,
        keterangan: ''
      });
    } else {
      setFormState({
        moduleType: 'ppdb',
        tanggal: defaultDate,
        tahunAjaran: `${selectedYear}/${selectedYear + 1}`,
        nomorPendaftaran: `PPDB-${selectedYear}-${seqNum}`,
        namaCalonSiswa: '',
        nisnNik: '',
        jenisKelamin: 'L',
        asalSekolahPpdb: '',
        jalurPendaftaran: 'Zonasi / Domisili',
        statusPpdb: 'diterima_daftar_ulang',
        namaOrangTua: '',
        statusBerkasPpdb: 'lengkap',
        petugas: operatorName,
        keterangan: ''
      });
    }

    setLampiranUploadError(null);
    tempLampiranUrlsRef.current.clear();
    setIsFormOpen(true);
  };

  const openEditModal = (rec: TuAdminRecord) => {
    setEditingRecord(rec);
    setRecordToJournal(Boolean(rec.linkedTaskId));
    setLampiranUploadError(null);
    tempLampiranUrlsRef.current.clear();
    setFormState({
      ...rec,
      ...(rec.moduleType === 'surat_agenda' ? { tanggalSurat: rec.tanggalSurat || rec.tanggal } : {}),
      ...(rec.moduleType === 'admin_guru' ? { isKolektifSekolah: isKolektifGuruRecord(rec) } : {})
    });
    setIsFormOpen(true);
  };

  const handleCloseFormModal = () => {
    if (tempLampiranUrlsRef.current.size > 0) {
      void deleteSupabaseFiles(Array.from(tempLampiranUrlsRef.current));
      tempLampiranUrlsRef.current.clear();
    }
    setLampiranUploadError(null);
    setIsFormOpen(false);
  };

  const handleUploadTuLampiran = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLampiranUploadError(null);
    setIsUploadingLampiran(true);
    try {
      const uploaded = await uploadFileToSupabase(file, storageFolder, {
        maxWidth: 1000,
        quality: 0.75
      });
      if (!uploaded.ok || !uploaded.url) {
        setLampiranUploadError(
          uploaded.error ||
            'Gagal mengunggah lampiran berkas ke Supabase Storage. Data formulir Anda tetap aman.'
        );
        return;
      }
      const prevUrl = formState.lampiranUrl;
      tempLampiranUrlsRef.current.add(uploaded.url);
      if (prevUrl && prevUrl !== uploaded.url && tempLampiranUrlsRef.current.has(prevUrl)) {
        tempLampiranUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      setFormState(p => ({
        ...p,
        lampiranUrl: uploaded.url,
        lampiranName: file.name,
        lampiranMimeType: uploaded.mimeType || file.type || 'application/pdf'
      }));
    } catch (err: any) {
      setLampiranUploadError(
        err?.message ||
          'Gagal mengunggah lampiran berkas ke Supabase Storage. Data formulir Anda tetap aman.'
      );
    } finally {
      setIsUploadingLampiran(false);
    }
  };

  const handleRemoveTuLampiran = () => {
    const prevUrl = formState.lampiranUrl;
    if (prevUrl && tempLampiranUrlsRef.current.has(prevUrl)) {
      tempLampiranUrlsRef.current.delete(prevUrl);
      void deleteSupabaseFiles([prevUrl]);
    }
    setLampiranUploadError(null);
    setFormState(p => ({
      ...p,
      lampiranUrl: '',
      lampiranName: '',
      lampiranMimeType: ''
    }));
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isUploadingLampiran) return;

    const cleanTanggal = (formState.tanggal || todayStr).trim();
    const resolvedSourceRole: RoleType = editingRecord?.sourceRole || activeRole;
    const resolvedSourceLabel =
      editingRecord?.sourceLabel ||
      (resolvedSourceRole === 'PERPUS'
        ? 'Layanan Perpustakaan (Tugas Tambahan)'
        : 'Tata Usaha (TU)');
    const payloadBase: Omit<TuAdminRecord, 'id'> & { id?: string } = {
      ...(editingRecord || {}),
      ...formState,
      role: 'TU',
      sourceRole: resolvedSourceRole,
      sourceLabel: resolvedSourceLabel,
      moduleType: activeModule,
      tanggal: cleanTanggal,
      ...(activeModule === 'surat_agenda'
        ? { tanggalSurat: (formState.tanggalSurat || cleanTanggal).trim() }
        : {}),
      petugas: (formState.petugas || operatorName).trim(),
      keterangan: (formState.keterangan || '').trim()
    };

    if (activeModule === 'surat_agenda') {
      if (!payloadBase.perihal?.trim() && !payloadBase.nomorSurat?.trim()) {
        showLocalNotice(false, 'Nomor surat atau perihal surat wajib diisi.');
        return;
      }
    } else if (activeModule === 'admin_guru') {
      if (!payloadBase.namaGuru?.trim()) {
        showLocalNotice(false, 'Nama Guru / PTK wajib diisi.');
        return;
      }
    } else if (activeModule === 'mutasi_siswa') {
      if (!payloadBase.namaSiswa?.trim()) {
        showLocalNotice(false, 'Nama siswa mutasi wajib diisi.');
        return;
      }
    } else if (activeModule === 'ppdb') {
      if (!payloadBase.namaCalonSiswa?.trim()) {
        showLocalNotice(false, 'Nama calon peserta didik wajib diisi.');
        return;
      }
    }

    setIsSaving(true);
    try {
      let linkedTaskId = editingRecord?.linkedTaskId;
      const savedTuRes = await saveTuAdminRecord({
        ...payloadBase,
        ...(linkedTaskId ? { linkedTaskId } : {})
      });

      if (!savedTuRes.ok) {
        showLocalNotice(false, savedTuRes.message || 'Gagal menyimpan data administrasi TU.');
        return;
      }

      const persistedRecord = savedTuRes.savedRecord || {
        ...payloadBase,
        id: editingRecord?.id || `tuadm-${Date.now()}`
      };

      if (recordToJournal) {
        const taskPayload = buildAutoTaskPayloadForTuRecord(
          persistedRecord as TuAdminRecord,
          operatorName,
          activeRole
        );
        if (linkedTaskId && tasks.some(t => t.id === linkedTaskId && t.role === activeRole)) {
          updateTask(linkedTaskId, taskPayload);
        } else if (!syncedToMyJournalIds.has(persistedRecord.id)) {
          const createdTaskId = addTask(taskPayload);
          if (!isPerpusMode && createdTaskId) {
            await saveTuAdminRecord({
              ...persistedRecord,
              linkedTaskId: createdTaskId
            });
          }
        }
      }

      const keptUrl = payloadBase.lampiranUrl || '';
      const unusedTemps = Array.from(tempLampiranUrlsRef.current).filter(u => u !== keptUrl);
      if (unusedTemps.length > 0) {
        void deleteSupabaseFiles(unusedTemps);
      }
      tempLampiranUrlsRef.current.clear();
      setIsFormOpen(false);
      setEditingRecord(null);
      showLocalNotice(
        true,
        isPerpusMode
          ? recordToJournal
            ? 'Tersimpan ke Pembukuan Layanan TU serta otomatis masuk Jurnal Tugas Tambahan Perpustakaan!'
            : 'Tersimpan & langsung terekap ke Pembukuan Layanan Tata Usaha!'
          : recordToJournal
          ? 'Data tersimpan permanen serta otomatis tercatat ke Jurnal Tugas Harian & Laporan Bulanan!'
          : 'Data tersimpan permanen dan otomatis tercatat ke Laporan Bulanan!'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncRecordsToMyJournal = (recordsToSync: TuAdminRecord[]) => {
    const candidates = recordsToSync.filter(r => !syncedToMyJournalIds.has(r.id));
    if (candidates.length === 0) {
      showLocalNotice(
        true,
        `Semua catatan terpilih sudah tercatat di Jurnal Tugas Harian ${isPerpusMode ? 'Perpustakaan' : 'TU'}.`
      );
      return;
    }

    const baseSlots = [
      { start: '08:15', end: '08:50' },
      { start: '09:10', end: '09:45' },
      { start: '10:15', end: '10:55' },
      { start: '11:20', end: '11:55' },
      { start: '13:15', end: '13:50' },
      { start: '14:10', end: '14:45' }
    ];
    const perDateCounters: Record<string, number> = {};
    const usedKeysByDate: Record<string, Set<string>> = {};

    const payloads: Omit<TaskLog, 'id'>[] = candidates.map(rec => {
      const dateKey = rec.tanggal || todayStr;
      const idxOnDate = perDateCounters[dateKey] || 0;
      perDateCounters[dateKey] = idxOnDate + 1;
      if (!usedKeysByDate[dateKey]) usedKeysByDate[dateKey] = new Set<string>();

      const slot = baseSlots[idxOnDate % baseSlots.length];
      const randomized = randomizeTaskTimeWindow(slot.start, slot.end, {
        jitterMinutes: 8,
        mode: 'around',
        usedKeys: usedKeysByDate[dateKey]
      });

      return buildAutoTaskPayloadForTuRecord(rec, operatorName, activeRole, {
        timeStart: randomized.startStr,
        timeEnd: randomized.endStr
      });
    });

    importTasks(payloads);
    setSelectedIds(prev => prev.filter(id => !candidates.some(c => c.id === id)));
    showLocalNotice(
      true,
      `Berhasil menjadikan ${payloads.length} data rekap ke Jurnal Tugas Harian ${
        isPerpusMode ? 'Perpustakaan (Tugas Tambahan)' : 'TU'
      }!`
    );
  };

  const allSelected =
    filteredRecords.length > 0 && filteredRecords.every(r => selectedIds.includes(r.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      const visible = new Set(filteredRecords.map(r => r.id));
      setSelectedIds(prev => prev.filter(id => !visible.has(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...filteredRecords.map(r => r.id)])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleConfirmDeleteOne = async () => {
    if (!confirmDeleteId) return;
    const res = await deleteTuAdminRecord(confirmDeleteId);
    setConfirmDeleteId(null);
    if (res.ok) {
      setSelectedIds(prev => prev.filter(x => x !== confirmDeleteId));
      showLocalNotice(true, 'Catatan berhasil dihapus dari pembukuan TU.');
    } else {
      showLocalNotice(false, res.message || 'Gagal menghapus catatan.');
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    const ok = await deleteMultipleTuAdminRecords(selectedIds);
    setConfirmBulkDeleteOpen(false);
    if (ok) {
      setSelectedIds([]);
      showLocalNotice(true, 'Catatan terpilih berhasil dihapus.');
    } else {
      showLocalNotice(false, 'Gagal menghapus catatan terpilih.');
    }
  };

  const moduleTabs: {
    id: TuAdminModuleType;
    label: string;
    shortLabel: string;
    icon: React.ElementType;
    count: number;
  }[] = [
    {
      id: 'surat_agenda',
      label: 'Surat Masuk & Keluar',
      shortLabel: 'Surat Masuk/Keluar',
      icon: Mail,
      count: moduleCounts.surat_agenda
    },
    {
      id: 'admin_guru',
      label: 'Administrasi Guru (Sertifikasi)',
      shortLabel: 'Adm. Guru',
      icon: GraduationCap,
      count: moduleCounts.admin_guru
    },
    {
      id: 'mutasi_siswa',
      label: 'Mutasi Siswa (Masuk & Keluar)',
      shortLabel: 'Mutasi Siswa',
      icon: ArrowLeftRight,
      count: moduleCounts.mutasi_siswa
    },
    {
      id: 'ppdb',
      label: 'Pencatatan PPDB',
      shortLabel: 'PPDB',
      icon: UserCheck,
      count: moduleCounts.ppdb
    }
  ];

  const activePeriodText = showAllMonths
    ? `Tahun ${selectedYear}`
    : `${FULL_INDO_MONTH_NAMES[(selectedMonth || 1) - 1]} ${selectedYear}`;

  const unsyncedFilteredCount = useMemo(
    () => filteredRecords.filter(r => !syncedToMyJournalIds.has(r.id)).length,
    [filteredRecords, syncedToMyJournalIds]
  );

  return (
    <div className="space-y-4">
      {isPerpusMode && (
        <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-4 shadow-xs border border-purple-700/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <ArrowLeftRight className="w-4 h-4 text-purple-300 shrink-0" />
              <h2 className="text-sm font-extrabold tracking-tight">
                Kirim / Terima Data Layanan TU ↔ Perpustakaan (Tugas Tambahan Surat &amp; Administrasi)
              </h2>
            </div>
            <p className="text-[11.5px] text-purple-100/90 leading-relaxed max-w-3xl">
              Rekap <strong>Surat Keluar/Masuk, Administrasi Guru, Mutasi Siswa, dan PPDB</strong> dari Tata Usaha otomatis tampil di sini dan dapat langsung Anda klik <strong>+ Jurnal</strong> untuk dijadikan Jurnal Tugas Harian (Tugas Tambahan). Setiap catatan yang Anda buat di sini juga langsung terekap ke Pembukuan TU.
            </p>
          </div>
          {unsyncedFilteredCount > 0 && (
            <button
              type="button"
              onClick={() => handleSyncRecordsToMyJournal(filteredRecords)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <CalendarPlus className="w-4 h-4 shrink-0" />
              <span>Masukkan Semua Belum di Jurnal ({unsyncedFilteredCount})</span>
            </button>
          )}
        </div>
      )}

      {/* 1. Module Switcher & Direct Monthly Report Shortcut */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {moduleTabs.map(tab => {
              const Icon = tab.icon;
              const isActive = activeModule === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSwitchModule(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      isActive ? 'text-sky-300' : 'text-slate-400'
                    }`}
                  >
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveNavTab('dashboard');
                setRoleSubTab(activeRole, isPerpusMode ? 'tasks' : 'monthly');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              title={
                isPerpusMode
                  ? 'Buka Jurnal Tugas Harian Layanan Perpustakaan'
                  : 'Tinjau dan cetak Laporan Bulanan yang sudah otomatis memuat catatan ini'
              }
            >
              <FileText className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <span>{isPerpusMode ? 'Buka Jurnal Saya' : 'Buka Lapor Bulanan'}</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>
                {activeModule === 'surat_agenda'
                  ? isPerpusMode
                    ? 'Catat Surat & Kirim ke TU'
                    : 'Catat Surat Masuk / Keluar'
                  : activeModule === 'admin_guru'
                  ? isPerpusMode
                    ? 'Catat Adm. Guru & Kirim ke TU'
                    : 'Catat Administrasi Guru'
                  : activeModule === 'mutasi_siswa'
                  ? isPerpusMode
                    ? 'Catat Mutasi & Kirim ke TU'
                    : 'Catat Mutasi Siswa'
                  : isPerpusMode
                  ? 'Catat PPDB & Kirim ke TU'
                  : 'Catat Peserta PPDB'}
              </span>
            </button>
          </div>
        </div>

        {/* Clean Unboxed Monthly Summary Strip (Tabular Numbers) */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Periode Aktif: <strong className="text-slate-900">{activePeriodText}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums">
              Surat Masuk/Keluar:{' '}
              <strong className="text-slate-900">
                {monthRecap.suratMasukCount}/{monthRecap.suratKeluarCount}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums">
              Adm. Guru: <strong className="text-slate-900">{monthRecap.guruList.length}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums">
              Mutasi Masuk/Keluar:{' '}
              <strong className="text-slate-900">
                {monthRecap.mutasiMasukCount}/{monthRecap.mutasiKeluarCount}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums">
              PPDB: <strong className="text-slate-900">{monthRecap.ppdbTotalCount}</strong>
            </span>
          </div>

          <span className="text-[11px] font-semibold text-emerald-700">
            {isPerpusMode
              ? 'Terhubung real-time dengan Pembukuan Tata Usaha'
              : 'Otomatis sinkron ke Laporan Bulanan siap cetak & Layanan Perpustakaan'}
          </span>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            notice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Filter Bar & Bulk Actions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={showAllMonths ? 'all' : selectedMonth}
              onChange={e => {
                if (e.target.value === 'all') {
                  setShowAllMonths(true);
                } else {
                  setShowAllMonths(false);
                  setSelectedMonth(parseInt(e.target.value, 10));
                }
              }}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-semibold focus:outline-hidden focus:ring-2 focus:ring-sky-500"
            >
              <option value="all">Semua Bulan ({selectedYear})</option>
              {FULL_INDO_MONTH_NAMES.map((mName, idx) => (
                <option key={idx} value={idx + 1}>
                  Bulan {mName}
                </option>
              ))}
            </select>

            <select
              value={selectedYear}
              onChange={e => setSelectedYear(parseInt(e.target.value, 10))}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-semibold font-mono focus:outline-hidden focus:ring-2 focus:ring-sky-500"
            >
              <option value={2025}>2025</option>
              <option value={2026}>2026</option>
              <option value={2027}>2027</option>
            </select>

            {/* Module-specific segmented filter */}
            {activeModule === 'surat_agenda' && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'masuk', label: 'Surat Masuk' },
                  { id: 'keluar', label: 'Surat Keluar' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSubFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer whitespace-nowrap ${
                      subFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {activeModule === 'admin_guru' && (
              <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'kolektif', label: 'Kolektif Sekolah' },
                  { id: 'lengkap', label: 'Lengkap' },
                  { id: 'proses_verifikasi', label: 'Proses' },
                  { id: 'kurang_berkas', label: 'Kurang Berkas' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSubFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer whitespace-nowrap ${
                      subFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {activeModule === 'mutasi_siswa' && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'masuk', label: 'Siswa Masuk' },
                  { id: 'keluar', label: 'Siswa Keluar' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSubFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer whitespace-nowrap ${
                      subFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {activeModule === 'ppdb' && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'diterima_daftar_ulang', label: 'Diterima' },
                  { id: 'terverifikasi', label: 'Terverifikasi' },
                  { id: 'proses_seleksi', label: 'Proses' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSubFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer whitespace-nowrap ${
                      subFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
            <select
              value={sourceFilter}
              onChange={e =>
                setSourceFilter(e.target.value as 'all' | 'TU' | 'PERPUS' | 'unsynced')
              }
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-semibold focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              title="Filter asal pencatatan atau status masuk jurnal"
            >
              <option value="all">Semua Sumber Data</option>
              <option value="TU">Dari Layanan TU</option>
              <option value="PERPUS">Dari Perpustakaan</option>
              <option value="unsynced">Belum Masuk Jurnal Saya</option>
            </select>
          </div>

          <div className="flex items-center gap-2 flex-wrap flex-1 sm:flex-initial">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Cari nomor, nama, perihal..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {selectedIds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    handleSyncRecordsToMyJournal(
                      filteredRecords.filter(r => selectedIds.includes(r.id))
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>
                    Jadikan Jurnal Saya ({selectedIds.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBulkDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus ({selectedIds.length})</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 3. Data Grid */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          {filteredRecords.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3 bg-slate-50/50">
              <BookMarked className="w-9 h-9 text-slate-400 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-800">
                  Belum ada data{' '}
                  {activeModule === 'surat_agenda'
                    ? 'Surat Masuk & Keluar'
                    : activeModule === 'admin_guru'
                    ? 'Administrasi Guru'
                    : activeModule === 'mutasi_siswa'
                    ? 'Mutasi Siswa'
                    : 'Pencatatan PPDB'}{' '}
                  pada periode {activePeriodText}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Setiap catatan yang Anda tambahkan tersimpan permanen per akun dan otomatis masuk ke rekapitulasi Laporan Bulanan siap cetak.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Catatan Pertama</span>
              </button>
            </div>
          ) : (
            <table className="w-full text-left text-xs min-w-[780px] border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold">
                  <th className="py-2.5 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded text-sky-600 border-slate-300 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Tanggal Catat</th>

                  {activeModule === 'surat_agenda' && (
                    <>
                      <th className="py-2.5 px-3 whitespace-nowrap">Jenis &amp; No. Agenda</th>
                      <th className="py-2.5 px-3">Nomor &amp; Tgl Surat</th>
                      <th className="py-2.5 px-3">Asal / Tujuan Surat</th>
                      <th className="py-2.5 px-3">Perihal / Isi Ringkas</th>
                      <th className="py-2.5 px-3">Status &amp; Disposisi</th>
                    </>
                  )}

                  {activeModule === 'admin_guru' && (
                    <>
                      <th className="py-2.5 px-3">Nama Guru / PTK &amp; NIP</th>
                      <th className="py-2.5 px-3">Jenis Administrasi / Berkas</th>
                      <th className="py-2.5 px-3">Periode / No. Dokumen</th>
                      <th className="py-2.5 px-3">Kelengkapan Berkas</th>
                    </>
                  )}

                  {activeModule === 'mutasi_siswa' && (
                    <>
                      <th className="py-2.5 px-3 whitespace-nowrap">Jenis Mutasi</th>
                      <th className="py-2.5 px-3">Nama Siswa &amp; NIS/NISN</th>
                      <th className="py-2.5 px-3 text-center">L/P · Kelas</th>
                      <th className="py-2.5 px-3">Asal / Tujuan Sekolah</th>
                      <th className="py-2.5 px-3">No. Surat &amp; Alasan</th>
                    </>
                  )}

                  {activeModule === 'ppdb' && (
                    <>
                      <th className="py-2.5 px-3 whitespace-nowrap">No. Daftar · T.A.</th>
                      <th className="py-2.5 px-3">Calon Siswa &amp; NISN/NIK</th>
                      <th className="py-2.5 px-3 text-center">L/P</th>
                      <th className="py-2.5 px-3">Asal Sekolah &amp; Jalur</th>
                      <th className="py-2.5 px-3">Status &amp; Berkas</th>
                    </>
                  )}

                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((rec, idx) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(rec.id)}
                        onChange={() => toggleSelectOne(rec.id)}
                        className="w-4 h-4 rounded text-sky-600 border-slate-300 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      <span className="block">{formatIndonesianDate(rec.tanggal)}</span>
                      {rec.sourceRole === 'PERPUS' ? (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 font-sans text-[10px] font-bold">
                          Dari Perpus
                        </span>
                      ) : isPerpusMode ? (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-sans text-[10px] font-bold">
                          Dari TU
                        </span>
                      ) : null}
                    </td>

                    {activeModule === 'surat_agenda' && (
                      <>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                              (rec.jenisAgendaSurat || 'masuk') === 'masuk'
                                ? 'bg-sky-50 text-sky-900 border-sky-200'
                                : 'bg-amber-50 text-amber-900 border-amber-200'
                            }`}
                          >
                            {(rec.jenisAgendaSurat || 'masuk') === 'masuk'
                              ? 'Surat Masuk'
                              : 'Surat Keluar'}
                          </span>
                          <span className="block font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                            Agenda: {rec.nomorAgenda || '-'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-mono font-semibold text-slate-900 block">
                            {rec.nomorSurat || '-'}
                          </span>
                          {rec.tanggalSurat && (
                            <span className="font-mono tabular-nums text-[11px] text-slate-500">
                              Tgl Surat: {formatIndonesianDate(rec.tanggalSurat)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">
                          {rec.asalAtauTujuan || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block leading-snug">
                            {rec.perihal || '-'}
                          </span>
                          {rec.keterangan && (
                            <span className="text-[11px] text-slate-500 block mt-0.5">
                              {rec.keterangan}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-[11px] font-semibold text-slate-800 block">
                            {rec.statusAgenda === 'didisposisi'
                              ? 'Didisposisi'
                              : rec.statusAgenda === 'proses'
                              ? 'Dalam Proses'
                              : 'Terarsip'}
                          </span>
                          {rec.disposisi && (
                            <span className="text-[10.5px] text-slate-500 block">
                              {rec.disposisi}
                            </span>
                          )}
                        </td>
                      </>
                    )}

                    {activeModule === 'admin_guru' && (
                      <>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900">{rec.namaGuru || '-'}</span>
                            {isKolektifGuruRecord(rec) && (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                                Kolektif Sekolah
                              </span>
                            )}
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 block mt-0.5">
                            {isKolektifGuruRecord(rec)
                              ? `Lingkup: ${rec.nipGuru || DEFAULT_KOLEKTIF_NIP_LABEL}`
                              : `NIP/NUPTK: ${rec.nipGuru || '-'}`}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-semibold text-slate-800 block">
                            {rec.jenisBerkasGuru || 'Berkas Sertifikasi / TPG'}
                          </span>
                          {rec.keterangan && (
                            <span className="text-[11px] text-slate-500 block mt-0.5">
                              {rec.keterangan}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-slate-800 block">{rec.periodeBerkas || '-'}</span>
                          {rec.nomorDokumenGuru && (
                            <span className="font-mono text-[11px] text-slate-500">
                              No: {rec.nomorDokumenGuru}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                              (rec.statusBerkasGuru || 'lengkap') === 'lengkap'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : rec.statusBerkasGuru === 'kurang_berkas'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {formatGuruStatusLabel(rec.statusBerkasGuru)}
                          </span>
                        </td>
                      </>
                    )}

                    {activeModule === 'mutasi_siswa' && (
                      <>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                              (rec.jenisMutasi || 'masuk') === 'masuk'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-rose-50 text-rose-800 border-rose-200'
                            }`}
                          >
                            {(rec.jenisMutasi || 'masuk') === 'masuk'
                              ? 'Siswa Masuk'
                              : 'Siswa Keluar'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block">
                            {rec.namaSiswa || '-'}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500">
                            NIS/NISN: {rec.nisNisn || '-'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                          <span className="font-bold text-slate-900">{rec.jenisKelamin || 'L'}</span>{' '}
                          · <span>Kls {rec.kelas || '-'}</span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 font-medium">
                          {rec.sekolahAsalTujuan || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-mono text-[11px] text-slate-800 block">
                            {rec.nomorSuratMutasi || '-'}
                          </span>
                          {(rec.alasanMutasi || rec.keterangan) && (
                            <span className="text-[11px] text-slate-500 block">
                              {rec.alasanMutasi || rec.keterangan}
                            </span>
                          )}
                        </td>
                      </>
                    )}

                    {activeModule === 'ppdb' && (
                      <>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-900 block">
                            {rec.nomorPendaftaran || '-'}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            T.A. {rec.tahunAjaran || '-'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block">
                            {rec.namaCalonSiswa || '-'}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500">
                            NISN/NIK: {rec.nisnNik || '-'}
                            {rec.namaOrangTua ? ` · Wali: ${rec.namaOrangTua}` : ''}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800">
                          {rec.jenisKelamin || 'L'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-medium text-slate-800 block">
                            {rec.asalSekolahPpdb || '-'}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Jalur: {rec.jalurPendaftaran || 'Zonasi / Domisili'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                              rec.statusPpdb === 'diterima_daftar_ulang' ||
                              rec.statusPpdb === 'terverifikasi'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : rec.statusPpdb === 'tidak_diterima'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {formatPpdbStatusLabel(rec.statusPpdb)}
                          </span>
                          <span className="block text-[10.5px] text-slate-500 mt-0.5">
                            Berkas:{' '}
                            {rec.statusBerkasPpdb === 'belum_lengkap'
                              ? 'Belum Lengkap'
                              : 'Lengkap'}
                          </span>
                        </td>
                      </>
                    )}

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {rec.lampiranUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              triggerAttachmentDownload(
                                rec.lampiranUrl!,
                                rec.lampiranName || `${rec.moduleType}_${rec.id}`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[10.5px] font-bold cursor-pointer"
                            title={rec.lampiranName || 'Unduh / lihat lampiran berkas'}
                          >
                            <Paperclip className="w-3 h-3" />
                            <span>Lampiran</span>
                          </button>
                        )}
                        {syncedToMyJournalIds.has(rec.id) ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10.5px] font-bold"
                            title={`Sudah tercatat di Jurnal Tugas Harian ${isPerpusMode ? 'Perpustakaan' : 'TU'}`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Di Jurnal</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSyncRecordsToMyJournal([rec])}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[10.5px] font-bold cursor-pointer"
                            title={`Jadikan catatan ini ke Jurnal Tugas Harian ${isPerpusMode ? 'Perpustakaan (Tugas Tambahan)' : 'TU'}`}
                          >
                            <CalendarPlus className="w-3 h-3" />
                            <span>+ Jurnal</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                          title="Edit catatan"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rec.id)}
                          className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                          title="Hapus catatan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <FullScreenFormModal
          isOpen={isFormOpen}
          onClose={handleCloseFormModal}
          title={
            <>
              {editingRecord ? 'Perbarui' : 'Tambah'}{' '}
              {activeModule === 'surat_agenda'
                ? 'Pembukuan Surat Masuk & Keluar'
                : activeModule === 'admin_guru'
                ? 'Pencatatan Administrasi Guru'
                : activeModule === 'mutasi_siswa'
                ? 'Mutasi Siswa (Masuk / Keluar)'
                : 'Pencatatan PPDB'}
            </>
          }
          subtitle="Hasil pencatatan otomatis tersinkron ke Laporan Bulanan siap cetak"
          headerClassName="bg-slate-900 text-white border-b border-slate-800"
          icon={<Users className="w-5 h-5 text-sky-400" />}
          footer={
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                Pastikan tanggal dan rincian pembukuan terisi dengan lengkap sebelum menyimpan.
              </span>
              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={handleCloseFormModal}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  form="tu-admin-fullscreen-form"
                  disabled={isSaving || isUploadingLampiran}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {isUploadingLampiran
                    ? 'Mengunggah Berkas...'
                    : isSaving
                    ? 'Menyimpan...'
                    : editingRecord
                    ? 'Simpan Perubahan'
                    : 'Simpan Catatan'}
                </button>
              </div>
            </div>
          }
        >
          <form id="tu-admin-fullscreen-form" onSubmit={handleSaveForm} className="w-full space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Tanggal Pencatatan / Agenda *
                  </label>
                  <input
                    type="date"
                    required
                    value={formState.tanggal || ''}
                    onChange={e => {
                      const nextDate = e.target.value;
                      setFormState(p => {
                        if (activeModule !== 'surat_agenda') {
                          return { ...p, tanggal: nextDate };
                        }
                        const dateParts = nextDate.split('-').map(Number);
                        const nextYear = dateParts[0] || selectedYear || getCurrentRunningYear();
                        const nextMonth = dateParts[1] || selectedMonth || defaultMonth || 1;
                        let nextNomorSurat = p.nomorSurat;
                        if (p.jenisAgendaSurat === 'keluar') {
                          const parsed = parseFixedLetterNumber(p.nomorSurat);
                          nextNomorSurat = formatFixedLetterNumber(
                            parsed.nomorUrut,
                            toRomanMonthNumber(nextMonth),
                            nextYear
                          );
                        }
                        return {
                          ...p,
                          tanggal: nextDate,
                          tanggalSurat: nextDate,
                          nomorSurat: nextNomorSurat
                        };
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Petugas Pencatat (TU)
                  </label>
                  <input
                    type="text"
                    value={formState.petugas || ''}
                    onChange={e => setFormState(p => ({ ...p, petugas: e.target.value }))}
                    placeholder="Nama petugas TU"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900"
                  />
                </div>
              </div>

              {/* SURAT MASUK & KELUAR FIELDS */}
              {activeModule === 'surat_agenda' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Jenis Surat *</label>
                      <select
                        value={formState.jenisAgendaSurat || 'masuk'}
                        onChange={e => {
                          const nextJenis = e.target.value as 'masuk' | 'keluar';
                          setFormState(p => {
                            const refDate = (p.tanggalSurat || p.tanggal || todayStr).split('-').map(Number);
                            const refYear = refDate[0] || selectedYear || getCurrentRunningYear();
                            const refMonth = refDate[1] || selectedMonth || defaultMonth || 1;
                            const parsed = parseFixedLetterNumber(p.nomorSurat);
                            return {
                              ...p,
                              jenisAgendaSurat: nextJenis,
                              nomorSurat:
                                nextJenis === 'keluar'
                                  ? formatFixedLetterNumber(parsed.nomorUrut, toRomanMonthNumber(refMonth), refYear)
                                  : p.nomorSurat
                            };
                          });
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold text-slate-900"
                      >
                        <option value="masuk">Surat Masuk</option>
                        <option value="keluar">Surat Keluar</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Nomor Agenda</label>
                      <input
                        type="text"
                        value={formState.nomorAgenda || ''}
                        onChange={e => setFormState(p => ({ ...p, nomorAgenda: e.target.value }))}
                        placeholder="001"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className="block font-bold text-slate-700">Tanggal Surat</label>
                        {formState.tanggal &&
                          formState.tanggalSurat &&
                          formState.tanggalSurat !== formState.tanggal && (
                            <button
                              type="button"
                              onClick={() =>
                                setFormState(p => ({ ...p, tanggalSurat: p.tanggal || todayStr }))
                              }
                              className="text-[10.5px] font-bold text-sky-700 hover:text-sky-900 underline cursor-pointer"
                            >
                              Samakan dg Tgl Agenda
                            </button>
                          )}
                      </div>
                      <input
                        type="date"
                        value={formState.tanggalSurat || formState.tanggal || ''}
                        onChange={e => setFormState(p => ({ ...p, tanggalSurat: e.target.value }))}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {formState.jenisAgendaSurat === 'keluar' ? (
                      <div className="sm:col-span-2">
                        <FixedLetterNumberInput
                          value={formState.nomorSurat || ''}
                          onChange={val => setFormState(p => ({ ...p, nomorSurat: val }))}
                          label="Nomor Surat Keluar Resmi *"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Nomor Surat *</label>
                        <input
                          type="text"
                          required
                          value={formState.nomorSurat || ''}
                          onChange={e => setFormState(p => ({ ...p, nomorSurat: e.target.value }))}
                          placeholder="Nomor surat dari instansi pengirim..."
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                        />
                      </div>
                    )}
                    <div className={formState.jenisAgendaSurat === 'keluar' ? 'sm:col-span-2' : ''}>
                      <label className="block font-bold text-slate-700 mb-1">
                        {formState.jenisAgendaSurat === 'keluar'
                          ? 'Tujuan / Penerima Surat *'
                          : 'Asal / Pengirim Surat *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.asalAtauTujuan || ''}
                        onChange={e =>
                          setFormState(p => ({ ...p, asalAtauTujuan: e.target.value }))
                        }
                        placeholder={
                          formState.jenisAgendaSurat === 'keluar'
                            ? 'Kepala Dinas Pendidikan & Kebudayaan'
                            : 'Dinas Pendidikan Kab. Batanghari'
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Perihal / Isi Ringkas Surat *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.perihal || ''}
                      onChange={e => setFormState(p => ({ ...p, perihal: e.target.value }))}
                      placeholder="Undangan Rapat Koordinasi / Pengiriman Berkas TPG..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Disposisi / Tindak Lanjut
                      </label>
                      <input
                        type="text"
                        value={formState.disposisi || ''}
                        onChange={e => setFormState(p => ({ ...p, disposisi: e.target.value }))}
                        placeholder="Disposisi Kepala Sekolah / Arsip Map..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Status Surat</label>
                      <select
                        value={formState.statusAgenda || 'terarsip'}
                        onChange={e =>
                          setFormState(p => ({
                            ...p,
                            statusAgenda: e.target.value as TuAdminRecord['statusAgenda']
                          }))
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900"
                      >
                        <option value="terarsip">Terarsip / Selesai</option>
                        <option value="didisposisi">Didisposisi</option>
                        <option value="proses">Dalam Proses</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* ADMINISTRASI GURU FIELDS */}
              {activeModule === 'admin_guru' && (
                <>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">
                        Sasaran / Lingkup Berkas Guru &amp; PTK
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Pilih Kolektif jika surat/SK berlaku untuk satu sekolah
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setFormState(p => ({
                            ...p,
                            isKolektifSekolah: false,
                            namaGuru:
                              p.namaGuru === DEFAULT_KOLEKTIF_GURU_LABEL ? '' : p.namaGuru || '',
                            nipGuru:
                              p.nipGuru === DEFAULT_KOLEKTIF_NIP_LABEL ? '' : p.nipGuru || ''
                          }))
                        }
                        className={`px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                          !isKolektifGuruRecord(formState)
                            ? 'bg-slate-900 text-white border-slate-900 font-bold shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 font-semibold'
                        }`}
                      >
                        <span className="block text-xs">Perorangan (1 Guru / PTK)</span>
                        <span
                          className={`block text-[10.5px] font-normal ${
                            !isKolektifGuruRecord(formState) ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          Sertifikasi, KGB, cuti, atau berkas pribadi 1 PTK
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setFormState(p => ({
                            ...p,
                            isKolektifSekolah: true,
                            namaGuru: p.namaGuru?.trim()
                              ? p.namaGuru
                              : DEFAULT_KOLEKTIF_GURU_LABEL,
                            nipGuru: p.nipGuru?.trim()
                              ? p.nipGuru
                              : DEFAULT_KOLEKTIF_NIP_LABEL
                          }))
                        }
                        className={`px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                          isKolektifGuruRecord(formState)
                            ? 'bg-indigo-700 text-white border-indigo-700 font-bold shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50 font-semibold'
                        }`}
                      >
                        <span className="block text-xs">
                          Kolektif Satu Sekolah (Semua Guru &amp; PTK)
                        </span>
                        <span
                          className={`block text-[10.5px] font-normal ${
                            isKolektifGuruRecord(formState) ? 'text-indigo-100' : 'text-slate-500'
                          }`}
                        >
                          SK pembagian tugas, SPT kolektif, atau berkas satu sekolah
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        {isKolektifGuruRecord(formState)
                          ? 'Nama Guru / PTK (Kolektif Satu Sekolah) *'
                          : 'Nama Guru / PTK *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.namaGuru || ''}
                        onChange={e => setFormState(p => ({ ...p, namaGuru: e.target.value }))}
                        placeholder={
                          isKolektifGuruRecord(formState)
                            ? DEFAULT_KOLEKTIF_GURU_LABEL
                            : 'Sri Hartini, S.Pd.I.'
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        {isKolektifGuruRecord(formState)
                          ? 'Keterangan Lingkup / Jumlah PTK (Opsional)'
                          : 'NIP / PPPK / NUPTK'}
                      </label>
                      <input
                        type="text"
                        value={formState.nipGuru || ''}
                        onChange={e => setFormState(p => ({ ...p, nipGuru: e.target.value }))}
                        placeholder={
                          isKolektifGuruRecord(formState)
                            ? 'Semua PTK / 14 Guru & Tendik'
                            : '198607202023212026'
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Jenis Berkas / Layanan Administrasi *
                      </label>
                      <select
                        value={
                          GURU_ADMIN_TYPES.includes(formState.jenisBerkasGuru || '')
                            ? formState.jenisBerkasGuru
                            : '__custom__'
                        }
                        onChange={e => {
                          const val = e.target.value;
                          if (val !== '__custom__') {
                            const autoCollective = /kolektif/i.test(val);
                            setFormState(p => ({
                              ...p,
                              jenisBerkasGuru: val,
                              ...(autoCollective && !p.namaGuru?.trim()
                                ? {
                                    isKolektifSekolah: true,
                                    namaGuru: DEFAULT_KOLEKTIF_GURU_LABEL,
                                    nipGuru: p.nipGuru?.trim() || DEFAULT_KOLEKTIF_NIP_LABEL
                                  }
                                : {})
                            }));
                          } else {
                            setFormState(p => ({ ...p, jenisBerkasGuru: '' }));
                          }
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900"
                      >
                        {GURU_ADMIN_TYPES.map(opt => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                        <option value="__custom__">Jenis Lainnya (Ketik Manual)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Judul / Rincian Jenis Berkas (Jika Kustom)
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.jenisBerkasGuru || ''}
                        onChange={e =>
                          setFormState(p => ({ ...p, jenisBerkasGuru: e.target.value }))
                        }
                        placeholder="Berkas Sertifikasi / SPT Kolektif / SK Sekolah..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Periode / Triwulan
                      </label>
                      <input
                        type="text"
                        value={formState.periodeBerkas || ''}
                        onChange={e =>
                          setFormState(p => ({ ...p, periodeBerkas: e.target.value }))
                        }
                        placeholder="Triwulan IV T.A 2026"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className="block font-bold text-slate-700">
                          Nomor Berkas / SK
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const dateParts = (formState.tanggal || todayStr).split('-').map(Number);
                            const docMonth = dateParts[1] || selectedMonth || defaultMonth || 1;
                            const docYear = dateParts[0] || selectedYear || getCurrentRunningYear();
                            setFormState(p => ({
                              ...p,
                              nomorDokumenGuru: formatFixedLetterNumber(
                                '',
                                toRomanMonthNumber(docMonth),
                                docYear
                              )
                            }));
                          }}
                          className="text-[10.5px] font-bold text-sky-700 hover:text-sky-900 underline cursor-pointer"
                          title="Isi template nomor surat sekolah resmi 421.3/..."
                        >
                          Format 421.3/...
                        </button>
                      </div>
                      <input
                        type="text"
                        value={formState.nomorDokumenGuru || ''}
                        onChange={e =>
                          setFormState(p => ({ ...p, nomorDokumenGuru: e.target.value }))
                        }
                        placeholder="421.3/.../2026"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Status Kelengkapan *
                      </label>
                      <select
                        value={formState.statusBerkasGuru || 'lengkap'}
                        onChange={e =>
                          setFormState(p => ({
                            ...p,
                            statusBerkasGuru: e.target.value as TuAdminRecord['statusBerkasGuru']
                          }))
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold text-slate-900"
                      >
                        <option value="lengkap">Lengkap</option>
                        <option value="proses_verifikasi">Proses Verifikasi</option>
                        <option value="kurang_berkas">Kurang Berkas</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* MUTASI SISWA FIELDS */}
              {activeModule === 'mutasi_siswa' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Jenis Mutasi *</label>
                      <select
                        value={formState.jenisMutasi || 'masuk'}
                        onChange={e => {
                          const nextJenis = e.target.value as 'masuk' | 'keluar';
                          setFormState(p => ({
                            ...p,
                            jenisMutasi: nextJenis,
                            nomorSuratMutasi:
                              nextJenis === 'keluar'
                                ? enforceFixedLetterNumber(p.nomorSuratMutasi, selectedMonth || defaultMonth || 1)
                                : p.nomorSuratMutasi
                          }));
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold text-slate-900"
                      >
                        <option value="masuk">Siswa Masuk</option>
                        <option value="keluar">Siswa Keluar</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Jenis Kelamin *
                      </label>
                      <select
                        value={formState.jenisKelamin || 'L'}
                        onChange={e =>
                          setFormState(p => ({ ...p, jenisKelamin: e.target.value as 'L' | 'P' }))
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900"
                      >
                        <option value="L">Laki-Laki (L)</option>
                        <option value="P">Perempuan (P)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Kelas / Tingkat *
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.kelas || ''}
                        onChange={e => setFormState(p => ({ ...p, kelas: e.target.value }))}
                        placeholder="VII / VIII / IX"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Nama Lengkap Siswa *
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.namaSiswa || ''}
                        onChange={e => setFormState(p => ({ ...p, namaSiswa: e.target.value }))}
                        placeholder="Ahmad Rizky"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">NIS / NISN</label>
                      <input
                        type="text"
                        value={formState.nisNisn || ''}
                        onChange={e => setFormState(p => ({ ...p, nisNisn: e.target.value }))}
                        placeholder="0091234567"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className={formState.jenisMutasi === 'keluar' ? 'sm:col-span-2' : ''}>
                      <label className="block font-bold text-slate-700 mb-1">
                        {formState.jenisMutasi === 'keluar'
                          ? 'Sekolah Tujuan Mutasi *'
                          : 'Sekolah Asal Mutasi *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.sekolahAsalTujuan || ''}
                        onChange={e =>
                          setFormState(p => ({ ...p, sekolahAsalTujuan: e.target.value }))
                        }
                        placeholder="SMPN ..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    {formState.jenisMutasi === 'keluar' ? (
                      <div className="sm:col-span-2">
                        <FixedLetterNumberInput
                          value={formState.nomorSuratMutasi || ''}
                          onChange={val => setFormState(p => ({ ...p, nomorSuratMutasi: val }))}
                          label="Nomor Surat Keterangan Pindah Resmi"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Nomor Surat Keterangan Pindah
                        </label>
                        <input
                          type="text"
                          value={formState.nomorSuratMutasi || ''}
                          onChange={e =>
                            setFormState(p => ({ ...p, nomorSuratMutasi: e.target.value }))
                          }
                          placeholder="Nomor surat dari sekolah asal..."
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Alasan Mutasi</label>
                    <input
                      type="text"
                      value={formState.alasanMutasi || ''}
                      onChange={e => setFormState(p => ({ ...p, alasanMutasi: e.target.value }))}
                      placeholder="Mengikuti kepindahan tugas / domisili orang tua..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                    />
                  </div>
                </>
              )}

              {/* PPDB FIELDS */}
              {activeModule === 'ppdb' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Nomor Pendaftaran
                      </label>
                      <input
                        type="text"
                        value={formState.nomorPendaftaran || ''}
                        onChange={e =>
                          setFormState(p => ({ ...p, nomorPendaftaran: e.target.value }))
                        }
                        placeholder="PPDB-2026-001"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Tahun Ajaran</label>
                      <input
                        type="text"
                        value={formState.tahunAjaran || ''}
                        onChange={e => setFormState(p => ({ ...p, tahunAjaran: e.target.value }))}
                        placeholder="2026/2027"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Jenis Kelamin *
                      </label>
                      <select
                        value={formState.jenisKelamin || 'L'}
                        onChange={e =>
                          setFormState(p => ({ ...p, jenisKelamin: e.target.value as 'L' | 'P' }))
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900"
                      >
                        <option value="L">Laki-Laki (L)</option>
                        <option value="P">Perempuan (P)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Nama Calon Peserta Didik *
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.namaCalonSiswa || ''}
                        onChange={e =>
                          setFormState(p => ({ ...p, namaCalonSiswa: e.target.value }))
                        }
                        placeholder="Siti Nurhaliza"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">NISN / NIK</label>
                      <input
                        type="text"
                        value={formState.nisnNik || ''}
                        onChange={e => setFormState(p => ({ ...p, nisnNik: e.target.value }))}
                        placeholder="3120987654"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Asal Sekolah *</label>
                      <input
                        type="text"
                        required
                        value={formState.asalSekolahPpdb || ''}
                        onChange={e =>
                          setFormState(p => ({ ...p, asalSekolahPpdb: e.target.value }))
                        }
                        placeholder="SDN 12 Teluk / MI..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Nama Orang Tua / Wali
                      </label>
                      <input
                        type="text"
                        value={formState.namaOrangTua || ''}
                        onChange={e => setFormState(p => ({ ...p, namaOrangTua: e.target.value }))}
                        placeholder="Bapak / Ibu ..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Jalur Pendaftaran
                      </label>
                      <select
                        value={formState.jalurPendaftaran || 'Zonasi / Domisili'}
                        onChange={e =>
                          setFormState(p => ({
                            ...p,
                            jalurPendaftaran: e.target.value as TuAdminRecord['jalurPendaftaran']
                          }))
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900"
                      >
                        {PPDB_JALUR_OPTIONS.map(j => (
                          <option key={j} value={j}>
                            {j}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Status Seleksi</label>
                      <select
                        value={formState.statusPpdb || 'diterima_daftar_ulang'}
                        onChange={e =>
                          setFormState(p => ({
                            ...p,
                            statusPpdb: e.target.value as TuAdminRecord['statusPpdb']
                          }))
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold text-slate-900"
                      >
                        <option value="diterima_daftar_ulang">Diterima &amp; Daftar Ulang</option>
                        <option value="terverifikasi">Berkas Terverifikasi</option>
                        <option value="proses_seleksi">Proses Seleksi</option>
                        <option value="tidak_diterima">Tidak Diterima / Mundur</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Kelengkapan Berkas
                      </label>
                      <select
                        value={formState.statusBerkasPpdb || 'lengkap'}
                        onChange={e =>
                          setFormState(p => ({
                            ...p,
                            statusBerkasPpdb: e.target.value as TuAdminRecord['statusBerkasPpdb']
                          }))
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900"
                      >
                        <option value="lengkap">Lengkap</option>
                        <option value="belum_lengkap">Belum Lengkap</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Keterangan Tambahan</label>
                <textarea
                  rows={2}
                  value={formState.keterangan || ''}
                  onChange={e => setFormState(p => ({ ...p, keterangan: e.target.value }))}
                  placeholder="Catatan verifikasi, map arsip, atau informasi tambahan..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                />
              </div>

              {/* Lampiran Dokumen / Scan Berkas (Supabase Storage) */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-800">
                    <Paperclip className="w-4 h-4 text-sky-700" />
                    <span>Lampiran Scan Berkas / Dokumen PDF (Opsional)</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Disimpan ke Supabase Storage ({storageFolder}/)
                  </span>
                </div>

                {lampiranUploadError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-800">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Gagal mengunggah lampiran berkas</p>
                      <p>{lampiranUploadError}</p>
                    </div>
                  </div>
                )}

                {formState.lampiranUrl && (
                  <div className="p-2.5 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {(formState.lampiranMimeType?.startsWith('image/') ||
                        formState.lampiranUrl.startsWith('data:image/')) ? (
                        <img
                          src={formState.lampiranUrl}
                          alt={formState.lampiranName || 'Lampiran'}
                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5 text-sky-700" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {formState.lampiranName || 'Berkas Lampiran'}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          {formState.lampiranUrl.startsWith('data:')
                            ? 'Format Lama (Base64) · Tetap kompatibel'
                            : 'Tersimpan aman di Supabase Storage'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          triggerAttachmentDownload(
                            formState.lampiranUrl!,
                            formState.lampiranName || 'lampiran_tu'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Lihat / Unduh</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveTuLampiran}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                )}

                <label
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    isUploadingLampiran
                      ? 'bg-slate-100 border-slate-300 text-slate-500 cursor-wait'
                      : 'bg-white hover:bg-sky-50 border-slate-300 text-slate-800'
                  }`}
                >
                  {isUploadingLampiran ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-700" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-sky-700" />
                  )}
                  <span>
                    {isUploadingLampiran
                      ? 'Mengompres & Mengunggah...'
                      : formState.lampiranUrl
                      ? 'Ganti Lampiran (PDF / Gambar)'
                      : 'Unggah Scan / PDF Berkas'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    disabled={isUploadingLampiran}
                    onChange={handleUploadTuLampiran}
                    className="hidden"
                  />
                </label>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-sky-200 bg-sky-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordToJournal}
                  onChange={e => setRecordToJournal(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-sky-600 border-slate-300"
                />
                <span>
                  <strong className="block text-slate-900">
                    {isPerpusMode
                      ? 'Catat juga ke Jurnal Tugas Harian Perpustakaan (Tugas Tambahan)'
                      : 'Catat juga ke Jurnal Tugas Harian TU'}
                  </strong>
                  <span className="text-[11px] text-slate-600">
                    {isPerpusMode
                      ? 'Selain otomatis terkirim & terekap ke Pembukuan Layanan TU serta Laporan Bulanan TU, kegiatan ini langsung masuk ke Jurnal Tugas Tambahan Perpustakaan Anda.'
                      : 'Selain otomatis masuk ke lampiran Pembukuan TU pada Laporan Bulanan, kegiatan ini akan tercatat pula di Jurnal Tugas Harian.'}
                  </span>
                </span>
              </label>

          </form>
        </FullScreenFormModal>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Hapus Catatan Pembukuan TU?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Catatan yang dihapus akan dipindahkan ke tempat sampah Admin dan tidak lagi tampil pada Laporan Bulanan periode terkait.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteOne}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      {confirmBulkDeleteOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              Hapus {selectedIds.length} Catatan Terpilih?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Semua catatan terpilih pada pembukuan ini akan dihapus dari daftar aktif dan laporan bulanan.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmBulkDeleteOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Ya, Hapus Semua
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
