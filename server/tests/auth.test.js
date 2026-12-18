import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';

const validUser = {
  name: 'Riya Sharma',
  email: 'riya@example.com',
  password: 'correct-horse-1',
};

function register(body = validUser) {
  return request(app).post('/api/auth/register').send(body);
}

function login(body) {
  return request(app).post('/api/auth/login').send(body);
}

async function registerAndGetToken(body = validUser) {
  const res = await register(body);
  return { token: res.body.token, user: res.body.user };
}

function detailPaths(res) {
  return res.body.error.details.map((d) => d.path);
}

beforeEach(async () => {
  await User.deleteMany({});
});

describe('POST /api/auth/register', () => {
  it('creates the user and returns it with a token, without the password', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({ name: 'Riya Sharma', email: 'riya@example.com' });
    expect(res.body.user._id).toBeDefined();
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect(res.body.user).not.toHaveProperty('password');
    expect(res.body.user).not.toHaveProperty('__v');
  });

  it('stores a hashed password, never the plain one', async () => {
    await register();

    const stored = await User.findOne({ email: validUser.email }).select('+passwordHash');
    expect(stored.passwordHash).toBeDefined();
    expect(stored.passwordHash).not.toBe(validUser.password);
  });

  it('trims and lowercases the email before storing it', async () => {
    const res = await register({ ...validUser, email: '  Riya@EXAMPLE.com ' });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('riya@example.com');
    expect(await User.exists({ email: 'riya@example.com' })).toBeTruthy();
  });

  it('returns 409 CONFLICT for an email that is already registered', async () => {
    await register();

    const res = await register({ ...validUser, name: 'Someone Else' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(detailPaths(res)).toContain('email');
    expect(await User.countDocuments()).toBe(1);
  });

  it('treats an email differing only in case as a duplicate', async () => {
    await register();

    const res = await register({ ...validUser, email: 'RIYA@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('returns 400 with one detail per invalid field', async () => {
    const res = await register({ name: 'R', email: 'not-an-email', password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res).sort()).toEqual(['email', 'name', 'password']);
    expect(await User.countDocuments()).toBe(0);
  });

  it('returns 400 listing every missing field for an empty body', async () => {
    const res = await register({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res).sort()).toEqual(['email', 'name', 'password']);
  });

  it('accepts a password of exactly 8 characters and rejects 7', async () => {
    const tooShort = await register({ ...validUser, password: '1234567' });
    expect(tooShort.status).toBe(400);
    expect(detailPaths(tooShort)).toEqual(['password']);

    const atLimit = await register({ ...validUser, password: '12345678' });
    expect(atLimit.status).toBe(201);
  });

  it('accepts a password of exactly 72 characters and rejects 73', async () => {
    const tooLong = await register({ ...validUser, password: 'a'.repeat(73) });
    expect(tooLong.status).toBe(400);
    expect(detailPaths(tooLong)).toEqual(['password']);

    const atLimit = await register({ ...validUser, password: 'a'.repeat(72) });
    expect(atLimit.status).toBe(201);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await register();
  });

  it('returns the user and a token for the right email and password', async () => {
    const res = await login({ email: validUser.email, password: validUser.password });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user.email).toBe(validUser.email);
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('accepts the email in any case and with surrounding spaces', async () => {
    const res = await login({ email: '  RIYA@Example.com ', password: validUser.password });

    expect(res.status).toBe(200);
  });

  it('returns 401 for a wrong password', async () => {
    const res = await login({ email: validUser.email, password: 'wrong-password' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.message).toBe('Invalid email or password');
    expect(res.body).not.toHaveProperty('token');
  });

  it('returns 401 with the same message for an unknown email', async () => {
    const wrongPassword = await login({ email: validUser.email, password: 'wrong-password' });
    const unknownEmail = await login({ email: 'nobody@example.com', password: 'whatever-1' });

    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('returns 401 for a system user, which has no password', async () => {
    await User.create({ name: 'System Monitor', email: 'system@example.com', isSystem: true });

    const res = await login({ email: 'system@example.com', password: 'anything-1' });

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  it('returns 400 when the password is missing', async () => {
    const res = await login({ email: validUser.email });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toEqual(['password']);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the logged-in user for a valid token', async () => {
    const { token, user } = await registerAndGetToken();

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user._id).toBe(user._id);
    expect(res.body.user.email).toBe(validUser.email);
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('works with the token returned by login, not only by register', async () => {
    await register();
    const { body } = await login({ email: validUser.email, password: validUser.password });

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${body.token}`);

    expect(res.status).toBe(200);
  });

  it('returns 401 "Authentication required" with no token', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.message).toBe('Authentication required');
  });

  it('returns 401 "Authentication required" when the scheme is not Bearer', async () => {
    const { token } = await registerAndGetToken();

    const res = await request(app).get('/api/auth/me').set('Authorization', `Basic ${token}`);

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Authentication required');
  });

  it('returns 401 "Authentication required" for "Bearer" with no token after it', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer');

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Authentication required');
  });

  it('returns 401 "Invalid token" for a malformed token', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer not.a.jwt');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.message).toBe('Invalid token');
  });

  it('returns 401 "Invalid token" for a token signed with a different secret', async () => {
    const { user } = await registerAndGetToken();
    const forged = jwt.sign({ sub: user._id }, 'some-other-secret-that-is-32-chars-long');

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${forged}`);

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid token');
  });

  it('returns 401 "Session expired" for an expired token', async () => {
    const { user } = await registerAndGetToken();
    // Correct secret, but it expired 10 seconds ago.
    const expired = jwt.sign({ sub: user._id }, env.JWT_SECRET, { expiresIn: -10 });

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.message).toBe('Session expired, please log in again');
  });

  it('returns 401 "Account no longer exists" when the user was deleted', async () => {
    const { token } = await registerAndGetToken();
    await User.deleteMany({});

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Account no longer exists');
  });

  it('returns 401, not 400, for a genuine token whose subject is not an ObjectId', async () => {
    const odd = jwt.sign({ sub: 'not-an-object-id' }, env.JWT_SECRET);

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${odd}`);

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Account no longer exists');
  });

  it('returns 401 for a well-formed ObjectId that matches no user', async () => {
    const ghost = jwt.sign({ sub: new mongoose.Types.ObjectId().toString() }, env.JWT_SECRET);

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${ghost}`);

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Account no longer exists');
  });
});

describe('GET /api/users', () => {
  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/users');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('lists users sorted by name and leaves out system users', async () => {
    const { token } = await registerAndGetToken({
      name: 'Zara Khan',
      email: 'zara@example.com',
      password: 'password-123',
    });
    await register({ name: 'Arjun Rao', email: 'arjun@example.com', password: 'password-123' });
    await User.create({ name: 'System Monitor', email: 'system@example.com', isSystem: true });

    const res = await request(app).get('/api/users').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.items.map((u) => u.name)).toEqual(['Arjun Rao', 'Zara Khan']);
    expect(res.body.items.some((u) => u.isSystem)).toBe(false);
    for (const u of res.body.items) {
      expect(u).not.toHaveProperty('passwordHash');
    }
  });
});
