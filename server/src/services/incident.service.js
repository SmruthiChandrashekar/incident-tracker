import { STATUS_TRANSITIONS } from '../constants/incident.js';
import { nextSequence } from '../models/Counter.js';
import { Incident } from '../models/Incident.js';
import { Service } from '../models/Service.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

// Business rules for incidents (design.md section 5).

const USER_FIELDS = 'name email';

// What to fill in when one incident is returned in full.
const DETAIL_POPULATE = [
  { path: 'service', select: 'name owner healthCheckUrl' },
  { path: 'assignee', select: USER_FIELDS },
  { path: 'reportedBy', select: USER_FIELDS },
  { path: 'timeline.author', select: 'name' },
];

function incidentNotFound() {
  return new AppError(404, 'NOT_FOUND', 'Incident not found');
}

// 422 = the input is well-formed, but a business rule says no.
function ruleViolation(message) {
  return new AppError(422, 'RULE_VIOLATION', message);
}

function invalidField(path, message) {
  return new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [{ path, message }]);
}

// Only real people can be assigned (not the System Monitor).
async function findAssignableUser(userId) {
  const user = await User.findOne({ _id: userId, isSystem: false });
  if (!user) throw invalidField('assignee', 'User not found');
  return user;
}

// Rule 3: a SEV1 must always have someone working on it.
function checkSev1HasAssignee(severity, assignee) {
  if (severity === 'SEV1' && !assignee) {
    throw ruleViolation('A SEV1 incident must have an assignee');
  }
}

// Makes characters like "." or "(" in the search box match literally instead of
// being treated as regular-expression syntax.
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function createIncident(input, reporter) {
  const service = await Service.findById(input.service);
  if (!service) throw invalidField('service', 'Service not found');

  // assignee not sent -> the service owner; assignee: null -> deliberately unassigned.
  let assignee = null;
  if (input.assignee === undefined) {
    assignee = await User.findById(service.owner);
  } else if (input.assignee !== null) {
    assignee = await findAssignableUser(input.assignee);
  }

  checkSev1HasAssignee(input.severity, assignee);

  const assignedText = assignee ? `assigned to ${assignee.name}` : 'unassigned';
  const incident = await Incident.create({
    number: await nextSequence('incident'),
    title: input.title,
    description: input.description,
    service: service._id,
    severity: input.severity,
    assignee: assignee?._id ?? null,
    reportedBy: reporter._id,
    source: 'manual',
    timeline: [
      {
        type: 'created',
        message: `Reported as ${input.severity}, ${assignedText}`,
        author: reporter._id,
      },
    ],
  });

  return incident.populate(DETAIL_POPULATE);
}

export async function listIncidents(query, currentUser) {
  const filter = {};
  if (query.status === 'unresolved') filter.status = { $ne: 'resolved' };
  else if (query.status) filter.status = query.status;
  if (query.severity) filter.severity = query.severity;
  if (query.service) filter.service = query.service;
  if (query.assignee) {
    filter.assignee = query.assignee === 'me' ? currentUser._id : query.assignee;
  }
  if (query.q) {
    // Case-insensitive "contains" search on the title.
    filter.title = { $regex: escapeRegex(query.q), $options: 'i' };
  }

  const { page, limit } = query;
  // Both queries run at the same time: one page of results, and the total for paging.
  const [items, total] = await Promise.all([
    Incident.find(filter)
      .select('-timeline') // the list doesn't show timelines, so don't send them
      .sort({ number: -1 }) // newest first
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('service', 'name')
      .populate('assignee', USER_FIELDS),
    Incident.countDocuments(filter),
  ]);

  return { items, page, limit, total };
}

export async function getIncident(id) {
  const incident = await Incident.findById(id).populate(DETAIL_POPULATE);
  if (!incident) throw incidentNotFound();
  return incident;
}

export async function updateIncident(id, changes, user) {
  const incident = await Incident.findById(id);
  if (!incident) throw incidentNotFound();

  // Rule 5: a resolved incident is a closed record.
  if (incident.status === 'resolved') {
    throw ruleViolation('Resolved incidents are read-only. Reopen it to make changes.');
  }

  // Rule 4: every real change gets a timeline entry. Unchanged values are ignored.
  const entries = [];

  if (changes.title !== undefined && changes.title !== incident.title) {
    entries.push({
      type: 'edited',
      message: 'Changed the title',
      from: incident.title,
      to: changes.title,
    });
    incident.title = changes.title;
  }

  if (changes.description !== undefined && changes.description !== incident.description) {
    entries.push({ type: 'edited', message: 'Changed the description' });
    incident.description = changes.description;
  }

  if (changes.severity !== undefined && changes.severity !== incident.severity) {
    entries.push({
      type: 'severity_change',
      message: `Severity changed from ${incident.severity} to ${changes.severity}`,
      from: incident.severity,
      to: changes.severity,
    });
    incident.severity = changes.severity;
  }

  if (changes.assignee !== undefined) {
    const currentId = incident.assignee ? incident.assignee.toString() : null;
    if (changes.assignee !== currentId) {
      const newAssignee = changes.assignee ? await findAssignableUser(changes.assignee) : null;
      entries.push({
        type: 'assignment',
        message: newAssignee ? `Assigned to ${newAssignee.name}` : 'Unassigned',
      });
      incident.assignee = newAssignee?._id ?? null;
    }
  }

  // Checked after applying the changes, so raising to SEV1 and unassigning are both caught.
  checkSev1HasAssignee(incident.severity, incident.assignee);

  if (entries.length > 0) {
    for (const entry of entries) {
      incident.timeline.push({ ...entry, author: user._id });
    }
    await incident.save();
  }

  return incident.populate(DETAIL_POPULATE);
}

const MIN_RESOLVE_TEXT = 10;

// Rule 2: an incident can only be closed with a written root cause and resolution.
function checkResolveText(rootCause, resolution) {
  const missing = [];
  if (!rootCause || rootCause.length < MIN_RESOLVE_TEXT) missing.push('rootCause');
  if (!resolution || resolution.length < MIN_RESOLVE_TEXT) missing.push('resolution');
  if (missing.length > 0) {
    throw ruleViolation(
      `Resolving needs ${missing.join(' and ')} (at least ${MIN_RESOLVE_TEXT} characters each)`,
    );
  }
}

// Adds the optional note sent with a status change to the timeline message.
function withNote(message, note) {
  return note ? `${message}. Note: ${note}` : message;
}

export async function changeStatus(id, input, user) {
  const incident = await Incident.findById(id);
  if (!incident) throw incidentNotFound();

  const from = incident.status;
  const to = input.status;

  // Rule 1: only the moves in the transition table are allowed.
  if (!STATUS_TRANSITIONS[from].includes(to)) {
    throw ruleViolation(`Cannot move an incident from ${from} to ${to}`);
  }

  let entry;
  if (to === 'resolved') {
    checkResolveText(input.rootCause, input.resolution);
    incident.rootCause = input.rootCause;
    incident.resolution = input.resolution;
    incident.resolvedAt = new Date();
    entry = { type: 'resolved', message: `Resolved (was ${from})` };
  } else if (from === 'resolved') {
    // Reopen. Rule 8: time to resolve starts counting again, so resolvedAt is cleared.
    // rootCause and resolution stay as history and are overwritten on the next resolve.
    incident.resolvedAt = undefined;
    entry = { type: 'reopened', message: `Reopened, status set to ${to}` };
  } else {
    entry = { type: 'status_change', message: `Status changed from ${from} to ${to}` };
  }

  incident.status = to;
  // Rule 4: every change is written to the timeline.
  incident.timeline.push({
    ...entry,
    message: withNote(entry.message, input.note),
    from,
    to,
    author: user._id,
  });
  await incident.save();

  return incident.populate(DETAIL_POPULATE);
}

// Notes are allowed on resolved incidents too: rule 5 only locks the incident's details.
export async function addNote(id, message, user) {
  const incident = await Incident.findById(id);
  if (!incident) throw incidentNotFound();

  incident.timeline.push({ type: 'note', message, author: user._id });
  await incident.save();

  return incident.populate(DETAIL_POPULATE);
}
