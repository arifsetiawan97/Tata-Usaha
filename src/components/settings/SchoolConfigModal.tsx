import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { KopBorderStyle, RoleType, SchoolConfig, SchoolOfficer } from '../../types';
import { KopSurat } from '../common/KopSurat';
import { FullScreenFormModal } from '../common/FullScreenFormModal';
import { KOP_BORDER_OPTIONS, extractBaseLetterhead, getUserIsolationKey } from '../../utils/letterheadHelper';
import { formatOfficialNameWithDegree, formatOfficialNipOrPppk } from '../../utils/formatters';
import { uploadFileToSupabase, deleteSupabaseFiles } from '../../services/supabaseStorageService';
import {
  X,
  Save,
  Building,
  UserCheck,
  Image as ImageIcon,
  Upload,
  Download,
  RotateCcw,
  ShieldCheck,
  PenTool,
  Eye,
  CheckCircle2,
  Sliders,
  Loader2,
  AlertCircle
} from 'lucide-react';

interface SchoolConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SchoolConfigModal: React.FC<SchoolConfigModalProps> = ({ isOpen, onClose }) => {
  const {
    schoolConfig,
    effectiveSchoolConfig,
    hasCustomLetterhead,
    hasCustomSignature,
    updateSchoolConfig,
    saveUserLetterhead,
    resetUserLetterhead,
    saveUserSignature,
    resetUserSignature,
    exportBackupJson,
    restoreFromBackupJson,
    currentRole,
    currentUser
  } = useApp();

  const activeOperatorRole: RoleType = currentUser?.role || currentRole || 'TU';

  const [kopForm, setKopForm] = useState({
    pemerintahDaerah: effectiveSchoolConfig.pemerintahDaerah || '',
    dinasPendidikan: effectiveSchoolConfig.dinasPendidikan || '',
    namaSekolah: effectiveSchoolConfig.namaSekolah || '',
    npsn: effectiveSchoolConfig.npsn || '',
    nss: effectiveSchoolConfig.nss || '',
    alamat: effectiveSchoolConfig.alamat || '',
    desaKecamatan: effectiveSchoolConfig.desaKecamatan || '',
    kabupatenKota: effectiveSchoolConfig.kabupatenKota || '',
    provinsi: effectiveSchoolConfig.provinsi || '',
    kodePos: effectiveSchoolConfig.kodePos || '',
    telepon: effectiveSchoolConfig.telepon || '',
    email: effectiveSchoolConfig.email || '',
    website: effectiveSchoolConfig.website || '',
    logoKabupatenUrl: effectiveSchoolConfig.logoKabupatenUrl || '',
    logoSekolahUrl: effectiveSchoolConfig.logoSekolahUrl || '',
    logoKopKiri: effectiveSchoolConfig.logoKopKiri || effectiveSchoolConfig.logoKabupatenUrl || '',
    logoKopKanan: effectiveSchoolConfig.logoKopKanan || effectiveSchoolConfig.logoSekolahUrl || '',
    kopBorderStyle: (effectiveSchoolConfig.kopBorderStyle || 'double_thick') as KopBorderStyle
  });

  const [kepsekForm, setKepsekForm] = useState<SchoolOfficer>(
    effectiveSchoolConfig.kepalaSekolah || {
      nama: '',
      nip: '',
      jabatan: 'Kepala Satuan Pendidikan',
      signatureType: 'script',
      signatureData: ''
    }
  );

  const [wakasekForm, setWakasekForm] = useState<SchoolOfficer>(
    effectiveSchoolConfig.wakilKepalaSekolah || {
      nama: '',
      nip: '',
      jabatan: 'Wakil Kepala Sekolah',
      signatureType: 'script',
      signatureData: ''
    }
  );

  const [operatorForm, setOperatorForm] = useState<SchoolOfficer>(
    effectiveSchoolConfig.operatorProfiles?.[activeOperatorRole] || {
      nama: currentUser?.namaLengkap || '',
      nip: '',
      jabatan: 'Petugas Layanan Operasional',
      signatureType: 'script',
      signatureData: ''
    }
  );

  const [stempelForm, setStempelForm] = useState({
    stempelEnabled: Boolean(effectiveSchoolConfig.stempelEnabled),
    customStempelUrl: effectiveSchoolConfig.customStempelUrl || '',
    stempelTextLine1: effectiveSchoolConfig.stempelTextLine1 || '',
    stempelTextLine2: effectiveSchoolConfig.stempelTextLine2 || ''
  });

  const [logoAplikasiUrl, setLogoAplikasiUrl] = useState(
    effectiveSchoolConfig.logoAplikasiUrl || schoolConfig.logoAplikasiUrl || ''
  );
  const [activeTab, setActiveTab] = useState<'kop' | 'pengesahan' | 'aplikasi' | 'backup'>('kop');
  const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [restoreFeedback, setRestoreFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const wasOpenKeyRef = useRef<string | null>(null);
  const tempUploadedUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen) {
      wasOpenKeyRef.current = null;
      return;
    }
    const openKey = `${getUserIsolationKey(currentUser) || 'anon'}:${activeOperatorRole}`;
    if (wasOpenKeyRef.current === openKey) {
      return;
    }
    wasOpenKeyRef.current = openKey;

    setKopForm({
      pemerintahDaerah: effectiveSchoolConfig.pemerintahDaerah || '',
      dinasPendidikan: effectiveSchoolConfig.dinasPendidikan || '',
      namaSekolah: effectiveSchoolConfig.namaSekolah || '',
      npsn: effectiveSchoolConfig.npsn || '',
      nss: effectiveSchoolConfig.nss || '',
      alamat: effectiveSchoolConfig.alamat || '',
      desaKecamatan: effectiveSchoolConfig.desaKecamatan || '',
      kabupatenKota: effectiveSchoolConfig.kabupatenKota || '',
      provinsi: effectiveSchoolConfig.provinsi || '',
      kodePos: effectiveSchoolConfig.kodePos || '',
      telepon: effectiveSchoolConfig.telepon || '',
      email: effectiveSchoolConfig.email || '',
      website: effectiveSchoolConfig.website || '',
      logoKabupatenUrl: effectiveSchoolConfig.logoKabupatenUrl || '',
      logoSekolahUrl: effectiveSchoolConfig.logoSekolahUrl || '',
      logoKopKiri: effectiveSchoolConfig.logoKopKiri || effectiveSchoolConfig.logoKabupatenUrl || '',
      logoKopKanan: effectiveSchoolConfig.logoKopKanan || effectiveSchoolConfig.logoSekolahUrl || '',
      kopBorderStyle: (effectiveSchoolConfig.kopBorderStyle || 'double_thick') as KopBorderStyle
    });
    setKepsekForm({
      ...(effectiveSchoolConfig.kepalaSekolah || {
        nama: '',
        nip: '',
        jabatan: 'Kepala Satuan Pendidikan',
        signatureType: 'script',
        signatureData: ''
      })
    });
    setWakasekForm({
      ...(effectiveSchoolConfig.wakilKepalaSekolah || {
        nama: '',
        nip: '',
        jabatan: 'Wakil Kepala Sekolah',
        signatureType: 'script',
        signatureData: ''
      })
    });
    setOperatorForm({
      ...(effectiveSchoolConfig.operatorProfiles?.[activeOperatorRole] || {
        nama: currentUser?.namaLengkap || '',
        nip: '',
        jabatan:
          activeOperatorRole === 'TU'
            ? 'Operator Tata Usaha'
            : activeOperatorRole === 'PENJAGA'
              ? 'Penjaga Sekolah'
              : activeOperatorRole === 'SERVICE'
                ? 'Petugas Layanan Kebersihan'
                : activeOperatorRole === 'PERPUS'
                  ? 'Pengelola Perpustakaan'
                  : 'Laboran IPA',
        signatureType: 'script',
        signatureData: ''
      })
    });
    setStempelForm({
      stempelEnabled: Boolean(effectiveSchoolConfig.stempelEnabled),
      customStempelUrl: effectiveSchoolConfig.customStempelUrl || '',
      stempelTextLine1: effectiveSchoolConfig.stempelTextLine1 || '',
      stempelTextLine2: effectiveSchoolConfig.stempelTextLine2 || ''
    });
    setLogoAplikasiUrl(effectiveSchoolConfig.logoAplikasiUrl || schoolConfig.logoAplikasiUrl || '');
    setSaveFeedback(null);
    setRestoreFeedback(null);
    tempUploadedUrlsRef.current.clear();
  }, [isOpen, effectiveSchoolConfig, schoolConfig.logoAplikasiUrl, activeOperatorRole, currentUser]);

  const previewKopConfig: SchoolConfig = useMemo(
    () => ({
      ...effectiveSchoolConfig,
      ...kopForm
    }),
    [effectiveSchoolConfig, kopForm]
  );

  if (!isOpen) return null;

  const showTempFeedback = (text: string, ok = true) => {
    setSaveFeedback({ ok, text });
    setTimeout(() => setSaveFeedback(null), 4000);
  };

  const cleanupTempLogoUrls = (keepUrls: string[]) => {
    const keep = new Set(keepUrls.filter(Boolean));
    const toDelete = Array.from(tempUploadedUrlsRef.current).filter((u) => !keep.has(u));
    if (toDelete.length > 0) {
      void deleteSupabaseFiles(toDelete);
    }
    tempUploadedUrlsRef.current.clear();
  };

  const handleCloseModal = () => {
    cleanupTempLogoUrls([]);
    onClose();
  };

  const handleSaveKopMandiri = () => {
    saveUserLetterhead(kopForm);
    cleanupTempLogoUrls([
      kopForm.logoKabupatenUrl,
      kopForm.logoSekolahUrl,
      kopForm.logoKopKiri,
      kopForm.logoKopKanan,
      logoAplikasiUrl
    ]);
    showTempFeedback(
      currentUser
        ? `Kop surat pribadi akun @${currentUser.username} tersimpan permanen tanpa memengaruhi pengguna lain.`
        : 'Pengaturan kop surat tersimpan permanen.'
    );
  };

  const handleResetKopMandiri = () => {
    resetUserLetterhead();
    const baseKop = extractBaseLetterhead(schoolConfig);
    setKopForm({
      pemerintahDaerah: baseKop.pemerintahDaerah || '',
      dinasPendidikan: baseKop.dinasPendidikan || '',
      namaSekolah: baseKop.namaSekolah || '',
      npsn: baseKop.npsn || '',
      nss: baseKop.nss || '',
      alamat: baseKop.alamat || '',
      desaKecamatan: baseKop.desaKecamatan || '',
      kabupatenKota: baseKop.kabupatenKota || '',
      provinsi: baseKop.provinsi || '',
      kodePos: baseKop.kodePos || '',
      telepon: baseKop.telepon || '',
      email: baseKop.email || '',
      website: baseKop.website || '',
      logoKabupatenUrl: baseKop.logoKabupatenUrl || '',
      logoSekolahUrl: baseKop.logoSekolahUrl || '',
      logoKopKiri: baseKop.logoKopKiri || baseKop.logoKabupatenUrl || '',
      logoKopKanan: baseKop.logoKopKanan || baseKop.logoSekolahUrl || '',
      kopBorderStyle: (baseKop.kopBorderStyle || 'double_thick') as KopBorderStyle
    });
    showTempFeedback('Kop surat akun Anda dikembalikan permanen ke Template Bawaan Sistem.');
  };

  const handleSavePengesahanMandiri = () => {
    saveUserSignature({
      kepalaSekolah: kepsekForm,
      wakilKepalaSekolah: wakasekForm,
      operatorProfile: operatorForm,
      stempelEnabled: stempelForm.stempelEnabled,
      customStempelUrl: stempelForm.customStempelUrl,
      stempelTextLine1: stempelForm.stempelTextLine1,
      stempelTextLine2: stempelForm.stempelTextLine2
    });
    cleanupTempLogoUrls([
      kopForm.logoKabupatenUrl,
      kopForm.logoSekolahUrl,
      kopForm.logoKopKiri,
      kopForm.logoKopKanan,
      logoAplikasiUrl,
      kepsekForm.signatureImage || '',
      wakasekForm.signatureImage || '',
      operatorForm.signatureImage || '',
      stempelForm.customStempelUrl || ''
    ]);
    showTempFeedback(
      currentUser
        ? `Lembar pengesahan, tanda tangan, & stempel transparan akun @${currentUser.username} tersimpan permanen.`
        : 'Lembar pengesahan, tanda tangan, & stempel transparan tersimpan permanen.'
    );
  };

  const handleResetPengesahanMandiri = () => {
    resetUserSignature();
    setKepsekForm({ ...schoolConfig.kepalaSekolah });
    setWakasekForm({
      ...(schoolConfig.wakilKepalaSekolah || {
        nama: '',
        nip: '',
        jabatan: 'Wakil Kepala Sekolah',
        signatureType: 'script',
        signatureData: ''
      })
    });
    setOperatorForm({
      ...(schoolConfig.operatorProfiles?.[activeOperatorRole] || {
        nama: currentUser?.namaLengkap || '',
        nip: '',
        jabatan: 'Petugas Layanan Operasional',
        signatureType: 'script',
        signatureData: ''
      })
    });
    setStempelForm({
      stempelEnabled: Boolean(schoolConfig.stempelEnabled),
      customStempelUrl: schoolConfig.customStempelUrl || '',
      stempelTextLine1: schoolConfig.stempelTextLine1 || '',
      stempelTextLine2: schoolConfig.stempelTextLine2 || ''
    });
    showTempFeedback('Lembar pengesahan akun Anda dikembalikan permanen ke Template Bawaan Sistem.');
  };

  const handleSaveLogoAplikasi = () => {
    updateSchoolConfig({ logoAplikasiUrl });
    cleanupTempLogoUrls([
      kopForm.logoKabupatenUrl,
      kopForm.logoSekolahUrl,
      kopForm.logoKopKiri,
      kopForm.logoKopKanan,
      logoAplikasiUrl,
      kepsekForm.signatureImage || '',
      wakasekForm.signatureImage || '',
      operatorForm.signatureImage || '',
      stempelForm.customStempelUrl || ''
    ]);
    showTempFeedback(
      currentUser
        ? `Logo aplikasi untuk akun @${currentUser.username} tersimpan permanen.`
        : 'Logo aplikasi berhasil diperbarui permanen.'
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingLogo) return;
    if (activeTab === 'kop') {
      saveUserLetterhead(kopForm);
    } else if (activeTab === 'pengesahan') {
      saveUserSignature({
        kepalaSekolah: kepsekForm,
        wakilKepalaSekolah: wakasekForm,
        operatorProfile: operatorForm,
        stempelEnabled: stempelForm.stempelEnabled,
        customStempelUrl: stempelForm.customStempelUrl,
        stempelTextLine1: stempelForm.stempelTextLine1,
        stempelTextLine2: stempelForm.stempelTextLine2
      });
    } else if (activeTab === 'aplikasi') {
      updateSchoolConfig({ logoAplikasiUrl });
    }
    cleanupTempLogoUrls([
      kopForm.logoKabupatenUrl,
      kopForm.logoSekolahUrl,
      kopForm.logoKopKiri,
      kopForm.logoKopKanan,
      logoAplikasiUrl,
      kepsekForm.signatureImage || '',
      wakasekForm.signatureImage || '',
      operatorForm.signatureImage || '',
      stempelForm.customStempelUrl || ''
    ]);
    onClose();
  };

  const handleUploadLogoKiri = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'profil-sekolah', {
        preserveTransparency: true,
        maxWidth: 1000,
        quality: 0.75
      });
      if (!uploaded.ok || !uploaded.url) {
        showTempFeedback(
          uploaded.error || 'Gagal mengunggah logo kiri ke Supabase Storage. Data teks kop surat Anda tetap aman.',
          false
        );
        return;
      }
      const prevUrl = kopForm.logoKopKiri || kopForm.logoKabupatenUrl;
      const uploadedUrl = uploaded.url;
      tempUploadedUrlsRef.current.add(uploadedUrl);
      if (prevUrl && prevUrl !== uploadedUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
        tempUploadedUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      setKopForm((prev) => ({ ...prev, logoKabupatenUrl: uploadedUrl, logoKopKiri: uploadedUrl }));
      showTempFeedback('Logo kiri berhasil diunggah ke Supabase Storage. Klik Simpan untuk menerapkan.');
    } catch (err: any) {
      showTempFeedback(
        err?.message || 'Gagal mengunggah logo kiri ke Supabase Storage. Data teks kop surat Anda tetap aman.',
        false
      );
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleUploadLogoKanan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'profil-sekolah', {
        preserveTransparency: true,
        maxWidth: 1000,
        quality: 0.75
      });
      if (!uploaded.ok || !uploaded.url) {
        showTempFeedback(
          uploaded.error || 'Gagal mengunggah logo kanan ke Supabase Storage. Data teks kop surat Anda tetap aman.',
          false
        );
        return;
      }
      const prevUrl = kopForm.logoKopKanan || kopForm.logoSekolahUrl;
      const uploadedUrl = uploaded.url;
      tempUploadedUrlsRef.current.add(uploadedUrl);
      if (prevUrl && prevUrl !== uploadedUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
        tempUploadedUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      setKopForm((prev) => ({ ...prev, logoSekolahUrl: uploadedUrl, logoKopKanan: uploadedUrl }));
      showTempFeedback('Logo kanan berhasil diunggah ke Supabase Storage. Klik Simpan untuk menerapkan.');
    } catch (err: any) {
      showTempFeedback(
        err?.message || 'Gagal mengunggah logo kanan ke Supabase Storage. Data teks kop surat Anda tetap aman.',
        false
      );
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleUploadLogoAplikasi = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'profil-sekolah', {
        preserveTransparency: true,
        maxWidth: 1000,
        quality: 0.75
      });
      if (!uploaded.ok || !uploaded.url) {
        showTempFeedback(
          uploaded.error || 'Gagal mengunggah logo aplikasi ke Supabase Storage. Pengaturan lain tetap aman.',
          false
        );
        return;
      }
      const prevUrl = logoAplikasiUrl;
      const uploadedUrl = uploaded.url;
      tempUploadedUrlsRef.current.add(uploadedUrl);
      if (prevUrl && prevUrl !== uploadedUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
        tempUploadedUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      setLogoAplikasiUrl(uploadedUrl);
      showTempFeedback('Logo aplikasi berhasil diunggah ke Supabase Storage. Klik Simpan untuk menerapkan.');
    } catch (err: any) {
      showTempFeedback(
        err?.message || 'Gagal mengunggah logo aplikasi ke Supabase Storage. Pengaturan lain tetap aman.',
        false
      );
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleUploadOfficerSignature = async (
    target: 'kepsek' | 'wakasek' | 'operator',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'profil-sekolah', {
        transparentInkMode: 'signature',
        forcePng: true,
        preserveTransparency: true,
        maxWidth: 800,
        maxHeight: 340
      });
      if (!uploaded.ok || !uploaded.url) {
        showTempFeedback(
          uploaded.error || 'Gagal memproses & mengunggah tanda tangan transparan ke Supabase Storage.',
          false
        );
        return;
      }
      const uploadedUrl = uploaded.url;
      tempUploadedUrlsRef.current.add(uploadedUrl);
      const prevUrl =
        target === 'kepsek'
          ? kepsekForm.signatureImage
          : target === 'wakasek'
            ? wakasekForm.signatureImage
            : operatorForm.signatureImage;
      if (prevUrl && prevUrl !== uploadedUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
        tempUploadedUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      if (target === 'kepsek') {
        setKepsekForm((prev) => ({ ...prev, signatureImage: uploadedUrl }));
      } else if (target === 'wakasek') {
        setWakasekForm((prev) => ({ ...prev, signatureImage: uploadedUrl }));
      } else {
        setOperatorForm((prev) => ({ ...prev, signatureImage: uploadedUrl }));
      }
      showTempFeedback(
        'Latar putih/abu-abu pada tanda tangan dihapus otomatis & kontras tinta dipertajam (PNG Transparan). Klik Simpan untuk menerapkan.'
      );
    } catch (err: any) {
      showTempFeedback(
        err?.message || 'Gagal memproses tanda tangan transparan. Data formulir Anda tetap aman.',
        false
      );
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleUploadStempel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'profil-sekolah', {
        transparentInkMode: 'stamp',
        forcePng: true,
        preserveTransparency: true,
        maxWidth: 520,
        maxHeight: 520
      });
      if (!uploaded.ok || !uploaded.url) {
        showTempFeedback(
          uploaded.error || 'Gagal memproses & mengunggah stempel transparan ke Supabase Storage.',
          false
        );
        return;
      }
      const uploadedUrl = uploaded.url;
      tempUploadedUrlsRef.current.add(uploadedUrl);
      const prevUrl = stempelForm.customStempelUrl;
      if (prevUrl && prevUrl !== uploadedUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
        tempUploadedUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      setStempelForm((prev) => ({
        ...prev,
        customStempelUrl: uploadedUrl,
        stempelEnabled: true
      }));
      showTempFeedback(
        'Latar stempel otomatis dijadikan transparan & warna tinta dipertajam (PNG Transparan). Klik Simpan untuk menerapkan.'
      );
    } catch (err: any) {
      showTempFeedback(
        err?.message || 'Gagal memproses stempel transparan. Data formulir Anda tetap aman.',
        false
      );
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const json = JSON.parse(event.target?.result as string);
          const ok = restoreFromBackupJson(json);
          if (ok) {
            setRestoreFeedback({ ok: true, text: 'Data cadangan berhasil dipulihkan!' });
            setTimeout(() => onClose(), 800);
          } else {
            setRestoreFeedback({ ok: false, text: 'Format berkas tidak sesuai.' });
          }
        } catch {
          setRestoreFeedback({ ok: false, text: 'Gagal membaca berkas JSON.' });
        }
      };
      reader.readAsText(file);
    }
  };

  const roleLabel =
    activeOperatorRole === 'TU'
      ? 'Operator Tata Usaha'
      : activeOperatorRole === 'PENJAGA'
        ? 'Petugas Penjaga Sekolah'
        : activeOperatorRole === 'SERVICE'
          ? 'Petugas Layanan Kebersihan (Service)'
          : activeOperatorRole === 'PERPUS'
            ? 'Pengelola Perpustakaan Sekolah'
            : 'Laboran / Pengelola Lab IPA';

  const previewPlaceDate = `${kopForm.kabupatenKota || kopForm.desaKecamatan || 'Teluk'}, ${new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })}`;

  return (
    <FullScreenFormModal
      isOpen={isOpen}
      onClose={handleCloseModal}
      title="Manajemen Kop Surat & Lembar Pengesahan Mandiri"
      subtitle={
        currentUser
          ? `Terisolasi khusus untuk akun @${currentUser.username} (${currentUser.namaLengkap}) · Perubahan tidak menimpa pengguna lain`
          : 'Konfigurasi identitas kop surat, garis pembatas, dan lembar pengesahan tanda tangan'
      }
      headerClassName="bg-slate-900 text-white border-b border-slate-800"
      icon={
        <div className="w-9 h-9 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-200">
          <Building className="w-4 h-4" />
        </div>
      }
      headerExtra={
        <div className="flex border-b border-slate-200 px-4 sm:px-6 lg:px-8 pt-2 gap-3 text-xs overflow-x-auto whitespace-nowrap bg-white">
          <button
            type="button"
            onClick={() => setActiveTab('kop')}
            className={`pb-2.5 px-2 font-semibold transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'kop'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            <span>Kop Surat Mandiri</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pengesahan')}
            className={`pb-2.5 px-2 font-semibold transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'pengesahan'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Lembar Pengesahan (Tanda Tangan)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('aplikasi')}
            className={`pb-2.5 px-2 font-semibold transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'aplikasi'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Logo Aplikasi</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`pb-2.5 px-2 font-semibold transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'backup'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Cadangkan Data</span>
          </button>
        </div>
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Pengaturan kop surat &amp; pengesahan otomatis berlaku pada seluruh dokumen cetak &amp; unduhan.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleCloseModal}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              Tutup
            </button>
            {activeTab !== 'backup' && (
              <button
                type="submit"
                form="school-config-fullscreen-form"
                disabled={isUploadingLogo}
                className="flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer shadow-sm"
              >
                <Save className="w-4 h-4" />
                <span>{isUploadingLogo ? 'Mengunggah Logo...' : 'Simpan & Tutup'}</span>
              </button>
            )}
          </div>
        </div>
      }
    >
      <form id="school-config-fullscreen-form" onSubmit={handleSubmit} className="w-full space-y-4 text-xs">
          {saveFeedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                saveFeedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {saveFeedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              )}
              <span>{saveFeedback.text}</span>
            </div>
          )}

          {/* TAB 1: KOP SURAT MANDIRI (MULTI-TENANT ISOLATED) */}
          {activeTab === 'kop' && (
            <div className="space-y-4">
              {/* Isolation Banner & Status */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                  <div className="text-[11px] text-slate-700 leading-snug">
                    <span className="font-semibold text-slate-900 block">
                      {hasCustomLetterhead
                        ? 'Mode Aktif: Kop Surat Pribadi (Tersimpan Eksklusif untuk Akun Anda)'
                        : 'Mode Aktif: Template Bawaan Sistem (Siap Diedit Menjadi Milik Instansi Anda)'}
                    </span>
                    <span>
                      Perubahan atau reset kop surat hanya berlaku pada akun Anda dan tidak menimpa kop surat milik pengguna lain.
                    </span>
                  </div>
                </div>
                {hasCustomLetterhead && currentUser && (
                  <button
                    type="button"
                    onClick={handleResetKopMandiri}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Kembalikan ke Bawaan</span>
                  </button>
                )}
              </div>

              {/* Logo Kiri & Kanan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-between space-y-2">
                  <div>
                    <span className="text-[11px] font-bold text-slate-800 block">Logo Kiri Kop Surat</span>
                    <span className="text-[10px] text-slate-500 block">
                      Lambang Pemerintah Daerah / Kementerian / Instansi
                    </span>
                  </div>
                  <div className="h-16 flex items-center justify-center bg-white border border-dashed border-slate-300 rounded p-1">
                    {(kopForm.logoKopKiri || kopForm.logoKabupatenUrl) ? (
                      <img
                        src={kopForm.logoKopKiri || kopForm.logoKabupatenUrl}
                        alt="Logo Kiri"
                        className="max-h-14 max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-400">Lambang Pemda Bawaan</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className={`flex-1 cursor-pointer flex items-center justify-center gap-1 px-2 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 rounded text-[11px] font-semibold ${isUploadingLogo ? 'opacity-60 cursor-wait' : ''}`}>
                      {isUploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : <Upload className="w-3.5 h-3.5 text-blue-600" />}
                      <span>{isUploadingLogo ? 'Mengunggah...' : 'Unggah Logo Kiri'}</span>
                      <input type="file" accept="image/jpeg,image/png,image/jpg,image/webp" disabled={isUploadingLogo} onChange={handleUploadLogoKiri} className="hidden" />
                    </label>
                    {(kopForm.logoKopKiri || kopForm.logoKabupatenUrl) && (
                      <button
                        type="button"
                        onClick={() => setKopForm((prev) => ({ ...prev, logoKabupatenUrl: '', logoKopKiri: '' }))}
                        className="px-2.5 py-1.5 text-rose-600 hover:bg-rose-50 rounded text-[11px] font-semibold border border-rose-200 cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-between space-y-2">
                  <div>
                    <span className="text-[11px] font-bold text-slate-800 block">Logo Kanan Kop Surat</span>
                    <span className="text-[10px] text-slate-500 block">
                      Logo Sekolah / Tut Wuri Handayani / Unit Kerja
                    </span>
                  </div>
                  <div className="h-16 flex items-center justify-center bg-white border border-dashed border-slate-300 rounded p-1">
                    {(kopForm.logoKopKanan || kopForm.logoSekolahUrl) ? (
                      <img
                        src={kopForm.logoKopKanan || kopForm.logoSekolahUrl}
                        alt="Logo Kanan"
                        className="max-h-14 max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-400">Tut Wuri Bawaan</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className={`flex-1 cursor-pointer flex items-center justify-center gap-1 px-2 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 rounded text-[11px] font-semibold ${isUploadingLogo ? 'opacity-60 cursor-wait' : ''}`}>
                      {isUploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : <Upload className="w-3.5 h-3.5 text-blue-600" />}
                      <span>{isUploadingLogo ? 'Mengunggah...' : 'Unggah Logo Kanan'}</span>
                      <input type="file" accept="image/jpeg,image/png,image/jpg,image/webp" disabled={isUploadingLogo} onChange={handleUploadLogoKanan} className="hidden" />
                    </label>
                    {(kopForm.logoKopKanan || kopForm.logoSekolahUrl) && (
                      <button
                        type="button"
                        onClick={() => setKopForm((prev) => ({ ...prev, logoSekolahUrl: '', logoKopKanan: '' }))}
                        className="px-2.5 py-1.5 text-rose-600 hover:bg-rose-50 rounded text-[11px] font-semibold border border-rose-200 cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Instansi / Kementerian / Dinas / Satuan Pendidikan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Instansi Induk / Kementerian / Pemda (Baris 1)
                  </label>
                  <input
                    type="text"
                    value={kopForm.pemerintahDaerah}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, pemerintahDaerah: e.target.value }))}
                    placeholder="Contoh: PEMERINTAH KABUPATEN BATANG HARI"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Dinas / Direktorat / Unit Induk (Baris 2)
                  </label>
                  <input
                    type="text"
                    value={kopForm.dinasPendidikan}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, dinasPendidikan: e.target.value }))}
                    placeholder="Contoh: DINAS PENDIDIKAN DAN KEBUDAYAAN"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Satuan Pendidikan / Instansi (Baris 3)
                  </label>
                  <input
                    type="text"
                    required
                    value={kopForm.namaSekolah}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, namaSekolah: e.target.value }))}
                    placeholder="Contoh: SMP NEGERI SATU ATAP TELUK"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500 font-semibold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">NPSN</label>
                    <input
                      type="text"
                      value={kopForm.npsn}
                      onChange={(e) => setKopForm((prev) => ({ ...prev, npsn: e.target.value }))}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">NSS</label>
                    <input
                      type="text"
                      value={kopForm.nss}
                      onChange={(e) => setKopForm((prev) => ({ ...prev, nss: e.target.value }))}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Alamat */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Alamat Jalan Lengkap</label>
                <input
                  type="text"
                  value={kopForm.alamat}
                  onChange={(e) => setKopForm((prev) => ({ ...prev, alamat: e.target.value }))}
                  placeholder="Contoh: Jl. Lintas Jambi - Muara Bulian KM. 45"
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Desa / Kecamatan</label>
                  <input
                    type="text"
                    value={kopForm.desaKecamatan}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, desaKecamatan: e.target.value }))}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kabupaten / Kota</label>
                  <input
                    type="text"
                    value={kopForm.kabupatenKota}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, kabupatenKota: e.target.value }))}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700">Provinsi (Opsional)</label>
                    {kopForm.provinsi.trim() && (
                      <button
                        type="button"
                        onClick={() => setKopForm((prev) => ({ ...prev, provinsi: '' }))}
                        className="text-[10px] text-rose-600 hover:underline cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={kopForm.provinsi}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, provinsi: e.target.value }))}
                    placeholder="Opsional..."
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kode Pos</label>
                  <input
                    type="text"
                    value={kopForm.kodePos}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, kodePos: e.target.value }))}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                  />
                </div>
              </div>

              {/* Kontak */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Telepon</label>
                  <input
                    type="text"
                    value={kopForm.telepon}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, telepon: e.target.value }))}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pos-el / Email</label>
                  <input
                    type="text"
                    value={kopForm.email}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, email: e.target.value }))}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Laman / Website</label>
                  <input
                    type="text"
                    value={kopForm.website}
                    onChange={(e) => setKopForm((prev) => ({ ...prev, website: e.target.value }))}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                  />
                </div>
              </div>

              {/* Jenis Garis Pembatas */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 text-[11px]">
                  <Sliders className="w-3.5 h-3.5 text-blue-600" />
                  <span>Jenis Garis Pembatas Kop Surat</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {KOP_BORDER_OPTIONS.map((opt) => {
                    const selected = kopForm.kopBorderStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setKopForm((prev) => ({ ...prev, kopBorderStyle: opt.id }))}
                        className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                          selected
                            ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-500/30'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-[11px] font-semibold text-slate-900">{opt.label}</div>
                        <div className="mt-2 mb-1">
                          {opt.id === 'double_thick' && (
                            <>
                              <div className="h-[3px] bg-slate-900 w-full" />
                              <div className="h-[1px] bg-slate-800 w-full mt-[2px]" />
                            </>
                          )}
                          {opt.id === 'double' && (
                            <>
                              <div className="h-[2px] bg-slate-900 w-full" />
                              <div className="h-[2px] bg-slate-800 w-full mt-[2px]" />
                            </>
                          )}
                          {opt.id === 'solid_thick' && <div className="h-[3px] bg-slate-900 w-full" />}
                          {opt.id === 'solid_thin' && <div className="h-[1.5px] bg-slate-800 w-full" />}
                          {opt.id === 'dashed' && <div className="border-b-2 border-dashed border-slate-900 w-full" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* LIVE PREVIEW KOP SURAT */}
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                    <span>Live Preview Kop Surat (Sebelum Disimpan)</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveKopMandiri}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan Kop Surat Saya</span>
                  </button>
                </div>
                <div className="p-3 bg-white border border-slate-300 rounded-lg overflow-x-auto">
                  <KopSurat config={previewKopConfig} />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LEMBAR PENGESAHAN TANDA TANGAN MANDIRI (MULTI-TENANT ISOLATED) */}
          {activeTab === 'pengesahan' && (
            <div className="space-y-4">
              {/* Isolation Banner */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                  <div className="text-[11px] text-slate-700 leading-snug">
                    <span className="font-semibold text-slate-900 block">
                      {hasCustomSignature
                        ? 'Mode Aktif: Lembar Pengesahan Pribadi (Terisolasi untuk Akun Anda)'
                        : 'Mode Aktif: Template Bawaan Sistem (Siap Diedit Sesuai Petugas & Pimpinan Anda)'}
                    </span>
                    <span>
                      Data pimpinan &amp; petugas (NIP/NIPPK) pada tab ini hanya berlaku untuk akun Anda dan tidak mengubah akun pengguna lain.
                    </span>
                  </div>
                </div>
                {hasCustomSignature && currentUser && (
                  <button
                    type="button"
                    onClick={handleResetPengesahanMandiri}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Kembalikan ke Bawaan</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {/* Peringkat 1 (Kiri): Pimpinan Tertinggi / Kepala Sekolah */}
                <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5">
                  <h4 className="font-bold text-slate-900">1. Kiri (Kepala Sekolah / Tertinggi)</h4>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Jabatan Penandatangan</label>
                    <input
                      type="text"
                      value={kepsekForm.jabatan || 'Kepala Satuan Pendidikan'}
                      onChange={(e) => setKepsekForm((prev) => ({ ...prev, jabatan: e.target.value }))}
                      placeholder="Contoh: Kepala Sekolah"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Nama Lengkap &amp; Gelar</label>
                    <input
                      type="text"
                      value={kepsekForm.nama}
                      onChange={(e) => setKepsekForm((prev) => ({ ...prev, nama: e.target.value }))}
                      placeholder="Kosongkan jika titik-titik"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">NIP Kepala Sekolah</label>
                    <input
                      type="text"
                      value={kepsekForm.nip}
                      onChange={(e) => setKepsekForm((prev) => ({ ...prev, nip: e.target.value }))}
                      placeholder="Contoh: 19740510 199802 1 003"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div className="pt-1 border-t border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">TTD Kepala Sekolah (Auto PNG Transparan)</span>
                      {kepsekForm.signatureImage && (
                        <button
                          type="button"
                          onClick={() => setKepsekForm((prev) => ({ ...prev, signatureImage: '' }))}
                          className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus TTD
                        </button>
                      )}
                    </div>
                    <div className="h-16 flex items-center justify-center rounded border border-dashed border-slate-300 bg-[conic-gradient(#f1f5f9_90deg,#ffffff_90deg_180deg,#f1f5f9_180deg_270deg,#ffffff_270deg)] bg-[length:12px_12px] p-1">
                      {kepsekForm.signatureImage ? (
                        <img
                          src={kepsekForm.signatureImage}
                          alt="TTD Kepala Sekolah"
                          className="max-h-14 max-w-full object-contain pointer-events-none"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">Belum ada TTD digital (opsional)</span>
                      )}
                    </div>
                    <label className={`cursor-pointer flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 rounded text-[11px] font-semibold ${isUploadingLogo ? 'opacity-60 cursor-wait' : ''}`}>
                      {isUploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : <Upload className="w-3.5 h-3.5 text-blue-600" />}
                      <span>{isUploadingLogo ? 'Memproses PNG...' : 'Unggah TTD (Hapus Latar Otomatis)'}</span>
                      <input type="file" accept="image/jpeg,image/png,image/jpg,image/webp" disabled={isUploadingLogo} onChange={(e) => handleUploadOfficerSignature('kepsek', e)} className="hidden" />
                    </label>
                  </div>
                </div>

                {/* Peringkat 2 (Tengah / Kanan): Wakil Kepala Sekolah (Opsional) */}
                <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5">
                  <h4 className="font-bold text-slate-900">2. Wakil Kepala Sekolah (Opsional)</h4>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Jabatan Wakil</label>
                    <input
                      type="text"
                      value={wakasekForm.jabatan || 'Wakil Kepala Sekolah'}
                      onChange={(e) => setWakasekForm((prev) => ({ ...prev, jabatan: e.target.value }))}
                      placeholder="Wakil Kepala Sekolah"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Nama Wakil Kepsek &amp; Gelar</label>
                    <input
                      type="text"
                      value={wakasekForm.nama}
                      onChange={(e) => setWakasekForm((prev) => ({ ...prev, nama: e.target.value }))}
                      placeholder="Kosongkan jika tidak dipakai"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">NIP / NIPPK Wakil Kepsek</label>
                    <input
                      type="text"
                      value={wakasekForm.nip}
                      onChange={(e) => setWakasekForm((prev) => ({ ...prev, nip: e.target.value }))}
                      placeholder="Nomor NIP / NIPPK"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div className="pt-1 border-t border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">TTD Wakil Kepsek (Auto PNG Transparan)</span>
                      {wakasekForm.signatureImage && (
                        <button
                          type="button"
                          onClick={() => setWakasekForm((prev) => ({ ...prev, signatureImage: '' }))}
                          className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus TTD
                        </button>
                      )}
                    </div>
                    <div className="h-16 flex items-center justify-center rounded border border-dashed border-slate-300 bg-[conic-gradient(#f1f5f9_90deg,#ffffff_90deg_180deg,#f1f5f9_180deg_270deg,#ffffff_270deg)] bg-[length:12px_12px] p-1">
                      {wakasekForm.signatureImage ? (
                        <img
                          src={wakasekForm.signatureImage}
                          alt="TTD Wakil Kepala Sekolah"
                          className="max-h-14 max-w-full object-contain pointer-events-none"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">Belum ada TTD digital (opsional)</span>
                      )}
                    </div>
                    <label className={`cursor-pointer flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 rounded text-[11px] font-semibold ${isUploadingLogo ? 'opacity-60 cursor-wait' : ''}`}>
                      {isUploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : <Upload className="w-3.5 h-3.5 text-blue-600" />}
                      <span>{isUploadingLogo ? 'Memproses PNG...' : 'Unggah TTD (Hapus Latar Otomatis)'}</span>
                      <input type="file" accept="image/jpeg,image/png,image/jpg,image/webp" disabled={isUploadingLogo} onChange={(e) => handleUploadOfficerSignature('wakasek', e)} className="hidden" />
                    </label>
                  </div>
                </div>

                {/* Peringkat Terakhir (Kanan): Operator / Petugas Bersangkutan Saja */}
                <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-blue-600" />
                      <span>3. Kanan ({roleLabel})</span>
                    </h4>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Jabatan Petugas</label>
                    <input
                      type="text"
                      value={operatorForm.jabatan || roleLabel}
                      onChange={(e) => setOperatorForm((prev) => ({ ...prev, jabatan: e.target.value }))}
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Nama Petugas &amp; Gelar</label>
                    <input
                      type="text"
                      value={operatorForm.nama}
                      onChange={(e) => setOperatorForm((prev) => ({ ...prev, nama: e.target.value }))}
                      placeholder="Nama petugas bersangkutan"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">NIP atau NIPPK</label>
                    <input
                      type="text"
                      value={operatorForm.nip}
                      onChange={(e) => setOperatorForm((prev) => ({ ...prev, nip: e.target.value }))}
                      placeholder="Nomor NIP / NIPPK"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div className="pt-1 border-t border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">TTD Petugas (Auto PNG Transparan)</span>
                      {operatorForm.signatureImage && (
                        <button
                          type="button"
                          onClick={() => setOperatorForm((prev) => ({ ...prev, signatureImage: '' }))}
                          className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus TTD
                        </button>
                      )}
                    </div>
                    <div className="h-16 flex items-center justify-center rounded border border-dashed border-slate-300 bg-[conic-gradient(#f1f5f9_90deg,#ffffff_90deg_180deg,#f1f5f9_180deg_270deg,#ffffff_270deg)] bg-[length:12px_12px] p-1">
                      {operatorForm.signatureImage ? (
                        <img
                          src={operatorForm.signatureImage}
                          alt="TTD Petugas"
                          className="max-h-14 max-w-full object-contain pointer-events-none"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">Belum ada TTD digital (opsional)</span>
                      )}
                    </div>
                    <label className={`cursor-pointer flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 rounded text-[11px] font-semibold ${isUploadingLogo ? 'opacity-60 cursor-wait' : ''}`}>
                      {isUploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : <Upload className="w-3.5 h-3.5 text-blue-600" />}
                      <span>{isUploadingLogo ? 'Memproses PNG...' : 'Unggah TTD (Hapus Latar Otomatis)'}</span>
                      <input type="file" accept="image/jpeg,image/png,image/jpg,image/webp" disabled={isUploadingLogo} onChange={(e) => handleUploadOfficerSignature('operator', e)} className="hidden" />
                    </label>
                  </div>
                </div>
              </div>

              {/* STEMPEL RESMI SEKOLAH (PNG TRANSPARAN OTOMATIS) */}
              <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-20 h-20 shrink-0 flex items-center justify-center rounded-lg border border-dashed border-slate-300 bg-[conic-gradient(#f1f5f9_90deg,#ffffff_90deg_180deg,#f1f5f9_180deg_270deg,#ffffff_270deg)] bg-[length:12px_12px] p-1">
                    {stempelForm.customStempelUrl ? (
                      <img
                        src={stempelForm.customStempelUrl}
                        alt="Stempel Transparan"
                        className="max-h-18 max-w-18 object-contain pointer-events-none"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-400 text-center leading-tight">Belum ada stempel</span>
                    )}
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-slate-900">Stempel Resmi Satuan Pendidikan (PNG Transparan)</h4>
                    <p className="text-[11px] text-slate-600 leading-snug max-w-xl">
                      Foto/scan stempel berlatar putih atau abu-abu terang akan otomatis dibersihkan menjadi PNG transparan dan dipertajam kontras tintanya agar tidak menutupi teks dokumen PDF atau cetak langsung.
                    </p>
                    <label className="inline-flex items-center gap-2 pt-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={stempelForm.stempelEnabled}
                        onChange={(e) => setStempelForm((prev) => ({ ...prev, stempelEnabled: e.target.checked }))}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-[11px] font-semibold text-slate-800">
                        Tampilkan overlay stempel di bagian pengesahan cetak &amp; PDF
                      </span>
                    </label>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className={`cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-semibold ${isUploadingLogo ? 'opacity-60 cursor-wait' : ''}`}>
                    {isUploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : <Upload className="w-3.5 h-3.5 text-blue-600" />}
                    <span>{isUploadingLogo ? 'Memproses PNG...' : 'Unggah Stempel'}</span>
                    <input type="file" accept="image/jpeg,image/png,image/jpg,image/webp" disabled={isUploadingLogo} onChange={handleUploadStempel} className="hidden" />
                  </label>
                  {stempelForm.customStempelUrl && (
                    <button
                      type="button"
                      onClick={() => setStempelForm((prev) => ({ ...prev, customStempelUrl: '', stempelEnabled: false }))}
                      className="px-2.5 py-1.5 text-rose-600 hover:bg-rose-50 rounded-lg text-[11px] font-semibold border border-rose-200 cursor-pointer"
                    >
                      Hapus Stempel
                    </button>
                  )}
                </div>
              </div>

              {/* LIVE PREVIEW LEMBAR PENGESAHAN (TERTINGGI KIRI -> TERENDAH KANAN) */}
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                    <span>Live Preview Urutan Resmi (Tertinggi Kiri → Terendah Kanan)</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleSavePengesahanMandiri}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan Pengesahan Saya</span>
                  </button>
                </div>

                <div className="p-5 bg-white border border-slate-300 rounded-lg font-serif text-slate-900">
                  <div className={`grid ${wakasekForm.nama.trim() ? 'grid-cols-3' : 'grid-cols-2'} gap-5 text-center text-xs`}>
                    <div className="flex flex-col items-center relative">
                      <div className="text-slate-600">Mengetahui / Mengesahkan,</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {kepsekForm.jabatan || 'Kepala Sekolah'}
                      </div>
                      <div className="relative w-full h-16 flex items-center justify-center my-1">
                        {stempelForm.stempelEnabled && stempelForm.customStempelUrl && (
                          <img
                            src={stempelForm.customStempelUrl}
                            alt="Stempel Sekolah"
                            className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 w-20 h-20 object-contain pointer-events-none select-none mix-blend-multiply opacity-90 z-10"
                          />
                        )}
                        {kepsekForm.signatureImage && (
                          <img
                            src={kepsekForm.signatureImage}
                            alt="TTD Kepala Sekolah"
                            className="max-h-14 max-w-[160px] object-contain pointer-events-none select-none mix-blend-multiply"
                          />
                        )}
                      </div>
                      <div className="font-bold underline">
                        {kepsekForm.nama.trim()
                          ? formatOfficialNameWithDegree(kepsekForm.nama)
                          : '( .................................................. )'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-700 mt-0.5">
                        {kepsekForm.nip.trim()
                          ? formatOfficialNipOrPppk(kepsekForm.nip, { defaultPrefix: 'NIP.' })
                          : 'NIP. .................................................'}
                      </div>
                    </div>

                    {wakasekForm.nama.trim() && (
                      <div className="flex flex-col items-center">
                        <div className="text-slate-600">Wakil Kepala Sekolah,</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {wakasekForm.jabatan || 'Wakil Kepala Sekolah'}
                        </div>
                        <div className="relative w-full h-16 flex items-center justify-center my-1">
                          {wakasekForm.signatureImage && (
                            <img
                              src={wakasekForm.signatureImage}
                              alt="TTD Wakil Kepala Sekolah"
                              className="max-h-14 max-w-[160px] object-contain pointer-events-none select-none mix-blend-multiply"
                            />
                          )}
                        </div>
                        <div className="font-bold underline">
                          {formatOfficialNameWithDegree(wakasekForm.nama)}
                        </div>
                        <div className="text-[11px] font-mono text-slate-700 mt-0.5">
                          {wakasekForm.nip.trim()
                            ? formatOfficialNipOrPppk(wakasekForm.nip, { defaultPrefix: 'NIP.' })
                            : 'NIP. .................................................'}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col items-center">
                      <div className="text-slate-600">{previewPlaceDate}</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {operatorForm.jabatan || roleLabel}
                      </div>
                      <div className="relative w-full h-16 flex items-center justify-center my-1">
                        {operatorForm.signatureImage && (
                          <img
                            src={operatorForm.signatureImage}
                            alt="TTD Petugas"
                            className="max-h-14 max-w-[160px] object-contain pointer-events-none select-none mix-blend-multiply"
                          />
                        )}
                      </div>
                      <div className="font-bold underline">
                        {operatorForm.nama.trim()
                          ? formatOfficialNameWithDegree(operatorForm.nama)
                          : '( .................................................. )'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-700 mt-0.5">
                        {operatorForm.nip.trim()
                          ? formatOfficialNipOrPppk(operatorForm.nip, { defaultPrefix: 'NIP.' })
                          : 'NIP / NIPPK. .................................................'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LOGO APLIKASI */}
          {activeTab === 'aplikasi' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <h4 className="font-bold text-slate-900 text-xs sm:text-sm flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-blue-600" />
                  <span>Logo Aplikasi SI-OPS (Header &amp; Portal Masuk)</span>
                </h4>
                <div className="h-24 flex items-center justify-center bg-white border border-dashed border-slate-300 rounded-lg p-2">
                  {logoAplikasiUrl ? (
                    <img src={logoAplikasiUrl} alt="Logo Aplikasi" className="max-h-20 max-w-full object-contain" />
                  ) : (
                    <span className="text-xs text-slate-400">Menggunakan logo default SI-OPS</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className={`cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold ${isUploadingLogo ? 'opacity-60 cursor-wait' : ''}`}>
                    {isUploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>{isUploadingLogo ? 'Mengunggah...' : 'Unggah Logo Aplikasi (PNG/JPEG)'}</span>
                    <input type="file" accept="image/jpeg,image/png,image/jpg,image/webp" disabled={isUploadingLogo} onChange={handleUploadLogoAplikasi} className="hidden" />
                  </label>
                  {logoAplikasiUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoAplikasiUrl('')}
                      className="px-3 py-1.5 text-rose-600 hover:bg-rose-50 rounded-lg text-xs font-semibold border border-rose-200 cursor-pointer"
                    >
                      Kembalikan Default
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveLogoAplikasi}
                    className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan Logo Aplikasi</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: BACKUP DATA */}
          {activeTab === 'backup' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-900">Cadangkan / Ekspor Data Sekolah</h4>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Unduh seluruh basis data laporan, tugas harian, inventaris, dan konfigurasi ke dalam file cadangan JSON mandiri agar tidak hilang.
                </p>
                <button
                  type="button"
                  onClick={exportBackupJson}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold text-xs transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>Unduh File Cadangan (JSON)</span>
                </button>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-900">Pulihkan Data dari Berkas Cadangan</h4>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Pilih file JSON cadangan yang telah diunduh sebelumnya untuk mengembalikan seluruh catatan tugas dan inventaris.
                </p>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Pilih Berkas Cadangan JSON</span>
                  <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
                </label>
                {restoreFeedback && (
                  <div
                    className={`mt-2 p-2.5 rounded-lg border text-[11px] font-medium ${
                      restoreFeedback.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {restoreFeedback.text}
                  </div>
                )}
              </div>
            </div>
          )}

      </form>
    </FullScreenFormModal>
  );
};
