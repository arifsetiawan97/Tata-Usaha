import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { RoleType } from '../../types';
import {
  Plus,
  Trash2,
  Edit3,
  Save,
  X,
  BookmarkCheck,
  Target,
  CheckCircle2,
  AlertCircle,
  Tag,
  FolderPlus
} from 'lucide-react';

interface TupoksiManagerViewProps {
  initialRole?: RoleType;
  standalone?: boolean;
}

export const TupoksiManagerView: React.FC<TupoksiManagerViewProps> = ({
  initialRole
}) => {
  const {
    currentRole,
    tupoksiDefinitions,
    addTupoksiItem,
    updateTupoksiItem,
    deleteTupoksiItem,
    customCategories,
    addCustomCategory,
    updateCustomCategory,
    deleteCustomCategory
  } = useApp();

  const selectedRole: RoleType = currentRole || initialRole || 'TU';

  // Input states for adding
  const [newPokokText, setNewPokokText] = useState('');
  const [newTambahanText, setNewTambahanText] = useState('');

  // Editing states
  const [editingPokokIndex, setEditingPokokIndex] = useState<number | null>(null);
  const [editingPokokText, setEditingPokokText] = useState('');

  const [editingTambahanIndex, setEditingTambahanIndex] = useState<number | null>(null);
  const [editingTambahanText, setEditingTambahanText] = useState('');

  // Inline delete confirmation states per item
  const [deleteConfirmPokokIdx, setDeleteConfirmPokokIdx] = useState<number | null>(null);
  const [deleteConfirmTambahanIdx, setDeleteConfirmTambahanIdx] = useState<number | null>(null);

  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNoticeMessage(msg);
    setTimeout(() => setNoticeMessage(null), 3500);
  };

  // Custom categories state & handlers
  const roleCustomCategories = customCategories.filter(c => c.role === selectedRole);
  const [newCatName, setNewCatName] = useState('');
  const [newCatClassification, setNewCatClassification] = useState<'pokok' | 'tambahan'>('pokok');
  const [newCatDescription, setNewCatDescription] = useState('');

  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [editingCatClassification, setEditingCatClassification] = useState<'pokok' | 'tambahan'>('pokok');
  const [editingCatDescription, setEditingCatDescription] = useState('');
  const [deleteConfirmCatId, setDeleteConfirmCatId] = useState<string | null>(null);

  const handleAddCustomCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const created = addCustomCategory({
      role: selectedRole,
      name: newCatName.trim(),
      classification: newCatClassification,
      description: newCatDescription.trim() || undefined
    });
    setNewCatName('');
    setNewCatDescription('');
    showNotice(`Jenis kategori layanan "${created.name}" berhasil ditambahkan!`);
  };

  const handleStartEditCat = (cat: typeof customCategories[0]) => {
    setEditingCatId(cat.id);
    setEditingCatName(cat.name);
    setEditingCatClassification(cat.classification);
    setEditingCatDescription(cat.description || '');
    setDeleteConfirmCatId(null);
  };

  const handleSaveEditCat = (id: string) => {
    if (!editingCatName.trim()) return;
    updateCustomCategory(id, {
      name: editingCatName.trim(),
      classification: editingCatClassification,
      description: editingCatDescription.trim() || undefined
    });
    setEditingCatId(null);
    showNotice('Kategori layanan berhasil diperbarui!');
  };

  const handleDeleteCat = (id: string, name: string) => {
    deleteCustomCategory(id);
    setDeleteConfirmCatId(null);
    showNotice(`Kategori layanan "${name}" berhasil dihapus.`);
  };

  const currentDefinitions = tupoksiDefinitions[selectedRole] || { tupoksiList: [], tugasTambahanList: [] };

  const roleTitle = selectedRole === 'TU'
    ? 'Tata Usaha (Administrasi Sekolah)'
    : selectedRole === 'PENJAGA'
    ? 'Penjaga Sekolah (Keamanan & Sapras)'
    : selectedRole === 'SERVICE'
    ? 'Layanan Kebersihan (Service)'
    : selectedRole === 'PERPUS'
    ? 'Layanan Perpustakaan Sekolah'
    : 'Pengelola Laboratorium IPA';

  // Handle Add Pokok
  const handleAddPokok = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPokokText.trim()) return;
    addTupoksiItem(selectedRole, 'pokok', newPokokText.trim());
    setNewPokokText('');
    showNotice(`Tugas Pokok baru berhasil ditambahkan ke ${roleTitle}!`);
  };

  // Handle Save Edit Pokok
  const handleSaveEditPokok = (index: number) => {
    if (!editingPokokText.trim()) return;
    updateTupoksiItem(selectedRole, 'pokok', index, editingPokokText.trim());
    setEditingPokokIndex(null);
    setEditingPokokText('');
    showNotice('Perubahan Tugas Pokok berhasil disimpan!');
  };

  // Handle Add Tambahan
  const handleAddTambahan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTambahanText.trim()) return;
    addTupoksiItem(selectedRole, 'tambahan', newTambahanText.trim());
    setNewTambahanText('');
    showNotice(`Tugas Tambahan baru berhasil ditambahkan ke ${roleTitle}!`);
  };

  // Handle Save Edit Tambahan
  const handleSaveEditTambahan = (index: number) => {
    if (!editingTambahanText.trim()) return;
    updateTupoksiItem(selectedRole, 'tambahan', index, editingTambahanText.trim());
    setEditingTambahanIndex(null);
    setEditingTambahanText('');
    showNotice('Perubahan Tugas Tambahan berhasil disimpan!');
  };

  return (
    <div className="space-y-6">
      {noticeMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{noticeMessage}</span>
        </div>
      )}

      {/* Main Grid: Kolom 1 (Daftar Tugas Pokok) & Kolom 2 (Daftar Tugas Tambahan) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ========================================================
            KOLOM 1: DAFTAR TUGAS POKOK (TUPOKSI)
            ======================================================== */}
        <div className="bg-white border border-blue-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
          {/* Header Kolom */}
          <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50/70 border-b border-blue-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-blue-600 text-white">
                <Target className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-xs sm:text-sm font-bold text-blue-950">
                  Daftar Tugas Pokok (Tupoksi)
                </h2>
                <p className="text-[10.5px] text-blue-800">
                  Tugas kedinasan utama {roleTitle}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-blue-600 text-white shadow-2xs">
              {currentDefinitions.tupoksiList.length} Butir
            </span>
          </div>

          {/* Form Tambah Tugas Pokok */}
          <form onSubmit={handleAddPokok} className="p-4 border-b border-slate-100 bg-slate-50/50">
            <label className="block text-xs font-bold text-slate-800 mb-1">
              + Tambah Butir Tugas Pokok Baru:
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newPokokText}
                onChange={(e) => setNewPokokText(e.target.value)}
                placeholder="Contoh: Pengawasan dan pemeliharaan instalasi listrik berkala..."
                className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={!newPokokText.trim()}
                className="flex items-center gap-1 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors shadow-2xs cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>
          </form>

          {/* List Tugas Pokok */}
          <div className="p-4 space-y-2.5 max-h-[500px] overflow-y-auto">
            {currentDefinitions.tupoksiList.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-xs italic">
                Belum ada daftar tugas pokok yang tersimpan. Silakan tambahkan melalui form di atas.
              </div>
            ) : (
              currentDefinitions.tupoksiList.map((item, idx) => {
                const isEditing = editingPokokIndex === idx;

                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-lg border transition-all ${
                      isEditing
                        ? 'bg-blue-50/80 border-blue-400 ring-2 ring-blue-500/20 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-blue-900">
                            Edit Butir Tugas Pokok #{idx + 1}:
                          </span>
                        </div>
                        <textarea
                          rows={2}
                          value={editingPokokText}
                          onChange={(e) => setEditingPokokText(e.target.value)}
                          className="w-full p-2 text-xs bg-white border border-blue-300 rounded text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPokokIndex(null);
                              setEditingPokokText('');
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Batal</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditPokok(idx)}
                            className="flex items-center gap-1 px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            <span>Simpan</span>
                          </button>
                        </div>
                      </div>
                    ) : deleteConfirmPokokIdx === idx ? (
                      <div className="flex items-center justify-between gap-2 p-2 bg-rose-50 border border-rose-300 rounded-lg text-xs animate-fadeIn">
                        <div className="flex items-center gap-1.5 text-rose-900 font-bold min-w-0">
                          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                          <span className="truncate">Hapus Butir #{idx + 1}?</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              deleteTupoksiItem(selectedRole, 'pokok', idx);
                              setDeleteConfirmPokokIdx(null);
                              showNotice(`Butir Tugas Pokok #${idx + 1} berhasil dihapus.`);
                            }}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded cursor-pointer text-xs shadow-2xs"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmPokokIdx(null)}
                            className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded cursor-pointer text-xs"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 flex-1 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-900 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span className="text-xs text-slate-800 leading-snug break-words">
                            {item}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPokokIndex(idx);
                              setEditingPokokText(item);
                              setDeleteConfirmPokokIdx(null);
                            }}
                            className="p-1.5 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                            title="Edit Tugas Pokok ini"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmPokokIdx(idx)}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                            title="Hapus Tugas Pokok ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ========================================================
            KOLOM 2: DAFTAR TUGAS TAMBAHAN
            ======================================================== */}
        <div className="bg-white border border-amber-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
          {/* Header Kolom */}
          <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50/70 border-b border-amber-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-amber-600 text-white">
                <BookmarkCheck className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-xs sm:text-sm font-bold text-amber-950">
                  Daftar Tugas Tambahan &amp; Insidental
                </h2>
                <p className="text-[10.5px] text-amber-800">
                  Tugas penunjang atau perintah pimpinan
                </p>
              </div>
            </div>
            <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-600 text-white shadow-2xs">
              {currentDefinitions.tugasTambahanList.length} Butir
            </span>
          </div>

          {/* Form Tambah Tugas Tambahan */}
          <form onSubmit={handleAddTambahan} className="p-4 border-b border-slate-100 bg-slate-50/50">
            <label className="block text-xs font-bold text-slate-800 mb-1">
              + Tambah Butir Tugas Tambahan Baru:
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTambahanText}
                onChange={(e) => setNewTambahanText(e.target.value)}
                placeholder="Contoh: Bantuan logistik rapat dinas dan upacara hari besar..."
                className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
              />
              <button
                type="submit"
                disabled={!newTambahanText.trim()}
                className="flex items-center gap-1 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors shadow-2xs cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>
          </form>

          {/* List Tugas Tambahan */}
          <div className="p-4 space-y-2.5 max-h-[500px] overflow-y-auto">
            {currentDefinitions.tugasTambahanList.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-xs italic">
                Belum ada daftar tugas tambahan yang tersimpan. Silakan tambahkan melalui form di atas.
              </div>
            ) : (
              currentDefinitions.tugasTambahanList.map((item, idx) => {
                const isEditing = editingTambahanIndex === idx;

                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-lg border transition-all ${
                      isEditing
                        ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-500/20 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-amber-900">
                            Edit Butir Tugas Tambahan #{idx + 1}:
                          </span>
                        </div>
                        <textarea
                          rows={2}
                          value={editingTambahanText}
                          onChange={(e) => setEditingTambahanText(e.target.value)}
                          className="w-full p-2 text-xs bg-white border border-amber-300 rounded text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTambahanIndex(null);
                              setEditingTambahanText('');
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Batal</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditTambahan(idx)}
                            className="flex items-center gap-1 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            <span>Simpan</span>
                          </button>
                        </div>
                      </div>
                    ) : deleteConfirmTambahanIdx === idx ? (
                      <div className="flex items-center justify-between gap-2 p-2 bg-rose-50 border border-rose-300 rounded-lg text-xs animate-fadeIn">
                        <div className="flex items-center gap-1.5 text-rose-900 font-bold min-w-0">
                          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                          <span className="truncate">Hapus Butir #{idx + 1}?</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              deleteTupoksiItem(selectedRole, 'tambahan', idx);
                              setDeleteConfirmTambahanIdx(null);
                              showNotice(`Butir Tugas Tambahan #${idx + 1} berhasil dihapus.`);
                            }}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded cursor-pointer text-xs shadow-2xs"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmTambahanIdx(null)}
                            className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded cursor-pointer text-xs"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 flex-1 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span className="text-xs text-slate-800 leading-snug break-words">
                            {item}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTambahanIndex(idx);
                              setEditingTambahanText(item);
                              setDeleteConfirmTambahanIdx(null);
                            }}
                            className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded transition-colors cursor-pointer"
                            title="Edit Tugas Tambahan ini"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmTambahanIdx(idx)}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                            title="Hapus Tugas Tambahan ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* SECTION: TAMBAH JENIS KATEGORI LAYANAN BARU */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50 border-b border-slate-200">
          <form onSubmit={handleAddCustomCategory} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5 uppercase tracking-wider">
                <FolderPlus className="w-4 h-4 text-indigo-600" />
                <span>Tambah Jenis Kategori Layanan Baru</span>
              </h4>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-800">
                {roleCustomCategories.length} Kategori
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Kategori Layanan: <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Contoh: Pemeliharaan AC & Kelistrikan, Pengarsipan Digital, dll."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-medium"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Klasifikasi Tugas:
                </label>
                <select
                  value={newCatClassification}
                  onChange={(e) => setNewCatClassification(e.target.value as 'pokok' | 'tambahan')}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-semibold"
                >
                  <option value="pokok">⭐ Tugas Pokok</option>
                  <option value="tambahan">📌 Tugas Tambahan</option>
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ruang Lingkup / Uraian (Opsional):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCatDescription}
                    onChange={(e) => setNewCatDescription(e.target.value)}
                    placeholder="Keterangan singkat..."
                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>

        {/* Daftar Kategori Layanan Kustom yang Sudah Ditambahkan */}
        {roleCustomCategories.length > 0 && (
          <div className="p-4 sm:p-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {roleCustomCategories.map((cat) => (
                <div
                  key={cat.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 transition-all shadow-2xs space-y-2"
                >
                  {editingCatId === cat.id ? (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Kategori:</label>
                        <input
                          type="text"
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-indigo-400 rounded-lg"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">Klasifikasi:</label>
                          <select
                            value={editingCatClassification}
                            onChange={(e) => setEditingCatClassification(e.target.value as 'pokok' | 'tambahan')}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-semibold"
                          >
                            <option value="pokok">⭐ Tugas Pokok</option>
                            <option value="tambahan">📌 Tugas Tambahan</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">Uraian / Ket:</label>
                          <input
                            type="text"
                            value={editingCatDescription}
                            onChange={(e) => setEditingCatDescription(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingCatId(null)}
                          className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditCat(cat.id)}
                          className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded shadow-xs cursor-pointer flex items-center gap-1"
                        >
                          <Save className="w-3 h-3" />
                          <span>Simpan</span>
                        </button>
                      </div>
                    </div>
                  ) : deleteConfirmCatId === cat.id ? (
                    <div className="flex items-center justify-between gap-2 p-2 bg-rose-50 border border-rose-200 rounded-lg">
                      <span className="text-xs font-bold text-rose-900">Hapus kategori "{cat.name}"?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteCat(cat.id, cat.name)}
                          className="px-2.5 py-1 bg-rose-600 text-white rounded text-xs font-bold cursor-pointer"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmCatId(null)}
                          className="px-2 py-1 bg-slate-200 text-slate-700 rounded text-xs cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <Tag className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            cat.classification === 'pokok'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {cat.classification === 'pokok' ? '⭐ Tugas Pokok' : '📌 Tugas Tambahan'}
                          </span>
                          <span className="font-bold text-xs text-slate-900 truncate">
                            {cat.name}
                          </span>
                        </div>
                        {cat.description && (
                          <p className="text-[11px] text-slate-500 leading-tight">
                            {cat.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditCat(cat)}
                          className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors cursor-pointer"
                          title="Edit kategori layanan ini"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmCatId(cat.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                          title="Hapus kategori layanan ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
