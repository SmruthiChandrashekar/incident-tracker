import mongoose from 'mongoose';
import { SEVERITIES, SOURCES, STATUSES, TIMELINE_TYPES } from '../constants/incident.js';

const { ObjectId } = mongoose.Schema.Types;

// One line on an incident's timeline: what happened, who did it, and when.
const timelineEntrySchema = new mongoose.Schema({
  type: { type: String, enum: TIMELINE_TYPES, required: true },
  message: { type: String, required: true },
  // Empty for entries written by the system (alerts, recovery).
  author: { type: ObjectId, ref: 'User' },
  // For changes: the old and new value, e.g. from 'SEV3' to 'SEV1'.
  from: String,
  to: String,
  createdAt: { type: Date, default: Date.now },
});

const incidentSchema = new mongoose.Schema(
  {
    // Shown to people as INC-<number>.
    number: { type: Number, required: true, unique: true },
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 5000, default: '' },
    service: { type: ObjectId, ref: 'Service', required: true },
    severity: { type: String, enum: SEVERITIES, required: true },
    status: { type: String, enum: STATUSES, default: 'open' },
    assignee: { type: ObjectId, ref: 'User', default: null },
    reportedBy: { type: ObjectId, ref: 'User', required: true },
    source: { type: String, enum: SOURCES, default: 'manual' },
    // Used in phase 8 to group repeated alerts about the same problem into one incident.
    dedupKey: String,
    alertCount: { type: Number, default: 0 },
    startedAt: { type: Date, default: Date.now },
    resolvedAt: Date,
    rootCause: String,
    resolution: String,
    // Stored inside the incident: it is always shown with it and stays small.
    timeline: [timelineEntrySchema],
  },
  {
    timestamps: true,
    // Every save checks the version it loaded, so two people changing the same incident at
    // once can't silently overwrite each other: the second save throws a VersionError (409).
    optimisticConcurrency: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

// Indexes for the filters the incidents list and the dashboard use most.
incidentSchema.index({ status: 1, severity: 1 });
incidentSchema.index({ service: 1, status: 1 });
incidentSchema.index({ assignee: 1, status: 1 });
incidentSchema.index({ dedupKey: 1, status: 1 });

export const Incident = mongoose.model('Incident', incidentSchema);
