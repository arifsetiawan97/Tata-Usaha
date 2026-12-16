import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { storageService } from '../../services/storageService';
import { TaskLog, RoleType, TaskCategory, TuAdminRecord } from '../../types';
import { TaskPresetItem } from '../../data/taskPresets';
import {
  getLocalTodayStr,
  getTaskClassification,
  isExternalOrOtherTask,
  formatIndonesianDate,
  getExternalLocationOptions,
  isIzinOrSakitLetterKind,
  isStructuredOfficialLetterKind,
  isLetterKindWithoutNumber
} from '../../utils/taskClassification';
import {
  randomizeTaskTimeWindow,
  previewRandomizedTimes,
  TimeRandomMode
} from '../../utils/timeRandomizer';
import { initialSchoolConfig } from '../../data/initialData';
import { FixedLetterNumberInput } from '../common/FixedLetterNumberInput';
import { FullScreenFormModal } from '../common/FullScreenFormModal';
import {
  compressTaskPhotoDataUrl,
  compressTaskPhotoFile
} from '../../utils/imageCompression';
import {
  deleteSupabaseFiles,
  resolveStorageFolderForRole,
  uploadDataUrlToSupabase
} from '../../services/supabaseStorageService';
import {
  formatFixedLetterNumber,
  getRunningMonthYearFromDate,
  parseFixedLetterNumber
} from '../../utils/letterNumberHelper';
import {
  X,
  Check,
  Sparkles,
  Camera,
  Smartphone,
  Image as ImageIcon,
  RotateCcw,
  ZoomIn,
  CheckCircle2,
  Target,
  BookmarkCheck,
  Loader2,
  Calendar,
  Briefcase,
  Info,
  FileText,
  AlertTriangle
} from 'lucide-react';

export type JenisSuratChoice =
  | ''
  | 'Surat Keluar'
  | 'Surat Tugas'
  | 'Pembuatan SK'
  | 'Surat Pengantar'
  | 'Surat Permohonan'
  | 'Surat Izin'
  | 'Surat Izin Orang Tua'
  | 'Surat Sakit'
  | 'Surat Lainnya';

interface DailyTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: RoleType;
  editingTask?: TaskLog | null;
  initialMode?: 'template' | 'manual';
  initialPreset?: TaskPresetItem | null;
  initialJenisSurat?: JenisSuratChoice;
}

const NAMED_LETTER_CHOICES: ReadonlySet<string> = new Set([
  'Surat Keluar',
  'Surat Tugas',
  'Pembuatan SK',
  'Surat Pengantar',
  'Surat Permohonan',
  'Surat Izin',
  'Surat Izin Orang Tua',
  'Surat Sakit'
]);

export const DailyTaskModal: React.FC<DailyTaskModalProps> = ({
  isOpen,
  onClose,
  role,
  editingTask,
  initialPreset,
  initialJenisSurat
}) => {
  const {
    addTask,
    updateTask,
    importTasks,
    tuAdminRecords,
    saveTuAdminRecord,
    importTuAdminRecords,
    schoolConfig,
    tupoksiDefinitions
  } = useApp();

  const operator = schoolConfig.operatorProfiles?.[role] || initialSchoolConfig.operatorProfiles[role] || {
    nama: 'Petugas Layanan Operasional',
    nip: '-',
    jabatan: 'Operator'
  };
  const currentRoleTupoksi = tupoksiDefinitions[role] || { tupoksiList: [], tugasTambahanList: [] };

  const todayStr = getLocalTodayStr();

  const [categoryNotice, setCategoryNotice] = useState<string | null>(null);
  const [isGeneratingAiDescription, setIsGeneratingAiDescription] = useState(false);

  const getInitialCategory = (): TaskCategory => {
    if (editingTask) return editingTask.category;
    if (initialPreset) return initialPreset.category;
    if (role === 'PENJAGA') return 'keamanan';
    if (role === 'TU') return 'kepegawaian';
    if (role === 'PERPUS') return 'katalogisasi_buku';
    if (role === 'LAB_IPA') return 'persiapan_praktikum';
    return 'kebersihan_wc';
  };

  const getInitialClassification = (): 'pokok' | 'tambahan' => {
    if (editingTask?.taskType) return editingTask.taskType;
    return getTaskClassification(role, getInitialCategory());
  };

  const [formData, setFormData] = useState({
    date: editingTask ? editingTask.date : todayStr,
    category: getInitialCategory(),
    taskType: getInitialClassification(),
    title: editingTask ? editingTask.title : initialPreset ? initialPreset.title : '',
    description: editingTask ? editingTask.description : initialPreset ? initialPreset.description : '',
    location: editingTask ? editingTask.location : initialPreset ? initialPreset.location : '',
    timeStart: editingTask ? editingTask.timeStart : initialPreset ? initialPreset.timeStart : '07:30',
    timeEnd: editingTask ? editingTask.timeEnd : initialPreset ? initialPreset.timeEnd : '09:00',
    status: editingTask ? editingTask.status : ('selesai' as 'selesai' | 'dalam_proses' | 'perlu_tindak_lanjut'),
    volumeUnit: editingTask ? editingTask.volumeUnit : initialPreset ? initialPreset.volumeUnit : '',
    photoUrl: editingTask?.photoUrl || '',
    petugas: editingTask ? editingTask.petugas : operator.nama,
    jenisSurat: editingTask?.jenisSurat || '',
    nomorSurat: editingTask?.nomorSurat || '',
    tanggalSurat: editingTask?.tanggalSurat || '',
    penerimaSurat: editingTask?.penerimaSurat || '',
    notes: editingTask?.notes || initialPreset?.notes || ''
  });

  const [jenisSuratChoice, setJenisSuratChoice] = useState<JenisSuratChoice>(() => {
    const val = editingTask?.jenisSurat?.trim() || '';
    if (!val) return '';
    if (NAMED_LETTER_CHOICES.has(val)) return val as JenisSuratChoice;
    return 'Surat Lainnya';
  });
  const [customJenisSurat, setCustomJenisSurat] = useState<string>(() => {
    const val = editingTask?.jenisSurat?.trim() || '';
    if (!val || NAMED_LETTER_CHOICES.has(val) || val === 'Surat Lainnya') return '';
    return val;
  });

  const [appliedPresetNotice, setAppliedPresetNotice] = useState<string | null>(null);
  const [syncToTuAgenda, setSyncToTuAgenda] = useState<boolean>(role === 'PERPUS');

  const existingLinkedTuRecord = useMemo(() => {
    if (!editingTask) return null;
    return (
      tuAdminRecords.find(
        (r) =>
          r.id === editingTask.sourceTuAdminId ||
          (r.linkedTaskId && r.linkedTaskId === editingTask.id)
      ) || null
    );
  }, [editingTask, tuAdminRecords]);

  const isEditingTuOriginatedRecord = Boolean(
    existingLinkedTuRecord && existingLinkedTuRecord.sourceRole !== 'PERPUS'
  );

  // Jadwal Multi-Tanggal & Mingguan
  const [dateMode, setDateMode] = useState<'single' | 'multi_dates' | 'weekly_pattern'>('single');
  const [scheduleMonth, setScheduleMonth] = useState<number>(() => Number(todayStr.split('-')[1]) || (new Date().getMonth() + 1));
  const [scheduleYear, setScheduleYear] = useState<number>(() => Number(todayStr.split('-')[0]) || new Date().getFullYear());
  const [selectedDates, setSelectedDates] = useState<number[]>(() => [Number(todayStr.split('-')[2]) || 25]);
  const [selectedWeeks, setSelectedWeeks] = useState<number[]>([1]);
  const [selectedWeekDays, setSelectedWeekDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  const [randomizeMultiDateTime, setRandomizeMultiDateTime] = useState<boolean>(true);
  const [multiDateJitter, setMultiDateJitter] = useState<number>(10);
  const [multiDateRandomMode, setMultiDateRandomMode] = useState<TimeRandomMode>('around');

  const computedTargetDates = useMemo(() => {
    if (editingTask || dateMode === 'single') {
      return formData.date ? [formData.date] : [todayStr];
    }
    const daysInMonth = new Date(scheduleYear, scheduleMonth, 0).getDate();
    if (dateMode === 'multi_dates') {
      return selectedDates
        .filter(d => d >= 1 && d <= daysInMonth)
        .sort((a, b) => a - b)
        .map(d => `${scheduleYear}-${String(scheduleMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    const dates: string[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dt = new Date(scheduleYear, scheduleMonth - 1, day);
      const weekOfMonth = Math.ceil(day / 7);
      const dayOfWeek = dt.getDay();
      if (selectedWeeks.includes(weekOfMonth) && selectedWeekDays.includes(dayOfWeek)) {
        dates.push(`${scheduleYear}-${String(scheduleMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
      }
    }
    return dates;
  }, [editingTask, dateMode, formData.date, todayStr, scheduleMonth, scheduleYear, selectedDates, selectedWeeks, selectedWeekDays]);

  const isExternalTask = isExternalOrOtherTask(formData.category);
  const isSuratIzinOrSakit = isIzinOrSakitLetterKind(jenisSuratChoice);
  const isStructuredOfficialLetter = isStructuredOfficialLetterKind(jenisSuratChoice);
  const isNoLetterNumberKind = isLetterKindWithoutNumber(jenisSuratChoice);

  // Synchronize formData when modal opens or props change
  useEffect(() => {
    if (isOpen) {
      setScheduleNotice(null);
      setPhotoUploadError(null);
      setIsUploadingPhoto(false);
      tempUploadedUrlsRef.current.clear();
      setDateMode('single');
      setScheduleMonth(Number(todayStr.split('-')[1]) || (new Date().getMonth() + 1));
      setScheduleYear(Number(todayStr.split('-')[0]) || new Date().getFullYear());
      setSelectedDates([Number(todayStr.split('-')[2]) || 25]);
      setSelectedWeeks([1]);
      setSelectedWeekDays([1, 2, 3, 4, 5]);
      setRandomizeMultiDateTime(true);
      setMultiDateJitter(10);
      setMultiDateRandomMode('around');

      if (editingTask) {
        const existingLetter = editingTask.jenisSurat?.trim() || '';
        const letterMode: JenisSuratChoice = !existingLetter
          ? ''
          : NAMED_LETTER_CHOICES.has(existingLetter)
          ? (existingLetter as JenisSuratChoice)
          : 'Surat Lainnya';
        setJenisSuratChoice(letterMode);
        setCustomJenisSurat(
          !existingLetter || NAMED_LETTER_CHOICES.has(existingLetter) || existingLetter === 'Surat Lainnya'
            ? ''
            : existingLetter
        );
        const existingDateRef = editingTask.tanggalSurat || editingTask.date || todayStr;
        const { romanMonth, year } = getRunningMonthYearFromDate(existingDateRef);
        const defaultNo =
          existingLetter && !isLetterKindWithoutNumber(existingLetter)
            ? (editingTask.nomorSurat?.trim() || formatFixedLetterNumber('', romanMonth, year))
            : '';
        const hasPerpusOwnedTuLink = Boolean(
          existingLinkedTuRecord && existingLinkedTuRecord.sourceRole === 'PERPUS'
        );
        setSyncToTuAgenda(
          role === 'PERPUS' &&
            (hasPerpusOwnedTuLink ||
              (!existingLinkedTuRecord && existingLetter === 'Surat Keluar'))
        );

        setFormData({
          date: editingTask.date,
          category: editingTask.category,
          taskType: editingTask.taskType || getTaskClassification(role, editingTask.category),
          title: editingTask.title,
          description: editingTask.description,
          location: editingTask.location,
          timeStart: editingTask.timeStart,
          timeEnd: editingTask.timeEnd,
          status: editingTask.status,
          volumeUnit: editingTask.volumeUnit,
          photoUrl: editingTask.photoUrl || '',
          petugas: editingTask.petugas,
          jenisSurat: existingLetter,
          nomorSurat: defaultNo,
          tanggalSurat: existingLetter ? existingDateRef : (editingTask.tanggalSurat || ''),
          penerimaSurat: editingTask.penerimaSurat || '',
          notes: editingTask.notes || ((letterMode === 'Surat Izin' || letterMode === 'Surat Sakit') ? editingTask.description : '') || ''
        });
      } else if (initialJenisSurat) {
        const { romanMonth, year } = getRunningMonthYearFromDate(todayStr);
        const withoutNo = isLetterKindWithoutNumber(initialJenisSurat);
        const cat: TaskCategory =
          initialPreset?.category ||
          (role === 'PERPUS' && initialJenisSurat === 'Surat Keluar'
            ? 'surat_keluar'
            : getInitialCategory());
        setJenisSuratChoice(initialJenisSurat);
        setCustomJenisSurat('');
        setSyncToTuAgenda(role === 'PERPUS');
        setFormData({
          date: todayStr,
          category: cat,
          taskType: role === 'PERPUS' ? 'tambahan' : getTaskClassification(role, cat),
          title: initialPreset?.title || '',
          description: initialPreset?.description || '',
          location: initialPreset?.location || '',
          timeStart: initialPreset?.timeStart || '',
          timeEnd: initialPreset?.timeEnd || '',
          status: 'selesai',
          volumeUnit: initialPreset?.volumeUnit || '',
          photoUrl: '',
          petugas: operator.nama,
          jenisSurat: initialJenisSurat,
          nomorSurat: withoutNo ? '' : formatFixedLetterNumber('', romanMonth, year),
          tanggalSurat: todayStr,
          penerimaSurat: '',
          notes: initialPreset?.notes || ''
        });
        setAppliedPresetNotice(
          role === 'PERPUS' && initialJenisSurat === 'Surat Keluar'
            ? 'Mode Surat Keluar Perpustakaan aktif — otomatis masuk ke Pencatatan Surat Masuk & Surat Keluar TU.'
            : `Formulir ${initialJenisSurat} siap diisi.`
        );
      } else if (initialPreset) {
        setJenisSuratChoice('');
        setCustomJenisSurat('');
        setSyncToTuAgenda(role === 'PERPUS');
        setFormData({
          date: todayStr,
          category: initialPreset.category,
          taskType: getTaskClassification(role, initialPreset.category),
          title: initialPreset.title,
          description: initialPreset.description,
          location: initialPreset.location,
          timeStart: initialPreset.timeStart,
          timeEnd: initialPreset.timeEnd,
          status: 'selesai',
          volumeUnit: initialPreset.volumeUnit,
          photoUrl: '',
          petugas: operator.nama,
          jenisSurat: '',
          nomorSurat: '',
          tanggalSurat: '',
          penerimaSurat: '',
          notes: initialPreset.notes || ''
        });
        if (isExternalOrOtherTask(initialPreset.category)) {
          setAppliedPresetNotice('Mode Kegiatan Dinas Luar / Tugas Lainnya aktif — isi Tanggal, Lokasi Dinas Luar, Nama Kegiatan, dan Jenis Surat.');
        } else {
          setAppliedPresetNotice(initialPreset.title);
        }
      } else {
        const cat = getInitialCategory();
        setJenisSuratChoice('');
        setCustomJenisSurat('');
        setSyncToTuAgenda(role === 'PERPUS');
        setFormData({
          date: todayStr,
          category: cat,
          taskType: getTaskClassification(role, cat),
          title: '',
          description: '',
          location: '',
          timeStart: '07:30',
          timeEnd: '09:00',
          status: 'selesai',
          volumeUnit: '',
          photoUrl: '',
          petugas: operator.nama,
          jenisSurat: '',
          nomorSurat: '',
          tanggalSurat: '',
          penerimaSurat: '',
          notes: ''
        });
        setAppliedPresetNotice(null);
      }
    }
  }, [isOpen, editingTask, initialPreset, initialJenisSurat, existingLinkedTuRecord, role]);

  const [applyWatermark, setApplyWatermark] = useState<boolean>(true);
  const [isPhotoZoomed, setIsPhotoZoomed] = useState<boolean>(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState<boolean>(false);
  const [photoUploadError, setPhotoUploadError] = useState<string | null>(null);
  const tempUploadedUrlsRef = useRef<Set<string>>(new Set());

  // Live Camera state
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Hidden file inputs
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // Watermark Stamper Function
  const applyOfficialWatermark = (dataUrl: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = async () => {
        try {
          const maxW = 1280;
          const maxH = 960;
          const natW = img.naturalWidth || img.width || 800;
          const natH = img.naturalHeight || img.height || 600;
          const scale = Math.min(1, maxW / natW, maxH / natH);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(natW * scale));
          canvas.height = Math.max(1, Math.round(natH * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          const barHeight = Math.max(52, Math.round(canvas.height * 0.13));
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(0, canvas.height - barHeight, canvas.width, barHeight);

          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(0, canvas.height - barHeight, canvas.width, Math.max(3, Math.round(barHeight * 0.05)));

          const fontSize1 = Math.max(13, Math.round(barHeight * 0.28));
          const fontSize2 = Math.max(10, Math.round(barHeight * 0.22));
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${fontSize1}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
          ctx.textBaseline = 'top';

          const padX = Math.max(12, Math.round(canvas.width * 0.03));
          const padY = canvas.height - barHeight + Math.round(barHeight * 0.16);

          const locText = formData.location ? `📍 ${formData.location} · ` : '📍 Lingkungan Kerja · ';
          ctx.fillText(`${locText}${schoolConfig.namaSekolah}`, padX, padY);

          ctx.fillStyle = '#cbd5e1';
          ctx.font = `${fontSize2}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
          const timeNow = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
          ctx.fillText(`📅 ${formData.date} | ⏰ ${timeNow} WIB | 👤 Petugas: ${formData.petugas}`, padX, padY + fontSize1 + 4);

          const rawStamped = canvas.toDataURL('image/jpeg', 0.82);
          const compactStamped = await compressTaskPhotoDataUrl(rawStamped);
          resolve(compactStamped);
        } catch (err) {
          console.error('Watermark stamping failed:', err);
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  };

  const uploadPreparedPhotoToStorage = async (preparedDataUrl: string, prefixName: string) => {
    setPhotoUploadError(null);
    setIsUploadingPhoto(true);
    try {
      const storageFolder = resolveStorageFolderForRole(role);
      const res = await uploadDataUrlToSupabase(preparedDataUrl, storageFolder, prefixName);
      if (!res.ok || !res.url) {
        setPhotoUploadError(
          res.error ||
            'Gagal mengunggah foto ke Supabase Storage (siops-attachments). Data formulir Anda tetap aman dan tidak hilang.'
        );
        return;
      }
      const nextUrl = res.url;
      tempUploadedUrlsRef.current.add(nextUrl);
      setFormData(prev => {
        if (prev.photoUrl && tempUploadedUrlsRef.current.has(prev.photoUrl) && prev.photoUrl !== nextUrl) {
          const oldTemp = prev.photoUrl;
          tempUploadedUrlsRef.current.delete(oldTemp);
          void deleteSupabaseFiles([oldTemp]);
        }
        return { ...prev, photoUrl: nextUrl };
      });
    } catch (err: any) {
      setPhotoUploadError(
        err?.message ||
          'Terjadi gangguan saat mengunggah foto ke Supabase Storage. Data formulir Anda tetap aman.'
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const processUploadedImage = async (file: File) => {
    setPhotoUploadError(null);
    try {
      const compressedUrl = await compressTaskPhotoFile(file);
      const prepared = applyWatermark ? await applyOfficialWatermark(compressedUrl) : compressedUrl;
      const baseName = file.name.replace(/\.[a-zA-Z0-9]+$/, '') || 'bukti-kegiatan';
      await uploadPreparedPhotoToStorage(prepared, baseName);
    } catch (err: any) {
      setPhotoUploadError(
        err?.message || 'Gagal mengompresi atau mengunggah foto bukti dokumentasi. Data formulir tetap tersimpan.'
      );
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processUploadedImage(file);
    }
    e.target.value = '';
  };

  const startLiveCamera = async () => {
    setIsLiveCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch (err: any) {
      console.warn('Live Camera not available, fallback to native camera input:', err);
      stopLiveCamera();
      setTimeout(() => {
        cameraInputRef.current?.click();
      }, 500);
    }
  };

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setIsLiveCameraOpen(false);
  };

  const captureLivePhoto = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const rawW = video.videoWidth || 640;
    const rawH = video.videoHeight || 480;
    const scale = Math.min(1, 1280 / rawW, 960 / rawH);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(rawW * scale));
    canvas.height = Math.max(1, Math.round(rawH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const rawUrl = canvas.toDataURL('image/jpeg', 0.82);
    stopLiveCamera();

    try {
      const prepared = applyWatermark
        ? await applyOfficialWatermark(rawUrl)
        : await compressTaskPhotoDataUrl(rawUrl);
      await uploadPreparedPhotoToStorage(prepared, `kamera-${role.toLowerCase()}-${Date.now()}`);
    } catch (err: any) {
      setPhotoUploadError(
        err?.message || 'Gagal mengunggah hasil foto kamera ke Supabase Storage. Data formulir tetap aman.'
      );
    }
  };

  const handleCancelClose = () => {
    const discarded = Array.from(tempUploadedUrlsRef.current).filter(
      url => url && url !== editingTask?.photoUrl
    );
    tempUploadedUrlsRef.current.clear();
    if (discarded.length > 0) {
      void deleteSupabaseFiles(discarded);
    }
    onClose();
  };

  useEffect(() => {
    return () => {
      stopLiveCamera();
    };
  }, []);

  if (!isOpen) return null;

  // Quick pick from official Tupoksi or Tugas Tambahan list
  const handlePickFromTupoksi = (text: string, type: 'pokok' | 'tambahan') => {
    setFormData(prev => ({
      ...prev,
      taskType: type,
      title: text,
      description: role === 'PERPUS' ? '' : (prev.description ? prev.description : `Pelaksanaan tugas ${type === 'pokok' ? 'pokok kedinasan' : 'tambahan'}: ${text}`)
    }));
    setAppliedPresetNotice(`${type === 'pokok' ? 'Tugas Pokok' : 'Tugas Tambahan'}: ${text.substring(0, 45)}...`);
  };

  // Reset form to blank manual state
  const handleResetToManual = () => {
    const cat = getInitialCategory();
    setJenisSuratChoice('');
    setCustomJenisSurat('');
    setFormData({
      date: todayStr,
      category: cat,
      taskType: getTaskClassification(role, cat),
      title: '',
      description: '',
      location: '',
      timeStart: '07:30',
      timeEnd: '09:00',
      status: 'selesai',
      volumeUnit: '',
      photoUrl: '',
      petugas: operator.nama,
      jenisSurat: '',
      nomorSurat: '',
      tanggalSurat: '',
      penerimaSurat: '',
      notes: ''
    });
    setAppliedPresetNotice(null);
  };

  const handleJenisSuratChoiceChange = (nextChoice: JenisSuratChoice) => {
    setJenisSuratChoice(nextChoice);
    if (!nextChoice) {
      setCustomJenisSurat('');
      setFormData(prev => ({
        ...prev,
        jenisSurat: '',
        nomorSurat: '',
        tanggalSurat: ''
      }));
      return;
    }

    const withoutNo = isLetterKindWithoutNumber(nextChoice);
    const defaultStructuredType: 'pokok' | 'tambahan' =
      nextChoice === 'Surat Keluar' ||
      nextChoice === 'Pembuatan SK' ||
      nextChoice === 'Surat Pengantar' ||
      nextChoice === 'Surat Permohonan'
        ? role === 'TU'
          ? 'pokok'
          : 'tambahan'
        : 'tambahan';

    if (role === 'PERPUS' && isStructuredOfficialLetterKind(nextChoice)) {
      setSyncToTuAgenda(true);
    }

    setFormData(prev => {
      const targetDate = prev.tanggalSurat || prev.date || todayStr;
      const { romanMonth, year } = getRunningMonthYearFromDate(targetDate);
      const parsed = parseFixedLetterNumber(prev.nomorSurat, year);
      const nextCat =
        role === 'PERPUS' &&
        nextChoice === 'Surat Keluar' &&
        !isExternalOrOtherTask(prev.category)
          ? ('surat_keluar' as TaskCategory)
          : prev.category;
      return {
        ...prev,
        category: nextCat,
        ...(isStructuredOfficialLetterKind(nextChoice) ? { taskType: defaultStructuredType } : {}),
        tanggalSurat: targetDate,
        nomorSurat: withoutNo
          ? ''
          : formatFixedLetterNumber(
              parsed.nomorUrut,
              parsed.bulanRomawi || romanMonth,
              year
            )
      };
    });
  };

  const handleTanggalSuratChange = (nextDate: string) => {
    setFormData(prev => {
      if (isLetterKindWithoutNumber(jenisSuratChoice)) {
        return {
          ...prev,
          tanggalSurat: nextDate,
          nomorSurat: ''
        };
      }
      const { romanMonth, year } = getRunningMonthYearFromDate(nextDate || prev.date || todayStr);
      const parsed = parseFixedLetterNumber(prev.nomorSurat, year);
      return {
        ...prev,
        tanggalSurat: nextDate,
        nomorSurat: formatFixedLetterNumber(parsed.nomorUrut, romanMonth, year)
      };
    });
  };

  // AI Auto-generator for Task Description based on Title
  const handleAiGenerateDescription = async () => {
    if (!formData.title.trim()) {
      setCategoryNotice('Silakan ketik atau pilih Judul Kegiatan terlebih dahulu agar AI dapat merumuskan uraian rincian.');
      setTimeout(() => setCategoryNotice(null), 3500);
      return;
    }
    setIsGeneratingAiDescription(true);
    try {
      const res = await storageService.callGemini('generate-task-description', {
        title: formData.title.trim(),
        category: formData.category,
        role,
        location: formData.location,
        volumeUnit: formData.volumeUnit
      });
      const json = res.data;
      if (res.ok && json?.success && json.data) {
        const d = json.data;
        setFormData(prev => ({
          ...prev,
          description: d.description || prev.description,
          location: prev.location || d.suggestedLocation || prev.location,
          volumeUnit: prev.volumeUnit || d.suggestedVolume || prev.volumeUnit,
          notes: prev.notes || d.notes || prev.notes
        }));
        setAppliedPresetNotice('✨ Uraian rincian pekerjaan berhasil diisi otomatis oleh AI!');
      } else if (!res.ok) {
        setCategoryNotice(res.error || 'Sesi berakhir. Silakan masuk ulang untuk menggunakan fitur AI.');
        setTimeout(() => setCategoryNotice(null), 3500);
      }
    } catch (err) {
      console.error('Failed to generate task description via AI:', err);
    } finally {
      setIsGeneratingAiDescription(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingPhoto) {
      setPhotoUploadError('Tunggu sebentar, unggahan foto ke Supabase Storage masih berlangsung...');
      return;
    }

    const normalizedPetugas = formData.petugas.trim() || operator.nama;
    const resolvedJenisSurat =
      jenisSuratChoice === 'Surat Lainnya'
        ? (customJenisSurat.trim() || 'Surat Lainnya')
        : jenisSuratChoice;
    const resolvedPenerimaSurat = formData.penerimaSurat.trim();
    const resolvedNotes = formData.notes.trim();
    const effectiveLetterDate = formData.tanggalSurat.trim() || formData.date || todayStr;
    const { year: letterNumYear, romanMonth: letterRomanDefault } =
      getRunningMonthYearFromDate(effectiveLetterDate);
    const parsedLetterNo = parseFixedLetterNumber(formData.nomorSurat, letterNumYear);
    const resolvedNomorSurat =
      jenisSuratChoice && !isNoLetterNumberKind
        ? parsedLetterNo.nomorUrut.trim()
          ? formatFixedLetterNumber(
              parsedLetterNo.nomorUrut.trim(),
              parsedLetterNo.bulanRomawi || letterRomanDefault,
              parsedLetterNo.tahun
            )
          : ''
        : '';
    const resolvedTanggalSurat = jenisSuratChoice ? effectiveLetterDate : '';

    if (!isSuratIzinOrSakit && !formData.title.trim()) return;

    const resolvedCategory: TaskCategory =
      role === 'PERPUS' &&
      jenisSuratChoice === 'Surat Keluar' &&
      !isExternalOrOtherTask(formData.category)
        ? 'surat_keluar'
        : formData.category;

    const payload = isSuratIzinOrSakit
      ? {
          ...formData,
          category: resolvedCategory,
          title: `${jenisSuratChoice}${resolvedPenerimaSurat ? ` - ${resolvedPenerimaSurat}` : ''}`,
          description: '',
          location: '',
          volumeUnit: '',
          timeStart: '',
          timeEnd: '',
          status: 'selesai' as const,
          taskType: 'tambahan' as const,
          petugas: normalizedPetugas,
          jenisSurat: resolvedJenisSurat,
          nomorSurat: resolvedNomorSurat,
          tanggalSurat: resolvedTanggalSurat,
          penerimaSurat: resolvedPenerimaSurat,
          notes: resolvedNotes
        }
      : isStructuredOfficialLetter
      ? {
          ...formData,
          category: resolvedCategory,
          title: formData.title.trim(),
          description: '',
          location: formData.location.trim(),
          volumeUnit: '',
          timeStart: '',
          timeEnd: '',
          status: 'selesai' as const,
          taskType: formData.taskType,
          petugas: normalizedPetugas,
          jenisSurat: resolvedJenisSurat,
          nomorSurat: resolvedNomorSurat,
          tanggalSurat: resolvedTanggalSurat,
          penerimaSurat: resolvedPenerimaSurat,
          notes: resolvedNotes
        }
      : isExternalTask
      ? {
          ...formData,
          category: resolvedCategory,
          petugas: normalizedPetugas,
          jenisSurat: resolvedJenisSurat,
          nomorSurat: resolvedNomorSurat,
          tanggalSurat: resolvedTanggalSurat,
          penerimaSurat: resolvedPenerimaSurat,
          taskType: 'tambahan' as const,
          description: '',
          volumeUnit: '',
          timeStart: '',
          timeEnd: '',
          status: 'selesai' as const,
          notes: resolvedNotes
        }
      : {
          ...formData,
          category: resolvedCategory,
          description: role === 'PERPUS' ? '' : formData.description,
          petugas: normalizedPetugas,
          jenisSurat: resolvedJenisSurat,
          nomorSurat: resolvedNomorSurat,
          tanggalSurat: resolvedTanggalSurat,
          penerimaSurat: resolvedPenerimaSurat
        };

    const isOutboundLetterKind =
      isStructuredOfficialLetter ||
      (jenisSuratChoice === 'Surat Lainnya' && Boolean(resolvedNomorSurat));
    const canSyncPerpusLetterToTu =
      role === 'PERPUS' &&
      syncToTuAgenda &&
      isOutboundLetterKind &&
      !isEditingTuOriginatedRecord;

    const existingKeluarCount = tuAdminRecords.filter(
      (r) => r.moduleType === 'surat_agenda' && r.jenisAgendaSurat === 'keluar'
    ).length;

    const buildTuAgendaPayload = (
      taskId: string,
      tuId: string,
      execDate: string,
      seqOffset: number,
      existingRecord?: TuAdminRecord | null
    ): Omit<TuAdminRecord, 'id'> & { id?: string } => {
      const parsedNo = parseFixedLetterNumber(resolvedNomorSurat, letterNumYear);
      const nomorUrut = parsedNo.nomorUrut.trim();
      const nomorAgenda =
        existingRecord?.nomorAgenda ||
        nomorUrut ||
        String(existingKeluarCount + 1 + seqOffset).padStart(3, '0');
      const perihalPrefix =
        jenisSuratChoice && jenisSuratChoice !== 'Surat Keluar'
          ? `[${resolvedJenisSurat}] `
          : '';
      return {
        id: tuId,
        role: 'TU',
        sourceRole: 'PERPUS',
        sourceLabel: 'Layanan Perpustakaan (Jurnal Harian)',
        linkedTaskId: taskId,
        moduleType: 'surat_agenda',
        tanggal: execDate,
        tanggalSurat: resolvedTanggalSurat || execDate,
        jenisAgendaSurat: 'keluar',
        nomorAgenda,
        nomorSurat: resolvedNomorSurat || '-',
        asalAtauTujuan:
          resolvedPenerimaSurat ||
          payload.location.trim() ||
          'Pihak / Instansi Terkait',
        perihal: `${perihalPrefix}${payload.title}`.trim(),
        disposisi: existingRecord?.disposisi || '',
        statusAgenda: existingRecord?.statusAgenda || 'terarsip',
        petugas: normalizedPetugas,
        keterangan:
          resolvedNotes ||
          `${resolvedJenisSurat || 'Surat Keluar'} dibuat melalui Jurnal Harian Layanan Perpustakaan`,
        createdAt: existingRecord?.createdAt || new Date().toISOString()
      };
    };

    if (editingTask) {
      if (canSyncPerpusLetterToTu) {
        const targetTuId =
          existingLinkedTuRecord?.id ||
          editingTask.sourceTuAdminId ||
          `tuadm-perpus-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        updateTask(editingTask.id, {
          ...payload,
          sourceTuAdminId: targetTuId
        });
        await saveTuAdminRecord(
          buildTuAgendaPayload(
            editingTask.id,
            targetTuId,
            payload.date,
            0,
            existingLinkedTuRecord
          )
        );
      } else {
        updateTask(editingTask.id, payload);
      }
      const discardedEditTemps = Array.from(tempUploadedUrlsRef.current).filter(
        url => url !== payload.photoUrl
      );
      tempUploadedUrlsRef.current.clear();
      if (discardedEditTemps.length > 0) {
        void deleteSupabaseFiles(discardedEditTemps);
      }
      onClose();
      return;
    }

    if (computedTargetDates.length === 0) {
      setScheduleNotice('Silakan pilih minimal 1 tanggal atau pola minggu pelaksanaan.');
      return;
    }

    if (computedTargetDates.length === 1) {
      const targetDate = computedTargetDates[0];
      if (canSyncPerpusLetterToTu) {
        const stamp = Date.now();
        const randTag = Math.random().toString(36).slice(2, 6);
        const taskId = `tsk-perpus-${stamp}-${randTag}`;
        const tuId = `tuadm-perpus-${stamp}-${randTag}`;
        addTask({
          id: taskId,
          role,
          ...payload,
          date: targetDate,
          sourceTuAdminId: tuId
        });
        await saveTuAdminRecord(buildTuAgendaPayload(taskId, tuId, targetDate, 0));
      } else {
        addTask({
          role,
          ...payload,
          date: targetDate
        });
      }
    } else {
      const usedKeys = new Set<string>();
      let previousKey: string | undefined;
      const shouldRandomize =
        randomizeMultiDateTime &&
        Boolean(payload.timeStart) &&
        Boolean(payload.timeEnd);

      const batchStamp = Date.now();
      const tasksToImport: (Omit<TaskLog, 'id'> & { id?: string })[] = [];
      const tuRecordsToImport: (Omit<TuAdminRecord, 'id'> & { id?: string })[] = [];

      computedTargetDates.forEach((d, idx) => {
        const randTag = Math.random().toString(36).slice(2, 6);
        const taskId = `tsk-imp-${batchStamp}-${idx}-${randTag}`;
        const tuId = canSyncPerpusLetterToTu ? `tuadm-perpus-${batchStamp}-${idx}-${randTag}` : undefined;

        let timeStart = payload.timeStart;
        let timeEnd = payload.timeEnd;
        if (shouldRandomize) {
          const randomized = randomizeTaskTimeWindow(payload.timeStart, payload.timeEnd, {
            jitterMinutes: multiDateJitter,
            mode: multiDateRandomMode,
            previousKey,
            usedKeys
          });
          previousKey = randomized.key;
          timeStart = randomized.startStr;
          timeEnd = randomized.endStr;
        }

        tasksToImport.push({
          id: taskId,
          role,
          ...payload,
          timeStart,
          timeEnd,
          date: d,
          ...(tuId ? { sourceTuAdminId: tuId } : {})
        });

        if (canSyncPerpusLetterToTu && tuId) {
          tuRecordsToImport.push(buildTuAgendaPayload(taskId, tuId, d, idx));
        }
      });

      importTasks(tasksToImport);
      if (canSyncPerpusLetterToTu && tuRecordsToImport.length > 0) {
        await importTuAdminRecords(tuRecordsToImport);
      }
    }
    const discardedNewTemps = Array.from(tempUploadedUrlsRef.current).filter(
      url => url !== payload.photoUrl
    );
    tempUploadedUrlsRef.current.clear();
    if (discardedNewTemps.length > 0) {
      void deleteSupabaseFiles(discardedNewTemps);
    }
    onClose();
  };

  const currentExternalLocationChips = getExternalLocationOptions(schoolConfig.kabupatenKota);
  const officialTupoksiChoices =
    formData.taskType === 'pokok'
      ? currentRoleTupoksi.tupoksiList
      : currentRoleTupoksi.tugasTambahanList;

  const activeLetterDate = formData.tanggalSurat || formData.date || todayStr;
  const activeLetterMonthYear = getRunningMonthYearFromDate(activeLetterDate);
  const activeLetterValue =
    formData.nomorSurat ||
    formatFixedLetterNumber('', activeLetterMonthYear.romanMonth, activeLetterMonthYear.year);

  const renderLetterNumberAndDateFields = (accent: 'indigo' | 'amber' = 'indigo') => {
    const borderTone = accent === 'amber' ? 'border-amber-200 bg-white/95' : 'border-indigo-200 bg-white/95';
    const btnTone =
      accent === 'amber'
        ? 'text-amber-800 hover:underline'
        : 'text-indigo-700 hover:underline';
    const hideNumberInput = isNoLetterNumberKind;
    const isSk = jenisSuratChoice === 'Pembuatan SK';
    const isSakit = jenisSuratChoice === 'Surat Sakit';

    return (
      <div className={`rounded-xl border p-3 space-y-3 ${borderTone}`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-800">
                {isSk ? 'Tanggal SK / Penetapan:' : 'Tanggal Surat:'}
              </label>
              <button
                type="button"
                onClick={() => handleTanggalSuratChange(formData.date || todayStr)}
                className={`text-[10px] font-semibold cursor-pointer ${btnTone}`}
              >
                Sama dg Tgl Tugas
              </button>
            </div>
            <input
              type="date"
              value={activeLetterDate}
              onChange={(e) => handleTanggalSuratChange(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-medium text-slate-900 font-mono tabular-nums"
            />
            {!hideNumberInput && (
              <p className="text-[10px] text-slate-500 mt-1">
                Bulan Romawi ({activeLetterMonthYear.romanMonth}) &amp; tahun ({activeLetterMonthYear.year}) menyesuaikan otomatis.
              </p>
            )}
          </div>

          {hideNumberInput ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-950 leading-relaxed">
              <p className="font-bold text-emerald-900">Tanpa Nomor Surat Dinas</p>
              <p className="text-emerald-800 mt-0.5">
                Surat Izin Orang Tua tidak menggunakan format nomor surat sekolah (<span className="font-mono">421.3/...</span>). Cukup isi Tanggal Surat, Nama Orang Tua/Siswa, dan Keterangan izin.
              </p>
            </div>
          ) : (
            <div className="sm:col-span-2 space-y-1.5">
              <FixedLetterNumberInput
                value={activeLetterValue}
                onChange={(nextVal) => setFormData(prev => ({ ...prev, nomorSurat: nextVal }))}
                year={activeLetterMonthYear.year}
                label={
                  isSk
                    ? 'Nomor SK (Isi Nomor SK Manual · Bulan & Tahun Berjalan Otomatis)'
                    : isSakit
                    ? 'Nomor Surat (Opsional · Kosongkan jika Surat Dokter/Orang Tua)'
                    : 'Nomor Surat (Isi Nomor Surat Manual · Bulan & Tahun Berjalan Otomatis)'
                }
                urutLabel={isSk ? 'Nomor SK (Manual)' : 'Nomor Surat (Manual)'}
                urutPlaceholder={isSk ? 'Isi nomor SK, mis. 012' : 'Isi nomor surat, mis. 045'}
                compact
                hideNotice
              />
              {isSakit && (
                <p className="text-[10px] text-slate-500">
                  Isi nomor surat jika mengeluarkan Surat Keterangan Sakit resmi sekolah; biarkan kosong jika hanya arsip surat sakit dari dokter/orang tua.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const roleLabel =
    role === 'TU'
      ? 'Tata Usaha'
      : role === 'PENJAGA'
      ? 'Penjaga Sekolah'
      : role === 'PERPUS'
      ? 'Perpustakaan'
      : role === 'LAB_IPA'
      ? 'Laboratorium IPA'
      : 'Layanan Kebersihan';

  return (
    <>
      <FullScreenFormModal
        isOpen={true}
        onClose={handleCancelClose}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>{editingTask ? 'Edit Tugas Operasional' : 'Catat & Upload Tugas Operasional'}</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/30 border border-blue-400/40 text-blue-100">
              {roleLabel}
            </span>
          </span>
        }
        subtitle={`Petugas: ${formData.petugas} · ${schoolConfig.namaSekolah}`}
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Isian tugas operasional akan otomatis masuk ke Jurnal Harian dan Lapor Bulanan periode terkait.
            </span>
            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={handleCancelClose}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                form="daily-task-fullscreen-form"
                disabled={isUploadingPhoto}
                className="flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 active:scale-95 rounded-xl transition-all shadow-md cursor-pointer"
              >
                {isUploadingPhoto ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>
                  {isUploadingPhoto
                    ? 'Mengunggah Foto...'
                    : editingTask
                    ? 'Simpan Perubahan Tugas'
                    : computedTargetDates.length > 1
                    ? `Simpan ke ${computedTargetDates.length} Tanggal (Otomatis Lapor Bulanan)`
                    : 'Simpan Tugas Harian'}
                </span>
              </button>
            </div>
          </div>
        }
      >
        <form id="daily-task-fullscreen-form" onSubmit={handleSubmit} className="w-full space-y-4">
          {/* BARIS AKSI CEPAT: DINAS LUAR & KOSONGKAN FORM */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-slate-700">
                <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Isi rincian tugas harian, surat kedinasan, atau kegiatan dinas luar.</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!isExternalTask && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormData(prev => ({
                        ...prev,
                        category: 'dinas_luar',
                        taskType: 'tambahan',
                        title: '',
                        description: '',
                        location: '',
                        volumeUnit: '',
                        timeStart: '',
                        timeEnd: '',
                        notes: ''
                      }));
                      setAppliedPresetNotice('Mode Kegiatan Dinas Luar / Lainnya aktif — isi Tanggal, Tempat Lokasi Dinas Luar, dan Nama Kegiatan.');
                      setDateMode('multi_dates');
                      setSelectedDates([25, 26]);
                    }}
                    className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-900 text-[11px] font-bold rounded-md border border-amber-300 transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <Briefcase className="w-3 h-3 text-amber-700" />
                    <span>Dinas Luar / Tugas Lainnya</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetToManual}
                  className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-md border border-rose-200 transition-colors cursor-pointer"
                  title="Kosongkan formulir untuk mulai baru"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Kosongkan Form</span>
                </button>
              </div>
            </div>

            {categoryNotice && (
              <div className="p-2 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold rounded-lg animate-fadeIn">
                {categoryNotice}
              </div>
            )}

            {/* APPLIED PRESET NOTIFICATION BANNER */}
            {appliedPresetNotice && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center justify-between text-xs text-emerald-900 animate-fadeIn">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span><strong>{appliedPresetNotice}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => setAppliedPresetNotice(null)}
                  className="text-emerald-700 hover:text-emerald-950 font-bold px-1.5 py-0.5 rounded text-xs"
                  title="Tutup pemberitahuan"
                >
                  ×
                </button>
              </div>
            )}

            {/* JADWAL / TANGGAL PELAKSANAAN & PEMILIHAN JENIS SURAT */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    <span>Jadwal / Tanggal Pelaksanaan:</span>
                  </label>
                  {!editingTask && (
                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setDateMode('single')}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                          dateMode === 'single' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'
                        }`}
                      >
                        1 Tgl
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateMode('multi_dates')}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                          dateMode === 'multi_dates' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-white'
                        }`}
                      >
                        Tgl 25, 26..
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateMode('weekly_pattern')}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                          dateMode === 'weekly_pattern' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-white'
                        }`}
                      >
                        Minggu 1..5
                      </button>
                    </div>
                  )}
                </div>

                {editingTask || dateMode === 'single' ? (
                  <input
                    type="date"
                    required
                    value={formData.date}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setFormData(prev => {
                        const shouldSyncLetterDate =
                          Boolean(jenisSuratChoice) && (!prev.tanggalSurat || prev.tanggalSurat === prev.date);
                        if (!shouldSyncLetterDate) {
                          return { ...prev, date: nextDate };
                        }
                        if (isLetterKindWithoutNumber(jenisSuratChoice)) {
                          return {
                            ...prev,
                            date: nextDate,
                            tanggalSurat: nextDate,
                            nomorSurat: ''
                          };
                        }
                        const { romanMonth, year } = getRunningMonthYearFromDate(nextDate || todayStr);
                        const parsed = parseFixedLetterNumber(prev.nomorSurat, year);
                        return {
                          ...prev,
                          date: nextDate,
                          tanggalSurat: nextDate,
                          nomorSurat: formatFixedLetterNumber(parsed.nomorUrut, romanMonth, year)
                        };
                      });
                    }}
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500 font-medium"
                  />
                ) : (
                  <div className="p-2.5 bg-slate-50 border border-slate-300 rounded-lg space-y-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={scheduleMonth}
                        onChange={(e) => setScheduleMonth(Number(e.target.value))}
                        className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded"
                      >
                        {['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].map((m, idx) => (
                          <option key={idx + 1} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        value={scheduleYear}
                        onChange={(e) => setScheduleYear(Number(e.target.value))}
                        min={2020}
                        max={2035}
                        className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded"
                      />
                    </div>

                    {dateMode === 'multi_dates' ? (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-semibold text-amber-800">Pilih Tanggal (misal 25, 26):</span>
                          <button
                            type="button"
                            onClick={() => setSelectedDates([25, 26])}
                            className="text-[10px] font-bold text-amber-700 hover:underline cursor-pointer"
                          >
                            Tgl 25 & 26
                          </button>
                        </div>
                        <div className="grid grid-cols-8 gap-1">
                          {Array.from({ length: new Date(scheduleYear, scheduleMonth, 0).getDate() }, (_, i) => i + 1).map((dNum) => {
                            const active = selectedDates.includes(dNum);
                            return (
                              <button
                                key={dNum}
                                type="button"
                                onClick={() => {
                                  setScheduleNotice(null);
                                  setSelectedDates(prev => active ? prev.filter(x => x !== dNum) : [...prev, dNum].sort((a, b) => a - b));
                                }}
                                className={`py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                                  active ? 'bg-amber-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-amber-50'
                                }`}
                              >
                                {dNum}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div>
                          <span className="block text-[10px] font-semibold text-indigo-900 mb-1">Pilih Minggu ke-:</span>
                          <div className="flex flex-wrap gap-1">
                            {[1, 2, 3, 4, 5].map((wk) => {
                              const active = selectedWeeks.includes(wk);
                              return (
                                <button
                                  key={wk}
                                  type="button"
                                  onClick={() => {
                                    setScheduleNotice(null);
                                    setSelectedWeeks(prev => active ? prev.filter(x => x !== wk) : [...prev, wk].sort((a, b) => a - b));
                                  }}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                                    active ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 border border-slate-200'
                                  }`}
                                >
                                  Mg {wk}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-indigo-900 mb-1">Hari:</span>
                          <div className="flex flex-wrap gap-1">
                            {[
                              { d: 1, l: 'Sen' },
                              { d: 2, l: 'Sel' },
                              { d: 3, l: 'Rab' },
                              { d: 4, l: 'Kam' },
                              { d: 5, l: 'Jum' },
                              { d: 6, l: 'Sab' },
                            ].map(({ d, l }) => {
                              const active = selectedWeekDays.includes(d);
                              return (
                                <button
                                  key={d}
                                  type="button"
                                  onClick={() => {
                                    setScheduleNotice(null);
                                    setSelectedWeekDays(prev => active ? prev.filter(x => x !== d) : [...prev, d].sort((a, b) => a - b));
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer ${
                                    active ? 'bg-indigo-700 text-white' : 'bg-white text-slate-600 border border-slate-200'
                                  }`}
                                >
                                  {l}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    <p className="text-[10px] text-slate-600 font-medium">
                      Terpilih: <strong className="text-blue-700">{computedTargetDates.length} tanggal</strong>
                      {computedTargetDates.length > 0 && ` (${computedTargetDates.slice(0, 4).join(', ')}${computedTargetDates.length > 4 ? ', ...' : ''})`}
                      {' '}— otomatis masuk Lapor Bulanan.
                    </p>
                    {scheduleNotice && (
                      <p className="text-[10px] font-bold text-rose-600">{scheduleNotice}</p>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1 mb-1">
                  <FileText className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Jenis Surat (Opsional):</span>
                </label>
                <select
                  value={jenisSuratChoice}
                  onChange={(e) => handleJenisSuratChoiceChange(e.target.value as JenisSuratChoice)}
                  className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-semibold text-slate-900"
                >
                  <option value="">-- Tidak Ada / Tugas Operasional Biasa --</option>
                  <option value="Surat Keluar">Surat Keluar</option>
                  <option value="Surat Tugas">Surat Tugas</option>
                  <option value="Pembuatan SK">Pembuatan SK</option>
                  <option value="Surat Pengantar">Surat Pengantar</option>
                  <option value="Surat Permohonan">Surat Permohonan</option>
                  <option value="Surat Izin">Surat Izin</option>
                  <option value="Surat Izin Orang Tua">Surat Izin Orang Tua (Tanpa No. Surat)</option>
                  <option value="Surat Sakit">Surat Sakit</option>
                  <option value="Surat Lainnya">Surat Lainnya (Isi Nama Surat)</option>
                </select>
              </div>
            </div>

            {/* =============================================================== */}
            {/* FORM KHUSUS BERDASARKAN JENIS SURAT                             */}
            {/* =============================================================== */}
            {isSuratIzinOrSakit ? (
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200/80 pb-2">
                  <div className="flex items-center gap-2 text-indigo-950 font-bold text-xs">
                    <FileText className="w-4 h-4 text-indigo-700" />
                    <span>Formulir {jenisSuratChoice}</span>
                  </div>
                  <span className="text-[10px] font-semibold text-indigo-800 bg-white px-2 py-0.5 rounded-full border border-indigo-200">
                    {jenisSuratChoice === 'Surat Izin Orang Tua'
                      ? 'Petugas Pencatat · Siswa / Orang Tua · Tgl Surat · Keterangan (Tanpa No. Surat)'
                      : 'Pembuat Surat · Penerima Surat · Keterangan'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-800">
                        {jenisSuratChoice === 'Surat Izin Orang Tua' ? 'Petugas Pencatat / Penerima:' : 'Pembuat Surat:'} <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, petugas: operator.nama }))}
                        className="text-[10px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                      >
                        Akun Aktif
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder={
                        jenisSuratChoice === 'Surat Izin Orang Tua'
                          ? 'Nama petugas yang menerima/mencatat surat...'
                          : 'Ketik nama pembuat surat...'
                      }
                      value={formData.petugas}
                      onChange={(e) => setFormData(prev => ({ ...prev, petugas: e.target.value }))}
                      className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      {jenisSuratChoice === 'Surat Izin Orang Tua'
                        ? 'Nama Siswa / Orang Tua Wali:'
                        : 'Penerima Surat:'}{' '}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={
                        jenisSuratChoice === 'Surat Izin Orang Tua'
                          ? 'Contoh: Ahmad (Kls VIII) / Bpk. Budi'
                          : 'Contoh: Zubaidi, S.Ag.'
                      }
                      value={formData.penerimaSurat}
                      onChange={(e) => setFormData(prev => ({ ...prev, penerimaSurat: e.target.value }))}
                      className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-900"
                    />
                  </div>
                </div>

                {renderLetterNumberAndDateFields('indigo')}

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Keterangan: <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder={
                      jenisSuratChoice === 'Surat Sakit'
                        ? 'Tuliskan keterangan sakit / surat dokter / lama istirahat...'
                        : jenisSuratChoice === 'Surat Izin Orang Tua'
                        ? 'Tuliskan isi izin orang tua/wali (mis. izin mengikuti kegiatan / keperluan keluarga)...'
                        : 'Tuliskan keterangan izin / keperluan / durasi izin...'
                    }
                    value={formData.notes}
                    onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                    className="w-full p-2.5 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 leading-relaxed text-slate-900"
                  />
                </div>
              </div>
            ) : isStructuredOfficialLetter ? (
              (() => {
                const isKeluar = jenisSuratChoice === 'Surat Keluar';
                const isSk = jenisSuratChoice === 'Pembuatan SK';
                const isPengantar = jenisSuratChoice === 'Surat Pengantar';
                const isPermohonan = jenisSuratChoice === 'Surat Permohonan';
                const recipientLabel = isKeluar
                  ? 'Tujuan / Penerima Surat:'
                  : isSk
                  ? 'Yang Ditetapkan / Sasaran SK:'
                  : isPengantar
                  ? 'Tujuan / Penerima Surat:'
                  : isPermohonan
                  ? 'Kepada / Tujuan Permohonan:'
                  : 'Penerima Tugas:';
                const recipientPlaceholder = isKeluar
                  ? 'Contoh: Kepala Dinas Pendidikan / Wali Murid / Instansi Tujuan'
                  : isSk
                  ? 'Contoh: Kolektif Guru & PTK / Nama Pegawai'
                  : isPengantar
                  ? 'Contoh: Kepala Dinas Pendidikan Kab. Batang Hari'
                  : isPermohonan
                  ? 'Contoh: Kepala Dinas Pendidikan / Wali Murid'
                  : 'Contoh: Zubaidi, S.Ag.';
                const titleLabel = isKeluar
                  ? 'Perihal / Judul Surat Keluar:'
                  : isSk
                  ? 'Tentang / Judul SK:'
                  : isPengantar
                  ? 'Perihal / Berkas yang Dikirim:'
                  : isPermohonan
                  ? 'Perihal Permohonan:'
                  : 'Judul Tugas:';
                const titlePlaceholder = isKeluar
                  ? 'Contoh: Pengiriman Laporan Bulanan & Rekap Peminjaman Buku'
                  : isSk
                  ? 'Contoh: SK Pembagian Tugas Mengajar Semester Genap 2026'
                  : isPengantar
                  ? 'Contoh: Pengiriman Laporan Bulanan Tenaga Kependidikan'
                  : isPermohonan
                  ? 'Contoh: Permohonan Izin Kunjungan Belajar / Bantuan Sarana'
                  : 'Contoh: Pendampingan Pramuka LT II Tahun 2026';
                const locationLabel = isKeluar
                  ? 'Alamat / Instansi Tujuan (Opsional):'
                  : isSk
                  ? 'Unit / Tempat Penetapan:'
                  : isPengantar
                  ? 'Alamat / Instansi Tujuan:'
                  : isPermohonan
                  ? 'Tempat / Lokasi Kegiatan:'
                  : 'Tempat Tugas:';
                const locationPlaceholder = isKeluar
                  ? 'Contoh: Muara Bulian / Ruang Perpustakaan'
                  : isSk
                  ? 'Contoh: SMPN Satu Atap Teluk'
                  : isPengantar
                  ? 'Contoh: Muara Bulian, Kab. Batang Hari'
                  : isPermohonan
                  ? 'Contoh: Museum Jambi / SMPN Satu Atap Teluk'
                  : 'Contoh: SMPN 17 Batang Hari';
                const notesLabel = isKeluar
                  ? 'Keterangan / Lampiran Surat (Opsional):'
                  : isSk
                  ? 'Keterangan / Masa Berlaku SK (Opsional):'
                  : isPengantar
                  ? 'Banyaknya / Lampiran Berkas (Opsional):'
                  : isPermohonan
                  ? 'Lampiran / Rincian Permohonan (Opsional):'
                  : 'Dasar / Keterangan Tambahan (Opsional):';
                const notesPlaceholder = isKeluar
                  ? 'Misal: 1 berkas arsip perpustakaan'
                  : isSk
                  ? 'Misal: Berlaku Tahun Pelajaran 2026/2027'
                  : isPengantar
                  ? 'Misal: 1 (satu) berkas / 2 rangkap'
                  : isPermohonan
                  ? 'Misal: Lampiran 2 lembar daftar peserta'
                  : 'Misal: Berdasarkan undangan nomor ...';

                return (
                  <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200/80 pb-2">
                      <div className="flex items-center gap-2 text-indigo-950 font-bold text-xs">
                        <FileText className="w-4 h-4 text-indigo-700" />
                        <span>Formulir {jenisSuratChoice}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, taskType: 'pokok' }))}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition ${
                            formData.taskType === 'pokok'
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          Tugas Pokok
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, taskType: 'tambahan' }))}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition ${
                            formData.taskType === 'tambahan'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          Tugas Tambahan
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            Pembuat Surat: <span className="text-rose-500">*</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, petugas: operator.nama }))}
                            className="text-[10px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                          >
                            Akun Aktif
                          </button>
                        </div>
                        <input
                          type="text"
                          required
                          placeholder="Ketik nama pembuat surat..."
                          value={formData.petugas}
                          onChange={(e) => setFormData(prev => ({ ...prev, petugas: e.target.value }))}
                          className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1">
                          {recipientLabel} <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder={recipientPlaceholder}
                          value={formData.penerimaSurat}
                          onChange={(e) => setFormData(prev => ({ ...prev, penerimaSurat: e.target.value }))}
                          className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-900"
                        />
                      </div>
                    </div>

                    {renderLetterNumberAndDateFields('indigo')}

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {titleLabel} <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={titlePlaceholder}
                        value={formData.title}
                        onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                        className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-900"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1">
                          {locationLabel} {!isKeluar && <span className="text-rose-500">*</span>}
                        </label>
                        <input
                          type="text"
                          required={!isKeluar}
                          placeholder={locationPlaceholder}
                          value={formData.location}
                          onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                          className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-medium text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1">
                          {notesLabel}
                        </label>
                        <input
                          type="text"
                          placeholder={notesPlaceholder}
                          value={formData.notes}
                          onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                          className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-medium text-slate-900"
                        />
                      </div>
                    </div>

                    {role === 'PERPUS' && (
                      isEditingTuOriginatedRecord ? (
                        <div className="rounded-lg border border-sky-200 bg-sky-50/90 px-3 py-2 text-[11px] text-sky-900 flex items-start gap-2">
                          <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                          <span>
                            Catatan surat ini bersumber dari <strong>Layanan Tata Usaha</strong>. Perubahan di Jurnal Perpustakaan hanya memperbarui catatan jurnal Anda tanpa menimpa data asli TU.
                          </span>
                        </div>
                      ) : (
                        <label className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/90 px-3 py-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={syncToTuAgenda}
                            onChange={(e) => setSyncToTuAgenda(e.target.checked)}
                            className="mt-0.5 w-4 h-4 rounded text-emerald-600 border-emerald-300 focus:ring-emerald-500"
                          />
                          <div className="text-[11px] leading-snug">
                            <span className="font-bold text-emerald-950 block">
                              Otomatis masuk ke Pencatatan Surat Masuk &amp; Surat Keluar TU
                            </span>
                            <span className="text-emerald-800">
                              Saat disimpan, surat keluar ini langsung tercatat ke buku agenda Surat Keluar di Layanan Tata Usaha (tanpa duplikasi).
                            </span>
                          </div>
                        </label>
                      )
                    )}
                  </div>
                );
              })()
            ) : isExternalTask ? (
              /* FORM RINGKAS KHUSUS KEGIATAN DINAS LUAR / TUGAS LAINNYA */
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 pb-2">
                  <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                    <Briefcase className="w-4 h-4 text-amber-700" />
                    <span>Kegiatan Dinas Luar / Tugas Lainnya</span>
                  </div>
                  <span className="text-[10px] font-semibold text-amber-800 bg-white px-2 py-0.5 rounded-full border border-amber-200">
                    Tanggal · Lokasi Dinas Luar · Kegiatan
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      Tempat / Lokasi Titik Dinas Luar:
                    </label>
                    <span className="text-[10px] text-amber-700 font-medium">Titik Lokasi Dinas Luar</span>
                  </div>
                  <input
                    type="text"
                    list="external-location-preset-options"
                    required
                    placeholder="Contoh: SMPN 17 Batang Hari"
                    value={formData.location}
                    onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 font-medium text-slate-900"
                  />
                  <datalist id="external-location-preset-options">
                    {currentExternalLocationChips.map((chip, idx) => (
                      <option key={idx} value={chip} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Nama Kegiatan:
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Pendampingan Pramuka LT II Tahun 2026"
                    value={formData.title}
                    onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 font-semibold text-slate-900"
                  />
                </div>

                {jenisSuratChoice === 'Surat Lainnya' && (
                  <div className="space-y-3 bg-white/90 border border-amber-200 rounded-lg p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1">
                          Nama Jenis Surat Lainnya:
                        </label>
                        <input
                          type="text"
                          placeholder="Misal: Surat Keterangan / Undangan..."
                          value={customJenisSurat}
                          onChange={(e) => setCustomJenisSurat(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-amber-50/50 border border-amber-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 font-medium text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1">
                          Penerima Surat (Atas Nama):
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Zubaidi, S.Ag."
                          value={formData.penerimaSurat}
                          onChange={(e) => setFormData(prev => ({ ...prev, penerimaSurat: e.target.value }))}
                          className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 font-semibold text-slate-900"
                        />
                      </div>
                    </div>
                    {renderLetterNumberAndDateFields('amber')}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      Nama Pelaksana / Pembuat Surat:
                    </label>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, petugas: operator.nama }))}
                      className="text-[10px] font-semibold text-amber-800 hover:underline cursor-pointer"
                    >
                      Isi Nama Akun ({operator.nama})
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Ketik nama petugas pelaksana / pembuat surat..."
                    value={formData.petugas}
                    onChange={(e) => setFormData(prev => ({ ...prev, petugas: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 font-semibold text-slate-900"
                  />
                </div>

                <div className="p-2.5 bg-white border border-amber-200 rounded-lg text-[11px] text-slate-700 space-y-0.5">
                  <span className="block text-[10px] font-bold uppercase text-amber-800">
                    Pratinjau Tampilan di Jurnal &amp; Lapor Bulanan:
                  </span>
                  <p className="font-medium text-slate-900">
                    {computedTargetDates.slice(0, 3).map(d => formatIndonesianDate(d)).join(', ')}
                    {computedTargetDates.length > 3 ? ` (+${computedTargetDates.length - 3} tgl lainnya)` : ''}
                    {' · '}
                    lokasi {formData.location.trim() || '...'}
                    {' · '}
                    kegiatan {formData.title.trim() || '...'}
                    {jenisSuratChoice === 'Surat Lainnya' ? ` · ${customJenisSurat.trim() || 'Surat Lainnya'}` : ''}
                    {jenisSuratChoice && parseFixedLetterNumber(formData.nomorSurat, activeLetterMonthYear.year).nomorUrut.trim()
                      ? ` · No: ${activeLetterValue}`
                      : ''}
                    {jenisSuratChoice && formData.tanggalSurat
                      ? ` · Tgl Surat: ${formatIndonesianDate(formData.tanggalSurat)}`
                      : ''}
                    {formData.penerimaSurat.trim() ? ` (Penerima Surat: ${formData.penerimaSurat.trim()})` : ''}
                    {' · '}
                    pelaksana: {formData.petugas.trim() || operator.nama}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {jenisSuratChoice === 'Surat Lainnya' && (
                  <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Nama Jenis Surat Lainnya:
                        </label>
                        <input
                          type="text"
                          placeholder="Misal: Surat Keterangan / Dispensasi..."
                          value={customJenisSurat}
                          onChange={(e) => setCustomJenisSurat(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-indigo-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-medium text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Penerima Surat (Atas Nama):
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Zubaidi, S.Ag."
                          value={formData.penerimaSurat}
                          onChange={(e) => setFormData(prev => ({ ...prev, penerimaSurat: e.target.value }))}
                          className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-900"
                        />
                      </div>
                    </div>
                    {renderLetterNumberAndDateFields('indigo')}
                  </div>
                )}

                {/* KLASIFIKASI KEDINASAN: TUGAS POKOK (TUPOKSI) VS TUGAS TAMBAHAN */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <span>Klasifikasi Tugas Kedinasan:</span>
                      <span className="text-[10.5px] text-slate-500 font-normal hidden sm:inline">(Sinkron otomatis ke Rekapitulasi Laporan Bulanan Bagian III)</span>
                    </label>
                    <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                      formData.taskType === 'pokok' ? 'bg-blue-600 text-white' : 'bg-amber-600 text-white'
                    }`}>
                      {formData.taskType === 'pokok' ? '⭐ Tugas Pokok (Tupoksi)' : '📌 Tugas Tambahan'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, taskType: 'pokok' }))}
                      onFocus={() => setFormData(prev => ({ ...prev, taskType: 'pokok' }))}
                      className={`flex items-center justify-center gap-2 p-2 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                        formData.taskType === 'pokok'
                          ? 'bg-blue-50 border-blue-500 text-blue-900 ring-2 ring-blue-500/20 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Target className="w-4 h-4 text-blue-600" />
                      <span>Tugas Pokok (Tupoksi)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, taskType: 'tambahan' }))}
                      onFocus={() => setFormData(prev => ({ ...prev, taskType: 'tambahan' }))}
                      className={`flex items-center justify-center gap-2 p-2 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                        formData.taskType === 'tambahan'
                          ? 'bg-amber-50 border-amber-500 text-amber-900 ring-2 ring-amber-500/20 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <BookmarkCheck className="w-4 h-4 text-amber-600" />
                      <span>Tugas Tambahan / Insidental</span>
                    </button>
                  </div>

                  {/* Quick picker filtered strictly by selected classification */}
                  {officialTupoksiChoices.length > 0 && (
                    <div className="pt-2 border-t border-slate-200">
                      <p className="text-[10.5px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                        <span>
                          {formData.taskType === 'pokok'
                            ? '📋 Pilih cepat dari daftar butir resmi Tugas Pokok:'
                            : '📋 Pilih cepat dari daftar butir resmi Tugas Tambahan:'}
                        </span>
                      </p>
                      <select
                        key={`tupoksi-picker-${formData.taskType}`}
                        onChange={(e) => {
                          const text = e.target.value;
                          if (!text) return;
                          handlePickFromTupoksi(text, formData.taskType);
                          e.target.value = '';
                        }}
                        defaultValue=""
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                      >
                        <option value="" disabled>
                          {formData.taskType === 'pokok'
                            ? '-- Klik untuk memilih butir tugas pokok --'
                            : '-- Klik untuk memilih butir tugas tambahan --'}
                        </option>
                        {officialTupoksiChoices.map((item, idx) => (
                          <option key={`${formData.taskType}-${idx}`} value={item}>
                            {idx + 1}. {item}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Nama Pelaksana / Pembuat Surat Tugas & Judul Kegiatan */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Nama Pelaksana / Pembuat Surat:
                      </label>
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, petugas: operator.nama }))}
                        className="text-[10px] font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        Akun Aktif
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Ketik nama pelaksana atau pembuat surat..."
                      value={formData.petugas}
                      onChange={(e) => setFormData(prev => ({ ...prev, petugas: e.target.value }))}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-semibold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Judul Kegiatan Tugas Harian:
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ketik judul kegiatan tugas harian..."
                      value={formData.title}
                      onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-semibold text-slate-900"
                    />
                  </div>
                </div>

                {/* Uraian Rincian Pekerjaan (disembunyikan khusus layanan Perpustakaan) */}
                {role !== 'PERPUS' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700">
                        Uraian Rincian Pekerjaan / Langkah Pelaksanaan:
                      </label>
                      <button
                        type="button"
                        onClick={handleAiGenerateDescription}
                        disabled={isGeneratingAiDescription}
                        className="text-[11px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-95 disabled:opacity-50"
                        title="Uraian rincian pekerjaan diisi otomatis oleh kecerdasan AI menyesuaikan judul kegiatan tugas harian"
                      >
                        {isGeneratingAiDescription ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                            <span>Menuliskan rincian...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                            <span>✨ Tulis Rincian Otomatis (AI)</span>
                          </>
                        )}
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      required
                      placeholder="Jelaskan langkah kerja, alat/sistem yang digunakan, dan hasil kerja yang dicapai..."
                      value={formData.description}
                      onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                      className="w-full p-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 leading-relaxed text-slate-800"
                    />
                  </div>
                )}

                {/* Lokasi & Volume Unit (tanpa pilihan cepat) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Lokasi / Titik Pelaksanaan (Tempat Kerja):
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ketik lokasi di tempat kerja..."
                      value={formData.location}
                      onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                      className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Capaian Volume / Satuan Hasil:
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Misal: 1 berkas dinas, 4 berkas ASN, 8 bilik toilet"
                      value={formData.volumeUnit}
                      onChange={(e) => setFormData(prev => ({ ...prev, volumeUnit: e.target.value }))}
                      className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Waktu & Status */}
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Mulai</label>
                      <input
                        type="time"
                        value={formData.timeStart}
                        onChange={(e) => setFormData(prev => ({ ...prev, timeStart: e.target.value }))}
                        className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Selesai</label>
                      <input
                        type="time"
                        value={formData.timeEnd}
                        onChange={(e) => setFormData(prev => ({ ...prev, timeEnd: e.target.value }))}
                        className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Status Pekerjaan</label>
                      <select
                        value={formData.status}
                        onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value as any }))}
                        className="w-full px-1.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg font-semibold text-slate-900"
                      >
                        <option value="selesai">Selesai 100%</option>
                        <option value="dalam_proses">Dalam Proses</option>
                        <option value="perlu_tindak_lanjut">Tindak Lanjut</option>
                      </select>
                    </div>
                  </div>

                  {!editingTask && computedTargetDates.length > 1 && (
                    <div className="p-2.5 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 font-bold text-indigo-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={randomizeMultiDateTime}
                            onChange={(e) => setRandomizeMultiDateTime(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-indigo-600"
                          />
                          <span>Acak Jam Otomatis per Tanggal (Terlihat Normal)</span>
                        </label>
                        {randomizeMultiDateTime && (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={multiDateRandomMode}
                              onChange={(e) => setMultiDateRandomMode(e.target.value as TimeRandomMode)}
                              className="px-2 py-0.5 bg-white border border-indigo-200 rounded text-[11px] font-semibold text-slate-700"
                            >
                              <option value="around">Sekitar Jam (± mnt)</option>
                              <option value="within">Di Dalam Rentang Jam</option>
                            </select>
                            <select
                              value={multiDateJitter}
                              onChange={(e) => setMultiDateJitter(Number(e.target.value))}
                              className="px-2 py-0.5 bg-white border border-indigo-200 rounded text-[11px] font-bold text-indigo-700"
                            >
                              <option value={5}>± 5 mnt</option>
                              <option value={8}>± 8 mnt</option>
                              <option value={10}>± 10 mnt</option>
                              <option value={15}>± 15 mnt</option>
                            </select>
                          </div>
                        )}
                      </div>
                      {randomizeMultiDateTime && formData.timeStart && formData.timeEnd && (
                        <p className="text-[10.5px] text-indigo-800 font-mono">
                          Contoh variasi:{' '}
                          {previewRandomizedTimes(
                            formData.timeStart,
                            formData.timeEnd,
                            `${role}-${formData.title}`,
                            multiDateJitter,
                            multiDateRandomMode,
                            3
                          )
                            .map((s) => `${s.startStr}–${s.endStr}`)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* FOTO BUKTI DOKUMENTASI & PENGAMBILAN DENGAN HP */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <label className="block text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-blue-600" />
                      <span>Foto Bukti Dokumentasi Kegiatan (Kamera HP / Berkas):</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={applyWatermark}
                        onChange={(e) => setApplyWatermark(e.target.checked)}
                        className="rounded text-blue-600"
                      />
                      <span>Sertakan Cap Watermark Kedinasan</span>
                    </label>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Ambil foto langsung dengan kamera HP di lapangan, atau pilih foto dari galeri/berkas. Cap geotag &amp; waktu resmi akan otomatis disematkan.
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-xs">
                      <Camera className="w-3.5 h-3.5" />
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Ambil Foto Kamera HP</span>
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={startLiveCamera}
                      className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-500 active:scale-95 text-white rounded-lg text-xs font-semibold transition-all shadow-xs"
                      title="Buka kamera di layar langsung"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Buka Kamera Layar</span>
                    </button>

                    <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-medium transition-colors shadow-2xs">
                      <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                      <span>Pilih dari Galeri</span>
                      <input
                        ref={galleryInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>

                    {formData.photoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          const curUrl = formData.photoUrl;
                          if (curUrl && tempUploadedUrlsRef.current.has(curUrl)) {
                            tempUploadedUrlsRef.current.delete(curUrl);
                            void deleteSupabaseFiles([curUrl]);
                          }
                          setPhotoUploadError(null);
                          setFormData(prev => ({ ...prev, photoUrl: '' }));
                        }}
                        className="flex items-center gap-1 px-2.5 py-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Hapus Foto</span>
                      </button>
                    )}
                  </div>

                  {isUploadingPhoto && (
                    <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-2 text-xs font-semibold text-blue-900">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                      <span>Mengompresi gambar (maks 1000px WebP/JPEG) &amp; mengunggah ke Supabase Storage...</span>
                    </div>
                  )}

                  {photoUploadError && (
                    <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-lg flex items-start gap-2 text-xs font-semibold text-rose-800">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p>{photoUploadError}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPhotoUploadError(null)}
                        className="text-rose-500 hover:text-rose-800 px-1 font-bold cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  )}

                  {formData.photoUrl && (
                    <div className="mt-2 p-2 bg-white border border-slate-300 rounded-lg flex items-center justify-between gap-3 shadow-2xs">
                      <div className="flex items-center gap-3">
                        <div
                          onClick={() => setIsPhotoZoomed(true)}
                          className="relative cursor-pointer group rounded overflow-hidden border border-slate-200 shrink-0"
                        >
                          <img
                            src={formData.photoUrl}
                            alt="Bukti Dokumentasi"
                            className="h-16 w-24 object-cover group-hover:opacity-90 transition-opacity"
                          />
                          <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                            <ZoomIn className="w-4 h-4" />
                          </div>
                        </div>

                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Foto Bukti Dokumentasi Terlampir</span>
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {formData.photoUrl.startsWith('http')
                              ? 'Tersimpan aman di Supabase Storage (siops-attachments).'
                              : 'Tersimpan dan siap dicetak dalam lampiran laporan kinerja kedinasan.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => setIsPhotoZoomed(true)}
                            className="text-[11px] font-semibold text-blue-600 hover:underline mt-0.5 inline-block cursor-pointer"
                          >
                            Klik untuk memperbesar foto
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Catatan Lapangan / Keterangan Bebas */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Keterangan / Catatan Tugas (Otomatis Masuk Lapor Bulanan):
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Nomor surat, catatan lapangan, atau keterangan tambahan lainnya"
                    value={formData.notes}
                    onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </>
            )}

        </form>
      </FullScreenFormModal>

      {/* LIVE CAMERA VIEWFINDER MODAL */}
      {isLiveCameraOpen && typeof document !== 'undefined' && createPortal(
        <div className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden max-w-lg w-full text-white shadow-2xl">
            <div className="p-3.5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">Kamera Langsung Pengambilan Bukti</span>
              </div>
              <button
                type="button"
                onClick={stopLiveCamera}
                className="p-1 rounded text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative bg-black aspect-4/3 flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-8 border border-white/30 rounded-xl pointer-events-none flex flex-col justify-between p-2">
                <span className="text-[10px] text-white/70 bg-black/40 px-2 py-0.5 rounded self-start">
                  Arahkan ke objek pekerjaan
                </span>
                <span className="text-[10px] text-white/70 bg-black/40 px-2 py-0.5 rounded self-end">
                  {formData.location || 'Sekolah'}
                </span>
              </div>
            </div>

            <div className="p-4 bg-slate-950 flex items-center justify-between">
              <button
                type="button"
                onClick={stopLiveCamera}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={captureLivePhoto}
                className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold rounded-full shadow-lg transition-transform"
              >
                <Camera className="w-4 h-4" />
                <span>Jepret Foto Sekarang</span>
              </button>

              <div className="w-12" />
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* PHOTO ZOOM POPUP MODAL */}
      {isPhotoZoomed && formData.photoUrl && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => setIsPhotoZoomed(false)}
          className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 cursor-pointer"
        >
          <div className="relative max-w-2xl max-h-[85vh] bg-slate-900 rounded-xl overflow-hidden shadow-2xl border border-slate-700">
            <button
              type="button"
              onClick={() => setIsPhotoZoomed(false)}
              className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-black text-white rounded-full transition-colors z-10"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={formData.photoUrl}
              alt="Bukti Dokumentasi Full"
              className="w-full h-auto max-h-[80vh] object-contain"
            />
            <div className="p-3 bg-slate-950 text-white text-xs flex items-center justify-between">
              <span className="font-semibold">{formData.title}</span>
              <span className="text-slate-400 font-mono text-[11px]">{formData.date}</span>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
