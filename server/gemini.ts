import { GoogleGenAI } from '@google/genai';

const apiKey = process.env.GEMINI_API_KEY || '';

// Standard client for Gemini text/screenplay/JSON & image generation
export const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for TTS (gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts)
export const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Video (gemini-omni-1.2-flash) & Music (lyria-4 / lyria-3-clip-preview)
export const mediaBetaAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    timeout: 300_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function formatGeminiError(err: unknown, contextLabel: string): { status: number; message: string; requiresPaidKey: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (!hasGeminiKey()) {
    return {
      status: 503,
      message: `${contextLabel} is unavailable because GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.`,
      requiresPaidKey: false,
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: `${contextLabel} hit a quota or rate limit. Paid-tier models (image, video, and music generation) require a billing-enabled API key in Settings > Secrets.`,
      requiresPaidKey: true,
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('api_key_invalid') || lower.includes('400') && lower.includes('api key')) {
    return {
      status: 403,
      message: `${contextLabel} was rejected by the API (${raw.slice(0, 180)}). Check your API key and billing tier in Settings > Secrets.`,
      requiresPaidKey: true,
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `${contextLabel} model was not found or is unavailable for this key tier.`,
      requiresPaidKey: false,
    };
  }
  return {
    status: 502,
    message: `${contextLabel} failed: ${raw.slice(0, 320)}`,
    requiresPaidKey: false,
  };
}

export function mapLanguageToLocale(language: string): string {
  switch (language) {
    case 'Telugu':
      return 'te-IN';
    case 'Hindi':
      return 'hi-IN';
    default:
      return 'en-US';
  }
}
