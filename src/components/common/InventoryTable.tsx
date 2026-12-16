import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { storageService } from '../../services/storageService';
import { deleteSupabaseFiles, uploadFileToSupabase } from '../../services/supabaseStorageService';
import { InventoryItem, RoleType } from '../../types';
import { exportInventoryToCsv, parseInventoryCsv } from '../../data/taskPresets';
import { formatOfficialNameWithDegree, formatOfficialNipOrPppk } from '../../utils/formatters';
import { formatInventoryDateDisplay, MONTH_NAMES } from '../../utils/inventoryStatsHelper';
import { generateInventoryKirWord, downloadWordBlob } from '../../utils/wordExport';
import { generateInventoryKirHtml } from '../../utils/htmlExport';
import { KopSurat } from './KopSurat';
import { FullScreenFormModal } from './FullScreenFormModal';
import { 
  Plus, 
  Edit2, 
  Trash2, 
  PackageCheck, 
  AlertTriangle, 
  AlertCircle, 
  X, 
  Search, 
  Upload, 
  Download, 
  FileSpreadsheet,
  FileText,
  Check,
  Sparkles,
  Printer,
  Bot,
  Calendar,
  Edit3,
  SlidersHorizontal,
  Loader2,
  Image as ImageIcon,
  ZoomIn
} from 'lucide-react';

interface InventoryTableProps {
  role?: RoleType;
  isPrintVersion?: boolean;
  readOnly?: boolean;
  title?: string;
}

export const InventoryTable: React.FC<InventoryTableProps> = ({
  role,
  isPrintVersion = false,
  readOnly = false,
  title
}) => {
  const { inventories, addInventory, updateInventory, deleteInventory, deleteMultipleInventories, importInventories, currentRole, effectiveSchoolConfig: schoolConfig, setIsPrintSettingsOpen } = useApp();
  const effectiveRole = role || currentRole || 'TU';
  const roleTitle = 
    effectiveRole === 'TU' ? 'Tata Usaha' : 
    effectiveRole === 'PENJAGA' ? 'Penjaga Sekolah' : 
    effectiveRole === 'SERVICE' ? 'Layanan Kebersihan (Service)' :
    effectiveRole === 'PERPUS' ? 'Layanan Perpustakaan' : 'Laboratorium IPA';

  const [searchQuery, setSearchQuery] = useState('');
  const [filterKondisi, setFilterKondisi] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [importStatus, setImportStatus] = useState('');
  const [parsedExcelItems, setParsedExcelItems] = useState<Omit<InventoryItem, 'id'>[]>([]);
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [excelFileName, setExcelFileName] = useState('');

  // Bulk Selection States
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);

  // AI Sarpras Audit State
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [aiAuditResult, setAiAuditResult] = useState<{
    conditionSummary: string;
    readinessScore: number;
    priorityAction: string;
    recommendations: string[];
    isAi?: boolean;
  } | null>(null);
  const [showAiAuditModal, setShowAiAuditModal] = useState(false);

  const handleRunAiAudit = async () => {
    setIsAnalyzingAi(true);
    try {
      const res = await storageService.callGemini('analyze-inventory', {
        role: effectiveRole,
        inventories: inventories.filter(i => i.role === effectiveRole),
        schoolConfig
      });
      const data = res.data;
      if (res.ok && data && data.data) {
        setAiAuditResult({ ...data.data, isAi: data.isAi });
        setShowAiAuditModal(true);
      }
    } catch (err) {
      console.error('Error running AI sarpras audit:', err);
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  const [isKirPrintModalOpen, setIsKirPrintModalOpen] = useState(false);

  const defaultKirPlaceDate = `${[schoolConfig.kabupatenKota, schoolConfig.desaKecamatan].filter(Boolean)[0] || 'Sekolah'}, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const [kirManualDate, setKirManualDate] = useState<string>(defaultKirPlaceDate);
  const [hasCustomKirDate, setHasCustomKirDate] = useState<boolean>(false);
  const [isEditingKirDate, setIsEditingKirDate] = useState<boolean>(false);
  const [isEditingKirDateInline, setIsEditingKirDateInline] = useState<boolean>(false);
  const [tempKirDate, setTempKirDate] = useState<string>(defaultKirPlaceDate);

  useEffect(() => {
    if (!hasCustomKirDate) {
      setKirManualDate(defaultKirPlaceDate);
    }
  }, [defaultKirPlaceDate, hasCustomKirDate]);

  const handleDirectPrintKir = () => {
    setIsKirPrintModalOpen(true);
  };

  const getTodayIso = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // Form state
  const [formData, setFormData] = useState<Omit<InventoryItem, 'id' | 'role'>>({
    kodeBarang: '',
    namaBarang: '',
    merkModel: '',
    kategori: '',
    jumlah: 1,
    satuan: 'Unit',
    kondisi: 'Baik',
    lokasiPenyimpanan: '',
    tanggalPengadaan: getTodayIso(),
    bulanPengadaan: new Date().getMonth() + 1,
    tahunPengadaan: new Date().getFullYear(),
    keterangan: '',
    photoUrl: ''
  });
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState<string | null>(null);
  const [zoomedPhotoUrl, setZoomedPhotoUrl] = useState<string | null>(null);
  const tempPhotoUrlsRef = useRef<Set<string>>(new Set());

  const isMatchingRole = (r?: string) => (r || '').trim().toUpperCase() === effectiveRole.trim().toUpperCase();

  const roleInventories = inventories.filter(item => {
    if (!isMatchingRole(item.role)) return false;
    if (filterKondisi !== 'all' && item.kondisi !== filterKondisi) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        item.namaBarang.toLowerCase().includes(q) ||
        item.kodeBarang.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q) ||
        item.lokasiPenyimpanan.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const countBaik = inventories.filter(i => isMatchingRole(i.role) && i.kondisi === 'Baik').length;
  const countRusakRingan = inventories.filter(i => isMatchingRole(i.role) && i.kondisi === 'Rusak Ringan').length;
  const countRusakBerat = inventories.filter(i => isMatchingRole(i.role) && i.kondisi === 'Rusak Berat').length;
  const totalBarang = inventories.filter(i => isMatchingRole(i.role)).length;

  const handleOpenAdd = () => {
    const now = new Date();
    setEditingItem(null);
    setPhotoUploadError(null);
    tempPhotoUrlsRef.current.clear();
    setFormData({
      kodeBarang: `INV-${effectiveRole}-${String(totalBarang + 1).padStart(2, '0')}`,
      namaBarang: '',
      merkModel: '',
      kategori: effectiveRole === 'TU' ? 'Peralatan TIK & Kantor' : effectiveRole === 'PENJAGA' ? 'Alat Keamanan & Perbaikan' : effectiveRole === 'PERPUS' ? 'Peralatan Perpustakaan' : effectiveRole === 'LAB_IPA' ? 'Alat Laboratorium IPA' : 'Alat Kebersihan',
      jumlah: 1,
      satuan: 'Unit',
      kondisi: 'Baik',
      lokasiPenyimpanan: '',
      tanggalPengadaan: getTodayIso(),
      bulanPengadaan: now.getMonth() + 1,
      tahunPengadaan: now.getFullYear(),
      keterangan: '',
      photoUrl: ''
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: InventoryItem) => {
    let derivedMonth = item.bulanPengadaan;
    if (!derivedMonth && item.tanggalPengadaan) {
      const m = String(item.tanggalPengadaan).match(/^\d{4}-(\d{1,2})-/);
      if (m) derivedMonth = parseInt(m[1], 10);
    }
    setEditingItem(item);
    setPhotoUploadError(null);
    tempPhotoUrlsRef.current.clear();
    setFormData({
      kodeBarang: item.kodeBarang,
      namaBarang: item.namaBarang,
      merkModel: item.merkModel,
      kategori: item.kategori,
      jumlah: item.jumlah,
      satuan: item.satuan,
      kondisi: item.kondisi,
      lokasiPenyimpanan: item.lokasiPenyimpanan,
      tanggalPengadaan: item.tanggalPengadaan || '',
      bulanPengadaan: derivedMonth,
      tahunPengadaan: item.tahunPengadaan,
      keterangan: item.keterangan,
      photoUrl: item.photoUrl || ''
    });
    setIsModalOpen(true);
  };

  const handleCloseInventoryModal = () => {
    if (tempPhotoUrlsRef.current.size > 0) {
      void deleteSupabaseFiles(Array.from(tempPhotoUrlsRef.current));
      tempPhotoUrlsRef.current.clear();
    }
    setPhotoUploadError(null);
    setIsModalOpen(false);
  };

  const handleInventoryPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoUploadError(null);
    setIsUploadingPhoto(true);
    try {
      const uploaded = await uploadFileToSupabase(file, 'sarpras', {
        maxWidth: 1000,
        quality: 0.75
      });
      if (!uploaded.ok || !uploaded.url) {
        setPhotoUploadError(
          uploaded.error ||
            'Gagal mengunggah foto bukti sarpras ke Supabase Storage. Data formulir tetap aman dan tidak hilang.'
        );
        return;
      }
      const prevUrl = formData.photoUrl;
      tempPhotoUrlsRef.current.add(uploaded.url);
      if (prevUrl && prevUrl !== uploaded.url && tempPhotoUrlsRef.current.has(prevUrl)) {
        tempPhotoUrlsRef.current.delete(prevUrl);
        void deleteSupabaseFiles([prevUrl]);
      }
      setFormData(prev => ({ ...prev, photoUrl: uploaded.url }));
    } catch (err: any) {
      setPhotoUploadError(
        err?.message ||
          'Gagal mengunggah foto bukti sarpras ke Supabase Storage. Data formulir tetap aman dan tidak hilang.'
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleRemoveInventoryPhoto = () => {
    const prevUrl = formData.photoUrl;
    if (prevUrl && tempPhotoUrlsRef.current.has(prevUrl)) {
      tempPhotoUrlsRef.current.delete(prevUrl);
      void deleteSupabaseFiles([prevUrl]);
    }
    setPhotoUploadError(null);
    setFormData(prev => ({ ...prev, photoUrl: '' }));
  };

  const handleFullDateChange = (dateStr: string) => {
    if (!dateStr) {
      setFormData(prev => ({ ...prev, tanggalPengadaan: '' }));
      return;
    }
    const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      setFormData(prev => ({
        ...prev,
        tanggalPengadaan: dateStr,
        tahunPengadaan: parseInt(m[1], 10),
        bulanPengadaan: parseInt(m[2], 10)
      }));
    } else {
      setFormData(prev => ({ ...prev, tanggalPengadaan: dateStr }));
    }
  };

  const handleDatePartChange = (part: 'day' | 'month' | 'year', rawVal: string) => {
    setFormData(prev => {
      const match = String(prev.tanggalPengadaan || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const curYear = prev.tahunPengadaan || new Date().getFullYear();
      const curMonth = prev.bulanPengadaan || (match ? parseInt(match[2], 10) : undefined);
      const curDay = match ? parseInt(match[3], 10) : undefined;

      let nextYear = curYear;
      let nextMonth = curMonth;
      let nextDay = curDay;

      if (part === 'year') {
        const parsedY = parseInt(rawVal, 10);
        nextYear = !isNaN(parsedY) && parsedY >= 1900 ? parsedY : curYear;
      } else if (part === 'month') {
        const parsedM = parseInt(rawVal, 10);
        nextMonth = !isNaN(parsedM) && parsedM >= 1 && parsedM <= 12 ? parsedM : undefined;
      } else if (part === 'day') {
        const parsedD = parseInt(rawVal, 10);
        nextDay = !isNaN(parsedD) && parsedD >= 1 && parsedD <= 31 ? parsedD : undefined;
      }

      let nextTanggal = prev.tanggalPengadaan || '';
      if (nextYear && nextMonth && nextDay) {
        const maxDayInMonth = new Date(nextYear, nextMonth, 0).getDate();
        const clampedDay = Math.min(nextDay, maxDayInMonth);
        nextTanggal = `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
      } else if (part === 'day' && !rawVal) {
        nextTanggal = '';
      } else if (part === 'month' && !rawVal) {
        nextTanggal = '';
      }

      return {
        ...prev,
        tahunPengadaan: nextYear,
        bulanPengadaan: nextMonth,
        tanggalPengadaan: nextTanggal
      };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.namaBarang.trim() || isUploadingPhoto) return;

    const finalPhotoUrl = formData.photoUrl?.trim() || undefined;
    const payload: Omit<InventoryItem, 'id' | 'role'> = {
      ...formData,
      photoUrl: finalPhotoUrl,
      tanggalPengadaan: formData.tanggalPengadaan?.trim() || undefined,
      bulanPengadaan: formData.bulanPengadaan ? Number(formData.bulanPengadaan) : undefined,
      tahunPengadaan: Number(formData.tahunPengadaan) || new Date().getFullYear()
    };

    const unusedTemps = Array.from(tempPhotoUrlsRef.current).filter(u => u !== finalPhotoUrl);
    if (unusedTemps.length > 0) {
      void deleteSupabaseFiles(unusedTemps);
    }
    tempPhotoUrlsRef.current.clear();

    if (editingItem) {
      updateInventory(editingItem.id, payload);
    } else {
      addInventory({
        ...payload,
        role: effectiveRole
      });
    }
    setIsModalOpen(false);
  };

  const handleDownloadExcelTemplate = async () => {
    const { downloadInventoryExcelTemplate } = await import('../../utils/excelHelper');
    await downloadInventoryExcelTemplate(effectiveRole);
  };

  const handleExportExcel = async () => {
    const { exportInventoriesToExcel } = await import('../../utils/excelHelper');
    await exportInventoriesToExcel(roleInventories, roleTitle);
  };

  const handleDownloadTemplateCsv = () => {
    const csvContent = exportInventoryToCsv(roleInventories, effectiveRole);
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `template_inventaris_${effectiveRole.toLowerCase()}_excel.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExcelFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsParsingExcel(true);
      setExcelFileName(file.name);
      setImportStatus(`Membaca berkas ${file.name}...`);

      const { parseInventoryExcelFile } = await import('../../utils/excelHelper');
      const parsed = await parseInventoryExcelFile(file, effectiveRole);
      if (parsed.length > 0) {
        setParsedExcelItems(parsed);
        setImportStatus(`Berhasil membaca ${parsed.length} barang dari berkas "${file.name}". Silakan tinjau dan konfirmasi.`);
      } else {
        setParsedExcelItems([]);
        setImportStatus('Tidak ada data barang yang valid pada berkas Excel.');
      }
    } catch (err) {
      console.error('Error parsing inventory excel:', err);
      setImportStatus('Format berkas tidak valid. Pastikan format .xlsx, .xls, atau .csv');
    } finally {
      setIsParsingExcel(false);
      e.target.value = '';
    }
  };

  const handleCommitParsedExcelImport = () => {
    if (parsedExcelItems.length === 0) return;
    importInventories(parsedExcelItems);
    setImportStatus(`Berhasil mengimpor ${parsedExcelItems.length} barang inventaris!`);
    setTimeout(() => {
      setIsImportModalOpen(false);
      setParsedExcelItems([]);
      setExcelFileName('');
      setImportStatus('');
    }, 1000);
  };

  const allInventoriesSelected =
    roleInventories.length > 0 && roleInventories.every(i => selectedIds.includes(i.id));

  const handleToggleSelectAll = () => {
    if (allInventoriesSelected) {
      const visibleSet = new Set(roleInventories.map(i => i.id));
      setSelectedIds(prev => prev.filter(id => !visibleSet.has(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...roleInventories.map(i => i.id)])));
    }
  };

  const handleToggleSelectItem = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDelete = () => {
    if (selectedIds.length > 0) {
      deleteMultipleInventories(selectedIds);
      setSelectedIds([]);
      setIsBulkDeleteModalOpen(false);
    }
  };

  const handleDownloadKirWord = () => {
    const docHtml = generateInventoryKirWord({
      schoolConfig,
      role: effectiveRole,
      roleTitle,
      inventories: roleInventories,
      manualDate: kirManualDate
    });
    downloadWordBlob(docHtml, `KIR_Inventaris_${effectiveRole}_${new Date().toISOString().split('T')[0]}.doc`);
  };

  const handleDownloadKirDocx = async () => {
    try {
      const { createInventoryKirDocx, downloadDocxFile } = await import('../../utils/docxExport');
      const doc = await createInventoryKirDocx({
        schoolConfig,
        role: effectiveRole,
        roleTitle,
        inventories: roleInventories,
        manualDate: kirManualDate
      });
      await downloadDocxFile(doc, `KIR_Inventaris_${effectiveRole}_${new Date().toISOString().split('T')[0]}.docx`);
    } catch (err) {
      console.error('Download KIR DOCX error:', err);
    }
  };

  const handleDownloadKirHtml = () => {
    const html = generateInventoryKirHtml({
      schoolConfig,
      role: effectiveRole,
      roleTitle,
      inventories: roleInventories,
      manualDate: kirManualDate
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `KIR_Inventaris_${effectiveRole}_${new Date().toISOString().split('T')[0]}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCsvImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const content = event.target?.result as string;
          const parsed = parseInventoryCsv(content, effectiveRole);
          if (parsed.length > 0) {
            importInventories(parsed);
            setImportStatus(`Berhasil mengimpor ${parsed.length} barang inventaris!`);
            setTimeout(() => {
              setIsImportModalOpen(false);
              setImportStatus('');
            }, 1200);
          } else {
            setImportStatus('Tidak ada data barang yang valid pada berkas CSV.');
          }
        } catch (err) {
          setImportStatus('Format berkas CSV tidak valid.');
        }
      };
      reader.readAsText(file);
    }
  };

  return (
    <div className="w-full">
      {/* Header & Controls */}
      {!isPrintVersion && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {title || `Daftar Inventaris Sarana Kerja: ${roleTitle}`}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
              <span>Total: {totalBarang} aset</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 font-medium">Baik: {countBaik}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 font-medium">Rusak Ringan: {countRusakRingan}</span>
              {countRusakBerat > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-rose-700 font-medium">Rusak Berat: {countRusakBerat}</span>
                </>
              )}
            </div>
          </div>

          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari kode/nama..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-blue-500 w-32 sm:w-44"
                />
              </div>

              <select
                value={filterKondisi}
                onChange={(e) => setFilterKondisi(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
              >
                <option value="all">Semua Kondisi</option>
                <option value="Baik">Baik</option>
                <option value="Rusak Ringan">Rusak Ringan</option>
                <option value="Rusak Berat">Rusak Berat</option>
              </select>

              {/* Pengaturan Cetak */}
              <button
                type="button"
                onClick={() => setIsPrintSettingsOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                title="Buka Pengaturan Cetak (Kertas A4/F4, Margin, Kepadatan)"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-sky-700" />
                <span>Pengaturan Cetak</span>
              </button>

              {/* Direct Print KIR Button */}
              <button
                type="button"
                onClick={handleDirectPrintKir}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white rounded-lg transition-colors shadow-2xs cursor-pointer"
                title="Cetak langsung Buku Inventaris Sarana Kerja (KIR) resmi ke printer"
              >
                <Printer className="w-3.5 h-3.5 text-white" />
                <span>Cetak Langsung (KIR)</span>
              </button>

              {/* AI Sarpras Audit Button */}
              <button
                type="button"
                onClick={handleRunAiAudit}
                disabled={isAnalyzingAi}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-lg transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                title="Lakukan audit kelayakan sarana prasarana cerdas otomatis dengan Gemini AI"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                <span>{isAnalyzingAi ? 'Menganalisis AI...' : 'Audit Sarpras (AI)'}</span>
              </button>

              {/* Ekspor Excel Button */}
              <button
                type="button"
                onClick={handleExportExcel}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors shadow-2xs cursor-pointer"
                title="Ekspor seluruh buku inventaris ini ke berkas Microsoft Excel (.xlsx)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Ekspor Excel (.xlsx)</span>
              </button>

              {/* Import Button */}
              <button
                type="button"
                onClick={() => {
                  setParsedExcelItems([]);
                  setExcelFileName('');
                  setImportStatus('');
                  setIsImportModalOpen(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded-lg transition-colors shadow-2xs cursor-pointer"
                title="Impor dari berkas Excel (.xlsx) atau CSV dengan pemetaan kolom otomatis"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Impor Excel / CSV</span>
              </button>

              {/* Add Item Button */}
              <button
                type="button"
                onClick={handleOpenAdd}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Barang</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* For Print Version: Formal Subtitle */}
      {isPrintVersion && (
        <div className="mb-2">
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wide">
            {title || `LAMPIRAN: BUKU INVENTARIS OPERASIONAL KERJA (${roleTitle.toUpperCase()})`}
          </h4>
          <p className="text-[10px] text-slate-600 mb-1">
            Data tercatat per {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
      )}

      {/* Bulk Delete / Selection Action Bar */}
      {selectedIds.length > 0 && !isPrintVersion && !readOnly && (
        <div className="mb-3 p-2.5 sm:px-4 bg-rose-50 border border-rose-200 rounded-lg flex flex-wrap items-center justify-between gap-2 shadow-xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-bold bg-rose-600 text-white">
              {selectedIds.length}
            </span>
            <span className="text-xs font-semibold text-rose-900">
              barang inventaris dipilih
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors"
            >
              Batal Pilihan
            </button>
            <button
              type="button"
              onClick={() => setIsBulkDeleteModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors shadow-xs cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Pilihan ({selectedIds.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Table Container - Mobile friendly responsive scroll */}
      <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white print:border-black print:rounded-none">
        <table className="w-full text-left text-xs border-collapse min-w-[650px] sm:min-w-full">
          <thead>
            <tr className="bg-slate-100 text-slate-800 border-b border-slate-200 font-semibold print:bg-slate-200 print:text-black print:border-black">
              {!isPrintVersion && !readOnly && (
                <th className="py-2 px-2 text-center w-8 border-r border-slate-200 print:border-black no-print">
                  <input
                    type="checkbox"
                    checked={allInventoriesSelected}
                    onChange={handleToggleSelectAll}
                    title="Pilih semua barang inventaris"
                    className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </th>
              )}
              <th className="py-2 px-2 text-center w-8 border-r border-slate-200 print:border-black">No</th>
              <th className="py-2 px-2.5 border-r border-slate-200 print:border-black">Kode Barang</th>
              <th className="py-2 px-3 border-r border-slate-200 print:border-black">Nama Barang & Merk / Tipe</th>
              <th className="py-2 px-2.5 border-r border-slate-200 print:border-black">Kategori</th>
              <th className="py-2 px-2 text-center border-r border-slate-200 print:border-black">Jumlah</th>
              <th className="py-2 px-2 text-center border-r border-slate-200 print:border-black">Kondisi</th>
              <th className="py-2 px-2.5 border-r border-slate-200 print:border-black">Lokasi Simpan</th>
              <th className="py-2 px-2.5 text-center border-r border-slate-200 print:border-black whitespace-nowrap">Tgl / Bln / Thn</th>
              <th className="py-2 px-2.5 border-r border-slate-200 print:border-black">Keterangan</th>
              {!isPrintVersion && !readOnly && (
                <th className="py-2 px-2 text-center w-16 no-print">Aksi</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 print:divide-black">
            {roleInventories.length === 0 ? (
              <tr>
                <td colSpan={isPrintVersion || readOnly ? 9 : 11} className="py-6 text-center text-slate-400 italic">
                  Belum ada data inventaris untuk kategori ini.
                </td>
              </tr>
            ) : (
              roleInventories.map((item, idx) => (
                <tr key={item.id} className={`hover:bg-slate-50/80 transition-colors print:hover:bg-transparent ${selectedIds.includes(item.id) ? 'bg-blue-50/40' : ''}`}>
                  {!isPrintVersion && !readOnly && (
                    <td className="py-2 px-2 text-center border-r border-slate-200 print:border-black no-print">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => handleToggleSelectItem(item.id)}
                        title={`Pilih ${item.namaBarang}`}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </td>
                  )}
                  <td className="py-2 px-2 text-center text-slate-500 font-mono text-[11px] border-r border-slate-200 print:border-black print:text-black">
                    {idx + 1}
                  </td>
                  <td className="py-2 px-2.5 font-mono font-medium text-slate-800 text-[11px] border-r border-slate-200 print:border-black print:text-black whitespace-nowrap">
                    {item.kodeBarang}
                  </td>
                  <td className="py-2 px-3 border-r border-slate-200 print:border-black">
                    <div className="flex items-start gap-2.5">
                      {item.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setZoomedPhotoUrl(item.photoUrl || null)}
                          className="shrink-0 w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:border-blue-400 transition cursor-pointer print:border-black"
                          title="Lihat foto bukti fisik barang"
                        >
                          <img
                            src={item.photoUrl}
                            alt={item.namaBarang}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 print:text-black">{item.namaBarang}</p>
                        <p className="text-[10px] text-slate-500 print:text-slate-800">{item.merkModel}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-2 px-2.5 text-slate-600 text-[11px] border-r border-slate-200 print:border-black print:text-black">
                    {item.kategori}
                  </td>
                  <td className="py-2 px-2 text-center font-semibold text-slate-900 border-r border-slate-200 print:border-black print:text-black whitespace-nowrap">
                    {item.jumlah} {item.satuan}
                  </td>
                  <td className="py-2 px-2 text-center border-r border-slate-200 print:border-black whitespace-nowrap">
                    {isPrintVersion ? (
                      <span className="font-medium text-slate-900 print:text-black">
                        {item.kondisi}
                      </span>
                    ) : (
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        item.kondisi === 'Baik' 
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                          : item.kondisi === 'Rusak Ringan'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}>
                        {item.kondisi === 'Baik' && <PackageCheck className="w-2.5 h-2.5" />}
                        {item.kondisi === 'Rusak Ringan' && <AlertTriangle className="w-2.5 h-2.5" />}
                        {item.kondisi === 'Rusak Berat' && <AlertCircle className="w-2.5 h-2.5" />}
                        {item.kondisi}
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-2.5 text-slate-700 text-[11px] border-r border-slate-200 print:border-black print:text-black">
                    {item.lokasiPenyimpanan}
                  </td>
                  <td className="py-2 px-2.5 text-center font-mono text-slate-700 text-[11px] border-r border-slate-200 print:border-black print:text-black whitespace-nowrap">
                    {formatInventoryDateDisplay(item)}
                  </td>
                  <td className="py-2 px-2.5 text-slate-600 text-[11px] border-r border-slate-200 print:border-black print:text-black">
                    {item.keterangan || '-'}
                  </td>
                  {!isPrintVersion && !readOnly && (
                    <td className="py-2 px-2 text-center no-print whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="p-1 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded transition-colors"
                          title="Edit barang"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteInventory(item.id);
                            setSelectedIds(prev => prev.filter(id => id !== item.id));
                          }}
                          className="p-1 text-slate-500 hover:text-rose-600 hover:bg-slate-100 rounded transition-colors"
                          title="Hapus barang"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Inventory Modal - FULL SCREEN */}
      {isModalOpen && (() => {
        const dateMatch = String(formData.tanggalPengadaan || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const selectedDay = dateMatch ? parseInt(dateMatch[3], 10) : '';
        const selectedMonth = formData.bulanPengadaan || (dateMatch ? parseInt(dateMatch[2], 10) : '');
        const selectedYear = formData.tahunPengadaan || new Date().getFullYear();
        const formId = 'sarpras-full-modal-form';

        return (
          <FullScreenFormModal
            isOpen={isModalOpen}
            onClose={handleCloseInventoryModal}
            title={editingItem ? 'Edit Inventaris Barang Sarpras' : 'Tambah Inventaris Barang Sarpras Baru'}
            subtitle={
              <>
                Unit Layanan: <strong>{roleTitle}</strong> · Isi rincian sarana prasarana beserta tanggal, bulan, dan tahun pengadaan
              </>
            }
            icon={
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-200">
                <PackageCheck className="w-5 h-5" />
              </div>
            }
            footer={
              <div className="w-full flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  Pastikan nama barang, tanggal/bulan/tahun, jumlah, dan lokasi penyimpanan sudah terisi dengan benar.
                </span>
                <div className="flex items-center gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={handleCloseInventoryModal}
                    className="px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    form={formId}
                    disabled={isUploadingPhoto}
                    className="px-6 py-2.5 text-xs sm:text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-colors shadow-sm cursor-pointer"
                  >
                    {isUploadingPhoto
                      ? 'Mengunggah Foto...'
                      : editingItem
                      ? 'Simpan Perubahan Barang'
                      : 'Tambahkan ke Inventaris'}
                  </button>
                </div>
              </div>
            }
          >
            <form
              id={formId}
              onSubmit={handleSubmit}
              className="w-full space-y-6"
            >
              {/* Section 1: Identitas Barang */}
              <div className="space-y-4">
                <div className="border-b border-slate-200 pb-2">
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                    1. Identitas &amp; Spesifikasi Barang
                  </h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Kode Barang</label>
                    <input
                      type="text"
                      required
                      value={formData.kodeBarang}
                      onChange={(e) => setFormData(prev => ({ ...prev, kodeBarang: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Kategori Barang</label>
                    <input
                      type="text"
                      required
                      value={formData.kategori}
                      onChange={(e) => setFormData(prev => ({ ...prev, kategori: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Merk / Model / Spesifikasi</label>
                    <input
                      type="text"
                      placeholder="Misal: Lenovo IdeaCentre / Lion Steel"
                      value={formData.merkModel}
                      onChange={(e) => setFormData(prev => ({ ...prev, merkModel: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nama Barang *</label>
                  <input
                    type="text"
                    required
                    placeholder="Misal: Komputer PC All-in-One, Senter Patroli, Gerobak Sampah, Mikroskop"
                    value={formData.namaBarang}
                    onChange={(e) => setFormData(prev => ({ ...prev, namaBarang: e.target.value }))}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 font-semibold text-slate-900"
                  />
                </div>
              </div>

              {/* Section 2: Tanggal, Bulan & Tahun Pengadaan / Barang Masuk */}
              <div className="p-4 sm:p-5 bg-blue-50/70 border border-blue-200 rounded-2xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-blue-200/80 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-700 shrink-0" />
                    <h4 className="text-sm font-bold text-blue-950">
                      2. Tanggal, Bulan &amp; Tahun Masuk / Pengadaan Barang
                    </h4>
                  </div>
                  <span className="text-[11px] font-medium text-blue-800">
                    Otomatis masuk ke rekap penambahan sarpras pada Lapor Bulanan periode terpilih
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Pilih via Kalender (Lengkap)
                    </label>
                    <input
                      type="date"
                      value={formData.tanggalPengadaan || ''}
                      onChange={(e) => handleFullDateChange(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-blue-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 font-medium text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tanggal (Hari)</label>
                    <select
                      value={selectedDay}
                      onChange={(e) => handleDatePartChange('day', e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-blue-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 font-medium text-slate-900"
                    >
                      <option value="">-- Pilih Tanggal --</option>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map(dayNum => (
                        <option key={dayNum} value={dayNum}>
                          Tanggal {dayNum}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bulan</label>
                    <select
                      value={selectedMonth}
                      onChange={(e) => handleDatePartChange('month', e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-blue-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 font-medium text-slate-900"
                    >
                      <option value="">-- Pilih Bulan --</option>
                      {MONTH_NAMES.map((mName, idx) => (
                        <option key={mName} value={idx + 1}>
                          {idx + 1} - {mName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tahun *</label>
                    <input
                      type="number"
                      min={1980}
                      max={2100}
                      required
                      value={selectedYear}
                      onChange={(e) => handleDatePartChange('year', e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-blue-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 font-semibold text-slate-900"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Kuantitas, Kondisi & Lokasi */}
              <div className="space-y-4">
                <div className="border-b border-slate-200 pb-2">
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                    3. Jumlah, Kondisi &amp; Lokasi Penyimpanan
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Jumlah *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={formData.jumlah}
                      onChange={(e) => setFormData(prev => ({ ...prev, jumlah: parseInt(e.target.value, 10) || 1 }))}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Satuan *</label>
                    <input
                      type="text"
                      required
                      value={formData.satuan}
                      onChange={(e) => setFormData(prev => ({ ...prev, satuan: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Kondisi *</label>
                    <select
                      value={formData.kondisi}
                      onChange={(e) => setFormData(prev => ({ ...prev, kondisi: e.target.value as any }))}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 font-semibold"
                    >
                      <option value="Baik">Baik</option>
                      <option value="Rusak Ringan">Rusak Ringan</option>
                      <option value="Rusak Berat">Rusak Berat</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Lokasi Penyimpanan *</label>
                    <input
                      type="text"
                      required
                      placeholder="Misal: Ruang TU, Pos Jaga, Lab IPA"
                      value={formData.lokasiPenyimpanan}
                      onChange={(e) => setFormData(prev => ({ ...prev, lokasiPenyimpanan: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Keterangan / Fungsi Khusus</label>
                  <textarea
                    rows={4}
                    value={formData.keterangan}
                    onChange={(e) => setFormData(prev => ({ ...prev, keterangan: e.target.value }))}
                    placeholder="Catatan kondisi barang, sumber dana, nomor register, atau peruntukan operasional"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Section 4: Foto Bukti Fisik Sarpras (Supabase Storage) */}
              <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-blue-600" />
                    <h4 className="text-sm font-bold text-slate-900">
                      4. Foto Bukti Fisik Barang (Opsional)
                    </h4>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Otomatis dikompres (&le;1000px WebP/JPEG 0.75) &amp; disimpan ke Supabase Storage (sarpras/)
                  </span>
                </div>

                {photoUploadError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-800">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Gagal mengunggah foto bukti fisik</p>
                      <p>{photoUploadError}</p>
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  {formData.photoUrl ? (
                    <div className="relative group w-32 h-24 rounded-xl overflow-hidden border border-slate-300 bg-white shrink-0">
                      <img
                        src={formData.photoUrl}
                        alt="Bukti fisik barang"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setZoomedPhotoUrl(formData.photoUrl || null)}
                        className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white cursor-pointer"
                        title="Perbesar foto"
                      >
                        <ZoomIn className="w-5 h-5" />
                      </button>
                    </div>
                  ) : (
                    <div className="w-32 h-24 rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-slate-400 text-[11px] shrink-0">
                      <ImageIcon className="w-5 h-5 mb-1 opacity-60" />
                      <span>Belum ada foto</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        isUploadingPhoto
                          ? 'bg-slate-100 border-slate-300 text-slate-500 cursor-wait'
                          : 'bg-white hover:bg-blue-50 border-slate-300 text-slate-800'
                      }`}
                    >
                      {isUploadingPhoto ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 text-blue-600" />
                      )}
                      <span>
                        {isUploadingPhoto
                          ? 'Mengompres & Mengunggah...'
                          : formData.photoUrl
                          ? 'Ganti Foto Barang'
                          : 'Unggah Foto Barang'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isUploadingPhoto}
                        onChange={handleInventoryPhotoUpload}
                        className="hidden"
                      />
                    </label>

                    {formData.photoUrl && !isUploadingPhoto && (
                      <button
                        type="button"
                        onClick={handleRemoveInventoryPhoto}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Foto</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </form>
          </FullScreenFormModal>
        );
      })()}

      {/* Import / Export Modal */}
      {isImportModalOpen && (
        <FullScreenFormModal
          isOpen={isImportModalOpen}
          onClose={() => {
            setIsImportModalOpen(false);
            setParsedExcelItems([]);
            setExcelFileName('');
            setImportStatus('');
          }}
          title={`Templat & Impor Data Inventaris (${roleTitle})`}
          subtitle="Mendukung berkas Microsoft Excel (.xlsx, .xls) & CSV dengan kolom otomatis"
          headerClassName="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white border-b border-blue-950"
          icon={
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-blue-200" />
            </div>
          }
          footer={
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                {parsedExcelItems.length > 0
                  ? `${parsedExcelItems.length} barang siap dimasukkan ke inventaris`
                  : 'Unggah berkas Excel (.xlsx/.xls) atau CSV untuk mengimpor data'}
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    setIsImportModalOpen(false);
                    setParsedExcelItems([]);
                    setExcelFileName('');
                    setImportStatus('');
                  }}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Tutup
                </button>
                {parsedExcelItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCommitParsedExcelImport}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Simpan &amp; Masukkan ke Inventaris ({parsedExcelItems.length} Barang)</span>
                  </button>
                )}
              </div>
            </div>
          }
        >
          <div className="w-full space-y-4 text-xs">
              {/* Template Download Box */}
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    <span>Unduh Templat Format Excel Resmi:</span>
                  </p>
                  <p className="text-emerald-800 text-[11px] leading-relaxed">
                    Dilengkapi kolom Excel resmi kedinasan: Kode, Nama Barang & Merk, Kategori, Jumlah, Satuan, Kondisi, Lokasi Simpan, Sumber Dana, dan Keterangan.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadExcelTemplate}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Templat Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTemplateCsv}
                    className="flex items-center gap-1 px-3 py-2 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              {/* Upload Dropzone */}
              <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-5 text-center bg-slate-50/60 transition-colors">
                <FileSpreadsheet className="w-8 h-8 text-blue-600 mx-auto mb-2 opacity-90" />
                <p className="font-bold text-slate-800 text-sm">Unggah Berkas Excel Inventaris (.xlsx / .xls / .csv)</p>
                <p className="text-[11px] text-slate-500 mt-0.5 mb-3">Kolom otomatis dipetakan ke buku inventaris sarana kerja</p>
                
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold transition-colors shadow-xs text-xs">
                  <Upload className="w-4 h-4" />
                  <span>{isParsingExcel ? 'Membaca Berkas Excel...' : 'Pilih Berkas Excel / CSV'}</span>
                  <input 
                    type="file" 
                    accept=".xlsx, .xls, .csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel" 
                    onChange={handleExcelFileUpload} 
                    className="hidden" 
                  />
                </label>
                {excelFileName && (
                  <p className="text-[11px] text-slate-600 mt-2 font-mono">
                    Berkas aktif: <strong>{excelFileName}</strong>
                  </p>
                )}
              </div>

              {/* Status Message */}
              {importStatus && (
                <div className={`p-3 rounded-lg text-xs font-semibold border flex items-center gap-2 ${
                  importStatus.includes('Berhasil') 
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900' 
                    : 'bg-blue-50 border-blue-200 text-blue-900'
                }`}>
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{importStatus}</span>
                </div>
              )}

              {/* Parsed Excel Items Preview */}
              {parsedExcelItems.length > 0 && (
                <div className="space-y-2 border border-blue-200 rounded-xl p-3 bg-blue-50/30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-blue-700" />
                      Pratinjau Data ({parsedExcelItems.length} barang inventaris terbaca):
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Total Aset: {parsedExcelItems.reduce((acc, it) => acc + (it.jumlah || 1), 0)} unit
                    </span>
                  </div>

                  <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg bg-white shadow-2xs">
                    <table className="w-full text-left text-[11px] divide-y divide-slate-100">
                      <thead className="bg-slate-50 sticky top-0 text-slate-700 font-bold">
                        <tr>
                          <th className="py-2 px-2.5 text-center w-8">No</th>
                          <th className="py-2 px-2.5">Kode</th>
                          <th className="py-2 px-2.5">Nama Barang</th>
                          <th className="py-2 px-2.5">Kategori</th>
                          <th className="py-2 px-2.5 text-center">Jml</th>
                          <th className="py-2 px-2.5">Kondisi</th>
                          <th className="py-2 px-2.5">Lokasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedExcelItems.map((item, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/70">
                            <td className="py-1.5 px-2.5 text-center text-slate-400">{idx + 1}</td>
                            <td className="py-1.5 px-2.5 font-mono text-[10px] text-slate-600">{item.kodeBarang}</td>
                            <td className="py-1.5 px-2.5 font-semibold text-slate-900">{item.namaBarang}</td>
                            <td className="py-1.5 px-2.5 text-slate-600">{item.kategori}</td>
                            <td className="py-1.5 px-2.5 text-center font-bold text-slate-800">{item.jumlah} {item.satuan}</td>
                            <td className="py-1.5 px-2.5">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                item.kondisi === 'Baik' ? 'bg-emerald-100 text-emerald-800' :
                                item.kondisi === 'Rusak Ringan' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                              }`}>
                                {item.kondisi}
                              </span>
                            </td>
                            <td className="py-1.5 px-2.5 text-slate-500">{item.lokasiPenyimpanan}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleCommitParsedExcelImport}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs shadow-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Simpan & Masukkan ke Inventaris ({parsedExcelItems.length} Barang)</span>
                    </button>
                  </div>
                </div>
              )}
          </div>
        </FullScreenFormModal>
      )}

      {/* AI SARPRAS AUDIT MODAL */}
      {showAiAuditModal && aiAuditResult && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-xs">
                  <Sparkles className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Audit Kelayakan Sarpras AI
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Analisis Kesiapsiagaan Aset & Sarana Kerja ({roleTitle})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAiAuditModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Score card */}
              <div className="bg-gradient-to-r from-indigo-50 to-purple-50 p-4 rounded-xl border border-indigo-200 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold text-indigo-900 uppercase tracking-wider">
                    Indeks Kelayakan Sarpras:
                  </p>
                  <p className="text-2xl font-black text-indigo-700">
                    {aiAuditResult.readinessScore}%
                  </p>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                  aiAuditResult.readinessScore >= 80 
                    ? 'bg-emerald-100 text-emerald-800' 
                    : aiAuditResult.readinessScore >= 60 
                    ? 'bg-amber-100 text-amber-800' 
                    : 'bg-rose-100 text-rose-800'
                }`}>
                  {aiAuditResult.readinessScore >= 80 ? '✓ Sangat Laik Pakai' : aiAuditResult.readinessScore >= 60 ? '⚠️ Butuh Pemeliharaan' : '🚨 Kritis'}
                </span>
              </div>

              {/* Condition Summary */}
              <div>
                <p className="font-bold text-slate-800 mb-1">Ringkasan Kondisi Lapangan:</p>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-slate-700 leading-relaxed">
                  {aiAuditResult.conditionSummary}
                </div>
              </div>

              {/* Priority Action */}
              <div>
                <p className="font-bold text-rose-800 mb-1">Tindakan Prioritas Utama:</p>
                <div className="bg-rose-50 p-3 rounded-lg border border-rose-200 text-rose-900 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{aiAuditResult.priorityAction}</span>
                </div>
              </div>

              {/* Technical Recommendations */}
              <div>
                <p className="font-bold text-slate-800 mb-1">Rekomendasi Tindak Lanjut:</p>
                <ul className="space-y-1.5">
                  {aiAuditResult.recommendations.map((rec, i) => (
                    <li key={i} className="flex items-start gap-2 text-slate-600">
                      <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={handleDirectPrintKir}
                className="flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Buku KIR</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAiAuditModal(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      {isBulkDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 animate-scaleIn">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2.5 bg-rose-100 rounded-full shrink-0">
                <AlertTriangle className="w-6 h-6 text-rose-600" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Hapus {selectedIds.length} Barang Terpilih?</h3>
                <p className="text-xs text-slate-500">Tindakan ini permanen dan menghapus barang dari inventaris.</p>
              </div>
            </div>

            <p className="text-xs text-slate-700">
              Anda akan menghapus data <strong className="text-rose-700 font-bold">{selectedIds.length} barang inventaris</strong> yang dipilih berikut:
            </p>

            <div className="max-h-36 overflow-y-auto bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1.5 text-xs">
              {roleInventories.filter(i => selectedIds.includes(i.id)).slice(0, 6).map(item => (
                <div key={item.id} className="text-slate-700 truncate flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"></span>
                  <span className="font-semibold text-slate-900">{item.namaBarang}</span>
                  <span className="text-slate-400 font-mono text-[11px]">({item.kodeBarang})</span>
                </div>
              ))}
              {selectedIds.length > 6 && (
                <p className="text-[11px] text-slate-500 italic pl-3">
                  ... dan {selectedIds.length - 6} barang lainnya terpilih.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsBulkDeleteModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors shadow-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus {selectedIds.length} Barang</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CETAK RESMI BUKU INVENTARIS SARPRAS (KIR) DENGAN KOP SURAT */}
      {isKirPrintModalOpen && (
        <div 
          className="kir-print-modal-root fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 print:static print:bg-white print:p-0"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsKirPrintModalOpen(false);
          }}
        >
          <style dangerouslySetInnerHTML={{
            __html: `
              @media print {
                body:has(.kir-print-modal-root) * { visibility: hidden !important; }
                .kir-print-modal-root, .kir-print-modal-root * { visibility: visible !important; }
                .kir-print-modal-root {
                  position: absolute !important;
                  left: 0 !important;
                  top: 0 !important;
                  width: 100% !important;
                  height: auto !important;
                  overflow: visible !important;
                  background: #ffffff !important;
                  padding: var(--siops-print-margin, 10mm 12mm) !important;
                  box-sizing: border-box !important;
                  margin: 0 !important;
                }
                .no-print { display: none !important; }
              }
            `
          }} />
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col animate-scaleIn relative print:max-h-none print:overflow-visible print:shadow-none print:rounded-none print:max-w-full">
            {/* Top Bar Controls */}
            <div className="shrink-0 p-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 no-print border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-sm">Pratinjau Cetak Buku Inventaris Sarana Kerja (KIR)</h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTempKirDate(kirManualDate);
                    setIsEditingKirDate(prev => !prev);
                    setIsEditingKirDateInline(false);
                  }}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 font-semibold rounded-lg text-xs flex items-center gap-1.5 shadow cursor-pointer"
                  title="Edit tempat dan tanggal tanda tangan pada lembar pengesahan"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Edit Tempat & Tanggal</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadKirWord}
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-600 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 shadow cursor-pointer"
                  title="Unduh KIR dalam format Microsoft Word (.doc)"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Unduh (.doc)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadKirDocx}
                  className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 shadow cursor-pointer"
                  title="Unduh KIR dalam format Microsoft Word (.docx) Standar Dinas"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Unduh (.docx)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadKirHtml}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 shadow cursor-pointer"
                  title="Unduh KIR sebagai dokumen HTML mandiri"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak Langsung</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsKirPrintModalOpen(false)}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 shadow transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>

            {/* Quick Edit Tempat & Tanggal Pengesahan Bar */}
            {isEditingKirDate && (
              <div className="shrink-0 p-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 no-print">
                <div className="flex items-center gap-2 flex-1 min-w-[260px] max-w-xl">
                  <span className="text-xs font-bold text-amber-900 shrink-0">Tempat & Tanggal Pengesahan:</span>
                  <input
                    type="text"
                    value={tempKirDate}
                    onChange={(e) => setTempKirDate(e.target.value)}
                    placeholder="Contoh: Batang Hari, 16 November 2026"
                    className="flex-1 px-3 py-1 bg-white border border-amber-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const val = tempKirDate.trim();
                      if (val) {
                        setKirManualDate(val);
                        setHasCustomKirDate(true);
                      } else {
                        setKirManualDate(defaultKirPlaceDate);
                        setHasCustomKirDate(false);
                      }
                      setIsEditingKirDate(false);
                    }}
                    className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg cursor-pointer"
                  >
                    Simpan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setKirManualDate(defaultKirPlaceDate);
                      setTempKirDate(defaultKirPlaceDate);
                      setHasCustomKirDate(false);
                      setIsEditingKirDate(false);
                    }}
                    className="px-2.5 py-1 bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Reset Default
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingKirDate(false)}
                    className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}

            {/* Printable Document Sheet */}
            <div className="flex-1 overflow-y-auto p-8 sm:p-12 text-slate-900 bg-white font-serif leading-relaxed text-xs sm:text-sm print:p-0 print:overflow-visible">
              {/* Kop Surat Resmi Sekolah dengan Logo Kiri & Kanan */}
              <KopSurat config={schoolConfig} isPrintVersion={true} className="mb-4" />

              {/* Judul Dokumen KIR */}
              <div className="text-center mb-6 space-y-1">
                <h4 className="font-bold text-sm sm:text-base uppercase tracking-wider underline">
                  BUKU INDUK INVENTARIS SARANA PRASARANA KERJA (KIR)
                </h4>
                <div className="text-xs font-sans text-slate-600">
                  Unit Kerja: <strong>{roleTitle}</strong> · Satuan Pendidikan: <strong>{schoolConfig.namaSekolah}</strong>
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Tanggal Cetak: {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                </div>
              </div>

              {/* Tabel Inventaris */}
              <div className="overflow-x-auto mb-6">
                <table className="w-full text-left border-collapse border border-slate-400 print:border-black text-[11px] font-sans">
                  <thead>
                    <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-400 print:bg-slate-200">
                      <th className="py-2 px-2 text-center w-8 border border-slate-400">No</th>
                      <th className="py-2 px-2 border border-slate-400">Kode Barang</th>
                      <th className="py-2 px-2.5 border border-slate-400">Nama Barang & Merk / Tipe</th>
                      <th className="py-2 px-2 border border-slate-400">Kategori</th>
                      <th className="py-2 px-2 text-center border border-slate-400">Jumlah</th>
                      <th className="py-2 px-2 text-center border border-slate-400">Kondisi</th>
                      <th className="py-2 px-2 border border-slate-400">Lokasi Simpan</th>
                      <th className="py-2 px-2 text-center border border-slate-400">Tgl / Bln / Thn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roleInventories.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-slate-500 italic border border-slate-300">
                          Belum ada data barang inventaris yang tercatat untuk unit kerja ini.
                        </td>
                      </tr>
                    ) : (
                      roleInventories.map((it, idx) => (
                        <tr key={it.id} className="border-b border-slate-300">
                          <td className="py-1.5 px-2 text-center font-mono border border-slate-300">{idx + 1}</td>
                          <td className="py-1.5 px-2 font-mono text-[10px] border border-slate-300">{it.kodeBarang}</td>
                          <td className="py-1.5 px-2.5 border border-slate-300">
                            <span className="font-bold text-slate-900 block">{it.namaBarang}</span>
                            <span className="text-[10px] text-slate-500 block">{it.merkModel || '-'}</span>
                          </td>
                          <td className="py-1.5 px-2 border border-slate-300">{it.kategori}</td>
                          <td className="py-1.5 px-2 text-center font-bold border border-slate-300">{it.jumlah} {it.satuan}</td>
                          <td className="py-1.5 px-2 text-center border border-slate-300">
                            <span className={`text-[10px] font-bold ${
                              it.kondisi === 'Baik' ? 'text-emerald-700' : 'text-amber-700'
                            }`}>
                              {it.kondisi}
                            </span>
                          </td>
                          <td className="py-1.5 px-2 border border-slate-300">{it.lokasiPenyimpanan}</td>
                          <td className="py-1.5 px-2 text-center font-mono border border-slate-300 whitespace-nowrap">{formatInventoryDateDisplay(it)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-400 print:bg-slate-200">
                    <tr>
                      <td colSpan={4} className="py-2 px-2 text-center uppercase text-[10px]">
                        Total Aset Terdata: {roleInventories.length} Jenis Barang
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-bold text-blue-900">
                        {roleInventories.reduce((s, i) => s + (Number(i.jumlah) || 1), 0)} Unit
                      </td>
                      <td colSpan={3} className="py-2 px-2 text-slate-600 text-[10px]">
                        Baik: {countBaik} · Rusak Ringan: {countRusakRingan} · Rusak Berat: {countRusakBerat}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Lembar Tanda Tangan Pengesahan KIR */}
              <div className="pt-6 grid grid-cols-2 gap-8 text-center font-sans text-xs break-inside-avoid">
                <div className="flex flex-col items-center">
                  <div className="text-slate-600">Mengetahui,</div>
                  <div className="font-semibold text-slate-800 mt-0.5">Kepala {schoolConfig.namaSekolah}</div>
                  <div className="h-20 flex items-center justify-center">
                    {/* Ruang tanda tangan */}
                  </div>
                  <div className="font-bold text-slate-900 underline text-xs">
                    {formatOfficialNameWithDegree(schoolConfig.kepalaSekolah.nama)}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {formatOfficialNipOrPppk(schoolConfig.kepalaSekolah.nip, { defaultPrefix: 'NIP.' })}
                  </div>
                </div>

                <div className="flex flex-col items-center">
                  <div className="text-slate-600">
                    {isEditingKirDateInline ? (
                      <div className="flex items-center gap-1 bg-amber-50 p-1 rounded-lg border border-amber-300 no-print">
                        <input
                          type="text"
                          value={tempKirDate}
                          onChange={(e) => setTempKirDate(e.target.value)}
                          className="text-xs px-2 py-0.5 border border-amber-400 rounded bg-white font-medium text-slate-900 w-52"
                          placeholder="Tempat, Tanggal Pengesahan"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = tempKirDate.trim();
                            if (val) {
                              setKirManualDate(val);
                              setHasCustomKirDate(true);
                            } else {
                              setKirManualDate(defaultKirPlaceDate);
                              setHasCustomKirDate(false);
                            }
                            setIsEditingKirDateInline(false);
                          }}
                          className="px-2 py-0.5 text-xs bg-emerald-600 text-white font-semibold rounded hover:bg-emerald-700 cursor-pointer"
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTempKirDate(kirManualDate);
                            setIsEditingKirDateInline(false);
                          }}
                          className="px-1.5 py-0.5 text-xs text-slate-500 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <span>{kirManualDate}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setTempKirDate(kirManualDate);
                            setIsEditingKirDateInline(true);
                            setIsEditingKirDate(false);
                          }}
                          className="p-0.5 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded no-print cursor-pointer"
                          title="Ubah tempat & tanggal pengesahan"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="font-semibold text-slate-800 mt-0.5">Petugas / Penanggung Jawab Sarpras</div>
                  <div className="h-20 flex items-center justify-center">
                    {/* Ruang tanda tangan */}
                  </div>
                  <div className="font-bold text-slate-900 underline text-xs">
                    {formatOfficialNameWithDegree(schoolConfig.operatorProfiles?.[effectiveRole]?.nama || 'Petugas Layanan Operasional')}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {schoolConfig.operatorProfiles?.[effectiveRole]?.nip
                      ? formatOfficialNipOrPppk(schoolConfig.operatorProfiles[effectiveRole].nip, { defaultPrefix: 'NIP.' })
                      : 'NIP / NIPPK. -'}
                  </div>
                </div>
              </div>
            </div>

            {/* Sticky Bottom Footer */}
            <div className="shrink-0 p-3 bg-slate-100 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 no-print">
              <span className="text-xs text-slate-600 font-medium">Buku Inventaris (KIR) Siap Cetak &amp; Unduh ({roleTitle})</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadKirWord}
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Unduh (.doc)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadKirDocx}
                  className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Unduh (.docx)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadKirHtml}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Dokumen</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsKirPrintModalOpen(false)}
                  className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox Preview Modal */}
      {zoomedPhotoUrl && (
        <div
          onClick={() => setZoomedPhotoUrl(null)}
          className="no-print fixed inset-0 z-[70] bg-slate-900/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="text-xs font-bold text-slate-800">Pratinjau Bukti Fisik Sarpras</span>
              <button
                type="button"
                onClick={() => setZoomedPhotoUrl(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[80vh]">
              <img
                src={zoomedPhotoUrl}
                alt="Bukti fisik sarpras"
                className="max-w-full max-h-[72vh] object-contain rounded-lg shadow"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
