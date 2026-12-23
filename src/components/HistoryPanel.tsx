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
      <section className="bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl p-10 text-center">
        <h2 className="text-xl font-bold text-[#000000]">История переводов пуста</h2>
        <p className="mt-2.5 text-base text-[#3A3A3A] max-w-lg mx-auto leading-relaxed">
          Выполненные переводы, оценки сервисов и подстрочные разборы автоматически сохраняются локально в вашем браузере.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#000000] tracking-tight">
            История переводов
          </h2>
          <p className="mt-1 text-sm text-[#3A3A3A] tabular-nums">
            Сохранено локально: {items.length}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-[#4A4A4A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по тексту…"
              className="w-full pl-9 pr-3 py-2 text-sm text-[#000000] bg-[#FFFFFF] border border-[#8F8F88] rounded-lg focus:outline-none focus:border-[#7A1424]"
            />
          </div>
          <button
            type="button"
            onClick={onClearAll}
            className="px-3.5 py-2 text-sm font-semibold text-[#7F1D1D] hover:bg-[#FEF2F2] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Очистить всё
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl p-8 text-center text-base text-[#3A3A3A]">
          По запросу «{query}» ничего не найдено.
        </div>
      ) : (
        <div className="bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl divide-y divide-[#D4D4CE]">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="p-5 flex flex-col md:flex-row md:items-start md:justify-between gap-4 hover:bg-[#F5F5F2] transition-colors"
            >
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="text-sm text-[#3A3A3A] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-mono font-medium tabular-nums">{formatTimeShort(item.timestamp)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-[#000000]">
                    {item.direction === 'lv-ru' ? 'LV → RU' : 'RU → LV'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Лучший: <strong className="font-semibold text-[#000000]">{item.winnerName}</strong></span>
                  {item.winnerScore !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-[#000000] tabular-nums">{item.winnerScore}/100</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Сервисов: {item.engineCount}</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <p className="text-base text-[#3A3A3A] line-clamp-2 leading-relaxed">
                    {item.sourceText}
                  </p>
                  <p className="font-serif text-[18px] font-medium text-[#000000] line-clamp-2 leading-relaxed">
                    {item.winnerTranslation}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onRestore(item)}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-sm font-semibold text-[#000000] bg-[#EBEBE6] border border-[#BFBFB8] hover:border-[#000000] rounded-md transition-colors whitespace-nowrap"
                >
                  <span>Открыть</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  aria-label="Удалить запись"
                  className="p-2 text-[#4A4A4A] hover:text-[#7F1D1D] transition-colors rounded-md"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
