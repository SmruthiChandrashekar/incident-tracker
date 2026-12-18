import { User } from '../models/User.js';

export async function listUsers() {
  // System users (like System Monitor) can't be assigned work, so they are left out.
  return User.find({ isSystem: false }).sort({ name: 1 });
}
