import { useState, type FC } from 'react';
import { Download, Copy, Check, RefreshCw, Loader2 } from 'lucide-react';
import type { InterlinearSentence, InterlinearToken, TranslationDirection } from '../types/translator';
import { exportInterlinearCsv, getDirectionMeta } from '../constants/engines';
import { expandAbbreviations, expandGrammarLabel } from '../utils/expandAbbreviations';
import { LatvianInteractiveText } from './LatvianInteractiveText';
import { SentenceConstructionBlock } from './SentenceConstructionBlock';

interface InterlinearPanelProps {
  direction: TranslationDirection;
  interlinear: InterlinearSentence[];
  winnerName?: string;
  onRefreshAnalysis?: () => Promise<void>;
  isRefreshing?: boolean;
}

export const InterlinearPanel: FC<InterlinearPanelProps> = ({
  direction,
  interlinear,
  winnerName,
  onRefreshAnalysis,
  isRefreshing,
}) => {
  const [viewMode, setViewMode] = useState<'aligned' | 'construction' | 'detailed' | 'table'>('aligned');
  const [showNotes, setShowNotes] = useState(true);
  const [copied, setCopied] = useState(false);
  const [selectedTokenBySentence, setSelectedTokenBySentence] = useState<Record<number, number>>({});

  const dirMeta = getDirectionMeta(direction);
  const foreignLang = dirMeta.foreignLang;
  const isTargetForeign = dirMeta.targetLangCode !== 'ru';
  const isSourceForeign = dirMeta.sourceLangCode !== 'ru';

  const getForeignContext = (s: InterlinearSentence) =>
    isTargetForeign ? s.targetSentence : s.sourceSentence;

  const renderTargetText = (text: string, context: string, className?: string) =>
    isTargetForeign && text ? (
      <LatvianInteractiveText text={text} context={context} lang={foreignLang} className={className} />
    ) : (
      <span className={className}>{text}</span>
    );

  const renderSourceText = (text: string, context: string, className?: string) =>
    isSourceForeign && text ? (
      <LatvianInteractiveText text={text} context={context} lang={foreignLang} className={className} />
    ) : (
      <span className={className}>{text}</span>
    );

  const hasDeepDetails = interlinear.some(
    (s) =>
      Boolean(s.sentenceConstruction?.steps?.length) &&
      Boolean(s.sentenceConstruction?.roles?.length) &&
      Boolean(s.sentenceConstruction?.roles?.some((r) => Boolean(r.wordRu?.trim()))) &&
      Boolean(
        s.sentenceConstruction?.grammarRules?.some(
          (g) => typeof g === 'object' && g !== null && Boolean(g.example?.trim())
        )
      )
  );

  const isSameText = (a?: string, b?: string) =>
    (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

  const shouldShowLiteralToken = (tok: InterlinearToken) =>
    isTargetForeign && Boolean(tok.literalTarget?.trim()) && !isSameText(tok.literalTarget, tok.bestTarget);

  const shouldShowLiteralSentence = (s: InterlinearSentence) =>
    isTargetForeign && Boolean(s.literalSentence?.trim()) && !isSameText(s.literalSentence, s.targetSentence);

  const handleCopyDetailed = async () => {
    const lines: string[] = [];
    interlinear.forEach((s, idx) => {
      lines.push(`${idx + 1}. ${dirMeta.sourceShort}: ${s.sourceSentence}`);
      lines.push(`   ${dirMeta.targetShort}: ${s.targetSentence}`);
      if (shouldShowLiteralSentence(s)) {
        lines.push(`   Дословно: ${s.literalSentence}`);
      }
      if (s.syntaxNote) {
        lines.push(`   Структура: ${expandAbbreviations(s.syntaxNote)}`);
      }
      if (s.sentenceConstruction) {
        const sc = s.sentenceConstruction;
        lines.push('   Построение предложения:');
        if (sc.sentenceType) lines.push(`     Тип: ${expandGrammarLabel(sc.sentenceType)}`);
        if (sc.formula) lines.push(`     Формула: ${expandAbbreviations(sc.formula)}`);
        if (sc.wordOrderRule) lines.push(`     Порядок слов: ${expandAbbreviations(sc.wordOrderRule)}`);
        if (sc.roles?.length) {
          lines.push('     Члены предложения:');
          sc.roles.forEach((r) => {
            const ru = r.wordRu ? ` (на русском: ${expandAbbreviations(r.wordRu)})` : '';
            lines.push(`       • ${expandGrammarLabel(r.role)} (${r.question}): ${r.word}${ru} — ${expandGrammarLabel(r.grammar)}`);
          });
        }
        if (sc.steps?.length) {
          lines.push('     Пошаговая сборка:');
          sc.steps.forEach((st) => {
            const ru = st.fragmentRu ? ` — ${expandAbbreviations(st.fragmentRu)}` : '';
            lines.push(`       ${st.step}. ${expandGrammarLabel(st.title)} [${st.fragment}${ru}]: ${expandAbbreviations(st.rule)}`);
          });
        }
        if (sc.ruVsLvComparison) lines.push(`     Сравнение с русским языком: ${expandAbbreviations(sc.ruVsLvComparison)}`);
        if (sc.grammarRules?.length) {
          lines.push('     Правила:');
          sc.grammarRules.forEach((item) => {
            if (typeof item === 'string') {
              lines.push(`       • ${expandAbbreviations(item)}`);
            } else {
              const ex = item.example
                ? ` | Пример из предложения: ${item.example}${item.exampleRu ? ` — ${expandAbbreviations(item.exampleRu)}` : ''}`
                : '';
              lines.push(`       • ${expandAbbreviations(item.rule)}${ex}`);
            }
          });
        }
        if (sc.practiceTemplate) {
          const ruTmpl = sc.practiceTemplateRu ? ` (на русском: ${expandAbbreviations(sc.practiceTemplateRu)})` : '';
          lines.push(`     Шаблон: ${sc.practiceTemplate}${ruTmpl}`);
        }
      }
      if (s.keyPhrases && s.keyPhrases.length > 0) {
        lines.push('   Ключевые обороты:');
        s.keyPhrases.forEach((kp) => {
          lines.push(`     • ${kp.phrase} — ${expandAbbreviations(kp.meaning)}. ${expandAbbreviations(kp.explanation)}`);
        });
      }
      lines.push('   Разбор по словам:');
      s.tokens.forEach((tok) => {
        const meta = [expandGrammarLabel(tok.partOfSpeech), expandGrammarLabel(tok.grammarForm)].filter(Boolean).join(', ');
        const lemma = tok.baseForm ? ` (начальная форма: ${tok.baseForm})` : '';
        const alt = tok.alternatives ? ` | Варианты: ${tok.alternatives}` : '';
        const lit = shouldShowLiteralToken(tok) ? ` [дословно: ${tok.literalTarget}]` : '';
        lines.push(
          `     - ${tok.source} → ${tok.bestTarget}${lit}${lemma}${meta ? ` — ${meta}` : ''}. ${expandAbbreviations(tok.note)}${alt}`
        );
      });
      lines.push('');
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n').trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (interlinear.length === 0) {
    return (
      <section className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl p-10 text-center">
        <h2 className="text-xl font-bold text-[#FFFFFF]">Подстрочный перевод появится здесь</h2>
        <p className="mt-2.5 text-base text-[#BBD4C9] max-w-lg mx-auto leading-relaxed">
          После перевода мы разберём текст по предложениям и словам: покажем оригинал, дословное соответствие, начальную форму, часть речи, падеж/время, синтаксическую структуру и устойчивые обороты.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls on dark green page */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#FFFFFF] tracking-tight">
            Подстрочный перевод и разбор текста
          </h2>
          <p className="mt-1 text-sm text-[#BBD4C9] flex flex-wrap items-center gap-x-2">
            <span className="font-semibold text-[#6EE7B7]">{dirMeta.shortLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Предложений разобрано: {interlinear.length}</span>
            {winnerName && (
              <>
                <span aria-hidden="true">·</span>
                <span>Построен по варианту «{winnerName}»</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-[#081A14] border border-[#2D604D] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('aligned')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'aligned'
                  ? 'bg-[#184534] text-[#FFFFFF]'
                  : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
              }`}
            >
              Подстрочник
            </button>
            <button
              type="button"
              onClick={() => setViewMode('construction')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'construction'
                  ? 'bg-[#184534] text-[#6EE7B7]'
                  : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
              }`}
            >
              Разбор построения
            </button>
            <button
              type="button"
              onClick={() => setViewMode('detailed')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'detailed'
                  ? 'bg-[#184534] text-[#FFFFFF]'
                  : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
              }`}
            >
              По словам
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-[#184534] text-[#FFFFFF]'
                  : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
              }`}
            >
              Таблица
            </button>
          </div>

          {viewMode === 'aligned' && (
            <button
              type="button"
              onClick={() => setShowNotes((prev) => !prev)}
              className={`px-3.5 py-2 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                showNotes
                  ? 'bg-[#184534] border-[#6EE7B7] text-[#6EE7B7]'
                  : 'bg-[#113025] border-[#488970] text-[#BBD4C9] hover:text-[#FFFFFF]'
              }`}
            >
              {showNotes ? 'Скрыть пометы' : 'Показать пометы'}
            </button>
          )}

          {!hasDeepDetails && onRefreshAnalysis && (
            <button
              type="button"
              onClick={() => void onRefreshAnalysis()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#FFFFFF] bg-[#1B8A5A] hover:bg-[#22A36B] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {isRefreshing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>Разбор построения</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyDetailed()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#113025] border border-[#488970] hover:border-[#6EE7B7] rounded-lg transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-[#6EE7B7]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Скопировано' : 'Копировать разбор'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportInterlinearCsv(interlinear, direction)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#113025] border border-[#488970] hover:border-[#6EE7B7] rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Скачать CSV</span>
          </button>
        </div>
      </div>

      {/* Legend */}
      {viewMode === 'aligned' && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[17px] text-[#BBD4C9]">
          <span className="font-semibold text-[#FFFFFF]">В каждом блоке:</span>
          <span>1. Оригинал ({dirMeta.sourceShort})</span>
          <span aria-hidden="true">·</span>
          {isTargetForeign ? (
            <>
              <span>2. Дословно ({dirMeta.targetShort})</span>
              <span aria-hidden="true">·</span>
              <span className="font-bold text-[#FFFFFF]">3. Итоговый перевод ({dirMeta.targetShort})</span>
            </>
          ) : (
            <span className="font-bold text-[#FFFFFF]">2. Перевод ({dirMeta.targetShort})</span>
          )}
          <span aria-hidden="true">·</span>
          <span className="text-[#6EE7B7]">Наведите на {dirMeta.foreignAdj} слово для словаря</span>
        </div>
      )}

      {/* VIEW 1: Aligned Interactive Podstrochnik */}
      {viewMode === 'aligned' && (
        <div className="space-y-6">
          {interlinear.map((sentence, sIdx) => {
            const activeTokIdx = selectedTokenBySentence[sIdx] ?? 0;
            const activeTok: InterlinearToken | undefined = sentence.tokens[activeTokIdx];
            const foreignCtx = getForeignContext(sentence);

            return (
              <article
                key={sIdx}
                className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl p-6 sm:p-7 space-y-6"
              >
                {/* Source vs Final Sentence */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pb-4 border-b border-[#2D604D]">
                  <div>
                    <div className="text-[15px] font-semibold text-[#93B3A5] mb-1.5 tabular-nums">
                      {String(sIdx + 1).padStart(2, '0')}. Оригинал ({dirMeta.sourceShort})
                    </div>
                    <p className="font-serif text-[24px] text-[#BBD4C9] leading-relaxed">
                      {renderSourceText(sentence.sourceSentence, sentence.sourceSentence)}
                    </p>
                  </div>
                  <div>
                    <div className="text-[15px] font-semibold text-[#93B3A5] mb-1.5">
                      Перевод ({dirMeta.targetShort})
                    </div>
                    <p className="font-serif text-[27px] font-semibold text-[#FFFFFF] leading-relaxed">
                      {renderTargetText(sentence.targetSentence, sentence.targetSentence)}
                    </p>
                  </div>
                </div>

                {/* Clickable Word Blocks */}
                <div className="flex flex-wrap gap-x-7 gap-y-7">
                  {sentence.tokens.map((tok, tIdx) => {
                    const isSelected = activeTokIdx === tIdx;
                    const showLit = shouldShowLiteralToken(tok);
                    return (
                      <div
                        key={tIdx}
                        onMouseEnter={() =>
                          setSelectedTokenBySentence((prev) => ({ ...prev, [sIdx]: tIdx }))
                        }
                        onClick={() =>
                          setSelectedTokenBySentence((prev) => ({ ...prev, [sIdx]: tIdx }))
                        }
                        className={`text-left flex flex-col min-w-[108px] max-w-[340px] pb-3.5 px-3.5 pt-2.5 rounded-t-md border-b-2 transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#6EE7B7] bg-[#184534]'
                            : 'border-[#2D604D] hover:border-[#6EE7B7]/60 hover:bg-[#153B2D]'
                        }`}
                      >
                        <span className="text-[21px] text-[#BBD4C9] leading-snug">
                          {renderSourceText(tok.source, foreignCtx)}
                        </span>
                        {showLit && (
                          <span className="mt-1 font-serif text-[23px] text-[#93B3A5] leading-snug">
                            {renderTargetText(tok.literalTarget, foreignCtx)}
                          </span>
                        )}
                        <span className="mt-1 font-serif text-[27px] font-semibold text-[#FFFFFF] leading-snug">
                          {renderTargetText(tok.bestTarget, foreignCtx)}
                        </span>
                        {showNotes && (tok.partOfSpeech || tok.grammarForm) && (
                          <span className="mt-1.5 text-[16px] text-[#93B3A5] leading-snug">
                            {[expandGrammarLabel(tok.partOfSpeech), expandGrammarLabel(tok.grammarForm)].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Active Word Detailed Card */}
                {activeTok && (
                  <div className="pt-5 border-t border-[#2D604D] space-y-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
                      <span className="font-serif text-[29px] font-bold text-[#FFFFFF]">
                        {renderTargetText(activeTok.bestTarget, foreignCtx)}
                      </span>
                      <span className="text-lg text-[#93B3A5]">←</span>
                      <span className="font-serif text-[24px] text-[#BBD4C9]">
                        {renderSourceText(activeTok.source, foreignCtx)}
                      </span>
                      {activeTok.baseForm && (
                        <>
                          <span aria-hidden="true" className="text-[#488970]">·</span>
                          <span className="text-[17px] text-[#BBD4C9]">
                            Начальная форма:{' '}
                            <strong className="font-serif text-[21px] font-semibold text-[#FFFFFF]">
                              <LatvianInteractiveText text={activeTok.baseForm} context={foreignCtx} lang={foreignLang} />
                            </strong>
                          </span>
                        </>
                      )}
                      {(activeTok.partOfSpeech || activeTok.grammarForm) && (
                        <>
                          <span aria-hidden="true" className="text-[#488970]">·</span>
                          <span className="text-[17px] font-semibold text-[#6EE7B7]">
                            {[expandGrammarLabel(activeTok.partOfSpeech), expandGrammarLabel(activeTok.grammarForm)].filter(Boolean).join(', ')}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="text-[20px] text-[#D7EAE1] leading-relaxed space-y-2">
                      {shouldShowLiteralToken(activeTok) && (
                        <p>
                          <span className="font-semibold text-[#FFFFFF]">Дословно: </span>
                          <span className="font-serif text-[#BBD4C9]">
                            {renderTargetText(activeTok.literalTarget, foreignCtx)}
                          </span>
                        </p>
                      )}
                      {activeTok.note && (
                        <p>
                          <span className="font-semibold text-[#FFFFFF]">Разбор: </span>
                          {expandAbbreviations(activeTok.note)}
                        </p>
                      )}
                      {activeTok.alternatives && activeTok.alternatives.trim() !== '' && (
                        <p>
                          <span className="font-semibold text-[#FFFFFF]">Возможные варианты: </span>
                          <span className="font-serif text-[#BBD4C9]">
                            {renderTargetText(activeTok.alternatives, foreignCtx)}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Sentence-level Literal Line (only when target is foreign and differs) + Syntax Analysis + Key Phrases */}
                {(shouldShowLiteralSentence(sentence) ||
                  sentence.syntaxNote ||
                  (sentence.keyPhrases && sentence.keyPhrases.length > 0)) && (
                  <div className="pt-5 border-t border-[#1F4A3B] space-y-3.5 text-[20px] leading-relaxed">
                    {shouldShowLiteralSentence(sentence) && (
                      <p className="text-[#BBD4C9]">
                        <span className="font-semibold text-[#F5FAF7]">Слитный подстрочник: </span>
                        <span className="font-serif italic text-[#BBD4C9]">
                          {renderTargetText(sentence.literalSentence, sentence.literalSentence)}
                        </span>
                      </p>
                    )}

                    {sentence.syntaxNote && (
                      <p className="text-[#D7EAE1]">
                        <span className="font-bold text-[#FFFFFF]">Структура предложения: </span>
                        {expandAbbreviations(sentence.syntaxNote)}
                      </p>
                    )}

                    {sentence.keyPhrases && sentence.keyPhrases.length > 0 && (
                      <div className="pt-2">
                        <div className="text-[19px] font-bold text-[#FFFFFF] mb-2">
                          Устойчивые выражения и грамматические связки
                        </div>
                        <ul className="space-y-2.5 list-disc pl-6 text-[#D7EAE1]">
                          {sentence.keyPhrases.map((kp, kIdx) => (
                            <li key={kIdx}>
                              <span className="font-serif text-[22px] font-semibold text-[#FFFFFF]">
                                <LatvianInteractiveText text={kp.phrase} context={foreignCtx} lang={foreignLang} />
                              </span>
                              {' — '}
                              <span className="font-semibold text-[#6EE7B7]">{expandAbbreviations(kp.meaning)}</span>
                              {kp.explanation && (
                                <span className="text-[#BBD4C9]">. {expandAbbreviations(kp.explanation)}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {sentence.sentenceConstruction && (
                  <SentenceConstructionBlock
                    construction={sentence.sentenceConstruction}
                    foreignLang={foreignLang}
                    foreignContext={foreignCtx}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* VIEW: Dedicated Ultra-Detailed Sentence Construction Analysis */}
      {viewMode === 'construction' && (
        <div className="space-y-6">
          {interlinear.map((sentence, sIdx) => {
            const foreignCtx = getForeignContext(sentence);
            return (
              <article
                key={sIdx}
                className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl p-6 sm:p-7 space-y-5"
              >
                <div className="space-y-3 pb-4 border-b border-[#2D604D]">
                  <div className="text-[15px] font-bold text-[#93B3A5] tabular-nums">
                    Предложение {String(sIdx + 1).padStart(2, '0')} · {dirMeta.shortLabel}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <div className="text-[15px] font-semibold text-[#93B3A5] mb-1.5">
                        Оригинал ({dirMeta.sourceShort})
                      </div>
                      <p className="font-serif text-[24px] text-[#D7EAE1] leading-relaxed">
                        {renderSourceText(sentence.sourceSentence, sentence.sourceSentence)}
                      </p>
                    </div>
                    <div>
                      <div className="text-[15px] font-semibold text-[#6EE7B7] mb-1.5">
                        Перевод ({dirMeta.targetShort})
                      </div>
                      <p className="font-serif text-[27px] font-semibold text-[#FFFFFF] leading-relaxed">
                        {renderTargetText(sentence.targetSentence, sentence.targetSentence)}
                      </p>
                    </div>
                  </div>
                </div>

                {sentence.sentenceConstruction ? (
                  <SentenceConstructionBlock
                    construction={sentence.sentenceConstruction}
                    foreignLang={foreignLang}
                    foreignContext={foreignCtx}
                  />
                ) : (
                  <div className="pt-4 border-t border-[#2D604D] space-y-3">
                    {sentence.syntaxNote && (
                      <p className="text-[20px] text-[#D7EAE1] leading-relaxed">
                        <span className="font-bold text-[#FFFFFF]">Структура: </span>
                        {expandAbbreviations(sentence.syntaxNote)}
                      </p>
                    )}
                    <p className="text-[18px] text-[#BBD4C9]">
                      Для этого сохранённого перевода ещё нет пошагового разбора построения. Нажмите кнопку ниже, чтобы сформировать его.
                    </p>
                    {onRefreshAnalysis && (
                      <button
                        type="button"
                        onClick={() => void onRefreshAnalysis()}
                        disabled={isRefreshing}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-base font-semibold text-[#FFFFFF] bg-[#1B8A5A] hover:bg-[#22A36B] disabled:opacity-50 rounded-lg transition-colors"
                      >
                        {isRefreshing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <RefreshCw className="w-4 h-4" />
                        )}
                        <span>Сформировать подробный разбор построения</span>
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* VIEW 2: Full Expanded Editorial Breakdown */}
      {viewMode === 'detailed' && (
        <div className="space-y-6">
          {interlinear.map((sentence, sIdx) => {
            const foreignCtx = getForeignContext(sentence);
            return (
              <article
                key={sIdx}
                className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl p-6 sm:p-7 space-y-5"
              >
                <div className="pb-4 border-b border-[#2D604D] space-y-3">
                  <div className="text-[15px] font-bold text-[#93B3A5] tabular-nums">
                    Предложение {String(sIdx + 1).padStart(2, '0')} · {dirMeta.shortLabel}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <div className="text-[15px] font-semibold text-[#93B3A5] mb-1.5">
                        Оригинал ({dirMeta.sourceShort})
                      </div>
                      <p className="font-serif text-[24px] text-[#D7EAE1] leading-relaxed">
                        {renderSourceText(sentence.sourceSentence, sentence.sourceSentence)}
                      </p>
                    </div>
                    <div>
                      <div className="text-[15px] font-semibold text-[#6EE7B7] mb-1.5">
                        Перевод ({dirMeta.targetShort})
                      </div>
                      <p className="font-serif text-[27px] font-semibold text-[#FFFFFF] leading-relaxed">
                        {renderTargetText(sentence.targetSentence, sentence.targetSentence)}
                      </p>
                    </div>
                  </div>
                  {shouldShowLiteralSentence(sentence) && (
                    <p className="font-serif italic text-[22px] text-[#BBD4C9] leading-relaxed">
                      <span className="font-sans not-italic text-[17px] font-semibold text-[#93B3A5] mr-2">
                        Дословный подстрочник:
                      </span>
                      {renderTargetText(sentence.literalSentence, sentence.literalSentence)}
                    </p>
                  )}
                </div>

                {sentence.sentenceConstruction ? (
                  <SentenceConstructionBlock
                    construction={sentence.sentenceConstruction}
                    foreignLang={foreignLang}
                    foreignContext={foreignCtx}
                  />
                ) : (
                  sentence.syntaxNote && (
                    <div className="text-[20px] text-[#D7EAE1] leading-relaxed">
                      <span className="font-bold text-[#FFFFFF]">Синтаксический разбор: </span>
                      {expandAbbreviations(sentence.syntaxNote)}
                    </div>
                  )
                )}

                {sentence.keyPhrases && sentence.keyPhrases.length > 0 && (
                  <div className="pt-2 space-y-2.5">
                    <h3 className="text-[19px] font-bold text-[#FFFFFF]">
                      Устойчивые обороты и трудные конструкции
                    </h3>
                    <div className="divide-y divide-[#1F4A3B] border-t border-b border-[#1F4A3B]">
                      {sentence.keyPhrases.map((kp, kIdx) => (
                        <div key={kIdx} className="py-3.5 text-[20px] leading-relaxed">
                          <span className="font-serif text-[22px] font-bold text-[#FFFFFF]">
                            <LatvianInteractiveText text={kp.phrase} context={foreignCtx} lang={foreignLang} />
                          </span>
                          <span className="text-[#93B3A5]"> — </span>
                          <span className="font-semibold text-[#6EE7B7]">{expandAbbreviations(kp.meaning)}</span>
                          {kp.explanation && (
                            <p className="text-[18px] text-[#BBD4C9] mt-1">{expandAbbreviations(kp.explanation)}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Every token expanded */}
                <div className="divide-y divide-[#1F4A3B]">
                  {sentence.tokens.map((tok, tIdx) => (
                    <div key={tIdx} className="py-4.5 grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
                      <div className="md:col-span-4 space-y-1.5">
                        <div className="font-serif text-[27px] font-bold text-[#FFFFFF] leading-snug">
                          {renderTargetText(tok.bestTarget, foreignCtx)}
                        </div>
                        <div className="text-[20px] text-[#BBD4C9] leading-snug">
                          <span>{renderSourceText(tok.source, foreignCtx)}</span>
                          {shouldShowLiteralToken(tok) && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span className="font-serif italic text-[#93B3A5]">
                                дословно: {renderTargetText(tok.literalTarget, foreignCtx)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="md:col-span-8 space-y-2 text-[20px] leading-relaxed">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[17px] text-[#BBD4C9]">
                          {tok.baseForm && (
                            <span>
                              Начальная форма:{' '}
                              <strong className="font-serif text-[20px] font-semibold text-[#FFFFFF]">
                                <LatvianInteractiveText text={tok.baseForm} context={foreignCtx} lang={foreignLang} />
                              </strong>
                            </span>
                          )}
                          {tok.partOfSpeech && (
                            <>
                              <span aria-hidden="true" className="text-[#488970]">·</span>
                              <span className="font-semibold text-[#6EE7B7]">{expandGrammarLabel(tok.partOfSpeech)}</span>
                            </>
                          )}
                          {tok.grammarForm && (
                            <>
                              <span aria-hidden="true" className="text-[#488970]">·</span>
                              <span>{expandGrammarLabel(tok.grammarForm)}</span>
                            </>
                          )}
                        </div>

                        {tok.note && <p className="text-[#D7EAE1]">{expandAbbreviations(tok.note)}</p>}

                        {tok.alternatives && tok.alternatives.trim() !== '' && (
                          <p className="text-[18px] text-[#93B3A5]">
                            <span className="font-semibold text-[#BBD4C9]">Варианты: </span>
                            <span className="font-serif text-[20px]">
                              {renderTargetText(tok.alternatives, foreignCtx)}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* VIEW 3: Full Printable Table */}
      {viewMode === 'table' && (
        <div className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-[#2D604D] space-y-4">
            {interlinear.map((sentence, sIdx) => (
              <div
                key={sIdx}
                className={sIdx > 0 ? 'pt-4 border-t border-[#1F4A3B] grid grid-cols-1 md:grid-cols-2 gap-5' : 'grid grid-cols-1 md:grid-cols-2 gap-5'}
              >
                <div>
                  <div className="text-[14px] font-semibold text-[#93B3A5] mb-1 tabular-nums">
                    {String(sIdx + 1).padStart(2, '0')}. Оригинал ({dirMeta.sourceShort})
                  </div>
                  <p className="font-serif text-[22px] text-[#D7EAE1] leading-relaxed">
                    {renderSourceText(sentence.sourceSentence, sentence.sourceSentence)}
                  </p>
                </div>
                <div>
                  <div className="text-[14px] font-semibold text-[#6EE7B7] mb-1">
                    Перевод ({dirMeta.targetShort})
                  </div>
                  <p className="font-serif text-[24px] font-semibold text-[#FFFFFF] leading-relaxed">
                    {renderTargetText(sentence.targetSentence, sentence.targetSentence)}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-sans">
              <thead>
                <tr className="border-b-2 border-[#2D604D] bg-[#0D281F] text-[14px] font-bold text-[#FFFFFF]">
                  <th className="py-3 px-3.5 w-16 tabular-nums">Номер</th>
                  <th className="py-3 px-3.5 min-w-[130px]">Оригинал ({dirMeta.sourceShort})</th>
                  {isTargetForeign && <th className="py-3 px-3.5 min-w-[130px]">Дословно</th>}
                  <th className="py-3 px-3.5 min-w-[140px]">Перевод ({dirMeta.targetShort})</th>
                  <th className="py-3 px-3.5 min-w-[130px]">Начальная форма</th>
                  <th className="py-3 px-3.5 min-w-[190px]">Часть речи и форма</th>
                  <th className="py-3 px-3.5 min-w-[230px]">Пояснение</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F4A3B] text-[15.5px] leading-relaxed">
                {interlinear.flatMap((sentence, sIdx) =>
                  sentence.tokens.map((tok, tIdx) => {
                    const foreignCtx = getForeignContext(sentence);
                    return (
                      <tr key={`${sIdx}-${tIdx}`} className="hover:bg-[#153B2D] align-top">
                        <td className="py-3 px-3.5 font-mono text-[14px] text-[#93B3A5] tabular-nums whitespace-nowrap">
                          {sIdx + 1}.{tIdx + 1}
                        </td>
                        <td className="py-3 px-3.5 text-[#D7EAE1] break-words">
                          {renderSourceText(tok.source, foreignCtx)}
                        </td>
                        {isTargetForeign && (
                          <td className="py-3 px-3.5 text-[#BBD4C9] break-words">
                            {shouldShowLiteralToken(tok)
                              ? renderTargetText(tok.literalTarget, foreignCtx)
                              : '—'}
                          </td>
                        )}
                        <td className="py-3 px-3.5 font-semibold text-[#FFFFFF] break-words">
                          {renderTargetText(tok.bestTarget, foreignCtx)}
                        </td>
                        <td className="py-3 px-3.5 text-[#D7EAE1] break-words">
                          {tok.baseForm ? (
                            <LatvianInteractiveText text={tok.baseForm} context={foreignCtx} lang={foreignLang} />
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-[14.5px] text-[#6EE7B7] font-medium break-words">
                          {[expandGrammarLabel(tok.partOfSpeech), expandGrammarLabel(tok.grammarForm)].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="py-3 px-3.5 text-[15px] text-[#D7EAE1] leading-relaxed break-words">
                          {expandAbbreviations(tok.note)}
                          {tok.alternatives ? ` (варианты: ${tok.alternatives})` : ''}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
