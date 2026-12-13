import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  apiRequest,
  clearOfflineQueueItems,
  enqueueOfflineAttendance,
  getOfflineQueue,
} from '../api/client.js';
import { useAuth } from './AuthContext.jsx';

const SyncContext = createContext(null);

export function SyncProvider({ children }) {
  const { user } = useAuth();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [offlineQueue, setOfflineQueue] = useState(() => getOfflineQueue());
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [toasts, setToasts] = useState([]);
  const listenersRef = useRef(new Set());

  const addToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const subscribe = useCallback((fn) => {
    listenersRef.current.add(fn);
    return () => listenersRef.current.delete(fn);
  }, []);

  const notifyListeners = useCallback((eventData) => {
    setLastSyncAt(new Date().toISOString());
    for (const fn of listenersRef.current) {
      try {
        fn(eventData);
      } catch {
        // ignore listener errors
      }
    }
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    const pending = getOfflineQueue();
    if (pending.length === 0 || !navigator.onLine || !user) return;
    setSyncingQueue(true);
    try {
      const res = await apiRequest('/api/attendance/sync-offline', {
        method: 'POST',
        body: { items: pending },
      });
      const handledIds = (res.results || [])
        .filter((r) => r.status === 'synced' || r.status === 'duplicate_skipped')
        .map((r) => r.clientSyncId)
        .filter(Boolean);
      const remaining = clearOfflineQueueItems(handledIds);
      setOfflineQueue(remaining);

      const syncedCount = (res.results || []).filter((r) => r.status === 'synced').length;
      const dupCount = (res.results || []).filter(
        (r) => r.status === 'duplicate_skipped'
      ).length;
      if (syncedCount > 0 || dupCount > 0) {
        addToast(
          `Synchronised ${syncedCount} offline attendance record(s)${
            dupCount > 0 ? ` (${dupCount} already marked at central desk)` : ''
          }.`,
          'success'
        );
        notifyListeners({ type: 'attendance:synced' });
      }
    } catch {
      // Keep queue intact until connection succeeds
    } finally {
      setSyncingQueue(false);
    }
  }, [user, addToast, notifyListeners]);

  const queueAttendanceOffline = useCallback(
    (payload) => {
      const next = enqueueOfflineAttendance(payload);
      setOfflineQueue(next);
      addToast(
        'Offline mode: Attendance queued as PENDING SYNC. Do NOT consider saved until synchronised.',
        'warning'
      );
      return next;
    },
    [addToast]
  );

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const onOffline = () => {
      setIsOnline(false);
      setRealtimeConnected(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncOfflineQueue]);

  // Live Server-Sent Events subscription for instant cross-device updates
  useEffect(() => {
    if (!user) {
      setRealtimeConnected(false);
      return;
    }

    let es = null;
    try {
      es = new EventSource('/api/realtime/events', { withCredentials: true });
      es.addEventListener('connected', () => {
        setRealtimeConnected(true);
        setLastSyncAt(new Date().toISOString());
      });
      es.addEventListener('update', (event) => {
        try {
          const parsed = JSON.parse(event.data);
          notifyListeners(parsed);
        } catch {
          // ignore
        }
      });
      es.onerror = () => {
        setRealtimeConnected(false);
      };
    } catch {
      setRealtimeConnected(false);
    }

    // Also attempt queue sync on login
    syncOfflineQueue();

    return () => {
      if (es) es.close();
    };
  }, [user, notifyListeners, syncOfflineQueue]);

  return (
    <SyncContext.Provider
      value={{
        isOnline,
        realtimeConnected,
        lastSyncAt,
        offlineQueue,
        syncingQueue,
        syncOfflineQueue,
        queueAttendanceOffline,
        subscribe,
        toasts,
        addToast,
        dismissToast,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  return useContext(SyncContext);
}
