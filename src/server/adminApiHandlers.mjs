import crypto from 'crypto';
import {
  checkLoginRateLimit,
  clearSessionCookie,
  computePasswordFingerprint,
  extractBearerToken,
  extractSessionCookie,
  getAdminPasscodeEnv,
  hashSecret,
  resetLoginRateLimit,
  sanitizeAccessUserForClient,
  setSessionCookie,
  signSessionToken,
  timingSafeEqualStr,
  verifySecret,
  verifySessionToken
} from './authSecurity.mjs';
import {
  ALL_STORAGE_MODULES,
  DEFAULT_ACCESS_RULES,
  DEFAULT_ADMIN_RECOVERY_EMAIL,
  DEFAULT_WELCOME_HEADLINE,
  DEFAULT_WELCOME_SUBHEADLINE,
  STORAGE_MODULES,
  VALID_COLLECTIONS,
  appendAuditLog,
  buildAdminStateResponse,
  buildPublicStateResponse,
  buildStaffStateResponse,
  createBackupSnapshot,
  deleteAccessUserFromDb,
  getStorageInfo,
  isRecordGlobalTombstoned,
  maskEmailAddress,
  maybeRunScheduledBackup,
  normalizeUserSchoolIdentity,
  purgeSoftDeletedRecord,
  readDb,
  readDbModules,
  resolveApprovedSchoolHeader,
  resolveConfiguredAdminRecoveryEmail,
  restoreSoftDeletedRecord,
  rollbackMigration,
  runDataMigration,
  sanitizeAdminProfile,
  softDeleteRecord,
  validateBackgroundConfigInput,
  verifyUserCredentials,
  withDbWriteLock,
  writeDb
} from './cloudDb.mjs';
import { getMailProviderStatus, sendAdminResetCodeEmail } from './mailService.mjs';
import {
  DEFAULT_DATABASE_QUOTA_BYTES,
  checkWriteCapacity,
  computeDatabaseMetrics,
  getByteSize,
  isValidIdentifier,
  sanitizeAndInspectPayload,
  validateRecordForCollection
} from './dbValidator.mjs';
import {
  cleanupOrphanStorageFromRemovedValues,
  offloadBase64AttachmentsInPayload,
  resolveStorageFolderForCollection
} from './supabaseStorage.mjs';

const VALID_ROLES = ['TU', 'PENJAGA', 'SERVICE', 'PERPUS', 'LAB_IPA'];

const ROLE_LABELS_MAP = {
  TU: 'Tata Usaha (TU)',
  PENJAGA: 'Penjaga Sekolah',
  SERVICE: 'Service (Kebersihan)',
  PERPUS: 'Layanan Perpustakaan',
  LAB_IPA: 'Laboratorium IPA'
};

export function parseJsonBody(raw) {
  if (!raw) return {};
  if (Buffer.isBuffer(raw)) {
    try {
      return JSON.parse(raw.toString('utf8'));
    } catch {
      return {};
    }
  }
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw;
}

function getClientIpKey(req) {
  if (process.env.VERCEL && req?.headers?.['x-real-ip']) {
    return String(req.headers['x-real-ip']).trim();
  }
  if (typeof req?.ip === 'string' && req.ip.trim()) {
    return req.ip.trim();
  }
  return String(req?.socket?.remoteAddress || 'client').trim();
}

const SIMPLE_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function isValidEmailFormat(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length >= 5 && trimmed.length <= 160 && SIMPLE_EMAIL_REGEX.test(trimmed);
}

function getAuthorizedAdminRecoveryEmails(db) {
  const candidates = new Set();
  const envEmail = (process.env.ADMIN_RECOVERY_EMAIL || '').trim().toLowerCase();
  if (isValidEmailFormat(envEmail)) candidates.add(envEmail);

  const accRecovery = String(db?.adminAccount?.recoveryEmail || '').trim().toLowerCase();
  if (isValidEmailFormat(accRecovery) && accRecovery !== 'admin@sekolah.local') {
    candidates.add(accRecovery);
  }

  const accEmail = String(db?.adminAccount?.email || '').trim().toLowerCase();
  if (isValidEmailFormat(accEmail) && accEmail !== 'admin@sekolah.local') {
    candidates.add(accEmail);
  }

  if (candidates.size === 0) {
    candidates.add(DEFAULT_ADMIN_RECOVERY_EMAIL.toLowerCase());
  }
  return Array.from(candidates);
}

async function handleAdminResetRequest(req, res, db) {
  const ipKey = getClientIpKey(req);
  const rate = checkLoginRateLimit(`admin-reset-req:${ipKey}`, 6, 15 * 60 * 1000);
  if (!rate.allowed) {
    return res.status(429).json({
      ok: false,
      error: `Terlalu banyak permintaan kode reset Admin. Silakan coba lagi dalam ${rate.retryAfterSec} detik.`
    });
  }

  const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
  if (!bodyCheck.valid) {
    return res.status(400).json({ ok: false, error: bodyCheck.error });
  }

  const cleanEmail = String(bodyCheck.value?.email || '').trim().toLowerCase();
  if (!isValidEmailFormat(cleanEmail)) {
    return res.status(400).json({
      ok: false,
      error: 'Masukkan alamat email pemulihan Admin yang valid.'
    });
  }

  const mailStatus = getMailProviderStatus();
  if (!mailStatus.configured) {
    return res.status(503).json({
      ok: false,
      emailProviderMissing: true,
      error:
        'Layanan pengiriman email server belum dikonfigurasi. Tambahkan SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (atau RESEND_API_KEY) pada pengaturan environment / Secrets server agar kode reset dapat dikirim ke email pemulihan Admin.'
    });
  }

  const existingReset = db.adminAccountReset;
  const lastSentMs = existingReset?.lastSentAt ? Date.parse(existingReset.lastSentAt) : 0;
  if (lastSentMs && Date.now() - lastSentMs < 45 * 1000) {
    const waitSec = Math.max(1, Math.ceil((45 * 1000 - (Date.now() - lastSentMs)) / 1000));
    return res.status(429).json({
      ok: false,
      error: `Tunggu ${waitSec} detik sebelum meminta kode verifikasi baru.`
    });
  }

  const authorizedEmails = getAuthorizedAdminRecoveryEmails(db);
  const isAuthorizedEmail = authorizedEmails.some(allowed => timingSafeEqualStr(cleanEmail, allowed));

  if (isAuthorizedEmail) {
    const code = crypto.randomInt(100000, 1000000).toString();
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    db.adminAccountReset = {
      emailFingerprint: computePasswordFingerprint(cleanEmail, db.serverSecurityPepper),
      codeHash: await hashSecret(code),
      createdAt: nowIso,
      lastSentAt: nowIso,
      expiresAt,
      attempts: 0,
      maxAttempts: 5
    };

    try {
      const sendResult = await sendAdminResetCodeEmail({
        toEmail: cleanEmail,
        code,
        expiresMinutes: 15,
        currentUsername: db.adminAccount?.username || 'admin'
      });
      if (!sendResult.ok) {
        delete db.adminAccountReset;
        appendAuditLog(db, {
          actor: 'ADMIN_RECOVERY',
          actorRole: 'PUBLIC',
          action: 'ADMIN_RESET_EMAIL_FAILED',
          targetDatabase: 'system',
          status: 'FAILED',
          detail: 'Gagal mengirim email kode verifikasi reset Admin.'
        });
        await writeDb(db);
        return res.status(502).json({
          ok: false,
          error: sendResult.error || 'Gagal mengirim email verifikasi dari server.'
        });
      }
    } catch {
      delete db.adminAccountReset;
      appendAuditLog(db, {
        actor: 'ADMIN_RECOVERY',
        actorRole: 'PUBLIC',
        action: 'ADMIN_RESET_EMAIL_FAILED',
        targetDatabase: 'system',
        status: 'FAILED',
        detail: 'Transport email server gagal saat mengirim kode reset Admin.'
      });
      await writeDb(db);
      return res.status(502).json({
        ok: false,
        error: 'Gagal mengirim email verifikasi. Periksa konfigurasi SMTP / Resend di server.'
      });
    }

    appendAuditLog(db, {
      actor: 'ADMIN_RECOVERY',
      actorRole: 'PUBLIC',
      action: 'ADMIN_RESET_REQUESTED',
      targetDatabase: 'system',
      status: 'SUCCESS',
      detail: 'Kode verifikasi reset username & sandi Admin dikirim ke email pemulihan terdaftar.'
    });
    await writeDb(db);
  } else {
    appendAuditLog(db, {
      actor: ipKey,
      actorRole: 'PUBLIC',
      action: 'ADMIN_RESET_REQUESTED',
      targetDatabase: 'system',
      status: 'DENIED',
      detail: 'Permintaan reset Admin dengan alamat email yang tidak terdaftar.'
    });
    await writeDb(db);
  }

  return res.status(200).json({
    ok: true,
    message:
      'Jika email sesuai dengan email pemulihan Admin yang terdaftar, kode verifikasi 6 digit telah dikirim. Periksa kotak masuk atau folder spam (berlaku 15 menit).'
  });
}

async function handleAdminResetConfirm(req, res, db) {
  const ipKey = getClientIpKey(req);
  const rate = checkLoginRateLimit(`admin-reset-confirm:${ipKey}`, 10, 15 * 60 * 1000);
  if (!rate.allowed) {
    return res.status(429).json({
      ok: false,
      error: `Terlalu banyak percobaan verifikasi reset Admin. Coba lagi dalam ${rate.retryAfterSec} detik.`
    });
  }

  const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
  if (!bodyCheck.valid) {
    return res.status(400).json({ ok: false, error: bodyCheck.error });
  }

  const payload = bodyCheck.value || {};
  const cleanEmail = String(payload.email || '').trim().toLowerCase();
  const cleanCode = String(payload.code || '').trim();
  const newUsername = String(payload.newUsername || '').trim();
  const newPassword = String(payload.newPassword || '').trim();

  if (!isValidEmailFormat(cleanEmail)) {
    return res.status(400).json({ ok: false, error: 'Masukkan alamat email pemulihan Admin yang valid.' });
  }
  if (!/^\d{6}$/.test(cleanCode)) {
    return res.status(400).json({ ok: false, error: 'Kode verifikasi wajib berupa 6 digit angka.' });
  }
  if (!newUsername || newUsername.length < 3 || newUsername.length > 50) {
    return res.status(400).json({ ok: false, error: 'Username Admin baru wajib 3 sampai 50 karakter.' });
  }
  if (!/^[a-zA-Z0-9._@-]+$/.test(newUsername)) {
    return res.status(400).json({
      ok: false,
      error: 'Username Admin hanya boleh berisi huruf, angka, titik (.), garis bawah (_), hubung (-), atau @.'
    });
  }
  if (
    (db.accessUsers || []).some(
      u => u && u.username.toLowerCase() === newUsername.toLowerCase() && u.status !== 'REJECTED'
    )
  ) {
    return res.status(409).json({
      ok: false,
      error: `Username "@${newUsername}" sudah digunakan oleh akun operator layanan.`
    });
  }

  const envPass = getAdminPasscodeEnv();
  if (envPass) {
    return res.status(409).json({
      ok: false,
      error:
        'Sandi Admin saat ini dikunci oleh environment variable ADMIN_PASSCODE di server. Perbarui atau kosongkan ADMIN_PASSCODE di pengaturan Secrets server agar reset sandi dapat diterapkan.'
    });
  }

  if (!newPassword || newPassword.length < 6 || newPassword.length > 100) {
    return res.status(400).json({ ok: false, error: 'Sandi Admin baru minimal 6 karakter.' });
  }

  const resetChallenge = db.adminAccountReset;
  if (!resetChallenge || typeof resetChallenge !== 'object') {
    return res.status(400).json({
      ok: false,
      error: 'Belum ada kode verifikasi aktif. Silakan kirim ulang kode verifikasi ke email pemulihan Admin.'
    });
  }

  const expiresMs = Date.parse(resetChallenge.expiresAt || '');
  if (!expiresMs || Date.now() > expiresMs) {
    delete db.adminAccountReset;
    await writeDb(db);
    return res.status(400).json({
      ok: false,
      error: 'Kode verifikasi sudah kedaluwarsa. Silakan minta kode baru.'
    });
  }

  const submittedEmailFp = computePasswordFingerprint(cleanEmail, db.serverSecurityPepper);
  const emailMatches = timingSafeEqualStr(submittedEmailFp, String(resetChallenge.emailFingerprint || ''));
  const codeMatches = await verifySecret(cleanCode, String(resetChallenge.codeHash || ''));

  if (!emailMatches || !codeMatches) {
    const nextAttempts = Number(resetChallenge.attempts || 0) + 1;
    const maxAttempts = Number(resetChallenge.maxAttempts || 5);
    if (nextAttempts >= maxAttempts) {
      delete db.adminAccountReset;
    } else {
      db.adminAccountReset = {
        ...resetChallenge,
        attempts: nextAttempts
      };
    }
    appendAuditLog(db, {
      actor: ipKey,
      actorRole: 'PUBLIC',
      action: 'ADMIN_RESET_VERIFY_FAILED',
      targetDatabase: 'system',
      status: 'DENIED',
      detail: 'Kode verifikasi atau email pemulihan Admin tidak cocok saat konfirmasi reset.'
    });
    await writeDb(db);
    return res.status(401).json({
      ok: false,
      error:
        nextAttempts >= maxAttempts
          ? 'Terlalu banyak kode salah. Kode verifikasi dibatalkan, silakan minta kode baru.'
          : 'Email atau kode verifikasi tidak sesuai.'
    });
  }

  const nowIso = new Date().toISOString();
  const nextHash = await hashSecret(newPassword);
  const existingAdmin = db.adminAccount || {
    id: 'admin-root',
    role: 'ADMIN',
    status: 'ACTIVE',
    createdAt: nowIso
  };
  const resolvedRecoveryEmail = resolveConfiguredAdminRecoveryEmail(existingAdmin);

  const nextTokenVersion = (Number(existingAdmin?.tokenVersion) || 0) + 1;
  db.adminAccount = {
    ...existingAdmin,
    username: newUsername,
    email:
      existingAdmin.email && existingAdmin.email !== 'admin@sekolah.local'
        ? existingAdmin.email
        : resolvedRecoveryEmail,
    recoveryEmail: resolvedRecoveryEmail,
    namaLengkap: existingAdmin.namaLengkap || 'Administrator Utama',
    role: 'ADMIN',
    status: 'ACTIVE',
    passwordHash: nextHash,
    isDefaultCredentials: false,
    tokenVersion: nextTokenVersion,
    updatedAt: nowIso
  };
  db.adminCredentialHash = nextHash;
  delete db.adminAccountReset;

  resetLoginRateLimit(`admin:${ipKey}`);
  resetLoginRateLimit(`staff:${ipKey}`);
  resetLoginRateLimit(`admin-reset-confirm:${ipKey}`);

  appendAuditLog(db, {
    actor: newUsername,
    actorRole: 'ADMIN',
    action: 'ADMIN_PASSWORD_RESET_VIA_EMAIL',
    targetDatabase: 'system',
    status: 'SUCCESS',
    detail: `Username & sandi Admin berhasil direset melalui verifikasi email pemulihan (@${newUsername}).`
  });
  await writeDb(db);

  const issued = signSessionToken(
    {
      sub: db.adminAccount.id,
      username: db.adminAccount.username,
      namaLengkap: db.adminAccount.namaLengkap,
      role: 'ADMIN',
      sessionType: 'admin',
      tv: nextTokenVersion
    },
    undefined,
    db.serverSecurityPepper
  );
  setSessionCookie(res, issued.token);

  return res.status(200).json({
    ok: true,
    token: issued.token,
    expiresAt: issued.expiresAt,
    adminProfile: sanitizeAdminProfile(db.adminAccount),
    message: `Username (@${db.adminAccount.username}) dan sandi Admin baru berhasil disimpan! Anda langsung masuk ke Konsol Admin.`
  });
}

export async function resolveAuthContext(req, db) {
  const token = extractBearerToken(req) || extractSessionCookie(req);
  if (!token) {
    return { authenticated: false, isAdmin: false, isStaff: false, session: null, userRecord: null };
  }
  const session = verifySessionToken(token, db?.serverSecurityPepper);
  if (!session) {
    return { authenticated: false, isAdmin: false, isStaff: false, session: null, userRecord: null, expired: true };
  }
  if (session.sessionType === 'admin' && session.role === 'ADMIN') {
    const activeAdminTv = Number(db?.adminAccount?.tokenVersion || 0);
    if (Number(session.tv || 0) !== activeAdminTv) {
      return { authenticated: false, isAdmin: false, isStaff: false, session: null, userRecord: null, expired: true };
    }
    return { authenticated: true, isAdmin: true, isStaff: false, session, userRecord: null };
  }
  if (session.sessionType === 'staff' && session.sub) {
    const userRecord = (db.accessUsers || []).find(u => u && u.id === session.sub);
    if (!userRecord || userRecord.status !== 'APPROVED') {
      return { authenticated: false, isAdmin: false, isStaff: false, session: null, userRecord: null };
    }
    const activeUserTv = Number(userRecord.tokenVersion || 0);
    if (Number(session.tv || 0) !== activeUserTv) {
      return { authenticated: false, isAdmin: false, isStaff: false, session: null, userRecord: null, expired: true };
    }
    return { authenticated: true, isAdmin: false, isStaff: true, session, userRecord };
  }
  return { authenticated: false, isAdmin: false, isStaff: false, session: null, userRecord: null };
}

export async function requireAdminOrReject(req, res, db, attemptedTarget = 'admin-endpoint') {
  const ctx = await resolveAuthContext(req, db);
  if (ctx.isAdmin) {
    return ctx;
  }
  appendAuditLog(db, {
    actor: ctx.session?.username || getClientIpKey(req),
    actorRole: ctx.isStaff ? ctx.session.role : 'PUBLIC',
    action: 'UNAUTHORIZED_ADMIN_ATTEMPT',
    targetDatabase: attemptedTarget,
    status: 'DENIED',
    detail: `Percobaan akses endpoint Admin ditolak (${req.method} ${req.url || attemptedTarget}).`
  });
  await writeDb(db);

  res.status(ctx.authenticated ? 403 : 401).json({
    error: ctx.authenticated
      ? 'Akses ditolak: Operasi baca/tulis/hapus langsung dan pengelolaan database hanya diizinkan untuk Admin.'
      : 'Otorisasi Admin diperlukan. Silakan masuk sebagai Admin terlebih dahulu.',
    code: ctx.authenticated ? 'ADMIN_FORBIDDEN' : 'ADMIN_AUTH_REQUIRED'
  });
  return null;
}

export async function requireStaffForAdminOrReject(req, res, db, attemptedTarget = 'staff-endpoint') {
  const ctx = await resolveAuthContext(req, db);
  if (ctx.isAdmin || ctx.isStaff) {
    return ctx;
  }
  res.status(401).json({
    error: 'Sesi pengguna tidak valid atau telah berakhir. Silakan masuk kembali.',
    code: 'AUTH_REQUIRED'
  });
  return null;
}

export async function requireStaffOrAdminOrReject(req, res, db, attemptedTarget = 'staff-endpoint') {
  return await requireStaffForAdminOrReject(req, res, db, attemptedTarget);
}

// =====================================================================
// 1. STATE & BOOTSTRAP HANDLERS
// =====================================================================

export async function handleGetState(req, res) {
  const db = await readDb();
  const info = getStorageInfo();
  const ctx = await resolveAuthContext(req, db);
  const envPass = getAdminPasscodeEnv();

  if (ctx.isAdmin) {
    maybeRunScheduledBackup(db);
    return res.status(200).json({
      initialized: true,
      accessLevel: 'ADMIN',
      adminSetupRequired: false,
      data: buildAdminStateResponse(db),
      ...info
    });
  }

  if (ctx.isStaff) {
    return res.status(200).json({
      initialized: true,
      accessLevel: 'STAFF',
      adminSetupRequired: false,
      data: buildStaffStateResponse(db, ctx.session),
      ...info
    });
  }

  return res.status(200).json({
    initialized: true,
    accessLevel: 'PUBLIC',
    adminSetupRequired: false,
    data: buildPublicStateResponse(db),
    ...info
  });
}

// =====================================================================
// 2. PUBLIC & STAFF AUTHENTICATION HANDLERS (/api/auth/*)
// =====================================================================

export async function handleAuthAction(action, req, res) {
  const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
  if (!bodyCheck.valid) {
    return res.status(400).json({ ok: false, message: bodyCheck.error, error: bodyCheck.error });
  }
  const body = bodyCheck.value || {};
  const authModulesMap = {
    register: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    login: [STORAGE_MODULES.USERS, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    session: [STORAGE_MODULES.USERS, STORAGE_MODULES.SETTINGS],
    'status-lookup': [STORAGE_MODULES.USERS, STORAGE_MODULES.SETTINGS],
    refresh: [STORAGE_MODULES.USERS, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    'request-reset': [STORAGE_MODULES.USERS, STORAGE_MODULES.AUDIT_LOGS],
    'admin-reset-request': [STORAGE_MODULES.USERS, STORAGE_MODULES.AUDIT_LOGS],
    'admin-reset-confirm': [STORAGE_MODULES.USERS, STORAGE_MODULES.AUDIT_LOGS],
    'change-password': [STORAGE_MODULES.USERS, STORAGE_MODULES.AUDIT_LOGS],
    logout: [],
  };
  const isMutatingAuth = !['session', 'status-lookup', 'logout'].includes(action) && req.method === 'POST';
  const db = await readDbModules(
    authModulesMap[action] || [STORAGE_MODULES.USERS, STORAGE_MODULES.AUDIT_LOGS],
    { bypassCache: isMutatingAuth }
  );

  if (action === 'session' && (req.method === 'GET' || req.method === 'POST')) {
    const ctx = await resolveAuthContext(req, db);
    if (ctx.isStaff && ctx.userRecord) {
      const issued = signSessionToken(
        {
          sub: ctx.userRecord.id,
          username: ctx.userRecord.username,
          namaLengkap: ctx.userRecord.namaLengkap,
          role: ctx.userRecord.role,
          sessionType: 'staff',
          tv: Number(ctx.userRecord.tokenVersion || 0)
        },
        undefined,
        db.serverSecurityPepper
      );
      setSessionCookie(res, issued.token);
      return res.status(200).json({
        ok: true,
        authenticated: true,
        isAdmin: false,
        token: issued.token,
        expiresAt: issued.expiresAt,
        requiresPasswordChange: Boolean(ctx.userRecord.mustChangePassword),
        user: sanitizeAccessUserForClient(ctx.userRecord, { includeTempResetCode: true }),
        approvedSchoolHeader: resolveApprovedSchoolHeader(db, ctx.userRecord)
      });
    }
    if (ctx.isAdmin) {
      const adminAcc = db.adminAccount;
      const issuedAdmin = signSessionToken(
        {
          sub: adminAcc?.id || 'admin-root',
          username: adminAcc?.username || 'admin',
          namaLengkap: adminAcc?.namaLengkap || 'Administrator Utama',
          role: 'ADMIN',
          sessionType: 'admin',
          tv: Number(adminAcc?.tokenVersion || 0)
        },
        undefined,
        db.serverSecurityPepper
      );
      setSessionCookie(res, issuedAdmin.token);
      return res.status(200).json({
        ok: true,
        authenticated: true,
        isAdmin: true,
        token: issuedAdmin.token,
        expiresAt: issuedAdmin.expiresAt,
        adminProfile: sanitizeAdminProfile(adminAcc)
      });
    }
    if (ctx.expired) {
      clearSessionCookie(res);
    }
    return res.status(200).json({ ok: true, authenticated: false });
  }

  if (action === 'logout' && (req.method === 'POST' || req.method === 'GET')) {
    clearSessionCookie(res);
    return res.status(200).json({ ok: true, message: 'Sesi berhasil diakhiri.' });
  }

  if (action === 'register' && req.method === 'POST') {
    const regRate = checkLoginRateLimit(`register:${getClientIpKey(req)}`, 10, 10 * 60 * 1000);
    if (!regRate.allowed) {
      return res.status(429).json({
        ok: false,
        message: `Terlalu banyak pengajuan pendaftaran dari perangkat ini. Silakan coba lagi dalam ${regRate.retryAfterSec} detik.`
      });
    }
    const namaLengkap = String(body.namaLengkap || '').trim();
    const username = String(body.username || '').trim();
    const role = String(body.role || 'TU').trim();
    const password = String(body.password || '').trim();
    const usernameKey = username.toLowerCase();

    if (!namaLengkap || !username || !password) {
      return res.status(400).json({ ok: false, message: 'Nama lengkap, nama pengguna, dan sandi wajib diisi.' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ ok: false, message: 'Layanan operasional yang dipilih tidak valid.' });
    }
    if (username.length < 3 || username.length > 50) {
      return res.status(400).json({ ok: false, message: 'Nama pengguna harus 3 sampai 50 karakter.' });
    }
    const activeAdminUsername = String(db.adminAccount?.username || 'admin').trim().toLowerCase();
    if (['admin', 'administrator', 'superadmin', 'root', activeAdminUsername].includes(usernameKey)) {
      return res.status(400).json({
        ok: false,
        message: 'Nama pengguna tersebut khusus untuk Administrator sistem.'
      });
    }
    if (password.length < 4 || password.length > 64) {
      return res.status(400).json({ ok: false, message: 'Sandi minimal 4 karakter.' });
    }

    const cap = checkWriteCapacity(db, 'accessUsers', 1024);
    if (!cap.allowed) {
      return res.status(cap.status).json({ ok: false, message: cap.error });
    }

    const rules = { ...DEFAULT_ACCESS_RULES, ...(db.accessRules || {}) };
    const existingUsers = Array.isArray(db.accessUsers) ? db.accessUsers : [];

    if (rules.enforceSingleServicePerUser) {
      const existingByUsername = existingUsers.find(
        u => u.username.toLowerCase() === usernameKey && u.status !== 'REJECTED'
      );
      if (existingByUsername) {
        return res.status(409).json({
          ok: false,
          message: `Pendaftaran ditolak! Nama pengguna "@${existingByUsername.username}" sudah terdaftar untuk layanan ${ROLE_LABELS_MAP[existingByUsername.role]}. Satu pengguna hanya diperbolehkan mendaftar pada satu layanan.`
        });
      }
    } else {
      const sameRoleDup = existingUsers.find(
        u => u.username.toLowerCase() === usernameKey && u.role === role && u.status !== 'REJECTED'
      );
      if (sameRoleDup) {
        return res.status(409).json({
          ok: false,
          message: `Nama pengguna "@${sameRoleDup.username}" sudah terdaftar untuk layanan ${ROLE_LABELS_MAP[role]}.`
        });
      }
    }

    const fp = computePasswordFingerprint(password, db.serverSecurityPepper);
    if (rules.enforceUniquePassword) {
  let dupPass = null;
for (const u of existingUsers) {
  if (u.username.toLowerCase() === usernameKey) continue;
  const isMatch = u.passwordFingerprint
    ? u.passwordFingerprint === fp
    : await verifyUserCredentials(u, password);
  if (isMatch) {
    dupPass = u;
    break;
  }
}
      if (dupPass) {
        return res.status(409).json({
          ok: false,
          message: `Sandi ditolak! Kombinasi sandi tersebut sudah dipakai oleh pengguna lain. Buat sandi unik Anda sendiri.`
        });
      }
    }

    const now = new Date().toISOString();
    const initialStatus = rules.requireAdminApproval ? 'PENDING' : 'APPROVED';
    const schoolIdentity = normalizeUserSchoolIdentity(
      body.schoolIdentity ||
        (body.namaSekolah
          ? {
              namaSekolah: body.namaSekolah,
              pemerintahDaerah: body.pemerintahDaerah,
              dinasPendidikan: body.dinasPendidikan,
              kabupatenKota: body.kabupatenKota,
              npsn: body.npsn
            }
          : null)
    );
    const newUser = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      namaLengkap,
      username,
      role,
      ...(schoolIdentity ? { schoolIdentity } : {}),
      passwordHash: await hashSecret(password),
      passwordFingerprint: fp,
      status: initialStatus,
      createdAt: now,
      approvedAt: initialStatus === 'APPROVED' ? now : undefined,
      mustChangePassword: false,
      passwordChangeHistory: [
        {
          changedAt: now,
          source: 'USER_CHANGE',
          maskedPreview: '••••••'
        }
      ]
    };

    db.accessUsers = [newUser, ...existingUsers];
    db.deletedAccessUserIds = (db.deletedAccessUserIds || []).filter(id => id !== newUser.id);
    appendAuditLog(db, {
      actor: username,
      actorRole: role,
      action: 'USER_REGISTER',
      targetDatabase: 'accessUsers',
      targetId: newUser.id,
      status: 'SUCCESS',
      detail: `Pendaftaran akun baru @${username} (${ROLE_LABELS_MAP[role]}) dengan status ${initialStatus}.`
    });

    await writeDb(db);
    return res.status(201).json({
      ok: true,
      user: sanitizeAccessUserForClient(newUser),
      message:
        initialStatus === 'PENDING'
          ? `Pengajuan akun @${username} untuk layanan ${ROLE_LABELS_MAP[role]} berhasil dikirim ke Database Admin! Status saat ini: MENUNGGU PERSETUJUAN ADMIN.`
          : `Akun @${username} untuk layanan ${ROLE_LABELS_MAP[role]} berhasil dibuat dan aktif.`
    });
  }

  if (action === 'login' && req.method === 'POST') {
    const rate = checkLoginRateLimit(`staff:${getClientIpKey(req)}`, 15, 5 * 60 * 1000);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        message: `Terlalu banyak percobaan masuk. Coba lagi dalam ${rate.retryAfterSec} detik.`
      });
    }

    const cleanUsername = String(body.username || '').trim();
    const cleanPassword = String(body.password || '').trim();
    const expectedRole = body.expectedRole ? String(body.expectedRole).trim() : undefined;

    if (!cleanUsername || !cleanPassword) {
      return res.status(400).json({ ok: false, message: 'Nama pengguna dan sandi wajib diisi.' });
    }

    const rules = { ...DEFAULT_ACCESS_RULES, ...(db.accessRules || {}) };
    const matchingUsers = (db.accessUsers || []).filter(
      u => u.username.toLowerCase() === cleanUsername.toLowerCase()
    );

    const adminAcc = db.adminAccount;
    const idLower = cleanUsername.toLowerCase();
    const matchesAdminId = Boolean(
      adminAcc &&
        !expectedRole &&
        (idLower === String(adminAcc.username || 'admin').toLowerCase() ||
          (adminAcc.email && idLower === String(adminAcc.email).toLowerCase()))
    );

    // Determine whether staff account(s) should handle this login BEFORE any Admin portal fallback
    let verifiedStaffCandidate = null;
    if (matchingUsers.length > 0) {
      if (expectedRole) {
        if (rules.enforceSingleServicePerUser && matchingUsers[0].role !== expectedRole) {
          return res.status(403).json({
            ok: false,
            message: `Akses layanan ditolak! Pengguna "@${matchingUsers[0].username}" hanya terdaftar untuk layanan ${ROLE_LABELS_MAP[matchingUsers[0].role]}.`
          });
        }
        verifiedStaffCandidate = matchingUsers.find(u => u.role === expectedRole) || null;
        if (!verifiedStaffCandidate) {
          return res.status(403).json({
            ok: false,
            message: `Pengguna "@${cleanUsername}" tidak memiliki akses untuk layanan ${ROLE_LABELS_MAP[expectedRole]}.`
          });
        }
      } else {
        for (const u of matchingUsers) {
          if (await verifyUserCredentials(u, cleanPassword)) {
            verifiedStaffCandidate = u;
            break;
          }
        }
      }
    }

    // Authenticate as Admin ONLY when not entering a service card AND no verified staff user matched
    if (matchesAdminId && (!verifiedStaffCandidate || expectedRole === undefined && idLower === 'admin')) {
      const staffOwnsCredentials = Boolean(
        verifiedStaffCandidate && (await verifyUserCredentials(verifiedStaffCandidate, cleanPassword))
      );
      if (!staffOwnsCredentials) {
        if (adminAcc.status !== 'ACTIVE') {
          return res.status(403).json({ ok: false, message: 'Akun Admin sedang nonaktif.' });
        }
        const envPass = getAdminPasscodeEnv();
        const adminPassOk = envPass
          ? timingSafeEqualStr(cleanPassword, envPass)
          : await verifySecret(cleanPassword, adminAcc.passwordHash || db.adminCredentialHash);
        if (adminPassOk) {
          resetLoginRateLimit(`staff:${getClientIpKey(req)}`);
          maybeRunScheduledBackup(db);
          appendAuditLog(db, {
            actor: adminAcc.username,
            actorRole: 'ADMIN',
            action: 'ADMIN_LOGIN_SUCCESS',
            targetDatabase: 'system',
            status: 'SUCCESS',
            detail: `Admin @${adminAcc.username} masuk melalui portal akun.`
          });
          await writeDb(db);
          const issuedAdmin = signSessionToken(
            {
              sub: adminAcc.id || 'admin-root',
              username: adminAcc.username || 'admin',
              namaLengkap: adminAcc.namaLengkap || 'Administrator Utama',
              role: 'ADMIN',
              sessionType: 'admin',
              tv: Number(adminAcc.tokenVersion || 0)
            },
            undefined,
            db.serverSecurityPepper
          );
          setSessionCookie(res, issuedAdmin.token);
          return res.status(200).json({
            ok: true,
            isAdmin: true,
            token: issuedAdmin.token,
            expiresAt: issuedAdmin.expiresAt,
            adminProfile: sanitizeAdminProfile(adminAcc),
            message: `Selamat datang kembali, ${adminAcc.namaLengkap || 'Administrator'}!`
          });
        }
        if (matchingUsers.length === 0) {
          appendAuditLog(db, {
            actor: cleanUsername,
            actorRole: 'ADMIN',
            action: 'ADMIN_LOGIN_FAILED',
            targetDatabase: 'system',
            status: 'DENIED',
            detail: `Sandi tidak sesuai saat login Admin @${adminAcc.username}.`
          });
          await writeDb(db);
          return res.status(401).json({ ok: false, message: 'Username atau sandi Admin tidak sesuai.' });
        }
      }
    }

    if (matchingUsers.length === 0) {
      appendAuditLog(db, {
        actor: cleanUsername,
        actorRole: expectedRole || 'PUBLIC',
        action: 'LOGIN_FAILED',
        targetDatabase: 'accessUsers',
        status: 'FAILED',
        detail: `Percobaan login username tidak dikenal: @${cleanUsername}`
      });
      await writeDb(db);
      return res.status(401).json({
        ok: false,
        message: `Nama pengguna "@${cleanUsername}" belum terdaftar di Database Admin. Silakan ajukan pendaftaran akun terlebih dahulu.`
      });
    }

    const targetUser = verifiedStaffCandidate || matchingUsers[0];

    if (targetUser.status === 'REJECTED') {
      return res.status(403).json({
        ok: false,
        message: `Akun "@${targetUser.username}" telah ditolak oleh Admin dan tidak dapat masuk.`
      });
    }

    if (rules.requireAdminApproval && targetUser.status !== 'APPROVED') {
      return res.status(403).json({
        ok: false,
        message: `Akun "@${targetUser.username}" masih berstatus MENUNGGU PERSETUJUAN Admin.`
      });
    }

    if (!(await verifyUserCredentials(targetUser, cleanPassword))) {
      appendAuditLog(db, {
        actor: targetUser.username,
        actorRole: targetUser.role,
        action: 'LOGIN_FAILED',
        targetDatabase: 'accessUsers',
        targetId: targetUser.id,
        status: 'FAILED',
        detail: `Sandi tidak sesuai untuk @${targetUser.username}.`
      });
      await writeDb(db);
      return res.status(401).json({
        ok: false,
        message: `Sandi salah untuk nama pengguna "@${targetUser.username}".`
      });
    }

    resetLoginRateLimit(`staff:${getClientIpKey(req)}`);

    const now = new Date().toISOString();
    // Upgrade legacy plaintext user to scrypt hash if still needed
    const upgradedHash = targetUser.passwordHash || await hashSecret(cleanPassword);
    const upgradedFp =
      targetUser.passwordFingerprint || computePasswordFingerprint(cleanPassword, db.serverSecurityPepper);

    const updatedUser = {
      ...targetUser,
      passwordHash: upgradedHash,
      passwordFingerprint: upgradedFp,
      lastLoginAt: now
    };
    delete updatedUser.password;

    db.accessUsers = (db.accessUsers || []).map(u => (u.id === targetUser.id ? updatedUser : u));
    appendAuditLog(db, {
      actor: updatedUser.username,
      actorRole: updatedUser.role,
      action: 'LOGIN_SUCCESS',
      targetDatabase: 'accessUsers',
      targetId: updatedUser.id,
      status: 'SUCCESS',
      detail: `Berhasil masuk ke layanan ${ROLE_LABELS_MAP[updatedUser.role]}.`
    });
    await writeDb(db);

    const issued = signSessionToken(
      {
        sub: updatedUser.id,
        username: updatedUser.username,
        namaLengkap: updatedUser.namaLengkap,
        role: updatedUser.role,
        sessionType: 'staff',
        tv: Number(updatedUser.tokenVersion || 0)
      },
      undefined,
      db.serverSecurityPepper
    );
    setSessionCookie(res, issued.token);

    return res.status(200).json({
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      requiresPasswordChange: Boolean(updatedUser.mustChangePassword),
      user: sanitizeAccessUserForClient(updatedUser, { includeTempResetCode: true }),
      approvedSchoolHeader: resolveApprovedSchoolHeader(db, updatedUser),
      message: updatedUser.mustChangePassword
        ? `Selamat datang, ${updatedUser.namaLengkap}! Anda masuk menggunakan sandi sementara. Segera buat sandi baru.`
        : `Selamat datang, ${updatedUser.namaLengkap}! Berhasil masuk ke layanan ${ROLE_LABELS_MAP[updatedUser.role]}.`
    });
  }

  if (action === 'refresh' && req.method === 'POST') {
    const ctx = await resolveAuthContext(req, db);
    if (ctx.isStaff && ctx.userRecord) {
      const issued = signSessionToken(
        {
          sub: ctx.userRecord.id,
          username: ctx.userRecord.username,
          namaLengkap: ctx.userRecord.namaLengkap,
          role: ctx.userRecord.role,
          sessionType: 'staff',
          tv: Number(ctx.userRecord.tokenVersion || 0)
        },
        undefined,
        db.serverSecurityPepper
      );
      setSessionCookie(res, issued.token);
      return res.status(200).json({
        ok: true,
        token: issued.token,
        expiresAt: issued.expiresAt,
        requiresPasswordChange: Boolean(ctx.userRecord.mustChangePassword),
        user: sanitizeAccessUserForClient(ctx.userRecord, { includeTempResetCode: true }),
        approvedSchoolHeader: resolveApprovedSchoolHeader(db, ctx.userRecord)
      });
    }
    if (ctx.isAdmin) {
      const adminAcc = db.adminAccount;
      const issuedAdmin = signSessionToken(
        {
          sub: adminAcc?.id || 'admin-root',
          username: adminAcc?.username || 'admin',
          namaLengkap: adminAcc?.namaLengkap || 'Administrator Utama',
          role: 'ADMIN',
          sessionType: 'admin',
          tv: Number(adminAcc?.tokenVersion || 0)
        },
        undefined,
        db.serverSecurityPepper
      );
      setSessionCookie(res, issuedAdmin.token);
      return res.status(200).json({
        ok: true,
        isAdmin: true,
        token: issuedAdmin.token,
        expiresAt: issuedAdmin.expiresAt,
        adminProfile: sanitizeAdminProfile(adminAcc)
      });
    }
    clearSessionCookie(res);
    return res.status(401).json({ ok: false, message: 'Sesi pengguna berakhir. Silakan masuk ulang.' });
  }

  if (action === 'request-reset' && req.method === 'POST') {
    const resetRate = checkLoginRateLimit(`req-reset:${getClientIpKey(req)}`, 10, 10 * 60 * 1000);
    if (!resetRate.allowed) {
      return res.status(429).json({
        ok: false,
        message: `Terlalu banyak permintaan reset sandi. Coba lagi dalam ${resetRate.retryAfterSec} detik.`
      });
    }

    const cleanUsername = String(body.username || '').trim();
    const note = String(body.note || '').trim();
    if (!cleanUsername) {
      return res.status(400).json({ ok: false, message: 'Masukkan nama pengguna Anda.' });
    }

    const matches = (db.accessUsers || []).filter(
      u => u.username.toLowerCase() === cleanUsername.toLowerCase()
    );
    if (matches.length === 0) {
      return res.status(404).json({ ok: false, message: `Nama pengguna "@${cleanUsername}" tidak ditemukan.` });
    }
    const activeMatch = matches.find(u => u.status !== 'REJECTED');
    if (!activeMatch) {
      return res.status(403).json({ ok: false, message: `Akun "@${cleanUsername}" berstatus DITOLAK.` });
    }

    const now = new Date().toISOString();
    db.accessUsers = (db.accessUsers || []).map(u =>
      u.id === activeMatch.id
        ? {
            ...u,
            resetRequestStatus: 'REQUESTED',
            resetRequestedAt: now,
            resetRequestNote: note || 'Lupa sandi, mohon reset sandi.'
          }
        : u
    );
    appendAuditLog(db, {
      actor: activeMatch.username,
      actorRole: activeMatch.role,
      action: 'REQUEST_PASSWORD_RESET',
      targetDatabase: 'accessUsers',
      targetId: activeMatch.id,
      status: 'SUCCESS',
      detail: `Pengajuan lupa sandi oleh @${activeMatch.username}.`
    });
    await writeDb(db);

    return res.status(200).json({
      ok: true,
      message: `Permintaan reset sandi untuk "@${activeMatch.username}" telah terkirim ke Database Admin.`
    });
  }

  if (action === 'status-lookup' && req.method === 'POST') {
    const lookupRate = checkLoginRateLimit(`status-lookup:${getClientIpKey(req)}`, 20, 5 * 60 * 1000);
    if (!lookupRate.allowed) {
      return res.status(429).json({
        ok: false,
        message: `Terlalu banyak pengecekan status. Silakan coba lagi dalam ${lookupRate.retryAfterSec} detik.`
      });
    }

    const cleanUsername = String(body.username || '').trim();
    if (!cleanUsername) {
      return res.status(400).json({ ok: false, message: 'Masukkan nama pengguna yang ingin dicek.' });
    }
    const found = (db.accessUsers || []).find(
      u => u.username.toLowerCase() === cleanUsername.toLowerCase()
    );
    if (!found) {
      return res.status(404).json({ ok: false, message: `Nama pengguna "@${cleanUsername}" belum terdaftar di sistem.` });
    }
    return res.status(200).json({
      ok: true,
      user: sanitizeAccessUserForClient(found, {
        isAdmin: false,
        includeTempResetCode: false,
        includeSchoolIdentity: false
      }),
      approvedSchoolHeader: null
    });
  }

  if (action === 'admin-reset-request' && req.method === 'POST') {
    return await handleAdminResetRequest(req, res, db);
  }

  if (action === 'admin-reset-confirm' && req.method === 'POST') {
    return await handleAdminResetConfirm(req, res, db);
  }

  if (action === 'change-password' && req.method === 'POST') {
    const ctx = await requireStaffOrAdminOrReject(req, res, db, 'auth/change-password');
    if (!ctx) return;
    if (!ctx.userRecord) {
      return res.status(400).json({ ok: false, message: 'Gunakan endpoint perubahan sandi Admin.' });
    }
    const chgRate = checkLoginRateLimit(`chg-pass:${ctx.userRecord.id}:${getClientIpKey(req)}`, 15, 10 * 60 * 1000);
    if (!chgRate.allowed) {
      return res.status(429).json({
        ok: false,
        message: `Terlalu banyak percobaan ubah sandi. Coba lagi dalam ${chgRate.retryAfterSec} detik.`
      });
    }
    const newPassword = String(body.newPassword || '').trim();
    if (newPassword.length < 4 || newPassword.length > 64) {
      return res.status(400).json({ ok: false, message: 'Sandi baru minimal 4 karakter.' });
    }
    if (await verifyUserCredentials(ctx.userRecord, newPassword)) {
      return res.status(400).json({
        ok: false,
        message: 'Sandi baru tidak boleh sama dengan sandi saat ini / sandi sementara.'
      });
    }

    const rules = { ...DEFAULT_ACCESS_RULES, ...(db.accessRules || {}) };
    const fp = computePasswordFingerprint(newPassword, db.serverSecurityPepper);
    if (rules.enforceUniquePassword) {
      let conflict = null;
      for (const u of db.accessUsers || []) {
        if (
          u.id === ctx.userRecord.id ||
          u.username.toLowerCase() === ctx.userRecord.username.toLowerCase()
        ) {
          continue;
        }
        const isMatch = u.passwordFingerprint
          ? u.passwordFingerprint === fp
          : await verifyUserCredentials(u, newPassword);
        if (isMatch) {
          conflict = u;
          break;
        }
      }
      if (conflict) {
        return res.status(409).json({
          ok: false,
          message: 'Sandi baru ditolak karena kombinasi sandi tersebut sudah dipakai pengguna lain.'
        });
      }
    }

    const now = new Date().toISOString();
    const nextUserTokenVersion = (Number(ctx.userRecord.tokenVersion) || 0) + 1;
    const updatedUser = {
      ...ctx.userRecord,
      passwordHash: await hashSecret(newPassword),
      passwordFingerprint: fp,
      mustChangePassword: false,
      tokenVersion: nextUserTokenVersion,
      resetRequestStatus: ctx.userRecord.resetRequestStatus === 'RESET_ISSUED' ? 'COMPLETED' : ctx.userRecord.resetRequestStatus,
      passwordUpdatedAt: now,
      passwordChangeHistory: [
        {
          changedAt: now,
          source: ctx.userRecord.resetRequestStatus === 'RESET_ISSUED' ? 'USER_AFTER_RESET' : 'USER_CHANGE',
          maskedPreview: '••••••'
        },
        ...(Array.isArray(ctx.userRecord.passwordChangeHistory) ? ctx.userRecord.passwordChangeHistory : [])
      ].slice(0, 20)
    };
    delete updatedUser.tempResetCode;
    delete updatedUser.password;

    db.accessUsers = (db.accessUsers || []).map(u => (u.id === updatedUser.id ? updatedUser : u));
    appendAuditLog(db, {
      actor: updatedUser.username,
      actorRole: updatedUser.role,
      action: 'USER_CHANGE_PASSWORD',
      targetDatabase: 'accessUsers',
      targetId: updatedUser.id,
      status: 'SUCCESS',
      detail: `Pengguna @${updatedUser.username} memperbarui sandi akunnya.`
    });
    await writeDb(db);

    const rotatedSession = signSessionToken(
      {
        sub: updatedUser.id,
        username: updatedUser.username,
        namaLengkap: updatedUser.namaLengkap,
        role: updatedUser.role,
        sessionType: 'staff',
        tv: nextUserTokenVersion
      },
      undefined,
      db.serverSecurityPepper
    );
    setSessionCookie(res, rotatedSession.token);

    return res.status(200).json({
      ok: true,
      token: rotatedSession.token,
      expiresAt: rotatedSession.expiresAt,
      user: sanitizeAccessUserForClient(updatedUser),
      message: `Sandi baru untuk "@${updatedUser.username}" berhasil disimpan dan tercatat di Admin.`
    });
  }

  if (action === 'logout' && req.method === 'POST') {
    clearSessionCookie(res);
    return res.status(200).json({ ok: true, message: 'Berhasil keluar dari sesi.' });
  }
  return res.status(404).json({ error: `Endpoint auth tidak ditemukan: ${action}` });
}

// =====================================================================
// 3. STAFF SAFE SUBMISSION QUEUE (NO DIRECT WRITE/DELETE TO CORE DB)
// =====================================================================

export async function handleStaffSubmission(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
  if (!bodyCheck.valid) {
    return res.status(400).json({ ok: false, error: bodyCheck.error });
  }
  const { targetCollection, operationType, payload, note } = bodyCheck.value || {};
  const needsLayananCapacity = VALID_COLLECTIONS.includes(targetCollection);
  const db = await readDbModules(
    needsLayananCapacity
      ? [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.NOTIFIKASI, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS]
      : [STORAGE_MODULES.USERS, STORAGE_MODULES.NOTIFIKASI, STORAGE_MODULES.AUDIT_LOGS],
    { bypassCache: true }
  );
  const ctx = await requireStaffOrAdminOrReject(req, res, db, 'staff/submissions');
  if (!ctx) return;

  // Strictly block direct DELETE from non-admin staff
  if (String(operationType || '').toUpperCase().includes('DELETE')) {
    appendAuditLog(db, {
      actor: ctx.session.username,
      actorRole: ctx.session.role,
      action: 'BLOCKED_NON_ADMIN_DELETE',
      targetDatabase: String(targetCollection || '-'),
      status: 'DENIED',
      detail: 'Akses penghapusan langsung dari sisi non-admin ditolak server.'
    });
    await writeDb(db);
    return res.status(403).json({
      ok: false,
      error: 'Akses penghapusan langsung oleh pengguna non-admin diputus demi keamanan data. Hanya Admin yang dapat menghapus/mengarsipkan data.'
    });
  }

  const allowedTargets = [...VALID_COLLECTIONS, 'schoolConfigLetterhead', 'schoolConfigSignature', 'tupoksiDefinitions'];
  if (!allowedTargets.includes(targetCollection)) {
    return res.status(400).json({ ok: false, error: `Target pengajuan "${targetCollection}" tidak valid.` });
  }

  if (VALID_COLLECTIONS.includes(targetCollection)) {
    const val = validateRecordForCollection(targetCollection, payload);
    if (!val.valid) {
      return res.status(400).json({ ok: false, error: val.error });
    }
    const cap = checkWriteCapacity(db, targetCollection, getByteSize(val.record));
    if (!cap.allowed) {
      return res.status(cap.status).json({ ok: false, error: cap.error });
    }
  }

  const submission = {
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    submittedBy: ctx.session.username,
    submittedByName: ctx.session.namaLengkap || ctx.session.username,
    role: ctx.session.role,
    targetCollection,
    operationType: operationType === 'UPDATE' ? 'UPDATE' : 'CREATE',
    payload,
    note: String(note || '').slice(0, 300),
    status: 'PENDING_ADMIN_REVIEW',
    submittedAt: new Date().toISOString()
  };

  if (!Array.isArray(db.staffSubmissions)) db.staffSubmissions = [];
  db.staffSubmissions.unshift(submission);
  db.staffSubmissions = db.staffSubmissions.slice(0, 200);

  appendAuditLog(db, {
    actor: ctx.session.username,
    actorRole: ctx.session.role,
    action: 'STAFF_SUBMISSION_QUEUED',
    targetDatabase: targetCollection,
    targetId: submission.id,
    status: 'SUCCESS',
    detail: `Ajuan data (${submission.operationType}) dikirim ke antrean validasi Database Admin.`
  });
  await writeDb(db);

  return res.status(201).json({
    ok: true,
    submission,
    message:
      'Ajuan data berhasil dikirim ke antrean Database Admin. Penyimpanan permanen ke database inti dilakukan setelah validasi Admin.'
  });
}

// =====================================================================
// 3B. AUTHENTICATED USER SELF-SAVE (PERMANENT + MULTI-USER ISOLATED)
// =====================================================================

const ALLOWED_KOP_FIELDS = [
  'pemerintahDaerah',
  'dinasPendidikan',
  'namaSekolah',
  'npsn',
  'nss',
  'alamat',
  'desaKecamatan',
  'kabupatenKota',
  'provinsi',
  'kodePos',
  'telepon',
  'email',
  'website',
  'logoKabupatenUrl',
  'logoSekolahUrl',
  'logoKopKiri',
  'logoKopKanan',
  'logoAplikasiUrl',
  'kopBorderStyle'
];

const ALLOWED_KOP_BORDERS = ['double_thick', 'double', 'solid_thick', 'solid_thin', 'dashed'];

function cleanOfficerForStorage(rawOfficer, defaultJabatan = '') {
  if (!rawOfficer || typeof rawOfficer !== 'object') return undefined;
  return {
    nama: String(rawOfficer.nama ?? '').trim().slice(0, 200),
    nip: String(rawOfficer.nip ?? '').trim().slice(0, 100),
    ...(rawOfficer.pangkatGolongan !== undefined
      ? { pangkatGolongan: String(rawOfficer.pangkatGolongan || '').trim().slice(0, 120) }
      : {}),
    jabatan: String(rawOfficer.jabatan ?? defaultJabatan).trim().slice(0, 200) || defaultJabatan,
    signatureType: ['draw', 'bsre_qr', 'script', 'upload'].includes(rawOfficer.signatureType)
      ? rawOfficer.signatureType
      : 'script',
    ...(rawOfficer.signatureData !== undefined ? { signatureData: String(rawOfficer.signatureData || '') } : {}),
    ...(rawOfficer.signatureImage !== undefined ? { signatureImage: String(rawOfficer.signatureImage || '') } : {})
  };
}

function buildUserForkId(baseId, userShortHash) {
  const cleanBase = String(baseId || 'rec')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  return `${cleanBase}__u_${userShortHash}`.slice(0, 64);
}

function upsertUserIsolatedRecord(db, collection, rawRecord, { isolationKey, actorName, actorRole = 'STAFF', userShortHash, isAdminRoot, now }) {
  const expectedUpdatedAt =
    typeof rawRecord?.expectedUpdatedAt === 'string' ? rawRecord.expectedUpdatedAt.trim() : '';
  const validation = validateRecordForCollection(collection, rawRecord);
  if (!validation.valid) {
    return { ok: false, status: 400, error: validation.error };
  }

  if (!Array.isArray(db[collection])) db[collection] = [];
  const list = db[collection];
  const candidate = { ...validation.record };
  const altIsolationKey = actorName ? `user:${String(actorName).trim().toLowerCase()}` : '';

  const belongsToCaller = (item) => {
    if (!item || typeof item !== 'object') return false;
    if (item.ownerUserId) {
      return (
        item.ownerUserId === isolationKey ||
        (Boolean(altIsolationKey) && item.ownerUserId === altIsolationKey)
      );
    }
    if (item.ownerUsername) return String(item.ownerUsername).trim().toLowerCase() === String(actorName).toLowerCase();
    return false;
  };

  const isTombstonedForCaller = (recordId) => {
    const cleanTarget = String(recordId || '').trim();
    if (!cleanTarget) return false;
    if (!isAdminRoot) {
      const keysToCheck = [isolationKey, altIsolationKey].filter(Boolean);
      for (const k of keysToCheck) {
        const hiddenArr = db.userHiddenRecords?.[k]?.[collection];
        if (Array.isArray(hiddenArr) && hiddenArr.includes(cleanTarget)) {
          return true;
        }
      }
    }
    if (isRecordGlobalTombstoned(db, collection, cleanTarget)) {
      return true;
    }
    return false;
  };

  let targetIdx = list.findIndex(item => item && item.id === candidate.id);

  // If this exact record ID was already deleted/hidden while SAVE_RECORD was racing, never resurrect it
  if (targetIdx === -1 && isTombstonedForCaller(candidate.id)) {
    return { ok: true, savedRecord: candidate, replacedId: null, skippedDeleted: true };
  }

  // If caller is updating an existing record (expectedUpdatedAt was sent) that was deleted meanwhile, never resurrect it
  if (targetIdx === -1 && expectedUpdatedAt) {
    return { ok: true, savedRecord: candidate, replacedId: null, skippedDeleted: true };
  }

  // For monthlyReports / annualReports also match same caller's period slot to avoid duplicates
  if (targetIdx === -1 && (collection === 'monthlyReports' || collection === 'annualReports')) {
    targetIdx = list.findIndex(item => {
      if (!item || !belongsToCaller(item)) return false;
      if (collection === 'monthlyReports') {
        return item.role === candidate.role && item.month === candidate.month && item.year === candidate.year;
      }
      return item.role === candidate.role && item.year === candidate.year;
    });
    if (targetIdx !== -1) {
      candidate.id = list[targetIdx].id;
    }
  }

  let savedRecord;
  let replacedId = null;
  let previousSnapshot = null;

  if (targetIdx !== -1) {
    const existing = list[targetIdx];
    const hasOwner = Boolean(existing.ownerUserId || existing.ownerUsername);
    const sameOwner = belongsToCaller(existing);

    const isCollaborativeTuRecord =
      collection === 'tuAdminRecords' &&
      actorRole === 'TU';

    if (sameOwner || isCollaborativeTuRecord || (isAdminRoot && !hasOwner)) {
      if (
        expectedUpdatedAt &&
        typeof existing.updatedAt === 'string' &&
        existing.updatedAt.trim() &&
        existing.updatedAt.trim() !== expectedUpdatedAt
      ) {
        return {
          ok: false,
          status: 409,
          code: 'CONFLICT_STALE_VERSION',
          error:
            'Data ini baru saja diperbarui oleh sesi atau perangkat lain. Versi terbaru dimuat agar perubahan tidak saling menimpa.',
          latestRecord: existing
        };
      }
      previousSnapshot = existing;
      savedRecord = {
        ...existing,
        ...candidate,
        id: existing.id,
        ...(isCollaborativeTuRecord && existing.ownerUserId
          ? {
              ownerUserId: existing.ownerUserId,
              ownerUsername: existing.ownerUsername,
              sourceRole: existing.sourceRole || candidate.sourceRole,
              sourceLabel: existing.sourceLabel || candidate.sourceLabel
            }
          : isAdminRoot && !hasOwner
          ? {}
          : { ownerUserId: isolationKey, ownerUsername: actorName }),
        updatedAt: now
      };
      list[targetIdx] = savedRecord;
    } else if (!hasOwner) {
      // Base / shared record: create a per-user fork so other users & defaults are untouched
      const forkId = buildUserForkId(existing.id, userShortHash);
      if (isTombstonedForCaller(forkId) || isTombstonedForCaller(existing.id)) {
        return { ok: true, savedRecord: candidate, replacedId: null, skippedDeleted: true };
      }
      const forkIdx = list.findIndex(item => item && item.id === forkId);
      previousSnapshot = forkIdx !== -1 ? list[forkIdx] : null;
      savedRecord = {
        ...candidate,
        id: forkId,
        forkedFromId: existing.id,
        ownerUserId: isolationKey,
        ownerUsername: actorName,
        updatedAt: now
      };
      if (forkIdx === -1) {
        const cap = checkWriteCapacity(db, collection, getByteSize(savedRecord));
        if (!cap.allowed) return { ok: false, status: cap.status, error: cap.error };
        list.unshift(savedRecord);
      } else {
        list[forkIdx] = savedRecord;
      }
      replacedId = existing.id;
    } else {
      // Owned by a DIFFERENT user — NEVER overwrite! Clone cleanly for caller
      const clonedId = `${candidate.id.slice(0, 36)}-${Date.now().toString(36)}-${userShortHash}`.slice(0, 64);
      savedRecord = {
        ...candidate,
        id: clonedId,
        ownerUserId: isolationKey,
        ownerUsername: actorName,
        updatedAt: now
      };
      const cap = checkWriteCapacity(db, collection, getByteSize(savedRecord));
      if (!cap.allowed) return { ok: false, status: cap.status, error: cap.error };
      list.unshift(savedRecord);
      replacedId = candidate.id;
    }
  } else {
    // Brand new record
    const cap = checkWriteCapacity(db, collection, getByteSize(candidate));
    if (!cap.allowed) return { ok: false, status: cap.status, error: cap.error };
    savedRecord = {
      ...candidate,
      ...(isAdminRoot ? {} : { ownerUserId: isolationKey, ownerUsername: actorName }),
      updatedAt: now
    };
    list.unshift(savedRecord);
  }

  return { ok: true, savedRecord, replacedId, previousSnapshot };
}

function deleteUserIsolatedRecord(db, collection, rawId, { isolationKey, actorName, actorRole, isAdminRoot }) {
  const cleanId = String(rawId || '').trim();
  if (!cleanId) {
    return { ok: false, status: 400, error: 'ID data yang akan dihapus tidak valid.' };
  }

  if (!Array.isArray(db[collection])) db[collection] = [];
  const list = db[collection];
  const altIsolationKey = actorName ? `user:${String(actorName).trim().toLowerCase()}` : '';

  const belongsToCaller = (item) => {
    if (!item || typeof item !== 'object') return false;
    if (item.ownerUserId) {
      return (
        item.ownerUserId === isolationKey ||
        (Boolean(altIsolationKey) && item.ownerUserId === altIsolationKey)
      );
    }
    if (item.ownerUsername) return String(item.ownerUsername).trim().toLowerCase() === String(actorName).toLowerCase();
    return false;
  };

  const markHiddenForCaller = (targetId) => {
    if (!targetId) return;
    if (!db.userHiddenRecords || typeof db.userHiddenRecords !== 'object') {
      db.userHiddenRecords = {};
    }
    if (!db.userHiddenRecords[isolationKey] || typeof db.userHiddenRecords[isolationKey] !== 'object') {
      db.userHiddenRecords[isolationKey] = {};
    }
    const existingArr = Array.isArray(db.userHiddenRecords[isolationKey][collection])
      ? db.userHiddenRecords[isolationKey][collection]
      : [];
    const nextSet = new Set(existingArr);
    nextSet.add(targetId);
    db.userHiddenRecords[isolationKey][collection] = Array.from(nextSet).slice(-2000);
  };

  // Case 1: Direct ID match owned by caller, collaborative TU deletion, OR Admin Root
  const directItem = list.find(item => item && item.id === cleanId);
  const isCollaborativeTuDelete = collection === 'tuAdminRecords' && actorRole === 'TU';
  if (directItem && (belongsToCaller(directItem) || isCollaborativeTuDelete || isAdminRoot)) {
    const delRes = softDeleteRecord(db, {
      collection,
      id: directItem.id,
      actor: actorName,
      actorRole,
      reason: isAdminRoot ? 'Dihapus Admin' : `Dihapus oleh pengguna @${actorName}`
    });
    if (!delRes.ok) return delRes;
    if (!isAdminRoot) {
      markHiddenForCaller(directItem.id);
      if (directItem.forkedFromId) {
        markHiddenForCaller(directItem.forkedFromId);
      }
    }
    return { ok: true, mode: 'soft-delete', deletedId: cleanId, removedSnapshots: [directItem] };
  }

  // Case 2: Caller owns forked copy(s) of this base ID
  const callerForks = list.filter(item => item && item.forkedFromId === cleanId && belongsToCaller(item));
  if (callerForks.length > 0) {
    for (const forkItem of callerForks) {
      softDeleteRecord(db, {
        collection,
        id: forkItem.id,
        actor: actorName,
        actorRole,
        reason: `Dihapus oleh pengguna @${actorName}`
      });
      if (!isAdminRoot) {
        markHiddenForCaller(forkItem.id);
      }
    }
    if (!isAdminRoot) {
      markHiddenForCaller(cleanId);
    }
    return { ok: true, mode: 'soft-delete', deletedId: cleanId, removedSnapshots: callerForks };
  }

  // Case 3 & 4: Shared unowned base record (hide only for this caller), foreign record, or already deleted
  if (!isAdminRoot) {
    markHiddenForCaller(cleanId);
  }
  return {
    ok: true,
    mode: directItem ? 'hide-shared' : 'not-found-idempotent',
    deletedId: cleanId,
    removedSnapshots: []
  };
}

export async function handleStaffSelfSave(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
  if (!bodyCheck.valid) {
    return res.status(400).json({ ok: false, error: bodyCheck.error });
  }

  const body = bodyCheck.value || {};
  const actionType = String(body.actionType || '').trim();
  const selfSaveModulesMap = {
    RESET_LETTERHEAD: [STORAGE_MODULES.USERS, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    RESET_SIGNATURE: [STORAGE_MODULES.USERS, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    SAVE_LETTERHEAD: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    SAVE_SIGNATURE: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    SAVE_TUPOKSI: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.AUDIT_LOGS],
    SAVE_LIBRARY_MEMBER_STATS: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.AUDIT_LOGS],
    RESET_SERVICE_BACKGROUND: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.AUDIT_LOGS],
    SAVE_SERVICE_BACKGROUND: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    SAVE_RECORD: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.NOTIFIKASI, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    SAVE_RECORDS_BATCH: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.NOTIFIKASI, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    DELETE_RECORD: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.NOTIFIKASI, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS],
    DELETE_RECORDS_BATCH: [STORAGE_MODULES.USERS, STORAGE_MODULES.LAYANAN, STORAGE_MODULES.NOTIFIKASI, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS]
  };
  return withDbWriteLock(async () => {
    const db = await readDbModules(
      selfSaveModulesMap[actionType] || ALL_STORAGE_MODULES,
      { bypassCache: true }
    );
    const ctx = await requireStaffOrAdminOrReject(req, res, db, 'staff/self-save');
    if (!ctx) return;

  const now = new Date().toISOString();

  // Derive caller identity strictly from verified server token
  const isAdminRoot = Boolean(ctx.isAdmin && !ctx.userRecord);
  const actorName = ctx.userRecord?.username || ctx.session?.username || 'ADMIN_UTAMA';
  const actorRole = ctx.userRecord?.role || ctx.session?.role || 'ADMIN';
  const isolationKey =
    ctx.userRecord?.id ||
    (isAdminRoot ? 'admin-root' : `user:${String(actorName).trim().toLowerCase()}`);
  const userShortHash = crypto.createHash('sha1').update(isolationKey).digest('hex').slice(0, 8);

  if (actionType === 'SAVE_LETTERHEAD') {
    const rawIncoming = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const metrics = computeDatabaseMetrics(db);
    if (metrics.totalPercentUsed >= 100) {
      return res.status(507).json({
        ok: false,
        error: 'Kapasitas total Database Admin mencapai 100% (Penuh). Hubungi Admin untuk pembersihan/perluasan kapasitas.'
      });
    }

    db.schoolConfig = db.schoolConfig || {};
    db.schoolConfig.userLetterheads = db.schoolConfig.userLetterheads || {};
    const prevEntry = db.schoolConfig.userLetterheads[isolationKey];
    const expectedUpdatedAt =
      typeof rawIncoming.expectedUpdatedAt === 'string' ? rawIncoming.expectedUpdatedAt.trim() : '';
    if (
      expectedUpdatedAt &&
      prevEntry &&
      !prevEntry.deleted &&
      typeof prevEntry.updatedAt === 'string' &&
      prevEntry.updatedAt.trim() !== expectedUpdatedAt
    ) {
      return res.status(409).json({
        ok: false,
        code: 'CONFLICT_STALE_VERSION',
        latestRecord: prevEntry,
        error: 'Kop surat Anda baru saja diperbarui di sesi lain. Versi terbaru telah disinkronkan.'
      });
    }

    const offloadRes = await offloadBase64AttachmentsInPayload(rawIncoming, 'profil-sekolah', prevEntry);
    if (!offloadRes.ok) {
      return res.status(offloadRes.status || 503).json({ ok: false, error: offloadRes.error });
    }
    const incoming = offloadRes.value || rawIncoming;

    const cleanFields = {};
    for (const key of ALLOWED_KOP_FIELDS) {
      if (incoming[key] !== undefined) {
        if (key === 'kopBorderStyle') {
          cleanFields[key] = ALLOWED_KOP_BORDERS.includes(incoming[key]) ? incoming[key] : 'double_thick';
        } else {
          cleanFields[key] = typeof incoming[key] === 'string' ? incoming[key] : String(incoming[key] ?? '');
        }
      }
    }

    const nextEntry = {
      ...(prevEntry && !prevEntry.deleted ? prevEntry : {}),
      ...cleanFields,
      userId: isolationKey,
      username: actorName,
      deleted: false,
      updatedAt: now
    };
    db.schoolConfig.userLetterheads[isolationKey] = nextEntry;

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'SAVE_USER_LETTERHEAD',
      targetDatabase: 'schoolConfig.userLetterheads',
      targetId: isolationKey,
      status: 'SUCCESS',
      detail: `Menyimpan Kop Surat pribadi secara permanen & terisolasi untuk @${actorName}.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan Kop Surat ke database Supabase.' });
    }
    if (prevEntry) {
      void cleanupOrphanStorageFromRemovedValues([prevEntry], db);
    }
    return res.status(200).json({
      ok: true,
      isolationKey,
      entry: nextEntry,
      lastUpdated: db.lastUpdated,
      message: `Kop surat akun @${actorName} tersimpan permanen tanpa memengaruhi pengguna lain.`
    });
  }

  if (actionType === 'RESET_LETTERHEAD') {
    db.schoolConfig = db.schoolConfig || {};
    db.schoolConfig.userLetterheads = db.schoolConfig.userLetterheads || {};
    const prevEntry = db.schoolConfig.userLetterheads[isolationKey];
    const entry = {
      userId: isolationKey,
      username: actorName,
      deleted: true,
      updatedAt: now
    };
    db.schoolConfig.userLetterheads[isolationKey] = entry;
    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'RESET_USER_LETTERHEAD',
      targetDatabase: 'schoolConfig.userLetterheads',
      targetId: isolationKey,
      status: 'SUCCESS',
      detail: `Mengembalikan Kop Surat pribadi @${actorName} ke Template Bawaan Sistem.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan pengaturan ulang Kop Surat ke database server.' });
    }
    if (prevEntry) {
      void cleanupOrphanStorageFromRemovedValues([prevEntry], db);
    }
    return res.status(200).json({
      ok: true,
      isolationKey,
      entry,
      lastUpdated: db.lastUpdated,
      message: 'Kop surat Anda dikembalikan ke Template Bawaan Sistem.'
    });
  }

  if (actionType === 'SAVE_SIGNATURE') {
    const rawIncoming = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const metrics = computeDatabaseMetrics(db);
    if (metrics.totalPercentUsed >= 100) {
      return res.status(507).json({
        ok: false,
        error: 'Kapasitas total Database Admin mencapai 100% (Penuh).'
      });
    }

    db.schoolConfig = db.schoolConfig || {};
    db.schoolConfig.userSignatures = db.schoolConfig.userSignatures || {};
    const prevEntry = db.schoolConfig.userSignatures[isolationKey];
    const expectedUpdatedAt =
      typeof rawIncoming.expectedUpdatedAt === 'string' ? rawIncoming.expectedUpdatedAt.trim() : '';
    if (
      expectedUpdatedAt &&
      prevEntry &&
      !prevEntry.deleted &&
      typeof prevEntry.updatedAt === 'string' &&
      prevEntry.updatedAt.trim() !== expectedUpdatedAt
    ) {
      return res.status(409).json({
        ok: false,
        code: 'CONFLICT_STALE_VERSION',
        latestRecord: prevEntry,
        error: 'Pengaturan pengesahan Anda baru saja diperbarui dari sesi lain. Data terbaru telah dimuat.'
      });
    }

    const offloadRes = await offloadBase64AttachmentsInPayload(rawIncoming, 'profil-sekolah', prevEntry);
    if (!offloadRes.ok) {
      return res.status(offloadRes.status || 503).json({ ok: false, error: offloadRes.error });
    }
    const incoming = offloadRes.value || rawIncoming;
    const sigRole = VALID_ROLES.includes(incoming.role) ? incoming.role : (VALID_ROLES.includes(actorRole) ? actorRole : 'TU');

    const cleanSig = {
      ...(prevEntry && !prevEntry.deleted ? prevEntry : {}),
      role: sigRole,
      ...(incoming.kepalaSekolah ? { kepalaSekolah: cleanOfficerForStorage(incoming.kepalaSekolah, 'Kepala Sekolah') } : {}),
      ...(incoming.wakilKepalaSekolah
        ? { wakilKepalaSekolah: cleanOfficerForStorage(incoming.wakilKepalaSekolah, 'Wakil Kepala Sekolah') }
        : {}),
      ...(incoming.operatorProfile
        ? { operatorProfile: cleanOfficerForStorage(incoming.operatorProfile, 'Petugas Layanan Operasional') }
        : {}),
      ...(incoming.stempelEnabled !== undefined ? { stempelEnabled: Boolean(incoming.stempelEnabled) } : {}),
      ...(incoming.stempelTextLine1 !== undefined
        ? { stempelTextLine1: String(incoming.stempelTextLine1 || '').slice(0, 120) }
        : {}),
      ...(incoming.stempelTextLine2 !== undefined
        ? { stempelTextLine2: String(incoming.stempelTextLine2 || '').slice(0, 120) }
        : {}),
      ...(incoming.customStempelUrl !== undefined ? { customStempelUrl: String(incoming.customStempelUrl || '') } : {}),
      userId: isolationKey,
      username: actorName,
      deleted: false,
      updatedAt: now
    };
    db.schoolConfig.userSignatures[isolationKey] = cleanSig;

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'SAVE_USER_SIGNATURE',
      targetDatabase: 'schoolConfig.userSignatures',
      targetId: isolationKey,
      status: 'SUCCESS',
      detail: `Menyimpan Lembar Pengesahan pribadi secara permanen & terisolasi untuk @${actorName}.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan Lembar Pengesahan ke database Supabase.' });
    }
    if (prevEntry) {
      void cleanupOrphanStorageFromRemovedValues([prevEntry], db);
    }
    return res.status(200).json({
      ok: true,
      isolationKey,
      entry: cleanSig,
      lastUpdated: db.lastUpdated,
      message: `Lembar pengesahan akun @${actorName} tersimpan permanen tanpa memengaruhi pengguna lain.`
    });
  }

  if (actionType === 'RESET_SIGNATURE') {
    db.schoolConfig = db.schoolConfig || {};
    db.schoolConfig.userSignatures = db.schoolConfig.userSignatures || {};
    const prevEntry = db.schoolConfig.userSignatures[isolationKey];
    const sigRole = VALID_ROLES.includes(actorRole) ? actorRole : 'TU';
    const entry = {
      role: sigRole,
      userId: isolationKey,
      username: actorName,
      deleted: true,
      updatedAt: now
    };
    db.schoolConfig.userSignatures[isolationKey] = entry;
    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'RESET_USER_SIGNATURE',
      targetDatabase: 'schoolConfig.userSignatures',
      targetId: isolationKey,
      status: 'SUCCESS',
      detail: `Mengembalikan Lembar Pengesahan pribadi @${actorName} ke Template Bawaan Sistem.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan pengaturan ulang Lembar Pengesahan ke database server.' });
    }
    if (prevEntry) {
      void cleanupOrphanStorageFromRemovedValues([prevEntry], db);
    }
    return res.status(200).json({
      ok: true,
      isolationKey,
      entry,
      lastUpdated: db.lastUpdated,
      message: 'Lembar pengesahan Anda dikembalikan ke Template Bawaan Sistem.'
    });
  }

  if (actionType === 'SAVE_TUPOKSI') {
    const incoming = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const role = VALID_ROLES.includes(incoming.role) ? incoming.role : (VALID_ROLES.includes(actorRole) ? actorRole : 'TU');
    const tupoksiList = Array.isArray(incoming.tupoksiList)
      ? incoming.tupoksiList.map(x => String(x || '').trim()).filter(Boolean).slice(0, 100)
      : [];
    const tugasTambahanList = Array.isArray(incoming.tugasTambahanList)
      ? incoming.tugasTambahanList.map(x => String(x || '').trim()).filter(Boolean).slice(0, 100)
      : [];

    if (!db.userTupoksiDefinitions || typeof db.userTupoksiDefinitions !== 'object') {
      db.userTupoksiDefinitions = {};
    }
    const prevUserMap = db.userTupoksiDefinitions[isolationKey] || {};
    db.userTupoksiDefinitions[isolationKey] = {
      ...prevUserMap,
      [role]: { tupoksiList, tugasTambahanList },
      updatedAt: now
    };

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'SAVE_USER_TUPOKSI',
      targetDatabase: 'userTupoksiDefinitions',
      targetId: `${isolationKey}:${role}`,
      status: 'SUCCESS',
      detail: `Menyimpan daftar Tupoksi (${role}) terisolasi untuk @${actorName}.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan pembaruan Tupoksi ke database server.' });
    }
    return res.status(200).json({
      ok: true,
      isolationKey,
      role,
      entry: { tupoksiList, tugasTambahanList },
      lastUpdated: db.lastUpdated,
      message: 'Pembaruan daftar Tupoksi Anda tersimpan permanen tanpa memengaruhi pengguna lain.'
    });
  }

  if (actionType === 'SAVE_LIBRARY_MEMBER_STATS') {
    const incoming = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const guruLaki = Math.max(0, Number(incoming.guruLaki) || 0);
    const guruPerempuan = Math.max(0, Number(incoming.guruPerempuan) || 0);
    const staffLaki = Math.max(0, Number(incoming.staffLaki) || 0);
    const staffPerempuan = Math.max(0, Number(incoming.staffPerempuan) || 0);
    const siswaLaki = Math.max(0, Number(incoming.siswaLaki) || 0);
    const siswaPerempuan = Math.max(0, Number(incoming.siswaPerempuan) || 0);

    const statsEntry = {
      siswaLaki,
      siswaPerempuan,
      guruLaki,
      guruPerempuan,
      guruPendidik: guruLaki + guruPerempuan > 0 ? guruLaki + guruPerempuan : Math.max(0, Number(incoming.guruPendidik) || 0),
      staffLaki,
      staffPerempuan,
      staffTendik: staffLaki + staffPerempuan > 0 ? staffLaki + staffPerempuan : Math.max(0, Number(incoming.staffTendik) || 0),
      isManualOverride: incoming.isManualOverride !== undefined ? Boolean(incoming.isManualOverride) : false,
      lastUpdated: now.slice(0, 10),
      userId: isolationKey,
      username: actorName,
      updatedAt: now
    };

    if (!db.userLibraryMemberStats || typeof db.userLibraryMemberStats !== 'object') {
      db.userLibraryMemberStats = {};
    }
    db.userLibraryMemberStats[isolationKey] = statsEntry;

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'SAVE_USER_MEMBER_STATS',
      targetDatabase: 'userLibraryMemberStats',
      targetId: isolationKey,
      status: 'SUCCESS',
      detail: `Menyimpan rekapitulasi jumlah anggota perpustakaan untuk @${actorName}.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan statistik anggota perpustakaan ke database server.' });
    }
    return res.status(200).json({
      ok: true,
      isolationKey,
      stats: statsEntry,
      lastUpdated: db.lastUpdated,
      message: 'Rekap jumlah anggota perpustakaan tersimpan permanen untuk akun Anda.'
    });
  }

  if (actionType === 'SAVE_RECORD') {
    const collection = String(body.collection || '').trim();
    if (!VALID_COLLECTIONS.includes(collection)) {
      return res.status(400).json({ ok: false, error: `Koleksi "${collection}" tidak valid.` });
    }
    const existingList = Array.isArray(db[collection]) ? db[collection] : [];
    const existingMatch = body.payload?.id ? existingList.find(x => x && x.id === body.payload.id) : null;
    const offloadRes = await offloadBase64AttachmentsInPayload(
      body.payload,
      resolveStorageFolderForCollection(collection, body.payload),
      existingMatch
    );
    if (!offloadRes.ok) {
      return res.status(offloadRes.status || 503).json({ ok: false, error: offloadRes.error });
    }

    const result = upsertUserIsolatedRecord(db, collection, offloadRes.value, {
      isolationKey,
      actorName,
      actorRole,
      userShortHash,
      isAdminRoot,
      now
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({
        ok: false,
        ...(result.code ? { code: result.code } : {}),
        ...(result.latestRecord ? { latestRecord: result.latestRecord } : {}),
        error: result.error
      });
    }
    if (result.skippedDeleted) {
      return res.status(200).json({
        ok: true,
        collection,
        savedRecord: result.savedRecord,
        replacedId: null,
        skippedDeleted: true,
        databaseMetrics: computeDatabaseMetrics(db),
        lastUpdated: db.lastUpdated,
        message: 'Data sudah dihapus sebelumnya.'
      });
    }

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: result.replacedId ? 'USER_FORK_OR_SAVE_RECORD' : 'USER_SAVE_RECORD',
      targetDatabase: collection,
      targetId: result.savedRecord.id,
      status: 'SUCCESS',
      detail: `Menyimpan permanen data pada ${collection} untuk @${actorName} (terisolasi).`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan data ke database server.' });
    }
    if (result.previousSnapshot) {
      void cleanupOrphanStorageFromRemovedValues([result.previousSnapshot], db);
    }
    return res.status(200).json({
      ok: true,
      collection,
      savedRecord: result.savedRecord,
      replacedId: result.replacedId,
      databaseMetrics: computeDatabaseMetrics(db),
      lastUpdated: db.lastUpdated,
      message: 'Perubahan tersimpan permanen secara otomatis dan terisolasi untuk akun Anda.'
    });
  }

  if (actionType === 'SAVE_RECORDS_BATCH') {
    const collection = String(body.collection || '').trim();
    const records = Array.isArray(body.records) ? body.records.slice(0, 500) : [];
    if (!VALID_COLLECTIONS.includes(collection) || records.length === 0) {
      return res.status(400).json({ ok: false, error: 'Koleksi atau daftar data impor tidak valid.' });
    }
    const existingList = Array.isArray(db[collection]) ? db[collection] : [];
    const savedRecords = [];
    const replacedSnapshots = [];
    for (const rec of records) {
      const existingMatch = rec?.id ? existingList.find(x => x && x.id === rec.id) : null;
      const offloadRes = await offloadBase64AttachmentsInPayload(
        rec,
        resolveStorageFolderForCollection(collection, rec),
        existingMatch
      );
      if (!offloadRes.ok) {
        return res.status(offloadRes.status || 503).json({ ok: false, error: offloadRes.error });
      }
      const result = upsertUserIsolatedRecord(db, collection, offloadRes.value, {
        isolationKey,
        actorName,
        actorRole,
        userShortHash,
        isAdminRoot,
        now
      });
      if (!result.ok) {
        return res.status(result.status || 400).json({
          ok: false,
          ...(result.code ? { code: result.code } : {}),
          ...(result.latestRecord ? { latestRecord: result.latestRecord } : {}),
          error: result.error
        });
      }
      if (!result.skippedDeleted) {
        savedRecords.push(result.savedRecord);
        if (result.previousSnapshot) {
          replacedSnapshots.push(result.previousSnapshot);
        }
      }
    }

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'USER_BATCH_SAVE_RECORDS',
      targetDatabase: collection,
      targetId: `${savedRecords.length} items`,
      status: 'SUCCESS',
      detail: `Menyimpan permanen ${savedRecords.length} data ke ${collection} untuk @${actorName}.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan daftar data impor ke database server.' });
    }
    if (replacedSnapshots.length > 0) {
      void cleanupOrphanStorageFromRemovedValues(replacedSnapshots, db);
    }
    return res.status(200).json({
      ok: true,
      collection,
      savedRecords,
      databaseMetrics: computeDatabaseMetrics(db),
      lastUpdated: db.lastUpdated,
      message: `${savedRecords.length} data berhasil disimpan permanen ke akun Anda.`
    });
  }

  if (actionType === 'SAVE_SERVICE_BACKGROUND') {
    const metrics = computeDatabaseMetrics(db);
    if (metrics.totalPercentUsed >= 100) {
      return res.status(507).json({
        ok: false,
        error: 'Kapasitas total Database Admin mencapai 100% (Penuh). Hubungi Admin untuk perluasan kapasitas.'
      });
    }

    const rawIncoming = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const requestedRole = String(rawIncoming.role || body.role || '').trim();
    const targetRole =
      ctx.userRecord?.role && VALID_ROLES.includes(ctx.userRecord.role)
        ? ctx.userRecord.role
        : VALID_ROLES.includes(requestedRole)
        ? requestedRole
        : 'TU';

    const storageKey = `${isolationKey}:${targetRole}`;
    if (!db.userServiceBackgrounds || typeof db.userServiceBackgrounds !== 'object') {
      db.userServiceBackgrounds = {};
    }
    const prevEntry = db.userServiceBackgrounds[storageKey];
    const offloadRes = await offloadBase64AttachmentsInPayload(rawIncoming, 'profil-sekolah', prevEntry);
    if (!offloadRes.ok) {
      return res.status(offloadRes.status || 503).json({ ok: false, error: offloadRes.error });
    }
    const incoming = offloadRes.value || rawIncoming;

    const bgCheck = validateBackgroundConfigInput(incoming, {
      actorName,
      defaultOpacity: 0.72
    });
    if (!bgCheck.valid || !bgCheck.config) {
      return res.status(400).json({
        ok: false,
        error: bgCheck.error || 'Konfigurasi background layanan tidak valid.'
      });
    }

    const savedEntry = {
      ...bgCheck.config,
      role: targetRole,
      userId: isolationKey,
      username: actorName,
      deleted: false,
      updatedAt: now
    };
    db.userServiceBackgrounds[storageKey] = savedEntry;

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'SAVE_USER_SERVICE_BACKGROUND',
      targetDatabase: 'userServiceBackgrounds',
      targetId: storageKey,
      status: 'SUCCESS',
      detail: `Menyimpan background menu layanan ${targetRole} secara permanen untuk @${actorName}.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan background layanan ke database server.' });
    }
    if (prevEntry) {
      void cleanupOrphanStorageFromRemovedValues([prevEntry], db);
    }
    return res.status(200).json({
      ok: true,
      isolationKey,
      storageKey,
      role: targetRole,
      entry: savedEntry,
      lastUpdated: db.lastUpdated,
      message: `Background layanan ${ROLE_LABELS_MAP[targetRole] || targetRole} tersimpan permanen untuk akun Anda.`
    });
  }

  if (actionType === 'RESET_SERVICE_BACKGROUND') {
    const requestedRole = String(body.payload?.role || body.role || '').trim();
    const targetRole =
      ctx.userRecord?.role && VALID_ROLES.includes(ctx.userRecord.role)
        ? ctx.userRecord.role
        : VALID_ROLES.includes(requestedRole)
        ? requestedRole
        : 'TU';
    const storageKey = `${isolationKey}:${targetRole}`;

    if (!db.userServiceBackgrounds || typeof db.userServiceBackgrounds !== 'object') {
      db.userServiceBackgrounds = {};
    }
    const prevEntry = db.userServiceBackgrounds[storageKey];
    const deletedEntry = {
      mode: 'default',
      presetId: 'default',
      role: targetRole,
      userId: isolationKey,
      username: actorName,
      deleted: true,
      updatedAt: now
    };
    db.userServiceBackgrounds[storageKey] = deletedEntry;

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'RESET_USER_SERVICE_BACKGROUND',
      targetDatabase: 'userServiceBackgrounds',
      targetId: storageKey,
      status: 'SUCCESS',
      detail: `Mengembalikan background menu layanan ${targetRole} milik @${actorName} ke tampilan standar.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan pengaturan ulang background layanan ke database server.' });
    }
    if (prevEntry) {
      void cleanupOrphanStorageFromRemovedValues([prevEntry], db);
    }
    return res.status(200).json({
      ok: true,
      isolationKey,
      storageKey,
      role: targetRole,
      entry: deletedEntry,
      lastUpdated: db.lastUpdated,
      message: `Background layanan ${ROLE_LABELS_MAP[targetRole] || targetRole} dikembalikan ke tampilan standar.`
    });
  }

  if (actionType === 'DELETE_RECORD') {
    const collection = String(body.collection || '').trim();
    if (!VALID_COLLECTIONS.includes(collection)) {
      return res.status(400).json({ ok: false, error: `Koleksi "${collection}" tidak valid.` });
    }
    const targetId = body.id !== undefined ? body.id : body.payload?.id;
    const result = deleteUserIsolatedRecord(db, collection, targetId, {
      isolationKey,
      actorName,
      actorRole,
      isAdminRoot
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ ok: false, error: result.error });
    }
    if (result.mode !== 'soft-delete') {
      appendAuditLog(db, {
        actor: actorName,
        actorRole,
        action: 'USER_HIDE_OR_DELETE_RECORD',
        targetDatabase: collection,
        targetId: result.deletedId,
        status: 'SUCCESS',
        detail: `Menghapus/menyembunyikan data (${result.mode}) pada ${collection} untuk @${actorName}.`
      });
    }
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan penghapusan data ke database server.' });
    }
    if (Array.isArray(result.removedSnapshots) && result.removedSnapshots.length > 0) {
      void cleanupOrphanStorageFromRemovedValues(result.removedSnapshots, db);
    }
    return res.status(200).json({
      ok: true,
      collection,
      deletedIds: [result.deletedId],
      mode: result.mode,
      databaseMetrics: computeDatabaseMetrics(db),
      lastUpdated: db.lastUpdated,
      message: 'Data berhasil dihapus secara permanen.'
    });
  }

  if (actionType === 'DELETE_RECORDS_BATCH') {
    const collection = String(body.collection || '').trim();
    if (!VALID_COLLECTIONS.includes(collection)) {
      return res.status(400).json({ ok: false, error: `Koleksi "${collection}" tidak valid.` });
    }
    const rawIds = Array.isArray(body.ids)
      ? body.ids
      : Array.isArray(body.payload?.ids)
      ? body.payload.ids
      : [];
    const uniqueIds = Array.from(
      new Set(rawIds.map(x => String(x || '').trim()).filter(Boolean))
    ).slice(0, 1000);

    if (uniqueIds.length === 0) {
      return res.status(400).json({ ok: false, error: 'Daftar ID data yang akan dihapus kosong.' });
    }

    const allRemovedSnapshots = [];
    for (const targetId of uniqueIds) {
      const result = deleteUserIsolatedRecord(db, collection, targetId, {
        isolationKey,
        actorName,
        actorRole,
        isAdminRoot
      });
      if (!result.ok) {
        return res.status(result.status || 400).json({ ok: false, error: result.error });
      }
      if (Array.isArray(result.removedSnapshots)) {
        allRemovedSnapshots.push(...result.removedSnapshots);
      }
    }

    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: 'USER_BATCH_DELETE_RECORDS',
      targetDatabase: collection,
      targetId: `${uniqueIds.length} items`,
      status: 'SUCCESS',
      detail: `Menghapus permanen ${uniqueIds.length} data terpilih dari ${collection} untuk @${actorName}.`
    });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan penghapusan massal ke database server.' });
    }
    if (allRemovedSnapshots.length > 0) {
      void cleanupOrphanStorageFromRemovedValues(allRemovedSnapshots, db);
    }
    return res.status(200).json({
      ok: true,
      collection,
      deletedIds: uniqueIds,
      databaseMetrics: computeDatabaseMetrics(db),
      lastUpdated: db.lastUpdated,
      message: `${uniqueIds.length} data terpilih berhasil dihapus secara permanen.`
    });
  }

  return res.status(400).json({ ok: false, error: `Jenis aksi penyimpanan "${actionType}" tidak dikenali.` });
  });
}

// =====================================================================
// 4. ADMIN AUTH, DATABASE MANAGEMENT, CAPACITY, BACKUP, MIGRATION
// =====================================================================

function buildAdminSecurityStatus(db) {
  const envPass = getAdminPasscodeEnv();
  const sessionSecretEnv = (process.env.SESSION_SECRET || '').trim();
  const sessionSecretEnvConfigured = sessionSecretEnv.length >= 16;
  const persistentPepperConfigured =
    typeof db?.serverSecurityPepper === 'string' && db.serverSecurityPepper.trim().length >= 16;
  const hasDefaultAdminCredentials = Boolean(db?.adminAccount?.isDefaultCredentials && !envPass);
  const accessRules = { ...DEFAULT_ACCESS_RULES, ...(db?.accessRules || {}) };
  const storageInfo = getStorageInfo();
  const mailStatus = getMailProviderStatus();
  const recoveryEmail = resolveConfiguredAdminRecoveryEmail(db?.adminAccount);
  const recoveryEmailMasked = maskEmailAddress(recoveryEmail);

  const users = Array.isArray(db?.accessUsers) ? db.accessUsers : [];
  const approvedUsers = users.filter(u => u && u.status === 'APPROVED');
  const pendingUsersCount = users.filter(u => u && u.status === 'PENDING').length;
  const resetRequestedUsersCount = users.filter(
    u => u && u.resetRequestStatus === 'REQUESTED'
  ).length;
  const mustChangePassUsersCount = users.filter(
    u => u && u.mustChangePassword === true
  ).length;
  const usersMissingHash = users.filter(u => u && !u.passwordHash).length;

  const auditLogs = Array.isArray(db?.auditLogs) ? db.auditLogs : [];
  const nowMs = Date.now();
  const last24hMs = 24 * 60 * 60 * 1000;

  let failedLogins24h = 0;
  let deniedActionsTotal = 0;
  let blockedNonAdminDeletes = 0;
  let unauthorizedAdminAttempts = 0;
  let failedTotal = 0;

  const securityEventActions = new Set([
    'ADMIN_LOGIN_FAILED',
    'LOGIN_FAILED',
    'ADMIN_RESET_VERIFY_FAILED',
    'UNAUTHORIZED_ADMIN_ATTEMPT',
    'BLOCKED_NON_ADMIN_DELETE',
    'ADMIN_LOGIN_SUCCESS',
    'ADMIN_CHANGE_PASSWORD',
    'ADMIN_UPDATE_PROFILE',
    'ADMIN_PASSWORD_RESET_VIA_EMAIL',
    'USER_CHANGE_PASSWORD',
    'ISSUE_RESET_PASSWORD',
    'UPDATE_SECURITY_RULES'
  ]);

  const recentSecurityEvents = [];
  for (const log of auditLogs) {
    if (!log || typeof log !== 'object') continue;
    const tsMs = Date.parse(log.timestamp || '');
    const isWithin24h = Number.isFinite(tsMs) && nowMs - tsMs <= last24hMs;
    if (
      (log.action === 'LOGIN_FAILED' || log.action === 'ADMIN_LOGIN_FAILED') &&
      isWithin24h
    ) {
      failedLogins24h += 1;
    }
    if (log.status === 'DENIED') deniedActionsTotal += 1;
    if (log.status === 'FAILED') failedTotal += 1;
    if (log.action === 'BLOCKED_NON_ADMIN_DELETE') blockedNonAdminDeletes += 1;
    if (log.action === 'UNAUTHORIZED_ADMIN_ATTEMPT') unauthorizedAdminAttempts += 1;

    if (
      recentSecurityEvents.length < 20 &&
      (log.status === 'DENIED' || log.status === 'FAILED' || securityEventActions.has(log.action))
    ) {
      recentSecurityEvents.push({
        id: log.id,
        timestamp: log.timestamp,
        actor: log.actor,
        actorRole: log.actorRole,
        action: log.action,
        targetDatabase: log.targetDatabase,
        status: log.status,
        detail: log.detail
      });
    }
  }

  const backups = Array.isArray(db?.backups) ? db.backups : [];
  const lastBackupAt =
    db?.backupSchedule?.lastBackupAt || (backups[0] ? backups[0].createdAt : '') || '';

  const checks = [
    {
      id: 'admin_credentials',
      category: 'Autentikasi Admin',
      title: 'Kredensial Admin Utama',
      status: hasDefaultAdminCredentials ? 'FAIL' : 'PASS',
      detail: envPass
        ? 'Sandi Admin dikunci menggunakan environment variable server (ADMIN_PASSCODE).'
        : hasDefaultAdminCredentials
        ? 'Akun Admin masih menggunakan username/sandi bawaan (admin / admin123). Risiko pembobolan tinggi jika dipublikasikan.'
        : `Kredensial Admin sudah dikustomisasi (@${db?.adminAccount?.username || 'admin'}) dengan hash scrypt.`,
      recommendation: hasDefaultAdminCredentials
        ? 'Segera ubah username dan sandi Admin di tab Profil Admin, atau atur ADMIN_PASSCODE di Secrets/Environment.'
        : 'Pertahankan sandi minimal 10+ karakter unik dan hindari membagikannya.'
    },
    {
      id: 'session_signing',
      category: 'Sesi & Token',
      title: 'Penandatanganan Token & Kunci Sesi',
      status: sessionSecretEnvConfigured ? 'PASS' : persistentPepperConfigured ? 'WARN' : 'FAIL',
      detail: sessionSecretEnvConfigured
        ? 'Token sesi ditandatangani HMAC-SHA256 menggunakan SESSION_SECRET khusus dari Environment server.'
        : persistentPepperConfigured
        ? 'SESSION_SECRET belum diatur di Environment; server memakai pepper acak 256-bit tersimpan di database.'
        : 'Kunci sesi belum dikonfigurasi secara permanen.',
      recommendation: sessionSecretEnvConfigured
        ? 'Cookie sesi aktif memakai HttpOnly + SameSite=Lax (Secure di produksi) dan rotasi token saat ganti sandi.'
        : 'Tambahkan SESSION_SECRET (minimal 32 karakter acak) pada Environment Variables / Vercel Secrets.'
    },
    {
      id: 'password_hashing',
      category: 'Penyimpanan Sandi',
      title: 'Enkripsi Sandi Pengguna (scrypt)',
      status: usersMissingHash === 0 ? 'PASS' : 'WARN',
      detail:
        usersMissingHash === 0
          ? `Seluruh ${users.length} akun operator dan akun Admin dienkripsi dengan salt acak 16-byte + scrypt 64-byte (zero plaintext).`
          : `${usersMissingHash} akun lama belum terenkripsi penuh ke hash scrypt.`,
      recommendation:
        usersMissingHash === 0
          ? 'Sandi tidak pernah dikirim ke browser dan tidak ikut diekspor pada file cadangan.'
          : 'Minta pengguna terkait masuk ulang agar sistem meng-upgrade hash secara otomatis.'
    },
    {
      id: 'token_revocation',
      category: 'Sesi & Token',
      title: 'Pembatalan Token Otomatis (Token Versioning)',
      status: 'PASS',
      detail:
        'Setiap perubahan sandi, reset sandi, atau penolakan akun otomatis menaikkan tokenVersion sehingga sesi lama langsung hangus.',
      recommendation: 'Token yang dicuri sebelum penggantian sandi tidak dapat dipakai kembali.'
    },
    {
      id: 'cors_csrf',
      category: 'Jaringan & API',
      title: 'Isolasi CORS & Validasi Origin Mutasi',
      status: 'PASS',
      detail:
        'Domain eksternal acak (termasuk situs lain di *.vercel.app / *.run.app) diblokir dari permintaan berkredensial dan mutasi lintas-origin.',
      recommendation:
        'Hanya origin domain aplikasi ini, localhost, atau ALLOWED_ORIGINS/APP_URL resmi yang diizinkan.'
    },
    {
      id: 'reset_protection',
      category: 'Kontrol Akses',
      title: 'Proteksi Kode Reset & Informasi Publik',
      status: 'PASS',
      detail:
        'Endpoint pengecekan status akun publik tidak lagi membocorkan kode reset sementara ataupun identitas sekolah privat.',
      recommendation:
        'Pastikan kode reset sementara (RST-xxxx) hanya diberikan langsung oleh Admin kepada operator bersangkutan.'
    },
    {
      id: 'rbac_approval',
      category: 'Kontrol Akses',
      title: 'Persetujuan Admin & Pembatasan Hapus',
      status: accessRules.requireAdminApproval ? 'PASS' : 'WARN',
      detail: accessRules.requireAdminApproval
        ? 'Pendaftaran operator baru wajib disetujui Admin; penghapusan langsung oleh non-admin ke database inti diblokir server.'
        : 'Persetujuan otomatis aktif (requireAdminApproval = false); akun baru langsung aktif tanpa tinjauan Admin.',
      recommendation: accessRules.requireAdminApproval
        ? 'Pertahankan aturan persetujuan Admin agar pihak asing tidak bisa masuk otomatis.'
        : 'Aktifkan "Wajib Persetujuan Admin" di tab Akun & Audit untuk mencegah registrasi liar.'
    },
    {
      id: 'rate_limiting',
      category: 'Anti Brute-Force',
      title: 'Pembatasan Percobaan (Rate Limiter) & Proxy IP',
      status: 'PASS',
      detail:
        'Login Admin/Operator, pendaftaran, cek status, dan permintaan reset sandi dibatasi per IP dengan pembacaan IP proxy terpercaya.',
      recommendation:
        'Pantau daftar kejadian DENIED/FAILED di bawah untuk mendeteksi percobaan tebak sandi berulang.'
    },
    {
      id: 'backup_persistence',
      category: 'Ketahanan Data',
      title: 'Persistensi Cloud, Cache & Backup',
      status: storageInfo.cloudPersistent && !storageInfo.fallbackActive ? 'PASS' : 'WARN',
      detail:
        storageInfo.cloudPersistent && !storageInfo.fallbackActive
          ? `Database Utama Supabase PostgreSQL (siops_kv) aktif dengan cache ${storageInfo.cacheActive ? 'Upstash Redis' : 'non-cache'} & ${backups.length} snapshot cadangan.`
          : `Penyimpanan berjalan pada mode terbatas/read-only (${storageInfo.label}).`,
      recommendation:
        storageInfo.cloudPersistent && !storageInfo.fallbackActive
          ? 'Backup berkala, optimistic concurrency, dan Soft-Delete melindungi data dari konflik & penghapusan tidak disengaja.'
          : 'Pastikan SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (dan UPSTASH_REDIS_REST_URL/TOKEN untuk cache cepat) terpasang di Environment Variables.'
    }
  ];

  // Score calculation out of 100
  let earnedPoints = 0;
  const maxPoints = checks.length * 10;
  for (const chk of checks) {
    if (chk.status === 'PASS') earnedPoints += 10;
    else if (chk.status === 'WARN') earnedPoints += 6;
  }
  const overallScore = Math.max(0, Math.min(100, Math.round((earnedPoints / maxPoints) * 100)));
  const overallGrade = hasDefaultAdminCredentials
    ? 'KRITIS'
    : overallScore >= 85
    ? 'KUAT'
    : overallScore >= 65
    ? 'CUKUP'
    : 'PERLU PERBAIKAN';

  return {
    checkedAt: new Date().toISOString(),
    overallScore,
    overallGrade,
    checks,
    metrics: {
      totalUsersCount: users.length,
      approvedUsersCount: approvedUsers.length,
      pendingUsersCount,
      resetRequestedUsersCount,
      mustChangePassUsersCount,
      failedLogins24h,
      deniedActionsTotal,
      failedTotal,
      blockedNonAdminDeletes,
      unauthorizedAdminAttempts,
      auditLogCount: auditLogs.length,
      backupCount: backups.length,
      lastBackupAt,
      hasDefaultAdminCredentials,
      envAdminPasscodeActive: Boolean(envPass),
      sessionSecretEnvConfigured,
      recoveryEmailMasked,
      emailDeliveryConfigured: mailStatus.configured,
      requireAdminApproval: Boolean(accessRules.requireAdminApproval),
      enforceUniquePassword: Boolean(accessRules.enforceUniquePassword),
      enforceSingleServicePerUser: Boolean(accessRules.enforceSingleServicePerUser),
      storageMode: storageInfo.storageMode,
      cloudPersistent: Boolean(storageInfo.cloudPersistent),
      fallbackActive: Boolean(storageInfo.fallbackActive)
    },
    recentSecurityEvents
  };
}

export async function handleAdminRoute(segments, req, res) {
  const runInner = async () => {
  const pathJoined = segments.join('/');
  let adminRequiredModules = ALL_STORAGE_MODULES;
  if (pathJoined === 'auth/status') {
    adminRequiredModules = [STORAGE_MODULES.USERS];
  } else if (
    pathJoined === 'auth/reset-request' ||
    pathJoined === 'auth/reset-confirm' ||
    pathJoined === 'auth/login' ||
    pathJoined === 'auth/refresh' ||
    pathJoined === 'auth/profile' ||
    pathJoined === 'auth/change-password' ||
    segments[0] === 'users'
  ) {
    adminRequiredModules = [STORAGE_MODULES.USERS, STORAGE_MODULES.AUDIT_LOGS];
  } else if (pathJoined === 'site-settings') {
    adminRequiredModules = [STORAGE_MODULES.USERS, STORAGE_MODULES.SETTINGS, STORAGE_MODULES.AUDIT_LOGS];
  } else if (
    (segments[0] === 'submissions' && segments[2] === 'reject') ||
    (segments[0] === 'trash' && segments[2] === 'purge')
  ) {
    adminRequiredModules = [STORAGE_MODULES.USERS, STORAGE_MODULES.NOTIFIKASI, STORAGE_MODULES.AUDIT_LOGS];
  }
  const isMutatingAdminRoute = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
  const db = await readDbModules(adminRequiredModules, { bypassCache: isMutatingAdminRoute });

  // Public-accessible Admin Auth bootstrap & login endpoints
  if (pathJoined === 'auth/status' && req.method === 'GET') {
    const envPass = getAdminPasscodeEnv();
    const recoveryEmail = resolveConfiguredAdminRecoveryEmail(db.adminAccount);
    const mailStatus = getMailProviderStatus();
    return res.status(200).json({
      envOverrideActive: Boolean(envPass),
      isClaimed: Boolean(db.adminAccount?.passwordHash || db.adminCredentialHash),
      setupRequired: false,
      isDefaultCredentials: Boolean(db.adminAccount?.isDefaultCredentials && !envPass),
      recoveryEmailConfigured: Boolean(recoveryEmail),
      recoveryEmailMasked: maskEmailAddress(recoveryEmail),
      emailDeliveryConfigured: mailStatus.configured
    });
  }

  if (pathJoined === 'auth/reset-request' && req.method === 'POST') {
    return await handleAdminResetRequest(req, res, db);
  }

  if (pathJoined === 'auth/reset-confirm' && req.method === 'POST') {
    return await handleAdminResetConfirm(req, res, db);
  }

  if (pathJoined === 'auth/claim' && req.method === 'POST') {
    return res.status(409).json({
      ok: false,
      error: 'Akun Admin default sudah tersedia otomatis. Silakan masuk menggunakan username & sandi Admin.'
    });
  }

  if (pathJoined === 'auth/login' && req.method === 'POST') {
    const ipKey = `admin:${getClientIpKey(req)}`;
    const rate = checkLoginRateLimit(ipKey, 12, 5 * 60 * 1000);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        error: `Terlalu banyak percobaan login Admin. Silakan coba lagi dalam ${rate.retryAfterSec} detik.`
      });
    }

    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) {
      return res.status(400).json({ ok: false, error: bodyCheck.error });
    }
    const rawUsername = String(bodyCheck.value?.username || '').trim();
    const password = String(bodyCheck.value?.password || '').trim();
    if (!password) {
      return res.status(400).json({ ok: false, error: 'Masukkan username dan sandi Admin.' });
    }

    const adminAcc = db.adminAccount;
    if (adminAcc && adminAcc.status !== 'ACTIVE') {
      return res.status(403).json({ ok: false, error: 'Akun Admin sedang berstatus nonaktif.' });
    }

    if (rawUsername && adminAcc) {
      const idLower = rawUsername.toLowerCase();
      const validIds = [
        String(adminAcc.username || 'admin').toLowerCase(),
        ...(adminAcc.email ? [String(adminAcc.email).toLowerCase()] : [])
      ];
      if (!validIds.includes(idLower)) {
        appendAuditLog(db, {
          actor: rawUsername,
          actorRole: 'PUBLIC',
          action: 'ADMIN_LOGIN_FAILED',
          targetDatabase: 'system',
          status: 'DENIED',
          detail: `Username Admin tidak cocok saat login (@${rawUsername}).`
        });
        await writeDb(db);
        return res.status(401).json({ ok: false, error: 'Username atau sandi Admin tidak sesuai!' });
      }
    }

    const envPass = getAdminPasscodeEnv();
    let verified = false;
    if (envPass) {
      verified = timingSafeEqualStr(password, envPass);
    } else if (adminAcc?.passwordHash) {
      verified = await verifySecret(password, adminAcc.passwordHash);
    } else if (db.adminCredentialHash) {
      verified = await verifySecret(password, db.adminCredentialHash);
    }

    if (!verified) {
      appendAuditLog(db, {
        actor: rawUsername || getClientIpKey(req),
        actorRole: 'PUBLIC',
        action: 'ADMIN_LOGIN_FAILED',
        targetDatabase: 'system',
        status: 'DENIED',
        detail: 'Sandi Admin salah saat mencoba membuka Panel Database Admin.'
      });
      await writeDb(db);
      return res.status(401).json({ ok: false, error: 'Username atau sandi Admin tidak sesuai!' });
    }

    resetLoginRateLimit(ipKey);
    maybeRunScheduledBackup(db);
    const activeAdminUsername = adminAcc?.username || 'admin';
    const activeAdminName = adminAcc?.namaLengkap || 'Administrator Utama';
    appendAuditLog(db, {
      actor: activeAdminUsername,
      actorRole: 'ADMIN',
      action: 'ADMIN_LOGIN_SUCCESS',
      targetDatabase: 'system',
      status: 'SUCCESS',
      detail: `Admin @${activeAdminUsername} berhasil terautentikasi membuka Database Satu Pintu.`
    });
    await writeDb(db);

    const issued = signSessionToken(
      {
        sub: adminAcc?.id || 'admin-root',
        username: activeAdminUsername,
        namaLengkap: activeAdminName,
        role: 'ADMIN',
        sessionType: 'admin',
        tv: Number(adminAcc?.tokenVersion || 0)
      },
      undefined,
      db.serverSecurityPepper
    );
    setSessionCookie(res, issued.token);

    return res.status(200).json({
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      adminProfile: sanitizeAdminProfile(adminAcc),
      message: `Autentikasi Admin (@${activeAdminUsername}) berhasil.`
    });
  }

  // All routes below strictly require verified Admin Bearer Token!
  const adminCtx = await requireAdminOrReject(req, res, db, `admin/${pathJoined}`);
  if (!adminCtx) return;

  if (pathJoined === 'security-status' && req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      security: buildAdminSecurityStatus(db)
    });
  }

  if (pathJoined === 'auth/refresh' && req.method === 'POST') {
    const adminAcc = db.adminAccount;
    const issued = signSessionToken(
      {
        sub: adminAcc?.id || 'admin-root',
        username: adminAcc?.username || 'admin',
        namaLengkap: adminAcc?.namaLengkap || 'Administrator Utama',
        role: 'ADMIN',
        sessionType: 'admin',
        tv: Number(adminAcc?.tokenVersion || 0)
      },
      undefined,
      db.serverSecurityPepper
    );
    setSessionCookie(res, issued.token);

    return res.status(200).json({ ok: true, token: issued.token, expiresAt: issued.expiresAt });
  }

  if (pathJoined === 'auth/profile' && req.method === 'PUT') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });

    const payload = bodyCheck.value || {};
    const adminAcc = db.adminAccount;
    const currentPassword = String(payload.currentPassword || '').trim();
    const newUsername = String(payload.newUsername ?? adminAcc?.username ?? 'admin').trim();
    const newEmail = String(payload.newEmail ?? adminAcc?.email ?? DEFAULT_ADMIN_RECOVERY_EMAIL).trim();
    const newRecoveryEmail = String(
      payload.newRecoveryEmail ?? adminAcc?.recoveryEmail ?? (newEmail || DEFAULT_ADMIN_RECOVERY_EMAIL)
    ).trim();
    const newNamaLengkap = String(payload.newNamaLengkap ?? adminAcc?.namaLengkap ?? 'Administrator Utama').trim();
    const newPassword = String(payload.newPassword || '').trim();

    if (newEmail && !isValidEmailFormat(newEmail)) {
      return res.status(400).json({ ok: false, error: 'Format email Admin tidak valid.' });
    }
    if (newRecoveryEmail && !isValidEmailFormat(newRecoveryEmail)) {
      return res.status(400).json({ ok: false, error: 'Format email pemulihan reset sandi Admin tidak valid.' });
    }

    if (!newUsername || newUsername.length < 3 || newUsername.length > 50) {
      return res.status(400).json({ ok: false, error: 'Username Admin wajib 3 sampai 50 karakter.' });
    }
    if (!/^[a-zA-Z0-9._@-]+$/.test(newUsername)) {
      return res.status(400).json({
        ok: false,
        error: 'Username Admin hanya boleh berisi huruf, angka, titik (.), garis bawah (_), hubung (-), atau @.'
      });
    }
    if (!newNamaLengkap) {
      return res.status(400).json({ ok: false, error: 'Nama lengkap Admin tidak boleh kosong.' });
    }
    if (
      (db.accessUsers || []).some(
        u => u && u.username.toLowerCase() === newUsername.toLowerCase() && u.status !== 'REJECTED'
      )
    ) {
      return res.status(409).json({
        ok: false,
        error: `Username "@${newUsername}" sudah digunakan oleh akun operator layanan.`
      });
    }

    const envPass = getAdminPasscodeEnv();
    const usernameChanged = newUsername.toLowerCase() !== String(adminAcc?.username || 'admin').toLowerCase();
    const passwordChanged = Boolean(newPassword);

    if (passwordChanged && envPass) {
      return res.status(409).json({
        ok: false,
        error: 'Sandi Admin saat ini dikelola melalui environment variable ADMIN_PASSCODE di server.'
      });
    }
    if (passwordChanged && (newPassword.length < 6 || newPassword.length > 100)) {
      return res.status(400).json({ ok: false, error: 'Sandi Admin baru minimal 6 karakter.' });
    }

    if (usernameChanged || passwordChanged) {
      if (!currentPassword) {
        return res.status(400).json({
          ok: false,
          error: 'Masukkan sandi Admin saat ini untuk mengonfirmasi perubahan username/sandi.'
        });
      }
      const currentValid = envPass
        ? timingSafeEqualStr(currentPassword, envPass)
        : await verifySecret(currentPassword, adminAcc?.passwordHash || db.adminCredentialHash);
      if (!currentValid) {
        return res.status(401).json({ ok: false, error: 'Sandi Admin saat ini tidak sesuai.' });
      }
    }

    const now = new Date().toISOString();
    const updatedHash = passwordChanged
      ? await hashSecret(newPassword)
      : adminAcc?.passwordHash || db.adminCredentialHash;

    const nextAdminTv =
      usernameChanged || passwordChanged
        ? (Number(adminAcc?.tokenVersion) || 0) + 1
        : Number(adminAcc?.tokenVersion || 0);

    db.adminAccount = {
      ...(adminAcc || { id: 'admin-root', role: 'ADMIN', status: 'ACTIVE', createdAt: now }),
      username: newUsername,
      email: newEmail || DEFAULT_ADMIN_RECOVERY_EMAIL,
      recoveryEmail: newRecoveryEmail || newEmail || DEFAULT_ADMIN_RECOVERY_EMAIL,
      namaLengkap: newNamaLengkap,
      role: 'ADMIN',
      status: 'ACTIVE',
      passwordHash: updatedHash,
      tokenVersion: nextAdminTv,
      isDefaultCredentials:
        usernameChanged || passwordChanged ? false : Boolean(adminAcc?.isDefaultCredentials),
      updatedAt: now
    };
    db.adminCredentialHash = updatedHash;

    appendAuditLog(db, {
      actor: newUsername,
      actorRole: 'ADMIN',
      action: 'ADMIN_UPDATE_PROFILE',
      targetDatabase: 'system',
      status: 'SUCCESS',
      detail: `Profil/kredensial Admin diperbarui (@${newUsername}${passwordChanged ? ', sandi diubah' : ''}).`
    });
    await writeDb(db);

    const issued = signSessionToken(
      {
        sub: db.adminAccount.id,
        username: db.adminAccount.username,
        namaLengkap: db.adminAccount.namaLengkap,
        role: 'ADMIN',
        sessionType: 'admin',
        tv: nextAdminTv
      },
      undefined,
      db.serverSecurityPepper
    );
    setSessionCookie(res, issued.token);

    return res.status(200).json({
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      adminProfile: sanitizeAdminProfile(db.adminAccount),
      message: 'Profil dan kredensial Admin berhasil diperbarui dan disimpan permanen!'
    });
  }

  if (pathJoined === 'auth/change-password' && req.method === 'POST') {
    const envPass = getAdminPasscodeEnv();
    if (envPass) {
      return res.status(409).json({
        ok: false,
        error: 'Sandi Admin saat ini dikelola melalui environment variable ADMIN_PASSCODE di server.'
      });
    }
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const newPassword = String(bodyCheck.value?.newPassword || '').trim();
    if (newPassword.length < 6) {
      return res.status(400).json({ ok: false, error: 'Sandi Admin baru minimal 6 karakter.' });
    }
    const nextHash = await hashSecret(newPassword);
    const nextAdminTv = (Number(db.adminAccount?.tokenVersion) || 0) + 1;
    db.adminCredentialHash = nextHash;
    if (db.adminAccount) {
      db.adminAccount = {
        ...db.adminAccount,
        passwordHash: nextHash,
        isDefaultCredentials: false,
        tokenVersion: nextAdminTv,
        updatedAt: new Date().toISOString()
      };
    }
    appendAuditLog(db, {
      actor: db.adminAccount?.username || 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'ADMIN_CHANGE_PASSWORD',
      targetDatabase: 'system',
      status: 'SUCCESS',
      detail: 'Sandi Admin Utama diperbarui (scrypt hash).'
    });
    await writeDb(db);

    const issued = signSessionToken(
      {
        sub: db.adminAccount?.id || 'admin-root',
        username: db.adminAccount?.username || 'admin',
        namaLengkap: db.adminAccount?.namaLengkap || 'Administrator Utama',
        role: 'ADMIN',
        sessionType: 'admin',
        tv: nextAdminTv
      },
      undefined,
      db.serverSecurityPepper
    );
    setSessionCookie(res, issued.token);

    return res.status(200).json({
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      message: 'Sandi Admin berhasil diperbarui dan dienkripsi di server.'
    });
  }

  if (pathJoined === 'dashboard' && req.method === 'GET') {
    const didScheduled = maybeRunScheduledBackup(db);
    if (didScheduled) await writeDb(db);
    return res.status(200).json({
      ok: true,
      data: buildAdminStateResponse(db),
      ...getStorageInfo()
    });
  }

  // Site Settings (Welcome Headline & Main Menu Background Customization)
  if (pathJoined === 'site-settings' && req.method === 'PUT') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });

    const offloadSiteRes = await offloadBase64AttachmentsInPayload(
      bodyCheck.value,
      'profil-sekolah',
      db.siteSettings || null
    );
    if (!offloadSiteRes.ok) {
      return res.status(offloadSiteRes.status || 503).json({ ok: false, error: offloadSiteRes.error });
    }
    const cleanSitePayload = offloadSiteRes.value || bodyCheck.value || {};

    const hasHeadline = cleanSitePayload?.welcomeHeadline !== undefined;
    const headline = hasHeadline
      ? String(cleanSitePayload?.welcomeHeadline || '').trim().slice(0, 200)
      : db.siteSettings?.welcomeHeadline || DEFAULT_WELCOME_HEADLINE;
    const subheadline =
      cleanSitePayload?.welcomeSubheadline !== undefined
        ? String(cleanSitePayload.welcomeSubheadline || '').trim().slice(0, 400)
        : db.siteSettings?.welcomeSubheadline || DEFAULT_WELCOME_SUBHEADLINE;

    if (!headline) {
      return res.status(400).json({ ok: false, error: 'Kalimat pembuka tidak boleh kosong.' });
    }

    let nextMainBackground = db.siteSettings?.mainBackground ?? null;
    const hasMainBackground = Object.prototype.hasOwnProperty.call(cleanSitePayload, 'mainBackground');
    if (hasMainBackground) {
      const bgCheck = validateBackgroundConfigInput(cleanSitePayload.mainBackground, {
        actorName: 'ADMIN_UTAMA',
        defaultOpacity: 0.55
      });
      if (!bgCheck.valid) {
        return res.status(400).json({ ok: false, error: bgCheck.error });
      }
      nextMainBackground = bgCheck.config;
    }

    const hasOfficialLetterTemplates = Object.prototype.hasOwnProperty.call(
      cleanSitePayload,
      'officialLetterTemplates'
    );
    let nextOfficialLetterTemplates = Array.isArray(db.siteSettings?.officialLetterTemplates)
      ? db.siteSettings.officialLetterTemplates
      : [];

    if (hasOfficialLetterTemplates) {
      const rawList = cleanSitePayload.officialLetterTemplates;
      if (!Array.isArray(rawList)) {
        return res.status(400).json({
          ok: false,
          error: 'Format daftar template surat resmi harus berupa array.'
        });
      }
      nextOfficialLetterTemplates = rawList.slice(0, 40).map((item, idx) => {
        const obj = item && typeof item === 'object' ? item : {};
        const cleanId = String(obj.id || `custom_${idx + 1}`)
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 64);
        const cleanLabel = String(obj.label || `Surat ${idx + 1}`).trim().slice(0, 80);
        const cleanHeading = String(obj.heading || cleanLabel.toUpperCase()).trim().slice(0, 120);
        const cleanLayout = ['tugas_izin', 'pengantar_tabel', 'naskah_resmi'].includes(obj.layoutMode)
          ? obj.layoutMode
          : 'naskah_resmi';
        const docxStr = typeof obj.docxTemplateBase64 === 'string' ? obj.docxTemplateBase64 : '';
        const visualStr = typeof obj.visualRefBase64 === 'string' ? obj.visualRefBase64 : '';
        return {
          id: cleanId || `custom_${idx + 1}`,
          label: cleanLabel || `Surat ${idx + 1}`,
          heading: cleanHeading || 'SURAT RESMI',
          nomorPrefix: String(obj.nomorPrefix || '421.3').trim().slice(0, 40),
          layoutMode: cleanLayout,
          ...(obj.defaultPaperSize === 'F4' || obj.defaultPaperSize === 'A4'
            ? { defaultPaperSize: obj.defaultPaperSize }
            : {}),
          subHeadingLine1: String(obj.subHeadingLine1 || '').slice(0, 200),
          subHeadingLine2: String(obj.subHeadingLine2 || '').slice(0, 200),
          defaultDasar: String(obj.defaultDasar || '').slice(0, 1000),
          introParagraph: String(obj.introParagraph || '').slice(0, 3000),
          closingParagraph: String(obj.closingParagraph || '').slice(0, 2000),
          defaultWaktu: String(obj.defaultWaktu || '').slice(0, 120),
          defaultLampiran: String(obj.defaultLampiran || '').slice(0, 120),
          keteranganLabel: String(obj.keteranganLabel || '').slice(0, 120),
          jabatanPenandaTangan: String(obj.jabatanPenandaTangan || 'Kepala sekolah').slice(0, 120),
          ...((docxStr.startsWith('data:') && docxStr.length <= 1_800_000) ||
          (/^https?:\/\/[^\s<>'"]{6,2048}$/i.test(docxStr.trim()))
            ? {
                docxTemplateBase64: docxStr.trim(),
                docxTemplateFileName: String(obj.docxTemplateFileName || 'template.docx').slice(0, 160)
              }
            : {}),
          ...((visualStr.startsWith('data:') && visualStr.length <= 1_800_000) ||
          (/^https?:\/\/[^\s<>'"]{6,2048}$/i.test(visualStr.trim()))
            ? {
                visualRefBase64: visualStr.trim(),
                visualRefFileName: String(obj.visualRefFileName || 'contoh_format').slice(0, 160),
                visualRefMimeType: String(obj.visualRefMimeType || 'application/pdf').slice(0, 120)
              }
            : {}),
          updatedAt: new Date().toISOString()
        };
      });
    }

    const prevSiteSettings = db.siteSettings ? { ...db.siteSettings } : null;
    db.siteSettings = {
      welcomeHeadline: headline,
      welcomeSubheadline: subheadline,
      mainBackground: nextMainBackground,
      officialLetterTemplates: nextOfficialLetterTemplates,
      updatedAt: new Date().toISOString(),
      updatedBy: 'ADMIN_UTAMA'
    };
    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: hasOfficialLetterTemplates
        ? 'UPDATE_LETTER_FORMATS'
        : hasMainBackground && !hasHeadline
        ? 'UPDATE_MAIN_BACKGROUND'
        : 'UPDATE_WELCOME_TEXT',
      targetDatabase: 'siteSettings',
      status: 'SUCCESS',
      detail: hasOfficialLetterTemplates
        ? `Format Surat Resmi Admin diperbarui (${nextOfficialLetterTemplates.length} jenis surat).`
        : hasMainBackground
        ? `Pengaturan tampilan & background halaman pembuka diperbarui (mode: ${nextMainBackground?.mode || 'default'}).`
        : `Kalimat pembuka diperbarui menjadi "${headline}".`
    });
    await writeDb(db);
    if (prevSiteSettings) {
      void cleanupOrphanStorageFromRemovedValues([prevSiteSettings], db);
    }
    return res.status(200).json({
      ok: true,
      siteSettings: db.siteSettings,
      message: hasOfficialLetterTemplates
        ? 'Format Surat Resmi berhasil disimpan & disinkronkan ke seluruh layanan.'
        : hasMainBackground && !hasHeadline
        ? 'Background menu utama berhasil diperbarui untuk semua pengunjung.'
        : 'Pengaturan halaman pembuka berhasil diperbarui.'
    });
  }

  // Global Database Quota Setting
  if (pathJoined === 'quota' && req.method === 'PUT') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const quotaBytes = Number(bodyCheck.value?.databaseQuotaBytes);
    if (!Number.isFinite(quotaBytes) || quotaBytes < 100 * 1024 || quotaBytes > 500 * 1024 * 1024) {
      return res.status(400).json({
        ok: false,
        error: 'Batas kapasitas total harus antara 100 KB sampai 500 MB.'
      });
    }
    db.databaseQuotaBytes = Math.round(quotaBytes);
    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'UPDATE_DB_QUOTA',
      targetDatabase: 'system',
      status: 'SUCCESS',
      detail: `Kuota total database diatur ke ${Math.round(quotaBytes / 1024)} KB.`
    });
    await writeDb(db);
    return res.status(200).json({
      ok: true,
      databaseMetrics: computeDatabaseMetrics(db),
      message: 'Batas kapasitas total Database Admin berhasil diperbarui.'
    });
  }

  // Tambah Database Baru & Kelola Database
  if (pathJoined === 'databases' && req.method === 'POST') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const input = bodyCheck.value || {};

    const rawCode = String(input.code || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    const name = String(input.name || '').trim().slice(0, 120);
    const moduleName = String(input.module || 'Umum / Lintas Layanan').trim().slice(0, 120);
    const description = String(input.description || '').trim().slice(0, 500);
    const maxRecords = Math.max(10, Math.min(100000, Number(input.maxRecords) || 2000));
    const capacityLimitBytes = Math.max(
      4096,
      Math.min(100 * 1024 * 1024, Number(input.capacityLimitBytes) || 2 * 1024 * 1024)
    );
    const status = ['ACTIVE', 'ARCHIVED'].includes(input.status) ? input.status : 'ACTIVE';

    if (!rawCode || !isValidIdentifier(rawCode)) {
      return res.status(400).json({
        ok: false,
        error: 'Kode database wajib 2-64 karakter (huruf, angka, garis bawah, atau tanda hubung).'
      });
    }
    if (!name) {
      return res.status(400).json({ ok: false, error: 'Nama database wajib diisi.' });
    }
    if ((db.databaseRegistry || []).some(d => d.code.toLowerCase() === rawCode)) {
      return res.status(409).json({
        ok: false,
        error: `Kode database "${rawCode}" sudah terdaftar di Database Admin.`
      });
    }

    const fields = Array.isArray(input.fields)
      ? input.fields
          .filter(f => f && typeof f === 'object' && isValidIdentifier(String(f.key || '')))
          .slice(0, 20)
          .map(f => ({
            key: String(f.key).trim(),
            label: String(f.label || f.key).trim().slice(0, 80),
            type: ['text', 'number', 'date', 'boolean', 'select'].includes(f.type) ? f.type : 'text',
            required: Boolean(f.required)
          }))
      : [
          { key: 'judul', label: 'Judul / Nama Data', type: 'text', required: true },
          { key: 'keterangan', label: 'Keterangan', type: 'text', required: false }
        ];

    const now = new Date().toISOString();
    const newDbDef = {
      code: rawCode,
      name,
      module: moduleName,
      description,
      capacityLimitBytes,
      maxRecords,
      status,
      isBuiltin: false,
      fields,
      createdAt: now,
      updatedAt: now
    };

    db.databaseRegistry.push(newDbDef);
    if (!db.customDatabaseRecords || typeof db.customDatabaseRecords !== 'object') {
      db.customDatabaseRecords = {};
    }
    db.customDatabaseRecords[rawCode] = [];

    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'CREATE_DATABASE',
      targetDatabase: rawCode,
      status: 'SUCCESS',
      detail: `Database baru "${name}" (${rawCode}) ditambahkan dengan batas ${maxRecords} baris / ${Math.round(capacityLimitBytes / 1024)} KB.`
    });
    await writeDb(db);

    return res.status(201).json({
      ok: true,
      database: newDbDef,
      databaseMetrics: computeDatabaseMetrics(db),
      message: `Database baru "${name}" berhasil dibuat dan terintegrasi di Database Admin.`
    });
  }

  if (segments[0] === 'databases' && segments[1]) {
    const dbCode = segments[1];
    const targetIdx = (db.databaseRegistry || []).findIndex(d => d.code === dbCode);
    if (targetIdx === -1) {
      return res.status(404).json({ ok: false, error: `Database "${dbCode}" tidak ditemukan.` });
    }

    if (req.method === 'PUT') {
      const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
      if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
      const updates = bodyCheck.value || {};
      const existing = db.databaseRegistry[targetIdx];

      const nextDef = {
        ...existing,
        ...(updates.name ? { name: String(updates.name).trim().slice(0, 120) } : {}),
        ...(updates.module ? { module: String(updates.module).trim().slice(0, 120) } : {}),
        ...(updates.description !== undefined ? { description: String(updates.description).trim().slice(0, 500) } : {}),
        ...(updates.maxRecords !== undefined
          ? { maxRecords: Math.max(5, Math.min(100000, Number(updates.maxRecords) || existing.maxRecords)) }
          : {}),
        ...(updates.capacityLimitBytes !== undefined
          ? {
              capacityLimitBytes: Math.max(
                2048,
                Math.min(100 * 1024 * 1024, Number(updates.capacityLimitBytes) || existing.capacityLimitBytes)
              )
            }
          : {}),
        ...(updates.status && ['ACTIVE', 'ARCHIVED', 'LOCKED'].includes(updates.status)
          ? { status: updates.status }
          : {}),
        updatedAt: new Date().toISOString()
      };

      db.databaseRegistry[targetIdx] = nextDef;
      appendAuditLog(db, {
        actor: 'ADMIN_UTAMA',
        actorRole: 'ADMIN',
        action: 'UPDATE_DATABASE_CONFIG',
        targetDatabase: dbCode,
        status: 'SUCCESS',
        detail: `Pengaturan database "${nextDef.name}" diperbarui (status: ${nextDef.status}, batas: ${nextDef.maxRecords} baris).`
      });
      await writeDb(db);
      return res.status(200).json({
        ok: true,
        database: nextDef,
        databaseMetrics: computeDatabaseMetrics(db),
        message: `Konfigurasi database "${nextDef.name}" berhasil diperbarui.`
      });
    }

    if (req.method === 'DELETE') {
      const existing = db.databaseRegistry[targetIdx];
      if (existing.isBuiltin) {
        return res.status(403).json({
          ok: false,
          error: 'Database inti bawaan sistem tidak dapat dihapus, hanya dapat diubah statusnya menjadi Arsip atau Terkunci.'
        });
      }
      const rows = Array.isArray(db.customDatabaseRecords?.[dbCode]) ? db.customDatabaseRecords[dbCode] : [];
      db.databaseRegistry = db.databaseRegistry.filter(d => d.code !== dbCode);
      delete db.customDatabaseRecords[dbCode];

      const trashEntry = {
        trashId: `trsh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceCollection: '__CUSTOM_DATABASE__',
        isCustomDb: true,
        originalId: dbCode,
        itemTitle: `Database: ${existing.name} (${rows.length} data)`,
        itemSnapshot: { definition: existing, records: rows },
        deletedAt: new Date().toISOString(),
        deletedBy: 'ADMIN_UTAMA',
        reason: 'Soft-delete database kustom oleh Admin'
      };
      if (!Array.isArray(db.softDeletedItems)) db.softDeletedItems = [];
      db.softDeletedItems.unshift(trashEntry);

      appendAuditLog(db, {
        actor: 'ADMIN_UTAMA',
        actorRole: 'ADMIN',
        action: 'SOFT_DELETE_DATABASE',
        targetDatabase: dbCode,
        status: 'SUCCESS',
        detail: `Database kustom "${existing.name}" dipindahkan ke Arsip Sementara.`
      });
      const writeOk = await writeDb(db);
      if (!writeOk) {
        return res.status(500).json({ ok: false, error: 'Gagal menyimpan penghapusan database ke server.' });
      }
      return res.status(200).json({
        ok: true,
        trashEntry,
        databaseMetrics: computeDatabaseMetrics(db),
        message: `Database "${existing.name}" dipindahkan ke Arsip Sementara (bisa dipulihkan kapan saja).`
      });
    }
  }

  // Admin Records CRUD (Built-in + Custom Databases, with Schema Validation, Capacity Enforcement & Soft-Delete)
  if (segments[0] === 'records' && segments[1]) {
    const collection = segments[1];
    const recordId = segments[2] || '';
    const customDb = (db.databaseRegistry || []).find(d => d.code === collection && !d.isBuiltin);
    if (!VALID_COLLECTIONS.includes(collection) && !customDb) {
      return res.status(400).json({ ok: false, error: `Database/koleksi "${collection}" tidak terdaftar.` });
    }

    if (req.method === 'POST') {
      const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
      if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });

      const offloadRes = await offloadBase64AttachmentsInPayload(
        bodyCheck.value,
        resolveStorageFolderForCollection(collection, bodyCheck.value)
      );
      if (!offloadRes.ok) {
        return res.status(offloadRes.status || 503).json({ ok: false, error: offloadRes.error });
      }

      const validation = validateRecordForCollection(collection, offloadRes.value, customDb || null);
      if (!validation.valid) {
        appendAuditLog(db, {
          actor: 'ADMIN_UTAMA',
          actorRole: 'ADMIN',
          action: 'SCHEMA_VALIDATION_REJECTED',
          targetDatabase: collection,
          status: 'FAILED',
          detail: validation.error
        });
        await writeDb(db);
        return res.status(400).json({ ok: false, error: validation.error });
      }

      if (isRecordGlobalTombstoned(db, collection, validation.record.id)) {
        return res.status(409).json({
          ok: false,
          code: 'RECORD_DELETED',
          error: 'Data dengan ID tersebut sudah pernah dihapus. Pulihkan dari Arsip Sementara atau gunakan ID baru.'
        });
      }

      const capCheck = checkWriteCapacity(db, collection, getByteSize(validation.record));
      if (!capCheck.allowed) {
        appendAuditLog(db, {
          actor: 'ADMIN_UTAMA',
          actorRole: 'ADMIN',
          action: 'CAPACITY_LOCK_BLOCKED',
          targetDatabase: collection,
          status: 'FAILED',
          detail: capCheck.error
        });
        await writeDb(db);
        return res.status(capCheck.status).json({ ok: false, error: capCheck.error });
      }

      if (customDb) {
        if (!Array.isArray(db.customDatabaseRecords[collection])) db.customDatabaseRecords[collection] = [];
        db.customDatabaseRecords[collection].unshift(validation.record);
      } else {
        if (!Array.isArray(db[collection])) db[collection] = [];
        db[collection].unshift(validation.record);
      }

      appendAuditLog(db, {
        actor: 'ADMIN_UTAMA',
        actorRole: 'ADMIN',
        action: 'CREATE_RECORD',
        targetDatabase: collection,
        targetId: validation.record.id,
        status: 'SUCCESS',
        detail: `Menambahkan data baru ke ${collection}.`
      });
      const writeOk = await writeDb(db);
      if (!writeOk) {
        return res.status(500).json({ ok: false, error: 'Gagal menyimpan data baru ke database server.' });
      }
      return res.status(201).json({
        ok: true,
        created: validation.record,
        databaseMetrics: computeDatabaseMetrics(db)
      });
    }

    if (req.method === 'PUT' && recordId) {
      const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
      if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });

      const list = customDb
        ? db.customDatabaseRecords?.[collection] || []
        : db[collection] || [];
      const idx = list.findIndex(r => r && r.id === recordId);
      const existingRec = idx !== -1 ? list[idx] : null;
      const expectedUpdatedAt =
        typeof bodyCheck.value?.expectedUpdatedAt === 'string'
          ? bodyCheck.value.expectedUpdatedAt.trim()
          : '';
      if (
        expectedUpdatedAt &&
        existingRec &&
        typeof existingRec.updatedAt === 'string' &&
        existingRec.updatedAt.trim() !== expectedUpdatedAt
      ) {
        return res.status(409).json({
          ok: false,
          code: 'CONFLICT_STALE_VERSION',
          latestRecord: existingRec,
          error: 'Data ini baru saja diperbarui di sesi lain. Versi terbaru telah dimuat.'
        });
      }

      const isDeletedInTrash = isRecordGlobalTombstoned(db, collection, recordId);
      if (idx === -1 && (expectedUpdatedAt || isDeletedInTrash)) {
        return res.status(404).json({
          ok: false,
          code: 'RECORD_DELETED',
          error: 'Data ini sudah dihapus sehingga pembaruan tidak diterapkan.'
        });
      }

      const offloadRes = await offloadBase64AttachmentsInPayload(
        bodyCheck.value,
        resolveStorageFolderForCollection(collection, bodyCheck.value),
        existingRec
      );
      if (!offloadRes.ok) {
        return res.status(offloadRes.status || 503).json({ ok: false, error: offloadRes.error });
      }

      const mergedCandidate =
        idx === -1 ? { ...offloadRes.value, id: recordId } : { ...list[idx], ...offloadRes.value, id: recordId };

      const validation = validateRecordForCollection(collection, mergedCandidate, customDb || null);
      if (!validation.valid) {
        return res.status(400).json({ ok: false, error: validation.error });
      }

      const prevAdminRecord = idx !== -1 ? list[idx] : null;
      const nextList = [...list];
      if (idx === -1) nextList.unshift(validation.record);
      else nextList[idx] = validation.record;

      if (customDb) db.customDatabaseRecords[collection] = nextList;
      else db[collection] = nextList;

      appendAuditLog(db, {
        actor: 'ADMIN_UTAMA',
        actorRole: 'ADMIN',
        action: 'UPDATE_RECORD',
        targetDatabase: collection,
        targetId: recordId,
        status: 'SUCCESS',
        detail: `Memperbarui data ID ${recordId} di ${collection}.`
      });
      const writeOk = await writeDb(db);
      if (!writeOk) {
        return res.status(500).json({ ok: false, error: 'Gagal menyimpan pembaruan data ke database server.' });
      }
      if (prevAdminRecord) {
        void cleanupOrphanStorageFromRemovedValues([prevAdminRecord], db);
      }
      return res.status(200).json({
        ok: true,
        updated: validation.record,
        databaseMetrics: computeDatabaseMetrics(db)
      });
    }

    if (req.method === 'DELETE' && recordId) {
      const result = softDeleteRecord(db, {
        collection,
        id: recordId,
        actor: 'ADMIN_UTAMA',
        reason: 'Soft-delete melalui Database Admin'
      });
      if (!result.ok) {
        return res.status(result.status || 404).json({ ok: false, error: result.error });
      }
      const writeOk = await writeDb(db);
      if (!writeOk) {
        return res.status(500).json({ ok: false, error: 'Gagal menyimpan penghapusan data ke database server.' });
      }
      if (result.trashEntry?.itemSnapshot) {
        void cleanupOrphanStorageFromRemovedValues([result.trashEntry.itemSnapshot], db);
      }
      return res.status(200).json({
        ok: true,
        softDeleted: result.trashEntry,
        databaseMetrics: computeDatabaseMetrics(db),
        message: 'Data dipindahkan ke Arsip Sementara (Soft-Delete) dan dapat dipulihkan.'
      });
    }
  }

  // Soft-Delete Trash Restore & Permanent Purge
  if (segments[0] === 'trash' && segments[1] && segments[2] === 'restore' && req.method === 'POST') {
    const result = restoreSoftDeletedRecord(db, { trashId: segments[1], actor: 'ADMIN_UTAMA' });
    if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan pemulihan arsip ke database server.' });
    }
    return res.status(200).json({
      ok: true,
      restored: result.restored,
      message: 'Data berhasil dipulihkan dari Arsip Sementara ke database aktif.'
    });
  }

  if (segments[0] === 'trash' && segments[1] && segments[2] === 'purge' && req.method === 'DELETE') {
    const confirmHeader = req.headers['x-confirm-purge'];
    if (confirmHeader !== 'CONFIRM_PERMANENT_DELETE') {
      return res.status(400).json({
        ok: false,
        error: 'Konfirmasi berlapis diperlukan untuk penghapusan permanen.'
      });
    }
    const targetTrashEntry = (db.softDeletedItems || []).find(t => t.trashId === segments[1]);
    const result = purgeSoftDeletedRecord(db, { trashId: segments[1], actor: 'ADMIN_UTAMA' });
    if (!result.ok) return res.status(result.status || 404).json({ ok: false, error: result.error });
    const writeOk = await writeDb(db);
    if (!writeOk) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan penghapusan permanen ke database server.' });
    }
    if (targetTrashEntry?.itemSnapshot) {
      void cleanupOrphanStorageFromRemovedValues([targetTrashEntry.itemSnapshot], db);
    }
    return res.status(200).json({
      ok: true,
      purgedId: result.purgedId,
      message: 'Data dihapus permanen dari Arsip Sementara.'
    });
  }

  // Backups & Restore
  if (pathJoined === 'backups' && req.method === 'POST') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    const label = bodyCheck.valid ? String(bodyCheck.value?.label || '').trim() : '';
    const snap = createBackupSnapshot(db, {
      type: 'MANUAL',
      label: label || undefined,
      actor: 'ADMIN_UTAMA'
    });
    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'CREATE_BACKUP',
      targetDatabase: 'all',
      targetId: snap.id,
      status: 'SUCCESS',
      detail: `Membuat cadangan penuh "${snap.label}" (${snap.totalRecords} baris).`
    });
    await writeDb(db);
    const { snapshot: _s, ...meta } = snap;
    return res.status(201).json({
      ok: true,
      backup: meta,
      message: 'Snapshot cadangan penuh berhasil disimpan di server.'
    });
  }

  if (pathJoined === 'backups/schedule' && req.method === 'PUT') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const enabled = Boolean(bodyCheck.value?.enabled);
    const intervalHours = Math.max(1, Math.min(720, Number(bodyCheck.value?.intervalHours) || 24));
    db.backupSchedule = {
      ...(db.backupSchedule || {}),
      enabled,
      intervalHours
    };
    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'UPDATE_BACKUP_SCHEDULE',
      targetDatabase: 'system',
      status: 'SUCCESS',
      detail: `Jadwal pencadangan otomatis: ${enabled ? `Aktif tiap ${intervalHours} jam` : 'Nonaktif'}.`
    });
    await writeDb(db);
    return res.status(200).json({ ok: true, backupSchedule: db.backupSchedule });
  }

  if (pathJoined === 'backups/restore' && req.method === 'POST') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const { backupId, uploadedSnapshot } = bodyCheck.value || {};

    let targetSnapData = null;
    if (backupId) {
      const found = (db.backups || []).find(b => b.id === backupId);
      if (!found || !found.snapshot) {
        return res.status(404).json({ ok: false, error: 'Snapshot cadangan tidak ditemukan.' });
      }
      targetSnapData = found.snapshot;
    } else if (uploadedSnapshot && typeof uploadedSnapshot === 'object') {
      if (!Array.isArray(uploadedSnapshot.tasks) && !Array.isArray(uploadedSnapshot.accessUsers)) {
        return res.status(400).json({ ok: false, error: 'File JSON cadangan tidak memiliki struktur SI-OPS yang valid.' });
      }
      targetSnapData = uploadedSnapshot;
    } else {
      return res.status(400).json({ ok: false, error: 'Pilih snapshot cadangan atau unggah file JSON cadangan.' });
    }

    // Create a safety snapshot BEFORE restoring
    createBackupSnapshot(db, {
      type: 'PRE_RESTORE',
      label: 'Cadangan Keamanan Pra-Pemulihan',
      actor: 'ADMIN_UTAMA'
    });

    const preservedBackups = db.backups;
    const preservedAdminAccount = db.adminAccount;
    const preservedAdminHash = db.adminCredentialHash;
    const preservedPepper = db.serverSecurityPepper;

    Object.assign(db, targetSnapData, {
      backups: preservedBackups,
      adminAccount: preservedAdminAccount,
      adminCredentialHash: preservedAdminHash,
      serverSecurityPepper: preservedPepper
    });
    delete db.adminPassword;
    delete db.adminAccountReset;

    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'RESTORE_BACKUP',
      targetDatabase: 'all',
      targetId: backupId || 'uploaded-json',
      status: 'SUCCESS',
      detail: 'Pemulihan database penuh berhasil dijalankan.'
    });
    await writeDb(db);
    return res.status(200).json({
      ok: true,
      message: 'Pemulihan Database Admin dari cadangan berhasil!'
    });
  }

  // Migration & Rollback
  if (pathJoined === 'migrate' && req.method === 'POST') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const result = runDataMigration(db, {
      ...bodyCheck.value,
      actor: 'ADMIN_UTAMA'
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ ok: false, error: result.error });
    }
    await writeDb(db);
    return res.status(200).json({
      ok: true,
      report: result.report,
      databaseMetrics: computeDatabaseMetrics(db),
      message: `Migrasi selesai: ${result.report.migratedCount} berhasil, ${result.report.skippedCount} duplikat dilewati, ${result.report.failedCount} gagal.`
    });
  }

  if (pathJoined === 'migrate/rollback' && req.method === 'POST') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const migrationId = String(bodyCheck.value?.migrationId || '').trim();
    if (!migrationId) return res.status(400).json({ ok: false, error: 'ID migrasi wajib diisi.' });
    const result = rollbackMigration(db, { migrationId, actor: 'ADMIN_UTAMA' });
    if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error });
    await writeDb(db);
    return res.status(200).json({
      ok: true,
      migrationId: result.migrationId,
      message: 'Rollback migrasi berhasil! Data telah dikembalikan ke kondisi sebelum migrasi.'
    });
  }

  // Staff Submissions Review (Approve/Apply or Reject)
  if (segments[0] === 'submissions' && segments[1] && segments[2] === 'approve' && req.method === 'POST') {
    const subId = segments[1];
    const subIdx = (db.staffSubmissions || []).findIndex(s => s.id === subId);
    if (subIdx === -1) return res.status(404).json({ ok: false, error: 'Ajuan operator tidak ditemukan.' });
    const sub = db.staffSubmissions[subIdx];
    if (sub.status !== 'PENDING_ADMIN_REVIEW') {
      return res.status(409).json({ ok: false, error: 'Ajuan ini sudah diproses sebelumnya.' });
    }

    if (VALID_COLLECTIONS.includes(sub.targetCollection)) {
      const validation = validateRecordForCollection(sub.targetCollection, sub.payload);
      if (!validation.valid) return res.status(400).json({ ok: false, error: validation.error });
      const capCheck = checkWriteCapacity(db, sub.targetCollection, getByteSize(validation.record));
      if (!capCheck.allowed) return res.status(capCheck.status).json({ ok: false, error: capCheck.error });

      const arr = Array.isArray(db[sub.targetCollection]) ? db[sub.targetCollection] : [];
      const existIdx = arr.findIndex(x => x && x.id === validation.record.id);
      if (existIdx !== -1) arr[existIdx] = validation.record;
      else arr.unshift(validation.record);
      db[sub.targetCollection] = arr;
    } else if (sub.targetCollection === 'schoolConfigLetterhead' && sub.payload?.isolationKey) {
      db.schoolConfig = db.schoolConfig || {};
      db.schoolConfig.userLetterheads = {
        ...(db.schoolConfig.userLetterheads || {}),
        [sub.payload.isolationKey]: sub.payload.data
      };
    } else if (sub.targetCollection === 'schoolConfigSignature' && sub.payload?.isolationKey) {
      db.schoolConfig = db.schoolConfig || {};
      db.schoolConfig.userSignatures = {
        ...(db.schoolConfig.userSignatures || {}),
        [sub.payload.isolationKey]: sub.payload.data
      };
    } else if (sub.targetCollection === 'tupoksiDefinitions' && sub.payload) {
      db.tupoksiDefinitions = sub.payload;
    }

    db.staffSubmissions[subIdx] = {
      ...sub,
      status: 'APPROVED_APPLIED',
      reviewedAt: new Date().toISOString(),
      reviewedBy: 'ADMIN_UTAMA'
    };
    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'APPROVE_STAFF_SUBMISSION',
      targetDatabase: sub.targetCollection,
      targetId: sub.id,
      status: 'SUCCESS',
      detail: `Menyetujui ajuan @${sub.submittedBy} (${sub.operationType}) ke ${sub.targetCollection}.`
    });
    await writeDb(db);
    return res.status(200).json({
      ok: true,
      submission: db.staffSubmissions[subIdx],
      message: `Ajuan dari @${sub.submittedBy} disetujui dan masuk ke Database Admin.`
    });
  }

  if (segments[0] === 'submissions' && segments[1] && segments[2] === 'reject' && req.method === 'POST') {
    const subId = segments[1];
    const subIdx = (db.staffSubmissions || []).findIndex(s => s.id === subId);
    if (subIdx === -1) return res.status(404).json({ ok: false, error: 'Ajuan operator tidak ditemukan.' });
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    const reason = bodyCheck.valid ? String(bodyCheck.value?.reason || 'Ditolak Admin').slice(0, 300) : 'Ditolak Admin';
    db.staffSubmissions[subIdx] = {
      ...db.staffSubmissions[subIdx],
      status: 'REJECTED',
      rejectReason: reason,
      reviewedAt: new Date().toISOString(),
      reviewedBy: 'ADMIN_UTAMA'
    };
    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'REJECT_STAFF_SUBMISSION',
      targetDatabase: db.staffSubmissions[subIdx].targetCollection,
      targetId: subId,
      status: 'SUCCESS',
      detail: `Menolak ajuan @${db.staffSubmissions[subIdx].submittedBy}: ${reason}`
    });
    await writeDb(db);
    return res.status(200).json({ ok: true, submission: db.staffSubmissions[subIdx] });
  }

  // Admin User Management Actions
  if (pathJoined === 'users/rules' && req.method === 'PUT') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const nextRules = {
      requireAdminApproval:
        bodyCheck.value?.requireAdminApproval !== undefined
          ? Boolean(bodyCheck.value.requireAdminApproval)
          : db.accessRules?.requireAdminApproval ?? true,
      enforceUniquePassword:
        bodyCheck.value?.enforceUniquePassword !== undefined
          ? Boolean(bodyCheck.value.enforceUniquePassword)
          : db.accessRules?.enforceUniquePassword ?? true,
      enforceSingleServicePerUser:
        bodyCheck.value?.enforceSingleServicePerUser !== undefined
          ? Boolean(bodyCheck.value.enforceSingleServicePerUser)
          : db.accessRules?.enforceSingleServicePerUser ?? true
    };
    db.accessRules = nextRules;
    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'UPDATE_SECURITY_RULES',
      targetDatabase: 'accessRules',
      status: 'SUCCESS',
      detail: `Aturan keamanan diperbarui: approval=${nextRules.requireAdminApproval}, uniquePass=${nextRules.enforceUniquePassword}, singleService=${nextRules.enforceSingleServicePerUser}.`
    });
    await writeDb(db);
    return res.status(200).json({ ok: true, accessRules: nextRules });
  }

  if (pathJoined === 'users' && req.method === 'POST') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const { namaLengkap, username, role, password, status = 'APPROVED' } = bodyCheck.value || {};
    const cleanName = String(namaLengkap || '').trim();
    const cleanUsername = String(username || '').trim();
    const cleanPass = String(password || '').trim();
    if (!cleanName || !cleanUsername || cleanPass.length < 4 || !VALID_ROLES.includes(role)) {
      return res.status(400).json({ ok: false, error: 'Lengkapi nama, username, layanan valid, dan sandi minimal 4 karakter.' });
    }
    const rules = { ...DEFAULT_ACCESS_RULES, ...(db.accessRules || {}) };
    const existingUsers = db.accessUsers || [];
    if (rules.enforceSingleServicePerUser && existingUsers.some(u => u.username.toLowerCase() === cleanUsername.toLowerCase())) {
      return res.status(409).json({ ok: false, error: `Username "@${cleanUsername}" sudah terdaftar.` });
    }
    const fp = computePasswordFingerprint(cleanPass, db.serverSecurityPepper);
    if (
      rules.enforceUniquePassword &&
      existingUsers.some(
        u => u.username.toLowerCase() !== cleanUsername.toLowerCase() && u.passwordFingerprint === fp
      )
    ) {
      return res.status(409).json({ ok: false, error: 'Sandi sudah digunakan oleh pengguna lain.' });
    }

    const now = new Date().toISOString();
    const schoolIdentity = normalizeUserSchoolIdentity(bodyCheck.value?.schoolIdentity);
    const created = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      namaLengkap: cleanName,
      username: cleanUsername,
      role,
      ...(schoolIdentity ? { schoolIdentity } : {}),
      passwordHash: await hashSecret(cleanPass),
      passwordFingerprint: fp,
      status: ['APPROVED', 'PENDING', 'REJECTED'].includes(status) ? status : 'APPROVED',
      createdAt: now,
      approvedAt: status === 'APPROVED' ? now : undefined,
      passwordChangeHistory: [{ changedAt: now, source: 'ADMIN_CREATE', maskedPreview: '••••••' }]
    };
    db.accessUsers = [created, ...existingUsers];
    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'ADMIN_CREATE_USER',
      targetDatabase: 'accessUsers',
      targetId: created.id,
      status: 'SUCCESS',
      detail: `Menambahkan akun @${cleanUsername} (${ROLE_LABELS_MAP[role]}).`
    });
    await writeDb(db);
    return res.status(201).json({
      ok: true,
      user: sanitizeAccessUserForClient(created, { isAdmin: true }),
      message: `Pengguna "@${cleanUsername}" berhasil ditambahkan.`
    });
  }

  if (segments[0] === 'users' && segments[1] && segments[2] && req.method === 'POST') {
    const userId = segments[1];
    const subAction = segments[2];
    const target = (db.accessUsers || []).find(u => u.id === userId);
    if (!target) return res.status(404).json({ ok: false, error: 'Data pengguna tidak ditemukan.' });

    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ ok: false, error: bodyCheck.error });
    const body = bodyCheck.value || {};
    const rules = { ...DEFAULT_ACCESS_RULES, ...(db.accessRules || {}) };
    const now = new Date().toISOString();

    if (subAction === 'approve') {
      const assignedPass = body.password !== undefined ? String(body.password).trim() : '';
      let updatedUser = { ...target, status: 'APPROVED', approvedAt: now };
      if (assignedPass) {
        if (assignedPass.length < 4) return res.status(400).json({ ok: false, error: 'Sandi minimal 4 karakter.' });
        const fp = computePasswordFingerprint(assignedPass, db.serverSecurityPepper);
        if (
          rules.enforceUniquePassword &&
          (db.accessUsers || []).some(
            u => u.id !== target.id && u.username.toLowerCase() !== target.username.toLowerCase() && u.passwordFingerprint === fp
          )
        ) {
          return res.status(409).json({ ok: false, error: 'Sandi konflik dengan pengguna lain.' });
        }
        updatedUser.passwordHash = await hashSecret(assignedPass);
        updatedUser.passwordFingerprint = fp;
        delete updatedUser.password;
      }
      db.accessUsers = db.accessUsers.map(u => (u.id === userId ? updatedUser : u));
      appendAuditLog(db, {
        actor: 'ADMIN_UTAMA',
        actorRole: 'ADMIN',
        action: 'APPROVE_USER',
        targetDatabase: 'accessUsers',
        targetId: userId,
        status: 'SUCCESS',
        detail: `Menyetujui akun @${target.username} (${ROLE_LABELS_MAP[target.role]}).`
      });
      await writeDb(db);
      return res.status(200).json({
        ok: true,
        user: sanitizeAccessUserForClient(updatedUser, { isAdmin: true }),
        message: `Akun "@${target.username}" resmi disetujui.`
      });
    }

    if (subAction === 'reject') {
      const updatedUser = {
        ...target,
        status: 'REJECTED',
        rejectedAt: now,
        tokenVersion: (Number(target.tokenVersion) || 0) + 1
      };
      db.accessUsers = db.accessUsers.map(u => (u.id === userId ? updatedUser : u));
      appendAuditLog(db, {
        actor: 'ADMIN_UTAMA',
        actorRole: 'ADMIN',
        action: 'REJECT_USER',
        targetDatabase: 'accessUsers',
        targetId: userId,
        status: 'SUCCESS',
        detail: `Menolak akun @${target.username}.`
      });
      await writeDb(db);
      return res.status(200).json({
        ok: true,
        user: sanitizeAccessUserForClient(updatedUser, { isAdmin: true }),
        message: `Akun "@${target.username}" ditandai DITOLAK.`
      });
    }

    if (subAction === 'reset-password' || subAction === 'set-password') {
      const newPass = String(body.password || '').trim();
      if (newPass.length < 4) return res.status(400).json({ ok: false, error: 'Sandi minimal 4 karakter.' });
      const fp = computePasswordFingerprint(newPass, db.serverSecurityPepper);
      if (
        rules.enforceUniquePassword &&
        (db.accessUsers || []).some(
          u => u.id !== target.id && u.username.toLowerCase() !== target.username.toLowerCase() && u.passwordFingerprint === fp
        )
      ) {
        return res.status(409).json({ ok: false, error: 'Sandi konflik dengan pengguna lain.' });
      }
      const isReset = subAction === 'reset-password';
      const updatedUser = {
        ...target,
        passwordHash: await hashSecret(newPass),
        passwordFingerprint: fp,
        mustChangePassword: isReset,
        tokenVersion: (Number(target.tokenVersion) || 0) + 1,
        resetRequestStatus: isReset ? 'RESET_ISSUED' : target.resetRequestStatus,
        resetIssuedAt: isReset ? now : target.resetIssuedAt,
        ...(isReset ? { tempResetCode: newPass } : {}),
        passwordUpdatedAt: now,
        passwordChangeHistory: [
          { changedAt: now, source: isReset ? 'RESET_BY_ADMIN' : 'USER_CHANGE', maskedPreview: '••••••' },
          ...(Array.isArray(target.passwordChangeHistory) ? target.passwordChangeHistory : [])
        ].slice(0, 20)
      };
      delete updatedUser.password;

      db.accessUsers = db.accessUsers.map(u => (u.id === userId ? updatedUser : u));
      appendAuditLog(db, {
        actor: 'ADMIN_UTAMA',
        actorRole: 'ADMIN',
        action: isReset ? 'ISSUE_RESET_PASSWORD' : 'ADMIN_SET_PASSWORD',
        targetDatabase: 'accessUsers',
        targetId: userId,
        status: 'SUCCESS',
        detail: `${isReset ? 'Menerbitkan sandi reset sementara' : 'Mengubah sandi'} untuk @${target.username}.`
      });
      await writeDb(db);
      return res.status(200).json({
        ok: true,
        user: sanitizeAccessUserForClient(updatedUser, { isAdmin: true }),
        message: isReset
          ? `Sandi reset sementara "${newPass}" dikirim ke notifikasi akun "@${target.username}".`
          : `Sandi akun "@${target.username}" berhasil diperbarui.`
      });
    }
  }

    return res.status(404).json({ error: `Endpoint Admin tidak ditemukan: /api/admin/${pathJoined}` });
  };

  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return await runInner();
  }
  return withDbWriteLock(runInner);
}

// =====================================================================
// 5. PROTECTED /api/crud/:collection HANDLER (ADMIN-ONLY WRITE/DELETE)
// =====================================================================

export async function handleProtectedCrud(collection, id, req, res) {
  const runInner = async () => {
  const isMutatingCrud = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
  const db = await readDb({ bypassCache: isMutatingCrud });
  const customDb = (db.databaseRegistry || []).find(d => d.code === collection && !d.isBuiltin);
  if (!VALID_COLLECTIONS.includes(collection) && !customDb) {
    return res.status(400).json({ error: `Koleksi tidak valid: ${collection}` });
  }

  if (req.method === 'GET') {
    const authCtx = await requireStaffOrAdminOrReject(req, res, db, `crud/${collection}`);
    if (!authCtx) return;
    const items = customDb
      ? Array.isArray(db.customDatabaseRecords?.[collection])
        ? db.customDatabaseRecords[collection]
        : []
      : Array.isArray(db[collection])
      ? db[collection]
      : [];

    const safeItems =
      collection === 'accessUsers'
        ? items.map(u => sanitizeAccessUserForClient(u, { isAdmin: authCtx.isAdmin }))
        : items;

    if (!id) {
      return res.status(200).json({ success: true, collection, count: safeItems.length, data: safeItems });
    }
    const found = safeItems.find(item => item && item.id === id);
    if (!found) {
      return res.status(404).json({ error: `Item id ${id} tidak ditemukan pada ${collection}` });
    }
    return res.status(200).json({ success: true, data: found });
  }

  // Strictly enforce Admin authorization on POST, PUT, DELETE
  const adminCtx = await requireAdminOrReject(req, res, db, `crud/${collection}`);
  if (!adminCtx) return;

  if (req.method === 'POST') {
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ error: bodyCheck.error });

    const offloadRes = await offloadBase64AttachmentsInPayload(
      bodyCheck.value,
      resolveStorageFolderForCollection(collection, bodyCheck.value)
    );
    if (!offloadRes.ok) {
      return res.status(offloadRes.status || 503).json({ error: offloadRes.error });
    }

    const validation = validateRecordForCollection(collection, offloadRes.value, customDb || null);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    if (isRecordGlobalTombstoned(db, collection, validation.record.id)) {
      return res.status(409).json({
        ok: false,
        code: 'RECORD_DELETED',
        error: 'Data dengan ID tersebut sudah dihapus. Pulihkan dari Arsip Sementara atau gunakan ID baru.'
      });
    }

    const capCheck = checkWriteCapacity(db, collection, getByteSize(validation.record));
    if (!capCheck.allowed) {
      return res.status(capCheck.status).json({ error: capCheck.error });
    }

    if (customDb) {
      if (!Array.isArray(db.customDatabaseRecords[collection])) db.customDatabaseRecords[collection] = [];
      db.customDatabaseRecords[collection].unshift(validation.record);
    } else {
      if (!Array.isArray(db[collection])) db[collection] = [];
      db[collection].unshift(validation.record);
    }

    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'CRUD_CREATE',
      targetDatabase: collection,
      targetId: validation.record.id,
      status: 'SUCCESS',
      detail: `Tambah data pada koleksi ${collection}.`
    });
    const ok = await writeDb(db);
    return ok
      ? res.status(201).json({ success: true, created: validation.record, lastUpdated: db.lastUpdated })
      : res.status(500).json({ error: 'Gagal menambahkan data ke Database Admin.' });
  }

  if (req.method === 'PUT') {
    if (!id) return res.status(400).json({ error: 'ID item wajib disertakan untuk pembaruan.' });
    const bodyCheck = sanitizeAndInspectPayload(parseJsonBody(req.body));
    if (!bodyCheck.valid) return res.status(400).json({ error: bodyCheck.error });

    const items = customDb
      ? [...(db.customDatabaseRecords?.[collection] || [])]
      : [...(db[collection] || [])];
    const index = items.findIndex(item => item && item.id === id);
    const existingItem = index !== -1 ? items[index] : null;
    const expectedUpdatedAt =
      typeof bodyCheck.value?.expectedUpdatedAt === 'string'
        ? bodyCheck.value.expectedUpdatedAt.trim()
        : '';
    if (
      expectedUpdatedAt &&
      existingItem &&
      typeof existingItem.updatedAt === 'string' &&
      existingItem.updatedAt.trim() !== expectedUpdatedAt
    ) {
      return res.status(409).json({
        ok: false,
        code: 'CONFLICT_STALE_VERSION',
        latestRecord: existingItem,
        error: 'Data ini baru saja diperbarui dari sesi lain. Versi terbaru telah dimuat.'
      });
    }

    const isDeletedInTrash = isRecordGlobalTombstoned(db, collection, id);
    if (index === -1 && (expectedUpdatedAt || isDeletedInTrash)) {
      return res.status(404).json({
        ok: false,
        code: 'RECORD_DELETED',
        error: 'Data ini sudah dihapus sehingga pembaruan tidak diterapkan.'
      });
    }

    const offloadRes = await offloadBase64AttachmentsInPayload(
      bodyCheck.value,
      resolveStorageFolderForCollection(collection, bodyCheck.value),
      existingItem
    );
    if (!offloadRes.ok) {
      return res.status(offloadRes.status || 503).json({ error: offloadRes.error });
    }

    const candidate = index === -1 ? { ...offloadRes.value, id } : { ...items[index], ...offloadRes.value, id };

    const validation = validateRecordForCollection(collection, candidate, customDb || null);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    if (index === -1) items.unshift(validation.record);
    else items[index] = validation.record;

    if (customDb) db.customDatabaseRecords[collection] = items;
    else db[collection] = items;

    appendAuditLog(db, {
      actor: 'ADMIN_UTAMA',
      actorRole: 'ADMIN',
      action: 'CRUD_UPDATE',
      targetDatabase: collection,
      targetId: id,
      status: 'SUCCESS',
      detail: `Ubah data ID ${id} pada koleksi ${collection}.`
    });
    const ok = await writeDb(db);
    return ok
      ? res.status(200).json({ success: true, updated: validation.record, lastUpdated: db.lastUpdated })
      : res.status(500).json({ error: 'Gagal memperbarui data di Database Admin.' });
  }

  if (req.method === 'DELETE') {
    if (!id) return res.status(400).json({ error: 'ID item wajib disertakan untuk penghapusan.' });
    const softRes = softDeleteRecord(db, {
      collection,
      id,
      actor: 'ADMIN_UTAMA',
      reason: 'Soft-delete melalui endpoint CRUD Admin'
    });
    if (!softRes.ok) {
      return res.status(softRes.status || 404).json({ error: softRes.error });
    }
    const ok = await writeDb(db);
    return ok
      ? res.status(200).json({
          success: true,
          deletedId: id,
          softDeleted: true,
          trashId: softRes.trashEntry.trashId,
          lastUpdated: db.lastUpdated
        })
      : res.status(500).json({ error: 'Gagal menghapus sementara data di Database Admin.' });
  }

  return res.status(405).json({ error: 'Method not allowed' });
  };

  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return await runInner();
  }
  return withDbWriteLock(runInner);
}

export async function handleProtectedBackupDownload(req, res) {
  const db = await readDb();
  const adminCtx = await requireAdminOrReject(req, res, db, 'backup');
  if (!adminCtx) return;

  const { serverSecurityPepper: _p, adminCredentialHash: _h, adminAccount: _acc, ...safeExport } = db;
  safeExport.adminAccount = sanitizeAdminProfile(_acc);
  appendAuditLog(db, {
    actor: 'ADMIN_UTAMA',
    actorRole: 'ADMIN',
    action: 'EXPORT_BACKUP_FILE',
    targetDatabase: 'all',
    status: 'SUCCESS',
    detail: 'Admin mengunduh file backup JSON lengkap.'
  });
  await writeDb(db);

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="backup-database-admin-siops.json"');
  return res.status(200).send(JSON.stringify(safeExport, null, 2));
}

export async function handleProtectedDeleteAccessUser(id, req, res) {
  const db = await readDbModules([STORAGE_MODULES.USERS, STORAGE_MODULES.AUDIT_LOGS], { bypassCache: true });
  const adminCtx = await requireAdminOrReject(req, res, db, 'access-users');
  if (!adminCtx) return;

  if (!id) return res.status(400).json({ error: 'ID pengguna wajib disertakan.' });
  const result = await deleteAccessUserFromDb(id, 'ADMIN_UTAMA');
  if (result.ok) {
    return res.status(200).json({
      success: true,
      deletedId: id,
      softDeleted: true,
      lastUpdated: result.lastUpdated
    });
  }
  return res.status(result.status || 500).json({ error: result.error || 'Gagal menghapus pengguna.' });
}
