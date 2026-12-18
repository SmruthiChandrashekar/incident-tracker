import { User } from '../models/User.js';

// The "person" that reports incidents opened by detectors. It can't log in (no password,
// isSystem: true) and can't be assigned. Its email isn't a valid address, so nobody can
// register it.
const SYSTEM_USER = { name: 'System Monitor', email: 'system-monitor', isSystem: true };

// Returns the System Monitor user, creating it the first time.
export async function getSystemUser() {
  return User.findOneAndUpdate(
    { isSystem: true },
    { $setOnInsert: SYSTEM_USER },
    { upsert: true, returnDocument: 'after' },
  );
}
