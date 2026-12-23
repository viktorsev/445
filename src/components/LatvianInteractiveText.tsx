import { useEffect, useRef, useState, type CSSProperties, type FC, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';

interface WordMeaning {
  ru: string;
  register: string;
  explanation: string;
}

interface WordExample {
  lv: string;
  ru: string;
}

interface WordLookupResult {
  word: string;
  baseForm: string;
  partOfSpeech: string;
  grammarForm: string;
  pronunciationHint: string;
  meanings: WordMeaning[];
  examples: WordExample[];
}

// Shared client-side cache across all components so repeated hovers are instant (0ms)
const CLIENT_WORD_CACHE = new Map<string, WordLookupResult>();
const IN_FLIGHT = new Map<string, Promise<WordLookupResult>>();

function normalizeWord(raw: string): string {
  return raw
    .trim()
    .replace(/^[^\p{L}\p{N}-]+|[^\p{L}\p{N}-]+$/gu, '');
}

async function fetchWordLookup(word: string, context: string): Promise<WordLookupResult> {
  const key = word.toLowerCase();
  const cached = CLIENT_WORD_CACHE.get(key);
  if (cached) return { ...cached, word };

  const pending = IN_FLIGHT.get(key);
  if (pending) return pending;

  const promise = (async () => {
    const res = await fetch('/api/word-lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word, context }),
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

interface LatvianInteractiveTextProps {
  text: string;
  className?: string;
  context?: string;
}

interface TooltipState {
  word: string;
  anchorRect: DOMRect;
  loading: boolean;
  data: WordLookupResult | null;
  error: string | null;
}

const WORD_REGEX = /([\p{L}][\p{L}\u002D']*)/gu;

export const LatvianInteractiveText: FC<LatvianInteractiveTextProps> = ({
  text,
  className,
  context,
}) => {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const activeWordRef = useRef<string>('');
  const tooltipElRef = useRef<HTMLDivElement | null>(null);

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
    return () => clearTimers();
  }, []);

  useEffect(() => {
    if (!tooltip) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearTimers();
        setTooltip(null);
      }
    };
    const handleScroll = () => {
      clearTimers();
      setTooltip(null);
    };
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [tooltip]);

  const extractContextSentence = (targetWord: string): string => {
    const source = context && context.trim().length > 0 ? context : text;
    const sentences = source.split(/(?<=[.!?…])\s+|\n+/);
    const lower = targetWord.toLowerCase();
    const match = sentences.find((s) => s.toLowerCase().includes(lower));
    return (match || source).slice(0, 300);
  };

  const openLookup = (rawWord: string, el: HTMLElement, immediate = false) => {
    const clean = normalizeWord(rawWord);
    if (clean.length < 1) return;

    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    const key = clean.toLowerCase();
    const cached = CLIENT_WORD_CACHE.get(key);
    const rect = el.getBoundingClientRect();

    const trigger = () => {
      activeWordRef.current = key;
      if (cached) {
        setTooltip({
          word: clean,
          anchorRect: rect,
          loading: false,
          data: { ...cached, word: clean },
          error: null,
        });
        return;
      }

      setTooltip({
        word: clean,
        anchorRect: rect,
        loading: true,
        data: null,
        error: null,
      });

      const ctx = extractContextSentence(clean);
      void fetchWordLookup(clean, ctx)
        .then((result) => {
          if (activeWordRef.current === key) {
            setTooltip((prev) =>
              prev && prev.word.toLowerCase() === key
                ? { ...prev, loading: false, data: result, error: null }
                : prev
            );
          }
        })
        .catch((err) => {
          if (activeWordRef.current === key) {
            setTooltip((prev) =>
              prev && prev.word.toLowerCase() === key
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

    if (immediate || cached) {
      trigger();
    } else {
      openTimerRef.current = window.setTimeout(trigger, 140);
    }
  };

  const scheduleClose = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      activeWordRef.current = '';
      setTooltip(null);
    }, 180);
  };

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleWordClick = (e: MouseEvent<HTMLSpanElement>, word: string) => {
    e.stopPropagation();
    openLookup(word, e.currentTarget, true);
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
    const width = Math.min(360, vw - 24);
    const estHeight = 290;

    let left = tooltip.anchorRect.left + tooltip.anchorRect.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, vw - width - 12));

    const spaceBelow = vh - tooltip.anchorRect.bottom;
    const showAbove = spaceBelow < estHeight && tooltip.anchorRect.top > spaceBelow;
    const top = showAbove
      ? Math.max(12, tooltip.anchorRect.top - 10)
      : Math.min(vh - 12, tooltip.anchorRect.bottom + 8);

    popoverStyle = {
      position: 'fixed',
      left,
      top,
      width,
      transform: showAbove ? 'translateY(-100%)' : undefined,
      zIndex: 1000,
    };
  }

  return (
    <>
      <span className={className}>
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
              className="rounded-sm transition-colors cursor-help hover:bg-[#F9EBEF] hover:underline hover:decoration-[#7A1424] hover:decoration-2 hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#7A1424]"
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
            className="bg-[#FFFFFF] border-2 border-[#000000] rounded-xl shadow-2xl p-4 text-left font-sans"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#BFBFB8]">
              <div className="min-w-0">
                <div className="font-serif text-[21px] font-bold text-[#000000] leading-tight break-words">
                  {tooltip.word}
                </div>
                {tooltip.data && (
                  <div className="mt-1 text-xs text-[#3A3A3A] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                    {tooltip.data.baseForm &&
                      tooltip.data.baseForm.toLowerCase() !== tooltip.word.toLowerCase() && (
                        <>
                          <span>
                            нач.:{' '}
                            <strong className="font-serif font-semibold text-[#000000]">
                              {tooltip.data.baseForm}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                    {tooltip.data.partOfSpeech && (
                      <span className="font-semibold text-[#262626]">
                        {tooltip.data.partOfSpeech}
                      </span>
                    )}
                    {tooltip.data.grammarForm && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{tooltip.data.grammarForm}</span>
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
                  setTooltip(null);
                }}
                aria-label="Закрыть подсказку"
                className="p-1 text-[#4A4A4A] hover:text-[#000000] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="mt-3">
              {tooltip.loading && (
                <div className="flex items-center gap-2 py-3 text-sm font-medium text-[#3A3A3A]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#7A1424]" />
                  <span>Подбираем значения на русском…</span>
                </div>
              )}

              {tooltip.error && (
                <p className="text-sm text-[#7F1D1D] leading-snug py-1">{tooltip.error}</p>
              )}

              {tooltip.data && !tooltip.loading && (
                <div className="space-y-3">
                  {tooltip.data.meanings.length > 0 && (
                    <ul className="space-y-2">
                      {tooltip.data.meanings.map((m, i) => (
                        <li key={i} className="leading-snug">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="font-serif text-[17px] font-bold text-[#000000]">
                              {m.ru}
                            </span>
                            {m.register && (
                              <span className="text-xs font-medium text-[#525252]">
                                {m.register}
                              </span>
                            )}
                          </div>
                          {m.explanation && (
                            <p className="text-xs text-[#454545] mt-0.5 leading-snug">
                              {m.explanation}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {tooltip.data.pronunciationHint && (
                    <p className="text-xs text-[#525252] pt-2 border-t border-[#D4D4CE]">
                      Произношение: {tooltip.data.pronunciationHint}
                    </p>
                  )}

                  {tooltip.data.examples.length > 0 && (
                    <div className="pt-2 border-t border-[#D4D4CE] space-y-1.5">
                      {tooltip.data.examples.map((ex, i) => (
                        <div key={i} className="text-xs leading-snug">
                          <span className="font-serif font-semibold text-[#000000]">
                            {ex.lv}
                          </span>
                          <span className="text-[#525252]"> — {ex.ru}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
