export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxBytes?: number;
  preserveTransparency?: boolean;
  qualities?: number[];
  skipIfUnderBytes?: number;
}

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
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return bestCandidate;

    ctx.clearRect(0, 0, w, h);
    if (!preserveTransparency) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    for (const q of qualities) {
      const webp = canvas.toDataURL('image/webp', q);
      let candidate = '';
      if (webp.startsWith('data:image/webp')) {
        candidate = webp;
      } else if (preserveTransparency) {
        candidate = canvas.toDataURL('image/png');
      } else {
        candidate = canvas.toDataURL('image/jpeg', q);
      }

      if (!bestCandidate || candidate.length < bestCandidate.length) {
        bestCandidate = candidate;
      }
      if (candidate.length <= maxBytes) {
        return candidate;
      }
      // If browser fell back to lossless PNG, varying quality parameter does not reduce size further; break to scale down.
      if (!webp.startsWith('data:image/webp') && preserveTransparency) {
        break;
      }
    }
  }

  return bestCandidate;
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

  const maxWidth = options.maxWidth ?? 1280;
  const maxHeight = options.maxHeight ?? 960;
  const maxBytes = options.maxBytes ?? 160_000;
  const preserveTransparency = Boolean(options.preserveTransparency);
  const qualities = options.qualities ?? [0.84, 0.72, 0.6, 0.48, 0.38];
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

  const maxWidth = options.maxWidth ?? 1600;
  const maxHeight = options.maxHeight ?? 1000;
  const maxBytes = options.maxBytes ?? 350_000;
  const preserveTransparency = Boolean(options.preserveTransparency);
  const qualities = options.qualities ?? [0.84, 0.72, 0.58, 0.46, 0.36];

  const rawDataUrl = await readFileAsDataUrl(file);

  if (file.type === 'image/gif' && rawDataUrl.length <= maxBytes) {
    return rawDataUrl;
  }

  const img = await loadImageElement(rawDataUrl);
  const natW = img.naturalWidth || img.width || 1280;
  const natH = img.naturalHeight || img.height || 720;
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
    maxWidth: 1280,
    maxHeight: 960,
    maxBytes: 140_000,
    preserveTransparency: false
  });
}

export function compressTaskPhotoDataUrl(dataUrl: string): Promise<string> {
  return compressDataUrlImage(dataUrl, {
    maxWidth: 1280,
    maxHeight: 960,
    maxBytes: 140_000,
    preserveTransparency: false,
    skipIfUnderBytes: 140_000
  });
}

export function compressLogoFile(file: File): Promise<string> {
  return compressImageFileToDataUrl(file, {
    maxWidth: 420,
    maxHeight: 420,
    maxBytes: 75_000,
    preserveTransparency: true
  });
}

export function compressLogoDataUrl(dataUrl: string): Promise<string> {
  return compressDataUrlImage(dataUrl, {
    maxWidth: 420,
    maxHeight: 420,
    maxBytes: 75_000,
    preserveTransparency: true,
    skipIfUnderBytes: 75_000
  });
}

export function compressDocumentImageFile(file: File): Promise<string> {
  return compressImageFileToDataUrl(file, {
    maxWidth: 1400,
    maxHeight: 1800,
    maxBytes: 180_000,
    preserveTransparency: false
  });
}
