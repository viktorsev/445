import type {
  EngineId,
  EngineResult,
  TranslationDirection,
  TranslationStyle,
} from '../src/types/translator.ts';
import { ai, hasGeminiKey, extractGeminiErrorMessage } from './gemini.ts';

const FETCH_TIMEOUT_MS = 3800;

export function getLangPair(direction: TranslationDirection): {
  src: 'ru' | 'lv' | 'en';
  tgt: 'lv' | 'ru' | 'en';
  srcUpper: 'RU' | 'LV' | 'EN';
  tgtUpper: 'LV' | 'RU' | 'EN';
} {
  switch (direction) {
    case 'lv-ru':
      return { src: 'lv', tgt: 'ru', srcUpper: 'LV', tgtUpper: 'RU' };
    case 'ru-en':
      return { src: 'ru', tgt: 'en', srcUpper: 'RU', tgtUpper: 'EN' };
    case 'en-ru':
      return { src: 'en', tgt: 'ru', srcUpper: 'EN', tgtUpper: 'RU' };
    case 'ru-lv':
    default:
      return { src: 'ru', tgt: 'lv', srcUpper: 'RU', tgtUpper: 'LV' };
  }
}

export function getWebUrls(text: string, direction: TranslationDirection): Record<string, string> {
  const { src, tgt } = getLangPair(direction);
  const sample = text.slice(0, 1800);
  const enc = encodeURIComponent(sample);
  const mmPair =
    direction === 'lv-ru'
      ? 'Latvian/Russian'
      : direction === 'ru-en'
        ? 'Russian/English'
        : direction === 'en-ru'
          ? 'English/Russian'
          : 'Russian/Latvian';
  return {
    google: `https://translate.google.com/?sl=${src}&tl=${tgt}&text=${enc}&op=translate`,
    microsoft: `https://www.bing.com/translator?from=${src}&to=${tgt}&text=${enc}`,
    yandex: `https://translate.yandex.ru/?source_lang=${src}&target_lang=${tgt}&text=${enc}`,
    hugo: `https://hugo.lv/en`,
    deepl: `https://www.deepl.com/translator#${src}/${tgt}/${enc}`,
    mymemory: `https://mymemory.translated.net/en/${mmPair}/${encodeURIComponent(sample.slice(0, 200))}`,
    lingva: `https://lingva.ml/${src}/${tgt}/${encodeURIComponent(sample.slice(0, 400))}`,
  };
}

export function getProviderAvailability(): Record<EngineId, { configured: boolean; note: string }> {
  return {
    google: { configured: true, note: 'Бесплатный шлюз Google Translate (сервер + браузер)' },
    microsoft: {
      configured: true,
      note: process.env.AZURE_TRANSLATOR_KEY
        ? 'Официальный API Azure Translator'
        : 'Бесплатный прямой шлюз Microsoft Edge',
    },
    mymemory: { configured: true, note: 'Открытая база переводов MyMemory' },
    lingva: { configured: true, note: 'Публичный прокси Lingva Translate' },
    gemini: {
      configured: hasGeminiKey(),
      note: hasGeminiKey() ? 'Быстрый нейроперевод Gemini' : 'Ожидает ключ GEMINI_API_KEY',
    },
    yandex: {
      configured: Boolean(process.env.YANDEX_TRANSLATE_API_KEY),
      note: process.env.YANDEX_TRANSLATE_API_KEY
        ? 'Официальный Yandex Cloud Translate'
        : 'Без ключа API доступна веб-версия и ручная вставка',
    },
    hugo: {
      configured: Boolean(process.env.HUGO_API_URL && process.env.HUGO_API_KEY),
      note:
        process.env.HUGO_API_URL && process.env.HUGO_API_KEY
          ? 'Подключён авторизованный API Hugo.lv'
          : 'API Hugo.lv требует доступа VIRSIS/KISC; доступна вставка вручную',
    },
    deepl: {
      configured: Boolean(process.env.DEEPL_API_KEY),
      note: process.env.DEEPL_API_KEY
        ? 'Официальный API DeepL'
        : 'Требуется ключ DEEPL_API_KEY или вставка вручную',
    },
    libre: {
      configured: Boolean(process.env.LIBRETRANSLATE_URL),
      note: process.env.LIBRETRANSLATE_URL
        ? 'Настроен сервер LibreTranslate'
        : 'Требуется собственный адрес LIBRETRANSLATE_URL',
    },
    manual: { configured: true, note: 'Ручная вставка для сравнения' },
  };
}

function splitTextIntoChunks(text: string, maxLen: number): string[] {
  const normalized = text.replace(/\r\n/g, '\n');
  if (normalized.length <= maxLen) return [normalized];

  const chunks: string[] = [];
  const paragraphs = normalized.split(/(\n+)/);
  let current = '';

  for (const part of paragraphs) {
    if ((current + part).length <= maxLen) {
      current += part;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = '';
    }
    if (part.length <= maxLen) {
      current = part;
    } else {
      const sentences = part.split(/(?<=[.!?…])\s+/);
      for (const sentence of sentences) {
        if ((current + (current ? ' ' : '') + sentence).length <= maxLen) {
          current += (current ? ' ' : '') + sentence;
        } else {
          if (current) chunks.push(current);
          if (sentence.length <= maxLen) {
            current = sentence;
          } else {
            for (let i = 0; i < sentence.length; i += maxLen) {
              chunks.push(sentence.slice(i, i + maxLen));
            }
            current = '';
          }
        }
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function translateGoogleFree(
  text: string,
  direction: TranslationDirection,
  webUrl: string
): Promise<EngineResult> {
  const start = Date.now();
  const { src, tgt } = getLangPair(direction);
  const chunks = splitTextIntoChunks(text, 1600);

  // Method 1: Chrome extension endpoint (often bypasses GTX 429)
  try {
    const out: string[] = [];
    for (const chunk of chunks) {
      const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${src}&tl=${tgt}&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(4000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'application/json',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as unknown;
      let part = '';
      if (Array.isArray(data)) {
        part = data
          .map((item) => (typeof item === 'string' ? item : Array.isArray(item) && typeof item[0] === 'string' ? item[0] : ''))
          .join('');
      }
      if (!part.trim()) throw new Error('Пустой ответ');
      out.push(part);
    }
    return {
      id: 'google',
      name: 'Google Translate',
      status: 'ok',
      translation: out.join(''),
      note: 'Бесплатный шлюз Google',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch {
    // Fallback to GTX endpoint
  }

  // Method 2: Standard GTX endpoint
  try {
    const out: string[] = [];
    for (const chunk of chunks) {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${src}&tl=${tgt}&dt=t&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(4000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'application/json',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as unknown[];
      if (!Array.isArray(data) || !Array.isArray(data[0])) {
        throw new Error('Некорректный ответ сервиса');
      }
      const translated = (data[0] as unknown[])
        .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
        .join('');
      out.push(translated);
    }
    const finalText = out.join('');
    if (!finalText.trim()) throw new Error('Пустой перевод');
    return {
      id: 'google',
      name: 'Google Translate',
      status: 'ok',
      translation: finalText,
      note: 'Бесплатный шлюз (GTX)',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch (err) {
    return {
      id: 'google',
      name: 'Google Translate',
      status: 'error',
      translation: '',
      note: `Серверный лимит: ${err instanceof Error ? err.message : 'ошибка сети'}`,
      latencyMs: Date.now() - start,
      webUrl,
    };
  }
}

async function translateMicrosoft(
  text: string,
  direction: TranslationDirection,
  webUrl: string
): Promise<EngineResult> {
  const start = Date.now();
  const { src, tgt } = getLangPair(direction);
  const azureKey = process.env.AZURE_TRANSLATOR_KEY?.trim();
  const azureRegion = process.env.AZURE_TRANSLATOR_REGION?.trim() || 'westeurope';

  try {
    if (azureKey) {
      const res = await fetch(
        `https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=${src}&to=${tgt}`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            'Ocp-Apim-Subscription-Key': azureKey,
            'Ocp-Apim-Subscription-Region': azureRegion,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify([{ Text: text }]),
        }
      );
      if (!res.ok) throw new Error(`Azure HTTP ${res.status}`);
      const data = (await res.json()) as Array<{ translations?: Array<{ text?: string }> }>;
      const translated = data?.[0]?.translations?.[0]?.text ?? '';
      if (!translated.trim()) throw new Error('Пустой перевод');
      return {
        id: 'microsoft',
        name: 'Microsoft Translator',
        status: 'ok',
        translation: translated,
        note: 'Официальный Azure API',
        latencyMs: Date.now() - start,
        webUrl,
      };
    }

    // Direct keyless Microsoft Edge Translate endpoint (verified working, ~60ms)
    const chunks = splitTextIntoChunks(text, 3500);
    const out: string[] = [];
    for (const chunk of chunks) {
      const trRes = await fetch(
        `https://edge.microsoft.com/translate/translatetext?from=${src}&to=${tgt}`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            'Content-Type': 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
          },
          body: JSON.stringify([chunk]),
        }
      );
      if (!trRes.ok) throw new Error(`Edge HTTP ${trRes.status}`);
      const data = (await trRes.json()) as Array<{ translations?: Array<{ text?: string }> }>;
      out.push(data?.[0]?.translations?.[0]?.text ?? '');
    }
    const finalText = out.join('');
    if (!finalText.trim()) throw new Error('Пустой перевод');
    return {
      id: 'microsoft',
      name: 'Microsoft Translator',
      status: 'ok',
      translation: finalText,
      note: 'Бесплатный шлюз (Edge)',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch (err) {
    return {
      id: 'microsoft',
      name: 'Microsoft Translator',
      status: 'error',
      translation: '',
      note: `Сервис недоступен: ${err instanceof Error ? err.message : 'ошибка сети'}`,
      latencyMs: Date.now() - start,
      webUrl,
    };
  }
}

async function translateMyMemory(
  text: string,
  direction: TranslationDirection,
  webUrl: string
): Promise<EngineResult> {
  const start = Date.now();
  const { src, tgt } = getLangPair(direction);
  try {
    const chunks = splitTextIntoChunks(text, 440);
    const out: string[] = [];
    for (const chunk of chunks) {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${src}|${tgt}`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(4000),
        headers: {
          Accept: 'application/json',
          'User-Agent': 'SkaidriTranslator/1.0',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        responseStatus?: number;
        responseDetails?: string;
        responseData?: { translatedText?: string };
      };
      if (data.responseStatus && data.responseStatus !== 200) {
        throw new Error(data.responseDetails || `Статус ${data.responseStatus}`);
      }
      const part = data?.responseData?.translatedText ?? '';
      if (!part.trim() || part.includes('MYMEMORY WARNING')) {
        throw new Error('Достигнут дневной лимит MyMemory');
      }
      out.push(part);
    }
    return {
      id: 'mymemory',
      name: 'MyMemory',
      status: 'ok',
      translation: out.join(''),
      note: 'Открытая память переводов',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch (err) {
    return {
      id: 'mymemory',
      name: 'MyMemory',
      status: 'error',
      translation: '',
      note: `Не удалось получить перевод: ${err instanceof Error ? err.message : 'ошибка сети'}`,
      latencyMs: Date.now() - start,
      webUrl,
    };
  }
}

async function translateLingva(
  text: string,
  direction: TranslationDirection,
  webUrl: string
): Promise<EngineResult> {
  const start = Date.now();
  const { src, tgt } = getLangPair(direction);
  const instances = [
    'https://lingva.ml',
    'https://translate.plausibility.cloud',
    'https://lingva.garudalinux.org',
  ];
  const chunks = splitTextIntoChunks(text, 600);

  let lastError = 'Все публичные узлы недоступны';
  for (const base of instances) {
    try {
      const out: string[] = [];
      for (const chunk of chunks) {
        const url = `${base}/api/v1/${src}/${tgt}/${encodeURIComponent(chunk)}`;
        const res = await fetch(url, {
          signal: AbortSignal.timeout(3000),
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('json')) throw new Error('Ответ не в формате JSON');
        const data = (await res.json()) as { translation?: string };
        if (!data.translation || !data.translation.trim()) {
          throw new Error('Пустой ответ');
        }
        out.push(data.translation);
      }
      const host = new URL(base).host;
      return {
        id: 'lingva',
        name: 'Lingva Translate',
        status: 'ok',
        translation: out.join(''),
        note: `Публичный прокси (${host})`,
        latencyMs: Date.now() - start,
        webUrl,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'ошибка сети';
    }
  }

  return {
    id: 'lingva',
    name: 'Lingva Translate',
    status: 'error',
    translation: '',
    note: `Публичные узлы ограничены: ${lastError}`,
    latencyMs: Date.now() - start,
    webUrl,
  };
}

async function translateYandex(
  text: string,
  direction: TranslationDirection,
  webUrl: string
): Promise<EngineResult> {
  const start = Date.now();
  const { src, tgt } = getLangPair(direction);
  const apiKey = process.env.YANDEX_TRANSLATE_API_KEY?.trim();
  const folderId = process.env.YANDEX_FOLDER_ID?.trim();

  if (apiKey) {
    try {
      const body: Record<string, unknown> = {
        sourceLanguageCode: src,
        targetLanguageCode: tgt,
        texts: [text],
      };
      if (folderId) body.folderId = folderId;

      const res = await fetch('https://translate.api.cloud.yandex.net/translate/v2/translate', {
        method: 'POST',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Authorization: `Api-Key ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { translations?: Array<{ text?: string }> };
      const translated = data?.translations?.[0]?.text ?? '';
      if (!translated.trim()) throw new Error('Пустой перевод');
      return {
        id: 'yandex',
        name: 'Яндекс Переводчик',
        status: 'ok',
        translation: translated,
        note: 'Официальный Yandex Cloud API',
        latencyMs: Date.now() - start,
        webUrl,
      };
    } catch (err) {
      return {
        id: 'yandex',
        name: 'Яндекс Переводчик',
        status: 'error',
        translation: '',
        note: `Ошибка Yandex Cloud API: ${err instanceof Error ? err.message : 'ошибка сети'}`,
        latencyMs: Date.now() - start,
        webUrl,
      };
    }
  }

  return {
    id: 'yandex',
    name: 'Яндекс Переводчик',
    status: 'requires_key',
    translation: '',
    note: 'Без ключа API Яндекс закрывает прямой доступ. Откройте веб-версию и вставьте перевод для сравнения.',
    latencyMs: Date.now() - start,
    webUrl,
  };
}

async function translateHugo(
  text: string,
  direction: TranslationDirection,
  webUrl: string
): Promise<EngineResult> {
  const start = Date.now();
  const { src, tgt } = getLangPair(direction);
  const apiUrl = process.env.HUGO_API_URL?.trim();
  const apiKey = process.env.HUGO_API_KEY?.trim();

  if (apiUrl && apiKey && isSafeHttpUrl(apiUrl)) {
    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text,
          sourceLanguage: src,
          targetLanguage: tgt,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { translation?: string; text?: string; result?: string };
      const translated = data.translation || data.text || data.result || '';
      if (!translated.trim()) throw new Error('Пустой ответ Hugo.lv');
      return {
        id: 'hugo',
        name: 'Hugo.lv (Tilde)',
        status: 'ok',
        translation: translated,
        note: 'Авторизованный API Hugo.lv',
        latencyMs: Date.now() - start,
        webUrl,
      };
    } catch (err) {
      return {
        id: 'hugo',
        name: 'Hugo.lv (Tilde)',
        status: 'error',
        translation: '',
        note: `Ошибка API Hugo.lv: ${err instanceof Error ? err.message : 'ошибка сети'}`,
        latencyMs: Date.now() - start,
        webUrl,
      };
    }
  }

  return {
    id: 'hugo',
    name: 'Hugo.lv (Tilde)',
    status: 'manual_only',
    translation: '',
    note: 'Открытого публичного API у Hugo.lv нет (требуется регистрация в VIRSIS/KISC). Скопируйте текст на hugo.lv и вставьте результат в сравнение.',
    latencyMs: Date.now() - start,
    webUrl,
  };
}

async function translateDeepL(
  text: string,
  direction: TranslationDirection,
  webUrl: string
): Promise<EngineResult> {
  const start = Date.now();
  const { srcUpper, tgtUpper } = getLangPair(direction);
  const apiKey = process.env.DEEPL_API_KEY?.trim();
  if (!apiKey) {
    return {
      id: 'deepl',
      name: 'DeepL',
      status: 'requires_key',
      translation: '',
      note: 'Требуется ключ DEEPL_API_KEY (поддерживает Free API) или вставьте перевод с deepl.com.',
      latencyMs: Date.now() - start,
      webUrl,
    };
  }
  try {
    const endpoint = apiKey.endsWith(':fx')
      ? 'https://api-free.deepl.com/v2/translate'
      : 'https://api.deepl.com/v2/translate';
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: [text],
        source_lang: srcUpper,
        target_lang: tgtUpper,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { translations?: Array<{ text?: string }> };
    const translated = data?.translations?.[0]?.text ?? '';
    if (!translated.trim()) throw new Error('Пустой перевод');
    return {
      id: 'deepl',
      name: 'DeepL',
      status: 'ok',
      translation: translated,
      note: apiKey.endsWith(':fx') ? 'DeepL API Free' : 'DeepL API Pro',
      latencyMs: Date.now() - start,
      webUrl,
    };
  } catch (err) {
    return {
      id: 'deepl',
      name: 'DeepL',
      status: 'error',
      translation: '',
      note: `Ошибка DeepL API: ${err instanceof Error ? err.message : 'ошибка сети'}`,
      latencyMs: Date.now() - start,
      webUrl,
    };
  }
}

async function translateLibre(
  text: string,
  direction: TranslationDirection
): Promise<EngineResult> {
  const start = Date.now();
  const { src, tgt } = getLangPair(direction);
  const baseUrl = process.env.LIBRETRANSLATE_URL?.trim();
  const apiKey = process.env.LIBRETRANSLATE_API_KEY?.trim();

  if (!baseUrl || !isSafeHttpUrl(baseUrl)) {
    return {
      id: 'libre',
      name: 'LibreTranslate',
      status: 'requires_key',
      translation: '',
      note: 'Не указан адрес экземпляра LIBRETRANSLATE_URL.',
      latencyMs: Date.now() - start,
    };
  }

  try {
    const endpoint = `${baseUrl.replace(/\/+$/, '')}/translate`;
    const body: Record<string, string> = {
      q: text,
      source: src,
      target: tgt,
      format: 'text',
    };
    if (apiKey) body.api_key = apiKey;

    const res = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { translatedText?: string };
    if (!data.translatedText?.trim()) throw new Error('Пустой перевод');
    return {
      id: 'libre',
      name: 'LibreTranslate',
      status: 'ok',
      translation: data.translatedText,
      note: 'Собственный узел LibreTranslate',
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      id: 'libre',
      name: 'LibreTranslate',
      status: 'error',
      translation: '',
      note: `Ошибка LibreTranslate: ${err instanceof Error ? err.message : 'ошибка сети'}`,
      latencyMs: Date.now() - start,
    };
  }
}

const STYLE_INSTRUCTIONS_RU_LV: Record<TranslationStyle, string> = {
  neutral: 'нейтральный, естественный и максимально точный к оригиналу стиль',
  formal: 'официально-деловой и юридически точный стиль (как в государственных документах Латвии)',
  literary: 'литературный, выразительный стиль с сохранением ритма и образности оригинала',
  conversational: 'живой разговорный стиль, естественный для носителей латышского языка',
};

const STYLE_INSTRUCTIONS_LV_RU: Record<TranslationStyle, string> = {
  neutral: 'нейтральный, естественный и максимально точный к оригиналу стиль',
  formal: 'официально-деловой и юридически точный русский стиль (документы, письма, ведомственные тексты)',
  literary: 'литературный, выразительный русский стиль с сохранением интонации и образности оригинала',
  conversational: 'живой разговорный русский стиль, естественный для носителей языка',
};

const STYLE_INSTRUCTIONS_RU_EN: Record<TranslationStyle, string> = {
  neutral: 'нейтральный, естественный и максимально точный к оригиналу английский стиль',
  formal: 'официально-деловой английский стиль (business emails, contracts, formal documents)',
  literary: 'литературный, выразительный английский стиль с сохранением интонации и ритма оригинала',
  conversational: 'живой современный разговорный английский стиль (idiomatic everyday English)',
};

const STYLE_INSTRUCTIONS_EN_RU: Record<TranslationStyle, string> = {
  neutral: 'нейтральный, естественный и максимально точный к оригиналу русский стиль',
  formal: 'официально-деловой и грамотный русский стиль (документы, деловая переписка)',
  literary: 'литературный, выразительный русский стиль с сохранением тона и образности оригинала',
  conversational: 'живой разговорный русский стиль, без кальки с английского',
};

async function translateGemini(
  text: string,
  direction: TranslationDirection,
  style: TranslationStyle
): Promise<EngineResult> {
  const start = Date.now();
  if (!hasGeminiKey()) {
    return {
      id: 'gemini',
      name: 'Google Gemini',
      status: 'requires_key',
      translation: '',
      note: 'Не задан GEMINI_API_KEY в настройках Secrets.',
      latencyMs: Date.now() - start,
    };
  }

  let sysPrompt = '';
  switch (direction) {
    case 'lv-ru':
      sysPrompt = `Ты профессиональный переводчик с латышского языка на русский. Переведи текст точно и естественно, корректно передавая латышские падежи, дебитив (jā-), наклонения (особенно пересказывательное), латвийские реалии и терминологию. Стиль: ${STYLE_INSTRUCTIONS_LV_RU[style]}. Сохраняй абзацы и пунктуацию. Верни ТОЛЬКО готовый перевод на русском языке без комментариев, пояснений и кавычек.`;
      break;
    case 'ru-en':
      sysPrompt = `Ты профессиональный переводчик с русского языка на английский. Переведи текст максимально точно, грамотно и идиоматично, соблюдая артикли, времена, предлоги и естественный порядок слов английского языка. Стиль: ${STYLE_INSTRUCTIONS_RU_EN[style]}. Сохраняй абзацы и пунктуацию. Верни ТОЛЬКО готовый перевод на английском языке без комментариев, пояснений и кавычек.`;
      break;
    case 'en-ru':
      sysPrompt = `Ты профессиональный переводчик с английского языка на русский. Переведи текст точно и естественно, без кальки, корректно передавая фразовые глаголы, времена, идиомы и модальные оттенки. Стиль: ${STYLE_INSTRUCTIONS_EN_RU[style]}. Сохраняй абзацы и пунктуацию. Верни ТОЛЬКО готовый перевод на русском языке без комментариев, пояснений и кавычек.`;
      break;
    case 'ru-lv':
    default:
      sysPrompt = `Ты профессиональный переводчик с русского языка на латышский. Переведи текст, строго соблюдая падежи, род, глагольное управление и всю диакритику латышского языка (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Стиль: ${STYLE_INSTRUCTIONS_RU_LV[style]}. Сохраняй абзацы и пунктуацию. Верни ТОЛЬКО готовый перевод на латышском языке без комментариев, пояснений и кавычек.`;
      break;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: sysPrompt,
      input: text,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    const translated = (interaction.output_text ?? '').trim();
    if (!translated) throw new Error('Пустой ответ модели');
    return {
      id: 'gemini',
      name: 'Google Gemini',
      status: 'ok',
      translation: translated,
      note: `Приоритетный быстрый перевод · ${style === 'neutral' ? 'нейтральный' : style === 'formal' ? 'официальный' : style === 'literary' ? 'литературный' : 'разговорный'}`,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      id: 'gemini',
      name: 'Google Gemini',
      status: 'error',
      translation: '',
      note: extractGeminiErrorMessage(err),
      latencyMs: Date.now() - start,
    };
  }
}

export async function runAllTranslations(
  text: string,
  enabledEngines: EngineId[],
  direction: TranslationDirection,
  style: TranslationStyle
): Promise<EngineResult[]> {
  const webUrls = getWebUrls(text, direction);
  const activeSet = new Set(enabledEngines);
  const tasks: Array<Promise<EngineResult>> = [];

  // Always run Google Gemini first (priority engine)
  if (activeSet.has('gemini')) tasks.push(translateGemini(text, direction, style));
  if (activeSet.has('google')) tasks.push(translateGoogleFree(text, direction, webUrls.google));
  if (activeSet.has('microsoft')) tasks.push(translateMicrosoft(text, direction, webUrls.microsoft));
  if (activeSet.has('mymemory')) tasks.push(translateMyMemory(text, direction, webUrls.mymemory));
  if (activeSet.has('lingva')) tasks.push(translateLingva(text, direction, webUrls.lingva));
  if (activeSet.has('yandex')) tasks.push(translateYandex(text, direction, webUrls.yandex));
  if (activeSet.has('hugo')) tasks.push(translateHugo(text, direction, webUrls.hugo));
  if (activeSet.has('deepl')) tasks.push(translateDeepL(text, direction, webUrls.deepl));
  if (activeSet.has('libre')) tasks.push(translateLibre(text, direction));

  return Promise.all(tasks);
}
