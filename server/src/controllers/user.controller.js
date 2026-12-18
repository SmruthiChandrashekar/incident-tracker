import * as userService from '../services/user.service.js';

export async function list(req, res) {
  const users = await userService.listUsers();
  res.json({ items: users });
}
