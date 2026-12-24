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
import { expandAbbreviations, expandGrammarLabel } from '../src/utils/expandAbbreviations.ts';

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
          sentenceConstruction: {
            type: 'object',
            description:
              'Ultra-detailed analysis of HOW the sentence (especially the Latvian sentence) is constructed step by step: formula, type, word order, syntactic roles with questions, assembly steps, RU vs LV/EN comparison, reusable rules, and practice template.',
            properties: {
              formula: {
                type: 'string',
                description:
                  'Compact structural blueprint/scheme of the foreign sentence showing slot order and key forms, e.g. "Датив субъекта (mums) + время (šovakar) + дебитив jā- (jāpaspēj) + инфинитив (aiziet) + līdz + датив (jūrai)".',
              },
              sentenceType: {
                type: 'string',
                description:
                  'Exact grammatical type of the sentence (simple/compound/complex, personal/impersonal, mood such as debitive jā-, conditional -tu, relative, interrogative, negative nav/ne-).',
              },
              wordOrderRule: {
                type: 'string',
                description:
                  'Detailed Russian explanation (2-4 sentences) of why every part stands in that exact order (neutral S-V-O, theme-rheme, placement of genitive attributes BEFORE the noun, adverbs, prepositional phrases, verb position, negation, commas before conjunctions).',
              },
              roles: {
                type: 'array',
                description:
                  'Complete syntactic role breakdown (члены предложения) of the foreign sentence (Latvian or English). Include every meaningful word/group.',
                items: {
                  type: 'object',
                  properties: {
                    role: {
                      type: 'string',
                      description:
                        'Syntactic role in Russian, e.g. "Подлежащее", "Логический субъект", "Сказуемое", "Инфинитивное дополнение", "Прямое дополнение", "Косвенное дополнение", "Обстоятельство времени", "Обстоятельство места", "Определение", "Союз / частица".',
                    },
                    word: {
                      type: 'string',
                      description: 'Exact word or phrase from the foreign (Latvian/English) sentence with proper diacritics.',
                    },
                    wordRu: {
                      type: 'string',
                      description: 'Clear Russian translation of this exact word or phrase fragment, matching its grammatical role and form in the sentence (for example: "mums" -> "нам", "līdz jūrai" -> "до моря", "jāpaspēj" -> "нужно успеть").',
                    },
                    grammar: {
                      type: 'string',
                      description:
                        'Exact morphological form and ending explanation written completely in full Russian words without any abbreviations or periods inside terms (for example: "1-е склонение, мужской род, единственное число, именительный падеж" or "будущее время, 1-е лицо, единственное число, возвратный глагол").',
                    },
                    question: {
                      type: 'string',
                      description:
                        'Grammatical question in the foreign language and Russian, e.g. "kam? (кому?)" or "kur? / līdz kuram? (до куда?)" or "kas? (кто?)".',
                    },
                  },
                  required: ['role', 'word', 'wordRu', 'grammar', 'question'],
                },
              },
              steps: {
                type: 'array',
                description:
                  '4-7 clear, numbered step-by-step instructions explaining HOW the Latvian (or English) sentence is assembled piece by piece.',
                items: {
                  type: 'object',
                  properties: {
                    step: { type: 'integer', description: 'Sequential step number starting at 1.' },
                    title: {
                      type: 'string',
                      description: 'Short clear step title in Russian, e.g. "Выбираем подлежащее и его падеж".',
                    },
                    fragment: {
                      type: 'string',
                      description: 'Exact fragment being constructed in this step (foreign language with diacritics).',
                    },
                    fragmentRu: {
                      type: 'string',
                      description: 'Clear Russian translation of this exact step fragment (for example: "uz galda" -> "на столе", "jāpaspēj aiziet" -> "нужно успеть сходить").',
                    },
                    rule: {
                      type: 'string',
                      description:
                        'Thorough, easy-to-follow Russian explanation (2-3 sentences) of endings, case government, preposition choice, prefix/suffix, or agreement applied in this step.',
                    },
                  },
                  required: ['step', 'title', 'fragment', 'fragmentRu', 'rule'],
                },
              },
              ruVsLvComparison: {
                type: 'string',
                description:
                  'Detailed side-by-side explanation (2-4 sentences) comparing how Russian builds this thought versus how Latvian (or English) builds it: what shifts, what is added/omitted, different prepositions/cases, word order flips, debitive/auxiliaries.',
              },
              grammarRules: {
                type: 'array',
                description:
                  '3-5 concrete, reusable grammar rules spotted in THIS sentence, each paired with the exact example taken directly from the analyzed sentence and its Russian translation.',
                items: {
                  type: 'object',
                  properties: {
                    rule: {
                      type: 'string',
                      description:
                        'Clear reusable grammar rule in Russian written completely without abbreviations or periods inside terms (with exact endings, prepositions, markers, or plural dative rule if applicable).',
                    },
                    example: {
                      type: 'string',
                      description:
                        'Exact word or phrase quoted directly from the analyzed foreign (Latvian or English) sentence that illustrates this rule, with proper diacritics.',
                    },
                    exampleRu: {
                      type: 'string',
                      description:
                        'Clear Russian translation of this exact example phrase from the sentence.',
                    },
                  },
                  required: ['rule', 'example', 'exampleRu'],
                },
              },
              practiceTemplate: {
                type: 'string',
                description:
                  'Fill-in-the-blank foreign-language pattern modeled on this sentence so the learner can build their own similar sentence (e.g. "[Kam?] šodien jā[darbības vārds 3. pers.] [kur?] …").',
              },
              practiceTemplateRu: {
                type: 'string',
                description:
                  'Russian translation of practiceTemplate showing the meaning of the fill-in-the-blank slots (for example: "[Кому?] сегодня нужно [действие] [куда?] …").',
              },
            },
            required: [
              'formula',
              'sentenceType',
              'wordOrderRule',
              'roles',
              'steps',
              'ruVsLvComparison',
              'grammarRules',
              'practiceTemplate',
              'practiceTemplateRu',
            ],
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
                    'Exact grammatical form in Russian written COMPLETELY in full words without any abbreviations or periods inside terms (for example: "будущее время, 1-е лицо, единственное число, возвратный глагол" or "локативный падеж, единственное число, женский род" or "1-е склонение, мужской род, единственное число").',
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
        required: [
          'sourceSentence',
          'targetSentence',
          'literalSentence',
          'syntaxNote',
          'sentenceConstruction',
          'keyPhrases',
          'tokens',
        ],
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

  const isEnglishPair = direction === 'ru-en' || direction === 'en-ru';
  const dirConfig = (() => {
    switch (direction) {
      case 'lv-ru':
        return {
          pairLabel: 'с латышского языка на русский',
          sourceLangLabel: 'ЛАТЫШСКИЙ',
          targetLangLabel: 'РУССКИЙ',
          backLangLabel: 'ЛАТЫШСКИЙ (с правильной диакритикой)',
          grammarFocus:
            'обязательно проверяй точную передачу латышских конструкций (дебитив jā-, падежи вроде локатива и генитива, пересказывательное наклонение, возвратные глаголы), а также падежи, вид глагола и естественность русского языка',
          systemRole:
            'Ты ведущий лингвист-балтист, преподаватель и эксперт по переводу между русским и латышским языками. Все пояснения, выводы, грамматические характеристики и разбор пиши строго на русском языке, ясно и подробно. СТРОГОЕ ПРАВИЛО ОФОРМЛЕНИЯ: пиши ВСЕ грамматические термины, падежи, склонения, числа, рода, времена, наклонения и пояснения ПОЛНОСТЬЮ, БЕЗ каких-либо сокращений и БЕЗ точек внутри терминов (например: «1-е склонение, мужской род, единственное число», «локативный падеж», «настоящее время», «возвратный глагол», «например», «и так далее»). Весь латышский текст обязательно пиши с правильными диакритическими знаками (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Возвращай строго валидный JSON по схеме.',
        };
      case 'ru-en':
        return {
          pairLabel: 'с русского языка на английский',
          sourceLangLabel: 'РУССКИЙ',
          targetLangLabel: 'АНГЛИЙСКИЙ',
          backLangLabel: 'РУССКИЙ',
          grammarFocus:
            'обязательно проверяй артикли (a/an/the), выбор времени и вида (Present/Past/Perfect/Continuous), предлоги, фразовые глаголы, модальные оттенки и естественный порядок слов английского языка',
          systemRole:
            'Ты ведущий лингвист-англист, преподаватель и эксперт по переводу между русским и английским языками. Все пояснения, выводы, грамматические характеристики и подробный разбор пиши строго на русском языке, ясно и практично. СТРОГОЕ ПРАВИЛО ОФОРМЛЕНИЯ: пиши ВСЕ грамматические термины, времена, числа, лица, залоги и пояснения ПОЛНОСТЬЮ, БЕЗ каких-либо сокращений и БЕЗ точек внутри терминов (например: «единственное число, настоящее простое время», «например», «и так далее»). Возвращай строго валидный JSON по схеме.',
        };
      case 'en-ru':
        return {
          pairLabel: 'с английского языка на русский',
          sourceLangLabel: 'АНГЛИЙСКИЙ',
          targetLangLabel: 'РУССКИЙ',
          backLangLabel: 'АНГЛИЙСКИЙ',
          grammarFocus:
            'обязательно проверяй точную передачу английских времён и залога, фразовых глаголов, идиом, модальных глаголов, артиклей (там, где они задают определённость) и отсутствие калек в русском переводе',
          systemRole:
            'Ты ведущий лингвист-англист, преподаватель и эксперт по переводу между английским и русским языками. Все пояснения, выводы, грамматические характеристики и подробный разбор пиши строго на русском языке, ясно и практично. СТРОГОЕ ПРАВИЛО ОФОРМЛЕНИЯ: пиши ВСЕ грамматические термины, времена, числа, лица, падежи и пояснения ПОЛНОСТЬЮ, БЕЗ каких-либо сокращений и БЕЗ точек внутри терминов (например: «множественное число, родительный падеж», «например», «и так далее»). Возвращай строго валидный JSON по схеме.',
        };
      case 'ru-lv':
      default:
        return {
          pairLabel: 'с русского языка на латышский',
          sourceLangLabel: 'РУССКИЙ',
          targetLangLabel: 'ЛАТЫШСКИЙ',
          backLangLabel: 'РУССКИЙ',
          grammarFocus:
            'обязательно проверяй латышские диакритики ā ē ī ū ķ ļ ņ ģ č š ž, падежи, род, глагольное управление и порядок слов',
          systemRole:
            'Ты ведущий лингвист-балтист, преподаватель и эксперт по переводу между русским и латышским языками. Все пояснения, выводы, грамматические характеристики и разбор пиши строго на русском языке, ясно и подробно. СТРОГОЕ ПРАВИЛО ОФОРМЛЕНИЯ: пиши ВСЕ грамматические термины, падежи, склонения, числа, рода, времена, наклонения и пояснения ПОЛНОСТЬЮ, БЕЗ каких-либо сокращений и БЕЗ точек внутри терминов (например: «1-е склонение, мужской род, единственное число», «локативный падеж», «настоящее время», «возвратный глагол», «например», «и так далее»). Весь латышский текст (включая начальные формы, синонимы, цитаты и обратный перевод) обязательно пиши с правильными диакритическими знаками (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Возвращай строго валидный JSON по схеме.',
        };
    }
  })();

  const candidateBlock = candidates
    .map((c) => `--- CANDIDATE id="${c.id}" name="${c.name}" ---\n${c.translation.trim()}`)
    .join('\n\n');

  const constructionPromptBlock = isEnglishPair
    ? `   - sentenceConstruction (подробный разбор ПОСТРОЕНИЯ английского предложения):
     * formula: структурная схема (порядок членов предложения, вспомогательный глагол, артикли).
     * sentenceType: тип предложения и время/залог/наклонение.
     * wordOrderRule: почему слова стоят именно в таком порядке (S-V-O, позиция наречия/предлога, инверсия).
     * roles: все члены английского предложения (role, word, wordRu — точный перевод фрагмента на русский, grammar, question на EN и RU).
     * steps: 4–6 пошаговых этапов сборки английского предложения (step, title, fragment, fragmentRu — точный перевод фрагмента на русский, rule).
     * ruVsLvComparison: прямое сравнение построения русской и английской фразы.
     * grammarRules: 3–4 конкретных правила, каждое в виде объекта { rule — правило по-русски без сокращений, example — точный фрагмент-пример из разбираемого английского предложения, exampleRu — перевод этого примера на русский }.
     * practiceTemplate: шаблон-подстановка на английском языке по этой модели.
     * practiceTemplateRu: перевод этого шаблона на русский язык с теми же пропусками в квадратных скобках.`
    : `   - sentenceConstruction (ОЧЕНЬ ПОДРОБНЫЙ, учебно-академический анализ ПОСТРОЕНИЯ ЛАТЫШСКОГО предложения — даже при переводе LV→RU разбирай именно исходное латышское предложение! Проверяй каждый падеж и глагольную основу строго по нормам латышского языка!):
     * Важнейшие проверки точности (не ошибайся!):
       - Дебитив (debetīvs) образуется как jā- + форма 3-го лица НАСТОЯЩЕГО времени (НЕ инфинитив!): например, paspēt → paspēj → jāpaspēj, lasīt → lasa → jālasa, rakstīt → raksta → jāraksta (исключение: būt → jābūt).
       - Предлог līdz («до, к») в латышском ВСЕГДА требует дательного падежа (datīvs): līdz jūrai (дательный падеж), līdz mājām (дательный падеж), līdz vakaram (дательный падеж) — НЕ родительного!
       - Во множественном числе ВСЕ латышские предлоги требуют дательного падежа (datīvs): pie draugiem, ar bērniem, uz galdiem, bez kļūdām.
       - Предлоги ar, uz, pa, par, pret, caur, ap в единственном числе обычно требуют винительного падежа. Исключение для значения «на поверхности / где?»: uz + родительный падеж (uz galda, uz tilta, uz grīdas — это родительный падеж, НЕ локативный!). Локативный падеж (-ā/-ē/-ī/-ū) в латышском языке употребляется БЕЗ предлогов (galdā, Rīgā, mājā). Точно различай родительный падеж (-a/-s), дательный падеж (-am/-ai/-im/-ij/-um), винительный падеж (-u/-i), локативный падеж (-ā/-ē/-ī/-ū).
     * formula: наглядная формула/схема сборки латышского предложения с ТОЧНЫМИ падежами и ключевыми латышскими словами (с правильной диакритикой).
     * sentenceType: точный тип предложения (простое/сложносочинённое/сложноподчинённое, личное/безличное, наклонение: изъявительное, дебитив jā-, условное -tu, повелительное, пересказывательное -ot/-šot, утверждение/отрицание nav/ne-).
     * wordOrderRule: подробнейший разбор порядка слов в латышском предложении (где стоит подлежащее/дативный субъект, сказуемое, почему генитивное определение стоит ПЕРЕД определяемым словом без предлога, позиция наречий, обстоятельств, инфинитива, союзов и запятых).
     * roles: ВСЕ члены латышского предложения по порядку (role на русском, word — точный фрагмент на латышском с диакритикой, wordRu — точный перевод этого фрагмента на русский язык, grammar — точный падеж/склонение/окончание/род/число или спряжение/время/наклонение/возвратность ПОЛНЫМИ словами без сокращений и без точек внутри терминов, например «1-е склонение, мужской род, единственное число, именительный падеж», question — вопрос на латышском И русском, например "kam? (кому?)", "ko? (кого/что?)", "kas? (кто?)", "kur? (где?)", "kad? (когда?)").
     * steps: 5–7 подробных последовательных ШАГОВ, как именно конструируется это латышское предложение (step, title, fragment — латышский фрагмент, fragmentRu — точный перевод этого фрагмента на русский язык, rule — 2–3 понятных предложения с объяснением выбора падежа, конкретного окончания, управления глагола/предлога, правила «во множественном числе все предлоги требуют дательного падежа», определённых/неопределённых окончаний прилагательных, приставок, дебитива jā- + 3-е лицо настоящего времени и тому подобное).
     * ruVsLvComparison: прямое подробное сравнение русской и латышской конструкции (что перестраивается, какие предлоги/падежи не совпадают с русским, чем заменяются обороты вроде «нужно/надо», «у меня есть», безличные фразы, система приставок вместо русского вида).
     * grammarRules: 3–5 конкретных, применимых правил с точными латышскими окончаниями и маркерами из ЭТОГО предложения. Каждое правило возвращай объектом { rule — правило полностью по-русски без сокращений, example — ТОЧНЫЙ фрагмент-пример из разбираемого латышского предложения с правильной диакритикой, exampleRu — перевод этого примера на русский язык }.
     * practiceTemplate: готовый шаблон-конструктор на латышском языке с пропусками в квадратных скобках (например: "[Kam?] šodien jā[3-е лицо настоящее время] līdz [дательный падеж]"), чтобы пользователь мог сам собрать похожее латышское предложение.
     * practiceTemplateRu: перевод этого шаблона на русский язык с такими же пропусками в квадратных скобках (например: "[Кому?] сегодня нужно [действие] до [чего?]").`;

  const isSingleFastMode = candidates.length === 1;
  const prompt = isSingleFastMode
    ? `Выполни быструю проверку качества и ОЧЕНЬ ПОДРОБНЫЙ подстрочный разбор с детальным анализом построения ${isEnglishPair ? 'английского' : 'латышского'} предложения для перевода ${dirConfig.pairLabel}.
Целевой стиль: ${STYLE_LABELS[style]}.

ИСХОДНЫЙ ТЕКСТ (${dirConfig.sourceLangLabel}):
${sourceText.trim()}

ПЕРЕВОД (${dirConfig.targetLangLabel}, id="${candidates[0].id}", name="${candidates[0].name}"):
${candidates[0].translation.trim()}

Задачи:
1. В scores верни оценку этого единственного варианта (сохраняя точный id="${candidates[0].id}"): semanticFidelity, grammarMorphology (${dirConfig.grammarFocus}), naturalness, overallScore (0–100), backTranslation на ${dirConfig.backLangLabel}, strengths, issues.
2. winnerId = "${candidates[0].id}", recommendedComposite = "" (если нет явных ошибок).
3. keyNuances: 2–3 кратких лингвистических наблюдения на русском.
4. Составь ПОДРОБНЫЙ подстрочный перевод и лингвистический разбор (interlinear) для каждого предложения (если текст длинный, разбери первые 5–6 предложений максимально глубоко):
   - literalSentence: слитный дословный подстрочник, показывающий реальную структуру фразы.
   - syntaxNote: краткое резюме синтаксиса (1–2 предложения) на русском.
${constructionPromptBlock}
   - keyPhrases: выдели 1–3 устойчивых выражения, фразовых/предложных связки или трудных конструкции (phrase, meaning, explanation).
   - tokens: разбери предложение последовательно по словам / связкам (1–2 слова): source, literalTarget, bestTarget, baseForm (начальная форма переведённого слова), partOfSpeech (часть речи по-русски, полностью без сокращений), grammarForm (точная грамматическая форма ПОЛНОСТЬЮ без сокращений и без точек внутри терминов, например: «1-е склонение, мужской род, единственное число, именительный падеж»), note (понятное пояснение выбора формы/нюанса на русском, полностью без сокращений), alternatives (1–2 синонима или "").`
    : `Оцени и сравни следующие переводы: ${dirConfig.pairLabel}.
Целевой стиль: ${STYLE_LABELS[style]}.

ИСХОДНЫЙ ТЕКСТ (${dirConfig.sourceLangLabel}):
${sourceText.trim()}

ВАРИАНТЫ ПЕРЕВОДА (${dirConfig.targetLangLabel}):
${candidateBlock}

Задачи:
1. Оцени КАЖДЫЙ вариант из списка выше (сохраняя точный id). Для каждого сделай точный обратный перевод (backTranslation) на ${dirConfig.backLangLabel}, чтобы были видны любые смысловые сдвиги.
2. Оцени semanticFidelity (0–100), grammarMorphology (0–100, ${dirConfig.grammarFocus}), naturalness (0–100) и итоговый overallScore (0–100). Будь строгим и объективным — явно выявляй кальки, ошибки в предлогах, падежах, временах и неверные значения слов.
3. Выбери winnerId — вариант, максимально приближённый к оригиналу по смыслу и грамотный. Объясни выбор в reasoning (на русском).
4. Составь ОЧЕНЬ ПОДРОБНЫЙ подстрочный перевод и детальный анализ построения предложения (interlinear) для каждого предложения (если текст очень длинный, разбери первые 5–6 предложений максимально глубоко):
   - literalSentence: слитный дословный подстрочник, показывающий реальную структуру фразы.
   - syntaxNote: краткое резюме синтаксиса (1–2 предложения) на русском.
${constructionPromptBlock}
   - keyPhrases: выдели 1–3 устойчивых выражения, глагольно-предложных связки или трудных конструкции в предложении (phrase, meaning, explanation).
   - tokens: разбери предложение последовательно по словам / тесным связкам (1–2 слова):
     * source (фрагмент оригинала),
     * literalTarget (дословное соответствие),
     * bestTarget (точная форма в победившем переводе),
     * baseForm (начальная или словарная форма переведённого слова — инфинитив или именительный падеж единственного числа),
     * partOfSpeech (часть речи по-русски, полностью без сокращений),
     * grammarForm (точная грамматическая форма ПОЛНОСТЬЮ без сокращений и без точек внутри терминов, например: «1-е склонение, мужской род, единственное число, именительный падеж»),
     * note (подробное понятное пояснение на русском полностью без сокращений: почему выбрана именно эта форма/слово, отличие от дословного значения, управление или нюанс употребления),
     * alternatives (1–2 естественных синонима или варианта перевода, либо пустая строка).`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: dirConfig.systemRole,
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
          strengths: expandAbbreviations(s.strengths || ''),
          issues: expandAbbreviations(s.issues || 'Замечаний нет'),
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

    const normalizedInterlinear: InterlinearSentence[] = (
      Array.isArray(parsed.interlinear) ? parsed.interlinear : []
    ).map((sent) => ({
      ...sent,
      syntaxNote: expandAbbreviations(sent.syntaxNote),
      sentenceConstruction: sent.sentenceConstruction
        ? {
            ...sent.sentenceConstruction,
            formula: expandAbbreviations(sent.sentenceConstruction.formula),
            sentenceType: expandGrammarLabel(sent.sentenceConstruction.sentenceType),
            wordOrderRule: expandAbbreviations(sent.sentenceConstruction.wordOrderRule),
            ruVsLvComparison: expandAbbreviations(sent.sentenceConstruction.ruVsLvComparison),
            practiceTemplateRu: sent.sentenceConstruction.practiceTemplateRu
              ? expandAbbreviations(sent.sentenceConstruction.practiceTemplateRu)
              : undefined,
            roles: Array.isArray(sent.sentenceConstruction.roles)
              ? sent.sentenceConstruction.roles.map((r) => ({
                  ...r,
                  role: expandGrammarLabel(r.role),
                  wordRu: r.wordRu ? expandAbbreviations(r.wordRu) : undefined,
                  grammar: expandGrammarLabel(r.grammar),
                }))
              : [],
            steps: Array.isArray(sent.sentenceConstruction.steps)
              ? sent.sentenceConstruction.steps.map((st) => ({
                  ...st,
                  title: expandGrammarLabel(st.title),
                  fragmentRu: st.fragmentRu ? expandAbbreviations(st.fragmentRu) : undefined,
                  rule: expandAbbreviations(st.rule),
                }))
              : [],
            grammarRules: Array.isArray(sent.sentenceConstruction.grammarRules)
              ? sent.sentenceConstruction.grammarRules.map((item) => {
                  if (typeof item === 'string') {
                    return expandAbbreviations(item);
                  }
                  return {
                    rule: expandAbbreviations(item.rule || ''),
                    example: (item.example || '').trim(),
                    exampleRu: item.exampleRu ? expandAbbreviations(item.exampleRu) : undefined,
                  };
                })
              : [],
          }
        : undefined,
      keyPhrases: Array.isArray(sent.keyPhrases)
        ? sent.keyPhrases.map((kp) => ({
            ...kp,
            meaning: expandAbbreviations(kp.meaning),
            explanation: expandAbbreviations(kp.explanation),
          }))
        : [],
      tokens: Array.isArray(sent.tokens)
        ? sent.tokens.map((tok) => ({
            ...tok,
            partOfSpeech: expandGrammarLabel(tok.partOfSpeech),
            grammarForm: expandGrammarLabel(tok.grammarForm),
            note: expandAbbreviations(tok.note),
          }))
        : [],
    }));

    const analysis: TranslationAnalysis = {
      winnerId: winnerEngine.id as EngineId,
      winnerName: winnerEngine.name,
      winnerTranslation: winnerEngine.translation,
      winnerBackTranslation: winnerScore?.backTranslation || '',
      reasoning: expandAbbreviations(
        parsed.reasoning || `Выбран вариант «${winnerEngine.name}» как наиболее близкий к оригиналу.`
      ),
      recommendedComposite: parsed.recommendedComposite?.trim() || undefined,
      scores,
      interlinear: normalizedInterlinear,
      keyNuances: Array.isArray(parsed.keyNuances)
        ? parsed.keyNuances.slice(0, 6).map((n) => expandAbbreviations(n))
        : [],
    };

    return { analysis };
  } catch (err) {
    return { analysis: null, error: extractGeminiErrorMessage(err) };
  }
}
