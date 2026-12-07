import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { errorHandler } from './middleware/error.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin.split(',') }));
  app.use(express.json());

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.use(errorHandler);
  return app;
}
