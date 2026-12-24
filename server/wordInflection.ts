import { ai, hasGeminiKey, extractGeminiErrorMessage } from './gemini.ts';
import { expandAbbreviations, expandGrammarLabel } from '../src/utils/expandAbbreviations.ts';

export type InflectionKind = 'noun' | 'verb' | 'adjective';

export interface CaseRow {
  caseName: string;
  question: string;
  singular: string;
  plural: string;
  translationNote: string;
}

export interface ComparisonDegreeRow {
  degree: string;
  masculine: string;
  feminine: string;
  meaning: string;
}

export interface AdjectiveParadigmSet {
  masculineIndefinite: CaseRow[];
  feminineIndefinite: CaseRow[];
  masculineDefinite: CaseRow[];
  feminineDefinite: CaseRow[];
  comparisonDegrees: ComparisonDegreeRow[];
}

export interface VerbTenseRow {
  person: string;
  present: string;
  past: string;
  future: string;
}

export interface VerbOtherForm {
  formName: string;
  value: string;
  meaningRu: string;
}

export interface WordInflectionResult {
  word: string;
  baseForm: string;
  lang: 'lv' | 'en';
  kind: InflectionKind;
  summaryLabel: string;
  grammarTip: string;
  nounCases?: CaseRow[];
  adjectiveParadigms?: AdjectiveParadigmSet;
  verbTenses?: VerbTenseRow[];
  verbOtherForms?: VerbOtherForm[];
}

const INFLECTION_CACHE = new Map<string, WordInflectionResult>();
const MAX_CACHE_ENTRIES = 500;

const CASE_ROW_SCHEMA = {
  type: 'object',
  properties: {
    caseName: {
      type: 'string',
      description: 'Full case name in Russian without abbreviations or periods (for example: "Именительный падеж").',
    },
    question: {
      type: 'string',
      description: 'Case question in the foreign language and Russian (for example: "kas? (кто? что?)").',
    },
    singular: {
      type: 'string',
      description: 'Exact singular form with proper Latvian diacritics.',
    },
    plural: {
      type: 'string',
      description: 'Exact plural form with proper Latvian diacritics.',
    },
    translationNote: {
      type: 'string',
      description: 'Short Russian meaning/example for this case without abbreviations (for example: "стол", "стола", "столу").',
    },
  },
  required: ['caseName', 'question', 'singular', 'plural', 'translationNote'],
};

const NOUN_SCHEMA = {
  type: 'object',
  properties: {
    baseForm: { type: 'string', description: 'Dictionary nominative singular form.' },
    summaryLabel: {
      type: 'string',
      description:
        'Declension, gender, and notes in full Russian words without abbreviations or periods (for example: "1-е склонение, мужской род").',
    },
    grammarTip: {
      type: 'string',
      description:
        '2-3 clear sentences in Russian (no abbreviations) explaining declension endings, consonant palatalization, or key exceptions for this noun.',
    },
    nounCases: {
      type: 'array',
      items: CASE_ROW_SCHEMA,
      description: 'All cases in exact order (7 cases for Latvian: nominative, genitive, dative, accusative, instrumental with "ar", locative, vocative).',
    },
  },
  required: ['baseForm', 'summaryLabel', 'grammarTip', 'nounCases'],
};

const ADJECTIVE_SCHEMA = {
  type: 'object',
  properties: {
    baseForm: { type: 'string', description: 'Dictionary base form (masculine nominative singular indefinite for Latvian).' },
    summaryLabel: {
      type: 'string',
      description: 'Short grammatical description in full Russian words without abbreviations or periods.',
    },
    grammarTip: {
      type: 'string',
      description:
        '2-3 clear sentences in Russian (no abbreviations) explaining when to use indefinite vs definite endings (for Latvian) or comparative/superlative rules (for English).',
    },
    masculineIndefinite: { type: 'array', items: CASE_ROW_SCHEMA },
    feminineIndefinite: { type: 'array', items: CASE_ROW_SCHEMA },
    masculineDefinite: { type: 'array', items: CASE_ROW_SCHEMA },
    feminineDefinite: { type: 'array', items: CASE_ROW_SCHEMA },
    comparisonDegrees: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          degree: {
            type: 'string',
            description: 'Full degree label in Russian: "Положительная степень", "Сравнительная степень", "Превосходная степень".',
          },
          masculine: { type: 'string' },
          feminine: { type: 'string' },
          meaning: { type: 'string', description: 'Russian translation without abbreviations.' },
        },
        required: ['degree', 'masculine', 'feminine', 'meaning'],
      },
    },
  },
  required: [
    'baseForm',
    'summaryLabel',
    'grammarTip',
    'masculineIndefinite',
    'feminineIndefinite',
    'masculineDefinite',
    'feminineDefinite',
    'comparisonDegrees',
  ],
};

const VERB_SCHEMA = {
  type: 'object',
  properties: {
    baseForm: { type: 'string', description: 'Dictionary infinitive form.' },
    summaryLabel: {
      type: 'string',
      description:
        'Conjugation group and reflexivity in full Russian words without abbreviations or periods (for example: "1-е спряжение, невозвратный глагол").',
    },
    grammarTip: {
      type: 'string',
      description:
        '2-3 clear sentences in Russian (no abbreviations) explaining stem changes, conjugation pattern, debitive formation, or irregular verb forms.',
    },
    verbTenses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          person: {
            type: 'string',
            description: 'Pronoun and full Russian label (for example: "es (я)", "tu (ты)", "viņš / viņa (он / она)").',
          },
          present: { type: 'string' },
          past: { type: 'string' },
          future: { type: 'string' },
        },
        required: ['person', 'present', 'past', 'future'],
      },
    },
    verbOtherForms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          formName: {
            type: 'string',
            description: 'Full mood/form name in Russian without abbreviations or periods.',
          },
          value: { type: 'string' },
          meaningRu: { type: 'string', description: 'Russian meaning/translation without abbreviations.' },
        },
        required: ['formName', 'value', 'meaningRu'],
      },
    },
  },
  required: ['baseForm', 'summaryLabel', 'grammarTip', 'verbTenses', 'verbOtherForms'],
};

function sanitizeCases(rows?: CaseRow[]): CaseRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => ({
    caseName: expandGrammarLabel(r.caseName),
    question: expandAbbreviations(r.question),
    singular: (r.singular || '').trim(),
    plural: (r.plural || '').trim(),
    translationNote: expandAbbreviations(r.translationNote),
  }));
}

export async function lookupWordInflection(
  rawWord: string,
  kind: InflectionKind,
  lang: 'lv' | 'en' = 'lv',
  context?: string
): Promise<WordInflectionResult> {
  const word = rawWord
    .trim()
    .replace(/^[^\p{L}\p{N}-]+|[^\p{L}\p{N}-]+$/gu, '')
    .slice(0, 60);
  if (!word) {
    throw new Error('Не указано слово для таблицы форм.');
  }

  const safeLang: 'lv' | 'en' = lang === 'en' ? 'en' : 'lv';
  const safeKind: InflectionKind = kind === 'verb' || kind === 'adjective' ? kind : 'noun';
  const cacheKey = `${safeLang}:${safeKind}:${word.toLowerCase()}`;
  const cached = INFLECTION_CACHE.get(cacheKey);
  if (cached) {
    return { ...cached, word };
  }

  if (!hasGeminiKey()) {
    throw new Error('Для таблицы склонения и спряжения требуется GEMINI_API_KEY.');
  }

  const ctxLine = context?.trim() ? `\nКонтекст (предложение): «${context.trim().slice(0, 260)}»` : '';

  let schema: Record<string, unknown>;
  let prompt: string;
  let sysInstruction: string;

  if (safeKind === 'verb') {
    schema = VERB_SCHEMA;
    prompt =
      safeLang === 'lv'
        ? `Составь ТОЧНУЮ полную таблицу спряжения латышского глагола «${word}» (приведи его к инфинитиву, если дана личная форма или дебитив jā-).${ctxLine}

Важнейшие проверки точности латышского спряжения:
- В verbTenses верни 6 строк: "es (я)", "tu (ты)", "viņš / viņa (он / она)", "mēs (мы)", "jūs (вы)", "viņi / viņas (они)" с точными формами настоящего (present), прошедшего (past) и будущего (future) времени. В ячейках present/past/future пиши ТОЛЬКО саму форму глагола БЕЗ местоимения (например: "paspēju", а НЕ "es paspēju").
- Помни о правильных чередованиях основ (например: būt → esmu/biju/būšu; iet → eju/gāju/iešu; dot → dodu/devu/došu; varēt → varu/varēju/varēšu; rakstīt → rakstu/rakstīju/rakstīšu). В прошедшем времени в 3-м лице единственного и множественного числа ("viņš / viņa" и "viņi / viņas") окончание ВСЕГДА -a (например: paspēja, aizgāja, lasīja), НЕ -u!
- ВНИМАНИЕ к 2-му лицу единственного числа в настоящем времени и повелительном наклонении: у глаголов 1-го спряжения с основой на -j- (например paspēt, spēt, klāt — кроме глаголов 2-го и 3-го спряжений!) форма "tu" в НАСТОЯЩЕМ времени совпадает с основой БЕЗ окончания -i: paspēt → настоящее "paspēj" (НЕ "paspēji"!), повелительное единственного числа "paspēj!" (НЕ "paspēji!"!). Окончание -i в "paspēji" относится ТОЛЬКО к ПРОШЕДШЕМУ времени! Повелительное множественного числа всегда оканчивается на -iet от основы настоящего времени (например: iet → ej! / ejiet!, aiziet → aizej! / aizejiet!, paspēt → paspēj! / paspējiet!, lasīt → lasi! / lasiet!).
- В verbOtherForms верни 6–8 ключевых форм:
  1. Инфинитив (неопределённая форма)
  2. Долженствовательное наклонение (дебитив: jā- + форма 3-го лица НАСТОЯЩЕГО времени, например paspēt → jāpaspēj, lasīt → jālasa, исключение būt → jābūt!)
  3. Условное наклонение (на -tu, без местоимения)
  4. Повелительное наклонение (единственное и множественное число, например: lasi! / lasiet!, paspēj! / paspējiet!, aizej! / aizejiet!)
  5. Пересказывательное наклонение (настоящее время на -ot и будущее на -šot, без местоимения)
  6. Действительное причастие прошедшего времени (на -is / -usi)
  7. Страдательное причастие прошедшего времени (на -ts / -ta)
  8. Деепричастие / форма цели (если употребительна)
- Сохраняй правильные диакритики (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž).
- ВСЕ русские названия, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов.`
        : `Составь ТОЧНУЮ полную таблицу спряжения и форм английского глагола «${word}» (приведи к начальной форме).${ctxLine}

Требования:
- В verbTenses верни 6 строк: "I (я)", "you (ты)", "he / she / it (он / она / оно)", "we (мы)", "you (вы)", "they (они)" с точными формами настоящего простого (present), прошедшего простого (past) и будущего простого (future) времени.
- В verbOtherForms верни 7–8 ключевых форм:
  1. Инфинитив (начальная форма с to)
  2. Вторая форма (прошедшее простое время)
  3. Третья форма (причастие прошедшего времени)
  4. Форма с окончанием -ing (причастие настоящего времени и герундий)
  5. Настоящее длительное время (пример с I am)
  6. Настоящее совершённое время (пример с I have)
  7. Страдательный залог (если глагол переходный)
  8. Отрицание и вопрос в настоящем простом времени
- ВСЕ русские названия, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов.`;
  } else if (safeKind === 'adjective') {
    schema = ADJECTIVE_SCHEMA;
    prompt =
      safeLang === 'lv'
        ? `Составь ТОЧНУЮ полную таблицу склонения латышского прилагательного (или причастия/местоимения) «${word}» во всех падежах, родах, числах, в неопределённой И определённой форме, а также степени сравнения.${ctxLine}

Важнейшие проверки точности латышских окончаний:
- Неопределённая форма мужского рода: -s/-š, -a, -am, -u, ar -u, -ā, -s! / множественное число: -i, -u, -iem, -us, ar -iem, -os, -i!
- Неопределённая форма женского рода: -a, -as, -ai, -u, ar -u, -ā, -a! / множественное число: -as, -u, -ām, -as, ar -ām, -ās, -as!
- Определённая форма мужского рода: -ais, -ā, -ajam, -o, ar -o, -ajā, -ais! / множественное число: -ie, -o, -ajiem, -os, ar -ajiem, -ajos, -ie!
- Определённая форма женского рода: -ā, -ās, -ajai, -o, ar -o, -ajā, -ā! / множественное число: -ās, -o, -ajām, -ās, ar -ajām, -ajās, -ās!
- Творительный падеж с предлогом ar: в единственном числе совпадает с винительным (ar vecu / ar veco), во множественном числе ВСЕГДА совпадает с дательным (ar veciem / ar vecām / ar vecajiem / ar vecajām)!
- В каждом из 4 массивов (masculineIndefinite, feminineIndefinite, masculineDefinite, feminineDefinite) верни все 7 падежей: Именительный падеж, Родительный падеж, Дательный падеж, Винительный падеж, Творительный падеж (с предлогом ar), Локативный падеж, Звательный падеж.
- В comparisonDegrees верни: Положительная степень, Сравнительная степень (-āks / -āka), Превосходная степень (vis-...-ākais / vis-...-ākā).
- Сохраняй правильные диакритики (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž).
- ВСЕ русские названия, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов.`
        : `Составь подробный разбор форм и степеней сравнения английского прилагательного «${word}».${ctxLine}

Требования:
- Английские прилагательные не изменяются по падежам и родам — поэтому в masculineIndefinite верни 3–4 строки основных конструкций употребления (с существительным в единственном числе, во множественном числе, в роли именной части сказуемого, с наречием степени).
- В feminineIndefinite, masculineDefinite, feminineDefinite верни пустые массивы [].
- В comparisonDegrees верни все 3 степени сравнения (Положительная степень, Сравнительная степень, Превосходная степень) плюс при необходимости соответствующее наречие.
- ВСЕ русские названия, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов.`;
  } else {
    schema = NOUN_SCHEMA;
    prompt =
      safeLang === 'lv'
        ? `Составь ТОЧНУЮ полную таблицу склонения латышского существительного (или местоимения/числительного) «${word}» во всех 7 падежах единственного и множественного числа.${ctxLine}

Важнейшие проверки точности латышских склонений:
- 1-е склонение (-s, -š, мужской род): единственное число -s/-a/-am/-u/ar -u/-ā/-s!, множественное число -i/-u/-iem/-us/ar -iem/-os/-i!
- 2-е склонение (-is, мужской род): учти чередование согласных (k→ķ, g→ģ, l→ļ, n→ņ, c→č, dz→dž, s→š, z→ž, t→š, d→ž, p→pj, b→bj, m→mj, v→vj) в родительном падеже единственного числа и во всех падежах множественного числа! Исключения (suns, akmens, asmens, rudens, ūdens, zibens, mēness, sāls) имеют особую основу.
- 3-е склонение (-us, мужской род): единственное число -us/-us/-um/-u/ar -u/-ū/-us!, множественное число -i/-u/-iem/-us/ar -iem/-os/-i!
- 4-е склонение (-a, женский род): единственное число -a/-as/-ai/-u/ar -u/-ā/-a!, множественное число -as/-u/-ām/-as/ar -ām/-ās/-as!
- 5-е склонение (-e, женский род): учти чередование согласных в родительном падеже множественного числа!
- 6-е склонение (-s, женский род, например nakts, sirds, pils): единственное число -s/-s/-ij/-i/ar -i/-ī/-s!, множественное число -is/-u(чередование)/-īm/-is/ar -īm/-īs/-is!
- Творительный падеж с предлогом ar: в единственном числе равен винительному (ar galdu, ar jūru), во множественном числе ВСЕГДА равен дательному (ar galdiem, ar jūrām)!
- Верни все 7 падежей: Именительный падеж, Родительный падеж, Дательный падеж, Винительный падеж, Творительный падеж (с предлогом ar), Локативный падеж, Звательный падеж.
- Если слово относится к существительным только единственного или только множественного числа (например, ūdens или durvis), отметь это в grammarTip и заполни употребительный столбец.
- Сохраняй правильные диакритики (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž).
- ВСЕ русские названия, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов.`
        : `Составь подробную таблицу форм и падежных конструкций английского существительного «${word}».${ctxLine}

Требования:
- В nounCases верни строки: Основная форма (подлежащее), Дополнение (объектная позиция), Притяжательная форма (с апострофом 's / s'), Конструкция с предлогом of (родительный смысл), Конструкция с предлогом to (кому), Конструкция с предлогом with (с кем/чем), Конструкция с предлогом in / on / at (где).
- Покажи точное образование единственного и множественного числа (учти неправильное множественное число, если оно есть, например child → children).
- ВСЕ русские названия, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов.`;
  }

  sysInstruction =
    safeLang === 'lv'
      ? 'Ты ведущий грамматист латышского языка и составитель академических таблиц склонения и спряжения. Пиши ВСЕ формы с идеальной латышской диакритикой (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž) и точными чередованиями согласных. ВСЕ русские названия, термины, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов (например: «1-е склонение, мужской род, единственное число, дательный падеж»). Возвращай строго валидный JSON по схеме.'
      : 'Ты ведущий грамматист английского языка и преподаватель. Пиши точные формы слов и естественные русские пояснения. ВСЕ русские названия, термины, пометы и пояснения пиши ПОЛНОСТЬЮ без сокращений и без точек внутри терминов. Возвращай строго валидный JSON по схеме.';

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: sysInstruction,
      input: prompt,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
    });

    const raw = (interaction.output_text ?? '').trim();
    if (!raw) throw new Error('Пустой ответ таблицы форм.');
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    const result: WordInflectionResult = {
      word,
      baseForm: typeof parsed.baseForm === 'string' && parsed.baseForm.trim() ? parsed.baseForm.trim() : word,
      lang: safeLang,
      kind: safeKind,
      summaryLabel: expandGrammarLabel(String(parsed.summaryLabel ?? '')),
      grammarTip: expandAbbreviations(String(parsed.grammarTip ?? '')),
    };

    if (safeKind === 'noun') {
      result.nounCases = sanitizeCases(parsed.nounCases as CaseRow[]);
    } else if (safeKind === 'adjective') {
      const comparisonRaw = Array.isArray(parsed.comparisonDegrees)
        ? (parsed.comparisonDegrees as ComparisonDegreeRow[])
        : [];
      result.adjectiveParadigms = {
        masculineIndefinite: sanitizeCases(parsed.masculineIndefinite as CaseRow[]),
        feminineIndefinite: sanitizeCases(parsed.feminineIndefinite as CaseRow[]),
        masculineDefinite: sanitizeCases(parsed.masculineDefinite as CaseRow[]),
        feminineDefinite: sanitizeCases(parsed.feminineDefinite as CaseRow[]),
        comparisonDegrees: comparisonRaw.map((row) => ({
          degree: expandGrammarLabel(row.degree),
          masculine: (row.masculine || '').trim(),
          feminine: (row.feminine || '').trim(),
          meaning: expandAbbreviations(row.meaning),
        })),
      };
    } else if (safeKind === 'verb') {
      const tensesRaw = Array.isArray(parsed.verbTenses) ? (parsed.verbTenses as VerbTenseRow[]) : [];
      const othersRaw = Array.isArray(parsed.verbOtherForms) ? (parsed.verbOtherForms as VerbOtherForm[]) : [];
      result.verbTenses = tensesRaw.map((row) => ({
        person: expandAbbreviations(row.person),
        present: (row.present || '').trim(),
        past: (row.past || '').trim(),
        future: (row.future || '').trim(),
      }));
      result.verbOtherForms = othersRaw.map((row) => ({
        formName: expandGrammarLabel(row.formName),
        value: (row.value || '').trim(),
        meaningRu: expandAbbreviations(row.meaningRu),
      }));
    }

    if (INFLECTION_CACHE.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = INFLECTION_CACHE.keys().next().value;
      if (oldestKey) INFLECTION_CACHE.delete(oldestKey);
    }
    INFLECTION_CACHE.set(cacheKey, result);
    return result;
  } catch (err) {
    throw new Error(extractGeminiErrorMessage(err));
  }
}
