import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const {
    isOfflineCacheMode,
    clientCacheMeta,
    serverStorageMode,
    storageBackendInfo,
    retryConnection
  } = useApp();
  const [retrying, setRetrying] = useState(false);

  const offlineActive = !isOnline || isOfflineCacheMode || serverStorageMode === 'offline';
  const ephemeralActive =
    !offlineActive && (serverStorageMode === 'vercel-ephemeral' || storageBackendInfo.fallbackActive);

  if (!offlineActive && !ephemeralActive) return null;

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await retryConnection();
    } finally {
      setRetrying(false);
    }
  };

  if (offlineActive) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-6 left-4 z-50 max-w-sm flex items-center gap-2.5 rounded-xl bg-amber-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg no-print"
      >
        <WifiOff className="w-4 h-4 shrink-0" />
        <div className="min-w-0">
          <p className="font-bold leading-tight">Mode Baca Offline Aktif</p>
          <p className="text-[11px] opacity-90 leading-snug">
            {clientCacheMeta.moduleCount > 0
              ? `Membaca ${clientCacheMeta.moduleCount} modul dari ${clientCacheMeta.engine}. Perubahan perlu koneksi server.`
              : 'Koneksi terputus — perubahan data baru ditangguhkan sampai online.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleRetry}
          disabled={retrying}
          className="ml-1 px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-6 left-4 z-50 max-w-sm flex items-center gap-2.5 rounded-xl bg-rose-700 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg no-print"
    >
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <div className="min-w-0">
        <p className="font-bold leading-tight">Penyimpanan Sementara (/tmp) Aktif</p>
        <p className="text-[11px] opacity-90 leading-snug">
          Database utama Supabase tidak terhubung. Data berisiko hilang saat server restart.
        </p>
      </div>
    </div>
  );
};

