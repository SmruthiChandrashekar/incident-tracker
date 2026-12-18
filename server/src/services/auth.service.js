import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { signToken } from '../utils/jwt.js';

// How much work bcrypt does per hash. Higher is slower for attackers (and for us).
const SALT_ROUNDS = 10;

export async function register({ name, email, password }) {
  const existing = await User.exists({ email });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An account with this email already exists', [
      { path: 'email', message: 'Already registered' },
    ]);
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.create({ name, email, passwordHash });

  return { user, token: signToken(user._id) };
}

export async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');

  // Same message whether the email or the password is wrong, so nobody can use
  // the login form to find out which emails have accounts.
  const passwordMatches =
    user && !user.isSystem && (await bcrypt.compare(password, user.passwordHash));
  if (!passwordMatches) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  return { user, token: signToken(user._id) };
}
