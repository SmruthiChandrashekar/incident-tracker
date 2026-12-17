import { Router } from 'express';
import mongoose from 'mongoose';

export const healthRouter = Router();

healthRouter.get('/health', (req, res) => {
  // readyState 1 means "connected".
  if (mongoose.connection.readyState === 1) {
    res.json({ status: 'ok', database: 'up', uptime: Math.round(process.uptime()) });
  } else {
    res.status(503).json({ status: 'degraded', database: 'down' });
  }
});
