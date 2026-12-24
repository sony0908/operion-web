/**
 * Telemetría ligera de consumo para estimar uso dentro de la capa gratuita
 * de Firebase Blaze (Cloud Functions v2 + Hosting).
 */

import type { NextFunction, Request, Response } from 'express';

export const FIREBASE_FREE_TIER_LIMITS = {
  invocationsPerMonth: 2_000_000, // 2M invocaciones/mes gratis en Blaze
  gbSecondsPerMonth: 400_000, // 400,000 GB-segundos/mes gratis
  egressBytesPerMonth: 5 * 1024 * 1024 * 1024, // 5 GB/mes de tráfico saliente gratis
  hostingBytesPerDay: 360 * 1024 * 1024, // 360 MB/día de transferencia Hosting gratis
  functionMemoryGiB: 0.25, // 256 MiB asignados a la Cloud Function
  maxInstances: 3, // Tope de seguridad configurado en Cloud Functions v2
} as const;

interface InstanceUsageStats {
  startedAt: string;
  invocations: number;
  totalDurationMs: number;
  totalResponseBytes: number;
  byEndpoint: Record<string, number>;
}

const instanceStats: InstanceUsageStats = {
  startedAt: new Date().toISOString(),
  invocations: 0,
  totalDurationMs: 0,
  totalResponseBytes: 0,
  byEndpoint: {},
};

export function firebaseUsageMiddleware(req: Request, res: Response, next: NextFunction) {
  const startNs = process.hrtime.bigint();
  let responseBytes = 0;

  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);

  res.write = ((chunk: any, ...args: any[]) => {
    if (chunk) {
      responseBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
    }
    return (originalWrite as any)(chunk, ...args);
  }) as any;

  res.end = ((chunk?: any, ...args: any[]) => {
    if (chunk && typeof chunk !== 'function') {
      responseBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
    }

    const durationMs = Math.max(1, Number(process.hrtime.bigint() - startNs) / 1_000_000);
    const roundedMs = Math.round(durationMs);

    if (!res.headersSent) {
      res.setHeader('X-Operion-Duration-Ms', String(roundedMs));
      res.setHeader('X-Operion-Bytes', String(responseBytes));
      res.setHeader('Access-Control-Expose-Headers', 'X-Operion-Duration-Ms, X-Operion-Bytes');
    }

    instanceStats.invocations += 1;
    instanceStats.totalDurationMs += roundedMs;
    instanceStats.totalResponseBytes += responseBytes;
    const key = `${req.method} ${req.baseUrl || ''}${req.path}`;
    instanceStats.byEndpoint[key] = (instanceStats.byEndpoint[key] || 0) + 1;

    return (originalEnd as any)(chunk, ...args);
  }) as any;

  next();
}

export function getFirebaseUsageSnapshot() {
  const gbSeconds =
    (instanceStats.totalDurationMs / 1000) * FIREBASE_FREE_TIER_LIMITS.functionMemoryGiB;

  return {
    runtime: process.env.K_SERVICE
      ? 'firebase-cloud-functions-v2'
      : process.env.VERCEL
        ? 'vercel-serverless'
        : 'local-express',
    limits: FIREBASE_FREE_TIER_LIMITS,
    instance: {
      startedAt: instanceStats.startedAt,
      invocations: instanceStats.invocations,
      totalDurationMs: instanceStats.totalDurationMs,
      gbSeconds: Number(gbSeconds.toFixed(4)),
      totalResponseBytes: instanceStats.totalResponseBytes,
    },
  };
}
