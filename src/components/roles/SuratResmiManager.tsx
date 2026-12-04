import React, { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { LogoKabupatenDefault, LogoTutWuriDefault } from '../common/KopSurat';
import { AdminLetterFormatTemplate, RoleType, SavedBeritaAcaraRecord } from '../../types';
import { getLocalTodayStr } from '../../utils/taskClassification';
import {
  OfficialLetterData,
  OfficialLetterKind,
  downloadOfficialLetterDocx,
  downloadStarterTemplateDocx,
  fillUploadedDocxAndDownload,
  formatHariTanggalIndoFull,
  formatRecipientDisplayLines,
  formatSuratIzinTanggalDisplay,
  formatTanggalIndoFull,
  interpolateLetterText,
  isOfficialStudioLetterRecord,
  joinRecipientsPlain,
  resolveDisplayNomorSurat,
  resolveEffectiveLetterTemplates,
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

const BUILTIN_RECORD_TEMPLATE_IDS: Record<string, string> = {
  surat_tugas: 'surat_tugas_resmi',
  surat_izin: 'surat_izin_resmi',
  surat_sakit: 'surat_sakit_resmi',
  surat_pengantar: 'surat_pengantar_resmi',
  surat_permohonan: 'surat_permohonan_resmi',
  surat_lainnya: 'surat_lainnya_resmi'
};

const REVERSE_RECORD_TEMPLATE_IDS: Record<string, string> = {
  surat_tugas_resmi: 'surat_tugas',
  surat_izin_resmi: 'surat_izin',
  surat_sakit_resmi: 'surat_sakit',
  surat_pengantar_resmi: 'surat_pengantar',
  surat_permohonan_resmi: 'surat_permohonan',
  surat_lainnya_resmi: 'surat_lainnya'
};

function getSavedRecordTemplateId(formatId: string): string {
  return BUILTIN_RECORD_TEMPLATE_IDS[formatId] || `surat_resmi_${formatId}`;
}

const PLACEHOLDER_TAGS: Array<{ tag: string; desc: string }> = [
  { tag: '{{judul_surat}}', desc: 'Judul besar surat (SURAT TUGAS / PENGANTAR / dll)' },
  { tag: '{{nomor_surat}}', desc: 'Nomor surat lengkap' },
  { tag: '{{dasar}}', desc: 'Dasar surat tugas / izin' },
  { tag: '{{penerima}}', desc: 'Kepada / Tujuan / Penerima surat' },
  { tag: '{{perihal}}', desc: 'Perihal / Judul / Berkas yang dikirim' },
  { tag: '{{judul_tugas}}', desc: 'Untuk / Judul tugas' },
  { tag: '{{tempat_tugas}}', desc: 'Tempat tujuan tugas' },
  { tag: '{{alamat_tujuan}}', desc: 'Alamat tujuan Surat Pengantar / Permohonan' },
  { tag: '{{banyaknya}}', desc: 'Banyaknya berkas (Surat Pengantar)' },
  { tag: '{{lampiran}}', desc: 'Lampiran surat' },
  { tag: '{{hari_tanggal}}', desc: 'Hari & tanggal pelaksanaan' },
  { tag: '{{waktu}}', desc: 'Waktu pelaksanaan' },
  { tag: '{{keterangan}}', desc: 'Keterangan / Isi / Alasan surat' },
  { tag: '{{pembuka}}', desc: 'Paragraf pembuka dari format Admin' },
  { tag: '{{penutup}}', desc: 'Paragraf penutup dari format Admin' },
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
    siteSettings,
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

  const effectiveTemplates = useMemo(
    () => resolveEffectiveLetterTemplates(siteSettings?.officialLetterTemplates),
    [siteSettings?.officialLetterTemplates]
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('surat_tugas');
  const activeTemplate: AdminLetterFormatTemplate = useMemo(
    () => effectiveTemplates.find(t => t.id === selectedTemplateId) || effectiveTemplates[0],
    [effectiveTemplates, selectedTemplateId]
  );
  const selectedKind: OfficialLetterKind = activeTemplate.label;

  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'editor' | 'history' | 'template'>('editor');
  const [autoRecordToJournal, setAutoRecordToJournal] = useState<boolean>(true);

  const [customDocxTemplates, setCustomDocxTemplates] = useState<
    Record<string, CustomDocxTemplateEntry>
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
      if (!isOfficialStudioLetterRecord(item)) return false;
      const itemRole = item.formValues?.role;
      return !itemRole || itemRole === role;
    });
  }, [beritaAcaraHistory, role]);

  const nextSeqNumber = useMemo(() => {
    const count = letterHistory.length + 1;
    return String(count).padStart(3, '0');
  }, [letterHistory.length]);

  const buildDefaultNomor = (
    seq: string,
    monthNum: number,
    yearNum: number,
    prefix: string = '421.3'
  ): string => {
    const roman = toRomanMonth(monthNum || 12);
    const shortSchool = schoolNameRaw.toUpperCase();
    return `${prefix || '421.3'} / ${seq} / ${shortSchool} / ${roman} / ${yearNum || 2026}`;
  };

  const [editingLetterId, setEditingLetterId] = useState<string | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [hasUnsavedJournalSync, setHasUnsavedJournalSync] = useState<boolean>(true);
  const [isReferencePdfOpen, setIsReferencePdfOpen] = useState<boolean>(false);
  const [isExportingDocx, setIsExportingDocx] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [formState, setFormState] = useState<OfficialLetterData>(() => ({
    jenisSurat: activeTemplate.label,
    templateFormatId: activeTemplate.id,
    nomorSurat: buildDefaultNomor(
      nextSeqNumber,
      todayMonth || 12,
      todayYear || 2026,
      activeTemplate.nomorPrefix || '421.3'
    ),
    kosongkanNomorUrut: false,
    dasar: activeTemplate.defaultDasar || 'Berdasarkan undangan , Nomor: , Maka:',
    judulTugas: '',
    penerimaSurat: '',
    penerimaList: [''],
    tempatTugas: '',
    alamatTujuan: '',
    banyaknya: '1 (Satu) Berkas',
    lampiran: activeTemplate.defaultLampiran || '-',
    tanggalMulai: todayStr,
    tanggalSelesai: '',
    waktu: activeTemplate.defaultWaktu || '08.00 WIB s/d selesai',
    keterangan: '',
    pembuatSurat: defaultPembuat,
    ditetapkanDi: isSatapTeluk ? 'Teluk' : effectiveSchoolConfig.kabupatenKota || 'Teluk',
    tanggalPenetapan: todayStr,
    jabatanPenandaTangan: activeTemplate.jabatanPenandaTangan || 'Kepala sekolah',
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

  const updateRecipientAt = (index: number, value: string) => {
    setHasUnsavedJournalSync(true);
    setFormState(prev => {
      const list = [
        ...(prev.penerimaList && prev.penerimaList.length > 0
          ? prev.penerimaList
          : [prev.penerimaSurat || ''])
      ];
      list[index] = value;
      return {
        ...prev,
        penerimaList: list,
        penerimaSurat: list.map(s => s.trim()).filter(Boolean).join(', ')
      };
    });
  };

  const addRecipientRow = () => {
    setHasUnsavedJournalSync(true);
    setFormState(prev => {
      const current =
        prev.penerimaList && prev.penerimaList.length > 0
          ? prev.penerimaList
          : [prev.penerimaSurat || ''];
      return {
        ...prev,
        penerimaList: [...current, '']
      };
    });
  };

  const removeRecipientRow = (index: number) => {
    setHasUnsavedJournalSync(true);
    setFormState(prev => {
      const current =
        prev.penerimaList && prev.penerimaList.length > 0
          ? prev.penerimaList
          : [prev.penerimaSurat || ''];
      const filtered = current.filter((_, i) => i !== index);
      const nextList = filtered.length > 0 ? filtered : [''];
      return {
        ...prev,
        penerimaList: nextList,
        penerimaSurat: nextList.map(s => s.trim()).filter(Boolean).join(', ')
      };
    });
  };

  const isTemplateIzinVariant = (tpl: AdminLetterFormatTemplate): boolean =>
    tpl.id === 'surat_izin' ||
    (tpl.layoutMode === 'tugas_izin' && /izin/i.test(`${tpl.label} ${tpl.subHeadingLine2 || ''}`));

  const handleSelectTemplate = (tpl: AdminLetterFormatTemplate) => {
    const prevDefaultDasar = activeTemplate.defaultDasar || '';
    const prevDefaultWaktu = activeTemplate.defaultWaktu || '';
    const prevPrefix = activeTemplate.nomorPrefix || '421.3';
    const prevJabatan = activeTemplate.jabatanPenandaTangan || 'Kepala sekolah';

    setSelectedTemplateId(tpl.id);
    setHasUnsavedJournalSync(true);

    setFormState(prev => {
      let nextNomor = prev.nomorSurat;
      const newPrefix = tpl.nomorPrefix || '421.3';
      if (newPrefix !== prevPrefix && nextNomor.startsWith(`${prevPrefix} /`)) {
        nextNomor = `${newPrefix} /${nextNomor.slice(prevPrefix.length + 2)}`;
      }

      const nextDasar =
        tpl.defaultDasar && (!prev.dasar || prev.dasar === prevDefaultDasar)
          ? tpl.defaultDasar
          : prev.dasar;

      const targetWaktu = tpl.defaultWaktu || (isTemplateIzinVariant(tpl) ? '-' : '08.00 WIB s/d selesai');
      const nextWaktu =
        !prev.waktu || prev.waktu === prevDefaultWaktu || prev.waktu === '-' || prev.waktu === '08.00 WIB s/d selesai'
          ? targetWaktu
          : prev.waktu;

      const nextLampiran =
        tpl.defaultLampiran && (!prev.lampiran || prev.lampiran === '-' || prev.lampiran === '1 (Satu) Berkas')
          ? tpl.defaultLampiran
          : prev.lampiran;

      const nextJabatan =
        tpl.jabatanPenandaTangan && (!prev.jabatanPenandaTangan || prev.jabatanPenandaTangan === prevJabatan)
          ? tpl.jabatanPenandaTangan
          : prev.jabatanPenandaTangan;

      return {
        ...prev,
        jenisSurat: tpl.label,
        templateFormatId: tpl.id,
        nomorSurat: nextNomor,
        dasar: nextDasar,
        waktu: nextWaktu,
        lampiran: nextLampiran,
        jabatanPenandaTangan: nextJabatan
      };
    });
  };

  const handleResetNewLetter = () => {
    setEditingLetterId(null);
    setLinkedTaskId(null);
    setHasUnsavedJournalSync(true);
    setFormState(prev => ({
      ...prev,
      jenisSurat: activeTemplate.label,
      templateFormatId: activeTemplate.id,
      nomorSurat: buildDefaultNomor(
        nextSeqNumber,
        todayMonth || 12,
        todayYear || 2026,
        activeTemplate.nomorPrefix || '421.3'
      ),
      dasar: activeTemplate.defaultDasar || 'Berdasarkan undangan , Nomor: , Maka:',
      judulTugas: '',
      penerimaSurat: '',
      penerimaList: [''],
      tempatTugas: '',
      alamatTujuan: '',
      banyaknya: '1 (Satu) Berkas',
      lampiran: activeTemplate.defaultLampiran || '-',
      tanggalMulai: todayStr,
      tanggalSelesai: '',
      waktu: activeTemplate.defaultWaktu || (isTemplateIzinVariant(activeTemplate) ? '-' : '08.00 WIB s/d selesai'),
      keterangan: '',
      pembuatSurat: prev.pembuatSurat || defaultPembuat,
      tanggalPenetapan: todayStr,
      jabatanPenandaTangan: activeTemplate.jabatanPenandaTangan || prev.jabatanPenandaTangan || 'Kepala sekolah'
    }));
  };

  const isMultiRecipientTugas =
    activeTemplate.layoutMode === 'tugas_izin' && !isTemplateIzinVariant(activeTemplate);
  const isSuratIzinMode =
    activeTemplate.layoutMode === 'tugas_izin' && isTemplateIzinVariant(activeTemplate);
  const isPengantarMode = activeTemplate.layoutMode === 'pengantar_tabel';

  const validateLetterForm = (): string | null => {
    if (!formState.pembuatSurat.trim()) {
      return 'Nama Pembuat Surat wajib diisi.';
    }
    const resolvedRecipient = isMultiRecipientTugas
      ? joinRecipientsPlain(formState.penerimaList, formState.penerimaSurat)
      : formState.penerimaSurat.trim();
    if (!resolvedRecipient) {
      return isMultiRecipientTugas
        ? 'Minimal 1 nama Penerima Tugas (Kepada) wajib diisi.'
        : isPengantarMode
        ? 'Tujuan / Penerima Surat (Kepada Yth.) wajib diisi.'
        : 'Nama Penerima / Tujuan Surat wajib diisi.';
    }
    if (isMultiRecipientTugas) {
      if (!formState.judulTugas.trim()) return 'Judul Tugas (Untuk) wajib diisi.';
      if (!formState.tempatTugas.trim()) return 'Tempat Tugas (Tempat Tujuan) wajib diisi.';
    } else if (isPengantarMode) {
      if (!formState.judulTugas.trim()) return 'Jenis Surat / Berkas yang Dikirim wajib diisi.';
      if (!formState.keterangan.trim()) return 'Keterangan pengiriman berkas wajib diisi.';
    } else {
      if (!formState.keterangan.trim()) {
        return isSuratIzinMode
          ? 'Kolom Untuk / Keterangan Surat Izin wajib diisi.'
          : `${activeTemplate.keteranganLabel || 'Isi / Keterangan Surat'} wajib diisi.`;
      }
    }
    return null;
  };

  const syncLetterToDailyJournal = (forceJournalSync: boolean): string | null => {
    if (!forceJournalSync) return linkedTaskId;

    const cleanDate = (formState.tanggalMulai || todayStr).slice(0, 10);
    const displayNo = resolveDisplayNomorSurat(formState);
    const resolvedRecipients = isMultiRecipientTugas
      ? joinRecipientsPlain(formState.penerimaList, formState.penerimaSurat)
      : formState.penerimaSurat.trim();

    const taskPayload = isMultiRecipientTugas
      ? {
          role,
          date: cleanDate,
          category: 'surat_keluar' as const,
          taskType: 'tambahan' as const,
          title: formState.judulTugas.trim(),
          description: '',
          location: formState.tempatTugas.trim(),
          timeStart: '',
          timeEnd: '',
          status: 'selesai' as const,
          volumeUnit: '',
          petugas: formState.pembuatSurat.trim(),
          jenisSurat: activeTemplate.label,
          penerimaSurat: resolvedRecipients,
          notes: displayNo ? `Nomor Surat: ${displayNo}` : ''
        }
      : isPengantarMode
      ? {
          role,
          date: cleanDate,
          category: 'surat_keluar' as const,
          taskType: 'tambahan' as const,
          title: `${activeTemplate.label}: ${formState.judulTugas.trim()}`,
          description: '',
          location: (formState.alamatTujuan || formState.tempatTugas || '').trim(),
          timeStart: '',
          timeEnd: '',
          status: 'selesai' as const,
          volumeUnit: (formState.banyaknya || '').trim(),
          petugas: formState.pembuatSurat.trim(),
          jenisSurat: activeTemplate.label,
          penerimaSurat: resolvedRecipients,
          notes: [
            displayNo ? `No: ${displayNo}` : '',
            formState.banyaknya ? `Banyaknya: ${formState.banyaknya}` : '',
            formState.keterangan.trim()
          ]
            .filter(Boolean)
            .join(' · ')
        }
      : {
          role,
          date: cleanDate,
          category:
            activeTemplate.id === 'surat_izin' || activeTemplate.id === 'surat_sakit'
              ? ('layanan_umum' as const)
              : ('surat_keluar' as const),
          taskType: 'tambahan' as const,
          title: formState.judulTugas.trim()
            ? `${activeTemplate.label}: ${formState.judulTugas.trim()} (${resolvedRecipients})`
            : `${activeTemplate.label} - ${resolvedRecipients}`,
          description: '',
          location: '',
          timeStart: '',
          timeEnd: '',
          status: 'selesai' as const,
          volumeUnit: '',
          petugas: formState.pembuatSurat.trim(),
          jenisSurat: activeTemplate.label,
          penerimaSurat: resolvedRecipients,
          notes: [displayNo ? `No: ${displayNo}` : '', formState.keterangan.trim()]
            .filter(Boolean)
            .join(' · ')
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

      const resolvedRecipients = isMultiRecipientTugas
        ? joinRecipientsPlain(formState.penerimaList, formState.penerimaSurat)
        : formState.penerimaSurat.trim();
      const displayNo = resolveDisplayNomorSurat(formState);
      const summaryText = isMultiRecipientTugas
        ? `${activeTemplate.label}: ${resolvedRecipients} — ${formState.judulTugas.trim()} (${formState.tempatTugas.trim()})`
        : isPengantarMode
        ? `${activeTemplate.label} ke ${resolvedRecipients} — ${formState.judulTugas.trim()} (${formState.banyaknya || '1 Berkas'})`
        : formState.judulTugas.trim()
        ? `${activeTemplate.label}: ${resolvedRecipients} — ${formState.judulTugas.trim()}`
        : `${activeTemplate.label}: ${resolvedRecipients} — ${formState.keterangan.trim()}`;

      const record: SavedBeritaAcaraRecord = {
        id: recordId,
        templateId: getSavedRecordTemplateId(activeTemplate.id),
        templateTitle: `${activeTemplate.label} Resmi A4`,
        nomorSurat: displayNo || '-',
        tanggalSurat: formatTanggalIndoFull(formState.tanggalMulai),
        ringkasan: summaryText,
        formValues: {
          ...formState,
          jenisSurat: activeTemplate.label,
          templateFormatId: activeTemplate.id,
          isOfficialLetterStudio: true,
          penerimaSurat: resolvedRecipients,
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
            ? `${activeTemplate.label} disimpan dan otomatis tercatat ke Jurnal Tugas Harian & Laporan Bulanan.`
            : `${activeTemplate.label} disimpan ke Riwayat Surat.`
        );
      } else {
        showToast(
          shouldSyncJournal
            ? `${activeTemplate.label} tercatat ke Jurnal Tugas Harian (riwayat surat tersimpan lokal).`
            : saveRes.message || 'Gagal menyimpan surat.'
        );
      }
      return true;
    } finally {
      setIsSaving(false);
    }
  };

  // Synchronous direct print preserves browser user-gesture token so dialog never gets blocked
  const handlePrintA4 = () => {
    if (activeWorkspaceTab !== 'editor') {
      flushSync(() => {
        setActiveWorkspaceTab('editor');
      });
    }
    if (hasUnsavedJournalSync && autoRecordToJournal && validateLetterForm() === null) {
      void persistLetterAndJournal(true);
    }
    window.print();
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
      const exportPayload: OfficialLetterData = {
        ...formState,
        jenisSurat: activeTemplate.label,
        templateFormatId: activeTemplate.id,
        penerimaSurat: isMultiRecipientTugas
          ? joinRecipientsPlain(formState.penerimaList, formState.penerimaSurat)
          : formState.penerimaSurat.trim()
      };
      const localTpl = customDocxTemplates[activeTemplate.id] || customDocxTemplates[activeTemplate.label];
      const adminDocx = activeTemplate.docxTemplateBase64;
      if (localTpl?.dataUrl) {
        await fillUploadedDocxAndDownload(localTpl.dataUrl, exportPayload, activeTemplate);
        showToast(`Word (.docx) dibuat menggunakan template lokal "${localTpl.fileName}".`);
      } else if (adminDocx) {
        await fillUploadedDocxAndDownload(adminDocx, exportPayload, activeTemplate);
        showToast(
          `Word (.docx) dibuat menggunakan Format Word Admin "${activeTemplate.docxTemplateFileName || activeTemplate.label}".`
        );
      } else {
        await downloadOfficialLetterDocx(exportPayload, effectiveSchoolConfig, activeTemplate);
        showToast(`File Word (.docx) full A4 ${activeTemplate.label} berhasil diunduh.`);
      }
    } catch (err) {
      console.error('Export DOCX error:', err);
      showToast('Gagal membuat file Word (.docx). Coba ulangi.');
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleUploadCustomDocx = (
    e: React.ChangeEvent<HTMLInputElement>,
    tpl: AdminLetterFormatTemplate
  ) => {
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
        [tpl.id]: {
          kind: tpl.label,
          fileName: file.name,
          dataUrl,
          uploadedAt: new Date().toISOString()
        }
      }));
      showToast(`Template Word lokal "${file.name}" berhasil dipasang untuk ${tpl.label}.`);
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

  const handleLoadFromHistory = (rec: SavedBeritaAcaraRecord, autoPrint = false) => {
    const vals = (rec.formValues || {}) as Partial<OfficialLetterData> & { linkedTaskId?: string };
    const mappedId =
      vals.templateFormatId ||
      REVERSE_RECORD_TEMPLATE_IDS[rec.templateId] ||
      (String(rec.templateId || '').startsWith('surat_resmi_')
        ? String(rec.templateId).replace(/^surat_resmi_/, '')
        : '') ||
      effectiveTemplates.find(t => t.label.toLowerCase() === String(vals.jenisSurat || '').toLowerCase())?.id ||
      effectiveTemplates[0].id;

    const matchedTpl =
      effectiveTemplates.find(t => t.id === mappedId) || effectiveTemplates[0];
    const loadedList =
      vals.penerimaList && vals.penerimaList.length > 0
        ? vals.penerimaList
        : [vals.penerimaSurat || ''];

    flushSync(() => {
      setSelectedTemplateId(matchedTpl.id);
      setEditingLetterId(rec.id);
      setLinkedTaskId(vals.linkedTaskId || null);
      setHasUnsavedJournalSync(false);
      setFormState(prev => ({
        ...prev,
        ...vals,
        jenisSurat: matchedTpl.label,
        templateFormatId: matchedTpl.id,
        penerimaList: loadedList,
        kop: vals.kop || prev.kop
      }));
      setActiveWorkspaceTab('editor');
    });
    if (autoPrint) {
      window.print();
    }
  };

  const displayNomor = resolveDisplayNomorSurat(formState);
  const localCustomDocx =
    customDocxTemplates[activeTemplate.id] || customDocxTemplates[activeTemplate.label];
  const recipientDisplayLines = formatRecipientDisplayLines(
    formState.penerimaList,
    formState.penerimaSurat
  );
  const recipientInputList =
    formState.penerimaList && formState.penerimaList.length > 0
      ? formState.penerimaList
      : [formState.penerimaSurat || ''];

  const a4Heading =
    activeTemplate.heading?.trim() ||
    activeTemplate.label.toUpperCase();

  const cleanNipDisplay = String(formState.nipKepalaSekolah || '').trim();
  const formattedNipDisplay = cleanNipDisplay
    ? /^NIP/i.test(cleanNipDisplay)
      ? cleanNipDisplay
      : `NIP ${cleanNipDisplay}`
    : '';

  const schoolDisplayName = formState.kop.namaSekolah || schoolNameRaw;
  const activePreviewPayload: OfficialLetterData = {
    ...formState,
    jenisSurat: activeTemplate.label,
    templateFormatId: activeTemplate.id
  };

  const resolvedIntroText = interpolateLetterText(
    activeTemplate.introParagraph ||
      (isPengantarMode
        ? 'Bersama ini kami kirimkan dengan hormat dokumen / berkas administrasi satuan pendidikan sebagai berikut:'
        : 'Yang bertanda tangan di bawah ini Kepala {{nama_sekolah}} menerangkan bahwa:'),
    activePreviewPayload,
    schoolDisplayName
  );
  const resolvedClosingText = interpolateLetterText(
    activeTemplate.closingParagraph ||
      (isPengantarMode
        ? 'Demikian surat pengantar ini kami sampaikan untuk dapat diterima dan dipergunakan sebagaimana mestinya.'
        : 'Demikian surat resmi ini dibuat agar dapat dipergunakan sebagaimana mestinya.'),
    activePreviewPayload,
    schoolDisplayName
  );

  const subHeading1Text = interpolateLetterText(
    activeTemplate.subHeadingLine1 || 'KEPALA {{NAMA_SEKOLAH}}',
    activePreviewPayload,
    schoolDisplayName
  );
  const subHeading2Text =
    activeTemplate.subHeadingLine2 || (isSuratIzinMode ? 'MEMBERI IZIN:' : 'MENUGASKAN:');

  const hasReferenceModalContent =
    Boolean(visualTemplateRef) ||
    Boolean(activeTemplate.visualRefBase64) ||
    activeTemplate.id === 'surat_tugas' ||
    activeTemplate.id === 'surat_izin';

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
            line-height: 1.45 !important;
            color: #000000 !important;
            background: #ffffff !important;
          }
        }
      `}</style>

      {/* Top Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit max-w-full">
            {effectiveTemplates.map(tpl => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectTemplate(tpl)}
                className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTemplate.id === tpl.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tpl.label}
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
              <span>Buat &amp; Pratinjau A4</span>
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
              <span>Upload Format &amp; Kop</span>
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
            {localCustomDocx ? (
              <span className="text-[11px] font-semibold text-emerald-800">
                Format Word Lokal: {localCustomDocx.fileName}
              </span>
            ) : activeTemplate.docxTemplateBase64 ? (
              <span className="text-[11px] font-semibold text-sky-800">
                Format Word Admin: {activeTemplate.docxTemplateFileName || activeTemplate.label}
              </span>
            ) : null}
            <button
              type="button"
              onClick={handlePrintA4}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Langsung</span>
            </button>
            {hasReferenceModalContent && (
              <button
                type="button"
                onClick={() => setIsReferencePdfOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Lihat Contoh Format</span>
              </button>
            )}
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
        <div className="flex flex-col xl:flex-row print:block gap-5 items-start">
          {/* Form Column */}
          <div className="no-print w-full xl:w-[430px] shrink-0 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Isian {activeTemplate.label}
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

            {/* Conditional Core Fields based on activeTemplate layoutMode */}
            {isMultiRecipientTugas ? (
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
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Penerima Tugas (Kepada) * — Bisa 1, 2, 3, 4+ orang
                    </label>
                    <button
                      type="button"
                      onClick={addRecipientRow}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tambah Orang</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {recipientInputList.map((nama, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <span className="w-6 text-xs font-mono font-bold text-slate-500 text-right shrink-0 tabular-nums">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          required={idx === 0}
                          value={nama}
                          onChange={e => updateRecipientAt(idx, e.target.value)}
                          placeholder={
                            idx === 0
                              ? 'Mis. Khoiriyah, S,Hum.'
                              : `Nama penerima tugas ke-${idx + 1}`
                          }
                          className="flex-1 min-w-0 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                        />
                        {recipientInputList.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeRecipientRow(idx)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0"
                            title="Hapus penerima ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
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
            ) : isPengantarMode ? (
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
                    Kepada Yth. / Instansi Tujuan *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.penerimaSurat}
                    onChange={e => updateField('penerimaSurat', e.target.value)}
                    placeholder="Mis. Kepala Dinas Pendidikan dan Kebudayaan Kab. Batang Hari"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alamat Tujuan
                  </label>
                  <input
                    type="text"
                    value={formState.alamatTujuan || ''}
                    onChange={e => updateField('alamatTujuan', e.target.value)}
                    placeholder="Mis. Muara Bulian / Tempat"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jenis Surat / Berkas yang Dikirim *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={formState.judulTugas}
                    onChange={e => updateField('judulTugas', e.target.value)}
                    placeholder="Mis. Laporan Bulanan Operasional Sekolah Bulan Desember 2026"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Banyaknya Berkas
                    </label>
                    <input
                      type="text"
                      value={formState.banyaknya || ''}
                      onChange={e => updateField('banyaknya', e.target.value)}
                      placeholder="1 (Satu) Berkas"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tanggal Surat Pengantar
                    </label>
                    <input
                      type="date"
                      value={formState.tanggalMulai}
                      onChange={e => updateField('tanggalMulai', e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {activeTemplate.keteranganLabel || 'Keterangan Pengiriman'} *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={formState.keterangan}
                    onChange={e => updateField('keterangan', e.target.value)}
                    placeholder="Mis. Disampaikan dengan hormat untuk ditindaklanjuti sebagaimana mestinya."
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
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
                    {isSuratIzinMode ? 'Penerima Surat (Kepada) *' : 'Kepada / Penerima Surat *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.penerimaSurat}
                    onChange={e => updateField('penerimaSurat', e.target.value)}
                    placeholder={
                      isSuratIzinMode
                        ? 'Mis. Nani Aminah, S.Pd.'
                        : activeTemplate.id === 'surat_permohonan'
                        ? 'Mis. Kepala Dinas Pendidikan / Ketua Komite / Wali Murid'
                        : 'Nama guru/pegawai/instansi penerima surat'
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                {!isSuratIzinMode && activeTemplate.id !== 'surat_sakit' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Perihal / Judul Surat
                      </label>
                      <input
                        type="text"
                        value={formState.judulTugas}
                        onChange={e => updateField('judulTugas', e.target.value)}
                        placeholder={
                          activeTemplate.id === 'surat_permohonan'
                            ? 'Mis. Permohonan Bantuan Sarana...'
                            : 'Perihal atau judul surat'
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Lampiran
                      </label>
                      <input
                        type="text"
                        value={formState.lampiran || ''}
                        onChange={e => updateField('lampiran', e.target.value)}
                        placeholder="- atau 1 (Satu) Berkas"
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isSuratIzinMode
                      ? 'Keterangan / Untuk *'
                      : `${activeTemplate.keteranganLabel || 'Keterangan / Isi Surat'} *`}
                  </label>
                  <textarea
                    rows={isSuratIzinMode ? 2 : 3}
                    required
                    value={formState.keterangan}
                    onChange={e => updateField('keterangan', e.target.value)}
                    placeholder={
                      isSuratIzinMode
                        ? 'Mis. Tidak hadir'
                        : activeTemplate.id === 'surat_sakit'
                        ? 'Contoh: Keterangan sakit dan sedang menjalani istirahat rawat jalan sesuai anjuran dokter.'
                        : activeTemplate.id === 'surat_permohonan'
                        ? 'Tuliskan maksud, rincian kegiatan/kebutuhan, atau jadwal yang dimohonkan...'
                        : 'Tuliskan isi atau keterangan resmi surat...'
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>

                {isSuratIzinMode ? (
                  <div className="pt-2 border-t border-slate-100 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Dasar Surat Izin
                      </label>
                      <textarea
                        rows={2}
                        value={formState.dasar}
                        onChange={e => updateField('dasar', e.target.value)}
                        placeholder="Mis. Berdasarkan Surat Permohonan Izin Anak Sakit An. Nani Aminah maka:"
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Pada Tanggal (Mulai)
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
                          Sampai Tanggal (Opsional)
                        </label>
                        <input
                          type="date"
                          value={formState.tanggalSelesai || ''}
                          onChange={e => updateField('tanggalSelesai', e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-mono tabular-nums"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Waktu
                      </label>
                      <input
                        type="text"
                        value={formState.waktu}
                        onChange={e => updateField('waktu', e.target.value)}
                        placeholder="-"
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tanggal Surat
                    </label>
                    <input
                      type="date"
                      value={formState.tanggalMulai}
                      onChange={e => updateField('tanggalMulai', e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-mono tabular-nums"
                    />
                  </div>
                )}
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
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Langsung</span>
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
            <div className="no-print mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
              <span>Pratinjau Kertas Full A4 (210 mm × 297 mm)</span>
              <div className="flex items-center gap-2">
                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                  {activeTemplate.label} · Format Resmi Sekolah
                </span>
                <button
                  type="button"
                  onClick={handlePrintA4}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Langsung</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto print:overflow-visible bg-slate-200/70 print:bg-white rounded-2xl print:rounded-none p-3 sm:p-6 print:p-0 border border-slate-300/80 print:border-none">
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
                  <div className="text-[12pt] font-bold underline underline-offset-4 tracking-wide text-black uppercase">
                    {a4Heading}
                  </div>
                  <div className="text-[11pt] text-black mt-0.5 whitespace-pre-wrap">
                    Nomor : {displayNomor}
                  </div>
                </div>

                {/* Body per Pola Layout Template Admin */}
                {isMultiRecipientTugas ? (
                  <>
                    {/* Dasar */}
                    <div className="flex items-start text-[11pt] leading-[1.45] mb-10">
                      <div className="w-[82px] shrink-0">Dasar</div>
                      <div className="w-[18px] shrink-0">:</div>
                      <div className="flex-1 whitespace-pre-line">{formState.dasar || '-'}</div>
                    </div>

                    {/* Kepala Menugaskan */}
                    <div className="text-center text-[11pt] font-bold leading-[1.6] mb-9">
                      <div className="uppercase">{subHeading1Text}</div>
                      <div>{subHeading2Text}</div>
                    </div>

                    {/* Tabel Kepada / Untuk / Tempat Tujuan / Hari Tanggal / Waktu */}
                    <div className="flex flex-col gap-4 text-[11pt] leading-[1.45] mb-14">
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Kepada</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">
                          {recipientDisplayLines.length > 0 ? (
                            <div className="flex flex-col gap-1">
                              {recipientDisplayLines.map((lineText, idx) => (
                                <div key={idx}>{lineText}</div>
                              ))}
                            </div>
                          ) : (
                            '...'
                          )}
                        </div>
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
                ) : isSuratIzinMode ? (
                  <>
                    {/* Dasar - Sesuai persis format PDF Surat Izin */}
                    <div className="flex items-start text-[11pt] leading-[1.45] mb-10">
                      <div className="w-[82px] shrink-0">Dasar</div>
                      <div className="w-[18px] shrink-0">:</div>
                      <div className="flex-1 whitespace-pre-line">{formState.dasar || '-'}</div>
                    </div>

                    {/* Kepala Memberi Izin */}
                    <div className="text-center text-[11pt] font-bold leading-[1.6] mb-9">
                      <div className="uppercase">{subHeading1Text}</div>
                      <div>{subHeading2Text}</div>
                    </div>

                    {/* Tabel Kepada / Untuk / Pada Tanggal / Waktu */}
                    <div className="flex flex-col gap-4 text-[11pt] leading-[1.45] mb-14">
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Kepada</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.penerimaSurat || '...'}</div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Untuk</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1 whitespace-pre-line">
                          {formState.keterangan || formState.judulTugas || '...'}
                        </div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Pada Tanggal</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">
                          {formatSuratIzinTanggalDisplay(
                            formState.tanggalMulai,
                            formState.tanggalSelesai
                          )}
                        </div>
                      </div>
                      <div className="flex items-start">
                        <div className="w-[175px] shrink-0">Waktu</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.waktu || '-'}</div>
                      </div>
                    </div>
                  </>
                ) : isPengantarMode ? (
                  <div className="text-[11pt] leading-[1.5] mb-12 flex flex-col gap-5">
                    <div className="leading-[1.45]">
                      <div>Kepada Yth.</div>
                      <div className="font-bold">{formState.penerimaSurat || '...'}</div>
                      <div>
                        {formState.alamatTujuan || formState.tempatTugas
                          ? `di ${formState.alamatTujuan || formState.tempatTugas}`
                          : 'di Tempat'}
                      </div>
                    </div>

                    <p className="whitespace-pre-line">{resolvedIntroText}</p>

                    <table className="w-full border-collapse border border-black text-[10.5pt]">
                      <thead>
                        <tr>
                          <th className="border border-black px-2 py-2 text-center font-bold w-[42px]">
                            No
                          </th>
                          <th className="border border-black px-3 py-2 text-center font-bold">
                            Jenis Surat / Berkas yang Dikirim
                          </th>
                          <th className="border border-black px-3 py-2 text-center font-bold w-[150px]">
                            Banyaknya
                          </th>
                          <th className="border border-black px-3 py-2 text-center font-bold w-[200px]">
                            Keterangan
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-black px-2 py-3 text-center align-top">
                            1.
                          </td>
                          <td className="border border-black px-3 py-3 align-top whitespace-pre-line">
                            {formState.judulTugas || '...'}
                          </td>
                          <td className="border border-black px-3 py-3 text-center align-top">
                            {formState.banyaknya || '1 (Satu) Berkas'}
                          </td>
                          <td className="border border-black px-3 py-3 align-top whitespace-pre-line">
                            {formState.keterangan || '...'}
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    <p className="whitespace-pre-line">{resolvedClosingText}</p>
                  </div>
                ) : (
                  <div className="text-[11pt] leading-[1.55] mb-14 flex flex-col gap-5">
                    {(activeTemplate.id === 'surat_permohonan' ||
                      (formState.lampiran && formState.lampiran !== '-')) && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-start">
                          <div className="w-[125px] shrink-0">Lampiran</div>
                          <div className="w-[18px] shrink-0">:</div>
                          <div className="flex-1">{formState.lampiran || '-'}</div>
                        </div>
                        <div className="flex items-start">
                          <div className="w-[125px] shrink-0">Perihal</div>
                          <div className="w-[18px] shrink-0">:</div>
                          <div className="flex-1 font-bold">
                            {formState.judulTugas || activeTemplate.label}
                          </div>
                        </div>
                        <div className="flex items-start">
                          <div className="w-[125px] shrink-0">Kepada Yth.</div>
                          <div className="w-[18px] shrink-0">:</div>
                          <div className="flex-1">{formState.penerimaSurat || '...'}</div>
                        </div>
                      </div>
                    )}

                    <p className="whitespace-pre-line">{resolvedIntroText}</p>

                    <div className="flex flex-col gap-3 pl-2">
                      <div className="flex items-start">
                        <div className="w-[185px] shrink-0">Nama / Tujuan Surat</div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1">{formState.penerimaSurat || '...'}</div>
                      </div>
                      {formState.judulTugas.trim() && (
                        <div className="flex items-start">
                          <div className="w-[185px] shrink-0">Perihal / Judul</div>
                          <div className="w-[20px] shrink-0">:</div>
                          <div className="flex-1">{formState.judulTugas}</div>
                        </div>
                      )}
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
                        <div className="w-[185px] shrink-0">
                          {activeTemplate.keteranganLabel || 'Keterangan'}
                        </div>
                        <div className="w-[20px] shrink-0">:</div>
                        <div className="flex-1 whitespace-pre-line">
                          {formState.keterangan || '...'}
                        </div>
                      </div>
                    </div>

                    <p className="whitespace-pre-line">{resolvedClosingText}</p>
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
                      {formState.jabatanPenandaTangan ||
                        activeTemplate.jabatanPenandaTangan ||
                        'Kepala sekolah'}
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
                  Format Surat &amp; Unggah Template Word (.docx)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Otomatis mengikuti format pusat yang diatur Admin. Anda juga dapat mengunggah template .docx khusus per jenis surat di perangkat ini.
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
              {effectiveTemplates.map(tpl => {
                const entry = customDocxTemplates[tpl.id] || customDocxTemplates[tpl.label];
                const hasAdminDocx = Boolean(tpl.docxTemplateBase64);
                return (
                  <div
                    key={tpl.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">{tpl.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {entry
                          ? `Template lokal: ${entry.fileName}`
                          : hasAdminDocx
                          ? `Format Word Admin: ${tpl.docxTemplateFileName || tpl.label}`
                          : `Format A4 (${tpl.heading})`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{entry ? 'Ganti .docx' : 'Unggah .docx'}</span>
                        <input
                          type="file"
                          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          onChange={e => handleUploadCustomDocx(e, tpl)}
                          className="hidden"
                        />
                      </label>
                      {entry && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomDocxTemplates(prev => {
                              const next = { ...prev };
                              delete next[tpl.id];
                              delete next[tpl.label];
                              return next;
                            });
                            showToast(`Template lokal ${tpl.label} dihapus, kembali ke format Admin/bawaan.`);
                          }}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          title="Hapus template unggahan lokal"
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
                Buat Surat Tugas, Surat Izin, Surat Pengantar, Surat Permohonan, atau surat lainnya dari tab editor untuk menyimpannya di sini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {letterHistory.map(rec => {
                const vals = (rec.formValues || {}) as Partial<OfficialLetterData>;
                const kindLabel = vals.jenisSurat || rec.templateTitle;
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
                        onClick={() => handleLoadFromHistory(rec, false)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Buka Editor
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadFromHistory(rec, true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak Langsung</span>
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

      {/* Modal Pratinjau PDF / Contoh Format Resmi */}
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
                  : activeTemplate.visualRefBase64
                  ? `Contoh Format Admin (${activeTemplate.label}): ${activeTemplate.visualRefFileName || 'Referensi'}`
                  : activeTemplate.id === 'surat_izin'
                  ? 'Contoh Format Surat Izin A4 Resmi'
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
              ) : activeTemplate.visualRefBase64 ? (
                (activeTemplate.visualRefMimeType || '').startsWith('image/') ? (
                  <img
                    src={activeTemplate.visualRefBase64}
                    alt={activeTemplate.visualRefFileName || activeTemplate.label}
                    className="max-w-full max-h-full object-contain"
                  />
                ) : (
                  <iframe
                    src={activeTemplate.visualRefBase64}
                    title={activeTemplate.visualRefFileName || activeTemplate.label}
                    className="w-full h-full rounded-lg bg-white"
                  />
                )
              ) : (
                <iframe
                  src={
                    activeTemplate.id === 'surat_izin'
                      ? '/assets/aistudio/format_fe1c2355.pdf'
                      : '/assets/aistudio/surat_tugas_d0d2f50b.pdf'
                  }
                  title={
                    activeTemplate.id === 'surat_izin'
                      ? 'Contoh Format Surat Izin A4'
                      : 'Contoh Format Surat Tugas A4'
                  }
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
