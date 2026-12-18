import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { signToken } from '../utils/jwt.js';

// How much work bcrypt does per hash. Higher is slower for attackers (and for us).
const SALT_ROUNDS = 10;

// Compared against when the email has no account, so a wrong email takes as long as a
// wrong password. Otherwise the response time would reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', SALT_ROUNDS);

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
  // bcrypt always runs (against a dummy hash if needed) so every failure takes the same time.
  const canLogIn = Boolean(user && !user.isSystem);
  const passwordMatches = await bcrypt.compare(password, canLogIn ? user.passwordHash : DUMMY_HASH);
  if (!canLogIn || !passwordMatches) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  return { user, token: signToken(user._id) };
}
