import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';

function sendError(res, status, code, message, details) {
  res.status(status).json({ error: { code, message, details } });
}

// Express only treats a middleware as an error handler if it takes 4 arguments.
export function errorHandler(err, req, res, next) {
  // A response has already started, so we can't send ours: let Express close the connection.
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    return sendError(res, err.status, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid input', details);
  }

  if (err instanceof mongoose.Error.CastError) {
    return sendError(res, 400, 'VALIDATION_ERROR', `Invalid ${err.path}`);
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((fieldError) => ({
      path: fieldError.path,
      message: fieldError.message,
    }));
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid input', details);
  }

  // 11000 is MongoDB's "duplicate key" error code (a unique index was violated).
  if (err.code === 11000) {
    const fields = Object.keys(err.keyValue ?? {});
    const details = fields.map((field) => ({ path: field, message: 'Already exists' }));
    return sendError(res, 409, 'CONFLICT', 'Duplicate value', details);
  }

  // Thrown by save() on a model with optimisticConcurrency (Incident) when someone else
  // saved the same document after it was loaded.
  if (err.name === 'VersionError') {
    return sendError(
      res,
      409,
      'CONFLICT',
      'This incident was changed by someone else. Reload and try again.',
    );
  }

  // Thrown by express.json() before any route runs.
  if (err.type === 'entity.parse.failed') {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Request body is not valid JSON');
  }
  if (err.type === 'entity.too.large') {
    return sendError(res, 413, 'VALIDATION_ERROR', 'Request body is too large');
  }

  // req.log (from pino-http) adds the request details to the log line.
  req.log.error(err);
  return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong');
}
