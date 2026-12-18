import { z } from 'zod';
import { SEVERITIES, STATUSES } from '../constants/incident.js';
import { objectId } from './common.js';

const title = z.string().trim().min(5, 'must be at least 5 characters').max(120);
const description = z.string().trim().max(5000);
const severity = z.enum(SEVERITIES, { error: `must be one of ${SEVERITIES.join(', ')}` });
// null means "nobody is assigned".
const assignee = objectId.nullable();

export const createIncidentSchema = z.object({
  title,
  description: description.optional(),
  service: objectId,
  severity,
  // Leave it out to assign the service's owner automatically.
  assignee: assignee.optional(),
});

// PATCH only edits details. Status changes have their own route (POST /:id/status).
export const updateIncidentSchema = z
  .object({ title, description, severity, assignee })
  .partial()
  .refine((fields) => Object.keys(fields).length > 0, { message: 'Nothing to update' });

// POST /incidents/:id/status
// Which moves are allowed, and the 10-character minimum for rootCause and resolution when
// resolving, are business rules (422), so they are checked in the service, not here (400).
export const changeStatusSchema = z.object({
  status: z.enum(STATUSES, { error: `must be one of ${STATUSES.join(', ')}` }),
  note: z.string().trim().max(2000).optional(),
  rootCause: z.string().trim().max(5000).optional(),
  resolution: z.string().trim().max(5000).optional(),
});

// POST /incidents/:id/notes
export const addNoteSchema = z.object({
  message: z.string().trim().min(1, 'Required').max(2000),
});

// Query string for GET /incidents, e.g. ?status=open&severity=SEV1&page=2
// Query values always arrive as text, so numbers are converted with z.coerce.
export const listIncidentsQuerySchema = z.object({
  // "unresolved" means every status except resolved (used by the dashboard links).
  status: z.enum([...STATUSES, 'unresolved']).optional(),
  severity: z.enum(SEVERITIES).optional(),
  service: objectId.optional(),
  // A user id, or "me" for the logged-in user.
  assignee: z.union([objectId, z.literal('me')]).optional(),
  // Searches the title.
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
