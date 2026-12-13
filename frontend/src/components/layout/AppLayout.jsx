import { useState } from 'react';
import {
  Menu,
  Wifi,
  WifiOff,
  RefreshCw,
  Monitor,
  LogOut,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { Sidebar } from './Sidebar.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSync } from '../../context/SyncContext.jsx';

export function AppLayout({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();
  const {
    isOnline,
    realtimeConnected,
    offlineQueue,
    syncingQueue,
    syncOfflineQueue,
    toasts,
    dismissToast,
  } = useSync();

  return (
    <div className="min-h-screen flex bg-parliament-canvas">
      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Formal Topbar with Gold-Blue Border Band */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs no-print shadow-xs">
          <div className="px-4 lg:px-6 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-[#10213A] truncate font-formal">
                  Bhartiya Rashtriya Yuva Sansad Winter Session
                </h1>
                <p className="text-xs text-slate-500 truncate">
                  27–29 December 2026 • Official Delegate Affairs Hub
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {user?.deskName && (
                <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-[#10213A] border border-[#C9A24D]/60">
                  <Monitor className="w-3.5 h-3.5 text-[#F59E0B]" />
                  {user.deskName}
                </span>
              )}

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                  !isOnline
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : realtimeConnected
                      ? 'bg-teal-50 text-teal-700 border-teal-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {!isOnline ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Offline</span>
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-[#0D9488] animate-pulse" />
                    <Wifi className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">
                      {realtimeConnected ? 'Live Sync' : 'Connected'}
                    </span>
                  </>
                )}
              </span>

              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#C9A24D]/60 text-[#10213A] hover:bg-[#10213A] hover:text-white transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
          {/* Royal Gold-Blue Damask Border Strip */}
          <div className="h-1.5 w-full gold-blue-frame border-t border-b border-[#C9A24D]/70" />
        </header>

        {(!isOnline || offlineQueue.length > 0) && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 no-print">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              {!isOnline ? (
                <span>
                  Internet connectivity lost. Queued operations are NOT saved until reconnected.
                </span>
              ) : (
                <span>
                  {offlineQueue.length} unsynchronised offline attendance record(s) pending upload.
                </span>
              )}
            </div>
            {isOnline && offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                disabled={syncingQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#10213A] text-white font-medium hover:bg-[#172F4D] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
                {syncingQueue ? 'Syncing...' : 'Sync Now'}
              </button>
            )}
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 no-print">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 p-3 rounded-lg shadow-lg border text-sm ${
              t.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : t.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : t.type === 'success'
                    ? 'bg-teal-50 border-teal-200 text-teal-900'
                    : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#0D9488] mt-0.5 shrink-0" />
            ) : t.type === 'warning' || t.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-[#10213A] mt-0.5 shrink-0" />
            )}
            <div className="flex-1 text-xs font-medium">{t.message}</div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
