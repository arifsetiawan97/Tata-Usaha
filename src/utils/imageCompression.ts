export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxBytes?: number;
  preserveTransparency?: boolean;
  forcePng?: boolean;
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
  preserveTransparency: boolean,
  forcePng = false
): { dataUrl: string; mimeType: string; extension: string } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Konteks Canvas HTML5 tidak tersedia di browser.');
  }

  ctx.clearRect(0, 0, w, h);
  if (!preserveTransparency && !forcePng) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);

  if (forcePng) {
    return {
      dataUrl: canvas.toDataURL('image/png'),
      mimeType: 'image/png',
      extension: 'png'
    };
  }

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

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Automatically remove white / light-gray paper backgrounds from signature or stamp images
 * using HTML5 Canvas, sharpen and boost ink contrast, and save strictly as transparent PNG.
 */
export async function processTransparentInkImage(
  input: File | string,
  mode: 'signature' | 'stamp',
  options: {
    maxWidth?: number;
    maxHeight?: number;
  } = {}
): Promise<CompressedUploadResult> {
  const maxWidth = options.maxWidth ?? (mode === 'stamp' ? 520 : 800);
  const maxHeight = options.maxHeight ?? (mode === 'stamp' ? 520 : 340);

  let rawDataUrl = '';
  if (typeof input === 'string') {
    rawDataUrl = input.trim();
    if (!RASTER_DATA_URL_REGEX.test(rawDataUrl)) {
      throw new Error('Sumber gambar tanda tangan/stempel tidak valid.');
    }
  } else {
    if (!input || typeof input.type !== 'string' || !input.type.startsWith('image/')) {
      throw new Error('Berkas harus berupa gambar (PNG, JPG, atau WEBP).');
    }
    if (input.type === 'image/svg+xml') {
      throw new Error('Format SVG tidak diizinkan demi keamanan. Gunakan PNG, JPG, atau WEBP.');
    }
    if (input.size > 25 * 1024 * 1024) {
      throw new Error('Ukuran berkas gambar terlalu besar (maksimal 25 MB).');
    }
    rawDataUrl = await readFileAsDataUrl(input);
  }

  const img = await loadImageElement(rawDataUrl);
  const natW = img.naturalWidth || img.width || maxWidth;
  const natH = img.naturalHeight || img.height || maxHeight;

  let scale = natW > maxWidth ? maxWidth / natW : 1;
  if (natH * scale > maxHeight) {
    scale = maxHeight / natH;
  }
  const targetW = Math.max(32, Math.round(natW * scale));
  const targetH = Math.max(32, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Konteks Canvas HTML5 tidak tersedia di browser.');
  }

  ctx.clearRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  const data = imageData.data;

  // 1. Adaptively sample paper/background luminance around border & corners
  const edgePaperLums: number[] = [];
  let opaqueCount = 0;
  let semiTransparentCount = 0;
  const borderBand = Math.max(2, Math.min(8, Math.floor(Math.min(targetW, targetH) * 0.04)));

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const idx = (y * targetW + x) * 4;
      const a = data[idx + 3];
      if (a > 240) opaqueCount++;
      else if (a > 12) semiTransparentCount++;

      const onBorder =
        x < borderBand || x >= targetW - borderBand || y < borderBand || y >= targetH - borderBand;
      if (!onBorder || a < 200) continue;

      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = maxC - minC;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum >= 150 && chroma <= 38) {
        edgePaperLums.push(lum);
      }
    }
  }

  let paperLum = 238;
  if (edgePaperLums.length >= 12) {
    edgePaperLums.sort((a, b) => a - b);
    // Use 30th percentile of bright border pixels so darker shadowed gray areas are also removed
    paperLum = edgePaperLums[Math.floor(edgePaperLums.length * 0.3)];
  }

  const alreadyHasAlpha = semiTransparentCount > (targetW * targetH * 0.01) && opaqueCount < (targetW * targetH * 0.85);
  const bgUpperCutoff = alreadyHasAlpha
    ? 236
    : Math.max(168, Math.min(234, paperLum - 12));
  const featherSpan = mode === 'signature' ? 50 : 44;
  const bgLowerCutoff = Math.max(116, bgUpperCutoff - featherSpan);
  const neutralMaxChroma = mode === 'signature' ? 38 : 30;

  // 2. Remove flexible white / light-gray background & enhance ink contrast
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const origA = data[i + 3];

    if (origA <= 6) {
      data[i + 3] = 0;
      continue;
    }

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = maxC - minC;

    // Determine smooth background transparency factor
    let bgAlphaFactor = 1;
    if (lum >= 244 && chroma <= 44) {
      bgAlphaFactor = 0;
    } else if (chroma <= neutralMaxChroma) {
      if (lum >= bgUpperCutoff) {
        bgAlphaFactor = 0;
      } else if (lum > bgLowerCutoff) {
        const t = (bgUpperCutoff - lum) / (bgUpperCutoff - bgLowerCutoff);
        // Smoothstep curve for crisp anti-aliased strokes without jagged edges
        bgAlphaFactor = t * t * (3 - 2 * t);
      }
    } else if (lum >= 228 && chroma <= neutralMaxChroma + 16) {
      // Softly suppress slightly warm/cool off-white paper glare
      const t = (244 - lum) / 16;
      bgAlphaFactor = Math.max(0, Math.min(1, t));
    }

    const finalAlpha = clampByte(origA * bgAlphaFactor);
    if (finalAlpha <= 8) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
      continue;
    }

    // Color decontamination & ink contrast sharpening
    let nr = r;
    let ng = g;
    let nb = b;

    if (mode === 'signature') {
      // De-halo bright paper bleed near stroke edges, then deepen ink contrast
      const edgeBlend = finalAlpha < 230 ? Math.max(0.35, finalAlpha / 255) : 1;
      const dehaloR = Math.max(0, r - (1 - edgeBlend) * 90);
      const dehaloG = Math.max(0, g - (1 - edgeBlend) * 90);
      const dehaloB = Math.max(0, b - (1 - edgeBlend) * 90);

      // Contrast & darkness enhancement for pen/pencil signatures while preserving ink hue
      const darknessBoost = lum < 175 ? 0.62 : 0.78;
      const mean = (dehaloR + dehaloG + dehaloB) / 3;
      const chromaBoost = chroma > 18 ? 1.28 : 1.0;

      nr = clampByte((mean + (dehaloR - mean) * chromaBoost) * darknessBoost);
      ng = clampByte((mean + (dehaloG - mean) * chromaBoost) * darknessBoost);
      nb = clampByte((mean + (dehaloB - mean) * chromaBoost) * darknessBoost);

      // Gently boost alpha on semi-opaque interior strokes so faint scans read cleanly
      data[i + 3] = clampByte(finalAlpha > 155 ? Math.min(255, finalAlpha * 1.12) : finalAlpha);
    } else {
      // Stamp mode: enrich ink saturation & contrast (red/blue/violet/indigo stamps)
      const mean = (r + g + b) / 3;
      const satGain = chroma > 16 ? 1.42 : 1.05;
      const contrastGain = 1.26;
      const inkScale = lum < 190 ? 0.86 : 0.94;

      const sr = (mean + (r - mean) * satGain) * inkScale;
      const sg = (mean + (g - mean) * satGain) * inkScale;
      const sb = (mean + (b - mean) * satGain) * inkScale;

      nr = clampByte((sr - 128) * contrastGain + 112);
      ng = clampByte((sg - 128) * contrastGain + 112);
      nb = clampByte((sb - 128) * contrastGain + 112);
      data[i + 3] = clampByte(finalAlpha > 145 ? Math.min(255, finalAlpha * 1.1) : finalAlpha);
    }

    data[i] = nr;
    data[i + 1] = ng;
    data[i + 2] = nb;
  }

  ctx.putImageData(imageData, 0, 0);

  const pngDataUrl = canvas.toDataURL('image/png');
  const commaIdx = pngDataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? pngDataUrl.length - commaIdx - 1 : pngDataUrl.length;
  const compressedBytes = Math.round((base64Len * 3) / 4);

  return {
    dataUrl: pngDataUrl,
    mimeType: 'image/png',
    extension: 'png',
    width: targetW,
    height: targetH,
    compressedBytes
  };
}

/**
 * Compress any image File or data:image/... URL using HTML5 Canvas:
 * - Max width 1000px (keeps aspect ratio proportionally)
 * - Format WebP (or JPEG fallback) at quality 0.75, or lossless PNG when forcePng is true
 */
export async function compressImageForSupabaseUpload(
  input: File | string,
  options: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    preserveTransparency?: boolean;
    forcePng?: boolean;
  } = {}
): Promise<CompressedUploadResult> {
  const maxWidth = options.maxWidth ?? SUPABASE_UPLOAD_MAX_WIDTH;
  const maxHeight = options.maxHeight;
  const quality = options.quality ?? SUPABASE_UPLOAD_QUALITY;
  const preserveTransparency = Boolean(options.preserveTransparency);
  const forcePng = Boolean(options.forcePng);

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

  const encoded = encodeCanvasSingleQuality(
    img,
    targetW,
    targetH,
    quality,
    preserveTransparency,
    forcePng
  );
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
