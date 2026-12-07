import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { errorHandler } from './middleware/error.js';
import { authRouter } from './routes/auth.js';
import { reportsRouter } from './routes/reports.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin.split(',') }));
  app.use(express.json());

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/reports', reportsRouter);

  app.use(errorHandler);
  return app;
}
