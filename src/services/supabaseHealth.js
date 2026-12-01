import { useEffect, useState } from 'react';

const SLOW_THRESHOLD_MS = 4500;
const QUOTA_ERROR_PATTERN = /quota|egress|limit exceeded|billing|paused|service unavailable|exceeded.*limit|over_quota/i;

const INITIAL_STATE = {
  status: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online',
  reason: '',
  httpStatus: null,
  latencyMs: null,
  updatedAt: null,
  failCount: 0
};

let currentState = { ...INITIAL_STATE };
let lastOnlineNotifyAt = 0;
const listeners = new Set();

function emit(nextPatch, forceNotify = false) {
  const prev = currentState;
  const now = Date.now();
  currentState = {
    ...currentState,
    ...nextPatch,
    updatedAt: new Date(now).toISOString()
  };

  const statusChanged =
    prev.status !== currentState.status ||
    prev.reason !== currentState.reason ||
    prev.httpStatus !== currentState.httpStatus ||
    prev.failCount !== currentState.failCount;

  // Avoid re-rendering the header on every routine 200 OK; notify on state transitions or every 30s max
  if (!forceNotify && !statusChanged && currentState.status === 'online' && now - lastOnlineNotifyAt < 30000) {
    return;
  }
  if (currentState.status === 'online') {
    lastOnlineNotifyAt = now;
  }

  listeners.forEach((cb) => {
    try {
      cb(currentState);
    } catch (e) {}
  });
}

export function getSupabaseHealth() {
  return currentState;
}

export function subscribeSupabaseHealth(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  listener(currentState);
  return () => listeners.delete(listener);
}

/**
 * React hook returning the current passive Supabase health snapshot.
 */
export function useSupabaseHealth() {
  const [health, setHealth] = useState(currentState);
  useEffect(() => subscribeSupabaseHealth(setHealth), []);
  return health;
}

/**
 * Classify an HTTP status + body snippet into a concise health status without throwing.
 */
function classifyHttpResponse(httpStatus, bodyText = '', latencyMs = null) {
  const hasQuotaKeyword = QUOTA_ERROR_PATTERN.test(bodyText || '');

  if (httpStatus === 402 || httpStatus === 503 || hasQuotaKeyword) {
    return {
      status: 'limit',
      httpStatus,
      latencyMs,
      failCount: currentState.failCount + 1,
      reason: bodyText?.trim().slice(0, 220) || `HTTP ${httpStatus}: Xidmət məhdudlaşdırılıb / лимит Supabase`
    };
  }

  if (httpStatus === 429) {
    return {
      status: 'degraded',
      httpStatus,
      latencyMs,
      failCount: currentState.failCount + 1,
      reason: bodyText?.trim().slice(0, 220) || 'HTTP 429: Çox sayda sorğu / Rate limit'
    };
  }

  if (httpStatus >= 500) {
    const nextFailCount = currentState.failCount + 1;
    return {
      status: nextFailCount >= 3 ? 'offline' : 'degraded',
      httpStatus,
      latencyMs,
      failCount: nextFailCount,
      reason: bodyText?.trim().slice(0, 220) || `Server xətası (HTTP ${httpStatus})`
    };
  }

  // Healthy HTTP statuses (2xx/3xx or normal client query/auth responses like 400/401/404/406/409/422)
  if (latencyMs !== null && latencyMs >= SLOW_THRESHOLD_MS) {
    return {
      status: 'degraded',
      httpStatus,
      latencyMs,
      failCount: 0,
      reason: `Ləng cavab (${latencyMs} ms)`
    };
  }

  return {
    status: 'online',
    httpStatus,
    latencyMs,
    failCount: 0,
    reason: ''
  };
}

let browserEventsAttached = false;
function ensureBrowserNetworkListeners() {
  if (browserEventsAttached || typeof window === 'undefined') return;
  browserEventsAttached = true;

  window.addEventListener('offline', () => {
    emit({
      status: 'offline',
      reason: 'İnternet bağlantısı kəsildi / Нет сети',
      httpStatus: null
    });
  });

  window.addEventListener('online', () => {
    if (currentState.status === 'offline') {
      emit({
        status: 'degraded',
        reason: 'Şəbəkə bərpa olundu, əlaqə yoxlanılır...'
      });
    }
  });
}

/**
 * Wraps browser fetch for Supabase requests so every real query updates health status with zero extra Egress.
 */
export function createMonitoredFetch() {
  ensureBrowserNetworkListeners();

  return async (input, init) => {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const response = await fetch(input, init);
      const elapsed = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);

      // Inspect error body asynchronously only when status signals rate-limit, quota, or server failure
      if (response.status === 402 || response.status === 403 || response.status === 429 || response.status >= 500) {
        response
          .clone()
          .text()
          .then((bodyText) => {
            if (response.status === 403 && !QUOTA_ERROR_PATTERN.test(bodyText || '')) {
              return;
            }
            emit(classifyHttpResponse(response.status, bodyText, elapsed));
          })
          .catch(() => {
            if (response.status !== 403) {
              emit(classifyHttpResponse(response.status, '', elapsed));
            }
          });
      } else {
        emit(classifyHttpResponse(response.status, '', elapsed));
      }

      return response;
    } catch (err) {
      if (err?.name !== 'AbortError') {
        const elapsed = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
        emit({
          status: 'offline',
          httpStatus: null,
          latencyMs: elapsed,
          failCount: currentState.failCount + 1,
          reason: err?.message || 'Şəbəkə xətası / Failed to fetch'
        });
      }
      throw err;
    }
  };
}

/**
 * Lightweight manual ping (1 minimal select) triggered only when user explicitly clicks "Check now".
 */
export async function runSupabaseHealthCheck(supabaseClient) {
  if (!supabaseClient) return currentState;
  try {
    const { error } = await supabaseClient.from('warehouses').select('id').limit(1);
    if (error && error.code !== 'PGRST116') {
      // Passive monitoredFetch already updated HTTP errors if transport failed; capture PostgREST message if needed
      const text = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`;
      if (QUOTA_ERROR_PATTERN.test(text)) {
        emit({
          status: 'limit',
          reason: text.trim().slice(0, 220),
          failCount: currentState.failCount + 1
        });
      }
    }
  } catch (err) {
    // Handled by monitoredFetch
  }
  emit({}, true);
  return getSupabaseHealth();
}
