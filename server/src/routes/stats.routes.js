import { Router } from 'express';
import * as statsController from '../controllers/stats.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const statsRouter = Router();

statsRouter.get('/', requireAuth, statsController.dashboard);
