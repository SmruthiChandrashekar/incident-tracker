import { Router } from 'express';
import * as incidentController from '../controllers/incident.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamsSchema } from '../validators/common.js';
import {
  addNoteSchema,
  changeStatusSchema,
  createIncidentSchema,
  listIncidentsQuerySchema,
  updateIncidentSchema,
} from '../validators/incident.schemas.js';

export const incidentRouter = Router();

// Every incidents route needs a logged-in user.
incidentRouter.use(requireAuth);

incidentRouter.get('/', validate({ query: listIncidentsQuerySchema }), incidentController.list);
incidentRouter.post('/', validate({ body: createIncidentSchema }), incidentController.create);
incidentRouter.get('/:id', validate({ params: idParamsSchema }), incidentController.getOne);
incidentRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateIncidentSchema }),
  incidentController.update,
);
incidentRouter.post(
  '/:id/status',
  validate({ params: idParamsSchema, body: changeStatusSchema }),
  incidentController.changeStatus,
);
incidentRouter.post(
  '/:id/notes',
  validate({ params: idParamsSchema, body: addNoteSchema }),
  incidentController.addNote,
);
