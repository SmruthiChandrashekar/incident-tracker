import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// Only accept tokens signed the way we sign them. Without this, a future switch to
// public/private keys could let someone forge tokens by picking a different algorithm.
const ALGORITHM = 'HS256';

// A token is a signed note saying "this is user <id>", valid until it expires.
// "sub" (subject) is the standard JWT field for who the token is about.
export function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

// Returns the token's contents, or throws if the signature is wrong or it has expired.
export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET, { algorithms: [ALGORITHM] });
}
