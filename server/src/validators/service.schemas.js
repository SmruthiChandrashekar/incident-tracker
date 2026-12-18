import { z } from 'zod';
import { objectId } from './common.js';

// Only http:// and https:// addresses can be health-checked.
// An empty string is allowed and means "no health check".
const healthCheckUrl = z.union([
  z.url({ protocol: /^https?$/, error: 'must be an http(s) URL' }),
  z.literal(''),
]);

export const createServiceSchema = z.object({
  name: z.string().trim().min(2, 'must be at least 2 characters').max(60),
  description: z.string().trim().max(500).optional(),
  owner: objectId,
  healthCheckUrl: healthCheckUrl.optional(),
});

// For PATCH: every field is optional, but at least one must be sent.
export const updateServiceSchema = createServiceSchema
  .partial()
  .refine((fields) => Object.keys(fields).length > 0, { message: 'Nothing to update' });
