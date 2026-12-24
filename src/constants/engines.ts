import type {
  EngineId,
  InterlinearSentence,
  TranslateResponse,
  TranslationDirection,
  TranslationStyle,
} from '../types/translator';
import { expandAbbreviations, expandGrammarLabel } from '../utils/expandAbbreviations';

export interface EngineDisplayConfig {
  id: EngineId;
  name: string;
  shortName: string;
  defaultEnabled: boolean;
  category: 'free' | 'ai' | 'external';
  description: string;
}

export const ENGINE_CONFIGS: EngineDisplayConfig[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Google Gemini',
    defaultEnabled: true,
    category: 'ai',
    description: 'Приоритетный быстрый перевод Google Gemini с учётом стиля и контекста',
  },
  {
    id: 'google',
    name: 'Google Translate',
    shortName: 'Google Translate',
    defaultEnabled: false,
    category: 'free',
    description: 'Бесплатный шлюз Google Translate (включите для сравнения)',
  },
  {
    id: 'microsoft',
    name: 'Microsoft Translator',
    shortName: 'Microsoft',
    defaultEnabled: false,
    category: 'free',
    description: 'Бесплатный шлюз Microsoft Edge / Azure',
  },
  {
    id: 'mymemory',
    name: 'MyMemory',
    shortName: 'MyMemory',
    defaultEnabled: false,
    category: 'free',
    description: 'Открытая память переводов',
  },
  {
    id: 'lingva',
    name: 'Lingva Translate',
    shortName: 'Lingva',
    defaultEnabled: false,
    category: 'free',
    description: 'Открытый прокси без отслеживания',
  },
  {
    id: 'yandex',
    name: 'Яндекс Переводчик',
    shortName: 'Яндекс',
    defaultEnabled: false,
    category: 'external',
    description: 'API при наличии ключа или веб-версия',
  },
  {
    id: 'hugo',
    name: 'Hugo.lv (Tilde)',
    shortName: 'Hugo.lv',
    defaultEnabled: false,
    category: 'external',
    description: 'Госплатформа Латвии (для LV — VIRSIS/KISC или вставка вручную)',
  },
  {
    id: 'deepl',
    name: 'DeepL',
    shortName: 'DeepL',
    defaultEnabled: false,
    category: 'external',
    description: 'API при наличии ключа DEEPL_API_KEY',
  },
  {
    id: 'libre',
    name: 'LibreTranslate',
    shortName: 'LibreTranslate',
    defaultEnabled: false,
    category: 'external',
    description: 'Собственный узел LIBRETRANSLATE_URL',
  },
];

export const STYLE_OPTIONS: Array<{ value: TranslationStyle; label: string; hint: string }> = [
  { value: 'neutral', label: 'Нейтральный', hint: 'Максимально близко к оригиналу' },
  { value: 'formal', label: 'Официальный', hint: 'Документы, письма, госучреждения' },
  { value: 'literary', label: 'Литературный', hint: 'Статьи, проза, выразительный слог' },
  { value: 'conversational', label: 'Разговорный', hint: 'Живая повседневная речь' },
];

export const SAMPLE_PHRASES_BY_DIRECTION: Record<
  TranslationDirection,
  Array<{ label: string; text: string; style: TranslationStyle }>
> = {
  'ru-lv': [
    {
      label: 'Деловое письмо',
      style: 'formal',
      text: 'Уважаемые коллеги, просим рассмотреть наше предложение о сотрудничестве и направить ответ до конца текущей недели. В приложении вы найдёте проект договора и предварительную смету.',
    },
    {
      label: 'Повседневная речь',
      style: 'conversational',
      text: 'Извините, я немного опоздаю на встречу, потому что на мосту сейчас большая пробка. Давайте начнём через пятнадцать минут, хорошо?',
    },
    {
      label: 'Нюансы и стиль',
      style: 'literary',
      text: 'Несмотря на суровый балтийский ветер, в Старой Риге пахло свежей выпечкой и жареным миндалём. Казалось, что время здесь течёт совсем иначе.',
    },
  ],
  'lv-ru': [
    {
      label: 'Oficiālā vēstule',
      style: 'formal',
      text: 'Cienījamie kolēģi, lūdzam izskatīt mūsu sadarbības piedāvājumu un nosūtīt atbildi līdz šīs nedēļas beigām. Pielikumā pievienots līguma projekts un provizoriskā tāme.',
    },
    {
      label: 'Sarunvaloda',
      style: 'conversational',
      text: 'Atvainojiet, es nedaudz nokavēšu tikšanos, jo uz tilta šobrīd ir liels sastrēgums. Sāksim pēc piecpadsmit minūtēm, labi?',
    },
    {
      label: 'Debitīvs un nianses',
      style: 'literary',
      text: 'Mums šovakar jāpaspēj aiziet līdz jūrai, kamēr vēl nav satumsis. Lai gan vējš ir dzestrs, pastaiga gar krastu noteikti uzlabos garastāvokli.',
    },
  ],
  'ru-en': [
    {
      label: 'Деловое письмо',
      style: 'formal',
      text: 'Уважаемые коллеги, просим рассмотреть наше предложение о сотрудничестве и направить ответ до конца недели. В приложении вы найдёте проект соглашения.',
    },
    {
      label: 'Повседневная речь',
      style: 'conversational',
      text: 'Извини, я немного задерживаюсь на встречу — попал в пробку в центре. Давай созвонимся через десять минут, если тебе удобно.',
    },
    {
      label: 'Идиомы и стиль',
      style: 'literary',
      text: 'Несмотря на прохладный вечер, в старом квартале царила удивительно тёплая атмосфера, и нам совсем не хотелось расходиться по домам.',
    },
  ],
  'en-ru': [
    {
      label: 'Business email',
      style: 'formal',
      text: 'Dear colleagues, please find attached the revised proposal for our upcoming project. We would appreciate your feedback by the end of the week.',
    },
    {
      label: 'Phrasal verbs',
      style: 'conversational',
      text: 'Sorry I am running a bit late—traffic really held me up on the bridge. Could we push the meeting back by fifteen minutes?',
    },
    {
      label: 'Literary nuance',
      style: 'literary',
      text: 'Although the wind cut sharply across the harbor, the small bakery stayed warm and inviting, making it impossible not to linger.',
    },
  ],
};

export function getDirectionMeta(direction: TranslationDirection) {
  switch (direction) {
    case 'lv-ru':
      return {
        shortLabel: 'LV → RU',
        sourceLangCode: 'lv' as const,
        targetLangCode: 'ru' as const,
        sourceName: 'Латышский',
        sourceNameGen: 'латышского',
        sourceNameAcc: 'латышский',
        targetName: 'Русский',
        targetNameGen: 'русского',
        targetNameAcc: 'русский',
        sourceShort: 'LV',
        targetShort: 'RU',
        foreignLang: 'lv' as const,
        foreignNameAcc: 'латышский',
        foreignAdj: 'латышское',
      };
    case 'ru-en':
      return {
        shortLabel: 'RU → EN',
        sourceLangCode: 'ru' as const,
        targetLangCode: 'en' as const,
        sourceName: 'Русский',
        sourceNameGen: 'русского',
        sourceNameAcc: 'русский',
        targetName: 'Английский',
        targetNameGen: 'английского',
        targetNameAcc: 'английский',
        sourceShort: 'RU',
        targetShort: 'EN',
        foreignLang: 'en' as const,
        foreignNameAcc: 'английский',
        foreignAdj: 'английское',
      };
    case 'en-ru':
      return {
        shortLabel: 'EN → RU',
        sourceLangCode: 'en' as const,
        targetLangCode: 'ru' as const,
        sourceName: 'Английский',
        sourceNameGen: 'английского',
        sourceNameAcc: 'английский',
        targetName: 'Русский',
        targetNameGen: 'русского',
        targetNameAcc: 'русский',
        sourceShort: 'EN',
        targetShort: 'RU',
        foreignLang: 'en' as const,
        foreignNameAcc: 'английский',
        foreignAdj: 'английское',
      };
    case 'ru-lv':
    default:
      return {
        shortLabel: 'RU → LV',
        sourceLangCode: 'ru' as const,
        targetLangCode: 'lv' as const,
        sourceName: 'Русский',
        sourceNameGen: 'русского',
        sourceNameAcc: 'русский',
        targetName: 'Латышский',
        targetNameGen: 'латышского',
        targetNameAcc: 'латышский',
        sourceShort: 'RU',
        targetShort: 'LV',
        foreignLang: 'lv' as const,
        foreignNameAcc: 'латышский',
        foreignAdj: 'латышское',
      };
  }
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function formatTimeShort(timestamp: number): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportInterlinearCsv(
  interlinear: InterlinearSentence[],
  direction: TranslationDirection
): void {
  const meta = getDirectionMeta(direction);
  const includeLiteral = meta.targetLangCode !== 'ru';
  const escape = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
  const headers = [
    'Предложение',
    `Оригинал (${meta.sourceShort})`,
    ...(includeLiteral ? [`Дословно (${meta.targetShort})`] : []),
    `Перевод (${meta.targetShort})`,
    'Начальная форма',
    'Часть речи',
    'Грамматическая форма',
    'Пояснение',
    'Варианты / синонимы',
  ];
  const lines = [headers.map(escape).join(';')];
  interlinear.forEach((sentence, sIdx) => {
    sentence.tokens.forEach((tok) => {
      const row = [
        String(sIdx + 1),
        tok.source,
        ...(includeLiteral ? [tok.literalTarget] : []),
        tok.bestTarget,
        tok.baseForm || '',
        expandGrammarLabel(tok.partOfSpeech),
        expandGrammarLabel(tok.grammarForm),
        expandAbbreviations(tok.note),
        tok.alternatives || '',
      ];
      lines.push(row.map(escape).join(';'));
    });
  });
  downloadTextFile(
    `skaidri-podstrochnik-${direction}.csv`,
    '\uFEFF' + lines.join('\r\n'),
    'text/csv;charset=utf-8'
  );
}

export function buildComparisonReportText(
  data: TranslateResponse,
  activeTranslation: string,
  activeSourceName: string
): string {
  const dir = data.direction || 'ru-lv';
  const meta = getDirectionMeta(dir);
  const lines: string[] = [];
  lines.push(`Skaidri — Отчёт сравнения переводов (${meta.shortLabel})`);
  lines.push(`Дата: ${formatTimeShort(data.timestamp)}`);
  lines.push('');
  lines.push(`=== ОРИГИНАЛ (${meta.sourceName.toUpperCase()}) ===`);
  lines.push(data.sourceText);
  lines.push('');
  lines.push(`=== ВЫБРАННЫЙ ПЕРЕВОД (${activeSourceName}) ===`);
  lines.push(activeTranslation);
  lines.push('');

  if (data.analysis?.reasoning) {
    lines.push('=== ПОЧЕМУ ВЫБРАН ЭТОТ ВАРИАНТ ===');
    lines.push(expandAbbreviations(data.analysis.reasoning));
    lines.push('');
  }

  lines.push('=== ВСЕ ВАРИАНТЫ СЕРВИСОВ ===');
  for (const r of data.results) {
    const score = data.analysis?.scores.find((s) => s.id === r.id);
    if (r.status === 'ok') {
      lines.push(`\n[${r.name}]${score ? ` — Итого: ${score.overallScore}/100` : ''}`);
      lines.push(r.translation);
      if (score?.backTranslation) {
        lines.push(`Обратный перевод (${meta.sourceShort}): ${score.backTranslation}`);
      }
      if (score?.issues) {
        lines.push(`Замечания: ${expandAbbreviations(score.issues)}`);
      }
    } else {
      lines.push(`\n[${r.name}] — недоступен (${r.note || r.status})`);
    }
  }

  if (data.analysis && data.analysis.interlinear.length > 0) {
    const includeLiteral = meta.targetLangCode !== 'ru';
    lines.push('\n=== ПОДСТРОЧНЫЙ ПЕРЕВОД ===');
    data.analysis.interlinear.forEach((sent, idx) => {
      lines.push(`\n${idx + 1}. ${meta.sourceShort}: ${sent.sourceSentence}`);
      lines.push(`   ${meta.targetShort}: ${sent.targetSentence}`);
      if (
        includeLiteral &&
        sent.literalSentence &&
        sent.literalSentence.trim().toLowerCase() !== sent.targetSentence.trim().toLowerCase()
      ) {
        lines.push(`   Дословно: ${sent.literalSentence}`);
      }
    });
  }

  return lines.join('\n');
}
