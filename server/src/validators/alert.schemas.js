import { z } from 'zod';
import { SEVERITIES } from '../constants/incident.js';

// POST /api/alerts: our own format, for Postman, scripts and other tools (design.md 8.3).
export const alertSchema = z
  .object({
    service: z.string().trim().min(1, 'is required'),
    status: z.enum(['firing', 'resolved'], { error: 'must be "firing" or "resolved"' }),
    title: z.string().trim().min(5).max(120).optional(),
    severity: z.enum(SEVERITIES).default('SEV2'),
    message: z.string().trim().max(2000).optional(),
    // Optional name for the problem, so repeated alerts land on the same incident.
    // "down" or "slow" join an outage the health checker already reported.
    dedupKey: z
      .string()
      .trim()
      .regex(/^[\w.:-]{1,100}$/, 'may only use letters, numbers and . _ : -')
      .optional(),
  })
  .refine((alert) => alert.title || alert.dedupKey, {
    message: 'Send a title or a dedupKey, so the alert can be matched to an incident',
    path: ['title'],
  })
  .refine((alert) => alert.status === 'resolved' || alert.title, {
    message: 'is required when status is "firing"',
    path: ['title'],
  });

// POST /api/alerts/uptime-kuma: Uptime Kuma's own webhook format. Checked against Kuma's
// source (server/notification-providers/webhook.js): it sends { heartbeat, monitor, msg }.
// The "Test" button in Kuma sends heartbeat and monitor as null.
export const uptimeKumaSchema = z.object({
  msg: z.string().optional(),
  monitor: z
    .object({ name: z.string().trim().min(1), url: z.string().optional() })
    .loose()
    .nullable()
    .optional(),
  heartbeat: z
    .object({
      // Kuma's heartbeat status: 0 = down, 1 = up, 2 = pending, 3 = maintenance.
      status: z.number().int(),
      msg: z.string().optional(),
    })
    .loose()
    .nullable()
    .optional(),
});
