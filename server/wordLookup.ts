import { ai, hasGeminiKey, extractGeminiErrorMessage } from './gemini.ts';

export interface WordMeaning {
  ru: string;
  register: string;
  explanation: string;
}

export interface WordExample {
  lv: string;
  ru: string;
}

export interface WordLookupResult {
  word: string;
  baseForm: string;
  partOfSpeech: string;
  grammarForm: string;
  pronunciationHint: string;
  meanings: WordMeaning[];
  examples: WordExample[];
}

const LOOKUP_CACHE = new Map<string, WordLookupResult>();
const MAX_CACHE_ENTRIES = 600;

const WORD_LOOKUP_SCHEMA = {
  type: 'object',
  properties: {
    baseForm: {
      type: 'string',
      description: 'Dictionary lemma in Latvian (with proper diacritics).',
    },
    partOfSpeech: {
      type: 'string',
      description: 'Part of speech in Russian (e.g. "существительное", "глагол", "прилагательное", "наречие").',
    },
    grammarForm: {
      type: 'string',
      description: 'Exact grammatical form of this word token in Russian (case, number, tense, person, mood).',
    },
    pronunciationHint: {
      type: 'string',
      description: 'Brief stress/length hint in Russian if helpful (e.g., "ударение на 1-й слог, долгий ā").',
    },
    meanings: {
      type: 'array',
      description:
        '3 to 6 diverse, distinct Russian translations covering direct, contextual, figurative, official, and colloquial meanings.',
      items: {
        type: 'object',
        properties: {
          ru: {
            type: 'string',
            description: 'Russian translation (1-4 words, accurate and natural).',
          },
          register: {
            type: 'string',
            description: 'Short label: "прям.", "перен.", "разг.", "делов.", "книжн.", or "контекст".',
          },
          explanation: {
            type: 'string',
            description: 'Short nuance note in Russian explaining when this translation is used.',
          },
        },
        required: ['ru', 'register', 'explanation'],
      },
    },
    examples: {
      type: 'array',
      description: '1 to 2 short natural usage examples in Latvian with Russian translation.',
      items: {
        type: 'object',
        properties: {
          lv: { type: 'string', description: 'Short Latvian phrase.' },
          ru: { type: 'string', description: 'Russian translation.' },
        },
        required: ['lv', 'ru'],
      },
    },
  },
  required: ['baseForm', 'partOfSpeech', 'grammarForm', 'pronunciationHint', 'meanings', 'examples'],
};

export function cleanLatvianWord(raw: string): string {
  return raw
    .trim()
    .replace(/^[^\p{L}\p{N}-]+|[^\p{L}\p{N}-]+$/gu, '')
    .slice(0, 60);
}

export async function lookupLatvianWord(
  rawWord: string,
  context?: string
): Promise<WordLookupResult> {
  const word = cleanLatvianWord(rawWord);
  if (!word) {
    throw new Error('Не указано слово для перевода.');
  }

  const cacheKey = word.toLowerCase();
  const cached = LOOKUP_CACHE.get(cacheKey);
  if (cached) {
    return { ...cached, word };
  }

  if (!hasGeminiKey()) {
    throw new Error('Для словарного разбора при наведении требуется GEMINI_API_KEY.');
  }

  const safeContext = (context || '').trim().slice(0, 320);
  const prompt = `Дай подробный и многообразный словарь-перевод латышского слова «${word}» на русский язык.
${safeContext ? `Контекст (предложение): «${safeContext}»` : ''}

Требования:
- Покажи 4–6 РАЗНЫХ, живых и точных вариантов перевода на русский (прямое значение, контекстное значение, синонимы, переносное, разговорное или официально-деловое употребление — если они реально существуют для этого слова).
- Укажи начальную (словарную) форму на латышском с правильными диакритическими знаками (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž).
- Укажи часть речи и точную грамматическую форму слова в тексте (на русском). Помни: в латышском ударение почти всегда на 1-м слоге, а приставка jā- у глаголов образует долженствовательное наклонение (переводится как «нужно / надо / следует + глагол»), а не страдательный залог.
- Приведи 1–2 коротких естественных примера словосочетаний LV → RU.
- Пиши кратко, ясно и без воды.`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'Ты точный латышско-русский словарь. Давай многообразные, правдивые переводы на русский язык, соблюдай латышскую грамматику (ударение обычно на 1-й слог; формы с jā- — долженствовательное наклонение) и обязательно сохраняй латышскую диакритику (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Возвращай строго валидный JSON по схеме.',
      input: prompt,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: WORD_LOOKUP_SCHEMA,
      },
      store: false,
    });

    const raw = (interaction.output_text ?? '').trim();
    if (!raw) throw new Error('Пустой ответ словаря.');
    const parsed = JSON.parse(raw) as Omit<WordLookupResult, 'word'>;

    const result: WordLookupResult = {
      word,
      baseForm: parsed.baseForm || word,
      partOfSpeech: parsed.partOfSpeech || '',
      grammarForm: parsed.grammarForm || '',
      pronunciationHint: parsed.pronunciationHint || '',
      meanings: Array.isArray(parsed.meanings) ? parsed.meanings.slice(0, 6) : [],
      examples: Array.isArray(parsed.examples) ? parsed.examples.slice(0, 2) : [],
    };

    if (LOOKUP_CACHE.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = LOOKUP_CACHE.keys().next().value;
      if (oldestKey) LOOKUP_CACHE.delete(oldestKey);
    }
    LOOKUP_CACHE.set(cacheKey, result);
    return result;
  } catch (err) {
    throw new Error(extractGeminiErrorMessage(err));
  }
}
