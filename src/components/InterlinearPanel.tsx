import { useState, type FC } from 'react';
import { Download, Copy, Check, RefreshCw, Loader2 } from 'lucide-react';
import type { InterlinearSentence, InterlinearToken, TranslationDirection } from '../types/translator';
import { exportInterlinearCsv, getDirectionMeta } from '../constants/engines';
import { LatvianInteractiveText } from './LatvianInteractiveText';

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
  const [viewMode, setViewMode] = useState<'aligned' | 'detailed' | 'table'>('aligned');
  const [showNotes, setShowNotes] = useState(true);
  const [copied, setCopied] = useState(false);
  const [selectedTokenBySentence, setSelectedTokenBySentence] = useState<Record<number, number>>({});

  const dirMeta = getDirectionMeta(direction);
  const isTargetLv = direction === 'ru-lv';
  const isSourceLv = direction === 'lv-ru';

  const getLvContext = (s: InterlinearSentence) =>
    isTargetLv ? s.targetSentence : s.sourceSentence;

  const renderTargetText = (text: string, context: string, className?: string) =>
    isTargetLv && text ? (
      <LatvianInteractiveText text={text} context={context} className={className} />
    ) : (
      <span className={className}>{text}</span>
    );

  const renderSourceText = (text: string, context: string, className?: string) =>
    isSourceLv && text ? (
      <LatvianInteractiveText text={text} context={context} className={className} />
    ) : (
      <span className={className}>{text}</span>
    );

  const hasDeepDetails = interlinear.some(
    (s) =>
      Boolean(s.syntaxNote) ||
      (s.keyPhrases && s.keyPhrases.length > 0) ||
      s.tokens.some((t) => Boolean(t.baseForm || t.partOfSpeech || t.grammarForm))
  );

  const handleCopyDetailed = async () => {
    const lines: string[] = [];
    interlinear.forEach((s, idx) => {
      lines.push(`${idx + 1}. ${dirMeta.sourceShort}: ${s.sourceSentence}`);
      lines.push(`   ${dirMeta.targetShort}: ${s.targetSentence}`);
      if (s.literalSentence) {
        lines.push(`   Дословно: ${s.literalSentence}`);
      }
      if (s.syntaxNote) {
        lines.push(`   Структура: ${s.syntaxNote}`);
      }
      if (s.keyPhrases && s.keyPhrases.length > 0) {
        lines.push('   Ключевые обороты:');
        s.keyPhrases.forEach((kp) => {
          lines.push(`     • ${kp.phrase} — ${kp.meaning}. ${kp.explanation}`);
        });
      }
      lines.push('   Разбор по словам:');
      s.tokens.forEach((tok) => {
        const meta = [tok.partOfSpeech, tok.grammarForm].filter(Boolean).join(', ');
        const lemma = tok.baseForm ? ` (нач. форма: ${tok.baseForm})` : '';
        const alt = tok.alternatives ? ` | Варианты: ${tok.alternatives}` : '';
        lines.push(
          `     - ${tok.source} → ${tok.bestTarget} [досл.: ${tok.literalTarget}]${lemma}${meta ? ` — ${meta}` : ''}. ${tok.note}${alt}`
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
      <section className="bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl p-10 text-center">
        <h2 className="text-xl font-bold text-[#000000]">Подстрочный перевод появится здесь</h2>
        <p className="mt-2.5 text-base text-[#3A3A3A] max-w-lg mx-auto leading-relaxed">
          После перевода мы разберём текст по предложениям и словам: покажем оригинал, дословное соответствие, начальную форму, часть речи, падеж/время, синтаксическую структуру и устойчивые обороты.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#000000] tracking-tight">
            Подстрочный перевод и разбор текста
          </h2>
          <p className="mt-1 text-sm text-[#3A3A3A] flex flex-wrap items-center gap-x-2">
            <span className="font-semibold text-[#000000]">{dirMeta.shortLabel}</span>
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
          <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-[#EBEBE6] border border-[#BFBFB8] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('aligned')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'aligned'
                  ? 'bg-[#FFFFFF] text-[#000000] shadow-xs'
                  : 'text-[#3A3A3A] hover:text-[#000000]'
              }`}
            >
              Подстрочник
            </button>
            <button
              type="button"
              onClick={() => setViewMode('detailed')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'detailed'
                  ? 'bg-[#FFFFFF] text-[#000000] shadow-xs'
                  : 'text-[#3A3A3A] hover:text-[#000000]'
              }`}
            >
              Подробный разбор
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-[#FFFFFF] text-[#000000] shadow-xs'
                  : 'text-[#3A3A3A] hover:text-[#000000]'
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
                  ? 'bg-[#F9EBEF] border-[#7A1424]/50 text-[#7A1424]'
                  : 'bg-[#FFFFFF] border-[#8F8F88] text-[#262626] hover:border-[#000000]'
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#FFFFFF] bg-[#7A1424] hover:bg-[#5E0E1B] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {isRefreshing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>Углубить разбор</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyDetailed()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#000000] bg-[#FFFFFF] border border-[#8F8F88] hover:border-[#000000] rounded-lg transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-[#166534]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Скопировано' : 'Копировать разбор'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportInterlinearCsv(interlinear, direction)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#000000] bg-[#FFFFFF] border border-[#8F8F88] hover:border-[#000000] rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Скачать CSV</span>
          </button>
        </div>
      </div>

      {/* Legend */}
      {viewMode === 'aligned' && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#3A3A3A]">
          <span className="font-semibold text-[#000000]">В каждом блоке:</span>
          <span className="text-[#525252]">1. Оригинал ({dirMeta.sourceShort})</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#454545]">2. Дословно ({dirMeta.targetShort})</span>
          <span aria-hidden="true">·</span>
          <span className="font-bold text-[#000000]">3. Итоговый перевод ({dirMeta.targetShort})</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#3A3A3A]">Наведите на латышское слово — покажем все варианты перевода</span>
        </div>
      )}

      {/* VIEW 1: Aligned Interactive Podstrochnik */}
      {viewMode === 'aligned' && (
        <div className="space-y-6">
          {interlinear.map((sentence, sIdx) => {
            const activeTokIdx = selectedTokenBySentence[sIdx] ?? 0;
            const activeTok: InterlinearToken | undefined = sentence.tokens[activeTokIdx];

            return (
              <article
                key={sIdx}
                className="bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl p-6 space-y-6"
              >
                {/* Source vs Final Sentence */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pb-4 border-b border-[#BFBFB8]">
                  <div>
                    <div className="text-xs font-semibold text-[#4A4A4A] mb-1 tabular-nums">
                      {String(sIdx + 1).padStart(2, '0')}. Оригинал ({dirMeta.sourceShort})
                    </div>
                    <p className="font-serif text-[19px] text-[#3F3F3F] leading-relaxed">
                      {renderSourceText(sentence.sourceSentence, sentence.sourceSentence)}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#4A4A4A] mb-1">
                      Итоговый перевод ({dirMeta.targetShort})
                    </div>
                    <p className="font-serif text-[20px] font-semibold text-[#000000] leading-relaxed">
                      {renderTargetText(sentence.targetSentence, sentence.targetSentence)}
                    </p>
                  </div>
                </div>

                {/* Clickable Word Blocks (div avoids nesting interactive hover spans inside a button) */}
                <div className="flex flex-wrap gap-x-5 gap-y-5">
                  {sentence.tokens.map((tok, tIdx) => {
                    const isSelected = activeTokIdx === tIdx;
                    const lvCtx = getLvContext(sentence);
                    return (
                      <div
                        key={tIdx}
                        onClick={() =>
                          setSelectedTokenBySentence((prev) => ({ ...prev, [sIdx]: tIdx }))
                        }
                        className={`text-left flex flex-col min-w-[84px] max-w-[260px] pb-2.5 px-2 pt-1.5 rounded-t-md border-b-2 transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#7A1424] bg-[#F9EBEF]/45'
                            : 'border-[#BFBFB8] hover:border-[#4A4A4A] hover:bg-[#F5F5F2]'
                        }`}
                      >
                        <span className="text-sm text-[#525252] leading-snug">
                          {renderSourceText(tok.source, lvCtx)}
                        </span>
                        <span className="mt-1 font-serif text-[17px] text-[#454545] leading-snug">
                          {renderTargetText(tok.literalTarget, lvCtx)}
                        </span>
                        <span className="mt-0.5 font-serif text-[19px] font-semibold text-[#000000] leading-snug">
                          {renderTargetText(tok.bestTarget, lvCtx)}
                        </span>
                        {showNotes && (tok.partOfSpeech || tok.grammarForm) && (
                          <span className="mt-1.5 text-xs text-[#595959] leading-snug">
                            {[tok.partOfSpeech, tok.grammarForm].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Active Word Detailed Card */}
                {activeTok && (
                  <div className="pt-4 border-t border-[#BFBFB8] space-y-2.5">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-serif text-[21px] font-bold text-[#000000]">
                        {renderTargetText(activeTok.bestTarget, getLvContext(sentence))}
                      </span>
                      <span className="text-sm text-[#4A4A4A]">←</span>
                      <span className="font-serif text-[18px] text-[#454545]">
                        {renderSourceText(activeTok.source, getLvContext(sentence))}
                      </span>
                      {activeTok.baseForm && (
                        <>
                          <span aria-hidden="true" className="text-[#8F8F88]">·</span>
                          <span className="text-sm text-[#3A3A3A]">
                            Начальная форма:{' '}
                            <strong className="font-serif font-semibold text-[#000000]">
                              <LatvianInteractiveText text={activeTok.baseForm} context={getLvContext(sentence)} />
                            </strong>
                          </span>
                        </>
                      )}
                      {(activeTok.partOfSpeech || activeTok.grammarForm) && (
                        <>
                          <span aria-hidden="true" className="text-[#8F8F88]">·</span>
                          <span className="text-sm font-medium text-[#3A3A3A]">
                            {[activeTok.partOfSpeech, activeTok.grammarForm].filter(Boolean).join(', ')}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="text-[15px] text-[#3A3A3A] leading-relaxed space-y-1">
                      <p>
                        <span className="font-semibold text-[#262626]">Дословно: </span>
                        <span className="font-serif text-[#454545]">
                          {renderTargetText(activeTok.literalTarget, getLvContext(sentence))}
                        </span>
                      </p>
                      {activeTok.note && (
                        <p>
                          <span className="font-semibold text-[#262626]">Разбор: </span>
                          {activeTok.note}
                        </p>
                      )}
                      {activeTok.alternatives && activeTok.alternatives.trim() !== '' && (
                        <p>
                          <span className="font-semibold text-[#262626]">Возможные варианты: </span>
                          <span className="font-serif text-[#3A3A3A]">
                            {renderTargetText(activeTok.alternatives, getLvContext(sentence))}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Sentence-level Literal Line + Syntax Analysis + Key Phrases */}
                <div className="pt-4 border-t border-[#D4D4CE] space-y-3 text-[15px] leading-relaxed">
                  {sentence.literalSentence && (
                    <p className="text-[#3A3A3A]">
                      <span className="font-semibold text-[#262626]">Слитный подстрочник: </span>
                      <span className="font-serif italic text-[#454545]">
                        {renderTargetText(sentence.literalSentence, sentence.literalSentence)}
                      </span>
                    </p>
                  )}

                  {sentence.syntaxNote && (
                    <p className="text-[#262626]">
                      <span className="font-bold text-[#000000]">Структура предложения: </span>
                      {sentence.syntaxNote}
                    </p>
                  )}

                  {sentence.keyPhrases && sentence.keyPhrases.length > 0 && (
                    <div className="pt-2">
                      <div className="text-sm font-bold text-[#000000] mb-1.5">
                        Устойчивые выражения и грамматические связки
                      </div>
                      <ul className="space-y-1.5 list-disc pl-5 text-[#262626]">
                        {sentence.keyPhrases.map((kp, kIdx) => (
                          <li key={kIdx}>
                            <span className="font-serif font-semibold text-[#000000]">
                              <LatvianInteractiveText text={kp.phrase} context={getLvContext(sentence)} />
                            </span>
                            {' — '}
                            <span className="font-medium text-[#3A3A3A]">{kp.meaning}</span>
                            {kp.explanation && (
                              <span className="text-[#4A4A4A]">. {kp.explanation}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* VIEW 2: Full Expanded Editorial Breakdown */}
      {viewMode === 'detailed' && (
        <div className="space-y-6">
          {interlinear.map((sentence, sIdx) => (
            <article
              key={sIdx}
              className="bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl p-6 space-y-5"
            >
              <div className="pb-4 border-b border-[#BFBFB8] space-y-3">
                <div className="text-xs font-bold text-[#4A4A4A] tabular-nums">
                  Предложение {String(sIdx + 1).padStart(2, '0')}
                </div>
                <p className="font-serif text-[22px] font-semibold text-[#000000] leading-relaxed">
                  {renderTargetText(sentence.targetSentence, sentence.targetSentence)}
                </p>
                <p className="font-serif text-[18px] text-[#454545] leading-relaxed">
                  <span className="font-sans text-sm font-semibold text-[#3A3A3A] mr-2">
                    Оригинал ({dirMeta.sourceShort}):
                  </span>
                  {renderSourceText(sentence.sourceSentence, sentence.sourceSentence)}
                </p>
                {sentence.literalSentence && (
                  <p className="font-serif italic text-[17px] text-[#525252] leading-relaxed">
                    <span className="font-sans not-italic text-sm font-semibold text-[#3A3A3A] mr-2">
                      Дословный подстрочник:
                    </span>
                    {renderTargetText(sentence.literalSentence, sentence.literalSentence)}
                  </p>
                )}
              </div>

              {sentence.syntaxNote && (
                <div className="text-[15px] text-[#262626] leading-relaxed">
                  <span className="font-bold text-[#000000]">Синтаксический разбор: </span>
                  {sentence.syntaxNote}
                </div>
              )}

              {sentence.keyPhrases && sentence.keyPhrases.length > 0 && (
                <div className="pt-2 space-y-2">
                  <h3 className="text-sm font-bold text-[#000000]">
                    Устойчивые обороты и трудные конструкции
                  </h3>
                  <div className="divide-y divide-[#D4D4CE] border-t border-b border-[#D4D4CE]">
                    {sentence.keyPhrases.map((kp, kIdx) => (
                      <div key={kIdx} className="py-2.5 text-[15px] leading-relaxed">
                        <span className="font-serif font-bold text-[#000000]">
                          <LatvianInteractiveText text={kp.phrase} context={getLvContext(sentence)} />
                        </span>
                        <span className="text-[#4A4A4A]"> — </span>
                        <span className="font-semibold text-[#262626]">{kp.meaning}</span>
                        {kp.explanation && (
                          <p className="text-sm text-[#454545] mt-0.5">{kp.explanation}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Every token expanded */}
              <div className="divide-y divide-[#D4D4CE]">
                {sentence.tokens.map((tok, tIdx) => {
                  const lvCtx = getLvContext(sentence);
                  return (
                    <div key={tIdx} className="py-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                      <div className="md:col-span-4 space-y-0.5">
                        <div className="font-serif text-[19px] font-bold text-[#000000] leading-snug">
                          {renderTargetText(tok.bestTarget, lvCtx)}
                        </div>
                        <div className="text-sm text-[#525252] leading-snug">
                          <span>{renderSourceText(tok.source, lvCtx)}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-serif italic">
                            досл.: {renderTargetText(tok.literalTarget, lvCtx)}
                          </span>
                        </div>
                      </div>

                      <div className="md:col-span-8 space-y-1 text-[15px] leading-relaxed">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm text-[#3A3A3A]">
                          {tok.baseForm && (
                            <span>
                              Нач. форма:{' '}
                              <strong className="font-serif font-semibold text-[#000000]">
                                <LatvianInteractiveText text={tok.baseForm} context={lvCtx} />
                              </strong>
                            </span>
                          )}
                          {tok.partOfSpeech && (
                            <>
                              <span aria-hidden="true" className="text-[#8F8F88]">·</span>
                              <span className="font-medium text-[#262626]">{tok.partOfSpeech}</span>
                            </>
                          )}
                          {tok.grammarForm && (
                            <>
                              <span aria-hidden="true" className="text-[#8F8F88]">·</span>
                              <span>{tok.grammarForm}</span>
                            </>
                          )}
                        </div>

                        {tok.note && <p className="text-[#262626]">{tok.note}</p>}

                        {tok.alternatives && tok.alternatives.trim() !== '' && (
                          <p className="text-sm text-[#4A4A4A]">
                            <span className="font-semibold text-[#262626]">Варианты: </span>
                            <span className="font-serif">
                              {renderTargetText(tok.alternatives, lvCtx)}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* VIEW 3: Full Printable Table */}
      {viewMode === 'table' && (
        <div className="bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-[#BFBFB8] bg-[#FFFFFF] text-sm font-bold text-[#000000]">
                  <th className="py-3 px-4 w-14 tabular-nums">№</th>
                  <th className="py-3 px-4">Оригинал ({dirMeta.sourceShort})</th>
                  <th className="py-3 px-4">Дословно</th>
                  <th className="py-3 px-4">В переводе ({dirMeta.targetShort})</th>
                  <th className="py-3 px-4">Нач. форма</th>
                  <th className="py-3 px-4">Часть речи и форма</th>
                  <th className="py-3 px-4">Пояснение</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4D4CE] text-[15px]">
                {interlinear.flatMap((sentence, sIdx) =>
                  sentence.tokens.map((tok, tIdx) => {
                    const lvCtx = getLvContext(sentence);
                    return (
                      <tr key={`${sIdx}-${tIdx}`} className="hover:bg-[#F5F5F2] align-top">
                        <td className="py-3 px-4 font-mono text-sm text-[#4A4A4A] tabular-nums whitespace-nowrap">
                          {sIdx + 1}.{tIdx + 1}
                        </td>
                        <td className="py-3 px-4 text-[#454545]">
                          {renderSourceText(tok.source, lvCtx)}
                        </td>
                        <td className="py-3 px-4 font-serif text-[#525252]">
                          {renderTargetText(tok.literalTarget, lvCtx)}
                        </td>
                        <td className="py-3 px-4 font-serif font-semibold text-[#000000] whitespace-nowrap">
                          {renderTargetText(tok.bestTarget, lvCtx)}
                        </td>
                        <td className="py-3 px-4 font-serif text-[#262626] whitespace-nowrap">
                          {tok.baseForm ? <LatvianInteractiveText text={tok.baseForm} context={lvCtx} /> : '—'}
                        </td>
                        <td className="py-3 px-4 text-sm text-[#3A3A3A]">
                          {[tok.partOfSpeech, tok.grammarForm].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="py-3 px-4 text-sm text-[#3A3A3A] min-w-[220px]">
                          {tok.note}
                          {tok.alternatives ? ` (вар.: ${tok.alternatives})` : ''}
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
