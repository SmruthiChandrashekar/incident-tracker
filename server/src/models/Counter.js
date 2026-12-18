import mongoose from 'mongoose';

// One document per counter, e.g. { _id: 'incident', seq: 12 }.
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

export const Counter = mongoose.model('Counter', counterSchema);

// Returns the next number (1, 2, 3, ...) for a counter.
// $inc happens inside MongoDB in a single step, so two incidents created at the same
// moment can never get the same number. upsert creates the counter the first time.
export async function nextSequence(name) {
  const counter = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true },
  );
  return counter.seq;
}
