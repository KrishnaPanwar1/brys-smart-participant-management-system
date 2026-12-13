const OFFLINE_QUEUE_KEY = 'ryps_offline_attendance_queue_v1';

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

let refreshPromise = null;

async function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    }).finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function apiRequest(path, options = {}, retryCount = 1) {
  const { body, headers = {}, isFormData = false, skipAuthRefresh = false, ...rest } = options;

  const finalHeaders = isFormData
    ? { ...headers }
    : { 'Content-Type': 'application/json', ...headers };

  const fetchOpts = {
    credentials: 'include',
    headers: finalHeaders,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    ...rest,
  };

  let response;
  try {
    response = await fetch(path, fetchOpts);
  } catch (networkErr) {
    if (retryCount > 0 && (rest.method || 'GET') === 'GET') {
      await sleep(400);
      return apiRequest(path, options, retryCount - 1);
    }
    const err = new Error('Network connection lost. Please check internet connectivity.');
    err.isNetworkError = true;
    throw err;
  }

  if (response.status === 401 && !skipAuthRefresh && !path.includes('/api/auth/')) {
    const refreshRes = await refreshSession();
    if (refreshRes.ok) {
      return apiRequest(path, { ...options, skipAuthRefresh: true }, 0);
    }
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : await response.text();

  if (!response.ok) {
    const err = new Error(data?.error || data?.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function getOfflineQueue() {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function enqueueOfflineAttendance(item) {
  const queue = getOfflineQueue();
  const exists = queue.some(
    (q) => q.participantId === item.participantId && q.eventDay === item.eventDay
  );
  if (exists) return queue;
  const next = [
    ...queue,
    {
      ...item,
      clientSyncId: `${item.participantId}-${item.eventDay}-${Date.now()}`,
      queuedAt: new Date().toISOString(),
    },
  ];
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  return next;
}

export function clearOfflineQueueItems(clientSyncIds) {
  const idSet = new Set(clientSyncIds);
  const next = getOfflineQueue().filter((q) => !idSet.has(q.clientSyncId));
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  return next;
}
