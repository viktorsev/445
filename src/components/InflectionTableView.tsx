import { useState, type FC } from 'react';
import { Loader2 } from 'lucide-react';
import { expandAbbreviations, expandGrammarLabel } from '../utils/expandAbbreviations';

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

interface InflectionTableViewProps {
  loading: boolean;
  error: string | null;
  data: WordInflectionResult | null;
  onRetry?: () => void;
}

const CaseTable: FC<{ rows: CaseRow[]; lang: 'lv' | 'en' }> = ({ rows, lang }) => {
  if (!rows.length) return null;
  return (
    <div className="overflow-x-auto border border-[#2D604D] rounded-xl bg-[#0B221A]">
      <table className="w-full text-left border-collapse font-sans">
        <thead>
          <tr className="bg-[#081A14] border-b border-[#2D604D] text-[14px] font-bold text-[#FFFFFF]">
            <th className="py-3 px-3.5 min-w-[150px]">{lang === 'lv' ? 'Падеж' : 'Форма и роль'}</th>
            <th className="py-3 px-3.5 min-w-[120px]">Вопрос</th>
            <th className="py-3 px-3.5 min-w-[130px]">Единственное число</th>
            <th className="py-3 px-3.5 min-w-[130px]">Множественное число</th>
            <th className="py-3 px-3.5 min-w-[130px]">Перевод</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#1F4A3B] text-[15.5px] leading-relaxed">
          {rows.map((row, idx) => (
            <tr key={idx} className="hover:bg-[#153B2D] align-top">
              <td className="py-3 px-3.5 font-semibold text-[#6EE7B7] break-words">
                {expandGrammarLabel(row.caseName)}
              </td>
              <td className="py-3 px-3.5 text-[#BBD4C9] break-words">
                {expandAbbreviations(row.question)}
              </td>
              <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                {row.singular || '—'}
              </td>
              <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                {row.plural || '—'}
              </td>
              <td className="py-3 px-3.5 text-[#D7EAE1] break-words">
                {expandAbbreviations(row.translationNote) || '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const InflectionTableView: FC<InflectionTableViewProps> = ({
  loading,
  error,
  data,
  onRetry,
}) => {
  const [adjGender, setAdjGender] = useState<'masc' | 'fem'>('masc');
  const [adjDefiniteness, setAdjDefiniteness] = useState<'indef' | 'def'>('indef');
  const [verbSection, setVerbSection] = useState<'tenses' | 'other'>('tenses');

  if (loading) {
    return (
      <div className="flex items-center gap-3 py-8 text-[18px] font-medium text-[#BBD4C9]">
        <Loader2 className="w-5 h-5 animate-spin text-[#6EE7B7]" />
        <span>Составляем полную таблицу форм…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-4 space-y-3">
        <p className="text-[17px] text-[#FCA5A5] leading-relaxed">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 text-sm font-semibold text-[#FFFFFF] bg-[#1B8A5A] hover:bg-[#22A36B] rounded-lg transition-colors"
          >
            Попробовать снова
          </button>
        )}
      </div>
    );
  }

  if (!data) return null;

  const activeAdjRows: CaseRow[] = (() => {
    const p = data.adjectiveParadigms;
    if (!p) return [];
    if (adjGender === 'masc' && adjDefiniteness === 'indef') return p.masculineIndefinite;
    if (adjGender === 'fem' && adjDefiniteness === 'indef') return p.feminineIndefinite;
    if (adjGender === 'masc' && adjDefiniteness === 'def') return p.masculineDefinite;
    return p.feminineDefinite;
  })();

  const hasLatvianAdjParadigms =
    data.kind === 'adjective' &&
    Boolean(
      data.adjectiveParadigms &&
        (data.adjectiveParadigms.feminineIndefinite.length > 0 ||
          data.adjectiveParadigms.masculineDefinite.length > 0)
    );

  return (
    <div className="space-y-4">
      {/* Header Summary */}
      <div className="bg-[#081A14] border-l-4 border-[#6EE7B7] rounded-r-lg px-4 py-3.5 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="font-serif text-[23px] font-bold text-[#FFFFFF]">
            {data.baseForm}
          </span>
          {data.summaryLabel && (
            <span className="text-[15.5px] font-semibold text-[#6EE7B7]">
              {expandGrammarLabel(data.summaryLabel)}
            </span>
          )}
        </div>
        {data.grammarTip && (
          <p className="text-[16px] text-[#D7EAE1] leading-relaxed">
            {expandAbbreviations(data.grammarTip)}
          </p>
        )}
      </div>

      {/* NOUN TABLE */}
      {data.kind === 'noun' && data.nounCases && data.nounCases.length > 0 && (
        <CaseTable rows={data.nounCases} lang={data.lang} />
      )}

      {/* ADJECTIVE TABLES */}
      {data.kind === 'adjective' && data.adjectiveParadigms && (
        <div className="space-y-4">
          {hasLatvianAdjParadigms && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 p-1 bg-[#081A14] border border-[#2D604D] rounded-lg">
                <button
                  type="button"
                  onClick={() => setAdjGender('masc')}
                  className={`px-3 py-1.5 text-[14.5px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    adjGender === 'masc'
                      ? 'bg-[#184534] text-[#6EE7B7]'
                      : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
                  }`}
                >
                  Мужской род
                </button>
                <button
                  type="button"
                  onClick={() => setAdjGender('fem')}
                  className={`px-3 py-1.5 text-[14.5px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    adjGender === 'fem'
                      ? 'bg-[#184534] text-[#6EE7B7]'
                      : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
                  }`}
                >
                  Женский род
                </button>
              </div>

              <div className="inline-flex items-center gap-0.5 p-1 bg-[#081A14] border border-[#2D604D] rounded-lg">
                <button
                  type="button"
                  onClick={() => setAdjDefiniteness('indef')}
                  className={`px-3 py-1.5 text-[14.5px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    adjDefiniteness === 'indef'
                      ? 'bg-[#184534] text-[#FFFFFF]'
                      : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
                  }`}
                >
                  Неопределённая форма
                </button>
                <button
                  type="button"
                  onClick={() => setAdjDefiniteness('def')}
                  className={`px-3 py-1.5 text-[14.5px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    adjDefiniteness === 'def'
                      ? 'bg-[#184534] text-[#FFFFFF]'
                      : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
                  }`}
                >
                  Определённая форма
                </button>
              </div>
            </div>
          )}

          {activeAdjRows.length > 0 && <CaseTable rows={activeAdjRows} lang={data.lang} />}

          {data.adjectiveParadigms.comparisonDegrees.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[15px] font-bold text-[#6EE7B7]">
                Степени сравнения
              </div>
              <div className="overflow-x-auto border border-[#2D604D] rounded-xl bg-[#0B221A]">
                <table className="w-full text-left border-collapse font-sans">
                  <thead>
                    <tr className="bg-[#081A14] border-b border-[#2D604D] text-[14px] font-bold text-[#FFFFFF]">
                      <th className="py-3 px-3.5 min-w-[170px]">Степень</th>
                      <th className="py-3 px-3.5 min-w-[130px]">
                        {data.lang === 'lv' ? 'Мужской род' : 'Форма'}
                      </th>
                      {data.lang === 'lv' && (
                        <th className="py-3 px-3.5 min-w-[130px]">Женский род</th>
                      )}
                      <th className="py-3 px-3.5 min-w-[150px]">Перевод</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F4A3B] text-[15.5px] leading-relaxed">
                    {data.adjectiveParadigms.comparisonDegrees.map((deg, idx) => (
                      <tr key={idx} className="hover:bg-[#153B2D] align-top">
                        <td className="py-3 px-3.5 font-semibold text-[#6EE7B7] break-words">
                          {expandGrammarLabel(deg.degree)}
                        </td>
                        <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                          {deg.masculine || '—'}
                        </td>
                        {data.lang === 'lv' && (
                          <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                            {deg.feminine || '—'}
                          </td>
                        )}
                        <td className="py-3 px-3.5 text-[#D7EAE1] break-words">
                          {expandAbbreviations(deg.meaning) || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VERB TABLES */}
      {data.kind === 'verb' && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-0.5 p-1 bg-[#081A14] border border-[#2D604D] rounded-lg">
            <button
              type="button"
              onClick={() => setVerbSection('tenses')}
              className={`px-3.5 py-1.5 text-[14.5px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                verbSection === 'tenses'
                  ? 'bg-[#184534] text-[#6EE7B7]'
                  : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
              }`}
            >
              Настоящее, прошедшее и будущее время
            </button>
            <button
              type="button"
              onClick={() => setVerbSection('other')}
              className={`px-3.5 py-1.5 text-[14.5px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                verbSection === 'other'
                  ? 'bg-[#184534] text-[#6EE7B7]'
                  : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
              }`}
            >
              Наклонения и особые формы
            </button>
          </div>

          {verbSection === 'tenses' && data.verbTenses && data.verbTenses.length > 0 && (
            <div className="overflow-x-auto border border-[#2D604D] rounded-xl bg-[#0B221A]">
              <table className="w-full text-left border-collapse font-sans">
                <thead>
                  <tr className="bg-[#081A14] border-b border-[#2D604D] text-[14px] font-bold text-[#FFFFFF]">
                    <th className="py-3 px-3.5 min-w-[160px]">Лицо и местоимение</th>
                    <th className="py-3 px-3.5 min-w-[140px]">Настоящее время</th>
                    <th className="py-3 px-3.5 min-w-[140px]">Прошедшее время</th>
                    <th className="py-3 px-3.5 min-w-[140px]">Будущее время</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F4A3B] text-[15.5px] leading-relaxed">
                  {data.verbTenses.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#153B2D] align-top">
                      <td className="py-3 px-3.5 font-semibold text-[#6EE7B7] break-words">
                        {expandAbbreviations(row.person)}
                      </td>
                      <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                        {row.present || '—'}
                      </td>
                      <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                        {row.past || '—'}
                      </td>
                      <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                        {row.future || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {verbSection === 'other' && data.verbOtherForms && data.verbOtherForms.length > 0 && (
            <div className="overflow-x-auto border border-[#2D604D] rounded-xl bg-[#0B221A]">
              <table className="w-full text-left border-collapse font-sans">
                <thead>
                  <tr className="bg-[#081A14] border-b border-[#2D604D] text-[14px] font-bold text-[#FFFFFF]">
                    <th className="py-3 px-3.5 min-w-[200px]">Форма или наклонение</th>
                    <th className="py-3 px-3.5 min-w-[160px]">Форма слова</th>
                    <th className="py-3 px-3.5 min-w-[180px]">Перевод и пояснение</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F4A3B] text-[15.5px] leading-relaxed">
                  {data.verbOtherForms.map((item, idx) => (
                    <tr key={idx} className="hover:bg-[#153B2D] align-top">
                      <td className="py-3 px-3.5 font-semibold text-[#6EE7B7] break-words">
                        {expandGrammarLabel(item.formName)}
                      </td>
                      <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                        {item.value || '—'}
                      </td>
                      <td className="py-3 px-3.5 text-[#D7EAE1] break-words">
                        {expandAbbreviations(item.meaningRu) || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
