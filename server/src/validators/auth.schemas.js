import { z } from 'zod';

// Trim and lowercase first, then check the format, so " Riya@Example.com "
// is accepted and stored as "riya@example.com".
const email = z.string().trim().toLowerCase().pipe(z.email('must be a valid email'));

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'must be at least 2 characters').max(60),
  email,
  // bcrypt only uses the first 72 bytes of a password, so longer ones are rejected.
  password: z.string().min(8, 'must be at least 8 characters').max(72),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'is required'),
});
