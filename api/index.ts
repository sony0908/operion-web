import 'dotenv/config';
import express from 'express';
import { apiRouter } from '../src/server/routes.js';
import { firebaseUsageMiddleware } from '../src/server/usageTracker.js';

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
    system: 'OPERION Control Center API',
    version: '2.0.0',
    time: new Date().toISOString(),
  });
});

export default app;
