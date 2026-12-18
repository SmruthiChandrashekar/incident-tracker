import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { verifyToken } from '../utils/jwt.js';

// Protects a route: only lets the request through if it carries a valid token.
// On success, req.user is the logged-in user for the controllers to use.
export async function requireAuth(req, res, next) {
  // The client sends:  Authorization: Bearer <token>
  const header = req.get('Authorization') ?? '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    const message =
      err.name === 'TokenExpiredError' ? 'Session expired, please log in again' : 'Invalid token';
    throw new AppError(401, 'UNAUTHORIZED', message);
  }

  // The token is genuine, but the account might have been deleted since it was issued.
  // (The isValidObjectId check stops a malformed id from becoming a 400 instead of a 401.)
  const user = mongoose.isValidObjectId(payload.sub) ? await User.findById(payload.sub) : null;
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Account no longer exists');
  }

  req.user = user;
  next();
}
