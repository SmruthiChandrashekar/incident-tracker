import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

// The one place that talks to the AI model, Google Gemini (design.md section 9).
//
// Rules this file enforces:
// - No GEMINI_API_KEY -> AI is off, and every feature says so instead of failing.
// - Gemini must answer in a fixed JSON shape (structured output), then Zod checks it again,
//   including the rules Gemini doesn't enforce itself (like minimum text length).
// - Anything that goes wrong (network, blocked answer, bad JSON) returns null, meaning
//   "no suggestion". An AI problem never breaks a page.

let client = env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }) : null;

const TIMEOUT_MS = 30_000;

// Zod -> JSON Schema for Gemini. The $schema line is for humans and other tools, not the API.
function toGeminiSchema(schema) {
  const jsonSchema = z.toJSONSchema(schema);
  delete jsonSchema.$schema;
  return jsonSchema;
}

export function isAiEnabled() {
  return client !== null;
}

// Tests plug in a fake client here, so they never call the real API.
export function setAiClient(fake) {
  client = fake;
}

/**
 * Asks Gemini for JSON matching `schema`.
 * @param {object} options
 * @param {string} options.system  what the AI is for and how to behave
 * @param {string} options.prompt  the request, with any user-written text inside tags
 * @param {import('zod').ZodType} options.schema  the exact shape of the answer
 * @returns {Promise<object|null>} the checked answer, or null if there is no usable answer
 */
export async function askForJson({ system, prompt, schema }) {
  if (!client) return null;

  try {
    const response = await client.models.generateContent({
      model: env.AI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: system,
        responseMimeType: 'application/json',
        responseJsonSchema: toGeminiSchema(schema),
        httpOptions: {
          timeout: TIMEOUT_MS,
          // Google sometimes answers 503 "high demand" for a moment. Try up to 3 times.
          retryOptions: { attempts: 3, initialDelay: 1 },
        },
      },
    });

    // No text means the answer was blocked (safety) or cut off.
    const text = response.text;
    if (!text) {
      const reason = response.promptFeedback?.blockReason ?? response.candidates?.[0]?.finishReason;
      logger.warn({ reason }, 'AI gave no answer');
      return null;
    }

    // Usually means the answer was cut off mid-JSON (finishReason MAX_TOKENS).
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      const reason = response.candidates?.[0]?.finishReason;
      logger.warn({ reason, length: text.length }, 'AI answer was not valid JSON');
      return null;
    }

    // Structured output makes Gemini follow the shape, but not every rule in it (it skips
    // text lengths, for example), so our own Zod schema has the final say.
    const checked = schema.safeParse(json);
    if (!checked.success) {
      logger.warn({ issues: checked.error.issues }, 'AI answer did not match the schema');
      return null;
    }
    return checked.data;
  } catch (err) {
    // Network errors, timeouts, quota limits: all mean "no suggestion".
    logger.warn(
      { err: { name: err.name, message: err.message, status: err.status } },
      'AI request failed',
    );
    return null;
  }
}
