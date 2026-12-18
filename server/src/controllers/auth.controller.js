import * as authService from '../services/auth.service.js';

// Controllers only deal with HTTP: read the request, call a service, send the response.
// The rules live in the service. req.body has already been checked by validate().

export async function register(req, res) {
  const result = await authService.register(req.body);
  res.status(201).json(result);
}

export async function login(req, res) {
  const result = await authService.login(req.body);
  res.json(result);
}

export async function me(req, res) {
  // requireAuth has already loaded the user.
  res.json({ user: req.user });
}
