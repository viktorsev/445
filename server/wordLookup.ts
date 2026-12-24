import { ai, hasGeminiKey, extractGeminiErrorMessage } from './gemini.ts';
import { expandAbbreviations, expandGrammarLabel } from '../src/utils/expandAbbreviations.ts';

export interface WordMeaning {
  ru: string;
  register: string;
  explanation: string;
}

export interface WordExample {
  lv: string;
  ru: string;
}

export interface PhraseWordDetail {
  word: string;
  baseForm: string;
  role: string;
  grammarForm: string;
  explanation: string;
}

export interface WordLookupResult {
  word: string;
  isPhrase?: boolean;
  baseForm: string;
  partOfSpeech: string;
  grammarForm: string;
  pronunciationHint: string;
  literalTranslation?: string;
  contextExplanation: string;
  formBreakdown: string;
  usageRule: string;
  ruVsForeignComparison?: string;
  relatedForms: string;
  wordByWord?: PhraseWordDetail[];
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
      description: 'Dictionary lemma in the source language (with proper Latvian diacritics when applicable).',
    },
    partOfSpeech: {
      type: 'string',
      description: 'Part of speech in Russian written completely without abbreviations.',
    },
    grammarForm: {
      type: 'string',
      description:
        'Exact grammatical form of this word token in Russian written COMPLETELY in full words without abbreviations or periods inside terms (for example: "1-е склонение, мужской род, единственное число, родительный падеж").',
    },
    pronunciationHint: {
      type: 'string',
      description:
        'Clear stress and vowel length hint in Russian without abbreviations (for example: "ударение на первый слог, долгий гласный ā").',
    },
    contextExplanation: {
      type: 'string',
      description:
        'Detailed explanation in Russian (2-3 clear sentences, no abbreviations) of what this word means specifically in the given sentence, why this exact form/case/tense/article is used here, and any nuance compared to a literal translation.',
    },
    formBreakdown: {
      type: 'string',
      description:
        'Clear morphological breakdown in Russian (no abbreviations) showing how this exact word form is built: prefix, root/stem, suffix, ending (for example, how a Latvian case ending, debitive jā-, or English tense/plural suffix works).',
    },
    usageRule: {
      type: 'string',
      description:
        'Practical grammar rule in Russian (1-2 clear sentences, no abbreviations): preposition or verb government, agreement rule, common learner trap, or important exception.',
    },
    relatedForms: {
      type: 'string',
      description:
        '2-4 key companion forms or related words in the foreign language with brief Russian labels without abbreviations (for example, main cases or verb principal parts).',
    },
    meanings: {
      type: 'array',
      description:
        '4 to 6 diverse, distinct Russian translations covering direct, contextual, figurative, official, and colloquial meanings.',
      items: {
        type: 'object',
        properties: {
          ru: {
            type: 'string',
            description: 'Russian translation (1-4 words, accurate and natural).',
          },
          register: {
            type: 'string',
            description:
              'Full label without abbreviations or periods: "прямое значение", "переносное значение", "разговорное", "деловое", "книжное", or "контекст".',
          },
          explanation: {
            type: 'string',
            description:
              'Clear nuance explanation in Russian (no abbreviations) explaining in which situations this translation is used.',
          },
        },
        required: ['ru', 'register', 'explanation'],
      },
    },
    examples: {
      type: 'array',
      description: '2 to 3 natural usage examples in the source language with accurate Russian translations.',
      items: {
        type: 'object',
        properties: {
          lv: { type: 'string', description: 'Short natural phrase in the source language (Latvian or English).' },
          ru: { type: 'string', description: 'Accurate Russian translation.' },
        },
        required: ['lv', 'ru'],
      },
    },
  },
  required: [
    'baseForm',
    'partOfSpeech',
    'grammarForm',
    'pronunciationHint',
    'contextExplanation',
    'formBreakdown',
    'usageRule',
    'relatedForms',
    'meanings',
    'examples',
  ],
};

const PHRASE_LOOKUP_SCHEMA = {
  type: 'object',
  properties: {
    baseForm: {
      type: 'string',
      description:
        'Dictionary pattern or base form of the selected phrase (for example: "aiziet līdz + дательный падеж" or "run late").',
    },
    partOfSpeech: {
      type: 'string',
      description:
        'Type of phrase/construction in Russian completely without abbreviations (for example: "предложное сочетание", "глагольная связка с инфинитивом", "устойчивое выражение").',
    },
    grammarForm: {
      type: 'string',
      description:
        'General grammatical formula of the selected phrase in Russian completely without abbreviations or periods inside terms.',
    },
    literalTranslation: {
      type: 'string',
      description: 'Accurate literal word-for-word translation of the selected phrase into Russian.',
    },
    pronunciationHint: {
      type: 'string',
      description: 'Stress, rhythm, and pronunciation hint for reading the whole phrase naturally (no abbreviations).',
    },
    contextExplanation: {
      type: 'string',
      description:
        'Very detailed explanation in Russian (3-4 clear sentences, no abbreviations) of what this entire selected fragment means in context, how the words interact to create this meaning, and why a literal translation sounds different.',
    },
    formBreakdown: {
      type: 'string',
      description:
        'Thorough structural explanation in Russian (2-3 sentences, no abbreviations): word order inside the phrase, agreement, endings, prefixes/suffixes, and how each word governs or modifies the next.',
    },
    usageRule: {
      type: 'string',
      description:
        'Concrete grammar rules and common learner pitfalls (2-3 sentences, no abbreviations): required cases/prepositions, tense rules, article choice, or exceptions.',
    },
    ruVsForeignComparison: {
      type: 'string',
      description:
        'Clear side-by-side comparison (2-3 sentences, no abbreviations) explaining how Russian expresses this exact thought versus how Latvian (or English) builds it.',
    },
    relatedForms: {
      type: 'string',
      description:
        'Reusable fill-in-the-blank template plus 2-3 similar short variations of this phrase pattern (no abbreviations in Russian text).',
    },
    wordByWord: {
      type: 'array',
      description: 'Detailed breakdown of EVERY word inside the selected phrase, in exact order.',
      items: {
        type: 'object',
        properties: {
          word: { type: 'string', description: 'Exact word from the selected phrase with proper diacritics.' },
          baseForm: { type: 'string', description: 'Dictionary base form (lemma) of this word.' },
          role: { type: 'string', description: 'Syntactic or grammatical role in this phrase (in Russian, no abbreviations).' },
          grammarForm: {
            type: 'string',
            description: 'Full grammatical form in Russian completely without abbreviations or periods inside terms.',
          },
          explanation: {
            type: 'string',
            description: 'Clear 1-2 sentence explanation in Russian (no abbreviations) of its exact meaning and ending/form here.',
          },
        },
        required: ['word', 'baseForm', 'role', 'grammarForm', 'explanation'],
      },
    },
    meanings: {
      type: 'array',
      description:
        '3 to 5 distinct Russian translations of the whole phrase (direct, contextual, colloquial, formal, figurative where applicable).',
      items: {
        type: 'object',
        properties: {
          ru: { type: 'string', description: 'Natural Russian translation of the selected phrase.' },
          register: {
            type: 'string',
            description:
              'Full label without abbreviations or periods: "прямое значение", "переносное значение", "разговорное", "деловое", "книжное", or "контекст".',
          },
          explanation: {
            type: 'string',
            description: 'Nuance explanation in Russian (no abbreviations) showing when to choose this translation.',
          },
        },
        required: ['ru', 'register', 'explanation'],
      },
    },
    examples: {
      type: 'array',
      description: '2 to 3 natural sentences or phrases using this exact pattern with accurate Russian translations.',
      items: {
        type: 'object',
        properties: {
          lv: { type: 'string', description: 'Natural example in the source language (Latvian or English).' },
          ru: { type: 'string', description: 'Accurate Russian translation.' },
        },
        required: ['lv', 'ru'],
      },
    },
  },
  required: [
    'baseForm',
    'partOfSpeech',
    'grammarForm',
    'literalTranslation',
    'pronunciationHint',
    'contextExplanation',
    'formBreakdown',
    'usageRule',
    'ruVsForeignComparison',
    'relatedForms',
    'wordByWord',
    'meanings',
    'examples',
  ],
};

export function cleanLatvianWord(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^\p{L}\p{N}-]+|[^\p{L}\p{N}-]+$/gu, '')
    .slice(0, 160);
}

export async function lookupLatvianWord(
  rawWord: string,
  context?: string,
  lang: 'lv' | 'en' = 'lv'
): Promise<WordLookupResult> {
  const word = cleanLatvianWord(rawWord);
  if (!word) {
    throw new Error('Не указано слово или фраза для разбора.');
  }

  const isPhrase = /\s+/.test(word);
  const safeLang: 'lv' | 'en' = lang === 'en' ? 'en' : 'lv';
  const safeContext = (context || '').trim().slice(0, 360);
  const ctxKey = safeContext ? safeContext.toLowerCase().slice(0, 120) : '';
  const cacheKey = `${isPhrase ? 'phrase' : 'word'}:${safeLang}:${word.toLowerCase()}|${ctxKey}`;
  const cached = LOOKUP_CACHE.get(cacheKey);
  if (cached) {
    return { ...cached, word };
  }

  if (!hasGeminiKey()) {
    throw new Error('Для словарного разбора при наведении требуется GEMINI_API_KEY.');
  }

  const latvianGuardrails = `Важнейшие проверки точности латышской грамматики (не ошибайся!):
- Предлог līdz («до, к») всегда требует дательного падежа (līdz jūrai, līdz mājām, līdz vakaram).
- Во множественном числе все латышские предлоги требуют дательного падежа (ar bērniem, pie draugiem, uz galdiem).
- Предлог uz в значении «на поверхности / где?» в единственном числе требует родительного падежа (uz galda, uz tilta, uz grīdas — это родительный падеж, НЕ локативный). Локативный падеж (-ā, -ē, -ī, -ū) употребляется без предлогов.
- Дебитив образуется как jā- + форма 3-го лица настоящего времени (не инфинитив): paspēt → paspēj → jāpaspēj, lasīt → lasa → jālasa, исключение būt → jābūt.
- Ударение в латышском почти всегда на первом слоге.`;

  let prompt: string;
  let sysInstruction: string;

  if (isPhrase) {
    prompt =
      safeLang === 'en'
        ? `Пользователь выделил мышкой английское словосочетание или фрагмент «${word}». Дай МАКСИМАЛЬНО ПОДРОБНЫЙ, ясный и глубокий разбор этой связки для русскоязычного пользователя.
${safeContext ? `Полное предложение для контекста: «${safeContext}»` : ''}

Требования:
- literalTranslation: точный дословный перевод слово в слово.
- contextExplanation: 3–4 подробных предложения о том, что означает именно эта связка целиком в данном предложении, как слова работают вместе и чем смысл отличается от дословного.
- wordByWord: разбери КАЖДОЕ слово выделенного фрагмента «${word}» по порядку (word, baseForm, role, grammarForm, explanation — по 1–2 ясных предложения).
- formBreakdown: порядок слов, согласование, предлоги, артикли, вспомогательные глаголы и связь между словами внутри фрагмента.
- usageRule: 2–3 практических правила и частые ошибки при употреблении этой конструкции.
- ruVsForeignComparison: прямое сравнение того, как эта мысль строится по-английски и по-русски.
- relatedForms: удобный шаблон-конструктор и 2–3 похожих варианта выражения.
- meanings: 3–5 естественных вариантов перевода всей фразы с полными пометами («прямое значение», «переносное значение», «разговорное», «деловое», «книжное» или «контекст»).
- examples: 2–3 естественных примера с переводом на русский.
- ВСЕ русские термины, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов.`
        : `Пользователь выделил мышкой латышское словосочетание или фрагмент «${word}». Дай МАКСИМАЛЬНО ПОДРОБНЫЙ, учебный и грамматически точный разбор этой связки для русскоязычного пользователя.
${safeContext ? `Полное предложение для контекста: «${safeContext}»` : ''}

${latvianGuardrails}

Требования:
- literalTranslation: точный дословный перевод слово в слово, показывающий устройство латышской фразы.
- contextExplanation: 3–4 подробных предложения о том, что означает именно эта связка целиком в данном предложении, почему выбраны такие формы и оттенки смысла.
- wordByWord: разбери КАЖДОЕ слово выделенного фрагмента «${word}» по порядку (word с правильной диакритикой, baseForm, role, grammarForm полностью без сокращений, explanation — 1–2 ясных предложения про окончание, падеж/время и роль слова).
- formBreakdown: объясни связь между словами внутри фрагмента (порядок слов, управление предлога или глагола, согласование по роду, числу и падежу, окончания).
- usageRule: 2–3 практических правила и частые ошибки русскоязычных учеников (особенно про падежи, предлоги, локатив vs родительный падеж, дательный падеж во множественном числе, дебитив).
- ruVsForeignComparison: прямое подробное сравнение, как эта мысль строится в латышском и в русском языках (что перестраивается, какие падежи или предлоги не совпадают).
- relatedForms: шаблон-конструктор с пропусками и 2–3 похожих варианта этой латышской конструкции.
- meanings: 3–5 естественных вариантов перевода всей фразы с полными пометами («прямое значение», «переносное значение», «разговорное», «деловое», «книжное» или «контекст»).
- examples: 2–3 естественных примера на латышском (с правильной диакритикой ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž) с переводом на русский.
- ВСЕ русские термины, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов (например: «1-е склонение, мужской род, единственное число, родительный падеж»).`;

    sysInstruction =
      safeLang === 'en'
        ? 'Ты ведущий лингвист-англист и преподаватель. Делай глубокий, очень подробный и понятный разбор выделенных словосочетаний с поэлементным разбором каждого слова и сравнением с русским языком. Пиши ВСЕ термины, пометы и пояснения ПОЛНОСТЬЮ без сокращений и без точек внутри терминов. Возвращай строго валидный JSON по схеме.'
        : 'Ты ведущий лингвист-балтист и преподаватель латышского языка. Делай глубокий, очень подробный и грамматически безупречный разбор выделенных латышских словосочетаний с поэлементным разбором каждого слова и сравнением с русским языком. Сохраняй латышскую диакритику (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Пиши ВСЕ термины, пометы и пояснения ПОЛНОСТЬЮ без сокращений и без точек внутри терминов. Возвращай строго валидный JSON по схеме.';
  } else {
    prompt =
      safeLang === 'en'
        ? `Дай ОЧЕНЬ ПОДРОБНЫЙ, понятный и многообразный разбор английского слова «${word}» для русскоязычного пользователя.
${safeContext ? `Контекст (предложение): «${safeContext}»` : ''}

Требования:
- contextExplanation: 2–3 понятных предложения — что именно это слово означает в данном предложении, почему здесь стоит именно эта форма (время, залог, число, артикль, фразовый глагол) и чем точный смысл отличается от буквального.
- formBreakdown: разбери строение этой словоформы (основа, приставка, суффикс, окончание, вспомогательный глагол или чередование).
- usageRule: 1–2 конкретных практических правила (предлоги, управление, сочетаемость, частая ошибка русскоязычных учеников).
- relatedForms: 2–4 важные связанные формы (например, три формы неправильного глагола или однокоренные слова с кратким русским пояснением).
- meanings: 4–6 РАЗНЫХ, живых и точных вариантов перевода на русский (прямое значение, контекстное значение, синонимы, переносное, разговорное или деловое употребление — если они реально существуют).
- Укажи начальную форму на английском, часть речи, точную грамматическую форму и подсказку по произношению.
- В поле register пиши полностью без сокращений: «прямое значение», «переносное значение», «разговорное», «деловое», «книжное» или «контекст».
- Приведи 2–3 естественных примера словосочетаний или коротких фраз с переводом на русский.
- ВСЕ русские термины, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов.`
        : `Дай ОЧЕНЬ ПОДРОБНЫЙ, понятный и многообразный разбор латышского слова «${word}» для русскоязычного пользователя.
${safeContext ? `Контекст (предложение): «${safeContext}»` : ''}

${latvianGuardrails}

Требования:
- contextExplanation: 2–3 понятных предложения — что именно это слово означает в данном предложении, почему выбран именно этот падеж, склонение, число, род, время или наклонение, и чем значение отличается от буквального.
- formBreakdown: наглядный разбор образования этой словоформы (приставка, основа, суффикс, точное окончание и от какой начальной формы оно образовано).
- usageRule: 1–2 конкретных практических правила (управление предлога или глагола, тип склонения или спряжения, важная особенность или частая ошибка).
- relatedForms: 2–4 ключевые связанные формы на латышском с диакритикой и короткими пояснениями на русском (например, начальная форма и важнейшие падежи или формы настоящего и прошедшего времени).
- meanings: 4–6 РАЗНЫХ, живых и точных вариантов перевода на русский (прямое значение, контекстное значение, синонимы, переносное, разговорное или деловое употребление — если они реально существуют).
- В поле register пиши полностью без сокращений: «прямое значение», «переносное значение», «разговорное», «деловое», «книжное» или «контекст».
- Приведи 2–3 естественных примера словосочетаний или коротких фраз с переводом на русский.
- Обязательно сохраняй все латышские диакритические знаки (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž).
- ВСЕ русские термины, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов (например: «1-е склонение, мужской род, единственное число, родительный падеж»).`;

    sysInstruction =
      safeLang === 'en'
        ? 'Ты опытный лингвист-англист и преподаватель. Давай подробные, ясные и правдивые разборы слов для русскоязычных учеников, пиши ВСЕ термины, пометы и пояснения ПОЛНОСТЬЮ без сокращений и без точек внутри терминов (например: «прямое значение», «множественное число, прошедшее время») и возвращай строго валидный JSON по схеме.'
        : 'Ты опытный лингвист-балтист и преподаватель латышского языка. Давай подробные, ясные и грамматически безупречные разборы слов для русскоязычных учеников, пиши ВСЕ термины, пометы и пояснения ПОЛНОСТЬЮ без сокращений и без точек внутри терминов (например: «1-е склонение, мужской род, единственное число, родительный падеж», «прямое значение», «переносное значение») и обязательно сохраняй латышскую диакритику (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Возвращай строго валидный JSON по схеме.';
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: sysInstruction,
      input: prompt,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: isPhrase ? PHRASE_LOOKUP_SCHEMA : WORD_LOOKUP_SCHEMA,
      },
      store: false,
    });

    const raw = (interaction.output_text ?? '').trim();
    if (!raw) throw new Error('Пустой ответ словаря.');
    const parsed = JSON.parse(raw) as Omit<WordLookupResult, 'word'>;

    const result: WordLookupResult = {
      word,
      isPhrase,
      baseForm: parsed.baseForm || word,
      partOfSpeech: expandGrammarLabel(parsed.partOfSpeech),
      grammarForm: expandGrammarLabel(parsed.grammarForm),
      pronunciationHint: expandAbbreviations(parsed.pronunciationHint),
      literalTranslation: isPhrase ? expandAbbreviations(parsed.literalTranslation) : undefined,
      contextExplanation: expandAbbreviations(parsed.contextExplanation),
      formBreakdown: expandAbbreviations(parsed.formBreakdown),
      usageRule: expandAbbreviations(parsed.usageRule),
      ruVsForeignComparison: isPhrase ? expandAbbreviations(parsed.ruVsForeignComparison) : undefined,
      relatedForms: expandAbbreviations(parsed.relatedForms),
      wordByWord:
        isPhrase && Array.isArray(parsed.wordByWord)
          ? parsed.wordByWord.slice(0, 14).map((item) => ({
              word: item.word,
              baseForm: item.baseForm,
              role: expandGrammarLabel(item.role),
              grammarForm: expandGrammarLabel(item.grammarForm),
              explanation: expandAbbreviations(item.explanation),
            }))
          : undefined,
      meanings: Array.isArray(parsed.meanings)
        ? parsed.meanings.slice(0, 6).map((m) => ({
            ...m,
            register: expandGrammarLabel(m.register),
            explanation: expandAbbreviations(m.explanation),
          }))
        : [],
      examples: Array.isArray(parsed.examples) ? parsed.examples.slice(0, 3) : [],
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
