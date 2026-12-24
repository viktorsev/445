import type { FC } from 'react';
import type { SentenceConstructionAnalysis } from '../types/translator';
import { expandAbbreviations, expandGrammarLabel } from '../utils/expandAbbreviations';
import { LatvianInteractiveText } from './LatvianInteractiveText';

interface SentenceConstructionBlockProps {
  construction: SentenceConstructionAnalysis;
  foreignLang: 'lv' | 'en';
  foreignContext: string;
  compact?: boolean;
}

export const SentenceConstructionBlock: FC<SentenceConstructionBlockProps> = ({
  construction,
  foreignLang,
  foreignContext,
  compact = false,
}) => {
  const isLatvian = foreignLang === 'lv';
  const headingTitle = isLatvian
    ? 'Как строится это латышское предложение'
    : 'Как строится это английское предложение';
  const comparisonLabel = isLatvian
    ? 'Сравнение с русским предложением (RU ⇄ LV)'
    : 'Сравнение с русским предложением (RU ⇄ EN)';

  return (
    <section className="space-y-6 pt-5 border-t-2 border-[#2D604D]">
      {/* Section Header */}
      <div className="space-y-2">
        <h3 className="text-[24px] sm:text-[26px] font-bold text-[#FFFFFF] tracking-tight">
          {headingTitle}
        </h3>
        {construction.sentenceType && (
          <p className="text-[19px] sm:text-[20px] text-[#BBD4C9] leading-relaxed">
            <span className="font-semibold text-[#6EE7B7]">Тип конструкции: </span>
            {expandGrammarLabel(construction.sentenceType)}
          </p>
        )}
      </div>

      {/* Formula / Structural Blueprint */}
      {construction.formula && (
        <div className="bg-[#081A14] border-l-4 border-[#6EE7B7] rounded-r-lg px-5 py-4 space-y-1.5">
          <div className="text-[15px] font-bold text-[#6EE7B7] uppercase tracking-wider">
            Формула построения
          </div>
          <p className="font-serif text-[23px] sm:text-[25px] font-semibold text-[#FFFFFF] leading-relaxed">
            <LatvianInteractiveText
              text={expandAbbreviations(construction.formula)}
              context={foreignContext}
              lang={foreignLang}
            />
          </p>
        </div>
      )}

      {/* Word Order Rule */}
      {construction.wordOrderRule && (
        <div className="space-y-1.5">
          <h4 className="text-[20px] font-bold text-[#FFFFFF]">
            Порядок слов и логика фразы
          </h4>
          <p className="text-[20px] text-[#D7EAE1] leading-relaxed">
            {expandAbbreviations(construction.wordOrderRule)}
          </p>
        </div>
      )}

      {/* Syntactic Roles Table (Члены предложения) */}
      {construction.roles && construction.roles.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-[20px] font-bold text-[#FFFFFF]">
            Члены предложения ({isLatvian ? 'вопросы на латышском и русском' : 'вопросы и грамматика'})
          </h4>
          <div className="overflow-x-auto border border-[#2D604D] rounded-lg">
            {(() => {
              const hasWordRu = construction.roles.some((r) => Boolean(r.wordRu?.trim()));
              return (
                <table className="w-full text-left border-collapse font-sans">
                  <thead>
                    <tr className="bg-[#0D281F] border-b border-[#2D604D] text-[14px] font-bold text-[#FFFFFF]">
                      <th className="py-3 px-4 min-w-[150px]">Член предложения</th>
                      <th className="py-3 px-4 min-w-[130px]">Вопрос</th>
                      <th className="py-3 px-4 min-w-[150px]">
                        Фрагмент ({isLatvian ? 'LV' : 'EN'})
                      </th>
                      {hasWordRu && (
                        <th className="py-3 px-4 min-w-[140px]">На русском</th>
                      )}
                      <th className="py-3 px-4 min-w-[240px]">Падеж / форма и окончание</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F4A3B] text-[15.5px] leading-relaxed">
                    {construction.roles.map((r, idx) => (
                      <tr key={idx} className="hover:bg-[#153B2D] align-top">
                        <td className="py-3 px-4 font-semibold text-[#6EE7B7] break-words">
                          {expandGrammarLabel(r.role)}
                        </td>
                        <td className="py-3 px-4 text-[#BBD4C9] break-words">
                          {r.question}
                        </td>
                        <td className="py-3 px-4 text-[16.5px] font-semibold text-[#FFFFFF] break-words">
                          <LatvianInteractiveText
                            text={r.word}
                            context={foreignContext}
                            lang={foreignLang}
                          />
                        </td>
                        {hasWordRu && (
                          <td className="py-3 px-4 text-[16px] text-[#EAF5EF] break-words">
                            {r.wordRu ? expandAbbreviations(r.wordRu) : '—'}
                          </td>
                        )}
                        <td className="py-3 px-4 text-[#D7EAE1] leading-relaxed break-words">
                          {expandGrammarLabel(r.grammar)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            })()}
          </div>
        </div>
      )}

      {/* Step-by-Step Assembly */}
      {construction.steps && construction.steps.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-[20px] font-bold text-[#FFFFFF]">
            Пошаговая сборка предложения
          </h4>
          <ol className="divide-y divide-[#1F4A3B] border-t border-b border-[#2D604D]">
            {construction.steps.map((s, idx) => (
              <li
                key={idx}
                className={`grid grid-cols-1 ${
                  compact ? 'gap-2.5 py-4' : 'md:grid-cols-12 gap-4 py-5'
                } items-start`}
              >
                <div className={`${compact ? '' : 'md:col-span-5'} flex items-start gap-3`}>
                  <span className="font-mono text-[16px] font-bold text-[#0B221A] bg-[#6EE7B7] rounded-md w-8 h-8 flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    {s.step || idx + 1}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="text-[20px] font-bold text-[#FFFFFF] leading-snug">
                      {expandGrammarLabel(s.title)}
                    </div>
                    {s.fragment && (
                      <div className="space-y-0.5">
                        <div className="font-serif text-[23px] font-semibold text-[#6EE7B7] leading-snug">
                          <LatvianInteractiveText
                            text={s.fragment}
                            context={foreignContext}
                            lang={foreignLang}
                          />
                        </div>
                        {s.fragmentRu && (
                          <div className="text-[17.5px] text-[#EAF5EF] leading-snug">
                            <span className="text-[#93B3A5] font-medium">на русском: </span>
                            {expandAbbreviations(s.fragmentRu)}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <p
                  className={`${
                    compact ? 'pl-11' : 'md:col-span-7'
                  } text-[20px] text-[#D7EAE1] leading-relaxed`}
                >
                  {expandAbbreviations(s.rule)}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* RU vs LV/EN Comparison */}
      {construction.ruVsLvComparison && (
        <div className="bg-[#0D281F] border border-[#2D604D] rounded-lg px-5 py-4 space-y-1.5">
          <h4 className="text-[20px] font-bold text-[#FFFFFF]">
            {comparisonLabel}
          </h4>
          <p className="text-[20px] text-[#D7EAE1] leading-relaxed">
            {expandAbbreviations(construction.ruVsLvComparison)}
          </p>
        </div>
      )}

      {/* Concrete Reusable Rules */}
      {construction.grammarRules && construction.grammarRules.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-[20px] font-bold text-[#FFFFFF]">
            Правила из этого предложения, которые стоит запомнить
          </h4>
          <ul className="divide-y divide-[#1F4A3B] border border-[#2D604D] rounded-lg bg-[#0B221A] overflow-hidden">
            {construction.grammarRules.map((item, idx) => {
              const isObj = typeof item === 'object' && item !== null;
              const ruleText = isObj ? item.rule : item;
              const exampleText = isObj ? item.example : '';
              const exampleRu = isObj ? item.exampleRu : '';
              return (
                <li key={idx} className="p-4 sm:p-5 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <span className="font-mono text-[14px] font-bold text-[#6EE7B7] bg-[#184534] border border-[#2D604D] rounded-md w-7 h-7 flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      {idx + 1}
                    </span>
                    <p className="text-[19px] sm:text-[20px] text-[#EAF5EF] leading-relaxed">
                      <LatvianInteractiveText
                        text={expandAbbreviations(ruleText)}
                        context={foreignContext}
                        lang={foreignLang}
                      />
                    </p>
                  </div>
                  {exampleText && (
                    <div className="ml-10 bg-[#081A14] border-l-4 border-[#6EE7B7] rounded-r-md px-4 py-2.5 text-[18px] leading-relaxed flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="text-[15px] font-semibold text-[#93B3A5]">
                        Пример из предложения:
                      </span>
                      <span className="font-serif text-[21px] font-semibold text-[#6EE7B7]">
                        <LatvianInteractiveText
                          text={exampleText}
                          context={foreignContext}
                          lang={foreignLang}
                        />
                      </span>
                      {exampleRu && (
                        <span className="text-[18px] text-[#D7EAE1]">
                          — {expandAbbreviations(exampleRu)}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Reusable Practice Template */}
      {construction.practiceTemplate && construction.practiceTemplate.trim() !== '' && (
        <div className="bg-[#184534] border border-[#488970] rounded-lg px-5 py-4 space-y-1.5">
          <div className="text-[15px] font-bold text-[#6EE7B7]">
            Шаблон для самостоятельного построения фразы
          </div>
          <p className="font-serif text-[23px] font-semibold text-[#FFFFFF] leading-relaxed">
            <LatvianInteractiveText
              text={construction.practiceTemplate}
              context={foreignContext}
              lang={foreignLang}
            />
          </p>
          {construction.practiceTemplateRu && construction.practiceTemplateRu.trim() !== '' && (
            <p className="text-[18px] text-[#EAF5EF] leading-relaxed">
              <span className="text-[#BBD4C9] font-semibold">На русском: </span>
              {expandAbbreviations(construction.practiceTemplateRu)}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
