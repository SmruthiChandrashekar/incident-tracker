import { Router } from 'express';
import * as aiController from '../controllers/ai.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { requireAi } from '../middleware/requireAi.js';
import { validate } from '../middleware/validate.js';
import { triageSchema } from '../validators/ai.schemas.js';

// The incident-specific AI routes (postmortem, summary) live in incident.routes.js.
export const aiRouter = Router();

aiRouter.use(requireAuth);

aiRouter.get('/status', aiController.status);
aiRouter.post(
  '/triage',
  requireAi,
  aiLimiter,
  validate({ body: triageSchema }),
  aiController.triage,
);
