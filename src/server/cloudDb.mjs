import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  applySecurityHeaders,
  computePasswordFingerprint,
  hashSecretSync,
  sanitizeAccessUserForClient,
  verifySecret
} from './authSecurity.mjs';
import {
  BUILTIN_DATABASE_DEFS,
  DEFAULT_DATABASE_QUOTA_BYTES,
  checkWriteCapacity,
  computeDatabaseMetrics,
  findDuplicateRecordIndex,
  getByteSize,
  isValidIdentifier,
  validateRecordForCollection
} from './dbValidator.mjs';

export const VALID_COLLECTIONS = [
  'tasks',
  'inventories',
  'monthlyReports',
  'annualReports',
  'archives',
  'customCategories',
  'libraryBooks',
  'libraryMembers',
  'beritaAcaraHistory',
  'tuAdminRecords'
];

export const DEFAULT_ACCESS_RULES = {
  requireAdminApproval: true,
  enforceUniquePassword: true,
  enforceSingleServicePerUser: true
};

export const DEFAULT_WELCOME_HEADLINE = 'SELAMAT DATANG OPERATOR LAYANAN OPERASIONAL';
export const DEFAULT_WELCOME_SUBHEADLINE =
  'Masuk ke layanan sesuai bidang tugas Anda, pantau status akun, dan kirim laporan operasional terpusat satu pintu.';
export const DEFAULT_ADMIN_RECOVERY_EMAIL = 'as2616390@gmail.com';

const VALID_ROLES = ['TU', 'PENJAGA', 'SERVICE', 'PERPUS', 'LAB_IPA'];
const VALID_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

// =====================================================================
// MODULAR STORAGE KEYS & PARTITION SCHEMA (WITH LEGACY COMPATIBILITY)
// =====================================================================

export const STORAGE_MODULES = {
  USERS: 'siops:users',
  LAYANAN: 'siops:layanan',
  NOTIFIKASI: 'siops:notifikasi',
  AUDIT_LOGS: 'siops:audit_logs',
  SETTINGS: 'siops:settings'
};

export const ALL_STORAGE_MODULES = [
  STORAGE_MODULES.USERS,
  STORAGE_MODULES.LAYANAN,
  STORAGE_MODULES.NOTIFIKASI,
  STORAGE_MODULES.AUDIT_LOGS,
  STORAGE_MODULES.SETTINGS
];

export const MODULE_FIELDS_MAP = {
  [STORAGE_MODULES.USERS]: [
    'accessUsers',
    'deletedAccessUserIds',
    'accessRules',
    'adminAccount',
    'adminCredentialHash',
    'adminAccountReset',
    'serverSecurityPepper'
  ],
  [STORAGE_MODULES.LAYANAN]: [
    'tasks',
    'inventories',
    'monthlyReports',
    'annualReports',
    'archives',
    'customCategories',
    'libraryBooks',
    'libraryMembers',
    'libraryMemberStats',
    'beritaAcaraHistory',
    'tuAdminRecords',
    'userTupoksiDefinitions',
    'userLibraryMemberStats',
    'userServiceBackgrounds',
    'userHiddenRecords',
    'customDatabaseRecords'
  ],
  [STORAGE_MODULES.NOTIFIKASI]: ['staffSubmissions', 'softDeletedItems'],
  [STORAGE_MODULES.AUDIT_LOGS]: ['auditLogs', 'backups', 'backupSchedule', 'migrationLogs'],
  [STORAGE_MODULES.SETTINGS]: [
    'schoolConfig',
    'tupoksiDefinitions',
    'siteSettings',
    'databaseRegistry',
    'databaseQuotaBytes',
    'schemaVersion',
    'lastUpdated'
  ]
};

export const LEGACY_UPSTASH_KEY = 'siops:app_state:v1';
export const SUPABASE_TABLE = 'siops_kv';
export const LEGACY_SUPABASE_ROW_ID = 'main';

const LOADED_MODULES_SYM = Symbol('siopsLoadedModules');
const MODULE_SNAPSHOTS_SYM = Symbol('siopsModuleSnapshots');

function parseTimestamp(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function getUserLatestActivityTimestamp(user) {
  return Math.max(
    parseTimestamp(user.passwordUpdatedAt),
    parseTimestamp(user.resetIssuedAt),
    parseTimestamp(user.resetRequestedAt),
    parseTimestamp(user.rejectedAt),
    parseTimestamp(user.approvedAt),
    parseTimestamp(user.lastLoginAt),
    parseTimestamp(user.createdAt)
  );
}

function mergePasswordHistory(a, b) {
  const map = new Map();
  const combined = [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])];
  for (const entry of combined) {
    if (!entry || typeof entry !== 'object') continue;
    if (!entry.changedAt) continue;
    const key = `${entry.changedAt}::${entry.source || 'USER_CHANGE'}`;
    if (!map.has(key)) {
      map.set(key, {
        changedAt: entry.changedAt,
        source: entry.source || 'USER_CHANGE',
        maskedPreview: '••••••'
      });
    }
  }
  return Array.from(map.values())
    .sort((x, y) => parseTimestamp(y.changedAt) - parseTimestamp(x.changedAt))
    .slice(0, 20);
}

export function normalizeUserSchoolIdentity(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const namaSekolah = typeof raw.namaSekolah === 'string' ? raw.namaSekolah.trim().slice(0, 140) : '';
  const pemerintahDaerah =
    typeof raw.pemerintahDaerah === 'string' ? raw.pemerintahDaerah.trim().slice(0, 140) : '';
  const dinasPendidikan =
    typeof raw.dinasPendidikan === 'string' ? raw.dinasPendidikan.trim().slice(0, 140) : '';
  const kabupatenKota =
    typeof raw.kabupatenKota === 'string' ? raw.kabupatenKota.trim().slice(0, 100) : '';
  const npsn = typeof raw.npsn === 'string' ? raw.npsn.trim().slice(0, 30) : '';

  if (!namaSekolah && !pemerintahDaerah && !dinasPendidikan && !kabupatenKota && !npsn) {
    return undefined;
  }

  return {
    namaSekolah,
    ...(pemerintahDaerah ? { pemerintahDaerah } : {}),
    ...(dinasPendidikan ? { dinasPendidikan } : {}),
    ...(kabupatenKota ? { kabupatenKota } : {}),
    ...(npsn ? { npsn } : {})
  };
}

function normalizeRegisteredUser(raw, securityPepper) {
  if (!raw || typeof raw !== 'object') return null;
  const username = typeof raw.username === 'string' ? raw.username.trim() : '';
  const rawPlainPassword = typeof raw.password === 'string' ? raw.password.trim() : '';
  const existingHash = typeof raw.passwordHash === 'string' ? raw.passwordHash.trim() : '';
  if (!username || (!rawPlainPassword && !existingHash)) return null;

  const role = VALID_ROLES.includes(raw.role) ? raw.role : 'TU';
  const status = VALID_STATUSES.includes(raw.status) ? raw.status : 'PENDING';
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `usr-${username.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}-${role.toLowerCase()}`;

  // Upgrade any legacy plaintext user password to salted scrypt hash cleanly
  let passwordHash = existingHash;
  let passwordFingerprint =
    typeof raw.passwordFingerprint === 'string' ? raw.passwordFingerprint : '';
  if (!passwordHash && rawPlainPassword) {
    passwordHash = hashSecretSync(rawPlainPassword);
    passwordFingerprint = computePasswordFingerprint(rawPlainPassword, securityPepper);
  } else if (!passwordFingerprint && rawPlainPassword) {
    passwordFingerprint = computePasswordFingerprint(rawPlainPassword, securityPepper);
  }

  const schoolIdentity = normalizeUserSchoolIdentity(raw.schoolIdentity);

  return {
    id,
    namaLengkap:
      typeof raw.namaLengkap === 'string' && raw.namaLengkap.trim()
        ? raw.namaLengkap.trim()
        : username,
    username,
    role,
    ...(schoolIdentity ? { schoolIdentity } : {}),
    passwordHash,
    passwordFingerprint,
    // Keep tempResetCode ONLY while awaiting user change after admin reset
    ...(raw.resetRequestStatus === 'RESET_ISSUED' && raw.tempResetCode
      ? { tempResetCode: String(raw.tempResetCode) }
      : {}),
    status,
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt
        ? raw.createdAt
        : new Date().toISOString(),
    approvedAt: typeof raw.approvedAt === 'string' ? raw.approvedAt : undefined,
    rejectedAt: typeof raw.rejectedAt === 'string' ? raw.rejectedAt : undefined,
    lastLoginAt: typeof raw.lastLoginAt === 'string' ? raw.lastLoginAt : undefined,
    resetRequestStatus: raw.resetRequestStatus,
    resetRequestedAt: typeof raw.resetRequestedAt === 'string' ? raw.resetRequestedAt : undefined,
    resetRequestNote: typeof raw.resetRequestNote === 'string' ? raw.resetRequestNote : undefined,
    resetIssuedAt: typeof raw.resetIssuedAt === 'string' ? raw.resetIssuedAt : undefined,
    mustChangePassword: typeof raw.mustChangePassword === 'boolean' ? raw.mustChangePassword : false,
    tokenVersion: Number.isFinite(Number(raw.tokenVersion)) ? Math.max(0, Math.floor(Number(raw.tokenVersion))) : 0,
    passwordUpdatedAt: typeof raw.passwordUpdatedAt === 'string' ? raw.passwordUpdatedAt : undefined,
    passwordChangeHistory: mergePasswordHistory(raw.passwordChangeHistory, [])
  };
}

export function mergeRegisteredUsers(
  primaryUsers = [],
  secondaryUsers = [],
  deletedIds = [],
  securityPepper = ''
) {
  const deletedSet = new Set(Array.isArray(deletedIds) ? deletedIds.filter(Boolean) : []);
  const byId = new Map();

  const ingest = (rawList) => {
    if (!Array.isArray(rawList)) return;
    for (const raw of rawList) {
      const norm = normalizeRegisteredUser(raw, securityPepper);
      if (!norm) continue;
      if (deletedSet.has(norm.id)) continue;

      const existing = byId.get(norm.id);
      if (!existing) {
        byId.set(norm.id, norm);
      } else {
        const existingTs = getUserLatestActivityTimestamp(existing);
        const incomingTs = getUserLatestActivityTimestamp(norm);
        const newer = incomingTs >= existingTs ? norm : existing;
        const older = incomingTs >= existingTs ? existing : norm;

        byId.set(norm.id, {
          ...older,
          ...newer,
          approvedAt: newer.approvedAt || older.approvedAt,
          rejectedAt: newer.rejectedAt || older.rejectedAt,
          createdAt: older.createdAt || newer.createdAt,
          lastLoginAt:
            parseTimestamp(newer.lastLoginAt) >= parseTimestamp(older.lastLoginAt)
              ? newer.lastLoginAt
              : older.lastLoginAt,
          passwordChangeHistory: mergePasswordHistory(
            newer.passwordChangeHistory,
            older.passwordChangeHistory
          )
        });
      }
    }
  };

  ingest(primaryUsers);
  ingest(secondaryUsers);

  return Array.from(byId.values()).sort(
    (a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt)
  );
}

const CLOUD_FAILURE_COOLDOWN_MS = 60 * 1000;
const cloudRuntimeHealth = {
  upstash: { signature: '', ok: true, status: 0, reason: '', cooldownUntil: 0, warnedSignature: '' },
  supabase: { signature: '', ok: true, status: 0, reason: '', cooldownUntil: 0, warnedSignature: '' }
};

function cleanEnvValue(raw) {
  if (typeof raw !== 'string') return '';
  let val = raw.trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim();
  }
  if (!val) return '';
  const lower = val.toLowerCase();
  if (
    lower === 'null' ||
    lower === 'undefined' ||
    lower.startsWith('my_') ||
    lower.startsWith('your_') ||
    lower.includes('placeholder') ||
    (val.startsWith('<') && val.endsWith('>'))
  ) {
    return '';
  }
  return val;
}

function isValidHttpUrl(candidate) {
  if (!candidate) return false;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getConfigSignature(cfg) {
  if (!cfg) return '';
  const secret = cfg.token || cfg.key || '';
  return crypto.createHash('sha256').update(`${cfg.url}::${secret}`).digest('hex').slice(0, 12);
}

function isCloudBackendHealthy(name, cfg) {
  if (!cfg) return false;
  const health = cloudRuntimeHealth[name];
  if (!health) return false;
  const sig = getConfigSignature(cfg);
  if (health.signature !== sig) {
    return true;
  }
  if (!health.ok && Date.now() < health.cooldownUntil) {
    return false;
  }
  return true;
}

function markCloudBackendSuccess(name, cfg) {
  const health = cloudRuntimeHealth[name];
  if (!health || !cfg) return;
  health.signature = getConfigSignature(cfg);
  health.ok = true;
  health.status = 200;
  health.reason = '';
  health.cooldownUntil = 0;
  health.warnedSignature = '';
}

function markCloudBackendFailure(name, cfg, status, reason) {
  const health = cloudRuntimeHealth[name];
  if (!health || !cfg) return;
  const sig = getConfigSignature(cfg);
  health.signature = sig;
  health.ok = false;
  health.status = Number(status) || 0;
  health.reason = String(reason || 'Koneksi gagal');
  health.cooldownUntil = Date.now() + CLOUD_FAILURE_COOLDOWN_MS;
  const warnKey = `${sig}:${health.status}`;
  if (health.warnedSignature !== warnKey) {
    health.warnedSignature = warnKey;
    console.warn(`[${name === 'upstash' ? 'Upstash DB' : 'Supabase DB'}] Fallback ke penyimpanan lokal/sementara (${health.reason}).`);
  }
}

function normalizeUpstashUrl(rawUrl) {
  const cleaned = cleanEnvValue(rawUrl)
    .replace(/\/+(pipeline|multi-exec|get\/.*|set\/.*)?\/?$/i, '')
    .replace(/\/+$/, '');
  return isValidHttpUrl(cleaned) ? cleaned : '';
}

function normalizeSupabaseUrl(rawUrl) {
  const cleaned = cleanEnvValue(rawUrl)
    .replace(/\/+rest\/v1(?:\/.*)?$/i, '')
    .replace(/\/+$/, '');
  return isValidHttpUrl(cleaned) ? cleaned : '';
}

function getUpstashConfig() {
  const kvUrl = normalizeUpstashUrl(process.env.KV_REST_API_URL || '');
  const kvToken = cleanEnvValue(process.env.KV_REST_API_TOKEN || '');
  if (kvUrl && kvToken) {
    return { url: kvUrl, token: kvToken };
  }
  const upstashUrl = normalizeUpstashUrl(process.env.UPSTASH_REDIS_REST_URL || '');
  const upstashToken = cleanEnvValue(process.env.UPSTASH_REDIS_REST_TOKEN || '');
  if (upstashUrl && upstashToken) {
    return { url: upstashUrl, token: upstashToken };
  }
  return null;
}

function getSupabaseConfig() {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL || '');
  const key = cleanEnvValue(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || ''
  );
  return url && key ? { url, key } : null;
}

function isVercelRuntime() {
  return process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
}

export function getStorageInfo() {
  const modularTargetList = ALL_STORAGE_MODULES.join(', ');
  const upstashCfg = getUpstashConfig();
  if (upstashCfg && isCloudBackendHealthy('upstash', upstashCfg)) {
    return {
      storageMode: 'upstash',
      cloudPersistent: true,
      provider: 'Upstash Redis / Vercel KV (Modular)',
      storageTarget: modularTargetList,
      storageModules: ALL_STORAGE_MODULES,
      legacyMigrationTarget: LEGACY_UPSTASH_KEY,
      fallbackActive: false,
      label: 'Cloud Upstash Redis / Vercel KV (Modular per Modul)'
    };
  }
  const supabaseCfg = getSupabaseConfig();
  if (supabaseCfg && isCloudBackendHealthy('supabase', supabaseCfg)) {
    return {
      storageMode: 'supabase',
      cloudPersistent: true,
      provider: 'Supabase PostgreSQL (Modular)',
      storageTarget: `${SUPABASE_TABLE} (${modularTargetList})`,
      storageModules: ALL_STORAGE_MODULES,
      legacyMigrationTarget: `${SUPABASE_TABLE} (id=${LEGACY_SUPABASE_ROW_ID})`,
      fallbackActive: false,
      label: 'Cloud Supabase Database (Modular per Modul)'
    };
  }

  const fallbackReasons = [];
  if (upstashCfg && !cloudRuntimeHealth.upstash.ok && cloudRuntimeHealth.upstash.reason) {
    fallbackReasons.push(`Upstash (${cloudRuntimeHealth.upstash.reason})`);
  }
  if (supabaseCfg && !cloudRuntimeHealth.supabase.ok && cloudRuntimeHealth.supabase.reason) {
    fallbackReasons.push(`Supabase (${cloudRuntimeHealth.supabase.reason})`);
  }
  const cloudFallbackReason = fallbackReasons.join('; ');

  if (isVercelRuntime()) {
    return {
      storageMode: 'vercel-ephemeral',
      cloudPersistent: false,
      provider: 'Fallback /tmp (Modular Sementara)',
      storageTarget: '/tmp/siops-data/modules/siops_*.json',
      storageModules: ALL_STORAGE_MODULES,
      legacyMigrationTarget: '/tmp/siops-data/db.json',
      fallbackActive: true,
      ...(cloudFallbackReason ? { cloudFallbackReason } : {}),
      label: cloudFallbackReason
        ? `Fallback /tmp Sementara (${cloudFallbackReason})`
        : 'Fallback /tmp Sementara (Hubungkan Upstash Redis / Supabase untuk Persistensi Cloud)'
    };
  }
  return {
    storageMode: 'local-file',
    cloudPersistent: true,
    provider: cloudFallbackReason ? 'Disk Server Lokal (Fallback Cloud Modular)' : 'Disk Server Lokal (Modular)',
    storageTarget: 'data/modules/siops_*.json',
    storageModules: ALL_STORAGE_MODULES,
    legacyMigrationTarget: 'data/db.json',
    fallbackActive: Boolean(cloudFallbackReason),
    ...(cloudFallbackReason ? { cloudFallbackReason } : {}),
    label: cloudFallbackReason
      ? `Disk Server Lokal (Fallback: ${cloudFallbackReason})`
      : 'Server Database Admin Modular Aktif'
  };
}

export function applyCorsHeaders(resOrReq, maybeRes) {
  if (maybeRes) {
    return applySecurityHeaders(resOrReq, maybeRes);
  }
  return applySecurityHeaders(null, resOrReq);
}

function buildDefaultDatabaseRegistry() {
  const now = new Date().toISOString();
  return BUILTIN_DATABASE_DEFS.map(def => ({
    ...def,
    status: 'ACTIVE',
    fields: [],
    createdAt: now,
    updatedAt: now
  }));
}

export function maskEmailAddress(email) {
  const clean = typeof email === 'string' ? email.trim() : '';
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  const visibleStart = local.slice(0, 2);
  const visibleEnd = local.length > 4 ? local.slice(-1) : '';
  const maskedLen = Math.max(3, local.length - visibleStart.length - visibleEnd.length);
  return `${visibleStart}${'*'.repeat(maskedLen)}${visibleEnd}@${domain}`;
}

export function resolveConfiguredAdminRecoveryEmail(adminAccount) {
  const fromEnv = (process.env.ADMIN_RECOVERY_EMAIL || '').trim();
  if (fromEnv) return fromEnv;
  const fromRecovery =
    typeof adminAccount?.recoveryEmail === 'string' ? adminAccount.recoveryEmail.trim() : '';
  if (fromRecovery && fromRecovery !== 'admin@sekolah.local') return fromRecovery;
  const fromEmail = typeof adminAccount?.email === 'string' ? adminAccount.email.trim() : '';
  if (fromEmail && fromEmail !== 'admin@sekolah.local') return fromEmail;
  return DEFAULT_ADMIN_RECOVERY_EMAIL;
}

export function createDefaultAdminAccount() {
  const now = new Date().toISOString();
  const seededHash = hashSecretSync('admin123');
  return {
    id: 'admin-root',
    username: 'admin',
    email: DEFAULT_ADMIN_RECOVERY_EMAIL,
    recoveryEmail: DEFAULT_ADMIN_RECOVERY_EMAIL,
    namaLengkap: 'Administrator Utama',
    role: 'ADMIN',
    status: 'ACTIVE',
    passwordHash: seededHash,
    isDefaultCredentials: true,
    tokenVersion: 0,
    createdAt: now,
    updatedAt: now
  };
}

export function sanitizeAdminProfile(adminAccount) {
  if (!adminAccount || typeof adminAccount !== 'object') return null;
  const resolvedRecovery = resolveConfiguredAdminRecoveryEmail(adminAccount);
  return {
    id: adminAccount.id || 'admin-root',
    username: adminAccount.username || 'admin',
    email: adminAccount.email || resolvedRecovery,
    recoveryEmail: resolvedRecovery,
    namaLengkap: adminAccount.namaLengkap || 'Administrator Utama',
    role: 'ADMIN',
    status: adminAccount.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    isDefaultCredentials: Boolean(adminAccount.isDefaultCredentials),
    updatedAt: adminAccount.updatedAt || adminAccount.createdAt || ''
  };
}

function buildFallbackSeedData() {
  const defaultAdmin = createDefaultAdminAccount();
  return {
    tasks: [],
    inventories: [],
    monthlyReports: [],
    annualReports: [],
    schoolConfig: null,
    archives: [],
    tupoksiDefinitions: null,
    customCategories: [],
    libraryBooks: [],
    libraryMembers: [],
    libraryMemberStats: {
      siswaLaki: 0,
      siswaPerempuan: 0,
      guruPendidik: 0,
      guruLaki: 0,
      guruPerempuan: 0,
      staffTendik: 0,
      staffLaki: 0,
      staffPerempuan: 0,
      lastUpdated: ''
    },
    beritaAcaraHistory: [],
    tuAdminRecords: [],
    userTupoksiDefinitions: {},
    userLibraryMemberStats: {},
    userServiceBackgrounds: {},
    userHiddenRecords: {},
    customDatabaseRecords: {},
    databaseRegistry: buildDefaultDatabaseRegistry(),
    databaseQuotaBytes: DEFAULT_DATABASE_QUOTA_BYTES,
    siteSettings: {
      welcomeHeadline: DEFAULT_WELCOME_HEADLINE,
      welcomeSubheadline: DEFAULT_WELCOME_SUBHEADLINE,
      mainBackground: null,
      officialLetterTemplates: [],
      updatedAt: new Date().toISOString(),
      updatedBy: 'Sistem'
    },
    softDeletedItems: [],
    backups: [],
    backupSchedule: {
      enabled: true,
      intervalHours: 24,
      lastBackupAt: ''
    },
    auditLogs: [],
    staffSubmissions: [],
    migrationLogs: [],
    accessUsers: [],
    deletedAccessUserIds: [],
    accessRules: { ...DEFAULT_ACCESS_RULES },
    adminAccount: defaultAdmin,
    adminCredentialHash: defaultAdmin.passwordHash,
    serverSecurityPepper: crypto.randomBytes(32).toString('hex'),
    schemaVersion: 2,
    lastUpdated: new Date().toISOString()
  };
}

export function createInitialDbData() {
  let baseData = null;
  const candidatePaths = [
    path.join(process.cwd(), 'data', 'db.json'),
    path.join(process.cwd(), 'data', 'db.backup.json')
  ];
  for (const bundledDbPath of candidatePaths) {
    if (fs.existsSync(bundledDbPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(bundledDbPath, 'utf-8'));
        if (raw && typeof raw === 'object') {
          baseData = raw;
          break;
        }
      } catch {
        // Try next candidate
      }
    }
  }

  // Also check bundled modular snapshots in data/modules/ (may be newer than data/db.json)
  const bundledModulesDir = path.join(process.cwd(), 'data', 'modules');
  const bundledModularCombined = {};
  let hasAnyBundledModule = false;
  for (const modKey of ALL_STORAGE_MODULES) {
    const modPath = path.join(bundledModulesDir, getModuleFileName(modKey));
    if (fs.existsSync(modPath)) {
      try {
        const parsedMod = JSON.parse(fs.readFileSync(modPath, 'utf-8'));
        if (parsedMod && typeof parsedMod === 'object') {
          Object.assign(bundledModularCombined, parsedMod);
          hasAnyBundledModule = true;
        }
      } catch {
        // Ignore corrupt bundled module
      }
    }
  }

  if (hasAnyBundledModule) {
    const merged = baseData ? { ...baseData, ...bundledModularCombined } : bundledModularCombined;
    return migrateAndNormalizeDb(merged).data;
  }
  if (baseData) {
    return migrateAndNormalizeDb(baseData).data;
  }
  return buildFallbackSeedData();
}

// =====================================================================
// PER-MODULE SLICE NORMALIZATION & EXTRACTION (NON-DESTRUCTIVE)
// =====================================================================

function extractModuleSlice(data, moduleKey) {
  const fields = MODULE_FIELDS_MAP[moduleKey] || [];
  const slice = {};
  for (const field of fields) {
    if (data && Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined) {
      slice[field] = data[field];
    }
  }
  return slice;
}

function extractAllModuleSlices(data) {
  const slices = {};
  for (const modKey of ALL_STORAGE_MODULES) {
    slices[modKey] = extractModuleSlice(data, modKey);
  }
  return slices;
}

function normalizeUsersSlice(rawSlice) {
  const slice = rawSlice && typeof rawSlice === 'object' ? { ...rawSlice } : {};
  let patched = !rawSlice || typeof rawSlice !== 'object';

  if (typeof slice.serverSecurityPepper !== 'string' || !slice.serverSecurityPepper.trim()) {
    slice.serverSecurityPepper = crypto.randomBytes(32).toString('hex');
    patched = true;
  }

  if (Object.prototype.hasOwnProperty.call(slice, 'adminPassword')) {
    delete slice.adminPassword;
    patched = true;
  }

  if (typeof slice.adminCredentialHash !== 'string') {
    slice.adminCredentialHash = '';
    patched = true;
  }

  if (
    !slice.adminAccount ||
    typeof slice.adminAccount !== 'object' ||
    !String(slice.adminAccount.username || '').trim() ||
    !String(slice.adminAccount.passwordHash || '').trim()
  ) {
    const defaultAdmin = createDefaultAdminAccount();
    slice.adminAccount = defaultAdmin;
    slice.adminCredentialHash = defaultAdmin.passwordHash;
    patched = true;
  } else {
    slice.adminAccount = { ...slice.adminAccount };
    if (!slice.adminAccount.status) {
      slice.adminAccount.status = 'ACTIVE';
      patched = true;
    }
    if (slice.adminAccount.role !== 'ADMIN') {
      slice.adminAccount.role = 'ADMIN';
      patched = true;
    }
    if (
      typeof slice.adminAccount.email !== 'string' ||
      !slice.adminAccount.email.trim() ||
      slice.adminAccount.email.trim().toLowerCase() === 'admin@sekolah.local'
    ) {
      slice.adminAccount.email = DEFAULT_ADMIN_RECOVERY_EMAIL;
      patched = true;
    }
    if (
      typeof slice.adminAccount.recoveryEmail !== 'string' ||
      !slice.adminAccount.recoveryEmail.trim() ||
      slice.adminAccount.recoveryEmail.trim().toLowerCase() === 'admin@sekolah.local'
    ) {
      slice.adminAccount.recoveryEmail = DEFAULT_ADMIN_RECOVERY_EMAIL;
      patched = true;
    }
    if (slice.adminCredentialHash !== slice.adminAccount.passwordHash) {
      slice.adminCredentialHash = slice.adminAccount.passwordHash;
      patched = true;
    }
  }

  if (!Array.isArray(slice.deletedAccessUserIds)) {
    slice.deletedAccessUserIds = [];
    patched = true;
  }

  const rawUsers = Array.isArray(slice.accessUsers) ? slice.accessUsers : [];
  const hadPlainUserPass = rawUsers.some(u => u && typeof u.password === 'string' && !u.passwordHash);
  const normalizedUsers = mergeRegisteredUsers(
    rawUsers,
    [],
    slice.deletedAccessUserIds,
    slice.serverSecurityPepper
  );
  if (!Array.isArray(slice.accessUsers) || normalizedUsers.length !== rawUsers.length || hadPlainUserPass) {
    slice.accessUsers = normalizedUsers;
    patched = true;
  } else {
    slice.accessUsers = normalizedUsers;
  }

  if (!slice.accessRules || typeof slice.accessRules !== 'object') {
    slice.accessRules = { ...DEFAULT_ACCESS_RULES };
    patched = true;
  } else {
    const mergedRules = { ...DEFAULT_ACCESS_RULES, ...slice.accessRules };
    if (JSON.stringify(mergedRules) !== JSON.stringify(slice.accessRules)) {
      slice.accessRules = mergedRules;
      patched = true;
    }
  }

  return { slice: extractModuleSlice(slice, STORAGE_MODULES.USERS), patched };
}

function normalizeLayananSlice(rawSlice) {
  const slice = rawSlice && typeof rawSlice === 'object' ? { ...rawSlice } : {};
  let patched = !rawSlice || typeof rawSlice !== 'object';

  for (const col of VALID_COLLECTIONS) {
    if (!Array.isArray(slice[col])) {
      slice[col] = [];
      patched = true;
    }
  }

  const defaultMemberStats = {
    siswaLaki: 0,
    siswaPerempuan: 0,
    guruPendidik: 0,
    guruLaki: 0,
    guruPerempuan: 0,
    staffTendik: 0,
    staffLaki: 0,
    staffPerempuan: 0,
    lastUpdated: ''
  };
  if (!slice.libraryMemberStats || typeof slice.libraryMemberStats !== 'object') {
    slice.libraryMemberStats = { ...defaultMemberStats };
    patched = true;
  } else {
    const mergedStats = { ...defaultMemberStats, ...slice.libraryMemberStats };
    if (Object.keys(mergedStats).length !== Object.keys(slice.libraryMemberStats).length) {
      slice.libraryMemberStats = mergedStats;
      patched = true;
    }
  }

  if (!slice.userTupoksiDefinitions || typeof slice.userTupoksiDefinitions !== 'object') {
    slice.userTupoksiDefinitions = {};
    patched = true;
  }
  if (!slice.userLibraryMemberStats || typeof slice.userLibraryMemberStats !== 'object') {
    slice.userLibraryMemberStats = {};
    patched = true;
  }
  if (!slice.userServiceBackgrounds || typeof slice.userServiceBackgrounds !== 'object') {
    slice.userServiceBackgrounds = {};
    patched = true;
  }
  if (!slice.userHiddenRecords || typeof slice.userHiddenRecords !== 'object') {
    slice.userHiddenRecords = {};
    patched = true;
  }
  if (!slice.customDatabaseRecords || typeof slice.customDatabaseRecords !== 'object') {
    slice.customDatabaseRecords = {};
    patched = true;
  }

  return { slice: extractModuleSlice(slice, STORAGE_MODULES.LAYANAN), patched };
}

function normalizeNotifikasiSlice(rawSlice) {
  const slice = rawSlice && typeof rawSlice === 'object' ? { ...rawSlice } : {};
  let patched = !rawSlice || typeof rawSlice !== 'object';

  if (!Array.isArray(slice.softDeletedItems)) {
    slice.softDeletedItems = [];
    patched = true;
  }
  if (!Array.isArray(slice.staffSubmissions)) {
    slice.staffSubmissions = [];
    patched = true;
  }

  return { slice: extractModuleSlice(slice, STORAGE_MODULES.NOTIFIKASI), patched };
}

function normalizeAuditLogsSlice(rawSlice) {
  const slice = rawSlice && typeof rawSlice === 'object' ? { ...rawSlice } : {};
  let patched = !rawSlice || typeof rawSlice !== 'object';

  if (!Array.isArray(slice.backups)) {
    slice.backups = [];
    patched = true;
  }
  if (!slice.backupSchedule || typeof slice.backupSchedule !== 'object') {
    slice.backupSchedule = { enabled: true, intervalHours: 24, lastBackupAt: '' };
    patched = true;
  }
  if (!Array.isArray(slice.auditLogs)) {
    slice.auditLogs = [];
    patched = true;
  }
  if (!Array.isArray(slice.migrationLogs)) {
    slice.migrationLogs = [];
    patched = true;
  }

  return { slice: extractModuleSlice(slice, STORAGE_MODULES.AUDIT_LOGS), patched };
}

function normalizeSettingsSlice(rawSlice) {
  const slice = rawSlice && typeof rawSlice === 'object' ? { ...rawSlice } : {};
  let patched = !rawSlice || typeof rawSlice !== 'object';

  if (slice.schoolConfig === undefined) {
    slice.schoolConfig = null;
  } else if (slice.schoolConfig && typeof slice.schoolConfig === 'object') {
    const sc = { ...slice.schoolConfig };
    let scPatched = false;
    if (typeof sc.logoAplikasiUrl !== 'string') {
      sc.logoAplikasiUrl = '';
      scPatched = true;
    }
    if (!sc.userLetterheads || typeof sc.userLetterheads !== 'object') {
      sc.userLetterheads = {};
      scPatched = true;
    }
    if (!sc.userSignatures || typeof sc.userSignatures !== 'object') {
      sc.userSignatures = {};
      scPatched = true;
    }
    if (!sc.operatorProfiles || typeof sc.operatorProfiles !== 'object') {
      sc.operatorProfiles = {};
      scPatched = true;
    }
    if (scPatched) patched = true;
    slice.schoolConfig = sc;
  }

  if (slice.tupoksiDefinitions === undefined) {
    slice.tupoksiDefinitions = null;
  }

  if (!Array.isArray(slice.databaseRegistry) || slice.databaseRegistry.length === 0) {
    slice.databaseRegistry = buildDefaultDatabaseRegistry();
    patched = true;
  } else {
    const existingByCode = new Map(slice.databaseRegistry.map(item => [item.code, item]));
    let registryChanged = false;
    for (const def of BUILTIN_DATABASE_DEFS) {
      const prev = existingByCode.get(def.code);
      if (!prev) {
        existingByCode.set(def.code, {
          ...def,
          status: 'ACTIVE',
          fields: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
        registryChanged = true;
      } else {
        const mergedDef = {
          ...def,
          ...prev,
          capacityLimitBytes: Math.max(Number(prev.capacityLimitBytes) || 0, def.capacityLimitBytes),
          maxRecords: Math.max(Number(prev.maxRecords) || 0, def.maxRecords),
          fields: Array.isArray(prev.fields) ? prev.fields : []
        };
        if (JSON.stringify(mergedDef) !== JSON.stringify(prev)) {
          existingByCode.set(def.code, mergedDef);
          registryChanged = true;
        }
      }
    }
    if (registryChanged) {
      slice.databaseRegistry = Array.from(existingByCode.values());
      patched = true;
    }
  }

  const currentQuota = Number(slice.databaseQuotaBytes);
  if (!Number.isFinite(currentQuota) || currentQuota <= 5 * 1024 * 1024) {
    slice.databaseQuotaBytes = DEFAULT_DATABASE_QUOTA_BYTES;
    patched = true;
  }

  if (!slice.siteSettings || typeof slice.siteSettings !== 'object') {
    slice.siteSettings = {
      welcomeHeadline: DEFAULT_WELCOME_HEADLINE,
      welcomeSubheadline: DEFAULT_WELCOME_SUBHEADLINE,
      mainBackground: null,
      officialLetterTemplates: [],
      updatedAt: new Date().toISOString(),
      updatedBy: 'Sistem'
    };
    patched = true;
  } else {
    slice.siteSettings = { ...slice.siteSettings };
    if (
      typeof slice.siteSettings.welcomeHeadline !== 'string' ||
      !slice.siteSettings.welcomeHeadline.trim()
    ) {
      slice.siteSettings.welcomeHeadline = DEFAULT_WELCOME_HEADLINE;
      patched = true;
    }
    if (
      typeof slice.siteSettings.welcomeSubheadline !== 'string' ||
      !slice.siteSettings.welcomeSubheadline.trim()
    ) {
      slice.siteSettings.welcomeSubheadline = DEFAULT_WELCOME_SUBHEADLINE;
      patched = true;
    }
    if (slice.siteSettings.mainBackground) {
      const bgCheck = validateBackgroundConfigInput(slice.siteSettings.mainBackground, {
        actorName: slice.siteSettings.updatedBy || 'ADMIN_UTAMA',
        defaultOpacity: 0.55
      });
      if (!bgCheck.valid) {
        slice.siteSettings.mainBackground = null;
        patched = true;
      }
    }
    if (!Array.isArray(slice.siteSettings.officialLetterTemplates)) {
      slice.siteSettings.officialLetterTemplates = [];
      patched = true;
    }
  }

  if ((Number(slice.schemaVersion) || 0) < 2) {
    slice.schemaVersion = 2;
    patched = true;
  }

  if (typeof slice.lastUpdated !== 'string' || !slice.lastUpdated) {
    slice.lastUpdated = new Date().toISOString();
    patched = true;
  }

  return { slice: extractModuleSlice(slice, STORAGE_MODULES.SETTINGS), patched };
}

function normalizeModuleSlice(moduleKey, rawSlice) {
  switch (moduleKey) {
    case STORAGE_MODULES.USERS:
      return normalizeUsersSlice(rawSlice);
    case STORAGE_MODULES.LAYANAN:
      return normalizeLayananSlice(rawSlice);
    case STORAGE_MODULES.NOTIFIKASI:
      return normalizeNotifikasiSlice(rawSlice);
    case STORAGE_MODULES.AUDIT_LOGS:
      return normalizeAuditLogsSlice(rawSlice);
    case STORAGE_MODULES.SETTINGS:
      return normalizeSettingsSlice(rawSlice);
    default:
      return { slice: rawSlice && typeof rawSlice === 'object' ? { ...rawSlice } : {}, patched: false };
  }
}

function migrateAndNormalizeDb(parsed) {
  const src = parsed && typeof parsed === 'object' ? parsed : {};
  let patched = false;
  const combined = {};

  for (const modKey of ALL_STORAGE_MODULES) {
    const rawSlice = extractModuleSlice(src, modKey);
    const hasAnyField = Object.keys(rawSlice).length > 0;
    const res = normalizeModuleSlice(modKey, hasAnyField ? rawSlice : null);
    if (res.patched) patched = true;
    Object.assign(combined, res.slice);
  }

  return { data: combined, patched };
}

function assembleDbFromSlices(moduleSlicesMap, requestedKeys) {
  const db = {};
  const loadedSet = new Set();
  const snapshotMap = new Map();

  for (const modKey of requestedKeys) {
    const slice = moduleSlicesMap[modKey] || {};
    Object.assign(db, slice);
    loadedSet.add(modKey);
    snapshotMap.set(modKey, JSON.stringify(slice));
  }

  if (typeof db.lastUpdated !== 'string' || !db.lastUpdated) {
    db.lastUpdated = new Date().toISOString();
  }

  Object.defineProperty(db, LOADED_MODULES_SYM, {
    value: loadedSet,
    enumerable: false,
    writable: true,
    configurable: true
  });
  Object.defineProperty(db, MODULE_SNAPSHOTS_SYM, {
    value: snapshotMap,
    enumerable: false,
    writable: true,
    configurable: true
  });

  return db;
}

export function isAllModulesLoaded(db) {
  const loadedSet = db?.[LOADED_MODULES_SYM];
  if (!(loadedSet instanceof Set)) return true;
  return ALL_STORAGE_MODULES.every(k => loadedSet.has(k));
}

function normalizeRequestedModuleKeys(moduleKeys) {
  if (!Array.isArray(moduleKeys) || moduleKeys.length === 0) {
    return [...ALL_STORAGE_MODULES];
  }
  const unique = [];
  for (const key of moduleKeys) {
    if (ALL_STORAGE_MODULES.includes(key) && !unique.includes(key)) {
      unique.push(key);
    }
  }
  return unique.length > 0 ? unique : [...ALL_STORAGE_MODULES];
}

// =====================================================================
// UPSTASH REDIS MODULAR I/O (PRIORITAS 1) + LEGACY READ
// =====================================================================

function parseUpstashValue(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return null;
    }
  }
  return typeof val === 'object' ? val : null;
}

async function readSingleKeyFromUpstash(cfg, key) {
  let res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(['GET', key])
  });

  if (!res.ok && [400, 403, 405].includes(res.status)) {
    const restGetRes = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/json'
      }
    });
    if (restGetRes.ok) {
      res = restGetRes;
    }
  }

  if (!res.ok) {
    const reason =
      res.status === 401 || res.status === 403
        ? `HTTP ${res.status}: Token Upstash ditolak, read-only, atau tidak valid`
        : `HTTP ${res.status}`;
    markCloudBackendFailure('upstash', cfg, res.status, reason);
    return { ok: false, data: null };
  }

  const json = await res.json();
  markCloudBackendSuccess('upstash', cfg);
  return { ok: true, data: parseUpstashValue(json?.result) };
}

async function readModulesFromUpstash(cfg, keys) {
  try {
    if (keys.length === 1) {
      const single = await readSingleKeyFromUpstash(cfg, keys[0]);
      if (!single.ok) return { ok: false, modules: null };
      return { ok: true, modules: { [keys[0]]: single.data } };
    }

    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(['MGET', ...keys])
    });

    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.result)) {
        markCloudBackendSuccess('upstash', cfg);
        const modules = {};
        for (let i = 0; i < keys.length; i++) {
          modules[keys[i]] = parseUpstashValue(json.result[i]);
        }
        return { ok: true, modules };
      }
    }

    if ([400, 403, 404, 405].includes(res.status)) {
      // Fallback to individual GETs (handles mocks or REST proxies without MGET)
      const modules = {};
      for (const k of keys) {
        const single = await readSingleKeyFromUpstash(cfg, k);
        if (!single.ok) return { ok: false, modules: null };
        modules[k] = single.data;
      }
      return { ok: true, modules };
    }

    const reason =
      res.status === 401 || res.status === 403
        ? `HTTP ${res.status}: Token Upstash ditolak, read-only, atau tidak valid`
        : `HTTP ${res.status}`;
    markCloudBackendFailure('upstash', cfg, res.status, reason);
    return { ok: false, modules: null };
  } catch (err) {
    markCloudBackendFailure('upstash', cfg, 0, err?.message || 'Koneksi Upstash gagal');
    return { ok: false, modules: null };
  }
}

async function writeModulesToUpstash(cfg, entriesMap) {
  if (!isCloudBackendHealthy('upstash', cfg)) {
    return false;
  }
  const entries = Object.entries(entriesMap || {});
  if (entries.length === 0) return true;

  try {
    if (entries.length === 1) {
      const [key, slice] = entries[0];
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(['SET', key, JSON.stringify(slice)])
      });
      if (!res.ok) {
        const reason =
          res.status === 401 || res.status === 403
            ? `HTTP ${res.status}: Token Upstash tidak memiliki izin tulis atau tidak valid`
            : `HTTP ${res.status}`;
        markCloudBackendFailure('upstash', cfg, res.status, reason);
        return false;
      }
      markCloudBackendSuccess('upstash', cfg);
      return true;
    }

    const pipelineCommands = entries.map(([key, slice]) => ['SET', key, JSON.stringify(slice)]);
    const pipeRes = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(pipelineCommands)
    });

    if (pipeRes.ok) {
      markCloudBackendSuccess('upstash', cfg);
      return true;
    }

    // Fallback to sequential SET commands if /pipeline is unsupported
    if ([400, 404, 405].includes(pipeRes.status)) {
      for (const [key, slice] of entries) {
        const setRes = await fetch(cfg.url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(['SET', key, JSON.stringify(slice)])
        });
        if (!setRes.ok) {
          const reason =
            setRes.status === 401 || setRes.status === 403
              ? `HTTP ${setRes.status}: Token Upstash tidak memiliki izin tulis atau tidak valid`
              : `HTTP ${setRes.status}`;
          markCloudBackendFailure('upstash', cfg, setRes.status, reason);
          return false;
        }
      }
      markCloudBackendSuccess('upstash', cfg);
      return true;
    }

    const reason =
      pipeRes.status === 401 || pipeRes.status === 403
        ? `HTTP ${pipeRes.status}: Token Upstash tidak memiliki izin tulis atau tidak valid`
        : `HTTP ${pipeRes.status}`;
    markCloudBackendFailure('upstash', cfg, pipeRes.status, reason);
    return false;
  } catch (err) {
    markCloudBackendFailure('upstash', cfg, 0, err?.message || 'Gagal menulis ke Upstash');
    return false;
  }
}

async function readLegacyFromUpstash(cfg) {
  try {
    return await readSingleKeyFromUpstash(cfg, LEGACY_UPSTASH_KEY);
  } catch (err) {
    markCloudBackendFailure('upstash', cfg, 0, err?.message || 'Koneksi Upstash gagal');
    return { ok: false, data: null };
  }
}

// =====================================================================
// SUPABASE POSTGRESQL MODULAR I/O (PRIORITAS 2) + LEGACY READ
// =====================================================================

function buildSupabaseFailureReason(status, errJson) {
  let detail = '';
  if (errJson?.code === 'PGRST205') {
    detail = `Tabel '${SUPABASE_TABLE}' belum dibuat di Supabase`;
  } else if (errJson?.message) {
    detail = String(errJson.message).slice(0, 100);
  }
  if (status === 404) {
    return detail || `HTTP 404: Tabel '${SUPABASE_TABLE}' belum ada atau SUPABASE_URL keliru`;
  }
  if (status === 401 || status === 403) {
    return `HTTP ${status}: Kunci akses Supabase ditolak`;
  }
  return `HTTP ${status}`;
}

async function readModulesFromSupabase(cfg, keys) {
  try {
    const queryFilter =
      keys.length === 1
        ? `id=eq.${encodeURIComponent(keys[0])}`
        : `id=in.(${keys.map(k => `"${encodeURIComponent(k)}"`).join(',')})`;

    const res = await fetch(`${cfg.url}/rest/v1/${SUPABASE_TABLE}?${queryFilter}&select=id,payload`, {
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        Accept: 'application/json'
      }
    });

    if (!res.ok) {
      let errJson = null;
      try {
        errJson = await res.json();
      } catch {
        // Ignore parse error
      }
      markCloudBackendFailure('supabase', cfg, res.status, buildSupabaseFailureReason(res.status, errJson));
      return { ok: false, modules: null };
    }

    const rows = await res.json();
    markCloudBackendSuccess('supabase', cfg);

    const modules = {};
    for (const k of keys) modules[k] = null;
    if (Array.isArray(rows)) {
      for (const row of rows) {
        if (row && typeof row.id === 'string' && Object.prototype.hasOwnProperty.call(modules, row.id)) {
          modules[row.id] = row.payload && typeof row.payload === 'object' ? row.payload : null;
        }
      }
    }
    return { ok: true, modules };
  } catch (err) {
    markCloudBackendFailure('supabase', cfg, 0, err?.message || 'Koneksi Supabase gagal');
    return { ok: false, modules: null };
  }
}

async function writeModulesToSupabase(cfg, entriesMap) {
  if (!isCloudBackendHealthy('supabase', cfg)) {
    return false;
  }
  const entries = Object.entries(entriesMap || {});
  if (entries.length === 0) return true;

  try {
    const nowIso = new Date().toISOString();
    const payloadRows = entries.map(([id, payload]) => ({
      id,
      payload,
      updated_at: nowIso
    }));

    const res = await fetch(`${cfg.url}/rest/v1/${SUPABASE_TABLE}`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates'
      },
      body: JSON.stringify(payloadRows.length === 1 ? payloadRows[0] : payloadRows)
    });

    if (!res.ok) {
      const reason =
        res.status === 404
          ? `HTTP 404: Tabel '${SUPABASE_TABLE}' belum ada di Supabase`
          : res.status === 401 || res.status === 403
          ? `HTTP ${res.status}: Kunci tulis Supabase ditolak`
          : `HTTP ${res.status}`;
      markCloudBackendFailure('supabase', cfg, res.status, reason);
      return false;
    }
    markCloudBackendSuccess('supabase', cfg);
    return true;
  } catch (err) {
    markCloudBackendFailure('supabase', cfg, 0, err?.message || 'Gagal menulis ke Supabase');
    return false;
  }
}

async function readLegacyFromSupabase(cfg) {
  try {
    const res = await readModulesFromSupabase(cfg, [LEGACY_SUPABASE_ROW_ID]);
    if (!res.ok) return { ok: false, data: null };
    return { ok: true, data: res.modules?.[LEGACY_SUPABASE_ROW_ID] || null };
  } catch (err) {
    markCloudBackendFailure('supabase', cfg, 0, err?.message || 'Koneksi Supabase gagal');
    return { ok: false, data: null };
  }
}

// =====================================================================
// LOCAL DISK + IN-MEMORY MODULAR CACHE (PRIORITAS 3 FALLBACK)
// =====================================================================

function getLocalPaths() {
  const baseDir = isVercelRuntime() ? '/tmp/siops-data' : path.join(process.cwd(), 'data');
  return {
    dataDir: baseDir,
    modulesDir: path.join(baseDir, 'modules'),
    dbFile: path.join(baseDir, 'db.json'),
    backupFile: path.join(baseDir, 'db.backup.json'),
    tmpFile: path.join(baseDir, 'db.json.tmp')
  };
}

function getModuleFileName(moduleKey) {
  return `${String(moduleKey).replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
}

function getModuleFilePaths(moduleKey) {
  const { modulesDir } = getLocalPaths();
  const baseName = getModuleFileName(moduleKey);
  return {
    modulesDir,
    primaryFile: path.join(modulesDir, baseName),
    backupFile: path.join(modulesDir, `${baseName}.backup`),
    tmpFile: path.join(modulesDir, `${baseName}.tmp`)
  };
}

function getMemModuleCache() {
  if (!globalThis.__siopsModuleCache || typeof globalThis.__siopsModuleCache !== 'object') {
    globalThis.__siopsModuleCache = {};
  }
  return globalThis.__siopsModuleCache;
}

function readLegacyFromLocalDisk() {
  const { dbFile, backupFile } = getLocalPaths();
  let parsed = null;
  let recoveredFromBackup = false;

  if (fs.existsSync(dbFile)) {
    try {
      parsed = JSON.parse(fs.readFileSync(dbFile, 'utf-8'));
    } catch (err) {
      console.error('[Server DB] db.json gagal dibaca, mencoba backup:', err);
    }
  }

  if (!parsed && fs.existsSync(backupFile)) {
    try {
      parsed = JSON.parse(fs.readFileSync(backupFile, 'utf-8'));
      recoveredFromBackup = true;
    } catch (err) {
      console.error('[Server DB] db.backup.json gagal dibaca:', err);
    }
  }

  if (!parsed && globalThis.__siopsMemDb) {
    parsed = globalThis.__siopsMemDb;
  }

  return { parsed, recoveredFromBackup };
}

function readModulesFromLocalDisk(keys) {
  const memCache = getMemModuleCache();
  const modules = {};
  let anyRecoveredFromBackup = false;

  for (const key of keys) {
    let parsed = null;
    const { primaryFile, backupFile } = getModuleFilePaths(key);

    if (fs.existsSync(primaryFile)) {
      try {
        parsed = JSON.parse(fs.readFileSync(primaryFile, 'utf-8'));
      } catch (err) {
        console.error(`[Server DB] Modul ${key} gagal dibaca, mencoba backup:`, err);
      }
    }

    if (!parsed && fs.existsSync(backupFile)) {
      try {
        parsed = JSON.parse(fs.readFileSync(backupFile, 'utf-8'));
        anyRecoveredFromBackup = true;
      } catch (err) {
        console.error(`[Server DB] Backup modul ${key} gagal dibaca:`, err);
      }
    }

    if (!parsed && memCache[key]) {
      parsed = memCache[key];
    }

    modules[key] = parsed && typeof parsed === 'object' ? parsed : null;
    if (modules[key]) {
      memCache[key] = modules[key];
    }
  }

  return { modules, anyRecoveredFromBackup };
}

function writeModulesToLocalDisk(entriesMap, { silent = false } = {}) {
  const entries = Object.entries(entriesMap || {});
  if (entries.length === 0) return true;

  const memCache = getMemModuleCache();
  for (const [key, slice] of entries) {
    memCache[key] = slice;
  }

  try {
    const { modulesDir } = getLocalPaths();
    if (!fs.existsSync(modulesDir)) {
      fs.mkdirSync(modulesDir, { recursive: true });
    }
    for (const [key, slice] of entries) {
      const { primaryFile, backupFile, tmpFile } = getModuleFilePaths(key);
      const serialized = JSON.stringify(slice, null, 2);
      JSON.parse(serialized);

      if (fs.existsSync(primaryFile)) {
        try {
          const existingRaw = fs.readFileSync(primaryFile, 'utf-8');
          JSON.parse(existingRaw);
          fs.writeFileSync(backupFile, existingRaw, 'utf-8');
        } catch {
          // Ignore corrupt primary
        }
      }

      fs.writeFileSync(tmpFile, serialized, 'utf-8');
      fs.renameSync(tmpFile, primaryFile);
    }
    return true;
  } catch (err) {
    if (!silent) {
      console.error('[Server DB] Error writing modular local files:', err);
    }
    return false;
  }
}

function mirrorSlicesToLocalCache(slicesMap) {
  if (!slicesMap || typeof slicesMap !== 'object') return;
  writeModulesToLocalDisk(slicesMap, { silent: true });
}

// =====================================================================
// CORE MODULAR READ & DIRTY-TRACKED WRITE + SAFE LEGACY MIGRATION
// =====================================================================

function isAccidentalEmptyBootstrap(existingAll) {
  if (!existingAll || typeof existingAll !== 'object') return false;
  const usersMod = existingAll[STORAGE_MODULES.USERS];
  const layananMod = existingAll[STORAGE_MODULES.LAYANAN];
  const notifMod = existingAll[STORAGE_MODULES.NOTIFIKASI];
  const auditMod = existingAll[STORAGE_MODULES.AUDIT_LOGS];

  // If any core module is missing, let normal missing-module seeding handle it
  if (!usersMod || typeof usersMod !== 'object') return false;

  const hasRegisteredUsers = Array.isArray(usersMod.accessUsers) && usersMod.accessUsers.length > 0;
  const hasDeletedUsers =
    Array.isArray(usersMod.deletedAccessUserIds) && usersMod.deletedAccessUserIds.length > 0;
  const adminChanged = usersMod.adminAccount && usersMod.adminAccount.isDefaultCredentials === false;
  if (hasRegisteredUsers || hasDeletedUsers || adminChanged) return false;

  const hasOperationalData =
    layananMod &&
    typeof layananMod === 'object' &&
    ((Array.isArray(layananMod.tasks) && layananMod.tasks.length > 0) ||
      (Array.isArray(layananMod.inventories) && layananMod.inventories.length > 0) ||
      (Array.isArray(layananMod.monthlyReports) && layananMod.monthlyReports.length > 0) ||
      (Array.isArray(layananMod.annualReports) && layananMod.annualReports.length > 0) ||
      (Array.isArray(layananMod.archives) && layananMod.archives.length > 0) ||
      (Array.isArray(layananMod.libraryBooks) && layananMod.libraryBooks.length > 0) ||
      (Array.isArray(layananMod.libraryMembers) && layananMod.libraryMembers.length > 0));
  if (hasOperationalData) return false;

  const hasAuditActivity =
    auditMod &&
    typeof auditMod === 'object' &&
    ((Array.isArray(auditMod.auditLogs) && auditMod.auditLogs.length > 0) ||
      (Array.isArray(auditMod.backups) && auditMod.backups.length > 0));
  if (hasAuditActivity) return false;

  const hasNotifActivity =
    notifMod &&
    typeof notifMod === 'object' &&
    ((Array.isArray(notifMod.staffSubmissions) && notifMod.staffSubmissions.length > 0) ||
      (Array.isArray(notifMod.softDeletedItems) && notifMod.softDeletedItems.length > 0));
  if (hasNotifActivity) return false;

  return true;
}

function hasMeaningfulData(data) {
  if (!data || typeof data !== 'object') return false;
  return (
    (Array.isArray(data.accessUsers) && data.accessUsers.length > 0) ||
    (Array.isArray(data.tasks) && data.tasks.length > 0) ||
    (Array.isArray(data.inventories) && data.inventories.length > 0) ||
    (Array.isArray(data.archives) && data.archives.length > 0) ||
    (Array.isArray(data.libraryBooks) && data.libraryBooks.length > 0) ||
    (Array.isArray(data.libraryMembers) && data.libraryMembers.length > 0)
  );
}

async function resolveAndNormalizeLoadedModules({
  requestedKeys,
  rawModules,
  readLegacyFn,
  readAllModulesFn,
  writeModulesFn
}) {
  const missingKeys = requestedKeys.filter(k => !rawModules[k] || typeof rawModules[k] !== 'object');
  const resolvedSlices = {};
  const toPersist = {};

  // Detect if a single-module pre-flight call (e.g. /api/admin/auth/status) previously seeded an empty users slice
  const usersSliceLooksEmpty =
    rawModules[STORAGE_MODULES.USERS] &&
    typeof rawModules[STORAGE_MODULES.USERS] === 'object' &&
    (!Array.isArray(rawModules[STORAGE_MODULES.USERS].accessUsers) ||
      rawModules[STORAGE_MODULES.USERS].accessUsers.length === 0) &&
    (!Array.isArray(rawModules[STORAGE_MODULES.USERS].deletedAccessUserIds) ||
      rawModules[STORAGE_MODULES.USERS].deletedAccessUserIds.length === 0) &&
    rawModules[STORAGE_MODULES.USERS].adminAccount?.isDefaultCredentials !== false;

  if (missingKeys.length > 0 || usersSliceLooksEmpty) {
    const allExistingRes = readAllModulesFn ? await readAllModulesFn() : { ok: true, modules: rawModules };
    const existingAll = allExistingRes?.ok && allExistingRes.modules ? allExistingRes.modules : rawModules;
    const anyModuleMissingGlobally = ALL_STORAGE_MODULES.some(
      k => !existingAll[k] || typeof existingAll[k] !== 'object'
    );
    const accidentalEmpty = isAccidentalEmptyBootstrap(existingAll);

    if (anyModuleMissingGlobally || accidentalEmpty) {
      // Check if legacy monolithic state exists (without deleting or mutating it)
      const legacyRes = readLegacyFn ? await readLegacyFn() : { ok: true, data: null };
      const legacyData =
        legacyRes?.ok && legacyRes.data && typeof legacyRes.data === 'object' ? legacyRes.data : null;

      if (legacyData && (!accidentalEmpty || hasMeaningfulData(legacyData))) {
        const normalizedLegacyAll = extractAllModuleSlices(migrateAndNormalizeDb(legacyData).data);
        for (const modKey of ALL_STORAGE_MODULES) {
          const existingMod = existingAll[modKey];
          if (!existingMod || typeof existingMod !== 'object' || accidentalEmpty) {
            toPersist[modKey] = normalizedLegacyAll[modKey];
            if (requestedKeys.includes(modKey)) {
              resolvedSlices[modKey] = normalizedLegacyAll[modKey];
            }
          }
        }
      } else {
        const initialSeed = createInitialDbData();
        if (!accidentalEmpty || hasMeaningfulData(initialSeed)) {
          const seededAll = extractAllModuleSlices(initialSeed);
          for (const modKey of ALL_STORAGE_MODULES) {
            const existingMod = existingAll[modKey];
            if (!existingMod || typeof existingMod !== 'object' || accidentalEmpty) {
              toPersist[modKey] = seededAll[modKey];
              if (requestedKeys.includes(modKey)) {
                resolvedSlices[modKey] = seededAll[modKey];
              }
            }
          }
        }
      }
    }
  }

  for (const modKey of requestedKeys) {
    if (resolvedSlices[modKey]) continue;
    const rawSlice = rawModules[modKey];
    const { slice, patched } = normalizeModuleSlice(modKey, rawSlice);
    resolvedSlices[modKey] = slice;
    if (patched || !rawSlice || typeof rawSlice !== 'object') {
      toPersist[modKey] = slice;
    }
  }

  if (Object.keys(toPersist).length > 0 && writeModulesFn) {
    await writeModulesFn(toPersist);
  }

  mirrorSlicesToLocalCache(resolvedSlices);
  if (Object.keys(toPersist).length > 0) {
    mirrorSlicesToLocalCache(toPersist);
  }

  return resolvedSlices;
}

export async function readDbModules(moduleKeys = ALL_STORAGE_MODULES) {
  const requestedKeys = normalizeRequestedModuleKeys(moduleKeys);

  const upstash = getUpstashConfig();
  if (upstash && isCloudBackendHealthy('upstash', upstash)) {
    const res = await readModulesFromUpstash(upstash, requestedKeys);
    if (res.ok && res.modules) {
      const slices = await resolveAndNormalizeLoadedModules({
        requestedKeys,
        rawModules: res.modules,
        readLegacyFn: () => readLegacyFromUpstash(upstash),
        readAllModulesFn: () =>
          requestedKeys.length === ALL_STORAGE_MODULES.length
            ? Promise.resolve(res)
            : readModulesFromUpstash(upstash, ALL_STORAGE_MODULES),
        writeModulesFn: entries => writeModulesToUpstash(upstash, entries)
      });
      return assembleDbFromSlices(slices, requestedKeys);
    }
  }

  const supabase = getSupabaseConfig();
  if (supabase && isCloudBackendHealthy('supabase', supabase)) {
    const res = await readModulesFromSupabase(supabase, requestedKeys);
    if (res.ok && res.modules) {
      const slices = await resolveAndNormalizeLoadedModules({
        requestedKeys,
        rawModules: res.modules,
        readLegacyFn: () => readLegacyFromSupabase(supabase),
        readAllModulesFn: () =>
          requestedKeys.length === ALL_STORAGE_MODULES.length
            ? Promise.resolve(res)
            : readModulesFromSupabase(supabase, ALL_STORAGE_MODULES),
        writeModulesFn: entries => writeModulesToSupabase(supabase, entries)
      });
      return assembleDbFromSlices(slices, requestedKeys);
    }
  }

  const localRes = readModulesFromLocalDisk(requestedKeys);
  const slices = await resolveAndNormalizeLoadedModules({
    requestedKeys,
    rawModules: localRes.modules,
    readLegacyFn: async () => {
      const legacy = readLegacyFromLocalDisk();
      return { ok: true, data: legacy.parsed };
    },
    readAllModulesFn: async () => {
      if (requestedKeys.length === ALL_STORAGE_MODULES.length) {
        return { ok: true, modules: localRes.modules };
      }
      return { ok: true, modules: readModulesFromLocalDisk(ALL_STORAGE_MODULES).modules };
    },
    writeModulesFn: async entries => {
      writeModulesToLocalDisk(entries);
      return true;
    }
  });
  return assembleDbFromSlices(slices, requestedKeys);
}

export async function readDb() {
  return await readDbModules(ALL_STORAGE_MODULES);
}

export function withDbWriteLock(fn) {
  const prevQueue = globalThis.__siopsDbWriteQueue || Promise.resolve();
  const nextRun = prevQueue.then(() => fn(), () => fn());
  globalThis.__siopsDbWriteQueue = nextRun.catch(() => {});
  return nextRun;
}

export async function writeDb(data, options = {}) {
  if (!data || typeof data !== 'object') return false;

  const loadedModules =
    data[LOADED_MODULES_SYM] instanceof Set
      ? Array.from(data[LOADED_MODULES_SYM])
      : [...ALL_STORAGE_MODULES];
  const snapshots = data[MODULE_SNAPSHOTS_SYM] instanceof Map ? data[MODULE_SNAPSHOTS_SYM] : null;

  const explicitModules = Array.isArray(options?.modules) ? options.modules : null;
  const candidateModules = explicitModules
    ? explicitModules.filter(m => loadedModules.includes(m))
    : loadedModules;

  const dirtySlices = {};
  const dirtyKeys = [];

  for (const modKey of candidateModules) {
    const slice = extractModuleSlice(data, modKey);
    const serialized = JSON.stringify(slice);
    if (options?.forceWrite || !snapshots || snapshots.get(modKey) !== serialized) {
      dirtySlices[modKey] = slice;
      dirtyKeys.push(modKey);
    }
  }

  if (dirtyKeys.length === 0) {
    return true;
  }

  const nowIso = new Date().toISOString();
  // Only persist updated lastUpdated inside siops:settings if siops:settings itself changed
  if (dirtySlices[STORAGE_MODULES.SETTINGS]) {
    dirtySlices[STORAGE_MODULES.SETTINGS] = {
      ...dirtySlices[STORAGE_MODULES.SETTINGS],
      lastUpdated: nowIso
    };
  }
  data.lastUpdated = nowIso;

  const updateSnapshots = () => {
    if (snapshots) {
      for (const modKey of dirtyKeys) {
        snapshots.set(modKey, JSON.stringify(dirtySlices[modKey]));
      }
    }
    mirrorSlicesToLocalCache(dirtySlices);
  };

  const upstash = getUpstashConfig();
  if (upstash && isCloudBackendHealthy('upstash', upstash)) {
    const ok = await writeModulesToUpstash(upstash, dirtySlices);
    if (ok) {
      updateSnapshots();
      return true;
    }
  }

  const supabase = getSupabaseConfig();
  if (supabase && isCloudBackendHealthy('supabase', supabase)) {
    const ok = await writeModulesToSupabase(supabase, dirtySlices);
    if (ok) {
      updateSnapshots();
      return true;
    }
  }

  const localOk = writeModulesToLocalDisk(dirtySlices);
  if (localOk) {
    updateSnapshots();
  }
  return localOk;
}

// =====================================================================
// GOVERNANCE HELPERS: AUDIT TRAIL, BACKUPS, SOFT DELETE, MIGRATION
// =====================================================================

export function appendAuditLog(db, { actor, actorRole, action, targetDatabase, targetId = '-', status = 'SUCCESS', detail = '' }) {
  if (!Array.isArray(db.auditLogs)) {
    db.auditLogs = [];
  }
  db.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    actor: String(actor || 'anonim').slice(0, 80),
    actorRole: String(actorRole || 'PUBLIC').slice(0, 30),
    action: String(action || 'UNKNOWN').slice(0, 60),
    targetDatabase: String(targetDatabase || '-').slice(0, 60),
    targetId: String(targetId || '-').slice(0, 80),
    status,
    detail: String(detail || '').slice(0, 500)
  });
  db.auditLogs = db.auditLogs.slice(0, 400);
}

export function createBackupSnapshot(db, { type = 'MANUAL', label = '', actor = 'ADMIN' }) {
  const {
    backups: _ignoredBackups,
    serverSecurityPepper: _ignoredPepper,
    adminAccountReset: _ignoredAdminReset,
    ...exportableState
  } = db;
  const serialized = JSON.stringify(exportableState);
  const checksum = crypto.createHash('sha256').update(serialized).digest('hex').slice(0, 16);
  const metrics = computeDatabaseMetrics(db);

  const snapshotRecord = {
    id: `bkp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: label || `Cadangan ${type === 'SCHEDULED' ? 'Berkala Otomatis' : 'Manual'} (${new Date().toLocaleDateString('id-ID')})`,
    type,
    createdAt: new Date().toISOString(),
    createdBy: actor,
    sizeBytes: Buffer.byteLength(serialized, 'utf8'),
    totalRecords: metrics.totalRecords,
    checksum,
    snapshot: JSON.parse(serialized)
  };

  if (!Array.isArray(db.backups)) db.backups = [];
  db.backups.unshift(snapshotRecord);
  db.backups = db.backups.slice(0, 8);
  db.backupSchedule = {
    ...(db.backupSchedule || { enabled: true, intervalHours: 24 }),
    lastBackupAt: snapshotRecord.createdAt
  };
  return snapshotRecord;
}

export function maybeRunScheduledBackup(db) {
  if (!isAllModulesLoaded(db)) return false;
  const schedule = db.backupSchedule || { enabled: true, intervalHours: 24, lastBackupAt: '' };
  if (!schedule.enabled) return false;
  const intervalMs = Math.max(1, Number(schedule.intervalHours) || 24) * 60 * 60 * 1000;
  const lastMs = parseTimestamp(schedule.lastBackupAt);
  if (!lastMs || Date.now() - lastMs >= intervalMs) {
    createBackupSnapshot(db, {
      type: 'SCHEDULED',
      label: `Pencadangan Terjadwal Otomatis (Setiap ${schedule.intervalHours || 24} Jam)`,
      actor: 'SISTEM_TERJADWAL'
    });
    appendAuditLog(db, {
      actor: 'SISTEM_TERJADWAL',
      actorRole: 'SYSTEM',
      action: 'SCHEDULED_BACKUP',
      targetDatabase: 'all',
      status: 'SUCCESS',
      detail: 'Pencadangan berkala otomatis berhasil dibuat.'
    });
    return true;
  }
  return false;
}

export function softDeleteRecord(db, { collection, id, actor = 'ADMIN', actorRole = 'ADMIN', reason = 'Dihapus Admin' }) {
  const customDb = (db.databaseRegistry || []).find(d => d.code === collection && !d.isBuiltin);
  const list = customDb
    ? db.customDatabaseRecords?.[collection]
    : db[collection];

  if (!Array.isArray(list)) {
    return { ok: false, status: 404, error: `Koleksi "${collection}" tidak ditemukan.` };
  }
  const idx = list.findIndex(item => item && item.id === id);
  if (idx === -1) {
    return { ok: false, status: 404, error: `Data dengan ID "${id}" tidak ditemukan di ${collection}.` };
  }

  const removedItem = list[idx];
  const filtered = list.filter((_, i) => i !== idx);
  if (customDb) {
    db.customDatabaseRecords[collection] = filtered;
  } else {
    db[collection] = filtered;
  }

  if (collection === 'accessUsers') {
    const delSet = new Set(Array.isArray(db.deletedAccessUserIds) ? db.deletedAccessUserIds : []);
    delSet.add(id);
    db.deletedAccessUserIds = Array.from(delSet).slice(-1000);
  }

  if (!Array.isArray(db.softDeletedItems)) db.softDeletedItems = [];
  const trashEntry = {
    trashId: `trsh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceCollection: collection,
    isCustomDb: Boolean(customDb),
    originalId: id,
    itemTitle:
      removedItem.title ||
      removedItem.namaBarang ||
      removedItem.judul ||
      removedItem.namaLengkap ||
      removedItem.nama ||
      removedItem.templateTitle ||
      removedItem.name ||
      id,
    itemSnapshot: removedItem,
    deletedAt: new Date().toISOString(),
    deletedBy: actor,
    reason
  };
  db.softDeletedItems.unshift(trashEntry);
  db.softDeletedItems = db.softDeletedItems.slice(0, 300);

  appendAuditLog(db, {
    actor,
    actorRole: actorRole || 'ADMIN',
    action: 'SOFT_DELETE',
    targetDatabase: collection,
    targetId: id,
    status: 'SUCCESS',
    detail: `Memindahkan "${trashEntry.itemTitle}" ke Arsip Sementara (Soft Delete).`
  });

  return { ok: true, trashEntry };
}

export function restoreSoftDeletedRecord(db, { trashId, actor = 'ADMIN' }) {
  const trashList = Array.isArray(db.softDeletedItems) ? db.softDeletedItems : [];
  const idx = trashList.findIndex(t => t.trashId === trashId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Item arsip sementara tidak ditemukan.' };
  }

  const entry = trashList[idx];

  // Restoring a soft-deleted custom database definition
  if (entry.sourceCollection === '__CUSTOM_DATABASE__') {
    const dbDef = entry.itemSnapshot?.definition;
    const dbRows = Array.isArray(entry.itemSnapshot?.records) ? entry.itemSnapshot.records : [];
    if (!dbDef || !dbDef.code) {
      return { ok: false, status: 400, error: 'Struktur database arsip tidak valid.' };
    }
    if ((db.databaseRegistry || []).some(d => d.code === dbDef.code)) {
      return { ok: false, status: 409, error: `Kode database "${dbDef.code}" sudah aktif kembali.` };
    }
    db.databaseRegistry.push({ ...dbDef, status: 'ACTIVE', updatedAt: new Date().toISOString() });
    db.customDatabaseRecords[dbDef.code] = dbRows;
    db.softDeletedItems = trashList.filter(t => t.trashId !== trashId);
    appendAuditLog(db, {
      actor,
      actorRole: 'ADMIN',
      action: 'RESTORE_DATABASE',
      targetDatabase: dbDef.code,
      targetId: trashId,
      status: 'SUCCESS',
      detail: `Database "${dbDef.name}" dipulihkan beserta ${dbRows.length} baris data.`
    });
    return { ok: true, restored: dbDef };
  }

  const targetCol = entry.sourceCollection;
  const capCheck = checkWriteCapacity(db, targetCol, getByteSize(entry.itemSnapshot));
  if (!capCheck.allowed) {
    return { ok: false, status: capCheck.status, error: capCheck.error };
  }

  const customDb = (db.databaseRegistry || []).find(d => d.code === targetCol && !d.isBuiltin);
  const targetArr = customDb
    ? (db.customDatabaseRecords[targetCol] = Array.isArray(db.customDatabaseRecords[targetCol])
        ? db.customDatabaseRecords[targetCol]
        : [])
    : (db[targetCol] = Array.isArray(db[targetCol]) ? db[targetCol] : []);

  if (!targetArr.some(r => r && r.id === entry.originalId)) {
    targetArr.unshift(entry.itemSnapshot);
  }
  if (targetCol === 'accessUsers') {
    db.deletedAccessUserIds = (db.deletedAccessUserIds || []).filter(d => d !== entry.originalId);
  }
  if (
    entry.itemSnapshot?.ownerUserId &&
    db.userHiddenRecords?.[entry.itemSnapshot.ownerUserId]?.[targetCol]
  ) {
    db.userHiddenRecords[entry.itemSnapshot.ownerUserId][targetCol] =
      db.userHiddenRecords[entry.itemSnapshot.ownerUserId][targetCol].filter(
        hid => hid !== entry.originalId && hid !== entry.itemSnapshot.forkedFromId
      );
  }
  db.softDeletedItems = trashList.filter(t => t.trashId !== trashId);

  appendAuditLog(db, {
    actor,
    actorRole: 'ADMIN',
    action: 'RESTORE_SOFT_DELETE',
    targetDatabase: targetCol,
    targetId: entry.originalId,
    status: 'SUCCESS',
    detail: `Memulihkan "${entry.itemTitle}" ke ${targetCol}.`
  });

  return { ok: true, restored: entry.itemSnapshot };
}

export function purgeSoftDeletedRecord(db, { trashId, actor = 'ADMIN' }) {
  const trashList = Array.isArray(db.softDeletedItems) ? db.softDeletedItems : [];
  const entry = trashList.find(t => t.trashId === trashId);
  if (!entry) {
    return { ok: false, status: 404, error: 'Item tidak ditemukan di Arsip Sementara.' };
  }
  db.softDeletedItems = trashList.filter(t => t.trashId !== trashId);
  appendAuditLog(db, {
    actor,
    actorRole: 'ADMIN',
    action: 'PURGE_PERMANENT',
    targetDatabase: entry.sourceCollection,
    targetId: entry.originalId,
    status: 'SUCCESS',
    detail: `Penghapusan permanen "${entry.itemTitle}" dari Arsip Sementara.`
  });
  return { ok: true, purgedId: trashId };
}

export function runDataMigration(
  db,
  { sourceName, targetCollection, records, duplicateStrategy = 'SKIP', columnMapping = {}, actor = 'ADMIN' }
) {
  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, status: 400, error: 'Data sumber migrasi kosong atau bukan array valid.' };
  }
  const customDb = (db.databaseRegistry || []).find(d => d.code === targetCollection && !d.isBuiltin);
  if (!VALID_COLLECTIONS.includes(targetCollection) && !customDb) {
    return { ok: false, status: 400, error: `Target database "${targetCollection}" tidak terdaftar.` };
  }

  // Automatic pre-migration safety snapshot for instant rollback
  const preSnap = createBackupSnapshot(db, {
    type: 'PRE_MIGRATION',
    label: `Pra-Migrasi "${sourceName || targetCollection}"`,
    actor
  });

  const targetArr = customDb
    ? [...(Array.isArray(db.customDatabaseRecords[targetCollection]) ? db.customDatabaseRecords[targetCollection] : [])]
    : [...(Array.isArray(db[targetCollection]) ? db[targetCollection] : [])];

  let migratedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const errors = [];
  const migratedIds = [];

  for (let i = 0; i < records.length; i++) {
    const raw = records[i];
    if (!raw || typeof raw !== 'object') {
      failedCount++;
      errors.push(`Baris ${i + 1}: Format bukan objek.`);
      continue;
    }

    // Apply column mapping from old source schema -> target Admin schema
    const mapped = { ...raw };
    if (columnMapping && typeof columnMapping === 'object') {
      for (const [oldCol, newCol] of Object.entries(columnMapping)) {
        if (oldCol && newCol && raw[oldCol] !== undefined && mapped[newCol] === undefined) {
          mapped[newCol] = raw[oldCol];
        }
      }
    }

    const validation = validateRecordForCollection(targetCollection, mapped, customDb || null);
    if (!validation.valid) {
      failedCount++;
      errors.push(`Baris ${i + 1}: ${validation.error}`);
      continue;
    }

    const cleanRecord = validation.record;
    const dupIdx = findDuplicateRecordIndex(targetArr, cleanRecord, targetCollection);
    if (dupIdx !== -1) {
      if (duplicateStrategy === 'SKIP') {
        skippedCount++;
        continue;
      } else if (duplicateStrategy === 'OVERWRITE') {
        targetArr[dupIdx] = { ...targetArr[dupIdx], ...cleanRecord };
        migratedCount++;
        migratedIds.push(targetArr[dupIdx].id);
        continue;
      } else if (duplicateStrategy === 'RENAME_ID') {
        cleanRecord.id = `${cleanRecord.id}-mig-${Date.now().toString().slice(-4)}-${i}`;
      }
    }

    const capCheck = checkWriteCapacity(
      {
        ...db,
        ...(customDb
          ? { customDatabaseRecords: { ...db.customDatabaseRecords, [targetCollection]: targetArr } }
          : { [targetCollection]: targetArr })
      },
      targetCollection,
      getByteSize(cleanRecord)
    );
    if (!capCheck.allowed) {
      failedCount++;
      errors.push(`Baris ${i + 1}: ${capCheck.error}`);
      break;
    }

    targetArr.unshift(cleanRecord);
    migratedCount++;
    migratedIds.push(cleanRecord.id);
  }

  if (customDb) {
    db.customDatabaseRecords[targetCollection] = targetArr;
  } else {
    db[targetCollection] = targetArr;
  }

  const report = {
    id: `mig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceName: String(sourceName || 'Sumber Data Layanan Lama').slice(0, 120),
    targetCollection,
    duplicateStrategy,
    totalInput: records.length,
    migratedCount,
    skippedCount,
    failedCount,
    errors: errors.slice(0, 25),
    migratedIds: migratedIds.slice(0, 200),
    preMigrationSnapshotId: preSnap.id,
    rolledBack: false,
    executedAt: new Date().toISOString(),
    executedBy: actor
  };

  if (!Array.isArray(db.migrationLogs)) db.migrationLogs = [];
  db.migrationLogs.unshift(report);
  db.migrationLogs = db.migrationLogs.slice(0, 50);

  appendAuditLog(db, {
    actor,
    actorRole: 'ADMIN',
    action: 'DATA_MIGRATION',
    targetDatabase: targetCollection,
    targetId: report.id,
    status: failedCount > 0 && migratedCount === 0 ? 'FAILED' : 'SUCCESS',
    detail: `Migrasi "${report.sourceName}": ${migratedCount} berhasil, ${skippedCount} duplikat dilewati, ${failedCount} gagal.`
  });

  return { ok: true, report };
}

export function rollbackMigration(db, { migrationId, actor = 'ADMIN' }) {
  const logs = Array.isArray(db.migrationLogs) ? db.migrationLogs : [];
  const log = logs.find(m => m.id === migrationId);
  if (!log) {
    return { ok: false, status: 404, error: 'Riwayat migrasi tidak ditemukan.' };
  }
  if (log.rolledBack) {
    return { ok: false, status: 409, error: 'Migrasi ini sudah pernah di-rollback sebelumnya.' };
  }
  const snap = (db.backups || []).find(b => b.id === log.preMigrationSnapshotId);
  if (!snap || !snap.snapshot) {
    return {
      ok: false,
      status: 404,
      error: 'Snapshot pra-migrasi sudah tidak tersedia di riwayat cadangan.'
    };
  }

  // Restore target collection & custom database state cleanly from pre-migration snapshot
  const preservedBackups = db.backups;
  const preservedAdminAccount = db.adminAccount;
  const preservedAdminHash = db.adminCredentialHash;
  const preservedPepper = db.serverSecurityPepper;
  const restoredBody = snap.snapshot;

  Object.assign(db, restoredBody, {
    backups: preservedBackups,
    adminAccount: preservedAdminAccount,
    adminCredentialHash: preservedAdminHash,
    serverSecurityPepper: preservedPepper,
    migrationLogs: logs.map(m =>
      m.id === migrationId ? { ...m, rolledBack: true, rolledBackAt: new Date().toISOString() } : m
    )
  });

  appendAuditLog(db, {
    actor,
    actorRole: 'ADMIN',
    action: 'MIGRATION_ROLLBACK',
    targetDatabase: log.targetCollection,
    targetId: migrationId,
    status: 'SUCCESS',
    detail: `Rollback migrasi "${log.sourceName}" berhasil memulihkan state pra-migrasi.`
  });

  return { ok: true, migrationId };
}

// =====================================================================
// CLIENT RESPONSE SANITIZATION (STRICT ZERO-LEAK RBAC PROJECTION)
// =====================================================================

export function sanitizeSchoolConfigForPublic(cfg) {
  if (!cfg || typeof cfg !== 'object') return null;
  return {
    pemerintahDaerah: cfg.pemerintahDaerah,
    dinasPendidikan: cfg.dinasPendidikan,
    namaSekolah: cfg.namaSekolah,
    npsn: cfg.npsn,
    kabupatenKota: cfg.kabupatenKota,
    provinsi: cfg.provinsi,
    logoKabupatenUrl: cfg.logoKabupatenUrl,
    logoSekolahUrl: cfg.logoSekolahUrl,
    logoAplikasiUrl: cfg.logoAplikasiUrl
  };
}

export function resolveApprovedSchoolHeader(db, user) {
  if (!user || user.status !== 'APPROVED') return null;
  const baseCfg = db?.schoolConfig && typeof db.schoolConfig === 'object' ? db.schoolConfig : {};
  const userIdKey = typeof user.id === 'string' ? user.id.trim() : '';
  const altKey = user.username ? `user:${String(user.username).trim().toLowerCase()}` : '';
  const customKop =
    (userIdKey && baseCfg.userLetterheads?.[userIdKey]) ||
    (altKey && baseCfg.userLetterheads?.[altKey]) ||
    null;

  if (customKop && !customKop.deleted) {
    return {
      pemerintahDaerah: customKop.pemerintahDaerah ?? '',
      dinasPendidikan: customKop.dinasPendidikan ?? '',
      namaSekolah: customKop.namaSekolah || user.schoolIdentity?.namaSekolah || '',
      npsn: customKop.npsn ?? user.schoolIdentity?.npsn ?? '',
      kabupatenKota: customKop.kabupatenKota ?? user.schoolIdentity?.kabupatenKota ?? '',
      provinsi: customKop.provinsi || '',
      logoKabupatenUrl: customKop.logoKopKiri || customKop.logoKabupatenUrl || '',
      logoSekolahUrl: customKop.logoKopKanan || customKop.logoSekolahUrl || '',
      logoAplikasiUrl: customKop.logoAplikasiUrl || ''
    };
  }

  if (user.schoolIdentity && user.schoolIdentity.namaSekolah) {
    return {
      pemerintahDaerah: user.schoolIdentity.pemerintahDaerah || '',
      dinasPendidikan: user.schoolIdentity.dinasPendidikan || '',
      namaSekolah: user.schoolIdentity.namaSekolah,
      npsn: user.schoolIdentity.npsn || '',
      kabupatenKota: user.schoolIdentity.kabupatenKota || '',
      provinsi: '',
      logoKabupatenUrl: '',
      logoSekolahUrl: '',
      logoAplikasiUrl: ''
    };
  }

  return sanitizeSchoolConfigForPublic(baseCfg);
}

const VALID_BG_MODES = new Set(['default', 'preset', 'image', 'color']);
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_HTTP_IMAGE_REGEX = /^https?:\/\/[^\s<>'"]{4,1200}$/i;
const SAFE_HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export function isValidBackgroundImageUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 1_650_000) return false;
  return SAFE_DATA_IMAGE_REGEX.test(trimmed) || SAFE_HTTP_IMAGE_REGEX.test(trimmed);
}

export function validateBackgroundConfigInput(raw, { actorName = 'USER', defaultOpacity = 0.55 } = {}) {
  if (raw === null || raw === undefined) {
    return { valid: true, config: null };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'Format konfigurasi background tidak valid.' };
  }
  const mode = VALID_BG_MODES.has(raw.mode) ? raw.mode : 'default';
  const presetId = typeof raw.presetId === 'string'
    ? raw.presetId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60)
    : 'default';

  let imageUrl = '';
  if (typeof raw.imageUrl === 'string' && raw.imageUrl.trim()) {
    const candidate = raw.imageUrl.trim();
    if (candidate.length > 1_650_000) {
      return { valid: false, error: 'Ukuran gambar terlalu besar (maksimal 1.5 MB setelah kompresi).' };
    }
    if (!isValidBackgroundImageUrl(candidate)) {
      return {
        valid: false,
        error: 'Format gambar harus PNG, JPG, WEBP, GIF, atau tautan https:// yang valid.'
      };
    }
    imageUrl = candidate;
  }

  if (mode === 'image' && !imageUrl) {
    return { valid: false, error: 'Silakan unggah foto atau masukkan URL gambar yang valid terlebih dahulu.' };
  }

  const customColor =
    typeof raw.customColor === 'string' && SAFE_HEX_COLOR_REGEX.test(raw.customColor.trim())
      ? raw.customColor.trim().toLowerCase()
      : '#0f172a';
  const customColorSecondary =
    typeof raw.customColorSecondary === 'string' && SAFE_HEX_COLOR_REGEX.test(raw.customColorSecondary.trim())
      ? raw.customColorSecondary.trim().toLowerCase()
      : '';

  const rawOpacity = Number(raw.overlayOpacity);
  const overlayOpacity = Number.isFinite(rawOpacity)
    ? Math.max(0, Math.min(0.92, Math.round(rawOpacity * 100) / 100))
    : defaultOpacity;

  const rawBlur = Number(raw.blurPx);
  const blurPx = Number.isFinite(rawBlur)
    ? Math.max(0, Math.min(16, Math.round(rawBlur)))
    : 0;

  return {
    valid: true,
    config: {
      mode,
      presetId: presetId || 'default',
      ...(imageUrl ? { imageUrl } : {}),
      customColor,
      ...(customColorSecondary ? { customColorSecondary } : {}),
      overlayOpacity,
      blurPx,
      updatedAt: new Date().toISOString(),
      updatedBy: String(actorName || 'USER').slice(0, 80)
    }
  };
}

export function buildPublicStateResponse(db) {
  const metrics = computeDatabaseMetrics(db);
  const approvedRoleCounts = { TU: 0, PENJAGA: 0, SERVICE: 0, PERPUS: 0, LAB_IPA: 0 };
  for (const u of db.accessUsers || []) {
    if (u && u.status === 'APPROVED' && approvedRoleCounts[u.role] !== undefined) {
      approvedRoleCounts[u.role] += 1;
    }
  }
  return {
    publicOnly: true,
    siteSettings: db.siteSettings,
    // Do NOT expose Batang Hari / specific school identity on public unauthenticated opening screen
    schoolConfig: null,
    accessRules: db.accessRules,
    approvedRoleCounts,
    databaseCapacitySummary: {
      totalUsedBytes: metrics.totalUsedBytes,
      totalQuotaBytes: metrics.totalQuotaBytes,
      totalPercentUsed: metrics.totalPercentUsed,
      effectiveAlertLevel: metrics.effectiveAlertLevel
    },
    lastUpdated: db.lastUpdated
  };
}

export function buildStaffStateResponse(db, staffSession) {
  const metrics = computeDatabaseMetrics(db);
  const approvedRoleCounts = { TU: 0, PENJAGA: 0, SERVICE: 0, PERPUS: 0, LAB_IPA: 0 };
  for (const u of db.accessUsers || []) {
    if (u && u.status === 'APPROVED' && approvedRoleCounts[u.role] !== undefined) {
      approvedRoleCounts[u.role] += 1;
    }
  }

  const staffSub = typeof staffSession?.sub === 'string' ? staffSession.sub.trim() : '';
  const staffUsername = typeof staffSession?.username === 'string' ? staffSession.username.trim().toLowerCase() : '';
  const altStaffKey = staffUsername ? `user:${staffUsername}` : '';
  const primaryStaffKey = staffSub || altStaffKey;
  const matchedAccessUser = (db.accessUsers || []).find(
    u =>
      u &&
      ((staffSub && u.id === staffSub) ||
        (staffUsername && String(u.username || '').trim().toLowerCase() === staffUsername))
  );
  const staffRole = String(staffSession?.role || matchedAccessUser?.role || '').trim();
  const canCollaborateTuAdmin = staffRole === 'TU' || staffRole === 'PERPUS';

  const isOwnedByCaller = (item) => {
    if (!item || typeof item !== 'object') return false;
    if (item.ownerUserId) {
      return (Boolean(staffSub) && item.ownerUserId === staffSub) || (Boolean(altStaffKey) && item.ownerUserId === altStaffKey);
    }
    if (item.ownerUsername) {
      return Boolean(staffUsername) && String(item.ownerUsername).trim().toLowerCase() === staffUsername;
    }
    return false;
  };

  const getHiddenIdsForCollection = (collectionName) => {
    const hiddenSet = new Set();
    const rawMap = db.userHiddenRecords && typeof db.userHiddenRecords === 'object' ? db.userHiddenRecords : {};
    const keysToCheck = [staffSub, altStaffKey].filter(Boolean);
    for (const k of keysToCheck) {
      const colArr = rawMap?.[k]?.[collectionName];
      if (Array.isArray(colArr)) {
        for (const hiddenId of colArr) {
          if (typeof hiddenId === 'string' && hiddenId) {
            hiddenSet.add(hiddenId);
          }
        }
      }
    }
    return hiddenSet;
  };

  const scopeCollectionForUser = (list, collectionName) => {
    if (!Array.isArray(list)) return [];
    const callerForkedBaseIds = new Set();
    for (const item of list) {
      if (item && item.forkedFromId && isOwnedByCaller(item)) {
        callerForkedBaseIds.add(item.forkedFromId);
      }
    }
    const hiddenIds = getHiddenIdsForCollection(collectionName);
    return list.filter(item => {
      if (!item || typeof item !== 'object' || item.deleted === true) return false;
      if (item.ownerUserId || item.ownerUsername) {
        return isOwnedByCaller(item) && !hiddenIds.has(item.id);
      }
      // Shared/base seed record: hide if caller forked it or explicitly hid/deleted it
      return !callerForkedBaseIds.has(item.id) && !hiddenIds.has(item.id);
    });
  };

  const scopeCollaborativeTuAdmin = (list) => {
    if (!Array.isArray(list)) return [];
    const hiddenIds = getHiddenIdsForCollection('tuAdminRecords');
    return list.filter(item => {
      if (!item || typeof item !== 'object' || item.deleted === true) return false;
      return !hiddenIds.has(item.id);
    });
  };

  // Scope SchoolConfig userLetterheads & userSignatures strictly to this caller
  let scopedSchoolConfig = db.schoolConfig || null;
  if (scopedSchoolConfig && typeof scopedSchoolConfig === 'object') {
    const rawKopMap = scopedSchoolConfig.userLetterheads || {};
    const rawSigMap = scopedSchoolConfig.userSignatures || {};
    const ownKop = (staffSub && rawKopMap[staffSub]) || (altStaffKey && rawKopMap[altStaffKey]) || null;
    const ownSig = (staffSub && rawSigMap[staffSub]) || (altStaffKey && rawSigMap[altStaffKey]) || null;
    scopedSchoolConfig = {
      ...scopedSchoolConfig,
      userLetterheads: ownKop && primaryStaffKey ? { [primaryStaffKey]: ownKop } : {},
      userSignatures: ownSig && primaryStaffKey ? { [primaryStaffKey]: ownSig } : {}
    };
  }

  // Merge user's personal Tupoksi customizations over base Tupoksi
  const userTupoksiOverlay =
    (staffSub && db.userTupoksiDefinitions?.[staffSub]) ||
    (altStaffKey && db.userTupoksiDefinitions?.[altStaffKey]) ||
    null;
  let effectiveTupoksi = db.tupoksiDefinitions || null;
  if (userTupoksiOverlay && typeof userTupoksiOverlay === 'object') {
    const base = db.tupoksiDefinitions && typeof db.tupoksiDefinitions === 'object' ? db.tupoksiDefinitions : {};
    const mergedTupoksi = { ...base };
    for (const roleKey of VALID_ROLES) {
      if (userTupoksiOverlay[roleKey] && typeof userTupoksiOverlay[roleKey] === 'object') {
        mergedTupoksi[roleKey] = userTupoksiOverlay[roleKey];
      }
    }
    effectiveTupoksi = mergedTupoksi;
  }

  const scopedLibraryMembers = scopeCollectionForUser(db.libraryMembers, 'libraryMembers');

  // Resolve user's personal LibraryMemberStats if saved; only fall back to legacy global stats when scoped members exist
  const explicitUserMemberStats =
    (staffSub && db.userLibraryMemberStats?.[staffSub]) ||
    (altStaffKey && db.userLibraryMemberStats?.[altStaffKey]) ||
    null;
  const userMemberStats =
    explicitUserMemberStats || (scopedLibraryMembers.length > 0 ? db.libraryMemberStats || null : null);

  // Scope userServiceBackgrounds strictly to this caller
  const rawBgMap = db.userServiceBackgrounds && typeof db.userServiceBackgrounds === 'object'
    ? db.userServiceBackgrounds
    : {};
  const scopedUserBackgrounds = {};
  for (const [k, v] of Object.entries(rawBgMap)) {
    if (!v || typeof v !== 'object') continue;
    const matchesSub = Boolean(staffSub) && (k === staffSub || k.startsWith(`${staffSub}:`));
    const matchesAlt = Boolean(altStaffKey) && (k === altStaffKey || k.startsWith(`${altStaffKey}:`));
    if (matchesSub || matchesAlt) {
      scopedUserBackgrounds[k] = v;
    }
  }

  return {
    publicOnly: false,
    tasks: scopeCollectionForUser(db.tasks, 'tasks'),
    inventories: scopeCollectionForUser(db.inventories, 'inventories'),
    monthlyReports: scopeCollectionForUser(db.monthlyReports, 'monthlyReports'),
    annualReports: scopeCollectionForUser(db.annualReports, 'annualReports'),
    schoolConfig: scopedSchoolConfig,
    archives: scopeCollectionForUser(db.archives, 'archives'),
    tupoksiDefinitions: effectiveTupoksi,
    customCategories: scopeCollectionForUser(db.customCategories, 'customCategories'),
    libraryBooks: scopeCollectionForUser(db.libraryBooks, 'libraryBooks'),
    libraryMembers: scopedLibraryMembers,
    libraryMemberStats: userMemberStats,
    userServiceBackgrounds: scopedUserBackgrounds,
    beritaAcaraHistory: scopeCollectionForUser(db.beritaAcaraHistory, 'beritaAcaraHistory'),
    tuAdminRecords: canCollaborateTuAdmin
      ? scopeCollaborativeTuAdmin(db.tuAdminRecords)
      : scopeCollectionForUser(db.tuAdminRecords, 'tuAdminRecords'),
    customDatabases: (db.databaseRegistry || []).filter(d => !d.isBuiltin),
    customDatabaseRecords: db.customDatabaseRecords || {},
    staffSubmissions: (db.staffSubmissions || []).filter(
      s => s.submittedBy === staffSession.username || s.role === staffSession.role
    ),
    accessUsers: (db.accessUsers || []).map(u =>
      sanitizeAccessUserForClient(u, {
        isAdmin: false,
        includeTempResetCode: u.id === staffSession.sub
      })
    ),
    accessRules: db.accessRules,
    siteSettings: db.siteSettings,
    approvedRoleCounts,
    databaseCapacitySummary: {
      totalUsedBytes: metrics.totalUsedBytes,
      totalQuotaBytes: metrics.totalQuotaBytes,
      totalPercentUsed: metrics.totalPercentUsed,
      effectiveAlertLevel: metrics.effectiveAlertLevel
    },
    lastUpdated: db.lastUpdated
  };
}

export function buildAdminStateResponse(db) {
  const metrics = computeDatabaseMetrics(db);
  const backupsMeta = (db.backups || []).map(({ snapshot: _s, ...meta }) => meta);

  return {
    publicOnly: false,
    isAdminView: true,
    tasks: db.tasks || [],
    inventories: db.inventories || [],
    monthlyReports: db.monthlyReports || [],
    annualReports: db.annualReports || [],
    schoolConfig: db.schoolConfig || null,
    archives: db.archives || [],
    tupoksiDefinitions: db.tupoksiDefinitions || null,
    userTupoksiDefinitions: db.userTupoksiDefinitions || {},
    customCategories: db.customCategories || [],
    libraryBooks: db.libraryBooks || [],
    libraryMembers: db.libraryMembers || [],
    libraryMemberStats: db.libraryMemberStats || null,
    userLibraryMemberStats: db.userLibraryMemberStats || {},
    userServiceBackgrounds: db.userServiceBackgrounds || {},
    beritaAcaraHistory: db.beritaAcaraHistory || [],
    tuAdminRecords: db.tuAdminRecords || [],
    customDatabases: (db.databaseRegistry || []).filter(d => !d.isBuiltin),
    customDatabaseRecords: db.customDatabaseRecords || {},
    databaseRegistry: db.databaseRegistry || [],
    databaseQuotaBytes: db.databaseQuotaBytes || DEFAULT_DATABASE_QUOTA_BYTES,
    databaseMetrics: metrics,
    siteSettings: db.siteSettings,
    softDeletedItems: db.softDeletedItems || [],
    backups: backupsMeta,
    backupSchedule: db.backupSchedule || { enabled: true, intervalHours: 24, lastBackupAt: '' },
    auditLogs: db.auditLogs || [],
    staffSubmissions: db.staffSubmissions || [],
    migrationLogs: db.migrationLogs || [],
    accessUsers: (db.accessUsers || []).map(u =>
      sanitizeAccessUserForClient(u, { isAdmin: true })
    ),
    deletedAccessUserIds: db.deletedAccessUserIds || [],
    accessRules: db.accessRules,
    adminProfile: sanitizeAdminProfile(db.adminAccount),
    lastUpdated: db.lastUpdated
  };
}

export async function applyStateUpdate(body, actor = 'ADMIN') {
  return withDbWriteLock(async () => {
    const {
      tasks,
      inventories,
      monthlyReports,
      annualReports,
      schoolConfig,
      archives,
      tupoksiDefinitions,
      userTupoksiDefinitions,
      customCategories,
      libraryBooks,
      libraryMembers,
      libraryMemberStats,
      userLibraryMemberStats,
      beritaAcaraHistory,
      tuAdminRecords,
      accessRules,
      siteSettings,
      clientHydratedFromServer
    } = body || {};

    const current = (await readDb()) || {};
  const canReplaceOperational = clientHydratedFromServer === true || !current.lastUpdated;

  const pickCollection = (incoming, existing) => {
    if (incoming === undefined) return existing;
    if (canReplaceOperational) return incoming;
    if (Array.isArray(existing) && existing.length > 0) return existing;
    return incoming;
  };

  const mergedAccessRules =
    accessRules && typeof accessRules === 'object' && (canReplaceOperational || !current.accessRules)
      ? { ...DEFAULT_ACCESS_RULES, ...current.accessRules, ...accessRules }
      : { ...DEFAULT_ACCESS_RULES, ...(current.accessRules || {}) };

  const mergePerUserIsolationMap = (existingMap, incomingMap) => {
    const merged = { ...(existingMap && typeof existingMap === 'object' ? existingMap : {}) };
    if (!incomingMap || typeof incomingMap !== 'object') return merged;
    for (const [key, inc] of Object.entries(incomingMap)) {
      if (!inc || typeof inc !== 'object') continue;
      const prev = merged[key];
      if (!prev) {
        merged[key] = inc;
        continue;
      }
      const prevTs = parseTimestamp(prev.updatedAt);
      const incTs = parseTimestamp(inc.updatedAt);
      if (incTs >= prevTs) {
        merged[key] = inc;
      }
    }
    return merged;
  };

  const mergeSchoolConfig = (existingCfg, incomingCfg) => {
    if (incomingCfg === undefined) return existingCfg;
    if (!existingCfg) return incomingCfg;

    const mergedLetterheads = mergePerUserIsolationMap(
      existingCfg.userLetterheads,
      incomingCfg.userLetterheads
    );
    const mergedSignatures = mergePerUserIsolationMap(
      existingCfg.userSignatures,
      incomingCfg.userSignatures
    );

    const mergedOperatorProfiles = {
      ...(existingCfg.operatorProfiles && typeof existingCfg.operatorProfiles === 'object'
        ? existingCfg.operatorProfiles
        : {}),
      ...(incomingCfg.operatorProfiles && typeof incomingCfg.operatorProfiles === 'object'
        ? incomingCfg.operatorProfiles
        : {})
    };
    const mergedPrintSettings =
      existingCfg.printSettings || incomingCfg.printSettings
        ? {
            ...(existingCfg.printSettings && typeof existingCfg.printSettings === 'object'
              ? existingCfg.printSettings
              : {}),
            ...(incomingCfg.printSettings && typeof incomingCfg.printSettings === 'object'
              ? incomingCfg.printSettings
              : {})
          }
        : undefined;

    if (canReplaceOperational) {
      return {
        ...existingCfg,
        ...incomingCfg,
        operatorProfiles: mergedOperatorProfiles,
        ...(mergedPrintSettings ? { printSettings: mergedPrintSettings } : {}),
        userLetterheads: mergedLetterheads,
        userSignatures: mergedSignatures
      };
    }

    return {
      ...existingCfg,
      operatorProfiles: mergedOperatorProfiles,
      ...(mergedPrintSettings ? { printSettings: mergedPrintSettings } : {}),
      userLetterheads: mergedLetterheads,
      userSignatures: mergedSignatures
    };
  };

  const updated = current;
  Object.assign(updated, {
    tasks: pickCollection(tasks, current.tasks),
    inventories: pickCollection(inventories, current.inventories),
    monthlyReports: pickCollection(monthlyReports, current.monthlyReports),
    annualReports: pickCollection(annualReports, current.annualReports),
    schoolConfig: mergeSchoolConfig(current.schoolConfig, schoolConfig),
    archives: pickCollection(archives, current.archives),
    tupoksiDefinitions:
      tupoksiDefinitions !== undefined && (canReplaceOperational || !current.tupoksiDefinitions)
        ? tupoksiDefinitions
        : current.tupoksiDefinitions,
    userTupoksiDefinitions: mergePerUserIsolationMap(current.userTupoksiDefinitions, userTupoksiDefinitions),
    customCategories: pickCollection(customCategories, current.customCategories),
    libraryBooks: pickCollection(libraryBooks, current.libraryBooks),
    libraryMembers: pickCollection(libraryMembers, current.libraryMembers),
    libraryMemberStats:
      libraryMemberStats !== undefined && (canReplaceOperational || !current.libraryMemberStats)
        ? libraryMemberStats
        : current.libraryMemberStats,
    userLibraryMemberStats: mergePerUserIsolationMap(current.userLibraryMemberStats, userLibraryMemberStats),
    userServiceBackgrounds: mergePerUserIsolationMap(
      current.userServiceBackgrounds,
      body?.userServiceBackgrounds
    ),
    beritaAcaraHistory: pickCollection(beritaAcaraHistory, current.beritaAcaraHistory),
    tuAdminRecords: pickCollection(tuAdminRecords, current.tuAdminRecords),
    siteSettings:
      siteSettings && typeof siteSettings === 'object'
        ? { ...current.siteSettings, ...siteSettings, updatedAt: new Date().toISOString() }
        : current.siteSettings,
    accessRules: mergedAccessRules
  });

  appendAuditLog(updated, {
    actor,
    actorRole: 'ADMIN',
    action: 'ADMIN_STATE_SYNC',
    targetDatabase: 'all',
    status: 'SUCCESS',
    detail: 'Sinkronisasi state Database Admin oleh Admin.'
  });

    const ok = await writeDb(updated);
    return ok ? { ok: true, updated } : { ok: false };
  });
}

export async function deleteAccessUserFromDb(id, actor = 'ADMIN') {
  return withDbWriteLock(async () => {
    const current = await readDbModules([
      STORAGE_MODULES.USERS,
      STORAGE_MODULES.NOTIFIKASI,
      STORAGE_MODULES.AUDIT_LOGS
    ]);
    const result = softDeleteRecord(current, {
      collection: 'accessUsers',
      id,
      actor,
      reason: 'Penghapusan akun melalui Panel Admin'
    });
    if (!result.ok) return result;
    const ok = await writeDb(current);
    return ok
      ? { ok: true, lastUpdated: current.lastUpdated, trashEntry: result.trashEntry }
      : { ok: false, status: 500, error: 'Gagal menyimpan penghapusan sementara pengguna.' };
  });
}

export async function verifyUserCredentials(user, plainPassword) {
  if (!user || !plainPassword) return false;
  if (user.passwordHash) {
    return await verifySecret(plainPassword, user.passwordHash);
  }
  if (typeof user.password === 'string') {
    return user.password === plainPassword;
  }
  return false;
}
