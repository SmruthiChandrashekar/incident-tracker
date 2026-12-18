import { SEVERITIES } from '../constants/incident.js';
import { Incident } from '../models/Incident.js';

// Numbers for the dashboard (design.md section 4.6).

const UNRESOLVED = { status: { $ne: 'resolved' } };
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const LIST_FIELDS = 'number title severity status startedAt service';

// Open incidents per severity, with a 0 for severities that have none.
async function countOpenBySeverity() {
  const groups = await Incident.aggregate([
    { $match: UNRESOLVED },
    { $group: { _id: '$severity', count: { $sum: 1 } } },
  ]);
  const counts = Object.fromEntries(SEVERITIES.map((severity) => [severity, 0]));
  for (const { _id, count } of groups) counts[_id] = count;
  return counts;
}

// My unresolved incidents, worst first (SEV1 sorts before SEV2 as text).
async function findMyOpenIncidents(userId) {
  const filter = { ...UNRESOLVED, assignee: userId };
  const [items, total] = await Promise.all([
    Incident.find(filter)
      .select(LIST_FIELDS)
      .sort({ severity: 1, number: -1 })
      .limit(5)
      .populate('service', 'name'),
    Incident.countDocuments(filter),
  ]);
  return { items, total };
}

async function findOldestUnresolved() {
  return Incident.findOne(UNRESOLVED)
    .select(LIST_FIELDS)
    .sort({ startedAt: 1 })
    .populate('service', 'name');
}

// Average of (resolvedAt - startedAt) for incidents resolved in the last 30 days.
async function averageTimeToResolve(now) {
  const [result] = await Incident.aggregate([
    { $match: { resolvedAt: { $gte: new Date(now - THIRTY_DAYS_MS) } } },
    {
      $group: {
        _id: null,
        averageMs: { $avg: { $subtract: ['$resolvedAt', '$startedAt'] } },
        count: { $sum: 1 },
      },
    },
  ]);
  return {
    averageMs: result ? Math.round(result.averageMs) : null,
    resolvedCount: result?.count ?? 0,
  };
}

// The service with the most incidents started this calendar month (UTC).
async function findTopServiceThisMonth(now) {
  const date = new Date(now);
  const startOfMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  const [top] = await Incident.aggregate([
    { $match: { startedAt: { $gte: startOfMonth } } },
    { $group: { _id: '$service', count: { $sum: 1 } } },
    // Ties go to the service name that sorts first, so the answer is stable.
    { $lookup: { from: 'services', localField: '_id', foreignField: '_id', as: 'service' } },
    { $sort: { count: -1, 'service.name': 1 } },
    { $limit: 1 },
  ]);
  if (!top) return null;
  return {
    service: { _id: top._id, name: top.service[0]?.name ?? 'Deleted service' },
    count: top.count,
  };
}

export async function getDashboardStats(user, now = Date.now()) {
  const [openBySeverity, myOpen, oldestUnresolved, timeToResolve, topServiceThisMonth] =
    await Promise.all([
      countOpenBySeverity(),
      findMyOpenIncidents(user._id),
      findOldestUnresolved(),
      averageTimeToResolve(now),
      findTopServiceThisMonth(now),
    ]);

  return { openBySeverity, myOpen, oldestUnresolved, timeToResolve, topServiceThisMonth };
}
