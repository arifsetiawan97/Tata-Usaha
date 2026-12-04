import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { LogoKabupatenDefault, LogoTutWuriDefault } from '../common/KopSurat';
import { RoleType, SavedBeritaAcaraRecord } from '../../types';
import { getLocalTodayStr } from '../../utils/taskClassification';
import {
  OfficialLetterData,
  OfficialLetterKind,
  downloadOfficialLetterDocx,
  downloadStarterTemplateDocx,
  fillUploadedDocxAndDownload,
  formatHariTanggalIndoFull,
  formatTanggalIndoFull,
  resolveDisplayNomorSurat,
  toRomanMonth
} from '../../utils/suratResmiExport';
import {
  Printer,
  Download,
  Save,
  Upload,
  FileText,
  CheckCircle2,
  Trash2,
  RotateCcw,
  Eye,
  FolderClock,
  Settings2,
  X,
  Plus,
  FileCheck2
} from 'lucide-react';

interface SuratResmiManagerProps {
  role: RoleType;
}

interface CustomDocxTemplateEntry {
  kind: OfficialLetterKind;
  fileName: string;
  dataUrl: string;
  uploadedAt: string;
}

interface VisualTemplateRef {
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt: string;
}

const TEMPLATE_ID_BY_KIND: Record<OfficialLetterKind, string> = {
  'Surat Tugas': 'surat_tugas_resmi',
  'Surat Izin': 'surat_izin_resmi',
  'Surat Sakit': 'surat_sakit_resmi'
};

const KIND_BY_TEMPLATE_ID: Record<string, OfficialLetterKind> = {
  surat_tugas_resmi: 'Surat Tugas',
  surat_izin_resmi: 'Surat Izin',
  surat_sakit_resmi: 'Surat Sakit'
};

const PLACEHOLDER_TAGS: Array<{ tag: string; desc: string }> = [
  { tag: '{{nomor_surat}}', desc: 'Nomor surat lengkap' },
  { tag: '{{dasar}}', desc: 'Dasar surat tugas' },
  { tag: '{{penerima}}', desc: 'Kepada / Penerima surat atau tugas' },
  { tag: '{{judul_tugas}}', desc: 'Untuk / Judul tugas' },
  { tag: '{{tempat_tugas}}', desc: 'Tempat tujuan tugas' },
  { tag: '{{hari_tanggal}}', desc: 'Hari & tanggal pelaksanaan (mis. Kamis, 03 Desember 2026)' },
  { tag: '{{waktu}}', desc: 'Waktu pelaksanaan' },
  { tag: '{{keterangan}}', desc: 'Keterangan Surat Izin / Surat Sakit' },
  { tag: '{{pembuat_surat}}', desc: 'Nama pembuat surat' },
  { tag: '{{ditetapkan_di}}', desc: 'Tempat penetapan surat' },
  { tag: '{{tanggal_tetap}}', desc: 'Tanggal penetapan (mis. 02 Desember 2026)' },
  { tag: '{{kepala_sekolah}}', desc: 'Nama Kepala Sekolah' },
  { tag: '{{nip_kepsek}}', desc: 'NIP Kepala Sekolah' }
];

function buildDefaultAlamatBaris(
  pemda: string,
  namaSekolah: string,
  effectiveSchoolConfig: ReturnType<typeof useApp>['effectiveSchoolConfig']
): string {
  const isSatapTeluk = /satu atap teluk/i.test(namaSekolah);
  if (
    isSatapTeluk &&
    (!effectiveSchoolConfig.desaKecamatan || !effectiveSchoolConfig.telepon || effectiveSchoolConfig.kodePos === '16128')
  ) {
    return 'RT.15 Desa Teluk, Kec. Pemayung, Kab. Batang Hari, NSS: 20.1.10.01.06.008, NPSN: 10.506.082, Pos:36657';
  }
  const parts = [
    effectiveSchoolConfig.alamat,
    effectiveSchoolConfig.desaKecamatan,
    effectiveSchoolConfig.kabupatenKota,
    effectiveSchoolConfig.nss ? `NSS: ${effectiveSchoolConfig.nss}` : '',
    effectiveSchoolConfig.npsn ? `NPSN: ${effectiveSchoolConfig.npsn}` : '',
    effectiveSchoolConfig.kodePos ? `Pos:${effectiveSchoolConfig.kodePos}` : ''
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(', ');
  return `${pemda || ''}`.trim();
}

export const SuratResmiManager: React.FC<SuratResmiManagerProps> = ({ role }) => {
  const {
    effectiveSchoolConfig,
    currentUser,
    addTask,
    updateTask,
    beritaAcaraHistory,
    saveBeritaAcaraRecord,
    deleteBeritaAcaraRecord
  } = useApp();

  const userScope = currentUser?.id || currentUser?.username || 'default';
  const customTplStorageKey = `siops_surat_custom_docx_v1_${userScope}`;
  const customKopStorageKey = `siops_surat_kop_pref_v1_${userScope}`;
  const customVisualRefKey = `siops_surat_visual_ref_v1_${userScope}`;

  const todayStr = getLocalTodayStr();
  const [todayYear, todayMonth] = todayStr.split('-').map(Number);

  const [selectedKind, setSelectedKind] = useState<OfficialLetterKind>('Surat Tugas');
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'editor' | 'history' | 'template'>('editor');
  const [autoRecordToJournal, setAutoRecordToJournal] = useState<boolean>(true);

  const [customDocxTemplates, setCustomDocxTemplates] = useState<
    Partial<Record<OfficialLetterKind, CustomDocxTemplateEntry>>
  >(() => {
    try {
      const raw = localStorage.getItem(customTplStorageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [visualTemplateRef, setVisualTemplateRef] = useState<VisualTemplateRef | null>(() => {
    try {
      const raw = localStorage.getItem(customVisualRefKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [savedKopPref, setSavedKopPref] = useState<OfficialLetterData['kop'] | null>(() => {
    try {
      const raw = localStorage.getItem(customKopStorageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const defaultPembuat =
    currentUser?.namaLengkap?.trim() ||
    effectiveSchoolConfig.operatorProfiles?.[role]?.nama?.trim() ||
    '';

  const schoolNameRaw = effectiveSchoolConfig.namaSekolah?.trim() || 'SMP NEGERI SATU ATAP TELUK';
  const isSatapTeluk = /satu atap teluk/i.test(schoolNameRaw);

  const defaultKepsekName =
    effectiveSchoolConfig.kepalaSekolah?.nama?.trim() ||
    (isSatapTeluk ? 'Zubaidi,S.Ag.M.,Pd.' : '');
  const defaultKepsekNip =
    effectiveSchoolConfig.kepalaSekolah?.nip && !effectiveSchoolConfig.kepalaSekolah.nip.includes('...')
      ? effectiveSchoolConfig.kepalaSekolah.nip.trim()
      : isSatapTeluk
      ? '196806171995121002'
      : '';

  const buildInitialKop = (): OfficialLetterData['kop'] => {
    if (savedKopPref) return savedKopPref;
    const pemdaRaw =
      effectiveSchoolConfig.pemerintahDaerah &&
      !/KABUPATEN\s*\/\s*KOTA/i.test(effectiveSchoolConfig.pemerintahDaerah)
        ? effectiveSchoolConfig.pemerintahDaerah
        : isSatapTeluk
        ? 'PEMERINTAHAN KABUPATEN BATANG HARI'
        : effectiveSchoolConfig.pemerintahDaerah || 'PEMERINTAHAN KABUPATEN';
    const dinasRaw = effectiveSchoolConfig.dinasPendidikan || 'DINAS PENDIDIKAN DAN KEBUDAYAAN';
    return {
      pemerintahDaerah: pemdaRaw,
      dinasPendidikan: dinasRaw,
      namaSekolah: schoolNameRaw,
      kecamatan: isSatapTeluk ? 'KECAMATAN PEMAYUNG' : effectiveSchoolConfig.desaKecamatan || '',
      alamatBaris: buildDefaultAlamatBaris(pemdaRaw, schoolNameRaw, effectiveSchoolConfig),
      logoKiri: effectiveSchoolConfig.logoKopKiri || effectiveSchoolConfig.logoKabupatenUrl || '',
      logoKanan: effectiveSchoolConfig.logoKopKanan || effectiveSchoolConfig.logoSekolahUrl || ''
    };
  };

  const letterHistory = useMemo(() => {
    return beritaAcaraHistory.filter(item => {
      const isOfficialLetter =
        item.templateId === 'surat_tugas_resmi' ||
        item.templateId === 'surat_izin_resmi' ||
        item.templateId === 'surat_sakit_resmi';
      if (!isOfficialLetter) return false;
      const itemRole = item.formValues?.role;
      return !itemRole || itemRole === role;
    });
  }, [beritaAcaraHistory, role]);

  const nextSeqNumber = useMemo(() => {
    const count = letterHistory.length + 1;
    return String(count).padStart(3, '0');
  }, [letterHistory.length]);

  const buildDefaultNomor = (seq: string, monthNum: number, yearNum: number): string => {
    const roman = toRomanMonth(monthNum || 12);
    const shortSchool = schoolNameRaw.toUpperCase();
    return `421.3 / ${seq} / ${shortSchool} / ${roman} / ${yearNum || 2026}`;
  };

  const [editingLetterId, setEditingLetterId] = useState<string | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [hasUnsavedJournalSync, setHasUnsavedJournalSync] = useState<boolean>(true);
  const [isReferencePdfOpen, setIsReferencePdfOpen] = useState<boolean>(false);
  const [isExportingDocx, setIsExportingDocx] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [formState, setFormState] = useState<OfficialLetterData>(() => ({
    jenisSurat: 'Surat Tugas',
    nomorSurat: buildDefaultNomor(nextSeqNumber, todayMonth || 12, todayYear || 2026),
    kosongkanNomorUrut: false,
    dasar: 'Berdasarkan undangan , Nomor: , Maka:',
    judulTugas: '',
    penerimaSurat: '',
    tempatTugas: '',
    tanggalMulai: todayStr,
    waktu: '08.00 WIB s/d selesai',
    keterangan: '',
    pembuatSurat: defaultPembuat,
    ditetapkanDi: isSatapTeluk ? 'Teluk' : effectiveSchoolConfig.kabupatenKota || 'Teluk',
    tanggalPenetapan: todayStr,
    jabatanPenandaTangan: 'Kepala sekolah',
    namaKepalaSekolah: defaultKepsekName,
    nipKepalaSekolah: defaultKepsekNip,
    kop: buildInitialKop()
  }));

  useEffect(() => {
    try {
      localStorage.setItem(customTplStorageKey, JSON.stringify(customDocxTemplates));
    } catch {
      // ignore storage quota errors
    }
  }, [customDocxTemplates, customTplStorageKey]);

  useEffect(() => {
    if (visualTemplateRef) {
      try {
        localStorage.setItem(customVisualRefKey, JSON.stringify(visualTemplateRef));
      } catch {
        // ignore
      }
    } else {
      localStorage.removeItem(customVisualRefKey);
    }
  }, [visualTemplateRef, customVisualRefKey]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4500);
  };

  const updateField = <K extends keyof OfficialLetterData>(key: K, value: OfficialLetterData[K]) => {
    setHasUnsavedJournalSync(true);
    setFormState(prev => ({ ...prev, [key]: value }));
  };

  const updateKopField = <K extends keyof OfficialLetterData['kop']>(
    key: K,
    value: OfficialLetterData['kop'][K]
  ) => {
    setFormState(prev => {
      const nextKop = { ...prev.kop, [key]: value };
      setSavedKopPref(nextKop);
      try {
        localStorage.setItem(customKopStorageKey, JSON.stringify(nextKop));
      } catch {
        // ignore
      }
      return { ...prev, kop: nextKop };
    });
  };

  const handleSelectKind = (kind: OfficialLetterKind) => {
    setSelectedKind(kind);
    setHasUnsavedJournalSync(true);
    setFormState(prev => ({
      ...prev,
      jenisSurat: kind
    }));
  };

  const handleResetNewLetter = () => {
    setEditingLetterId(null);
    setLinkedTaskId(null);
    setHasUnsavedJournalSync(true);
    setFormState(prev => ({
      ...prev,
      jenisSurat: selectedKind,
      nomorSurat: buildDefaultNomor(nextSeqNumber, todayMonth || 12, todayYear || 2026),
      dasar: 'Berdasarkan undangan , Nomor: , Maka:',
      judulTugas: '',
      penerimaSurat: '',
      tempatTugas: '',
      tanggalMulai: todayStr,
      waktu: '08.00 WIB s/d selesai',
      keterangan: '',
      pembuatSurat: prev.pembuatSurat || defaultPembuat,
      tanggalPenetapan: todayStr
    }));
  };

  const validateLetterForm = (): string | null => {
    if (!formState.pembuatSurat.trim()) {
      return 'Nama Pembuat Surat wajib diisi.';
    }
    if (!formState.penerimaSurat.trim()) {
      return selectedKind === 'Surat Tugas'
        ? 'Nama Penerima Tugas (Kepada) wajib diisi.'
        : 'Nama Penerima Surat wajib diisi.';
    }
    if (selectedKind === 'Surat Tugas') {
      if (!formState.judulTugas.trim()) return 'Judul Tugas (Untuk) wajib diisi.';
      if (!formState.tempatTugas.trim()) return 'Tempat Tugas (Tempat Tujuan) wajib diisi.';
    } else {
      if (!formState.keterangan.trim()) return 'Keterangan surat wajib diisi.';
    }
    return null;
  };

  const syncLetterToDailyJournal = (forceJournalSync: boolean): string | null => {
    if (!forceJournalSync) return linkedTaskId;

    const cleanDate = (formState.tanggalMulai || todayStr).slice(0, 10);
    const displayNo = resolveDisplayNomorSurat(formState);
    const isTaskExternal = selectedKind === 'Surat Tugas';

    const taskPayload =
      selectedKind === 'Surat Tugas'
        ? {
            role,
            date: cleanDate,
            category: isTaskExternal ? ('surat_keluar' as const) : ('layanan_umum' as const),
            taskType: 'tambahan' as const,
            title: formState.judulTugas.trim(),
            description: '',
            location: formState.tempatTugas.trim(),
            timeStart: '',
            timeEnd: '',
            status: 'selesai' as const,
            volumeUnit: '',
            petugas: formState.pembuatSurat.trim(),
            jenisSurat: 'Surat Tugas',
            penerimaSurat: formState.penerimaSurat.trim(),
            notes: displayNo ? `Nomor Surat: ${displayNo}` : ''
          }
        : {
            role,
            date: cleanDate,
            category: 'layanan_umum' as const,
            taskType: 'tambahan' as const,
            title: `${selectedKind} - ${formState.penerimaSurat.trim()}`,
            description: '',
            location: '',
            timeStart: '',
            timeEnd: '',
            status: 'selesai' as const,
            volumeUnit: '',
            petugas: formState.pembuatSurat.trim(),
            jenisSurat: selectedKind,
            penerimaSurat: formState.penerimaSurat.trim(),
            notes: formState.keterangan.trim()
          };

    if (linkedTaskId) {
      updateTask(linkedTaskId, taskPayload);
      return linkedTaskId;
    }

    const generatedId = `tsk-srt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    return addTask({ id: generatedId, ...taskPayload });
  };

  const persistLetterAndJournal = async (shouldSyncJournal: boolean): Promise<boolean> => {
    const validationErr = validateLetterForm();
    if (validationErr) {
      showToast(validationErr);
      return false;
    }

    setIsSaving(true);
    try {
      const recordId =
        editingLetterId || `ba-srt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      let resolvedLinkedTaskId = linkedTaskId;
      if (shouldSyncJournal && hasUnsavedJournalSync) {
        resolvedLinkedTaskId = syncLetterToDailyJournal(true);
        setLinkedTaskId(resolvedLinkedTaskId);
      }

      const displayNo = resolveDisplayNomorSurat(formState);
      const summaryText =
        selectedKind === 'Surat Tugas'
          ? `${selectedKind}: ${formState.penerimaSurat.trim()} — ${formState.judulTugas.trim()} (${formState.tempatTugas.trim()})`
          : `${selectedKind}: ${formState.penerimaSurat.trim()} — ${formState.keterangan.trim()}`;

      const record: SavedBeritaAcaraRecord = {
        id: recordId,
        templateId: TEMPLATE_ID_BY_KIND[selectedKind] as SavedBeritaAcaraRecord['templateId'],
        templateTitle: `${selectedKind} Resmi A4`,
        nomorSurat: displayNo || '-',
        tanggalSurat: formatTanggalIndoFull(formState.tanggalMulai),
        ringkasan: summaryText,
        formValues: {
          ...formState,
          role,
          linkedTaskId: resolvedLinkedTaskId
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const saveRes = await saveBeritaAcaraRecord(record);
      setEditingLetterId(recordId);
      setHasUnsavedJournalSync(false);

      if (saveRes.ok) {
        showToast(
          shouldSyncJournal
            ? `${selectedKind} disimpan dan otomatis tercatat ke Jurnal Tugas Harian & Laporan Bulanan.`
            : `${selectedKind} disimpan ke Riwayat Surat.`
        );
      } else {
        showToast(
          shouldSyncJournal
            ? `${selectedKind} tercatat ke Jurnal Tugas Harian (riwayat surat tersimpan lokal).`
            : saveRes.message || 'Gagal menyimpan surat.'
        );
      }
      return true;
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrintA4 = async () => {
    if (hasUnsavedJournalSync && autoRecordToJournal) {
      const ok = await persistLetterAndJournal(true);
      if (!ok) return;
    }
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handleDownloadWord = async () => {
    if (hasUnsavedJournalSync && autoRecordToJournal) {
      const ok = await persistLetterAndJournal(true);
      if (!ok) return;
    } else {
      const err = validateLetterForm();
      if (err) {
        showToast(err);
        return;
      }
    }

    setIsExportingDocx(true);
    try {
      const customTpl = customDocxTemplates[selectedKind];
      if (customTpl?.dataUrl) {
        await fillUploadedDocxAndDownload(customTpl.dataUrl, formState);
        showToast(`Word (.docx) dibuat menggunakan template unggahan "${customTpl.fileName}".`);
      } else {
        await downloadOfficialLetterDocx(formState, effectiveSchoolConfig);
        showToast(`File Word (.docx) full A4 ${selectedKind} berhasil diunduh.`);
      }
    } catch (err) {
      console.error('Export DOCX error:', err);
      showToast('Gagal membuat file Word (.docx). Coba ulangi.');
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleUploadCustomDocx = (e: React.ChangeEvent<HTMLInputElement>, targetKind: OfficialLetterKind) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.docx$/i.test(file.name)) {
      showToast('Untuk isi otomatis ke file Word, unggah file berformat .docx.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setCustomDocxTemplates(prev => ({
        ...prev,
        [targetKind]: {
          kind: targetKind,
          fileName: file.name,
          dataUrl,
          uploadedAt: new Date().toISOString()
        }
      }));
      showToast(`Template Word "${file.name}" berhasil dipasang untuk ${targetKind}.`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadVisualRef = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setVisualTemplateRef({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataUrl: String(reader.result || ''),
        uploadedAt: new Date().toISOString()
      });
      showToast(`File referensi format "${file.name}" berhasil disimpan.`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadKopLogo = (side: 'logoKiri' | 'logoKanan', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateKopField(side, String(reader.result || ''));
      showToast(`Logo ${side === 'logoKiri' ? 'Kiri' : 'Kanan'} Kop Surat diperbarui.`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleLoadFromHistory = (rec: SavedBeritaAcaraRecord) => {
    const vals = (rec.formValues || {}) as Partial<OfficialLetterData> & { linkedTaskId?: string };
    const loadedKind = KIND_BY_TEMPLATE_ID[rec.templateId] || vals.jenisSurat || 'Surat Tugas';
    setSelectedKind(loadedKind);
    setEditingLetterId(rec.id);
    setLinkedTaskId(vals.linkedTaskId || null);
    setHasUnsavedJournalSync(false);
    setFormState(prev => ({
      ...prev,
      ...vals,
      jenisSurat: loadedKind,
      kop: vals.kop || prev.kop
    }));
    setActiveWorkspaceTab('editor');
  };

  const displayNomor = resolveDisplayNomorSurat(formState);
  const activeCustomDocx = customDocxTemplates[selectedKind];

  const a4Heading =
    selectedKind === 'Surat Tugas'
      ? 'SURAT TUGAS'
      : selectedKind === 'Surat Izin'
      ? 'SURAT IZIN'
      : 'SURAT KETERANGAN SAKIT';

  const cleanNipDisplay = String(formState.nipKepalaSekolah || '').trim();
  const formattedNipDisplay = cleanNipDisplay
    ? /^NIP/i.test(cleanNipDisplay)
      ? cleanNipDisplay
      : `NIP ${cleanNipDisplay}`
    : '';

  return (
    <div className="space-y-4">
      {/* Print styling scoped specifically to ensure full A4 fidelity */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 14mm 18mm;
          }
          #surat-resmi-a4-print-root {
            width: 100% !important;
            max-width: 100% !important;
            min-height: 0 !important;
            padding: 0 !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
            font-family: Arial, Helvetica, sans-serif !important;
            color: #000000 !important;
            background: #ffffff !important;
          }
        }
      `}</style>

      {/* Top Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit">
            {(['Surat Tugas', 'Surat Izin', 'Surat Sakit'] as OfficialLetterKind[]).map(kind => (
              <button
                key={kind}
                type="button"
                onClick={() => handleSelectKind(kind)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedKind === kind
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {kind}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setActiveWorkspaceTab('editor')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeWorkspaceTab === 'editor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Buat & Pratinjau A4</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveWorkspaceTab('template')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeWorkspaceTab === 'template'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Upload Format & Kop</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveWorkspaceTab('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeWorkspaceTab === 'history'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderClock className="w-3.5 h-3.5" />
              <span className="tabular-nums">Riwayat Surat ({letterHistory.length})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
          <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRecordToJournal}
              onChange={e => setAutoRecordToJournal(e.target.checked)}
              className="w-4 h-4 rounded text-sky-600 border-slate-300 focus:ring-sky-500 cursor-pointer"
            />
            <span>Otomatis catat ke Jurnal Tugas Harian &amp; Laporan Bulanan saat membuat/cetak surat</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {activeCustomDocx && (
              <span className="text-[11px] font-semibold text-emerald-800">
                Template Word aktif: {activeCustomDocx.fileName}
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsReferencePdfOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Lihat Contoh PDF A4</span>
            </button>
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: EDITOR & FULL A4 LIVE PREVIEW */}
      {activeWorkspaceTab === 'editor' && (
        <div className="flex flex-col xl:flex-row gap-5 items-start">
          {/* Form Column */}
          <div className="no-print w-full xl:w-[430px] shrink-0 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Isian {selectedKind}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {editingLetterId ? 'Mengubah surat tersimpan' : 'Surat baru · Ukuran cetak Full A4'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetNewLetter}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                title="Buat surat baru yang kosong"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Surat Baru</span>
              </button>
            </div>

            {/* Conditional Core Fields */}
            {selectedKind === 'Surat Tugas' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pembuat Surat *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.pembuatSurat}
                    onChange={e => updateField('pembuatSurat', e.target.value)}
                    placeholder="Nama petugas pembuat surat"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Penerima Tugas (Kepada) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.penerimaSurat}
                    onChange={e => updateField('penerimaSurat', e.target.value)}
                    placeholder="Mis. Khoiriyah, S,Hum."
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Judul Tugas (Untuk) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.judulTugas}
                    onChange={e => updateField('judulTugas', e.target.value)}
                    placeholder="Mis. Mengikuti MGMP Bahasa Inggris 2 Kab. Batang Hari"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tempat Tugas (Tempat Tujuan) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.tempatTugas}
                    onChange={e => updateField('tempatTugas', e.target.value)}
                    placeholder="Mis. Gedung Perpustakaan Daerah Kab. Batang Hari"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Dasar Surat Tugas
                    </label>
                    <textarea
                      rows={2}
                      value={formState.dasar}
                      onChange={e => updateField('dasar', e.target.value)}
                      placeholder="Mis. Berdasarkan undangan MGMP, Nomor:25/MGMP-BING 2/SMP/BTH2026, Maka:"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tanggal Tugas
                      </label>
                      <input
                        type="date"
                        value={formState.tanggalMulai}
                        onChange={e => updateField('tanggalMulai', e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Waktu Pelaksanaan
                      </label>
                      <input
                        type="text"
                        value={formState.waktu}
                        onChange={e => updateField('waktu', e.target.value)}
                        placeholder="08.00 WIB s/d selesai"
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pembuat Surat *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.pembuatSurat}
                    onChange={e => updateField('pembuatSurat', e.target.value)}
                    placeholder="Nama pembuat surat"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Penerima Surat *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.penerimaSurat}
                    onChange={e => updateField('penerimaSurat', e.target.value)}
                    placeholder="Nama guru/pegawai/siswa penerima surat"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Keterangan *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={formState.keterangan}
                    onChange={e => updateField('keterangan', e.target.value)}
                    placeholder={
                      selectedKind === 'Surat Izin'
                        ? 'Contoh: Izin tidak masuk kerja/kegiatan dikarenakan urusan keluarga selama 1 hari.'
                        : 'Contoh: Keterangan sakit dan sedang menjalani istirahat rawat jalan sesuai anjuran dokter.'
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal {selectedKind}
                  </label>
                  <input
                    type="date"
                    value={formState.tanggalMulai}
                    onChange={e => updateField('tanggalMulai', e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-mono tabular-nums"
                  />
                </div>
              </div>
            )}

            {/* Common Letter Number & Signatory Meta */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nomor Surat
                </label>
                <input
                  type="text"
                  value={formState.nomorSurat}
                  onChange={e => updateField('nomorSurat', e.target.value)}
                  placeholder="421.3 / 001 / SMP SATU ATAP TELUK / XII / 2026"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-mono"
                />
                <label className="inline-flex items-center gap-2 mt-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formState.kosongkanNomorUrut)}
                    onChange={e => updateField('kosongkanNomorUrut', e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900"
                  />
                  <span>Kosongkan ruang nomor urut saat cetak (untuk tulis tangan)</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ditetapkan di
                  </label>
                  <input
                    type="text"
                    value={formState.ditetapkanDi}
                    onChange={e => updateField('ditetapkanDi', e.target.value)}
                    placeholder="Teluk"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pada Tanggal
                  </label>
                  <input
                    type="date"
                    value={formState.tanggalPenetapan}
                    onChange={e => updateField('tanggalPenetapan', e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    value={formState.namaKepalaSekolah}
                    onChange={e => updateField('namaKepalaSekolah', e.target.value)}
                    placeholder="Zubaidi,S.Ag.M.,Pd."
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    NIP Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    value={formState.nipKepalaSekolah}
                    onChange={e => updateField('nipKepalaSekolah', e.target.value)}
                    placeholder="196806171995121002"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => persistLetterAndJournal(autoRecordToJournal)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>
                  {autoRecordToJournal
                    ? 'Simpan Surat & Catat ke Jurnal Harian'
                    : 'Simpan ke Riwayat Surat'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handlePrintA4}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Full A4</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingDocx}
                  onClick={handleDownloadWord}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExportingDocx ? 'Menyusun...' : 'Unduh Word (.docx)'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Full A4 Live Preview Sheet */}
          <div className="flex-1 min-w-0 w-full">
            <div className="no-print mb-2 flex items-center justify-between text-xs text-slate-600 px-1">
              <span>Pratinjau Kertas Full A4 (210 mm × 297 mm)</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                Standar Format Resmi Sekolah
              </span>
            </div>

            <div className="overflow-x-auto bg-slate-200/70 print:bg-white rounded-2xl print:rounded-none p-3 sm:p-6 print:p-0 border border-slate-300/80 print:border-none">
              <div
                id="surat-resmi-a4-print-root"
                style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
                className="mx-auto bg-white text-black shadow-lg print:shadow-none w-[210mm] min-h-[297mm] print:w-full print:min-h-0 px-[18mm] py-[14mm] print:px-0 print:py-0"
              >
                {/* KOP SURAT - Sesuai persis layout PDF */}
                <div className="grid grid-cols-[88px_1fr_88px] items-center gap-3 pb-2">
                  <div className="flex justify-center items-center">
                    {formState.kop.logoKiri ? (
                      <img
                        src={formState.kop.logoKiri}
                        alt="Logo Daerah"
                        referrerPolicy="no-referrer"
                        className="w-[74px] h-[74px] object-contain"
                      />
                    ) : (
                      <LogoKabupatenDefault className="w-[74px] h-[82px]" bannerText="PEMDA" />
                    )}
                  </div>

                  <div className="text-center leading-tight">
                    {formState.kop.pemerintahDaerah && (
                      <div className="text-[13.5pt] font-normal tracking-wide uppercase text-black">
                        {formState.kop.pemerintahDaerah}
                      </div>
                    )}
                    {formState.kop.dinasPendidikan && (
                      <div className="text-[13.5pt] font-normal tracking-wide uppercase text-black">
                        {formState.kop.dinasPendidikan}
                      </div>
                    )}
                    <div className="text-[16pt] font-bold tracking-tight uppercase text-black my-[1px]">
                      {formState.kop.namaSekolah}
                    </div>
                    {formState.kop.kecamatan && (
                      <div className="text-[12pt] font-normal uppercase text-black">
                        {formState.kop.kecamatan}
                      </div>
                    )}
                    {formState.kop.alamatBaris && (
                      <div className="text-[8.5pt] font-normal text-black mt-[2px]">
                        {formState.kop.alamatBaris}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-center items-center">
                    {formState.kop.logoKanan ? (
                      <img
                        src={formState.kop.logoKanan}
                        alt="Logo Sekolah"
                        referrerPolicy="no-referrer"
                        className="w-[74px] h-[74px] object-contain"
                      />
                    ) : (
                      <LogoTutWuriDefault className="w-[74px] h-[82px]" />
                    )}
                  </div>
                </div>

                {/* Garis Ganda Resmi di Bawah Kop */}
                <div className="w-full mb-5">
                  <div className="h-[3px] bg-black w-full" />
                  <div className="h-[1px] bg-black w-full mt-[2px]" />
                </div>

                {/* Judul & Nomor Surat */}
                <div className="text-center mb-8">
                  <div className="text-[12pt] font-bold underline underline-offset-4 tracking-wide text-black">
                    {a4Heading}
                  </div>
                  <div className="text-[11pt] text-black mt-0.5 whitespace-pre-wrap">
                    Nomor : {displayNomor}
                  </div>
                </div>

                {/* Body per Jenis Surat */}
                {selectedKind === 'Surat Tugas' ? (
                  <>
                    {/* Dasar */}
                    <div className="flex items-start text-[11pt] leading-[1.45] mb-10">
                      <div className="w-[82px] shrink-0">Dasar</div>
                      <div className="w-[18px] shrink-0">:</div>
                      <div className="flex-1">{formState.dasar || '-'}</div>
                    </div>

                    {/* Kepala Menugaskan */}
                    <div className="text-center text-[11pt] font-bold leading-[1.6] mb-9">
                      <div className="uppercase">
                        KEPALA {formState.kop.namaSekolah || schoolNameRaw}
                      </div>
                      <div>MENUGASKAN:</div>
                    </div>

                    {/* Tabel Kepada / Untuk / Tempat Tujuan / Hari Tanggal / Waktu */}
                    <div className="flex flex-col gap-4 text-[11pt] leading-[1.45] mb-14">
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Kepada</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.penerimaSurat || '...'}</div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Untuk</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.judulTugas || '...'}</div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Tempat Tujuan</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.tempatTugas || '...'}</div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Pada Hari / Tanggal</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">
                          {formatHariTanggalIndoFull(formState.tanggalMulai)}
                        </div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Waktu</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.waktu || '08.00 WIB s/d selesai'}</div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-[11pt] leading-[1.55] mb-14 flex flex-col gap-6">
                    <p>
                      Yang bertanda tangan di bawah ini Kepala{' '}
                      {formState.kop.namaSekolah || schoolNameRaw} menerangkan bahwa:
                    </p>
                    <div className="flex flex-col gap-3.5 pl-2">
                      <div className="flex items-start">
                        <div className="w-[185px] shrink-0">Nama Penerima Surat</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.penerimaSurat || '...'}</div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[185px] shrink-0">Pembuat / Pengusul Surat</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.pembuatSurat || '...'}</div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[185px] shrink-0">Pada Hari / Tanggal</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">
                          {formatHariTanggalIndoFull(formState.tanggalMulai)}
                        </div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[185px] shrink-0">Keterangan</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1 whitespace-pre-line">
                          {formState.keterangan || '...'}
                        </div>
                      </div>
                    </div>
                    <p>
                      {selectedKind === 'Surat Izin'
                        ? 'Demikian surat izin ini dibuat untuk dapat dipergunakan sebagaimana mestinya.'
                        : 'Demikian surat keterangan sakit ini dibuat agar dapat dipergunakan sebagaimana mestinya.'}
                    </p>
                  </div>
                )}

                {/* Blok Penetapan & Tanda Tangan Kanan */}
                <div className="flex justify-end text-[11pt] leading-[1.5] pt-2">
                  <div className="w-[275px]">
                    <div className="flex items-start">
                      <div className="w-[112px] shrink-0">Ditetapkan di</div>
                      <div className="w-[16px] shrink-0">:</div>
                      <div className="flex-1">{formState.ditetapkanDi || 'Teluk'}</div>
                    </div>
                    <div className="flex items-start">
                      <div className="w-[112px] shrink-0">Pada Tanggal</div>
                      <div className="w-[16px] shrink-0">:</div>
                      <div className="flex-1">
                        {formatTanggalIndoFull(formState.tanggalPenetapan)}
                      </div>
                    </div>

                    <div className="mt-5 mb-20">
                      {formState.jabatanPenandaTangan || 'Kepala sekolah'}
                    </div>

                    <div>{formState.namaKepalaSekolah || '........................................'}</div>
                    {formattedNipDisplay && <div>{formattedNipDisplay}</div>}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UPLOAD FORMAT TEMPLATE & KOP SURAT */}
      {activeWorkspaceTab === 'template' && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Upload Custom .docx Template Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Unggah Template Word (.docx) Sendiri
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Jika Anda mengunggah file .docx dengan tag, tombol Unduh Word akan mengisi file Anda secara otomatis sambil mempertahankan desain aslinya.
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadStarterTemplateDocx(effectiveSchoolConfig)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Contoh .docx</span>
              </button>
            </div>

            <div className="space-y-3">
              {(['Surat Tugas', 'Surat Izin', 'Surat Sakit'] as OfficialLetterKind[]).map(kind => {
                const entry = customDocxTemplates[kind];
                return (
                  <div
                    key={kind}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">{kind}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {entry
                          ? `Terpasang: ${entry.fileName}`
                          : 'Menggunakan format bawaan Full A4 (sesuai PDF contoh)'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{entry ? 'Ganti .docx' : 'Unggah .docx'}</span>
                        <input
                          type="file"
                          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          onChange={e => handleUploadCustomDocx(e, kind)}
                          className="hidden"
                        />
                      </label>
                      {entry && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomDocxTemplates(prev => {
                              const next = { ...prev };
                              delete next[kind];
                              return next;
                            });
                            showToast(`Template kustom ${kind} dihapus, kembali ke format Full A4 bawaan.`);
                          }}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          title="Hapus template unggahan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-800 mb-2">
                Daftar Tag Isian untuk File Word (.docx)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                {PLACEHOLDER_TAGS.map(item => (
                  <div key={item.tag} className="flex items-center gap-2 text-slate-600">
                    <code className="font-mono text-[10.5px] px-1.5 py-0.5 bg-slate-100 text-slate-900 rounded">
                      {item.tag}
                    </code>
                    <span className="truncate">{item.desc}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Optional Visual Reference Upload (PDF/PNG/JPG) */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Simpan Referensi File Contoh (PDF / Gambar)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {visualTemplateRef
                      ? `Tersimpan: ${visualTemplateRef.fileName}`
                      : 'Opsional: simpan file PDF/gambar contoh surat sekolah Anda sebagai acuan.'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Contoh</span>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={handleUploadVisualRef}
                      className="hidden"
                    />
                  </label>
                  {visualTemplateRef && (
                    <button
                      type="button"
                      onClick={() => setVisualTemplateRef(null)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      title="Hapus referensi"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Kop Surat & Logo Adjustment Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">
                Pengaturan Kop Surat Resmi A4
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sesuaikan teks Kop Surat dan logo kiri/kanan sesuai surat resmi instansi Anda.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Baris 1 (Pemerintah Daerah)
                </label>
                <input
                  type="text"
                  value={formState.kop.pemerintahDaerah}
                  onChange={e => updateKopField('pemerintahDaerah', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Baris 2 (Dinas Pendidikan)
                </label>
                <input
                  type="text"
                  value={formState.kop.dinasPendidikan}
                  onChange={e => updateKopField('dinasPendidikan', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Baris 3 (Nama Sekolah — Tebal)
                </label>
                <input
                  type="text"
                  value={formState.kop.namaSekolah}
                  onChange={e => updateKopField('namaSekolah', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Baris 4 (Kecamatan)
                </label>
                <input
                  type="text"
                  value={formState.kop.kecamatan}
                  onChange={e => updateKopField('kecamatan', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Baris 5 (Alamat, NSS, NPSN, Kode Pos)
                </label>
                <input
                  type="text"
                  value={formState.kop.alamatBaris}
                  onChange={e => updateKopField('alamatBaris', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="text-xs font-semibold text-slate-800">Logo Kop Kiri</div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-semibold cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>Unggah Logo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => handleUploadKopLogo('logoKiri', e)}
                        className="hidden"
                      />
                    </label>
                    {formState.kop.logoKiri && (
                      <button
                        type="button"
                        onClick={() => updateKopField('logoKiri', '')}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="text-xs font-semibold text-slate-800">Logo Kop Kanan</div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-semibold cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>Unggah Logo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => handleUploadKopLogo('logoKanan', e)}
                        className="hidden"
                      />
                    </label>
                    {formState.kop.logoKanan && (
                      <button
                        type="button"
                        onClick={() => updateKopField('logoKanan', '')}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RIWAYAT SURAT */}
      {activeWorkspaceTab === 'history' && (
        <div className="no-print bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Riwayat Surat Resmi Tersimpan
              </h2>
              <p className="text-xs text-slate-500">
                Klik surat untuk membuka kembali pratinjau A4, mencetak ulang, atau mengunduh Word (.docx).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                handleResetNewLetter();
                setActiveWorkspaceTab('editor');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Surat Baru</span>
            </button>
          </div>

          {letterHistory.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-300 rounded-xl">
              <FileCheck2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                Belum ada riwayat surat tersimpan.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Buat Surat Tugas, Surat Izin, atau Surat Sakit dari tab editor untuk menyimpannya di sini sekaligus mencatat ke Jurnal Tugas Harian.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {letterHistory.map(rec => {
                const kindLabel = KIND_BY_TEMPLATE_ID[rec.templateId] || rec.templateTitle;
                return (
                  <div
                    key={rec.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-bold text-slate-900">{kindLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{rec.nomorSurat}</span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.tanggalSurat}</span>
                      </div>
                      <p className="text-xs text-slate-700 font-medium truncate">
                        {rec.ringkasan}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadFromHistory(rec)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Buka &amp; Cetak A4
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteBeritaAcaraRecord(rec.id);
                          showToast('Riwayat surat dihapus.');
                        }}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Hapus surat"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal Pratinjau PDF Contoh Resmi */}
      {isReferencePdfOpen && (
        <div
          onClick={() => setIsReferencePdfOpen(false)}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl w-full max-w-4xl h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <div className="text-sm font-bold text-slate-900">
                {visualTemplateRef
                  ? `Contoh Format Surat Unggahan: ${visualTemplateRef.fileName}`
                  : 'Contoh Format Surat Tugas A4 Resmi'}
              </div>
              <button
                type="button"
                onClick={() => setIsReferencePdfOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 p-2 overflow-auto flex items-center justify-center">
              {visualTemplateRef ? (
                visualTemplateRef.mimeType.startsWith('image/') ? (
                  <img
                    src={visualTemplateRef.dataUrl}
                    alt={visualTemplateRef.fileName}
                    className="max-w-full max-h-full object-contain"
                  />
                ) : (
                  <iframe
                    src={visualTemplateRef.dataUrl}
                    title={visualTemplateRef.fileName}
                    className="w-full h-full rounded-lg bg-white"
                  />
                )
              ) : (
                <iframe
                  src="/assets/aistudio/surat_tugas_d0d2f50b.pdf"
                  title="Contoh Format Surat Tugas A4"
                  className="w-full h-full rounded-lg bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
