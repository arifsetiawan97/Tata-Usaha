import { RoleType } from '../types';
import {
  compressImageForSupabaseUpload,
  processTransparentInkImage,
  SUPABASE_UPLOAD_MAX_WIDTH,
  SUPABASE_UPLOAD_QUALITY
} from '../utils/imageCompression';
import { formatApiErrorMessage, storageService } from './storageService';

export type StorageFolder =
  | 'tata-usaha'
  | 'perpustakaan'
  | 'kearsipan'
  | 'sarpras'
  | 'pelaporan'
  | 'profil-sekolah';

export const SIOPS_ATTACHMENTS_BUCKET = 'siops-attachments';

const MAX_DOC_UPLOAD_BYTES = 10 * 1024 * 1024;

export function resolveStorageFolderForRole(role?: RoleType | string | null): StorageFolder {
  const norm = String(role || '').trim().toUpperCase();
  if (norm === 'TU') return 'tata-usaha';
  if (norm === 'PERPUS') return 'perpustakaan';
  return 'pelaporan';
}

export function isSupabaseStorageUrl(value?: string | null): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) && trimmed.includes(`/storage/v1/object/public/${SIOPS_ATTACHMENTS_BUCKET}/`);
}

export function isLegacyDataUrl(value?: string | null): boolean {
  if (typeof value !== 'string') return false;
  return /^data:/i.test(value.trim());
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas yang dipilih.'));
    reader.readAsDataURL(file);
  });
}

function normalizeFileNameWithExt(fileName: string, ext: string): string {
  const cleanBase = String(fileName || 'lampiran')
    .replace(/\.[a-zA-Z0-9]{1,8}$/, '')
    .trim();
  return `${cleanBase || 'lampiran'}.${ext}`;
}

export interface StorageUploadResult {
  ok: boolean;
  url?: string;
  objectPath?: string;
  mimeType?: string;
  fileName?: string;
  bytes?: number;
  error?: string;
}

export interface UploadImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  preserveTransparency?: boolean;
  forcePng?: boolean;
  transparentInkMode?: 'signature' | 'stamp';
}

export async function uploadFileToSupabase(
  file: File,
  folder: StorageFolder,
  options: UploadImageOptions = {}
): Promise<StorageUploadResult> {
  if (!file) {
    return { ok: false, error: 'Tidak ada berkas yang dipilih.' };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Koneksi internet sedang offline. Upload ke Supabase Storage gagal, namun data formulir Anda tetap aman dan tidak hilang.'
    };
  }

  const lowerName = (file.name || '').toLowerCase();
  const isImage = file.type.startsWith('image/');
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  const isDocx =
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx');
  const isDoc = file.type === 'application/msword' || lowerName.endsWith('.doc');

  if (file.type === 'image/svg+xml') {
    return {
      ok: false,
      error: 'Format SVG tidak diizinkan demi keamanan. Gunakan gambar JPG, PNG, atau WEBP.'
    };
  }

  try {
    let payloadDataUrl = '';
    let payloadMime = '';
    let payloadFileName = file.name || 'lampiran';

    if (isImage) {
      const processed = options.transparentInkMode
        ? await processTransparentInkImage(file, options.transparentInkMode, {
            maxWidth: options.maxWidth,
            maxHeight: options.maxHeight
          })
        : await compressImageForSupabaseUpload(file, {
            maxWidth: options.maxWidth ?? SUPABASE_UPLOAD_MAX_WIDTH,
            maxHeight: options.maxHeight,
            quality: options.quality ?? SUPABASE_UPLOAD_QUALITY,
            preserveTransparency: options.preserveTransparency,
            forcePng: options.forcePng
          });
      payloadDataUrl = processed.dataUrl;
      payloadMime = processed.mimeType;
      payloadFileName = normalizeFileNameWithExt(file.name, processed.extension);
    } else if (isPdf || isDocx || isDoc) {
      if (file.size > MAX_DOC_UPLOAD_BYTES) {
        return {
          ok: false,
          error: `Ukuran dokumen "${file.name}" melebihi batas maksimal 10 MB.`
        };
      }
      payloadDataUrl = await readFileAsDataUrl(file);
      payloadMime = isPdf
        ? 'application/pdf'
        : isDocx
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/msword';
    } else {
      return {
        ok: false,
        error: 'Format file tidak didukung. Gunakan gambar (JPG, PNG, WEBP, GIF), PDF, atau dokumen Word (.docx).'
      };
    }

    const res = await storageService.uploadStorageAttachment({
      folder,
      fileName: payloadFileName,
      mimeType: payloadMime,
      dataUrl: payloadDataUrl
    });

    if (!res.ok || !res.data?.url) {
      const baseErr = formatApiErrorMessage(
        res.error,
        'Gagal mengunggah berkas ke Supabase Storage (siops-attachments).'
      );
      return {
        ok: false,
        error: `${baseErr} Data formulir Anda tetap dipertahankan.`
      };
    }

    return {
      ok: true,
      url: res.data.url,
      objectPath: res.data.objectPath,
      mimeType: res.data.mimeType || payloadMime,
      fileName: payloadFileName,
      bytes: res.data.bytes
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `${err?.message || 'Terjadi kesalahan saat mengompresi/mengunggah berkas ke Supabase Storage.'} Data formulir Anda tetap aman.`
    };
  }
}

export async function uploadDataUrlToSupabase(
  dataUrl: string,
  folder: StorageFolder,
  fileNamePrefix = 'lampiran',
  options: UploadImageOptions = {}
): Promise<StorageUploadResult> {
  const trimmed = String(dataUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Data lampiran kosong.' };
  }

  if (isSupabaseStorageUrl(trimmed)) {
    return { ok: true, url: trimmed };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Koneksi internet sedang offline. Upload ke Supabase Storage gagal, namun data formulir Anda tetap aman dan tidak hilang.'
    };
  }

  try {
    let uploadData = trimmed;
    let mimeType = '';
    let ext = 'bin';

    if (/^data:image\//i.test(trimmed)) {
      const processed = options.transparentInkMode
        ? await processTransparentInkImage(trimmed, options.transparentInkMode, {
            maxWidth: options.maxWidth,
            maxHeight: options.maxHeight
          })
        : await compressImageForSupabaseUpload(trimmed, {
            maxWidth: options.maxWidth ?? SUPABASE_UPLOAD_MAX_WIDTH,
            maxHeight: options.maxHeight,
            quality: options.quality ?? SUPABASE_UPLOAD_QUALITY,
            preserveTransparency: options.preserveTransparency,
            forcePng: options.forcePng
          });
      uploadData = processed.dataUrl;
      mimeType = processed.mimeType;
      ext = processed.extension;
    } else {
      const match = trimmed.match(/^data:([^;]+);base64,/i);
      if (!match) {
        return { ok: false, error: 'Format data lampiran tidak didukung untuk unggahan.' };
      }
      mimeType = match[1].toLowerCase();
      ext = mimeType === 'application/pdf' ? 'pdf' : mimeType.includes('wordprocessingml') ? 'docx' : 'dat';
    }

    const fileName = normalizeFileNameWithExt(fileNamePrefix, ext);
    const res = await storageService.uploadStorageAttachment({
      folder,
      fileName,
      mimeType,
      dataUrl: uploadData
    });

    if (!res.ok || !res.data?.url) {
      const baseErr = formatApiErrorMessage(
        res.error,
        'Gagal mengunggah lampiran ke Supabase Storage.'
      );
      return {
        ok: false,
        error: `${baseErr} Data formulir Anda tetap dipertahankan.`
      };
    }

    return {
      ok: true,
      url: res.data.url,
      objectPath: res.data.objectPath,
      mimeType: res.data.mimeType || mimeType,
      fileName,
      bytes: res.data.bytes
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `${err?.message || 'Gagal memproses unggahan ke Supabase Storage.'} Data formulir Anda tetap aman.`
    };
  }
}

export async function deleteSupabaseFiles(urls: Array<string | undefined | null>): Promise<void> {
  const targets = Array.from(
    new Set(
      (urls || [])
        .map(u => (typeof u === 'string' ? u.trim() : ''))
        .filter(u => isSupabaseStorageUrl(u))
    )
  );
  if (targets.length === 0) return;
  try {
    await storageService.deleteStorageAttachments(targets);
  } catch {
    // Non-blocking cleanup; server delete hooks also clean orphans on write/delete
  }
}

export async function triggerAttachmentDownload(urlOrDataUrl: string, suggestedName: string): Promise<void> {
  const cleanSrc = String(urlOrDataUrl || '').trim();
  if (!cleanSrc) return;
  if (cleanSrc.startsWith('data:') || cleanSrc.startsWith('blob:')) {
    const a = document.createElement('a');
    a.href = cleanSrc;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }
  try {
    const resp = await fetch(cleanSrc);
    if (!resp.ok) throw new Error('Fetch failed');
    const blob = await resp.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
  } catch {
    const a = document.createElement('a');
    a.href = cleanSrc;
    a.download = suggestedName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}
