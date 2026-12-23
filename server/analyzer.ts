import type {
  EngineId,
  EngineResult,
  EvaluationScore,
  InterlinearSentence,
  TranslationAnalysis,
  TranslationDirection,
  TranslationStyle,
} from '../src/types/translator.ts';
import { ai, hasGeminiKey, extractGeminiErrorMessage } from './gemini.ts';

const STYLE_LABELS: Record<TranslationStyle, string> = {
  neutral: 'нейтральный, максимально близкий к оригиналу',
  formal: 'официально-деловой (документный, административный)',
  literary: 'литературный, выразительный',
  conversational: 'разговорный, естественный',
};

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    winnerId: {
      type: 'string',
      description: 'Exact id of the winning translation candidate from the provided list.',
    },
    reasoning: {
      type: 'string',
      description:
        'Clear explanation in Russian (2-4 sentences) why this translation is closest to the original text compared to others.',
    },
    recommendedComposite: {
      type: 'string',
      description:
        'Optional refined translation in the target language only if combining/polishing minor errors improves accuracy; empty string if the winner is already optimal.',
    },
    keyNuances: {
      type: 'array',
      items: { type: 'string' },
      description:
        '2-4 concise bullet insights in Russian about grammar, case choices, idioms, or diacritics differences between the engines.',
    },
    scores: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Exact id of the evaluated engine.' },
          semanticFidelity: {
            type: 'integer',
            description: '0-100 score for preserving the exact meaning of the source.',
          },
          grammarMorphology: {
            type: 'integer',
            description: '0-100 score for target-language cases, agreement, verb forms, and spelling/diacritics.',
          },
          naturalness: {
            type: 'integer',
            description: '0-100 score for idiomatic, natural phrasing in the target language and chosen style.',
          },
          overallScore: {
            type: 'integer',
            description: 'Weighted overall closeness score 0-100 (fidelity 50%, grammar 30%, naturalness 20%).',
          },
          backTranslation: {
            type: 'string',
            description: 'Literal-faithful back-translation of this candidate back into the SOURCE language to expose meaning shifts.',
          },
          strengths: {
            type: 'string',
            description: 'Brief note in Russian on what this engine translated well.',
          },
          issues: {
            type: 'string',
            description: 'Brief note in Russian on errors, calques, or awkward phrasing; write "Замечаний нет" if clean.',
          },
        },
        required: [
          'id',
          'semanticFidelity',
          'grammarMorphology',
          'naturalness',
          'overallScore',
          'backTranslation',
          'strengths',
          'issues',
        ],
      },
    },
    interlinear: {
      type: 'array',
      description:
        'Detailed sentence-by-sentence interlinear (подстрочный) and grammatical breakdown aligned to the winning translation.',
      items: {
        type: 'object',
        properties: {
          sourceSentence: { type: 'string', description: 'Original source sentence.' },
          targetSentence: { type: 'string', description: 'Corresponding sentence from the winning translation.' },
          literalSentence: {
            type: 'string',
            description: 'Literal word-for-word gloss in the target language showing exact structural differences.',
          },
          syntaxNote: {
            type: 'string',
            description:
              'Concise Russian explanation (1-2 sentences) of the sentence structure, word order, preposition government, or grammatical shifts between source and target.',
          },
          keyPhrases: {
            type: 'array',
            description: 'Notable idioms, prepositional phrases, verb government, or tricky constructions in this sentence.',
            items: {
              type: 'object',
              properties: {
                phrase: { type: 'string', description: 'Exact phrase or construction in the translation.' },
                meaning: { type: 'string', description: 'Clear meaning in Russian.' },
                explanation: {
                  type: 'string',
                  description: 'Why this construction works this way in Latvian/Russian grammar.',
                },
              },
              required: ['phrase', 'meaning', 'explanation'],
            },
          },
          tokens: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                source: { type: 'string', description: 'Source word or short phrase (1-2 words).' },
                literalTarget: {
                  type: 'string',
                  description: 'Literal word-for-word equivalent in the target language.',
                },
                bestTarget: {
                  type: 'string',
                  description: 'Exact word/phrase used in the winning translation.',
                },
                baseForm: {
                  type: 'string',
                  description:
                    'Dictionary base form (lemma) of the target word (infinitive for verbs, nominative singular for nouns/adjectives).',
                },
                partOfSpeech: {
                  type: 'string',
                  description:
                    'Part of speech in Russian (e.g., "существительное", "глагол", "прилагательное", "наречие", "предлог", "местоимение", "союз").',
                },
                grammarForm: {
                  type: 'string',
                  description:
                    'Exact grammatical form in Russian (case, number, gender, tense, person, mood, reflexivity, e.g., "буд. вр., 1 л., ед. ч., возвр." or "локат., ед. ч., ж. р.").',
                },
                note: {
                  type: 'string',
                  description:
                    'Detailed, practical explanation in Russian (1 sentence): meaning nuance, why this case/form was chosen, difference from literal translation, or diacritics hint.',
                },
                alternatives: {
                  type: 'string',
                  description:
                    '1-2 natural synonyms or alternative translations if relevant; empty string if only one exact choice fits.',
                },
              },
              required: [
                'source',
                'literalTarget',
                'bestTarget',
                'baseForm',
                'partOfSpeech',
                'grammarForm',
                'note',
                'alternatives',
              ],
            },
          },
        },
        required: ['sourceSentence', 'targetSentence', 'literalSentence', 'syntaxNote', 'keyPhrases', 'tokens'],
      },
    },
  },
  required: ['winnerId', 'reasoning', 'keyNuances', 'scores', 'interlinear'],
};

function clampScore(value: unknown): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(0, Math.min(100, num));
}

export async function analyzeTranslations(
  sourceText: string,
  results: EngineResult[],
  direction: TranslationDirection,
  style: TranslationStyle
): Promise<{ analysis: TranslationAnalysis | null; error?: string }> {
  const candidates = results.filter((r) => r.status === 'ok' && r.translation.trim().length > 0);
  if (candidates.length === 0) {
    return { analysis: null, error: 'Нет готовых переводов для сравнения.' };
  }

  if (!hasGeminiKey()) {
    return {
      analysis: null,
      error: 'Для автоматического сравнения и подстрочного перевода требуется GEMINI_API_KEY в Settings > Secrets.',
    };
  }

  const isLvToRu = direction === 'lv-ru';
  const sourceLangLabel = isLvToRu ? 'ЛАТЫШСКИЙ' : 'РУССКИЙ';
  const targetLangLabel = isLvToRu ? 'РУССКИЙ' : 'ЛАТЫШСКИЙ';

  const candidateBlock = candidates
    .map((c) => `--- CANDIDATE id="${c.id}" name="${c.name}" ---\n${c.translation.trim()}`)
    .join('\n\n');

  const grammarFocus = isLvToRu
    ? 'обязательно проверяй точную передачу латышских конструкций (дебитив jā-, падежи вроде локатива и генитива, пересказывательное наклонение, возвратные глаголы), а также падежи, вид глагола и естественность русского языка'
    : 'обязательно проверяй латышские диакритики ā ē ī ū ķ ļ ņ ģ č š ž, падежи, род, глагольное управление и порядок слов';

  const prompt = `Оцени и сравни следующие переводы: ${isLvToRu ? 'с латышского языка на русский' : 'с русского языка на латышский'}.
Целевой стиль: ${STYLE_LABELS[style]}.

ИСХОДНЫЙ ТЕКСТ (${sourceLangLabel}):
${sourceText.trim()}

ВАРИАНТЫ ПЕРЕВОДА (${targetLangLabel}):
${candidateBlock}

Задачи:
1. Оцени КАЖДЫЙ вариант из списка выше (сохраняя точный id). Для каждого сделай точный обратный перевод (backTranslation) на ${isLvToRu ? 'ЛАТЫШСКИЙ (с правильной диакритикой)' : 'РУССКИЙ'} язык, чтобы были видны любые смысловые сдвиги.
2. Оцени semanticFidelity (0–100), grammarMorphology (0–100, ${grammarFocus}), naturalness (0–100) и итоговый overallScore (0–100). Будь строгим и объективным — явно выявляй кальки, ошибки в предлогах, падежах и неверные значения слов.
3. Выбери winnerId — вариант, максимально приближённый к оригиналу по смыслу и грамотный. Объясни выбор в reasoning (на русском).
4. Составь ПОДРОБНЫЙ подстрочный перевод и лингвистический разбор (interlinear) для каждого предложения (если текст очень длинный, разбери первые 6–8 предложений полностью):
   - literalSentence: слитный дословный подстрочник, показывающий реальную структуру фразы.
   - syntaxNote: подробное пояснение на русском о порядке слов, управлении предлогов и синтаксических различиях между оригиналом и переводом.
   - keyPhrases: выдели 1–3 устойчивых выражения, глагольно-предложных связки или трудных конструкции в предложении (phrase, meaning, explanation).
   - tokens: разбери предложение последовательно по словам / тесным связкам (1–2 слова):
     * source (фрагмент оригинала),
     * literalTarget (дословное соответствие),
     * bestTarget (точная форма в победившем переводе),
     * baseForm (начальная/словарная форма переведённого слова — инфинитив или им. п. ед. ч.),
     * partOfSpeech (часть речи по-русски),
     * grammarForm (точная грамматическая форма: падеж, число, род, время, лицо, наклонение, возвратность),
     * note (подробное понятное пояснение на русском: почему выбрана именно эта форма/слово, отличие от дословного значения, управление, нюанс диакритики или употребления),
     * alternatives (1–2 естественных синонима или варианта перевода, либо пустая строка).`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'Ты ведущий лингвист-балтист, преподаватель и эксперт по переводу между русским и латышским языками. Все пояснения, выводы, грамматические характеристики и разбор пиши строго на русском языке, ясно и подробно. Весь латышский текст (включая начальные формы, синонимы, цитаты и обратный перевод) обязательно пиши с правильными диакритическими знаками (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Возвращай строго валидный JSON по схеме.',
      input: prompt,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      },
      store: false,
    });

    const raw = (interaction.output_text ?? '').trim();
    if (!raw) throw new Error('Модель вернула пустой ответ.');

    const parsed = JSON.parse(raw) as {
      winnerId?: string;
      reasoning?: string;
      recommendedComposite?: string;
      keyNuances?: string[];
      scores?: Array<{
        id: string;
        semanticFidelity: number;
        grammarMorphology: number;
        naturalness: number;
        overallScore: number;
        backTranslation: string;
        strengths: string;
        issues: string;
      }>;
      interlinear?: InterlinearSentence[];
    };

    const candidateMap = new Map<string, EngineResult>(candidates.map((c) => [c.id, c]));

    const scores: EvaluationScore[] = (parsed.scores ?? [])
      .filter((s) => candidateMap.has(s.id))
      .map((s) => {
        const engine = candidateMap.get(s.id)!;
        const semanticFidelity = clampScore(s.semanticFidelity);
        const grammarMorphology = clampScore(s.grammarMorphology);
        const naturalness = clampScore(s.naturalness);
        const overallScore =
          s.overallScore !== undefined
            ? clampScore(s.overallScore)
            : Math.round(semanticFidelity * 0.5 + grammarMorphology * 0.3 + naturalness * 0.2);
        return {
          id: engine.id,
          name: engine.name,
          semanticFidelity,
          grammarMorphology,
          naturalness,
          overallScore,
          backTranslation: s.backTranslation || '',
          strengths: s.strengths || '',
          issues: s.issues || 'Замечаний нет',
        };
      })
      .sort((a, b) => b.overallScore - a.overallScore);

    for (const c of candidates) {
      if (!scores.some((s) => s.id === c.id)) {
        scores.push({
          id: c.id,
          name: c.name,
          semanticFidelity: 70,
          grammarMorphology: 70,
          naturalness: 70,
          overallScore: 70,
          backTranslation: '',
          strengths: '',
          issues: 'Оценка не сформирована',
        });
      }
    }

    const winnerEngine =
      (parsed.winnerId && candidateMap.get(parsed.winnerId)) ||
      (scores[0] && candidateMap.get(scores[0].id)) ||
      candidates[0];

    const winnerScore = scores.find((s) => s.id === winnerEngine.id);

    const analysis: TranslationAnalysis = {
      winnerId: winnerEngine.id as EngineId,
      winnerName: winnerEngine.name,
      winnerTranslation: winnerEngine.translation,
      winnerBackTranslation: winnerScore?.backTranslation || '',
      reasoning: parsed.reasoning || `Выбран вариант «${winnerEngine.name}» как наиболее близкий к оригиналу.`,
      recommendedComposite: parsed.recommendedComposite?.trim() || undefined,
      scores,
      interlinear: Array.isArray(parsed.interlinear) ? parsed.interlinear : [],
      keyNuances: Array.isArray(parsed.keyNuances) ? parsed.keyNuances.slice(0, 6) : [],
    };

    return { analysis };
  } catch (err) {
    return { analysis: null, error: extractGeminiErrorMessage(err) };
  }
}
