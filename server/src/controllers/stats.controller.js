import * as statsService from '../services/stats.service.js';

export async function dashboard(req, res) {
  const stats = await statsService.getDashboardStats(req.user);
  res.json(stats);
}
