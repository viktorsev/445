import type { EngineId, EngineResult, TranslationDirection } from '../types/translator';

function splitShortChunks(text: string, maxLen: number): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  const parts = text.split(/(\n+)/);
  let cur = '';
  for (const p of parts) {
    if ((cur + p).length <= maxLen) {
      cur += p;
    } else {
      if (cur) chunks.push(cur);
      if (p.length <= maxLen) {
        cur = p;
      } else {
        for (let i = 0; i < p.length; i += maxLen) {
          chunks.push(p.slice(i, i + maxLen));
        }
        cur = '';
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

function getBrowserPair(direction: TranslationDirection): { src: string; tgt: string } {
  switch (direction) {
    case 'lv-ru':
      return { src: 'lv', tgt: 'ru' };
    case 'ru-en':
      return { src: 'ru', tgt: 'en' };
    case 'en-ru':
      return { src: 'en', tgt: 'ru' };
    case 'ru-lv':
    default:
      return { src: 'ru', tgt: 'lv' };
  }
}

async function tryGoogleBrowser(
  text: string,
  direction: TranslationDirection,
  webUrl?: string
): Promise<EngineResult | null> {
  const { src, tgt } = getBrowserPair(direction);
  const start = Date.now();
  const chunks = splitShortChunks(text, 1400);

  // 1) Chrome extension endpoint (CORS: *)
  try {
    const out: string[] = [];
    for (const chunk of chunks) {
      const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${src}&tl=${tgt}&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as unknown;
      const part = Array.isArray(data)
        ? data
            .map((item) =>
              typeof item === 'string'
                ? item
                : Array.isArray(item) && typeof item[0] === 'string'
                  ? item[0]
                  : ''
            )
            .join('')
        : '';
      if (!part.trim()) throw new Error('empty');
      out.push(part);
    }
    return {
      id: 'google',
      name: 'Google Translate',
      status: 'ok',
      translation: out.join(''),
      note: 'Бесплатный шлюз Google (через браузер)',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch {
    // Try GTX endpoint
  }

  // 2) Standard GTX endpoint
  try {
    const out: string[] = [];
    for (const chunk of chunks) {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${src}&tl=${tgt}&dt=t&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as unknown[];
      if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error('bad');
      const part = (data[0] as unknown[])
        .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
        .join('');
      if (!part.trim()) throw new Error('empty');
      out.push(part);
    }
    return {
      id: 'google',
      name: 'Google Translate',
      status: 'ok',
      translation: out.join(''),
      note: 'Бесплатный шлюз GTX (через браузер)',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch {
    return null;
  }
}

async function tryMicrosoftBrowser(
  text: string,
  direction: TranslationDirection,
  webUrl?: string
): Promise<EngineResult | null> {
  const { src, tgt } = getBrowserPair(direction);
  const start = Date.now();
  try {
    const res = await fetch(
      `https://edge.microsoft.com/translate/translatetext?from=${src}&to=${tgt}`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(4500),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([text.slice(0, 3500)]),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ translations?: Array<{ text?: string }> }>;
    const translated = data?.[0]?.translations?.[0]?.text ?? '';
    if (!translated.trim()) return null;
    return {
      id: 'microsoft',
      name: 'Microsoft Translator',
      status: 'ok',
      translation: translated,
      note: 'Бесплатный шлюз Edge (через браузер)',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch {
    return null;
  }
}

async function tryMyMemoryBrowser(
  text: string,
  direction: TranslationDirection,
  webUrl?: string
): Promise<EngineResult | null> {
  const { src, tgt } = getBrowserPair(direction);
  const start = Date.now();
  try {
    const chunks = splitShortChunks(text, 440);
    const out: string[] = [];
    for (const chunk of chunks) {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${src}|${tgt}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        responseStatus?: number;
        responseData?: { translatedText?: string };
      };
      if (data.responseStatus && data.responseStatus !== 200) return null;
      const part = data?.responseData?.translatedText ?? '';
      if (!part.trim() || part.includes('MYMEMORY WARNING')) return null;
      out.push(part);
    }
    return {
      id: 'mymemory',
      name: 'MyMemory',
      status: 'ok',
      translation: out.join(''),
      note: 'Открытая память переводов (через браузер)',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch {
    return null;
  }
}

export async function retryFailedEnginesInBrowser(
  text: string,
  direction: TranslationDirection,
  serverResults: EngineResult[]
): Promise<EngineResult[]> {
  const failedIds = new Map<EngineId, EngineResult>();
  for (const r of serverResults) {
    if (r.status === 'error' && (r.id === 'google' || r.id === 'microsoft' || r.id === 'mymemory')) {
      failedIds.set(r.id, r);
    }
  }
  if (failedIds.size === 0) return [];

  const tasks: Array<Promise<EngineResult | null>> = [];
  if (failedIds.has('google')) {
    tasks.push(tryGoogleBrowser(text, direction, failedIds.get('google')?.webUrl));
  }
  if (failedIds.has('microsoft')) {
    tasks.push(tryMicrosoftBrowser(text, direction, failedIds.get('microsoft')?.webUrl));
  }
  if (failedIds.has('mymemory')) {
    tasks.push(tryMyMemoryBrowser(text, direction, failedIds.get('mymemory')?.webUrl));
  }

  const settled = await Promise.all(tasks);
  return settled.filter((item): item is EngineResult => item !== null);
}
