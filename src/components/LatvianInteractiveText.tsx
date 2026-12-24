import { useEffect, useRef, useState, type CSSProperties, type FC, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { expandAbbreviations, expandGrammarLabel } from '../utils/expandAbbreviations';
import {
  InflectionTableView,
  type InflectionKind,
  type WordInflectionResult,
} from './InflectionTableView';

interface WordMeaning {
  ru: string;
  register: string;
  explanation: string;
}

interface WordExample {
  lv: string;
  ru: string;
}

interface PhraseWordDetail {
  word: string;
  baseForm: string;
  role: string;
  grammarForm: string;
  explanation: string;
}

interface WordLookupResult {
  word: string;
  isPhrase?: boolean;
  baseForm: string;
  partOfSpeech: string;
  grammarForm: string;
  pronunciationHint: string;
  literalTranslation?: string;
  contextExplanation?: string;
  formBreakdown?: string;
  usageRule?: string;
  ruVsForeignComparison?: string;
  relatedForms?: string;
  wordByWord?: PhraseWordDetail[];
  meanings: WordMeaning[];
  examples: WordExample[];
}

// Shared client-side cache across all components so repeated hovers are instant (0ms)
const CLIENT_WORD_CACHE = new Map<string, WordLookupResult>();
const IN_FLIGHT = new Map<string, Promise<WordLookupResult>>();

function normalizeWord(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^\p{L}\p{N}-]+|[^\p{L}\p{N}-]+$/gu, '')
    .slice(0, 160);
}

function makeCacheKey(word: string, context: string, lang: 'lv' | 'en'): string {
  const isPhrase = /\s+/.test(word);
  const ctxPart = context.trim().toLowerCase().slice(0, 120);
  return `${isPhrase ? 'phrase' : 'word'}:${lang}:${word.toLowerCase()}|${ctxPart}`;
}

async function fetchWordLookup(
  word: string,
  context: string,
  lang: 'lv' | 'en' = 'lv'
): Promise<WordLookupResult> {
  const key = makeCacheKey(word, context, lang);
  const cached = CLIENT_WORD_CACHE.get(key);
  if (cached) return { ...cached, word };

  const pending = IN_FLIGHT.get(key);
  if (pending) return pending;

  const promise = (async () => {
    const res = await fetch('/api/word-lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word, context, lang }),
    });
    const data = (await res.json()) as WordLookupResult & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Не удалось загрузить варианты перевода.');
    }
    CLIENT_WORD_CACHE.set(key, data);
    return data;
  })();

  IN_FLIGHT.set(key, promise);
  try {
    return await promise;
  } finally {
    IN_FLIGHT.delete(key);
  }
}

// Shared client-side cache for full declension/conjugation paradigms
const CLIENT_INFLECTION_CACHE = new Map<string, WordInflectionResult>();
const IN_FLIGHT_INFLECTION = new Map<string, Promise<WordInflectionResult>>();

function makeInflectionCacheKey(word: string, kind: InflectionKind, lang: 'lv' | 'en'): string {
  return `${lang}:${kind}:${word.trim().toLowerCase()}`;
}

async function fetchWordInflection(
  word: string,
  kind: InflectionKind,
  lang: 'lv' | 'en',
  context: string
): Promise<WordInflectionResult> {
  const key = makeInflectionCacheKey(word, kind, lang);
  const cached = CLIENT_INFLECTION_CACHE.get(key);
  if (cached) return { ...cached, word };

  const pending = IN_FLIGHT_INFLECTION.get(key);
  if (pending) return pending;

  const promise = (async () => {
    const res = await fetch('/api/word-inflection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word, kind, lang, context }),
    });
    const data = (await res.json()) as WordInflectionResult & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Не удалось загрузить таблицу форм.');
    }
    CLIENT_INFLECTION_CACHE.set(key, data);
    return data;
  })();

  IN_FLIGHT_INFLECTION.set(key, promise);
  try {
    return await promise;
  } finally {
    IN_FLIGHT_INFLECTION.delete(key);
  }
}

function detectInflectionKind(partOfSpeech?: string, grammarForm?: string): InflectionKind | null {
  const combined = `${partOfSpeech ?? ''} ${grammarForm ?? ''}`.toLowerCase();
  if (/глагол|инфинитив|деепричаст|долженствоват|условн|повелительн|изъявительн/.test(combined)) {
    return 'verb';
  }
  if (/прилаг|причаст/.test(combined)) {
    return 'adjective';
  }
  if (/существ|местоим|числит/.test(combined)) {
    return 'noun';
  }
  return null;
}

const INFLECTION_LABELS: Record<InflectionKind, string> = {
  noun: 'Склонение существительного',
  verb: 'Спряжение глагола',
  adjective: 'Склонение прилагательного',
};

interface LatvianInteractiveTextProps {
  text: string;
  className?: string;
  context?: string;
  lang?: 'lv' | 'en';
}

interface TooltipState {
  word: string;
  anchorRect: DOMRect;
  loading: boolean;
  data: WordLookupResult | null;
  error: string | null;
  isSelection?: boolean;
}

const WORD_REGEX = /([\p{L}][\p{L}\u002D']*)/gu;

export const LatvianInteractiveText: FC<LatvianInteractiveTextProps> = ({
  text,
  className,
  context,
  lang = 'lv',
}) => {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [panelTab, setPanelTab] = useState<'analysis' | InflectionKind>('analysis');
  const [inflectionTargetWord, setInflectionTargetWord] = useState<string>('');
  const [inflectionLoading, setInflectionLoading] = useState<boolean>(false);
  const [inflectionError, setInflectionError] = useState<string | null>(null);
  const [inflectionData, setInflectionData] = useState<WordInflectionResult | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const activeWordRef = useRef<string>('');
  const activeInflectionReqRef = useRef<string>('');
  const tooltipElRef = useRef<HTMLDivElement | null>(null);
  const wrapperRef = useRef<HTMLSpanElement | null>(null);
  const isPinnedRef = useRef<boolean>(false);

  const resetInflectionPanel = () => {
    activeInflectionReqRef.current = '';
    setPanelTab('analysis');
    setInflectionTargetWord('');
    setInflectionLoading(false);
    setInflectionError(null);
    setInflectionData(null);
  };

  const clearTimers = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    isPinnedRef.current = Boolean(tooltip?.isSelection);
  }, [tooltip?.isSelection]);

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    if (!tooltip) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearTimers();
        resetInflectionPanel();
        setTooltip(null);
      }
    };
    const handleScroll = (e: Event) => {
      if (isPinnedRef.current) return;
      if (tooltipElRef.current && e.target instanceof Node && tooltipElRef.current.contains(e.target)) {
        return;
      }
      clearTimers();
      resetInflectionPanel();
      setTooltip(null);
    };
    const handleOutsideClick = (e: globalThis.MouseEvent) => {
      if (!isPinnedRef.current) return;
      if (tooltipElRef.current && e.target instanceof Node && tooltipElRef.current.contains(e.target)) {
        return;
      }
      const sel = window.getSelection()?.toString().trim() ?? '';
      if (sel.length > 0 && wrapperRef.current?.contains(e.target as Node)) {
        return;
      }
      clearTimers();
      activeWordRef.current = '';
      resetInflectionPanel();
      setTooltip(null);
    };
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    window.addEventListener('mousedown', handleOutsideClick);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [tooltip]);

  const extractContextSentence = (targetWord: string): string => {
    const source = context && context.trim().length > 0 ? context : text;
    const sentences = source.split(/(?<=[.!?…])\s+|\n+/);
    const lower = targetWord.toLowerCase();
    const match = sentences.find((s) => s.toLowerCase().includes(lower));
    return (match || source).slice(0, 300);
  };

  const openLookup = (rawWord: string, el: HTMLElement | DOMRect, immediate = false, isSelection = false) => {
    const clean = normalizeWord(rawWord);
    if (clean.length < 1) return;

    // Don't hijack a pinned phrase-selection window while casually hovering words
    if (!isSelection && isPinnedRef.current) {
      return;
    }

    // Don't trigger single-word hover while user has an active multi-word selection
    if (!isSelection && typeof window !== 'undefined') {
      const currentSel = window.getSelection()?.toString().trim() ?? '';
      if (currentSel.length > 0 && /\s+/.test(currentSel)) {
        return;
      }
    }

    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    const ctx = extractContextSentence(clean);
    const key = makeCacheKey(clean, ctx, lang);
    const wordLower = clean.toLowerCase();
    const cached = CLIENT_WORD_CACHE.get(key);
    const rect = el instanceof DOMRect ? el : el.getBoundingClientRect();

    const trigger = () => {
      activeWordRef.current = key;
      resetInflectionPanel();
      if (cached) {
        setTooltip({
          word: clean,
          anchorRect: rect,
          loading: false,
          data: { ...cached, word: clean },
          error: null,
          isSelection,
        });
        return;
      }

      setTooltip({
        word: clean,
        anchorRect: rect,
        loading: true,
        data: null,
        error: null,
        isSelection,
      });

      void fetchWordLookup(clean, ctx, lang)
        .then((result) => {
          if (activeWordRef.current === key) {
            setTooltip((prev) =>
              prev && prev.word.toLowerCase() === wordLower
                ? { ...prev, loading: false, data: result, error: null }
                : prev
            );
          }
        })
        .catch((err) => {
          if (activeWordRef.current === key) {
            setTooltip((prev) =>
              prev && prev.word.toLowerCase() === wordLower
                ? {
                    ...prev,
                    loading: false,
                    error: err instanceof Error ? err.message : 'Ошибка загрузки словаря.',
                  }
                : prev
            );
          }
        });
    };

    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }

    if (immediate || cached || isSelection) {
      trigger();
    } else {
      openTimerRef.current = window.setTimeout(trigger, 140);
    }
  };

  const scheduleClose = () => {
    if (isPinnedRef.current) return;
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      if (isPinnedRef.current) return;
      activeWordRef.current = '';
      resetInflectionPanel();
      setTooltip(null);
    }, 280);
  };

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleWordClick = (e: MouseEvent<HTMLSpanElement>, word: string) => {
    const currentSel = window.getSelection()?.toString().trim() ?? '';
    if (currentSel.length > 0 && /\s+/.test(currentSel)) {
      return;
    }
    e.stopPropagation();
    openLookup(word, e.currentTarget, true, false);
  };

  const resolveDefaultInflectionWord = (kind: InflectionKind): string => {
    if (!tooltip) return '';
    const isPhrase = Boolean(tooltip.data?.isPhrase || /\s+/.test(tooltip.word));
    if (!isPhrase) {
      return tooltip.word;
    }
    const items = tooltip.data?.wordByWord ?? [];
    const matching = items.find((item) => detectInflectionKind(item.role, item.grammarForm) === kind);
    if (matching) return matching.word;
    if (items.length > 0) return items[0].word;
    return tooltip.word.split(/\s+/)[0] || tooltip.word;
  };

  const openInflectionTab = (kind: InflectionKind, explicitWord?: string) => {
    if (!tooltip) return;
    cancelClose();
    isPinnedRef.current = true;
    setTooltip((prev) => (prev ? { ...prev, isSelection: true } : prev));

    const targetRaw = explicitWord || inflectionTargetWord || resolveDefaultInflectionWord(kind);
    const targetClean = normalizeWord(targetRaw);
    if (!targetClean) return;

    // If user clicked a phrase top-level tab and the previous target was for another phrase word
    // that doesn't exist, ensure we still have a valid target
    setPanelTab(kind);
    setInflectionTargetWord(targetClean);

    const ctx = extractContextSentence(targetClean);
    const cacheKey = makeInflectionCacheKey(targetClean, kind, lang);
    activeInflectionReqRef.current = cacheKey;

    const cached = CLIENT_INFLECTION_CACHE.get(cacheKey);
    if (cached) {
      setInflectionLoading(false);
      setInflectionError(null);
      setInflectionData({ ...cached, word: targetClean });
      return;
    }

    setInflectionLoading(true);
    setInflectionError(null);
    setInflectionData(null);

    void fetchWordInflection(targetClean, kind, lang, ctx)
      .then((result) => {
        if (activeInflectionReqRef.current === cacheKey) {
          setInflectionLoading(false);
          setInflectionData(result);
          setInflectionError(null);
        }
      })
      .catch((err) => {
        if (activeInflectionReqRef.current === cacheKey) {
          setInflectionLoading(false);
          setInflectionError(
            err instanceof Error ? err.message : 'Не удалось загрузить таблицу форм.'
          );
        }
      });
  };

  const handleTextMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const raw = sel.toString();
    const cleaned = normalizeWord(raw);
    if (!cleaned || !/\s+/.test(cleaned)) return;
    // Must contain at least one Latin/Latvian letter
    if (!/[A-Za-zĀČĒĢĪĶĻŅŠŪŽāčēģīķļņšūž]/.test(cleaned)) return;
    if (sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (
      wrapperRef.current &&
      !wrapperRef.current.contains(range.commonAncestorContainer) &&
      !range.intersectsNode(wrapperRef.current)
    ) {
      return;
    }
    const rect = range.getBoundingClientRect();
    openLookup(cleaned, rect, true, true);
  };

  // Split text preserving punctuation and whitespace exactly; only Latin/Latvian words are interactive
  const isLatvianWord = (w: string) =>
    /[A-Za-zĀČĒĢĪĶĻŅŠŪŽāčēģīķļņšūž]/.test(w) && !/[А-Яа-яЁё]/.test(w);

  const parts: Array<{ value: string; isWord: boolean }> = [];
  let lastIndex = 0;
  for (const match of text.matchAll(WORD_REGEX)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      parts.push({ value: text.slice(lastIndex, start), isWord: false });
    }
    parts.push({ value: match[0], isWord: isLatvianWord(match[0]) });
    lastIndex = start + match[0].length;
  }
  if (lastIndex < text.length) {
    parts.push({ value: text.slice(lastIndex), isWord: false });
  }

  // Compute clamped floating popover position
  let popoverStyle: CSSProperties = {};
  if (tooltip) {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const isInflectionPanel = panelTab !== 'analysis';
    const isPhrasePanel = Boolean(tooltip.isSelection || tooltip.data?.isPhrase);
    const isLargeCentered = isInflectionPanel || isPhrasePanel;
    const width = Math.min(isInflectionPanel ? 860 : isPhrasePanel ? 820 : 720, vw - 32);
    const maxHeight = Math.max(
      340,
      Math.min(Math.round(vh * (isLargeCentered ? 0.88 : 0.84)), vh - 32)
    );

    let left = isLargeCentered
      ? Math.round((vw - width) / 2)
      : tooltip.anchorRect.left + tooltip.anchorRect.width / 2 - width / 2;
    left = Math.max(16, Math.min(left, vw - width - 16));

    // Place below if there is generous room, above if more room above,
    // otherwise keep large and clamp nicely inside the viewport.
    const preferredTop = tooltip.anchorRect.bottom + 12;
    const spaceBelow = vh - preferredTop - 16;
    const spaceAbove = tooltip.anchorRect.top - 28;
    const minComfortable = Math.min(460, maxHeight);

    let top: number;
    let transform: string | undefined;
    if (isLargeCentered) {
      top = Math.max(16, Math.round((vh - maxHeight) / 2));
    } else if (spaceBelow >= minComfortable) {
      top = preferredTop;
    } else if (spaceAbove >= minComfortable) {
      top = Math.max(16, tooltip.anchorRect.top - 12);
      transform = 'translateY(-100%)';
    } else {
      top = Math.max(16, Math.round((vh - maxHeight) / 2));
    }

    popoverStyle = {
      position: 'fixed',
      left,
      top,
      width,
      maxHeight,
      overflowY: 'auto',
      transform,
      zIndex: 1000,
    };
  }

  return (
    <>
      <span ref={wrapperRef} onMouseUp={handleTextMouseUp} className={className}>
        {parts.map((part, idx) =>
          part.isWord ? (
            <span
              key={idx}
              role="button"
              tabIndex={0}
              onMouseEnter={(e) => openLookup(part.value, e.currentTarget, false)}
              onMouseLeave={scheduleClose}
              onClick={(e) => handleWordClick(e, part.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openLookup(part.value, e.currentTarget, true);
                }
              }}
              className="rounded-sm transition-colors cursor-help hover:bg-[#1E5641] hover:underline hover:decoration-[#6EE7B7] hover:decoration-2 hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#6EE7B7]"
            >
              {part.value}
            </span>
          ) : (
            <span key={idx}>{part.value}</span>
          )
        )}
      </span>

      {tooltip &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipElRef}
            role="dialog"
            aria-label={`Перевод слова ${tooltip.word}`}
            style={popoverStyle}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            className="bg-[#0D281F] border-2 border-[#6EE7B7] rounded-2xl shadow-2xl p-6 sm:p-7 text-left font-sans"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#2D604D]">
              <div className="min-w-0">
                <div className="font-serif text-[30px] sm:text-[34px] font-bold text-[#FFFFFF] leading-tight break-words">
                  {tooltip.word}
                </div>
                {tooltip.data && (
                  <div className="mt-2 text-[16px] sm:text-[17px] text-[#BBD4C9] flex flex-wrap items-center gap-x-2.5 gap-y-1 leading-snug">
                    {tooltip.data.baseForm &&
                      tooltip.data.baseForm.toLowerCase() !== tooltip.word.toLowerCase() && (
                        <>
                          <span>
                            начальная форма:{' '}
                            <strong className="font-serif text-[19px] font-semibold text-[#FFFFFF]">
                              {tooltip.data.baseForm}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                    {tooltip.data.partOfSpeech && (
                      <span className="font-semibold text-[#6EE7B7]">
                        {expandGrammarLabel(tooltip.data.partOfSpeech)}
                      </span>
                    )}
                    {tooltip.data.grammarForm && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{expandGrammarLabel(tooltip.data.grammarForm)}</span>
                      </>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  clearTimers();
                  activeWordRef.current = '';
                  resetInflectionPanel();
                  setTooltip(null);
                }}
                aria-label="Закрыть подсказку"
                className="p-2 text-[#93B3A5] hover:text-[#FFFFFF] hover:bg-[#184534] rounded-lg transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Selectable view tabs: detailed breakdown + noun/verb/adjective paradigms */}
            {(() => {
              const detectedKind = tooltip.data
                ? detectInflectionKind(tooltip.data.partOfSpeech, tooltip.data.grammarForm)
                : null;
              const baseKinds: InflectionKind[] = ['noun', 'verb', 'adjective'];
              const orderedKinds: InflectionKind[] = detectedKind
                ? [detectedKind, ...baseKinds.filter((k) => k !== detectedKind)]
                : baseKinds;
              return (
                <div
                  role="tablist"
                  aria-label="Выбор раздела пояснений"
                  className="mt-4 flex flex-wrap items-center gap-2 pb-4 border-b border-[#1F4A3B]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === 'analysis'}
                    onClick={() => setPanelTab('analysis')}
                    className={`px-3.5 py-2 rounded-lg text-[14.5px] font-semibold transition-colors border ${
                      panelTab === 'analysis'
                        ? 'bg-[#1B8A5A] border-[#6EE7B7] text-[#FFFFFF]'
                        : 'bg-[#081A14] border-[#2D604D] text-[#D7EAE1] hover:bg-[#184534] hover:text-[#FFFFFF]'
                    }`}
                  >
                    Подробный разбор
                  </button>
                  {orderedKinds.map((kind) => {
                    const isActive = panelTab === kind;
                    const isRecommended = detectedKind === kind && !isActive;
                    const phraseMode = Boolean(tooltip.data?.isPhrase || /\s+/.test(tooltip.word));
                    const explicitForTab = phraseMode ? resolveDefaultInflectionWord(kind) : tooltip.word;
                    return (
                      <button
                        key={kind}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => openInflectionTab(kind, phraseMode ? explicitForTab : tooltip.word)}
                        className={`px-3.5 py-2 rounded-lg text-[14.5px] font-semibold transition-colors border ${
                          isActive
                            ? 'bg-[#1B8A5A] border-[#6EE7B7] text-[#FFFFFF]'
                            : isRecommended
                              ? 'bg-[#113025] border-[#6EE7B7] text-[#6EE7B7] hover:bg-[#184534] hover:text-[#FFFFFF]'
                              : 'bg-[#081A14] border-[#2D604D] text-[#BBD4C9] hover:bg-[#184534] hover:text-[#FFFFFF]'
                        }`}
                      >
                        {INFLECTION_LABELS[kind]}
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Body */}
            <div className="mt-5">
              {panelTab !== 'analysis' ? (
                <div className="space-y-4">
                  {/* Quick word picker when inspecting a multi-word phrase */}
                  {tooltip.data?.wordByWord && tooltip.data.wordByWord.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[#1F4A3B]">
                      <span className="text-[14.5px] font-semibold text-[#BBD4C9]">
                        Выбор слова из фразы:
                      </span>
                      {tooltip.data.wordByWord.map((item, idx) => {
                        const isSelected =
                          inflectionTargetWord.toLowerCase() === item.word.toLowerCase();
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => openInflectionTab(panelTab, item.word)}
                            className={`px-3 py-1 rounded-md text-[14.5px] font-serif font-semibold border transition-colors ${
                              isSelected
                                ? 'bg-[#184534] border-[#6EE7B7] text-[#6EE7B7]'
                                : 'bg-[#081A14] border-[#2D604D] text-[#D7EAE1] hover:border-[#6EE7B7] hover:text-[#FFFFFF]'
                            }`}
                          >
                            {item.word}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <InflectionTableView
                    loading={inflectionLoading}
                    error={inflectionError}
                    data={inflectionData}
                    onRetry={() => openInflectionTab(panelTab, inflectionTargetWord || undefined)}
                  />
                </div>
              ) : (
                <>
                  {tooltip.loading && (
                    <div className="flex items-center gap-3 py-6 text-[18px] font-medium text-[#BBD4C9]">
                      <Loader2 className="w-5 h-5 animate-spin text-[#6EE7B7]" />
                      <span>
                        {tooltip.isSelection
                          ? 'Готовим подробный разбор выделенной фразы…'
                          : 'Готовим подробный разбор слова…'}
                      </span>
                    </div>
                  )}

                  {tooltip.error && (
                    <p className="text-[17px] text-[#FCA5A5] leading-relaxed py-2">{tooltip.error}</p>
                  )}

                  {tooltip.data && !tooltip.loading && (
                    <div className="space-y-5">
                      {tooltip.data.literalTranslation && (
                        <div className="text-[17px] sm:text-[18px] leading-relaxed text-[#D7EAE1]">
                          <span className="font-bold text-[#FFFFFF]">Дословно слово в слово: </span>
                          <span className="font-serif italic text-[#BBD4C9]">
                            {expandAbbreviations(tooltip.data.literalTranslation)}
                          </span>
                        </div>
                      )}

                      {tooltip.data.contextExplanation && (
                        <div className="bg-[#081A14] border-l-4 border-[#6EE7B7] rounded-r-lg px-5 py-4 space-y-1.5">
                          <div className="text-[15px] font-bold text-[#6EE7B7]">
                            {tooltip.data.isPhrase ? 'Смысл всей выделенной фразы в предложении' : 'В этом предложении'}
                          </div>
                          <p className="text-[18px] sm:text-[19px] text-[#EAF5EF] leading-relaxed">
                            {expandAbbreviations(tooltip.data.contextExplanation)}
                          </p>
                        </div>
                      )}

                      {tooltip.data.wordByWord && tooltip.data.wordByWord.length > 0 && (
                        <div className="space-y-3 pt-1">
                          <div className="text-[15px] font-bold text-[#6EE7B7]">
                            Подробный разбор каждого слова в связке
                          </div>
                          <div className="divide-y divide-[#1F4A3B] border border-[#2D604D] rounded-xl bg-[#0B221A] overflow-hidden">
                            {tooltip.data.wordByWord.map((item, idx) => {
                              const itemKind = detectInflectionKind(item.role, item.grammarForm);
                              return (
                                <div key={idx} className="p-4 space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                      <span className="font-serif text-[21px] font-bold text-[#FFFFFF]">
                                        {item.word}
                                      </span>
                                      {item.baseForm && item.baseForm.toLowerCase() !== item.word.toLowerCase() && (
                                        <span className="text-[15px] text-[#BBD4C9]">
                                          начальная форма: <strong className="font-serif text-[#FFFFFF]">{item.baseForm}</strong>
                                        </span>
                                      )}
                                      {item.role && (
                                        <span className="text-[15px] font-semibold text-[#6EE7B7]">
                                          {expandGrammarLabel(item.role)}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {itemKind ? (
                                        <button
                                          type="button"
                                          onClick={() => openInflectionTab(itemKind, item.word)}
                                          className="px-2.5 py-1 text-[13.5px] font-semibold text-[#6EE7B7] bg-[#113025] border border-[#2D604D] hover:border-[#6EE7B7] hover:bg-[#184534] rounded-md transition-colors"
                                        >
                                          {INFLECTION_LABELS[itemKind]}
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => openInflectionTab('noun', item.word)}
                                          className="px-2.5 py-1 text-[13.5px] font-semibold text-[#BBD4C9] bg-[#081A14] border border-[#2D604D] hover:border-[#6EE7B7] hover:text-[#FFFFFF] rounded-md transition-colors"
                                        >
                                          Склонение
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  {item.grammarForm && (
                                    <div className="text-[15.5px] text-[#BBD4C9]">
                                      {expandGrammarLabel(item.grammarForm)}
                                    </div>
                                  )}
                                  {item.explanation && (
                                    <p className="text-[16.5px] text-[#D7EAE1] leading-relaxed">
                                      {expandAbbreviations(item.explanation)}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                  {tooltip.data.formBreakdown && (
                    <div className="text-[17px] sm:text-[18px] leading-relaxed text-[#D7EAE1]">
                      <span className="font-bold text-[#FFFFFF]">
                        {tooltip.data.isPhrase ? 'Как слова соединяются между собой: ' : 'Как образована форма: '}
                      </span>
                      {expandAbbreviations(tooltip.data.formBreakdown)}
                    </div>
                  )}

                  {tooltip.data.usageRule && (
                    <div className="text-[17px] sm:text-[18px] leading-relaxed text-[#D7EAE1]">
                      <span className="font-bold text-[#FFFFFF]">Правило и управление: </span>
                      {expandAbbreviations(tooltip.data.usageRule)}
                    </div>
                  )}

                  {tooltip.data.ruVsForeignComparison && (
                    <div className="bg-[#113025] border border-[#2D604D] rounded-xl px-5 py-4 space-y-1.5">
                      <div className="text-[15px] font-bold text-[#6EE7B7]">
                        Сравнение с русским языком
                      </div>
                      <p className="text-[17px] text-[#EAF5EF] leading-relaxed">
                        {expandAbbreviations(tooltip.data.ruVsForeignComparison)}
                      </p>
                    </div>
                  )}

                  {tooltip.data.meanings.length > 0 && (
                    <div className="pt-4 border-t border-[#2D604D] space-y-3">
                      <div className="text-[15px] font-bold text-[#93B3A5]">
                        {tooltip.data.isPhrase ? 'Варианты перевода всей фразы' : 'Значения и переводы на русский'}
                      </div>
                      <ul className="space-y-3.5">
                        {tooltip.data.meanings.map((m, i) => (
                          <li key={i} className="leading-snug">
                            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                              <span className="font-serif text-[22px] sm:text-[23px] font-bold text-[#FFFFFF]">
                                {m.ru}
                              </span>
                              {m.register && (
                                <span className="text-[15px] font-semibold text-[#6EE7B7]">
                                  {expandGrammarLabel(m.register)}
                                </span>
                              )}
                            </div>
                            {m.explanation && (
                              <p className="text-[16.5px] text-[#BBD4C9] mt-1 leading-relaxed">
                                {expandAbbreviations(m.explanation)}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {tooltip.data.relatedForms && (
                    <p className="text-[17px] text-[#D7EAE1] leading-relaxed pt-4 border-t border-[#2D604D]">
                      <span className="font-bold text-[#FFFFFF]">
                        {tooltip.data.isPhrase ? 'Шаблон и похожие выражения: ' : 'Связанные формы: '}
                      </span>
                      {expandAbbreviations(tooltip.data.relatedForms)}
                    </p>
                  )}

                  {tooltip.data.pronunciationHint && (
                    <p className="text-[17px] text-[#BBD4C9] leading-relaxed pt-4 border-t border-[#2D604D]">
                      <span className="font-bold text-[#FFFFFF]">Произношение: </span>
                      {expandAbbreviations(tooltip.data.pronunciationHint)}
                    </p>
                  )}

                      {tooltip.data.examples.length > 0 && (
                        <div className="pt-4 border-t border-[#2D604D] space-y-2.5">
                          <div className="text-[15px] font-bold text-[#93B3A5]">
                            Примеры употребления
                          </div>
                          {tooltip.data.examples.map((ex, i) => (
                            <div key={i} className="text-[17.5px] leading-relaxed">
                              <span className="font-serif text-[19px] font-semibold text-[#FFFFFF]">
                                {ex.lv}
                              </span>
                              <span className="text-[#BBD4C9]"> — {ex.ru}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
