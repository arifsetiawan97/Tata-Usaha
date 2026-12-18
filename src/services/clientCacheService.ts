import { AppStateData } from './storageService';

const IDB_NAME = 'siops_tiered_cache_v1';
const IDB_VERSION = 1;
const STORE_NAME = 'modules';
const LS_FALLBACK_PREFIX = 'siops_l1_cache_v1:';

export type ClientCacheEngine = 'IndexedDB' | 'localStorage' | 'none';

export interface ClientCacheMeta {
  engine: ClientCacheEngine;
  cachedAt: string | null;
  moduleCount: number;
  approxBytes: number;
}

const CACHED_MODULE_KEYS = [
  'siteSettings',
  'accessRules',
  'approvedRoleCounts',
  'databaseCapacitySummary',
  'schoolConfig',
  'tasks',
  'inventories',
  'monthlyReports',
  'annualReports',
  'archives',
  'beritaAcaraHistory',
  'tuAdminRecords',
  'tupoksiDefinitions',
  'userTupoksiDefinitions',
  'customCategories',
  'libraryBooks',
  'libraryMembers',
  'libraryMemberStats',
  'userLibraryMemberStats',
  'userServiceBackgrounds',
  'customDatabases',
  'customDatabaseRecords'
] as const;

export function resolveCacheScopeKey(userId?: string | null, isAdmin = false): string {
  const cleanUser = String(userId || '').trim();
  if (cleanUser) return `staff:${cleanUser}`;
  if (isAdmin) return 'admin';
  return 'public';
}

function sanitizeSchoolConfigForCache(raw: any): any {
  if (!raw || typeof raw !== 'object') return raw;
  return { ...raw };
}

function sanitizeStateToModularEntries(data: AppStateData): Record<string, any> {
  const entries: Record<string, any> = {};
  for (const key of CACHED_MODULE_KEYS) {
    const val = (data as any)[key];
    if (val === undefined) continue;
    if (key === 'schoolConfig') {
      entries[key] = sanitizeSchoolConfigForCache(val);
    } else {
      entries[key] = val;
    }
  }
  entries.__meta = {
    cachedAt: new Date().toISOString(),
    publicOnly: Boolean(data.publicOnly),
    isAdminView: Boolean(data.isAdminView),
    lastUpdated: data.lastUpdated || new Date().toISOString(),
    moduleCount: Object.keys(entries).length
  };
  return entries;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'storageKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function runIdbTransaction<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
      const req = executor(store);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveModularClientCache(scopeKey: string, data: AppStateData): Promise<void> {
  if (!data || typeof data !== 'object') return;
  const entries = sanitizeStateToModularEntries(data);
  const moduleKeys = Object.keys(entries);
  if (moduleKeys.length === 0) return;

  const db = await openCacheDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const modKey of moduleKeys) {
          store.put({
            storageKey: `${scopeKey}:${modKey}`,
            scopeKey,
            modKey,
            value: entries[modKey],
            updatedAt: entries.__meta.cachedAt
          });
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
      return;
    } finally {
      db.close();
    }
  }

  // Fallback to per-module localStorage if IndexedDB is unavailable in browser context
  try {
    for (const modKey of moduleKeys) {
      localStorage.setItem(`${LS_FALLBACK_PREFIX}${scopeKey}:${modKey}`, JSON.stringify(entries[modKey]));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadModularClientCache(
  scopeKey: string
): Promise<{ data: AppStateData; meta: ClientCacheMeta } | null> {
  const db = await openCacheDb();
  if (db) {
    try {
      const rows = await runIdbTransaction<any[]>(db, 'readonly', (store) => store.getAll());
      if (Array.isArray(rows)) {
        const scopedRows = rows.filter((r) => r && r.scopeKey === scopeKey);
        if (scopedRows.length > 0) {
          const data: Record<string, any> = {};
          let cachedAt: string | null = null;
          let moduleCount = 0;
          let approxBytes = 0;
          for (const row of scopedRows) {
            approxBytes += JSON.stringify(row.value || '').length;
            if (row.modKey === '__meta') {
              cachedAt = row.value?.cachedAt || row.updatedAt || null;
              data.publicOnly = Boolean(row.value?.publicOnly);
              data.isAdminView = Boolean(row.value?.isAdminView);
              data.lastUpdated = row.value?.lastUpdated;
            } else {
              data[row.modKey] = row.value;
              moduleCount += 1;
            }
          }
          if (moduleCount > 0) {
            return {
              data: data as AppStateData,
              meta: {
                engine: 'IndexedDB',
                cachedAt,
                moduleCount,
                approxBytes
              }
            };
          }
        }
      }
    } finally {
      db.close();
    }
  }

  // Fallback localStorage read
  try {
    const prefix = `${LS_FALLBACK_PREFIX}${scopeKey}:`;
    const data: Record<string, any> = {};
    let moduleCount = 0;
    let approxBytes = 0;
    let cachedAt: string | null = null;

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const modKey = k.slice(prefix.length);
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      approxBytes += raw.length;
      const parsed = JSON.parse(raw);
      if (modKey === '__meta') {
        cachedAt = parsed?.cachedAt || null;
        data.publicOnly = Boolean(parsed?.publicOnly);
        data.isAdminView = Boolean(parsed?.isAdminView);
        data.lastUpdated = parsed?.lastUpdated;
      } else {
        data[modKey] = parsed;
        moduleCount += 1;
      }
    }

    if (moduleCount > 0) {
      return {
        data: data as AppStateData,
        meta: {
          engine: 'localStorage',
          cachedAt,
          moduleCount,
          approxBytes
        }
      };
    }
  } catch {
    // Ignore parse error
  }

  return null;
}

export async function clearScopedClientCache(scopeKey?: string): Promise<void> {
  const db = await openCacheDb();
  if (db) {
    try {
      const rows = await runIdbTransaction<any[]>(db, 'readonly', (store) => store.getAll());
      if (Array.isArray(rows)) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          for (const row of rows) {
            if (!row) continue;
            if (!scopeKey || row.scopeKey === scopeKey) {
              store.delete(row.storageKey);
            }
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        });
      }
    } finally {
      db.close();
    }
  }

  try {
    const targetPrefix = scopeKey ? `${LS_FALLBACK_PREFIX}${scopeKey}:` : LS_FALLBACK_PREFIX;
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(targetPrefix)) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

export async function getClientCacheSummary(scopeKey: string): Promise<ClientCacheMeta> {
  const loaded = await loadModularClientCache(scopeKey);
  if (!loaded) {
    return {
      engine: typeof indexedDB !== 'undefined' ? 'IndexedDB' : 'none',
      cachedAt: null,
      moduleCount: 0,
      approxBytes: 0
    };
  }
  return loaded.meta;
}
