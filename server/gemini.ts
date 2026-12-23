import { GoogleGenAI } from '@google/genai';

// Standard Gemini client for text, multimodal document/image extraction, and structured analysis
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client required for gemini-3.5-transcribe and gemini-3.8-flash-lite-tts
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function extractGeminiErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message || '';
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
      return 'Проверьте ключ API Gemini в панели Settings > Secrets.';
    }
    if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
      return 'Превышен лимит запросов к Gemini API. Попробуйте повторить позже.';
    }
    return msg.slice(0, 260);
  }
  return 'Неизвестная ошибка при обращении к сервису анализа.';
}
