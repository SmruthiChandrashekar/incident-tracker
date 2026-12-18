import { isAiEnabled } from '../ai/client.js';
import { AppError } from '../utils/AppError.js';

// AI routes answer 503 when no GEMINI_API_KEY is set. The screens ask GET /api/ai/status
// first and hide the AI buttons, so people normally never see this.
export function requireAi(req, res, next) {
  if (!isAiEnabled()) {
    throw new AppError(503, 'AI_DISABLED', 'AI features are off: GEMINI_API_KEY is not set');
  }
  next();
}
