import { useState, type FC } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Plus,
  RefreshCw,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type {
  EngineId,
  EngineResult,
  EvaluationScore,
  TranslationAnalysis,
  TranslationDirection,
} from '../types/translator';
import { getDirectionMeta } from '../constants/engines';
import { expandAbbreviations } from '../utils/expandAbbreviations';
import { LatvianInteractiveText } from './LatvianInteractiveText';

interface ComparisonPanelProps {
  direction: TranslationDirection;
  sourceText: string;
  results: EngineResult[];
  analysis: TranslationAnalysis | null;
  analysisError?: string;
  selectedEngineId: EngineId | 'composite' | null;
  onSelectMain: (id: EngineId, translation: string, name: string) => void;
  onAddManualAndReanalyze: (id: EngineId, name: string, translation: string) => Promise<void>;
  onReanalyze: () => Promise<void>;
  isReanalyzing: boolean;
}

const getManualPresets = (direction: TranslationDirection) => {
  const { sourceLangCode, targetLangCode, foreignLang } = getDirectionMeta(direction);
  return [
    ...(foreignLang === 'lv'
      ? [{ id: 'hugo' as EngineId, name: 'Hugo.lv (Tilde)', hint: 'Латвийская госплатформа', url: 'https://hugo.lv/en' }]
      : []),
    {
      id: 'yandex' as EngineId,
      name: 'Яндекс Переводчик',
      hint: 'translate.yandex.ru',
      url: `https://translate.yandex.ru/?source_lang=${sourceLangCode}&target_lang=${targetLangCode}`,
    },
    {
      id: 'deepl' as EngineId,
      name: 'DeepL',
      hint: 'deepl.com/translator',
      url: `https://www.deepl.com/translator#${sourceLangCode}/${targetLangCode}/`,
    },
    { id: 'manual' as EngineId, name: 'Свой вариант', hint: 'Любой другой сервис', url: '' },
  ];
};

export const ComparisonPanel: FC<ComparisonPanelProps> = ({
  direction,
  sourceText,
  results,
  analysis,
  analysisError,
  selectedEngineId,
  onSelectMain,
  onAddManualAndReanalyze,
  onReanalyze,
  isReanalyzing,
}) => {
  const dirMeta = getDirectionMeta(direction);
  const isTargetForeign = dirMeta.targetLangCode !== 'ru';
  const isSourceForeign = dirMeta.sourceLangCode !== 'ru';
  const manualPresets = getManualPresets(direction);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualPresetId, setManualPresetId] = useState<EngineId>(manualPresets[0]?.id ?? 'manual');
  const [customName, setCustomName] = useState('');
  const [manualText, setManualText] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'ok' | 'unavailable'>('all');

  const scoreMap = new Map<string, EvaluationScore>(
    (analysis?.scores ?? []).map((s) => [s.id, s])
  );

  const okResults = results.filter((r) => r.status === 'ok' && r.translation.trim().length > 0);
  const unavailableResults = results.filter((r) => r.status !== 'ok' || !r.translation.trim());

  const sortedOkResults = [...okResults].sort((a, b) => {
    const scoreA = scoreMap.get(a.id)?.overallScore ?? -1;
    const scoreB = scoreMap.get(b.id)?.overallScore ?? -1;
    return scoreB - scoreA;
  });

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard fallback silently ignored
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    const preset = manualPresets.find((p) => p.id === manualPresetId);
    const label =
      manualPresetId === 'manual'
        ? customName.trim() || 'Свой вариант'
        : preset?.name || 'Свой вариант';
    await onAddManualAndReanalyze(manualPresetId, label, manualText.trim());
    setManualText('');
    setCustomName('');
    setShowManualForm(false);
  };

  if (results.length === 0) {
    return (
      <section className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl p-10 text-center">
        <h2 className="text-xl font-bold text-[#FFFFFF]">Пока нет переводов для сравнения</h2>
        <p className="mt-2.5 text-base text-[#BBD4C9] max-w-lg mx-auto leading-relaxed">
          Введите текст во вкладке «Перевод». По умолчанию работает быстрый Google Gemini; при необходимости включите дополнительные сервисы (Google Translate, Microsoft, MyMemory, Lingva), чтобы сравнить варианты.
        </p>
      </section>
    );
  }

  const visibleOk = filterMode === 'unavailable' ? [] : sortedOkResults;
  const visibleUnavailable = filterMode === 'ok' ? [] : unavailableResults;

  return (
    <div className="space-y-6">
      {/* Header & Controls on dark green page */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#FFFFFF] tracking-tight">
            Сравнение переводов
          </h2>
          <p className="mt-1 text-sm text-[#BBD4C9] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-[#6EE7B7]">{dirMeta.shortLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Получено: {okResults.length}</span>
            {unavailableResults.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Вручную / по ключу: {unavailableResults.length}</span>
              </>
            )}
            {analysis && (
              <>
                <span aria-hidden="true">·</span>
                <span>Лидер точности: <strong className="font-bold text-[#FFFFFF]">{analysis.winnerName}</strong></span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Наведите на {dirMeta.foreignAdj} слово для словаря</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 p-1 bg-[#081A14] border border-[#2D604D] rounded-lg">
            {(
              [
                { id: 'all', label: `Все (${results.length})` },
                { id: 'ok', label: `Готовые (${okResults.length})` },
                { id: 'unavailable', label: `Недоступные (${unavailableResults.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === tab.id
                    ? 'bg-[#184534] text-[#FFFFFF]'
                    : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowManualForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#113025] border border-[#488970] hover:border-[#6EE7B7] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 text-[#6EE7B7]" />
            <span>Добавить свой вариант</span>
          </button>

          {okResults.length > 0 && (
            <button
              type="button"
              onClick={() => void onReanalyze()}
              disabled={isReanalyzing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#113025] border border-[#488970] hover:border-[#6EE7B7] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {isReanalyzing ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#6EE7B7]" />
              ) : (
                <RefreshCw className="w-4 h-4 text-[#6EE7B7]" />
              )}
              <span>Пересчитать рейтинг</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline manual paste form */}
      {showManualForm && (
        <form
          onSubmit={(e) => void handleManualSubmit(e)}
          className="bg-[#113025] text-[#F5FAF7] border-2 border-[#6EE7B7] rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#FFFFFF]">
                Добавить перевод вручную для оценки
              </h3>
              <p className="text-sm text-[#BBD4C9] mt-0.5">
                Скопируйте исходный текст на внешний сервис и вставьте полученный перевод ({dirMeta.targetNameAcc}) сюда.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy('manual-src', sourceText)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#0D281F] border border-[#488970] hover:border-[#6EE7B7] rounded-md transition-colors whitespace-nowrap"
              >
                {copiedId === 'manual-src' ? <Check className="w-4 h-4 text-[#6EE7B7]" /> : <Copy className="w-4 h-4 text-[#6EE7B7]" />}
                <span>{copiedId === 'manual-src' ? 'Скопировано' : 'Копировать оригинал'}</span>
              </button>
              {dirMeta.foreignLang === 'lv' && (
                <a
                  href="https://hugo.lv/en"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-2 text-sm font-semibold text-[#6EE7B7] hover:underline whitespace-nowrap"
                >
                  <span>Hugo.lv</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {manualPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setManualPresetId(preset.id)}
                className={`px-3.5 py-2 text-sm font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  manualPresetId === preset.id
                    ? 'bg-[#184534] border-[#6EE7B7] text-[#6EE7B7]'
                    : 'bg-[#0B221A] border-[#356D57] text-[#BBD4C9] hover:border-[#6EE7B7] hover:text-[#FFFFFF]'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>

          {manualPresetId === 'manual' && (
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Название сервиса или источника"
              maxLength={48}
              className="w-full sm:w-96 px-3.5 py-2.5 text-base bg-[#081A14] border border-[#2D604D] text-[#FFFFFF] placeholder:text-[#7DA090] rounded-lg focus:outline-none focus:border-[#6EE7B7]"
            />
          )}

          <textarea
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            rows={4}
            placeholder={`Вставьте перевод (${dirMeta.targetName.toLowerCase()})…`}
            className="w-full px-4 py-3 text-[19px] font-serif text-[#FFFFFF] placeholder:text-[#7DA090] bg-[#081A14] border border-[#2D604D] rounded-lg focus:outline-none focus:border-[#6EE7B7] resize-y"
          />

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="px-4 py-2 text-sm font-semibold text-[#BBD4C9] hover:text-[#FFFFFF]"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={!manualText.trim() || isReanalyzing}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#FFFFFF] bg-[#1B8A5A] hover:bg-[#22A36B] disabled:opacity-50 rounded-lg transition-colors"
            >
              {isReanalyzing && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Добавить и сравнить</span>
            </button>
          </div>
        </form>
      )}

      {analysisError && (
        <div className="flex items-start gap-2.5 px-4 py-3.5 text-sm font-medium text-[#FECACA] bg-[#3B1418] border border-[#B91C1C] rounded-lg">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{analysisError}</span>
        </div>
      )}

      {/* Verdict Summary Matrix */}
      {analysis && analysis.scores.length > 0 && filterMode !== 'unavailable' && (
        <div className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2D604D]">
            <h3 className="text-base font-bold text-[#FFFFFF]">Сводная таблица точности</h3>
            <p className="mt-1.5 text-[15px] text-[#BBD4C9] leading-relaxed max-w-4xl">
              {expandAbbreviations(analysis.reasoning)}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-[#2D604D] bg-[#0D281F] text-sm font-bold text-[#FFFFFF]">
                  <th className="py-3 px-5">Сервис</th>
                  <th className="py-3 px-4 text-right tabular-nums">Смысл</th>
                  <th className="py-3 px-4 text-right tabular-nums">Грамматика</th>
                  <th className="py-3 px-4 text-right tabular-nums">Естественность</th>
                  <th className="py-3 px-5 text-right tabular-nums">Итого</th>
                  <th className="py-3 px-5">Оценка</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F4A3B] text-[15px]">
                {analysis.scores.map((s) => {
                  const isWinner = s.id === analysis.winnerId;
                  return (
                    <tr
                      key={s.id}
                      className={isWinner ? 'bg-[#184534]' : 'hover:bg-[#153B2D]'}
                    >
                      <td className="py-3.5 px-5 font-semibold text-[#FFFFFF] whitespace-nowrap">
                        {s.name}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-sm text-[#BBD4C9] tabular-nums">
                        {s.semanticFidelity}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-sm text-[#BBD4C9] tabular-nums">
                        {s.grammarMorphology}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-sm text-[#BBD4C9] tabular-nums">
                        {s.naturalness}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-base font-bold text-[#FFFFFF] tabular-nums">
                        {s.overallScore}
                      </td>
                      <td className="py-3.5 px-5 text-sm whitespace-nowrap">
                        {isWinner ? (
                          <span className="font-bold text-[#6EE7B7]">Лучший вариант</span>
                        ) : (
                          <span className="text-[#BBD4C9]">
                            {s.overallScore >= 85
                              ? 'Очень близко'
                              : s.overallScore >= 70
                                ? 'Хорошо'
                                : 'Есть неточности'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {analysis.keyNuances.length > 0 && (
            <div className="px-5 py-4 border-t border-[#2D604D] bg-[#0D281F]">
              <div className="text-sm font-bold text-[#FFFFFF] mb-2">
                Ключевые наблюдения и нюансы перевода
              </div>
              <ul className="space-y-1.5 text-[15px] text-[#BBD4C9] leading-relaxed list-disc pl-5">
                {analysis.keyNuances.map((nuance, i) => (
                  <li key={i}>{expandAbbreviations(nuance)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Detailed Engine Comparison Cards */}
      {visibleOk.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {visibleOk.map((result) => {
            const score = scoreMap.get(result.id);
            const isWinner = analysis?.winnerId === result.id;
            const isSelected = selectedEngineId === result.id;

            return (
              <article
                key={result.id}
                className={`flex flex-col bg-[#113025] text-[#F5FAF7] rounded-xl p-6 border transition-colors ${
                  isWinner
                    ? 'border-[#6EE7B7] border-2'
                    : 'border-[#2D604D]'
                }`}
              >
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#2D604D]">
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-[#FFFFFF] truncate">
                      {result.name}
                    </h3>
                    <div className="mt-1 text-sm text-[#BBD4C9] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {isWinner && (
                        <>
                          <span className="font-bold text-[#6EE7B7]">Ближе всего к оригиналу</span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {score && (
                        <>
                          <span className="font-mono font-semibold tabular-nums text-[#FFFFFF]">
                            {score.overallScore}/100
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {result.isManual ? (
                        <span>Добавлен вручную</span>
                      ) : (
                        <span>{result.note || 'Онлайн-перевод'}</span>
                      )}
                      {result.latencyMs !== undefined && !result.isManual && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{result.latencyMs} мс</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {isTargetForeign ? (
                  <div className="mt-4 flex-1">
                    <LatvianInteractiveText
                      text={result.translation}
                      lang={dirMeta.foreignLang}
                      className="font-serif text-[21px] leading-relaxed text-[#FFFFFF] whitespace-pre-wrap"
                    />
                  </div>
                ) : (
                  <p className="mt-4 font-serif text-[21px] leading-relaxed text-[#FFFFFF] whitespace-pre-wrap flex-1">
                    {result.translation}
                  </p>
                )}

                {score?.backTranslation && (
                  <div className="mt-4 pt-3 border-t border-[#1F4A3B] text-sm">
                    <span className="font-semibold text-[#FFFFFF]">
                      Обратный перевод ({dirMeta.sourceShort}):{' '}
                    </span>
                    {isSourceForeign ? (
                      <LatvianInteractiveText
                        text={score.backTranslation}
                        lang={dirMeta.foreignLang}
                        className="text-[#BBD4C9]"
                      />
                    ) : (
                      <span className="text-[#BBD4C9]">{score.backTranslation}</span>
                    )}
                  </div>
                )}

                {score && (score.strengths || score.issues) && (
                  <div className="mt-2.5 text-sm text-[#BBD4C9] space-y-1 leading-relaxed">
                    {score.strengths && (
                      <p>
                        <span className="font-semibold text-[#6EE7B7]">Сильная сторона: </span>
                        {expandAbbreviations(score.strengths)}
                      </p>
                    )}
                    {score.issues && score.issues !== 'Замечаний нет' && (
                      <p>
                        <span className="font-semibold text-[#FCD34D]">Нюанс: </span>
                        {expandAbbreviations(score.issues)}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-5 pt-3 border-t border-[#2D604D] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectMain(result.id, result.translation, result.name)}
                      className={`px-3.5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#1B8A5A] text-[#FFFFFF]'
                          : 'bg-[#0D281F] border border-[#356D57] text-[#F5FAF7] hover:border-[#6EE7B7] hover:bg-[#184534]'
                      }`}
                    >
                      {isSelected ? 'Выбран основным' : 'Сделать основным'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(result.id, result.translation)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-[#BBD4C9] hover:text-[#FFFFFF] transition-colors whitespace-nowrap"
                    >
                      {copiedId === result.id ? (
                        <Check className="w-4 h-4 text-[#6EE7B7]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      <span>{copiedId === result.id ? 'Скопировано' : 'Копировать'}</span>
                    </button>
                  </div>

                  {result.webUrl && (
                    <a
                      href={result.webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-medium text-[#BBD4C9] hover:text-[#6EE7B7] transition-colors whitespace-nowrap"
                    >
                      <span>Открыть</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Unavailable / Manual-Only Services */}
      {visibleUnavailable.length > 0 && (
        <div className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2D604D]">
            <h3 className="text-base font-bold text-[#FFFFFF]">
              Сервисы с ручным подключением или веб-версией
            </h3>
          </div>
          <div className="divide-y divide-[#1F4A3B]">
            {visibleUnavailable.map((item) => (
              <div
                key={item.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-base">
                    <span className="font-bold text-[#FFFFFF]">{item.name}</span>
                    <span aria-hidden="true" className="text-[#93B3A5]">·</span>
                    <span
                      className={`text-sm font-semibold ${
                        item.status === 'error' ? 'text-[#FCA5A5]' : 'text-[#FCD34D]'
                      }`}
                    >
                      {item.status === 'manual_only'
                        ? 'Доступен в веб-версии'
                        : item.status === 'requires_key'
                          ? 'Требуется ключ API'
                          : 'Временно недоступен'}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[#BBD4C9] leading-relaxed">{item.note}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const preset = manualPresets.find((p) => p.id === item.id);
                      setManualPresetId(preset ? preset.id : 'manual');
                      if (!preset) setCustomName(item.name);
                      setShowManualForm(true);
                    }}
                    className="px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#0D281F] border border-[#488970] hover:border-[#6EE7B7] hover:bg-[#184534] rounded-md transition-colors whitespace-nowrap"
                  >
                    Вставить перевод
                  </button>
                  {item.webUrl && (
                    <a
                      href={item.webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3.5 py-2 text-sm font-semibold text-[#6EE7B7] border border-[#488970] hover:bg-[#184534] rounded-md transition-colors whitespace-nowrap"
                    >
                      <span>Открыть</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
