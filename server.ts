import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  STORAGE_MODULES,
  applyCorsHeaders,
  applyStateUpdate,
  buildAdminStateResponse,
  getStorageInfo,
  readDb,
  readDbModules
} from './src/server/cloudDb.mjs';
import {
  handleAdminRoute,
  handleAuthAction,
  handleGetState,
  handleProtectedBackupDownload,
  handleProtectedCrud,
  handleProtectedDeleteAccessUser,
  handleStaffSelfSave,
  handleStaffSubmission,
  parseJsonBody,
  requireAdminOrReject,
  requireStaffForAdminOrReject
} from './src/server/adminApiHandlers.mjs';
import { sanitizeAndInspectPayload } from './src/server/dbValidator.mjs';
import {
  handleAnalyzeAnnual,
  handleAnalyzeInventory,
  handleAnalyzeMonthly,
  handleAssistant,
  handleAuditDocument,
  handleDraftTask,
  handleGenerateTaskDescription,
  handleSuggestCategories
} from './src/server/geminiHandlers.mjs';

import { isTrustedMutationOrigin } from './src/server/authSecurity.mjs';
import { handleStorageDelete, handleStorageUpload } from './src/server/supabaseStorage.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const httpServer = http.createServer(app);
const PORT = parseInt(process.env.PORT || '3000', 10);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

app.use('/api', (req, res, next) => {
  applyCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (!isTrustedMutationOrigin(req)) {
    return res.status(403).json({
      ok: false,
      error: 'Permintaan lintas origin tidak diizinkan untuk operasi perubahan data.'
    });
  }
  next();
});

// Ensure unified Admin Database is initialized on boot
readDb().catch(err => console.error('[Server DB] Inisialisasi awal gagal:', err));

// Health Route
app.get('/api/health', (req, res) => {
  const info = getStorageInfo();
  res.json({
    status: 'ok',
    ...info,
    timestamp: new Date().toISOString()
  });
});

// Public / Staff / Admin State Read (Strictly filtered by RBAC Bearer Token)
app.get('/api/state', async (req, res) => {
  try {
    await handleGetState(req, res);
  } catch (err) {
    console.error('GET /api/state error:', err);
    res.status(500).json({ error: 'Gagal membaca basis data dari server' });
  }
});

// Full State Write: STRICTLY ADMIN ONLY
app.post('/api/state', async (req, res) => {
  try {
    const db = await readDb({ bypassCache: true });
    const adminCtx = await requireAdminOrReject(req, res, db, 'state');
    if (!adminCtx) return;

    const safeCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!safeCheck.valid) {
      return res.status(400).json({ error: safeCheck.error });
    }

    const info = getStorageInfo();
    const result = await applyStateUpdate(safeCheck.value, 'ADMIN_UTAMA');
    if (result.ok && result.updated) {
      res.json({
        success: true,
        lastUpdated: result.updated.lastUpdated,
        data: buildAdminStateResponse(result.updated),
        ...info
      });
    } else {
      res.status(500).json({ error: 'Gagal menyimpan basis data ke server' });
    }
  } catch (err) {
    console.error('POST /api/state error:', err);
    res.status(500).json({ error: 'Gagal menyimpan basis data ke server' });
  }
});

// Public & Staff Auth Routes
app.all('/api/auth/:action', async (req, res) => {
  try {
    await handleAuthAction(req.params.action, req, res);
  } catch (err) {
    console.error(`${req.method} /api/auth/${req.params.action} error:`, err);
    res.status(500).json({ ok: false, message: 'Terjadi kesalahan pada server autentikasi.' });
  }
});

// Non-Admin Staff Safe Operational Submission Queue (No Direct DB Write/Delete)
app.post('/api/staff/submissions', async (req, res) => {
  try {
    await handleStaffSubmission(req, res);
  } catch (err) {
    console.error('POST /api/staff/submissions error:', err);
    res.status(500).json({ ok: false, error: 'Gagal mengirim ajuan operasional ke server.' });
  }
});

// Authenticated User Permanent Self-Save (Multi-User Isolated Kop, Pengesahan & Records)
app.post('/api/staff/self-save', async (req, res) => {
  try {
    await handleStaffSelfSave(req, res);
  } catch (err) {
    console.error('POST /api/staff/self-save error:', err);
    res.status(500).json({ ok: false, error: 'Gagal menyimpan perubahan secara permanen ke server.' });
  }
});

// Admin Database Management, Auth, Capacity, Backups, Migration, Soft-Delete & Audit Trail
app.all(['/api/admin', '/api/admin/*'], async (req, res) => {
  try {
    const rawSub = req.path.replace(/^\/api\/admin\/?/, '');
    const subPath = rawSub.split('/').filter(Boolean);
    await handleAdminRoute(subPath, req, res);
  } catch (err) {
    console.error(`ALL /api/admin error:`, err);
    res.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server Database Admin.' });
  }
});

// Explicit Admin Deletion for Registered Access User (Soft-Delete)
app.delete('/api/access-users/:id', async (req, res) => {
  try {
    await handleProtectedDeleteAccessUser(req.params.id, req, res);
  } catch (err) {
    console.error('DELETE /api/access-users/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus akun pengguna dari basis data server.' });
  }
});

// Protected RESTful CRUD API (Read = Staff/Admin; Write/Delete = STRICTLY ADMIN ONLY)
app.all('/api/crud/:collection/:id?', async (req, res) => {
  try {
    await handleProtectedCrud(req.params.collection, req.params.id || '', req, res);
  } catch (err) {
    console.error('CRUD route error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pada operasi database.' });
  }
});

// Export Backup JSON (ADMIN ONLY)
app.get('/api/backup', async (req, res) => {
  try {
    await handleProtectedBackupDownload(req, res);
  } catch (err) {
    console.error('GET /api/backup error:', err);
    res.status(500).json({ error: 'Gagal mengunduh file backup.' });
  }
});

// Centralized Supabase Storage Upload & Delete (bucket: siops-attachments)
app.post('/api/storage/upload', async (req, res) => {
  try {
    await handleStorageUpload(req, res);
  } catch (err) {
    console.error('POST /api/storage/upload error:', err);
    res.status(500).json({ ok: false, error: 'Gagal memproses unggahan ke Supabase Storage.' });
  }
});

app.all('/api/storage/delete', async (req, res) => {
  try {
    await handleStorageDelete(req, res);
  } catch (err) {
    console.error('ALL /api/storage/delete error:', err);
    res.status(500).json({ ok: false, error: 'Gagal menghapus lampiran di Supabase Storage.' });
  }
});

// Unified /api/index dispatcher parity for Express & fallback ?__path= requests
app.all('/api/index', async (req, res) => {
  try {
    const rawQ = req.query?.__path ?? req.query?.path ?? '';
    const qStr = Array.isArray(rawQ) ? rawQ.join('/') : String(rawQ || '');
    const segments = qStr.replace(/^\/?(?:api\/)?/, '').split('/').filter(Boolean);
    const head = segments[0] || '';

    if (head === '' || head === 'health') {
      const info = getStorageInfo();
      return res.status(200).json({ status: 'ok', ...info, timestamp: new Date().toISOString() });
    }
    if (head === 'state') {
      if (req.method === 'GET') return await handleGetState(req, res);
      if (req.method === 'POST') {
        const db = await readDb({ bypassCache: true });
        const adminCtx = await requireAdminOrReject(req, res, db, 'state');
        if (!adminCtx) return;
        const safeCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
        if (!safeCheck.valid) return res.status(400).json({ error: safeCheck.error });
        const info = getStorageInfo();
        const result = await applyStateUpdate(safeCheck.value, 'ADMIN_UTAMA');
        if (result.ok && result.updated) {
          return res.json({
            success: true,
            lastUpdated: result.updated.lastUpdated,
            data: buildAdminStateResponse(result.updated),
            ...info
          });
        }
        return res.status(500).json({ error: 'Gagal menyimpan basis data ke server' });
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }
    if (head === 'auth') return await handleAuthAction(segments[1] || '', req, res);
    if (head === 'staff') {
      if (segments[1] === 'submissions') return await handleStaffSubmission(req, res);
      if (segments[1] === 'self-save') return await handleStaffSelfSave(req, res);
      return res.status(404).json({ error: `Endpoint staff tidak ditemukan: /api/staff/${segments[1] || ''}` });
    }
    if (head === 'admin') return await handleAdminRoute(segments.slice(1), req, res);
    if (head === 'crud') return await handleProtectedCrud(segments[1] || '', segments[2] || '', req, res);
    if (head === 'backup') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      return await handleProtectedBackupDownload(req, res);
    }
    if (head === 'access-users') {
      if (req.method !== 'DELETE') return res.status(405).json({ error: 'Method not allowed' });
      return await handleProtectedDeleteAccessUser(segments[1] || '', req, res);
    }
    if (head === 'storage') {
      const action = segments[1] || '';
      if (action === 'upload') return await handleStorageUpload(req, res);
      if (action === 'delete') return await handleStorageDelete(req, res);
      return res.status(404).json({ ok: false, error: `Endpoint storage tidak ditemukan: ${action}` });
    }
    if (head === 'gemini') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const action = segments[1] || '';
      const db = await readDbModules([STORAGE_MODULES.USERS]);
      const authCtx = await requireStaffForAdminOrReject(req, res, db, `gemini/${action}`);
      if (!authCtx) return;
      const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
      if (!bodyCheck.valid) return res.status(400).json({ error: bodyCheck.error });
      const body = bodyCheck.value || {};
      if (action === 'analyze-monthly') return res.status(200).json(await handleAnalyzeMonthly(body));
      if (action === 'analyze-annual') return res.status(200).json(await handleAnalyzeAnnual(body));
      if (action === 'draft-task') return res.status(200).json(await handleDraftTask(body));
      if (action === 'suggest-categories') return res.status(200).json(await handleSuggestCategories(body));
      if (action === 'analyze-inventory') return res.status(200).json(await handleAnalyzeInventory(body));
      if (action === 'generate-task-description') {
        const result = await handleGenerateTaskDescription(body);
        return res.status(result.status).json(result.payload);
      }
      if (action === 'audit-document') return res.status(200).json(await handleAuditDocument(body));
      if (action === 'assistant') return res.status(200).json(await handleAssistant(body));
      return res.status(404).json({ error: `Endpoint AI tidak ditemukan: ${action}` });
    }
    return res.status(404).json({ error: `Endpoint API tidak ditemukan: /api/${segments.join('/')}` });
  } catch (err) {
    console.error('ALL /api/index error:', err);
    return res.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server Database Admin.' });
  }
});

// ========================================================
// GEMINI AI ROUTES (PROTECTED: STAFF OR ADMIN ONLY)
// ========================================================
app.use('/api/gemini', async (req, res, next) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const db = await readDbModules([STORAGE_MODULES.USERS]);
    const authCtx = await requireStaffForAdminOrReject(req, res, db, `gemini${req.path || ''}`);
    if (!authCtx) return;
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) {
      return res.status(400).json({ error: bodyCheck.error });
    }
    req.body = bodyCheck.value || {};
    next();
  } catch (err) {
    console.error('AUTH /api/gemini middleware error:', err);
    return res.status(500).json({ error: 'Terjadi kesalahan autentikasi layanan AI.' });
  }
});

app.post('/api/gemini/analyze-monthly', async (req, res) => {
  try {
    res.json(await handleAnalyzeMonthly(req.body));
  } catch (err) {
    console.error('POST /api/gemini/analyze-monthly error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pemrosesan AI' });
  }
});

app.post('/api/gemini/analyze-annual', async (req, res) => {
  try {
    res.json(await handleAnalyzeAnnual(req.body));
  } catch (err) {
    console.error('POST /api/gemini/analyze-annual error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pemrosesan AI' });
  }
});

app.post('/api/gemini/draft-task', async (req, res) => {
  try {
    res.json(await handleDraftTask(req.body));
  } catch (err) {
    console.error('POST /api/gemini/draft-task error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pemrosesan AI' });
  }
});

app.post('/api/gemini/suggest-categories', async (req, res) => {
  try {
    res.json(await handleSuggestCategories(req.body));
  } catch (err) {
    console.error('POST /api/gemini/suggest-categories error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pemrosesan AI' });
  }
});

app.post('/api/gemini/analyze-inventory', async (req, res) => {
  try {
    res.json(await handleAnalyzeInventory(req.body));
  } catch (err) {
    console.error('POST /api/gemini/analyze-inventory error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pemrosesan AI' });
  }
});

app.post('/api/gemini/generate-task-description', async (req, res) => {
  try {
    const result = await handleGenerateTaskDescription(req.body);
    res.status(result.status).json(result.payload);
  } catch (err) {
    console.error('POST /api/gemini/generate-task-description error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pemrosesan AI' });
  }
});

app.post('/api/gemini/audit-document', async (req, res) => {
  try {
    res.json(await handleAuditDocument(req.body));
  } catch (err) {
    console.error('POST /api/gemini/audit-document error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pemrosesan AI' });
  }
});

app.post('/api/gemini/assistant', async (req, res) => {
  try {
    res.json(await handleAssistant(req.body));
  } catch (err) {
    console.error('POST /api/gemini/assistant error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pemrosesan AI' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  app.use('/api', (req, res) => {
    res.status(404).json({ error: `Endpoint API tidak ditemukan: ${req.originalUrl}` });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer }
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server SI-OPS Database Admin Satu Pintu berjalan pada http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Gagal menjalankan server:', err);
});
