import { Router } from 'express';
import * as serviceController from '../controllers/service.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamsSchema } from '../validators/common.js';
import { createServiceSchema, updateServiceSchema } from '../validators/service.schemas.js';

export const serviceRouter = Router();

// Every services route needs a logged-in user.
serviceRouter.use(requireAuth);

serviceRouter.get('/', serviceController.list);
serviceRouter.post('/', validate({ body: createServiceSchema }), serviceController.create);
serviceRouter.get('/:id', validate({ params: idParamsSchema }), serviceController.getOne);
serviceRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateServiceSchema }),
  serviceController.update,
);
serviceRouter.delete('/:id', validate({ params: idParamsSchema }), serviceController.remove);
