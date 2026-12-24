/**
 * Expands Russian grammatical, linguistic, and stylistic abbreviations into
 * full Russian words without abbreviations or periods inside terms.
 *
 * Examples:
 *   "1. склонение, м. р., ед. ч." -> "1-е склонение, мужской род, единственное число"
 *   "буд. вр., 1 л., ед. ч., возвр." -> "будущее время, 1-е лицо, единственное число, возвратный"
 *   "локат., ед. ч., ж. р." -> "локативный падеж, единственное число, женский род"
 */

type ReplacementRule = [RegExp, string | ((match: string, ...groups: string[]) => string)];

function preserveCase(source: string, target: string): string {
  if (!source || !target) return target;
  const first = source[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return target[0].toUpperCase() + target.slice(1);
  }
  return target;
}

const PRE = '(?<![А-Яа-яЁёA-Za-z])';
const POST = '(?![А-Яа-яЁёA-Za-z])';

const RULES: ReplacementRule[] = [
  // Multi-word contextual phrases FIRST (proper Russian case inflection)
  [new RegExp(`${PRE}(и)\\s+т\\.\\s*д\\.?${POST}`, 'gi'), '$1 так далее'],
  [new RegExp(`${PRE}(и)\\s+т\\.\\s*п\\.?${POST}`, 'gi'), '$1 тому подобное'],
  [new RegExp(`${PRE}т\\.\\s*е\\.?${POST}`, 'gi'), (m) => preserveCase(m, 'то есть')],
  [new RegExp(`${PRE}в\\s+наст\\.\\s*(?:вр\\.|времени)${POST}`, 'gi'), (m) => preserveCase(m, 'в настоящем времени')],
  [new RegExp(`${PRE}в\\s+прош\\.\\s*(?:вр\\.|времени)${POST}`, 'gi'), (m) => preserveCase(m, 'в прошедшем времени')],
  [new RegExp(`${PRE}в\\s+буд\\.\\s*(?:вр\\.|времени)${POST}`, 'gi'), (m) => preserveCase(m, 'в будущем времени')],
  [new RegExp(`${PRE}(в)\\s+ед\\.\\s*(?:ч\\.?|числе)${POST}`, 'gi'), (m) => preserveCase(m, 'в единственном числе')],
  [new RegExp(`${PRE}(во)\\s+мн\\.\\s*(?:ч\\.?|числе)${POST}`, 'gi'), (m) => preserveCase(m, 'во множественном числе')],
  [new RegExp(`${PRE}(в)\\s+([123])(?:\\.|-?м)?\\s*(?:л\\.?|лице)${POST}`, 'gi'), (m, p, n) => preserveCase(m, `${p.toLowerCase()} ${n}-м лице`)],
  [new RegExp(`${PRE}(во)\\s+2(?:\\.|-?м)?\\s*(?:л\\.?|лице)${POST}`, 'gi'), (m) => preserveCase(m, 'во 2-м лице')],
  [new RegExp(`${PRE}(в)\\s+(\\d+)\\.\\s*склонени([ияе])${POST}`, 'gi'), (_m, p, n, end) => {
    const ending = end.toLowerCase();
    if (ending === 'и') return `${p} ${n}-м склонении`;
    if (ending === 'я') return `${p} ${n}-го склонения`;
    return `${p} ${n}-е склонение`;
  }],
  [new RegExp(`${PRE}(\\d+)\\.\\s*склонени(я)${POST}`, 'gi'), '$1-го склонения'],
  [new RegExp(`${PRE}(\\d+)\\.\\s*склонени(и)${POST}`, 'gi'), '$1-м склонении'],
  [new RegExp(`${PRE}(\\d+)\\.\\s*склонени(е)${POST}`, 'gi'), '$1-е склонение'],
  [new RegExp(`${PRE}(\\d+)\\.?\\s*скл\\.?${POST}`, 'gi'), '$1-е склонение'],
  [new RegExp(`${PRE}(\\d+)\\.\\s*спряжени(я)${POST}`, 'gi'), '$1-го спряжения'],
  [new RegExp(`${PRE}(\\d+)\\.\\s*спряжени(и)${POST}`, 'gi'), '$1-м спряжении'],
  [new RegExp(`${PRE}(\\d+)\\.\\s*спряжени(е)${POST}`, 'gi'), '$1-е спряжение'],
  [new RegExp(`${PRE}(\\d+)\\.?\\s*спр\\.?${POST}`, 'gi'), '$1-е спряжение'],
  [new RegExp(`${PRE}(\\d+)\\.\\s*лиц(о)${POST}`, 'gi'), '$1-е лицо'],
  [new RegExp(`${PRE}(\\d+)\\.\\s*лиц(а)${POST}`, 'gi'), '$1-го лица'],
  [new RegExp(`${PRE}(\\d+)\\.\\s*лиц(е)${POST}`, 'gi'), '$1-м лице'],
  [new RegExp(`${PRE}(\\d+)\\.?\\s*л\\.?(?=$|[\\s,;:)\\]])`, 'gi'), '$1-е лицо'],

  // Languages
  [new RegExp(`${PRE}латыш\\.\\s*яз\\.?${POST}`, 'gi'), (m) => preserveCase(m, 'латышский язык')],
  [new RegExp(`${PRE}рус\\.\\s*яз\\.?${POST}`, 'gi'), (m) => preserveCase(m, 'русский язык')],
  [new RegExp(`${PRE}англ\\.\\s*яз\\.?${POST}`, 'gi'), (m) => preserveCase(m, 'английский язык')],

  // Genders (must run before general `ср.`!)
  [new RegExp(`${PRE}м\\.\\s*р\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'мужской род')],
  [new RegExp(`${PRE}ж\\.\\s*р\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'женский род')],
  [new RegExp(`${PRE}ср\\.\\s*р\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'средний род')],
  [new RegExp(`${PRE}общ\\.\\s*р\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'общий род')],

  // Numbers
  [new RegExp(`${PRE}ед\\.\\s*ч\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'единственное число')],
  [new RegExp(`${PRE}мн\\.\\s*ч\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'множественное число')],
  [new RegExp(`${PRE}ед\\.\\s*числ([аоуе])${POST}`, 'gi'), (m, end) => preserveCase(m, `единственного числ${end}`.replace('единственного число', 'единственное число').replace('единственного числе', 'единственном числе').replace('единственного числу', 'единственному числу'))],
  [new RegExp(`${PRE}мн\\.\\s*числ([аоуе])${POST}`, 'gi'), (m, end) => preserveCase(m, `множественного числ${end}`.replace('множественного число', 'множественное число').replace('множественного числе', 'множественном числе').replace('множественного числу', 'множественному числу'))],

  // Cases with `п.`
  [new RegExp(`${PRE}им\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'именительный падеж')],
  [new RegExp(`${PRE}род\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'родительный падеж')],
  [new RegExp(`${PRE}дат\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'дательный падеж')],
  [new RegExp(`${PRE}вин\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'винительный падеж')],
  [new RegExp(`${PRE}(?:тв|твор)\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'творительный падеж')],
  [new RegExp(`${PRE}(?:пр|предл)\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'предложный падеж')],
  [new RegExp(`${PRE}(?:мест|местн)\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'местный падеж')],
  [new RegExp(`${PRE}зват\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'звательный падеж')],
  [new RegExp(`${PRE}лок\\.\\s*п\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'локативный падеж')],

  // Standalone dotted case abbreviations
  [new RegExp(`${PRE}(?:локат|лок)\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'локативный падеж')],
  [new RegExp(`${PRE}(?:номинат|ном)\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'именительный падеж')],
  [new RegExp(`${PRE}(?:генит|ген)\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'родительный падеж')],
  [new RegExp(`${PRE}(?:датив|дат)\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'дательный падеж')],
  [new RegExp(`${PRE}(?:акузат|аккузат|вин)\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'винительный падеж')],
  [new RegExp(`${PRE}(?:инструм|инстр|твор)\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'творительный падеж')],
  [new RegExp(`${PRE}(?:вокат|зват)\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'звательный падеж')],
  [new RegExp(`${PRE}им\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'именительный падеж')],
  [new RegExp(`${PRE}род\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'родительный падеж')],

  // Tenses & aspects
  [new RegExp(`${PRE}наст\\.\\s*вр\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'настоящее время')],
  [new RegExp(`${PRE}прош\\.\\s*вр\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'прошедшее время')],
  [new RegExp(`${PRE}буд\\.\\s*вр\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'будущее время')],
  [new RegExp(`${PRE}наст\\.\\s*времени${POST}`, 'gi'), (m) => preserveCase(m, 'настоящего времени')],
  [new RegExp(`${PRE}прош\\.\\s*времени${POST}`, 'gi'), (m) => preserveCase(m, 'прошедшего времени')],
  [new RegExp(`${PRE}буд\\.\\s*времени${POST}`, 'gi'), (m) => preserveCase(m, 'будущего времени')],
  [new RegExp(`${PRE}наст\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'настоящее время')],
  [new RegExp(`${PRE}прош\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'прошедшее время')],
  [new RegExp(`${PRE}буд\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'будущее время')],
  [new RegExp(`${PRE}несов\\.\\s*в\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'несовершенный вид')],
  [new RegExp(`${PRE}сов\\.\\s*в\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'совершенный вид')],
  [new RegExp(`${PRE}несов\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'несовершенный вид')],
  [new RegExp(`${PRE}сов\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'совершенный вид')],

  // Verb / adjective / pronoun grammar features
  [new RegExp(`${PRE}невозвр\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'невозвратный')],
  [new RegExp(`${PRE}возвр\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'возвратный')],
  [new RegExp(`${PRE}инф\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'инфинитив')],
  [new RegExp(`${PRE}изъяв\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'изъявительное')],
  [new RegExp(`${PRE}повел\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'повелительное')],
  [new RegExp(`${PRE}усл\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'условное')],
  [new RegExp(`${PRE}долж\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'долженствовательное')],
  [new RegExp(`${PRE}переск\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'пересказывательное')],
  [new RegExp(`${PRE}накл\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'наклонение')],
  [new RegExp(`${PRE}дееприч\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'деепричастие')],
  [new RegExp(`${PRE}прич\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'причастие')],
  [new RegExp(`${PRE}действ\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'действительный')],
  [new RegExp(`${PRE}страд\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'страдательный')],
  [new RegExp(`${PRE}неперех\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'непереходный')],
  [new RegExp(`${PRE}перех\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'переходный')],
  [new RegExp(`${PRE}безличн\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'безличный')],
  [new RegExp(`${PRE}неопред\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'неопределённый')],
  [new RegExp(`${PRE}опред\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'определённый')],
  [new RegExp(`${PRE}положит\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'положительная степень')],
  [new RegExp(`${PRE}сравн\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'сравнительная степень')],
  [new RegExp(`${PRE}превосх\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'превосходная степень')],
  [new RegExp(`${PRE}кратк\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'краткая форма')],
  [new RegExp(`${PRE}полн\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'полная форма')],
  [new RegExp(`${PRE}порядк\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'порядковое')],
  [new RegExp(`${PRE}колич\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'количественное')],
  [new RegExp(`${PRE}указ\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'указательное')],
  [new RegExp(`${PRE}притяж\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'притяжательное')],
  [new RegExp(`${PRE}личн\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'личное')],
  [new RegExp(`${PRE}относ\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'относительное')],
  [new RegExp(`${PRE}вопр\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'вопросительное')],
  [new RegExp(`${PRE}отриц\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'отрицательное')],
  [new RegExp(`${PRE}неодуш\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'неодушевлённое')],
  [new RegExp(`${PRE}одуш\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'одушевлённое')],
  [new RegExp(`${PRE}неизм\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'неизменяемое')],
  [new RegExp(`${PRE}нескл\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'несклоняемое')],
  [new RegExp(`${PRE}исключ\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'исключение')],
  [new RegExp(`${PRE}скл\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'склонение')],
  [new RegExp(`${PRE}спр\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'спряжение')],

  // Parts of speech
  [new RegExp(`${PRE}существ\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'существительное')],
  [new RegExp(`${PRE}сущ\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'существительное')],
  [new RegExp(`${PRE}прилаг\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'прилагательное')],
  [new RegExp(`${PRE}прил\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'прилагательное')],
  [new RegExp(`${PRE}глаг\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'глагол')],
  [new RegExp(`${PRE}гл\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'глагол')],
  [new RegExp(`${PRE}мест\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'местоимение')],
  [new RegExp(`${PRE}нареч\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'наречие')],
  [new RegExp(`${PRE}предл\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'предлог')],
  [new RegExp(`${PRE}числ\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'числительное')],
  [new RegExp(`${PRE}межд\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'междометие')],
  [new RegExp(`${PRE}част\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'частица')],
  [new RegExp(`${PRE}соч\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'сочинительный')],
  [new RegExp(`${PRE}подч\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'подчинительный')],
  [new RegExp(`${PRE}муж\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'мужской')],
  [new RegExp(`${PRE}жен\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'женский')],
  [new RegExp(`${PRE}сред\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'средний')],
  [new RegExp(`${PRE}единств\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'единственное')],
  [new RegExp(`${PRE}множ\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'множественное')],
  [new RegExp(`${PRE}именит\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'именительный')],
  [new RegExp(`${PRE}родит\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'родительный')],
  [new RegExp(`${PRE}дательн\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'дательный')],
  [new RegExp(`${PRE}винит\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'винительный')],
  [new RegExp(`${PRE}творит\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'творительный')],
  [new RegExp(`${PRE}предложн\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'предложный')],
  [new RegExp(`${PRE}склон\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'склонение')],
  [new RegExp(`${PRE}спряж\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'спряжение')],
  [new RegExp(`${PRE}наклонен\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'наклонение')],
  [new RegExp(`${PRE}оконч\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'окончание')],
  [new RegExp(`${PRE}прист\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'приставка')],
  [new RegExp(`${PRE}суфф\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'суффикс')],

  // Labels & register words
  [new RegExp(`${PRE}нач\\.\\s*ф\\.?(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'начальная форма')],
  [new RegExp(`${PRE}нач\\.\\s*форма${POST}`, 'gi'), (m) => preserveCase(m, 'начальная форма')],
  [new RegExp(`${PRE}нач\\.(?=\\s*:)`, 'gi'), (m) => preserveCase(m, 'начальная форма')],
  [new RegExp(`${PRE}вар\\.(?=\\s*:)`, 'gi'), (m) => preserveCase(m, 'варианты')],
  [new RegExp(`${PRE}прям\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'прямое значение')],
  [new RegExp(`${PRE}перен\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'переносное значение')],
  [new RegExp(`${PRE}разг\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'разговорное')],
  [new RegExp(`${PRE}делов\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'деловое')],
  [new RegExp(`${PRE}книжн\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'книжное')],
  [new RegExp(`${PRE}устар\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'устаревшее')],
  [new RegExp(`${PRE}офиц\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'официальное')],
  [new RegExp(`${PRE}(?:простореч|прост)\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'просторечное')],
  [new RegExp(`${PRE}нейтр\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'нейтральное')],
  [new RegExp(`${PRE}ирон\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'ироничное')],
  [new RegExp(`${PRE}досл\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'дословно')],
  [new RegExp(`${PRE}сокр\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'сокращение')],
  [new RegExp(`${PRE}напр\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'например')],
  [new RegExp(`${PRE}см\\.(?=\\s)`, 'gi'), (m) => preserveCase(m, 'смотрите')],
  [new RegExp(`${PRE}ср\\.(?=\\s+["«„'a-zA-Zāčēģīķļņšūž])`, 'gi'), (m) => preserveCase(m, 'сравните')],
  [new RegExp(`${PRE}естеств\\.(?=$|[\\s,;:)\\]/])`, 'gi'), (m) => preserveCase(m, 'естественность')],

  // Latin grammatical case codes occasionally emitted in Russian notes
  [/(?<![A-Za-zА-Яа-яЁё])nom\.(?![A-Za-zА-Яа-яЁё])/gi, 'именительный падеж'],
  [/(?<![A-Za-zА-Яа-яЁё])gen\.(?![A-Za-zА-Яа-яЁё])/gi, 'родительный падеж'],
  [/(?<![A-Za-zА-Яа-яЁё])dat\.(?![A-Za-zА-Яа-яЁё])/gi, 'дательный падеж'],
  [/(?<![A-Za-zА-Яа-яЁё])acc\.(?![A-Za-zА-Яа-яЁё])/gi, 'винительный падеж'],
  [/(?<![A-Za-zА-Яа-яЁё])loc\.(?![A-Za-zА-Яа-яЁё])/gi, 'локативный падеж'],
  [/(?<![A-Za-zА-Яа-яЁё])voc\.(?![A-Za-zА-Яа-яЁё])/gi, 'звательный падеж'],
  [/(?<![A-Za-zА-Яа-яЁё])instr\.(?![A-Za-zА-Яа-яЁё])/gi, 'творительный падеж'],
];

/**
 * Expands abbreviations inside prose explanations while preserving normal
 * sentence punctuation and foreign text.
 */
export function expandAbbreviations(text?: string | null): string {
  if (!text) return '';
  let result = text;
  for (const [pattern, replacement] of RULES) {
    result = result.replace(pattern, replacement as never);
  }
  // Normalize accidental double spaces or double dots created by replacements
  result = result
    .replace(/\.{2}(?!\.)/g, '.')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+,/g, ',')
    .trim();
  return result;
}

/**
 * Same as expandAbbreviations, plus strips a trailing single period for
 * compact grammatical tags / labels (e.g. grammarForm, partOfSpeech, register).
 */
export function expandGrammarLabel(text?: string | null): string {
  const expanded = expandAbbreviations(text);
  // Remove a trailing single period (not ellipsis "...")
  return expanded.replace(/(?<!\.)\.$/, '').trim();
}
