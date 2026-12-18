import { env } from '../config/env.js';
import * as aiService from '../ai/ai.service.js';
import { isAiEnabled } from '../ai/client.js';

// Every AI answer is { suggestion: {...} } or { suggestion: null } when the AI had nothing
// usable. Both are 200: "no suggestion" is a normal outcome the screens handle, not an error.

export function status(req, res) {
  res.json({ enabled: isAiEnabled(), model: isAiEnabled() ? env.AI_MODEL : null });
}

export async function triage(req, res) {
  res.json({ suggestion: await aiService.suggestTriage(req.body) });
}

export async function postmortem(req, res) {
  res.json({ suggestion: await aiService.draftPostmortem(req.params.id) });
}

export async function summary(req, res) {
  res.json({ suggestion: await aiService.summarize(req.params.id) });
}
