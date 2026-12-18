/**
 * Centralized Single-Door Database & Auth API Client
 *
 * - Bearer session tokens (Admin & Staff) kept strictly in JS memory (never localStorage/sessionStorage).
 * - All Admin database operations carry verified Admin Bearer Authorization headers.
 * - Includes automatic timeouts, transient retry, and friendly error formatting.
 */

import {
  AccessSecurityRules,
  AdminLetterFormatTemplate,
  AdminProfile,
  AnnualReport,
  ApprovedSchoolHeader,
  ArchiveDocument,
  AuditLogEntry,
  BackgroundConfig,
  BackupScheduleConfig,
  CustomCategory,
  DatabaseBackupMeta,
  DatabaseCapacityQuickSummary,
  DatabaseFieldDef,
  DatabaseMetricsSummary,
  DatabaseModuleMetrics,
  InventoryItem,
  LibraryBookItem,
  LibraryMemberItem,
  LibraryMemberStats,
  MigrationReport,
  MonthlyReport,
  RegisteredAccessUser,
  RoleType,
  SavedBeritaAcaraRecord,
  SchoolConfig,
  SiteSettings,
  SoftDeletedItem,
  StaffSubmissionItem,
  TaskLog,
  TupoksiDefinitionsMap,
  TuAdminRecord,
  UserAccountStatus,
  UserSchoolIdentity
} from '../types';

export type ServerStorageMode = 'upstash' | 'supabase' | 'local-file' | 'vercel-ephemeral' | 'offline';

export interface AppStateData {
  publicOnly?: boolean;
  isAdminView?: boolean;
  tasks?: TaskLog[];
  inventories?: InventoryItem[];
  monthlyReports?: MonthlyReport[];
  annualReports?: AnnualReport[];
  schoolConfig?: SchoolConfig;
  archives?: ArchiveDocument[];
  tupoksiDefinitions?: TupoksiDefinitionsMap;
  userTupoksiDefinitions?: Record<string, any>;
  customCategories?: CustomCategory[];
  libraryBooks?: LibraryBookItem[];
  libraryMembers?: LibraryMemberItem[];
  libraryMemberStats?: LibraryMemberStats;
  userLibraryMemberStats?: Record<string, LibraryMemberStats>;
  userServiceBackgrounds?: Record<string, BackgroundConfig>;
  beritaAcaraHistory?: SavedBeritaAcaraRecord[];
  tuAdminRecords?: TuAdminRecord[];
  customDatabases?: DatabaseModuleMetrics[];
  customDatabaseRecords?: Record<string, any[]>;
  databaseRegistry?: DatabaseModuleMetrics[];
  databaseQuotaBytes?: number;
  databaseMetrics?: DatabaseMetricsSummary;
  databaseCapacitySummary?: DatabaseCapacityQuickSummary;
  siteSettings?: SiteSettings;
  softDeletedItems?: SoftDeletedItem[];
  backups?: DatabaseBackupMeta[];
  backupSchedule?: BackupScheduleConfig;
  auditLogs?: AuditLogEntry[];
  staffSubmissions?: StaffSubmissionItem[];
  migrationLogs?: MigrationReport[];
  accessUsers?: RegisteredAccessUser[];
  deletedAccessUserIds?: string[];
  accessRules?: AccessSecurityRules;
  adminProfile?: AdminProfile | null;
  approvedRoleCounts?: Record<RoleType, number>;
  clientHydratedFromServer?: boolean;
  lastUpdated?: string;
}

export interface RedisKeyDescriptor {
  key: string;
  module: string;
  ttlSeconds: number;
}

export interface ApiResponse<T = any> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  message?: string;
  code?: string;
  conflictLatestRecord?: any;
}

export interface StateSyncResponse {
  ok: boolean;
  data?: AppStateData;
  storageMode?: ServerStorageMode;
  cloudPersistent?: boolean;
  provider?: string;
  storageTarget?: string;
  fallbackActive?: boolean;
  cloudFallbackReason?: string;
  label?: string;
  primaryDatabase?: string;
  cacheProvider?: string;
  cacheActive?: boolean;
  redisKeys?: RedisKeyDescriptor[];
  objectStorageBucket?: string;
  objectStorageFolders?: string[];
  error?: string;
}

export type CrudCollection =
  | 'tasks'
  | 'inventories'
  | 'monthlyReports'
  | 'annualReports'
  | 'archives'
  | 'customCategories'
  | 'libraryBooks'
  | 'libraryMembers'
  | 'beritaAcaraHistory'
  | 'tuAdminRecords';

function isSafeTrustedHubUrl(candidate: string, currentOrigin: string, envBase: string): boolean {
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const cleanOrigin = parsed.origin.toLowerCase();
    if (currentOrigin && cleanOrigin === currentOrigin.toLowerCase()) return true;
    if (envBase) {
      try {
        if (cleanOrigin === new URL(envBase).origin.toLowerCase()) return true;
      } catch {
        // ignore invalid envBase
      }
    }
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

function resolveApiBaseUrl(): string {
  const envBase = (import.meta.env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (typeof window === 'undefined') return envBase;
  try {
    const params = new URLSearchParams(window.location.search);
    const hubParam = params.get('hub');
    if (hubParam && /^https?:\/\//i.test(hubParam)) {
      const cleanHub = hubParam.trim().replace(/\/+$/, '');
      if (isSafeTrustedHubUrl(cleanHub, window.location.origin, envBase)) {
        localStorage.setItem('siops_central_api_base', cleanHub);
        return cleanHub;
      }
    }
    const savedHub = localStorage.getItem('siops_central_api_base');
    if (savedHub && /^https?:\/\//i.test(savedHub)) {
      return savedHub.trim().replace(/\/+$/, '');
    }
  } catch {
    // Ignore storage/URL errors
  }
  return envBase;
}

export function formatApiErrorMessage(
  raw: unknown,
  fallback = 'Terjadi kesalahan pada server.'
): string {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed || fallback;
  }
  if (typeof raw === 'number' || typeof raw === 'boolean') {
    return String(raw);
  }
  if (raw instanceof Error) {
    return formatApiErrorMessage(raw.message, fallback);
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.error !== undefined && obj.error !== raw) {
      const nested = formatApiErrorMessage(obj.error, '');
      if (nested) return nested;
    }
    const msgCandidate = obj.message ?? obj.detail ?? obj.reason ?? obj.errorMessage;
    const msgText =
      typeof msgCandidate === 'string'
        ? msgCandidate.trim()
        : msgCandidate !== undefined && msgCandidate !== null
        ? formatApiErrorMessage(msgCandidate, '')
        : '';
    const codeText =
      typeof obj.code === 'string' || typeof obj.code === 'number' ? String(obj.code).trim() : '';

    if (msgText && codeText && !msgText.includes(codeText)) {
      return `[${codeText}] ${msgText}`;
    }
    if (msgText) return msgText;
    if (codeText) return `Kesalahan server (${codeText}).`;
    try {
      const serialized = JSON.stringify(obj);
      return serialized && serialized !== '{}' ? serialized : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

async function parseJsonSafe(response: Response): Promise<any | null> {
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return null;
  }
  try {
    return await response.json();
  } catch {
    return null;
  }
}

class StorageService {
  // Strictly in-memory session tokens (never persisted in localStorage or sessionStorage)
  private staffToken: string | null = null;
  private adminToken: string | null = null;
  private onAuthExpiredCallback: ((type: 'staff' | 'admin') => void) | null = null;

  setStaffToken(token: string | null) {
    this.staffToken = token && token.trim() ? token.trim() : null;
  }

  getStaffToken(): string | null {
    return this.staffToken;
  }

  setAdminToken(token: string | null) {
    this.adminToken = token && token.trim() ? token.trim() : null;
  }

  getAdminToken(): string | null {
    return this.adminToken;
  }

  setOnAuthExpired(cb: ((type: 'staff' | 'admin') => void) | null) {
    this.onAuthExpiredCallback = cb;
  }

  getApiUrl(path: string): string {
    const base = resolveApiBaseUrl();
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return base ? `${base}${cleanPath}` : cleanPath;
  }

  getCentralHubOverride(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('siops_central_api_base');
  }

  setCentralHubOverride(url: string | null) {
    if (typeof window === 'undefined') return;
    const clean = (url || '').trim().replace(/\/+$/, '');
    if (clean && /^https?:\/\//i.test(clean)) {
      localStorage.setItem('siops_central_api_base', clean);
    } else {
      localStorage.removeItem('siops_central_api_base');
    }
  }

  private getAuthHeader(tokenPreference: 'admin' | 'staff' | 'auto' | 'none'): Record<string, string> {
    if (tokenPreference === 'none') return {};
    if (tokenPreference === 'admin') {
      return this.adminToken ? { Authorization: `Bearer ${this.adminToken}` } : {};
    }
    if (tokenPreference === 'staff') {
      return this.staffToken ? { Authorization: `Bearer ${this.staffToken}` } : {};
    }
    const chosen = this.adminToken || this.staffToken;
    return chosen ? { Authorization: `Bearer ${chosen}` } : {};
  }

  private async requestJson<T = any>(
    path: string,
    options: RequestInit & { tokenType?: 'admin' | 'staff' | 'auto' | 'none'; retries?: number; timeoutMs?: number } = {}
  ): Promise<ApiResponse<T>> {
    const { tokenType = 'auto', retries = 1, timeoutMs = 12000, ...init } = options;
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const primaryUrl = this.getApiUrl(cleanPath);

    const runAttempt = async (targetUrl: string): Promise<ApiResponse<T> & { networkFailure?: boolean }> => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
          ...(init.headers as Record<string, string> | undefined),
          ...this.getAuthHeader(tokenType)
        };
        const res = await fetch(targetUrl, {
          ...init,
          headers,
          credentials: targetUrl.startsWith('/') ? 'same-origin' : 'include',
          cache: 'no-store',
          ...(controller ? { signal: controller.signal } : {})
        });
        const json = await parseJsonSafe(res);
        if (!res.ok) {
          const rawCode = json?.code ?? json?.error?.code;
          const safeCode =
            typeof rawCode === 'string' || typeof rawCode === 'number' ? String(rawCode) : undefined;
          if (res.status === 401 && safeCode === 'ADMIN_AUTH_REQUIRED' && this.adminToken) {
            this.adminToken = null;
            this.onAuthExpiredCallback?.('admin');
          } else if (res.status === 401 && safeCode === 'AUTH_REQUIRED' && this.staffToken) {
            this.staffToken = null;
            this.onAuthExpiredCallback?.('staff');
          }
          const fallbackErrText =
            res.status === 404 && !json
              ? 'Endpoint Database Admin (/api) tidak ditemukan (404). Pastikan server Node / Vercel API aktif.'
              : `Permintaan gagal (Kode ${res.status}).`;
          const safeError = formatApiErrorMessage(
            json?.error !== undefined ? json.error : json?.message,
            fallbackErrText
          );
          const safeMessage = formatApiErrorMessage(
            json?.message !== undefined ? json.message : json?.error,
            safeError
          );
          return {
            ok: false,
            status: res.status,
            data: json,
            error: safeError,
            message: safeMessage,
            code: safeCode,
            ...(res.status === 409 && json?.latestRecord ? { conflictLatestRecord: json.latestRecord } : {})
          };
        }
        if (!json) {
          return {
            ok: false,
            status: res.status,
            networkFailure: true,
            error: 'Respons server tidak berbentuk JSON yang valid.'
          };
        }
        const safeOkMessage =
          json?.message !== undefined && json?.message !== null
            ? formatApiErrorMessage(json.message, '')
            : undefined;
        return {
          ok: true,
          status: res.status,
          data: json as T,
          message: safeOkMessage || undefined
        };
      } catch (err: any) {
        return {
          ok: false,
          status: 0,
          networkFailure: true,
          error:
            err?.name === 'AbortError'
              ? 'Waktu koneksi ke server habis. Silakan tekan Coba Lagi.'
              : 'Tidak dapat terhubung ke server Database Admin. Periksa koneksi jaringan Anda.'
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    let result = await runAttempt(primaryUrl);
    if (result.networkFailure && retries > 0) {
      await new Promise(r => setTimeout(r, 350));
      result = await runAttempt(primaryUrl);
    }

    const shouldTrySameOriginFallback =
      primaryUrl !== cleanPath &&
      !result.ok &&
      (result.networkFailure ||
        result.status === 404 ||
        result.status >= 500 ||
        (result.data as any)?.error?.code !== undefined);

    if (shouldTrySameOriginFallback) {
      const fallback = await runAttempt(cleanPath);
      if (fallback.ok || (fallback.status > 0 && fallback.status !== 404 && fallback.status < 500)) {
        try {
          localStorage.removeItem('siops_central_api_base');
        } catch {
          // ignore
        }
        return fallback;
      }
      if (fallback.status === 404) {
        result = fallback;
      }
    }

    // Fallback to unified /api/index dispatcher when host fails to match nested /api/* catch-all routes (404 non-JSON)
    if (
      !result.ok &&
      result.status === 404 &&
      !result.data &&
      cleanPath.startsWith('/api/') &&
      !cleanPath.startsWith('/api/index')
    ) {
      const subPath = cleanPath.replace(/^\/api\/?/, '');
      const dispatcherPath = `/api/index?__path=${encodeURIComponent(subPath)}`;
      const dispatched = await runAttempt(this.getApiUrl(dispatcherPath));
      if (dispatched.ok || (dispatched.status > 0 && dispatched.status !== 404)) {
        return dispatched;
      }
      if (primaryUrl !== cleanPath) {
        const localDispatched = await runAttempt(dispatcherPath);
        if (localDispatched.ok || (localDispatched.status > 0 && localDispatched.status !== 404)) {
          try {
            localStorage.removeItem('siops_central_api_base');
          } catch {
            // ignore
          }
          return localDispatched;
        }
      }
    }

    return result;
  }

  async checkHealth(): Promise<{
    ok: boolean;
    storageMode?: ServerStorageMode;
    cloudPersistent?: boolean;
    provider?: string;
    storageTarget?: string;
    fallbackActive?: boolean;
    cloudFallbackReason?: string;
    label?: string;
    primaryDatabase?: string;
    cacheProvider?: string;
    cacheActive?: boolean;
    redisKeys?: RedisKeyDescriptor[];
    objectStorageBucket?: string;
    objectStorageFolders?: string[];
  }> {
    const res = await this.requestJson<any>('/api/health', { tokenType: 'none', retries: 1 });
    if (!res.ok || res.data?.status !== 'ok') return { ok: false };
    return {
      ok: true,
      storageMode: res.data.storageMode,
      cloudPersistent: res.data.cloudPersistent,
      provider: res.data.provider,
      storageTarget: res.data.storageTarget,
      fallbackActive: res.data.fallbackActive,
      cloudFallbackReason: res.data.cloudFallbackReason,
      label: res.data.label,
      primaryDatabase: res.data.primaryDatabase,
      cacheProvider: res.data.cacheProvider,
      cacheActive: res.data.cacheActive,
      redisKeys: res.data.redisKeys,
      objectStorageBucket: res.data.objectStorageBucket,
      objectStorageFolders: res.data.objectStorageFolders
    };
  }

  // =========================================================================
  // STATE READ & ADMIN STATE WRITE
  // =========================================================================

  async fetchServerState(tokenPreference: 'auto' | 'staff' | 'admin' = 'auto'): Promise<{
    initialized: boolean;
    accessLevel?: 'PUBLIC' | 'STAFF' | 'ADMIN';
    adminSetupRequired?: boolean;
    data?: AppStateData;
    storageMode?: ServerStorageMode;
    cloudPersistent?: boolean;
    provider?: string;
    storageTarget?: string;
    fallbackActive?: boolean;
    cloudFallbackReason?: string;
    label?: string;
    primaryDatabase?: string;
    cacheProvider?: string;
    cacheActive?: boolean;
    redisKeys?: RedisKeyDescriptor[];
    objectStorageBucket?: string;
    objectStorageFolders?: string[];
  } | null> {
    const res = await this.requestJson<any>('/api/state', { tokenType: tokenPreference, retries: 1 });
    if (!res.ok || !res.data) return null;
    return res.data;
  }

  async syncServerStateDetailed(data: Partial<AppStateData>): Promise<StateSyncResponse> {
    if (!this.adminToken) {
      return {
        ok: false,
        error: 'Hanya Admin terautentikasi yang dapat menulis langsung ke Database Admin.'
      };
    }
    const res = await this.requestJson<any>('/api/state', {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error };
    }
    return {
      ok: true,
      data: res.data.data,
      storageMode: res.data.storageMode,
      cloudPersistent: res.data.cloudPersistent,
      provider: res.data.provider,
      storageTarget: res.data.storageTarget,
      fallbackActive: res.data.fallbackActive,
      cloudFallbackReason: res.data.cloudFallbackReason,
      label: res.data.label,
      primaryDatabase: res.data.primaryDatabase,
      cacheProvider: res.data.cacheProvider,
      cacheActive: res.data.cacheActive,
      redisKeys: res.data.redisKeys,
      objectStorageBucket: res.data.objectStorageBucket,
      objectStorageFolders: res.data.objectStorageFolders
    };
  }

  async syncServerState(data: Partial<AppStateData>): Promise<boolean> {
    const res = await this.syncServerStateDetailed(data);
    return res.ok;
  }

  // =========================================================================
  // PUBLIC & STAFF AUTH ENDPOINTS
  // =========================================================================

  async authRegister(payload: {
    namaLengkap: string;
    username: string;
    role: RoleType;
    password: string;
    schoolIdentity?: UserSchoolIdentity;
  }): Promise<ApiResponse<{ ok: boolean; user?: RegisteredAccessUser; message: string }>> {
    return this.requestJson('/api/auth/register', {
      method: 'POST',
      tokenType: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  async authLogin(payload: {
    username: string;
    password: string;
    expectedRole?: RoleType;
  }): Promise<
    ApiResponse<{
      ok: boolean;
      isAdmin?: boolean;
      token: string;
      expiresAt: string;
      requiresPasswordChange?: boolean;
      user?: RegisteredAccessUser;
      adminProfile?: AdminProfile | null;
      message: string;
    }>
  > {
    const res = await this.requestJson<any>('/api/auth/login', {
      method: 'POST',
      tokenType: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok && res.data?.token) {
      if (res.data.isAdmin) {
        this.setAdminToken(res.data.token);
      } else {
        this.setStaffToken(res.data.token);
      }
    }
    return res;
  }

  async authRestoreSession(): Promise<
    ApiResponse<{
      ok: boolean;
      authenticated: boolean;
      isAdmin?: boolean;
      token?: string;
      expiresAt?: string;
      requiresPasswordChange?: boolean;
      user?: RegisteredAccessUser;
      approvedSchoolHeader?: ApprovedSchoolHeader | null;
      adminProfile?: AdminProfile | null;
    }>
  > {
    const res = await this.requestJson<any>('/api/auth/session', {
      method: 'GET',
      tokenType: 'auto',
      retries: 1,
      timeoutMs: 12000
    });
    if (res.ok && res.data?.authenticated && res.data?.token) {
      if (res.data.isAdmin) {
        this.setAdminToken(res.data.token);
      } else {
        this.setStaffToken(res.data.token);
      }
    }
    return res;
  }

  async authLogout(): Promise<void> {
    await this.requestJson('/api/auth/logout', {
      method: 'POST',
      tokenType: 'none',
      retries: 0,
      timeoutMs: 6000
    });
  }

  async authRefresh(): Promise<boolean> {
    if (!this.staffToken) return false;
    const res = await this.requestJson<any>('/api/auth/refresh', {
      method: 'POST',
      tokenType: 'staff',
      retries: 1
    });
    if (res.ok && res.data?.token) {
      this.setStaffToken(res.data.token);
      return true;
    }
    return false;
  }

  async authRequestReset(payload: { username: string; note?: string }) {
    return this.requestJson('/api/auth/request-reset', {
      method: 'POST',
      tokenType: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  async authStatusLookup(
    username: string
  ): Promise<ApiResponse<{ ok: boolean; user: RegisteredAccessUser; approvedSchoolHeader?: ApprovedSchoolHeader | null }>> {
    return this.requestJson('/api/auth/status-lookup', {
      method: 'POST',
      tokenType: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username })
    });
  }

  async authChangePassword(newPassword: string) {
    const res = await this.requestJson<{
      ok: boolean;
      token?: string;
      expiresAt?: string;
      user?: RegisteredAccessUser;
      message?: string;
    }>('/api/auth/change-password', {
      method: 'POST',
      tokenType: 'staff',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword })
    });
    if (res.ok && res.data?.token) {
      this.setStaffToken(res.data.token);
    }
    return res;
  }

  // =========================================================================
  // STAFF SAFE PROPOSAL SUBMISSION QUEUE (NO DIRECT DB WRITE/DELETE)
  // =========================================================================

  async submitStaffProposal(payload: {
    targetCollection: string;
    operationType: 'CREATE' | 'UPDATE';
    payload: any;
    note?: string;
  }) {
    return this.requestJson<{ ok: boolean; submission: StaffSubmissionItem; message: string }>(
      '/api/staff/submissions',
      {
        method: 'POST',
        tokenType: 'staff',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }
    );
  }

  async staffSelfSave(payload: {
    actionType:
      | 'SAVE_LETTERHEAD'
      | 'RESET_LETTERHEAD'
      | 'SAVE_SIGNATURE'
      | 'RESET_SIGNATURE'
      | 'SAVE_TUPOKSI'
      | 'SAVE_LIBRARY_MEMBER_STATS'
      | 'SAVE_RECORD'
      | 'SAVE_RECORDS_BATCH'
      | 'DELETE_RECORD'
      | 'DELETE_RECORDS_BATCH'
      | 'SAVE_SERVICE_BACKGROUND'
      | 'RESET_SERVICE_BACKGROUND';
    collection?: string;
    role?: RoleType;
    id?: string;
    ids?: string[];
    payload?: any;
    records?: any[];
    expectedUpdatedAt?: string;
  }) {
    const tokenType: 'staff' | 'admin' = this.staffToken ? 'staff' : 'admin';
    return this.requestJson<{
      ok: boolean;
      isolationKey?: string;
      storageKey?: string;
      role?: RoleType;
      entry?: any;
      stats?: LibraryMemberStats;
      collection?: string;
      savedRecord?: any;
      savedRecords?: any[];
      deletedIds?: string[];
      replacedId?: string | null;
      latestRecord?: any;
      databaseMetrics?: DatabaseMetricsSummary;
      lastUpdated?: string;
      message?: string;
    }>('/api/staff/self-save', {
      method: 'POST',
      tokenType,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  // =========================================================================
  // ADMIN AUTH & GOVERNANCE ENDPOINTS
  // =========================================================================

  async adminAuthStatus() {
    return this.requestJson<{
      envOverrideActive: boolean;
      isClaimed: boolean;
      setupRequired: boolean;
      isDefaultCredentials?: boolean;
      recoveryEmailConfigured?: boolean;
      recoveryEmailMasked?: string;
      emailDeliveryConfigured?: boolean;
    }>('/api/admin/auth/status', { method: 'GET', tokenType: 'none' });
  }

  async adminAuthClaim(password: string) {
    const res = await this.requestJson<{ ok: boolean; token: string; expiresAt: string; message: string }>(
      '/api/admin/auth/claim',
      {
        method: 'POST',
        tokenType: 'none',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      }
    );
    if (res.ok && res.data?.token) {
      this.setAdminToken(res.data.token);
    }
    return res;
  }

  async adminAuthLogin(username: string, password: string) {
    let res = await this.requestJson<{
      ok: boolean;
      token: string;
      expiresAt: string;
      setupRequired?: boolean;
      adminProfile?: AdminProfile | null;
      message: string;
    }>('/api/admin/auth/login', {
      method: 'POST',
      tokenType: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    if (!res.ok && res.status === 404) {
      // Fallback to unified /api/auth/login endpoint if deep catch-all routing is unavailable on host
      const alt = await this.requestJson<any>('/api/auth/login', {
        method: 'POST',
        tokenType: 'none',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      if (alt.ok && alt.data?.isAdmin && alt.data?.token) {
        res = alt;
      } else if (!alt.ok && alt.status !== 404) {
        res = alt;
      }
    }
    if (res.ok && res.data?.token) {
      this.setAdminToken(res.data.token);
    }
    return res;
  }

  async adminAuthRefresh(): Promise<boolean> {
    if (!this.adminToken) return false;
    const res = await this.requestJson<{ ok: boolean; token: string }>('/api/admin/auth/refresh', {
      method: 'POST',
      tokenType: 'admin'
    });
    if (res.ok && res.data?.token) {
      this.setAdminToken(res.data.token);
      return true;
    }
    return false;
  }

  async adminRequestEmailReset(email: string) {
    let res = await this.requestJson<{
      ok: boolean;
      message?: string;
      emailProviderMissing?: boolean;
    }>('/api/admin/auth/reset-request', {
      method: 'POST',
      tokenType: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    if (!res.ok && res.status === 404) {
      res = await this.requestJson<any>('/api/auth/admin-reset-request', {
        method: 'POST',
        tokenType: 'none',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
    }
    return res;
  }

  async adminConfirmEmailReset(payload: {
    email: string;
    code: string;
    newUsername: string;
    newPassword: string;
  }) {
    let res = await this.requestJson<{
      ok: boolean;
      token?: string;
      expiresAt?: string;
      adminProfile?: AdminProfile | null;
      message?: string;
    }>('/api/admin/auth/reset-confirm', {
      method: 'POST',
      tokenType: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok && res.status === 404) {
      res = await this.requestJson<any>('/api/auth/admin-reset-confirm', {
        method: 'POST',
        tokenType: 'none',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }
    if (res.ok && res.data?.token) {
      this.setAdminToken(res.data.token);
    }
    return res;
  }

  async adminAuthUpdateProfile(payload: {
    currentPassword: string;
    newUsername: string;
    newEmail?: string;
    newRecoveryEmail?: string;
    newNamaLengkap?: string;
    newPassword?: string;
  }) {
    const res = await this.requestJson<{
      ok: boolean;
      token?: string;
      expiresAt?: string;
      adminProfile?: AdminProfile | null;
      message?: string;
    }>('/api/admin/auth/profile', {
      method: 'PUT',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok && res.data?.token) {
      this.setAdminToken(res.data.token);
    }
    return res;
  }

  async adminAuthChangePassword(newPassword: string) {
    const res = await this.requestJson<{
      ok: boolean;
      token?: string;
      expiresAt?: string;
      message?: string;
    }>('/api/admin/auth/change-password', {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword })
    });
    if (res.ok && res.data?.token) {
      this.setAdminToken(res.data.token);
    }
    return res;
  }

  async adminGetDashboard() {
    return this.requestJson<{
      ok: boolean;
      data: AppStateData;
      storageMode?: ServerStorageMode;
      cloudPersistent?: boolean;
      provider?: string;
      storageTarget?: string;
      fallbackActive?: boolean;
      cloudFallbackReason?: string;
      label?: string;
      primaryDatabase?: string;
      cacheProvider?: string;
      cacheActive?: boolean;
      redisKeys?: RedisKeyDescriptor[];
      objectStorageBucket?: string;
      objectStorageFolders?: string[];
    }>(
      '/api/admin/dashboard',
      { method: 'GET', tokenType: 'admin' }
    );
  }

  async adminGetSecurityStatus() {
    return this.requestJson<{
      ok: boolean;
      security: {
        checkedAt: string;
        overallScore: number;
        overallGrade: 'KUAT' | 'CUKUP' | 'PERLU PERBAIKAN' | 'KRITIS';
        checks: Array<{
          id: string;
          category: string;
          title: string;
          status: 'PASS' | 'WARN' | 'FAIL';
          detail: string;
          recommendation: string;
        }>;
        metrics: {
          totalUsersCount: number;
          approvedUsersCount: number;
          pendingUsersCount: number;
          resetRequestedUsersCount: number;
          mustChangePassUsersCount: number;
          failedLogins24h: number;
          deniedActionsTotal: number;
          failedTotal: number;
          blockedNonAdminDeletes: number;
          unauthorizedAdminAttempts: number;
          auditLogCount: number;
          backupCount: number;
          lastBackupAt: string;
          hasDefaultAdminCredentials: boolean;
          envAdminPasscodeActive: boolean;
          sessionSecretEnvConfigured: boolean;
          recoveryEmailMasked: string;
          emailDeliveryConfigured: boolean;
          requireAdminApproval: boolean;
          enforceUniquePassword: boolean;
          enforceSingleServicePerUser: boolean;
          storageMode: ServerStorageMode;
          cloudPersistent: boolean;
          fallbackActive: boolean;
        };
        recentSecurityEvents: Array<{
          id: string;
          timestamp: string;
          actor: string;
          actorRole: string;
          action: string;
          targetDatabase: string;
          status: string;
          detail: string;
        }>;
      };
    }>('/api/admin/security-status', { method: 'GET', tokenType: 'admin' });
  }

  async adminUpdateSiteSettings(payload: {
    welcomeHeadline?: string;
    welcomeSubheadline?: string;
    mainBackground?: BackgroundConfig | null;
    officialLetterTemplates?: AdminLetterFormatTemplate[];
  }) {
    return this.requestJson('/api/admin/site-settings', {
      method: 'PUT',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  async adminUpdateQuota(databaseQuotaBytes: number) {
    return this.requestJson('/api/admin/quota', {
      method: 'PUT',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ databaseQuotaBytes })
    });
  }

  async adminCreateDatabase(payload: {
    code: string;
    name: string;
    module: string;
    description?: string;
    capacityLimitBytes: number;
    maxRecords: number;
    status: 'ACTIVE' | 'ARCHIVED';
    fields?: DatabaseFieldDef[];
  }) {
    return this.requestJson('/api/admin/databases', {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  async adminUpdateDatabase(
    code: string,
    updates: Partial<{
      name: string;
      module: string;
      description: string;
      capacityLimitBytes: number;
      maxRecords: number;
      status: 'ACTIVE' | 'ARCHIVED' | 'LOCKED';
    }>
  ) {
    return this.requestJson(`/api/admin/databases/${encodeURIComponent(code)}`, {
      method: 'PUT',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
  }

  async adminDeleteDatabase(code: string) {
    return this.requestJson(`/api/admin/databases/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      tokenType: 'admin'
    });
  }

  async adminCreateRecord(collection: string, record: any) {
    return this.requestJson(`/api/admin/records/${encodeURIComponent(collection)}`, {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
  }

  async adminUpdateRecord(collection: string, id: string, updates: any) {
    return this.requestJson(
      `/api/admin/records/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        tokenType: 'admin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      }
    );
  }

  async adminSoftDeleteRecord(collection: string, id: string) {
    return this.requestJson(
      `/api/admin/records/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        tokenType: 'admin'
      }
    );
  }

  async adminRestoreTrash(trashId: string) {
    return this.requestJson(`/api/admin/trash/${encodeURIComponent(trashId)}/restore`, {
      method: 'POST',
      tokenType: 'admin'
    });
  }

  async adminPurgeTrash(trashId: string) {
    return this.requestJson(`/api/admin/trash/${encodeURIComponent(trashId)}/purge`, {
      method: 'DELETE',
      tokenType: 'admin',
      headers: { 'X-Confirm-Purge': 'CONFIRM_PERMANENT_DELETE' }
    });
  }

  async adminCreateBackup(label?: string) {
    return this.requestJson('/api/admin/backups', {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label })
    });
  }

  async adminUpdateBackupSchedule(enabled: boolean, intervalHours: number) {
    return this.requestJson('/api/admin/backups/schedule', {
      method: 'PUT',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, intervalHours })
    });
  }

  async adminRestoreBackup(payload: { backupId?: string; uploadedSnapshot?: any }) {
    return this.requestJson('/api/admin/backups/restore', {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  async adminRunMigration(payload: {
    sourceName: string;
    targetCollection: string;
    records: any[];
    duplicateStrategy: 'SKIP' | 'OVERWRITE' | 'RENAME_ID';
    columnMapping?: Record<string, string>;
  }) {
    return this.requestJson<{ ok: boolean; report: MigrationReport; message: string }>('/api/admin/migrate', {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  async adminRollbackMigration(migrationId: string) {
    return this.requestJson('/api/admin/migrate/rollback', {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ migrationId })
    });
  }

  async adminApproveSubmission(submissionId: string) {
    return this.requestJson(`/api/admin/submissions/${encodeURIComponent(submissionId)}/approve`, {
      method: 'POST',
      tokenType: 'admin'
    });
  }

  async adminRejectSubmission(submissionId: string, reason?: string) {
    return this.requestJson(`/api/admin/submissions/${encodeURIComponent(submissionId)}/reject`, {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason })
    });
  }

  async adminUpdateSecurityRules(updates: Partial<AccessSecurityRules>) {
    return this.requestJson('/api/admin/users/rules', {
      method: 'PUT',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
  }

  async adminCreateUser(payload: {
    namaLengkap: string;
    username: string;
    role: RoleType;
    password: string;
    status?: UserAccountStatus;
    schoolIdentity?: UserSchoolIdentity;
  }) {
    return this.requestJson('/api/admin/users', {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  async adminUserAction(
    userId: string,
    action: 'approve' | 'reject' | 'reset-password' | 'set-password',
    password?: string
  ) {
    return this.requestJson(`/api/admin/users/${encodeURIComponent(userId)}/${action}`, {
      method: 'POST',
      tokenType: 'admin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(password !== undefined ? { password } : {})
    });
  }

  async deleteAccessUser(id: string): Promise<boolean> {
    const res = await this.requestJson(`/api/access-users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      tokenType: 'admin'
    });
    return res.ok;
  }

  async downloadServerBackup(): Promise<{ ok: boolean; error?: string }> {
    if (typeof window === 'undefined') return { ok: false };
    try {
      const res = await fetch(this.getApiUrl('/api/backup'), {
        headers: {
          Accept: 'application/json',
          ...this.getAuthHeader('admin')
        }
      });
      if (!res.ok) {
        return { ok: false, error: 'Hanya Admin terautentikasi yang dapat mengunduh cadangan database.' };
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-database-admin-siops-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal mengunduh cadangan dari server.' };
    }
  }

  async uploadStorageAttachment(payload: {
    folder: string;
    fileName: string;
    mimeType: string;
    dataUrl: string;
  }): Promise<ApiResponse<{
    ok: boolean;
    bucket: string;
    folder: string;
    objectPath: string;
    url: string;
    mimeType: string;
    bytes: number;
  }>> {
    return this.requestJson('/api/storage/upload', {
      method: 'POST',
      tokenType: 'auto',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      retries: 0,
      timeoutMs: 30000
    });
  }

  async deleteStorageAttachments(urls: string[]): Promise<ApiResponse<{
    ok: boolean;
    deleted: string[];
    skippedReferenced: string[];
    failed: string[];
  }>> {
    return this.requestJson('/api/storage/delete', {
      method: 'POST',
      tokenType: 'auto',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls }),
      retries: 0,
      timeoutMs: 12000
    });
  }

  async callGemini<T = any>(action: string, payload: unknown): Promise<ApiResponse<T>> {
    return this.requestJson<T>(`/api/gemini/${encodeURIComponent(action)}`, {
      method: 'POST',
      tokenType: 'auto',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
      retries: 0,
      timeoutMs: 25000
    });
  }
}

export const storageService = new StorageService();
