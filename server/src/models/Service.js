import mongoose from 'mongoose';

// A "service" is one part of the product that can break, e.g. "Payments API".
// (Not to be confused with the services/ folder, which holds business logic.)

// Filled in by the health checker in phase 8. Stored inside the service document.
const healthSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['unknown', 'up', 'degraded', 'down'], default: 'unknown' },
    lastCheckedAt: Date,
    lastLatencyMs: Number,
    lastError: String,
    consecutiveFailures: { type: Number, default: 0 },
    consecutiveSlow: { type: Number, default: 0 },
    consecutiveSuccesses: { type: Number, default: 0 },
  },
  { _id: false },
);

const serviceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    healthCheckUrl: { type: String, trim: true },
    health: { type: healthSchema, default: () => ({}) },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

// Case-insensitive comparison for names, so "Payments API" and "payments api" clash.
export const NAME_COLLATION = { locale: 'en', strength: 2 };

serviceSchema.index({ name: 1 }, { unique: true, collation: NAME_COLLATION });

export const Service = mongoose.model('Service', serviceSchema);
