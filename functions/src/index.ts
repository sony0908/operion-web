/**
 * Firebase Cloud Functions v2 Entry Point para OPERION (/api/**)
 * Reutiliza exactamente el mismo Express router que server.ts y Vercel.
 */

import 'dotenv/config';
import express from 'express';
import { onRequest } from 'firebase-functions/v2/https';
import { apiRouter } from '../../src/server/routes.js';
import { firebaseUsageMiddleware } from '../../src/server/usageTracker.js';

const app = express();

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));
app.use(firebaseUsageMiddleware);

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use('/api/v1', apiRouter);

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'healthy',
    system: 'OPERION Control Center API (Firebase Functions v2)',
    version: '2.0.0',
    time: new Date().toISOString(),
  });
});

// Tope de seguridad: maxInstances: 3 y 256MiB para mantener el uso dentro de la capa gratuita de Blaze
export const api = onRequest(
  {
    region: 'us-central1',
    memory: '256MiB',
    timeoutSeconds: 60,
    maxInstances: 3,
    cors: true,
  },
  app
);
