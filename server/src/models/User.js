import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // select: false means queries leave this field out unless they ask for it
    // with .select('+passwordHash'), so it can't leak into a response by accident.
    passwordHash: {
      type: String,
      select: false,
      // The System Monitor user (phase 8) never logs in, so it has no password.
      required: function () {
        return !this.isSystem;
      },
    },
    isSystem: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: {
      // Runs whenever a user is turned into JSON for a response.
      transform(doc, ret) {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  },
);

export const User = mongoose.model('User', userSchema);
