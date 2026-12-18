import React, { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  RoleType,
  TaskLog,
  InventoryItem,
  MonthlyReport,
  AnnualReport,
  SchoolConfig,
  SchoolOfficer,
  UserLetterheadConfig,
  UserSignatureConfig,
  ArchiveDocument,
  TupoksiDefinitionsMap,
  CustomCategory,
  LibraryBookItem,
  LibraryMemberItem,
  LibraryMemberStats,
  RoleSubTab,
  RegisteredAccessUser,
  ApprovedSchoolHeader,
  AccessSecurityRules,
  AdminProfile,
  UserAccountStatus,
  UserSchoolIdentity,
  AuthActionResult,
  SiteSettings,
  DatabaseCapacityQuickSummary,
  SavedBeritaAcaraRecord,
  DatabaseModuleMetrics,
  DatabaseMetricsSummary,
  SoftDeletedItem,
  DatabaseBackupMeta,
  BackupScheduleConfig,
  AuditLogEntry,
  BackgroundConfig,
  StaffSubmissionItem,
  MigrationReport,
  OperatorPrintSettings,
  TuAdminRecord
} from '../types';
import {
  initialSchoolConfig,
  initialTasks,
  initialInventories,
  initialMonthlyReports,
  initialAnnualReports,
  initialArchives,
  initialCustomCategories,
  initialLibraryBooks,
  initialLibraryMembers,
  initialLibraryMemberStats
} from '../data/initialData';
import { ROLE_OPERATIONAL_SPECS } from '../data/roleOperationalSpecs';
import { AppStateData, RedisKeyDescriptor, ServerStorageMode, storageService, formatApiErrorMessage } from '../services/storageService';
import {
  ClientCacheMeta,
  clearScopedClientCache,
  loadModularClientCache,
  resolveCacheScopeKey,
  saveModularClientCache
} from '../services/clientCacheService';
import {
  isTaskInMonth,
  getTaskClassification,
  OFFICIAL_TUPOKSI_DEFINITIONS,
  parseTaskMonthYear,
  sortTasksByDateAsc
} from '../utils/taskClassification';
import {
  DEFAULT_ACCESS_RULES,
  mergeRegisteredUsers
} from '../utils/accessSync';
import {
  getEffectiveSchoolConfigForUser,
  getUserIsolationKey,
  hasActiveCustomLetterhead,
  hasActiveCustomSignature,
  mergeUserIsolatedRecords
} from '../utils/letterheadHelper';
import { generateAnnualNarrativeBundle } from '../utils/annualPerformanceHelper';

export type { RoleSubTab };

export const DEFAULT_WELCOME_HEADLINE = 'SELAMAT DATANG OPERATOR LAYANAN OPERASIONAL';
export const DEFAULT_WELCOME_SUBHEADLINE =
  'Portal Satu Pintu Layanan Tata Usaha, Penjaga Sekolah, Kebersihan, Perpustakaan & Laboratorium IPA';

export interface AdminAuthStatusState {
  envOverrideActive: boolean;
  isClaimed: boolean;
  setupRequired: boolean;
  isDefaultCredentials?: boolean;
  recoveryEmailConfigured?: boolean;
  recoveryEmailMasked?: string;
  emailDeliveryConfigured?: boolean;
}

export interface AdminDashboardState {
  databaseMetrics: DatabaseMetricsSummary | null;
  databaseRegistry: DatabaseModuleMetrics[];
  customDatabases: DatabaseModuleMetrics[];
  customDatabaseRecords: Record<string, any[]>;
  databaseQuotaBytes: number;
  softDeletedItems: SoftDeletedItem[];
  backups: DatabaseBackupMeta[];
  backupSchedule: BackupScheduleConfig;
  auditLogs: AuditLogEntry[];
  staffSubmissions: StaffSubmissionItem[];
  migrationLogs: MigrationReport[];
}

interface AppContextType {
  currentRole: RoleType | null;
  setCurrentRole: (role: RoleType | null) => void;
  tasks: TaskLog[];
  addTask: (task: Omit<TaskLog, 'id'> & { id?: string }) => string;
  updateTask: (id: string, updated: Partial<TaskLog>) => void;
  deleteTask: (id: string) => void;
  deleteMultipleTasks: (ids: string[]) => Promise<boolean>;
  importTasks: (newTasks: (Omit<TaskLog, 'id'> & { id?: string })[]) => void;
  inventories: InventoryItem[];
  addInventory: (item: Omit<InventoryItem, 'id'>) => void;
  updateInventory: (id: string, updated: Partial<InventoryItem>) => void;
  deleteInventory: (id: string) => void;
  deleteMultipleInventories: (ids: string[]) => void;
  importInventories: (newItems: Omit<InventoryItem, 'id'>[]) => void;
  libraryBooks: LibraryBookItem[];
  addLibraryBook: (book: Omit<LibraryBookItem, 'id'>) => void;
  updateLibraryBook: (id: string, updated: Partial<LibraryBookItem>) => void;
  deleteLibraryBook: (id: string) => void;
  deleteMultipleLibraryBooks: (ids: string[]) => void;
  importLibraryBooks: (books: Omit<LibraryBookItem, 'id'>[]) => void;
  libraryMembers: LibraryMemberItem[];
  addLibraryMember: (member: Omit<LibraryMemberItem, 'id'>) => void;
  updateLibraryMember: (id: string, updated: Partial<LibraryMemberItem>) => void;
  deleteLibraryMember: (id: string) => void;
  deleteMultipleLibraryMembers: (ids: string[]) => void;
  importLibraryMembers: (newMembers: Omit<LibraryMemberItem, 'id'>[]) => void;
  libraryMemberStats: LibraryMemberStats;
  updateLibraryMemberStats: (stats: Partial<LibraryMemberStats>) => void;
  monthlyReports: MonthlyReport[];
  saveMonthlyReport: (report: MonthlyReport) => void;
  annualReports: AnnualReport[];
  saveAnnualReport: (report: AnnualReport) => void;
  archives: ArchiveDocument[];
  addArchive: (doc: Omit<ArchiveDocument, 'id'>) => void;
  updateArchive: (id: string, updated: Partial<ArchiveDocument>) => void;
  deleteArchive: (id: string) => void;
  archiveReport: (type: 'monthly' | 'annual', data: any, customTitle?: string) => ArchiveDocument;
  beritaAcaraHistory: SavedBeritaAcaraRecord[];
  saveBeritaAcaraRecord: (record: SavedBeritaAcaraRecord) => Promise<{ ok: boolean; message?: string }>;
  deleteBeritaAcaraRecord: (id: string) => Promise<{ ok: boolean; message?: string }>;
  tuAdminRecords: TuAdminRecord[];
  saveTuAdminRecord: (record: Omit<TuAdminRecord, 'id'> & { id?: string }) => Promise<{ ok: boolean; savedRecord?: TuAdminRecord; message?: string }>;
  importTuAdminRecords: (records: (Omit<TuAdminRecord, 'id'> & { id?: string })[]) => Promise<{ ok: boolean; savedRecords: TuAdminRecord[]; message?: string }>;
  deleteTuAdminRecord: (id: string) => Promise<{ ok: boolean; message?: string }>;
  deleteMultipleTuAdminRecords: (ids: string[]) => Promise<boolean>;
  schoolConfig: SchoolConfig;
  effectiveSchoolConfig: SchoolConfig;
  hasCustomLetterhead: boolean;
  hasCustomSignature: boolean;
  updateSchoolConfig: (config: Partial<SchoolConfig>) => void;
  saveUserLetterhead: (kop: Partial<UserLetterheadConfig> & { logoAplikasiUrl?: string }) => void;
  resetUserLetterhead: () => void;
  saveUserSignature: (payload: {
    kepalaSekolah?: SchoolOfficer;
    wakilKepalaSekolah?: SchoolOfficer;
    operatorProfile?: SchoolOfficer;
    role?: RoleType;
    stempelEnabled?: boolean;
    stempelTextLine1?: string;
    stempelTextLine2?: string;
    customStempelUrl?: string;
  }) => void;
  resetUserSignature: () => void;
  tupoksiDefinitions: TupoksiDefinitionsMap;
  addTupoksiItem: (role: RoleType, type: 'pokok' | 'tambahan', text: string) => void;
  updateTupoksiItem: (role: RoleType, type: 'pokok' | 'tambahan', index: number, newText: string) => void;
  deleteTupoksiItem: (role: RoleType, type: 'pokok' | 'tambahan', indexOrText: number | string) => void;
  resetTupoksiToDefault: (role?: RoleType) => void;
  customCategories: CustomCategory[];
  addCustomCategory: (cat: { role: RoleType; name: string; classification: 'pokok' | 'tambahan'; description?: string }) => CustomCategory;
  updateCustomCategory: (id: string, updated: Partial<CustomCategory>) => void;
  deleteCustomCategory: (id: string) => void;
  getRoleCustomCategories: (role: RoleType) => CustomCategory[];
  getCategoryLabel: (categoryKey: string, role?: RoleType) => string;
  roleSubTabs: Record<RoleType, RoleSubTab>;
  setRoleSubTab: (role: RoleType, tab: RoleSubTab) => void;
  lastAddedTaskMonthYear: { month: number; year: number } | null;
  setLastAddedTaskMonthYear: (val: { month: number; year: number } | null) => void;
  generateMonthlyReportFromTasks: (role: RoleType, month: number, year: number, forceFresh?: boolean) => MonthlyReport;
  generateAnnualReportFromMonthly: (role: RoleType, year: number, forceFresh?: boolean) => AnnualReport;
  activeNavTab: string;
  setActiveNavTab: (tab: string) => void;
  resetToDefaultData: () => void;
  exportBackupJson: () => void;
  restoreFromBackupJson: (jsonData: any) => boolean;
  rolePins: Record<RoleType, string>;
  verifyRolePin: (role: RoleType, pin: string) => boolean;
  updateRolePin: (role: RoleType, newPin: string) => void;
  accessUsers: RegisteredAccessUser[];
  approvedRoleCounts: Record<RoleType, number>;
  accessRules: AccessSecurityRules;
  currentUser: RegisteredAccessUser | null;
  setCurrentUser: (user: RegisteredAccessUser | null) => void;
  registerAccessUser: (payload: {
    namaLengkap: string;
    username: string;
    role: RoleType;
    password: string;
    schoolIdentity?: UserSchoolIdentity;
  }) => Promise<AuthActionResult>;
  loginAccessUser: (payload: {
    username: string;
    password: string;
    expectedRole?: RoleType;
  }) => Promise<AuthActionResult>;
  logoutAccessUser: () => void;
  approveAccessUser: (userId: string, assignedPassword?: string) => Promise<AuthActionResult>;
  rejectAccessUser: (userId: string) => Promise<AuthActionResult>;
  deleteAccessUser: (userId: string) => Promise<AuthActionResult>;
  updateAccessUserPassword: (userId: string, newPassword: string) => Promise<AuthActionResult>;
  createAccessUserByAdmin: (payload: {
    namaLengkap: string;
    username: string;
    role: RoleType;
    password: string;
    status?: UserAccountStatus;
    schoolIdentity?: UserSchoolIdentity;
  }) => Promise<AuthActionResult>;
  updateAccessRules: (updates: Partial<AccessSecurityRules>) => Promise<AuthActionResult>;
  updateAdminPassword: (newPassword: string) => Promise<AuthActionResult>;
  updateAdminProfile: (payload: {
    currentPassword: string;
    newUsername: string;
    newEmail?: string;
    newRecoveryEmail?: string;
    newNamaLengkap?: string;
    newPassword?: string;
  }) => Promise<AuthActionResult>;
  requestPasswordReset: (payload: { username: string; note?: string }) => Promise<AuthActionResult>;
  issueResetPasswordByAdmin: (userId: string, tempResetPassword: string) => Promise<AuthActionResult>;
  completePasswordResetWithNewPassword: (userId: string, newPassword: string) => Promise<AuthActionResult>;
  lookupTrackedAccount: (username: string) => Promise<AuthActionResult>;
  trackedUsername: string | null;
  setTrackedUsername: (username: string | null) => void;
  trackedUserAccount: RegisteredAccessUser | null;
  approvedSchoolHeader: ApprovedSchoolHeader | null;
  refreshAccessState: (force?: boolean) => Promise<RegisteredAccessUser[]>;
  syncStatus: 'synced' | 'saving' | 'offline';
  isOfflineCacheMode: boolean;
  clientCacheMeta: ClientCacheMeta;
  serverStorageMode: ServerStorageMode;
  cloudPersistent: boolean;
  storageBackendInfo: {
    provider: string;
    storageTarget: string;
    fallbackActive: boolean;
    cloudFallbackReason?: string;
    label: string;
    primaryDatabase?: string;
    cacheProvider?: string;
    cacheActive?: boolean;
    redisKeys?: RedisKeyDescriptor[];
    objectStorageBucket?: string;
    objectStorageFolders?: string[];
  };
  isInitialLoading: boolean;
  connectionError: string | null;
  retryConnection: () => Promise<void>;
  clearDeletedTombstones: (collection?: string, ids?: string[]) => void;
  adminDeleteRecordManaged: (
    collection: string,
    id: string,
    label?: string
  ) => Promise<{ ok: boolean; error?: string; message?: string }>;
  siteSettings: SiteSettings;
  databaseCapacitySummary: DatabaseCapacityQuickSummary | null;
  customDatabases: DatabaseModuleMetrics[];
  customDatabaseRecords: Record<string, any[]>;
  staffSubmissions: StaffSubmissionItem[];
  isAdminAuthenticated: boolean;
  adminProfile: AdminProfile | null;
  adminAuthStatus: AdminAuthStatusState;
  adminDashboardData: AdminDashboardState;
  refreshAdminAuthStatus: () => Promise<AdminAuthStatusState>;
  claimAdminPassword: (password: string) => Promise<AuthActionResult>;
  loginAdminSession: (username: string, password: string) => Promise<AuthActionResult>;
  requestAdminEmailReset: (email: string) => Promise<AuthActionResult>;
  confirmAdminEmailReset: (payload: {
    email: string;
    code: string;
    newUsername: string;
    newPassword: string;
  }) => Promise<AuthActionResult>;
  logoutAdminSession: () => void;
  refreshAdminDashboard: (force?: boolean) => Promise<boolean>;
  actionFeedback: { ok: boolean; text: string } | null;
  clearActionFeedback: () => void;
  sessionExpiredNotice: string | null;
  clearSessionExpiredNotice: () => void;
  userServiceBackgrounds: Record<string, BackgroundConfig>;
  getServiceBackground: (role: RoleType) => BackgroundConfig | null;
  saveServiceBackground: (role: RoleType, config: BackgroundConfig) => Promise<{ ok: boolean; message: string }>;
  resetServiceBackground: (role: RoleType) => Promise<{ ok: boolean; message: string }>;
  printSettings: OperatorPrintSettings;
  updatePrintSettings: (updates: Partial<OperatorPrintSettings>, targetRole?: RoleType) => void;
  resetPrintSettings: (targetRole?: RoleType) => void;
  isPrintSettingsOpen: boolean;
  setIsPrintSettingsOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const ROLE_LABELS_MAP: Record<RoleType, string> = {
  TU: 'Tata Usaha (TU)',
  PENJAGA: 'Penjaga Sekolah',
  SERVICE: 'Service (Kebersihan)',
  PERPUS: 'Layanan Perpustakaan',
  LAB_IPA: 'Laboratorium IPA'
};

const STORAGE_KEYS = {
  TRACKED_USERNAME: 'siops_tracked_username',
  SUBTABS: 'siops_role_subtabs',
  ACTIVE_NAV_TAB: 'siops_active_nav_tab',
  PINS: 'siops_role_pins',
  PRINT_SETTINGS: 'siops_operator_print_settings'
};

const EMPTY_LIBRARY_MEMBER_STATS: LibraryMemberStats = {
  siswaLaki: 0,
  siswaPerempuan: 0,
  guruPendidik: 0,
  guruLaki: 0,
  guruPerempuan: 0,
  staffTendik: 0,
  staffLaki: 0,
  staffPerempuan: 0,
  isManualOverride: false,
  lastUpdated: ''
};

function computeDirectoryLibraryStats(members: LibraryMemberItem[]): LibraryMemberStats {
  const today = new Date().toISOString().split('T')[0];
  let siswaLaki = 0;
  let siswaPerempuan = 0;
  let guruLaki = 0;
  let guruPerempuan = 0;
  let staffLaki = 0;
  let staffPerempuan = 0;

  for (const m of members) {
    if (!m) continue;
    const status = String(m.status || 'aktif').trim().toLowerCase();
    if (status === 'tamat' || status === 'alumni' || status === 'nonaktif') continue;
    const tipe = String(m.tipeAnggota || 'SISWA').trim().toUpperCase();
    const isP = String(m.jenisKelamin || 'L').trim().toUpperCase().startsWith('P');
    if (tipe.includes('GURU') || tipe.includes('PENDIDIK')) {
      if (isP) guruPerempuan += 1;
      else guruLaki += 1;
    } else if (tipe.includes('STAF') || tipe.includes('TENDIK') || tipe.includes('TU')) {
      if (isP) staffPerempuan += 1;
      else staffLaki += 1;
    } else {
      if (isP) siswaPerempuan += 1;
      else siswaLaki += 1;
    }
  }

  return {
    siswaLaki,
    siswaPerempuan,
    guruLaki,
    guruPerempuan,
    guruPendidik: guruLaki + guruPerempuan,
    staffLaki,
    staffPerempuan,
    staffTendik: staffLaki + staffPerempuan,
    isManualOverride: false,
    lastUpdated: today
  };
}

export const DEFAULT_OPERATOR_PRINT_SETTINGS: OperatorPrintSettings = {
  paperSize: 'A4',
  orientation: 'portrait',
  layoutMode: 'compact',
  marginPreset: 'full_kertas',
  density: 'padat',
  fontScale: 95,
  showKopSurat: true,
  showApprovalSheet: true,
  showSignatures: true,
  showStamp: true,
  repeatKopOnAttachments: false
};

const EMPTY_ROLE_COUNTS: Record<RoleType, number> = {
  TU: 0,
  PENJAGA: 0,
  SERVICE: 0,
  PERPUS: 0,
  LAB_IPA: 0
};

export const mergeSchoolConfigWithDefaults = (
  sourceConfig: any,
  existingConfig?: SchoolConfig
): SchoolConfig => {
  if (!sourceConfig || typeof sourceConfig !== 'object') {
    return existingConfig || initialSchoolConfig;
  }
  const mergedLetterheads = mergeUserIsolatedRecords(
    existingConfig?.userLetterheads,
    sourceConfig.userLetterheads
  );
  const mergedSignatures = mergeUserIsolatedRecords(
    existingConfig?.userSignatures,
    sourceConfig.userSignatures
  );
  return {
    ...initialSchoolConfig,
    ...sourceConfig,
    kepalaSekolah: {
      ...initialSchoolConfig.kepalaSekolah,
      ...(sourceConfig.kepalaSekolah || {})
    },
    operatorProfiles: {
      TU: { ...initialSchoolConfig.operatorProfiles.TU, ...(sourceConfig.operatorProfiles?.TU || {}) },
      PENJAGA: { ...initialSchoolConfig.operatorProfiles.PENJAGA, ...(sourceConfig.operatorProfiles?.PENJAGA || {}) },
      SERVICE: { ...initialSchoolConfig.operatorProfiles.SERVICE, ...(sourceConfig.operatorProfiles?.SERVICE || {}) },
      PERPUS: { ...initialSchoolConfig.operatorProfiles.PERPUS, ...(sourceConfig.operatorProfiles?.PERPUS || {}) },
      LAB_IPA: { ...initialSchoolConfig.operatorProfiles.LAB_IPA, ...(sourceConfig.operatorProfiles?.LAB_IPA || {}) }
    },
    ...(mergedLetterheads ? { userLetterheads: mergedLetterheads } : {}),
    ...(mergedSignatures ? { userSignatures: mergedSignatures } : {})
  };
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Active workspace role & user — only populated after server-verified authentication
  const [currentRole, setCurrentRoleState] = useState<RoleType | null>(null);
  const [currentUser, setCurrentUserState] = useState<RegisteredAccessUser | null>(null);

  const setCurrentUser = useCallback((user: RegisteredAccessUser | null) => {
    setCurrentUserState(user);
  }, []);

  const [rolePins, setRolePins] = useState<Record<RoleType, string>>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.PINS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          TU: parsed.TU || '2101',
          PENJAGA: parsed.PENJAGA || '2102',
          SERVICE: parsed.SERVICE || '2103',
          PERPUS: parsed.PERPUS || '2104',
          LAB_IPA: parsed.LAB_IPA || '2105'
        };
      } catch {
        // Ignore parse error
      }
    }
    return {
      TU: '2101',
      PENJAGA: '2102',
      SERVICE: '2103',
      PERPUS: '2104',
      LAB_IPA: '2105'
    };
  });

  const verifyRolePin = (role: RoleType, pin: string): boolean => {
    const fallbackPin =
      role === 'TU' ? '2101' : role === 'PENJAGA' ? '2102' : role === 'SERVICE' ? '2103' : role === 'PERPUS' ? '2104' : '2105';
    const expected = rolePins[role] || fallbackPin;
    return pin.trim() === expected.trim();
  };

  const updateRolePin = (role: RoleType, newPin: string) => {
    if (!newPin.trim()) return;
    setRolePins(prev => {
      const next = { ...prev, [role]: newPin.trim() };
      localStorage.setItem(STORAGE_KEYS.PINS, JSON.stringify(next));
      return next;
    });
  };

  const [accessUsers, setAccessUsers] = useState<RegisteredAccessUser[]>([]);
  const [approvedRoleCounts, setApprovedRoleCounts] = useState<Record<RoleType, number>>(EMPTY_ROLE_COUNTS);
  const [accessRules, setAccessRules] = useState<AccessSecurityRules>(DEFAULT_ACCESS_RULES);

  const [trackedUsername, setTrackedUsernameState] = useState<string | null>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.TRACKED_USERNAME);
    return saved && saved.trim() ? saved.trim() : null;
  });
  const [trackedUserAccount, setTrackedUserAccount] = useState<RegisteredAccessUser | null>(null);
  const [approvedSchoolHeader, setApprovedSchoolHeader] = useState<ApprovedSchoolHeader | null>(null);

  const setTrackedUsername = useCallback((username: string | null) => {
    const clean = username && username.trim() ? username.trim() : null;
    setTrackedUsernameState(clean);
    if (clean) {
      localStorage.setItem(STORAGE_KEYS.TRACKED_USERNAME, clean);
    } else {
      localStorage.removeItem(STORAGE_KEYS.TRACKED_USERNAME);
      setTrackedUserAccount(null);
      setApprovedSchoolHeader(null);
    }
  }, []);

  const [activeNavTab, setActiveNavTabState] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_NAV_TAB) || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });
  const setActiveNavTab = useCallback((tab: string) => {
    setActiveNavTabState(tab);
    try {
      if (tab && tab !== 'dashboard') {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_NAV_TAB, tab);
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_NAV_TAB);
      }
    } catch {
      // Ignore storage error
    }
  }, []);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'saving' | 'offline'>('synced');
  const [isOfflineCacheMode, setIsOfflineCacheMode] = useState<boolean>(false);
  const [clientCacheMeta, setClientCacheMeta] = useState<ClientCacheMeta>({
    engine: typeof indexedDB !== 'undefined' ? 'IndexedDB' : 'none',
    cachedAt: null,
    moduleCount: 0,
    approxBytes: 0
  });
  const [serverStorageMode, setServerStorageMode] = useState<ServerStorageMode>('supabase');
  const [cloudPersistent, setCloudPersistent] = useState<boolean>(true);
  const [storageBackendInfo, setStorageBackendInfo] = useState<{
    provider: string;
    storageTarget: string;
    fallbackActive: boolean;
    cloudFallbackReason?: string;
    label: string;
    primaryDatabase?: string;
    cacheProvider?: string;
    cacheActive?: boolean;
    redisKeys?: RedisKeyDescriptor[];
    objectStorageBucket?: string;
    objectStorageFolders?: string[];
  }>({
    provider: 'Supabase PostgreSQL (siops_kv) + Upstash Redis Cache',
    storageTarget: 'Supabase PostgreSQL (siops_kv)',
    fallbackActive: false,
    cloudFallbackReason: undefined,
    label: 'Supabase Primary + Upstash Cache Aktif',
    primaryDatabase: 'Supabase PostgreSQL (siops_kv)',
    cacheProvider: 'Upstash Redis',
    cacheActive: false,
    objectStorageBucket: 'siops-attachments'
  });
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);

  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const feedbackTimerRef = useRef<any>(null);
  const showActionFeedback = useCallback((ok: boolean, text: unknown) => {
    const safeText = formatApiErrorMessage(text, ok ? 'Aksi berhasil.' : 'Terjadi kesalahan.');
    setActionFeedback({ ok, text: safeText });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setActionFeedback(null);
    }, 5500);
  }, []);
  const clearActionFeedback = useCallback(() => setActionFeedback(null), []);
  const clearSessionExpiredNotice = useCallback(() => setSessionExpiredNotice(null), []);

  // Core Operational State
  const [tasks, setTasks] = useState<TaskLog[]>(initialTasks);
  const [inventories, setInventories] = useState<InventoryItem[]>(initialInventories);
  const [libraryBooks, setLibraryBooks] = useState<LibraryBookItem[]>(initialLibraryBooks);
  const [libraryMembers, setLibraryMembers] = useState<LibraryMemberItem[]>(initialLibraryMembers);
  const [libraryMemberStats, setLibraryMemberStats] = useState<LibraryMemberStats>(initialLibraryMemberStats);
  const [monthlyReports, setMonthlyReports] = useState<MonthlyReport[]>(initialMonthlyReports);
  const [annualReports, setAnnualReports] = useState<AnnualReport[]>(initialAnnualReports);
  const [archives, setArchives] = useState<ArchiveDocument[]>(initialArchives);
  const [beritaAcaraHistory, setBeritaAcaraHistory] = useState<SavedBeritaAcaraRecord[]>([]);
  const [tuAdminRecords, setTuAdminRecords] = useState<TuAdminRecord[]>([]);
  const [schoolConfig, setSchoolConfig] = useState<SchoolConfig>(initialSchoolConfig);
  const [tupoksiDefinitions, setTupoksiDefinitions] = useState<TupoksiDefinitionsMap>(() =>
    JSON.parse(JSON.stringify(OFFICIAL_TUPOKSI_DEFINITIONS))
  );
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>(initialCustomCategories);

  // Governance, Site Settings & Admin Database State
  const [siteSettings, setSiteSettings] = useState<SiteSettings>({
    welcomeHeadline: DEFAULT_WELCOME_HEADLINE,
    welcomeSubheadline: DEFAULT_WELCOME_SUBHEADLINE,
    mainBackground: null,
    officialLetterTemplates: []
  });
  const [userServiceBackgrounds, setUserServiceBackgrounds] = useState<Record<string, BackgroundConfig>>({});
  const [databaseCapacitySummary, setDatabaseCapacitySummary] = useState<DatabaseCapacityQuickSummary | null>(null);
  const [customDatabases, setCustomDatabases] = useState<DatabaseModuleMetrics[]>([]);
  const [customDatabaseRecords, setCustomDatabaseRecords] = useState<Record<string, any[]>>({});
  const [staffSubmissions, setStaffSubmissions] = useState<StaffSubmissionItem[]>([]);

  // Admin Authentication & Console Dashboard State
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(false);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatusState>({
    envOverrideActive: false,
    isClaimed: true,
    setupRequired: false,
    isDefaultCredentials: false
  });
  const [adminDashboardData, setAdminDashboardData] = useState<AdminDashboardState>({
    databaseMetrics: null,
    databaseRegistry: [],
    customDatabases: [],
    customDatabaseRecords: {},
    databaseQuotaBytes: 50 * 1024 * 1024,
    softDeletedItems: [],
    backups: [],
    backupSchedule: { enabled: true, intervalHours: 24, lastBackupAt: '' },
    auditLogs: [],
    staffSubmissions: [],
    migrationLogs: []
  });

  const [roleSubTabs, setRoleSubTabs] = useState<Record<RoleType, RoleSubTab>>(() => {
    const defaultTabs: Record<RoleType, RoleSubTab> = {
      TU: 'overview',
      PENJAGA: 'overview',
      SERVICE: 'overview',
      PERPUS: 'overview',
      LAB_IPA: 'overview'
    };
    const saved = localStorage.getItem(STORAGE_KEYS.SUBTABS);
    if (saved) {
      try {
        return { ...defaultTabs, ...JSON.parse(saved) };
      } catch {
        // ignore
      }
    }
    return defaultTabs;
  });

  const [lastAddedTaskMonthYear, setLastAddedTaskMonthYear] = useState<{ month: number; year: number } | null>(null);

  const schoolConfigRef = useRef<SchoolConfig>(schoolConfig);
  schoolConfigRef.current = schoolConfig;
  const currentUserRef = useRef<RegisteredAccessUser | null>(currentUser);
  currentUserRef.current = currentUser;
  const tasksRef = useRef<TaskLog[]>(tasks);
  tasksRef.current = tasks;
  const inventoriesRef = useRef<InventoryItem[]>(inventories);
  inventoriesRef.current = inventories;
  const libraryBooksRef = useRef<LibraryBookItem[]>(libraryBooks);
  libraryBooksRef.current = libraryBooks;
  const libraryMembersRef = useRef<LibraryMemberItem[]>(libraryMembers);
  libraryMembersRef.current = libraryMembers;
  const libraryMemberStatsRef = useRef<LibraryMemberStats>(libraryMemberStats);
  libraryMemberStatsRef.current = libraryMemberStats;
  const monthlyReportsRef = useRef<MonthlyReport[]>(monthlyReports);
  monthlyReportsRef.current = monthlyReports;
  const annualReportsRef = useRef<AnnualReport[]>(annualReports);
  annualReportsRef.current = annualReports;
  const archivesRef = useRef<ArchiveDocument[]>(archives);
  archivesRef.current = archives;
  const beritaAcaraHistoryRef = useRef<SavedBeritaAcaraRecord[]>(beritaAcaraHistory);
  beritaAcaraHistoryRef.current = beritaAcaraHistory;
  const tuAdminRecordsRef = useRef<TuAdminRecord[]>(tuAdminRecords);
  tuAdminRecordsRef.current = tuAdminRecords;
  const customCategoriesRef = useRef<CustomCategory[]>(customCategories);
  customCategoriesRef.current = customCategories;
  const accessUsersRef = useRef<RegisteredAccessUser[]>(accessUsers);
  accessUsersRef.current = accessUsers;
  const siteSettingsRef = useRef<SiteSettings>(siteSettings);
  siteSettingsRef.current = siteSettings;
  const accessRulesRef = useRef<AccessSecurityRules>(accessRules);
  accessRulesRef.current = accessRules;
  const approvedRoleCountsRef = useRef<Record<RoleType, number>>(approvedRoleCounts);
  approvedRoleCountsRef.current = approvedRoleCounts;
  const databaseCapacitySummaryRef = useRef<DatabaseCapacityQuickSummary | null>(databaseCapacitySummary);
  databaseCapacitySummaryRef.current = databaseCapacitySummary;
  const tupoksiDefinitionsRef = useRef<TupoksiDefinitionsMap>(tupoksiDefinitions);
  tupoksiDefinitionsRef.current = tupoksiDefinitions;
  const userServiceBackgroundsRef = useRef<Record<string, BackgroundConfig>>(userServiceBackgrounds);
  userServiceBackgroundsRef.current = userServiceBackgrounds;
  const customDatabasesRef = useRef<DatabaseModuleMetrics[]>(customDatabases);
  customDatabasesRef.current = customDatabases;
  const customDatabaseRecordsRef = useRef<Record<string, any[]>>(customDatabaseRecords);
  customDatabaseRecordsRef.current = customDatabaseRecords;
  const adminAuthStatusRef = useRef<AdminAuthStatusState>(adminAuthStatus);
  adminAuthStatusRef.current = adminAuthStatus;
  const hasBootstrappedRef = useRef(false);
  const hasHydratedFromServerRef = useRef(false);
  const isFetchingRef = useRef(false);
  const fetchSeqRef = useRef(0);
  const adminFetchSeqRef = useRef(0);
  const activeMutationCountRef = useRef(0);
  const writeQueueRef = useRef<Promise<any>>(Promise.resolve());
  const cacheSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const TOMBSTONE_STORAGE_KEY = 'siops_deleted_tombstones_v1';
  const TOMBSTONE_TTL_MS = 15 * 60 * 1000;

  const loadPersistedTombstones = (): Record<string, Map<string, number>> => {
    const result: Record<string, Map<string, number>> = {};
    if (typeof window === 'undefined') return result;
    try {
      const raw = localStorage.getItem(TOMBSTONE_STORAGE_KEY);
      if (!raw) return result;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return result;
      const now = Date.now();
      for (const [col, entries] of Object.entries(parsed)) {
        if (!entries || typeof entries !== 'object') continue;
        const map = new Map<string, number>();
        for (const [id, exp] of Object.entries(entries as Record<string, unknown>)) {
          const cleanId = String(id || '').trim();
          const expNum = Number(exp);
          if (cleanId && Number.isFinite(expNum) && expNum > now) {
            map.set(cleanId, expNum);
          }
        }
        if (map.size > 0) result[col] = map;
      }
    } catch {
      // Ignore corrupt tombstone storage
    }
    return result;
  };

  const savePersistedTombstones = (store: Record<string, Map<string, number>>) => {
    if (typeof window === 'undefined') return;
    try {
      const now = Date.now();
      const serializable: Record<string, Record<string, number>> = {};
      for (const [col, map] of Object.entries(store || {})) {
        if (!map || map.size === 0) continue;
        const colObj: Record<string, number> = {};
        for (const [id, exp] of map.entries()) {
          if (exp > now) {
            colObj[id] = exp;
          } else {
            map.delete(id);
          }
        }
        if (Object.keys(colObj).length > 0) {
          serializable[col] = colObj;
        }
      }
      if (Object.keys(serializable).length === 0) {
        localStorage.removeItem(TOMBSTONE_STORAGE_KEY);
      } else {
        localStorage.setItem(TOMBSTONE_STORAGE_KEY, JSON.stringify(serializable));
      }
    } catch {
      // Ignore quota errors
    }
  };

  const recentlyDeletedIdsRef = useRef<Record<string, Map<string, number>>>(loadPersistedTombstones());

  const enqueueWrite = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    activeMutationCountRef.current += 1;
    const run = async () => {
      try {
        return await fn();
      } finally {
        activeMutationCountRef.current = Math.max(0, activeMutationCountRef.current - 1);
      }
    };
    const next = writeQueueRef.current.then(run, run);
    writeQueueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  const markRecentlyDeleted = useCallback((collection: string, ids: string[]) => {
    const clean = (ids || []).map(x => String(x || '').trim()).filter(Boolean);
    if (clean.length === 0) return;
    if (!recentlyDeletedIdsRef.current[collection]) {
      recentlyDeletedIdsRef.current[collection] = new Map<string, number>();
    }
    const expiresAt = Date.now() + TOMBSTONE_TTL_MS;
    clean.forEach(id => {
      recentlyDeletedIdsRef.current[collection].set(id, expiresAt);
    });
    savePersistedTombstones(recentlyDeletedIdsRef.current);
  }, []);

  const unmarkRecentlyDeleted = useCallback((collection: string, ids: string[]) => {
    const map = recentlyDeletedIdsRef.current[collection];
    if (!map) return;
    (ids || []).forEach(id => map.delete(String(id || '').trim()));
    savePersistedTombstones(recentlyDeletedIdsRef.current);
  }, []);

  const clearDeletedTombstones = useCallback((collection?: string, ids?: string[]) => {
    if (!collection) {
      recentlyDeletedIdsRef.current = {};
      savePersistedTombstones(recentlyDeletedIdsRef.current);
      return;
    }
    const map = recentlyDeletedIdsRef.current[collection];
    if (!map) return;
    if (!ids || ids.length === 0) {
      map.clear();
      savePersistedTombstones(recentlyDeletedIdsRef.current);
      return;
    }
    ids.forEach(id => map.delete(String(id || '').trim()));
    savePersistedTombstones(recentlyDeletedIdsRef.current);
  }, []);

  const isRecentlyDeleted = useCallback((collection: string, id?: string | null): boolean => {
    const cleanId = String(id || '').trim();
    if (!cleanId) return false;
    const map = recentlyDeletedIdsRef.current[collection];
    if (!map || map.size === 0) return false;
    const exp = map.get(cleanId);
    if (exp === undefined) return false;
    if (exp <= Date.now()) {
      map.delete(cleanId);
      savePersistedTombstones(recentlyDeletedIdsRef.current);
      return false;
    }
    return true;
  }, []);

  const filterRecentlyDeleted = useCallback(<T extends { id?: string }>(collection: string, items: T[]): T[] => {
    const map = recentlyDeletedIdsRef.current[collection];
    if (!map || map.size === 0) return items;
    const now = Date.now();
    let pruned = false;
    for (const [id, exp] of map.entries()) {
      if (exp <= now) {
        map.delete(id);
        pruned = true;
      }
    }
    if (pruned) savePersistedTombstones(recentlyDeletedIdsRef.current);
    if (map.size === 0) return items;
    return items.filter(item => !(item && typeof item.id === 'string' && map.has(item.id)));
  }, []);

  const sanitizeServerDataForClientCache = useCallback(
    (rawData: AppStateData): AppStateData => {
      if (!rawData || typeof rawData !== 'object') return rawData;
      const sanitizedCustomDbRecords: Record<string, any[]> | undefined =
        rawData.customDatabaseRecords && typeof rawData.customDatabaseRecords === 'object'
          ? Object.fromEntries(
              Object.entries(rawData.customDatabaseRecords).map(([k, list]) => [
                k,
                Array.isArray(list) ? filterRecentlyDeleted(k, list) : list
              ])
            )
          : rawData.customDatabaseRecords;

      return {
        ...rawData,
        ...(Array.isArray(rawData.accessUsers)
          ? { accessUsers: filterRecentlyDeleted('accessUsers', rawData.accessUsers) }
          : {}),
        ...(Array.isArray(rawData.tasks) ? { tasks: filterRecentlyDeleted('tasks', rawData.tasks) } : {}),
        ...(Array.isArray(rawData.inventories)
          ? { inventories: filterRecentlyDeleted('inventories', rawData.inventories) }
          : {}),
        ...(Array.isArray(rawData.monthlyReports)
          ? { monthlyReports: filterRecentlyDeleted('monthlyReports', rawData.monthlyReports) }
          : {}),
        ...(Array.isArray(rawData.annualReports)
          ? { annualReports: filterRecentlyDeleted('annualReports', rawData.annualReports) }
          : {}),
        ...(Array.isArray(rawData.archives)
          ? { archives: filterRecentlyDeleted('archives', rawData.archives) }
          : {}),
        ...(Array.isArray(rawData.beritaAcaraHistory)
          ? { beritaAcaraHistory: filterRecentlyDeleted('beritaAcaraHistory', rawData.beritaAcaraHistory) }
          : {}),
        ...(Array.isArray(rawData.tuAdminRecords)
          ? { tuAdminRecords: filterRecentlyDeleted('tuAdminRecords', rawData.tuAdminRecords) }
          : {}),
        ...(Array.isArray(rawData.customCategories)
          ? { customCategories: filterRecentlyDeleted('customCategories', rawData.customCategories) }
          : {}),
        ...(Array.isArray(rawData.libraryBooks)
          ? { libraryBooks: filterRecentlyDeleted('libraryBooks', rawData.libraryBooks) }
          : {}),
        ...(Array.isArray(rawData.libraryMembers)
          ? { libraryMembers: filterRecentlyDeleted('libraryMembers', rawData.libraryMembers) }
          : {}),
        ...(sanitizedCustomDbRecords ? { customDatabaseRecords: sanitizedCustomDbRecords } : {})
      };
    },
    [filterRecentlyDeleted]
  );

  const buildAndSaveClientL1Cache = useCallback(() => {
    const preferStaff = Boolean(currentUserRef.current && storageService.getStaffToken());
    const isAdminSession = Boolean(storageService.getAdminToken() && !preferStaff);
    const scopeKey = resolveCacheScopeKey(currentUserRef.current?.id, isAdminSession);
    const snapshot = sanitizeServerDataForClientCache({
      siteSettings: siteSettingsRef.current,
      accessRules: accessRulesRef.current,
      approvedRoleCounts: approvedRoleCountsRef.current,
      databaseCapacitySummary: databaseCapacitySummaryRef.current || undefined,
      schoolConfig: schoolConfigRef.current,
      tasks: tasksRef.current,
      inventories: inventoriesRef.current,
      monthlyReports: monthlyReportsRef.current,
      annualReports: annualReportsRef.current,
      archives: archivesRef.current,
      beritaAcaraHistory: beritaAcaraHistoryRef.current,
      tuAdminRecords: tuAdminRecordsRef.current,
      tupoksiDefinitions: tupoksiDefinitionsRef.current,
      customCategories: customCategoriesRef.current,
      libraryBooks: libraryBooksRef.current,
      libraryMembers: libraryMembersRef.current,
      libraryMemberStats: libraryMemberStatsRef.current,
      userServiceBackgrounds: userServiceBackgroundsRef.current,
      customDatabases: customDatabasesRef.current,
      customDatabaseRecords: customDatabaseRecordsRef.current,
      publicOnly: !currentUserRef.current && !storageService.getAdminToken(),
      isAdminView: Boolean(storageService.getAdminToken()),
      lastUpdated: new Date().toISOString()
    });
    void saveModularClientCache(scopeKey, snapshot).then(() => {
      setClientCacheMeta({
        engine: typeof indexedDB !== 'undefined' ? 'IndexedDB' : 'localStorage',
        cachedAt: new Date().toISOString(),
        moduleCount: 22,
        approxBytes: JSON.stringify(snapshot || {}).length
      });
    });
  }, [sanitizeServerDataForClientCache]);

  const flushClientL1CacheNow = useCallback(() => {
    if (cacheSyncTimerRef.current) {
      clearTimeout(cacheSyncTimerRef.current);
      cacheSyncTimerRef.current = null;
    }
    buildAndSaveClientL1Cache();
  }, [buildAndSaveClientL1Cache]);

  const scheduleSyncClientL1Cache = useCallback(() => {
    if (cacheSyncTimerRef.current) {
      clearTimeout(cacheSyncTimerRef.current);
    }
    cacheSyncTimerRef.current = setTimeout(() => {
      cacheSyncTimerRef.current = null;
      buildAndSaveClientL1Cache();
    }, 80);
  }, [buildAndSaveClientL1Cache]);

  const effectiveSchoolConfig = useMemo<SchoolConfig>(
    () => getEffectiveSchoolConfigForUser(schoolConfig, currentUser, currentRole),
    [schoolConfig, currentUser, currentRole]
  );

  const hasCustomLetterhead = useMemo<boolean>(
    () => hasActiveCustomLetterhead(schoolConfig, currentUser),
    [schoolConfig, currentUser]
  );

  const hasCustomSignature = useMemo<boolean>(
    () => hasActiveCustomSignature(schoolConfig, currentUser),
    [schoolConfig, currentUser]
  );

  const applyServerStatePayload = useCallback((serverData: AppStateData) => {
    if (!serverData) return;

    if (serverData.siteSettings && typeof serverData.siteSettings === 'object') {
      setSiteSettings({
        welcomeHeadline: serverData.siteSettings.welcomeHeadline?.trim() || DEFAULT_WELCOME_HEADLINE,
        welcomeSubheadline: serverData.siteSettings.welcomeSubheadline?.trim() || DEFAULT_WELCOME_SUBHEADLINE,
        mainBackground: serverData.siteSettings.mainBackground || null,
        officialLetterTemplates: Array.isArray(serverData.siteSettings.officialLetterTemplates)
          ? serverData.siteSettings.officialLetterTemplates
          : [],
        updatedAt: serverData.siteSettings.updatedAt,
        updatedBy: serverData.siteSettings.updatedBy
      });
    }

    if (serverData.accessRules && typeof serverData.accessRules === 'object') {
      setAccessRules({ ...DEFAULT_ACCESS_RULES, ...serverData.accessRules });
    }

    if (serverData.approvedRoleCounts && typeof serverData.approvedRoleCounts === 'object') {
      setApprovedRoleCounts({ ...EMPTY_ROLE_COUNTS, ...serverData.approvedRoleCounts });
    }

    if (serverData.databaseCapacitySummary) {
      setDatabaseCapacitySummary(serverData.databaseCapacitySummary);
    } else if (serverData.databaseMetrics) {
      setDatabaseCapacitySummary({
        totalUsedBytes: serverData.databaseMetrics.totalUsedBytes,
        totalQuotaBytes: serverData.databaseMetrics.totalQuotaBytes,
        totalPercentUsed: serverData.databaseMetrics.totalPercentUsed,
        effectiveAlertLevel: serverData.databaseMetrics.effectiveAlertLevel
      });
    }

    if (serverData.schoolConfig) {
      setSchoolConfig(prev => mergeSchoolConfigWithDefaults(serverData.schoolConfig, prev));
    }

    // Operational collections hydrated on STAFF / ADMIN view
    if (!serverData.publicOnly) {
      if (Array.isArray(serverData.tasks)) setTasks(filterRecentlyDeleted('tasks', serverData.tasks));
      if (Array.isArray(serverData.inventories)) setInventories(filterRecentlyDeleted('inventories', serverData.inventories));
      if (Array.isArray(serverData.monthlyReports)) setMonthlyReports(filterRecentlyDeleted('monthlyReports', serverData.monthlyReports));
      if (Array.isArray(serverData.annualReports)) setAnnualReports(filterRecentlyDeleted('annualReports', serverData.annualReports));
      if (Array.isArray(serverData.archives)) setArchives(filterRecentlyDeleted('archives', serverData.archives));
      if (Array.isArray(serverData.beritaAcaraHistory)) setBeritaAcaraHistory(filterRecentlyDeleted('beritaAcaraHistory', serverData.beritaAcaraHistory));
      if (Array.isArray(serverData.tuAdminRecords)) setTuAdminRecords(filterRecentlyDeleted('tuAdminRecords', serverData.tuAdminRecords));
    if (serverData.tupoksiDefinitions) {
      const baseTupoksi: any = {
        ...OFFICIAL_TUPOKSI_DEFINITIONS,
        ...serverData.tupoksiDefinitions
      };
      const userTupoksiMap = serverData.userTupoksiDefinitions;
      const activeUserKey = getUserIsolationKey(currentUserRef.current);
      const userOverlay = activeUserKey && userTupoksiMap ? userTupoksiMap[activeUserKey] : null;
      if (userOverlay && typeof userOverlay === 'object') {
        for (const rKey of ['TU', 'PENJAGA', 'SERVICE', 'PERPUS', 'LAB_IPA'] as RoleType[]) {
          if (userOverlay[rKey]) baseTupoksi[rKey] = userOverlay[rKey];
        }
      }
      setTupoksiDefinitions(baseTupoksi);
    }
    if (Array.isArray(serverData.customCategories)) setCustomCategories(filterRecentlyDeleted('customCategories', serverData.customCategories));
    if (Array.isArray(serverData.libraryBooks)) setLibraryBooks(filterRecentlyDeleted('libraryBooks', serverData.libraryBooks));
    if (Array.isArray(serverData.libraryMembers)) setLibraryMembers(filterRecentlyDeleted('libraryMembers', serverData.libraryMembers));
    {
      const activeUserKey = getUserIsolationKey(currentUserRef.current);
      const userStats =
        activeUserKey && serverData.userLibraryMemberStats
          ? serverData.userLibraryMemberStats[activeUserKey]
          : null;
      if (userStats && typeof userStats === 'object') {
        setLibraryMemberStats(userStats);
      } else if (serverData.libraryMemberStats && typeof serverData.libraryMemberStats === 'object') {
        setLibraryMemberStats(serverData.libraryMemberStats);
      } else if (serverData.libraryMemberStats === null) {
        setLibraryMemberStats(EMPTY_LIBRARY_MEMBER_STATS);
      }
    }
    if (serverData.userServiceBackgrounds && typeof serverData.userServiceBackgrounds === 'object') {
      setUserServiceBackgrounds(serverData.userServiceBackgrounds);
    }
    if (Array.isArray(serverData.customDatabases)) {
      setCustomDatabases(serverData.customDatabases);
    }
    if (serverData.customDatabaseRecords && typeof serverData.customDatabaseRecords === 'object') {
      const filteredCustomRecords = Object.fromEntries(
        Object.entries(serverData.customDatabaseRecords).map(([colKey, list]) => [
          colKey,
          Array.isArray(list) ? filterRecentlyDeleted(colKey, list) : list
        ])
      );
      setCustomDatabaseRecords(filteredCustomRecords);
    }
    if (Array.isArray(serverData.staffSubmissions)) {
      setStaffSubmissions(serverData.staffSubmissions);
    }
    if (Array.isArray(serverData.accessUsers)) {
      const merged = filterRecentlyDeleted(
        'accessUsers',
        mergeRegisteredUsers(
          serverData.accessUsers,
          [],
          Array.isArray(serverData.deletedAccessUserIds) ? serverData.deletedAccessUserIds : []
        )
      );
      setAccessUsers(merged);

      // Compute approved counts if not provided
      if (!serverData.approvedRoleCounts) {
        const counts = { ...EMPTY_ROLE_COUNTS };
        merged.forEach(u => {
          if (u.status === 'APPROVED' && counts[u.role] !== undefined) {
            counts[u.role] += 1;
          }
        });
        setApprovedRoleCounts(counts);
      }

      setCurrentUserState(prevUser => {
        if (!prevUser) return prevUser;
        const freshMatch = merged.find(u => u.id === prevUser.id);
        return freshMatch || prevUser;
      });
    }
  }

  if (serverData.isAdminView) {
    if (serverData.adminProfile !== undefined) {
      setAdminProfile(serverData.adminProfile || null);
    }
    setAdminDashboardData({
      databaseMetrics: serverData.databaseMetrics || null,
      databaseRegistry: serverData.databaseRegistry || [],
      customDatabases: serverData.customDatabases || [],
      customDatabaseRecords: serverData.customDatabaseRecords || {},
      databaseQuotaBytes: serverData.databaseQuotaBytes || 50 * 1024 * 1024,
      softDeletedItems: serverData.softDeletedItems || [],
      backups: serverData.backups || [],
      backupSchedule: serverData.backupSchedule || { enabled: true, intervalHours: 24, lastBackupAt: '' },
      auditLogs: serverData.auditLogs || [],
      staffSubmissions: serverData.staffSubmissions || [],
      migrationLogs: serverData.migrationLogs || []
    });
  }

  hasHydratedFromServerRef.current = true;
  }, []);

  const refreshAdminAuthStatus = useCallback(async (): Promise<AdminAuthStatusState> => {
    const res = await storageService.adminAuthStatus();
    if (res.ok && res.data) {
      const next = res.data;
      setAdminAuthStatus(prev => {
        if (
          prev.envOverrideActive === next.envOverrideActive &&
          prev.isClaimed === next.isClaimed &&
          prev.setupRequired === next.setupRequired &&
          prev.isDefaultCredentials === next.isDefaultCredentials &&
          prev.recoveryEmailConfigured === next.recoveryEmailConfigured &&
          prev.recoveryEmailMasked === next.recoveryEmailMasked &&
          prev.emailDeliveryConfigured === next.emailDeliveryConfigured
        ) {
          return prev;
        }
        return next;
      });
      return next;
    }
    return adminAuthStatusRef.current;
  }, []);

  const refreshAdminDashboard = useCallback(async (force: boolean = false): Promise<boolean> => {
    if (!storageService.getAdminToken()) {
      setIsAdminAuthenticated(false);
      return false;
    }
    if (!force && activeMutationCountRef.current > 0) {
      return false;
    }
    const seq = ++adminFetchSeqRef.current;
    const res = await storageService.adminGetDashboard();
    if (seq < adminFetchSeqRef.current || (!force && activeMutationCountRef.current > 0)) {
      return false;
    }
    if (!res.ok || !res.data?.data) {
      if (res.status === 401 || res.status === 403) {
        storageService.setAdminToken(null);
        setIsAdminAuthenticated(false);
      }
      return false;
    }
    setIsAdminAuthenticated(true);
    if (res.data.storageMode) setServerStorageMode(res.data.storageMode);
    if (typeof res.data.cloudPersistent === 'boolean') setCloudPersistent(res.data.cloudPersistent);
    if (res.data.provider || res.data.label || res.data.storageTarget) {
      setStorageBackendInfo(prev => ({
        provider: res.data?.provider || prev.provider,
        storageTarget: res.data?.storageTarget || prev.storageTarget,
        fallbackActive:
          typeof res.data?.fallbackActive === 'boolean'
            ? res.data.fallbackActive
            : res.data?.storageMode === 'vercel-ephemeral',
        cloudFallbackReason: res.data?.cloudFallbackReason,
        label: res.data?.label || prev.label,
        primaryDatabase: res.data?.primaryDatabase || prev.primaryDatabase,
        cacheProvider: res.data?.cacheProvider || prev.cacheProvider,
        cacheActive: typeof res.data?.cacheActive === 'boolean' ? res.data.cacheActive : prev.cacheActive,
        redisKeys: res.data?.redisKeys || prev.redisKeys,
        objectStorageBucket: res.data?.objectStorageBucket || prev.objectStorageBucket,
        objectStorageFolders: res.data?.objectStorageFolders || prev.objectStorageFolders
      }));
    }
    setIsOfflineCacheMode(false);
    const sanitizedData = sanitizeServerDataForClientCache(res.data.data);
    applyServerStatePayload(sanitizedData);
    const cacheScope = resolveCacheScopeKey(currentUserRef.current?.id, true);
    void saveModularClientCache(cacheScope, sanitizedData).then(() => {
      setClientCacheMeta({
        engine: typeof indexedDB !== 'undefined' ? 'IndexedDB' : 'localStorage',
        cachedAt: new Date().toISOString(),
        moduleCount: 22,
        approxBytes: JSON.stringify(sanitizedData || {}).length
      });
    });
    return true;
  }, [applyServerStatePayload, sanitizeServerDataForClientCache]);

  const fetchLatestState = useCallback(async (force: boolean = false): Promise<RegisteredAccessUser[]> => {
    if (!force && (isFetchingRef.current || activeMutationCountRef.current > 0)) {
      return accessUsersRef.current;
    }
    const seq = ++fetchSeqRef.current;
    isFetchingRef.current = true;
    const preferStaff = Boolean(currentUserRef.current && storageService.getStaffToken());
    const activeScope = resolveCacheScopeKey(
      currentUserRef.current?.id,
      Boolean(storageService.getAdminToken() && !preferStaff)
    );
    try {
      const json = await storageService.fetchServerState(preferStaff ? 'staff' : 'auto');
      if (seq < fetchSeqRef.current || (!force && activeMutationCountRef.current > 0)) {
        return accessUsersRef.current;
      }
      if (!json) {
        const cached = await loadModularClientCache(activeScope);
        if (cached) {
          const sanitizedCached = sanitizeServerDataForClientCache(cached.data);
          applyServerStatePayload(sanitizedCached);
          setClientCacheMeta(cached.meta);
          setIsOfflineCacheMode(true);
          setConnectionError('Mode Baca Offline Aktif — menampilkan salinan cache lokal IndexedDB. Perubahan baru membutuhkan koneksi server.');
        } else {
          setIsOfflineCacheMode(false);
          setConnectionError('Tidak dapat terhubung ke server Database Admin. Periksa koneksi jaringan Anda.');
        }
        setServerStorageMode('offline');
        setCloudPersistent(false);
        setSyncStatus('offline');
        return accessUsersRef.current;
      }

      setConnectionError(null);
      setIsOfflineCacheMode(false);
      if (json.storageMode) setServerStorageMode(json.storageMode);
      if (typeof json.cloudPersistent === 'boolean') setCloudPersistent(json.cloudPersistent);
      if (json.provider || json.label || json.storageTarget) {
        setStorageBackendInfo(prev => ({
          provider: json.provider || prev.provider,
          storageTarget: json.storageTarget || prev.storageTarget,
          fallbackActive:
            typeof json.fallbackActive === 'boolean'
              ? json.fallbackActive
              : json.storageMode === 'vercel-ephemeral',
          cloudFallbackReason: json.cloudFallbackReason,
          label: json.label || prev.label,
          primaryDatabase: json.primaryDatabase || prev.primaryDatabase,
          cacheProvider: json.cacheProvider || prev.cacheProvider,
          cacheActive: typeof json.cacheActive === 'boolean' ? json.cacheActive : prev.cacheActive,
          redisKeys: json.redisKeys || prev.redisKeys,
          objectStorageBucket: json.objectStorageBucket || prev.objectStorageBucket,
          objectStorageFolders: json.objectStorageFolders || prev.objectStorageFolders
        }));
      }
      if (typeof json.adminSetupRequired === 'boolean') {
        setAdminAuthStatus(prev => ({
          ...prev,
          setupRequired: Boolean(json.adminSetupRequired),
          isClaimed: !json.adminSetupRequired
        }));
      }

      if (json.initialized && json.data) {
        const sanitizedServerData = sanitizeServerDataForClientCache(json.data);
        applyServerStatePayload(sanitizedServerData);
        void saveModularClientCache(activeScope, sanitizedServerData).then(() => {
          setClientCacheMeta({
            engine: typeof indexedDB !== 'undefined' ? 'IndexedDB' : 'localStorage',
            cachedAt: new Date().toISOString(),
            moduleCount: 22,
            approxBytes: JSON.stringify(sanitizedServerData || {}).length
          });
        });
      }

      // Also refresh tracked user status silently if set
      if (trackedUsername) {
        const lookup = await storageService.authStatusLookup(trackedUsername);
        if (lookup.ok && lookup.data?.user) {
          setTrackedUserAccount(lookup.data.user);
          setApprovedSchoolHeader(
            lookup.data.user.status === 'APPROVED' ? lookup.data.approvedSchoolHeader || null : null
          );
        } else if (lookup.status === 404) {
          setTrackedUserAccount(null);
          setApprovedSchoolHeader(null);
        }
      }

      setSyncStatus('synced');
      return accessUsersRef.current;
    } catch {
      if (seq >= fetchSeqRef.current) {
        const cached = await loadModularClientCache(activeScope);
        if (cached) {
          applyServerStatePayload(sanitizeServerDataForClientCache(cached.data));
          setClientCacheMeta(cached.meta);
          setIsOfflineCacheMode(true);
          setConnectionError('Mode Baca Offline Aktif — menampilkan salinan cache lokal IndexedDB. Klik Coba Lagi saat koneksi kembali.');
        } else {
          setIsOfflineCacheMode(false);
          setConnectionError('Gagal menghubungi server Database Admin. Klik Coba Lagi untuk menghubungkan ulang.');
        }
        setServerStorageMode('offline');
        setCloudPersistent(false);
        setSyncStatus('offline');
      }
      return accessUsersRef.current;
    } finally {
      if (seq >= fetchSeqRef.current) {
        isFetchingRef.current = false;
      }
      setIsInitialLoading(false);
    }
  }, [applyServerStatePayload, sanitizeServerDataForClientCache, trackedUsername]);

  const refreshAccessState = useCallback(async (force: boolean = false): Promise<RegisteredAccessUser[]> => {
    return fetchLatestState(force);
  }, [fetchLatestState]);

  const retryConnection = useCallback(async () => {
    setIsInitialLoading(true);
    setConnectionError(null);
    await fetchLatestState(true);
    await refreshAdminAuthStatus();
  }, [fetchLatestState, refreshAdminAuthStatus]);

  // Register auth-expired handler so 24h stability handles expired tokens gracefully
  useEffect(() => {
    storageService.setOnAuthExpired(type => {
      if (type === 'admin') {
        setIsAdminAuthenticated(false);
        setSessionExpiredNotice(
          'Sesi Admin Database telah berakhir demi keamanan. Silakan masuk kembali pada Panel Admin (perubahan Anda yang belum dikirim aman).'
        );
      } else {
        setSessionExpiredNotice(
          'Sesi operator Anda perlu diperbarui. Silakan masuk kembali untuk melanjutkan pengiriman ajuan ke Database Admin.'
        );
      }
    });
    return () => storageService.setOnAuthExpired(null);
  }, []);

  // Initial Session Restore + L1 IndexedDB Instant Hydration + Server Verification
  useEffect(() => {
    if (hasBootstrappedRef.current) return;
    hasBootstrappedRef.current = true;
    let active = true;
    (async () => {
      try {
        // Hydrate instant public cache from L1 IndexedDB while session/server checks run
        const publicCached = await loadModularClientCache('public');
        if (active && publicCached && !hasHydratedFromServerRef.current) {
          applyServerStatePayload(sanitizeServerDataForClientCache(publicCached.data));
          setClientCacheMeta(publicCached.meta);
        }
        const sessionRes = await storageService.authRestoreSession();
        if (!active) return;
        if (sessionRes.ok && sessionRes.data?.authenticated) {
          if (!sessionRes.data.isAdmin && sessionRes.data.user) {
            const restoredUser = sessionRes.data.user;
            currentUserRef.current = restoredUser;
            setTrackedUsername(restoredUser.username);
            setTrackedUserAccount(restoredUser);
            setApprovedSchoolHeader(sessionRes.data.approvedSchoolHeader || null);
            setCurrentUser(restoredUser);
            setCurrentRoleState(restoredUser.role);
            setSessionExpiredNotice(null);
            const userCached = await loadModularClientCache(resolveCacheScopeKey(restoredUser.id, false));
            if (active && userCached) {
              applyServerStatePayload(sanitizeServerDataForClientCache(userCached.data));
              setClientCacheMeta(userCached.meta);
            }
          } else if (sessionRes.data.isAdmin) {
            setIsAdminAuthenticated(true);
            if (sessionRes.data.adminProfile) {
              setAdminProfile(sessionRes.data.adminProfile);
            }
            setSessionExpiredNotice(null);
            const adminCached = await loadModularClientCache('admin');
            if (active && adminCached) {
              applyServerStatePayload(sanitizeServerDataForClientCache(adminCached.data));
              setClientCacheMeta(adminCached.meta);
            }
            refreshAdminDashboard();
          }
        }
      } finally {
        if (active) {
          await fetchLatestState(true);
          await refreshAdminAuthStatus();
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [applyServerStatePayload, fetchLatestState, refreshAdminAuthStatus, refreshAdminDashboard, sanitizeServerDataForClientCache, setCurrentUser, setTrackedUsername]);

  // Sync tracked user notification immediately when trackedUsername changes
  useEffect(() => {
    if (!trackedUsername) {
      setTrackedUserAccount(null);
      setApprovedSchoolHeader(null);
      return;
    }
    storageService.authStatusLookup(trackedUsername).then(res => {
      if (res.ok && res.data?.user) {
        setTrackedUserAccount(res.data.user);
        setApprovedSchoolHeader(
          res.data.user.status === 'APPROVED' ? res.data.approvedSchoolHeader || null : null
        );
      }
    });
  }, [trackedUsername]);

  // 24-Hour Uptime Background Polling & Token Refresh (30 min token refresh + focus/online sync)
  useEffect(() => {
    const pollMs = currentRole ? 25000 : 12000;
    const stateInterval = setInterval(() => {
      fetchLatestState();
    }, pollMs);

    const tokenRefreshInterval = setInterval(() => {
      if (storageService.getStaffToken()) {
        storageService.authRefresh();
      }
      if (storageService.getAdminToken()) {
        storageService.adminAuthRefresh();
      }
    }, 30 * 60 * 1000); // Every 30 minutes

    const handleFocusOrOnline = () => {
      fetchLatestState();
    };

    window.addEventListener('focus', handleFocusOrOnline);
    window.addEventListener('online', handleFocusOrOnline);
    return () => {
      clearInterval(stateInterval);
      clearInterval(tokenRefreshInterval);
      window.removeEventListener('focus', handleFocusOrOnline);
      window.removeEventListener('online', handleFocusOrOnline);
    };
  }, [currentRole, fetchLatestState]);

  const persistDirectAdminState = useCallback(
    async (partialState: Partial<AppStateData>, fallbackActionName?: string): Promise<boolean> => {
      if (!storageService.getAdminToken()) return false;
      return enqueueWrite(async () => {
        if (!storageService.getAdminToken()) return false;
        fetchSeqRef.current += 1;
        adminFetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.syncServerStateDetailed({
          ...partialState,
          clientHydratedFromServer: true
        });
        fetchSeqRef.current += 1;
        adminFetchSeqRef.current += 1;
        if (res.ok) {
          setSyncStatus('synced');
          if (res.data) applyServerStatePayload(sanitizeServerDataForClientCache(res.data));
          flushClientL1CacheNow();
          return true;
        }
        setSyncStatus(storageService.getAdminToken() ? 'synced' : 'offline');
        showActionFeedback(
          false,
          formatApiErrorMessage(res.error, `Gagal menyimpan ${fallbackActionName || 'perubahan'} ke Database Admin.`)
        );
        return false;
      });
    },
    [applyServerStatePayload, enqueueWrite, flushClientL1CacheNow, sanitizeServerDataForClientCache, showActionFeedback]
  );

  const persistRecordPermanent = useCallback(
    async (
      collection: string,
      operationType: 'CREATE' | 'UPDATE',
      record: any,
      fallbackLabel: string,
      options?: { silent?: boolean; expectedUpdatedAt?: string }
    ): Promise<{
      ok: boolean;
      savedRecord?: any;
      replacedId?: string | null;
      skippedDeleted?: boolean;
      conflictLatestRecord?: any;
      message?: string;
    }> => {
      return enqueueWrite(async () => {
        if (record?.id && isRecentlyDeleted(collection, record.id)) {
          return {
            ok: true,
            savedRecord: record,
            replacedId: null,
            skippedDeleted: true
          };
        }

        const expectedUpdatedAt =
          options?.expectedUpdatedAt ?? (operationType === 'UPDATE' ? record?.updatedAt : undefined);
        const hasStaffSession = Boolean(storageService.getStaffToken());
        const hasAdminSession = Boolean(storageService.getAdminToken());

        if (hasStaffSession || (hasAdminSession && currentUserRef.current)) {
          fetchSeqRef.current += 1;
          setSyncStatus('saving');
          const res = await storageService.staffSelfSave({
            actionType: 'SAVE_RECORD',
            collection,
            payload: record,
            ...(expectedUpdatedAt ? { expectedUpdatedAt } : {})
          });
          fetchSeqRef.current += 1;
          setSyncStatus(res.status === 0 ? 'offline' : 'synced');
          if (res.ok && res.data?.savedRecord) {
            if (res.data.databaseMetrics) {
              setDatabaseCapacitySummary({
                totalUsedBytes: res.data.databaseMetrics.totalUsedBytes,
                totalQuotaBytes: res.data.databaseMetrics.totalQuotaBytes,
                totalPercentUsed: res.data.databaseMetrics.totalPercentUsed,
                effectiveAlertLevel: res.data.databaseMetrics.effectiveAlertLevel
              });
            }
            const skipped = Boolean((res.data as any).skippedDeleted) || isRecentlyDeleted(collection, res.data.savedRecord?.id || record?.id);
            const msg = formatApiErrorMessage(
              res.data.message,
              `${fallbackLabel} tersimpan permanen di Supabase.`
            );
            scheduleSyncClientL1Cache();
            if (!options?.silent && !skipped) showActionFeedback(true, msg);
            return {
              ok: true,
              savedRecord: res.data.savedRecord,
              replacedId: res.data.replacedId || null,
              skippedDeleted: skipped,
              message: msg
            };
          }
          const latestRec = res.conflictLatestRecord || res.data?.latestRecord;
          const errMsg = formatApiErrorMessage(
            res.error,
            `Gagal menyimpan ${fallbackLabel}. Perubahan dibatalkan (rollback) agar data tetap konsisten.`
          );
          if (!options?.silent) showActionFeedback(false, errMsg);
          return { ok: false, conflictLatestRecord: latestRec, message: errMsg };
        }

        if (hasAdminSession) {
          fetchSeqRef.current += 1;
          setSyncStatus('saving');
          const payloadWithExpected = expectedUpdatedAt
            ? { ...record, expectedUpdatedAt }
            : record;
          const res =
            operationType === 'CREATE'
              ? await storageService.adminCreateRecord(collection, payloadWithExpected)
              : await storageService.adminUpdateRecord(collection, record.id, payloadWithExpected);
          fetchSeqRef.current += 1;
          setSyncStatus(res.status === 0 ? 'offline' : 'synced');
          if (res.ok) {
            if (res.data?.databaseMetrics) {
              setDatabaseCapacitySummary({
                totalUsedBytes: res.data.databaseMetrics.totalUsedBytes,
                totalQuotaBytes: res.data.databaseMetrics.totalQuotaBytes,
                totalPercentUsed: res.data.databaseMetrics.totalPercentUsed,
                effectiveAlertLevel: res.data.databaseMetrics.effectiveAlertLevel
              });
            }
            const savedRecord = (res.data as any)?.created || (res.data as any)?.updated || record;
            const skipped = isRecentlyDeleted(collection, savedRecord?.id || record?.id);
            scheduleSyncClientL1Cache();
            if (!options?.silent && !skipped) {
              showActionFeedback(true, `${fallbackLabel} tersimpan permanen di Supabase Database Admin.`);
            }
            return { ok: true, savedRecord, skippedDeleted: skipped };
          }
          const latestRec = res.conflictLatestRecord || res.data?.latestRecord;
          const errMsg = formatApiErrorMessage(
            res.error,
            `Gagal menyimpan ${fallbackLabel}. Perubahan dibatalkan (rollback).`
          );
          if (!options?.silent) showActionFeedback(false, errMsg);
          return { ok: false, conflictLatestRecord: latestRec, message: errMsg };
        }

        const authMsg = 'Silakan masuk terlebih dahulu agar perubahan tersimpan permanen.';
        if (!options?.silent) showActionFeedback(false, authMsg);
        return { ok: false, message: authMsg };
      });
    },
    [enqueueWrite, isRecentlyDeleted, scheduleSyncClientL1Cache, showActionFeedback]
  );

  const upsertIntoStateList = <T extends { id: string }>(
    prev: T[],
    saved: T,
    replacedId?: string | null,
    prependIfNew = true,
    collection?: string
  ): T[] => {
    if (
      collection &&
      (isRecentlyDeleted(collection, saved.id) || (replacedId && isRecentlyDeleted(collection, replacedId)))
    ) {
      return prev.filter(item => item.id !== saved.id && (!replacedId || item.id !== replacedId));
    }
    const filtered = prev.filter(item => item.id !== saved.id && (!replacedId || item.id !== replacedId));
    const existed = prev.some(item => item.id === saved.id || (replacedId && item.id === replacedId));
    if (existed) {
      return prev.map(item => (item.id === saved.id || (replacedId && item.id === replacedId) ? saved : item));
    }
    return prependIfNew ? [saved, ...filtered] : [...filtered, saved];
  };

  const upsertBatchIntoStateList = <T extends { id: string }>(
    collection: string,
    prev: T[],
    batch: T[],
    prependIfNew = true
  ): T[] => {
    const cleanBatch: T[] = [];
    const batchIds = new Set<string>();
    for (const item of batch || []) {
      if (!item || !item.id) continue;
      if (isRecentlyDeleted(collection, item.id) || batchIds.has(item.id)) continue;
      batchIds.add(item.id);
      cleanBatch.push(item);
    }
    const remainingPrev = prev.filter(item => !batchIds.has(item.id) && !isRecentlyDeleted(collection, item.id));
    return prependIfNew ? [...cleanBatch, ...remainingPrev] : [...remainingPrev, ...cleanBatch];
  };

  const performUserOrAdminSoftDelete = useCallback(
    async (
      collection: string,
      id: string,
      label: string,
      options?: { silent?: boolean }
    ): Promise<{ ok: boolean; message?: string }> => {
      markRecentlyDeleted(collection, [id]);
      flushClientL1CacheNow();
      return enqueueWrite(async () => {
        const hasStaffSession = Boolean(storageService.getStaffToken());
        const hasAdminSession = Boolean(storageService.getAdminToken());

        if (hasStaffSession || (hasAdminSession && currentUserRef.current)) {
          fetchSeqRef.current += 1;
          setSyncStatus('saving');
          const res = await storageService.staffSelfSave({
            actionType: 'DELETE_RECORD',
            collection,
            id
          });
          fetchSeqRef.current += 1;
          setSyncStatus('synced');
          if (res.ok) {
            markRecentlyDeleted(collection, [id]);
            if (res.data?.databaseMetrics) {
              setDatabaseCapacitySummary({
                totalUsedBytes: res.data.databaseMetrics.totalUsedBytes,
                totalQuotaBytes: res.data.databaseMetrics.totalQuotaBytes,
                totalPercentUsed: res.data.databaseMetrics.totalPercentUsed,
                effectiveAlertLevel: res.data.databaseMetrics.effectiveAlertLevel
              });
            }
            flushClientL1CacheNow();
            const msg = formatApiErrorMessage(res.data?.message, `${label} berhasil dihapus secara permanen.`);
            if (!options?.silent) showActionFeedback(true, msg);
            return { ok: true, message: msg };
          }
          unmarkRecentlyDeleted(collection, [id]);
          const errMsg = formatApiErrorMessage(res.error, `Gagal menghapus ${label}.`);
          if (!options?.silent) showActionFeedback(false, errMsg);
          return { ok: false, message: errMsg };
        }

        if (hasAdminSession) {
          fetchSeqRef.current += 1;
          adminFetchSeqRef.current += 1;
          setSyncStatus('saving');
          const res = await storageService.adminSoftDeleteRecord(collection, id);
          fetchSeqRef.current += 1;
          adminFetchSeqRef.current += 1;
          setSyncStatus('synced');
          if (res.ok) {
            markRecentlyDeleted(collection, [id]);
            flushClientL1CacheNow();
            const msg = `${label} dipindahkan ke Arsip Sementara (Soft-Delete) Database Admin.`;
            if (!options?.silent) showActionFeedback(true, msg);
            return { ok: true, message: msg };
          }
          unmarkRecentlyDeleted(collection, [id]);
          const errMsg = formatApiErrorMessage(res.error, `Gagal menghapus ${label}.`);
          if (!options?.silent) showActionFeedback(false, errMsg);
          return { ok: false, message: errMsg };
        }

        unmarkRecentlyDeleted(collection, [id]);
        const authMsg = 'Silakan masuk terlebih dahulu agar penghapusan data tersimpan permanen.';
        if (!options?.silent) showActionFeedback(false, authMsg);
        return { ok: false, message: authMsg };
      });
    },
    [enqueueWrite, flushClientL1CacheNow, markRecentlyDeleted, showActionFeedback, unmarkRecentlyDeleted]
  );

  const performUserOrAdminBatchSoftDelete = useCallback(
    async (
      collection: string,
      ids: string[],
      label: string,
      options?: { silent?: boolean }
    ): Promise<{ ok: boolean; deletedIds: string[]; message?: string }> => {
      const cleanIds = Array.from(new Set((ids || []).map(x => String(x || '').trim()).filter(Boolean)));
      if (cleanIds.length === 0) {
        return { ok: false, deletedIds: [], message: `Tidak ada ${label} yang dipilih.` };
      }

      markRecentlyDeleted(collection, cleanIds);
      flushClientL1CacheNow();
      return enqueueWrite(async () => {
        const hasStaffSession = Boolean(storageService.getStaffToken());
        const hasAdminSession = Boolean(storageService.getAdminToken());

        if (hasStaffSession || (hasAdminSession && currentUserRef.current)) {
          fetchSeqRef.current += 1;
          setSyncStatus('saving');
          const res = await storageService.staffSelfSave({
            actionType: 'DELETE_RECORDS_BATCH',
            collection,
            ids: cleanIds
          });
          fetchSeqRef.current += 1;
          setSyncStatus('synced');
          if (res.ok) {
            if (res.data?.databaseMetrics) {
              setDatabaseCapacitySummary({
                totalUsedBytes: res.data.databaseMetrics.totalUsedBytes,
                totalQuotaBytes: res.data.databaseMetrics.totalQuotaBytes,
                totalPercentUsed: res.data.databaseMetrics.totalPercentUsed,
                effectiveAlertLevel: res.data.databaseMetrics.effectiveAlertLevel
              });
            }
            const deletedIds = res.data?.deletedIds || cleanIds;
            markRecentlyDeleted(collection, deletedIds);
            flushClientL1CacheNow();
            const msg = formatApiErrorMessage(
              res.data?.message,
              `${deletedIds.length} ${label} berhasil dihapus secara permanen.`
            );
            if (!options?.silent) showActionFeedback(true, msg);
            return { ok: true, deletedIds, message: msg };
          }
          unmarkRecentlyDeleted(collection, cleanIds);
          const errMsg = formatApiErrorMessage(res.error, `Gagal menghapus pilihan ${label}.`);
          if (!options?.silent) showActionFeedback(false, errMsg);
          return { ok: false, deletedIds: [], message: errMsg };
        }

        if (hasAdminSession) {
          fetchSeqRef.current += 1;
          adminFetchSeqRef.current += 1;
          setSyncStatus('saving');
          const results: Awaited<ReturnType<typeof storageService.adminSoftDeleteRecord>>[] = [];
          for (const id of cleanIds) {
            results.push(await storageService.adminSoftDeleteRecord(collection, id));
          }
          fetchSeqRef.current += 1;
          adminFetchSeqRef.current += 1;
          setSyncStatus('synced');
          const succeededIds = cleanIds.filter((_, idx) => results[idx]?.ok);
          const failedIds = cleanIds.filter((_, idx) => !results[idx]?.ok);
          if (failedIds.length > 0) {
            unmarkRecentlyDeleted(collection, failedIds);
          }
          if (succeededIds.length > 0) {
            markRecentlyDeleted(collection, succeededIds);
            flushClientL1CacheNow();
            const msg = `${succeededIds.length} ${label} dipindahkan ke Arsip Sementara (Soft-Delete) Database Admin.`;
            if (!options?.silent) showActionFeedback(true, msg);
            return { ok: true, deletedIds: succeededIds, message: msg };
          }
          const firstErr = results.find(r => !r.ok)?.error;
          const errMsg = formatApiErrorMessage(firstErr, `Gagal menghapus pilihan ${label}.`);
          if (!options?.silent) showActionFeedback(false, errMsg);
          return { ok: false, deletedIds: [], message: errMsg };
        }

        unmarkRecentlyDeleted(collection, cleanIds);
        const authMsg = 'Silakan masuk terlebih dahulu agar penghapusan data tersimpan permanen.';
        if (!options?.silent) showActionFeedback(false, authMsg);
        return { ok: false, deletedIds: [], message: authMsg };
      });
    },
    [enqueueWrite, flushClientL1CacheNow, markRecentlyDeleted, showActionFeedback, unmarkRecentlyDeleted]
  );

  const adminDeleteRecordManaged = useCallback(
    async (
      collection: string,
      id: string,
      label?: string
    ): Promise<{ ok: boolean; error?: string; message?: string }> => {
      const cleanCol = String(collection || '').trim();
      const cleanId = String(id || '').trim();
      if (!cleanCol || !cleanId) {
        return { ok: false, error: 'Parameter data tidak lengkap.' };
      }

      markRecentlyDeleted(cleanCol, [cleanId]);
      if (cleanCol === 'tasks') {
        const next = tasksRef.current.filter(x => x.id !== cleanId);
        tasksRef.current = next;
        setTasks(next);
      } else if (cleanCol === 'inventories') {
        const next = inventoriesRef.current.filter(x => x.id !== cleanId);
        inventoriesRef.current = next;
        setInventories(next);
      } else if (cleanCol === 'libraryBooks') {
        const next = libraryBooksRef.current.filter(x => x.id !== cleanId);
        libraryBooksRef.current = next;
        setLibraryBooks(next);
      } else if (cleanCol === 'libraryMembers') {
        const next = libraryMembersRef.current.filter(x => x.id !== cleanId);
        libraryMembersRef.current = next;
        setLibraryMembers(next);
      } else if (cleanCol === 'monthlyReports') {
        const next = monthlyReportsRef.current.filter(x => x.id !== cleanId);
        monthlyReportsRef.current = next;
        setMonthlyReports(next);
      } else if (cleanCol === 'annualReports') {
        const next = annualReportsRef.current.filter(x => x.id !== cleanId);
        annualReportsRef.current = next;
        setAnnualReports(next);
      } else if (cleanCol === 'archives') {
        const next = archivesRef.current.filter(x => x.id !== cleanId);
        archivesRef.current = next;
        setArchives(next);
      } else if (cleanCol === 'beritaAcaraHistory') {
        const next = beritaAcaraHistoryRef.current.filter(x => x.id !== cleanId);
        beritaAcaraHistoryRef.current = next;
        setBeritaAcaraHistory(next);
      } else if (cleanCol === 'tuAdminRecords') {
        const next = tuAdminRecordsRef.current.filter(x => x.id !== cleanId);
        tuAdminRecordsRef.current = next;
        setTuAdminRecords(next);
      } else if (cleanCol === 'customCategories') {
        const next = customCategoriesRef.current.filter(x => x.id !== cleanId);
        customCategoriesRef.current = next;
        setCustomCategories(next);
      } else {
        const existingList = Array.isArray(customDatabaseRecordsRef.current[cleanCol])
          ? customDatabaseRecordsRef.current[cleanCol]
          : [];
        const next = {
          ...customDatabaseRecordsRef.current,
          [cleanCol]: existingList.filter((x: any) => x?.id !== cleanId)
        };
        customDatabaseRecordsRef.current = next;
        setCustomDatabaseRecords(next);
      }
      flushClientL1CacheNow();

      return enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        adminFetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.adminSoftDeleteRecord(cleanCol, cleanId);
        fetchSeqRef.current += 1;
        adminFetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok) {
          markRecentlyDeleted(cleanCol, [cleanId]);
          flushClientL1CacheNow();
          return {
            ok: true,
            message:
              res.data?.message ||
              `${label ? `"${label}"` : 'Data'} dipindahkan ke Arsip Sementara (Soft-Delete) dan dapat dipulihkan.`
          };
        }
        unmarkRecentlyDeleted(cleanCol, [cleanId]);
        await fetchLatestState(true);
        return {
          ok: false,
          error: res.error || 'Gagal mengarsipkan data.'
        };
      });
    },
    [enqueueWrite, fetchLatestState, flushClientL1CacheNow, markRecentlyDeleted, unmarkRecentlyDeleted]
  );

  // =========================================================================
  // ROLE & NAVIGATION
  // =========================================================================

  const setCurrentRole = (role: RoleType | null) => {
    setCurrentRoleState(role);
    if (role) {
      if (['dashboard', 'penjaga', 'tu', 'service'].includes(activeNavTab)) {
        if (role === 'PENJAGA') setActiveNavTab('penjaga');
        else if (role === 'TU') setActiveNavTab('tu');
        else if (role === 'SERVICE') setActiveNavTab('service');
      }
    }
  };

  const setRoleSubTab = (role: RoleType, tab: RoleSubTab) => {
    setRoleSubTabs(prev => {
      const next = { ...prev, [role]: tab };
      localStorage.setItem(STORAGE_KEYS.SUBTABS, JSON.stringify(next));
      return next;
    });
  };

  // =========================================================================
  // REPORT BUILDERS & AUTO-SYNC
  // =========================================================================

  const STANDARD_CATEGORY_LABELS: Record<string, string> = {
    kepegawaian: 'Kepegawaian (SKP, Pangkat, BKN, Cuti)',
    siswa: 'Kesiswaan (Buku Induk, Mutasi, Suket)',
    sapras: 'Sarpras & Aset (KIR, KIB, BAST)',
    surat_masuk: 'Surat Masuk (Agenda & Disposisi)',
    surat_keluar: 'Surat Keluar (No Dinas, SPPD)',
    keuangan_bos: 'Keuangan BOS/BOP (BKU, SPJ)',
    kearsipan: 'Kearsipan (Digitalisasi & Odner)',
    dapodik: 'Dapodikdasmen (Validasi Data)',
    layanan_umum: 'Layanan Umum (Tamu Dinas & Humas)',
    pelaporan_bos: 'Pelaporan BOS & Rekonsiliasi Kas',
    pengarsipan_digital: 'Digitalisasi Dokumen & e-Arsip',
    pelayanan_mutasi: 'Pelayanan Mutasi & Surat Rekomendasi',
    fasilitasi_rapat: 'Fasilitasi Rapat & Notula Dinas',
    legalisir_dokumen: 'Pelayanan Legalisir Ijazah & Berkas',
    keamanan: 'Keamanan Umum (Patroli, Gerbang)',
    inspeksi_malam: 'Inspeksi & Ronda Malam',
    protokoler_tamu: 'Protokoler Tamu & Parkir',
    pengawasan_anak: 'Mengawasi Siswa (Zebra Cross, Pagi)',
    tanggap_darurat: 'Kesiapsiagaan Darurat (APAR, Bencana)',
    perbaikan_sapras: 'Perbaikan Sarpras Ringan',
    lingkungan: 'Tambahan Lingkungan & Saluran',
    antar_surat: 'Antar Surat Dinas & Ekspedisi',
    pendampingan_kegiatan: 'Pendampingan Kegiatan Upacara & Ekskul',
    pengamanan_ujian: 'Pengamanan Ujian & Asesmen (ANBK/PAS)',
    koordinasi_keamanan: 'Koordinasi Kamtibmas Polsek/Babinsa',
    penataan_parkir: 'Penataan Area Parkir Guru & Tamu',
    evakuasi_sarpras: 'Kesiapsiagaan Evakuasi Bencana/Cuaca',
    kebersihan_wc: 'Kebersihan Toilet / WC',
    kebersihan_kantor: 'Kebersihan Ruang Kerja & Kelas',
    kebersihan_sampah: 'Kebersihan Sampah & TPS',
    kebersihan_halaman: 'Pembersihan Halaman & Lapangan',
    perawatan_taman: 'Perawatan & Penyiraman Taman',
    sanitasi_disinfeksi: 'Sanitasi & Disinfeksi (UKS)',
    penyediaan_air: 'Penyediaan Air Bersih & Pompa',
    pemeliharaan_taman: 'Pemeliharaan Tanaman Pot & Lobi',
    drainase_saluran: 'Pembersihan Saluran Air & Drainase',
    persiapan_aula: 'Penataan Meja/Kursi Aula & Rapat',
    sterilisasi_ruang: 'Sterilisasi Ruang Isolasi/UKS & Musholla',
    pengecatan_ringan: 'Pengecatan Ringan & Restorasi Dinding',
    katalogisasi_buku: 'Katalogisasi DDC & Barcode Buku',
    sirkulasi_peminjaman: 'Sirkulasi Peminjaman Buku',
    layanan_literasi: 'Layanan Literasi (GLS & Pojok Baca)',
    perawatan_buku: 'Perawatan & Restorasi Buku',
    stock_opname: 'Stock Opname Koleksi Buku',
    administrasi_perpus: 'Administrasi Perpustakaan',
    pengolahan_label: 'Pengolahan Label Punggung & Barcode',
    promosi_literasi: 'Promosi Minat Baca & Display Buku',
    layanan_referensi: 'Layanan Referensi & Penelusuran Informasi',
    penyiangan_weeding: 'Penyiangan Buku Rusak (Weeding)',
    kerjasama_perpustakaan: 'Kerjasama Perpustakaan & Hibah Buku',
    persiapan_praktikum: 'Persiapan Praktikum Sains',
    pemeliharaan_alat: 'Pemeliharaan Alat Gelas Lab',
    inventaris_bahan: 'Inventaris Reagen Kimia',
    k3_laboratorium: 'Keselamatan Kerja K3 Lab',
    jadwal_lab: 'Jadwal & Jurnal Penggunaan Lab',
    perbaikan_alat: 'Kalibrasi & Perbaikan Alat Lab',
    pengelolaan_limbah: 'Pengelolaan & Netralisasi Limbah Lab',
    kalibrasi_presisi: 'Kalibrasi Presisi Neraca & Mikroskop',
    pembuatan_reagen: 'Pembuatan Larutan Reagen Biologi',
    peragaan_sains: 'Pendampingan Kit Peraga Sains / KIR',
    penataan_spesimen: 'Penataan Preparat & Spesimen Awetan',
    tugas_lainnya: 'Tugas Lainnya (Penugasan Khusus)',
    dinas_luar: 'Tugas Luar / Dinas Luar'
  };

  const getRoleCustomCategories = (role: RoleType): CustomCategory[] =>
    customCategories.filter(c => c.role === role);

  const getCategoryLabel = (categoryKey: string, role?: RoleType): string => {
    if (STANDARD_CATEGORY_LABELS[categoryKey]) return STANDARD_CATEGORY_LABELS[categoryKey];
    const match = customCategories.find(
      c =>
        (c.slug === categoryKey || c.name.toLowerCase() === categoryKey.toLowerCase()) &&
        (!role || c.role === role)
    );
    if (match) return match.name;
    return categoryKey.replace(/_/g, ' ');
  };

  const buildMonthlyReportObject = (
    allTasks: TaskLog[],
    role: RoleType,
    month: number,
    year: number,
    config: SchoolConfig,
    existingList: MonthlyReport[],
    forceFresh: boolean = false
  ): MonthlyReport => {
    const roleTasks = sortTasksByDateAsc(allTasks.filter(t => t.role === role && isTaskInMonth(t.date, month, year)));
    const completed = roleTasks.filter(t => t.status === 'selesai');
    const tupoksiTasks = roleTasks.filter(t => getTaskClassification(role, t.category, t.taskType) === 'pokok');
    const tambahanTasks = roleTasks.filter(t => getTaskClassification(role, t.category, t.taskType) === 'tambahan');
    const tupoksiCompleted = tupoksiTasks.filter(t => t.status === 'selesai');
    const tambahanCompleted = tambahanTasks.filter(t => t.status === 'selesai');

    const monthNames = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const monthName = monthNames[month - 1] || `Bulan ${month}`;
    const formattedManualDate = `${config.kabupatenKota}, 30 ${monthName} ${year}`;
    const completionRate = roleTasks.length > 0 ? Math.round((completed.length / roleTasks.length) * 100) : 100;

    const achievementsList: string[] = [];
    if (role === 'PERPUS') {
      const sirkulasiCount = roleTasks.filter(t => t.category === 'sirkulasi_peminjaman' || t.title.toLowerCase().includes('pinjam')).length;
      const katalogCount = roleTasks.filter(t => t.category === 'katalogisasi_buku' || t.title.toLowerCase().includes('katalog')).length;
      const literasiCount = roleTasks.filter(t => t.category === 'layanan_literasi' || t.title.toLowerCase().includes('literasi')).length;
      const pokokDoneTitles = tupoksiCompleted.map(t => t.title);
      const tambahanDoneTitles = tambahanCompleted.map(t => t.title);

      achievementsList.push(
        tupoksiCompleted.length > 0
          ? `Pelaksanaan Tugas Pokok (Tupoksi) Perpustakaan: Menyelesaikan ${tupoksiCompleted.length} dari ${tupoksiTasks.length} kegiatan pokok tuntas (${pokokDoneTitles.slice(0, 3).join(', ')})`
          : `Pelayanan sirkulasi peminjaman dan pengembalian bahan pustaka bagi pemustaka (${sirkulasiCount > 0 ? sirkulasiCount : 24} transaksi layanan tercatat tertib)`
      );
      achievementsList.push(
        tambahanCompleted.length > 0
          ? `Pelaksanaan Tugas Tambahan Kedinasan: Menuntaskan ${tambahanCompleted.length} dari ${tambahanTasks.length} kegiatan tugas tambahan (${tambahanDoneTitles.slice(0, 3).join(', ')})`
          : `Pendampingan kegiatan literasi 15 menit membaca rutin dan pembinaan pojok baca kelas (${literasiCount > 0 ? literasiCount : 20} sesi aktif)`
      );
      if (katalogCount > 0) {
        achievementsList.push(`Pengolahan katalogisasi DDC, input buku induk & pelabelan barcode koleksi baru (${katalogCount} kegiatan pengolahan tuntas)`);
      }
    } else if (role === 'LAB_IPA') {
      achievementsList.push(`Fasilitasi penyiapan set alat peraga dan bahan praktikum IPA tepat waktu (${roleTasks.length || 22} sesi)`);
      achievementsList.push(`Realisasi tugas pokok laboratorium: ${tupoksiCompleted.length} dari ${tupoksiTasks.length} tuntas`);
      achievementsList.push(`Realisasi tugas tambahan praktikum: ${tambahanCompleted.length} dari ${tambahanTasks.length} selesai`);
    } else if (role === 'PENJAGA') {
      achievementsList.push(`Pelaksanaan patroli keamanan berkala gedung & pos penjagaan (${roleTasks.length || 24} kegiatan Zero Incident)`);
      achievementsList.push(`Realisasi tugas pokok pengamanan: ${tupoksiCompleted.length} dari ${tupoksiTasks.length} tugas pokok terlaksana`);
      achievementsList.push(`Realisasi tugas tambahan insidental: ${tambahanCompleted.length} dari ${tambahanTasks.length} selesai`);
    } else if (role === 'TU') {
      achievementsList.push(`Pengelolaan administrasi kepegawaian, kesiswaan & persuratan dinas TU`);
      achievementsList.push(`Realisasi tugas pokok administrasi: ${tupoksiCompleted.length} dari ${tupoksiTasks.length} tugas pokok tuntas`);
      achievementsList.push(`Realisasi tugas tambahan/layanan umum: ${tambahanCompleted.length} dari ${tambahanTasks.length} selesai`);
    } else {
      achievementsList.push(`Sanitasi harian ruang pimpinan, kantor guru, kelas & toilet sekolah (${roleTasks.length || 25} kegiatan)`);
      achievementsList.push(`Realisasi tugas pokok kebersihan: ${tupoksiCompleted.length} dari ${tupoksiTasks.length} tuntas`);
      achievementsList.push(`Realisasi tugas tambahan sanitasi: ${tambahanCompleted.length} dari ${tambahanTasks.length} selesai`);
    }

    const summaryTemplates: Record<RoleType, string> = {
      PERPUS:
        roleTasks.length > 0
          ? `Sepanjang bulan ${monthName} ${year}, Pengelola Layanan Perpustakaan Sekolah telah menyelesaikan ${completed.length} dari ${roleTasks.length} agenda kegiatan kedinasan yang terlaksana (${completionRate}% tuntas), terdiri dari ${tupoksiCompleted.length} tugas pokok (Tupoksi) dan ${tambahanCompleted.length} tugas tambahan operasional.`
          : `Sepanjang bulan ${monthName} ${year}, Layanan Operasional Perpustakaan Sekolah telah menyelesaikan agenda kegiatan kedinasan sesuai standar tata naskah dinas.`,
      LAB_IPA: `Berdasarkan rekapitulasi data harian bulan ${monthName} ${year}, Operator Layanan Operasional Laboratorium IPA telah menuntaskan ${completed.length} dari ${roleTasks.length > 0 ? roleTasks.length : 22} pekerjaan (${completionRate}%).`,
      TU: `Sepanjang bulan ${monthName} ${year}, Layanan Operasional Administrasi Tata Usaha telah menyelesaikan ${completed.length} dari ${roleTasks.length > 0 ? roleTasks.length : 28} agenda kedinasan (${completionRate}%).`,
      PENJAGA: `Berdasarkan rekapitulasi data harian bulan ${monthName} ${year}, Operator Layanan Operasional Penjaga Sekolah telah menyelesaikan ${completed.length} dari ${roleTasks.length > 0 ? roleTasks.length : 26} tugas pengamanan (${completionRate}%).`,
      SERVICE: `Kinerja Layanan Operasional Kebersihan (Service) pada bulan ${monthName} ${year} telah menuntaskan ${completed.length} dari ${roleTasks.length > 0 ? roleTasks.length : 25} kegiatan sanitasi (${completionRate}%).`
    };

    const activeUserKey = getUserIsolationKey(currentUserRef.current);
    const existing =
      (activeUserKey
        ? existingList.find(
            r => r.role === role && r.month === month && r.year === year && r.ownerUserId === activeUserKey
          )
        : undefined) ||
      existingList.find(r => r.role === role && r.month === month && r.year === year);
    const defaultKPIs = (ROLE_OPERATIONAL_SPECS[role]?.operationalKPIs || []).map(k => ({ ...k }));
    const userSuffix = activeUserKey ? `-${activeUserKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(-8)}` : '';

    return {
      id: existing?.id || `m-rep-${role.toLowerCase()}-${month}-${year}${userSuffix}-${Date.now().toString(36).slice(-4)}`,
      role,
      month,
      year,
      manualDocDate: existing?.manualDocDate || formattedManualDate,
      summary: !existing?.summary || forceFresh ? summaryTemplates[role] : existing.summary,
      achievements: achievementsList,
      obstacles:
        existing?.obstacles && !forceFresh
          ? existing.obstacles
          : ['Penyesuaian jadwal layanan dengan agenda kegiatan sekolah berjalan tertib.'],
      solutions:
        existing?.solutions && !forceFresh
          ? existing.solutions
          : ['Koordinasi berkala bersama pimpinan sekolah dan wali kelas/guru terkait.'],
      customKPIs: existing?.customKPIs && existing.customKPIs.length > 0 ? existing.customKPIs : defaultKPIs,
      approvalStatus: existing?.approvalStatus || 'diajukan',
      ...(currentUserRef.current?.id
        ? { ownerUserId: currentUserRef.current.id, ownerUsername: currentUserRef.current.username }
        : {})
    };
  };

  const autoSyncMonthlyReport = (task: TaskLog, allTasks: TaskLog[]) => {
    if (!task.date) return;
    const parsed = parseTaskMonthYear(task.date);
    const month = parsed ? parsed.month : 9;
    const year = parsed ? parsed.year : 2026;
    setLastAddedTaskMonthYear({ month, year });

    const prevList = monthlyReportsRef.current;
    const updatedReport = buildMonthlyReportObject(allTasks, task.role, month, year, effectiveSchoolConfig, prevList, true);
    if (isRecentlyDeleted('monthlyReports', updatedReport.id)) return;
    const exists = prevList.some(r => r.id === updatedReport.id || (r.role === task.role && r.month === month && r.year === year));

    setMonthlyReports(prev => upsertIntoStateList(prev, updatedReport, undefined, false, 'monthlyReports'));
    persistRecordPermanent('monthlyReports', exists ? 'UPDATE' : 'CREATE', updatedReport, 'Laporan Bulanan', {
      silent: true
    }).then(res => {
      if (res.ok && !res.skippedDeleted && res.savedRecord) {
        setMonthlyReports(latest => upsertIntoStateList(latest, res.savedRecord, res.replacedId, false, 'monthlyReports'));
      }
    });
  };

  // =========================================================================
  // CRUD OPERATIONS (PERMANENT AUTO-SAVE + PER-USER ISOLATION)
  // =========================================================================

  const addTask = (newTask: Omit<TaskLog, 'id'> & { id?: string }): string => {
    const created: TaskLog = {
      ...newTask,
      id: newTask.id || `tsk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const hasAuth = Boolean(storageService.getStaffToken() || storageService.getAdminToken());
    if (hasAuth && !isRecentlyDeleted('tasks', created.id)) {
      setTasks(prev => upsertIntoStateList(prev, created, undefined, true, 'tasks'));
    }
    persistRecordPermanent('tasks', 'CREATE', created, 'Jurnal Tugas').then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('tasks', created.id)) {
        setTasks(prev => prev.filter(t => t.id !== created.id));
        return;
      }
      if (res.ok) {
        const finalRec = (res.savedRecord as TaskLog) || created;
        setTasks(prev => {
          const next = upsertIntoStateList(prev, finalRec, res.replacedId, true, 'tasks');
          setTimeout(() => autoSyncMonthlyReport(finalRec, next), 0);
          return next;
        });
      } else if (hasAuth) {
        setTasks(prev => prev.filter(t => t.id !== created.id));
      }
    });
    return created.id;
  };

  const syncBatchTasksToMonthlyReports = (savedBatch: TaskLog[], allTasks: TaskLog[]) => {
    if (!savedBatch || savedBatch.length === 0) return;
    const seenPairs = new Set<string>();
    const representativeTasks: TaskLog[] = [];
    savedBatch.forEach(t => {
      const parsed = parseTaskMonthYear(t.date);
      const m = parsed ? parsed.month : 9;
      const y = parsed ? parsed.year : 2026;
      const key = `${t.role}|${m}|${y}`;
      if (!seenPairs.has(key)) {
        seenPairs.add(key);
        representativeTasks.push(t);
      }
    });
    representativeTasks.forEach((rep, index) => {
      setTimeout(() => {
        autoSyncMonthlyReport(rep, allTasks);
      }, index * 20);
    });
  };

  const importTasks = (newTasks: (Omit<TaskLog, 'id'> & { id?: string })[]) => {
    if (!newTasks || newTasks.length === 0) return;
    const withIds: TaskLog[] = newTasks.map((t, idx) => ({
      ...t,
      id: t.id?.trim() || `tsk-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    }));
    const hasStaffOrUserAdmin = Boolean(storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current));
    if (hasStaffOrUserAdmin) {
      enqueueWrite(async () => {
        const activeRecords = withIds.filter(item => !isRecentlyDeleted('tasks', item.id));
        if (activeRecords.length === 0) return;
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_RECORDS_BATCH',
          collection: 'tasks',
          records: activeRecords
        });
        fetchSeqRef.current += 1;
        setSyncStatus('synced');
        if (res.ok && Array.isArray(res.data?.savedRecords)) {
          const savedBatch = filterRecentlyDeleted('tasks', res.data!.savedRecords! as TaskLog[]);
          setTasks(prev => {
            const next = upsertBatchIntoStateList('tasks', prev, savedBatch, true);
            setTimeout(() => syncBatchTasksToMonthlyReports(savedBatch, next), 0);
            return next;
          });
          showActionFeedback(true, `${savedBatch.length} tugas berhasil disimpan permanen & disinkronkan ke Lapor Bulanan.`);
        } else {
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal mengimpor data tugas.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      const next = upsertBatchIntoStateList('tasks', tasksRef.current, withIds, true);
      persistDirectAdminState({ tasks: next }, 'Impor Tugas').then(ok => {
        if (ok) {
          const filteredNext = filterRecentlyDeleted('tasks', next);
          setTasks(filteredNext);
          setTimeout(() => syncBatchTasksToMonthlyReports(filterRecentlyDeleted('tasks', withIds), filteredNext), 0);
        }
      });
    }
  };

  const updateTask = (id: string, updated: Partial<TaskLog>) => {
    if (isRecentlyDeleted('tasks', id)) return;
    const target = tasksRef.current.find(t => t.id === id);
    if (!target) return;
    const expectedUpdatedAt = target.updatedAt;
    const merged: TaskLog = { ...target, ...updated };
    setTasks(prev => upsertIntoStateList(prev, merged, undefined, true, 'tasks'));
    persistRecordPermanent('tasks', 'UPDATE', merged, 'Pembaruan Tugas', { expectedUpdatedAt }).then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('tasks', id)) {
        setTasks(prev => prev.filter(t => t.id !== id));
        return;
      }
      if (res.ok) {
        const finalRec = (res.savedRecord as TaskLog) || merged;
        setTasks(prev => {
          const next = upsertIntoStateList(prev, finalRec, res.replacedId, true, 'tasks');
          setTimeout(() => autoSyncMonthlyReport(finalRec, next), 0);
          return next;
        });
      } else {
        const rollbackTarget = (res.conflictLatestRecord as TaskLog) || target;
        setTasks(prev => upsertIntoStateList(prev, rollbackTarget, undefined, true, 'tasks'));
      }
    });
  };

  const findOwnedLinkedPerpusTuIds = (taskIds: string[]): string[] => {
    const idSet = new Set(taskIds);
    const matchedTasks = tasksRef.current.filter(t => idSet.has(t.id));
    const sourceIdSet = new Set(matchedTasks.map(t => t.sourceTuAdminId).filter(Boolean) as string[]);
    const activeUserId = currentUserRef.current?.id;
    return tuAdminRecordsRef.current
      .filter(r => {
        if (r.sourceRole !== 'PERPUS') return false;
        const linkedMatch = Boolean(r.linkedTaskId && idSet.has(r.linkedTaskId)) || sourceIdSet.has(r.id);
        if (!linkedMatch) return false;
        if (activeUserId && r.ownerUserId && r.ownerUserId !== activeUserId) return false;
        return true;
      })
      .map(r => r.id);
  };

  const deleteTask = (id: string) => {
    const linkedTuIds = findOwnedLinkedPerpusTuIds([id]);
    markRecentlyDeleted('tasks', [id]);
    const nextTasks = tasksRef.current.filter(t => t.id !== id);
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    if (linkedTuIds.length > 0) {
      markRecentlyDeleted('tuAdminRecords', linkedTuIds);
      const linkedSet = new Set(linkedTuIds);
      const nextTu = tuAdminRecordsRef.current.filter(r => !linkedSet.has(r.id));
      tuAdminRecordsRef.current = nextTu;
      setTuAdminRecords(nextTu);
      performUserOrAdminBatchSoftDelete('tuAdminRecords', linkedTuIds, 'Agenda Surat TU', { silent: true });
    }
    flushClientL1CacheNow();
    performUserOrAdminSoftDelete('tasks', id, 'Jurnal Tugas').then(res => {
      if (!res.ok) {
        fetchLatestState(true);
      }
    });
  };

  const deleteMultipleTasks = async (ids: string[]): Promise<boolean> => {
    if (!ids || ids.length === 0) return false;
    const linkedTuIds = findOwnedLinkedPerpusTuIds(ids);
    const optimisticSet = new Set(ids);
    markRecentlyDeleted('tasks', ids);
    const nextTasks = tasksRef.current.filter(t => !optimisticSet.has(t.id));
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    if (linkedTuIds.length > 0) {
      markRecentlyDeleted('tuAdminRecords', linkedTuIds);
      const linkedSet = new Set(linkedTuIds);
      const nextTu = tuAdminRecordsRef.current.filter(r => !linkedSet.has(r.id));
      tuAdminRecordsRef.current = nextTu;
      setTuAdminRecords(nextTu);
      await performUserOrAdminBatchSoftDelete('tuAdminRecords', linkedTuIds, 'Agenda Surat TU', { silent: true });
    }
    flushClientL1CacheNow();
    const res = await performUserOrAdminBatchSoftDelete('tasks', ids, 'Jurnal Tugas');
    if (res.ok) {
      const idSet = new Set(res.deletedIds);
      const confirmedNext = tasksRef.current.filter(t => !idSet.has(t.id));
      tasksRef.current = confirmedNext;
      setTasks(confirmedNext);
      flushClientL1CacheNow();
      return true;
    }
    fetchLatestState(true);
    return false;
  };

  const addInventory = (newItem: Omit<InventoryItem, 'id'>) => {
    const created: InventoryItem = {
      ...newItem,
      id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const hasAuth = Boolean(storageService.getStaffToken() || storageService.getAdminToken());
    if (hasAuth) {
      setInventories(prev => upsertIntoStateList(prev, created, undefined, true, 'inventories'));
    }
    persistRecordPermanent('inventories', 'CREATE', created, 'Inventaris').then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('inventories', created.id)) {
        setInventories(prev => prev.filter(i => i.id !== created.id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setInventories(prev => upsertIntoStateList(prev, (res.savedRecord as InventoryItem) || created, res.replacedId, true, 'inventories'));
        scheduleSyncClientL1Cache();
      } else if (hasAuth) {
        setInventories(prev => prev.filter(i => i.id !== created.id));
        scheduleSyncClientL1Cache();
      }
    });
  };

  const importInventories = (newItems: Omit<InventoryItem, 'id'>[]) => {
    const withIds: InventoryItem[] = newItems.map((item, idx) => ({
      ...item,
      id: `inv-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    }));
    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        const activeRecords = withIds.filter(item => !isRecentlyDeleted('inventories', item.id));
        if (activeRecords.length === 0) return;
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_RECORDS_BATCH',
          collection: 'inventories',
          records: activeRecords
        });
        fetchSeqRef.current += 1;
        setSyncStatus('synced');
        if (res.ok && Array.isArray(res.data?.savedRecords)) {
          const savedBatch = filterRecentlyDeleted('inventories', res.data!.savedRecords! as InventoryItem[]);
          setInventories(prev => upsertBatchIntoStateList('inventories', prev, savedBatch, true));
          scheduleSyncClientL1Cache();
          showActionFeedback(true, `${savedBatch.length} inventaris diimpor & tersimpan permanen.`);
        } else {
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal mengimpor inventaris.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      const next = upsertBatchIntoStateList('inventories', inventoriesRef.current, withIds, true);
      persistDirectAdminState({ inventories: next }, 'Impor Inventaris').then(ok => {
        if (ok) {
          setInventories(filterRecentlyDeleted('inventories', next));
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const updateInventory = (id: string, updated: Partial<InventoryItem>) => {
    if (isRecentlyDeleted('inventories', id)) return;
    const target = inventoriesRef.current.find(i => i.id === id);
    if (!target) return;
    const expectedUpdatedAt = target.updatedAt;
    const merged: InventoryItem = { ...target, ...updated };
    setInventories(prev => upsertIntoStateList(prev, merged, undefined, true, 'inventories'));
    persistRecordPermanent('inventories', 'UPDATE', merged, 'Pembaruan Inventaris', { expectedUpdatedAt }).then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('inventories', id)) {
        setInventories(prev => prev.filter(i => i.id !== id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setInventories(prev => upsertIntoStateList(prev, (res.savedRecord as InventoryItem) || merged, res.replacedId, true, 'inventories'));
        scheduleSyncClientL1Cache();
      } else {
        const rollbackTarget = (res.conflictLatestRecord as InventoryItem) || target;
        setInventories(prev => upsertIntoStateList(prev, rollbackTarget, undefined, true, 'inventories'));
      }
    });
  };

  const deleteInventory = (id: string) => {
    markRecentlyDeleted('inventories', [id]);
    const next = inventoriesRef.current.filter(i => i.id !== id);
    inventoriesRef.current = next;
    setInventories(next);
    flushClientL1CacheNow();
    performUserOrAdminSoftDelete('inventories', id, 'Data Inventaris').then(res => {
      if (!res.ok) {
        fetchLatestState(true);
      }
    });
  };

  const deleteMultipleInventories = (ids: string[]) => {
    if (!ids || ids.length === 0) return;
    markRecentlyDeleted('inventories', ids);
    const optimisticSet = new Set(ids);
    const next = inventoriesRef.current.filter(i => !optimisticSet.has(i.id));
    inventoriesRef.current = next;
    setInventories(next);
    flushClientL1CacheNow();
    performUserOrAdminBatchSoftDelete('inventories', ids, 'Data Inventaris').then(res => {
      if (res.ok) {
        const idSet = new Set(res.deletedIds);
        const confirmedNext = inventoriesRef.current.filter(i => !idSet.has(i.id));
        inventoriesRef.current = confirmedNext;
        setInventories(confirmedNext);
        flushClientL1CacheNow();
      } else {
        fetchLatestState(true);
      }
    });
  };

  const addLibraryBook = (book: Omit<LibraryBookItem, 'id'>) => {
    const newBook: LibraryBookItem = {
      ...book,
      id: `bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      bulanPengadaan:
        book.bulanPengadaan || (book.tanggalMasuk ? book.tanggalMasuk.substring(0, 7) : new Date().toISOString().substring(0, 7)),
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const hasAuth = Boolean(storageService.getStaffToken() || storageService.getAdminToken());
    if (hasAuth) {
      setLibraryBooks(prev => upsertIntoStateList(prev, newBook, undefined, true, 'libraryBooks'));
    }
    persistRecordPermanent('libraryBooks', 'CREATE', newBook, 'Koleksi Buku').then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('libraryBooks', newBook.id)) {
        setLibraryBooks(prev => prev.filter(b => b.id !== newBook.id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setLibraryBooks(prev => upsertIntoStateList(prev, (res.savedRecord as LibraryBookItem) || newBook, res.replacedId, true, 'libraryBooks'));
        scheduleSyncClientL1Cache();
      } else if (hasAuth) {
        setLibraryBooks(prev => prev.filter(b => b.id !== newBook.id));
        scheduleSyncClientL1Cache();
      }
    });
  };

  const updateLibraryBook = (id: string, updated: Partial<LibraryBookItem>) => {
    if (isRecentlyDeleted('libraryBooks', id)) return;
    const target = libraryBooksRef.current.find(b => b.id === id);
    if (!target) return;
    const expectedUpdatedAt = target.updatedAt;
    const combined: LibraryBookItem = { ...target, ...updated };
    if (updated.tanggalMasuk && !updated.bulanPengadaan) {
      combined.bulanPengadaan = updated.tanggalMasuk.substring(0, 7);
    }
    setLibraryBooks(prev => upsertIntoStateList(prev, combined, undefined, true, 'libraryBooks'));
    persistRecordPermanent('libraryBooks', 'UPDATE', combined, 'Pembaruan Buku', { expectedUpdatedAt }).then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('libraryBooks', id)) {
        setLibraryBooks(prev => prev.filter(b => b.id !== id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setLibraryBooks(prev => upsertIntoStateList(prev, (res.savedRecord as LibraryBookItem) || combined, res.replacedId, true, 'libraryBooks'));
        scheduleSyncClientL1Cache();
      } else {
        const rollbackTarget = (res.conflictLatestRecord as LibraryBookItem) || target;
        setLibraryBooks(prev => upsertIntoStateList(prev, rollbackTarget, undefined, true, 'libraryBooks'));
      }
    });
  };

  const deleteLibraryBook = (id: string) => {
    markRecentlyDeleted('libraryBooks', [id]);
    const next = libraryBooksRef.current.filter(b => b.id !== id);
    libraryBooksRef.current = next;
    setLibraryBooks(next);
    flushClientL1CacheNow();
    performUserOrAdminSoftDelete('libraryBooks', id, 'Koleksi Buku').then(res => {
      if (!res.ok) {
        fetchLatestState(true);
      }
    });
  };

  const deleteMultipleLibraryBooks = (ids: string[]) => {
    if (!ids || ids.length === 0) return;
    markRecentlyDeleted('libraryBooks', ids);
    const optimisticSet = new Set(ids);
    const next = libraryBooksRef.current.filter(b => !optimisticSet.has(b.id));
    libraryBooksRef.current = next;
    setLibraryBooks(next);
    flushClientL1CacheNow();
    performUserOrAdminBatchSoftDelete('libraryBooks', ids, 'Koleksi Buku').then(res => {
      if (res.ok) {
        const idSet = new Set(res.deletedIds);
        const confirmedNext = libraryBooksRef.current.filter(b => !idSet.has(b.id));
        libraryBooksRef.current = confirmedNext;
        setLibraryBooks(confirmedNext);
        flushClientL1CacheNow();
      } else {
        fetchLatestState(true);
      }
    });
  };

  const importLibraryBooks = (books: Omit<LibraryBookItem, 'id'>[]) => {
    const withIds: LibraryBookItem[] = books.map((b, idx) => ({
      ...b,
      id: `bk-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      bulanPengadaan:
        b.bulanPengadaan || (b.tanggalMasuk ? b.tanggalMasuk.substring(0, 7) : new Date().toISOString().substring(0, 7)),
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    }));
    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        const activeRecords = withIds.filter(item => !isRecentlyDeleted('libraryBooks', item.id));
        if (activeRecords.length === 0) return;
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_RECORDS_BATCH',
          collection: 'libraryBooks',
          records: activeRecords
        });
        fetchSeqRef.current += 1;
        setSyncStatus('synced');
        if (res.ok && Array.isArray(res.data?.savedRecords)) {
          const savedBatch = filterRecentlyDeleted('libraryBooks', res.data!.savedRecords! as LibraryBookItem[]);
          setLibraryBooks(prev => upsertBatchIntoStateList('libraryBooks', prev, savedBatch, true));
          scheduleSyncClientL1Cache();
          showActionFeedback(true, `${savedBatch.length} buku perpustakaan diimpor & tersimpan permanen.`);
        } else {
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal mengimpor koleksi buku.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      const next = upsertBatchIntoStateList('libraryBooks', libraryBooksRef.current, withIds, true);
      persistDirectAdminState({ libraryBooks: next }, 'Impor Buku').then(ok => {
        if (ok) {
          setLibraryBooks(filterRecentlyDeleted('libraryBooks', next));
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const syncMemberStatsAfterDeletion = useCallback((remainingMembers: LibraryMemberItem[]) => {
    const currentStats = libraryMemberStatsRef.current;
    const shouldResetToEmpty = remainingMembers.length === 0;
    const isDirectoryMode = currentStats?.isManualOverride !== true;
    if (!shouldResetToEmpty && !isDirectoryMode) return;

    const nextStats: LibraryMemberStats = shouldResetToEmpty
      ? { ...EMPTY_LIBRARY_MEMBER_STATS, lastUpdated: new Date().toISOString().split('T')[0] }
      : computeDirectoryLibraryStats(remainingMembers);

    setLibraryMemberStats(nextStats);
    libraryMemberStatsRef.current = nextStats;
    scheduleSyncClientL1Cache();
    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        await storageService.staffSelfSave({ actionType: 'SAVE_LIBRARY_MEMBER_STATS', payload: nextStats });
        fetchSeqRef.current += 1;
        scheduleSyncClientL1Cache();
      });
    } else if (storageService.getAdminToken()) {
      persistDirectAdminState({ libraryMemberStats: nextStats }, 'Sinkronisasi Statistik Anggota');
    }
  }, [enqueueWrite, persistDirectAdminState, scheduleSyncClientL1Cache]);

  const addLibraryMember = (member: Omit<LibraryMemberItem, 'id'>) => {
    const today = new Date().toISOString().split('T')[0];
    const newMember: LibraryMemberItem = {
      ...member,
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tanggalBergabung: member.tanggalBergabung || today,
      tanggalTerdaftar: member.tanggalTerdaftar || member.tanggalBergabung || today,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    persistRecordPermanent('libraryMembers', 'CREATE', newMember, 'Anggota Perpustakaan').then(res => {
      if (!res.ok || res.skippedDeleted || isRecentlyDeleted('libraryMembers', newMember.id)) return;
      const savedMember = (res.savedRecord as LibraryMemberItem) || newMember;
      const updatedMembers = upsertIntoStateList(libraryMembersRef.current, savedMember, res.replacedId, true, 'libraryMembers');
      setLibraryMembers(updatedMembers);
      libraryMembersRef.current = updatedMembers;
      const prev = libraryMemberStatsRef.current;
      const isManual = prev?.isManualOverride === true;
      let nextStats: LibraryMemberStats;
      if (!isManual) {
        nextStats = computeDirectoryLibraryStats(updatedMembers);
      } else {
        const t = String(member.tipeAnggota || 'SISWA').toUpperCase();
        const isP = member.jenisKelamin === 'P';
        nextStats = {
          siswaLaki: Number(prev.siswaLaki) || 0,
          siswaPerempuan: Number(prev.siswaPerempuan) || 0,
          guruPendidik: Number(prev.guruPendidik) || 0,
          guruLaki: Number(prev.guruLaki) || 0,
          guruPerempuan: Number(prev.guruPerempuan) || 0,
          staffTendik: Number(prev.staffTendik) || 0,
          staffLaki: Number(prev.staffLaki) || 0,
          staffPerempuan: Number(prev.staffPerempuan) || 0,
          isManualOverride: true,
          lastUpdated: today
        };
        if (t === 'GURU') {
          nextStats.guruPendidik += 1;
          if (isP) nextStats.guruPerempuan = (nextStats.guruPerempuan || 0) + 1;
          else nextStats.guruLaki = (nextStats.guruLaki || 0) + 1;
        } else if (t === 'STAFF') {
          nextStats.staffTendik += 1;
          if (isP) nextStats.staffPerempuan = (nextStats.staffPerempuan || 0) + 1;
          else nextStats.staffLaki = (nextStats.staffLaki || 0) + 1;
        } else {
          if (isP) nextStats.siswaPerempuan += 1;
          else nextStats.siswaLaki += 1;
        }
      }
      setLibraryMemberStats(nextStats);
      libraryMemberStatsRef.current = nextStats;
      scheduleSyncClientL1Cache();
      if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
        enqueueWrite(async () => {
          fetchSeqRef.current += 1;
          await storageService.staffSelfSave({ actionType: 'SAVE_LIBRARY_MEMBER_STATS', payload: nextStats });
          fetchSeqRef.current += 1;
          scheduleSyncClientL1Cache();
        });
      } else if (storageService.getAdminToken()) {
        persistDirectAdminState({ libraryMemberStats: nextStats }, 'Statistik Anggota');
      }
    });
  };

  const updateLibraryMember = (id: string, updated: Partial<LibraryMemberItem>) => {
    if (isRecentlyDeleted('libraryMembers', id)) return;
    const target = libraryMembersRef.current.find(m => m.id === id);
    if (!target) return;
    const expectedUpdatedAt = target.updatedAt;
    const merged: LibraryMemberItem = { ...target, ...updated };
    setLibraryMembers(prev => upsertIntoStateList(prev, merged, undefined, true, 'libraryMembers'));
    persistRecordPermanent('libraryMembers', 'UPDATE', merged, 'Pembaruan Anggota', { expectedUpdatedAt }).then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('libraryMembers', id)) {
        setLibraryMembers(prev => prev.filter(m => m.id !== id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setLibraryMembers(prev => upsertIntoStateList(prev, (res.savedRecord as LibraryMemberItem) || merged, res.replacedId, true, 'libraryMembers'));
        scheduleSyncClientL1Cache();
      } else {
        const rollbackTarget = (res.conflictLatestRecord as LibraryMemberItem) || target;
        setLibraryMembers(prev => upsertIntoStateList(prev, rollbackTarget, undefined, true, 'libraryMembers'));
      }
    });
  };

  const deleteLibraryMember = (id: string) => {
    markRecentlyDeleted('libraryMembers', [id]);
    const next = libraryMembersRef.current.filter(m => m.id !== id);
    libraryMembersRef.current = next;
    setLibraryMembers(next);
    flushClientL1CacheNow();
    performUserOrAdminSoftDelete('libraryMembers', id, 'Anggota Perpustakaan').then(res => {
      if (res.ok) {
        const remaining = filterRecentlyDeleted(
          'libraryMembers',
          libraryMembersRef.current.filter(m => m.id !== id)
        );
        libraryMembersRef.current = remaining;
        setLibraryMembers(remaining);
        syncMemberStatsAfterDeletion(remaining);
        flushClientL1CacheNow();
      } else {
        fetchLatestState(true);
      }
    });
  };

  const deleteMultipleLibraryMembers = (ids: string[]) => {
    if (!ids || ids.length === 0) return;
    markRecentlyDeleted('libraryMembers', ids);
    const optimisticSet = new Set(ids);
    const next = libraryMembersRef.current.filter(m => !optimisticSet.has(m.id));
    libraryMembersRef.current = next;
    setLibraryMembers(next);
    flushClientL1CacheNow();
    performUserOrAdminBatchSoftDelete('libraryMembers', ids, 'Anggota Perpustakaan').then(res => {
      if (res.ok) {
        const idSet = new Set(res.deletedIds);
        const remaining = filterRecentlyDeleted(
          'libraryMembers',
          libraryMembersRef.current.filter(m => !idSet.has(m.id))
        );
        libraryMembersRef.current = remaining;
        setLibraryMembers(remaining);
        syncMemberStatsAfterDeletion(remaining);
        flushClientL1CacheNow();
      } else {
        fetchLatestState(true);
      }
    });
  };

  const importLibraryMembers = (members: Omit<LibraryMemberItem, 'id'>[]) => {
    const today = new Date().toISOString().split('T')[0];
    const withIds: LibraryMemberItem[] = members.map((m, idx) => ({
      ...m,
      id: `mem-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      tanggalBergabung: m.tanggalBergabung || m.tanggalTerdaftar || today,
      tanggalTerdaftar: m.tanggalTerdaftar || m.tanggalBergabung || today,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    }));
    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        const activeRecords = withIds.filter(item => !isRecentlyDeleted('libraryMembers', item.id));
        if (activeRecords.length === 0) return;
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_RECORDS_BATCH',
          collection: 'libraryMembers',
          records: activeRecords
        });
        fetchSeqRef.current += 1;
        setSyncStatus('synced');
        if (res.ok && Array.isArray(res.data?.savedRecords)) {
          const savedBatch = filterRecentlyDeleted('libraryMembers', res.data!.savedRecords! as LibraryMemberItem[]);
          const nextMembers = upsertBatchIntoStateList('libraryMembers', libraryMembersRef.current, savedBatch, true);
          libraryMembersRef.current = nextMembers;
          setLibraryMembers(nextMembers);
          if (libraryMemberStatsRef.current?.isManualOverride !== true) {
            const nextStats = computeDirectoryLibraryStats(nextMembers);
            libraryMemberStatsRef.current = nextStats;
            setLibraryMemberStats(nextStats);
            await storageService.staffSelfSave({ actionType: 'SAVE_LIBRARY_MEMBER_STATS', payload: nextStats });
          }
          scheduleSyncClientL1Cache();
          showActionFeedback(true, `${savedBatch.length} anggota diimpor & tersimpan permanen.`);
        } else {
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal mengimpor data anggota.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      const next = upsertBatchIntoStateList('libraryMembers', libraryMembersRef.current, withIds, true);
      persistDirectAdminState({ libraryMembers: next }, 'Impor Anggota').then(ok => {
        if (ok) {
          const filteredNext = filterRecentlyDeleted('libraryMembers', next);
          libraryMembersRef.current = filteredNext;
          setLibraryMembers(filteredNext);
          if (libraryMemberStatsRef.current?.isManualOverride !== true) {
            const nextStats = computeDirectoryLibraryStats(filteredNext);
            libraryMemberStatsRef.current = nextStats;
            setLibraryMemberStats(nextStats);
            persistDirectAdminState({ libraryMemberStats: nextStats }, 'Statistik Anggota');
          }
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const updateLibraryMemberStats = (stats: Partial<LibraryMemberStats>) => {
    const prev = libraryMemberStatsRef.current;
    const nextGuruL = stats.guruLaki !== undefined ? Math.max(0, Number(stats.guruLaki) || 0) : Number(prev.guruLaki) || 0;
    const nextGuruP = stats.guruPerempuan !== undefined ? Math.max(0, Number(stats.guruPerempuan) || 0) : Number(prev.guruPerempuan) || 0;
    const nextStaffL = stats.staffLaki !== undefined ? Math.max(0, Number(stats.staffLaki) || 0) : Number(prev.staffLaki) || 0;
    const nextStaffP = stats.staffPerempuan !== undefined ? Math.max(0, Number(stats.staffPerempuan) || 0) : Number(prev.staffPerempuan) || 0;
    const hasGuruLP = stats.guruLaki !== undefined || stats.guruPerempuan !== undefined;
    const hasStaffLP = stats.staffLaki !== undefined || stats.staffPerempuan !== undefined;

    const next: LibraryMemberStats = {
      ...prev,
      ...stats,
      guruLaki: nextGuruL,
      guruPerempuan: nextGuruP,
      guruPendidik: hasGuruLP ? nextGuruL + nextGuruP : stats.guruPendidik !== undefined ? Math.max(0, Number(stats.guruPendidik) || 0) : prev.guruPendidik || 0,
      staffLaki: nextStaffL,
      staffPerempuan: nextStaffP,
      staffTendik: hasStaffLP ? nextStaffL + nextStaffP : stats.staffTendik !== undefined ? Math.max(0, Number(stats.staffTendik) || 0) : prev.staffTendik || 0,
      siswaLaki: stats.siswaLaki !== undefined ? Math.max(0, Number(stats.siswaLaki) || 0) : Number(prev.siswaLaki) || 0,
      siswaPerempuan: stats.siswaPerempuan !== undefined ? Math.max(0, Number(stats.siswaPerempuan) || 0) : Number(prev.siswaPerempuan) || 0,
      isManualOverride: stats.isManualOverride !== undefined ? stats.isManualOverride : true,
      lastUpdated: new Date().toISOString().split('T')[0]
    };
    libraryMemberStatsRef.current = next;
    setLibraryMemberStats(next);
    scheduleSyncClientL1Cache();

    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({ actionType: 'SAVE_LIBRARY_MEMBER_STATS', payload: next });
        fetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok && res.data?.stats) {
          libraryMemberStatsRef.current = res.data.stats;
          setLibraryMemberStats(res.data.stats);
          scheduleSyncClientL1Cache();
          showActionFeedback(true, formatApiErrorMessage(res.data.message, 'Rekap jumlah anggota tersimpan permanen.'));
        } else if (!res.ok) {
          libraryMemberStatsRef.current = prev;
          setLibraryMemberStats(prev);
          scheduleSyncClientL1Cache();
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal menyimpan rekap jumlah anggota.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      persistDirectAdminState({ libraryMemberStats: next }, 'Rekap Jumlah Anggota');
    }
  };

  const saveMonthlyReport = (report: MonthlyReport) => {
    const payload: MonthlyReport = {
      ...report,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const exists = monthlyReportsRef.current.some(r => r.id === payload.id || (r.role === payload.role && r.month === payload.month && r.year === payload.year));
    persistRecordPermanent('monthlyReports', exists ? 'UPDATE' : 'CREATE', payload, 'Laporan Bulanan').then(res => {
      if (!res.ok || res.skippedDeleted) return;
      const saved = (res.savedRecord as MonthlyReport) || payload;
      setMonthlyReports(prev => upsertIntoStateList(prev, saved, res.replacedId, false, 'monthlyReports'));
      scheduleSyncClientL1Cache();
    });
  };

  const saveAnnualReport = (report: AnnualReport) => {
    const payload: AnnualReport = {
      ...report,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const exists = annualReportsRef.current.some(r => r.id === payload.id || (r.role === payload.role && r.year === payload.year));
    persistRecordPermanent('annualReports', exists ? 'UPDATE' : 'CREATE', payload, 'Laporan Tahunan').then(res => {
      if (!res.ok || res.skippedDeleted) return;
      const saved = (res.savedRecord as AnnualReport) || payload;
      setAnnualReports(prev => upsertIntoStateList(prev, saved, res.replacedId, false, 'annualReports'));
      scheduleSyncClientL1Cache();
    });
  };

  const addArchive = (doc: Omit<ArchiveDocument, 'id'>) => {
    const newDoc: ArchiveDocument = {
      ...doc,
      id: `arch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const hasAuth = Boolean(storageService.getStaffToken() || storageService.getAdminToken());
    if (hasAuth) {
      setArchives(prev => upsertIntoStateList(prev, newDoc, undefined, true, 'archives'));
    }
    persistRecordPermanent('archives', 'CREATE', newDoc, 'Arsip Dokumen').then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('archives', newDoc.id)) {
        setArchives(prev => prev.filter(a => a.id !== newDoc.id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setArchives(prev => upsertIntoStateList(prev, (res.savedRecord as ArchiveDocument) || newDoc, res.replacedId, true, 'archives'));
        scheduleSyncClientL1Cache();
      } else if (hasAuth) {
        setArchives(prev => prev.filter(a => a.id !== newDoc.id));
        scheduleSyncClientL1Cache();
      }
    });
  };

  const updateArchive = (id: string, updated: Partial<ArchiveDocument>) => {
    if (isRecentlyDeleted('archives', id)) return;
    const target = archivesRef.current.find(a => a.id === id);
    if (!target) return;
    const expectedUpdatedAt = target.updatedAt;
    const merged: ArchiveDocument = { ...target, ...updated };
    setArchives(prev => upsertIntoStateList(prev, merged, undefined, true, 'archives'));
    persistRecordPermanent('archives', 'UPDATE', merged, 'Pembaruan Arsip', { expectedUpdatedAt }).then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('archives', id)) {
        setArchives(prev => prev.filter(a => a.id !== id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setArchives(prev => upsertIntoStateList(prev, (res.savedRecord as ArchiveDocument) || merged, res.replacedId, true, 'archives'));
        scheduleSyncClientL1Cache();
      } else {
        const rollbackTarget = (res.conflictLatestRecord as ArchiveDocument) || target;
        setArchives(prev => upsertIntoStateList(prev, rollbackTarget, undefined, true, 'archives'));
      }
    });
  };

  const deleteArchive = (id: string) => {
    markRecentlyDeleted('archives', [id]);
    const next = archivesRef.current.filter(a => a.id !== id);
    archivesRef.current = next;
    setArchives(next);
    flushClientL1CacheNow();
    performUserOrAdminSoftDelete('archives', id, 'Arsip Dokumen').then(res => {
      if (!res.ok) {
        fetchLatestState(true);
      }
    });
  };

  const archiveReport = (type: 'monthly' | 'annual', data: any, customTitle?: string): ArchiveDocument => {
    const role: RoleType = data.role || currentRole || 'TU';
    const roleCode =
      role === 'TU' ? 'TU' : role === 'PENJAGA' ? 'PJG' : role === 'SERVICE' ? 'SRV' : role === 'PERPUS' ? 'PRS' : 'IPA';
    const year = data.year || new Date().getFullYear();
    const month = data.month || (type === 'monthly' ? new Date().getMonth() + 1 : undefined);
    const operator = effectiveSchoolConfig.operatorProfiles?.[role] || initialSchoolConfig.operatorProfiles[role];
    const monthNames = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const roleName = ROLE_LABELS_MAP[role] || 'Tata Usaha';
    const regNumber = `ARS/${year}/${month ? String(month).padStart(2, '0') : 'THN'}/${roleCode}/${String(archives.length + 1).padStart(3, '0')}`;
    const docTitle =
      customTitle ||
      (type === 'monthly'
        ? `Laporan Bulanan Kinerja ${roleName} - ${month ? monthNames[month - 1] : ''} ${year}`
        : `Laporan Tahunan Kinerja ${roleName} - Tahun Anggaran ${year}`);

    const roleTasksWithPhotos = tasks.filter(t => t.role === role && !!t.photoUrl);

    const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const fixedRoman = type === 'monthly' && month ? romanMonths[Math.max(0, Math.min(11, month - 1))] : 'XII';
    const fixedNomorSurat = `421.3/   /SMPN SATU ATAP TELUK/${fixedRoman}/${new Date().getFullYear()}`;

    const newDoc: ArchiveDocument = {
      id: `arch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      regNumber,
      title: docTitle,
      nomorSurat: fixedNomorSurat,
      documentType: type,
      role,
      period: type === 'monthly' ? `Bulan ${monthNames[(month || 9) - 1]} ${year}` : `Tahun Anggaran ${year}`,
      year,
      month,
      operatorName: operator.nama,
      operatorNip: operator.nip,
      dateArchived: new Date().toISOString(),
      approvalStatus: data.approvalStatus || 'disahkan_kepsek',
      inspectionNotes: 'Diarsipkan dari laporan kinerja operasional sekolah.',
      isAuditVerified: true,
      checklist: {
        hasKop: true,
        hasApprovalSheet: true,
        hasSignatures: true,
        hasStamp: false,
        hasPhotos: roleTasksWithPhotos.length > 0,
        photoCount: roleTasksWithPhotos.length
      },
      reportData: data,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };

    persistRecordPermanent('archives', 'CREATE', newDoc, 'Arsip Laporan').then(res => {
      if (res.ok && !res.skippedDeleted && !isRecentlyDeleted('archives', newDoc.id)) {
        setArchives(prev => upsertIntoStateList(prev, (res.savedRecord as ArchiveDocument) || newDoc, res.replacedId, true, 'archives'));
      }
    });
    return newDoc;
  };

  // Berita Acara Central Database CRUD (with Supabase Storage offloading + optimistic concurrency)
  const saveBeritaAcaraRecord = async (
    record: SavedBeritaAcaraRecord
  ): Promise<{ ok: boolean; message?: string }> => {
    let normalizedRecord = record;
    const rawKop =
      record.formValues && typeof record.formValues === 'object'
        ? (record.formValues as Record<string, any>).kop
        : null;
    if (rawKop && typeof rawKop === 'object' && (rawKop.logoKiri || rawKop.logoKanan)) {
      try {
        const { uploadDataUrlToSupabase } = await import('../services/supabaseStorageService');
        const [upKiri, upKanan] = await Promise.all([
          typeof rawKop.logoKiri === 'string' && rawKop.logoKiri.startsWith('data:image/')
            ? uploadDataUrlToSupabase(rawKop.logoKiri, 'tata-usaha', `kop-kiri-${Date.now()}`, {
                preserveTransparency: true,
                maxWidth: 1000,
                quality: 0.75
              })
            : Promise.resolve({ ok: true, url: String(rawKop.logoKiri || ''), error: undefined as string | undefined }),
          typeof rawKop.logoKanan === 'string' && rawKop.logoKanan.startsWith('data:image/')
            ? uploadDataUrlToSupabase(rawKop.logoKanan, 'tata-usaha', `kop-kanan-${Date.now()}`, {
                preserveTransparency: true,
                maxWidth: 1000,
                quality: 0.75
              })
            : Promise.resolve({ ok: true, url: String(rawKop.logoKanan || ''), error: undefined as string | undefined })
        ]);
        if (!upKiri.ok || !upKanan.ok) {
          const uploadErr = (!upKiri.ok ? upKiri.error : upKanan.error) ||
            'Gagal mengunggah logo kop surat ke Supabase Storage (siops-attachments). Data formulir tetap aman.';
          showActionFeedback(false, uploadErr);
          return { ok: false, message: uploadErr };
        }
        normalizedRecord = {
          ...record,
          formValues: {
            ...record.formValues,
            kop: {
              ...rawKop,
              logoKiri: upKiri.url || rawKop.logoKiri || '',
              logoKanan: upKanan.url || rawKop.logoKanan || ''
            }
          }
        };
      } catch (err: any) {
        const errMsg = err?.message || 'Gagal mengunggah logo ke Supabase Storage.';
        showActionFeedback(false, errMsg);
        return { ok: false, message: errMsg };
      }
    }

    const existingRec = beritaAcaraHistoryRef.current.find(r => r.id === normalizedRecord.id);
    const payload: SavedBeritaAcaraRecord = {
      ...normalizedRecord,
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const res = await persistRecordPermanent(
      'beritaAcaraHistory',
      existingRec ? 'UPDATE' : 'CREATE',
      payload,
      'Berita Acara',
      { expectedUpdatedAt: existingRec?.updatedAt }
    );
    if (res.ok && !res.skippedDeleted) {
      const saved = (res.savedRecord as SavedBeritaAcaraRecord) || payload;
      setBeritaAcaraHistory(prev => upsertIntoStateList(prev, saved, res.replacedId, true, 'beritaAcaraHistory'));
      return {
        ok: true,
        message: res.message || `"${saved.templateTitle}" tersimpan permanen di Database untuk akun Anda.`
      };
    }
    if (res.conflictLatestRecord) {
      setBeritaAcaraHistory(prev =>
        upsertIntoStateList(prev, res.conflictLatestRecord as SavedBeritaAcaraRecord, undefined, true, 'beritaAcaraHistory')
      );
    }
    return { ok: false, message: res.message || 'Gagal memproses penyimpanan Berita Acara.' };
  };

  const deleteBeritaAcaraRecord = async (id: string): Promise<{ ok: boolean; message?: string }> => {
    markRecentlyDeleted('beritaAcaraHistory', [id]);
    const next = beritaAcaraHistoryRef.current.filter(r => r.id !== id);
    beritaAcaraHistoryRef.current = next;
    setBeritaAcaraHistory(next);
    flushClientL1CacheNow();
    const res = await performUserOrAdminSoftDelete('beritaAcaraHistory', id, 'Riwayat Berita Acara');
    if (res.ok) {
      return { ok: true, message: res.message };
    }
    fetchLatestState(true);
    return { ok: false, message: res.message || 'Gagal menghapus Riwayat Berita Acara.' };
  };

  // Tata Usaha Central Administration Records (Surat Masuk/Keluar, Adm. Guru, Mutasi Siswa, PPDB)
  const saveTuAdminRecord = async (
    record: Omit<TuAdminRecord, 'id'> & { id?: string }
  ): Promise<{ ok: boolean; savedRecord?: TuAdminRecord; message?: string }> => {
    const resolvedSourceRole: RoleType = record.sourceRole || currentUser?.role || currentRole || 'TU';
    const resolvedSourceLabel =
      record.sourceLabel ||
      (resolvedSourceRole === 'PERPUS'
        ? 'Layanan Perpustakaan (Tugas Tambahan)'
        : 'Tata Usaha (TU)');
    const payload: TuAdminRecord = {
      ...record,
      role: 'TU',
      sourceRole: resolvedSourceRole,
      sourceLabel: resolvedSourceLabel,
      id: record.id || `tuadm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: record.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const existingRec = tuAdminRecordsRef.current.find(r => r.id === payload.id);
    const res = await persistRecordPermanent(
      'tuAdminRecords',
      existingRec ? 'UPDATE' : 'CREATE',
      payload,
      'Administrasi TU',
      { expectedUpdatedAt: existingRec?.updatedAt }
    );
    if (res.ok && !res.skippedDeleted && !isRecentlyDeleted('tuAdminRecords', payload.id)) {
      const saved = (res.savedRecord as TuAdminRecord) || payload;
      setTuAdminRecords(prev => upsertIntoStateList(prev, saved, res.replacedId, true, 'tuAdminRecords'));
      scheduleSyncClientL1Cache();
      return {
        ok: true,
        savedRecord: saved,
        message: res.message || 'Catatan administrasi TU berhasil disimpan permanen.'
      };
    }
    if (res.conflictLatestRecord) {
      setTuAdminRecords(prev =>
        upsertIntoStateList(prev, res.conflictLatestRecord as TuAdminRecord, undefined, true, 'tuAdminRecords')
      );
    }
    if (res.skippedDeleted) {
      return { ok: true, savedRecord: payload, message: 'Data sudah dihapus.' };
    }
    return { ok: false, message: res.message || 'Gagal menyimpan catatan administrasi TU.' };
  };

  const importTuAdminRecords = async (
    records: (Omit<TuAdminRecord, 'id'> & { id?: string })[]
  ): Promise<{ ok: boolean; savedRecords: TuAdminRecord[]; message?: string }> => {
    if (!records || records.length === 0) {
      return { ok: true, savedRecords: [], message: 'Tidak ada data surat untuk disimpan.' };
    }
    const nowIso = new Date().toISOString();
    const defaultSourceRole: RoleType = currentUser?.role || currentRole || 'TU';
    const withIds: TuAdminRecord[] = records.map((rec, idx) => {
      const sRole: RoleType = rec.sourceRole || defaultSourceRole;
      return {
        ...rec,
        role: 'TU',
        sourceRole: sRole,
        sourceLabel:
          rec.sourceLabel ||
          (sRole === 'PERPUS' ? 'Layanan Perpustakaan (Tugas Tambahan)' : 'Tata Usaha (TU)'),
        id: rec.id?.trim() || `tuadm-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: rec.createdAt || nowIso,
        updatedAt: nowIso,
        ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
      };
    });

    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      return enqueueWrite(async () => {
        const activeRecords = withIds.filter(item => !isRecentlyDeleted('tuAdminRecords', item.id));
        if (activeRecords.length === 0) {
          return { ok: true, savedRecords: [], message: 'Tidak ada data baru.' };
        }
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_RECORDS_BATCH',
          collection: 'tuAdminRecords',
          records: activeRecords
        });
        fetchSeqRef.current += 1;
        setSyncStatus('synced');
        if (res.ok && Array.isArray(res.data?.savedRecords)) {
          const savedBatch = filterRecentlyDeleted('tuAdminRecords', res.data!.savedRecords! as TuAdminRecord[]);
          setTuAdminRecords(prev => upsertBatchIntoStateList('tuAdminRecords', prev, savedBatch, true));
          scheduleSyncClientL1Cache();
          showActionFeedback(true, `${savedBatch.length} surat/agenda TU berhasil disimpan permanen ke Pembukuan Surat.`);
          return {
            ok: true,
            savedRecords: savedBatch,
            message: res.data?.message || `${savedBatch.length} catatan administrasi TU tersimpan permanen.`
          };
        }
        const errMsg = formatApiErrorMessage(res.error, 'Gagal menyimpan daftar surat TU secara batch.');
        showActionFeedback(false, errMsg);
        return { ok: false, savedRecords: [], message: errMsg };
      });
    }

    if (storageService.getAdminToken()) {
      const next = upsertBatchIntoStateList('tuAdminRecords', tuAdminRecordsRef.current, withIds, true);
      const ok = await persistDirectAdminState({ tuAdminRecords: next }, 'Impor Agenda Surat TU');
      if (ok) {
        const filteredNext = filterRecentlyDeleted('tuAdminRecords', next);
        setTuAdminRecords(filteredNext);
        scheduleSyncClientL1Cache();
        return { ok: true, savedRecords: filterRecentlyDeleted('tuAdminRecords', withIds), message: `${withIds.length} surat/agenda TU tersimpan permanen.` };
      }
      return { ok: false, savedRecords: [], message: 'Gagal menyimpan daftar surat TU sebagai Admin.' };
    }

    return { ok: false, savedRecords: [], message: 'Sesi login tidak aktif.' };
  };

  const deleteTuAdminRecord = async (id: string): Promise<{ ok: boolean; message?: string }> => {
    markRecentlyDeleted('tuAdminRecords', [id]);
    const next = tuAdminRecordsRef.current.filter(r => r.id !== id);
    tuAdminRecordsRef.current = next;
    setTuAdminRecords(next);
    flushClientL1CacheNow();
    const res = await performUserOrAdminSoftDelete('tuAdminRecords', id, 'Administrasi TU');
    if (res.ok) {
      return { ok: true, message: res.message };
    }
    fetchLatestState(true);
    return { ok: false, message: res.message || 'Gagal menghapus catatan administrasi TU.' };
  };

  const deleteMultipleTuAdminRecords = async (ids: string[]): Promise<boolean> => {
    if (!ids || ids.length === 0) return false;
    markRecentlyDeleted('tuAdminRecords', ids);
    const optimisticSet = new Set(ids);
    const next = tuAdminRecordsRef.current.filter(r => !optimisticSet.has(r.id));
    tuAdminRecordsRef.current = next;
    setTuAdminRecords(next);
    flushClientL1CacheNow();
    const res = await performUserOrAdminBatchSoftDelete('tuAdminRecords', ids, 'Administrasi TU');
    if (res.ok) {
      const idSet = new Set(res.deletedIds);
      const confirmedNext = tuAdminRecordsRef.current.filter(r => !idSet.has(r.id));
      tuAdminRecordsRef.current = confirmedNext;
      setTuAdminRecords(confirmedNext);
      flushClientL1CacheNow();
      return true;
    }
    fetchLatestState(true);
    return false;
  };

  // Multi-Tenant Letterhead & Signature (Permanent Auto-Save & Isolated Per User)
  const saveUserLetterhead = (kop: Partial<UserLetterheadConfig> & { logoAplikasiUrl?: string }) => {
    const userKey = getUserIsolationKey(currentUserRef.current);
    if (!userKey) {
      if (storageService.getAdminToken()) {
        const next = { ...schoolConfigRef.current, ...kop };
        schoolConfigRef.current = next;
        setSchoolConfig(next);
        persistDirectAdminState({ schoolConfig: next }, 'Template Kop Surat');
      } else {
        showActionFeedback(false, 'Masuk terlebih dahulu untuk menyimpan pengaturan kop surat.');
      }
      return;
    }

    const prevConfigSnapshot = schoolConfigRef.current;
    const now = new Date().toISOString();
    const prevMap = prevConfigSnapshot.userLetterheads || {};
    const existingEntry = prevMap[userKey];
    const expectedUpdatedAt = existingEntry?.updatedAt;
    const nextEntry: UserLetterheadConfig = {
      ...(existingEntry && !existingEntry.deleted ? existingEntry : {}),
      ...kop,
      userId: currentUserRef.current?.id || existingEntry?.userId,
      username: currentUserRef.current?.username || existingEntry?.username,
      deleted: false,
      updatedAt: now
    };

    const nextConfig: SchoolConfig = {
      ...prevConfigSnapshot,
      userLetterheads: { ...prevMap, [userKey]: nextEntry }
    };
    schoolConfigRef.current = nextConfig;
    setSchoolConfig(nextConfig);
    scheduleSyncClientL1Cache();

    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_LETTERHEAD',
          payload: nextEntry,
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {})
        });
        fetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok && res.data?.entry) {
          const keyFromServer = res.data.isolationKey || userKey;
          setSchoolConfig(prev => {
            const merged = {
              ...prev,
              userLetterheads: { ...(prev.userLetterheads || {}), [keyFromServer]: res.data!.entry }
            };
            schoolConfigRef.current = merged;
            return merged;
          });
          scheduleSyncClientL1Cache();
          showActionFeedback(
            true,
            formatApiErrorMessage(res.data.message, `Kop surat akun @${currentUserRef.current?.username} tersimpan permanen.`)
          );
        } else {
          if (res.conflictLatestRecord) {
            setSchoolConfig(prev => {
              const merged = {
                ...prev,
                userLetterheads: { ...(prev.userLetterheads || {}), [userKey]: res.conflictLatestRecord }
              };
              schoolConfigRef.current = merged;
              return merged;
            });
          } else {
            schoolConfigRef.current = prevConfigSnapshot;
            setSchoolConfig(prevConfigSnapshot);
          }
          scheduleSyncClientL1Cache();
          showActionFeedback(
            false,
            formatApiErrorMessage(res.error, 'Gagal menyimpan kop surat ke server. Tampilan dikembalikan (rollback).')
          );
        }
      });
    } else if (storageService.getAdminToken()) {
      persistDirectAdminState({ schoolConfig: nextConfig }, 'Kop Surat Pengguna').then(ok => {
        if (!ok) {
          schoolConfigRef.current = prevConfigSnapshot;
          setSchoolConfig(prevConfigSnapshot);
          scheduleSyncClientL1Cache();
        }
      });
    } else {
      schoolConfigRef.current = prevConfigSnapshot;
      setSchoolConfig(prevConfigSnapshot);
      showActionFeedback(false, 'Sesi masuk tidak ditemukan. Silakan masuk ulang agar perubahan tersimpan permanen.');
    }
  };

  const resetUserLetterhead = () => {
    const userKey = getUserIsolationKey(currentUserRef.current);
    if (!userKey) return;
    if (!storageService.getStaffToken() && !storageService.getAdminToken()) {
      showActionFeedback(false, 'Masuk terlebih dahulu untuk mengatur ulang kop surat pribadi Anda.');
      return;
    }
    const prevConfigSnapshot = schoolConfigRef.current;
    const now = new Date().toISOString();
    const fallbackEntry: UserLetterheadConfig = {
      userId: currentUserRef.current?.id,
      username: currentUserRef.current?.username,
      deleted: true,
      updatedAt: now
    };
    const nextConfig: SchoolConfig = {
      ...prevConfigSnapshot,
      userLetterheads: {
        ...(prevConfigSnapshot.userLetterheads || {}),
        [userKey]: fallbackEntry
      }
    };
    schoolConfigRef.current = nextConfig;
    setSchoolConfig(nextConfig);
    scheduleSyncClientL1Cache();

    if (storageService.getStaffToken() || currentUserRef.current) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({ actionType: 'RESET_LETTERHEAD' });
        fetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok) {
          scheduleSyncClientL1Cache();
          showActionFeedback(true, formatApiErrorMessage(res.data?.message, 'Kop surat dikembalikan ke Template Bawaan Sistem.'));
        } else {
          schoolConfigRef.current = prevConfigSnapshot;
          setSchoolConfig(prevConfigSnapshot);
          scheduleSyncClientL1Cache();
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal mengatur ulang kop surat pribadi.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      persistDirectAdminState({ schoolConfig: nextConfig }, 'Reset Kop Surat Pengguna').then(ok => {
        if (!ok) {
          schoolConfigRef.current = prevConfigSnapshot;
          setSchoolConfig(prevConfigSnapshot);
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const saveUserSignature = (payload: {
    kepalaSekolah?: SchoolOfficer;
    wakilKepalaSekolah?: SchoolOfficer;
    operatorProfile?: SchoolOfficer;
    role?: RoleType;
    stempelEnabled?: boolean;
    stempelTextLine1?: string;
    stempelTextLine2?: string;
    customStempelUrl?: string;
  }) => {
    const userKey = getUserIsolationKey(currentUserRef.current);
    const activeRole = payload.role || currentUserRef.current?.role || currentRole || 'TU';
    if (!userKey) {
      if (storageService.getAdminToken()) {
        const next: SchoolConfig = {
          ...schoolConfigRef.current,
          ...(payload.kepalaSekolah ? { kepalaSekolah: payload.kepalaSekolah } : {}),
          ...(payload.wakilKepalaSekolah ? { wakilKepalaSekolah: payload.wakilKepalaSekolah } : {}),
          ...(payload.operatorProfile
            ? { operatorProfiles: { ...schoolConfigRef.current.operatorProfiles, [activeRole]: payload.operatorProfile } }
            : {}),
          ...(payload.stempelEnabled !== undefined ? { stempelEnabled: payload.stempelEnabled } : {}),
          ...(payload.stempelTextLine1 !== undefined ? { stempelTextLine1: payload.stempelTextLine1 } : {}),
          ...(payload.stempelTextLine2 !== undefined ? { stempelTextLine2: payload.stempelTextLine2 } : {}),
          ...(payload.customStempelUrl !== undefined ? { customStempelUrl: payload.customStempelUrl } : {})
        };
        schoolConfigRef.current = next;
        setSchoolConfig(next);
        persistDirectAdminState({ schoolConfig: next }, 'Pengesahan Dasar');
      }
      return;
    }

    const prevConfigSnapshot = schoolConfigRef.current;
    const now = new Date().toISOString();
    const prevMap = prevConfigSnapshot.userSignatures || {};
    const existingEntry = prevMap[userKey];
    const expectedUpdatedAt = existingEntry?.updatedAt;
    const nextEntry: UserSignatureConfig = {
      ...(existingEntry && !existingEntry.deleted ? existingEntry : {}),
      ...payload,
      role: activeRole,
      userId: currentUserRef.current?.id || existingEntry?.userId,
      username: currentUserRef.current?.username || existingEntry?.username,
      deleted: false,
      updatedAt: now
    };

    const nextConfig: SchoolConfig = {
      ...prevConfigSnapshot,
      userSignatures: { ...prevMap, [userKey]: nextEntry }
    };
    schoolConfigRef.current = nextConfig;
    setSchoolConfig(nextConfig);
    scheduleSyncClientL1Cache();

    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_SIGNATURE',
          payload: nextEntry,
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {})
        });
        fetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok && res.data?.entry) {
          const keyFromServer = res.data.isolationKey || userKey;
          setSchoolConfig(prev => {
            const merged = {
              ...prev,
              userSignatures: { ...(prev.userSignatures || {}), [keyFromServer]: res.data!.entry }
            };
            schoolConfigRef.current = merged;
            return merged;
          });
          scheduleSyncClientL1Cache();
          showActionFeedback(
            true,
            formatApiErrorMessage(res.data.message, `Lembar pengesahan akun @${currentUserRef.current?.username} tersimpan permanen.`)
          );
        } else {
          if (res.conflictLatestRecord) {
            setSchoolConfig(prev => {
              const merged = {
                ...prev,
                userSignatures: { ...(prev.userSignatures || {}), [userKey]: res.conflictLatestRecord }
              };
              schoolConfigRef.current = merged;
              return merged;
            });
          } else {
            schoolConfigRef.current = prevConfigSnapshot;
            setSchoolConfig(prevConfigSnapshot);
          }
          scheduleSyncClientL1Cache();
          showActionFeedback(
            false,
            formatApiErrorMessage(res.error, 'Gagal menyimpan lembar pengesahan ke server. Tampilan dikembalikan (rollback).')
          );
        }
      });
    } else if (storageService.getAdminToken()) {
      persistDirectAdminState({ schoolConfig: nextConfig }, 'Lembar Pengesahan Pengguna').then(ok => {
        if (!ok) {
          schoolConfigRef.current = prevConfigSnapshot;
          setSchoolConfig(prevConfigSnapshot);
          scheduleSyncClientL1Cache();
        }
      });
    } else {
      schoolConfigRef.current = prevConfigSnapshot;
      setSchoolConfig(prevConfigSnapshot);
      showActionFeedback(false, 'Sesi masuk tidak ditemukan. Silakan masuk ulang agar perubahan tersimpan permanen.');
    }
  };

  const resetUserSignature = () => {
    const userKey = getUserIsolationKey(currentUserRef.current);
    if (!userKey) return;
    if (!storageService.getStaffToken() && !storageService.getAdminToken()) {
      showActionFeedback(false, 'Masuk terlebih dahulu untuk mengatur ulang lembar pengesahan Anda.');
      return;
    }
    const prevConfigSnapshot = schoolConfigRef.current;
    const now = new Date().toISOString();
    const fallbackEntry: UserSignatureConfig = {
      role: currentUserRef.current?.role || currentRole || 'TU',
      userId: currentUserRef.current?.id,
      username: currentUserRef.current?.username,
      deleted: true,
      updatedAt: now
    };
    const nextConfig: SchoolConfig = {
      ...prevConfigSnapshot,
      userSignatures: {
        ...(prevConfigSnapshot.userSignatures || {}),
        [userKey]: fallbackEntry
      }
    };
    schoolConfigRef.current = nextConfig;
    setSchoolConfig(nextConfig);
    scheduleSyncClientL1Cache();

    if (storageService.getStaffToken() || currentUserRef.current) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({ actionType: 'RESET_SIGNATURE' });
        fetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok) {
          scheduleSyncClientL1Cache();
          showActionFeedback(true, formatApiErrorMessage(res.data?.message, 'Lembar pengesahan dikembalikan ke Template Bawaan Sistem.'));
        } else {
          schoolConfigRef.current = prevConfigSnapshot;
          setSchoolConfig(prevConfigSnapshot);
          scheduleSyncClientL1Cache();
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal mengatur ulang lembar pengesahan.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      persistDirectAdminState({ schoolConfig: nextConfig }, 'Reset Pengesahan Pengguna').then(ok => {
        if (!ok) {
          schoolConfigRef.current = prevConfigSnapshot;
          setSchoolConfig(prevConfigSnapshot);
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const updateSchoolConfig = (config: Partial<SchoolConfig>) => {
    if (currentUser) {
      // Route non-global edits through the logged-in user's isolated stores so other users are unaffected
      const hasSigFields =
        config.stempelEnabled !== undefined ||
        config.stempelTextLine1 !== undefined ||
        config.stempelTextLine2 !== undefined ||
        config.customStempelUrl !== undefined ||
        config.kepalaSekolah !== undefined ||
        config.wakilKepalaSekolah !== undefined;
      if (hasSigFields) {
        saveUserSignature({
          ...(config.kepalaSekolah ? { kepalaSekolah: config.kepalaSekolah } : {}),
          ...(config.wakilKepalaSekolah ? { wakilKepalaSekolah: config.wakilKepalaSekolah } : {}),
          ...(config.stempelEnabled !== undefined ? { stempelEnabled: config.stempelEnabled } : {}),
          ...(config.stempelTextLine1 !== undefined ? { stempelTextLine1: config.stempelTextLine1 } : {}),
          ...(config.stempelTextLine2 !== undefined ? { stempelTextLine2: config.stempelTextLine2 } : {}),
          ...(config.customStempelUrl !== undefined ? { customStempelUrl: config.customStempelUrl } : {})
        });
      }
      if (config.logoAplikasiUrl !== undefined) {
        saveUserLetterhead({ logoAplikasiUrl: config.logoAplikasiUrl });
      }
      return;
    }

    setSchoolConfig(prev => {
      const next = { ...prev, ...config };
      schoolConfigRef.current = next;
      if (storageService.getAdminToken()) {
        persistDirectAdminState({ schoolConfig: next }, 'Konfigurasi Sekolah');
      }
      return next;
    });
  };

  // Custom Categories & Tupoksi
  const addCustomCategory = (cat: {
    role: RoleType;
    name: string;
    classification: 'pokok' | 'tambahan';
    description?: string;
  }): CustomCategory => {
    const trimmed = cat.name.trim();
    const baseSlug =
      trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `kategori_${Date.now()}`;
    const exists = customCategoriesRef.current.some(c => c.slug === baseSlug);
    const finalSlug = exists ? `${baseSlug}_${Math.random().toString(36).slice(2, 6)}` : baseSlug;
    const newCategory: CustomCategory = {
      id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: cat.role,
      name: trimmed,
      slug: finalSlug,
      classification: cat.classification,
      description: cat.description?.trim(),
      createdAt: new Date().toISOString().split('T')[0],
      ...(currentUser?.id ? { ownerUserId: currentUser.id, ownerUsername: currentUser.username } : {})
    };
    const hasAuth = Boolean(storageService.getStaffToken() || storageService.getAdminToken());
    if (hasAuth) {
      setCustomCategories(prev => upsertIntoStateList(prev, newCategory, undefined, false, 'customCategories'));
    }
    persistRecordPermanent('customCategories', 'CREATE', newCategory, 'Kategori Tugas').then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('customCategories', newCategory.id)) {
        setCustomCategories(prev => prev.filter(c => c.id !== newCategory.id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setCustomCategories(prev => upsertIntoStateList(prev, (res.savedRecord as CustomCategory) || newCategory, res.replacedId, false, 'customCategories'));
        scheduleSyncClientL1Cache();
      } else if (hasAuth) {
        setCustomCategories(prev => prev.filter(c => c.id !== newCategory.id));
        scheduleSyncClientL1Cache();
      }
    });
    return newCategory;
  };

  const updateCustomCategory = (id: string, updated: Partial<CustomCategory>) => {
    if (isRecentlyDeleted('customCategories', id)) return;
    const target = customCategoriesRef.current.find(c => c.id === id);
    if (!target) return;
    const expectedUpdatedAt = target.updatedAt;
    const merged: CustomCategory = { ...target, ...updated };
    setCustomCategories(prev => upsertIntoStateList(prev, merged, undefined, false, 'customCategories'));
    persistRecordPermanent('customCategories', 'UPDATE', merged, 'Pembaruan Kategori', { expectedUpdatedAt }).then(res => {
      if (res.skippedDeleted || isRecentlyDeleted('customCategories', id)) {
        setCustomCategories(prev => prev.filter(c => c.id !== id));
        scheduleSyncClientL1Cache();
        return;
      }
      if (res.ok) {
        setCustomCategories(prev => upsertIntoStateList(prev, (res.savedRecord as CustomCategory) || merged, res.replacedId, false, 'customCategories'));
        scheduleSyncClientL1Cache();
      } else {
        const rollbackTarget = (res.conflictLatestRecord as CustomCategory) || target;
        setCustomCategories(prev => upsertIntoStateList(prev, rollbackTarget, undefined, false, 'customCategories'));
      }
    });
  };

  const deleteCustomCategory = (id: string) => {
    markRecentlyDeleted('customCategories', [id]);
    const next = customCategoriesRef.current.filter(c => c.id !== id);
    customCategoriesRef.current = next;
    setCustomCategories(next);
    flushClientL1CacheNow();
    performUserOrAdminSoftDelete('customCategories', id, 'Kategori Tugas').then(res => {
      if (!res.ok) {
        fetchLatestState(true);
      }
    });
  };

  const addTupoksiItem = (role: RoleType, type: 'pokok' | 'tambahan', text: string) => {
    if (!text.trim()) return;
    const prevSnapshot = tupoksiDefinitionsRef.current;
    const currentRoleObj = prevSnapshot[role] || { tupoksiList: [], tugasTambahanList: [] };
    const updatedRoleObj = {
      ...currentRoleObj,
      tupoksiList: type === 'pokok' ? [...currentRoleObj.tupoksiList, text.trim()] : currentRoleObj.tupoksiList,
      tugasTambahanList:
        type === 'tambahan' ? [...currentRoleObj.tugasTambahanList, text.trim()] : currentRoleObj.tugasTambahanList
    };
    const next: TupoksiDefinitionsMap = {
      ...prevSnapshot,
      [role]: updatedRoleObj
    };
    tupoksiDefinitionsRef.current = next;
    setTupoksiDefinitions(next);
    scheduleSyncClientL1Cache();
    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_TUPOKSI',
          payload: { role, ...updatedRoleObj }
        });
        fetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok) {
          scheduleSyncClientL1Cache();
          showActionFeedback(true, 'Butir Tupoksi baru tersimpan permanen untuk akun Anda.');
        } else {
          tupoksiDefinitionsRef.current = prevSnapshot;
          setTupoksiDefinitions(prevSnapshot);
          scheduleSyncClientL1Cache();
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal menyimpan Tupoksi.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      persistDirectAdminState({ tupoksiDefinitions: next }, 'Daftar Tupoksi').then(ok => {
        if (!ok) {
          tupoksiDefinitionsRef.current = prevSnapshot;
          setTupoksiDefinitions(prevSnapshot);
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const updateTupoksiItem = (role: RoleType, type: 'pokok' | 'tambahan', index: number, newText: string) => {
    if (!newText.trim()) return;
    const prevSnapshot = tupoksiDefinitionsRef.current;
    const currentRoleObj = prevSnapshot[role] || { tupoksiList: [], tugasTambahanList: [] };
    const updatedRoleObj = {
      ...currentRoleObj,
      tupoksiList:
        type === 'pokok'
          ? currentRoleObj.tupoksiList.map((item, i) => (i === index ? newText.trim() : item))
          : currentRoleObj.tupoksiList,
      tugasTambahanList:
        type === 'tambahan'
          ? currentRoleObj.tugasTambahanList.map((item, i) => (i === index ? newText.trim() : item))
          : currentRoleObj.tugasTambahanList
    };
    const next: TupoksiDefinitionsMap = {
      ...prevSnapshot,
      [role]: updatedRoleObj
    };
    tupoksiDefinitionsRef.current = next;
    setTupoksiDefinitions(next);
    scheduleSyncClientL1Cache();
    if (storageService.getStaffToken() || (storageService.getAdminToken() && currentUserRef.current)) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_TUPOKSI',
          payload: { role, ...updatedRoleObj }
        });
        fetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok) {
          scheduleSyncClientL1Cache();
          showActionFeedback(true, 'Pembaruan butir Tupoksi tersimpan permanen untuk akun Anda.');
        } else {
          tupoksiDefinitionsRef.current = prevSnapshot;
          setTupoksiDefinitions(prevSnapshot);
          scheduleSyncClientL1Cache();
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal memperbarui Tupoksi.'));
        }
      });
    } else if (storageService.getAdminToken()) {
      persistDirectAdminState({ tupoksiDefinitions: next }, 'Pembaruan Tupoksi').then(ok => {
        if (!ok) {
          tupoksiDefinitionsRef.current = prevSnapshot;
          setTupoksiDefinitions(prevSnapshot);
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const deleteTupoksiItem = (role: RoleType, type: 'pokok' | 'tambahan', indexOrText: number | string) => {
    const hasStaffSession = Boolean(storageService.getStaffToken());
    const hasAdminSession = Boolean(storageService.getAdminToken());
    if (!hasStaffSession && !hasAdminSession) {
      showActionFeedback(false, 'Silakan masuk terlebih dahulu agar penghapusan butir Tupoksi tersimpan permanen.');
      return;
    }
    const prevSnapshot = tupoksiDefinitionsRef.current;
    const currentRoleObj = prevSnapshot[role] || OFFICIAL_TUPOKSI_DEFINITIONS[role];
    let updatedPokok = [...(currentRoleObj.tupoksiList || [])];
    let updatedTambahan = [...(currentRoleObj.tugasTambahanList || [])];
    if (type === 'pokok') {
      updatedPokok =
        typeof indexOrText === 'number'
          ? updatedPokok.filter((_, i) => i !== indexOrText)
          : updatedPokok.filter(item => item !== indexOrText);
    } else {
      updatedTambahan =
        typeof indexOrText === 'number'
          ? updatedTambahan.filter((_, i) => i !== indexOrText)
          : updatedTambahan.filter(item => item !== indexOrText);
    }
    const updatedRoleObj = { tupoksiList: updatedPokok, tugasTambahanList: updatedTambahan };
    const next: TupoksiDefinitionsMap = {
      ...prevSnapshot,
      [role]: updatedRoleObj
    };
    tupoksiDefinitionsRef.current = next;
    setTupoksiDefinitions(next);
    scheduleSyncClientL1Cache();

    if (hasStaffSession || (hasAdminSession && currentUserRef.current)) {
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        const res = await storageService.staffSelfSave({
          actionType: 'SAVE_TUPOKSI',
          payload: { role, ...updatedRoleObj }
        });
        fetchSeqRef.current += 1;
        setSyncStatus(res.status === 0 ? 'offline' : 'synced');
        if (res.ok) {
          scheduleSyncClientL1Cache();
          showActionFeedback(true, 'Butir Tupoksi berhasil dihapus dan tersimpan permanen untuk akun Anda.');
        } else {
          tupoksiDefinitionsRef.current = prevSnapshot;
          setTupoksiDefinitions(prevSnapshot);
          scheduleSyncClientL1Cache();
          showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal menghapus butir Tupoksi.'));
        }
      });
    } else if (hasAdminSession) {
      persistDirectAdminState({ tupoksiDefinitions: next }, 'Hapus Butir Tupoksi').then(ok => {
        if (ok) {
          showActionFeedback(true, 'Butir Tupoksi berhasil dihapus dari Database Admin.');
        } else {
          tupoksiDefinitionsRef.current = prevSnapshot;
          setTupoksiDefinitions(prevSnapshot);
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const resetTupoksiToDefault = (role?: RoleType) => {
    const hasStaffSession = Boolean(storageService.getStaffToken());
    const hasAdminSession = Boolean(storageService.getAdminToken());
    if (!hasStaffSession && !hasAdminSession) {
      showActionFeedback(false, 'Silakan masuk terlebih dahulu untuk mengatur ulang Tupoksi.');
      return;
    }
    const prevSnapshot = tupoksiDefinitionsRef.current;
    const next: TupoksiDefinitionsMap = role
      ? {
          ...prevSnapshot,
          [role]: {
            tupoksiList: [...OFFICIAL_TUPOKSI_DEFINITIONS[role].tupoksiList],
            tugasTambahanList: [...OFFICIAL_TUPOKSI_DEFINITIONS[role].tugasTambahanList]
          }
        }
      : JSON.parse(JSON.stringify(OFFICIAL_TUPOKSI_DEFINITIONS));
    tupoksiDefinitionsRef.current = next;
    setTupoksiDefinitions(next);
    scheduleSyncClientL1Cache();

    if (hasStaffSession || (hasAdminSession && currentUserRef.current)) {
      const rolesToReset: RoleType[] = role ? [role] : ['TU', 'PENJAGA', 'SERVICE', 'PERPUS', 'LAB_IPA'];
      enqueueWrite(async () => {
        fetchSeqRef.current += 1;
        setSyncStatus('saving');
        let allOk = true;
        for (const r of rolesToReset) {
          const res = await storageService.staffSelfSave({
            actionType: 'SAVE_TUPOKSI',
            payload: { role: r, ...next[r] }
          });
          if (!res.ok) allOk = false;
        }
        fetchSeqRef.current += 1;
        setSyncStatus('synced');
        if (allOk) {
          scheduleSyncClientL1Cache();
          showActionFeedback(true, 'Daftar Tupoksi dikembalikan ke standar awal untuk akun Anda.');
        } else {
          tupoksiDefinitionsRef.current = prevSnapshot;
          setTupoksiDefinitions(prevSnapshot);
          scheduleSyncClientL1Cache();
          showActionFeedback(false, 'Sebagian data Tupoksi gagal disimpan ulang ke server.');
        }
      });
    } else if (hasAdminSession) {
      persistDirectAdminState({ tupoksiDefinitions: next }, 'Reset Tupoksi').then(ok => {
        if (ok) {
          showActionFeedback(true, 'Daftar Tupoksi dikembalikan ke standar awal.');
        } else {
          tupoksiDefinitionsRef.current = prevSnapshot;
          setTupoksiDefinitions(prevSnapshot);
          scheduleSyncClientL1Cache();
        }
      });
    }
  };

  const generateMonthlyReportFromTasks = (
    role: RoleType,
    month: number,
    year: number,
    forceFresh: boolean = false
  ): MonthlyReport => {
    return buildMonthlyReportObject(tasks, role, month, year, effectiveSchoolConfig, monthlyReports, forceFresh);
  };

  const generateAnnualReportFromMonthly = (
    role: RoleType,
    year: number,
    forceFresh: boolean = false
  ): AnnualReport => {
    const activeUserKey = getUserIsolationKey(currentUserRef.current);
    const existing =
      (activeUserKey
        ? annualReports.find(r => r.role === role && r.year === year && r.ownerUserId === activeUserKey)
        : undefined) || annualReports.find(r => r.role === role && r.year === year);
    if (existing && !forceFresh) return existing;

    const formattedManualDate = `${effectiveSchoolConfig.kabupatenKota || 'Teluk'}, 31 Desember ${year}`;
    const bundle = generateAnnualNarrativeBundle({
      role,
      year,
      tasks,
      monthlyReports,
      libraryBooks,
      libraryMembers,
      libraryMemberStats,
      schoolConfig: effectiveSchoolConfig
    });
    const userSuffix = activeUserKey ? `-${activeUserKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(-8)}` : '';

    return {
      id: existing?.id || `ann-rep-${role.toLowerCase()}-${year}${userSuffix}-${Date.now().toString(36).slice(-4)}`,
      role,
      year,
      manualDocDate: existing?.manualDocDate || formattedManualDate,
      summary: bundle.summary,
      annualMilestones: bundle.annualMilestones,
      obstacles: bundle.obstacles,
      solutions: bundle.solutions,
      strategicRecommendations: bundle.strategicRecommendations,
      approvalStatus: existing?.approvalStatus || 'diajukan',
      ...(existing?.approvedByKepsekDate ? { approvedByKepsekDate: existing.approvedByKepsekDate } : {}),
      ...(currentUserRef.current?.id
        ? { ownerUserId: currentUserRef.current.id, ownerUsername: currentUserRef.current.username }
        : {})
    };
  };

  const exportBackupJson = () => {
    if (storageService.getAdminToken()) {
      storageService.downloadServerBackup();
      return;
    }
    const backupData = {
      version: '2.0',
      note: 'Ekspor tampilan data operator (bukan cadangan database inti Admin).',
      exportedAt: new Date().toISOString(),
      schoolConfig: effectiveSchoolConfig,
      tasks,
      inventories,
      libraryBooks,
      libraryMembers,
      libraryMemberStats,
      monthlyReports,
      annualReports,
      archives,
      beritaAcaraHistory,
      tuAdminRecords
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ekspor-siops-operator-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const restoreFromBackupJson = (jsonData: any): boolean => {
    if (!storageService.getAdminToken()) {
      showActionFeedback(
        false,
        'Pemulihan (Restore) database penuh hanya dapat dilakukan melalui Panel Admin Database Satu Pintu.'
      );
      return false;
    }
    storageService.adminRestoreBackup({ uploadedSnapshot: jsonData }).then(res => {
      if (res.ok) {
        showActionFeedback(true, 'Cadangan database berhasil dipulihkan!');
        refreshAdminDashboard();
      } else {
        showActionFeedback(false, formatApiErrorMessage(res.error, 'Gagal memulihkan file JSON cadangan.'));
      }
    });
    return true;
  };

  const resetToDefaultData = () => {
    if (!storageService.getAdminToken()) {
      showActionFeedback(
        false,
        'Reset data penuh dinonaktifkan untuk non-admin! Gunakan Panel Admin jika perlu memulihkan atau mengembalikan cadangan.'
      );
      return;
    }
    const defaultPayload = {
      tasks: initialTasks,
      inventories: initialInventories,
      libraryBooks: initialLibraryBooks,
      libraryMembers: initialLibraryMembers,
      libraryMemberStats: initialLibraryMemberStats,
      monthlyReports: initialMonthlyReports,
      annualReports: initialAnnualReports,
      archives: initialArchives,
      schoolConfig: initialSchoolConfig
    };
    persistDirectAdminState(defaultPayload, 'Reset Data Operasional');
  };

  // =========================================================================
  // SERVER-BACKED AUTHENTICATION & ADMIN GOVERNANCE
  // =========================================================================

  const registerAccessUser = async (payload: {
    namaLengkap: string;
    username: string;
    role: RoleType;
    password: string;
    schoolIdentity?: UserSchoolIdentity;
  }): Promise<AuthActionResult> => {
    const res = await storageService.authRegister(payload);
    if (!res.ok) {
      return {
        ok: false,
        message: formatApiErrorMessage(res.error ?? res.data?.message, 'Pendaftaran gagal.')
      };
    }
    const registered = res.data?.user;
    if (registered) {
      setTrackedUsername(registered.username);
      setTrackedUserAccount(registered);
      if (registered.status !== 'APPROVED') {
        setApprovedSchoolHeader(null);
      }
    }
    await fetchLatestState(true);
    return {
      ok: true,
      user: registered,
      message: formatApiErrorMessage(res.data?.message, 'Pendaftaran berhasil dikirim ke Database Admin.')
    };
  };

  const loginAccessUser = async (payload: {
    username: string;
    password: string;
    expectedRole?: RoleType;
  }): Promise<AuthActionResult> => {
    const res = await storageService.authLogin(payload);
    if (!res.ok) {
      return {
        ok: false,
        message: formatApiErrorMessage(res.error ?? res.data?.message, 'Gagal masuk ke sistem.')
      };
    }
    if (res.data?.isAdmin) {
      setIsAdminAuthenticated(true);
      if (res.data.adminProfile) {
        setAdminProfile(res.data.adminProfile);
      }
      setSessionExpiredNotice(null);
      await refreshAdminDashboard();
      return {
        ok: true,
        isAdmin: true,
        adminProfile: res.data.adminProfile || null,
        message: formatApiErrorMessage(res.data.message, 'Autentikasi Admin berhasil.')
      };
    }
    if (!res.data?.user) {
      return {
        ok: false,
        message: formatApiErrorMessage(res.error ?? res.data?.message, 'Gagal masuk ke sistem.')
      };
    }
    const loggedInUser = res.data.user;
    currentUserRef.current = loggedInUser;
    setTrackedUsername(loggedInUser.username);
    setTrackedUserAccount(loggedInUser);
    setApprovedSchoolHeader((res.data as any).approvedSchoolHeader || null);
    setCurrentUser(loggedInUser);
    setCurrentRole(loggedInUser.role);
    setRoleSubTab(loggedInUser.role, 'overview');
    setActiveNavTab('dashboard');
    setSessionExpiredNotice(null);

    await fetchLatestState(true);
    return {
      ok: true,
      user: loggedInUser,
      approvedSchoolHeader: (res.data as any).approvedSchoolHeader || null,
      requiresPasswordChange: Boolean(res.data.requiresPasswordChange),
      message: formatApiErrorMessage(res.data.message, `Selamat datang, ${loggedInUser.namaLengkap}!`)
    };
  };

  const logoutAccessUser = () => {
    const prevUserId = currentUserRef.current?.id;
    clearDeletedTombstones();
    void clearScopedClientCache(resolveCacheScopeKey(prevUserId, false));
    storageService.setStaffToken(null);
    if (storageService.getAdminToken()) {
      storageService.adminAuthRefresh();
    } else {
      storageService.authLogout();
    }
    currentUserRef.current = null;
    setCurrentUser(null);
    setCurrentRole(null);
    setActiveNavTab('dashboard');
    setSessionExpiredNotice(null);
    setIsOfflineCacheMode(false);
    // Clear previous user's scoped workspace data cleanly before re-hydrating
    setTasks(initialTasks);
    setInventories(initialInventories);
    setMonthlyReports(initialMonthlyReports);
    setAnnualReports(initialAnnualReports);
    setArchives(initialArchives);
    setBeritaAcaraHistory([]);
    setSchoolConfig(initialSchoolConfig);
    setTupoksiDefinitions(JSON.parse(JSON.stringify(OFFICIAL_TUPOKSI_DEFINITIONS)));
    setCustomCategories(initialCustomCategories);
    setLibraryBooks(initialLibraryBooks);
    setLibraryMembers(initialLibraryMembers);
    setLibraryMemberStats(EMPTY_LIBRARY_MEMBER_STATS);
    setUserServiceBackgrounds({});
    fetchLatestState();
  };

  const getServiceBackground = useCallback(
    (role: RoleType): BackgroundConfig | null => {
      const userKey = getUserIsolationKey(currentUser) || (isAdminAuthenticated ? 'admin-root' : null);
      if (!userKey) return null;
      const altKey = currentUser?.username ? `user:${currentUser.username.trim().toLowerCase()}` : null;
      const entry =
        userServiceBackgrounds[`${userKey}:${role}`] ||
        (altKey ? userServiceBackgrounds[`${altKey}:${role}`] : undefined) ||
        userServiceBackgrounds[userKey] ||
        null;
      if (!entry || entry.deleted || entry.mode === 'default') return null;
      return entry;
    },
    [currentUser, isAdminAuthenticated, userServiceBackgrounds]
  );

  const saveServiceBackground = async (
    role: RoleType,
    config: BackgroundConfig
  ): Promise<{ ok: boolean; message: string }> => {
    const userKey = getUserIsolationKey(currentUserRef.current) || (isAdminAuthenticated ? 'admin-root' : null);
    if (!userKey || (!storageService.getStaffToken() && !storageService.getAdminToken())) {
      const msg = 'Sesi akun tidak aktif. Silakan masuk ulang untuk menyimpan background layanan.';
      showActionFeedback(false, msg);
      return { ok: false, message: msg };
    }
    return enqueueWrite(async () => {
      fetchSeqRef.current += 1;
      setSyncStatus('saving');
      const res = await storageService.staffSelfSave({
        actionType: 'SAVE_SERVICE_BACKGROUND',
        role,
        payload: { ...config, role }
      });
      fetchSeqRef.current += 1;
      setSyncStatus(res.ok ? 'synced' : 'offline');
      if (res.ok && res.data?.entry) {
        const sKey = res.data.storageKey || `${userKey}:${role}`;
        setUserServiceBackgrounds(prev => {
          const next = { ...prev, [sKey]: res.data!.entry };
          userServiceBackgroundsRef.current = next;
          return next;
        });
        scheduleSyncClientL1Cache();
        const msg = formatApiErrorMessage(res.data.message, 'Background layanan berhasil disimpan permanen.');
        showActionFeedback(true, msg);
        return { ok: true, message: msg };
      }
      const errMsg = formatApiErrorMessage(res.error, 'Gagal menyimpan background layanan ke server.');
      showActionFeedback(false, errMsg);
      return { ok: false, message: errMsg };
    });
  };

  const resetServiceBackground = async (
    role: RoleType
  ): Promise<{ ok: boolean; message: string }> => {
    const userKey = getUserIsolationKey(currentUserRef.current) || (isAdminAuthenticated ? 'admin-root' : null);
    if (!userKey || (!storageService.getStaffToken() && !storageService.getAdminToken())) {
      const msg = 'Sesi akun tidak aktif. Silakan masuk ulang untuk mengatur ulang background layanan.';
      showActionFeedback(false, msg);
      return { ok: false, message: msg };
    }
    return enqueueWrite(async () => {
      fetchSeqRef.current += 1;
      setSyncStatus('saving');
      const res = await storageService.staffSelfSave({
        actionType: 'RESET_SERVICE_BACKGROUND',
        role,
        payload: { role }
      });
      fetchSeqRef.current += 1;
      setSyncStatus(res.ok ? 'synced' : 'offline');
      if (res.ok) {
        const sKey = res.data?.storageKey || `${userKey}:${role}`;
        setUserServiceBackgrounds(prev => {
          const next = {
            ...prev,
            [sKey]: res.data?.entry || { mode: 'default', presetId: 'default', deleted: true, role }
          };
          userServiceBackgroundsRef.current = next;
          return next;
        });
        scheduleSyncClientL1Cache();
        const msg = formatApiErrorMessage(res.data?.message, 'Background layanan dikembalikan ke tampilan standar.');
        showActionFeedback(true, msg);
        return { ok: true, message: msg };
      }
      const errMsg = formatApiErrorMessage(res.error, 'Gagal mengatur ulang background layanan.');
      showActionFeedback(false, errMsg);
      return { ok: false, message: errMsg };
    });
  };

  // =========================================================================
  // PENGATURAN CETAK TERPADU UNTUK SEMUA LAYANAN OPERATOR
  // =========================================================================
  const [isPrintSettingsOpen, setIsPrintSettingsOpen] = useState<boolean>(false);
  const [printSettingsMap, setPrintSettingsMap] = useState<Record<string, OperatorPrintSettings>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PRINT_SETTINGS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return {};
  });

  const activePrintStorageKey = useMemo(() => {
    const userKey = getUserIsolationKey(currentUser) || (isAdminAuthenticated ? 'admin-root' : 'guest');
    const roleKey = currentRole || 'TU';
    return `${userKey}:${roleKey}`;
  }, [currentUser, isAdminAuthenticated, currentRole]);

  const printSettings = useMemo<OperatorPrintSettings>(() => {
    const stored = printSettingsMap[activePrintStorageKey];
    if (!stored) return DEFAULT_OPERATOR_PRINT_SETTINGS;
    return {
      ...DEFAULT_OPERATOR_PRINT_SETTINGS,
      ...stored
    };
  }, [printSettingsMap, activePrintStorageKey]);

  const updatePrintSettings = useCallback(
    (updates: Partial<OperatorPrintSettings>, targetRole?: RoleType) => {
      const userKey = getUserIsolationKey(currentUser) || (isAdminAuthenticated ? 'admin-root' : 'guest');
      const roleKey = targetRole || currentRole || 'TU';
      const storageKey = `${userKey}:${roleKey}`;
      setPrintSettingsMap(prev => {
        const current = prev[storageKey]
          ? { ...DEFAULT_OPERATOR_PRINT_SETTINGS, ...prev[storageKey] }
          : DEFAULT_OPERATOR_PRINT_SETTINGS;
        const merged: OperatorPrintSettings = {
          ...current,
          ...updates,
          updatedAt: new Date().toISOString()
        };
        const nextMap = { ...prev, [storageKey]: merged };
        try {
          localStorage.setItem(STORAGE_KEYS.PRINT_SETTINGS, JSON.stringify(nextMap));
        } catch {
          // Ignore quota error
        }
        return nextMap;
      });
    },
    [currentUser, isAdminAuthenticated, currentRole]
  );

  const resetPrintSettings = useCallback(
    (targetRole?: RoleType) => {
      const userKey = getUserIsolationKey(currentUser) || (isAdminAuthenticated ? 'admin-root' : 'guest');
      const roleKey = targetRole || currentRole || 'TU';
      const storageKey = `${userKey}:${roleKey}`;
      setPrintSettingsMap(prev => {
        const nextMap = {
          ...prev,
          [storageKey]: { ...DEFAULT_OPERATOR_PRINT_SETTINGS, updatedAt: new Date().toISOString() }
        };
        try {
          localStorage.setItem(STORAGE_KEYS.PRINT_SETTINGS, JSON.stringify(nextMap));
        } catch {
          // Ignore quota error
        }
        return nextMap;
      });
    },
    [currentUser, isAdminAuthenticated, currentRole]
  );

  // Sync @page & print density dynamically across all operator services
  useEffect(() => {
    const styleId = 'siops-dynamic-print-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    const pageSizeCss =
      printSettings.paperSize === 'F4'
        ? printSettings.orientation === 'landscape'
          ? '330mm 215mm'
          : '215mm 330mm'
        : printSettings.orientation === 'landscape'
        ? 'A4 landscape'
        : 'A4 portrait';

    const pageMarginCss =
      printSettings.marginPreset === 'full_kertas'
        ? '6mm 8mm 7mm 8mm'
        : '10mm 12mm 10mm 12mm';

    const basePt = Number((9.5 * ((printSettings.fontScale || 95) / 100)).toFixed(2));
    const tableCellPad = printSettings.density === 'padat' ? '2px 4px' : '4px 6px';
    const lineHeightCss = printSettings.density === 'padat' ? '1.22' : '1.32';

    styleEl.textContent = `
      :root {
        --siops-print-margin: ${pageMarginCss};
      }
      @media print {
        @page {
          size: ${pageSizeCss};
          margin: 0 !important;
          @top-left { content: none !important; }
          @top-center { content: none !important; }
          @top-right { content: none !important; }
          @bottom-left { content: none !important; }
          @bottom-center { content: none !important; }
          @bottom-right { content: none !important; }
        }
        html {
          margin: 0 !important;
          padding: 0 !important;
        }
        body {
          margin: 0 !important;
          padding: ${pageMarginCss} !important;
          box-sizing: border-box !important;
          font-size: ${basePt}pt !important;
          line-height: ${lineHeightCss} !important;
        }
        body:has(.print-sheet-segmented) {
          padding: 0 !important;
        }
        .print-sheet-segmented {
          padding: ${pageMarginCss} !important;
          box-sizing: border-box !important;
        }
        .print-page td, .print-page th {
          padding: ${tableCellPad} !important;
        }
      }
    `;
  }, [printSettings]);

  // Suppress app title on direct browser print across all operational services
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let savedTitle: string | null = null;
    const handleBeforePrint = () => {
      if (savedTitle === null) {
        savedTitle = document.title;
        document.title = '\u200B';
      }
    };
    const handleAfterPrint = () => {
      if (savedTitle !== null) {
        document.title = savedTitle;
        savedTitle = null;
      }
    };
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      handleAfterPrint();
    };
  }, []);

  const requestPasswordReset = async (payload: { username: string; note?: string }): Promise<AuthActionResult> => {
    const res = await storageService.authRequestReset(payload);
    if (!res.ok) {
      return {
        ok: false,
        message: formatApiErrorMessage(res.error ?? res.data?.message, 'Gagal mengirim permintaan reset sandi.')
      };
    }
    setTrackedUsername(payload.username.trim());
    return {
      ok: true,
      message: formatApiErrorMessage(res.data?.message, 'Permintaan reset sandi berhasil dikirim ke Admin Database.')
    };
  };

  const lookupTrackedAccount = async (username: string): Promise<AuthActionResult> => {
    const clean = username.trim();
    const res = await storageService.authStatusLookup(clean);
    if (!res.ok || !res.data?.user) {
      return {
        ok: false,
        message: formatApiErrorMessage(res.error, `Nama pengguna "@${clean}" belum terdaftar di sistem.`)
      };
    }
    const header =
      res.data.user.status === 'APPROVED' ? res.data.approvedSchoolHeader || null : null;
    setTrackedUsername(res.data.user.username);
    setTrackedUserAccount(res.data.user);
    setApprovedSchoolHeader(header);
    return {
      ok: true,
      user: res.data.user,
      approvedSchoolHeader: header,
      message: `Status akun "@${res.data.user.username}" ditemukan.`
    };
  };

  const updateAccessUserPassword = async (userId: string, newPassword: string): Promise<AuthActionResult> => {
    if (storageService.getAdminToken()) {
      const res = await storageService.adminUserAction(userId, 'set-password', newPassword);
      if (res.ok) {
        await refreshAdminDashboard();
        return {
          ok: true,
          user: res.data?.user,
          message: formatApiErrorMessage(res.data?.message, 'Sandi akun diperbarui.')
        };
      }
      return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal memperbarui sandi akun.') };
    }

    const res = await storageService.authChangePassword(newPassword);
    if (res.ok && res.data?.user) {
      setCurrentUser(res.data.user);
      setTrackedUserAccount(res.data.user);
      return {
        ok: true,
        user: res.data.user,
        message: formatApiErrorMessage(res.data?.message, 'Sandi baru berhasil disimpan.')
      };
    }
    return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal memperbarui sandi.') };
  };

  const completePasswordResetWithNewPassword = async (
    _userId: string,
    newPassword: string
  ): Promise<AuthActionResult> => {
    const res = await storageService.authChangePassword(newPassword);
    if (res.ok && res.data?.user) {
      setCurrentUser(res.data.user);
      setTrackedUserAccount(res.data.user);
      return {
        ok: true,
        user: res.data.user,
        message: formatApiErrorMessage(res.data?.message, 'Sandi baru berhasil disimpan!')
      };
    }
    return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal menyimpan sandi baru.') };
  };

  // Admin Console Auth & Governance Actions
  const claimAdminPassword = async (password: string): Promise<AuthActionResult> => {
    const res = await storageService.adminAuthClaim(password);
    if (!res.ok) {
      return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal menetapkan sandi Admin Utama.') };
    }
    setIsAdminAuthenticated(true);
    setAdminAuthStatus(prev => ({ ...prev, isClaimed: true, setupRequired: false }));
    setSessionExpiredNotice(null);
    await refreshAdminDashboard();
    return { ok: true, message: formatApiErrorMessage(res.data?.message, 'Sandi Admin Utama aktif!') };
  };

  const loginAdminSession = async (username: string, password: string): Promise<AuthActionResult> => {
    const res = await storageService.adminAuthLogin(username, password);
    if (!res.ok) {
      if (res.data?.setupRequired) {
        setAdminAuthStatus(prev => ({ ...prev, setupRequired: true, isClaimed: false }));
      }
      return { ok: false, message: formatApiErrorMessage(res.error, 'Username atau sandi Admin tidak sesuai!') };
    }
    setIsAdminAuthenticated(true);
    if (res.data?.adminProfile) {
      setAdminProfile(res.data.adminProfile);
    }
    setSessionExpiredNotice(null);
    await refreshAdminDashboard();
    return {
      ok: true,
      adminProfile: res.data?.adminProfile || null,
      message: formatApiErrorMessage(res.data?.message, 'Berhasil masuk ke Database Admin Satu Pintu.')
    };
  };

  const logoutAdminSession = () => {
    clearDeletedTombstones();
    void clearScopedClientCache('admin');
    storageService.setAdminToken(null);
    if (storageService.getStaffToken()) {
      storageService.authRefresh();
    } else {
      storageService.authLogout();
    }
    setIsAdminAuthenticated(false);
    setAdminProfile(null);
    setIsOfflineCacheMode(false);
    fetchLatestState();
  };

  const approveAccessUser = async (userId: string, assignedPassword?: string): Promise<AuthActionResult> => {
    const res = await storageService.adminUserAction(userId, 'approve', assignedPassword);
    if (res.ok) {
      await refreshAdminDashboard(true);
      return {
        ok: true,
        user: res.data?.user,
        message: formatApiErrorMessage(res.data?.message, 'Akun disetujui.')
      };
    }
    return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal menyetujui akun.') };
  };

  const rejectAccessUser = async (userId: string): Promise<AuthActionResult> => {
    const res = await storageService.adminUserAction(userId, 'reject');
    if (res.ok) {
      await refreshAdminDashboard(true);
      return {
        ok: true,
        user: res.data?.user,
        message: formatApiErrorMessage(res.data?.message, 'Akun ditolak.')
      };
    }
    return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal menolak akun.') };
  };

  const deleteAccessUser = async (userId: string): Promise<AuthActionResult> => {
    markRecentlyDeleted('accessUsers', [userId]);
    const next = accessUsersRef.current.filter(u => u.id !== userId);
    accessUsersRef.current = next;
    setAccessUsers(next);
    flushClientL1CacheNow();
    const ok = await storageService.deleteAccessUser(userId);
    if (ok) {
      await refreshAdminDashboard(true);
      flushClientL1CacheNow();
      return { ok: true, message: 'Akun dipindahkan ke Arsip Sementara (Soft-Delete).' };
    }
    unmarkRecentlyDeleted('accessUsers', [userId]);
    await fetchLatestState(true);
    return { ok: false, message: 'Gagal menghapus akun.' };
  };

  const createAccessUserByAdmin = async (payload: {
    namaLengkap: string;
    username: string;
    role: RoleType;
    password: string;
    status?: UserAccountStatus;
    schoolIdentity?: UserSchoolIdentity;
  }): Promise<AuthActionResult> => {
    const res = await storageService.adminCreateUser(payload);
    if (res.ok) {
      await refreshAdminDashboard();
      return {
        ok: true,
        user: res.data?.user,
        message: formatApiErrorMessage(res.data?.message, 'Pengguna berhasil ditambahkan.')
      };
    }
    return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal menambahkan pengguna.') };
  };

  const updateAccessRules = async (updates: Partial<AccessSecurityRules>): Promise<AuthActionResult> => {
    const res = await storageService.adminUpdateSecurityRules(updates);
    if (res.ok) {
      if (res.data?.accessRules) setAccessRules(res.data.accessRules);
      await refreshAdminDashboard();
      return { ok: true, message: 'Aturan keamanan akses diperbarui.' };
    }
    return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal memperbarui aturan keamanan.') };
  };

  const updateAdminPassword = async (newPassword: string): Promise<AuthActionResult> => {
    const res = await storageService.adminAuthChangePassword(newPassword);
    if (res.ok) {
      await refreshAdminDashboard();
      await refreshAdminAuthStatus();
      return {
        ok: true,
        message: formatApiErrorMessage(res.data?.message, 'Sandi Admin berhasil diperbarui.')
      };
    }
    return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal memperbarui sandi Admin.') };
  };

  const requestAdminEmailReset = async (email: string): Promise<AuthActionResult> => {
    const res = await storageService.adminRequestEmailReset(email);
    if (!res.ok) {
      return {
        ok: false,
        emailProviderMissing: Boolean((res.data as any)?.emailProviderMissing),
        message: formatApiErrorMessage(
          res.error ?? res.data?.message,
          'Gagal memproses permintaan reset sandi Admin via email.'
        )
      };
    }
    return {
      ok: true,
      message: formatApiErrorMessage(
        res.data?.message,
        'Jika email sesuai, kode verifikasi 6 digit telah dikirim.'
      )
    };
  };

  const confirmAdminEmailReset = async (payload: {
    email: string;
    code: string;
    newUsername: string;
    newPassword: string;
  }): Promise<AuthActionResult> => {
    const res = await storageService.adminConfirmEmailReset(payload);
    if (!res.ok) {
      return {
        ok: false,
        message: formatApiErrorMessage(
          res.error ?? res.data?.message,
          'Gagal memverifikasi kode reset Admin.'
        )
      };
    }
    setIsAdminAuthenticated(true);
    if (res.data?.adminProfile) {
      setAdminProfile(res.data.adminProfile);
    }
    setSessionExpiredNotice(null);
    await refreshAdminDashboard();
    await refreshAdminAuthStatus();
    return {
      ok: true,
      adminProfile: res.data?.adminProfile || null,
      message: formatApiErrorMessage(
        res.data?.message,
        'Username dan sandi Admin berhasil direset!'
      )
    };
  };

  const updateAdminProfile = async (payload: {
    currentPassword: string;
    newUsername: string;
    newEmail?: string;
    newRecoveryEmail?: string;
    newNamaLengkap?: string;
    newPassword?: string;
  }): Promise<AuthActionResult> => {
    const res = await storageService.adminAuthUpdateProfile(payload);
    if (res.ok) {
      if (res.data?.adminProfile) {
        setAdminProfile(res.data.adminProfile);
      }
      await refreshAdminDashboard();
      await refreshAdminAuthStatus();
      return {
        ok: true,
        adminProfile: res.data?.adminProfile || null,
        message: formatApiErrorMessage(
          res.data?.message,
          'Profil dan kredensial Admin berhasil diperbarui.'
        )
      };
    }
    return {
      ok: false,
      message: formatApiErrorMessage(res.error, 'Gagal memperbarui profil dan kredensial Admin.')
    };
  };

  const issueResetPasswordByAdmin = async (
    userId: string,
    tempResetPassword: string
  ): Promise<AuthActionResult> => {
    const res = await storageService.adminUserAction(userId, 'reset-password', tempResetPassword);
    if (res.ok) {
      await refreshAdminDashboard();
      return {
        ok: true,
        user: res.data?.user,
        message: formatApiErrorMessage(res.data?.message, 'Sandi reset diterbitkan.')
      };
    }
    return { ok: false, message: formatApiErrorMessage(res.error, 'Gagal menerbitkan sandi reset.') };
  };

  return (
    <AppContext.Provider
      value={{
        currentRole,
        setCurrentRole,
        tasks,
        addTask,
        updateTask,
        deleteTask,
        deleteMultipleTasks,
        importTasks,
        inventories,
        addInventory,
        updateInventory,
        deleteInventory,
        deleteMultipleInventories,
        importInventories,
        libraryBooks,
        addLibraryBook,
        updateLibraryBook,
        deleteLibraryBook,
        deleteMultipleLibraryBooks,
        importLibraryBooks,
        libraryMembers,
        addLibraryMember,
        updateLibraryMember,
        deleteLibraryMember,
        deleteMultipleLibraryMembers,
        importLibraryMembers,
        libraryMemberStats,
        updateLibraryMemberStats,
        monthlyReports,
        saveMonthlyReport,
        annualReports,
        saveAnnualReport,
        archives,
        addArchive,
        updateArchive,
        deleteArchive,
        archiveReport,
        beritaAcaraHistory,
        saveBeritaAcaraRecord,
        deleteBeritaAcaraRecord,
        tuAdminRecords,
        saveTuAdminRecord,
        importTuAdminRecords,
        deleteTuAdminRecord,
        deleteMultipleTuAdminRecords,
        schoolConfig,
        effectiveSchoolConfig,
        hasCustomLetterhead,
        hasCustomSignature,
        updateSchoolConfig,
        saveUserLetterhead,
        resetUserLetterhead,
        saveUserSignature,
        resetUserSignature,
        tupoksiDefinitions,
        addTupoksiItem,
        updateTupoksiItem,
        deleteTupoksiItem,
        resetTupoksiToDefault,
        customCategories,
        addCustomCategory,
        updateCustomCategory,
        deleteCustomCategory,
        getRoleCustomCategories,
        getCategoryLabel,
        roleSubTabs,
        setRoleSubTab,
        lastAddedTaskMonthYear,
        setLastAddedTaskMonthYear,
        generateMonthlyReportFromTasks,
        generateAnnualReportFromMonthly,
        activeNavTab,
        setActiveNavTab,
        resetToDefaultData,
        exportBackupJson,
        restoreFromBackupJson,
        rolePins,
        verifyRolePin,
        updateRolePin,
        accessUsers,
        approvedRoleCounts,
        accessRules,
        currentUser,
        setCurrentUser,
        registerAccessUser,
        loginAccessUser,
        logoutAccessUser,
        approveAccessUser,
        rejectAccessUser,
        deleteAccessUser,
        updateAccessUserPassword,
        createAccessUserByAdmin,
        updateAccessRules,
        updateAdminPassword,
        updateAdminProfile,
        requestPasswordReset,
        issueResetPasswordByAdmin,
        completePasswordResetWithNewPassword,
        lookupTrackedAccount,
        trackedUsername,
        setTrackedUsername,
        trackedUserAccount,
        approvedSchoolHeader,
        refreshAccessState,
        syncStatus,
        isOfflineCacheMode,
        clientCacheMeta,
        serverStorageMode,
        cloudPersistent,
        storageBackendInfo,
        isInitialLoading,
        connectionError,
        retryConnection,
        clearDeletedTombstones,
        adminDeleteRecordManaged,
        siteSettings,
        databaseCapacitySummary,
        customDatabases,
        customDatabaseRecords,
        staffSubmissions,
        isAdminAuthenticated,
        adminProfile,
        adminAuthStatus,
        adminDashboardData,
        refreshAdminAuthStatus,
        claimAdminPassword,
        loginAdminSession,
        requestAdminEmailReset,
        confirmAdminEmailReset,
        logoutAdminSession,
        refreshAdminDashboard,
        actionFeedback,
        clearActionFeedback,
        sessionExpiredNotice,
        clearSessionExpiredNotice,
        userServiceBackgrounds,
        getServiceBackground,
        saveServiceBackground,
        resetServiceBackground,
        printSettings,
        updatePrintSettings,
        resetPrintSettings,
        isPrintSettingsOpen,
        setIsPrintSettingsOpen
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp harus digunakan di dalam AppProvider');
  return ctx;
};
