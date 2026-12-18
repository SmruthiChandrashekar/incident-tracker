import { z } from 'zod';

// A MongoDB ObjectId is 24 hexadecimal characters.
// Checking this up front turns a bad id into a clear 400 instead of a database error.
export const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'must be a valid id');

// For routes like /services/:id
export const idParamsSchema = z.object({ id: objectId });
