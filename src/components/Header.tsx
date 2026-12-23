import type { FC } from 'react';

export type WorkspaceTab = 'translate' | 'compare' | 'interlinear' | 'history';

interface HeaderProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onReset: () => void;
  comparisonCount: number;
  interlinearCount: number;
  historyCount: number;
}

export const Header: FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  onReset,
  comparisonCount,
  interlinearCount,
  historyCount,
}) => {
  const navItems: Array<{ id: WorkspaceTab; label: string; count?: number }> = [
    { id: 'translate', label: 'Перевод' },
    { id: 'compare', label: 'Сравнение', count: comparisonCount > 0 ? comparisonCount : undefined },
    { id: 'interlinear', label: 'Подстрочник', count: interlinearCount > 0 ? interlinearCount : undefined },
    { id: 'history', label: 'История', count: historyCount > 0 ? historyCount : undefined },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#BFBFB8]">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-[70px] flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('translate')}
          className="text-2xl font-bold tracking-tight text-[#000000] hover:text-[#7A1424] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7A1424]"
        >
          Skaidri
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Основные разделы" className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7A1424] ${
                  isActive ? 'text-[#000000]' : 'text-[#3A3A3A] hover:text-[#000000]'
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span className="ml-1.5 font-mono text-sm text-[#4A4A4A] tabular-nums">
                    {item.count}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[19px] h-[3px] bg-[#7A1424]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <button
          type="button"
          onClick={onReset}
          className="px-4 py-2.5 text-[15px] font-semibold text-[#FFFFFF] bg-[#7A1424] hover:bg-[#5E0E1B] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A1424]"
        >
          Новый перевод
        </button>
      </div>

      {/* Compact mobile tab row */}
      <nav
        aria-label="Мобильная навигация"
        className="md:hidden flex items-center gap-1.5 px-3 pb-2.5 overflow-x-auto border-t border-[#BFBFB8] pt-2"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-3 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#F9EBEF] text-[#7A1424]'
                  : 'text-[#3A3A3A] hover:bg-[#EBEBE6] hover:text-[#000000]'
              }`}
            >
              {item.label}
              {item.count !== undefined ? ` (${item.count})` : ''}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
