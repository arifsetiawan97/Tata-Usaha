export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxBytes?: number;
  preserveTransparency?: boolean;
  qualities?: number[];
  skipIfUnderBytes?: number;
}

export interface CompressedUploadResult {
  dataUrl: string;
  mimeType: string;
  extension: string;
  width: number;
  height: number;
  compressedBytes: number;
}

export const SUPABASE_UPLOAD_MAX_WIDTH = 1000;
export const SUPABASE_UPLOAD_QUALITY = 0.75;

const RASTER_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar yang dipilih.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Gambar tidak dapat diproses. Pastikan berkas foto atau logo tidak rusak.'));
    img.src = src;
  });
}

function encodeCanvasSingleQuality(
  img: HTMLImageElement,
  w: number,
  h: number,
  quality: number,
  preserveTransparency: boolean
): { dataUrl: string; mimeType: string; extension: string } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Konteks Canvas HTML5 tidak tersedia di browser.');
  }

  ctx.clearRect(0, 0, w, h);
  if (!preserveTransparency) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);

  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return { dataUrl: webp, mimeType: 'image/webp', extension: 'webp' };
  }
  if (preserveTransparency) {
    return {
      dataUrl: canvas.toDataURL('image/png'),
      mimeType: 'image/png',
      extension: 'png'
    };
  }
  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    mimeType: 'image/jpeg',
    extension: 'jpg'
  };
}

function encodeCanvasAdaptive(
  img: HTMLImageElement,
  initialW: number,
  initialH: number,
  options: {
    maxBytes: number;
    preserveTransparency: boolean;
    qualities: number[];
  }
): string {
  const { maxBytes, preserveTransparency, qualities } = options;
  const dimensionScales = [1, 0.78, 0.6];
  let bestCandidate = '';

  for (const dimScale of dimensionScales) {
    const w = Math.max(24, Math.round(initialW * dimScale));
    const h = Math.max(24, Math.round(initialH * dimScale));

    for (const q of qualities) {
      const encoded = encodeCanvasSingleQuality(img, w, h, q, preserveTransparency);
      const candidate = encoded.dataUrl;

      if (!bestCandidate || candidate.length < bestCandidate.length) {
        bestCandidate = candidate;
      }
      if (candidate.length <= maxBytes) {
        return candidate;
      }
      if (encoded.mimeType === 'image/png') {
        break;
      }
    }
  }

  return bestCandidate;
}

/**
 * Compress any image File or data:image/... URL using HTML5 Canvas:
 * - Max width 1000px (keeps aspect ratio proportionally)
 * - Format WebP (or JPEG fallback) at quality 0.75
 */
export async function compressImageForSupabaseUpload(
  input: File | string,
  options: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    preserveTransparency?: boolean;
  } = {}
): Promise<CompressedUploadResult> {
  const maxWidth = options.maxWidth ?? SUPABASE_UPLOAD_MAX_WIDTH;
  const maxHeight = options.maxHeight;
  const quality = options.quality ?? SUPABASE_UPLOAD_QUALITY;
  const preserveTransparency = Boolean(options.preserveTransparency);

  let rawDataUrl = '';
  if (typeof input === 'string') {
    rawDataUrl = input.trim();
    if (!RASTER_DATA_URL_REGEX.test(rawDataUrl)) {
      throw new Error('Sumber gambar tidak valid untuk kompresi Canvas.');
    }
  } else {
    if (!input || typeof input.type !== 'string' || !input.type.startsWith('image/')) {
      throw new Error('Berkas harus berupa gambar (JPG, PNG, WEBP, atau GIF).');
    }
    if (input.type === 'image/svg+xml') {
      throw new Error('Format SVG tidak diizinkan demi keamanan. Gunakan JPG, PNG, atau WEBP.');
    }
    if (input.size > 25 * 1024 * 1024) {
      throw new Error('Ukuran berkas gambar terlalu besar (maksimal 25 MB).');
    }
    rawDataUrl = await readFileAsDataUrl(input);
  }

  const img = await loadImageElement(rawDataUrl);
  const natW = img.naturalWidth || img.width || maxWidth;
  const natH = img.naturalHeight || img.height || Math.round(maxWidth * 0.75);

  let scale = natW > maxWidth ? maxWidth / natW : 1;
  if (typeof maxHeight === 'number' && maxHeight > 0 && natH * scale > maxHeight) {
    scale = maxHeight / natH;
  }
  const targetW = Math.max(24, Math.round(natW * scale));
  const targetH = Math.max(24, Math.round(natH * scale));

  const encoded = encodeCanvasSingleQuality(img, targetW, targetH, quality, preserveTransparency);
  const commaIdx = encoded.dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? encoded.dataUrl.length - commaIdx - 1 : encoded.dataUrl.length;
  const compressedBytes = Math.round((base64Len * 3) / 4);

  return {
    dataUrl: encoded.dataUrl,
    mimeType: encoded.mimeType,
    extension: encoded.extension,
    width: targetW,
    height: targetH,
    compressedBytes
  };
}

export async function compressDataUrlImage(
  dataUrl: string,
  options: CompressImageOptions = {}
): Promise<string> {
  if (typeof dataUrl !== 'string') return '';
  const trimmed = dataUrl.trim();
  if (!trimmed || !RASTER_DATA_URL_REGEX.test(trimmed)) {
    return dataUrl;
  }

  const maxWidth = options.maxWidth ?? SUPABASE_UPLOAD_MAX_WIDTH;
  const maxHeight = options.maxHeight ?? 1000;
  const maxBytes = options.maxBytes ?? 160_000;
  const preserveTransparency = Boolean(options.preserveTransparency);
  const qualities = options.qualities ?? [SUPABASE_UPLOAD_QUALITY, 0.65, 0.55, 0.45];
  const skipIfUnderBytes = options.skipIfUnderBytes ?? maxBytes;

  if (trimmed.length <= skipIfUnderBytes) {
    return trimmed;
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return trimmed;
  }

  try {
    const img = await loadImageElement(trimmed);
    const natW = img.naturalWidth || img.width || maxWidth;
    const natH = img.naturalHeight || img.height || maxHeight;
    const scale = Math.min(1, maxWidth / natW, maxHeight / natH);
    const targetW = Math.max(24, Math.round(natW * scale));
    const targetH = Math.max(24, Math.round(natH * scale));

    const compressed = encodeCanvasAdaptive(img, targetW, targetH, {
      maxBytes,
      preserveTransparency,
      qualities
    });

    if (compressed && compressed.length < trimmed.length) {
      return compressed;
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export async function compressImageFileToDataUrl(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
    throw new Error('Berkas harus berupa gambar (PNG, JPG, WEBP, atau GIF).');
  }
  if (file.type === 'image/svg+xml') {
    throw new Error('Format SVG tidak diizinkan demi keamanan. Gunakan JPG, PNG, atau WEBP.');
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('Ukuran berkas foto terlalu besar (maksimal 25 MB).');
  }

  const maxWidth = options.maxWidth ?? SUPABASE_UPLOAD_MAX_WIDTH;
  const maxHeight = options.maxHeight ?? 1000;
  const maxBytes = options.maxBytes ?? 350_000;
  const preserveTransparency = Boolean(options.preserveTransparency);
  const qualities = options.qualities ?? [SUPABASE_UPLOAD_QUALITY, 0.65, 0.55, 0.45];

  const rawDataUrl = await readFileAsDataUrl(file);

  if (file.type === 'image/gif' && rawDataUrl.length <= maxBytes) {
    return rawDataUrl;
  }

  const img = await loadImageElement(rawDataUrl);
  const natW = img.naturalWidth || img.width || maxWidth;
  const natH = img.naturalHeight || img.height || 750;
  const scale = Math.min(1, maxWidth / natW, maxHeight / natH);
  const targetW = Math.max(24, Math.round(natW * scale));
  const targetH = Math.max(24, Math.round(natH * scale));

  const compressed = encodeCanvasAdaptive(img, targetW, targetH, {
    maxBytes,
    preserveTransparency,
    qualities
  });

  if (!compressed) {
    return rawDataUrl;
  }
  if (compressed.length > 1_550_000) {
    throw new Error('Gambar masih terlalu besar setelah dikompresi. Pilih gambar dengan resolusi lebih kecil.');
  }
  return compressed.length < rawDataUrl.length || rawDataUrl.length > maxBytes
    ? compressed
    : rawDataUrl;
}

export function compressTaskPhotoFile(file: File): Promise<string> {
  return compressImageFileToDataUrl(file, {
    maxWidth: SUPABASE_UPLOAD_MAX_WIDTH,
    maxHeight: 1000,
    maxBytes: 180_000,
    preserveTransparency: false,
    qualities: [SUPABASE_UPLOAD_QUALITY, 0.65, 0.55]
  });
}

export function compressTaskPhotoDataUrl(dataUrl: string): Promise<string> {
  return compressDataUrlImage(dataUrl, {
    maxWidth: SUPABASE_UPLOAD_MAX_WIDTH,
    maxHeight: 1000,
    maxBytes: 180_000,
    preserveTransparency: false,
    qualities: [SUPABASE_UPLOAD_QUALITY, 0.65, 0.55],
    skipIfUnderBytes: 180_000
  });
}

export function compressLogoFile(file: File): Promise<string> {
  return compressImageFileToDataUrl(file, {
    maxWidth: 420,
    maxHeight: 420,
    maxBytes: 75_000,
    preserveTransparency: true,
    qualities: [SUPABASE_UPLOAD_QUALITY, 0.65, 0.55]
  });
}

export function compressLogoDataUrl(dataUrl: string): Promise<string> {
  return compressDataUrlImage(dataUrl, {
    maxWidth: 420,
    maxHeight: 420,
    maxBytes: 75_000,
    preserveTransparency: true,
    qualities: [SUPABASE_UPLOAD_QUALITY, 0.65, 0.55],
    skipIfUnderBytes: 75_000
  });
}

export function compressDocumentImageFile(file: File): Promise<string> {
  return compressImageFileToDataUrl(file, {
    maxWidth: SUPABASE_UPLOAD_MAX_WIDTH,
    maxHeight: 1400,
    maxBytes: 220_000,
    preserveTransparency: false,
    qualities: [SUPABASE_UPLOAD_QUALITY, 0.65, 0.55]
  });
}
