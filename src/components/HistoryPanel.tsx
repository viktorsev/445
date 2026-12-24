import { useState, type FC } from 'react';
import { Search, Trash2, ArrowUpRight } from 'lucide-react';
import type { HistoryItem } from '../types/translator';
import { formatTimeShort } from '../constants/engines';

interface HistoryPanelProps {
  items: HistoryItem[];
  onRestore: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export const HistoryPanel: FC<HistoryPanelProps> = ({
  items,
  onRestore,
  onDelete,
  onClearAll,
}) => {
  const [query, setQuery] = useState('');

  const filtered = items.filter((item) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      item.sourceText.toLowerCase().includes(q) ||
      item.winnerTranslation.toLowerCase().includes(q) ||
      item.winnerName.toLowerCase().includes(q)
    );
  });

  if (items.length === 0) {
    return (
      <section className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl p-10 text-center">
        <h2 className="text-xl font-bold text-[#FFFFFF]">История переводов пуста</h2>
        <p className="mt-2.5 text-base text-[#BBD4C9] max-w-lg mx-auto leading-relaxed">
          Выполненные переводы, оценки сервисов и подстрочные разборы автоматически сохраняются локально в вашем браузере.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#FFFFFF] tracking-tight">
            История переводов
          </h2>
          <p className="mt-1 text-sm text-[#BBD4C9] tabular-nums">
            Сохранено локально: {items.length}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-[#93B3A5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по тексту…"
              className="w-full pl-9 pr-3 py-2 text-sm text-[#FFFFFF] placeholder:text-[#7DA090] bg-[#081A14] border border-[#2D604D] rounded-lg focus:outline-none focus:border-[#6EE7B7]"
            />
          </div>
          <button
            type="button"
            onClick={onClearAll}
            className="px-3.5 py-2 text-sm font-semibold text-[#FCA5A5] hover:bg-[#3B1418] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Очистить всё
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#113025] text-[#BBD4C9] border border-[#2D604D] rounded-xl p-8 text-center text-base">
          По запросу «{query}» ничего не найдено.
        </div>
      ) : (
        <div className="bg-[#113025] text-[#F5FAF7] border border-[#2D604D] rounded-xl divide-y divide-[#1F4A3B]">
          {filtered.map((item) => {
            const dirLabel =
              item.direction === 'lv-ru'
                ? 'LV → RU'
                : item.direction === 'ru-en'
                  ? 'RU → EN'
                  : item.direction === 'en-ru'
                    ? 'EN → RU'
                    : 'RU → LV';
            return (
              <div
                key={item.id}
                className="p-5 flex flex-col md:flex-row md:items-start md:justify-between gap-4 hover:bg-[#153B2D] transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="text-sm text-[#BBD4C9] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono font-medium tabular-nums">{formatTimeShort(item.timestamp)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-[#6EE7B7]">{dirLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>Лучший: <strong className="font-semibold text-[#FFFFFF]">{item.winnerName}</strong></span>
                    {item.winnerScore !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-[#FFFFFF] tabular-nums">{item.winnerScore}/100</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Сервисов: {item.engineCount}</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <p className="text-base text-[#BBD4C9] line-clamp-2 leading-relaxed">
                      {item.sourceText}
                    </p>
                    <p className="font-serif text-[18px] font-medium text-[#FFFFFF] line-clamp-2 leading-relaxed">
                      {item.winnerTranslation}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestore(item)}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#0D281F] border border-[#488970] hover:border-[#6EE7B7] hover:bg-[#184534] rounded-md transition-colors whitespace-nowrap"
                  >
                    <span>Открыть</span>
                    <ArrowUpRight className="w-4 h-4 text-[#6EE7B7]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label="Удалить запись"
                    className="p-2 text-[#93B3A5] hover:text-[#FCA5A5] transition-colors rounded-md"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
