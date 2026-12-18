import crypto from 'crypto';
import { STORAGE_MODULES, readDb, readDbModules } from './cloudDb.mjs';
import { parseJsonBody, requireStaffForAdminOrReject } from './adminApiHandlers.mjs';

export const SIOPS_ATTACHMENTS_BUCKET = 'siops-attachments';

export const ALLOWED_STORAGE_FOLDERS = new Set([
  'tata-usaha',
  'perpustakaan',
  'kearsipan',
  'sarpras',
  'pelaporan',
  'profil-sekolah'
]);

const MIME_EXTENSION_MAP = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/msword': 'doc'
};

const MAX_UPLOAD_BINARY_BYTES = 10 * 1024 * 1024; // 10 MB

let lastBucketCheckAt = 0;
let lastBucketUrl = '';
const BUCKET_CACHE_TTL_MS = 5 * 60 * 1000;

function cleanEnvValue(raw) {
  let v = String(raw || '').trim();
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    v = v.slice(1, -1).trim();
  }
  return v;
}

function normalizeSupabaseUrl(raw) {
  let v = cleanEnvValue(raw);
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) {
    v = `https://${v}`;
  }
  return v.replace(/\/+$/, '');
}

export function getSupabaseStorageConfig() {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL || '');
  const key = cleanEnvValue(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || ''
  );
  if (!url || !key) return null;
  return { url, key };
}

function buildSupabaseHeaders(cfg, extra = {}) {
  return {
    Authorization: `Bearer ${cfg.key}`,
    apikey: cfg.key,
    ...extra
  };
}

export async function ensureSupabaseBucketExists(cfg, forceRecheck = false) {
  const now = Date.now();
  if (
    !forceRecheck &&
    lastBucketUrl === cfg.url &&
    now - lastBucketCheckAt < BUCKET_CACHE_TTL_MS
  ) {
    return { ok: true };
  }

  try {
    const checkResp = await fetch(
      `${cfg.url}/storage/v1/bucket/${SIOPS_ATTACHMENTS_BUCKET}`,
      {
        method: 'GET',
        headers: buildSupabaseHeaders(cfg)
      }
    );

    if (checkResp.ok) {
      lastBucketUrl = cfg.url;
      lastBucketCheckAt = now;
      return { ok: true };
    }

    if (checkResp.status === 404 || checkResp.status === 400) {
      const createResp = await fetch(`${cfg.url}/storage/v1/bucket`, {
        method: 'POST',
        headers: buildSupabaseHeaders(cfg, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          id: SIOPS_ATTACHMENTS_BUCKET,
          name: SIOPS_ATTACHMENTS_BUCKET,
          public: true,
          file_size_limit: MAX_UPLOAD_BINARY_BYTES
        })
      });

      if (createResp.ok || createResp.status === 409) {
        lastBucketUrl = cfg.url;
        lastBucketCheckAt = now;
        return { ok: true };
      }

      const errText = await createResp.text().catch(() => '');
      return {
        ok: false,
        status: createResp.status >= 400 && createResp.status < 600 ? createResp.status : 503,
        error: `Bucket "${SIOPS_ATTACHMENTS_BUCKET}" belum siap dan gagal dibuat otomatis (${createResp.status})${errText ? `: ${errText.slice(0, 180)}` : '.'}`
      };
    }

    const errText = await checkResp.text().catch(() => '');
    return {
      ok: false,
      status: checkResp.status >= 400 && checkResp.status < 600 ? checkResp.status : 503,
      error: `Gagal memeriksa bucket Supabase Storage "${SIOPS_ATTACHMENTS_BUCKET}" (${checkResp.status})${errText ? `: ${errText.slice(0, 180)}` : '.'}`
    };
  } catch (err) {
    return {
      ok: false,
      status: 503,
      error: `Tidak dapat menjangkau layanan Supabase Storage (${err?.message || 'koneksi jaringan terputus'}).`
    };
  }
}

function sanitizeFileStem(rawName) {
  const withoutExt = String(rawName || 'lampiran')
    .replace(/\.[a-zA-Z0-9]{1,8}$/, '')
    .trim();
  const clean = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'lampiran';
}

function inferMimeFromFileName(fileName) {
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  return '';
}

function encodeObjectPath(objectPath) {
  return String(objectPath || '')
    .split('/')
    .map(part => encodeURIComponent(part))
    .join('/');
}

export function buildSupabasePublicUrl(baseUrl, objectPath) {
  return `${normalizeSupabaseUrl(baseUrl)}/storage/v1/object/public/${SIOPS_ATTACHMENTS_BUCKET}/${encodeObjectPath(objectPath)}`;
}

export function extractSupabaseObjectPath(urlOrPath) {
  if (typeof urlOrPath !== 'string') return null;
  const trimmed = urlOrPath.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;

  let candidate = '';
  const publicMarker = `/storage/v1/object/public/${SIOPS_ATTACHMENTS_BUCKET}/`;
  const authMarker = `/storage/v1/object/authenticated/${SIOPS_ATTACHMENTS_BUCKET}/`;
  const rawMarker = `/storage/v1/object/${SIOPS_ATTACHMENTS_BUCKET}/`;

  if (trimmed.includes(publicMarker)) {
    candidate = trimmed.split(publicMarker)[1] || '';
  } else if (trimmed.includes(authMarker)) {
    candidate = trimmed.split(authMarker)[1] || '';
  } else if (trimmed.includes(rawMarker)) {
    candidate = trimmed.split(rawMarker)[1] || '';
  } else if (!/^https?:\/\//i.test(trimmed)) {
    candidate = trimmed.replace(/^\/+/, '');
  } else {
    return null;
  }

  candidate = candidate.split('?')[0].split('#')[0];
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // keep raw candidate
  }

  if (
    !candidate ||
    candidate.includes('..') ||
    candidate.includes('\\') ||
    candidate.startsWith('/') ||
    candidate.includes('//')
  ) {
    return null;
  }

  const firstSlash = candidate.indexOf('/');
  if (firstSlash <= 0) return null;
  const folder = candidate.slice(0, firstSlash);
  const rest = candidate.slice(firstSlash + 1);
  if (!ALLOWED_STORAGE_FOLDERS.has(folder) || !rest || rest.includes('/')) {
    return null;
  }
  return `${folder}/${rest}`;
}

export function extractSupabasePathsFromValue(value, outSet = new Set(), depth = 0) {
  if (depth > 16 || value === null || value === undefined) return outSet;
  if (typeof value === 'string') {
    if (value.includes(`/storage/v1/object/`) && value.includes(SIOPS_ATTACHMENTS_BUCKET)) {
      const extracted = extractSupabaseObjectPath(value);
      if (extracted) outSet.add(extracted);
    }
    return outSet;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      extractSupabasePathsFromValue(value[i], outSet, depth + 1);
    }
    return outSet;
  }
  if (typeof value === 'object') {
    for (const key of Object.keys(value)) {
      extractSupabasePathsFromValue(value[key], outSet, depth + 1);
    }
  }
  return outSet;
}

export function collectActiveSupabasePaths(db) {
  const active = new Set();
  if (!db || typeof db !== 'object') return active;

  const liveFields = [
    db.tasks,
    db.inventories,
    db.monthlyReports,
    db.annualReports,
    db.archives,
    db.libraryBooks,
    db.libraryMembers,
    db.beritaAcaraHistory,
    db.tuAdminRecords,
    db.customDatabaseRecords,
    db.schoolConfig,
    db.siteSettings,
    db.userServiceBackgrounds,
    db.staffSubmissions
  ];

  for (const field of liveFields) {
    extractSupabasePathsFromValue(field, active);
  }
  return active;
}

export async function uploadAttachmentToSupabase({ folder, fileName, mimeType, dataUrl, base64 }) {
  const cfg = getSupabaseStorageConfig();
  if (!cfg) {
    return {
      ok: false,
      status: 503,
      error: 'Konfigurasi Supabase Storage (SUPABASE_URL / kunci akses) belum aktif di server. Data formulir tetap dipertahankan.'
    };
  }

  const cleanFolder = String(folder || '').trim().toLowerCase();
  if (!ALLOWED_STORAGE_FOLDERS.has(cleanFolder)) {
    return {
      ok: false,
      status: 400,
      error: `Folder tujuan "${cleanFolder}" tidak valid di bucket ${SIOPS_ATTACHMENTS_BUCKET}.`
    };
  }

  let rawBase64 = typeof base64 === 'string' ? base64.trim() : '';
  let detectedMime = String(mimeType || '').trim().toLowerCase();

  if (typeof dataUrl === 'string' && dataUrl.trim()) {
    const trimmedUrl = dataUrl.trim();
    const match = trimmedUrl.match(/^data:([^;]+);base64,([\s\S]+)$/i);
    if (!match) {
      return {
        ok: false,
        status: 400,
        error: 'Format payload lampiran base64 tidak valid.'
      };
    }
    if (!detectedMime) {
      detectedMime = match[1].trim().toLowerCase();
    }
    rawBase64 = match[2].trim();
  }

  if (!detectedMime || detectedMime === 'application/octet-stream') {
    detectedMime = inferMimeFromFileName(fileName);
  }

  const canonicalMime = detectedMime === 'image/jpg' ? 'image/jpeg' : detectedMime;
  const ext = MIME_EXTENSION_MAP[canonicalMime];
  if (!ext) {
    return {
      ok: false,
      status: 400,
      error: `Tipe file "${detectedMime || 'tidak dikenal'}" tidak diizinkan. Gunakan gambar (WEBP/JPG/PNG/GIF), PDF, atau DOCX.`
    };
  }

  if (!rawBase64) {
    return {
      ok: false,
      status: 400,
      error: 'Isi berkas lampiran kosong dan tidak dapat diunggah.'
    };
  }

  const cleanBase64 = rawBase64.replace(/\s+/g, '');
  let fileBuffer;
  try {
    fileBuffer = Buffer.from(cleanBase64, 'base64');
  } catch {
    return { ok: false, status: 400, error: 'Gagal mendekode berkas lampiran.' };
  }

  if (!fileBuffer || fileBuffer.length === 0) {
    return { ok: false, status: 400, error: 'Ukuran berkas lampiran 0 byte.' };
  }
  if (fileBuffer.length > MAX_UPLOAD_BINARY_BYTES) {
    return {
      ok: false,
      status: 413,
      error: `Ukuran berkas melebihi batas maksimal 10 MB (${Math.round(fileBuffer.length / (1024 * 1024))} MB).`
    };
  }

  const bucketCheck = await ensureSupabaseBucketExists(cfg);
  if (!bucketCheck.ok) {
    return {
      ok: false,
      status: bucketCheck.status || 503,
      error: bucketCheck.error
    };
  }

  const stem = sanitizeFileStem(fileName);
  const uniqueName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${stem}.${ext}`;
  const objectPath = `${cleanFolder}/${uniqueName}`;
  const uploadEndpoint = `${cfg.url}/storage/v1/object/${SIOPS_ATTACHMENTS_BUCKET}/${encodeObjectPath(objectPath)}`;

  try {
    let resp = await fetch(uploadEndpoint, {
      method: 'POST',
      headers: buildSupabaseHeaders(cfg, {
        'Content-Type': canonicalMime,
        'x-upsert': 'false',
        'cache-control': '31536000'
      }),
      body: fileBuffer
    });

    if (resp.status === 404) {
      lastBucketCheckAt = 0;
      const recheck = await ensureSupabaseBucketExists(cfg, true);
      if (recheck.ok) {
        resp = await fetch(uploadEndpoint, {
          method: 'POST',
          headers: buildSupabaseHeaders(cfg, {
            'Content-Type': canonicalMime,
            'x-upsert': 'false',
            'cache-control': '31536000'
          }),
          body: fileBuffer
        });
      }
    }

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      return {
        ok: false,
        status: resp.status >= 400 && resp.status < 600 ? resp.status : 502,
        error: `Upload ke Supabase Storage (${SIOPS_ATTACHMENTS_BUCKET}/${cleanFolder}) gagal (${resp.status})${errBody ? `: ${errBody.slice(0, 180)}` : '.'}`
      };
    }

    const publicUrl = buildSupabasePublicUrl(cfg.url, objectPath);
    return {
      ok: true,
      bucket: SIOPS_ATTACHMENTS_BUCKET,
      folder: cleanFolder,
      objectPath,
      url: publicUrl,
      mimeType: canonicalMime,
      bytes: fileBuffer.length
    };
  } catch (err) {
    return {
      ok: false,
      status: 503,
      error: `Gagal menghubungi server Supabase Storage (${err?.message || 'offline / timeout'}). Data formulir tetap aman.`
    };
  }
}

export async function deleteSupabaseStorageObjects(urlsOrPaths = [], dbForRefCheck = null) {
  const candidates = Array.isArray(urlsOrPaths) ? urlsOrPaths : [urlsOrPaths];
  const resolvedPaths = Array.from(
    new Set(candidates.map(extractSupabaseObjectPath).filter(Boolean))
  );
  if (resolvedPaths.length === 0) {
    return { ok: true, deleted: [], skippedReferenced: [], failed: [] };
  }

  const activeRefs = dbForRefCheck ? collectActiveSupabasePaths(dbForRefCheck) : new Set();
  const toDelete = resolvedPaths.filter(p => !activeRefs.has(p));
  const skippedReferenced = resolvedPaths.filter(p => activeRefs.has(p));

  if (toDelete.length === 0) {
    return { ok: true, deleted: [], skippedReferenced, failed: [] };
  }

  const cfg = getSupabaseStorageConfig();
  if (!cfg) {
    return {
      ok: false,
      deleted: [],
      skippedReferenced,
      failed: toDelete,
      error: 'Konfigurasi Supabase Storage tidak tersedia.'
    };
  }

  const deleted = [];
  const failed = [];

  try {
    const batchResp = await fetch(
      `${cfg.url}/storage/v1/object/${SIOPS_ATTACHMENTS_BUCKET}`,
      {
        method: 'DELETE',
        headers: buildSupabaseHeaders(cfg, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prefixes: toDelete })
      }
    );

    if (batchResp.ok) {
      return { ok: true, deleted: toDelete, skippedReferenced, failed: [] };
    }
  } catch {
    // Fallback to per-object delete below
  }

  for (const objPath of toDelete) {
    try {
      const singleResp = await fetch(
        `${cfg.url}/storage/v1/object/${SIOPS_ATTACHMENTS_BUCKET}/${encodeObjectPath(objPath)}`,
        {
          method: 'DELETE',
          headers: buildSupabaseHeaders(cfg)
        }
      );
      if (singleResp.ok || singleResp.status === 404) {
        deleted.push(objPath);
      } else {
        failed.push(objPath);
      }
    } catch {
      failed.push(objPath);
    }
  }

  return {
    ok: failed.length === 0,
    deleted,
    skippedReferenced,
    failed
  };
}

export async function cleanupOrphanStorageFromRemovedValues(removedValues = [], activeDb = null) {
  const candidateSet = new Set();
  const list = Array.isArray(removedValues) ? removedValues : [removedValues];
  for (const val of list) {
    extractSupabasePathsFromValue(val, candidateSet);
  }
  if (candidateSet.size === 0) {
    return { ok: true, deleted: [], skippedReferenced: [] };
  }
  return deleteSupabaseStorageObjects(Array.from(candidateSet), activeDb);
}

export function resolveStorageFolderForCollection(collection, record = null) {
  switch (collection) {
    case 'libraryBooks':
    case 'libraryMembers':
      return 'perpustakaan';
    case 'archives':
      return 'kearsipan';
    case 'inventories':
      return 'sarpras';
    case 'monthlyReports':
    case 'annualReports':
      return 'pelaporan';
    case 'beritaAcaraHistory':
    case 'tuAdminRecords':
      return 'tata-usaha';
    case 'tasks': {
      const role = String(record?.role || '').toUpperCase();
      if (role === 'PERPUS') return 'perpustakaan';
      return 'tata-usaha';
    }
    default:
      return 'profil-sekolah';
  }
}

function inferAttachmentFileName(keyPath, mimeType) {
  const ext = MIME_EXTENSION_MAP[mimeType] || 'bin';
  const cleanKey = String(keyPath || 'lampiran')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `${cleanKey || 'lampiran'}.${ext}`;
}

export async function offloadBase64AttachmentsInPayload(payload, folder = 'profil-sekolah', prevPayload = null) {
  if (!payload || typeof payload !== 'object') {
    return { ok: true, value: payload, uploadedCount: 0 };
  }
  const cleanFolder = ALLOWED_STORAGE_FOLDERS.has(String(folder || '').trim().toLowerCase())
    ? String(folder).trim().toLowerCase()
    : 'profil-sekolah';
  const cfg = getSupabaseStorageConfig();
  let uploadedCount = 0;

  const processNode = async (node, prevNode, keyPath = 'lampiran', depth = 0) => {
    if (depth > 14 || node === null || node === undefined) return { ok: true, value: node };

    if (typeof node === 'string') {
      const trimmed = node.trim();
      const match = trimmed.match(/^data:([^;]+);base64,([\s\S]+)$/i);
      if (!match) return { ok: true, value: node };

      // Keep untouched legacy Base64 data URL only if Supabase Storage is not configured in local offline dev
      const isUntouchedLegacy = typeof prevNode === 'string' && prevNode.trim() === trimmed;
      if (!cfg) {
        if (isUntouchedLegacy || trimmed.length < 4096) {
          return { ok: true, value: node };
        }
        return {
          ok: false,
          status: 503,
          error: 'Supabase Storage (siops-attachments) belum dikonfigurasi di server. Data formulir tetap aman dan file biner tidak disimpan ke database JSON.'
        };
      }

      const detectedMime = match[1].trim().toLowerCase();
      const uploadRes = await uploadAttachmentToSupabase({
        folder: cleanFolder,
        fileName: inferAttachmentFileName(keyPath, detectedMime),
        mimeType: detectedMime,
        dataUrl: trimmed
      });
      if (!uploadRes.ok || !uploadRes.url) {
        if (isUntouchedLegacy) {
          return { ok: true, value: node };
        }
        return {
          ok: false,
          status: uploadRes.status || 503,
          error: uploadRes.error || 'Gagal mengunggah file biner ke Supabase Storage (siops-attachments).'
        };
      }
      uploadedCount += 1;
      return { ok: true, value: uploadRes.url };
    }

    if (Array.isArray(node)) {
      const out = [];
      for (let i = 0; i < node.length; i++) {
        const res = await processNode(node[i], Array.isArray(prevNode) ? prevNode[i] : undefined, `${keyPath}-${i}`, depth + 1);
        if (!res.ok) return res;
        out.push(res.value);
      }
      return { ok: true, value: out };
    }

    if (typeof node === 'object') {
      const out = {};
      for (const k of Object.keys(node)) {
        const res = await processNode(
          node[k],
          prevNode && typeof prevNode === 'object' ? prevNode[k] : undefined,
          k,
          depth + 1
        );
        if (!res.ok) return res;
        out[k] = res.value;
      }
      return { ok: true, value: out };
    }

    return { ok: true, value: node };
  };

  const processed = await processNode(payload, prevPayload, 'lampiran', 0);
  if (!processed.ok) {
    return processed;
  }
  return { ok: true, value: processed.value, uploadedCount };
}

export async function handleStorageUpload(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const db = await readDbModules([STORAGE_MODULES.USERS]);
  const authCtx = await requireStaffForAdminOrReject(req, res, db, 'storage/upload');
  if (!authCtx) return;

  const body = parseJsonBody(req.body);
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Payload unggahan tidak valid.' });
  }

  const result = await uploadAttachmentToSupabase({
    folder: body.folder,
    fileName: body.fileName,
    mimeType: body.mimeType,
    dataUrl: body.dataUrl,
    base64: body.base64
  });

  if (!result.ok) {
    return res.status(result.status || 400).json({
      ok: false,
      error: result.error || 'Gagal mengunggah berkas ke Supabase Storage.'
    });
  }

  return res.status(200).json(result);
}

export async function handleStorageDelete(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const db = await readDb({ bypassCache: true });
  const authCtx = await requireStaffForAdminOrReject(req, res, db, 'storage/delete');
  if (!authCtx) return;

  const body = parseJsonBody(req.body);
  const targets = [];
  if (typeof body?.url === 'string') targets.push(body.url);
  if (typeof body?.path === 'string') targets.push(body.path);
  if (Array.isArray(body?.urls)) targets.push(...body.urls);
  if (Array.isArray(body?.paths)) targets.push(...body.paths);
  if (typeof req.query?.url === 'string') targets.push(req.query.url);

  const result = await deleteSupabaseStorageObjects(targets, db);
  return res.status(200).json(result);
}
