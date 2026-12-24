/**
 * Rastreador local en tiempo real del consumo estimado dentro de la capa gratuita
 * de Firebase Blaze (Cloud Functions v2 + Firebase Hosting).
 */

export const FIREBASE_QUOTA_LIMITS = {
  invocationsPerMonth: 2_000_000, // 2M invocaciones/mes gratis
  gbSecondsPerMonth: 400_000, // 400,000 GB-s/mes gratis
  egressBytesPerMonth: 5 * 1024 * 1024 * 1024, // 5 GB/mes tráfico saliente gratis
  hostingBytesPerDay: 360 * 1024 * 1024, // 360 MB/día transferencia Hosting gratis
  functionMemoryGiB: 0.25, // 256 MiB
  maxInstances: 3,
} as const;

export interface FirebaseQuotaState {
  monthKey: string;
  dayKey: string;
  invocations: number;
  gbSeconds: number;
  egressBytes: number;
  hostingBytesToday: number;
  lastUpdatedAt: string;
}

export interface QuotaMetricSummary {
  id: 'invocations' | 'compute' | 'egress' | 'hosting';
  label: string;
  periodLabel: string;
  usedFormatted: string;
  limitFormatted: string;
  remainingFormatted: string;
  usedPct: number;
  remainingPct: number;
}

const STORAGE_KEY = 'operion-firebase-quota-v1';

type Listener = (state: FirebaseQuotaState) => void;
const listeners = new Set<Listener>();

function getMonthKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyState(): FirebaseQuotaState {
  return {
    monthKey: getMonthKey(),
    dayKey: getDayKey(),
    invocations: 0,
    gbSeconds: 0,
    egressBytes: 0,
    hostingBytesToday: 0,
    lastUpdatedAt: new Date().toISOString(),
  };
}

function normalizeState(raw: Partial<FirebaseQuotaState> | null): FirebaseQuotaState {
  const currentMonth = getMonthKey();
  const currentDay = getDayKey();
  if (!raw) return createEmptyState();

  const sameMonth = raw.monthKey === currentMonth;
  const sameDay = raw.dayKey === currentDay;

  return {
    monthKey: currentMonth,
    dayKey: currentDay,
    invocations: sameMonth && Number.isFinite(raw.invocations) ? Math.max(0, raw.invocations!) : 0,
    gbSeconds: sameMonth && Number.isFinite(raw.gbSeconds) ? Math.max(0, raw.gbSeconds!) : 0,
    egressBytes: sameMonth && Number.isFinite(raw.egressBytes) ? Math.max(0, raw.egressBytes!) : 0,
    hostingBytesToday:
      sameDay && Number.isFinite(raw.hostingBytesToday) ? Math.max(0, raw.hostingBytesToday!) : 0,
    lastUpdatedAt: raw.lastUpdatedAt || new Date().toISOString(),
  };
}

let cachedState: FirebaseQuotaState | null = null;

export function getFirebaseQuotaState(): FirebaseQuotaState {
  if (typeof window === 'undefined') return createEmptyState();
  if (cachedState) {
    const normalized = normalizeState(cachedState);
    if (normalized.monthKey !== cachedState.monthKey || normalized.dayKey !== cachedState.dayKey) {
      saveState(normalized);
    }
    return cachedState;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    cachedState = normalizeState(raw ? JSON.parse(raw) : null);
  } catch {
    cachedState = createEmptyState();
  }
  return cachedState;
}

function saveState(next: FirebaseQuotaState) {
  cachedState = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((fn) => fn(next));
}

export function subscribeFirebaseQuota(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function recordApiUsage(durationMs: number, responseBytes: number) {
  const current = getFirebaseQuotaState();
  const safeMs = Math.max(1, Number.isFinite(durationMs) ? durationMs : 50);
  const safeBytes = Math.max(0, Number.isFinite(responseBytes) ? responseBytes : 0);
  const addedGbSec = (safeMs / 1000) * FIREBASE_QUOTA_LIMITS.functionMemoryGiB;

  saveState({
    ...current,
    invocations: current.invocations + 1,
    gbSeconds: Number((current.gbSeconds + addedGbSec).toFixed(4)),
    egressBytes: current.egressBytes + safeBytes,
    lastUpdatedAt: new Date().toISOString(),
  });
}

export function recordHostingTransfer(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  const current = getFirebaseQuotaState();
  saveState({
    ...current,
    hostingBytesToday: current.hostingBytesToday + Math.round(bytes),
    lastUpdatedAt: new Date().toISOString(),
  });
}

export function resetFirebaseQuota() {
  saveState(createEmptyState());
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.round(value));
}

export function computeQuotaMetrics(state: FirebaseQuotaState): {
  metrics: QuotaMetricSummary[];
  highestUsedPct: number;
  overallRemainingPct: number;
} {
  const buildMetric = (
    id: QuotaMetricSummary['id'],
    label: string,
    periodLabel: string,
    used: number,
    limit: number,
    formatter: (n: number) => string
  ): QuotaMetricSummary => {
    const usedPct = Math.min(100, (used / limit) * 100);
    const remaining = Math.max(0, limit - used);
    const remainingPct = Math.max(0, 100 - usedPct);
    return {
      id,
      label,
      periodLabel,
      usedFormatted: formatter(used),
      limitFormatted: formatter(limit),
      remainingFormatted: formatter(remaining),
      usedPct,
      remainingPct,
    };
  };

  const metrics: QuotaMetricSummary[] = [
    buildMetric(
      'invocations',
      'Cloud Functions · Invocaciones',
      'Mensual',
      state.invocations,
      FIREBASE_QUOTA_LIMITS.invocationsPerMonth,
      formatCompactNumber
    ),
    buildMetric(
      'compute',
      'Cloud Functions · Cómputo',
      'Mensual',
      state.gbSeconds,
      FIREBASE_QUOTA_LIMITS.gbSecondsPerMonth,
      (n) => `${n < 100 ? n.toFixed(2) : formatCompactNumber(n)} GB-s`
    ),
    buildMetric(
      'egress',
      'Cloud Functions · Tráfico saliente',
      'Mensual',
      state.egressBytes,
      FIREBASE_QUOTA_LIMITS.egressBytesPerMonth,
      formatBytes
    ),
    buildMetric(
      'hosting',
      'Firebase Hosting · Transferencia',
      'Diaria',
      state.hostingBytesToday,
      FIREBASE_QUOTA_LIMITS.hostingBytesPerDay,
      formatBytes
    ),
  ];

  const highestUsedPct = metrics.reduce((max, m) => Math.max(max, m.usedPct), 0);
  const overallRemainingPct = Math.max(0, 100 - highestUsedPct);

  return { metrics, highestUsedPct, overallRemainingPct };
}

let trackerInstalled = false;

/**
 * Intercepta llamadas fetch hacia /api/* para actualizar la barra de cuota
 * en tiempo real y estima la carga estática inicial de Firebase Hosting.
 */
export function installFirebaseFetchTracker() {
  if (typeof window === 'undefined' || trackerInstalled) return;
  trackerInstalled = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.pathname
          : input.url;

    const isLocalApi =
      urlStr.startsWith('/api/') ||
      urlStr.startsWith(`${window.location.origin}/api/`);

    if (!isLocalApi) {
      return originalFetch(input, init);
    }

    const startedAt = performance.now();
    const response = await originalFetch(input, init);
    const clientDurationMs = performance.now() - startedAt;

    const serverDuration = Number(response.headers.get('X-Operion-Duration-Ms'));
    const serverBytes = Number(response.headers.get('X-Operion-Bytes'));
    const contentLength = Number(response.headers.get('Content-Length'));

    const durationMs =
      Number.isFinite(serverDuration) && serverDuration > 0
        ? serverDuration
        : clientDurationMs;

    const bytes =
      Number.isFinite(serverBytes) && serverBytes > 0
        ? serverBytes
        : Number.isFinite(contentLength) && contentLength > 0
          ? contentLength
          : 2048;

    recordApiUsage(durationMs, bytes);
    return response;
  };

  // Estimar transferencia inicial de Hosting (HTML/JS/CSS del mismo origen)
  window.addEventListener(
    'load',
    () => {
      try {
        const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
        const resEntries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];

        let totalBytes = 0;
        for (const nav of navEntries) {
          totalBytes += nav.transferSize || nav.encodedBodySize || 0;
        }
        for (const res of resEntries) {
          if (
            res.name.startsWith(window.location.origin) &&
            !res.name.includes('/api/')
          ) {
            totalBytes += res.transferSize || res.encodedBodySize || 0;
          }
        }
        if (totalBytes > 0) {
          recordHostingTransfer(totalBytes);
        }
      } catch {
        // ignore Performance API errors
      }
    },
    { once: true }
  );
}
