import { Router } from 'express';
import * as alertController from '../controllers/alert.controller.js';
import { requireAlertKey } from '../middleware/alertKey.js';
import { validate } from '../middleware/validate.js';
import { alertSchema, uptimeKumaSchema } from '../validators/alert.schemas.js';

// Webhooks for alerting tools (design.md 8.3 and 8.4). They use X-Alert-Key, not a login.
export const alertRouter = Router();

alertRouter.use(requireAlertKey);

alertRouter.post('/', validate({ body: alertSchema }), alertController.receive);
alertRouter.post(
  '/uptime-kuma',
  validate({ body: uptimeKumaSchema }),
  alertController.receiveUptimeKuma,
);
