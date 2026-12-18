import { z } from 'zod';

// POST /api/ai/triage: what the person has typed into the new incident form so far.
export const triageSchema = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().max(5000).optional(),
});
