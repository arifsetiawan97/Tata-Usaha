import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  FileUp,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminLetterFormatTemplate, AdminLetterLayoutMode } from '../../types';
import { storageService } from '../../services/storageService';
import { deleteSupabaseFiles, uploadFileToSupabase } from '../../services/supabaseStorageService';
import {
  DEFAULT_ADMIN_LETTER_TEMPLATES,
  resolveEffectiveLetterTemplates
} from '../../utils/suratResmiHelper';

interface AdminLetterFormatsTabProps {
  onNotice: (ok: boolean, text: string) => void;
  onRefreshDashboard: () => Promise<boolean>;
}

const BUILTIN_IDS = new Set(DEFAULT_ADMIN_LETTER_TEMPLATES.map(t => t.id));
const MAX_UPLOAD_BYTES = 10_000_000; // 10 MB cap in Supabase Storage (siops-attachments)

const TAG_CHIPS = [
  '{{nama_sekolah}}',
  '{{penerima}}',
  '{{pembuat_surat}}',
  '{{perihal}}',
  '{{keterangan}}',
  '{{alamat_tujuan}}',
  '{{banyaknya}}',
  '{{lampiran}}',
  '{{hari_tanggal}}',
  '{{nomor_surat}}',
  '{{kepala_sekolah}}'
];

const LAYOUT_OPTIONS: Array<{ value: AdminLetterLayoutMode; title: string; desc: string }> = [
  {
    value: 'tugas_izin',
    title: 'Format Dasar + Penetapan (Tugas / Izin)',
    desc: 'Menampilkan Dasar, sub-judul terpusat (MENUGASKAN / MEMBERI IZIN), dan baris Kepada / Untuk / Tanggal / Waktu.'
  },
  {
    value: 'pengantar_tabel',
    title: 'Format Surat Pengantar (Tabel Berkas)',
    desc: 'Menampilkan Kepada Yth., kalimat pengantar, tabel resmi 4 kolom (No, Jenis Surat/Berkas, Banyaknya, Keterangan), dan penutup.'
  },
  {
    value: 'naskah_resmi',
    title: 'Format Naskah Resmi (Permohonan / Keterangan / Lainnya)',
    desc: 'Menampilkan Lampiran/Perihal/Tujuan, paragraf pembuka, rincian pokok surat, dan paragraf penutup yang dapat disesuaikan.'
  }
];

export const AdminLetterFormatsTab: React.FC<AdminLetterFormatsTabProps> = ({
  onNotice,
  onRefreshDashboard
}) => {
  const { siteSettings, effectiveSchoolConfig, refreshAccessState } = useApp();

  const [draftTemplates, setDraftTemplates] = useState<AdminLetterFormatTemplate[]>(() =>
    resolveEffectiveLetterTemplates(siteSettings?.officialLetterTemplates)
  );
  const [selectedId, setSelectedId] = useState<string>(() => draftTemplates[0]?.id || 'surat_tugas');
  const [activeTagTarget, setActiveTagTarget] = useState<'introParagraph' | 'closingParagraph' | 'defaultDasar'>(
    'introParagraph'
  );
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [dirty, setDirty] = useState(false);
  const tempUploadedUrlsRef = useRef<Set<string>>(new Set());

  // Sync only when external siteSettings updates and Admin doesn't have unsaved local edits
  useEffect(() => {
    if (!dirty) {
      const synced = resolveEffectiveLetterTemplates(siteSettings?.officialLetterTemplates);
      setDraftTemplates(synced);
      if (!synced.some(t => t.id === selectedId)) {
        setSelectedId(synced[0]?.id || 'surat_tugas');
      }
    }
  }, [siteSettings?.officialLetterTemplates, dirty, selectedId]);

  const activeTemplate = useMemo(
    () => draftTemplates.find(t => t.id === selectedId) || draftTemplates[0],
    [draftTemplates, selectedId]
  );

  const updateActiveTemplate = (patch: Partial<AdminLetterFormatTemplate>) => {
    if (!activeTemplate) return;
    setDirty(true);
    setDraftTemplates(prev =>
      prev.map(item => (item.id === activeTemplate.id ? { ...item, ...patch } : item))
    );
  };

  const handleAddCustomTemplate = () => {
    const customIndex = draftTemplates.filter(t => !BUILTIN_IDS.has(t.id)).length + 1;
    const newId = `surat_kustom_${Date.now().toString(36)}`;
    const newTpl: AdminLetterFormatTemplate = {
      id: newId,
      label: `Surat Khusus ${customIndex}`,
      heading: `SURAT KHUSUS ${customIndex}`,
      nomorPrefix: '421.3',
      layoutMode: 'naskah_resmi',
      introParagraph:
        'Yang bertanda tangan di bawah ini Kepala {{nama_sekolah}} menerangkan bahwa:',
      closingParagraph:
        'Demikian surat resmi ini dibuat agar dapat dipergunakan sebagaimana mestinya.',
      defaultLampiran: '-',
      keteranganLabel: 'Isi / Keterangan Surat',
      jabatanPenandaTangan: 'Kepala sekolah'
    };
    setDirty(true);
    setDraftTemplates(prev => [...prev, newTpl]);
    setSelectedId(newId);
    onNotice(true, `Jenis surat baru "${newTpl.label}" ditambahkan. Sesuaikan format lalu tekan Simpan.`);
  };

  const handleDeleteCustomTemplate = (id: string) => {
    if (BUILTIN_IDS.has(id)) return;
    setDirty(true);
    setDraftTemplates(prev => {
      const next = prev.filter(t => t.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id || 'surat_tugas');
      }
      return next;
    });
  };

  const handleResetActiveBuiltin = () => {
    if (!activeTemplate) return;
    const builtinDef = DEFAULT_ADMIN_LETTER_TEMPLATES.find(d => d.id === activeTemplate.id);
    if (!builtinDef) return;
    setDirty(true);
    setDraftTemplates(prev => prev.map(t => (t.id === activeTemplate.id ? { ...builtinDef } : t)));
    onNotice(true, `Format "${builtinDef.label}" dikembalikan ke standar bawaan (belum disimpan).`);
  };

  const handleResetAllBuiltins = () => {
    setDirty(true);
    setConfirmResetAll(false);
    setDraftTemplates(DEFAULT_ADMIN_LETTER_TEMPLATES.map(d => ({ ...d })));
    setSelectedId('surat_tugas');
    onNotice(true, 'Seluruh jenis surat dipulihkan ke standar bawaan. Tekan Simpan untuk menerapkan.');
  };

  const handleUploadDocxForTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeTemplate) return;
    if (!/\.docx$/i.test(file.name)) {
      onNotice(false, 'Unggah file berformat .docx (Microsoft Word).');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      onNotice(
        false,
        `Ukuran file "${file.name}" melebihi batas 10 MB.`
      );
      return;
    }
    setUploadingAsset(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'profil-sekolah');
      if (!uploaded.ok || !uploaded.url) {
        onNotice(false, uploaded.error || `Gagal mengunggah file Word "${file.name}" ke Supabase Storage. Draft format tetap aman.`);
        return;
      }
      const prevUrl = activeTemplate.docxTemplateBase64;
      const uploadedUrl = uploaded.url;
      tempUploadedUrlsRef.current.add(uploadedUrl);
      if (prevUrl && prevUrl !== uploadedUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
        tempUploadedUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      updateActiveTemplate({
        docxTemplateBase64: uploadedUrl,
        docxTemplateFileName: file.name
      });
      onNotice(true, `File Word "${file.name}" diunggah ke Supabase Storage untuk ${activeTemplate.label}. Jangan lupa klik Simpan.`);
    } catch (err: any) {
      onNotice(false, err?.message || `Gagal mengunggah file Word "${file.name}" ke Supabase Storage. Draft format tetap aman.`);
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleUploadVisualRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeTemplate) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      onNotice(
        false,
        `Ukuran file contoh "${file.name}" melebihi batas 10 MB.`
      );
      return;
    }
    setUploadingAsset(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'profil-sekolah', {
        maxWidth: 1000,
        quality: 0.75
      });
      if (!uploaded.ok || !uploaded.url) {
        onNotice(false, uploaded.error || `Gagal mengunggah contoh referensi "${file.name}" ke Supabase Storage. Draft format tetap aman.`);
        return;
      }
      const prevUrl = activeTemplate.visualRefBase64;
      const uploadedUrl = uploaded.url;
      tempUploadedUrlsRef.current.add(uploadedUrl);
      if (prevUrl && prevUrl !== uploadedUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
        tempUploadedUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      updateActiveTemplate({
        visualRefBase64: uploadedUrl,
        visualRefFileName: file.name,
        visualRefMimeType: uploaded.mimeType || file.type || 'application/pdf'
      });
      onNotice(true, `Contoh referensi "${file.name}" diunggah ke Supabase Storage untuk ${activeTemplate.label}. Klik Simpan untuk menerapkan.`);
    } catch (err: any) {
      onNotice(false, err?.message || `Gagal mengunggah contoh referensi "${file.name}" ke Supabase Storage. Draft format tetap aman.`);
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleInsertTag = (tag: string) => {
    if (!activeTemplate) return;
    const currentText = String(activeTemplate[activeTagTarget] || '');
    const spacer = currentText && !currentText.endsWith(' ') ? ' ' : '';
    updateActiveTemplate({ [activeTagTarget]: `${currentText}${spacer}${tag}` });
  };

  const handleSaveAll = async () => {
    if (saving || uploadingAsset) return;
    setSaving(true);
    try {
      const sanitized = draftTemplates.map(t => ({
        ...t,
        label: t.label.trim() || 'Surat Resmi',
        heading: (t.heading || t.label).trim().toUpperCase(),
        nomorPrefix: (t.nomorPrefix || '421.3').trim()
      }));
      const keepUrls = new Set<string>();
      for (const item of sanitized) {
        if (item.docxTemplateBase64) keepUrls.add(item.docxTemplateBase64);
        if (item.visualRefBase64) keepUrls.add(item.visualRefBase64);
      }
      const res = await storageService.adminUpdateSiteSettings({
        officialLetterTemplates: sanitized
      });
      if (res.ok) {
        const unusedTemps = Array.from(tempUploadedUrlsRef.current).filter(u => !keepUrls.has(u));
        if (unusedTemps.length > 0) {
          void deleteSupabaseFiles(unusedTemps);
        }
        tempUploadedUrlsRef.current.clear();
        setDirty(false);
        await Promise.all([onRefreshDashboard(), refreshAccessState(true)]);
        onNotice(
          true,
          'Format surat resmi Admin berhasil disimpan dan langsung aktif di menu Buat Surat Resmi seluruh layanan.'
        );
      } else {
        onNotice(false, res.error || 'Gagal menyimpan format surat resmi.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (!activeTemplate) return null;

  const isActiveBuiltin = BUILTIN_IDS.has(activeTemplate.id);

  return (
    <div className="space-y-4 text-xs">
      {/* Header Toolbar */}
      <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-400" />
            <span>Format Surat Resmi Pusat (Admin)</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
            Atur jenis surat (Surat Tugas, Izin, Sakit, Pengantar, Permohonan, Lainnya, atau tambah jenis baru) serta unggah format Word (.docx) agar otomatis digunakan oleh seluruh layanan operasional.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {confirmResetAll ? (
            <div className="flex items-center gap-1.5 bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 rounded-xl">
              <span className="text-[11px] text-rose-200 font-semibold">Reset semua ke bawaan?</span>
              <button
                type="button"
                onClick={handleResetAllBuiltins}
                className="px-2 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold text-[11px] cursor-pointer"
              >
                Ya, Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetAll(false)}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetAll(true)}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Pulihkan Bawaan</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveAll}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer shadow"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : dirty ? 'Simpan Perubahan Format*' : 'Simpan Format Surat'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left List of Letter Kinds */}
        <div className="lg:col-span-4 space-y-2.5 bg-slate-800/40 border border-slate-700/80 rounded-2xl p-3.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-700/70">
            <span className="font-bold text-slate-200">
              Daftar Jenis Surat ({draftTemplates.length})
            </span>
            <button
              type="button"
              onClick={handleAddCustomTemplate}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-bold text-[11px] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Jenis Surat</span>
            </button>
          </div>

          <div className="space-y-1.5 max-h-[460px] overflow-y-auto pr-1">
            {draftTemplates.map(tpl => {
              const isSelected = tpl.id === activeTemplate.id;
              const isBuiltin = BUILTIN_IDS.has(tpl.id);
              return (
                <div
                  key={tpl.id}
                  onClick={() => setSelectedId(tpl.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(tpl.id);
                    }
                  }}
                  className={`p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-amber-500/15 border-amber-500/50 text-white'
                      : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate flex items-center gap-1.5">
                      <span>{tpl.label}</span>
                      {tpl.docxTemplateBase64 && (
                        <span title="Punya template Word (.docx)" className="inline-flex shrink-0">
                          <FileCheck2 className="w-3.5 h-3.5 text-emerald-400" />
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-400 truncate mt-0.5">
                      {tpl.heading} · {tpl.layoutMode === 'pengantar_tabel' ? 'Tabel Pengantar' : tpl.layoutMode === 'tugas_izin' ? 'Dasar & Kepada' : 'Naskah Resmi'}
                      {!isBuiltin ? ' · Kustom' : ''}
                    </div>
                  </div>
                  {!isBuiltin && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        handleDeleteCustomTemplate(tpl.id);
                      }}
                      className="p-1.5 text-rose-400 hover:bg-rose-500/20 rounded-lg cursor-pointer shrink-0"
                      title="Hapus jenis surat kustom"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Detail Editor for Selected Letter Template */}
        <div className="lg:col-span-8 space-y-4 bg-slate-800/40 border border-slate-700/80 rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-700/70">
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>Konfigurasi Format: {activeTemplate.label}</span>
                {isActiveBuiltin ? (
                  <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-bold">
                    Bawaan Sistem
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                    Jenis Kustom Admin
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Perubahan di bawah mengatur tampilan pratinjau A4, cetakan langsung, dan file Word (.docx) operator.
              </p>
            </div>
            {isActiveBuiltin && (
              <button
                type="button"
                onClick={handleResetActiveBuiltin}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Jenis Ini</span>
              </button>
            )}
          </div>

          {/* Identity & Layout Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Nama Jenis Surat (Tab Menu)
              </label>
              <input
                type="text"
                value={activeTemplate.label}
                onChange={e => updateActiveTemplate({ label: e.target.value })}
                placeholder="Mis. Surat Pengantar"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Judul Besar di Atas Surat
              </label>
              <input
                type="text"
                value={activeTemplate.heading}
                onChange={e => updateActiveTemplate({ heading: e.target.value })}
                placeholder="Mis. SURAT PENGANTAR"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-bold focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Kode Awal Nomor Surat (Tetap)
              </label>
              <input
                type="text"
                readOnly
                value="421.3"
                className="w-full px-3 py-2 bg-slate-900/70 border border-slate-700 rounded-xl text-slate-300 font-mono font-bold cursor-not-allowed select-none"
              />
              <p className="text-[10px] text-amber-300/90 mt-1">
                Format tetap: 421.3/&nbsp;&nbsp;/SMPN SATU ATAP TELUK/&nbsp;&nbsp;&nbsp;/[TAHUN BERJALAN]
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Ukuran Kertas Bawaan
              </label>
              <select
                value={activeTemplate.defaultPaperSize || 'A4'}
                onChange={e =>
                  updateActiveTemplate({
                    defaultPaperSize: e.target.value === 'F4' ? 'F4' : 'A4'
                  })
                }
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              >
                <option value="A4">Kertas A4 Standar (210 × 297 mm)</option>
                <option value="F4">Kertas F4 Full Folio (215 × 330 mm) — Muat Data Banyak</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Jabatan Penanda Tangan
              </label>
              <input
                type="text"
                value={activeTemplate.jabatanPenandaTangan || ''}
                onChange={e => updateActiveTemplate({ jabatanPenandaTangan: e.target.value })}
                placeholder="Kepala sekolah"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Layout Mode Selector */}
          <div>
            <label className="block font-semibold text-slate-300 mb-1.5">
              Pola Susunan Isi Surat A4
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {LAYOUT_OPTIONS.map(opt => {
                const selected = activeTemplate.layoutMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateActiveTemplate({ layoutMode: opt.value })}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-500/15 border-amber-500 text-white'
                        : 'bg-slate-900/70 border-slate-700/80 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="font-bold text-[11.5px] flex items-center gap-1.5">
                      {selected && <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      <span>{opt.title}</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conditional Format Text Fields */}
          {activeTemplate.layoutMode === 'tugas_izin' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Sub-Judul Baris 1 (di tengah)
                </label>
                <input
                  type="text"
                  value={activeTemplate.subHeadingLine1 || ''}
                  onChange={e => updateActiveTemplate({ subHeadingLine1: e.target.value })}
                  placeholder="KEPALA {{NAMA_SEKOLAH}}"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Sub-Judul Baris 2 (di tengah)
                </label>
                <input
                  type="text"
                  value={activeTemplate.subHeadingLine2 || ''}
                  onChange={e => updateActiveTemplate({ subHeadingLine2: e.target.value })}
                  placeholder="MENUGASKAN: / MEMBERI IZIN:"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-300 mb-1">
                  Teks Bawaan "Dasar"
                </label>
                <textarea
                  rows={2}
                  value={activeTemplate.defaultDasar || ''}
                  onFocus={() => setActiveTagTarget('defaultDasar')}
                  onChange={e => updateActiveTemplate({ defaultDasar: e.target.value })}
                  placeholder="Berdasarkan undangan , Nomor: , Maka:"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Waktu Bawaan
                </label>
                <input
                  type="text"
                  value={activeTemplate.defaultWaktu || ''}
                  onChange={e => updateActiveTemplate({ defaultWaktu: e.target.value })}
                  placeholder="08.00 WIB s/d selesai atau -"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Label Input Utama Operator
                </label>
                <input
                  type="text"
                  value={activeTemplate.keteranganLabel || ''}
                  onChange={e => updateActiveTemplate({ keteranganLabel: e.target.value })}
                  placeholder="Untuk / Judul Tugas"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3 p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Paragraf Pembuka Surat
                </label>
                <textarea
                  rows={2}
                  value={activeTemplate.introParagraph || ''}
                  onFocus={() => setActiveTagTarget('introParagraph')}
                  onChange={e => updateActiveTemplate({ introParagraph: e.target.value })}
                  placeholder="Yang bertanda tangan di bawah ini Kepala {{nama_sekolah}}..."
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Paragraf Penutup Surat
                </label>
                <textarea
                  rows={2}
                  value={activeTemplate.closingParagraph || ''}
                  onFocus={() => setActiveTagTarget('closingParagraph')}
                  onChange={e => updateActiveTemplate({ closingParagraph: e.target.value })}
                  placeholder="Demikian surat ini disampaikan..."
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Label Kolom Isi/Keterangan
                  </label>
                  <input
                    type="text"
                    value={activeTemplate.keteranganLabel || ''}
                    onChange={e => updateActiveTemplate({ keteranganLabel: e.target.value })}
                    placeholder="Isi / Keterangan"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Lampiran Bawaan
                  </label>
                  <input
                    type="text"
                    value={activeTemplate.defaultLampiran || ''}
                    onChange={e => updateActiveTemplate({ defaultLampiran: e.target.value })}
                    placeholder="1 (Satu) Berkas atau -"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Jabatan Penanda Tangan
                  </label>
                  <input
                    type="text"
                    value={activeTemplate.jabatanPenandaTangan || ''}
                    onChange={e => updateActiveTemplate({ jabatanPenandaTangan: e.target.value })}
                    placeholder="Kepala sekolah"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Tag Helper Chips */}
          <div className="p-2.5 rounded-xl bg-slate-900/50 border border-slate-800 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Klik tag otomatis untuk disisipkan ke{' '}
                {activeTagTarget === 'introParagraph'
                  ? 'Paragraf Pembuka'
                  : activeTagTarget === 'closingParagraph'
                  ? 'Paragraf Penutup'
                  : 'Teks Dasar'}
                :
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TAG_CHIPS.map(chip => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleInsertTag(chip)}
                  className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 font-mono text-[10.5px] cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Word (.docx) & PDF Reference Uploads Saved Server-Side */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-700/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-200 flex items-center gap-1.5">
                  <FileUp className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Template Word (.docx) Sekolah</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const { downloadStarterTemplateDocx } = await import('../../utils/suratResmiExport');
                    await downloadStarterTemplateDocx(effectiveSchoolConfig);
                  }}
                  className="text-[10.5px] text-sky-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Contoh .docx</span>
                </button>
              </div>
              <p className="text-[10.5px] text-slate-400 leading-snug">
                {activeTemplate.docxTemplateFileName
                  ? `Terpasang: ${activeTemplate.docxTemplateFileName}`
                  : 'Opsional (maks 10 MB): unggah format Word sekolah Anda ke Supabase Storage untuk dipakai semua operator saat mengunduh .docx.'}
              </p>
              <div className="flex items-center gap-2">
                <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-[11px] cursor-pointer ${uploadingAsset ? 'opacity-60 cursor-wait' : ''}`}>
                  {uploadingAsset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{uploadingAsset ? 'Mengunggah...' : activeTemplate.docxTemplateBase64 ? 'Ganti .docx' : 'Unggah .docx'}</span>
                  <input
                    type="file"
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    disabled={uploadingAsset}
                    onChange={handleUploadDocxForTemplate}
                    className="hidden"
                  />
                </label>
                {activeTemplate.docxTemplateBase64 && (
                  <button
                    type="button"
                    onClick={() => {
                      const prevUrl = activeTemplate.docxTemplateBase64;
                      if (prevUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
                        tempUploadedUrlsRef.current.delete(prevUrl);
                        void deleteSupabaseFiles([prevUrl]);
                      }
                      updateActiveTemplate({
                        docxTemplateBase64: undefined,
                        docxTemplateFileName: undefined
                      });
                    }}
                    className="px-2 py-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 text-[11px] font-semibold cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-700/80 space-y-2">
              <div className="font-bold text-slate-200 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-400" />
                <span>Contoh Visual PDF / Gambar</span>
              </div>
              <p className="text-[10.5px] text-slate-400 leading-snug">
                {activeTemplate.visualRefFileName
                  ? `Terpasang: ${activeTemplate.visualRefFileName}`
                  : 'Opsional (maks 10 MB): unggah contoh PDF atau foto surat resmi (dikompres <=1000px) ke Supabase Storage.'}
              </p>
              <div className="flex items-center gap-2">
                <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-[11px] cursor-pointer ${uploadingAsset ? 'opacity-60 cursor-wait' : ''}`}>
                  {uploadingAsset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{uploadingAsset ? 'Mengunggah...' : activeTemplate.visualRefBase64 ? 'Ganti Contoh' : 'Unggah PDF/Gambar'}</span>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    disabled={uploadingAsset}
                    onChange={handleUploadVisualRef}
                    className="hidden"
                  />
                </label>
                {activeTemplate.visualRefBase64 && (
                  <button
                    type="button"
                    onClick={() => {
                      const prevUrl = activeTemplate.visualRefBase64;
                      if (prevUrl && tempUploadedUrlsRef.current.has(prevUrl)) {
                        tempUploadedUrlsRef.current.delete(prevUrl);
                        void deleteSupabaseFiles([prevUrl]);
                      }
                      updateActiveTemplate({
                        visualRefBase64: undefined,
                        visualRefFileName: undefined,
                        visualRefMimeType: undefined
                      });
                    }}
                    className="px-2 py-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 text-[11px] font-semibold cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
